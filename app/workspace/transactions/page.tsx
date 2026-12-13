"use client";
import { useWorkspaceLanguage } from "../workspace-frame";
import { FormEvent,useCallback,useEffect,useState } from "react";
type Option={id:string;name:string;serial_number?:string;employee_code?:string;status?:string};
type Punch={id:string;name:string;employee_code:string;device:string;branch:string|null;occurred_at:string;reason:string|null;corrected_by:string|null};

export default function TransactionsPage() {
  const { t, language } = useWorkspaceLanguage();
  const [events,setEvents]=useState<Punch[]>([]);
  const [branches,setBranches]=useState<Option[]>([]);
  const [devices,setDevices]=useState<Option[]>([]);
  const [employees,setEmployees]=useState<Option[]>([]);
  const [timezone,setTimezone]=useState("Asia/Riyadh");
  const [canEdit,setCanEdit]=useState(false);
  const [branch,setBranch]=useState("");
  const [device,setDevice]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [more,setMore]=useState(false);
  const load=useCallback(async (cursor?:Punch)=>{
    const query=new URLSearchParams({branch,device});
    if(cursor){query.set("before",cursor.occurred_at);query.set("beforeId",cursor.id);}
    const response=await fetch("/api/company/transactions?"+query);
    const body=await response.json();
    if(!response.ok)throw new Error(body.error);
    setEvents(current=>cursor?[...current,...body.events]:body.events);
    setMore(body.events.length===100);
  },[branch,device]);
  useEffect(()=>{void load().catch(e=>setError(e.message));},[load]);
  useEffect(()=>{
    void Promise.all(["me","branches","devices","employees"].map(async key=>(await fetch("/api/company/"+key)).json())).then(([me,b,d,e])=>{
      setTimezone(me.workspace?.timezone||"Asia/Riyadh");
      setCanEdit(["company_admin","hr"].includes(me.role));
      setBranches(b.branches||[]);setDevices(d.devices||[]);setEmployees(e.employees||[]);
    }).catch(()=>setError(t("تعذر تحميل بيانات الشركة.")));
  },[]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");setBusy(true);
    const form=event.currentTarget;
    const payload=Object.fromEntries(new FormData(form));
    try{
      const response=await fetch("/api/company/transactions",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
      const body=await response.json();
      if(!response.ok)throw new Error(body.error);
      form.reset();await load();
    }catch(e){setError(e instanceof Error?e.message:t("تعذر حفظ الحركة."));}
    finally{setBusy(false);}
  }
  return <main className="workspace-shell"><section className="workspace-content">
    <div className="panel-heading"><h1>{t("سجل حركات الحضور")}</h1></div>
    {error&&<p className="workspace-error" role="alert">{t(error)}</p>}
    {canEdit&&<section className="panel branch-panel"><div className="panel-heading"><h2>{t("إضافة بصمة ناقصة")}</h2></div>
      <form className="form create-form" onSubmit={submit}>
        <label>{t("الموظف")}<select name="employeeId" required defaultValue=""><option value="">{t("اختر الموظف")}</option>{employees.filter(e=>e.status==="active").map(e=><option key={e.id} value={e.id}>{e.name} ({e.employee_code})</option>)}</select></label>
        <label>{t("وقت البصمة مع فرق التوقيت")}<input dir="ltr" name="occurredAt" required placeholder="2026-12-13T08:00:00+03:00"/></label>
        <label className="wide">{t("سبب التصحيح")}<input name="reason" required minLength={3} maxLength={300}/></label>
        <div><button className="button primary" disabled={busy}>{t("حفظ الحركة")}</button></div>
      </form></section>}
    <section className="panel branch-panel"><div className="panel-heading">
      <label>{t("الفرع") + " "}<select value={branch} onChange={e=>setBranch(e.target.value)}><option value="">{t("كل الفروع")}</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>{t("الجهاز") + " "}<select value={device} onChange={e=>setDevice(e.target.value)}><option value="">{t("كل الأجهزة")}</option>{devices.map(d=><option key={d.id} value={d.id}>{d.name||d.serial_number}</option>)}</select></label>
    </div><div className="table-scroll"><table><thead><tr><th>{t("وقت الحركة")}</th><th>{t("الموظف")}</th><th>{t("الفرع")}</th><th>{t("المصدر")}</th><th>{t("التصحيح")}</th></tr></thead><tbody>
      {events.map(row=><tr key={row.id}><td>{new Date(row.occurred_at).toLocaleString(language === "ar" ? "ar-SA" : "en-GB",{timeZone:timezone})}</td><td>{row.name} · {row.employee_code}</td><td>{row.branch||"—"}</td><td>{t(row.device)}</td><td>{row.reason?row.reason+" · "+(row.corrected_by||"—"):"—"}</td></tr>)}
      {!events.length&&<tr><td colSpan={5}>{t("لا توجد حركات.")}</td></tr>}
    </tbody></table></div>{more&&<button className="button secondary" onClick={()=>void load(events.at(-1)).catch(e=>setError(e.message))}>{t("عرض المزيد")}</button>}</section>
  </section></main>;
}
