import { NextResponse } from "next/server";
import { checkPassword, companySessionCookie, issueCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { email?: unknown; password?: unknown; company?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  if (typeof body.email !== "string" || typeof body.password !== "string" || typeof body.company !== "string") return NextResponse.json({ error: "أدخل رمز الشركة والبريد الإلكتروني وكلمة المرور." }, { status: 400 });
  try {
    const result = await getDb().execute({
      sql: `SELECT u.id, u.company_id, u.role, u.password_hash FROM users u JOIN companies c ON c.id=u.company_id
            WHERE c.slug=? AND lower(u.email)=lower(?) AND u.status='active' AND u.deleted_at IS NULL AND c.status='active' AND c.deleted_at IS NULL AND (c.trial_ends_at IS NULL OR julianday(c.trial_ends_at)>=julianday('now')) LIMIT 1`,
      args: [body.company.trim(), body.email.trim()],
    });
    const user = result.rows[0];
    if (!user || !checkPassword(body.password, user.password_hash ? String(user.password_hash) : null)) return NextResponse.json({ error: "بيانات تسجيل الدخول غير صحيحة." }, { status: 401 });
    const session = issueCompanySession(String(user.id), String(user.company_id), String(user.role));
    const response = NextResponse.json({ ok: true, role: user.role });
    response.cookies.set(companySessionCookie, session.value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: session.maxAge });
    return response;
  } catch (error) {
    console.error("Authentication unavailable", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "الخدمة غير متاحة مؤقتًا، يرجى المحاولة لاحقًا." }, { status: 503 });
  }
}
