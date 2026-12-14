"use client";
import {ErrorToast,safeError} from "@/components/error-toast";
import {LoginProgress} from "@/components/login-progress";

import { CompanyBranding } from "@/components/company-branding";
import { BrandMark } from "@/components/brand-mark";
import Link from "next/link";
import { WorkspaceLoading } from "./workspace-loading";
import {Departments,PersonnelSettings} from "./personnel-settings";
import AttendanceOverview from "./attendance-overview";
import { usePathname, useSearchParams } from "next/navigation";
import { useWorkspaceLanguage } from "./workspace-frame";
import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";

type Workspace = { id: string; name: string; slug: string; plan: string; timezone: string; admin_name: string; admin_email: string; branches_count: number; employees_count: number; devices_count: number };
type Branch = { id: string; name: string; code: string; city: string | null; address?: string | null; timezone: string | null; status: string; employees_count: number; devices_count: number };
type Employee = { id: string; employee_code: string; name: string; email: string | null; phone: string | null; department: string | null; status: string; branch_id: string; branch_name: string; shift_id?: string | null; shift_name?: string | null; verify_mode?:string; device_privilege?:string };

export default function WorkspacePage() {
  const { t, language } = useWorkspaceLanguage();
  const [canBrand,setCanBrand]=useState(false);
  const [canManage,setCanManage]=useState(false);
  const [personnel,setPersonnel]=useState<Employee|null>(null);
  const [departments,setDepartments]=useState<{name:string}[]>([]);
  const [employeeSearch,setEmployeeSearch]=useState("");
  const [departmentFilter,setDepartmentFilter]=useState("");
  const [branchFilter,setBranchFilter]=useState("");
  const l=(a:string,b:string)=>language==="ar"?a:b;
  const pathname = usePathname();
  const queryView = useSearchParams().get("view");
  const requestedView = pathname === "/workspace/employees" ? "employees" : pathname === "/workspace/branches" ? "branches" : pathname === "/workspace/departments" ? "departments" : queryView;
  const view = requestedView === "branches" || requestedView === "employees" || requestedView === "departments" ? requestedView : null;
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
      if (!response.ok) throw new Error(safeError(response.status));
      if (body.role === "branch_manager") { window.location.replace("/workspace/branch"); return; }
      setWorkspace(body.workspace as Workspace);
      setCanBrand(body.role === 'company_admin');
      setCanManage(['company_admin','hr'].includes(body.role));
      const endpoints: Array<[string,(body:any)=>void]> = [];
      if(view!=="departments")endpoints.push(["/api/company/branches",b=>setBranches(b.branches as Branch[])]);
      if(view==="employees")endpoints.push(["/api/company/employees",b=>setEmployees(b.employees as Employee[])],["/api/company/departments",b=>setDepartments(b.departments)]);
      const results=await Promise.allSettled(endpoints.map(async ([url,apply])=>{const response=await fetch(url,{cache:"no-store"});const body=await response.json();if(!response.ok)throw Error(safeError(response.status));apply(body)}));
      const failed=results.find(r=>r.status==="rejected");if(failed?.status==="rejected")throw failed.reason;
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر الاتصال بالنظام.")); }
    finally { setLoading(false); }
  }, [t,view]);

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
      if (!response.ok) throw new Error(safeError(response.status));
      if (type === "branch") setBranchEditor(false); else setEmployeeEditor(false);
      setNotice(isEditing ? t("تم حفظ التعديلات.") : t("تمت الإضافة بنجاح."));
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر حفظ البيانات.")); }
    finally { setBusy(false); }
  }

  async function archive(url: string, itemName: string, type: "branch" | "employee") {
    if (!window.confirm(`هل تريد أرشفة ${itemName}؟`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(url, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(safeError(response.status));
      setNotice(type === "employee" ? t("تمت أرشفة الموظف.") : t("تمت أرشفة الفرع."));
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر الأرشفة.")); }
    finally { setBusy(false); }
  }


  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/company/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ company: form.get("company"), email: form.get("email"), password: form.get("password") }) });
      const body = await response.json();
      if (!response.ok) throw new Error(safeError(response.status));
      window.dispatchEvent(new Event("zigtech-session"));
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر تسجيل الدخول.")); }
    finally { setBusy(false); }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError(""); setNotice(""); setImportResult("");
    try {
      const rows = csvRows(await file.text());
      if (rows.length < 2) throw new Error(t("الملف فارغ أو لا يحتوي صفوف موظفين."));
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
      if (!response.ok && response.status !== 207) throw new Error(body.error || t("تعذر استيراد الملف."));
      const errors = (body.errors || []) as Array<{ row: number; error: string }>;
      setImportResult(`${t("أُضيف")} ${body.inserted} ${t("موظفًا، وتعذر استيراد")} ${body.rejected} ${t("صفًا.")}${errors.slice(0, 8).map(item => `\n${t("الصف")} ${item.row}: ${t(item.error)}`).join("")}${errors.length > 8 ? `\n${t("وأخطاء أخرى:")} ${errors.length - 8}` : ""}`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر قراءة ملف الموظفين.")); }
    finally { setBusy(false); event.target.value = ""; }
  }

  function downloadTemplate() {
    const csv = "\uFEFFemployeeCode,name,branchCode,email,phone,department\r\nEMP-001,Employee Name,HQ,,,";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "zigtech-employees-template.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  if (loading && !workspace && !view) return <LoginProgress label={t("جارٍ تحميل مساحة الشركة")} />;
  if (loading && !workspace) return <WorkspaceLoading compact label={t("جارٍ تحميل مساحة الشركة")} />;
  if (!workspace) return <main className="login-screen"><section className="login-card">
    <div className="login-brand"><BrandMark /><span><b>ZIGTech</b><small>TIME ATTENDANCE · COMPANY</small></span></div>
    <div className="eyebrow">{t("بوابة مسؤول الشركة")}</div><h1>{t("تسجيل دخول الشركة")}</h1><p className="muted">{t("هذه الصفحة مخصصة لمسؤول الشركة لإدارة الفروع والموظفين والحضور.")}</p>
    <form className="form" onSubmit={login}>
      <label>{t("رمز الشركة")}<input name="company" autoComplete="organization" placeholder={t("مثال: acme-123abc")} required /><small className="field-help">{t("تجده في «بيانات الشركة» داخل لوحة مدير المنصة.")}</small></label>
      <label>{t("البريد الإلكتروني")}<input name="email" type="email" autoComplete="username" placeholder="admin@company.com" required /></label>
      <label>{t("كلمة المرور")}<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <ErrorToast error={error} language={language} onClose={()=>setError("")}/>}
      <button className="button primary full" disabled={busy}>{busy ? <LoginProgress compact label={t("جارٍ تسجيل الدخول…")}/> : t("تسجيل الدخول")}</button>
    </form>
    <p className="login-foot">{t("هذه بوابة دخول مسؤولي الشركات. مدير المنصة يستخدم صفحة إدارة المنصة.")}</p>
  </section></main>;

  const closeModal = () => { setBranchEditor(false); setEmployeeEditor(false); };
  const editingBranch = branchEditor || null;
  const editingEmployee = employeeEditor || null;

  const visibleEmployees=employees.filter(e=>(!departmentFilter||e.department===departmentFilter)&&(!branchFilter||e.branch_id===branchFilter)&&[e.name,e.employee_code,e.email||""].join(" ").toLowerCase().includes(employeeSearch.trim().toLowerCase()));
  return <main className="workspace-shell">
    <section className="workspace-content" aria-busy={loading}>
      {loading&&<WorkspaceLoading compact label={t("جارٍ تحميل مساحة الشركة")}/>}
      {!view && <AttendanceOverview branches={branches} />}
      {!view && canBrand && <CompanyBranding language={language} />}
      {error && <ErrorToast error={error} language={language} onClose={()=>setError("")}/>}{notice && <p className="ops-notice" role="status">{t(notice)}</p>}
      {view==="departments"&&<Departments/>}
      {view === "branches" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>{t("فروع الشركة")}</h2><p>{t("أضف الفروع وحدّث بياناتها. انقل الموظفين والأجهزة قبل أرشفة الفرع.")}</p></div><button className="button primary" onClick={() => setBranchEditor(null)}>{t("+ إضافة فرع")}</button></div>
        <div className="table-scroll"><table><thead><tr><th>{t("اسم الفرع")}</th><th>{t("الرمز")}</th><th>{t("المدينة")}</th><th>{t("الموظفون")}</th><th>{t("الأجهزة")}</th><th>{t("الإجراءات")}</th></tr></thead><tbody>
          {branches.map(branch => <tr key={branch.id}><td><b>{branch.name}</b></td><td><code>{branch.code}</code></td><td>{branch.city || "—"}</td><td>{branch.employees_count}</td><td>{branch.devices_count}</td><td><div className="zt-row-actions">{branch.status === "active" && <Link className="button secondary" href={"/workspace/devices?add=device&branch=" + encodeURIComponent(branch.id)}>{t("إضافة جهاز")}</Link>}<button className="button secondary" onClick={() => setBranchEditor(branch)}>{t("تعديل")}</button> <button className="button danger" disabled={busy} onClick={() => void archive(`/api/company/branches/${branch.id}`, t("الفرع") + " " + branch.name, "branch")}>{t("أرشفة")}</button></div></td></tr>)}
          {!branches.length && <tr><td colSpan={6} className="empty-state">{t("لم تتم إضافة فروع بعد.")}</td></tr>}
        </tbody></table></div>
      </section>}
      {view === "employees" && <section className="panel branch-panel employee-panel"><div className="panel-heading"><div><h2>{t("الموظفون")}</h2><p>{t("إضافة وتعديل الموظفين، أو استيراد حتى ٥٠٠ موظف من ملف CSV.")}</p></div><div className="ops-report-actions"><button className="button secondary" onClick={downloadTemplate}>{t("تنزيل نموذج CSV")}</button><label className="button secondary">{t("استيراد CSV")}<input type="file" accept=".csv,text/csv" hidden onChange={event => void importFile(event)} disabled={busy} /></label><button className="button primary" onClick={() => setEmployeeEditor(null)} disabled={!branches.length}>{t("+ إضافة موظف")}</button></div></div>
        {importResult && <pre className="ops-notice import-result" role="status">{importResult}</pre>}
        <div className="personnel-filter"><input aria-label={l("بحث الموظفين","Search employees")} placeholder={l("ابحث بالاسم أو الرقم","Search name or ID")} value={employeeSearch} onChange={e=>setEmployeeSearch(e.target.value)}/><select aria-label={l("الفرع","Branch")} value={branchFilter} onChange={e=>setBranchFilter(e.target.value)}><option value="">{l("كل الفروع","All branches")}</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><select aria-label={l("القسم","Department")} value={departmentFilter} onChange={e=>setDepartmentFilter(e.target.value)}><option value="">{l("كل الأقسام","All departments")}</option>{departments.map(d=><option key={d.name} value={d.name}>{d.name}</option>)}</select><Link className="button secondary" href="/workspace/departments">{l("إدارة الأقسام","Manage departments")}</Link></div><div className="table-scroll"><table><thead><tr><th>{t("اسم الموظف")}</th><th>{t("الرقم")}</th><th>{t("الفرع")}</th><th>{t("القسم")}</th><th>{t("الوردية")}</th><th>{t("البريد الإلكتروني")}</th><th>{t("الإجراءات")}</th></tr></thead><tbody>
          {visibleEmployees.map(employee => <tr key={employee.id}><td><b>{employee.name}</b></td><td><code>{employee.employee_code}</code></td><td>{employee.branch_name || "—"}</td><td>{employee.department || "—"}</td><td>{employee.shift_name || t("غير معيّنة")}</td><td dir="ltr" className="email-cell">{employee.email || "—"}</td><td>{canManage&&<button className="button secondary" onClick={()=>setPersonnel(employee)}>{l("الوردية والجهاز","Shift & terminal")}</button>} <button className="button secondary" onClick={() => setEmployeeEditor(employee)}>{t("تعديل")}</button> <button className="button danger" disabled={busy} onClick={() => void archive(`/api/company/employees/${employee.id}`, t("الموظف") + " " + employee.name, "employee")}>{t("أرشفة")}</button></td></tr>)}
          {!visibleEmployees.length && <tr><td colSpan={7} className="empty-state">{t("لم تتم إضافة موظفين بعد.")}</td></tr>}
        </tbody></table></div>
      </section>}
    </section>
    {branchEditor !== false && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setBranchEditor(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="branch-title"><div className="modal-head"><div><span className="eyebrow">{t("بيانات الفرع")}</span><h2 id="branch-title">{editingBranch ? t("تعديل فرع") : t("إضافة فرع")}</h2></div><button className="close-button" onClick={closeModal} aria-label={t("إغلاق")}>×</button></div><form className="form create-form" onSubmit={event => void submitEntity(event, "branch")}><label className="wide">{t("اسم الفرع *")}<input name="name" required minLength={2} maxLength={120} defaultValue={editingBranch?.name || ""} autoFocus /></label><label>{t("رمز الفرع *")}<input name="code" required pattern="[A-Za-z0-9_-]+" maxLength={24} defaultValue={editingBranch?.code || ""} placeholder="JED-01" /></label><label>{t("المدينة")}<input name="city" defaultValue={editingBranch?.city || ""} /></label><label className="wide">{t("العنوان")}<input name="address" defaultValue={editingBranch?.address || ""} /></label><label className="wide">{t("المنطقة الزمنية")}<select name="timezone" defaultValue={editingBranch?.timezone || workspace.timezone}><option value="Asia/Riyadh">{t("الرياض (UTC+3)")}</option><option value="Africa/Cairo">{t("القاهرة (UTC+2)")}</option><option value="Asia/Dubai">{t("دبي (UTC+4)")}</option></select></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={closeModal}>{t("إلغاء")}</button><button className="button primary" disabled={busy}>{busy ? t("جارٍ الحفظ…") : t("حفظ")}</button></div></form></section></div>}
    {personnel&&<div className="modal-backdrop"><section className="modal personnel-modal" role="dialog" aria-modal="true" aria-label={l("إعدادات الموظف","Employee settings")}><div className="modal-head"><h2>{personnel.name}</h2><button className="close-button" onClick={()=>setPersonnel(null)} aria-label={t("إغلاق")}>×</button></div><PersonnelSettings key={personnel.id} employee={personnel} admin={canBrand} timezone={workspace.timezone} onSaved={()=>void load()}/></section></div>}
    {employeeEditor !== false && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEmployeeEditor(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="employee-title"><div className="modal-head"><div><span className="eyebrow">{t("بيانات الموظف")}</span><h2 id="employee-title">{editingEmployee ? t("تعديل موظف") : t("إضافة موظف")}</h2></div><button className="close-button" onClick={closeModal} aria-label={t("إغلاق")}>×</button></div><form className="form create-form" onSubmit={event => void submitEntity(event, "employee")}><label>{t("اسم الموظف *")}<input name="name" required minLength={2} maxLength={120} defaultValue={editingEmployee?.name || ""} autoFocus /></label><label>{t("رقم الموظف *")}<input name="employeeCode" required maxLength={40} defaultValue={editingEmployee?.employee_code || ""} placeholder="EMP-001" /></label><label className="wide">{t("الفرع *")}<select name="branchId" required defaultValue={editingEmployee?.branch_id || ""}><option value="" disabled>{t("اختر الفرع")}</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name} — {branch.code}</option>)}</select></label><label>{t("القسم")}<input name="department" list="zt-departments" maxLength={100} defaultValue={editingEmployee?.department || ""} /><datalist id="zt-departments">{departments.map(d=><option key={d.name} value={d.name}/>)}</datalist></label><label>{t("البريد الإلكتروني")}<input name="email" type="email" defaultValue={editingEmployee?.email || ""} /></label><label>{t("رقم الهاتف")}<input name="phone" type="tel" defaultValue={editingEmployee?.phone || ""} /></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={closeModal}>{t("إلغاء")}</button><button className="button primary" disabled={busy}>{busy ? t("جارٍ الحفظ…") : t("حفظ")}</button></div></form></section></div>}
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
