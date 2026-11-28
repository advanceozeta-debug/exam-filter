"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { getDataset } from "@/lib/data";
import { searchQuestions } from "@/lib/matching";
import { MATCH_LABEL, COMPAT_LABEL, DIFFICULTY_LABEL, subjectMeta, examTypeLabel } from "@/lib/labels";
import { SampleNotice } from "@/components/SampleNotice";
import type { MatchResult, MatchStatus } from "@/lib/types";

const TABS: MatchStatus[] = ["in_range", "partial", "review_required", "out_of_range"];

export default function SearchPage() {
  const { range, workbook, toggleWorkbook, ready } = useStore();
  const ds = getDataset();
  const { results, counts } = useMemo(() => searchQuestions(ds, range), [ds, range]);
  const [tab, setTab] = useState<MatchStatus>("in_range");
  const noRange = range.base.conceptIds.length + range.base.workIds.length + range.additional.conceptIds.length + range.additional.workIds.length === 0;
  if (!ready) return null;

  const shown = results.filter((r) => r.status === tab);
  const want = range.options.desiredCount;
  const shortfall = want && counts.in_range < want ? want - counts.in_range : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black">맞춤 기출문제 검색</h1>
          <p className="text-sm text-slate-500">
            {subjectMeta(range.subject).label} · {range.schoolLevel === "middle" ? "중" : "고"}{range.grade} · {examTypeLabel(range.examType)}
          </p>
        </div>
        <Link href="/range" className="btn-ghost">시험 범위 수정</Link>
      </div>

      <SampleNotice />

      {noRange && (
        <div className="rounded-xl border border-slate-300 bg-white p-4 text-sm">
          시험 범위가 아직 설정되지 않아 모든 문항이 범위 외 또는 확인 필요로 분류됩니다. <Link href="/range" className="font-bold underline">시험 범위 설정</Link>에서 개념을 선택하거나 &lsquo;예시 범위 불러오기&rsquo;를 눌러 보세요.
        </div>
      )}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <Count label="전체 분석 문항" n={counts.total} />
        <Count label="범위 내" n={counts.in_range} cls="text-emerald-700" />
        <Count label="일부 포함" n={counts.partial} cls="text-amber-700" />
        <Count label="범위 외" n={counts.out_of_range} cls="text-slate-500" />
        <Count label="확인 필요" n={counts.review_required} cls="text-orange-700" />
        <Count label="2022 개정 (범위 내)" n={counts.c2022} />
        <Count label="2015 호환 (범위 내)" n={counts.c2015} />
      </section>

      {shortfall > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          시험 범위에 해당하는 실제 기출문제 {counts.in_range}개를 찾았습니다. 요청하신 문항 수보다 {shortfall}개 부족합니다.
          <span className="block text-xs">검색 연도를 넓히거나 다른 학교 기출문제를 포함하려면 <Link href="/range" className="underline">검색 조건</Link>에서 직접 바꿔 주세요. 동의 없이 검색 범위를 넓히거나 새 문제를 만들지 않습니다.</span>
        </div>
      )}

      <div className="flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`btn shrink-0 ${tab === t ? "bg-slate-900 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>
            {MATCH_LABEL[t].label} {counts[t]}
          </button>
        ))}
      </div>
      {tab !== "in_range" && (
        <p className="text-xs text-slate-500">
          {tab === "partial" && "일부 범위만 겹치는 문항입니다. 범위 내 문항처럼 자동 포함하지 않으며, 직접 확인한 뒤에만 추가할 수 있습니다."}
          {tab === "review_required" && "자료 누락·연결 관계 불확실·호환 여부 불명확 등으로 자동 추출하지 않은 문항입니다. 2단계의 AI 분석 검토 화면에서 수정할 수 있습니다."}
          {tab === "out_of_range" && "현재 시험 범위나 교육과정에 해당하지 않는 문항입니다."}
        </p>
      )}

      <div className="space-y-3">
        {shown.length === 0 && <p className="py-8 text-center text-sm text-slate-500">해당하는 문항이 없습니다.</p>}
        {shown.map((r) => (
          <QuestionCard key={r.questionId} result={r} inWorkbook={workbook.includes(r.questionId)} onToggle={() => toggleWorkbook(r.questionId)} />
        ))}
      </div>
    </div>
  );
}

