import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";
import { dailyAttendance, localDate, validDate } from "@/lib/daily-attendance";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول إلى حساب الشركة أولًا." }, { status: 401 });
  try {
    const db = getDb();
    const company = await db.execute({ sql: "SELECT timezone FROM companies WHERE id=? AND status='active'", args: [session.companyId] });
    const timezone = String(company.rows[0]?.timezone || "Asia/Riyadh");
    const query = new URL(request.url).searchParams;
    const date = query.get("date") || localDate(new Date(), timezone);
    if (!validDate(date)) return NextResponse.json({ error: "التاريخ غير صالح. استخدم الصيغة YYYY-MM-DD." }, { status: 400 });
    const attendance = await dailyAttendance(db, session.companyId, timezone, date);
    return NextResponse.json({ date, timezone, attendance });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء تقرير الحضور." }, { status: 503 });
  }
}
