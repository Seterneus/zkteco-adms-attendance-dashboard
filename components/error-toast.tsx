"use client";
const messages:Record<string,[string,string]>={
 "400":["تحقق من البيانات المدخلة وحاول مرة أخرى.","Check your input and try again."],
 "401":["بيانات تسجيل الدخول غير صحيحة أو انتهت الجلسة.","Sign-in details are incorrect or your session has expired."],
 "403":["ليس لديك صلاحية لتنفيذ هذا الإجراء.","You do not have permission for this action."],
 "404":["العنصر المطلوب غير موجود.","The requested item was not found."],
 "409":["تعذر تنفيذ الإجراء بسبب تعارض في البيانات.","The action conflicts with existing data."],
 "429":["طلبات كثيرة، يرجى المحاولة بعد قليل.","Too many requests. Try again shortly."],
 "503":["الخدمة غير متاحة مؤقتًا، يرجى المحاولة لاحقًا.","The service is temporarily unavailable. Please try again later."],
 "network":["تعذر الاتصال بالخدمة. تحقق من اتصالك وحاول مرة أخرى.","Unable to connect. Check your connection and try again."],
 "default":["تعذر إتمام العملية. يرجى المحاولة مرة أخرى.","Unable to complete the action. Please try again."]
};
export function safeError(status:number){return String(status>=500?503:messages[String(status)]?status:"default")}
export function errorText(value:string,language="ar"){
 const code=messages[value]?value:/failed to fetch|networkerror|load failed/i.test(value)?"network":/بيانات تسجيل الدخول غير صحيحة/.test(value)?"401":/الخدمة غير متاحة|ADMIN_EMAIL|ADMIN_PASSWORD|SESSION_SECRET|TURSO_|SQLITE|SQLSTATE|libsql/i.test(value)?"503":"default";
 return messages[code][language==="en"?1:0];
}
export function ErrorToast({error,onClose,language="ar"}:{error:string;onClose:()=>void;language?:string}){
 if(!error)return null;
 return <div className="zt-error-toast" role="alert" dir={language==="en"?"ltr":"rtl"}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3h.01" strokeLinecap="round"/></svg><div><strong>{language==="en"?"Unable to continue":"تعذر إتمام العملية"}</strong><p>{errorText(error,language)}</p></div><button type="button" onClick={onClose} aria-label={language==="en"?"Dismiss":"إغلاق"}>×</button></div>
}
