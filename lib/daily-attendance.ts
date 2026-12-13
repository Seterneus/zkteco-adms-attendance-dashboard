import { addDate, selectShiftPunches, shiftMetrics, type ShiftHours } from "@/lib/shift-window";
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
  const previousDate=addDate(date,-1);
  const nextEnd=localMidnightUtc(addDate(date,2),timezone);
  const [events, adjacent] = await Promise.all([
    db.execute({sql:"SELECT employee_id,occurred_at FROM attendance_events WHERE company_id=? AND occurred_at>=? AND occurred_at<? ORDER BY occurred_at",args:[companyId,start.toISOString(),nextEnd.toISOString()]}),
    db.execute({sql:`SELECT a.employee_id,a.starts_on,a.ends_on,s.start_time,s.end_time,s.workdays FROM employee_shift_assignments a JOIN shifts s ON s.id=a.shift_id AND s.company_id=a.company_id WHERE a.company_id=? AND a.starts_on<=? AND (a.ends_on IS NULL OR a.ends_on>=?) AND s.status='active' ORDER BY a.starts_on DESC,a.id DESC`,args:[companyId,nextDate,previousDate]})
  ]);
  const punchesByEmployee=new Map<string,Map<string,string[]>>();
  for(const event of events.rows){
    const id=String(event.employee_id), stamp=String(event.occurred_at), day=localDate(new Date(stamp),timezone);
    const map=punchesByEmployee.get(id)??new Map<string,string[]>();
    const list=map.get(day)??[];list.push(stamp);map.set(day,list);punchesByEmployee.set(id,map);
  }
  const assignments=new Map<string,typeof adjacent.rows>();
  for(const a of adjacent.rows){const id=String(a.employee_id),list=assignments.get(id)??[];list.push(a);assignments.set(id,list);}
  function shiftAt(id:string,d:string):ShiftHours {
    const a=assignments.get(id)?.find(x=>String(x.starts_on)<=d && (!x.ends_on||String(x.ends_on)>=d));
    if(!a)return null;
    let days=[0,1,2,3,4];try{const parsed=JSON.parse(String(a.workdays));if(Array.isArray(parsed))days=parsed.map(Number);}catch{}
    if(!days.includes(new Date(d+"T12:00:00Z").getUTCDay()))return null;
    return {start_time:String(a.start_time),end_time:String(a.end_time)};
  }
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const attendance = result.rows.map(row => {
    const id=String(row.employee_id);
    const leaveType = row.leave_type ? String(row.leave_type) : null;
    let workdays = [0, 1, 2, 3, 4];
    try { const parsed = JSON.parse(String(row.workdays || "[0,1,2,3,4]")); if (Array.isArray(parsed)) workdays = parsed.map(Number); } catch { /* use the default work week */ }
    const isWorkday = workdays.includes(weekday);
    const hasShift = Boolean(row.shift_id);
    const current=shiftAt(id,date);
    const punches=selectShiftPunches(date,current,shiftAt(id,previousDate),shiftAt(id,nextDate),punchesByEmployee.get(id)??new Map(),p=>minuteOfDay(p,timezone));
    const metrics=shiftMetrics(date,current,Number(row.grace_minutes||0),punches,p=>localDate(new Date(p),timezone),p=>minuteOfDay(p,timezone));
    const hasPunches=metrics.count>0;
    const status = leaveType ? "leave" : !isWorkday ? "day_off" : !hasShift ? "unassigned" : hasPunches ? "present" : "absent";
    return { ...row, branch_id: row.branch_id, shift_id: row.shift_id, shift_start: row.shift_start, shift_end: row.shift_end, employee_id: row.employee_id, first_punch: metrics.first, last_punch: metrics.last, incomplete_punch: metrics.incomplete, punch_count: metrics.count, status, is_workday: isWorkday, late_minutes: metrics.late, early_leave_minutes: metrics.early, overtime_minutes: metrics.overtime, gross_presence_minutes: metrics.grossMinutes };
  });
  return attendance;
}
