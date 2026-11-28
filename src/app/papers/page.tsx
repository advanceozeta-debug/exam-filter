"use client";

import Link from "next/link";
import { useState } from "react";
import { useData } from "@/lib/userdata";
import { SUBJECTS, EXAM_TYPES, subjectMeta, examTypeLabel } from "@/lib/labels";
import { hashFile, registerAndAnalyze, suggestCurriculum } from "@/lib/analysis/pipeline";
import type { Curriculum, ExamPaper, ExamType, Subject } from "@/lib/types";

const ACCEPT_EXT = /\.(pdf|jpe?g|png)$/i;
const MAX_MB = 30;

export default function PapersPage() {
  const { ready } = useData();
  // 현재 연도는 브라우저에서만 계산한다 (사전 렌더링 시점 고정 방지)
  return ready ? <Papers /> : null;
}

function Papers() {
  const { user, update, deletePaper } = useData();
  const thisYear = new Date().getFullYear();
  const [form, setForm] = useState({
    schoolName: "", schoolLevel: "middle" as "middle" | "high", grade: "1", subject: "korean" as Subject, subSubject: "",
    year: String(thisYear), semester: "1", examType: "midterm_1" as ExamType, curriculum: "auto" as Curriculum | "auto" | "unknown",
    source: "", permission: "private_owner" as ExamPaper["permission"], rights: false,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [answer, setAnswer] = useState<File | null>(null);
  const [log, setLog] = useState<{ tone: "ok" | "warn" | "err" | "info"; text: string }[]>([]);
  const [progress, setProgress] = useState<{ msg: string; ratio: number; file: string } | null>(null);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const year = form.year ? Number(form.year) : null;
  const grade = form.grade ? Number(form.grade) : null;
  const suggested = suggestCurriculum(year, grade);

  const pickFiles = (list: FileList | null) => {
    const ok: File[] = [];
    const errs: typeof log = [];
    for (const f of Array.from(list ?? [])) {
      if (!ACCEPT_EXT.test(f.name)) errs.push({ tone: "err", text: `${f.name}: PDF, JPG, JPEG, PNG만 업로드할 수 있습니다.` });
      else if (f.size > MAX_MB * 1024 * 1024) errs.push({ tone: "err", text: `${f.name}: ${MAX_MB}MB를 넘습니다.` });
      else ok.push(f);
    }
    setFiles(ok);
    setLog(errs);
  };

  const submit = async () => {
    const out: typeof log = [];
    const known = new Map(user.papers.map((p) => [p.fileHash, p]));
    for (const f of files) {
      try {
        const hash = await hashFile(f);
        const dup = known.get(hash);
        if (dup) {
          out.push({ tone: "warn", text: `${f.name}: 이미 등록·분석된 시험지와 같은 파일입니다 (${dup.fileName}). 다시 분석하지 않고 기존 결과를 사용합니다.` });
          continue;
        }
        const curriculum = form.curriculum === "auto" ? suggested : form.curriculum === "unknown" ? null : form.curriculum;
        const apply = await registerAndAnalyze(
          f, answer,
          {
            schoolName: form.schoolName, schoolLevel: form.schoolLevel, grade, subject: form.subject, subSubject: form.subSubject || undefined,
            year, semester: form.semester ? (Number(form.semester) as 1 | 2) : null, examType: form.examType, curriculum,
            source: form.source, permission: form.permission,
          },
          user,
          (msg, ratio) => setProgress({ msg, ratio, file: f.name }),
        );
        update(apply);
        known.set(hash, { fileName: f.name } as ExamPaper);
        out.push({ tone: "ok", text: `${f.name}: 분석을 마쳤습니다. 검토 화면에서 결과를 확인해 주세요.` });
      } catch (e) {
        out.push({ tone: "err", text: `${f.name}: 분석 중 오류가 발생했습니다 (${e instanceof Error ? e.message : String(e)}). 다시 시도하거나 다른 파일로 올려 주세요.` });
      }
      setLog([...out]);
    }
    setProgress(null);
    setLog(out);
    setFiles([]);
  };

  const busy = !!progress;
  const canSubmit = files.length > 0 && form.rights && !busy;
  const myPapers = [...user.papers].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">기출문제 등록</h1>

      <div className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">학교명</label>
          <input className="field" value={form.schoolName} onChange={(e) => set("schoolName", e.target.value)} placeholder="모르면 비워 두세요" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">학교급</label>
            <select className="field" value={form.schoolLevel} onChange={(e) => set("schoolLevel", e.target.value as "middle" | "high")}>
              <option value="middle">중학교</option>
              <option value="high">고등학교</option>
            </select>
          </div>
          <div>
            <label className="label">학년</label>
            <select className="field" value={form.grade} onChange={(e) => set("grade", e.target.value)}>
              {["1", "2", "3"].map((g) => <option key={g} value={g}>{g}학년</option>)}
              <option value="">모름</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label">과목</label>
          <div className="flex flex-wrap gap-1.5">
            {SUBJECTS.map((s) => (
              <button key={s.id} onClick={() => set("subject", s.id)} className={`chip px-3 py-1.5 ${form.subject === s.id ? `${s.tone} text-white` : s.soft}`}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label">세부 교과목 (선택)</label>
          <input className="field" value={form.subSubject} onChange={(e) => set("subSubject", e.target.value)} placeholder="예: 공통수학1, 통합과학1" />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <div>
            <label className="label">출제 연도</label>
            <select className="field" value={form.year} onChange={(e) => set("year", e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => String(thisYear - i)).map((y) => <option key={y}>{y}</option>)}
              <option value="">모름</option>
            </select>
          </div>
          <div>
            <label className="label">학기</label>
            <select className="field" value={form.semester} onChange={(e) => set("semester", e.target.value)}>
              <option value="1">1학기</option>
              <option value="2">2학기</option>
              <option value="">모름</option>
            </select>
          </div>
          <div>
            <label className="label">시험 종류</label>
            <select className="field" value={form.examType} onChange={(e) => set("examType", e.target.value as ExamType)}>
              {EXAM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label">적용 교육과정</label>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {([["auto", `연도·학년으로 추정${suggested ? ` (${suggested} 개정)` : ""}`], ["2022", "2022 개정"], ["2015", "2015 개정"], ["unknown", "모름"]] as const).map(([c, l]) => (
              <label key={c} className="flex items-center gap-1.5">
                <input type="radio" checked={form.curriculum === c} onChange={() => set("curriculum", c)} />
                {l}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">2022 개정은 2025년 1학년, 2026년 1~2학년, 2027년 전 학년에 적용됩니다. 학교 편성에 따라 다를 수 있으니 알면 직접 골라 주세요.</p>
        </div>
        <div>
          <label className="label">시험지 파일 (여러 개 가능 · PDF/JPG/PNG · {MAX_MB}MB 이하)</label>
          <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="field" onChange={(e) => pickFiles(e.target.files)} disabled={busy} />
          {files.length > 0 && <p className="mt-1 text-xs text-slate-500">{files.length}개 선택됨 — 같은 학교·연도·시험 정보로 등록됩니다.</p>}
        </div>
        <div>
          <label className="label">정답표 (선택)</label>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="field" onChange={(e) => setAnswer(e.target.files?.[0] ?? null)} disabled={busy} />
          <p className="mt-1 text-xs text-slate-500">정답표에서 읽은 답만 연결합니다. AI가 정답을 만들지 않습니다.</p>
        </div>
        <div>
          <label className="label">원본 출처 (선택)</label>
          <input className="field" value={form.source} onChange={(e) => set("source", e.target.value)} placeholder="예: 본인 보유 시험지, ○○ 선생님 제공" />
        </div>
        <div>
          <label className="label">이용 권한</label>
          <select className="field" value={form.permission} onChange={(e) => set("permission", e.target.value as ExamPaper["permission"])}>
            <option value="private_owner">본인 보유 (나만 사용)</option>
            <option value="school_provided">학교·교사 제공</option>
            <option value="public_allowed">이용이 허용된 공개 자료</option>
            <option value="licensed">이용 권한 확보 자료</option>
          </select>
        </div>
        <label className="sm:col-span-2 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={form.rights} onChange={(e) => set("rights", e.target.checked)} />
          <span>이 시험지를 이용할 권한이 있습니다. 파일은 서버로 보내지 않고 <b>이 브라우저 안에만</b> 저장·분석됩니다. 이름·학번 칸은 자동으로 찾아 문제집 출력 시 가립니다.</span>
        </label>
        <div className="sm:col-span-2 flex items-center justify-end gap-3">
          {progress && (
            <div className="flex-1">
              <p className="text-xs text-slate-600">{progress.file} · {progress.msg}</p>
              <div className="mt-1 h-2 rounded-full bg-slate-200">
                <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
              </div>
            </div>
          )}
          <button className="btn-primary" disabled={!canSubmit} onClick={submit}>{busy ? "분석 중…" : "등록하고 분석하기"}</button>
        </div>
      </div>

      {log.length > 0 && (
        <ul className="space-y-1 text-sm">
          {log.map((m, i) => (
            <li key={i} className={m.tone === "ok" ? "text-emerald-700" : m.tone === "warn" ? "text-amber-700" : m.tone === "err" ? "text-red-700" : "text-slate-600"}>{m.text}</li>
          ))}
        </ul>
      )}

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        분석 방식: PDF 텍스트 또는 OCR로 글자와 위치를 읽고, 문항 번호·[1~3] 지시문·&lt;보기&gt;·&lsquo;윗글&rsquo; 같은 표현으로 구조를 나눕니다(규칙 기반).
        이미지 분석 AI는 아직 연결되어 있지 않습니다. 자동 분석 결과는 모두 <b>검토 필요</b> 상태로 저장되며, 검토 화면에서 확인·수정한 뒤 검색에 쓰입니다.
      </div>

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-600">내가 등록한 시험지 ({myPapers.length})</h2>
        {myPapers.length === 0 ? (
          <p className="text-sm text-slate-500">아직 등록한 시험지가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {myPapers.map((p) => {
              const qs = user.questions.filter((q) => q.examPaperId === p.id);
              const reviewed = qs.filter((q) => q.analysisStatus === "verified").length;
              const school = user.schools.find((s) => s.id === p.schoolId);
              return (
                <li key={p.id} className="card flex flex-wrap items-center gap-3 p-4">
                  <span className={`chip ${subjectMeta(p.subject).soft}`}>{subjectMeta(p.subject).label}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{p.fileName}</p>
                    <p className="text-xs text-slate-500">
                      {school?.name ?? "학교 미확인"} · {p.grade ? `${school?.schoolLevel === "high" ? "고" : "중"}${p.grade}` : "학년 미확인"} · {p.year ?? "연도 미확인"} · {examTypeLabel(p.examType)} ·{" "}
                      {p.curriculum ? `${p.curriculum} 개정` : "교육과정 미확인"} · {p.pageCount}쪽 · 문항 {qs.length}개 (검토 완료 {reviewed}) · {p.hasAnswerSheet ? "정답표 있음" : "정답 미확인"}
                    </p>
                  </div>
                  <span className={`chip ${reviewed === qs.length && qs.length ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                    {reviewed === qs.length && qs.length ? "검토 완료" : "검토 필요"}
                  </span>
                  <Link className="btn-ghost px-3 py-1 text-xs" href={`/review?paper=${p.id}`}>분석 결과 검토</Link>
                  <button className="text-xs text-red-600 hover:underline" onClick={() => confirm("이 시험지와 분석 결과, 저장된 원본 파일을 삭제할까요?") && deletePaper(p.id)}>삭제</button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
