"use client";
import {useState,useEffect} from "react";
export function CompanyBranding({language}:{language:string}){
 const ar=language==="ar",t=(a:string,b:string)=>ar?a:b;
 const [version,setVersion]=useState(0),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{let active=true;fetch("/api/company/branding",{cache:"no-store"}).then(r=>{if(active)setVisible(r.ok);}).catch(()=>{if(active)setVisible(false);});return()=>{active=false;};},[version]);
 async function upload(file:File|undefined){if(!file)return;setMessage("");if(file.type!=="image/png"||file.size>262144){setMessage(t("اختر PNG حتى 256 كيلوبايت","Select PNG up to 256 KB"));return;}setBusy(true);try{const res=await fetch("/api/company/branding",{method:"POST",headers:{"Content-Type":"image/png"},body:file});if(!res.ok)throw Error();setVersion(v=>v+1);setMessage(t("تم حفظ شعار الشركة","Company logo saved"));}catch{setMessage(t("تعذر الحفظ، تأكد من الأبعاد والصلاحيات","Upload failed; check image size and permissions"));}finally{setBusy(false);}}
 return <section className="panel" style={{padding:16,marginBlock:12}}><h3>{t("هوية الشركة والتقارير","Company report branding")}</h3>{visible&&<img src={"/api/company/branding?v="+version} alt={t("شعار الشركة","Company logo")} style={{maxWidth:180,maxHeight:85,objectFit:"contain"}}/>}<p className="muted">{t("شعار PNG يظهر في التقرير الشهري. الحد الأقصى 256 كيلوبايت و1024 × 1024 بكسل.","PNG logo for monthly reports, up to 256 KB and 1024 × 1024 pixels.")}</p><label className="form"><input type="file" accept="image/png" disabled={busy} onChange={e=>{void upload(e.target.files?.[0]);e.target.value="";}}/></label>{message&&<p role="status">{message}</p>}</section>;
}
