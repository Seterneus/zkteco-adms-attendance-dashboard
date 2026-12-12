import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isPlatformAdmin } from "@/lib/session";

export const runtime = "nodejs";

const plans = new Set(["trial", "starter", "business", "enterprise"]);

export async function PATCH(request: Request, context: { params: Promise<{ companyId: string }> }) {
  if (!(await isPlatformAdmin())) return NextResponse.json({ error: "???? ????? ???? ????? ??????." }, { status: 401 });
  const { companyId } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "???? ???????? ??? ?????." }, { status: 400 }); }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const country = typeof body.country === "string" ? body.country.trim() : "";
  const timezone = typeof body.timezone === "string" ? body.timezone.trim() : "";
  const plan = typeof body.plan === "string" ? body.plan : "";
  const branchName = typeof body.branchName === "string" ? body.branchName.trim() : "";
  const branchCity = typeof body.branchCity === "string" ? body.branchCity.trim() : "";
  const adminName = typeof body.adminName === "string" ? body.adminName.trim() : "";
  const adminEmail = typeof body.adminEmail === "string" ? body.adminEmail.trim().toLowerCase() : "";

  if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "??? ?????? ?????? ???? ???? 120 ?????." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "?????? ?????????? ?????? ??? ????." }, { status: 400 });
  if (country.length < 2 || country.length > 100) return NextResponse.json({ error: "???? ??? ??????." }, { status: 400 });
  if (branchName.length < 2 || branchName.length > 120) return NextResponse.json({ error: "??? ????? ??????? ?????." }, { status: 400 });
  if (adminName.length < 2 || adminName.length > 120) return NextResponse.json({ error: "??? ????? ?????? ?????." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) return NextResponse.json({ error: "???? ????? ?????? ??? ????." }, { status: 400 });
  if (!plans.has(plan)) return NextResponse.json({ error: "?????? ??????? ??? ?????." }, { status: 400 });
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); }
  catch { return NextResponse.json({ error: "??????? ??????? ??? ?????." }, { status: 400 }); }

  try {
    const db = getDb();
    const exists = await db.execute({ sql: "SELECT id FROM companies WHERE id=? AND deleted_at IS NULL", args: [companyId] });
    if (!exists.rows.length) return NextResponse.json({ error: "?????? ??? ??????." }, { status: 404 });
    await db.batch([
      { sql: `UPDATE companies SET name=?, email=?, phone=?, country=?, timezone=?, plan=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND deleted_at IS NULL`, args: [name, email || null, phone || null, country, timezone, plan, companyId] },
      { sql: `UPDATE branches SET name=?, city=?, timezone=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(SELECT id FROM branches WHERE company_id=? AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1) AND company_id=?`, args: [branchName, branchCity || null, timezone, companyId, companyId] },
      { sql: `UPDATE users SET name=?, email=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(SELECT id FROM users WHERE company_id=? AND role='company_admin' AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1) AND company_id=?`, args: [adminName, adminEmail, companyId, companyId] },
    ], "write");
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "???? ??? ?????? ??????.";
    if (message.includes("UNIQUE")) return NextResponse.json({ error: "???? ????? ?????? ?????? ?????? ???? ??? ??????." }, { status: 409 });
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

