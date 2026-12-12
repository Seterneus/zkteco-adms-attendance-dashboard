export async function sendActivationEmail(input: { email: string; name: string; activationUrl: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return { sent: false as const, reason: "not_configured" as const };

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from,
      to: [input.email],
      subject: "تفعيل حساب شركتك في ZIGTech Time Attendance",
      html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8"><h2>مرحبًا ${escapeHtml(input.name)}</h2><p>اضغط الرابط التالي لتفعيل حساب مسؤول الشركة وإنشاء كلمة المرور:</p><p><a href="${escapeHtml(input.activationUrl)}">تفعيل الحساب</a></p><p>الرابط صالح لمدة 7 أيام ويُستخدم مرة واحدة.</p></div>`,
    }),
    cache: "no-store",
  });
  if (!response.ok) return { sent: false as const, reason: "provider_error" as const };
  return { sent: true as const };
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
