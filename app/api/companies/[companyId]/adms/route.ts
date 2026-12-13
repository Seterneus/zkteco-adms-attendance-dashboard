import { NextResponse } from "next/server";
import { isPlatformAdmin } from "@/lib/session";
import { getDb } from "@/lib/db";
import { readAdmsSettings, validateAdmsSettings } from "@/lib/adms-settings";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
type Context = { params: Promise<{ companyId: string }> };

export async function GET(_: Request, context: Context) {
  if (!(await isPlatformAdmin())) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  const { companyId } = await context.params;
  try {
    return NextResponse.json({ settings: await readAdmsSettings(companyId) });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل إعدادات الربط." }, { status: 503 });
  }
}

export async function PUT(request: Request, context: Context) {
  if (!(await isPlatformAdmin())) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  // Same-origin mutation; the platform admin session is cookie based.
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "مصدر الطلب غير صالح." }, { status: 403 });
  const { companyId } = await context.params;
  let settings;
  try { settings = validateAdmsSettings(await request.json()); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "بيانات غير صالحة." }, { status: 400 }); }
  try {
    const db = getDb();
    const exists = await db.execute({ sql: "SELECT id FROM companies WHERE id=? AND deleted_at IS NULL", args: [companyId] });
    if (!exists.rows.length) return NextResponse.json({ error: "الشركة غير موجودة." }, { status: 404 });
    await db.batch([
      { sql: "INSERT INTO company_adms_settings(company_id,domain,port,device_limit) VALUES (?,?,?,?) ON CONFLICT(company_id) DO UPDATE SET domain=excluded.domain,port=excluded.port,device_limit=excluded.device_limit", args: [companyId, settings.domain, settings.port, settings.deviceLimit] },
      { sql: "INSERT INTO audit_logs(id,company_id,action,entity_type,entity_id,metadata) VALUES (?,?,'adms.settings_update','company',?,?)", args: [randomUUID(),companyId,companyId,JSON.stringify(settings)] }
    ], "write");
    return NextResponse.json({ settings });
  } catch (error) {
    return NextResponse.json({ error: String(error).includes("UNIQUE") ? "هذا الدومين مخصص لشركة أخرى." : "تعذر حفظ الإعدادات." }, { status: String(error).includes("UNIQUE") ? 409 : 503 });
  }
}
