import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
type Context = { params: Promise<{ deviceId: string }> };
const canManage = (role: string) => ["company_admin", "hr"].includes(role);
const protocols = new Set(["zkteco_adms", "hikvision_isup", "hikvision_isapi", "manual"]);

export async function PATCH(request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الأجهزة." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  const serial = typeof body.serialNumber === "string" ? body.serialNumber.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const branchId = typeof body.branchId === "string" ? body.branchId.trim() : "";
  const protocol = typeof body.protocol === "string" ? body.protocol : "";
  if (serial.length < 2 || serial.length > 100) return NextResponse.json({ error: "الرقم التسلسلي مطلوب وبحد أقصى 100 حرف." }, { status: 400 });
  if (!branchId) return NextResponse.json({ error: "اختر فرع الجهاز." }, { status: 400 });
  if (!protocols.has(protocol)) return NextResponse.json({ error: "نوع الاتصال غير مدعوم." }, { status: 400 });
  const { deviceId } = await context.params;
  const db = getDb();
  try {
    const branch = await db.execute({ sql: "SELECT id FROM branches WHERE id=? AND company_id=? AND deleted_at IS NULL AND status='active'", args: [branchId, session.companyId] });
    if (!branch.rows.length) return NextResponse.json({ error: "الفرع المحدد غير موجود أو غير نشط." }, { status: 400 });
    const result = await db.execute({
      sql: `UPDATE devices SET serial_number=?, name=?, model=?, branch_id=?, protocol=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id=? AND company_id=? AND deleted_at IS NULL`,
      args: [serial, name || null, model || null, branchId, protocol, deviceId, session.companyId],
    });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الجهاز غير موجود." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر حفظ الجهاز.";
    return NextResponse.json({ error: message.includes("UNIQUE") ? "الرقم التسلسلي مستخدم بالفعل." : message }, { status: message.includes("UNIQUE") ? 409 : 503 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الأجهزة." }, { status: 403 });
  const { deviceId } = await context.params;
  try {
    const db = getDb();
    const result = await db.execute({ sql: "UPDATE devices SET status='disabled', deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND company_id=? AND deleted_at IS NULL", args: [deviceId, session.companyId] });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الجهاز غير موجود." }, { status: 404 });
    await db.execute({ sql: "UPDATE device_api_keys SET revoked_at=datetime('now') WHERE device_id=? AND company_id=? AND revoked_at IS NULL", args: [deviceId, session.companyId] });
    return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر أرشفة الجهاز." }, { status: 503 }); }
}