function Count({ label, n, cls = "" }: { label: string; n: number; cls?: string }) {
  return (
    <div className="card p-3">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-xl font-black ${cls}`}>{n}</p>
    </div>
  );
}

function QuestionCard({ result, inWorkbook, onToggle }: { result: MatchResult; inWorkbook: boolean; onToggle: () => void }) {
  const ds = getDataset();
  const [open, setOpen] = useState(false);
  const q = ds.questions.find((x) => x.id === result.questionId)!;
  const paper = ds.papers.find((p) => p.id === q.examPaperId)!;
  const school = ds.schools.find((s) => s.id === paper.schoolId);
  const core = q.concepts.filter((c) => c.role === "core").map((c) => ds.concepts.find((x) => x.id === c.conceptId));
  const refs = q.references.map((ref) =>
    ref.targetType === "passage"
      ? { id: ref.targetId, kind: "지문", item: ds.passages.find((p) => p.id === ref.targetId) }
      : { id: ref.targetId, kind: ds.materials.find((m) => m.id === ref.targetId)?.materialType ?? "자료", item: ds.materials.find((m) => m.id === ref.targetId) },
  );
  const addable = result.status === "in_range" || result.status === "partial";
  const pre = q.prerequisiteQuestionIds.map((id) => ds.questions.find((x) => x.id === id)?.originalNumber);

  return (
    <article className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`chip ${MATCH_LABEL[result.status].cls}`}>{MATCH_LABEL[result.status].label}</span>
        <span className={`chip ${subjectMeta(paper.subject).soft}`}>{subjectMeta(paper.subject).label}</span>
        <span className="chip bg-slate-100 text-slate-600">{paper.curriculum ? `${paper.curriculum} 개정` : "교육과정 미확인"} · {COMPAT_LABEL[result.compatibility]}</span>
        {paper.isSample && <span className="chip bg-amber-100 text-amber-800">예시</span>}
        <span className="text-slate-500">
          {school?.name ?? "학교 미확인"} · {paper.year ?? "연도 미확인"} · {examTypeLabel(paper.examType)} · 원본 {q.originalNumber}번
        </span>
      </div>

      {/* 원본 문제 미리보기 — 2단계부터 원본 시험지 영역 이미지로 대체 */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
        {refs.map((r) => (
          <div key={r.id} className={`rounded-lg border-l-4 px-3 py-1.5 text-xs ${r.item ? (r.kind === "지문" ? "border-blue-400 bg-blue-50" : "border-purple-400 bg-purple-50") : "border-orange-400 bg-orange-50"}`}>
            <b>{r.kind}{r.item && "label" in r.item && r.item.label ? ` ${r.item.label}` : ""}</b> {r.item ? r.item.previewText : `— 누락됨 (${r.id})`}
          </div>
        ))}
        <p className="rounded-lg border-l-4 border-green-500 bg-white px-3 py-2">{q.previewText}</p>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <span>단원: {[...new Set(core.map((c) => c?.unit).filter(Boolean))].join(", ") || "미분류"}</span>
        <span>핵심 개념: {core.map((c) => c?.name ?? "?").join(", ") || "미분석"}</span>
        <span>난이도: {q.difficulty ? `${DIFFICULTY_LABEL[q.difficulty]}${q.difficultySource === "ai_estimated" ? " (AI 추정)" : ""}` : "—"}</span>
        <span>정답: {q.originalAnswer ?? "미확인"}</span>
        {pre.length > 0 && <span>선행 문항: 원본 {pre.join(", ")}번</span>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="text-xs font-semibold text-slate-600 underline" onClick={() => setOpen(!open)}>
          추출 판단 근거 {open ? "접기" : `보기 (${result.reasons.length})`}
        </button>
        <div className="flex gap-2">
          <button className="btn-ghost" disabled title="2단계에서 원본 시험지 뷰어 연결">원본 시험지 확인</button>
          <button className={inWorkbook ? "btn-ghost" : "btn-primary"} disabled={!addable} onClick={onToggle}>
            {inWorkbook ? "문제집에서 빼기" : result.status === "partial" ? "확인 후 추가" : "문제집에 추가"}
          </button>
        </div>
      </div>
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
