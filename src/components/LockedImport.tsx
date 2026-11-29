"use client";

// 비밀번호로 잠긴 기출 묶음 불러오기
import { useEffect, useState } from "react";
import { listLocked, WrongPasswordError, type LockedEntry } from "@/lib/locked";
import { useLockedImport } from "@/lib/useLockedImport";

export function LockedImport({ onDone }: { onDone?: () => void }) {
  const importLocked = useLockedImport();
  const [entries, setEntries] = useState<LockedEntry[] | null>(null);
  const [pw, setPw] = useState("");
  const [useNow, setUseNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);

  useEffect(() => {
    listLocked().then(setEntries);
  }, []);
  if (!entries || entries.length === 0) return null;

  const run = async () => {
    setBusy(true);
    try {
      const { papers, questions, national } = await importLocked(entries, pw, useNow, (t) => setMsg({ tone: "info", text: t }));
      setMsg({
        tone: "ok",
        text: `시험지 ${papers}개, 문항 ${questions}개를 불러왔습니다.${national ? " 학평·모평·수능 문항도 들어 있어 '외부 기출 포함'을 켰습니다." : ""} 이제 시험 범위를 정하고 맞춤 검색에서 보면 됩니다.`,
      });
      onDone?.();
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof WrongPasswordError ? "비밀번호가 맞지 않습니다." : `불러오지 못했습니다: ${e instanceof Error ? e.message : String(e)}` });
    }
    setBusy(false);
  };

  const total = entries.reduce((n, e) => n + e.bytes, 0);
  return (
    <section className="card space-y-3 border-emerald-300">
      <div>
        <p className="font-bold">🔒 잠긴 기출 불러오기</p>
        <p className="text-xs text-slate-500">
          이 사이트에 비밀번호로 잠가 둔 기출 묶음 {entries.length}개(약 {(total / 1024 / 1024).toFixed(0)}MB)가 있습니다. 비밀번호를 아는 사람만 열 수 있고, 불러온 내용은 이 브라우저에만 저장됩니다.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="password" className="field w-56" placeholder="비밀번호" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && pw && !busy && run()} />
        <button className="btn-primary" disabled={!pw || busy} onClick={run}>{busy ? "불러오는 중…" : "불러오기"}</button>
      </div>
      <label className="flex items-start gap-2 text-xs text-slate-600">
        <input type="checkbox" className="mt-0.5" checked={useNow} onChange={(e) => setUseNow(e.target.checked)} />
        <span>단원·개념이 붙은 문항은 바로 검색에 쓰기 (단원·개념은 Claude가 붙인 분류라 틀릴 수 있으며, 분석 결과 검토에서 고치거나 &lsquo;검토 필요&rsquo;로 되돌릴 수 있습니다)</span>
      </label>
      {msg && <p className={`text-xs ${msg.tone === "ok" ? "text-emerald-700" : msg.tone === "err" ? "text-red-700" : "text-slate-600"}`}>{msg.text}</p>}
    </section>
  );
}
