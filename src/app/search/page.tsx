"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useData } from "@/lib/userdata";
import { QuestionCard } from "@/components/QuestionCard";
import { searchQuestions } from "@/lib/matching";
import { MATCH_LABEL, subjectMeta, examTypeLabel } from "@/lib/labels";
import { SampleNotice } from "@/components/SampleNotice";
import type { MatchStatus } from "@/lib/types";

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
