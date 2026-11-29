"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useData } from "@/lib/userdata";
import { QuestionPreview } from "@/components/QuestionPreview";
import { similarQuestions } from "@/lib/similar";
import { searchQuestions } from "@/lib/matching";
import { MATCH_LABEL, COMPAT_LABEL, DIFFICULTY_LABEL, subjectMeta, examTypeLabel, sourceName } from "@/lib/labels";
import { SampleNotice } from "@/components/SampleNotice";
import type { Dataset, MatchResult, MatchStatus } from "@/lib/types";
import { idx } from "@/lib/indexed";

const TABS: MatchStatus[] = ["in_range", "partial", "review_required", "out_of_range"];

export default function SearchPage() {
  const { range, workbook, toggleWorkbook, ready } = useStore();
  const { dataset: ds, ready: dataReady } = useData();
  const { results, counts } = useMemo(() => searchQuestions(ds, range), [ds, range]);
  const [tab, setTab] = useState<MatchStatus>("in_range");
  // 한꺼번에 수백 개를 그리면 느려지므로 20개씩 보여 준다
  const [limit, setLimit] = useState(20);
  const noRange = range.base.conceptIds.length + range.base.workIds.length + range.additional.conceptIds.length + range.additional.workIds.length === 0;
  if (!ready || !dataReady) return null;

  const shownAll = results.filter((r) => r.status === tab);
  const shown = shownAll.slice(0, limit);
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
          <button key={t} onClick={() => { setTab(t); setLimit(20); }} className={`btn shrink-0 ${tab === t ? "bg-slate-900 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>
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
          <QuestionCard key={r.questionId} ds={ds} result={r} inWorkbook={workbook.includes(r.questionId)} onToggle={() => toggleWorkbook(r.questionId)} />
        ))}
        {shownAll.length > shown.length && (
          <div className="flex flex-wrap justify-center gap-2 py-2">
            <button className="btn-ghost" onClick={() => setLimit(limit + 20)}>20개 더 보기 ({shown.length}/{shownAll.length})</button>
            {tab === "in_range" && (
              <button className="btn-ghost" onClick={() => shownAll.forEach((r) => !workbook.includes(r.questionId) && toggleWorkbook(r.questionId))}>범위 내 {shownAll.length}개 모두 문제집에 추가</button>
            )}
          </div>
        )}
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

function QuestionCard({ ds, result, inWorkbook, onToggle }: { ds: Dataset; result: MatchResult; inWorkbook: boolean; onToggle: () => void }) {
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

      <QuestionPreview ds={ds} q={q} />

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
