"use client";

// 시험 범위 설정 안의 '문법 범위': 문법 모아 보기에서 풀 문법 문제 유형만 고른다.
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { GRAMMAR_UNITS, grammarSetting, grammarTypeCounts, typeName, typesOfUnit } from "@/lib/grammar";
import type { Dataset, ExamRange } from "@/lib/types";

export function GrammarRangePicker({ ds, range, onChange }: { ds: Dataset; range: ExamRange; onChange: (r: ExamRange) => void }) {
  const setting = grammarSetting(range);
  const box = useRef<HTMLElement>(null);
  // 문법 모아 보기의 '문법 범위 수정'으로 들어오면 이 칸으로 바로 이동
  useEffect(() => {
    if (location.hash === "#grammar") box.current?.scrollIntoView({ block: "start" });
  }, []);
  const counts = useMemo(() => grammarTypeCounts(ds, range), [ds, range]);
  const set = (patch: Partial<typeof setting>) => onChange({ ...range, grammar: { ...setting, ...patch } });
  const sel = new Set(setting.types);
  const toggle = (k: string) => set({ types: sel.has(k) ? setting.types.filter((x) => x !== k) : [...setting.types, k] });
  const toggleUnit = (keys: string[]) => {
    const all = keys.every((k) => sel.has(k));
    set({ types: all ? setting.types.filter((k) => !keys.includes(k)) : [...new Set([...setting.types, ...keys])] });
  };
  const picked = setting.types.reduce((n, k) => n + (counts[k] ?? 0), 0);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <section ref={box} id="grammar" className="card scroll-mt-20 space-y-3 border-emerald-300">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-bold">문법 범위 <span className="text-xs font-normal text-slate-500">(국어 문법 · 문법 모아 보기에서 풀 유형)</span></h2>
          <p className="text-xs text-slate-500">필요한 문법 문제 유형만 고르세요. 아무것도 안 고르면 모든 유형이 나옵니다. 숫자는 지금 풀 수 있는 실제 기출 문항 수입니다.</p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
          <button className={`rounded-lg px-2.5 py-1 ${setting.separate ? "bg-slate-900 text-white" : "text-slate-600"}`} onClick={() => set({ separate: true })}>시험 범위와 따로</button>
          <button className={`rounded-lg px-2.5 py-1 ${!setting.separate ? "bg-slate-900 text-white" : "text-slate-600"}`} onClick={() => set({ separate: false })}>시험 범위 안에서만</button>
        </div>
      </div>
      <p className="text-xs text-slate-600">
        {setting.separate
          ? "위의 시험 범위(과목·개념·작품)와 상관없이, 고른 문법 유형의 국어 기출을 학교 기출과 학평·모평·수능에서 모두 모읍니다. 연도·문항 형식 같은 검색 조건은 그대로 적용됩니다."
          : "위의 시험 범위에 들어가는 문항 중에서 고른 문법 유형만 모읍니다."}
      </p>

      <div className="space-y-2">
        {GRAMMAR_UNITS.map((u) => {
          const keys = typesOfUnit(u.key).filter((k) => counts[k] || sel.has(k));
          if (!keys.length) return null;
          const allOn = keys.every((k) => sel.has(k));
          return (
            <div key={u.key} className="flex flex-wrap items-center gap-1.5">
              <button onClick={() => toggleUnit(keys)} className={`w-40 shrink-0 text-left text-xs font-bold ${allOn ? "text-emerald-700" : "text-slate-700"}`}>
                {allOn ? "☑" : "☐"} {u.name}
              </button>
              {keys.map((k) => (
                <button key={k} onClick={() => toggle(k)} className={`chip border ${sel.has(k) ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
                  {keys.length === 1 && k === u.key ? "전체" : typeName(k).replace(/^기타 .*/, "기타")} {counts[k] ?? 0}
                </button>
              ))}
            </div>
          );
        })}
        {total === 0 && <p className="text-xs text-slate-500">풀 수 있는 문법 문항이 없습니다. 홈에서 기출을 불러왔는지, 과목이 국어인지 확인해 주세요.</p>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
        <span className="text-slate-600">{setting.types.length ? `${setting.types.length}개 유형 · 약 ${picked}문항` : `모든 유형 · ${total}문항`}</span>
        <div className="flex gap-2">
          {setting.types.length > 0 && <button className="underline" onClick={() => set({ types: [] })}>선택 모두 해제</button>}
          <Link href="/grammar" className="btn-primary">이 유형으로 문법 풀기 →</Link>
        </div>
      </div>
    </section>
  );
}
