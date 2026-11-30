"use client";

// 검색 결과 문항 카드 (맞춤 검색·문법 모아 보기에서 함께 씀)
import Link from "next/link";
import { useState } from "react";
import { useData } from "@/lib/userdata";
import { NoteQuestion } from "@/components/NoteQuestion";
import { similarQuestions } from "@/lib/similar";
import { MATCH_LABEL, COMPAT_LABEL, DIFFICULTY_LABEL, subjectMeta, examTypeLabel, sourceName } from "@/lib/labels";
import type { Dataset, MatchResult } from "@/lib/types";
import { idx } from "@/lib/indexed";

export function QuestionCard({ ds, result, inWorkbook, onToggle }: { ds: Dataset; result: MatchResult; inWorkbook: boolean; onToggle: () => void }) {
  const { user, update } = useData();
  const [open, setOpen] = useState(false);
  const [similar, setSimilar] = useState(false);
  const q = idx(ds).questions.get(result.questionId)!;
  const paper = idx(ds).papers.get(q.examPaperId)!;
  const school = idx(ds).schools.get(paper.schoolId);
  const core = q.concepts.filter((c) => c.role === "core").map((c) => idx(ds).concepts.get(c.conceptId));
  const addable = result.status === "in_range" || result.status === "partial";
  const pre = q.prerequisiteQuestionIds.map((id) => idx(ds).questions.get(id)?.originalNumber);

  return (
    <article className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`chip ${MATCH_LABEL[result.status].cls}`}>{MATCH_LABEL[result.status].label}</span>
        <span className={`chip ${subjectMeta(paper.subject).soft}`}>{subjectMeta(paper.subject).label}</span>
        <span className="chip bg-slate-100 text-slate-600">{paper.curriculum ? `${paper.curriculum} 개정` : "교육과정 미확인"} · {COMPAT_LABEL[result.compatibility]}</span>
        {paper.isSample && <span className="chip bg-amber-100 text-amber-800">예시</span>}
        <span className="text-slate-500">
          {sourceName(school?.name, paper)} · {paper.year ?? "연도 미확인"} · {examTypeLabel(paper.examType)} · 원본 {q.displayNumber ?? q.originalNumber}번
        </span>
      </div>

      <NoteQuestion key={q.id} ds={ds} q={q} />

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <span>단원: {[...new Set(core.map((c) => c?.unit).filter(Boolean))].join(", ") || "미분류"}</span>
        <span>핵심 개념: {core.map((c) => c?.name ?? "?").join(", ") || "미분석"}</span>
        <span>난이도: {q.difficulty ? `${DIFFICULTY_LABEL[q.difficulty]}${q.difficultySource === "ai_estimated" ? " (AI 추정)" : q.difficultySource === "user_estimated" ? " (사용자 판단)" : ""}` : "미지정"}</span>
        <span>정답: {q.originalAnswer ?? "미확인"}</span>
        {pre.length > 0 && <span>선행 문항: 원본 {pre.join(", ")}번</span>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-3">
          <button className="text-xs font-semibold text-slate-600 underline" onClick={() => setOpen(!open)}>
            추출 판단 근거 {open ? "접기" : `보기 (${result.reasons.length})`}
          </button>
          <button className="text-xs font-semibold text-slate-600 underline" onClick={() => setSimilar(!similar)}>유사 기출</button>
          <button className="text-xs font-semibold text-slate-600 underline" disabled={user.wrongAnswers.some((w) => w.questionId === q.id)}
            onClick={() => update((d) => ({ ...d, wrongAnswers: [...d.wrongAnswers, { questionId: q.id, reason: "", log: [], state: "todo", createdAt: new Date().toISOString() }] }))}>
            {user.wrongAnswers.some((w) => w.questionId === q.id) ? "오답 노트에 있음" : "오답 노트에 추가"}
          </button>
        </div>
        <div className="flex gap-2">
          {paper.isSample ? (
            <button className="btn-ghost" disabled title="예시 데이터에는 원본 시험지가 없습니다">원본 시험지 확인</button>
          ) : (
            <Link className="btn-ghost" href={`/review?paper=${paper.id}`}>원본 시험지 확인</Link>
          )}
          <button className={inWorkbook ? "btn-ghost" : "btn-primary"} disabled={!addable} onClick={onToggle}>
            {inWorkbook ? "문제집에서 빼기" : result.status === "partial" ? "확인 후 추가" : "문제집에 추가"}
          </button>
        </div>
      </div>
      {similar && <SimilarList ds={ds} qid={q.id} />}
      {open && (
        <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
          {result.reasons.map((r, i) => (
            <li key={i} className="flex gap-2">
              <span className={`chip shrink-0 ${r.effect === "info" ? "bg-slate-200 text-slate-600" : MATCH_LABEL[r.effect].cls}`}>{r.step}</span>
              <span>{r.text}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function SimilarList({ ds, qid }: { ds: Dataset; qid: string }) {
  const q = idx(ds).questions.get(qid)!;
  const hits = similarQuestions(ds, q);
  if (!hits.length) return <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">같은 작품·개념을 쓰는 다른 실제 기출문제가 없습니다.</p>;
  return (
    <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
      {hits.map((h) => {
        const p = idx(ds).papers.get(h.question.examPaperId);
        return (
          <li key={h.question.id}>
            <b>{sourceName(idx(ds).schools.get(p?.schoolId)?.name, p)} {p?.year} 원본 {h.question.displayNumber ?? h.question.originalNumber}번</b>{" "}
            <span className="text-slate-500">— {h.reasons.join(" · ")}</span>
          </li>
        );
      })}
    </ul>
  );
}
