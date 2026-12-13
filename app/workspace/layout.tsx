import "@fontsource-variable/noto-sans-arabic";
import "@fontsource-variable/inter";
import "./workspace.css";
import { Suspense } from "react";
import { WorkspaceFrame } from "./workspace-frame";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="center-screen" aria-busy="true">ZIGTech</div>}><WorkspaceFrame>{children}</WorkspaceFrame></Suspense>;
}
