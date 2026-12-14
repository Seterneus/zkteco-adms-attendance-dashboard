"use client";
import {ErrorToast,safeError} from "@/components/error-toast";

import { DeviceSync } from "@/components/device-sync";
import { AdmsDiscovery } from "@/components/adms-discovery";
import { AdmsPanel } from "@/components/adms-panel";
import { BrandMark } from "@/components/brand-mark";
import { useWorkspaceLanguage } from "../workspace-frame";
import Link from "next/link";
import { WorkspaceLoading } from "../workspace-loading";
import { usePathname, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Branch = { id: string; name: string; code: string; status: string };
type Employee = { id: string; employee_code: string; name: string; department: string | null; branch_name: string | null; shift_id?: string | null; shift_name?: string | null };
type Device = { id: string; serial_number: string; name: string | null; model: string | null; protocol: string; status: string; branch_id?: string; branch_name: string | null; last_seen_at: string | null };
type Shift = { id: string; name: string; start_time: string; end_time: string; grace_minutes: number; workdays?: string };
type Attendance = { employee_id: string; employee_code: string; employee_name: string; department: string | null; branch_name: string | null; first_punch: string | null; last_punch: string | null; punch_count: number; incomplete_punch?: boolean; gross_presence_minutes?: number | null; shift_name?: string | null; late_minutes?: number | null; early_leave_minutes?: number | null; overtime_minutes?: number | null; status?: "present" | "absent" | "leave" | "day_off" | "unassigned" };
type Leave = { id: string; employee_id: string; employee_code: string; employee_name: string; leave_type: string; starts_on: string; ends_on: string; status: string; note: string | null };
type Modal = { type: "device"; item?: Device } | { type: "shift"; item?: Shift } | null;

const protocolNames: Record<string, string> = { zkteco_adms: "ZKTeco ADMS عبر بوابة", hikvision_isup: "Hikvision ISUP عبر موصل", hikvision_isapi: "Hikvision ISAPI عبر موصل", manual: "إدخال يدوي" };
const weekNames = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export default function OperationsPage() {
  const { t, language } = useWorkspaceLanguage();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [canManageDevices, setCanManageDevices] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [reportDate, setReportDate] = useState(localToday("Asia/Riyadh"));
  const [reportBranch,setReportBranch] = useState("");
  const [reportMonth, setReportMonth] = useState(localMonth("Asia/Riyadh"));
  const [timezone, setTimezone] = useState("Asia/Riyadh");
  const [companyName, setCompanyName] = useState("");
  const search = useSearchParams();
  const pathname = usePathname();
  const view = pathname === "/workspace/operations" ? search.get("view") : pathname.split("/").pop();
  const addDevice = search.get("add") === "device";
  const section = view === "shifts" || view === "attendance" || view === "leaves" ? view : "devices";
  const [modal, setModal] = useState<Modal>(null);
  const requestedBranch = search.get("branch");
  useEffect(() => {
    setModal(addDevice && section === "devices" && canManageDevices ? { type: "device" } : null);
  }, [addDevice, section, canManageDevices, requestedBranch]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ingestToken, setIngestToken] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const me = await fetch("/api/company/me", { cache: "no-store" });
      if (me.status === 401) { setAuthenticated(false); return; }
      if (!me.ok) throw new Error(t("تعذر التحقق من جلسة الشركة."));
      const meBody = await me.json();
      if (meBody.role === "branch_manager") { window.location.replace("/workspace/branch"); return; }
      setAuthenticated(true);
      setCanManageDevices(["company_admin", "hr"].includes(meBody.role));
      setCompanyName(meBody.workspace?.name || "");
      setTimezone(meBody.workspace?.timezone || "Asia/Riyadh");
      const endpoints: Array<[string,(body:any)=>void]> = [];
      if(section==="devices"||section==="shifts") endpoints.push(["/api/company/branches",b=>setBranches((b.branches as Branch[]).filter(branch=>branch.status==="active"))]);
      if(section!=="attendance") endpoints.push(["/api/company/employees",b=>setEmployees(b.employees as Employee[])]);
      if(section==="devices") endpoints.push(["/api/company/devices",b=>setDevices(b.devices as Device[])]);
      if(section==="shifts") endpoints.push(["/api/company/shifts",b=>setShifts(b.shifts as Shift[])]);
      if(section==="attendance") endpoints.push(["/api/company/branches",b=>setBranches(b.branches as Branch[])],[`/api/company/attendance?date=${reportDate}`,b=>{setAttendance(b.attendance as Attendance[]);setTimezone(b.timezone||meBody.workspace?.timezone||"Asia/Riyadh")}]);
      if(section==="leaves") endpoints.push(["/api/company/leaves",b=>setLeaves(b.leaves as Leave[])]);
      const results=await Promise.allSettled(endpoints.map(async ([url,apply])=>{const response=await fetch(url,{cache:"no-store"});const body=await response.json();if(!response.ok)throw Error(safeError(response.status));apply(body)}));
      const failed=results.find(r=>r.status==="rejected");if(failed?.status==="rejected")throw failed.reason;
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر الاتصال بالنظام.")); }
    finally { setLoading(false); }
  }, [reportDate, section, t]);

  useEffect(() => { void load(); }, [load]);

  async function saveEntity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!modal) return;
    setBusy(true); setError(""); setNotice(""); setIngestToken("");
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    const endpoint = modal.type === "device" ? "/api/company/devices" : "/api/company/shifts";
    const payload: Record<string, unknown> = { ...values };
    if (modal.type === "shift") {
      payload.graceMinutes = Number(values.graceMinutes || 0);
      payload.workdays = form.getAll("workdays").map(Number);
    }
    try {
      const response = await fetch(modal.item ? `${endpoint}/${modal.item.id}` : endpoint, { method: modal.item ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(safeError(response.status));
      if (modal.type === "device" && typeof body.ingestToken === "string") setIngestToken(body.ingestToken);
      setModal(null); setNotice(modal.type === "device" ? t("تم تسجيل الجهاز. إعداد الاتصال يتطلب تثبيت البوابة المناسبة.") : t("تم حفظ الوردية."));
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر حفظ البيانات.")); }
    finally { setBusy(false); }
  }

  async function archive(url: string, label: string) {
    if (!window.confirm(t("هل تريد أرشفة") + " " + label + t("؟"))) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(url, { method: "DELETE" }); const body = await response.json();
      if (!response.ok) throw new Error(safeError(response.status));
      setNotice(t("تمت الأرشفة.")); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر الأرشفة.")); }
    finally { setBusy(false); }
  }

  async function assignShift(employeeId: string, shiftId: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/company/assignments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ employeeId, shiftId, startsOn: localToday(timezone) }) });
      const body = await response.json(); if (!response.ok) throw new Error(safeError(response.status));
      setNotice(t("تم تحديث وردية الموظف.")); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر تعيين الوردية.")); }
    finally { setBusy(false); }
  }

  async function addLeave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch("/api/company/leaves", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
      const body = await response.json(); if (!response.ok) throw new Error(safeError(response.status));
      event.currentTarget.reset(); setNotice(t("تم تسجيل الإجازة واعتمادها.")); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("تعذر تسجيل الإجازة.")); }
    finally { setBusy(false); }
  }

  function exportCsv() {
    const headers = [t("الرقم الوظيفي"), t("اسم الموظف"), t("الفرع"), t("القسم"), t("الوردية"), t("الحالة"), t("أول حضور"), t("آخر انصراف"), t("عدد البصمات"), t("تأخير (دقيقة)"), t("انصراف مبكر (دقيقة)"), t("إضافي (دقيقة)")];
    const rows = [headers, ...attendance.map(row => [row.employee_code, row.employee_name, row.branch_name || "", row.department || "", row.shift_name || "", t(statusLabel(row.status)), clock(row.first_punch, timezone, language), clock(row.last_punch, timezone, language), row.punch_count, row.late_minutes ?? "", row.early_leave_minutes ?? "", row.overtime_minutes ?? ""])];
    const escape = (value: string | number) => { const text = String(value); const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text; return `"${safe.replaceAll('"', '""')}"`; };
    download(`\uFEFF${rows.map(row => row.map(escape).join(",")).join("\r\n")}`, `attendance-${reportDate}.csv`, "text/csv;charset=utf-8");
  }

  function exportExcel() {
    const headers = [t("الرقم الوظيفي"), t("اسم الموظف"), t("الفرع"), t("القسم"), t("الوردية"), t("الحالة"), t("أول حضور"), t("آخر انصراف"), t("عدد البصمات"), t("التأخير بالدقائق"), t("الانصراف المبكر بالدقائق"), t("الإضافي بالدقائق")];
    const rows: Array<Array<string | number>> = [headers, ...attendance.map(row => [row.employee_code, row.employee_name, row.branch_name || "", row.department || "", row.shift_name || "", t(statusLabel(row.status)), clock(row.first_punch, timezone, language), clock(row.last_punch, timezone, language), row.punch_count, row.late_minutes ?? "", row.early_leave_minutes ?? "", row.overtime_minutes ?? ""])];
    const xmlEscape = (value: string | number) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    const xmlRows = rows.map(row => `<Row>${row.map(value => `<Cell><Data ss:Type="${typeof value === "number" ? "Number" : "String"}">${xmlEscape(value)}</Data></Cell>`).join("")}</Row>`).join("");
    const workbook = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="${t("الحضور")}"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
    download(workbook, `attendance-${reportDate}.xls`, "application/vnd.ms-excel;charset=utf-8");
  }

  if (loading && authenticated===null) return <WorkspaceLoading compact label={t("جارٍ تحميل بيانات الحضور")} />;
  if (!authenticated) return <main className="login-screen"><section className="login-card"><div className="login-brand"><BrandMark /><span><b>ZIGTech</b><small>TIME ATTENDANCE</small></span></div><h1>{t("سجّل الدخول لإدارة الحضور")}</h1><p className="muted">{t("افتح مساحة شركتك أولًا لمتابعة الأجهزة والورديات والتقارير.")}</p><a className="button primary full" href="/workspace">{t("فتح مساحة الشركة")}</a></section></main>;

  return <main className="workspace-shell">
    <section className="workspace-content ops-content" aria-busy={loading}><div className="workspace-welcome"><div><div className="eyebrow">{t("إدارة الحضور")}</div><h1>{t("الأجهزة والورديات والتقارير")}</h1><p>{t("تابع سجلات الموظفين اليومية وإعدادات الاتصال من مساحة الشركة.")}</p></div><button className="button secondary print-hide" onClick={() => void load()}>{t("تحديث البيانات")}</button></div>
      {loading&&<WorkspaceLoading compact label={t("جارٍ تحميل بيانات الحضور")}/>}{error && <ErrorToast error={error} language={language} onClose={()=>setError("")}/>}{notice && <div className="ops-notice" role="status">{t(notice)}</div>}{ingestToken && <div className="token-panel"><b>{t("مفتاح بوابة الجهاز — انسخه الآن واحفظه في مكان آمن")}</b><code dir="ltr">{ingestToken}</code><button className="button secondary print-hide" onClick={() => void navigator.clipboard.writeText(ingestToken)}>{t("نسخ المفتاح")}</button><small>{t("لن يظهر المفتاح مرة أخرى. أرسله فقط إلى بوابة موثوقة ضمن شبكة شركتك.")}</small></div>}
      {section === "devices" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>{t("أجهزة الحضور")}</h2><p>{t("سجّل الجهاز ثم ثبّت موصل البوابة على جهاز داخل شبكة الفرع لبدء استقبال البصمات.")}</p></div>{canManageDevices && (branches.length ? <button className="button primary print-hide" onClick={() => setModal({ type: "device" })}>{t("إضافة جهاز")}</button> : <Link href="/workspace/branches" className="button secondary">{t("إضافة فرع")}</Link>)}</div><AdmsPanel />{canManageDevices && <DeviceSync devices={devices} employees={employees} language={language} />}{canManageDevices && <AdmsDiscovery branches={branches} refresh={() => void load()} />}<div className="protocol-note"><b>{t("مهم:")}</b>{" " + t("التسجيل لا يربط الجهاز وحده. أجهزة ZKTeco تحتاج بوابة تشغيل دائمة في شبكة الفرع أو خادم متصل؛ وHikvision ISUP يحتاج مستقبلًا متوافقًا. تعليمات البوابة في مجلد") + " "}<code dir="ltr">gateway</code>{" " + t("بالمشروع.")}</div><div className="table-scroll"><table><thead><tr><th>{t("الجهاز")}</th><th>{t("الموديل")}</th><th>{t("الرقم التسلسلي")}</th><th>{t("نوع الربط")}</th><th>{t("الفرع")}</th><th>{t("الحالة")}</th><th>{t("آخر اتصال")}</th><th>{t("إجراءات")}</th></tr></thead><tbody>{devices.map(device => <tr key={device.id}><td><b>{device.name || device.serial_number}</b></td><td>{device.model || "—"}</td><td><code dir="ltr">{device.serial_number}</code></td><td>{t(protocolNames[device.protocol] || device.protocol)}</td><td>{device.branch_name || "—"}</td><td><span className={`status-pill ${device.status === "online" ? "" : "offline"}`}>{device.status === "online" ? t("متصل") : device.status === "disabled" ? t("معطل") : t("بانتظار الاتصال")}</span></td><td dir="ltr">{device.last_seen_at ? new Date(device.last_seen_at).toLocaleString(language === "ar" ? "ar-SA" : "en-GB", { timeZone: timezone }) : "—"}</td><td><button className="button secondary print-hide" onClick={() => setModal({ type: "device", item: device })}>{t("تعديل")}</button> <button className="button danger print-hide" disabled={busy} onClick={() => void archive(`/api/company/devices/${device.id}`, t("الجهاز") + " " + device.serial_number)}>{t("أرشفة")}</button></td></tr>)}{!devices.length && <tr><td colSpan={8} className="empty-state">{t("لا توجد أجهزة مسجلة. أضف جهازًا ثم اتبع تعليمات إعداد البوابة.")}</td></tr>}</tbody></table></div></section>}
      {section === "shifts" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>{t("الورديات")}</h2><p>{t("حدد أوقات العمل وفترة السماح، ثم عيّن الوردية لكل موظف.")}</p></div><button className="button primary print-hide" onClick={() => setModal({ type: "shift" })}>{t("+ إضافة وردية")}</button></div><div className="table-scroll"><table><thead><tr><th>{t("اسم الوردية")}</th><th>{t("البداية")}</th><th>{t("النهاية")}</th><th>{t("فترة السماح")}</th><th>{t("أيام العمل")}</th><th>{t("الإجراءات")}</th></tr></thead><tbody>{shifts.map(shift => <tr key={shift.id}><td><b>{shift.name}</b></td><td dir="ltr">{shift.start_time}</td><td dir="ltr">{shift.end_time}</td><td>{shift.grace_minutes}{" " + t("دقيقة")}</td><td>{parseWorkdays(shift.workdays).map(day => t(weekNames[day])).join(t("،") + " ")}</td><td><button className="button secondary print-hide" onClick={() => setModal({ type: "shift", item: shift })}>{t("تعديل")}</button> <button className="button danger print-hide" disabled={busy} onClick={() => void archive(`/api/company/shifts/${shift.id}`, t("الوردية") + " " + shift.name)}>{t("أرشفة")}</button></td></tr>)}{!shifts.length && <tr><td colSpan={6} className="empty-state">{t("لم تتم إضافة ورديات بعد.")}</td></tr>}</tbody></table></div><h3>{t("تعيين الورديات للموظفين")}</h3><div className="table-scroll"><table><thead><tr><th>{t("الموظف")}</th><th>{t("الفرع")}</th><th>{t("الوردية الحالية")}</th><th>{t("تغيير الوردية")}</th></tr></thead><tbody>{employees.map(employee => <tr key={employee.id}><td>{employee.name} <code>{employee.employee_code}</code></td><td>{employee.branch_name || "—"}</td><td>{employee.shift_name || t("غير معيّنة")}</td><td><select value={employee.shift_id || ""} disabled={busy} onChange={event => void assignShift(employee.id, event.target.value)}><option value="">{t("بدون وردية")}</option>{shifts.map(shift => <option key={shift.id} value={shift.id}>{shift.name}</option>)}</select></td></tr>)}</tbody></table></div></section>}
      {section === "attendance" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>{t("تقرير الحضور اليومي")}</h2><p>{t("يعرض أول حضور وآخر انصراف والتأخير والانصراف المبكر والإضافي وفق الوردية المعينة.")}</p></div><div className="ops-report-actions print-hide"><input type="date" value={reportDate} onChange={event => setReportDate(event.target.value)} /><button className="button secondary" onClick={exportCsv}>CSV</button><button className="button secondary" onClick={exportExcel}>Excel</button><button className="button primary" onClick={() => window.print()}>{t("حفظ PDF")}</button></div></div><div className="ops-report-actions print-hide monthly-actions"><label>{t("الشهر") + " "}<input type="month" value={reportMonth} onChange={event => setReportMonth(event.target.value)} /></label><label>{t("الفرع")}<select value={reportBranch} onChange={event=>setReportBranch(event.target.value)}><option value="">{language==="ar"?"كل الفروع":"All branches"}</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><a className="button secondary" href={`/api/company/attendance/monthly?month=${reportMonth}&format=excel${reportBranch?"&branchId="+encodeURIComponent(reportBranch):""}`}>{t("تنزيل التقرير الشهري Excel")}</a></div><div className="print-report-title"><h1>{companyName || t("الشركة")}</h1><h2>{t("تقرير الحضور والانصراف —") + " "}{reportDate}</h2><p>{t("المنطقة الزمنية:") + " "}{timezone}{" " + t("· عدد الموظفين:") + " "}{attendance.length}</p></div><div className="table-scroll"><table><thead><tr><th>{t("الحالة")}</th><th>{t("الموظف")}</th><th>{t("الرقم")}</th><th>{t("الفرع")}</th><th>{t("الوردية")}</th><th>{t("أول حضور")}</th><th>{t("آخر انصراف")}</th><th>{t("البصمات")}</th><th>{t("التأخير")}</th><th>{t("انصراف مبكر")}</th><th>{t("إضافي")}</th><th>{language==="ar"?"مدة التواجد":"Presence duration"}</th></tr></thead><tbody>{attendance.map(row => <tr key={row.employee_id}><td>{t(statusLabel(row.status))}{row.incomplete_punch && <small> · {language === "ar" ? "بصمة ناقصة" : "Incomplete punch"}</small>}</td><td><b>{row.employee_name}</b></td><td><code>{row.employee_code}</code></td><td>{row.branch_name || "—"}</td><td>{row.shift_name || t("غير معيّنة")}</td><td dir="ltr">{clock(row.first_punch, timezone, language)}</td><td dir="ltr">{clock(row.last_punch, timezone, language)}</td><td>{row.punch_count}</td><td>{minutes(row.late_minutes, t("د"))}</td><td>{minutes(row.early_leave_minutes, t("د"))}</td><td>{minutes(row.overtime_minutes, t("د"))}</td><td dir="ltr">{row.gross_presence_minutes==null?"—":Math.floor(row.gross_presence_minutes/60)+":"+String(row.gross_presence_minutes%60).padStart(2,"0")}</td></tr>)}{!attendance.length && <tr><td colSpan={12} className="empty-state">{t("لا توجد بيانات في هذا التاريخ.")}</td></tr>}</tbody></table></div></section>}
      {section === "leaves" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>{t("الإجازات")}</h2><p>{t("سجّل الإجازات المعتمدة؛ ستظهر حالتها في تقرير الحضور اليومي.")}</p></div></div><form className="form create-form leave-form" onSubmit={event => void addLeave(event)}><label>{t("الموظف *")}<select name="employeeId" required defaultValue=""><option value="" disabled>{t("اختر الموظف")}</option>{employees.map(employee => <option value={employee.id} key={employee.id}>{employee.name} — {employee.employee_code}</option>)}</select></label><label>{t("نوع الإجازة *")}<input name="leaveType" required minLength={2} maxLength={40} placeholder={t("سنوية، مرضية…")} /></label><label>{t("من تاريخ *")}<input type="date" name="startsOn" required /></label><label>{t("إلى تاريخ *")}<input type="date" name="endsOn" required /></label><label className="wide">{t("ملاحظات")}<input name="note" maxLength={500} /></label><button className="button primary" disabled={busy}>{t("تسجيل الإجازة")}</button></form><div className="table-scroll"><table><thead><tr><th>{t("الموظف")}</th><th>{t("النوع")}</th><th>{t("من")}</th><th>{t("إلى")}</th><th>{t("الحالة")}</th><th>{t("ملاحظات")}</th></tr></thead><tbody>{leaves.map(leave => <tr key={leave.id}><td>{leave.employee_name} <code>{leave.employee_code}</code></td><td>{leave.leave_type}</td><td>{leave.starts_on}</td><td>{leave.ends_on}</td><td>{leave.status === "approved" ? t("معتمدة") : leave.status === "rejected" ? t("مرفوضة") : t("معلقة")}</td><td>{leave.note || "—"}</td></tr>)}{!leaves.length && <tr><td colSpan={6} className="empty-state">{t("لا توجد إجازات مسجلة.")}</td></tr>}</tbody></table></div></section>}
    </section>
    {modal && <div className="modal-backdrop print-hide" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="ops-modal-title"><div className="modal-head"><div><span className="eyebrow">{t("إعدادات مساحة الشركة")}</span><h2 id="ops-modal-title">{modal.type === "device" ? modal.item ? t("تعديل جهاز") : t("تسجيل جهاز جديد") : modal.item ? t("تعديل وردية") : t("إضافة وردية")}</h2></div><button className="close-button" onClick={() => setModal(null)} aria-label={t("إغلاق")}>×</button></div><form className="form create-form" onSubmit={event => void saveEntity(event)}>
      {modal.type === "device" ? <><label>{t("الرقم التسلسلي *")}<input name="serialNumber" required minLength={2} maxLength={100} defaultValue={modal.item?.serial_number || ""} /><small className="field-help">{t("تلاقي الرقم التسلسلي على ملصق الجهاز أو في إعداداته.")}</small></label><label>{t("اسم الجهاز")}<input name="name" maxLength={100} defaultValue={modal.item?.name || ""} /></label><label>{t("الموديل")}<input name="model" maxLength={100} defaultValue={modal.item?.model || ""} placeholder="ZKTeco WL30" /></label><label>{t("نوع الربط")}<select name="protocol" defaultValue={modal.item?.protocol || "zkteco_adms"}><option value="zkteco_adms">{t("ZKTeco عبر بوابة")}</option><option value="hikvision_isup">Hikvision ISUP</option><option value="hikvision_isapi">Hikvision ISAPI</option><option value="manual">{t("إدخال يدوي")}</option></select></label><label className="wide">{t("الفرع *")}<select name="branchId" required defaultValue={modal.item?.branch_id || branches.find(branch => branch.id === requestedBranch)?.id || (branches.length === 1 ? branches[0].id : "")}><option value="" disabled>{t("اختر الفرع")}</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name} — {branch.code}</option>)}</select></label></> : <><label className="wide">{t("اسم الوردية *")}<input name="name" required minLength={2} maxLength={100} defaultValue={modal.item?.name || ""} /></label><label>{t("بداية الدوام *")}<input name="startTime" type="time" required defaultValue={modal.item?.start_time || "08:00"} /></label><label>{t("نهاية الدوام *")}<input name="endTime" type="time" required defaultValue={modal.item?.end_time || "17:00"} /></label><label>{t("فترة السماح بالدقائق")}<input name="graceMinutes" type="number" min="0" max="240" defaultValue={modal.item?.grace_minutes ?? 10} /></label><fieldset className="wide zt-workdays"><legend>{t("أيام العمل")}</legend>{weekNames.map((day, index) => <label key={day}><input type="checkbox" name="workdays" value={index} defaultChecked={parseWorkdays(modal.item?.workdays).includes(index)} />{t(day)}</label>)}</fieldset></>}
      <div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setModal(null)}>{t("إلغاء")}</button><button className="button primary" disabled={busy || (modal.type === "device" && !branches.length)}>{busy ? t("جارٍ الحفظ…") : t("حفظ")}</button></div>
    </form></section></div>}
    <style jsx global>{`@media print { body { background:#fff !important; color:#111 !important; } .workspace-top, .workspace-welcome, .ops-tabs, .print-hide, .panel-heading { display:none !important; } .workspace-shell, .workspace-content, .panel { width:100% !important; margin:0 !important; padding:0 !important; border:0 !important; box-shadow:none !important; } .print-report-title { display:block !important; } .table-scroll { overflow:visible !important; } table { font-size:10px !important; } th,td { padding:5px !important; } } .print-report-title { display:none; } .button.danger { background:#7f1d1d; color:#fff; border:0; } .ops-nav button { background:transparent; border:0; color:inherit; cursor:pointer; padding:8px 10px; border-radius:8px; } .ops-nav button.active { background:#dbeafe; color:#1d4ed8; } .import-result { white-space:pre-wrap; text-align:right; }`}</style>
  </main>;
}

function localToday(timezone: string) { return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
function localMonth(timezone: string) { return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit" }).format(new Date()); }
function clock(value: string | null, timezone: string, language: string) { return value ? new Intl.DateTimeFormat(language === "ar" ? "ar-SA" : "en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(value)) : "—"; }
function minutes(value: number | null | undefined, unit: string) { return value === null || value === undefined ? "—" : `${value} ${unit}`; }
function statusLabel(value: string | undefined) { return value === "present" ? "حاضر" : value === "absent" ? "غائب" : value === "leave" ? "إجازة" : value === "day_off" ? "راحة" : "بدون وردية"; }
function parseWorkdays(value?: string) { try { const parsed = JSON.parse(value || "[0,1,2,3,4]"); return Array.isArray(parsed) ? parsed.map(Number).filter(day => day >= 0 && day <= 6) : [0,1,2,3,4]; } catch { return [0,1,2,3,4]; } }
function download(data: string, filename: string, type: string) { const url = URL.createObjectURL(new Blob([data], { type })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url); }
