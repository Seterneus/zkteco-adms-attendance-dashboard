import { createHmac, timingSafeEqual } from "node:crypto";
export function gatewayAuthorized(request: Request) {
  const secret = process.env.ADMS_GATEWAY_SECRET || "";
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + secret);
  return secret.length >= 32 && actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function enrollmentToken(companyId: string, deviceId: string) {
  const secret = process.env.ADMS_GATEWAY_SECRET || "";
  if (secret.length < 32) throw new Error("Gateway not configured");
  return "zt_" + createHmac("sha256", secret).update(JSON.stringify(["adms-enrollment-v1", companyId, deviceId])).digest("base64url");
}
