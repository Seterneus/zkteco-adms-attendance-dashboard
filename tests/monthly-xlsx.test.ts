import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { monthlyXlsx } from "../lib/monthly-xlsx";
const headers=["الرقم الوظيفي","اسم الموظف","الفرع","القسم","أيام الحضور","بصمة ناقصة","أيام الغياب","الإجازة","أيام الراحة","بدون وردية","أيام التأخير","دقائق التأخير","انصراف مبكر","إضافي","عدد البصمات","أول بصمة بالشهر","آخر بصمة بالشهر"];
const rows=Array.from({length:100},(_,i)=>[String(i+1).padStart(4,"0"),"موظف "+(i+1),"فرع "+(i%10+1),"IT",22,1,2,0,6,0,1,15,0,60,43,"2026-11-01","2026-11-30"]);
const file=monthlyXlsx("شركة تجريبية","2026-11","جميع الفروع",headers,rows);
assert.equal(file.readUInt32LE(0),0x04034b50);
writeFileSync("/tmp/zigtech-qa.xlsx",file);
console.log("Generated 100 employee XLSX",file.length);
