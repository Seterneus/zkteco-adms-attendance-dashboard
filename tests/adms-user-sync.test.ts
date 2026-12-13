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
 assert.equal((await syncUsers(db,"a","device-a","USER PIN=000101\tName=New Employee\tUID=99\tPri=14\tVerify=1\tCard=12345678\tPasswd=secret\tGrp=2")).status,200);
 const profile=(await db.execute("SELECT * FROM device_employee_profiles WHERE employee_code='000101'")).rows[0];
 assert.equal(profile.terminal_uid,"99");assert.equal(profile.reported_privilege,"14");assert.equal(profile.reported_verify_mode,"1");assert.equal(profile.card_present,1);assert.equal(profile.password_present,1);assert.equal(profile.group_code,"2");assert.ok(!JSON.stringify(profile).includes("secret"));assert.ok(!JSON.stringify(profile).includes("12345678"));
 assert.equal((await db.execute("SELECT employee_code FROM employees WHERE employee_code='000101'")).rows[0].employee_code,"000101");
 process.env.ADMS_USER_SYNC_ENABLED="false";
 assert.equal(await syncPoll(db,"a","device-a"),"OK");
 console.log("PASS: 100 roster records, duplicate replay, existing names, tenant isolation, numeric ACK and retry");
 }finally{db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
