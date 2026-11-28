"use client";

// 오답 노트 (14-4): 틀린 기출문제, 틀린 이유, 관련 개념, 같은 개념의 실제 기출문제, 다시 풀기, 기록

import { useState } from "react";
import { useData } from "@/lib/userdata";
import { useStore } from "@/lib/store";
import { similarQuestions } from "@/lib/similar";
import { QuestionPreview } from "@/components/QuestionPreview";
import { examTypeLabel } from "@/lib/labels";
import type { WrongAnswer } from "@/lib/types";

const STATE_LABEL: Record<WrongAnswer["state"], string> = { todo: "복습 전", reviewing: "복습 중", done: "완료" };

export default function WrongPage() {
  const { user, dataset: ds, update, ready } = useData();
  const { setWorkbook } = useStore();
  const [filter, setFilter] = useState<WrongAnswer["state"] | "all">("all");
  if (!ready) return null;
  const items = user.wrongAnswers.filter((w) => (filter === "all" || w.state === filter) && ds.questions.some((q) => q.id === w.questionId));
  const patch = (qid: string, f: Partial<WrongAnswer>) => update((d) => ({ ...d, wrongAnswers: d.wrongAnswers.map((w) => (w.questionId === qid ? { ...w, ...f } : w)) }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-black">오답 노트</h1>
        <button className="btn-ghost" disabled={!items.length} onClick={() => setWorkbook(items.map((w) => w.questionId))}>이 목록으로 문제집 만들기</button>
      </div>
      <div className="flex gap-1">
        {(["all", "todo", "reviewing", "done"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`btn ${filter === f ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {f === "all" ? "전체" : STATE_LABEL[f]} {f === "all" ? user.wrongAnswers.length : user.wrongAnswers.filter((w) => w.state === f).length}
          </button>
        ))}
      </div>
      {items.length === 0 && <p className="card text-sm text-slate-500">오답 노트가 비어 있습니다. 검색 결과의 &lsquo;오답 노트에 추가&rsquo;나 모의고사 채점으로 문항이 들어옵니다.</p>}
      {items.map((w) => <Item key={w.questionId} w={w} patch={patch} remove={() => update((d) => ({ ...d, wrongAnswers: d.wrongAnswers.filter((x) => x.questionId !== w.questionId) }))} ds={ds} />)}
    </div>
  );
}

function Item({ w, patch, remove, ds }: { w: WrongAnswer; patch: (qid: string, f: Partial<WrongAnswer>) => void; remove: () => void; ds: ReturnType<typeof useData>["dataset"] }) {
  const q = ds.questions.find((x) => x.id === w.questionId)!;
  const p = ds.papers.find((x) => x.id === q.examPaperId);
  const [retry, setRetry] = useState(false);
  const [ans, setAns] = useState("");
  const [showSimilar, setShowSimilar] = useState(false);
  const concepts = q.concepts.map((c) => ds.concepts.find((x) => x.id === c.conceptId)).filter(Boolean);
  const check = () => {
    const result: "correct" | "wrong" | "unknown" = !q.originalAnswer ? "unknown" : ans.replace(/\s/g, "") === q.originalAnswer.replace(/\s/g, "") ? "correct" : "wrong";
    patch(q.id, { log: [...w.log, { at: new Date().toISOString(), result, answer: ans }], state: result === "correct" ? "done" : "reviewing" });
    setRetry(false);
    setAns("");
  };
  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="chip bg-slate-100">{STATE_LABEL[w.state]}</span>
        <span className="text-slate-500">{ds.schools.find((s) => s.id === p?.schoolId)?.name ?? "학교 미확인"} · {p?.year} · {examTypeLabel(p?.examType ?? null)} · 원본 {q.displayNumber ?? q.originalNumber}번{p?.isSample ? " · 예시" : ""}</span>
        <span className="ml-auto text-slate-500">관련 개념: {concepts.map((c) => c!.name).join(", ") || "미지정"}</span>
      </div>
      <QuestionPreview ds={ds} q={q} />
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input className="field" placeholder="틀린 이유 (예: 개념 혼동, 계산 실수, 지문 오독)" value={w.reason} onChange={(e) => patch(q.id, { reason: e.target.value })} />
        <select className="field" value={w.state} onChange={(e) => patch(q.id, { state: e.target.value as WrongAnswer["state"] })}>
          {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {w.log.length > 0 && (
        <p className="text-xs text-slate-500">
          풀이 기록: {w.log.map((l) => `${new Date(l.at).toLocaleDateString("ko-KR")} ${l.answer ?? ""} ${l.result === "correct" ? "○" : l.result === "wrong" ? "✕" : "?"}`).join(" · ")}
        </p>
      )}
      {retry && (
        <div className="flex items-center gap-2">
          <input className="field" value={ans} onChange={(e) => setAns(e.target.value)} placeholder={q.format === "multiple_choice" ? "예: ③" : "답안"} />
          <button className="btn-primary" onClick={check}>확인</button>
          {!q.originalAnswer && <span className="text-xs text-slate-500">원본 정답표가 없어 채점하지 않고 기록만 남깁니다.</span>}
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-xs">
        <button className="underline" onClick={() => setRetry(!retry)}>다시 풀기</button>
        <button className="underline" onClick={() => setShowSimilar(!showSimilar)}>같은 개념의 실제 기출문제</button>
        <button className="text-red-600 underline" onClick={remove}>노트에서 빼기</button>
      </div>
      {showSimilar && (
        <ul className="rounded-lg bg-slate-50 p-2 text-xs">
          {similarQuestions(ds, q).map((h) => {
            const hp = ds.papers.find((x) => x.id === h.question.examPaperId);
            return <li key={h.question.id}>• {ds.schools.find((s) => s.id === hp?.schoolId)?.name ?? "학교 미확인"} {hp?.year} 원본 {h.question.displayNumber ?? h.question.originalNumber}번 — {h.reasons.join(", ")}</li>;
          })}
          {similarQuestions(ds, q).length === 0 && <li>같은 개념의 다른 기출문제가 아직 없습니다.</li>}
        </ul>
      )}
    </div>
  );
}
