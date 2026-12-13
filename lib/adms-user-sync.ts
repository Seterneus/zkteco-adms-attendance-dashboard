import {randomUUID} from "node:crypto";
import type { getDb } from "@/lib/db";
type Db=ReturnType<typeof getDb>;
const enabled=()=>process.env.ADMS_USER_SYNC_ENABLED==="true";
export async function syncPoll(db:Db,company:string,device:string){
 if(!enabled())return "OK";
 // Close quiet acknowledged transfers as received batches, not proof of a full roster.
 await db.execute({sql:"UPDATE device_user_sync_jobs SET state='completed' WHERE company_id=? AND device_id=? AND direction='pull' AND state='dispatched' AND EXISTS(SELECT 1 FROM device_sync_receipts r JOIN device_sync_delivery x ON x.job_id=r.job_id WHERE r.job_id=device_user_sync_jobs.id AND x.return_code=0 AND julianday(r.last_payload_at)<julianday('now','-2 minutes'))",args:[company,device]});
 // A pull can be safely retried. Writes remain explicitly gated until real firmware validation.
 await db.execute({sql:`INSERT INTO device_user_sync_jobs(id,company_id,device_id,direction)
 SELECT ?,s.company_id,s.device_id,'pull' FROM device_auto_sync s JOIN devices d ON d.id=s.device_id AND d.company_id=s.company_id JOIN branches b ON b.id=d.branch_id AND b.company_id=d.company_id
 WHERE s.company_id=? AND s.device_id=? AND s.enabled=1 AND b.status='active' AND b.deleted_at IS NULL AND d.status!='disabled' AND d.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM device_user_sync_jobs j WHERE j.company_id=s.company_id AND j.device_id=s.device_id AND j.direction='pull' AND (j.state IN ('queued','dispatched') OR julianday(j.created_at)>julianday('now','-15 minutes')))`,args:[randomUUID(),company,device]});
 await db.execute({sql:`UPDATE device_user_sync_jobs SET state='failed' WHERE company_id=? AND device_id=? AND state IN ('queued','dispatched') AND NOT EXISTS(SELECT 1 FROM device_sync_receipts r WHERE r.job_id=device_user_sync_jobs.id) AND EXISTS(SELECT 1 FROM device_sync_delivery x WHERE x.job_id=device_user_sync_jobs.id AND x.attempts>=3 AND julianday(x.last_attempt_at)<julianday('now','-5 minutes'))`,args:[company,device]});
 await db.execute({sql:`INSERT OR IGNORE INTO device_sync_delivery(job_id) SELECT id FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND direction='pull' AND state IN ('queued','dispatched') ORDER BY created_at,id LIMIT 1`,args:[company,device]});
 const result=await db.execute({sql:`UPDATE device_sync_delivery SET attempts=attempts+1,last_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE command_id=(SELECT x.command_id FROM device_sync_delivery x JOIN device_user_sync_jobs j ON j.id=x.job_id WHERE j.company_id=? AND j.device_id=? AND j.direction='pull' AND j.state IN ('queued','dispatched') AND x.attempts<3 AND (x.last_attempt_at IS NULL OR julianday(x.last_attempt_at)<julianday('now','-5 minutes')) ORDER BY j.created_at,j.id LIMIT 1) RETURNING command_id,job_id`,args:[company,device]});
 const job=result.rows[0];if(!job)return "OK";
 const dispatched=await db.execute({sql:"UPDATE device_user_sync_jobs SET state='dispatched' WHERE id=? AND company_id=? AND device_id=? AND state IN ('queued','dispatched')",args:[String(job.job_id),company,device]});
 if(!dispatched.rowsAffected)return "OK";
 await db.execute({sql:"UPDATE device_auto_sync SET last_requested_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE company_id=? AND device_id=?",args:[company,device]});
 return "C:"+String(job.command_id)+":DATA QUERY USERINFO\n";
}
export async function syncResponse(db:Db,company:string,device:string,body:string){
 if(!enabled())return {body:"ERR: DISABLED",status:403};
 const params=new URLSearchParams(body.trim());
 const id=params.get("ID")||"",code=params.get("Return")||"";
 if(!/^\d{1,15}$/.test(id)||! /^-?\d{1,9}$/.test(code))return {body:"ERR: RESPONSE",status:400};
 const result=await db.execute({sql:`UPDATE device_sync_delivery SET acknowledged_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),return_code=? WHERE command_id=? AND EXISTS(SELECT 1 FROM device_user_sync_jobs j WHERE j.id=device_sync_delivery.job_id AND j.company_id=? AND j.device_id=? AND j.state='dispatched') RETURNING job_id`,args:[Number(code),Number(id),company,device]});
 if(result.rows.length&&Number(code)<0)await db.execute({sql:"UPDATE device_user_sync_jobs SET state='failed' WHERE id=? AND company_id=? AND device_id=? AND state='dispatched'",args:[String(result.rows[0].job_id),company,device]});
 return {body:"OK",status:200};
}
export async function syncUsers(db:Db,company:string,device:string,body:string){
 if(!enabled())return {body:"ERR: DISABLED",status:403};
 const pending=await db.execute({sql:"SELECT id FROM device_user_sync_jobs WHERE company_id=? AND device_id=? AND direction='pull' AND state='dispatched' LIMIT 1",args:[company,device]});
 if(!pending.rows.length)return {body:"ERR: NO QUERY",status:409};
 const records=new Map<string,{code:string,name:string,uid:string|null,privilege:string|null,verify:string|null,card:number|null,password:number|null,group:string|null,id:string}>();
 for(const raw of body.split(/\r?\n/)){
   if(!raw.trim())continue;
   if(!/^USER(?:INFO)?[ \t]+/i.test(raw)&&!/^PIN=/i.test(raw))continue;
   const line=raw.replace(/^USER(?:INFO)?[ \t]+/i,"");
   const fields=new Map(line.split("\t").map(p=>{const i=p.indexOf("=");return [p.slice(0,i).trim().toLowerCase(),p.slice(i+1)] as [string,string];}));
   const code=(fields.get("pin")||"").trim(),name=(fields.get("name")||"").trim();
   const safe=(key:string)=>{const v=fields.get(key)?.trim();return v&&/^[A-Za-z0-9_-]{1,40}$/.test(v)?v:null;};
   const present=(key:string)=>fields.has(key)?Number(Boolean(fields.get(key)?.trim()&&!/^0+$/.test(fields.get(key)!.trim()))):null;
   if(!/^[A-Za-z0-9_-]{1,40}$/.test(code)||name.length>120||/[\x00-\x1f]/.test(name))return {body:"ERR: USERINFO",status:400};
   records.set(code,{code,name:name||code,uid:safe("uid"),privilege:safe("pri")??safe("privilege"),verify:safe("verify")??safe("verifymode"),card:present("card"),password:present("passwd")??present("password"),group:safe("grp")??safe("group"),id:randomUUID()});
 }
 if(!records.size||records.size>500)return {body:"ERR: BATCH",status:400};
 const payload=JSON.stringify([...records.values()]);
 // Four set-based writes in one transaction; no raw passwords, card numbers or templates are retained.
 await db.batch([
 {sql:`INSERT INTO device_user_candidates(company_id,device_id,employee_code,employee_name)
 SELECT ?,?,json_extract(value,'$.code'),json_extract(value,'$.name') FROM json_each(?) WHERE 1
 ON CONFLICT(company_id,device_id,employee_code) DO UPDATE SET employee_name=excluded.employee_name,received_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`,args:[company,device,payload]},
 {sql:`INSERT INTO device_employee_profiles(company_id,device_id,employee_code,reported_name,terminal_uid,reported_privilege,reported_verify_mode,card_present,password_present,group_code)
 SELECT ?,?,json_extract(value,'$.code'),json_extract(value,'$.name'),json_extract(value,'$.uid'),json_extract(value,'$.privilege'),json_extract(value,'$.verify'),json_extract(value,'$.card'),json_extract(value,'$.password'),json_extract(value,'$.group') FROM json_each(?) WHERE 1
 ON CONFLICT(company_id,device_id,employee_code) DO UPDATE SET reported_name=excluded.reported_name,terminal_uid=coalesce(excluded.terminal_uid,terminal_uid),reported_privilege=coalesce(excluded.reported_privilege,reported_privilege),reported_verify_mode=coalesce(excluded.reported_verify_mode,reported_verify_mode),card_present=coalesce(excluded.card_present,card_present),password_present=coalesce(excluded.password_present,password_present),group_code=coalesce(excluded.group_code,group_code),received_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`,args:[company,device,payload]},
 {sql:`INSERT OR IGNORE INTO employees(id,company_id,branch_id,employee_code,name)
 SELECT json_extract(j.value,'$.id'),d.company_id,d.branch_id,json_extract(j.value,'$.code'),json_extract(j.value,'$.name') FROM json_each(?) j JOIN devices d ON d.company_id=? AND d.id=? JOIN device_auto_sync s ON s.device_id=d.id AND s.company_id=d.company_id JOIN branches b ON b.id=d.branch_id AND b.company_id=d.company_id JOIN companies c ON c.id=d.company_id
 WHERE s.enabled=1 AND d.deleted_at IS NULL AND d.status!='disabled' AND b.deleted_at IS NULL AND b.status='active' AND c.deleted_at IS NULL AND c.status='active' AND (c.trial_ends_at IS NULL OR julianday(c.trial_ends_at)>=julianday('now')) AND NOT EXISTS(SELECT 1 FROM employees e WHERE e.company_id=d.company_id AND lower(e.employee_code)=lower(json_extract(j.value,'$.code')))`,args:[payload,company,device]},
 {sql:"INSERT INTO device_sync_receipts(job_id,last_payload_at) VALUES(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(job_id) DO UPDATE SET last_payload_at=excluded.last_payload_at,batches=batches+1",args:[String(pending.rows[0].id)]},
 {sql:"UPDATE device_auto_sync SET last_received_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE company_id=? AND device_id=?",args:[company,device]}
 ],"write");
 return {body:"OK: "+records.size,status:200};
}
