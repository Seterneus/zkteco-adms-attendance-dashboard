import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
const canManage = (role: string) => ["company_admin", "hr"].includes(role);
const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export async function GET() {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  try {
    const result = await getDb().execute({
      sql: `SELECT l.id, l.employee_id, e.employee_code, e.name AS employee_name, l.leave_type, l.starts_on, l.ends_on, l.status, l.note, l.created_at
            FROM leave_requests l JOIN employees e ON e.id=l.employee_id AND e.company_id=l.company_id
            WHERE l.company_id=? AND e.deleted_at IS NULL ORDER BY l.starts_on DESC, e.name COLLATE NOCASE`,
      args: [session.companyId],
    });
    return NextResponse.json({ leaves: result.rows });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تحميل الإجازات." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الإجازات." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  const employeeId = typeof body.employeeId === "string" ? body.employeeId : "";
  const leaveType = typeof body.leaveType === "string" ? body.leaveType.trim().slice(0, 40) : "";
  const startsOn = body.startsOn;
  const endsOn = body.endsOn;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
  if (!employeeId || !leaveType || leaveType.length < 2 || !validDate(startsOn) || !validDate(endsOn) || startsOn > endsOn) {
    return NextResponse.json({ error: "أدخل الموظف ونوع الإجازة وتاريخَي بداية ونهاية صحيحين." }, { status: 400 });
  }
  const db = getDb();
  try {
    const employee = await db.execute({ sql: "SELECT 1 FROM employees WHERE id=? AND company_id=? AND deleted_at IS NULL AND status='active'", args: [employeeId, session.companyId] });
    if (!employee.rows.length) return NextResponse.json({ error: "الموظف غير موجود أو غير نشط." }, { status: 404 });
    const overlap = await db.execute({
      sql: "SELECT 1 FROM leave_requests WHERE company_id=? AND employee_id=? AND status IN ('pending','approved') AND starts_on<=? AND ends_on>=? LIMIT 1",
      args: [session.companyId, employeeId, endsOn, startsOn],
    });
    if (overlap.rows.length) return NextResponse.json({ error: "توجد إجازة معلقة أو معتمدة تتداخل مع هذه المدة." }, { status: 409 });
    const id = randomUUID();
    await db.execute({
      sql: "INSERT INTO leave_requests (id, company_id, employee_id, leave_type, starts_on, ends_on, status, note) VALUES (?, ?, ?, ?, ?, ?, 'approved', ?)",
      args: [id, session.companyId, employeeId, leaveType, startsOn, endsOn, note || null],
    });
    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر حفظ الإجازة." }, { status: 503 }); }
}
