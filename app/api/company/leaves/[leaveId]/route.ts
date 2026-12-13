import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
type Context = { params: Promise<{ leaveId: string }> };

export async function PATCH(request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!["company_admin", "hr"].includes(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لمراجعة الإجازات." }, { status: 403 });
  let body: { status?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  if (body.status !== "approved" && body.status !== "rejected") return NextResponse.json({ error: "حالة الإجازة غير صحيحة." }, { status: 400 });
  const { leaveId } = await context.params;
  try {
    const result = await getDb().execute({
      sql: `UPDATE leave_requests SET status=?, reviewed_by=?, reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND company_id=? AND status='pending'`,
      args: [body.status, session.userId, leaveId, session.companyId],
    });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "طلب الإجازة غير موجود أو سبق مراجعته." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تحديث الإجازة." }, { status: 503 }); }
}
