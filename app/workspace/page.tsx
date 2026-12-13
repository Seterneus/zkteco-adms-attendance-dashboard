"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";

type Workspace = { id: string; name: string; slug: string; plan: string; timezone: string; admin_name: string; admin_email: string; branches_count: number; employees_count: number; devices_count: number };
type Branch = { id: string; name: string; code: string; city: string | null; address?: string | null; timezone: string | null; status: string; employees_count: number; devices_count: number };
type Employee = { id: string; employee_code: string; name: string; email: string | null; phone: string | null; department: string | null; status: string; branch_id: string; branch_name: string; shift_id?: string | null; shift_name?: string | null };

export default function WorkspacePage() {
  const [role, setRole] = useState("");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branchEditor, setBranchEditor] = useState<Branch | null | false>(false);
  const [employeeEditor, setEmployeeEditor] = useState<Employee | null | false>(false);
  const [importResult, setImportResult] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/company/me", { cache: "no-store" });
      const body = await response.json();
      if (response.status === 401) { setWorkspace(null); return; }
      if (!response.ok) throw new Error(body.error || "تعذر تحميل مساحة الشركة.");
      if (body.role === "branch_manager") { window.location.replace("/workspace/branch"); return; }
      setRole(body.role);
      setWorkspace(body.workspace as Workspace);
      const [branchResponse, employeeResponse] = await Promise.all([
        fetch("/api/company/branches", { cache: "no-store" }),
        fetch("/api/company/employees", { cache: "no-store" }),
      ]);
      const [branchBody, employeeBody] = await Promise.all([branchResponse.json(), employeeResponse.json()]);
      if (!branchResponse.ok) throw new Error(branchBody.error || "تعذر تحميل الفروع.");
      if (!employeeResponse.ok) throw new Error(employeeBody.error || "تعذر تحميل الموظفين.");
      setBranches(branchBody.branches as Branch[]);
      setEmployees(employeeBody.employees as Employee[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر الاتصال بالنظام."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submitEntity(event: FormEvent<HTMLFormElement>, type: "branch" | "employee") {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    const editing = type === "branch" ? branchEditor : employeeEditor;
    const isEditing = Boolean(editing);
    const endpoint = type === "branch" ? "/api/company/branches" : "/api/company/employees";
    const url = isEditing ? `${endpoint}/${(editing as Branch | Employee).id}` : endpoint;
    try {
      const response = await fetch(url, { method: isEditing ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(form.entries())) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر حفظ البيانات.");
      if (type === "branch") setBranchEditor(false); else setEmployeeEditor(false);
      setNotice(isEditing ? "تم حفظ التعديلات." : "تمت الإضافة بنجاح.");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر حفظ البيانات."); }
    finally { setBusy(false); }
  }

  async function archive(url: string, itemName: string, type: "branch" | "employee") {
    if (!window.confirm(`هل تريد أرشفة ${itemName}؟`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(url, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر الأرشفة.");
      setNotice(type === "employee" ? "تمت أرشفة الموظف." : "تمت أرشفة الفرع.");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر الأرشفة."); }
    finally { setBusy(false); }
  }

  async function logout() {
    await fetch("/api/company/logout", { method: "POST" });
    setWorkspace(null);
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/company/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ company: form.get("company"), email: form.get("email"), password: form.get("password") }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر تسجيل الدخول.");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تسجيل الدخول."); }
    finally { setBusy(false); }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError(""); setNotice(""); setImportResult("");
    try {
      const rows = csvRows(await file.text());
      if (rows.length < 2) throw new Error("الملف فارغ أو لا يحتوي صفوف موظفين.");
      const headers = rows[0].map(normalizeHeader);
      const value = (row: string[], ...keys: string[]) => {
        const index = headers.findIndex(header => keys.includes(header));
        return index >= 0 ? (row[index] || "").trim() : "";
      };
      const employeesToImport = rows.slice(1).filter(row => row.some(cell => cell.trim())).map(row => ({
        employeeCode: value(row, "employeecode", "code", "رقمالموظف", "كودالموظف"),
        name: value(row, "name", "fullname", "الاسم", "اسمالموظف"),
        branchCode: value(row, "branchcode", "branch", "رمزالفرع", "كودالفرع"),
        email: value(row, "email", "البريدالالكتروني", "البريدالإلكتروني"),
        phone: value(row, "phone", "الهاتف", "الجوال"),
        department: value(row, "department", "القسم", "الإدارة"),
      }));
      const response = await fetch("/api/company/employees/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ employees: employeesToImport }) });
      const body = await response.json();
      if (!response.ok && response.status !== 207) throw new Error(body.error || "تعذر استيراد الملف.");
      const errors = (body.errors || []) as Array<{ row: number; error: string }>;
      setImportResult(`أُضيف ${body.inserted} موظفًا، وتعذر استيراد ${body.rejected} صفًا.${errors.slice(0, 8).map(item => `\nالصف ${item.row}: ${item.error}`).join("")}${errors.length > 8 ? `\nوأخطاء أخرى: ${errors.length - 8}` : ""}`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر قراءة ملف الموظفين."); }
    finally { setBusy(false); event.target.value = ""; }
  }

  function downloadTemplate() {
    const csv = "\uFEFFemployeeCode,name,branchCode,email,phone,department\r\nEMP-001,Employee Name,HQ,,,";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "zigtech-employees-template.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  if (loading) return <main className="center-screen"><div className="loader-card"><span className="brand-mark">ZT</span><strong>جارٍ تحميل مساحة الشركة</strong><span className="spinner" /></div></main>;
  if (!workspace) return <main className="login-screen"><section className="login-card">
    <div className="login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>TIME ATTENDANCE · COMPANY</small></span></div>
    <div className="eyebrow">بوابة مسؤول الشركة</div><h1>تسجيل دخول الشركة</h1><p className="muted">هذه الصفحة مخصصة لمسؤول الشركة لإدارة الفروع والموظفين والحضور.</p>
    <form className="form" onSubmit={login}>
      <label>رمز الشركة<input name="company" autoComplete="organization" placeholder="مثال: acme-123abc" required /><small className="field-help">تجده في «بيانات الشركة» داخل لوحة مدير المنصة.</small></label>
      <label>البريد الإلكتروني<input name="email" type="email" autoComplete="username" placeholder="admin@company.com" required /></label>
      <label>كلمة المرور<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="error-message" role="alert">{error}</p>}
      <button className="button primary full" disabled={busy}>{busy ? "جارٍ تسجيل الدخول…" : "تسجيل الدخول"}</button>
    </form>
    <p className="login-foot">هذه بوابة دخول مسؤولي الشركات. مدير المنصة يستخدم صفحة إدارة المنصة.</p>
  </section></main>;

  const closeModal = () => { setBranchEditor(false); setEmployeeEditor(false); };
  const editingBranch = branchEditor || null;
  const editingEmployee = employeeEditor || null;

  return <main className="workspace-shell">
    <header className="workspace-top"><div className="login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>TIME ATTENDANCE</small></span></div><div className="workspace-identity"><span>{workspace.name}</span>{role === "company_admin" && <a className="button secondary" href="/workspace/team">فريق الشركة</a>}<button className="button secondary" onClick={logout}>تسجيل الخروج</button><a className="button primary" href="/workspace/operations">الأجهزة والحضور</a></div></header>
    <section className="workspace-content">
      <div className="workspace-welcome"><div><div className="eyebrow">مساحة الشركة</div><h1>أهلًا {workspace.admin_name}</h1><p>إدارة بيانات {workspace.name} والفروع والموظفين.</p><span className="slug-chip">رمز الشركة <code dir="ltr">{workspace.slug}</code><button aria-label="نسخ رمز الشركة" onClick={() => void navigator.clipboard.writeText(workspace.slug)}>نسخ</button></span></div><span className="plan-pill trial">الباقة: {workspace.plan}</span></div>
      <div className="stats-grid"><article className="stat-card"><div className="stat-icon blue">⌂</div><span>الفروع</span><strong>{workspace.branches_count}</strong><small>الفروع المسجلة</small></article><article className="stat-card"><div className="stat-icon purple">♙</div><span>الموظفون</span><strong>{workspace.employees_count}</strong><small>الموظفون المسجلون</small></article><article className="stat-card"><div className="stat-icon green">▣</div><span>الأجهزة</span><strong>{workspace.devices_count}</strong><small>أجهزة الحضور</small></article><article className="stat-card"><div className="stat-icon orange">◷</div><span>المنطقة الزمنية</span><strong className="timezone-value">{workspace.timezone}</strong><small>توقيت الشركة</small></article></div>
      {error && <p className="workspace-error" role="alert">{error}</p>}{notice && <p className="ops-notice" role="status">{notice}</p>}
      <section className="panel branch-panel"><div className="panel-heading"><div><h2>فروع الشركة</h2><p>أضف الفروع وحدّث بياناتها. انقل الموظفين والأجهزة قبل أرشفة الفرع.</p></div><button className="button primary" onClick={() => setBranchEditor(null)}>+ إضافة فرع</button></div>
        <div className="table-scroll"><table><thead><tr><th>اسم الفرع</th><th>الرمز</th><th>المدينة</th><th>الموظفون</th><th>الأجهزة</th><th>الإجراءات</th></tr></thead><tbody>
          {branches.map(branch => <tr key={branch.id}><td><b>{branch.name}</b></td><td><code>{branch.code}</code></td><td>{branch.city || "—"}</td><td>{branch.employees_count}</td><td>{branch.devices_count}</td><td><button className="button secondary" onClick={() => setBranchEditor(branch)}>تعديل</button> <button className="button danger" disabled={busy} onClick={() => void archive(`/api/company/branches/${branch.id}`, `الفرع ${branch.name}`, "branch")}>أرشفة</button></td></tr>)}
          {!branches.length && <tr><td colSpan={6} className="empty-state">لم تتم إضافة فروع بعد.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel branch-panel employee-panel"><div className="panel-heading"><div><h2>الموظفون</h2><p>إضافة وتعديل الموظفين، أو استيراد حتى ٥٠٠ موظف من ملف CSV.</p></div><div className="ops-report-actions"><button className="button secondary" onClick={downloadTemplate}>تنزيل نموذج CSV</button><label className="button secondary">استيراد CSV<input type="file" accept=".csv,text/csv" hidden onChange={event => void importFile(event)} disabled={busy} /></label><button className="button primary" onClick={() => setEmployeeEditor(null)} disabled={!branches.length}>+ إضافة موظف</button></div></div>
        {importResult && <pre className="ops-notice import-result" role="status">{importResult}</pre>}
        <div className="table-scroll"><table><thead><tr><th>اسم الموظف</th><th>الرقم</th><th>الفرع</th><th>القسم</th><th>الوردية</th><th>البريد الإلكتروني</th><th>الإجراءات</th></tr></thead><tbody>
          {employees.map(employee => <tr key={employee.id}><td><b>{employee.name}</b></td><td><code>{employee.employee_code}</code></td><td>{employee.branch_name || "—"}</td><td>{employee.department || "—"}</td><td>{employee.shift_name || "غير معيّنة"}</td><td dir="ltr" className="email-cell">{employee.email || "—"}</td><td><button className="button secondary" onClick={() => setEmployeeEditor(employee)}>تعديل</button> <button className="button danger" disabled={busy} onClick={() => void archive(`/api/company/employees/${employee.id}`, `الموظف ${employee.name}`, "employee")}>أرشفة</button></td></tr>)}
          {!employees.length && <tr><td colSpan={7} className="empty-state">لم تتم إضافة موظفين بعد.</td></tr>}
        </tbody></table></div>
      </section>
    </section>
    {branchEditor !== false && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setBranchEditor(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="branch-title"><div className="modal-head"><div><span className="eyebrow">بيانات الفرع</span><h2 id="branch-title">{editingBranch ? "تعديل فرع" : "إضافة فرع"}</h2></div><button className="close-button" onClick={closeModal} aria-label="إغلاق">×</button></div><form className="form create-form" onSubmit={event => void submitEntity(event, "branch")}><label className="wide">اسم الفرع *<input name="name" required minLength={2} maxLength={120} defaultValue={editingBranch?.name || ""} autoFocus /></label><label>رمز الفرع *<input name="code" required pattern="[A-Za-z0-9_-]+" maxLength={24} defaultValue={editingBranch?.code || ""} placeholder="JED-01" /></label><label>المدينة<input name="city" defaultValue={editingBranch?.city || ""} /></label><label className="wide">العنوان<input name="address" defaultValue={editingBranch?.address || ""} /></label><label className="wide">المنطقة الزمنية<select name="timezone" defaultValue={editingBranch?.timezone || workspace.timezone}><option value="Asia/Riyadh">الرياض (UTC+3)</option><option value="Africa/Cairo">القاهرة (UTC+2)</option><option value="Asia/Dubai">دبي (UTC+4)</option></select></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={closeModal}>إلغاء</button><button className="button primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button></div></form></section></div>}
    {employeeEditor !== false && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEmployeeEditor(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="employee-title"><div className="modal-head"><div><span className="eyebrow">بيانات الموظف</span><h2 id="employee-title">{editingEmployee ? "تعديل موظف" : "إضافة موظف"}</h2></div><button className="close-button" onClick={closeModal} aria-label="إغلاق">×</button></div><form className="form create-form" onSubmit={event => void submitEntity(event, "employee")}><label>اسم الموظف *<input name="name" required minLength={2} maxLength={120} defaultValue={editingEmployee?.name || ""} autoFocus /></label><label>رقم الموظف *<input name="employeeCode" required maxLength={40} defaultValue={editingEmployee?.employee_code || ""} placeholder="EMP-001" /></label><label className="wide">الفرع *<select name="branchId" required defaultValue={editingEmployee?.branch_id || ""}><option value="" disabled>اختر الفرع</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name} — {branch.code}</option>)}</select></label><label>القسم<input name="department" defaultValue={editingEmployee?.department || ""} /></label><label>البريد الإلكتروني<input name="email" type="email" defaultValue={editingEmployee?.email || ""} /></label><label>رقم الهاتف<input name="phone" type="tel" defaultValue={editingEmployee?.phone || ""} /></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={closeModal}>إلغاء</button><button className="button primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button></div></form></section></div>}
  </main>;
}

function normalizeHeader(value: string) { return value.trim().toLowerCase().replace(/[\s_-]+/g, ""); }

function csvRows(value: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const text = value.replace(/^\uFEFF/, "");
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') { cell += '"'; index++; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(cell); if (row.some(item => item.trim())) rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  row.push(cell); if (row.some(item => item.trim())) rows.push(row);
  return rows;
}
