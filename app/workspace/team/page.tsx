"use client";
import { FormEvent,useEffect,useState } from "react";
type User = { id:string;name:string;email:string;role:string;status:string;branch_name:string|null };
type Branch = { id:string;name:string;status:string };

export default function TeamPage() {
  const [users,setUsers]=useState<User[]>([]);
  const [branches,setBranches]=useState<Branch[]>([]);
  const [role,setRole]=useState("hr");
  const [error,setError]=useState("");
  const [link,setLink]=useState("");
  const [busy,setBusy]=useState(false);
  async function load() {
    const [usersResponse,branchesResponse]=await Promise.all([fetch("/api/company/users"),fetch("/api/company/branches")]);
    if (!usersResponse.ok) throw new Error("يلزم الدخول بحساب مدير الشركة.");
    setUsers((await usersResponse.json()).users);
    if (branchesResponse.ok) setBranches((await branchesResponse.json()).branches);
  }
  useEffect(() => { void load().catch(e=>setError(e.message)); },[]);
  async function change(method:string,body:object) {
    setBusy(true);setError("");setLink("");
    try {
      const response=await fetch("/api/company/users",{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
      const data=await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.activationPath) setLink(window.location.origin+data.activationPath);
      await load();
    } catch(e) { setError(e instanceof Error ? e.message : "تعذر الحفظ."); }
    finally { setBusy(false); }
  }
  function invite(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change("POST",Object.fromEntries(new FormData(event.currentTarget)));
  }
  const roles:Record<string,string>={company_admin:"مدير الشركة",hr:"الموارد البشرية",branch_manager:"مدير فرع",viewer:"قارئ"};
  const statuses:Record<string,string>={active:"نشط",invited:"بانتظار التفعيل",disabled:"معطّل"};
  return <main className="workspace-shell"><section className="workspace-content">
    <div className="panel-heading"><h1>فريق الشركة</h1><a href="/workspace" className="button secondary">مساحة الشركة</a></div>
    {error && <p className="workspace-error" role="alert">{error}</p>}
    {link && <div className="token-panel"><strong>رابط تفعيل صالح لمدة سبعة أيام</strong><code dir="ltr">{link}</code><button className="button secondary" onClick={()=>void navigator.clipboard.writeText(link)}>نسخ الرابط</button></div>}
    <section className="panel branch-panel"><div className="panel-heading"><h2>دعوة مستخدم</h2></div>
      <form className="form create-form" onSubmit={invite}>
      <label>الاسم<input name="name" required minLength={2} maxLength={120}/></label>
      <label>البريد<input name="email" type="email" required /></label>
      <label>الدور<select name="role" value={role} onChange={event=>setRole(event.target.value)}><option value="hr">الموارد البشرية</option><option value="branch_manager">مدير فرع</option></select></label>
      {role==="branch_manager" && <label>الفرع<select name="branchId" required defaultValue=""><option value="">اختر الفرع</option>{branches.filter(b=>b.status==="active").map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
      <div><button className="button primary" disabled={busy||!users.length}>إنشاء الدعوة</button></div></form>
    </section>
    <section className="panel branch-panel"><div className="table-scroll"><table><thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>الفرع</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>
      {users.map(u=><tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{roles[u.role]}</td><td>{u.branch_name||"—"}</td><td>{statuses[u.status]}</td><td>{["hr","branch_manager"].includes(u.role)&&u.status!=="disabled"&&<button className="button secondary" disabled={busy} onClick={()=>void change("PATCH",{id:u.id})}>تعطيل</button>}</td></tr>)}
    </tbody></table></div></section>
  </section></main>;
}
