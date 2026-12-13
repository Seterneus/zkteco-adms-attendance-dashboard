"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type Company = { id: string; name: string; slug: string; email: string | null; phone: string | null; country: string; timezone: string; admin_name: string | null; admin_email: string | null; admin_status: string | null; branch_name: string | null; branch_city: string | null; plan: string; status: string; branches_count: number; employees_count: number; devices_count: number; created_at: string; trial_ends_at: string | null };

export default function AdminDashboard() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [viewingCompany, setViewingCompany] = useState<Company | null>(null);
  const [activationUrl, setActivationUrl] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/companies", { cache: "no-store" });
      const body = await response.json();
      if (response.status === 401) { setAuthenticated(false); return; }
      if (!response.ok) throw new Error(body.error || "تعذر تحميل الشركات.");
      setAuthenticated(true);
      setCompanies(body.companies as Company[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "حدث خطأ أثناء تحميل البيانات."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر تسجيل الدخول.");
      setAuthenticated(true); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تسجيل الدخول."); }
    finally { setBusy(false); }
  }

  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const response = await fetch("/api/companies", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر إنشاء الشركة.");
      setCompanies(current => [body.company as Company, ...current]);
      setActivationUrl(new URL(body.activationPath, window.location.origin).toString());
      setNotice(body.emailSent ? `تم إنشاء ${body.company.name} وإرسال رابط التفعيل إلى ${body.admin.email}. الرابط صالح لمدة 7 أيام.` : `تم إنشاء ${body.company.name}. إعداد إرسال البريد غير مكتمل؛ انسخ الرابط وأرسله إلى مسؤول الشركة. الرابط صالح لمدة 7 أيام.`);
      setShowCreate(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر إنشاء الشركة."); }
    finally { setBusy(false); }
  }

  async function updateCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editingCompany) return;
    setBusy(true); setError(""); setNotice("");
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch("/api/companies/" + encodeURIComponent(editingCompany.id), { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "تعذر حفظ بيانات الشركة.");
      setEditingCompany(null); setNotice(payload.adminPassword ? "تم حفظ بيانات الشركة وتحديث كلمة مرور مسؤولها." : "تم حفظ بيانات الشركة والفرع الرئيسي."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر حفظ البيانات."); }
    finally { setBusy(false); }
  }

  async function resendActivation(company: Company) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/companies/" + encodeURIComponent(company.id) + "/invite", { method: "POST" });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "تعذر إصدار رابط التفعيل.");
      setActivationUrl(new URL(body.activationPath, window.location.origin).toString());
      setNotice(body.emailSent ? `تم إرسال رابط تفعيل جديد إلى ${body.admin.email}. صالح لمدة 7 أيام.` : "تم إصدار رابط تفعيل جديد. إعداد البريد غير مكتمل؛ انسخه وأرسله لمسؤول الشركة. صالح لمدة 7 أيام.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر إصدار رابط التفعيل."); }
    finally { setBusy(false); }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false); setCompanies([]);
  }

  if (loading) return <main className="center-screen"><div className="loader-card"><span className="brand-mark">ZT</span><strong>جارٍ تحميل لوحة المنصة</strong><span className="spinner" /></div></main>;
  if (!authenticated) return <main className="login-screen"><section className="login-card"><div className="login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>TIME ATTENDANCE · PLATFORM</small></span></div><div className="login-illustration" aria-hidden="true"><svg viewBox="0 0 440 150" role="presentation"><defs><linearGradient id="attendanceGradient" x1="0" x2="1"><stop stopColor="#5b68df"/><stop offset="1" stopColor="#8875e8"/></linearGradient></defs><rect x="104" y="19" width="236" height="117" rx="16" fill="#fff" stroke="#e7eafb"/><rect x="121" y="37" width="90" height="9" rx="4" fill="#39477e"/><rect x="121" y="54" width="127" height="6" rx="3" fill="#d8ddef"/><circle cx="300" cy="49" r="17" fill="#e5f7f0"/><path d="M300 39v11l8 5" fill="none" stroke="#22a77d" strokeWidth="3" strokeLinecap="round"/><rect x="121" y="75" width="202" height="43" rx="9" fill="#f6f7fc"/><circle cx="142" cy="96" r="12" fill="#ffe5d8"/><path d="M132 97c2-8 18-8 20 0v7h-20z" fill="#ff9569"/><rect x="163" y="89" width="65" height="5" rx="2" fill="#8590ad"/><rect x="163" y="100" width="43" height="5" rx="2" fill="#cbd1e2"/><rect x="255" y="87" width="54" height="18" rx="9" fill="#dff5ed"/><path d="m267 96 4 4 8-9" fill="none" stroke="#1fa77c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="72" cy="104" r="26" fill="url(#attendanceGradient)"/><path d="M64 104h16M72 96v16" stroke="#fff" strokeWidth="4" strokeLinecap="round"/><circle cx="362" cy="31" r="12" fill="#ffc96c"/><path d="M358 31h8m-4-4v8" stroke="#fff" strokeWidth="2" strokeLinecap="round"/></svg></div><div className="eyebrow">إدارة النظام</div><h1>دخول مدير المنصة</h1><p className="muted">سجّل الدخول لإدارة الشركات ومساحات الحضور.</p><form className="form" onSubmit={login}><label>البريد الإلكتروني<input name="email" type="email" autoComplete="username" required /></label><label>كلمة المرور<input name="password" type="password" autoComplete="current-password" required /></label>{error && <p className="error-message" role="alert">{error}</p>}<button className="button primary full" disabled={busy}>{busy ? "جارٍ التحقق…" : "تسجيل الدخول"}</button></form><p className="login-foot">تُدار بيانات الدخول من إعدادات الخادم الآمنة.</p></section></main>;

  const active = companies.filter(company => company.status === "active").length;
  const employees = companies.reduce((sum, company) => sum + Number(company.employees_count || 0), 0);
  const devices = companies.reduce((sum, company) => sum + Number(company.devices_count || 0), 0);
  return <main className="app-shell" dir="rtl">
    <aside className="sidebar"><div className="side-brand login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>PLATFORM ADMIN</small></span></div><div className="side-label">إدارة المنصة</div><div className="side-link selected"><span>◫</span>الشركات</div><div className="side-link disabled"><span>◷</span>الاشتراكات</div><div className="side-link disabled"><span>⚙</span>الإعدادات</div><div className="side-bottom"><div className="admin-profile"><span className="avatar">A</span><span><b>مدير المنصة</b><small>مدير النظام</small></span></div><button className="button ghost" onClick={logout}>تسجيل الخروج</button></div></aside>
    <section className="main-area"><header className="topbar"><div><span className="eyebrow">إدارة العملاء</span><h1>الشركات ومساحات العمل</h1></div><div className="top-actions"><span className="live-dot">النظام نشط</span><button className="button primary" onClick={() => { setError(""); setShowCreate(true); }}>+ إنشاء شركة</button></div></header>
      <div className="content"><section className="dashboard-hero"><div className="hero-copy"><span className="hero-kicker">إدارة المنصة · ZIGTech</span><h2>كل الشركات وحضور فرقها في لوحة واحدة</h2><p>تابع الشركات والفروع والموظفين والأجهزة من مساحة إدارة واضحة وسهلة.</p></div><svg className="dashboard-visual" viewBox="0 0 300 180" aria-hidden="true"><defs><linearGradient id="heroGradient" x1="0" x2="1"><stop stopColor="#ffae81"/><stop offset="1" stopColor="#ffd26e"/></linearGradient></defs><rect x="56" y="25" width="198" height="128" rx="16" fill="#fff" fillOpacity=".96"/><rect x="74" y="42" width="83" height="8" rx="4" fill="#5865a2"/><rect x="74" y="59" width="116" height="5" rx="2" fill="#d4d9ec"/><circle cx="215" cy="55" r="17" fill="#e2f6ef"/><path d="M215 46v10l7 4" fill="none" stroke="#23a77e" strokeWidth="3" strokeLinecap="round"/><rect x="74" y="77" width="162" height="54" rx="10" fill="#f5f6fc"/><circle cx="97" cy="103" r="12" fill="#ffe1d1"/><path d="M88 104c2-8 16-8 18 0v7H88z" fill="#ff9365"/><rect x="119" y="96" width="58" height="5" rx="2" fill="#8b94b0"/><rect x="119" y="107" width="41" height="4" rx="2" fill="#cbd0df"/><rect x="190" y="94" width="32" height="17" rx="8" fill="#dbf4ec"/><path d="m197 102 4 4 7-8" fill="none" stroke="#23a77e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="43" cy="130" r="22" fill="url(#heroGradient)"/><path d="M35 130h16m-8-8v16" stroke="#fff" strokeWidth="3" strokeLinecap="round"/><circle cx="259" cy="35" r="12" fill="#ffd16f"/><path d="M255 35h8m-4-4v8" stroke="#fff" strokeWidth="2" strokeLinecap="round"/></svg></section><div className="welcome-row"><div><h2>نظرة عامة على المنصة</h2><p>إنشاء حسابات العملاء وإدارة مساحات الحضور في مكان واحد.</p></div><span className="date-chip">تعدد الشركات · عزل بيانات مستقل</span></div>
        {error && <div className="notice error-message" role="alert">{error}<button onClick={() => setError("")}>إغلاق</button></div>}
        {notice && <div className="notice success-message"><span>{notice}{activationUrl && <code className="invite-link">{activationUrl}</code>}</span><div className="notice-actions">{activationUrl && <button className="copy-invite" onClick={() => void navigator.clipboard.writeText(activationUrl)}>نسخ رابط التفعيل</button>}<button onClick={() => { setNotice(""); setActivationUrl(""); }}>إغلاق</button></div></div>}
        <div className="stats-grid"><article className="stat-card"><div className="stat-icon blue">◫</div><span>إجمالي الشركات</span><strong>{companies.length}</strong><small>كل مساحات العمل المسجلة</small></article><article className="stat-card"><div className="stat-icon green">✓</div><span>شركات نشطة</span><strong>{active}</strong><small>جاهزة للاستخدام</small></article><article className="stat-card"><div className="stat-icon purple">♙</div><span>الموظفون</span><strong>{employees}</strong><small>ضمن كل الشركات</small></article><article className="stat-card"><div className="stat-icon orange">▣</div><span>أجهزة البصمة</span><strong>{devices}</strong><small>أجهزة مسجلة</small></article></div>
        <section className="panel"><div className="panel-heading"><div><h2>قائمة الشركات</h2><p>أنشئ الشركة والفرع الرئيسي وحساب مسؤول الشركة.</p></div><button className="button secondary" onClick={() => void load()}>تحديث القائمة</button></div><div className="table-scroll"><table><thead><tr><th>الشركة</th><th>المسؤول</th><th>الباقة</th><th>الفروع</th><th>الموظفون</th><th>الأجهزة</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{companies.map(company => <tr key={company.id}><td><div className="company-cell"><span className="company-avatar">{company.name.slice(0, 1)}</span><span><b>{company.name}</b><small>{company.slug}</small></span></div></td><td dir="ltr">{company.admin_email || "—"}{company.admin_status === "invited" && <small className="sub-status">بانتظار التفعيل</small>}</td><td><span className={`plan-pill ${company.plan}`}>{planLabel(company.plan)}</span></td><td>{company.branches_count}</td><td>{company.employees_count}</td><td>{company.devices_count}</td><td><span className="status-pill">{company.status === "active" ? "نشطة" : company.status}</span></td><td><div className="table-tools"><button className="button secondary invite-button" onClick={() => setViewingCompany(company)}>بيانات الشركة</button><button className="button secondary invite-button" onClick={() => { setError(""); setEditingCompany(company); }}>تعديل</button>{company.admin_status === "invited" && <button className="button ghost invite-button" disabled={busy} onClick={() => void resendActivation(company)}>رابط التفعيل</button>}</div></td></tr>)}{!companies.length && <tr><td colSpan={8} className="empty-state"><span>◫</span><b>لا توجد شركات حتى الآن</b><small>أنشئ أول مساحة عمل لبدء إعداد النظام.</small><button className="button primary" onClick={() => setShowCreate(true)}>إنشاء شركة</button></td></tr>}</tbody></table></div><div className="table-footer"><span>عدد النتائج: {companies.length}</span><span>قائمة الشركات الحالية</span></div></section>
        <footer className="app-footer"><span>ZIGTech Time Attendance</span><span>منصة إدارة الحضور والانصراف</span></footer>
      </div>
    </section>
    {showCreate && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowCreate(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="create-company-title"><div className="modal-head"><div><span className="eyebrow">إضافة مساحة عمل جديدة</span><h2 id="create-company-title">إنشاء شركة</h2><p className="muted modal-copy">سننشئ الفرع الرئيسي وحساب المسؤول مع رابط تفعيل لمرة واحدة.</p></div><button className="close-button" onClick={() => setShowCreate(false)} aria-label="إغلاق">×</button></div><form className="form create-form" onSubmit={createCompany}><label>اسم الشركة *<input name="name" required minLength={2} maxLength={120} autoFocus /></label><label>باقة البداية<select name="plan" defaultValue="trial"><option value="trial">تجريبية</option><option value="starter">أساسية</option><option value="business">أعمال</option><option value="enterprise">مؤسسات</option></select></label><label>بريد الشركة<input name="email" type="email" /></label><label>رقم الهاتف<input name="phone" type="tel" /></label><label>اسم مسؤول الشركة *<input name="companyAdminName" required minLength={2} /></label><label>بريد المسؤول *<input name="companyAdminEmail" type="email" required /></label><label>اسم الفرع الرئيسي *<input name="branchName" required minLength={2} defaultValue="الفرع الرئيسي" /></label><label>مدينة الفرع<input name="branchCity" defaultValue="الرياض" /></label><label>الدولة<input name="country" defaultValue="المملكة العربية السعودية" /></label><label>المنطقة الزمنية<select name="timezone" defaultValue="Asia/Riyadh"><option value="Asia/Riyadh">الرياض (UTC+3)</option><option value="Africa/Cairo">القاهرة (UTC+2)</option><option value="Asia/Dubai">دبي (UTC+4)</option></select></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setShowCreate(false)}>إلغاء</button><button className="button primary" disabled={busy}>{busy ? "جارٍ إنشاء الشركة…" : "إنشاء الشركة"}</button></div></form></section></div>}

    {viewingCompany && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setViewingCompany(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="company-data-title"><div className="modal-head"><div><span className="eyebrow">بيانات الشركة</span><h2 id="company-data-title">{viewingCompany.name}</h2><p className="muted modal-copy">بيانات دخول مسؤول الشركة والرخصة.</p></div><button className="close-button" onClick={() => setViewingCompany(null)} aria-label="إغلاق">×</button></div><div className="company-details-grid"><div><small>رابط دخول الشركة</small><a dir="ltr" href={`${window.location.origin}/workspace`}>{window.location.host}/workspace</a></div><div><small>رمز الشركة</small><b dir="ltr">{viewingCompany.slug}</b></div><div><small>بريد مسؤول الشركة</small><b dir="ltr">{viewingCompany.admin_email || "غير مسجل"}</b></div><div><small>حالة الحساب</small><b>{viewingCompany.admin_status === "active" ? "مفعل" : viewingCompany.admin_status === "invited" ? "بانتظار التفعيل" : viewingCompany.admin_status || "غير معروف"}</b></div><div><small>نوع الرخصة</small><b>{planLabel(viewingCompany.plan)}</b></div><div><small>حالة الشركة</small><b>{viewingCompany.status === "active" ? "نشطة" : viewingCompany.status}</b></div><div><small>تاريخ انتهاء التجربة</small><b>{viewingCompany.trial_ends_at ? new Date(viewingCompany.trial_ends_at).toLocaleDateString("ar-SA") : "غير محدد"}</b></div><div><small>تاريخ إنشاء الشركة</small><b>{new Date(viewingCompany.created_at).toLocaleDateString("ar-SA")}</b></div><p className="muted wide">كلمة المرور الحالية لا يمكن عرضها. لتغييرها افتح «تعديل» واكتب كلمة مرور جديدة لمسؤول الشركة.</p></div><div className="modal-actions"><button className="button secondary" onClick={() => setViewingCompany(null)}>إغلاق</button><button className="button primary" onClick={() => { setViewingCompany(null); setEditingCompany(viewingCompany); }}>تعديل بيانات الشركة</button></div></section></div>}

    {editingCompany && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditingCompany(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="edit-company-title"><div className="modal-head"><div><span className="eyebrow">إدارة بيانات الشركة</span><h2 id="edit-company-title">تعديل الشركة</h2><p className="muted modal-copy">عدّل بيانات الشركة والفرع الرئيسي من هنا.</p></div><button className="close-button" onClick={() => setEditingCompany(null)} aria-label="إغلاق">×</button></div><form className="form create-form" onSubmit={updateCompany}><label>اسم الشركة *<input name="name" required minLength={2} maxLength={120} defaultValue={editingCompany.name} /></label><label>الباقة<select name="plan" defaultValue={editingCompany.plan}><option value="trial">تجريبية</option><option value="starter">أساسية</option><option value="business">أعمال</option><option value="enterprise">مؤسسات</option></select></label><label>البريد الإلكتروني<input name="email" type="email" defaultValue={editingCompany.email || ""} /></label><label>نهاية الاشتراك<input name="licenseEndsOn" type="date" defaultValue={editingCompany.trial_ends_at?.slice(0,10) ?? ""} /></label><label>حالة الاشتراك<select name="status" defaultValue={editingCompany.status}><option value="active">نشط</option><option value="suspended">موقوف</option></select></label><label>اسم مسؤول الشركة *<input name="adminName" required minLength={2} maxLength={120} defaultValue={editingCompany.admin_name || ""} /></label><label>بريد مسؤول الشركة *<input name="adminEmail" type="email" required defaultValue={editingCompany.admin_email || ""} /></label><p className="muted wide">تغيير البريد يغيّر بيانات دخول مسؤول الشركة.</p><label>كلمة مرور جديدة لمسؤول الشركة<input name="adminPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} placeholder="اتركها فارغة للاحتفاظ بالحالية" /></label><p className="muted wide">اترك الحقل فارغًا إذا لم ترغب في تغيير كلمة المرور. إذا كان الحساب بانتظار التفعيل، يظل تفعيل الرابط مطلوبًا.</p><label>الهاتف<input name="phone" type="tel" defaultValue={editingCompany.phone || ""} /></label><label>الدولة *<input name="country" required defaultValue={editingCompany.country || "السعودية"} /></label><label>المنطقة الزمنية<select name="timezone" defaultValue={editingCompany.timezone || "Asia/Riyadh"}><option value="Asia/Riyadh">الرياض (UTC+3)</option><option value="Africa/Cairo">القاهرة (UTC+2)</option><option value="Asia/Dubai">دبي (UTC+4)</option></select></label><label>اسم الفرع الرئيسي *<input name="branchName" required minLength={2} defaultValue={editingCompany.branch_name || "المقر الرئيسي"} /></label><label>مدينة الفرع<input name="branchCity" defaultValue={editingCompany.branch_city || ""} /></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setEditingCompany(null)}>إلغاء</button><button className="button primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ التعديلات"}</button></div></form></section></div>}
  </main>;
}

function planLabel(plan: string) { return ({ trial: "تجريبية", starter: "أساسية", business: "أعمال", enterprise: "مؤسسات" } as Record<string, string>)[plan] || plan; }
