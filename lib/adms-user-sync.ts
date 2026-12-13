import {randomUUID} from "node:crypto";
import type { getDb } from "@/lib/db";
type Db=ReturnType<typeof getDb>;
const enabled=()=>process.env.ADMS_USER_SYNC_ENABLED==="true";
export async function syncPoll(db:Db,company:string,device:string){
 if(!enabled())return "OK";
 // Retry abandoned pulls after 10 minutes; never treat receipt as proof of complete roster.
 await db.execute({sql:`UPDATE device_user_sync_jobs SET state='failed' WHERE company_id=? AND device_id=? AND direction='pull' AND state='dispatched' AND julianday(created_at)<julianday('now','-10 minutes')`,args:[company,device]});
 await db.execute({sql:`INSERT INTO device_user_sync_jobs(id,company_id,device_id,direction)
 SELECT ?,s.company_id,s.device_id,'pull' FROM device_auto_sync s JOIN devices d ON d.id=s.device_id AND d.company_id=s.company_id JOIN branches b ON b.id=d.branch_id AND b.company_id=d.company_id
 WHERE s.company_id=? AND s.device_id=? AND s.enabled=1 AND b.status='active' AND b.deleted_at IS NULL AND d.status!='disabled' AND d.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM device_user_sync_jobs j WHERE j.company_id=s.company_id AND j.device_id=s.device_id AND j.direction='pull' AND (j.state IN ('queued','dispatched') OR julianday(j.created_at)>julianday('now','-15 minutes')))`,args:[randomUUID(),company,device]});
 // Pull only until firmware-specific write semantics and existing privileges are verified.
 // A query acknowledgement is not evidence that the roster has been delivered.
 const result=await db.execute({sql:`UPDATE device_user_sync_jobs SET state='dispatched',created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(SELECT id FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND direction='pull' AND state='queued' AND NOT EXISTS(SELECT 1 FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND direction='pull' AND state='dispatched') ORDER BY created_at,id LIMIT 1) RETURNING id`,args:[company,device,company,device]});
 const job=result.rows[0];
 if(!job)return "OK";
 await db.execute({sql:"UPDATE device_auto_sync SET last_requested_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE company_id=? AND device_id=?",args:[company,device]});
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
 // Create missing employees only; never change existing names, branches, status or credentials.
 await db.batch([...records].map(([code,name])=>({sql:`INSERT OR IGNORE INTO employees(id,company_id,branch_id,employee_code,name)
 SELECT ?,d.company_id,d.branch_id,?,? FROM devices d JOIN device_auto_sync s ON s.device_id=d.id AND s.company_id=d.company_id JOIN branches b ON b.id=d.branch_id AND b.company_id=d.company_id JOIN companies c ON c.id=d.company_id
 WHERE d.company_id=? AND d.id=? AND s.enabled=1 AND d.deleted_at IS NULL AND d.status!='disabled' AND b.deleted_at IS NULL AND b.status='active' AND c.deleted_at IS NULL AND c.status='active' AND (c.trial_ends_at IS NULL OR julianday(c.trial_ends_at)>=julianday('now'))
 AND NOT EXISTS(SELECT 1 FROM employees e WHERE e.company_id=d.company_id AND lower(e.employee_code)=lower(?))`,args:[randomUUID(),code,name,company,device,code]})),"write");
 await db.execute({sql:"UPDATE device_auto_sync SET last_received_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE company_id=? AND device_id=?",args:[company,device]});
 // Do not assume one upload is the complete roster. Completion requires verified firmware semantics.
 return {body:"OK: "+records.size,status:200};
}
