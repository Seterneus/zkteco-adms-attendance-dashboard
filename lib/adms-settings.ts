import { getDb } from "@/lib/db";

export type AdmsSettings = { domain: string; port: number; deviceLimit: number | null };

export async function readAdmsSettings(companyId: string): Promise<AdmsSettings | null> {
  const { rows } = await getDb().execute({
    sql: "SELECT domain, port, device_limit FROM company_adms_settings WHERE company_id=?",
    args: [companyId],
  });
  const row = rows[0];
  return row ? { domain: String(row.domain), port: Number(row.port), deviceLimit: row.device_limit === null ? null : Number(row.device_limit) } : null;
}

export function validateAdmsSettings(body: Record<string, unknown>): AdmsSettings {
  const domain = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
  if (domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) throw new Error("أدخل دومين صالحًا بدون https أو مسار.");
  const port = Number(body.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("البورت يجب أن يكون من 1 إلى 65535.");
  const deviceLimit = body.deviceLimit === "" || body.deviceLimit === null ? null : Number(body.deviceLimit);
  if (deviceLimit !== null && (!Number.isInteger(deviceLimit) || deviceLimit < 1 || deviceLimit > 100000)) throw new Error("حدد عدد الأجهزة أو اتركه فارغًا لعدم وضع حد.");
  return { domain, port, deviceLimit };
}
