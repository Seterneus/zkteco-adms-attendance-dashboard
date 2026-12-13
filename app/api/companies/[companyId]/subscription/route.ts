import {randomUUID} from "node:crypto";
import {NextResponse} from "next/server";
import {getDb} from "@/lib/db";
import {isPlatformAdmin} from "@/lib/session";
export const runtime="nodejs";
export async function PATCH(request:Request,{params}:{params:Promise<{companyId:string}>}){
 if(!(await isPlatformAdmin()))return NextResponse.json({error:"غير مصرح"},{status:401});
 if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"مصدر غير صالح"},{status:403});
 const {companyId}=await params;
 let body;try{body=await request.json();}catch{return NextResponse.json({error:"بيانات غير صالحة"},{status:400});}
 const {plan,status,licenseEndsOn}=body??{};
 if(!["trial","starter","business","enterprise"].includes(plan)||!["active","suspended","trial"].includes(status)||typeof licenseEndsOn!=="string"||(licenseEndsOn!==""&&(!/^\d{4}-\d{2}-\d{2}$/.test(licenseEndsOn)||!Number.isFinite(Date.parse(licenseEndsOn))||new Date(licenseEndsOn).toISOString().slice(0,10)!==licenseEndsOn)))return NextResponse.json({error:"راجع الباقة والحالة والتاريخ"},{status:400});
 try{
 const db=getDb();
 const result=await db.batch([{sql:"UPDATE companies SET plan=?,status=?,trial_ends_at=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND deleted_at IS NULL AND status!='archived'",args:[plan,status,licenseEndsOn?licenseEndsOn+"T23:59:59.999Z":null,companyId]},{sql:"INSERT INTO audit_logs(id,company_id,action,entity_type,entity_id,metadata) SELECT ?,id,'subscription.manual_update','company',id,? FROM companies WHERE id=? AND deleted_at IS NULL AND status!='archived'",args:[randomUUID(),JSON.stringify({plan,status,licenseEndsOn}),companyId]}],"write");
 if(!result[0].rowsAffected)return NextResponse.json({error:"الشركة غير موجودة أو مؤرشفة"},{status:404});
 return NextResponse.json({ok:true});
 }catch{return NextResponse.json({error:"تعذر حفظ الاشتراك"},{status:503});}
}
