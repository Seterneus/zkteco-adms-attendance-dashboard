import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
type Context = { params: Promise<{ shiftId: string }> };
const canManage = (role: string) => ["company_admin", "hr"].includes(role);

export async function PATCH(request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الورديات." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const startTime = typeof body.startTime === "string" ? body.startTime : "";
  const endTime = typeof body.endTime === "string" ? body.endTime : "";
  const grace = Number(body.graceMinutes ?? 0);
  const workdays = Array.isArray(body.workdays) ? body.workdays.map(Number) : [0, 1, 2, 3, 4];
  if (name.length < 2 || name.length > 100) return NextResponse.json({ error: "اسم الوردية مطلوب، وبحد أقصى 100 حرف." }, { status: 400 });
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) return NextResponse.json({ error: "أدخل وقت بداية ونهاية صحيحًا." }, { status: 400 });
  if (!Number.isInteger(grace) || grace < 0 || grace > 240) return NextResponse.json({ error: "فترة السماح يجب أن تكون من صفر إلى 240 دقيقة." }, { status: 400 });
  if (!workdays.length || workdays.some(day => !Number.isInteger(day) || day < 0 || day > 6)) return NextResponse.json({ error: "أيام العمل غير صحيحة." }, { status: 400 });
  const { shiftId } = await context.params;
  try {
    const result = await getDb().execute({
      sql: `UPDATE shifts SET name=?, start_time=?, end_time=?, grace_minutes=?, workdays=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND company_id=? AND status='active'`,
      args: [name, startTime, endTime, grace, JSON.stringify([...new Set(workdays)].sort()), shiftId, session.companyId],
    });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الوردية غير موجودة." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر حفظ الوردية." }, { status: 503 }); }
}

export async function DELETE(_request: Request, context: Context) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ error: "ليس لديك صلاحية لإدارة الورديات." }, { status: 403 });
  const { shiftId } = await context.params;
  try {
    const db = getDb();
    const assigned = await db.execute({ sql: "SELECT COUNT(*) AS count FROM employee_shift_assignments WHERE company_id=? AND shift_id=? AND ends_on IS NULL", args: [session.companyId, shiftId] });
    if (Number(assigned.rows[0]?.count || 0)) return NextResponse.json({ error: "أزل تعيين الوردية من الموظفين قبل أرشفتها." }, { status: 409 });
    const result = await db.execute({ sql: "UPDATE shifts SET status='archived', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND company_id=? AND status='active'", args: [shiftId, session.companyId] });
    if (!Number(result.rowsAffected)) return NextResponse.json({ error: "الوردية غير موجودة." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر أرشفة الوردية." }, { status: 503 }); }
}
