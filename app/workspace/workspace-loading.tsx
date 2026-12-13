import { BrandMark } from "@/components/brand-mark";

export function WorkspaceLoading({ label = "جارٍ التحميل", compact = false }: { label?: string; compact?: boolean }) {
  return <div className={compact ? "zt-loading zt-loading-inline" : "zt-loading"} role="status" aria-live="polite">
    <BrandMark size={compact ? 22 : 28} />
    <span className="zt-loading-ring" aria-hidden="true" />
    <span>{label}</span>
  </div>;
}
