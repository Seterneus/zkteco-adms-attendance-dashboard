import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

function localDate(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function localMidnightUtc(date: string, timezone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  for (let index = 0; index < 3; index++) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const represented = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second));
    guess += target - represented;
  }
  return new Date(guess);
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function minuteOfDay(value: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return Number(values.hour) * 60 + Number(values.minute);
}

export async function GET(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  try {
    const db = getDb();
    const company = await db.execute({ sql: "SELECT timezone FROM companies WHERE id=? AND status='active'", args: [session.companyId] });
    const timezone = String(company.rows[0]?.timezone || "Asia/Riyadh");
    const query = new URL(request.url).searchParams;
    const date = query.get("date") || localDate(new Date(), timezone);
    if (!validDate(date)) return NextResponse.json({ error: "التاريخ غير صالح. استخدم الصيغة YYYY-MM-DD." }, { status: 400 });
    const start = localMidnightUtc(date, timezone);
    const [year, month, day] = date.split("-").map(Number);
    const nextDate = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
    const end = localMidnightUtc(nextDate, timezone);
    const result = await db.execute({
      sql: `SELECT e.id AS employee_id, e.employee_code, e.name AS employee_name, e.department, e.status,
            b.name AS branch_name, MIN(a.occurred_at) AS first_punch, MAX(a.occurred_at) AS last_punch,
            COUNT(a.id) AS punch_count, sh.id AS shift_id, sh.name AS shift_name,
            sh.start_time AS shift_start, sh.end_time AS shift_end, sh.grace_minutes,
            sh.workdays, lr.leave_type
            FROM employees e
            LEFT JOIN attendance_events a ON a.employee_id=e.id AND a.company_id=e.company_id AND a.occurred_at>=? AND a.occurred_at<?
            LEFT JOIN branches b ON b.id=e.branch_id AND b.company_id=e.company_id
            LEFT JOIN employee_shift_assignments esa ON esa.employee_id=e.id AND esa.company_id=e.company_id AND esa.starts_on<=? AND (esa.ends_on IS NULL OR esa.ends_on>=?)
            LEFT JOIN shifts sh ON sh.id=esa.shift_id AND sh.company_id=esa.company_id AND sh.status='active'
            LEFT JOIN leave_requests lr ON lr.employee_id=e.id AND lr.company_id=e.company_id AND lr.status='approved' AND lr.starts_on<=? AND lr.ends_on>=?
            WHERE e.company_id=? AND e.deleted_at IS NULL AND e.status='active'
            GROUP BY e.id, e.employee_code, e.name, e.department, e.status, b.name, sh.id, sh.name, sh.start_time, sh.end_time, sh.grace_minutes, sh.workdays, lr.leave_type
            ORDER BY b.name COLLATE NOCASE, e.name COLLATE NOCASE`,
      args: [start.toISOString(), end.toISOString(), date, date, date, date, session.companyId],
    });
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const attendance = result.rows.map(row => {
      const hasPunches = Number(row.punch_count) > 0;
      const leaveType = row.leave_type ? String(row.leave_type) : null;
      let workdays = [0, 1, 2, 3, 4];
      try { const parsed = JSON.parse(String(row.workdays || "[0,1,2,3,4]")); if (Array.isArray(parsed)) workdays = parsed.map(Number); } catch { /* use the default work week */ }
      const isWorkday = workdays.includes(weekday);
      const hasShift = Boolean(row.shift_id);
      let lateMinutes: number | null = null;
      let earlyLeaveMinutes: number | null = null;
      let overtimeMinutes: number | null = null;
      if (hasShift && hasPunches) {
        const [startHour, startMinute] = String(row.shift_start).split(":").map(Number);
        const [endHour, endMinute] = String(row.shift_end).split(":").map(Number);
        const scheduledStart = startHour * 60 + startMinute;
        let scheduledEnd = endHour * 60 + endMinute;
        const first = minuteOfDay(String(row.first_punch), timezone);
        let last = minuteOfDay(String(row.last_punch), timezone);
        if (scheduledEnd <= scheduledStart) scheduledEnd += 1440;
        if (scheduledEnd > 1440 && first < scheduledStart) last += 1440;
        lateMinutes = Math.max(0, first - scheduledStart - Number(row.grace_minutes || 0));
        earlyLeaveMinutes = Math.max(0, scheduledEnd - last);
        overtimeMinutes = Math.max(0, last - scheduledEnd);
      }
      const status = leaveType ? "leave" : !isWorkday ? "day_off" : !hasShift ? "unassigned" : hasPunches ? "present" : "absent";
      return { ...row, status, is_workday: isWorkday, late_minutes: lateMinutes, early_leave_minutes: earlyLeaveMinutes, overtime_minutes: overtimeMinutes };
    });
    return NextResponse.json({ date, timezone, attendance });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء تقرير الحضور." }, { status: 503 });
  }
}
