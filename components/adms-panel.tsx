"use client";
import { useEffect, useState, type FormEvent } from "react";

type Settings = { domain: string; port: number; deviceLimit: number | null };
export function AdmsPanel({ companyId, suggestedDomain }: { companyId?: string; suggestedDomain?: string }) {
  const endpoint = companyId ? "/api/companies/" + encodeURIComponent(companyId) + "/adms" : "/api/company/adms";
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let current = true;
    setLoading(true); setSettings(null); setMessage("");
    fetch(endpoint, { cache: "no-store" }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (current) setSettings(body.settings);
    }).catch(error => { if (current) setMessage(error.message || "تعذر تحميل الإعدادات"); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [endpoint]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setMessage("");
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setSettings(body.settings); setMessage("تم حفظ بيانات الربط. لم يتم التحقق من تشغيل البوابة.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر الحفظ"); }
    finally { setBusy(false); }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setMessage("تم النسخ"); }
    catch { setMessage("انسخ القيمة يدويًا."); }
  }
  return <section className="panel" style={{ marginBlock: 12, padding: 16 }}><h3>إعدادات ربط البصمة · ADMS</h3>
    {loading ? <p>جارٍ التحميل…</p> : <>
      {settings ? <><p>Server Address: <code dir="ltr">{settings.domain}</code> <button type="button" className="button secondary" onClick={() => void copy(settings.domain)}>نسخ</button></p>
        <p>Server Port: <code>{settings.port}</code> <button type="button" className="button secondary" onClick={() => void copy(String(settings.port))}>نسخ</button></p>
        <p>حد الأجهزة المطلوب: {settings.deviceLimit ?? "بدون حد محدد"}</p></> : <p>لم يتم تخصيص دومين للشركة.</p>}
      {companyId && <form className="form" onSubmit={save} key={companyId + (settings?.domain || "")}>
        <p>احجز الدومين أولًا من <a href="https://www.duckdns.org/" target="_blank" rel="noreferrer">DuckDNS</a> ثم أدخله هنا. الاسم المقترح غير محجوز تلقائيًا.</p>
        <label>الدومين<input name="domain" dir="ltr" required defaultValue={settings?.domain || ""} placeholder={suggestedDomain || "company.duckdns.org"} /></label>
        <label>البورت<input name="port" type="number" min={1} max={65535} required defaultValue={settings?.port ?? 8080} /></label>
        <label>حد الأجهزة (فارغ = بدون حد)<input name="deviceLimit" type="number" min={1} max={100000} defaultValue={settings?.deviceLimit ?? ""} /></label>
        <button className="button primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ إعدادات ADMS"}</button>
      </form>}
      <p>حفظ الدومين لا يحجز DNS ولا يشغّل بوابة ADMS. يلزم ربط الدومين بسيرفر البوابة واختبار جهاز حقيقي.</p>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
