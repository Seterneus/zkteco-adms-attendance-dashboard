import type { getDb } from "@/lib/db";

export function localDate(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function localMidnightUtc(date: string, timezone: string) {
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

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function minuteOfDay(value: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return Number(values.hour) * 60 + Number(values.minute);
}

export async function dailyAttendance(db: ReturnType<typeof getDb>, companyId: string, timezone: string, date: string) {
  const start = localMidnightUtc(date, timezone);
  const [year, month, day] = date.split("-").map(Number);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  const end = localMidnightUtc(nextDate, timezone);
  const result = await db.execute({
    sql: `SELECT e.id AS employee_id, e.employee_code, e.name AS employee_name, e.department, e.status,
          b.id AS branch_id, b.name AS branch_name, MIN(a.occurred_at) AS first_punch, MAX(a.occurred_at) AS last_punch,
          COUNT(DISTINCT a.id) AS punch_count, sh.id AS shift_id, sh.name AS shift_name,
          sh.start_time AS shift_start, sh.end_time AS shift_end, sh.grace_minutes,
          sh.workdays, lr.leave_type
          FROM employees e
          LEFT JOIN attendance_events a ON a.employee_id=e.id AND a.company_id=e.company_id AND a.occurred_at>=? AND a.occurred_at<?
          LEFT JOIN branches b ON b.id=e.branch_id AND b.company_id=e.company_id
          LEFT JOIN employee_shift_assignments esa ON esa.id=(SELECT x.id FROM employee_shift_assignments x WHERE x.employee_id=e.id AND x.company_id=e.company_id AND x.starts_on<=? AND (x.ends_on IS NULL OR x.ends_on>=?) ORDER BY x.starts_on DESC,x.id LIMIT 1)
          LEFT JOIN shifts sh ON sh.id=esa.shift_id AND sh.company_id=esa.company_id AND sh.status='active'
          LEFT JOIN leave_requests lr ON lr.id=(SELECT l.id FROM leave_requests l WHERE l.employee_id=e.id AND l.company_id=e.company_id AND l.status='approved' AND l.starts_on<=? AND l.ends_on>=? ORDER BY l.starts_on DESC,l.id LIMIT 1)
          WHERE e.company_id=? AND e.deleted_at IS NULL AND e.status='active'
          GROUP BY e.id, e.employee_code, e.name, e.department, e.status, b.id, b.name, sh.id, sh.name, sh.start_time, sh.end_time, sh.grace_minutes, sh.workdays, lr.leave_type
          ORDER BY b.name COLLATE NOCASE, e.name COLLATE NOCASE`,
    args: [start.toISOString(), end.toISOString(), date, date, date, date, companyId],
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
      if (Number(row.punch_count) >= 2 && row.first_punch !== row.last_punch) {
        earlyLeaveMinutes = Math.max(0, scheduledEnd - last);
        overtimeMinutes = Math.max(0, last - scheduledEnd);
      }
    }
    const status = leaveType ? "leave" : !isWorkday ? "day_off" : !hasShift ? "unassigned" : hasPunches ? "present" : "absent";
    return { ...row, last_punch: Number(row.punch_count) < 2 || row.first_punch === row.last_punch ? null : row.last_punch, incomplete_punch: hasPunches && (Number(row.punch_count) < 2 || row.first_punch === row.last_punch), branch_id: row.branch_id, shift_id: row.shift_id, shift_start: row.shift_start, shift_end: row.shift_end, punch_count: Number(row.punch_count), status, is_workday: isWorkday, late_minutes: lateMinutes, early_leave_minutes: earlyLeaveMinutes, overtime_minutes: overtimeMinutes };
  });
  return attendance;
}
