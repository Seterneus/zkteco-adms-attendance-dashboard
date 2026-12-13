import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const session = await getCompanySession();
  if (session?.role !== "company_admin") return NextResponse.json({ error: "هذه الصفحة لمدير الشركة." }, { status: 403 });
  const result = await getDb().execute({
    sql: `SELECT u.id, u.name, u.email, u.role, u.status, b.name AS branch_name
          FROM users u LEFT JOIN branch_manager_assignments a ON a.user_id=u.id AND a.company_id=u.company_id
          LEFT JOIN branches b ON b.id=a.branch_id AND b.company_id=a.company_id
          WHERE u.company_id=? AND u.deleted_at IS NULL ORDER BY u.name`,
    args: [session.companyId],
  });
  return NextResponse.json({ users: result.rows });
}

export async function POST(request: Request) {
  const session = await getCompanySession();
  if (session?.role !== "company_admin") return NextResponse.json({ error: "هذه الصفحة لمدير الشركة." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body?.role;
  const branch = typeof body?.branchId === "string" ? body.branchId : "";
  if (name.length < 2 || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !["hr", "branch_manager"].includes(role) || (role === "branch_manager" && !branch)) {
    return NextResponse.json({ error: "تحقق من بيانات الدعوة والفرع." }, { status: 400 });
  }

  const db = getDb();
  if (role === "branch_manager") {
    const result = await db.execute({ sql: "SELECT id FROM branches WHERE id=? AND company_id=? AND status='active' AND deleted_at IS NULL", args: [branch, session.companyId] });
    if (!result.rows.length) return NextResponse.json({ error: "الفرع غير متاح." }, { status: 400 });
  }

  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  try {
    await db.batch([
      { sql: "INSERT INTO users (id,company_id,name,email,role,status) VALUES (?,?,?,?,?,'invited')", args: [id, session.companyId, name, email, role] },
      ...(role === "branch_manager" ? [{ sql: "INSERT INTO branch_manager_assignments (user_id,company_id,branch_id) VALUES (?,?,?)", args: [id, session.companyId, branch] }] : []),
      { sql: "INSERT INTO user_invitations (id,company_id,user_id,token_hash,expires_at) VALUES (?,?,?,?,datetime('now','+7 days'))", args: [randomUUID(), session.companyId, id, createHash("sha256").update(token).digest("hex")] },
    ], "write");
    return NextResponse.json({ activationPath: "/activate?token=" + token }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && /UNIQUE/.test(error.message)) return NextResponse.json({ error: "البريد مسجل في هذه الشركة." }, { status: 409 });
    return NextResponse.json({ error: "تعذر إنشاء الدعوة." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const session = await getCompanySession();
  if (session?.role !== "company_admin") return NextResponse.json({ error: "هذه الصفحة لمدير الشركة." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string") return NextResponse.json({ error: "اختر حسابًا صالحًا." }, { status: 400 });
  const result = await getDb().execute({
    sql: "UPDATE users SET status='disabled', updated_at=datetime('now') WHERE id=? AND company_id=? AND role IN ('hr','branch_manager') AND deleted_at IS NULL AND status!='disabled'",
    args: [body.id, session.companyId],
  });
  return result.rowsAffected ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "الحساب غير متاح." }, { status: 404 });
}
