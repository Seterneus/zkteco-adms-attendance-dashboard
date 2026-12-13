import type { getDb } from "@/lib/db";
type Db=ReturnType<typeof getDb>;
const enabled=()=>process.env.ADMS_USER_SYNC_ENABLED==="true";
export async function syncPoll(db:Db,company:string,device:string){
 if(!enabled())return "OK";
 // Pull only until firmware-specific write semantics and existing privileges are verified.
 // A query acknowledgement is not evidence that the roster has been delivered.
 const result=await db.execute({sql:`UPDATE device_user_sync_jobs SET state='dispatched' WHERE id=(SELECT id FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND direction='pull' AND state='queued' AND NOT EXISTS(SELECT 1 FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND direction='pull' AND state='dispatched') ORDER BY created_at,id LIMIT 1) RETURNING id`,args:[company,device,company,device]});
 const job=result.rows[0];
 if(!job)return "OK";
 return "C:"+String(job.id)+":DATA QUERY USERINFO\n";
}
export async function syncResponse(db:Db,company:string,device:string,body:string){
 if(!enabled())return {body:"ERR: DISABLED",status:403};
 const params=new URLSearchParams(body.trim());
 const id=params.get("ID")||"", code=params.get("Return")||"";
 if(!/^[a-f0-9-]{36}$/i.test(id)||! /^-?\d{1,9}$/.test(code))return {body:"ERR: RESPONSE",status:400};
 // A successful query receipt leaves the job dispatched until roster records arrive.
 if(Number(code)<0)await db.execute({sql:"UPDATE device_user_sync_jobs SET state='failed' WHERE id=? AND company_id=? AND device_id=? AND state='dispatched'",args:[id,company,device]});
 return {body:"OK",status:200};
}
export async function syncUsers(db:Db,company:string,device:string,body:string){
 if(!enabled())return {body:"ERR: DISABLED",status:403};
 const pending=await db.execute({sql:"SELECT id FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND direction='pull' AND state='dispatched' LIMIT 1",args:[company,device]});
 if(!pending.rows.length)return {body:"ERR: NO QUERY",status:409};
 const records=new Map<string,string>();
 for(const raw of body.split(/\r?\n/)){
   if(!raw.trim())continue;
   const line=raw.replace(/^USER(?:INFO)?[ \t]+/i,"");
   const fields=new Map(line.split("\t").map(p=>{const i=p.indexOf("=");return [p.slice(0,i).trim().toLowerCase(),p.slice(i+1)] as [string,string];}));
   const code=fields.get("pin")||"",name=(fields.get("name")||"").trim();
   if(!/^[A-Za-z0-9_-]{1,40}$/.test(code)||!name||name.length>80||/[\x00-\x1f]/.test(name))return {body:"ERR: USERINFO",status:400};
   records.set(code,name);
 }
 if(!records.size||records.size>500)return {body:"ERR: BATCH",status:400};
 await db.batch([...records].map(([code,name])=>({sql:`INSERT INTO device_user_candidates(company_id,device_id,employee_code,employee_name) VALUES(?,?,?,?) ON CONFLICT(company_id,device_id,employee_code) DO UPDATE SET employee_name=excluded.employee_name,received_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`,args:[company,device,code,name]})),"write");
 // Do not assume one upload is the complete roster. Completion requires verified firmware semantics.
 return {body:"OK: "+records.size,status:200};
}
