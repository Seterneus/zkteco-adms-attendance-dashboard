import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
type Context = { params: Promise<{ branchId: string }> };
const canManage = (role: string) => ["company_admin", "hr"].includes(role);

export async function PATCH(request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الفروع." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24) : "";
  const city = typeof body.city === "string" ? body.city.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const timezone = typeof body.timezone === "string" ? body.timezone.trim() : "";
  if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "اسم الفرع مطلوب، من حرفين إلى 120 حرفًا." }, { status: 400 });
  if (!code) return NextResponse.json({ error: "رمز الفرع مطلوب." }, { status: 400 });
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); } catch { return NextResponse.json({ error: "المنطقة الزمنية غير صحيحة." }, { status: 400 }); }
  const { branchId } = await context.params;
  try {
    const result = await getDb().execute({
      sql: `UPDATE branches SET name=?, code=?, city=?, address=?, timezone=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id=? AND company_id=? AND deleted_at IS NULL`,
      args: [name, code, city || null, address || null, timezone, branchId, session.companyId],
    });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الفرع غير موجود." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر حفظ الفرع.";
    return NextResponse.json({ error: message.includes("UNIQUE") ? "رمز الفرع مستخدم بالفعل." : message }, { status: message.includes("UNIQUE") ? 409 : 503 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الفروع." }, { status: 403 });
  const { branchId } = await context.params;
  const db = getDb();
  try {
    const counts = await db.execute({
      sql: `SELECT (SELECT COUNT(*) FROM employees WHERE branch_id=? AND company_id=? AND deleted_at IS NULL) AS employees,
                   (SELECT COUNT(*) FROM devices WHERE branch_id=? AND company_id=? AND deleted_at IS NULL) AS devices`,
      args: [branchId, session.companyId, branchId, session.companyId],
    });
    const row = counts.rows[0];
    if (!row) return NextResponse.json({ error: "الفرع غير موجود." }, { status: 404 });
    if (Number(row.employees) || Number(row.devices)) return NextResponse.json({ error: "انقل الموظفين والأجهزة إلى فرع آخر قبل أرشفة هذا الفرع." }, { status: 409 });
    const result = await db.execute({ sql: "UPDATE branches SET status='archived', deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND company_id=? AND deleted_at IS NULL", args: [branchId, session.companyId] });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الفرع غير موجود." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر أرشفة الفرع." }, { status: 503 }); }
}
