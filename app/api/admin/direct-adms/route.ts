import { NextResponse } from "next/server";
import { isPlatformAdmin } from "@/lib/session";
import { getDb } from "@/lib/db";
export const runtime = "nodejs";
export async function GET() {
  if (!(await isPlatformAdmin())) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  try {
    const result = await getDb().execute("SELECT serial,first_seen,last_seen FROM direct_adms_inbox ORDER BY last_seen DESC LIMIT 200");
    return NextResponse.json({ devices: result.rows });
  } catch { return NextResponse.json({error:"تعذر تحميل الأجهزة"}, {status:503}); }
}
