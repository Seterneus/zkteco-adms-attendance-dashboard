"use client";
import { useEffect, useState } from "react";
type Device = { serial: string; first_seen: string; last_seen: string };
export function DirectAdmsPanel() {
  const [devices,setDevices]=useState<Device[]>([]);
  const [error,setError]=useState("");
  const [host,setHost]=useState("");
  useEffect(()=>{setHost(window.location.hostname);},[]);
  async function load() {
    try {
      const response=await fetch("/api/admin/direct-adms",{cache:"no-store"});
      if(!response.ok)throw new Error("تعذر تحميل الأجهزة");
      setDevices((await response.json()).devices);setError("");
    }catch{setError("تعذر تحميل الأجهزة");}
  }
  useEffect(()=>{void load();const t=setInterval(()=>void load(),15000);return()=>clearInterval(t);},[]);
  return <section className="panel" style={{padding:16,marginBlock:16}}><h3>اختبار ADMS المباشر · Direct cloud discovery</h3>
    <p>Server Address: <code dir="ltr">{host}</code></p><p>Server Port: <code>443</code> · HTTPS</p>
    <p>قائمة اتصالات غير موثقة للتجربة فقط. لا تُضاف إلى حساب شركة ولا تُقبل سجلات الحضور قبل اعتماد وسيلة تحقق يدعمها الجهاز.</p>
    <button type="button" className="button secondary" onClick={()=>void load()}>تحديث</button>
    {error && <p role="alert">{error}</p>}
    {!devices.length && <p>لا توجد اتصالات مكتشفة.</p>}
    {devices.map(d=><p key={d.serial}><code dir="ltr">{d.serial}</code> · {d.last_seen} · غير موثق</p>)}
  </section>;
}
