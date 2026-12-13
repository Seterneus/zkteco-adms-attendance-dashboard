import {NextResponse} from "next/server";
import {getCompanySession} from "@/lib/company-auth";
import {getDb} from "@/lib/db";
export async function PATCH(request:Request,{params}:{params:Promise<{employeeId:string}>}){
 const s=await getCompanySession();if(!s)return NextResponse.json({error:"Unauthorized"},{status:401});
 if(s.role!=="company_admin"||request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"صلاحية مدير الشركة مطلوبة"},{status:403});
 let b;try{b=await request.json();}catch{return NextResponse.json({error:"Invalid data"},{status:400});}
 if(!["device_default","fingerprint","face","password","card","fingerprint_and_password","face_and_password"].includes(b?.verifyMode)||!["employee","registrar","administrator","super_admin"].includes(b?.devicePrivilege))return NextResponse.json({error:"إعداد غير صالح"},{status:400});
 const {employeeId}=await params;
 try{const x=await getDb().execute({sql:`INSERT INTO employee_device_policy(company_id,employee_id,verify_mode,device_privilege) SELECT company_id,id,?,? FROM employees WHERE id=? AND company_id=? AND deleted_at IS NULL AND status='active' ON CONFLICT(company_id,employee_id) DO UPDATE SET verify_mode=excluded.verify_mode,device_privilege=excluded.device_privilege,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`,args:[b.verifyMode,b.devicePrivilege,employeeId,s.companyId]});if(!x.rowsAffected)return NextResponse.json({error:"الموظف غير موجود"},{status:404});return NextResponse.json({ok:true,appliedToDevice:false});}catch{return NextResponse.json({error:"تعذر حفظ الإعداد"},{status:503});}
}
