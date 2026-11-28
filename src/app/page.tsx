"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useStore, defaultRange } from "@/lib/store";
import { getDataset } from "@/lib/data";
import { searchQuestions } from "@/lib/matching";
import { SUBJECTS, subjectMeta, examTypeLabel } from "@/lib/labels";
import { SampleNotice } from "@/components/SampleNotice";
import type { Subject } from "@/lib/types";

function daysUntil(date?: string) {
  if (!date) return null;
  const d = new Date(date + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

export default function Home() {
  const router = useRouter();
  const { range, setRange, papers, workbook, ready } = useStore();
  const ds = getDataset();
  const summary = useMemo(() => searchQuestions(ds, range), [ds, range]);
  const dday = ready ? daysUntil(range.examDate) : null;
  const hasRange = range.base.conceptIds.length + range.base.workIds.length + range.additional.conceptIds.length > 0;

  const pickSubject = (s: Subject) => {
    if (s !== range.subject) setRange({ ...defaultRange(s), schoolId: range.schoolId, grade: range.grade, schoolLevel: range.schoolLevel, examDate: range.examDate, examType: range.examType });
    router.push("/range");
  };

  return (
    <div className="space-y-6">
      <section className="card bg-gradient-to-br from-slate-900 to-slate-700 text-white">
        <p className="text-xs font-semibold text-emerald-300">AI 기반 맞춤형 학교 기출문제 추출</p>
        <h1 className="mt-1 text-2xl font-black sm:text-3xl">내 시험 범위의 실제 기출문제만</h1>
        <p className="mt-2 max-w-xl text-sm text-slate-300">
          과거 학교 시험지에서 2022 개정 교육과정과 내 시험 범위에 맞는 문항만 골라냅니다. 새로운 문제는 만들지 않습니다.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="준비 중인 시험" value={ready ? `${subjectMeta(range.subject).label} · ${examTypeLabel(range.examType)}` : "—"} small />
          <Stat label="시험일까지" value={dday == null ? "미설정" : dday >= 0 ? `D-${dday}` : `D+${-dday}`} />
          <Stat label="등록된 기출 (내 업로드)" value={`${papers.length}건`} hint="AI 분석 전" />
          <Stat label="추출된 문항 (예시)" value={hasRange ? `${summary.counts.in_range}개` : "범위 미설정"} />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-bold text-slate-600">과목 선택</h2>
        <div className="grid grid-cols-5 gap-2 sm:gap-3">
          {SUBJECTS.map((s) => (
            <button
              key={s.id}
              onClick={() => pickSubject(s.id)}
              className={`card flex flex-col items-center gap-2 p-3 transition hover:-translate-y-0.5 sm:p-5 ${range.subject === s.id ? `ring-2 ${s.ring}` : ""}`}
            >
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black text-white sm:h-12 sm:w-12 ${s.tone}`}>{s.icon}</span>
              <span className="text-sm font-bold">{s.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Menu href="/papers/new" title="기출문제 등록" desc="PDF·이미지 시험지 업로드" />
        <Menu href="/range" title="시험 범위 설정" desc="기본 · 추가 · 제외 범위" />
        <Menu href="/search" title="맞춤 기출문제 검색" desc="범위 내 문항과 판단 근거" />
        <Menu href="/workbook" title="나의 문제집" desc={`${workbook.length}문항 선택됨`} />
        <Menu title="출제 경향 분석" desc="6단계에서 제공" disabled />
        <Menu title="실전 모의고사 · 오답 노트" desc="6단계에서 제공" disabled />
      </section>

      {hasRange && (
        <section className="card">
          <h2 className="text-sm font-bold">최근 사용한 시험 범위</h2>
          <p className="mt-1 text-sm text-slate-600">
            {subjectMeta(range.subject).label} · 중{range.grade} · 기본 개념 {range.base.conceptIds.length}개 · 작품/본문 {range.base.workIds.length}개 · 제외{" "}
            {range.excluded.conceptIds.length + range.excluded.workIds.length}개
          </p>
        </section>
      )}

      <SampleNotice />
    </div>
  );
}

function Stat({ label, value, hint, small }: { label: string; value: string; hint?: string; small?: boolean }) {
  return (
    <div className="rounded-xl bg-white/10 p-3">
      <p className="text-[11px] text-slate-300">{label}</p>
      <p className={`mt-0.5 font-black ${small ? "text-sm" : "text-xl"}`}>{value}</p>
      {hint && <p className="text-[10px] text-slate-400">{hint}</p>}
    </div>
  );
}

function Menu({ href, title, desc, disabled }: { href?: string; title: string; desc: string; disabled?: boolean }) {
  const inner = (
    <div className={`card h-full ${disabled ? "opacity-50" : "hover:border-slate-400"}`}>
      <p className="font-bold">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{desc}</p>
    </div>
  );
  return disabled || !href ? <div aria-disabled>{inner}</div> : <Link href={href}>{inner}</Link>;
}
