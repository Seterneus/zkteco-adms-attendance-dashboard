import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";
import { employeeError, validateEmployee } from "@/lib/employee-validation";

export const runtime = "nodejs";

export async function GET() {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  try {
    const company = await getDb().execute({ sql: "SELECT timezone FROM companies WHERE id=? AND status='active'", args: [session.companyId] });
    const timezone = String(company.rows[0]?.timezone || "Asia/Riyadh");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const result = await getDb().execute({
      sql: `SELECT e.id, e.employee_code, e.name, e.email, e.phone, e.department, e.status, e.hired_at,
            coalesce(p.verify_mode,'device_default') AS verify_mode, coalesce(p.device_privilege,'employee') AS device_privilege,
            b.id AS branch_id, b.name AS branch_name, sh.id AS shift_id, sh.name AS shift_name
            FROM employees e LEFT JOIN branches b ON b.id=e.branch_id AND b.company_id=e.company_id
            LEFT JOIN employee_device_policy p ON p.employee_id=e.id AND p.company_id=e.company_id
            LEFT JOIN employee_shift_assignments esa ON esa.employee_id=e.id AND esa.company_id=e.company_id AND esa.starts_on<=? AND (esa.ends_on IS NULL OR esa.ends_on>=?)
            LEFT JOIN shifts sh ON sh.id=esa.shift_id AND sh.company_id=esa.company_id AND sh.status='active'
            JOIN companies c ON c.id=e.company_id
            WHERE e.company_id=? AND e.deleted_at IS NULL AND c.status='active'
            ORDER BY e.name COLLATE NOCASE`,
      args: [today, today, session.companyId],
    });
    return NextResponse.json({ employees: result.rows });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تحميل الموظفين." }, { status: 503 });
  }
}

export async function POST(request: Request) {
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

  const db = getDb();
  try {
    const branch = await db.execute({
      sql: `SELECT id FROM branches WHERE id=? AND company_id=? AND deleted_at IS NULL AND status='active'`,
      args: [branchId, session.companyId],
    });
    if (!branch.rows.length) return NextResponse.json({ error: "الفرع غير موجود أو غير نشط." }, { status: 400 });
    const id = randomUUID();
    await db.execute({
      sql: `INSERT INTO employees (id, company_id, branch_id, employee_code, name, email, phone, department)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, session.companyId, branchId, employeeCode, name, email || null, phone || null, department || null],
    });
    const branchResult = await db.execute({ sql: `SELECT name FROM branches WHERE id=? AND company_id=?`, args: [branchId, session.companyId] });
    return NextResponse.json({ employee: { id, employee_code: employeeCode, name, email: email || null, phone: phone || null, department: department || null, status: "active", branch_id: branchId, branch_name: branchResult.rows[0]?.name } }, { status: 201 });
  } catch (error) {
    return employeeError(error);
  }
}
