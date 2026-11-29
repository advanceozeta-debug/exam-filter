"use client";

// 학교별 출제 경향 분석 (기획서 14-1) — 실제로 등록된 기출문제만 집계한다.

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "@/lib/userdata";
import { SUBJECTS, DIFFICULTY_LABEL } from "@/lib/labels";
import { to2022 } from "@/lib/similar";
import { SampleNotice } from "@/components/SampleNotice";
import type { Subject } from "@/lib/types";
import { idx } from "@/lib/indexed";

const SERIES = "#257de0";

export default function TrendsPage() {
  const { dataset: ds, ready } = useData();
  const [schoolId, setSchoolId] = useState("");
  const [subject, setSubject] = useState<Subject>("korean");

  const stats = useMemo(() => {
    const papers = ds.papers.filter((p) => p.subject === subject && (!schoolId || p.schoolId === schoolId));
    const pids = new Set(papers.map((p) => p.id));
    const qs = ds.questions.filter((q) => pids.has(q.examPaperId));
    const count = <K extends string>(keys: K[]) => {
      const m = new Map<K, number>();
      keys.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1));
      return [...m.entries()].map(([name, value]) => ({ name, value }));
    };
    const yearOf = (pid: string) => String(idx(ds).papers.get(pid)?.year ?? "연도 미확인");
    const coreConcepts = qs.flatMap((q) => q.concepts.filter((c) => c.role === "core").map((c) => ({ q, id: to2022(ds, c.conceptId) })));
    const cName = (id: string) => idx(ds).concepts.get(id)?.name ?? id;
    const cUnit = (id: string) => idx(ds).concepts.get(id)?.unit ?? "미분류";
    // 여러 시험(연도/시험지)에 반복 출제된 개념
    const conceptPapers = new Map<string, Set<string>>();
    coreConcepts.forEach(({ q, id }) => (conceptPapers.get(id) ?? conceptPapers.set(id, new Set()).get(id)!).add(q.examPaperId));
    const years = papers.map((p) => p.year).filter((y): y is number => !!y);
    return {
      papers: papers.length,
      questions: qs.length,
      period: years.length ? `${Math.min(...years)}~${Math.max(...years)}` : "—",
      byYear: count(qs.map((q) => yearOf(q.examPaperId))).sort((a, b) => a.name.localeCompare(b.name)),
      byUnit: count(coreConcepts.map((c) => cUnit(c.id))).sort((a, b) => b.value - a.value),
      byConcept: count(coreConcepts.map((c) => cName(c.id))).sort((a, b) => b.value - a.value).slice(0, 12),
      byType: count(qs.map((q) => q.questionType || "미분류")).sort((a, b) => b.value - a.value),
      mc: qs.filter((q) => q.format === "multiple_choice").length,
      written: qs.filter((q) => q.format === "written").length,
      byDiff: (["low", "mid", "high"] as const).map((d) => ({ name: DIFFICULTY_LABEL[d], value: qs.filter((q) => q.difficulty === d).length })),
      diffUnset: qs.filter((q) => !q.difficulty).length,
      repeated: [...conceptPapers.entries()].filter(([, s]) => s.size >= 2).map(([id, s]) => ({ name: cName(id), n: s.size })).sort((a, b) => b.n - a.n),
    };
  }, [ds, schoolId, subject]);

  if (!ready) return null;
  const schools = ds.schools.filter((s) => ds.papers.some((p) => p.schoolId === s.id && p.subject === subject));

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">학교별 출제 경향</h1>
      <SampleNotice />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1.5">
          {SUBJECTS.map((s) => (
            <button key={s.id} onClick={() => setSubject(s.id)} className={`chip px-3 py-1.5 ${subject === s.id ? `${s.tone} text-white` : s.soft}`}>{s.label}</button>
          ))}
        </div>
        <select className="field w-auto" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
          <option value="">모든 학교</option>
          {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <p className="text-sm text-slate-600">
        분석 대상: 시험지 <b>{stats.papers}개</b> · 문항 <b>{stats.questions}개</b> · 기간 <b>{stats.period}</b>. 과거에 자주 나왔다고 이번 시험에 반드시 나오는 것은 아닙니다.
      </p>
      {stats.questions === 0 ? (
        <div className="card text-sm text-slate-500">이 조건에 등록된 기출문제가 없습니다.</div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Tile label="객관식" value={`${stats.mc}문항`} sub={`${Math.round((stats.mc / stats.questions) * 100)}%`} />
            <Tile label="서술형" value={`${stats.written}문항`} sub={`${Math.round((stats.written / stats.questions) * 100)}%`} />
            <Tile label="반복 출제 개념" value={`${stats.repeated.length}개`} sub="2개 이상 시험지에서 출제" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="연도별 출제 문항 수" data={stats.byYear} />
            <ChartCard title="단원별 출제 빈도 (핵심 개념 기준)" data={stats.byUnit} />
            <ChartCard title="개념별 출제 빈도 (상위 12개)" data={stats.byConcept} horizontal />
            <ChartCard title="문항 유형별 출제 빈도" data={stats.byType} horizontal />
            <ChartCard title={`난이도 분포 (AI 추정·사용자 판단, 미지정 ${stats.diffUnset}문항 제외)`} data={stats.byDiff} />
            <div className="card">
              <p className="mb-2 text-sm font-bold">반복적으로 출제된 개념</p>
              {stats.repeated.length ? (
                <ul className="space-y-1 text-sm">{stats.repeated.map((r) => <li key={r.name}>{r.name} <span className="text-slate-500">— 시험지 {r.n}개</span></li>)}</ul>
              ) : <p className="text-sm text-slate-500">아직 없습니다.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-2xl font-black">{value}</p>
      <p className="text-xs text-slate-500">{sub}</p>
    </div>
  );
}

function ChartCard({ title, data, horizontal }: { title: string; data: { name: string; value: number }[]; horizontal?: boolean }) {
  const [table, setTable] = useState(false);
  const h = horizontal ? Math.max(160, data.length * 28 + 40) : 220;
  return (
    <div className="card">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-bold">{title}</p>
        <button className="text-xs text-slate-500 underline" onClick={() => setTable(!table)}>{table ? "차트" : "표"}로 보기</button>
      </div>
      {table ? (
        <table className="w-full text-xs">
          <tbody>{data.map((d) => <tr key={d.name} className="border-t"><td className="py-1">{d.name}</td><td className="text-right">{d.value}</td></tr>)}</tbody>
        </table>
      ) : (
        <ResponsiveContainer width="100%" height={h}>
          {horizontal ? (
            <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid horizontal={false} stroke="#e5e7eb" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#666666" }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: "#191919" }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} formatter={(v) => [`${v}문항`, "문항 수"]} />
              <Bar dataKey="value" fill={SERIES} radius={[0, 4, 4, 0]} barSize={14} />
            </BarChart>
          ) : (
            <BarChart data={data} margin={{ left: -16, right: 8 }}>
              <CartesianGrid vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#191919" }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#666666" }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} formatter={(v) => [`${v}문항`, "문항 수"]} />
              <Bar dataKey="value" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          )}
        </ResponsiveContainer>
      )}
    </div>
  );
}
