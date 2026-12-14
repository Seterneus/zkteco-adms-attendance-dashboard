import { NextResponse } from "next/server";
import { createSession, sessionCookie, sessionDuration, verifyPassword } from "@/lib/session";

export async function POST(request: Request) {
  let body: { email?: unknown; password?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  if (typeof body.email !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ error: "تعذر إتمام الطلب. تحقق من البيانات والصلاحيات ثم أعد المحاولة." }, { status: 400 });
  }
  try {
    if (!verifyPassword(body.email, body.password)) return NextResponse.json({ error: "بيانات تسجيل الدخول غير صحيحة." }, { status: 401 });
    const session = createSession();
    const response = NextResponse.json({ ok: true });
    response.cookies.set(sessionCookie, session.value, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      path: "/", maxAge: sessionDuration,
    });
    return response;
  } catch (error) {
    console.error("Authentication unavailable", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "الخدمة غير متاحة مؤقتًا، يرجى المحاولة لاحقًا." }, { status: 503 });
  }
}
