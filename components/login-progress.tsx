import {BrandMark} from "@/components/brand-mark";

export function LoginProgress({label="جارٍ التحقق من الجلسة",compact=false}:{label?:string;compact?:boolean}){
  if(compact)return <span className="zt-auth-button-progress" role="status"><span className="zt-auth-dots" aria-hidden="true"><i/><i/><i/></span><span>{label}</span></span>;
  return <main className="zt-auth-progress" aria-busy="true"><div className="zt-auth-progress-card" role="status" aria-live="polite"><BrandMark size={42}/><strong>ZIGTech</strong><small>TIME, SIMPLIFIED.</small><div className="zt-auth-track" aria-hidden="true"><i/></div><span>{label}</span></div></main>;
}
