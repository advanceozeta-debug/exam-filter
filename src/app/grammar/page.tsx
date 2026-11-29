"use client";

// 문법 모아 보기: 지금 시험 범위의 실제 기출 중 문법 문항만 단원별로 (범위를 바꾸면 자동으로 다시 묶임)
import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useData } from "@/lib/userdata";
import { searchQuestions } from "@/lib/matching";
import { groupGrammar, type SourceFilter } from "@/lib/grammar";
import { QuestionCard } from "@/components/QuestionCard";
import { subjectMeta, examTypeLabel } from "@/lib/labels";
import type { MatchStatus } from "@/lib/types";

const PAGE = 5;

export default function GrammarPage() {
  const { range, workbook, toggleWorkbook, ready } = useStore();
  const { dataset: ds, ready: dataReady } = useData();
  const [withPartial, setWithPartial] = useState(false);
  const [source, setSource] = useState<SourceFilter>("all");
  const [only, setOnly] = useState<string | null>(null);
  const [limits, setLimits] = useState<Record<string, number>>({});

  const { results } = useMemo(() => searchQuestions(ds, range), [ds, range]);
  const statuses: MatchStatus[] = withPartial ? ["in_range", "partial"] : ["in_range"];
  const groups = useMemo(() => groupGrammar(ds, results, { statuses, source }), [ds, results, withPartial, source]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ready || !dataReady) return null;

  const total = groups.reduce((n, g) => n + g.results.length, 0);
  const shownGroups = only ? groups.filter((g) => g.unit.key === only) : groups;
  const addAll = (ids: string[]) => ids.forEach((id) => !workbook.includes(id) && toggleWorkbook(id));
  const noRange = range.base.conceptIds.length + range.additional.conceptIds.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black">문법 모아 보기</h1>
          <p className="text-sm text-slate-500">
            {subjectMeta(range.subject).label} · {range.schoolLevel === "middle" ? "중" : "고"}{range.grade} · {examTypeLabel(range.examType)} — 지금 시험 범위에 들어가는 실제 기출 문법 문항만 단원별로 모았습니다. 시험 범위를 바꾸면 자동으로 다시 묶입니다.
          </p>
        </div>
        <Link href="/range" className="btn-ghost">시험 범위 수정</Link>
      </div>

      {range.subject !== "korean" ? (
        <p className="card text-sm">문법 모아 보기는 국어 과목에서 쓸 수 있습니다. <Link href="/range" className="font-bold underline">시험 범위</Link>에서 과목을 국어로 바꿔 주세요.</p>
      ) : noRange ? (
        <p className="card text-sm">시험 범위가 아직 없습니다. <Link href="/range" className="font-bold underline">시험 범위</Link>에서 음운·단어·문장 같은 문법 단원을 골라 주세요.</p>
      ) : null}

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {(["all", "school", "national"] as const).map((s) => (
            <button key={s} onClick={() => setSource(s)} className={`btn ${source === s ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
              {s === "all" ? "전체" : s === "school" ? "학교 기출" : "외부 기출(학평·모평·수능)"}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={withPartial} onChange={(e) => setWithPartial(e.target.checked)} />
            일부만 범위에 걸치는 문항도 보기
          </label>
        </div>
        {source !== "school" && !range.options.includeNational && (
          <p className="text-xs text-amber-700">외부 기출이 꺼져 있습니다. <Link href="/range" className="underline">시험 범위</Link>에서 &lsquo;외부 기출 포함&rsquo;을 켜면 학평·모평·수능 문법 문항도 함께 나옵니다.</p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setOnly(null)} className={`chip ${only === null ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}>모든 단원 {total}</button>
          {groups.map((g) => (
            <button key={g.unit.key} onClick={() => setOnly(only === g.unit.key ? null : g.unit.key)} className={`chip ${only === g.unit.key ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}>
              {g.unit.name} {g.results.length}
            </button>
          ))}
        </div>
        {total > 0 && (
          <button className="btn-primary" onClick={() => addAll(shownGroups.flatMap((g) => g.results.filter((r) => r.status === "in_range").map((r) => r.questionId)))}>
            {only ? "이 단원" : "문법 문항"} 범위 내 {shownGroups.reduce((n, g) => n + g.results.filter((r) => r.status === "in_range").length, 0)}개 모두 문제집에 추가
          </button>
        )}
      </section>

      {total === 0 && !noRange && range.subject === "korean" && (
        <p className="py-8 text-center text-sm text-slate-500">지금 시험 범위에 들어가는 문법 문항이 없습니다. 시험 범위에 문법 단원이 들어 있는지 확인해 주세요.</p>
      )}

      {shownGroups.map((g) => {
        const lim = limits[g.unit.key] ?? PAGE;
        return (
          <section key={g.unit.key} className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
              <h2 className="text-lg font-black">{g.unit.name} <span className="text-sm font-semibold text-slate-500">{g.results.length}문항</span></h2>
              <p className="text-xs text-slate-500">
                학교 기출 {g.school} · 외부 기출 {g.national}
                {g.avgRate != null && ` · 외부 기출 평균 정답률 ${g.avgRate}%`}
              </p>
            </div>
            {g.results.slice(0, lim).map((r) => (
              <QuestionCard key={r.questionId} ds={ds} result={r} inWorkbook={workbook.includes(r.questionId)} onToggle={() => toggleWorkbook(r.questionId)} />
            ))}
            <div className="flex flex-wrap justify-center gap-2">
              {g.results.length > lim && (
                <button className="btn-ghost" onClick={() => setLimits({ ...limits, [g.unit.key]: lim + 10 })}>10개 더 보기 ({lim}/{g.results.length})</button>
              )}
              <button className="btn-ghost" onClick={() => addAll(g.results.filter((r) => r.status === "in_range").map((r) => r.questionId))}>이 단원 범위 내 문항 모두 문제집에 추가</button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
