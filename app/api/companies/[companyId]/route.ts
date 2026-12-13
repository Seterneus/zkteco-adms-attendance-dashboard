import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isPlatformAdmin } from "@/lib/session";
import { hashPassword } from "@/lib/company-auth";

export const runtime = "nodejs";

const plans = new Set(["trial", "starter", "business", "enterprise"]);

export async function PATCH(request: Request, context: { params: Promise<{ companyId: string }> }) {
  if (!(await isPlatformAdmin())) return NextResponse.json({ error: "يلزم تسجيل دخول مسؤول المنصة." }, { status: 401 });
  const { companyId } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صحيحة." }, { status: 400 }); }

  const licenseEndsOn = typeof body.licenseEndsOn === "string" ? body.licenseEndsOn : undefined;
  const companyStatus = body.status;
  if (companyStatus !== undefined && !["active","suspended"].includes(String(companyStatus))) return NextResponse.json({ error: "حالة الاشتراك غير صالحة." }, { status: 400 });
  if (licenseEndsOn && (!/^\d{4}-\d{2}-\d{2}$/.test(licenseEndsOn) || !Number.isFinite(Date.parse(licenseEndsOn)) || new Date(licenseEndsOn).toISOString().slice(0,10) !== licenseEndsOn)) return NextResponse.json({ error: "تاريخ انتهاء الاشتراك غير صالح." }, { status: 400 });
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const country = typeof body.country === "string" ? body.country.trim() : "";
  const timezone = typeof body.timezone === "string" ? body.timezone.trim() : "";
  const plan = typeof body.plan === "string" ? body.plan : "";
  const branchName = typeof body.branchName === "string" ? body.branchName.trim() : "";
  const branchCity = typeof body.branchCity === "string" ? body.branchCity.trim() : "";
  const adminName = typeof body.adminName === "string" ? body.adminName.trim() : "";
  const adminEmail = typeof body.adminEmail === "string" ? body.adminEmail.trim().toLowerCase() : "";
  const adminPassword = typeof body.adminPassword === "string" ? body.adminPassword : "";

  if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "اسم الشركة مطلوب، وبحد أقصى 120 حرفًا." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "البريد الإلكتروني للشركة غير صالح." }, { status: 400 });
  if (country.length < 2 || country.length > 100) return NextResponse.json({ error: "أدخل اسم الدولة." }, { status: 400 });
  if (branchName.length < 2 || branchName.length > 120) return NextResponse.json({ error: "اسم الفرع الرئيسي مطلوب." }, { status: 400 });
  if (adminName.length < 2 || adminName.length > 120) return NextResponse.json({ error: "اسم مسؤول الشركة مطلوب." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) return NextResponse.json({ error: "بريد مسؤول الشركة غير صالح." }, { status: 400 });
  if (!plans.has(plan)) return NextResponse.json({ error: "الباقة المحددة غير صالحة." }, { status: 400 });
  if (adminPassword && (adminPassword.length < 8 || adminPassword.length > 128)) return NextResponse.json({ error: "كلمة المرور الجديدة يجب أن تكون من 8 إلى 128 حرفًا." }, { status: 400 });
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); }
  catch { return NextResponse.json({ error: "المنطقة الزمنية غير صالحة." }, { status: 400 }); }

  try {
    const db = getDb();
    const exists = await db.execute({ sql: "SELECT id FROM companies WHERE id=? AND deleted_at IS NULL", args: [companyId] });
    if (!exists.rows.length) return NextResponse.json({ error: "الشركة غير موجودة." }, { status: 404 });
    const updates = [
      { sql: `UPDATE companies SET name=?, email=?, phone=?, country=?, timezone=?, plan=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND deleted_at IS NULL`, args: [name, email || null, phone || null, country, timezone, plan, companyId] },
      { sql: `UPDATE branches SET name=?, city=?, timezone=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(SELECT id FROM branches WHERE company_id=? AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1) AND company_id=?`, args: [branchName, branchCity || null, timezone, companyId, companyId] },
      { sql: `UPDATE users SET name=?, email=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(SELECT id FROM users WHERE company_id=? AND role='company_admin' AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1) AND company_id=?`, args: [adminName, adminEmail, companyId, companyId] },
    ];
    if (adminPassword) {
      updates.push({
        sql: `UPDATE users SET password_hash=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(SELECT id FROM users WHERE company_id=? AND role='company_admin' AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1) AND company_id=?`,
        args: [hashPassword(adminPassword), companyId, companyId],
      });
    }
    if (companyStatus !== undefined || licenseEndsOn !== undefined) {
      updates.push({ sql: "UPDATE companies SET status=coalesce(?,status), trial_ends_at=CASE WHEN ? THEN ? ELSE trial_ends_at END WHERE id=? AND deleted_at IS NULL", args: [typeof companyStatus === "string" ? companyStatus : null, licenseEndsOn !== undefined ? "1" : "0", licenseEndsOn ? licenseEndsOn + "T23:59:59.999Z" : null, companyId] });
      updates.push({ sql: "INSERT INTO audit_logs (id,company_id,action,entity_type,entity_id,metadata) VALUES (?,?,'subscription.manual_update','company',?,?)", args: [randomUUID(),companyId,companyId,JSON.stringify({status:companyStatus,licenseEndsOn,plan})] });
    }
    await db.batch(updates, "write");
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر حفظ بيانات الشركة.";
    if (message.includes("UNIQUE")) return NextResponse.json({ error: "بريد مسؤول الشركة مستخدم بالفعل داخل هذه الشركة." }, { status: 409 });
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
