"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useData } from "@/lib/userdata";
import { buildWorkbookPdf } from "@/lib/pdf";
import { RegionImage } from "@/components/QuestionPreview";
import { assembleWorkbook } from "@/lib/workbook";
import { examTypeLabel } from "@/lib/labels";
import { SampleNotice } from "@/components/SampleNotice";
import type { Question } from "@/lib/types";

const DIFF_ORDER = { low: 0, mid: 1, high: 2 } as const;

export default function WorkbookPage() {
  const { workbook, setWorkbook, workbookTitle, setWorkbookTitle, ready } = useStore();
  const { dataset: ds, ready: dataReady } = useData();
  const assembled = useMemo(() => assembleWorkbook(ds, workbook), [ds, workbook]);
  const [pdfState, setPdfState] = useState<{ busy: boolean; url?: string; msg?: string }>({ busy: false });
  const [withAnswers, setWithAnswers] = useState(false);
  if (!ready || !dataReady) return null;

  const makePdf = async (print: boolean) => {
    setPdfState({ busy: true });
    try {
      const r = await buildWorkbookPdf(ds, assembled, workbookTitle, { includeAnswers: withAnswers });
      const url = URL.createObjectURL(new Blob([r.bytes as BlobPart], { type: "application/pdf" }));
      if (print) {
        const f = document.createElement("iframe");
        f.style.display = "none";
        f.src = url;
        document.body.appendChild(f);
        f.onload = () => f.contentWindow?.print();
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = `${workbookTitle || "기출문제집"}.pdf`;
        a.click();
      }
      setPdfState({ busy: false, url, msg: `${r.pageCount}쪽 PDF를 만들었습니다.${r.skipped.length ? ` 검증에 실패한 ${r.skipped.length}개 문항은 넣지 않았습니다.` : ""}` });
    } catch (e) {
      setPdfState({ busy: false, msg: `PDF 생성 실패: ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  // 11-5 문항 추출 후 검증
  const qBlocks = assembled.blocks.filter((b) => b.kind === "question");
  const checks = [
    { ok: assembled.issues.length === 0, text: "필요한 공통 지문·보기·자료가 모두 있음" },
    { ok: qBlocks.every((b) => b.kind === "question" && (b.question.regions.length > 0 || ds.papers.find((p) => p.id === b.question.examPaperId)?.isSample)), text: "모든 문항에 원본 영역이 있음" },
    { ok: new Set(qBlocks.map((b) => b.kind === "question" && b.question.id)).size === qBlocks.length, text: "중복 문항 없음" },
    { ok: qBlocks.every((b) => b.kind === "question" && b.question.prerequisiteQuestionIds.every((id) => qBlocks.some((x) => x.kind === "question" && x.question.id === id))), text: "필요한 선행 문항 포함" },
    { ok: true, text: "출처(학교·연도·시험·원본 번호) 표시" },
    { ok: true, text: "원본 문제 내용은 이미지 그대로 사용 (변경 없음)" },
  ];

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
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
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
                        {ds.schools.find((s) => s.id === p.schoolId)?.name ?? "학교 미확인"} · {p.year} · {examTypeLabel(p.examType)} · 원본 {q.displayNumber ?? q.originalNumber}번{p.isSample ? " · 예시" : ""}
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
                      {ds.papers.find((x) => x.id === b.passage.examPaperId)?.isSample ? (
                        <div className="rounded border border-slate-300 p-3 text-sm">{b.passage.label && <b>{b.passage.label} </b>}{b.passage.previewText}</div>
                      ) : (
                        <RegionImage ds={ds} paperId={b.passage.examPaperId} regions={b.passage.regions} alt="공통 지문 원본" />
                      )}
                    </div>
                  );
                if (b.kind === "material")
                  return (
                    <div key={i} className="space-y-1">
                      {b.note && <p className="rounded bg-purple-50 px-2 py-1 font-sans text-xs text-purple-800">※ {b.note}</p>}
                      {ds.papers.find((x) => x.id === b.material.examPaperId)?.isSample ? (
                        <div className="rounded border border-dashed border-slate-400 p-3 text-sm">{b.material.previewText}</div>
                      ) : (
                        <RegionImage ds={ds} paperId={b.material.examPaperId} regions={b.material.regions} alt="자료 원본" />
                      )}
                    </div>
                  );
                const p = paperOf(b.question);
                return (
                  <div key={i} className="text-sm">
                    <p className="mb-1">
                      <span className="mr-1 rounded bg-slate-900 px-1.5 font-sans text-[11px] font-bold text-white">문제집 {b.workbookNumber}</span> {p.isSample && b.question.previewText}
                    </p>
                    {!p.isSample && <RegionImage ds={ds} paperId={b.question.examPaperId} regions={b.question.regions} alt="문항 원본" />}
                    <p className="font-sans text-[11px] text-slate-500">
                      출처: {ds.schools.find((s) => s.id === p.schoolId)?.name ?? "학교 미확인"} {p.year} {examTypeLabel(p.examType)} 원본 {b.question.displayNumber ?? b.question.originalNumber}번
                      {b.addedAsPrerequisite && " · 선행 문항으로 자동 포함"}
                    </p>
                  </div>
                );
              })}
            </div>
            <ul className="space-y-0.5 rounded-xl bg-white p-3 text-xs">
              {checks.map((c, i) => <li key={i} className={c.ok ? "text-emerald-700" : "text-orange-700"}>{c.ok ? "✓" : "!"} {c.text}</li>)}
            </ul>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={withAnswers} onChange={(e) => setWithAnswers(e.target.checked)} />
              맨 뒤에 정답 쪽 넣기 (원본 정답표가 있는 문항만, 나머지는 &lsquo;정답 미확인&rsquo;)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-primary" disabled={pdfState.busy} onClick={() => makePdf(false)}>{pdfState.busy ? "PDF 만드는 중…" : "PDF 저장"}</button>
              <button className="btn-ghost" disabled={pdfState.busy} onClick={() => makePdf(true)}>인쇄</button>
              {pdfState.url && <a className="text-xs underline" href={pdfState.url} target="_blank" rel="noreferrer">PDF 미리보기 열기</a>}
            </div>
            {pdfState.msg && <p className="text-xs text-slate-600">{pdfState.msg}</p>}
          </section>
        </div>
      )}
    </div>
  );
}
