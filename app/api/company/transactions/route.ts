import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getCompanySession();
  if (!session) return NextResponse.json({ error: "سجّل الدخول أولًا." }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const branch = query.get("branch") || null;
  const before = query.get("before") || null;
  const beforeId = query.get("beforeId") || "";
  const device = query.get("device") || null;
  const result = await getDb().execute({
    sql: `SELECT a.id,a.occurred_at,a.verify_mode,e.name,e.employee_code,
                 coalesce(d.name,d.serial_number,'إدخال يدوي') AS device,b.name AS branch,
                 u.name AS corrected_by,json_extract(l.metadata,'$.reason') AS reason
          FROM attendance_events a
          JOIN employees e ON e.id=a.employee_id AND e.company_id=a.company_id
          LEFT JOIN devices d ON d.id=a.device_id AND d.company_id=a.company_id
          LEFT JOIN branches b ON b.id=coalesce(d.branch_id,e.branch_id) AND b.company_id=a.company_id
          LEFT JOIN audit_logs l ON l.company_id=a.company_id AND l.entity_id=a.id AND l.action='attendance.manual_punch'
          LEFT JOIN users u ON u.id=l.actor_user_id AND u.company_id=a.company_id
          WHERE a.company_id=? AND (? IS NULL OR b.id=?) AND (? IS NULL OR d.id=?)
          AND (? IS NULL OR (a.occurred_at,a.id)<(?,?))
          ORDER BY a.occurred_at DESC,a.id DESC LIMIT 100`,
    args: [session.companyId,branch,branch,device,device,before,before,beforeId],
  });
  return NextResponse.json({ events: result.rows });
}

export async function POST(request: Request) {
  const session = await getCompanySession();
  if (!session || !["company_admin","hr"].includes(session.role)) return NextResponse.json({ error: "ليست لديك صلاحية تصحيح الحضور." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const timestamp = typeof body?.occurredAt === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(body.occurredAt) ? Date.parse(body.occurredAt) : NaN;
  if (!Number.isFinite(timestamp) || timestamp > Date.now() || reason.length < 3 || reason.length > 300 || typeof body?.employeeId !== "string") {
    return NextResponse.json({ error: "أدخل الموظف ووقتًا سابقًا مع المنطقة الزمنية وسبب التصحيح." }, { status: 400 });
  }
  const id = randomUUID();
  const at = new Date(timestamp).toISOString();
  const db = getDb();
  const [insert] = await db.batch([
    { sql: `INSERT OR IGNORE INTO attendance_events (id,company_id,employee_id,occurred_at,event_type,verify_mode)
            SELECT ?,company_id,id,?,'punch','manual' FROM employees e
            WHERE company_id=? AND id=? AND deleted_at IS NULL AND status='active'
            AND NOT EXISTS (SELECT 1 FROM attendance_events a WHERE a.company_id=e.company_id AND a.employee_id=e.id AND a.occurred_at=?)`,
      args: [id,at,session.companyId,body.employeeId,at] },
    { sql: `INSERT INTO audit_logs (id,company_id,actor_user_id,action,entity_type,entity_id,metadata)
            SELECT ?,company_id,?,'attendance.manual_punch','attendance_event',id,? FROM attendance_events WHERE id=? AND company_id=?`,
      args: [randomUUID(),session.userId,JSON.stringify({reason}),id,session.companyId] },
  ],"write");
  return insert.rowsAffected ? NextResponse.json({ ok: true },{ status: 201 }) :
    NextResponse.json({ error: "الحركة موجودة أو الموظف غير متاح." },{ status: 409 });
}
