"use client";

// 실전 모의고사 (14-3) — 현재 시험 범위의 '범위 내' 실제 기출문제만 조합한다.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useData, uid } from "@/lib/userdata";
import { searchQuestions } from "@/lib/matching";
import { composeMock, type MockPlan } from "@/lib/mock";
import { subjectMeta } from "@/lib/labels";
import { NoteQuestion } from "@/components/NoteQuestion";
import { SampleNotice } from "@/components/SampleNotice";
import type { MockExam } from "@/lib/types";
import { idx } from "@/lib/indexed";

export default function MockPage() {
  const { range, setWorkbook, ready } = useStore();
  const { dataset: ds, user, update, ready: dr } = useData();
  const candidates = useMemo(() => searchQuestions(ds, range).results.filter((r) => r.status === "in_range").map((r) => r.questionId), [ds, range]);
  const [st, setSt] = useState({ count: 10, minutes: 45, low: 3, mid: 5, high: 2, written: 20, balance: true, yearFrom: "", yearTo: "" });
  const [plan, setPlan] = useState<MockPlan | null>(null);
  const [running, setRunning] = useState<MockExam | null>(null);
  if (!ready || !dr) return null;

  const make = () =>
    setPlan(composeMock(ds, candidates, {
      count: st.count, difficultyRatio: { low: st.low, mid: st.mid, high: st.high }, writtenRatio: st.written / 100, balanceUnits: st.balance,
      yearFrom: st.yearFrom ? Number(st.yearFrom) : undefined, yearTo: st.yearTo ? Number(st.yearTo) : undefined,
    }));
  const save = (start: boolean) => {
    if (!plan) return;
    const m: MockExam = { id: uid("MOCK"), title: `${subjectMeta(range.subject).label} 실전 모의고사 ${new Date().toLocaleDateString("ko-KR")}`, createdAt: new Date().toISOString(), minutes: st.minutes, questionIds: plan.questionIds, settings: st };
    update((d) => ({ ...d, mockExams: [m, ...d.mockExams] }));
    if (start) setRunning(m);
  };

  if (running) return <Runner exam={running} onClose={() => setRunning(null)} />;
  const N = (k: keyof typeof st, label: string, suffix = "") => (
    <div>
      <label className="label">{label}</label>
      <div className="flex items-center gap-1">
        <input type="number" className="field" value={st[k] as number | string} onChange={(e) => setSt({ ...st, [k]: typeof st[k] === "number" ? Number(e.target.value) : e.target.value })} />
        {suffix && <span className="text-xs text-slate-500">{suffix}</span>}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">실전 모의고사</h1>
      <SampleNotice />
      <p className="text-sm text-slate-600">
        현재 시험 범위({subjectMeta(range.subject).label})의 <b>범위 내 실제 기출문제 {candidates.length}개</b>에서만 조합합니다. 새 문제를 만들지 않습니다.{" "}
        <Link href="/range" className="underline">범위 수정</Link>
      </p>
      <div className="card grid gap-3 sm:grid-cols-5">
        {N("count", "문항 수")}
        {N("minutes", "시험 시간", "분")}
        {N("written", "서술형 비율", "%")}
        {N("yearFrom", "출제 연도부터")}
        {N("yearTo", "출제 연도까지")}
        {N("low", "난이도 하 비율")}
        {N("mid", "난이도 중 비율")}
        {N("high", "난이도 상 비율")}
        <label className="col-span-2 flex items-center gap-2 pt-5 text-sm">
          <input type="checkbox" checked={st.balance} onChange={(e) => setSt({ ...st, balance: e.target.checked })} /> 단원별로 고르게 섞기
        </label>
        <div className="sm:col-span-5 flex justify-end">
          <button className="btn-primary" onClick={make} disabled={!candidates.length}>모의고사 구성하기</button>
        </div>
      </div>

      {plan && (
        <div className="card space-y-3">
          {plan.shortfall > 0 ? (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              조건에 맞는 실제 기출문제 {plan.questionIds.length}개를 찾았습니다. 요청하신 문항 수보다 {plan.shortfall}개 부족합니다. 조건을 바꾸거나, 있는 문항만으로 진행할 수 있습니다.
            </div>
          ) : (
            <p className="text-sm font-bold">{plan.questionIds.length}문항으로 구성했습니다.</p>
          )}
          {plan.notes.map((n, i) => <p key={i} className="text-xs text-slate-500">• {n}</p>)}
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={!plan.questionIds.length} onClick={() => save(true)}>{plan.shortfall ? "있는 문항으로 " : ""}시작하기 ({st.minutes}분)</button>
            <button className="btn-ghost" disabled={!plan.questionIds.length} onClick={() => { setWorkbook(plan.questionIds); save(false); }}>문제집으로 보내기 (PDF)</button>
          </div>
        </div>
      )}

      {user.mockExams.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-bold text-slate-600">지난 모의고사</h2>
          <ul className="space-y-2">
            {user.mockExams.map((m) => (
              <li key={m.id} className="card flex items-center gap-3 p-3 text-sm">
                <span className="flex-1">{m.title} · {m.questionIds.length}문항 · {m.minutes}분</span>
                <button className="btn-ghost px-3 py-1 text-xs" onClick={() => setRunning(m)}>다시 풀기</button>
                <button className="text-xs text-red-600" onClick={() => update((d) => ({ ...d, mockExams: d.mockExams.filter((x) => x.id !== m.id) }))}>삭제</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Runner({ exam, onClose }: { exam: MockExam; onClose: () => void }) {
  const { dataset: ds, update } = useData();
  const [left, setLeft] = useState(exam.minutes * 60);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [graded, setGraded] = useState(false);
  useEffect(() => {
    if (graded) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [graded]);
  const qs = exam.questionIds.map((id) => idx(ds).questions.get(id)).filter((q): q is NonNullable<typeof q> => !!q);
  const result = (id: string) => {
    const q = qs.find((x) => x.id === id)!;
    if (!q.originalAnswer) return "unknown" as const;
    return (answers[id] ?? "").replace(/\s/g, "") === q.originalAnswer.replace(/\s/g, "") ? ("correct" as const) : ("wrong" as const);
  };
  const submit = () => {
    setGraded(true);
    const now = new Date().toISOString();
    update((d) => {
      let wa = [...d.wrongAnswers];
      for (const q of qs) {
        const r = result(q.id);
        if (r !== "wrong") continue;
        const entry = { at: now, result: r, answer: answers[q.id] };
        if (wa.some((w) => w.questionId === q.id)) wa = wa.map((w) => (w.questionId === q.id ? { ...w, state: "todo", log: [...w.log, entry] } : w));
        else wa.push({ questionId: q.id, reason: "", myAnswer: answers[q.id], log: [entry], state: "todo", createdAt: now });
      }
      return { ...d, wrongAnswers: wa };
    });
  };
  const correct = qs.filter((q) => result(q.id) === "correct").length;
  const unknown = qs.filter((q) => result(q.id) === "unknown").length;
  const choices = ["①", "②", "③", "④", "⑤"];

  return (
    <div className="space-y-4">
      <div className="sticky top-14 z-10 flex items-center justify-between rounded-xl bg-slate-900 px-4 py-2 text-white">
        <span className="font-bold">{exam.title}</span>
        <span className={`font-mono text-lg ${left < 300 ? "text-red-300" : ""}`}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
      </div>
      {left === 0 && !graded && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">시험 시간이 끝났습니다. 답안을 제출하세요.</p>}
      {qs.map((q, i) => (
        <div key={q.id} className="card space-y-2">
          <p className="text-sm font-bold">{i + 1}번 <span className="font-normal text-slate-500">(원본 {q.displayNumber ?? q.originalNumber}번)</span></p>
          <NoteQuestion key={q.id} ds={ds} q={q} />
          {q.format === "multiple_choice" ? (
            <div className="flex gap-1">
              {choices.map((c) => (
                <button key={c} disabled={graded} onClick={() => setAnswers({ ...answers, [q.id]: c })} className={`h-9 w-9 rounded-full border text-lg ${answers[q.id] === c ? "bg-slate-900 text-white" : "bg-white"}`}>{c}</button>
              ))}
            </div>
          ) : (
            <textarea className="field" rows={2} disabled={graded} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} placeholder="답안 (서술형은 자동 채점하지 않습니다)" />
          )}
          {graded && (
            <p className={`text-sm font-bold ${result(q.id) === "correct" ? "text-emerald-700" : result(q.id) === "wrong" ? "text-red-700" : "text-slate-500"}`}>
              {result(q.id) === "correct" ? "정답" : result(q.id) === "wrong" ? `오답 — 원본 정답 ${q.originalAnswer} (오답 노트에 저장됨)` : q.format === "written" ? "서술형 — 직접 확인하세요" : "정답 미확인 (원본 정답표 없음)"}
            </p>
          )}
        </div>
      ))}
      <div className="flex items-center justify-end gap-3">
        {graded && <span className="text-sm">자동 채점 {qs.length - unknown}문항 중 {correct}문항 정답 · 정답 미확인 {unknown}문항</span>}
        {!graded ? <button className="btn-primary" onClick={submit}>제출하고 채점</button> : <button className="btn-ghost" onClick={onClose}>닫기</button>}
      </div>
    </div>
  );
}
