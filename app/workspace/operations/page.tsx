"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type Branch = { id: string; name: string; code: string };
type Employee = { id: string; employee_code: string; name: string; department: string | null; branch_name: string | null; shift_id?: string | null; shift_name?: string | null };
type Device = { id: string; serial_number: string; name: string | null; model: string | null; protocol: string; status: string; branch_id?: string; branch_name: string | null; last_seen_at: string | null };
type Shift = { id: string; name: string; start_time: string; end_time: string; grace_minutes: number; workdays?: string };
type Attendance = { employee_id: string; employee_code: string; employee_name: string; department: string | null; branch_name: string | null; first_punch: string | null; last_punch: string | null; punch_count: number; shift_name?: string | null; late_minutes?: number | null; early_leave_minutes?: number | null; overtime_minutes?: number | null; status?: "present" | "absent" | "leave" | "day_off" | "unassigned" };
type Leave = { id: string; employee_id: string; employee_code: string; employee_name: string; leave_type: string; starts_on: string; ends_on: string; status: string; note: string | null };
type Modal = { type: "device"; item?: Device } | { type: "shift"; item?: Shift } | null;

const protocolNames: Record<string, string> = { zkteco_adms: "ZKTeco ADMS عبر بوابة", hikvision_isup: "Hikvision ISUP عبر موصل", hikvision_isapi: "Hikvision ISAPI عبر موصل", manual: "إدخال يدوي" };
const weekNames = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export default function OperationsPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [reportDate, setReportDate] = useState(localToday("Asia/Riyadh"));
  const [reportMonth, setReportMonth] = useState(localMonth("Asia/Riyadh"));
  const [timezone, setTimezone] = useState("Asia/Riyadh");
  const [companyName, setCompanyName] = useState("الشركة");
  const [section, setSection] = useState<"devices" | "shifts" | "attendance" | "leaves">("devices");
  const [modal, setModal] = useState<Modal>(null);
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
      if (!me.ok) throw new Error("تعذر التحقق من جلسة الشركة.");
      const meBody = await me.json();
      setAuthenticated(true);
      setCompanyName(meBody.workspace?.name || "الشركة");
      const urls = ["/api/company/branches", "/api/company/employees", "/api/company/devices", "/api/company/shifts", `/api/company/attendance?date=${reportDate}`, "/api/company/leaves"];
      const responses = await Promise.all(urls.map(url => fetch(url, { cache: "no-store" })));
      const bodies = await Promise.all(responses.map(response => response.json()));
      const failed = responses.findIndex(response => !response.ok);
      if (failed >= 0) throw new Error(bodies[failed].error || "تعذر تحميل بيانات النظام.");
      setBranches(bodies[0].branches as Branch[]);
      setEmployees(bodies[1].employees as Employee[]);
      setDevices(bodies[2].devices as Device[]);
      setShifts(bodies[3].shifts as Shift[]);
      setAttendance(bodies[4].attendance as Attendance[]);
      setTimezone(bodies[4].timezone || "Asia/Riyadh");
      setLeaves(bodies[5].leaves as Leave[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر الاتصال بالنظام."); }
    finally { setLoading(false); }
  }, [reportDate]);

  useEffect(() => { void load(); }, [load]);

  async function saveEntity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!modal) return;
    setBusy(true); setError(""); setNotice(""); setIngestToken("");
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const endpoint = modal.type === "device" ? "/api/company/devices" : "/api/company/shifts";
    const payload: Record<string, unknown> = { ...values };
    if (modal.type === "shift") {
      payload.graceMinutes = Number(values.graceMinutes || 0);
      payload.workdays = values.workdays ? String(values.workdays).split(",").map(Number) : [0, 1, 2, 3, 4];
    }
    try {
      const response = await fetch(modal.item ? `${endpoint}/${modal.item.id}` : endpoint, { method: modal.item ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر حفظ البيانات.");
      if (modal.type === "device" && typeof body.ingestToken === "string") setIngestToken(body.ingestToken);
      setModal(null); setNotice(modal.type === "device" ? "تم تسجيل الجهاز. إعداد الاتصال يتطلب تثبيت البوابة المناسبة." : "تم حفظ الوردية.");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر حفظ البيانات."); }
    finally { setBusy(false); }
  }

  async function archive(url: string, label: string) {
    if (!window.confirm(`هل تريد أرشفة ${label}؟`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(url, { method: "DELETE" }); const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر الأرشفة.");
      setNotice("تمت الأرشفة."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر الأرشفة."); }
    finally { setBusy(false); }
  }

  async function assignShift(employeeId: string, shiftId: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/company/assignments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ employeeId, shiftId, startsOn: localToday(timezone) }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "تعذر تعيين الوردية.");
      setNotice("تم تحديث وردية الموظف."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تعيين الوردية."); }
    finally { setBusy(false); }
  }

  async function addLeave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch("/api/company/leaves", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "تعذر تسجيل الإجازة.");
      event.currentTarget.reset(); setNotice("تم تسجيل الإجازة واعتمادها."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تسجيل الإجازة."); }
    finally { setBusy(false); }
  }

  function exportCsv() {
    const headers = ["الرقم الوظيفي", "اسم الموظف", "الفرع", "القسم", "الوردية", "الحالة", "أول حضور", "آخر انصراف", "عدد البصمات", "تأخير (دقيقة)", "انصراف مبكر (دقيقة)", "إضافي (دقيقة)"];
    const rows = [headers, ...attendance.map(row => [row.employee_code, row.employee_name, row.branch_name || "", row.department || "", row.shift_name || "", statusLabel(row.status), clock(row.first_punch, timezone), clock(row.last_punch, timezone), row.punch_count, row.late_minutes ?? "", row.early_leave_minutes ?? "", row.overtime_minutes ?? ""])];
    const escape = (value: string | number) => { const text = String(value); const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text; return `"${safe.replaceAll('"', '""')}"`; };
    download(`\uFEFF${rows.map(row => row.map(escape).join(",")).join("\r\n")}`, `attendance-${reportDate}.csv`, "text/csv;charset=utf-8");
  }

  function exportExcel() {
    const headers = ["الرقم الوظيفي", "اسم الموظف", "الفرع", "القسم", "الوردية", "الحالة", "أول حضور", "آخر انصراف", "عدد البصمات", "التأخير بالدقائق", "الانصراف المبكر بالدقائق", "الإضافي بالدقائق"];
    const rows: Array<Array<string | number>> = [headers, ...attendance.map(row => [row.employee_code, row.employee_name, row.branch_name || "", row.department || "", row.shift_name || "", statusLabel(row.status), clock(row.first_punch, timezone), clock(row.last_punch, timezone), row.punch_count, row.late_minutes ?? "", row.early_leave_minutes ?? "", row.overtime_minutes ?? ""])];
    const xmlEscape = (value: string | number) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    const xmlRows = rows.map(row => `<Row>${row.map(value => `<Cell><Data ss:Type="${typeof value === "number" ? "Number" : "String"}">${xmlEscape(value)}</Data></Cell>`).join("")}</Row>`).join("");
    const workbook = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="الحضور"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
    download(workbook, `attendance-${reportDate}.xls`, "application/vnd.ms-excel;charset=utf-8");
  }

  if (loading) return <main className="center-screen"><div className="loader-card"><span className="brand-mark">ZT</span><strong>جارٍ تحميل بيانات الحضور</strong><span className="spinner" /></div></main>;
  if (!authenticated) return <main className="login-screen"><section className="login-card"><div className="login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>TIME ATTENDANCE</small></span></div><h1>سجّل الدخول لإدارة الحضور</h1><p className="muted">افتح مساحة شركتك أولًا لمتابعة الأجهزة والورديات والتقارير.</p><a className="button primary full" href="/workspace">فتح مساحة الشركة</a></section></main>;

  return <main className="workspace-shell ops-shell">
    <header className="workspace-top"><div className="login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>TIME ATTENDANCE</small></span></div><nav className="ops-nav"><a href="/workspace">مساحة الشركة</a><a href="/workspace/transactions">سجل الحركات</a><button className={section === "devices" ? "active" : ""} onClick={() => setSection("devices")}>الأجهزة</button><button className={section === "shifts" ? "active" : ""} onClick={() => setSection("shifts")}>الورديات</button><button className={section === "attendance" ? "active" : ""} onClick={() => setSection("attendance")}>الحضور</button><button className={section === "leaves" ? "active" : ""} onClick={() => setSection("leaves")}>الإجازات</button></nav></header>
    <section className="workspace-content ops-content"><div className="workspace-welcome"><div><div className="eyebrow">إدارة الحضور</div><h1>الأجهزة والورديات والتقارير</h1><p>تابع سجلات الموظفين اليومية وإعدادات الاتصال من مساحة الشركة.</p></div><button className="button secondary print-hide" onClick={() => void load()}>تحديث البيانات</button></div>
      {error && <div className="workspace-error" role="alert">{error}</div>}{notice && <div className="ops-notice" role="status">{notice}</div>}{ingestToken && <div className="token-panel"><b>مفتاح بوابة الجهاز — انسخه الآن واحفظه في مكان آمن</b><code dir="ltr">{ingestToken}</code><button className="button secondary print-hide" onClick={() => void navigator.clipboard.writeText(ingestToken)}>نسخ المفتاح</button><small>لن يظهر المفتاح مرة أخرى. أرسله فقط إلى بوابة موثوقة ضمن شبكة شركتك.</small></div>}
      <div className="ops-tabs print-hide"><button className={section === "devices" ? "selected" : ""} onClick={() => setSection("devices")}>الأجهزة <b>{devices.length}</b></button><button className={section === "shifts" ? "selected" : ""} onClick={() => setSection("shifts")}>الورديات <b>{shifts.length}</b></button><button className={section === "attendance" ? "selected" : ""} onClick={() => setSection("attendance")}>تقرير الحضور</button><button className={section === "leaves" ? "selected" : ""} onClick={() => setSection("leaves")}>الإجازات</button></div>
      {section === "devices" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>أجهزة الحضور</h2><p>سجّل الجهاز ثم ثبّت موصل البوابة على جهاز داخل شبكة الفرع لبدء استقبال البصمات.</p></div><button className="button primary print-hide" onClick={() => setModal({ type: "device" })} disabled={!branches.length}>+ تسجيل جهاز</button></div><div className="protocol-note"><b>مهم:</b> التسجيل لا يربط الجهاز وحده. أجهزة ZKTeco تحتاج بوابة تشغيل دائمة في شبكة الفرع أو خادم متصل؛ وHikvision ISUP يحتاج مستقبلًا متوافقًا. تعليمات البوابة في مجلد <code dir="ltr">gateway</code> بالمشروع.</div><div className="table-scroll"><table><thead><tr><th>الجهاز</th><th>الموديل</th><th>الرقم التسلسلي</th><th>نوع الربط</th><th>الفرع</th><th>الحالة</th><th>آخر اتصال</th><th>إجراءات</th></tr></thead><tbody>{devices.map(device => <tr key={device.id}><td><b>{device.name || device.serial_number}</b></td><td>{device.model || "—"}</td><td><code dir="ltr">{device.serial_number}</code></td><td>{protocolNames[device.protocol] || device.protocol}</td><td>{device.branch_name || "—"}</td><td><span className={`status-pill ${device.status === "online" ? "" : "offline"}`}>{device.status === "online" ? "متصل" : device.status === "disabled" ? "معطل" : "بانتظار الاتصال"}</span></td><td dir="ltr">{device.last_seen_at ? new Date(device.last_seen_at).toLocaleString("ar-SA") : "—"}</td><td><button className="button secondary print-hide" onClick={() => setModal({ type: "device", item: device })}>تعديل</button> <button className="button danger print-hide" disabled={busy} onClick={() => void archive(`/api/company/devices/${device.id}`, `الجهاز ${device.serial_number}`)}>أرشفة</button></td></tr>)}{!devices.length && <tr><td colSpan={8} className="empty-state">لا توجد أجهزة مسجلة. أضف جهازًا ثم اتبع تعليمات إعداد البوابة.</td></tr>}</tbody></table></div></section>}
      {section === "shifts" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>الورديات</h2><p>حدد أوقات العمل وفترة السماح، ثم عيّن الوردية لكل موظف.</p></div><button className="button primary print-hide" onClick={() => setModal({ type: "shift" })}>+ إضافة وردية</button></div><div className="table-scroll"><table><thead><tr><th>اسم الوردية</th><th>البداية</th><th>النهاية</th><th>فترة السماح</th><th>أيام العمل</th><th>الإجراءات</th></tr></thead><tbody>{shifts.map(shift => <tr key={shift.id}><td><b>{shift.name}</b></td><td dir="ltr">{shift.start_time}</td><td dir="ltr">{shift.end_time}</td><td>{shift.grace_minutes} دقيقة</td><td>{parseWorkdays(shift.workdays).map(day => weekNames[day]).join("، ")}</td><td><button className="button secondary print-hide" onClick={() => setModal({ type: "shift", item: shift })}>تعديل</button> <button className="button danger print-hide" disabled={busy} onClick={() => void archive(`/api/company/shifts/${shift.id}`, `الوردية ${shift.name}`)}>أرشفة</button></td></tr>)}{!shifts.length && <tr><td colSpan={6} className="empty-state">لم تتم إضافة ورديات بعد.</td></tr>}</tbody></table></div><h3>تعيين الورديات للموظفين</h3><div className="table-scroll"><table><thead><tr><th>الموظف</th><th>الفرع</th><th>الوردية الحالية</th><th>تغيير الوردية</th></tr></thead><tbody>{employees.map(employee => <tr key={employee.id}><td>{employee.name} <code>{employee.employee_code}</code></td><td>{employee.branch_name || "—"}</td><td>{employee.shift_name || "غير معيّنة"}</td><td><select value={employee.shift_id || ""} disabled={busy} onChange={event => void assignShift(employee.id, event.target.value)}><option value="">بدون وردية</option>{shifts.map(shift => <option key={shift.id} value={shift.id}>{shift.name}</option>)}</select></td></tr>)}</tbody></table></div></section>}
      {section === "attendance" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>تقرير الحضور اليومي</h2><p>يعرض أول حضور وآخر انصراف والتأخير والانصراف المبكر والإضافي وفق الوردية المعينة.</p></div><div className="ops-report-actions print-hide"><input type="date" value={reportDate} onChange={event => setReportDate(event.target.value)} /><button className="button secondary" onClick={exportCsv}>CSV</button><button className="button secondary" onClick={exportExcel}>Excel</button><button className="button primary" onClick={() => window.print()}>حفظ PDF</button></div></div><div className="ops-report-actions print-hide monthly-actions"><label>الشهر <input type="month" value={reportMonth} onChange={event => setReportMonth(event.target.value)} /></label><a className="button secondary" href={`/api/company/attendance/monthly?month=${reportMonth}&format=excel`}>تنزيل التقرير الشهري Excel</a></div><div className="print-report-title"><h1>{companyName}</h1><h2>تقرير الحضور والانصراف — {reportDate}</h2><p>المنطقة الزمنية: {timezone} · عدد الموظفين: {attendance.length}</p></div><div className="table-scroll"><table><thead><tr><th>الحالة</th><th>الموظف</th><th>الرقم</th><th>الفرع</th><th>الوردية</th><th>أول حضور</th><th>آخر انصراف</th><th>البصمات</th><th>التأخير</th><th>انصراف مبكر</th><th>إضافي</th></tr></thead><tbody>{attendance.map(row => <tr key={row.employee_id}><td>{statusLabel(row.status)}</td><td><b>{row.employee_name}</b></td><td><code>{row.employee_code}</code></td><td>{row.branch_name || "—"}</td><td>{row.shift_name || "غير معيّنة"}</td><td dir="ltr">{clock(row.first_punch, timezone)}</td><td dir="ltr">{clock(row.last_punch, timezone)}</td><td>{row.punch_count}</td><td>{minutes(row.late_minutes)}</td><td>{minutes(row.early_leave_minutes)}</td><td>{minutes(row.overtime_minutes)}</td></tr>)}{!attendance.length && <tr><td colSpan={11} className="empty-state">لا توجد بيانات في هذا التاريخ.</td></tr>}</tbody></table></div></section>}
      {section === "leaves" && <section className="panel branch-panel"><div className="panel-heading"><div><h2>الإجازات</h2><p>سجّل الإجازات المعتمدة؛ ستظهر حالتها في تقرير الحضور اليومي.</p></div></div><form className="form create-form leave-form" onSubmit={event => void addLeave(event)}><label>الموظف *<select name="employeeId" required defaultValue=""><option value="" disabled>اختر الموظف</option>{employees.map(employee => <option value={employee.id} key={employee.id}>{employee.name} — {employee.employee_code}</option>)}</select></label><label>نوع الإجازة *<input name="leaveType" required minLength={2} maxLength={40} placeholder="سنوية، مرضية…" /></label><label>من تاريخ *<input type="date" name="startsOn" required /></label><label>إلى تاريخ *<input type="date" name="endsOn" required /></label><label className="wide">ملاحظات<input name="note" maxLength={500} /></label><button className="button primary" disabled={busy}>تسجيل الإجازة</button></form><div className="table-scroll"><table><thead><tr><th>الموظف</th><th>النوع</th><th>من</th><th>إلى</th><th>الحالة</th><th>ملاحظات</th></tr></thead><tbody>{leaves.map(leave => <tr key={leave.id}><td>{leave.employee_name} <code>{leave.employee_code}</code></td><td>{leave.leave_type}</td><td>{leave.starts_on}</td><td>{leave.ends_on}</td><td>{leave.status === "approved" ? "معتمدة" : leave.status === "rejected" ? "مرفوضة" : "معلقة"}</td><td>{leave.note || "—"}</td></tr>)}{!leaves.length && <tr><td colSpan={6} className="empty-state">لا توجد إجازات مسجلة.</td></tr>}</tbody></table></div></section>}
    </section>
    {modal && <div className="modal-backdrop print-hide" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="ops-modal-title"><div className="modal-head"><div><span className="eyebrow">إعدادات مساحة الشركة</span><h2 id="ops-modal-title">{modal.type === "device" ? modal.item ? "تعديل جهاز" : "تسجيل جهاز جديد" : modal.item ? "تعديل وردية" : "إضافة وردية"}</h2></div><button className="close-button" onClick={() => setModal(null)} aria-label="إغلاق">×</button></div><form className="form create-form" onSubmit={event => void saveEntity(event)}>
      {modal.type === "device" ? <><label>الرقم التسلسلي *<input name="serialNumber" required minLength={2} maxLength={100} defaultValue={modal.item?.serial_number || ""} /></label><label>اسم الجهاز<input name="name" maxLength={100} defaultValue={modal.item?.name || ""} /></label><label>الموديل<input name="model" maxLength={100} defaultValue={modal.item?.model || ""} placeholder="ZKTeco WL30" /></label><label>نوع الربط<select name="protocol" defaultValue={modal.item?.protocol || "zkteco_adms"}><option value="zkteco_adms">ZKTeco عبر بوابة</option><option value="hikvision_isup">Hikvision ISUP</option><option value="hikvision_isapi">Hikvision ISAPI</option><option value="manual">إدخال يدوي</option></select></label><label className="wide">الفرع *<select name="branchId" required defaultValue={modal.item?.branch_id || ""}><option value="" disabled>اختر الفرع</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name} — {branch.code}</option>)}</select></label></> : <><label className="wide">اسم الوردية *<input name="name" required minLength={2} maxLength={100} defaultValue={modal.item?.name || ""} /></label><label>بداية الدوام *<input name="startTime" type="time" required defaultValue={modal.item?.start_time || "08:00"} /></label><label>نهاية الدوام *<input name="endTime" type="time" required defaultValue={modal.item?.end_time || "17:00"} /></label><label>فترة السماح بالدقائق<input name="graceMinutes" type="number" min="0" max="240" defaultValue={modal.item?.grace_minutes ?? 10} /></label><label className="wide">أيام العمل — أرقام الأيام من 0 الأحد إلى 6 السبت<input name="workdays" defaultValue={parseWorkdays(modal.item?.workdays).join(",")} placeholder="0,1,2,3,4" /></label></>}
      <div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setModal(null)}>إلغاء</button><button className="button primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button></div>
    </form></section></div>}
    <style jsx global>{`@media print { body { background:#fff !important; color:#111 !important; } .workspace-top, .workspace-welcome, .ops-tabs, .print-hide, .panel-heading { display:none !important; } .workspace-shell, .workspace-content, .panel { width:100% !important; margin:0 !important; padding:0 !important; border:0 !important; box-shadow:none !important; } .print-report-title { display:block !important; } .table-scroll { overflow:visible !important; } table { font-size:10px !important; } th,td { padding:5px !important; } } .print-report-title { display:none; } .button.danger { background:#7f1d1d; color:#fff; border:0; } .ops-nav button { background:transparent; border:0; color:inherit; cursor:pointer; padding:8px 10px; border-radius:8px; } .ops-nav button.active { background:#dbeafe; color:#1d4ed8; } .import-result { white-space:pre-wrap; text-align:right; }`}</style>
  </main>;
}

function localToday(timezone: string) { return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
function localMonth(timezone: string) { return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit" }).format(new Date()); }
function clock(value: string | null, timezone: string) { return value ? new Intl.DateTimeFormat("ar-SA", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(value)) : "—"; }
function minutes(value: number | null | undefined) { return value === null || value === undefined ? "—" : `${value} د`; }
function statusLabel(value: string | undefined) { return value === "present" ? "حاضر" : value === "absent" ? "غائب" : value === "leave" ? "إجازة" : value === "day_off" ? "راحة" : "بدون وردية"; }
function parseWorkdays(value?: string) { try { const parsed = JSON.parse(value || "[0,1,2,3,4]"); return Array.isArray(parsed) ? parsed.map(Number).filter(day => day >= 0 && day <= 6) : [0,1,2,3,4]; } catch { return [0,1,2,3,4]; } }
function download(data: string, filename: string, type: string) { const url = URL.createObjectURL(new Blob([data], { type })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url); }
