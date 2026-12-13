export type ShiftHours = { start_time: string; end_time: string } | null;
export function addDate(date:string, days:number) {
  return new Date(Date.parse(date+"T12:00:00Z")+days*86400000).toISOString().slice(0,10);
}
export function timeMinutes(value:string) {
  const [h,m]=value.split(":").map(Number);
  return h*60+m;
}
export function overnight(shift:ShiftHours) {
  return Boolean(shift && timeMinutes(shift.end_time)<=timeMinutes(shift.start_time));
}
export function punchBoundary(previous:ShiftHours,current:ShiftHours) {
  if(!previous || !overnight(previous)) return 0;
  const end=timeMinutes(previous.end_time);
  // Separate successive shifts at the midpoint of their scheduled rest gap.
  // Overlapping schedules need review; the earlier shift takes priority until its scheduled end.
  if(current) {
    const start=timeMinutes(current.start_time);
    return Math.floor((end+Math.max(start,end))/2);
  }
  return Math.max(end,720);
}
export function selectShiftPunches(date:string, current:ShiftHours, previous:ShiftHours, next:ShiftHours, byDate:Map<string,string[]>, minute:(value:string)=>number) {
  const lower=punchBoundary(previous,current);
  const upper=overnight(current)?1440+punchBoundary(current,next):1440;
  const list=(byDate.get(date)||[]).filter(p=>minute(p)>=lower);
  if(overnight(current)) list.push(...(byDate.get(addDate(date,1))||[]).filter(p=>1440+minute(p)<upper));
  return [...new Set(list)].sort();
}
export function shiftMetrics(date:string,shift:ShiftHours,grace:number,punches:string[],localDay:(value:string)=>string,minute:(value:string)=>number) {
  const distinct=[...new Set(punches)].sort();
  const incomplete=distinct.length===1;
  const first=distinct[0]??null;
  const last=distinct.length>=2?distinct[distinct.length-1]:null;
  let late:number|null=null, early:number|null=null, overtime:number|null=null;
  if(shift && first) {
    const start=timeMinutes(shift.start_time);
    const end=timeMinutes(shift.end_time)+(overnight(shift)?1440:0);
    const offset=(p:string)=>minute(p)+(localDay(p)===date?0:1440);
    late=Math.max(0,offset(first)-start-grace);
    if(last) {early=Math.max(0,end-offset(last));overtime=Math.max(0,offset(last)-end);}
  }
  const elapsed=first&&last?Date.parse(last)-Date.parse(first):NaN;
  const grossMinutes=Number.isFinite(elapsed)&&elapsed>=0?Math.floor(elapsed/60000):null;
  return {first,last,count:distinct.length,incomplete,late,early,overtime,grossMinutes};
}
