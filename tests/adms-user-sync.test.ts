import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createClient} from "@libsql/client";
import {syncPoll,syncResponse,syncUsers} from "../lib/adms-user-sync";
async function main(){
 const db=createClient({url:"file::memory:"});
 try{
 await db.executeMultiple(readFileSync("scripts/0001_init.sql","utf8"));
 for(const suffix of ["a","b"]){
 await db.execute({sql:"INSERT INTO companies(id,name,slug) VALUES(?,?,?)",args:[suffix,"Company "+suffix,suffix]});
 await db.execute({sql:"INSERT INTO branches(id,company_id,name) VALUES(?,?,?)",args:["branch-"+suffix,suffix,"Branch"]});
 await db.execute({sql:"INSERT INTO devices(id,company_id,branch_id,serial_number,protocol) VALUES(?,?,?,?,?)",args:["device-"+suffix,suffix,"branch-"+suffix,"SN-"+suffix,"zkteco_adms"]});
 await db.execute({sql:"INSERT INTO device_auto_sync(company_id,device_id,enabled) VALUES(?,?,1)",args:[suffix,"device-"+suffix]});
 }
 process.env.ADMS_USER_SYNC_ENABLED="true";
 const cmd=await syncPoll(db,"a","device-a");
 assert.match(cmd,/^C:\d+:DATA QUERY USERINFO\n$/);
 const id=cmd.split(":")[1];
 assert.equal(await syncPoll(db,"a","device-a"),"OK");
 await syncResponse(db,"b","device-b","ID="+id+"&Return=0");
 assert.equal((await db.execute("SELECT acknowledged_at FROM device_sync_delivery")).rows[0].acknowledged_at,null);
 await syncResponse(db,"a","device-a","ID="+id+"&Return=0");
 assert.ok((await db.execute("SELECT acknowledged_at FROM device_sync_delivery")).rows[0].acknowledged_at);
 const batch=Array.from({length:100},(_,i)=>"USER PIN="+(i+1)+"\tName=Employee "+(i+1)).join("\n");
 assert.equal((await syncUsers(db,"a","device-a",batch)).status,200);
 assert.equal((await syncUsers(db,"a","device-a",batch)).status,200);
 assert.equal((await db.execute("SELECT count(*) AS n FROM employees WHERE company_id='a' AND branch_id='branch-a'")).rows[0].n,100);
 assert.equal((await db.execute("SELECT count(*) AS n FROM employees WHERE company_id='b'")).rows[0].n,0);
 await syncUsers(db,"a","device-a","USER PIN=1\tName=Changed");
 assert.equal((await db.execute("SELECT name FROM employees WHERE company_id='a' AND employee_code='1'")).rows[0].name,"Employee 1");
 assert.equal((await syncUsers(db,"b","device-b",batch)).status,409);
 await db.execute("UPDATE device_sync_delivery SET last_attempt_at='2000-01-01T00:00:00Z'");
 assert.equal(await syncPoll(db,"a","device-a"),cmd);
 assert.equal((await db.execute("SELECT attempts FROM device_sync_delivery")).rows[0].attempts,2);
 process.env.ADMS_USER_SYNC_ENABLED="false";
 assert.equal(await syncPoll(db,"a","device-a"),"OK");
 console.log("PASS: 100 roster records, duplicate replay, existing names, tenant isolation, numeric ACK and retry");
 }finally{db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
