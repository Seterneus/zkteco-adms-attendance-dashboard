"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type Company = { id: string; name: string; slug: string; email: string | null; phone: string | null; country: string; timezone: string; admin_name: string | null; admin_email: string | null; admin_status: string | null; branch_name: string | null; branch_city: string | null; plan: string; status: string; branches_count: number; employees_count: number; devices_count: number; created_at: string };

export default function AdminDashboard() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [activationUrl, setActivationUrl] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/companies", { cache: "no-store" });
      const body = await response.json();
      if (response.status === 401) { setAuthenticated(false); return; }
      if (!response.ok) throw new Error(body.error || "???? ????? ???????.");
      setAuthenticated(true);
      setCompanies(body.companies as Company[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "??? ??? ????? ????? ????????."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "???? ????? ??????.");
      setAuthenticated(true); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "???? ????? ??????."); }
    finally { setBusy(false); }
  }

  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const response = await fetch("/api/companies", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "???? ????? ??????.");
      setCompanies(current => [body.company as Company, ...current]);
      setActivationUrl(new URL(body.activationPath, window.location.origin).toString());
      setNotice(`?? ????? ${body.company.name}. ???? ???? ??????? ??? ????? ??????? ?????? ???? ???? 7 ????.`);
      setShowCreate(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "???? ????? ??????."); }
    finally { setBusy(false); }
  }

  async function updateCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editingCompany) return;
    setBusy(true); setError(""); setNotice("");
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch("/api/companies/" + encodeURIComponent(editingCompany.id), { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "???? ??? ?????? ??????.");
      setEditingCompany(null); setNotice("?? ??? ?????? ?????? ?????? ???????."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "???? ??? ????????."); }
    finally { setBusy(false); }
  }

  async function resendActivation(company: Company) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/companies/" + encodeURIComponent(company.id) + "/invite", { method: "POST" });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "???? ????? ???? ???????.");
      setActivationUrl(new URL(body.activationPath, window.location.origin).toString());
      setNotice("?? ????? ???? ????? ????. ????? ?????? ?????? ??????? ???? 7 ????.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "???? ????? ???? ???????."); }
    finally { setBusy(false); }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false); setCompanies([]);
  }

  if (loading) return <main className="center-screen"><div className="loader-card"><span className="brand-mark">ZT</span><strong>???? ????? ???? ??????</strong><span className="spinner" /></div></main>;
  if (!authenticated) return <main className="login-screen"><section className="login-card"><div className="login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>TIME ATTENDANCE � PLATFORM</small></span></div><div className="login-illustration" aria-hidden="true"><svg viewBox="0 0 440 150" role="presentation"><defs><linearGradient id="attendanceGradient" x1="0" x2="1"><stop stopColor="#5b68df"/><stop offset="1" stopColor="#8875e8"/></linearGradient></defs><rect x="104" y="19" width="236" height="117" rx="16" fill="#fff" stroke="#e7eafb"/><rect x="121" y="37" width="90" height="9" rx="4" fill="#39477e"/><rect x="121" y="54" width="127" height="6" rx="3" fill="#d8ddef"/><circle cx="300" cy="49" r="17" fill="#e5f7f0"/><path d="M300 39v11l8 5" fill="none" stroke="#22a77d" strokeWidth="3" strokeLinecap="round"/><rect x="121" y="75" width="202" height="43" rx="9" fill="#f6f7fc"/><circle cx="142" cy="96" r="12" fill="#ffe5d8"/><path d="M132 97c2-8 18-8 20 0v7h-20z" fill="#ff9569"/><rect x="163" y="89" width="65" height="5" rx="2" fill="#8590ad"/><rect x="163" y="100" width="43" height="5" rx="2" fill="#cbd1e2"/><rect x="255" y="87" width="54" height="18" rx="9" fill="#dff5ed"/><path d="m267 96 4 4 8-9" fill="none" stroke="#1fa77c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="72" cy="104" r="26" fill="url(#attendanceGradient)"/><path d="M64 104h16M72 96v16" stroke="#fff" strokeWidth="4" strokeLinecap="round"/><circle cx="362" cy="31" r="12" fill="#ffc96c"/><path d="M358 31h8m-4-4v8" stroke="#fff" strokeWidth="2" strokeLinecap="round"/></svg></div><div className="eyebrow">????? ??????</div><h1>???? ???? ??????</h1><p className="muted">???? ?????? ?????? ??????? ??????? ??????.</p><form className="form" onSubmit={login}><label>?????? ??????????<input name="email" type="email" autoComplete="username" required /></label><label>???? ??????<input name="password" type="password" autoComplete="current-password" required /></label>{error && <p className="error-message" role="alert">{error}</p>}<button className="button primary full" disabled={busy}>{busy ? "???? ??????." : "????? ??????"}</button></form><p className="login-foot">????? ?????? ?????? ?? ??????? ?????? ??????.</p></section></main>;

  const active = companies.filter(company => company.status === "active").length;
  const employees = companies.reduce((sum, company) => sum + Number(company.employees_count || 0), 0);
  const devices = companies.reduce((sum, company) => sum + Number(company.devices_count || 0), 0);
  return <main className="app-shell" dir="rtl">
    <aside className="sidebar"><div className="side-brand login-brand"><span className="brand-mark">ZT</span><span><b>ZIGTech</b><small>PLATFORM ADMIN</small></span></div><div className="side-label">????? ??????</div><div className="side-link selected"><span>?</span>???????</div><div className="side-link disabled"><span>?</span>??????????</div><div className="side-link disabled"><span>?</span>?????????</div><div className="side-bottom"><div className="admin-profile"><span className="avatar">A</span><span><b>???? ??????</b><small>???? ??????</small></span></div><button className="button ghost" onClick={logout}>????? ??????</button></div></aside>
    <section className="main-area"><header className="topbar"><div><span className="eyebrow">????? ???????</span><h1>??????? ??????? ?????</h1></div><div className="top-actions"><span className="live-dot">?????? ???</span><button className="button primary" onClick={() => { setError(""); setShowCreate(true); }}>+ ????? ????</button></div></header>
      <div className="content"><section className="dashboard-hero"><div className="hero-copy"><span className="hero-kicker">????? ?????? � ZIGTech</span><h2>?? ??????? ????? ????? ?? ???? ?????</h2><p>???? ??????? ??????? ????????? ???????? ?? ????? ????? ????? ?????.</p></div><svg className="dashboard-visual" viewBox="0 0 300 180" aria-hidden="true"><defs><linearGradient id="heroGradient" x1="0" x2="1"><stop stopColor="#ffae81"/><stop offset="1" stopColor="#ffd26e"/></linearGradient></defs><rect x="56" y="25" width="198" height="128" rx="16" fill="#fff" fillOpacity=".96"/><rect x="74" y="42" width="83" height="8" rx="4" fill="#5865a2"/><rect x="74" y="59" width="116" height="5" rx="2" fill="#d4d9ec"/><circle cx="215" cy="55" r="17" fill="#e2f6ef"/><path d="M215 46v10l7 4" fill="none" stroke="#23a77e" strokeWidth="3" strokeLinecap="round"/><rect x="74" y="77" width="162" height="54" rx="10" fill="#f5f6fc"/><circle cx="97" cy="103" r="12" fill="#ffe1d1"/><path d="M88 104c2-8 16-8 18 0v7H88z" fill="#ff9365"/><rect x="119" y="96" width="58" height="5" rx="2" fill="#8b94b0"/><rect x="119" y="107" width="41" height="4" rx="2" fill="#cbd0df"/><rect x="190" y="94" width="32" height="17" rx="8" fill="#dbf4ec"/><path d="m197 102 4 4 7-8" fill="none" stroke="#23a77e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="43" cy="130" r="22" fill="url(#heroGradient)"/><path d="M35 130h16m-8-8v16" stroke="#fff" strokeWidth="3" strokeLinecap="round"/><circle cx="259" cy="35" r="12" fill="#ffd16f"/><path d="M255 35h8m-4-4v8" stroke="#fff" strokeWidth="2" strokeLinecap="round"/></svg></section><div className="welcome-row"><div><h2>???? ???? ??? ??????</h2><p>????? ?????? ??????? ?????? ?????? ?????? ?? ???? ????.</p></div><span className="date-chip">???? ??????? � ??? ?????? ?????</span></div>
        {error && <div className="notice error-message" role="alert">{error}<button onClick={() => setError("")}>?????</button></div>}
        {notice && <div className="notice success-message"><span>{notice}{activationUrl && <code className="invite-link">{activationUrl}</code>}</span><div className="notice-actions">{activationUrl && <button className="copy-invite" onClick={() => void navigator.clipboard.writeText(activationUrl)}>??? ???? ???????</button>}<button onClick={() => { setNotice(""); setActivationUrl(""); }}>?????</button></div></div>}
        <div className="stats-grid"><article className="stat-card"><div className="stat-icon blue">?</div><span>?????? ???????</span><strong>{companies.length}</strong><small>?? ?????? ????? ???????</small></article><article className="stat-card"><div className="stat-icon green">�</div><span>????? ????</span><strong>{active}</strong><small>????? ?????????</small></article><article className="stat-card"><div className="stat-icon purple">?</div><span>????????</span><strong>{employees}</strong><small>??? ?? ???????</small></article><article className="stat-card"><div className="stat-icon orange">?</div><span>????? ??????</span><strong>{devices}</strong><small>????? ?????</small></article></div>
        <section className="panel"><div className="panel-heading"><div><h2>????? ???????</h2><p>???? ?????? ?????? ??????? ????? ????? ??????.</p></div><button className="button secondary" onClick={() => void load()}>????? ???????</button></div><div className="table-scroll"><table><thead><tr><th>??????</th><th>???????</th><th>??????</th><th>??????</th><th>????????</th><th>???????</th><th>??????</th><th>?????????</th></tr></thead><tbody>{companies.map(company => <tr key={company.id}><td><div className="company-cell"><span className="company-avatar">{company.name.slice(0, 1)}</span><span><b>{company.name}</b><small>{company.slug}</small></span></div></td><td dir="ltr">{company.admin_email || "-"}{company.admin_status === "invited" && <small className="sub-status">??????? ???????</small>}</td><td><span className={`plan-pill ${company.plan}`}>{planLabel(company.plan)}</span></td><td>{company.branches_count}</td><td>{company.employees_count}</td><td>{company.devices_count}</td><td><span className="status-pill">{company.status === "active" ? "????" : company.status}</span></td><td><div className="table-tools"><button className="button secondary invite-button" onClick={() => { setError(""); setEditingCompany(company); }}>?????</button>{company.admin_status === "invited" && <button className="button ghost invite-button" disabled={busy} onClick={() => void resendActivation(company)}>???? ???????</button>}</div></td></tr>)}{!companies.length && <tr><td colSpan={8} className="empty-state"><span>?</span><b>?? ???? ????? ??? ????</b><small>???? ??? ????? ??? ???? ????? ??????.</small><button className="button primary" onClick={() => setShowCreate(true)}>????? ????</button></td></tr>}</tbody></table></div><div className="table-footer"><span>??? ???????: {companies.length}</span><span>????? ??????? ???????</span></div></section>
        <footer className="app-footer"><span>ZIGTech Time Attendance</span><span>???? ????? ?????? ?????????</span></footer>
      </div>
    </section>
    {showCreate && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowCreate(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="create-company-title"><div className="modal-head"><div><span className="eyebrow">????? ????? ??? ?????</span><h2 id="create-company-title">????? ????</h2><p className="muted modal-copy">????? ????? ??????? ????? ??????? ?? ???? ????? ???? ?????.</p></div><button className="close-button" onClick={() => setShowCreate(false)} aria-label="?????">x</button></div><form className="form create-form" onSubmit={createCompany}><label>??? ?????? *<input name="name" required minLength={2} maxLength={120} autoFocus /></label><label>???? ???????<select name="plan" defaultValue="trial"><option value="trial">???????</option><option value="starter">??????</option><option value="business">?????</option><option value="enterprise">??????</option></select></label><label>???? ??????<input name="email" type="email" /></label><label>??? ??????<input name="phone" type="tel" /></label><label>??? ????? ?????? *<input name="companyAdminName" required minLength={2} /></label><label>???? ??????? *<input name="companyAdminEmail" type="email" required /></label><label>??? ????? ??????? *<input name="branchName" required minLength={2} defaultValue="????? ???????" /></label><label>????? ?????<input name="branchCity" defaultValue="??????" /></label><label>??????<input name="country" defaultValue="??????? ??????? ????????" /></label><label>??????? ???????<select name="timezone" defaultValue="Asia/Riyadh"><option value="Asia/Riyadh">?????? (UTC+3)</option><option value="Africa/Cairo">??????? (UTC+2)</option><option value="Asia/Dubai">??? (UTC+4)</option></select></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setShowCreate(false)}>?????</button><button className="button primary" disabled={busy}>{busy ? "???? ????? ??????." : "????? ??????"}</button></div></form></section></div>}

    {editingCompany && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditingCompany(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="edit-company-title"><div className="modal-head"><div><span className="eyebrow">????? ?????? ??????</span><h2 id="edit-company-title">????? ??????</h2><p className="muted modal-copy">???? ?????? ?????? ?????? ??????? ?? ???.</p></div><button className="close-button" onClick={() => setEditingCompany(null)} aria-label="?????">x</button></div><form className="form create-form" onSubmit={updateCompany}><label>??? ?????? *<input name="name" required minLength={2} maxLength={120} defaultValue={editingCompany.name} /></label><label>??????<select name="plan" defaultValue={editingCompany.plan}><option value="trial">???????</option><option value="starter">??????</option><option value="business">?????</option><option value="enterprise">??????</option></select></label><label>?????? ??????????<input name="email" type="email" defaultValue={editingCompany.email || ""} /></label><label>??? ????? ?????? *<input name="adminName" required minLength={2} maxLength={120} defaultValue={editingCompany.admin_name || ""} /></label><label>???? ????? ?????? *<input name="adminEmail" type="email" required defaultValue={editingCompany.admin_email || ""} /></label><p className="muted wide">????? ?????? ????? ?????? ???? ????? ??????.</p><label>??????<input name="phone" type="tel" defaultValue={editingCompany.phone || ""} /></label><label>?????? *<input name="country" required defaultValue={editingCompany.country || "????????"} /></label><label>??????? ???????<select name="timezone" defaultValue={editingCompany.timezone || "Asia/Riyadh"}><option value="Asia/Riyadh">?????? (UTC+3)</option><option value="Africa/Cairo">??????? (UTC+2)</option><option value="Asia/Dubai">??? (UTC+4)</option></select></label><label>??? ????? ??????? *<input name="branchName" required minLength={2} defaultValue={editingCompany.branch_name || "????? ???????"} /></label><label>????? ?????<input name="branchCity" defaultValue={editingCompany.branch_city || ""} /></label><div className="modal-actions wide"><button type="button" className="button secondary" onClick={() => setEditingCompany(null)}>?????</button><button className="button primary" disabled={busy}>{busy ? "???? ?????." : "??? ?????????"}</button></div></form></section></div>}
  </main>;
}

function planLabel(plan: string) { return ({ trial: "???????", starter: "??????", business: "?????", enterprise: "??????" } as Record<string, string>)[plan] || plan; }

