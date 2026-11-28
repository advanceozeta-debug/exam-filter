import { SAMPLE_NOTICE } from "@/lib/sample-data";

export function SampleNotice({ className = "" }: { className?: string }) {
  return (
    <div className={`rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 ${className}`}>
      ⚠️ {SAMPLE_NOTICE}
    </div>
  );
}

export function NotConnected({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-600">
      🔌 {children}
    </div>
  );
}
