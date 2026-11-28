"use client";

import { SAMPLE_NOTICE } from "@/lib/sample-data";
import { useData } from "@/lib/userdata";

export function SampleNotice({ className = "" }: { className?: string }) {
  const { user, update } = useData();
  if (!user.showSamples) return null;
  return (
    <div className={`flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 ${className}`}>
      <span className="flex-1">⚠️ {SAMPLE_NOTICE} 예시 문항은 &lsquo;예시&rsquo; 표시가 붙습니다.</span>
      <button className="underline" onClick={() => update((d) => ({ ...d, showSamples: false }))}>예시 데이터 숨기기</button>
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
