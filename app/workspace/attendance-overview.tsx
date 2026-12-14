"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { WorkspaceLoading } from "./workspace-loading";
import { useWorkspaceLanguage } from "./workspace-frame";

type Counts = { present: number; late: number; absent: number; expected: number; singlePunch: number; unassigned: number };
type Overview = {
  today: string;
  timezone: string;
  updatedAt: string;
  summary: Counts;
  scheduledPresent: number;
  pending: number;
  approvedLeave: number;
  previous: Counts;
  week: Array<Counts & { date: string }>;
  branches: Array<{ id: string; name: string; present: number; total: number }>;
  devices: { online: number; total: number };
  latest: Array<{ id: string; occurred_at: string; event_type: string; name: string; branch: string | null }>;
};

function ratio(part: number, total: number) {
  return total ? Math.min(100, Math.max(0, part * 100 / total)) : 0;
}

function ratioStyle(percent: number) {
  return { "--attendance-ratio": percent + "%" } as CSSProperties;
}

export default function AttendanceOverview({ branches }: { branches: ReadonlyArray<{ id: string; name: string; status: string }> }) {
  const { t, language } = useWorkspaceLanguage();
  const [branch, setBranch] = useState("");
  const [refresh,setRefresh]=useState(0);
  const [refreshing,setRefreshing]=useState(false);
  const label=(ar:string,en:string)=>language==="ar"?ar:en;
  const [state, setState] = useState<{ branch: string; overview?: Overview; error?: boolean }>();
  const overview = state?.branch === branch ? state.overview : undefined;
  const failed = state?.branch === branch && state.error;
  const locale = language === "ar" ? "ar-SA" : "en-GB";
  const format = new Intl.NumberFormat(locale);
  const count = (value: number) => format.format(value);
  const activeBranches = branches.filter(item => item.status === "active");

  useEffect(() => {
    const controller = new AbortController();
    let inFlight=false;
    async function load() {
      if(inFlight||controller.signal.aborted)return;
      inFlight=true;
      setRefreshing(true);
      try {
        const query = new URLSearchParams(branch ? { branch } : {});
        const result = await fetch("/api/company/overview?" + query, { signal: controller.signal, cache: "no-store" });
        if (!result.ok) throw new Error(String(result.status));
        const overview = await result.json() as Overview;
        if (!controller.signal.aborted) setState({ branch, overview });
      } catch {
        if (!controller.signal.aborted) setState(old=>old?.branch===branch&&old.overview?{...old,error:true}:{branch,error:true});
      } finally {inFlight=false;if(!controller.signal.aborted)setRefreshing(false);}
    }
    void load();
    const interval=window.setInterval(()=>{if(document.visibilityState==="visible")void load();},60000);
    return () => {controller.abort();window.clearInterval(interval);};
  }, [branch,refresh]);

  const time = (value: string, timezone: string) =>
    new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(value));
  const dateLabel = overview && new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC", calendar: "gregory" })
    .format(new Date(overview.today + "T12:00:00Z"));

  return <div className="attendance-overview">
    <header className="attendance-heading">
      <div><h1>{t("الحضور اليوم")}</h1>
        {overview && <p>{dateLabel} · {t("آخر تحديث")} {time(overview.updatedAt, overview.timezone)}</p>}
      </div>
      <div className="attendance-actions">
        <select aria-label={t("الفرع")} value={branch} onChange={event => setBranch(event.target.value)}>
          <option value="">{t("كل الفروع")}</option>
          {activeBranches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <Link className="button primary" href={activeBranches.length ? "/workspace/devices?add=device" + (branch ? "&branch=" + encodeURIComponent(branch) : "") : "/workspace/branches"}>{t(activeBranches.length ? "إضافة جهاز" : "إضافة فرع")}</Link>
        <button className="button secondary" disabled={refreshing} onClick={()=>setRefresh(v=>v+1)}>{refreshing?label("جارٍ التحديث","Refreshing"):label("تحديث البيانات","Refresh")}</button>
      </div>
    </header>
    {failed && <p className="workspace-error" role="alert">{t("تعذر تحميل لوحة الحضور.")}</p>}
    {!overview && !failed && <WorkspaceLoading compact label={t("جارٍ تحميل بيانات الحضور")} />}
    {overview && (() => {
      const { summary, devices } = overview;
      const attendanceRate = Math.round(ratio(overview.scheduledPresent, summary.expected));
      const max = Math.max(1, ...overview.week.map(day => day.present + day.late));
      const parts = summary.present + summary.late + summary.absent;
      const attention = [
        { label: "أجهزة لم تتصل مؤخرًا", value: devices.total - devices.online, href: "/workspace/devices" },
        { label: "بصمة واحدة بعد انتهاء الوردية", value: summary.singlePunch, href: "/workspace/attendance" },
        { label: "موظفون بلا وردية", value: summary.unassigned, href: "/workspace/shifts" },
      ];
      const alerts=attention.filter(item=>item.value>0);
      return <>
        <section className="attendance-insight" aria-label={label("ملخص اليوم","Today's insights")}>
          <div className="attendance-insight-copy"><span className="attendance-kicker">{label("نظرة ذكية","Smart overview")}</span><h2>{alerts.length?label("أمور تحتاج انتباهك اليوم","Items to review today"):label("لا توجد تنبيهات ضمن المؤشرات الحالية","No alerts in current indicators")}</h2><p>{label("ملخص مباشر من بيانات الحضور الفعلية للأقسام المحددة.","Live summary of actual attendance data for the selected scope.")}</p></div>
          <div className="attendance-insight-actions">{alerts.map(item=><Link href={item.href} key={item.label}><strong>{count(item.value)}</strong><span>{t(item.label)}</span></Link>)}</div>
        </section>
        <div className="attendance-metrics">
          <section className="attendance-card attendance-hero">
            <div className="attendance-ring" style={ratioStyle(attendanceRate)} aria-label={t("نسبة الحضور")}>
              <strong>{summary.expected ? formatPercent(attendanceRate, locale) : "—"}</strong>
            </div>
            <div className="attendance-hero-body">
              <h2>{t("نسبة الحضور")}</h2>
              <p className="attendance-hero-total"><strong>{count(summary.present + summary.late)}</strong> {t("حاضر")}</p>
              <p>{t("الموظفون المجدولون")} <b>{count(summary.expected)}</b></p>
              <div className="attendance-strip" aria-hidden="true">
                <span style={{ width: ratio(summary.present, parts) + "%" }} />
                <span style={{ width: ratio(summary.late, parts) + "%" }} />
                <span style={{ width: ratio(summary.absent, parts) + "%" }} />
              </div>
              <div className="attendance-legend"><span>{count(summary.present)} {t("في الموعد")}</span><span>{count(summary.late)} {t("متأخر")}</span><span>{count(summary.absent)} {t("غائب")}</span></div>
            </div>
          </section>
          <section className="attendance-card attendance-metric"><h2>{t("متأخر اليوم")}</h2><strong>{count(summary.late)}</strong><p>{t("بعد فترة السماح")}</p></section>
          <section className="attendance-card attendance-metric"><h2>{t("الأجهزة المتصلة")}</h2><p className="attendance-device-total"><strong>{count(devices.online)}</strong><span> / {count(devices.total)}</span></p>
            <div className="attendance-progress" style={ratioStyle(ratio(devices.online, devices.total))} aria-hidden="true"><span /></div>
            <p>{label("اتصلت خلال آخر 15 دقيقة","Seen in the last 15 minutes")}</p>
          </section>
          <Link href="/workspace/attendance" className="attendance-card attendance-metric attendance-click"><h2>{label("بانتظار الحضور","Awaiting attendance")}</h2><strong>{count(overview.pending)}</strong><p>{label("وردية لم تنتهِ بعد","Shift has not ended")}</p></Link>
          <Link href="/workspace/leaves" className="attendance-card attendance-metric attendance-click"><h2>{label("إجازات معتمدة","Approved leave")}</h2><strong>{count(overview.approvedLeave)}</strong><p>{label("اليوم","Today")}</p></Link>
          <Link href="/workspace/attendance" className="attendance-card attendance-metric attendance-click"><h2>{label("غياب مؤكد","Confirmed absence")}</h2><strong>{count(summary.absent)}</strong><p>{label("بعد انتهاء الوردية","After shift ends")}</p></Link>
        </div>
        <div className="attendance-middle">
          <section className="attendance-card attendance-week">
            <header><h2>{t("الحضور خلال الأسبوع")}</h2><div className="attendance-key"><span>{t("في الموعد")}</span><span>{t("متأخر")}</span></div></header>
            <ol className="attendance-chart">
              {overview.week.map(day => {
                const label = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(day.date + "T12:00:00Z"));
                const total = day.present + day.late;
                return <li key={day.date} aria-label={label + ": " + count(total) + " " + t("حاضر") + "، " + count(day.late) + " " + t("متأخر")}>
                  <div className="attendance-plot"><div className="attendance-bar" style={{ height: ratio(total, max) + "%" }}>
                    <span className="attendance-bar-value">{count(total)}</span>
                    <span className="attendance-bar-late" style={{ flexGrow: day.late }} />
                    <span className="attendance-bar-present" style={{ flexGrow: day.present }} />
                  </div></div><span className="attendance-day">{label}</span>
                </li>;
              })}
            </ol>
          </section>
          <section className="attendance-card attendance-branches"><h2>{t("الحضور حسب الفرع")}</h2>
            {overview.branches.length ? <ul>{overview.branches.map(item => <li key={item.id}>
              <div><strong>{item.name}</strong><span><b>{count(item.present)}</b> / {count(item.total)}</span></div>
              <div className="attendance-progress" style={ratioStyle(ratio(item.present, item.total))} aria-hidden="true"><span /></div>
            </li>)}</ul> : <p className="attendance-empty">{t("لم تتم إضافة فروع بعد.")}</p>}
          </section>
        </div>
        <div className="attendance-bottom">
          <section className="attendance-card attendance-attention"><h2>{t("تحتاج متابعة")}</h2><ul>
            {attention.map(item => <li key={item.label}><Link href={item.href}><strong>{count(item.value)}</strong><span>{t(item.label)}</span><span className="attendance-chevron" aria-hidden="true">‹</span></Link></li>)}
          </ul></section>
          <section className="attendance-card attendance-latest"><header><h2>{t("آخر الحركات")}</h2><Link href="/workspace/transactions">{t("عرض السجل")}</Link></header>
            <div className="attendance-table"><table><thead><tr><th>{t("الوقت")}</th><th>{t("الموظف")}</th><th>{t("الفرع")}</th><th>{t("الحركة")}</th></tr></thead><tbody>
              {overview.latest.map(event => <tr key={event.id}><td><time dateTime={event.occurred_at}>{time(event.occurred_at, overview.timezone)}</time></td><td><strong>{event.name}</strong></td><td>{event.branch ?? "—"}</td><td>
                <span className="attendance-event" data-entry={["in", "check_in", "clock_in"].includes(event.event_type)}>{t(eventLabel(event.event_type))}</span>
              </td></tr>)}
              {!overview.latest.length && <tr><td colSpan={4}>{t("لا توجد حركات.")}</td></tr>}
            </tbody></table></div>
          </section>
        </div>
      </>;
    })()}
  </div>;
}

function formatPercent(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: "percent" }).format(value / 100);
}

function eventLabel(event: string) {
  if (["in", "check_in", "clock_in"].includes(event)) return "دخول";
  if (["out", "check_out", "clock_out"].includes(event)) return "انصراف";
  return "بصمة";
}
