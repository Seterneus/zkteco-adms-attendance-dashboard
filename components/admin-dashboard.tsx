"use client";

import { AdmsPanel } from "@/components/adms-panel";
import { DirectAdmsPanel } from "@/components/direct-adms-panel";
import { BrandMark } from "@/components/brand-mark";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Company = { id: string; name: string; slug: string; email: string | null; phone: string | null; country: string; timezone: string; admin_name: string | null; admin_email: string | null; admin_status: string | null; branch_name: string | null; branch_city: string | null; plan: string; status: string; branches_count: number; employees_count: number; devices_count: number; created_at: string; trial_ends_at: string | null };

export default function AdminDashboard() {
  const pathname=usePathname();
  const section=pathname.endsWith("/subscriptions")?"subscriptions":pathname.endsWith("/companies")?"companies":pathname.endsWith("/devices")?"devices":"overview";
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [subscription,setSubscription]=useState<Company|null>(null);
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

  async function saveSubscription(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!subscription)return;setBusy(true);setError("");setNotice("");
    try{const response=await fetch("/api/companies/"+encodeURIComponent(subscription.id)+"/subscription",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries()))});const body=await response.json();if(!response.ok)throw Error(body.error||"تعذر حفظ الاشتراك");setSubscription(null);setNotice("تم تحديث الاشتراك.");await load();}catch(e){setError(e instanceof Error?e.message:"تعذر حفظ الاشتراك");}finally{setBusy(false);}
  }
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false); setCompanies([]);
  }

  if (loading) return <main className="center-screen"><div className="loader-card"><BrandMark /><strong>جارٍ تحميل لوحة المنصة</strong><span className="spinner" /></div></main>;
  if (!authenticated) return <main className="login-screen"><section className="login-card"><div className="login-brand"><BrandMark /><span><b>ZIGTech</b><small>TIME ATTENDANCE · PLATFORM</small></span></div><div className="eyebrow">إدارة النظام</div><h1>دخول مدير المنصة</h1><p className="muted">سجّل الدخول لإدارة الشركات ومساحات الحضور.</p><form className="form" onSubmit={login}><label>البريد الإلكتروني<input name="email" type="email" autoComplete="username" required /></label><label>كلمة المرور<input name="password" type="password" autoComplete="current-password" required /></label>{error && <p className="error-message" role="alert">{error}</p>}<button className="button primary full" disabled={busy}>{busy ? "جارٍ التحقق…" : "تسجيل الدخول"}</button></form><p className="login-foot">تُدار بيانات الدخول من إعدادات الخادم الآمنة.</p></section></main>;

  const now=Date.now();
  const expired=(c:Company)=>Boolean(c.trial_ends_at&&Date.parse(c.trial_ends_at)<now);
  const soon=(c:Company)=>Boolean(c.trial_ends_at&&!expired(c)&&Date.parse(c.trial_ends_at)<=now+7*86400000);
  const active = companies.filter(company => ["active","trial"].includes(company.status)&&!expired(company)).length;
  const expiring=companies.filter(soon).length, expiredCount=companies.filter(expired).length, suspended=companies.filter(c=>c.status==="suspended").length;
  const invited=companies.filter(c=>c.admin_status==="invited").length;
  const visible=companies.filter(c=>[c.name,c.slug,c.admin_email||""].join(" ").toLowerCase().includes(search.trim().toLowerCase())&&(filter==="all"||(filter==="expired"?expired(c):filter==="soon"?soon(c):c.status===filter)));
  const nav=[["/admin","نظرة عامة","dashboard"],["/admin/companies","الشركات","building"],["/admin/subscriptions","الاشتراكات","card"],["/admin/devices","ربط الأجهزة","device"]];
  const heading={overview:"نظرة عامة على المنصة",companies:"إدارة الشركات",subscriptions:"إدارة الاشتراكات",devices:"ربط الأجهزة"}[section];
  const employees = companies.reduce((sum, company) => sum + Number(company.employees_count || 0), 0);
  const devices = companies.reduce((sum, company) => sum + Number(company.devices_count || 0), 0);
  return <main className="app-shell zt-admin" dir="rtl">
    <aside className="sidebar"><div className="side-brand login-brand"><BrandMark /><span><b>ZIGTech</b><small>TIME, SIMPLIFIED.</small></span></div><div className="side-label">إدارة المنصة</div><nav aria-label="إدارة المنصة">{nav.map(([href,label,icon],i)=><Link key={href} href={href} className={"side-link "+(["overview","companies","subscriptions","devices"][i]===section?"selected":"")}><AdminIcon name={icon}/>{label}</Link>)}</nav><div className="side-bottom"><div className="admin-profile"><span className="avatar">A</span><span><b>مدير المنصة</b><small>Super Admin</small></span></div><button className="button ghost" onClick={logout}>تسجيل الخروج</button></div></aside>
    <section className="main-area"><header className="topbar"><div><span className="eyebrow">إدارة العملاء</span><h1>{heading}</h1></div><div className="top-actions"><button className="button secondary" onClick={()=>void load()}><AdminIcon name="refresh"/> تحديث</button><button className="button primary" onClick={() => { setError(""); setShowCreate(true); }}>+ إنشاء شركة</button></div></header>
      <div className="content">{section==="overview"&&<section className="admin-intro"><div><span className="hero-kicker">ZIGTech · Platform</span><h2>إدارة أذكى، وقت أفضل.</h2><p>تابع حالة الشركات والاشتراكات والأجهزة من مكان واحد.</p></div><div className="admin-intro-icon"><AdminIcon name="dashboard"/></div></section>}
        {error && <div className="notice error-message" role="alert">{error}<button onClick={() => setError("")}>إغلاق</button></div>}
        {notice && <div className="notice success-message"><span>{notice}{activationUrl && <code className="invite-link">{activationUrl}</code>}</span><div className="notice-actions">{activationUrl && <button className="copy-invite" onClick={() => void navigator.clipboard.writeText(activationUrl)}>نسخ رابط التفعيل</button>}<button onClick={() => { setNotice(""); setActivationUrl(""); }}>إغلاق</button></div></div>}
        {section==="overview"&&<><div className="stats-grid">{[["الشركات",companies.length,"building"],["اشتراكات سارية",active,"card"],["الموظفون",employees,"users"],["أجهزة مسجلة",devices,"device"],["تنتهي خلال 7 أيام",expiring,"clock"],["اشتراكات منتهية",expiredCount,"alert"],["شركات موقوفة",suspended,"lock"],["بانتظار تفعيل الحساب",invited,"users"]].map(([label,value,icon])=><article key={String(label)} className="stat-card"><div className="stat-icon"><AdminIcon name={String(icon)}/></div><span>{label}</span><strong>{value}</strong></article>)}</div><section className="panel admin-insights"><h2>متابعة ذكية</h2><div className="admin-alerts"><Link href="/admin/subscriptions">{expiring} اشتراكات قريبة الانتهاء</Link><Link href="/admin/subscriptions">{expiredCount} اشتراكات منتهية</Link><Link href="/admin/companies">{invited} حسابات بانتظار التفعيل</Link></div><p>المؤشرات محسوبة من بيانات الشركات المسجلة، وليست حالة اتصال الأجهزة مباشرة.</p></section></>}
        {section==="subscriptions"&&<section className="panel admin-subscriptions"><div className="panel-heading"><div><h2>الاشتراكات والتجديد</h2><p>تغيير الباقة، تاريخ الانتهاء، وإيقاف أو إعادة تفعيل الاشتراك.</p></div></div><div className="admin-filters"><input aria-label="بحث عن شركة" placeholder="ابحث عن شركة..." value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="حالة الاشتراك" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">الكل</option><option value="soon">تنتهي قريبًا</option><option value="expired">منتهية</option><option value="active">نشطة</option><option value="suspended">موقوفة</option><option value="trial">تجريبية</option></select></div><div className="table-scroll"><table><thead><tr><th>الشركة</th><th>الباقة</th><th>الانتهاء</th><th>الحالة</th><th>الأجهزة المسجلة</th><th>الإجراء</th></tr></thead><tbody>{visible.map(c=><tr key={c.id}><td>{c.name}</td><td>{planLabel(c.plan)}</td><td>{c.trial_ends_at?.slice(0,10)||"غير محدد"}</td><td><span className={"status-pill "+(expired(c)||c.status==="suspended"?"admin-warn":"")}>{c.status==="suspended"?"موقوف":expired(c)?"منتهي":soon(c)?"ينتهي قريبًا":c.status==="trial"?"تجريبي":c.status==="active"?"نشط":c.status}</span></td><td>{c.devices_count}</td><td><button className="button secondary" onClick={()=>{setError("");setSubscription(c)}}>إدارة الاشتراك</button></td></tr>)}{!visible.length&&<tr><td colSpan={6}>لا توجد نتائج</td></tr>}</tbody></table></div></section>}
        {(section==="overview"||section==="companies")&&<section className="panel"><div className="panel-heading"><div><h2>قائمة الشركات</h2><p>أنشئ الشركة والفرع الرئيسي وحساب مسؤول الشركة.</p></div><input className="admin-search" aria-label="بحث عن شركة" placeholder="بحث عن شركة..." value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="table-scroll"><table><thead><tr><th>الشركة</th><th>المسؤول</th><th>الباقة</th><th>الفروع</th><th>الموظفون</th><th>الأجهزة</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{visible.map(company => <tr key={company.id}><td><div className="company-cell"><span className="company-avatar">{company.name.slice(0, 1)}</span><span><b>{company.name}</b><small>{company.slug}</small></span></div></td><td dir="ltr">{company.admin_email || "—"}{company.admin_status === "invited" && <small className="sub-status">بانتظار التفعيل</small>}</td><td><span className={`plan-pill ${company.plan}`}>{planLabel(company.plan)}</span></td><td>{company.branches_count}</td><td>{company.employees_count}</td><td>{company.devices_count}</td><td><span className="status-pill">{company.status === "active" ? "نشطة" : company.status}</span></td><td><div className="table-tools"><button className="button secondary invite-button" onClick={() => setViewingCompany(company)}>بيانات الشركة</button><button className="button secondary invite-button" onClick={() => { setError(""); setEditingCompany(company); }}>تعديل</button>{company.admin_status === "invited" && <button className="button ghost invite-button" disabled={busy} onClick={() => void resendActivation(company)}>رابط التفعيل</button>}</div></td></tr>)}{!companies.length && <tr><td colSpan={8} className="empty-state"><span>◫</span><b>لا توجد شركات حتى الآن</b><small>أنشئ أول مساحة عمل لبدء إعداد النظام.</small><button className="button primary" onClick={() => setShowCreate(true)}>إنشاء شركة</button></td></tr>}</tbody></table></div><div className="table-footer"><span>عدد النتائج: {companies.length}</span><span>قائمة الشركات الحالية</span></div></section>
        }{section==="devices"&&<DirectAdmsPanel />}<footer className="app-footer"><span>ZIGTech Time Attendance</span><span>منصة إدارة الحضور والانصراف</span></footer>
      </div>
    </section>
    {subscription&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="إدارة الاشتراك"><div className="modal-head"><h2>{subscription.name} · الاشتراك</h2><button className="close-button" onClick={()=>setSubscription(null)} aria-label="إغلاق">×</button></div><form className="form" onSubmit={saveSubscription}><label>الباقة<select name="plan" defaultValue={subscription.plan}><option value="trial">تجريبية</option><option value="starter">أساسية</option><option value="business">أعمال</option><option value="enterprise">مؤسسات</option></select></label><label>الحالة<select name="status" defaultValue={subscription.status}><option value="active">نشط</option><option value="trial">تجريبي</option><option value="suspended">موقوف</option></select></label><label>نهاية الاشتراك<input type="date" name="licenseEndsOn" defaultValue={subscription.trial_ends_at?.slice(0,10)||""}/></label><p className="muted">ترك التاريخ فارغًا يعني عدم تحديد تاريخ انتهاء.</p>{error&&<p role="alert">{error}</p>}<button className="button primary" disabled={busy}>حفظ الاشتراك</button></form></section></div>}
    {showCreate && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowCreate(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="create-company-title"><div className="modal-head"><div><span className="eyebrow">إضافة مساحة عمل جديدة</span><h2 id="create-company-title">إنشاء شركة</h2><p className="muted modal-copy">سننشئ الفرع الرئيسي وحساب المسؤول مع رابط تفعيل لمرة واحدة.</p></div><button className="close-button" onClick={() => setShowCreate(false)} aria-label="إغلاق">×</button></div><form className="form create-form" onSubmit={createCompany}><label>اسم الشركة *<input name="name" required minLength={2} maxLength={120} autoFocus /></label><label>باقة البداية<select name="plan" defaultValue="trial"><option value="trial">تجريبية</option><option value="starter">أساسية</option><option value="business">أعمال</option><option value="enterprise">مؤسسات</option></select></label><label>بريد الشركة<input name="email" type="email" /></label><label>رقم الهاتف<input name="phone" type="tel" /></label><label>اسم مسؤول الشركة *<input name="companyAdminName" required minLength={2} /></label><label>بريد المسؤول *<input name="companyAdminEmail" type="email" required /></label><label>اسم الفرع الرئيسي *<input name="branchName" required minLength={2} defaultValue="الفرع الرئيسي" /></label><label>مدينة الفرع<input name="branchCity" defaultValue="الرياض" /></label><label>الدولة<input name="country" defaultValue="المملكة العربية السعودية" /></label><label>المنطقة الزمنية<select name="timezone" defaultValue="Asia/Riyadh"><option value="Asia/Riyadh">الرياض (UTC+3)</option><option value="Africa/Cairo">القاهرة (UTC+2)</option><option value="Asia/Dubai">دبي (UTC+4)</option></select></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setShowCreate(false)}>إلغاء</button><button className="button primary" disabled={busy}>{busy ? "جارٍ إنشاء الشركة…" : "إنشاء الشركة"}</button></div></form></section></div>}

    {viewingCompany && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setViewingCompany(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="company-data-title"><div className="modal-head"><div><span className="eyebrow">بيانات الشركة</span><h2 id="company-data-title">{viewingCompany.name}</h2><p className="muted modal-copy">بيانات دخول مسؤول الشركة والرخصة.</p></div><button className="close-button" onClick={() => setViewingCompany(null)} aria-label="إغلاق">×</button></div><div className="company-details-grid"><div><small>رابط دخول الشركة</small><a dir="ltr" href={`${window.location.origin}/workspace`}>{window.location.host}/workspace</a></div><div><small>رمز الشركة</small><b dir="ltr">{viewingCompany.slug}</b></div><div><small>بريد مسؤول الشركة</small><b dir="ltr">{viewingCompany.admin_email || "غير مسجل"}</b></div><div><small>حالة الحساب</small><b>{viewingCompany.admin_status === "active" ? "مفعل" : viewingCompany.admin_status === "invited" ? "بانتظار التفعيل" : viewingCompany.admin_status || "غير معروف"}</b></div><div><small>نوع الرخصة</small><b>{planLabel(viewingCompany.plan)}</b></div><div><small>حالة الشركة</small><b>{viewingCompany.status === "active" ? "نشطة" : viewingCompany.status}</b></div><div><small>تاريخ انتهاء التجربة</small><b>{viewingCompany.trial_ends_at ? new Date(viewingCompany.trial_ends_at).toLocaleDateString("ar-SA") : "غير محدد"}</b></div><div><small>تاريخ إنشاء الشركة</small><b>{new Date(viewingCompany.created_at).toLocaleDateString("ar-SA")}</b></div><div className="wide"><AdmsPanel companyId={viewingCompany.id} suggestedDomain={`zigtech-${viewingCompany.id.slice(0,8)}.duckdns.org`} /></div><p className="muted wide">كلمة المرور الحالية لا يمكن عرضها. لتغييرها افتح «تعديل» واكتب كلمة مرور جديدة لمسؤول الشركة.</p></div><div className="modal-actions"><button className="button secondary" onClick={() => setViewingCompany(null)}>إغلاق</button><button className="button primary" onClick={() => { setViewingCompany(null); setEditingCompany(viewingCompany); }}>تعديل بيانات الشركة</button></div></section></div>}

    {editingCompany && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditingCompany(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="edit-company-title"><div className="modal-head"><div><span className="eyebrow">إدارة بيانات الشركة</span><h2 id="edit-company-title">تعديل الشركة</h2><p className="muted modal-copy">عدّل بيانات الشركة والفرع الرئيسي من هنا.</p></div><button className="close-button" onClick={() => setEditingCompany(null)} aria-label="إغلاق">×</button></div><form className="form create-form" onSubmit={updateCompany}><label>اسم الشركة *<input name="name" required minLength={2} maxLength={120} defaultValue={editingCompany.name} /></label><label>الباقة<select name="plan" defaultValue={editingCompany.plan}><option value="trial">تجريبية</option><option value="starter">أساسية</option><option value="business">أعمال</option><option value="enterprise">مؤسسات</option></select></label><label>البريد الإلكتروني<input name="email" type="email" defaultValue={editingCompany.email || ""} /></label><label>نهاية الاشتراك<input name="licenseEndsOn" type="date" defaultValue={editingCompany.trial_ends_at?.slice(0,10) ?? ""} /></label><label>حالة الاشتراك<select name="status" defaultValue={editingCompany.status}><option value="active">نشط</option><option value="suspended">موقوف</option></select></label><label>اسم مسؤول الشركة *<input name="adminName" required minLength={2} maxLength={120} defaultValue={editingCompany.admin_name || ""} /></label><label>بريد مسؤول الشركة *<input name="adminEmail" type="email" required defaultValue={editingCompany.admin_email || ""} /></label><p className="muted wide">تغيير البريد يغيّر بيانات دخول مسؤول الشركة.</p><label>كلمة مرور جديدة لمسؤول الشركة<input name="adminPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} placeholder="اتركها فارغة للاحتفاظ بالحالية" /></label><p className="muted wide">اترك الحقل فارغًا إذا لم ترغب في تغيير كلمة المرور. إذا كان الحساب بانتظار التفعيل، يظل تفعيل الرابط مطلوبًا.</p><label>الهاتف<input name="phone" type="tel" defaultValue={editingCompany.phone || ""} /></label><label>الدولة *<input name="country" required defaultValue={editingCompany.country || "السعودية"} /></label><label>المنطقة الزمنية<select name="timezone" defaultValue={editingCompany.timezone || "Asia/Riyadh"}><option value="Asia/Riyadh">الرياض (UTC+3)</option><option value="Africa/Cairo">القاهرة (UTC+2)</option><option value="Asia/Dubai">دبي (UTC+4)</option></select></label><label>اسم الفرع الرئيسي *<input name="branchName" required minLength={2} defaultValue={editingCompany.branch_name || "المقر الرئيسي"} /></label><label>مدينة الفرع<input name="branchCity" defaultValue={editingCompany.branch_city || ""} /></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setEditingCompany(null)}>إلغاء</button><button className="button primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ التعديلات"}</button></div></form></section></div>}
  </main>;
}

function planLabel(plan: string) { return ({ trial: "تجريبية", starter: "أساسية", business: "أعمال", enterprise: "مؤسسات" } as Record<string, string>)[plan] || plan; }

function AdminIcon({name}:{name:string}){const paths:Record<string,string>={dashboard:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",building:"M4 21h16 M6 21V7l6-4 6 4v14 M10 21v-5h4v5",card:"M3 5h18v14H3z M3 10h18 M6 15h5",device:"M4 4h16v16H4z M8 8h8 M8 12h8 M10 16h4",users:"M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0",clock:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2",alert:"M12 3 2 21h20z M12 9v5 M12 17h.01",lock:"M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3",refresh:"M20 8a8 8 0 1 0 0 8 M20 3v5h-5"};return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]||paths.dashboard}/></svg>}
