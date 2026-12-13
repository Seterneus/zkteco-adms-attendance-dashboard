import { redirect } from "next/navigation";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";

export default async function BranchWorkspace() {
  const session = await getCompanySession("branch");
  if (!session) redirect("/workspace");

  const db = getDb();
  const result = await db.execute({
    sql: `SELECT b.id,b.name,coalesce(b.timezone,c.timezone) AS timezone
          FROM branch_manager_assignments a JOIN branches b ON b.id=a.branch_id AND b.company_id=a.company_id
          JOIN companies c ON c.id=b.company_id
          WHERE a.user_id=? AND a.company_id=? AND b.status='active' AND b.deleted_at IS NULL`,
    args: [session.userId, session.companyId],
  });
  const branch = result.rows[0];
  const rows = branch ? (await db.execute({
    sql: `SELECT a.id,a.occurred_at,e.name,e.employee_code,d.name AS device
          FROM attendance_events a JOIN devices d ON d.id=a.device_id AND d.company_id=a.company_id
          JOIN employees e ON e.id=a.employee_id AND e.company_id=a.company_id
          WHERE a.company_id=? AND d.branch_id=? ORDER BY a.occurred_at DESC LIMIT 100`,
    args: [session.companyId, branch.id],
  })).rows : [];

  async function logout() {
    "use server";
    const { cookies } = await import("next/headers");
    const { companySessionCookie } = await import("@/lib/company-auth");
    (await cookies()).delete(companySessionCookie);
    redirect("/workspace");
  }

  return <main className="workspace-shell"><section className="workspace-content">
    <div className="panel-heading"><h1>{String(branch?.name ?? "لا يوجد فرع متاح")}</h1><form action={logout}><button className="button secondary">تسجيل الخروج</button></form></div>
    <section className="panel branch-panel"><div className="panel-heading"><h2>آخر حركات أجهزة الفرع</h2></div>
      <div className="table-scroll"><table><thead><tr><th>الموظف</th><th>الرمز</th><th>الجهاز</th><th>وقت الحركة</th></tr></thead><tbody>
        {rows.map(row => <tr key={String(row.id)}><td>{String(row.name)}</td><td>{String(row.employee_code)}</td><td>{String(row.device ?? "—")}</td><td>{new Date(String(row.occurred_at)).toLocaleString("ar-SA", { timeZone: String(branch?.timezone ?? "Asia/Riyadh") })}</td></tr>)}
        {!rows.length && <tr><td colSpan={4}>لا توجد حركات.</td></tr>}
      </tbody></table></div>
    </section>
  </section></main>;
}
