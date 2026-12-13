import { NextResponse } from "next/server";
import { randomUUID, createHash } from "node:crypto";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";
import { enrollmentToken } from "@/lib/adms-enrollment";
export const runtime = "nodejs";
export async function GET() {
  const session = await getCompanySession();
  if (!session || !["company_admin","hr"].includes(session.role)) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  try {
    const db = getDb();
    const result = await db.execute({ sql: "SELECT a.serial,a.source_ip,a.last_seen FROM adms_discoveries a JOIN company_adms_settings s ON s.company_id=a.company_id AND s.domain=a.domain AND s.port=a.port WHERE a.company_id=? AND a.device_id IS NULL ORDER BY a.last_seen DESC LIMIT 200", args: [session.companyId] });
    return NextResponse.json({ discoveries: result.rows });
  } catch { return NextResponse.json({ error: "تعذر تحميل الأجهزة المكتشفة" }, { status: 503 }); }
}
export async function POST(request: Request) {
  const session = await getCompanySession();
  if (!session || !["company_admin","hr"].includes(session.role)) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "مصدر الطلب غير صالح" }, { status: 403 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 }); }
  const serial = typeof body?.serial === "string" ? body.serial : "";
  const branchId = typeof body?.branchId === "string" ? body.branchId : "";
  if (!serial || !branchId) return NextResponse.json({ error: "اختر الجهاز والفرع" }, { status: 400 });
  try {
    const companyId = session.companyId;
    const id = randomUUID();
    const tokenHash = createHash("sha256").update(enrollmentToken(companyId,id)).digest("hex");
    const db = getDb();
    const result = await db.batch([
      {sql:`INSERT INTO devices(id,company_id,branch_id,serial_number,name,protocol)
       SELECT ?,a.company_id,b.id,a.serial,'ZKTeco '||a.serial,'zkteco_adms'
       FROM adms_discoveries a JOIN company_adms_settings s ON s.company_id=a.company_id AND s.domain=a.domain AND s.port=a.port
       JOIN branches b ON b.company_id=a.company_id AND b.id=? AND b.status='active' AND b.deleted_at IS NULL
       WHERE a.company_id=? AND a.serial=? AND a.device_id IS NULL
       AND (s.device_limit IS NULL OR s.device_limit>(SELECT COUNT(*) FROM devices d WHERE d.company_id=a.company_id AND d.deleted_at IS NULL))
       AND NOT EXISTS(SELECT 1 FROM devices d WHERE d.company_id=a.company_id AND d.serial_number=a.serial)`,args:[id,branchId,companyId,serial]},
      {sql:"INSERT INTO device_api_keys(id,company_id,device_id,token_hash) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM devices WHERE id=? AND company_id=?)",args:[randomUUID(),companyId,id,tokenHash,id,companyId]},
      {sql:"UPDATE adms_discoveries SET device_id=? WHERE company_id=? AND serial=? AND device_id IS NULL AND EXISTS(SELECT 1 FROM devices WHERE id=? AND company_id=?)",args:[id,companyId,serial,id,companyId]}
    ],"write");
    if (!result[0].rowsAffected) return NextResponse.json({ error: "تعذر اعتماد الجهاز: تحقق من الفرع والحد الأقصى وعدم التسجيل السابق" }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "تعذر اعتماد الجهاز أو إعداد البوابة غير مكتمل" }, { status: 503 }); }
}
