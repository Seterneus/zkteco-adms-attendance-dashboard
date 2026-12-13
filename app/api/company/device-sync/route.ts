import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getCompanySession } from "@/lib/company-auth";
import { getDb } from "@/lib/db";
export const runtime="nodejs";
const error=(message:string,status:number)=>NextResponse.json({error:message},{status});
export async function GET(request:Request){
 const session=await getCompanySession();
 if(!session||!["company_admin","hr"].includes(session.role))return error("غير مصرح",403);
 const deviceId=new URL(request.url).searchParams.get("deviceId")||"";
 const db=getDb();
 try{
 const [jobs,candidates]=await Promise.all([
 db.execute({sql:"SELECT j.id,j.direction,j.state,j.employee_code,j.employee_name,j.created_at,x.command_id,x.attempts,x.last_attempt_at,x.acknowledged_at,x.return_code,r.last_payload_at,r.batches FROM device_user_sync_jobs j LEFT JOIN device_sync_delivery x ON x.job_id=j.id LEFT JOIN device_sync_receipts r ON r.job_id=j.id WHERE j.company_id=? AND j.device_id=? ORDER BY j.created_at DESC LIMIT 100",args:[session.companyId,deviceId]}),
 db.execute({sql:"SELECT c.employee_code,c.employee_name,c.received_at,p.terminal_uid,p.reported_privilege,p.reported_verify_mode,p.card_present,p.password_present,p.group_code, CASE WHEN e.id IS NULL THEN 0 ELSE 1 END AS exists_in_company FROM device_user_candidates c LEFT JOIN device_employee_profiles p ON p.company_id=c.company_id AND p.device_id=c.device_id AND p.employee_code=c.employee_code LEFT JOIN employees e ON e.company_id=c.company_id AND e.employee_code=c.employee_code WHERE c.company_id=? AND c.device_id=? ORDER BY c.employee_code LIMIT 500",args:[session.companyId,deviceId]})]);
 const config=await db.execute({sql:"SELECT enabled,last_requested_at,last_received_at FROM device_auto_sync WHERE company_id=? AND device_id=?",args:[session.companyId,deviceId]});
 return NextResponse.json({jobs:jobs.rows,candidates:candidates.rows,autoSync:config.rows[0]??{enabled:0,last_requested_at:null,last_received_at:null},transportEnabled:process.env.ADMS_USER_SYNC_ENABLED==="true"});
 }catch{return error("تعذر تحميل المزامنة",503);}
}
export async function POST(request:Request){
 const session=await getCompanySession();
 if(!session||!["company_admin","hr"].includes(session.role))return error("غير مصرح",403);
 if(request.headers.get("origin")!==new URL(request.url).origin)return error("مصدر غير صالح",403);
 let body;try{body=await request.json();}catch{return error("بيانات غير صالحة",400);}
 const deviceId=typeof body?.deviceId==="string"?body.deviceId:"";
 const action=body?.action;
 if(!deviceId||!["pull","push","import","cancel","finish","auto"].includes(action))return error("طلب غير صالح",400);
 const db=getDb();const companyId=session.companyId;
 try{
 const d=await db.execute({sql:"SELECT id,branch_id FROM devices WHERE company_id=? AND id=? AND protocol='zkteco_adms' AND deleted_at IS NULL AND status!='disabled'",args:[companyId,deviceId]});
 if(!d.rows.length)return error("الجهاز غير متاح",404);
 if(action==="auto"){
 if(session.role!=="company_admin"||typeof body.enabled!=="boolean")return error("غير مصرح",403);
 if(body.enabled&& !d.rows[0].branch_id)return error("حدد فرع الجهاز أولا",400);
 await db.execute({sql:"INSERT INTO device_auto_sync(company_id,device_id,enabled) VALUES(?,?,?) ON CONFLICT(company_id,device_id) DO UPDATE SET enabled=excluded.enabled",args:[companyId,deviceId,body.enabled?1:0]});
 return NextResponse.json({ok:true,enabled:body.enabled});
 }
 if(action==="cancel"||action==="finish"){
 const jobId=typeof body.jobId==="string"?body.jobId:"";
 const result=await db.execute({sql:action==="cancel"?"UPDATE device_user_sync_jobs SET state='cancelled' WHERE id=? AND company_id=? AND device_id=? AND state='queued'":"UPDATE device_user_sync_jobs SET state='completed' WHERE id=? AND company_id=? AND device_id=? AND direction='pull' AND state='dispatched'",args:[jobId,companyId,deviceId]});
 if(!result.rowsAffected)return error("الطلب غير متاح لهذه العملية",409);
 return NextResponse.json({ok:true});
 }
 if(action==="import"){
 const codes=Array.isArray(body.codes)?[...new Set<string>(body.codes.filter((x:unknown)=>typeof x==="string"&&x.length<=40))]:[];
 if(!codes.length||codes.length>100)return error("اختر حتى 100 موظف",400);
 const results=await db.batch(codes.map(code=>({sql:`INSERT INTO employees(id,company_id,branch_id,employee_code,name)
 SELECT ?,c.company_id,d.branch_id,c.employee_code,c.employee_name FROM device_user_candidates c JOIN devices d ON d.id=c.device_id AND d.company_id=c.company_id JOIN branches b ON b.id=d.branch_id AND b.company_id=d.company_id AND b.deleted_at IS NULL AND b.status='active'
 WHERE c.company_id=? AND c.device_id=? AND c.employee_code=? AND d.deleted_at IS NULL AND d.status!='disabled'
 AND NOT EXISTS(SELECT 1 FROM employees e WHERE e.company_id=c.company_id AND lower(e.employee_code)=lower(c.employee_code))`,args:[randomUUID(),companyId,deviceId,code]})),"write");
 return NextResponse.json({imported:results.reduce((n,x)=>n+Number(x.rowsAffected),0)});
 }
 let code:string|null=null,name:string|null=null;
 if(action==="push")return error("إرسال الموظفين غير متاح قبل اعتماد توافق الجهاز",409);
 if(action==="push"){
 const employeeId=typeof body.employeeId==="string"?body.employeeId:"";
 const e=await db.execute({sql:"SELECT employee_code,name FROM employees WHERE company_id=? AND id=? AND branch_id=? AND deleted_at IS NULL AND status='active'",args:[companyId,employeeId,d.rows[0].branch_id]});
 if(!e.rows.length)return error("الموظف غير متاح في فرع الجهاز",404);
 code=String(e.rows[0].employee_code);name=String(e.rows[0].name);
 if(!/^[A-Za-z0-9_-]{1,40}$/.test(code)||/[\r\n\t=]/.test(name)||name.length>80)return error("الاسم أو الرقم غير متوافق مع أمر الجهاز",400);
 }
 const id=randomUUID();
 const result=await db.execute({sql:`INSERT INTO device_user_sync_jobs(id,company_id,device_id,direction,employee_code,employee_name)
 SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND state IN ('queued','dispatched') AND direction=? AND coalesce(employee_code,'')=coalesce(?,''))
 AND (SELECT COUNT(*) FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND state IN ('queued','dispatched'))<100`,args:[id,companyId,deviceId,action,code,name,companyId,deviceId,action,code,companyId,deviceId]});
 if(!result.rowsAffected)return error("طلب مماثل معلق أو قائمة الانتظار ممتلئة",409);
 return NextResponse.json({id,state:"queued"},{status:201});
 }catch{return error("تعذر تنفيذ طلب المزامنة",503);}
}
