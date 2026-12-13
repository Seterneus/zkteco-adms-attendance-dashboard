import { addDate, selectShiftPunches, shiftMetrics, type ShiftHours } from "@/lib/shift-window";
import { monthlyXlsx } from "@/lib/monthly-xlsx";
import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
function localMidnightUtc(date: string, timezone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  for (let index = 0; index < 3; index++) {
    const values = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(guess)).map(part => [part.type, part.value]));
    const represented = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second));
    guess += target - represented;
  }
  return new Date(guess);
}
function localDate(value: string, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}
function minuteOfDay(value: string, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return Number(parts.hour) * 60 + Number(parts.minute);
}

export async function GET(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const month = query.get("month") || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit" }).format(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "الشهر غير صالح. استخدم الصيغة YYYY-MM." }, { status: 400 });
  try {
    const db = getDb();
    const company = await db.execute({ sql: "SELECT name, timezone FROM companies WHERE id=? AND status='active'", args: [session.companyId] });
    const branchId = query.get("branchId");
    if (branchId) {
      const branch = await db.execute({sql:"SELECT id FROM branches WHERE id=? AND company_id=? AND deleted_at IS NULL",args:[branchId,session.companyId]});
      if (!branch.rows.length) return NextResponse.json({error:"الفرع غير موجود"}, {status:404});
    }
    const companyName = String(company.rows[0]?.name || "الشركة");
    const timezone = String(company.rows[0]?.timezone || "Asia/Riyadh");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const monthStart = `${month}-01`;
    const [year, monthNumber] = month.split("-").map(Number);
    const monthEnd = `${year}-${String(monthNumber + 1 > 12 ? 1 : monthNumber + 1).padStart(2, "0")}-01`;
    const nextStart = monthNumber === 12 ? `${year + 1}-01-01` : monthEnd;
    const from = localMidnightUtc(monthStart, timezone);
    const to = localMidnightUtc(addDate(nextStart,1), timezone);
    const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const [employeeResult, eventResult, assignmentResult, leaveResult] = await Promise.all([
      db.execute({ sql: `SELECT e.id, e.employee_code, e.name, e.department, e.hired_at, e.branch_id, b.name AS branch_name FROM employees e LEFT JOIN branches b ON b.id=e.branch_id AND b.company_id=e.company_id WHERE e.company_id=? AND e.deleted_at IS NULL AND e.status='active' ORDER BY b.name COLLATE NOCASE, e.name COLLATE NOCASE`, args: [session.companyId] }),
      db.execute({ sql: `SELECT a.employee_id, a.occurred_at FROM attendance_events a JOIN employees e ON e.id=a.employee_id AND e.company_id=a.company_id WHERE a.company_id=? AND a.occurred_at>=? AND a.occurred_at<? AND e.deleted_at IS NULL AND e.status='active' ORDER BY a.occurred_at`, args: [session.companyId, from.toISOString(), to.toISOString()] }),
      db.execute({ sql: `SELECT a.employee_id, a.starts_on, a.ends_on, s.name, s.start_time, s.end_time, s.grace_minutes, s.workdays FROM employee_shift_assignments a JOIN shifts s ON s.id=a.shift_id AND s.company_id=a.company_id WHERE a.company_id=? AND a.starts_on<? AND (a.ends_on IS NULL OR a.ends_on>=?) AND s.status='active' ORDER BY a.starts_on DESC`, args: [session.companyId, addDate(nextStart,1), addDate(monthStart,-1)] }),
      db.execute({ sql: `SELECT employee_id, leave_type, starts_on, ends_on FROM leave_requests WHERE company_id=? AND status='approved' AND starts_on<? AND ends_on>=?`, args: [session.companyId, nextStart, monthStart] }),
    ]);
    const events = new Map<string, Map<string, string[]>>();
    for (const event of eventResult.rows) {
      const employeeId = String(event.employee_id);
      const date = localDate(String(event.occurred_at), timezone);
      const byDate = events.get(employeeId) || new Map<string, string[]>();
      const punches = byDate.get(date) || [];
      punches.push(String(event.occurred_at)); byDate.set(date, punches); events.set(employeeId, byDate);
    }
    const assignments = new Map<string, typeof assignmentResult.rows>();
    for (const row of assignmentResult.rows) {
      const key = String(row.employee_id); const list = assignments.get(key) || [];
      list.push(row); assignments.set(key, list);
    }
    const leaves = new Map<string, typeof leaveResult.rows>();
    for (const row of leaveResult.rows) {
      const key = String(row.employee_id); const list = leaves.get(key) || [];
      list.push(row); leaves.set(key, list);
    }
    const summary = employeeResult.rows.filter(employee => !branchId || String(employee.branch_id) === branchId).map(employee => {
      const id = String(employee.id);
      const days = events.get(id) || new Map<string, string[]>();
      const employeeAssignments = assignments.get(id) || [];
      const employeeLeaves = leaves.get(id) || [];
      let grossPresenceMinutes = 0, completePresenceDays = 0, incompleteDays = 0, presentDays = 0, absentDays = 0, leaveDays = 0, daysOff = 0, unassignedDays = 0, lateDays = 0, lateMinutes = 0, earlyMinutes = 0, overtimeMinutes = 0, punchCount = 0;
      const allPunches:string[] = [];
      function shiftAt(d:string):ShiftHours {
        const a=employeeAssignments.find(x=>String(x.starts_on)<=d && (!x.ends_on||String(x.ends_on)>=d));
        if(!a)return null;
        let wd=[0,1,2,3,4];try{const parsed=JSON.parse(String(a.workdays));if(Array.isArray(parsed))wd=parsed.map(Number);}catch{}
        return wd.includes(new Date(d+"T12:00:00Z").getUTCDay())?{start_time:String(a.start_time),end_time:String(a.end_time)}:null;
      }
      for (let day = 1; day <= daysInMonth; day++) {
        const date = `${month}-${String(day).padStart(2, "0")}`;
        if (date > today) continue;
        const hiredDate = String(employee.hired_at || "").slice(0, 10);
        if (hiredDate && /^\d{4}-\d{2}-\d{2}$/.test(hiredDate) && date < hiredDate) continue;
        const leave = employeeLeaves.some(row => String(row.starts_on) <= date && String(row.ends_on) >= date);
        if (leave) { leaveDays++; continue; }
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
        const assignment = employeeAssignments.find(row => String(row.starts_on) <= date && (!row.ends_on || String(row.ends_on) >= date));
        let workdays = [0,1,2,3,4];
        try { const parsed = JSON.parse(String(assignment?.workdays || "[0,1,2,3,4]")); if (Array.isArray(parsed)) workdays = parsed.map(Number); } catch { /* use the default week */ }
        if (!workdays.includes(weekday)) { daysOff++; continue; }
        const punches = selectShiftPunches(date,shiftAt(date),shiftAt(addDate(date,-1)),shiftAt(addDate(date,1)),days,p=>minuteOfDay(p,timezone));
        allPunches.push(...punches);
        if (!assignment) { unassignedDays++; continue; }
        if (!punches.length) { absentDays++; continue; }
        presentDays++; punchCount += punches.length;
        if (assignment) {
          const metrics=shiftMetrics(date,shiftAt(date),Number(assignment.grace_minutes||0),punches,p=>localDate(p,timezone),p=>minuteOfDay(p,timezone));
          if((metrics.late??0)>0)lateDays++;
          lateMinutes+=metrics.late??0;
          if(metrics.incomplete)incompleteDays++;
          if(metrics.grossMinutes!==null){grossPresenceMinutes+=metrics.grossMinutes;completePresenceDays++;}
          earlyMinutes+=metrics.early??0;
          overtimeMinutes+=metrics.overtime??0;
        }
      }
      allPunches.sort();
      const firstPunch = allPunches[0] || "";
      const lastPunch = allPunches[allPunches.length - 1] || "";
      return { employee_code: String(employee.employee_code), employee_name: String(employee.name), branch_name: String(employee.branch_name || ""), department: String(employee.department || ""), gross_presence_minutes: completePresenceDays?grossPresenceMinutes:null, incomplete_days: incompleteDays, present_days: presentDays, absent_days: absentDays, leave_days: leaveDays, days_off: daysOff, unassigned_days: unassignedDays, late_days: lateDays, late_minutes: lateMinutes, early_leave_minutes: earlyMinutes, overtime_minutes: overtimeMinutes, punch_count: punchCount, first_punch: firstPunch, last_punch: lastPunch };
    });
    if (query.get("format") === "excel") {
      const rows: Array<Array<string | number>> = [["اسم الشركة", companyName], ["الشهر", month], ["الرقم الوظيفي", "اسم الموظف", "الفرع", "القسم", "أيام الحضور", "بصمة ناقصة", "أيام الغياب", "الإجازة", "أيام الراحة", "بدون وردية", "أيام التأخير", "دقائق التأخير", "انصراف مبكر", "إضافي", "عدد البصمات", "أول بصمة بالشهر", "آخر بصمة بالشهر", "إجمالي مدة التواجد (دقائق)"], ...summary.map(row => [row.employee_code, row.employee_name, row.branch_name, row.department, row.present_days, row.incomplete_days, row.absent_days, row.leave_days, row.days_off, row.unassigned_days, row.late_days, row.late_minutes, row.early_leave_minutes, row.overtime_minutes, row.punch_count, row.first_punch, row.last_punch, row.gross_presence_minutes ?? "—"])];
      const branchName = branchId ? String(summary[0]?.branch_name || "الفرع المحدد") : "جميع الفروع";
      const brand=await db.execute({sql:"SELECT logo_base64 FROM company_branding WHERE company_id=?",args:[session.companyId]});
      const logo=brand.rows[0]?.logo_base64?Buffer.from(String(brand.rows[0].logo_base64),"base64"):undefined;
      const workbook = monthlyXlsx(companyName,month,branchName,rows[2].map(String),rows.slice(3),logo);
      return new Response(new Uint8Array(workbook), {status:200,headers:{"content-type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","content-disposition":`attachment; filename="attendance-${month}.xlsx"`,"cache-control":"no-store"}});

    }
    return NextResponse.json({ company: companyName, month, timezone, attendance: summary });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء التقرير الشهري." }, { status: 503 }); }
}
