import {getCompanySession} from "@/lib/company-auth";
import {getDb} from "@/lib/db";
import {NextResponse} from "next/server";
export const runtime="nodejs";
export async function GET(){
 const session=await getCompanySession();
 if(!session)return new Response(null,{status:401});
 const r=await getDb().execute({sql:"SELECT logo_base64 FROM company_branding WHERE company_id=?",args:[session.companyId]});
 if(!r.rows.length)return new Response(null,{status:404});
 return new Response(new Uint8Array(Buffer.from(String(r.rows[0].logo_base64),"base64")),{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
export async function POST(request:Request){
 const s=await getCompanySession();
 if(!s||s.role!=="company_admin"||request.headers.get("origin")!==new URL(request.url).origin)return new Response(null,{status:403});
 const reader=request.body?.getReader();if(!reader)return new Response(null,{status:400});
 let total=0;const chunks:Uint8Array[]=[];
 for(;;){const p=await reader.read();if(p.done)break;total+=p.value.length;if(total>262144){await reader.cancel();return new Response(null,{status:413});}chunks.push(p.value);}
 const b=Buffer.concat(chunks);
 if(b.length<33||b.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||b.toString("ascii",12,16)!=="IHDR"||b.readUInt32BE(16)<1||b.readUInt32BE(20)<1||b.readUInt32BE(16)>1024||b.readUInt32BE(20)>1024)return NextResponse.json({error:"PNG only, maximum 1024 × 1024 pixels"},{status:400});
 await getDb().execute({sql:"INSERT INTO company_branding(company_id,logo_base64) VALUES(?,?) ON CONFLICT(company_id) DO UPDATE SET logo_base64=excluded.logo_base64,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')",args:[s.companyId,b.toString("base64")]});
 return NextResponse.json({ok:true});
}
