"use client";

import Link from "next/link";
import { useStore, defaultRange } from "@/lib/store";
import { useData } from "@/lib/userdata";
import { sampleDataset } from "@/lib/sample-data";
import { RangeExtractor, PageRangePicker } from "@/components/RangeTools";
import { rangeConflicts } from "@/lib/matching";
import { SUBJECTS, EXAM_TYPES, subjectMeta } from "@/lib/labels";
import { SampleNotice } from "@/components/SampleNotice";
import { GrammarRangePicker } from "@/components/GrammarRangePicker";
import type { Difficulty, ExamRange, QuestionFormat, RangeSpec, Subject } from "@/lib/types";
import { idx } from "@/lib/indexed";

const SAMPLE_RANGES: Partial<Record<Subject, Pick<ExamRange, "base">>> = {
  korean: { base: { conceptIds: ["K22-THEME", "K22-FIG"], workIds: ["W-A"] } },
  math: { base: { conceptIds: ["M22-COORD", "M22-PROP"], workIds: [] } },
};

export default function RangePage() {
  const { range, setRange, ready } = useStore();
  const { dataset: ds, ready: dataReady } = useData();
  if (!ready || !dataReady) return null;

  const meta = subjectMeta(range.subject);
  const concepts = ds.concepts.filter((c) => c.subject === range.subject && c.curriculum === range.curriculum && c.schoolLevel === range.schoolLevel);
  const units = [...new Set(concepts.map((c) => c.unit))];
  // 작품/본문은 해당 과목 시험지에 등장한 것만 (국어·영어)
  const works = ds.works.filter((w) =>
    w.subject === range.subject ||
    ds.passages.some((p) => p.workId === w.id && idx(ds).papers.get(p.examPaperId)?.subject === range.subject),
  );
  const conflicts = rangeConflicts(range);
  const hasConflict = conflicts.conceptIds.length + conflicts.workIds.length > 0;

  const update = (patch: Partial<ExamRange>) => setRange({ ...range, ...patch });
  const updateSpec = (key: "base" | "additional" | "excluded", spec: RangeSpec) => update({ [key]: spec });
  const toggle = (key: "base" | "additional" | "excluded", field: "conceptIds" | "workIds", id: string) => {
    const spec = range[key];
    const list = spec[field].includes(id) ? spec[field].filter((x) => x !== id) : [...spec[field], id];
    updateSpec(key, { ...spec, [field]: list });
  };
  const opt = range.options;
  const setOpt = (patch: Partial<ExamRange["options"]>) => update({ options: { ...opt, ...patch } });
  const toggleArr = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const nameOf = (id: string) => idx(ds).concepts.get(id)?.name ?? idx(ds).works.get(id)?.title ?? id;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-black">시험 범위 설정</h1>
        <div className="flex gap-2">
          {SAMPLE_RANGES[range.subject] && (
            <button className="btn-ghost" onClick={() => update({ ...SAMPLE_RANGES[range.subject]!, additional: { conceptIds: [], workIds: [] }, excluded: { conceptIds: [], workIds: [] } })}>
              예시 범위 불러오기
            </button>
          )}
          <button className="btn-ghost" onClick={() => setRange(defaultRange(range.subject))}>초기화</button>
        </div>
      </div>

      {/* 5-1 기본 입력 정보 */}
      <section className="card space-y-4">
        <h2 className="font-bold">기본 정보</h2>
        <div className="flex flex-wrap gap-1.5">
          {SUBJECTS.map((s) => (
            <button key={s.id} onClick={() => s.id !== range.subject && setRange({ ...defaultRange(s.id), schoolId: range.schoolId, grade: range.grade, examDate: range.examDate, examType: range.examType })}
              className={`chip px-3 py-1.5 ${range.subject === s.id ? `${s.tone} text-white` : s.soft}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">학교</label>
            <select className="field" value={range.schoolId ?? ""} onChange={(e) => update({ schoolId: e.target.value || null })}>
              <option value="">선택 안 함</option>
              {ds.schools.map((s) => <option key={s.id} value={s.id}>{s.name}{sampleDataset.schools.some((x) => x.id === s.id) ? " (예시)" : ""}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">학교급</label>
              <select className="field" value={range.schoolLevel} onChange={(e) => update({ schoolLevel: e.target.value as "middle" | "high" })}>
                <option value="middle">중학교</option>
                <option value="high">고등학교</option>
              </select>
            </div>
            <div>
              <label className="label">학년</label>
              <select className="field" value={range.grade} onChange={(e) => {
                const grade = Number(e.target.value);
                // 학년을 바꾸면 올해 그 학년이 배우는 교육과정으로 맞춘다 (2022 개정: 2025년 1학년 → 2026년 1~2학년 → 2027년 전 학년)
                const cur = new Date().getFullYear() >= 2024 + grade ? "2022" : "2015";
                update(cur === range.curriculum ? { grade } : { grade, curriculum: cur, base: { conceptIds: [], workIds: range.base.workIds }, additional: { ...range.additional, conceptIds: [] }, excluded: { ...range.excluded, conceptIds: [] } });
              }}>
                {[1, 2, 3].map((g) => <option key={g} value={g}>{g}학년</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">시험 종류</label>
              <select className="field" value={range.examType} onChange={(e) => update({ examType: e.target.value as ExamRange["examType"] })}>
                {EXAM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">시험 예정일</label>
              <input type="date" className="field" value={range.examDate ?? ""} onChange={(e) => update({ examDate: e.target.value || undefined })} />
            </div>
          </div>
          <div>
            <label className="label">적용 교육과정</label>
            <select className="field" value={range.curriculum} onChange={(e) => update({ curriculum: e.target.value as ExamRange["curriculum"], base: { conceptIds: [], workIds: range.base.workIds }, additional: { ...range.additional, conceptIds: [] }, excluded: { ...range.excluded, conceptIds: [] } })}>
              <option value="2022">2022 개정 (기본)</option>
              <option value="2015">2015 개정 (2026년 고3 등 아직 2015 개정을 배우는 학년)</option>
            </select>
            <p className="mt-1 text-[11px] text-slate-500">학년을 고르면 올해 그 학년이 배우는 교육과정으로 자동으로 바뀝니다.</p>
          </div>
          <div>
            <label className="label">교과서 출판사</label>
            <input className="field" value={range.textbook?.publisher ?? ""} onChange={(e) => update({ textbook: { leadAuthor: "", ...range.textbook, publisher: e.target.value } })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">대표 저자</label>
              <input className="field" value={range.textbook?.leadAuthor ?? ""} onChange={(e) => update({ textbook: { publisher: "", ...range.textbook, leadAuthor: e.target.value } })} />
            </div>
            <div>
              <label className="label">판본</label>
              <input className="field" value={range.textbook?.edition ?? ""} onChange={(e) => update({ textbook: { publisher: "", leadAuthor: "", ...range.textbook, edition: e.target.value } })} />
            </div>
          </div>
        </div>
      </section>

      <SampleNotice />

      {/* 5-2, 5-3, 5-4 */}
      {(["base", "additional", "excluded"] as const).map((key) => (
        <section key={key} className={`card space-y-3 ${key === "excluded" ? "border-red-200" : ""}`}>
          <div>
            <h2 className="font-bold">{key === "base" ? "기본 시험 범위" : key === "additional" ? "추가 시험 범위" : "제외 시험 범위"}</h2>
            <p className="text-xs text-slate-500">
              {key === "base" && "교과서 단원·세부 개념·작품/본문을 선택합니다."}
              {key === "additional" && "선생님이 교과서 외에 추가로 지정한 개념·작품입니다. 추가 자료는 검색 기준으로만 쓰이며 기출문제로 표시되지 않습니다."}
              {key === "excluded" && "시험에 나오지 않는 부분입니다. 제외 범위가 기본·추가 범위보다 우선합니다."}
            </p>
          </div>
          {units.map((u) => (
            <div key={u}>
              <p className="mb-1 text-xs font-semibold text-slate-500">{u}</p>
              <div className="flex flex-wrap gap-1.5">
                {concepts.filter((c) => c.unit === u).map((c) => {
                  const on = range[key].conceptIds.includes(c.id);
                  return (
                    <button key={c.id} onClick={() => toggle(key, "conceptIds", c.id)}
                      className={`chip border px-3 py-1 ${on ? (key === "excluded" ? "border-red-600 bg-red-600 text-white" : `border-transparent ${meta.tone} text-white`) : "border-slate-300 bg-white text-slate-700"}`}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {works.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-500">작품 / 본문</p>
              <div className="flex flex-wrap gap-1.5">
                {works.map((w) => {
                  const on = range[key].workIds.includes(w.id);
                  return (
                    <button key={w.id} onClick={() => toggle(key, "workIds", w.id)}
                      className={`chip border px-3 py-1 ${on ? (key === "excluded" ? "border-red-600 bg-red-600 text-white" : `border-transparent ${meta.tone} text-white`) : "border-slate-300 bg-white text-slate-700"}`}>
                      {w.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {concepts.length === 0 && <p className="text-sm text-slate-500">이 과목·학교급의 개념이 없습니다. <Link href="/curriculum" className="underline">교육과정 관리</Link>에서 공식 자료를 바탕으로 입력해 주세요.</p>}
          <div>
            <label className="label">직접 입력 (메모)</label>
            <textarea className="field" rows={2} value={range[key].freeText ?? ""} placeholder={key === "base" ? "예: 교과서 p.12~45, 2단원 전체" : ""}
              onChange={(e) => updateSpec(key, { ...range[key], freeText: e.target.value })} />
            {key !== "excluded" && (
              <p className="mt-1 text-xs text-slate-500">메모는 기록용입니다. 자동 매칭에는 위에서 고른 개념·작품이 쓰입니다.</p>
            )}
          </div>
          {key === "base" && <PageRangePicker />}
          {key === "additional" && <RangeExtractor />}
        </section>
      ))}

      {hasConflict && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-bold">포함 범위와 제외 범위가 겹칩니다. 확인해 주세요.</p>
          <p className="mt-1">{[...conflicts.conceptIds, ...conflicts.workIds].map(nameOf).join(", ")} — 현재는 제외 범위가 우선 적용됩니다.</p>
        </div>
      )}

      {range.subject === "korean" && <GrammarRangePicker ds={ds} range={range} onChange={setRange} />}

      {/* 5-6, 5-7 */}
      <section className="card space-y-4">
        <h2 className="font-bold">검색 조건</h2>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <Check label="2022 개정 기출문제 우선 검색" checked disabled />
          <Check label="2015 개정 호환 문항 포함" checked={opt.include2015} onChange={(v) => setOpt({ include2015: v })} />
          <Check label="동일 학교 기출문제만" checked={opt.sameSchoolOnly} onChange={(v) => setOpt({ sameSchoolOnly: v, includeOtherSchools: v ? false : opt.includeOtherSchools })} />
          <Check label="다른 학교 기출문제 포함" checked={opt.includeOtherSchools} onChange={(v) => setOpt({ includeOtherSchools: v, sameSchoolOnly: v ? false : opt.sameSchoolOnly })} />
          <Check label="동일 개념을 활용한 외부 지문 문제 포함" checked={opt.allowExternalPassages} onChange={(v) => setOpt({ allowExternalPassages: v })} />
          <Check label="외부 기출 포함 (전국연합학력평가·모의평가·수능 등)" checked={!!opt.includeNational} onChange={(v) => setOpt({ includeNational: v })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="label">검색 연도 (부터)</label>
            <input type="number" className="field" value={opt.yearFrom ?? ""} placeholder="전체" onChange={(e) => setOpt({ yearFrom: e.target.value ? Number(e.target.value) : undefined })} />
          </div>
          <div>
            <label className="label">검색 연도 (까지)</label>
            <input type="number" className="field" value={opt.yearTo ?? ""} placeholder="전체" onChange={(e) => setOpt({ yearTo: e.target.value ? Number(e.target.value) : undefined })} />
          </div>
          <div>
            <label className="label">문항 형식</label>
            <div className="flex gap-1.5">
              {([["multiple_choice", "객관식"], ["written", "서술형"]] as [QuestionFormat, string][]).map(([v, l]) => (
                <button key={v} onClick={() => setOpt({ formats: toggleArr(opt.formats, v) })} className={`chip border px-3 py-1 ${opt.formats.includes(v) ? "bg-slate-900 text-white" : "bg-white"}`}>{l}</button>
              ))}
            </div>
            <p className="mt-0.5 text-[10px] text-slate-500">선택 안 하면 전체</p>
          </div>
          <div>
            <label className="label">난이도 (AI 추정)</label>
            <div className="flex gap-1.5">
              {([["low", "하"], ["mid", "중"], ["high", "상"]] as [Difficulty, string][]).map(([v, l]) => (
                <button key={v} onClick={() => setOpt({ difficulties: toggleArr(opt.difficulties, v) })} className={`chip border px-3 py-1 ${opt.difficulties.includes(v) ? "bg-slate-900 text-white" : "bg-white"}`}>{l}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">원하는 문항 수</label>
            <input type="number" min={1} className="field" value={opt.desiredCount ?? ""} placeholder="제한 없음" onChange={(e) => setOpt({ desiredCount: e.target.value ? Number(e.target.value) : undefined })} />
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <Link href="/search" className="btn-primary">이 범위로 기출문제 검색 →</Link>
      </div>
    </div>
  );
}

function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 ${disabled ? "text-slate-400" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
      {label}
    </label>
  );
}
