import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { readAdmsSettings } from "@/lib/adms-settings";

export const runtime = "nodejs";
export async function GET() {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجل الدخول أولًا." }, { status: 401 });
  try {
    return NextResponse.json({ settings: await readAdmsSettings(session.companyId) });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل إعدادات الربط." }, { status: 503 });
  }
}
