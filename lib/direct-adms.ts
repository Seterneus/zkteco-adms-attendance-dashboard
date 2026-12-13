import { getDb } from "@/lib/db";
import { createHash } from "node:crypto";

const reply = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function directAdms(request: Request) {
  const url = new URL(request.url);
  const serial = url.searchParams.get("SN") || "";
  if (!/^[A-Za-z0-9._-]{2,100}$/.test(serial)) return reply("ERR: SERIAL", 400);
  // Discovery never authenticates a terminal or authorizes attendance ingestion.
  if (request.method !== "GET") return reply("ERR: DIRECT INGEST NOT ENABLED", 403);
  try {
    const db = getDb();
    const result = await db.execute({
      sql: `INSERT INTO direct_adms_inbox(serial)
        SELECT ? WHERE EXISTS (SELECT 1 FROM direct_adms_inbox WHERE serial=?)
        OR (SELECT COUNT(*) FROM direct_adms_inbox)<200
        ON CONFLICT(serial) DO UPDATE SET last_seen=strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      args: [serial,serial]
    });
    if (!result.rowsAffected) return reply("ERR: DISCOVERY LIMIT", 429);
    const token = request.headers.get("authorization")?.match(/^Bearer (.{30,200})$/i)?.[1];
    if (token) {
      const found = await db.execute({sql:`SELECT d.id,d.company_id FROM device_api_keys k JOIN devices d ON d.id=k.device_id AND d.company_id=k.company_id JOIN companies c ON c.id=d.company_id WHERE k.token_hash=? AND k.revoked_at IS NULL AND d.serial_number=? AND d.protocol='zkteco_adms' AND d.deleted_at IS NULL AND d.status!='disabled' AND c.status='active' AND c.deleted_at IS NULL`,args:[createHash("sha256").update(token).digest("hex"),serial]});
      if (found.rows.length===1) return reply("ERR: DIRECT INGEST NOT ENABLED",403);
    }
    return reply("ERR: UNVERIFIED DEVICE",403);
  } catch { return reply("ERR: DISCOVERY UNAVAILABLE",503); }
}
