import { syncPoll, syncResponse, syncUsers } from "@/lib/adms-user-sync";
import { getDb } from "@/lib/db";
import { createHash } from "node:crypto";
import { POST as ingest } from "@/app/api/device/events/route";
import { localMidnightUtc, validDate } from "@/lib/daily-attendance";

const reply = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

function eventTime(value: string, zone: string) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!m || !validDate(m[1]) || +m[2]>23 || +m[3]>59 || +m[4]>59) throw new Error("Invalid time");
  // Resolve wall clock time and reject nonexistent times during DST changes.
  const target = Date.parse(m[1]+"T"+m[2]+":"+m[3]+":"+m[4]+"Z");
  let guess = localMidnightUtc(m[1],zone).getTime()+(+m[2]*3600 + +m[3]*60 + +m[4])*1000;
  const fmt = new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
  const represented = (ms:number) => {const p=Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return Date.parse(p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":"+p.second+"Z");};
  for(let i=0;i<3;i++) guess+=target-represented(guess);
  if(represented(guess)!==target || represented(guess-3600000)===target || represented(guess+3600000)===target) throw new Error("Ambiguous local time");
  return new Date(guess).toISOString();
}
export async function directAdms(request: Request) {
  const url = new URL(request.url);
  const serial = url.searchParams.get("SN") || "";
  if (!/^[A-Za-z0-9._-]{2,100}$/.test(serial)) return reply("ERR: SERIAL",400);
  try {
    const db=getDb();
    const token=request.headers.get("authorization")?.match(/^Bearer (.{30,200})$/i)?.[1];
    const found=token ? await db.execute({sql:`SELECT d.id,d.company_id,coalesce(b.timezone,c.timezone) AS timezone FROM device_api_keys k JOIN devices d ON d.id=k.device_id AND d.company_id=k.company_id JOIN companies c ON c.id=d.company_id LEFT JOIN branches b ON b.id=d.branch_id AND b.company_id=d.company_id WHERE k.token_hash=? AND k.revoked_at IS NULL AND d.serial_number=? AND d.protocol='zkteco_adms' AND d.deleted_at IS NULL AND d.status!='disabled' AND c.status='active' AND c.deleted_at IS NULL AND (c.trial_ends_at IS NULL OR julianday(c.trial_ends_at)>=julianday('now'))`,args:[createHash("sha256").update(token).digest("hex"),serial]}) : null;
    const device=found?.rows.length===1 ? found.rows[0] : null;
    if(!device || !token) {
      if(request.method!=="GET") return reply("ERR: UNVERIFIED DEVICE",403);
      const result=await db.execute({sql:`INSERT INTO direct_adms_inbox(serial) SELECT ? WHERE EXISTS(SELECT 1 FROM direct_adms_inbox WHERE serial=?) OR (SELECT COUNT(*) FROM direct_adms_inbox)<200 ON CONFLICT(serial) DO UPDATE SET last_seen=strftime('%Y-%m-%dT%H:%M:%fZ','now')`,args:[serial,serial]});
      return reply(result.rowsAffected?"ERR: UNVERIFIED DEVICE":"ERR: DISCOVERY LIMIT",result.rowsAffected?403:429);
    }
    if(request.method==="GET"){
      await db.execute({sql:"UPDATE devices SET status='online',last_seen_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND company_id=? AND status!='disabled' AND deleted_at IS NULL",args:[String(device.id),String(device.company_id)]});
      if(url.pathname.endsWith("/cdata") && url.searchParams.get("options")==="all") return reply("GET OPTION FROM: "+serial+"\r\nStamp=0\r\nOpStamp=0\r\nErrorDelay=30\r\nDelay=10\r\nRealtime=1\r\nTransFlag=TransData AttLog\r\n");
      if(url.pathname.endsWith("/getrequest")) return reply(await syncPoll(db,String(device.company_id),String(device.id)));
      return reply("OK");
    }
    const isAck=url.pathname.endsWith("/devicecmd");
    const isUsers=["USERINFO","OPERLOG"].includes(url.searchParams.get("table")||"");
    if(!isAck&&!isUsers&&url.searchParams.get("table")!=="ATTLOG")return reply("ERR: UNSUPPORTED TABLE",400);
    const reader=request.body?.getReader();
    if(!reader)return reply("ERR: EMPTY",400);
    let size=0;const chunks:Uint8Array[]=[];
    for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>262144){await reader.cancel();return reply("ERR: SIZE",413);}chunks.push(part.value);}
    if(isAck||isUsers){
      const text=new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks));
      const result=isAck?await syncResponse(db,String(device.company_id),String(device.id),text):await syncUsers(db,String(device.company_id),String(device.id),text);
      return reply(result.body,result.status);
    }
    let events;
    try{
      const lines=new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)).split(/\r?\n/).filter(x=>x.trim());
      if(!lines.length||lines.length>250)return reply("ERR: BATCH SIZE",400);
      events=lines.map(line=>{const [employeeCode,stamp]=line.split("\t");if(!employeeCode?.trim()||employeeCode.trim().length>40)throw new Error("Code");return {employeeCode:employeeCode.trim(),occurredAt:eventTime(stamp||"",String(device.timezone)),eventType:"punch",verifyMode:"adms"};});
    }catch{return reply("ERR: ATTLOG",400);}
    const response=await ingest(new Request(new URL("/api/device/events",url),{method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({events})}));
    if(!response.ok)return reply("ERR: INGEST",response.status);
    const result=await response.json();
    if(result.unknownEmployees!==0 || result.inserted+result.duplicates!==events.length)return reply("ERR: UNKNOWN EMPLOYEE",409);
    return reply("OK: "+events.length);
  }catch{return reply("ERR: UNAVAILABLE",503);}
}
