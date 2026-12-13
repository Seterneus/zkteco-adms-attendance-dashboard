"use client";

import { BrandMark } from "@/components/brand-mark";
import { FormEvent, useEffect, useState } from "react";

export default function ActivatePage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    setHasToken(Boolean(new URLSearchParams(window.location.search).get("token")));
  }, []);

  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    const token = new URLSearchParams(window.location.search).get("token") || "";
    if (!token) { setError("رابط التفعيل غير مكتمل. اطلب رابطًا جديدًا من مسؤول النظام."); setBusy(false); return; }
    if (form.get("password") !== form.get("confirm")) { setError("كلمتا المرور غير متطابقتين."); setBusy(false); return; }
    try {
      const response = await fetch("/api/company/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, password: form.get("password") }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر تفعيل الحساب.");
      window.location.assign("/workspace");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تفعيل الحساب."); }
    finally { setBusy(false); }
  }

  return <main className="login-screen"><section className="login-card" dir="rtl" lang="ar">
    <div className="login-brand"><BrandMark /><span><b>ZIGTech</b><small>TIME ATTENDANCE · COMPANY</small></span></div>
    <div className="eyebrow">دعوة مدير الشركة</div><h1>فعّل حسابك</h1><p className="muted">أنشئ كلمة مرور آمنة لبدء استخدام مساحة شركتك.</p>
    <form className="form" onSubmit={activate}>
      <label>كلمة المرور<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} placeholder="10 أحرف على الأقل" required /></label>
      <label>تأكيد كلمة المرور<input name="confirm" type="password" autoComplete="new-password" minLength={10} maxLength={128} placeholder="أعد كتابة كلمة المرور" required /></label>
      {error && <p className="error-message" role="alert">{error}</p>}
      {!hasToken && <p className="error-message" role="alert">افتح رابط التفعيل الكامل الذي أرسله لك مسؤول النظام.</p>}
      <button className="button primary full" disabled={busy || !hasToken}>{busy ? "جارٍ تفعيل الحساب…" : "تفعيل الحساب"}</button>
    </form>
    <p className="login-foot">رابط الدعوة صالح لمدة 7 أيام ويستخدم مرة واحدة.</p>
  </section></main>;
}
