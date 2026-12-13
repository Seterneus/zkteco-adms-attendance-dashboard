"use client";
import { useEffect, useState } from "react";
type Discovery = { serial: string; source_ip: string; last_seen: string };
export function AdmsDiscovery({ branches, refresh }: { branches: { id: string; name: string }[]; refresh: () => void }) {
  const [items,setItems] = useState<Discovery[]>([]);
  const [branch,setBranch] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function load() {
    try { const response = await fetch("/api/company/adms/discoveries",{cache:"no-store"});
      if (!response.ok) throw new Error("تعذر تحميل الأجهزة المكتشفة");
      setItems((await response.json()).discoveries);
    } catch { setMessage("تعذر تحميل الأجهزة المكتشفة"); }
  }
  useEffect(() => { void load(); const timer = setInterval(() => void load(),10000); return () => clearInterval(timer); },[]);
  async function approve(serial: string) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/company/adms/discoveries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({serial,branchId:branch})});
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setMessage("تم اعتماد الجهاز. في انتظار الاتصال التالي."); await load(); refresh();
    } catch(error) { setMessage(error instanceof Error ? error.message : "تعذر الاعتماد"); }
    finally {setBusy(false);}
  }
  return <section className="panel" style={{padding:16,marginBlock:12}}>
    <h3>الأجهزة المكتشفة تلقائيًا · Auto-discovered devices</h3>
    <p>اضبط عنوان ADMS والبورت على الجهاز. يظهر الرقم التسلسلي هنا عند اتصال البوابة. اعتمد الجهاز وحدد فرعه قبل استقبال البصمات.</p>
    <label>الفرع<select value={branch} onChange={e=>setBranch(e.target.value)}><option value="">اختر الفرع</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    {!items.length && <p>لا توجد أجهزة جديدة في انتظار الاعتماد.</p>}
    {items.map(d=><div key={d.serial} style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center",marginBlock:8}}><code dir="ltr">{d.serial}</code><code dir="ltr">{d.source_ip}</code><small>{new Date(d.last_seen).toLocaleString()}</small><button type="button" className="button primary" disabled={busy||!branch} onClick={()=>void approve(d.serial)}>اعتماد الجهاز</button></div>)}
    <button type="button" className="button secondary" onClick={()=>void load()}>تحديث الأجهزة</button>
    {message && <p role="status">{message}</p>}
  </section>;
}
