import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";
import { employeeError, validateEmployee } from "@/lib/employee-validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ employeeId: string }> };

export async function PATCH(request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!["company_admin", "hr"].includes(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الموظفين." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  const employeeCode = typeof body.employeeCode === "string" ? body.employeeCode.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const branchId = typeof body.branchId === "string" ? body.branchId.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const department = typeof body.department === "string" ? body.department.trim() : "";
  const invalid = validateEmployee({ employeeCode, name, branchId, email });
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
  const { employeeId } = await context.params;
  const db = getDb();
  try {
    const branch = await db.execute({ sql: "SELECT id FROM branches WHERE id=? AND company_id=? AND deleted_at IS NULL AND status='active'", args: [branchId, session.companyId] });
    if (!branch.rows.length) return NextResponse.json({ error: "الفرع غير موجود أو غير نشط." }, { status: 400 });
    const result = await db.execute({
      sql: `UPDATE employees SET employee_code=?, name=?, email=?, phone=?, department=?, branch_id=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id=? AND company_id=? AND deleted_at IS NULL`,
      args: [employeeCode, name, email || null, phone || null, department || null, branchId, employeeId, session.companyId],
    });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الموظف غير موجود." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return employeeError(error); }
}

export async function DELETE(_request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!["company_admin", "hr"].includes(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الموظفين." }, { status: 403 });
  const { employeeId } = await context.params;
  try {
    const result = await getDb().execute({
      sql: `UPDATE employees SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), status='archived', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id=? AND company_id=? AND deleted_at IS NULL`,
      args: [employeeId, session.companyId],
    });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الموظف غير موجود." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return employeeError(error); }
}
