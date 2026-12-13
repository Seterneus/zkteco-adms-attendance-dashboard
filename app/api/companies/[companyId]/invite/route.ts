import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isPlatformAdmin } from "@/lib/session";
import { sendActivationEmail } from "@/lib/activation-email";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ companyId: string }> }) {
  if (!(await isPlatformAdmin())) return NextResponse.json({ error: "تعذر تفعيل الحساب." }, { status: 401 });
  const { companyId } = await context.params;
  const db = getDb();
  try {
    const result = await db.execute({
      sql: `SELECT u.id, u.name, u.email, u.status FROM users u JOIN companies c ON c.id=u.company_id WHERE u.company_id=? AND u.role='company_admin' AND u.deleted_at IS NULL AND c.status='active' ORDER BY u.created_at ASC LIMIT 1`,
      args: [companyId],
    });
    const admin = result.rows[0];
    if (!admin) return NextResponse.json({ error: "تعذر إتمام الطلب. تحقق من البيانات والصلاحيات ثم أعد المحاولة." }, { status: 404 });
    if (admin.status !== "invited") return NextResponse.json({ error: "لم يتم العثور على مسؤول الشركة." }, { status: 409 });
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    const statements = [
      { sql: `UPDATE user_invitations SET used_at=datetime('now') WHERE company_id=? AND user_id=? AND used_at IS NULL`, args: [companyId, admin.id] },
      { sql: `INSERT INTO user_invitations (id, company_id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?, datetime('now', '+7 days'))`, args: [randomUUID(), companyId, admin.id, hash] },
    ];
    await db.batch(statements, "write");
    const activationPath = `/activate?token=${token}`;
    const activationUrl = new URL(activationPath, _request.url).toString();
    const emailDelivery = await sendActivationEmail({ email: String(admin.email), name: String(admin.name), activationUrl }).catch(() => ({ sent: false as const, reason: "provider_error" as const }));
    return NextResponse.json({ activationPath, admin: { name: admin.name, email: admin.email }, emailSent: emailDelivery.sent });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تفعيل الحساب." }, { status: 503 });
  }
}
