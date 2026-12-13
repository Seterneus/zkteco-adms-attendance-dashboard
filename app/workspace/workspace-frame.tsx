"use client";

import { BrandMark } from "@/components/brand-mark";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { english } from "./workspace-strings";

export type Language = "ar" | "en";
const Locale = createContext({ language: "ar" as Language, t: (value: string) => value });
export const useWorkspaceLanguage = () => useContext(Locale);

const navigation = [
  { path: "/workspace", label: "نظرة عامة", icon: "overview" },
  { path: "/workspace/employees", label: "الموظفون", icon: "users" },
  { path: "/workspace/departments", label: "الأقسام", icon: "branch" },
  { path: "/workspace/branches", label: "الفروع", icon: "branch" },
  { path: "/workspace/devices", label: "الأجهزة", icon: "device" },
  { path: "/workspace/transactions", label: "سجل الحركات", icon: "list" },
  { path: "/workspace/shifts", label: "الورديات", icon: "clock" },
  { path: "/workspace/attendance", label: "تقارير الحضور", icon: "report" },
  { path: "/workspace/leaves", label: "الإجازات", icon: "calendar" },
  { path: "/workspace/team", label: "فريق الشركة", icon: "users", admin: true },
];

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    users: "M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M16 4a4 4 0 0 1 0 8 M21 21v-2a4 4 0 0 0-3-4 M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
    branch: "M4 21h16 M6 21V7l6-4 6 4v14 M10 21v-5h4v5 M9 9h1m4 0h1m-6 3h1m4 0h1",
    device: "M3 6h18v12H3z M7 10h4m-4 4h4m5-4h1m-1 4h1",
    list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
    clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2",
    report: "M5 3h14v18H5z M8 16v-3m4 3V9m4 7v-5",
    calendar: "M4 6h16v14H4z M4 10h16 M8 4v4 M16 4v4",
  };
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function ThemeIcon({ dark }: { dark: boolean }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19" /></> :
      <path d="M20.7 15.4A8.9 8.9 0 0 1 8.6 3.3 9 9 0 1 0 20.7 15.4Z" />}
  </svg>;
}

