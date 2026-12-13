import { NextResponse } from "next/server";
import { isIP } from "node:net";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { gatewayAuthorized, enrollmentToken } from "@/lib/adms-enrollment";
export const runtime = "nodejs";
export async function POST(request: Request) {
  if (!gatewayAuthorized(request)) return NextResponse.json({ error: "Unauthorized gateway" }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const domain = typeof body?.domain === "string" ? body.domain.toLowerCase().trim() : "";
  const serial = typeof body?.serial === "string" ? body.serial.trim() : "";
  const sourceIp = typeof body?.sourceIp === "string" ? body.sourceIp : "";
  const port = Number(body?.port);
  if (!/^[A-Za-z0-9._-]{2,100}$/.test(serial) || !isIP(sourceIp) || !domain || domain.length > 253 || !Number.isInteger(port)) return NextResponse.json({ error: "Invalid device identity" }, { status: 400 });
  try {
    const db = getDb();
    const match = await db.execute({ sql: "SELECT c.id,c.timezone FROM company_adms_settings s JOIN companies c ON c.id=s.company_id WHERE s.domain=? AND s.port=? AND c.status='active' AND c.deleted_at IS NULL AND (c.trial_ends_at IS NULL OR julianday(c.trial_ends_at)>=julianday('now'))", args: [domain,port] });
    if (!match.rows.length) return NextResponse.json({ error: "Unknown gateway route" }, { status: 404 });
    const companyId = String(match.rows[0].id);
    await db.execute({ sql: `INSERT INTO adms_discoveries(company_id,serial,source_ip,domain,port)
      SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM adms_discoveries WHERE company_id=? AND device_id IS NULL)<200
      ON CONFLICT(company_id,serial) DO UPDATE SET last_seen=strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE source_ip=excluded.source_ip AND domain=excluded.domain AND port=excluded.port`, args: [companyId,serial,sourceIp,domain,port,companyId] });
    const result = await db.execute({ sql: "SELECT a.device_id,d.status,d.deleted_at FROM adms_discoveries a LEFT JOIN devices d ON d.id=a.device_id AND d.company_id=a.company_id WHERE a.company_id=? AND a.serial=? AND a.source_ip=? AND a.domain=? AND a.port=?", args: [companyId,serial,sourceIp,domain,port] });
    const row = result.rows[0];
    if (!row) return NextResponse.json({ error: "Identity conflict or discovery limit" }, { status: 409 });
    if (!row.device_id) return NextResponse.json({ state: "pending" });
    if (row.deleted_at || row.status === "disabled" || !row.status) return NextResponse.json({ error: "Device disabled" }, { status: 403 });
    const token = enrollmentToken(companyId,String(row.device_id));
    const key = await db.execute({ sql: "SELECT 1 FROM device_api_keys WHERE company_id=? AND device_id=? AND token_hash=? AND revoked_at IS NULL", args: [companyId,String(row.device_id),createHash("sha256").update(token).digest("hex")] });
    if (!key.rows.length) return NextResponse.json({ error: "Device key unavailable" }, { status: 403 });
    await db.execute({sql:"UPDATE devices SET last_seen_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),status='online' WHERE id=? AND company_id=? AND status!='disabled' AND deleted_at IS NULL",args:[String(row.device_id),companyId]});
    return NextResponse.json({ state: "approved", token, timezone: String(match.rows[0].timezone) });
  } catch { return NextResponse.json({ error: "Discovery unavailable" }, { status: 503 }); }
}
