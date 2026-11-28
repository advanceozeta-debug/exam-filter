"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { getDataset } from "@/lib/data";
import { assembleWorkbook } from "@/lib/workbook";
import { examTypeLabel } from "@/lib/labels";
import { SampleNotice, NotConnected } from "@/components/SampleNotice";
import type { Question } from "@/lib/types";

const DIFF_ORDER = { low: 0, mid: 1, high: 2 } as const;

export default function WorkbookPage() {
  const { workbook, setWorkbook, workbookTitle, setWorkbookTitle, ready } = useStore();
  const ds = getDataset();
  const assembled = useMemo(() => assembleWorkbook(ds, workbook), [ds, workbook]);
  if (!ready) return null;

  const qs = workbook.map((id) => ds.questions.find((q) => q.id === id)).filter((q): q is Question => !!q);
  const paperOf = (q: Question) => ds.papers.find((p) => p.id === q.examPaperId)!;
  const unitOf = (q: Question) => ds.concepts.find((c) => c.id === q.concepts.find((x) => x.role === "core")?.conceptId)?.unit ?? "";

  const move = (i: number, d: -1 | 1) => {
    const next = [...workbook];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setWorkbook(next);
  };
  const sortBy = (key: "unit" | "difficulty" | "year" | "original") => {
    const sorted = [...qs].sort((a, b) => {
      if (key === "unit") return unitOf(a).localeCompare(unitOf(b), "ko");
      if (key === "difficulty") return DIFF_ORDER[a.difficulty ?? "mid"] - DIFF_ORDER[b.difficulty ?? "mid"];
      if (key === "year") return (paperOf(b).year ?? 0) - (paperOf(a).year ?? 0);
      return a.examPaperId.localeCompare(b.examPaperId) || a.originalNumber - b.originalNumber;
    });
    setWorkbook(sorted.map((q) => q.id));
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">나의 문제집</h1>
      <SampleNotice />

      {qs.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          아직 선택한 문항이 없습니다. <Link href="/search" className="font-bold underline">맞춤 검색</Link>에서 문항을 추가해 보세요.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <section className="space-y-3">
            <div>
              <label className="label">문제집 제목</label>
              <input className="field" value={workbookTitle} onChange={(e) => setWorkbookTitle(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="self-center text-slate-500">정렬:</span>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => sortBy("unit")}>단원별</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => sortBy("difficulty")}>난이도별</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => sortBy("year")}>연도별</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => sortBy("original")}>원본 순서</button>
            </div>
            <ul className="space-y-2">
              {qs.map((q, i) => {
                const p = paperOf(q);
                return (
                  <li key={q.id} className="card flex items-center gap-2 p-3 text-sm">
                    <span className="w-6 text-center font-black text-slate-400">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{q.previewText}</p>
                      <p className="text-xs text-slate-500">
                        {ds.schools.find((s) => s.id === p.schoolId)?.name} · {p.year} · {examTypeLabel(p.examType)} · 원본 {q.originalNumber}번
                      </p>
                    </div>
                    <button className="px-1 text-slate-500" onClick={() => move(i, -1)} aria-label="위로">▲</button>
                    <button className="px-1 text-slate-500" onClick={() => move(i, 1)} aria-label="아래로">▼</button>
                    <button className="px-1 text-red-500" onClick={() => setWorkbook(workbook.filter((x) => x !== q.id))} aria-label="삭제">✕</button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-bold text-slate-600">구성 미리보기 (공통 지문 자동 배치)</h2>
            {assembled.issues.length > 0 && (
              <div className="rounded-xl border border-orange-300 bg-orange-50 p-3 text-xs text-orange-800">
                {assembled.issues.map((x, i) => <p key={i}>검토 필요: {x.text}</p>)}
              </div>
            )}
            <div className="card space-y-3 font-serif">
              <p className="border-b pb-2 text-center text-lg font-bold">{workbookTitle}</p>
              {assembled.blocks.map((b, i) => {
                if (b.kind === "passage")
                  return (
                    <div key={i} className="space-y-1">
                      {b.passage.instructionText && <p className="text-sm font-bold">{b.passage.instructionText}</p>}
                      {b.note && <p className="rounded bg-blue-50 px-2 py-1 font-sans text-xs text-blue-800">※ {b.note}</p>}
                      <div className="rounded border border-slate-300 p-3 text-sm">{b.passage.label && <b>{b.passage.label} </b>}{b.passage.previewText}</div>
                    </div>
                  );
                if (b.kind === "material")
                  return (
                    <div key={i} className="space-y-1">
                      {b.note && <p className="rounded bg-purple-50 px-2 py-1 font-sans text-xs text-purple-800">※ {b.note}</p>}
                      <div className="rounded border border-dashed border-slate-400 p-3 text-sm">{b.material.previewText}</div>
                    </div>
                  );
                const p = paperOf(b.question);
                return (
                  <div key={i} className="text-sm">
                    <p>
                      <span className="mr-1 rounded bg-slate-900 px-1.5 font-sans text-[11px] font-bold text-white">문제집 {b.workbookNumber}</span> {b.question.previewText}
                    </p>
                    <p className="font-sans text-[11px] text-slate-500">
                      출처: {ds.schools.find((s) => s.id === p.schoolId)?.name} {p.year} {examTypeLabel(p.examType)} 원본 {b.question.originalNumber}번
                      {b.addedAsPrerequisite && " · 선행 문항으로 자동 포함"}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2">
              <button className="btn-primary" disabled>PDF 저장</button>
              <button className="btn-ghost" disabled>인쇄</button>
            </div>
            <NotConnected>원본 이미지 영역을 잘라 붙이는 PDF 문제집 제작·저장·인쇄는 5단계에서 연결합니다. 지금 미리보기는 구성(순서·공통 지문·보기 배치) 확인용입니다.</NotConnected>
          </section>
        </div>
      )}
    </div>
  );
}