type Identity = { role: string; name?: string };
export function WorkspaceFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [language, setLanguage] = useState<Language>("ar");
  const [dark, setDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const t = useCallback((value: string) => language === "en" ? english[value] ?? value : value, [language]);

  useEffect(() => {
    setLanguage(localStorage.getItem("zigtech-language") === "en" ? "en" : "ar");
    setDark(localStorage.getItem("zigtech-theme") === "dark");
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function loadIdentity() {
      try {
        const response = await fetch("/api/company/me", { cache: "no-store", signal: controller.signal });
        const body = response.ok ? await response.json() : null;
        setIdentity(body?.role ? { role: body.role, name: body.workspace?.name } : null);
      } catch {
        if (!controller.signal.aborted) setIdentity(null);
      }
    }
    void loadIdentity();
    window.addEventListener("zigtech-session", loadIdentity);
    return () => { controller.abort(); window.removeEventListener("zigtech-session", loadIdentity); };
  }, [pathname]);

  const view = search.get("view") || (pathname === "/workspace/operations" ? "devices" : "");
  const branchMode = identity?.role === "branch_manager";
  const items = branchMode ? [{ path: "/workspace/branch", label: "سجل الفرع", icon: "list" }] :
    navigation.filter(item => !item.admin || identity?.role === "company_admin");
  const current = items.find(item => {
    const canonical = pathname === "/workspace" && ["employees","branches"].includes(view) ? "/workspace/"+view : pathname === "/workspace/operations" ? "/workspace/"+view : pathname;
    return item.path === canonical;
  });
  async function signOut() {
    const result = await fetch("/api/company/logout", { method: "POST" });
    if (result.ok) window.location.assign("/workspace");
  }
  return <Locale.Provider value={{ language, t }}>
    <div className={identity ? "zt-workspace zt-workspace-authenticated" : "zt-workspace"} lang={language} dir={language === "ar" ? "rtl" : "ltr"} data-theme={dark ? "dark" : "light"}>
      {identity && <aside className="zt-sidebar" id="company-navigation" data-open={menuOpen}>
        <Link href={branchMode ? "/workspace/branch" : "/workspace"} className="zt-brand" onClick={() => setMenuOpen(false)}><BrandMark size={34} /><span className="zt-brand-copy"><strong>ZIGTech</strong><small>TIME, SIMPLIFIED.</small></span></Link>
        <nav aria-label={t("أقسام الشركة")}>
          {branchMode?items.map(item=><Link key={item.path} href={item.path} aria-current={item === current ? "page" : undefined} onClick={() => setMenuOpen(false)}><Icon name={item.icon} /><span>{item.path==="/workspace/departments"?(language==="ar"?"الأقسام":"Departments"):t(item.label)}</span></Link>):[{ar:"الرئيسية",en:"Overview",paths:["/workspace"]},{ar:"الموارد البشرية",en:"Personnel",paths:["/workspace/employees","/workspace/departments","/workspace/branches"]},{ar:"الحضور والدوام",en:"Attendance",paths:["/workspace/shifts","/workspace/leaves","/workspace/transactions","/workspace/attendance"]},{ar:"الأجهزة والإدارة",en:"Devices & administration",paths:["/workspace/devices","/workspace/team"]}].map(group=><div className="zt-nav-group" key={group.en}><span className="zt-nav-label">{language==="ar"?group.ar:group.en}</span>{items.filter(item=>group.paths.includes(item.path)).sort((a,b)=>group.paths.indexOf(a.path)-group.paths.indexOf(b.path)).map(item=><Link key={item.path} href={item.path} aria-current={item === current ? "page" : undefined} onClick={() => setMenuOpen(false)}><Icon name={item.icon} /><span>{item.path==="/workspace/departments"?(language==="ar"?"الأقسام":"Departments"):t(item.label)}</span></Link>)}</div>)}
        </nav>
        <button type="button" className="zt-signout" onClick={() => void signOut()}>{t("تسجيل الخروج")}</button>
      </aside>}
      <div className="zt-workspace-main">
        <header className="zt-topbar">
          <div className="zt-current">
            {identity && <button type="button" className="zt-menu-toggle" aria-expanded={menuOpen} aria-controls="company-navigation" onClick={() => setMenuOpen(open => !open)}>{t("القائمة")}</button>}
            {identity ? <><strong>{identity.name || t("مساحة الشركة")}</strong>{current && <span>{t(current.label)}</span>}</> : <span className="zt-brand"><BrandMark size={26} /><strong>ZIGTech</strong></span>}
          </div>
          <div className="zt-preferences">
            <button type="button" lang={language === "ar" ? "en" : "ar"} onClick={() => { const next = language === "ar" ? "en" : "ar"; setLanguage(next); localStorage.setItem("zigtech-language", next); }}>{language === "ar" ? "English" : "العربية"}</button>
            <button className="zt-theme-button" type="button" aria-label={t(dark ? "الوضع الفاتح" : "الوضع الداكن")} title={t(dark ? "الوضع الفاتح" : "الوضع الداكن")} onClick={() => { setDark(!dark); localStorage.setItem("zigtech-theme", dark ? "light" : "dark"); }}><ThemeIcon dark={dark} /></button>
          </div>
        </header>
        {children}
      </div>
    </div>
  </Locale.Provider>;
}

export function WorkspaceText({ children }: { children: string }) {
  return useWorkspaceLanguage().t(children);
}

export function WorkspaceTime({ value, timezone }: { value: string; timezone: string }) {
  const { language } = useWorkspaceLanguage();
  return <time dateTime={value}>{new Date(value).toLocaleString(language === "ar" ? "ar-SA" : "en-GB", { timeZone: timezone })}</time>;
}
