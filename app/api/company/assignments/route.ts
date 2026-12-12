import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
const canManage = (role: string) => ["company_admin", "hr"].includes(role);
const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export async function POST(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لتعيين الورديات." }, { status: 403 });
  let body: { employeeId?: unknown; shiftId?: unknown; startsOn?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  const employeeId = typeof body.employeeId === "string" ? body.employeeId : "";
  const shiftId = typeof body.shiftId === "string" ? body.shiftId : "";
  if (!employeeId || !validDate(body.startsOn)) return NextResponse.json({ error: "اختر موظفًا وتاريخ بداية صحيحًا." }, { status: 400 });
  const startsOn = body.startsOn;
  if (shiftId) {
    const available = await getDb().execute({
      sql: `SELECT 1 FROM employees e JOIN shifts s ON s.id=? AND s.company_id=e.company_id AND s.status='active'
            WHERE e.id=? AND e.company_id=? AND e.deleted_at IS NULL AND e.status='active'`,
      args: [shiftId, employeeId, session.companyId],
    });
    if (!available.rows.length) return NextResponse.json({ error: "الموظف أو الوردية غير موجودة أو غير نشطة." }, { status: 404 });
  }
  try {
    const db = getDb();
    const active = await db.execute({ sql: "SELECT id, starts_on FROM employee_shift_assignments WHERE company_id=? AND employee_id=? AND ends_on IS NULL ORDER BY starts_on DESC LIMIT 1", args: [session.companyId, employeeId] });
    const current = active.rows[0];
    if (current && String(current.starts_on) > startsOn) return NextResponse.json({ error: "تاريخ البداية أقدم من آخر تعيين للموظف." }, { status: 409 });
    if (current && String(current.starts_on) === startsOn) {
      if (!shiftId) await db.execute({ sql: "DELETE FROM employee_shift_assignments WHERE id=? AND company_id=?", args: [String(current.id), session.companyId] });
      else await db.execute({ sql: "UPDATE employee_shift_assignments SET shift_id=? WHERE id=? AND company_id=?", args: [shiftId, String(current.id), session.companyId] });
    } else if (current) {
      const previousDay = new Date(`${startsOn}T00:00:00Z`);
      previousDay.setUTCDate(previousDay.getUTCDate() - 1);
      const statements: Array<{ sql: string; args: Array<string> }> = [
        { sql: "UPDATE employee_shift_assignments SET ends_on=? WHERE id=? AND company_id=?", args: [previousDay.toISOString().slice(0, 10), String(current.id), session.companyId] },
      ];
      if (shiftId) statements.push({ sql: "INSERT INTO employee_shift_assignments (id, company_id, employee_id, shift_id, starts_on) VALUES (?, ?, ?, ?, ?)", args: [randomUUID(), session.companyId, employeeId, shiftId, startsOn] });
      await db.batch(statements, "write");
    } else if (shiftId) {
      await db.execute({ sql: "INSERT INTO employee_shift_assignments (id, company_id, employee_id, shift_id, starts_on) VALUES (?, ?, ?, ?, ?)", args: [randomUUID(), session.companyId, employeeId, shiftId, startsOn] });
    }
    return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر حفظ تعيين الوردية." }, { status: 503 }); }
}
