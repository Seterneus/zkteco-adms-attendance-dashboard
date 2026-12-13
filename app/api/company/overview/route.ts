import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { dailyAttendance, localDate, minuteOfDay } from "@/lib/daily-attendance";
import { addDate } from "@/lib/shift-window";
import { getDb } from "@/lib/db";

type DayRows = Awaited<ReturnType<typeof dailyAttendance>>;

function worked(row: DayRows[number]) {
  return Number(row.punch_count) > 0;
}

function summarize(rows: DayRows, date: string, today: string, nowMinute: number) {
  const counts = { present: 0, late: 0, absent: 0, expected: 0, singlePunch: 0, unassigned: 0 };
  for (const row of rows) {
    if (!row.shift_id) counts.unassigned++;
    const scheduled = Boolean(row.shift_id && row.is_workday && row.status !== "leave");
    if (scheduled) counts.expected++;
    const [hour, minute] = String(row.shift_end ?? "00:00").split(":").map(Number);
    const overnight = String(row.shift_end) <= String(row.shift_start);
    const endsOn = overnight ? addDate(date,1) : date;
    const shiftEnded = endsOn < today || (endsOn === today && nowMinute >= hour * 60 + minute);
    if (worked(row)) {
      if (scheduled && Number(row.late_minutes) > 0) counts.late++;
      else counts.present++;
      if (scheduled && shiftEnded && row.incomplete_punch) counts.singlePunch++;
    } else if (scheduled && shiftEnded) {
      counts.absent++;
    }
  }
  return counts;
}

export async function GET(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  try {
    const db = getDb();
    const result = await db.execute({ sql: "SELECT timezone FROM companies WHERE id=?", args: [session.companyId] });
    const timezone = String(result.rows[0]?.timezone ?? "Asia/Riyadh");
    const branchId = new URL(request.url).searchParams.get("branch") || null;
    if(branchId){const allowed=await db.execute({sql:"SELECT id FROM branches WHERE company_id=? AND id=? AND status='active' AND deleted_at IS NULL",args:[session.companyId,branchId]});if(!allowed.rows.length)return NextResponse.json({error:"الفرع غير موجود"},{status:404});}
    const now = new Date();
    const today = localDate(now, timezone);
    const nowMinute = minuteOfDay(now.toISOString(), timezone);
    const lastDate = new Date(today + "T12:00:00Z");
    const dates = Array.from({ length: 7 }, (_, index) =>
      new Date(lastDate.getTime() - (6 - index) * 86400000).toISOString().slice(0, 10),
    );

    const [branchResult, deviceResult, latestResult, ...daily] = await Promise.all([
      db.execute({ sql: "SELECT id,name FROM branches WHERE company_id=? AND deleted_at IS NULL AND status='active' ORDER BY created_at", args: [session.companyId] }),
      db.execute({
        sql: `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status='online' AND last_seen_at>=? THEN 1 ELSE 0 END),0) AS online
              FROM devices WHERE company_id=? AND deleted_at IS NULL AND status!='disabled' AND (? IS NULL OR branch_id=?)`,
        args: [new Date(now.getTime() - 15 * 60000).toISOString(), session.companyId, branchId, branchId],
      }),
      db.execute({
        sql: `SELECT a.id,a.occurred_at,a.event_type,e.name,b.name AS branch
              FROM attendance_events a JOIN employees e ON e.id=a.employee_id AND e.company_id=a.company_id
              LEFT JOIN devices d ON d.id=a.device_id AND d.company_id=a.company_id
              LEFT JOIN branches b ON b.id=coalesce(d.branch_id,e.branch_id) AND b.company_id=a.company_id
              WHERE a.company_id=? AND (? IS NULL OR b.id=?) ORDER BY a.occurred_at DESC,a.id DESC LIMIT 5`,
        args: [session.companyId, branchId, branchId],
      }),
      ...dates.map(date => dailyAttendance(db, session.companyId, timezone, date)),
    ]);
    const selected = (rows: DayRows) => branchId ? rows.filter(row => row.branch_id === branchId) : rows;
    const todayRows = selected(daily[6]);
    const summary = summarize(todayRows, today, today, nowMinute);
    const scheduledPresent = todayRows.filter(row => row.shift_id && row.is_workday && row.status !== "leave" && worked(row)).length;
    const pending=Math.max(0,summary.expected-scheduledPresent-summary.absent);
    const previous=summarize(selected(daily[5]),dates[5],today,nowMinute);
    return NextResponse.json({
      today, timezone, updatedAt: now.toISOString(), summary,
      scheduledPresent, pending, previous,
      approvedLeave:todayRows.filter(row=>row.status==="leave").length,
      week: daily.map((rows, index) => ({ date: dates[index], ...summarize(selected(rows), dates[index], today, nowMinute) })),
      branches: branchResult.rows.filter(branch => !branchId || branch.id === branchId).map(branch => {
        const rows = todayRows.filter(row => row.branch_id === branch.id);
        return { id: branch.id, name: branch.name, present: rows.filter(worked).length, total: rows.length };
      }),
      devices: { total: Number(deviceResult.rows[0]?.total ?? 0), online: Number(deviceResult.rows[0]?.online ?? 0) },
      latest: latestResult.rows,
    });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل لوحة الحضور." }, { status: 503 });
  }
}
