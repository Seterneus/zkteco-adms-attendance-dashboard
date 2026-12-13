import "./workspace.css";
import "./attendance-overview.css";
import { Suspense } from "react";
import { WorkspaceFrame } from "./workspace-frame";
import { WorkspaceLoading } from "./workspace-loading";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<WorkspaceLoading />}><WorkspaceFrame>{children}</WorkspaceFrame></Suspense>;
}
