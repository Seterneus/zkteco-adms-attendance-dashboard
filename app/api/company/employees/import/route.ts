import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";
import { validateEmployee } from "@/lib/employee-validation";

export const runtime = "nodejs";
type Row = { employeeCode?: unknown; name?: unknown; branchCode?: unknown; email?: unknown; phone?: unknown; department?: unknown };

export async function POST(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!["company_admin", "hr"].includes(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الموظفين." }, { status: 403 });
  let body: { employees?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  if (!Array.isArray(body.employees) || body.employees.length < 1 || body.employees.length > 500) {
    return NextResponse.json({ error: "ارفع من موظف واحد إلى 500 موظف في الدفعة." }, { status: 400 });
  }

  try {
    const db = getDb();
    const branches = await db.execute({ sql: "SELECT id, code FROM branches WHERE company_id=? AND status='active' AND deleted_at IS NULL", args: [session.companyId] });
    const branchIds = new Map(branches.rows.map(row => [String(row.code).toUpperCase(), String(row.id)]));
    const existing = await db.execute({ sql: "SELECT employee_code FROM employees WHERE company_id=? AND deleted_at IS NULL", args: [session.companyId] });
    const usedCodes = new Set(existing.rows.map(row => String(row.employee_code).toUpperCase()));
    const batchCodes = new Set<string>();
    const errors: Array<{ row: number; error: string }> = [];
    const inserts: Array<{ sql: string; args: Array<string | null> }> = [];

    (body.employees as Row[]).forEach((row, index) => {
      const employeeCode = typeof row?.employeeCode === "string" ? row.employeeCode.trim() : "";
      const name = typeof row?.name === "string" ? row.name.trim() : "";
      const branchCode = typeof row?.branchCode === "string" ? row.branchCode.trim().toUpperCase() : "";
      const email = typeof row?.email === "string" ? row.email.trim().toLowerCase() : "";
      const phone = typeof row?.phone === "string" ? row.phone.trim() : "";
      const department = typeof row?.department === "string" ? row.department.trim() : "";
      const branchId = branchIds.get(branchCode) || "";
      const invalid = validateEmployee({ employeeCode, name, branchId, email });
      if (invalid) { errors.push({ row: index + 2, error: invalid }); return; }
      const key = employeeCode.toUpperCase();
      if (usedCodes.has(key) || batchCodes.has(key)) { errors.push({ row: index + 2, error: `رقم الموظف ${employeeCode} مكرر.` }); return; }
      batchCodes.add(key);
      inserts.push({
        sql: `INSERT INTO employees (id, company_id, branch_id, employee_code, name, email, phone, department) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [randomUUID(), session.companyId, branchId, employeeCode, name, email || null, phone || null, department || null],
      });
    });

    if (inserts.length) await db.batch(inserts, "write");
    return NextResponse.json({ inserted: inserts.length, rejected: errors.length, errors }, { status: errors.length ? 207 : 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر استيراد الموظفين." }, { status: 503 });
  }
}
