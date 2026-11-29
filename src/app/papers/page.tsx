"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useData, type UserData } from "@/lib/userdata";
import { SUBJECTS, EXAM_TYPES, subjectMeta, examTypeLabel, sourceName } from "@/lib/labels";
import { hashFile, registerAndAnalyze, suggestCurriculum } from "@/lib/analysis/pipeline";
import { readBundle, importBundle } from "@/lib/bundle";
import { LockedImport } from "@/components/LockedImport";
import { ACCEPT_EXT, MAX_FILES, MAX_FILE_MB, guessMeta, isAnswerFile, pairAnswers } from "@/lib/bulk";
import type { Curriculum, ExamPaper, ExamType, SchoolLevel, Subject } from "@/lib/types";

export default function PapersPage() {
  const { ready } = useData();
  // 현재 연도는 브라우저에서만 계산한다 (사전 렌더링 시점 고정 방지)
  return ready ? <Papers /> : null;
}

interface RowMeta {
  schoolName: string;
  schoolLevel: SchoolLevel;
  grade: string;
  subject: Subject;
  year: string;
  semester: string;
  examType: ExamType;
  curriculum: Curriculum | "auto" | "unknown";
}

interface Row {
  id: string;
  file: File;
  answer: string; // 짝지은 정답표 파일 이름 ("" = 없음)
  meta: RowMeta;
  guessed: (keyof RowMeta)[];
  status: "ready" | "running" | "done" | "dup" | "error";
  msg: string;
  ratio: number;
}

const mb = (n: number) => (n / 1024 / 1024).toFixed(n > 10 * 1024 * 1024 ? 0 : 1);

function Papers() {
  const { user, update, deletePaper } = useData();
  const thisYear = new Date().getFullYear();
  const [defaults, setDefaults] = useState<RowMeta>({
    schoolName: "", schoolLevel: "middle", grade: "1", subject: "korean", year: String(thisYear), semester: "1", examType: "midterm_1", curriculum: "auto",
  });
  const [common, setCommon] = useState({ source: "", permission: "private_owner" as ExamPaper["permission"], rights: false, ocrMode: "auto" as "auto" | "always" });
  const [rows, setRows] = useState<Row[]>([]);
  const [answers, setAnswers] = useState<File[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [drag, setDrag] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const userRef = useRef<UserData>(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const dirInput = useRef<HTMLInputElement>(null);

  const refreshStorage = () => navigator.storage?.estimate?.().then((e) => setStorage({ usage: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => undefined);
  useEffect(() => {
    refreshStorage();
    dirInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  const addFiles = (list: FileList | File[] | null) => {
    const all = Array.from(list ?? []);
    const warn: string[] = [];
    const exams: File[] = [];
    const ans: File[] = [];
    for (const f of all) {
      if (!ACCEPT_EXT.test(f.name)) {
        if (!f.name.startsWith(".")) warn.push(`${f.name}: PDF, JPG, JPEG, PNG만 올릴 수 있어 건너뜁니다.`);
        continue;
      }
      if (f.size > MAX_FILE_MB * 1024 * 1024) {
        warn.push(`${f.name}: 파일 하나가 ${MAX_FILE_MB}MB를 넘어 건너뜁니다 (${mb(f.size)}MB).`);
        continue;
      }
      (isAnswerFile(f.name) ? ans : exams).push(f);
    }
    const room = MAX_FILES - rows.length;
    if (exams.length > room) warn.push(`한 번에 ${MAX_FILES}개까지 올릴 수 있어 ${exams.length - room}개는 건너뜁니다.`);
    const newAnswers = [...answers, ...ans.filter((a) => !answers.some((x) => x.name === a.name))];
    const newRows: Row[] = exams.slice(0, Math.max(0, room)).filter((f) => !rows.some((r) => r.file.name === f.name && r.file.size === f.size)).map((f) => {
      const g = guessMeta(f.name);
      const meta: RowMeta = {
        ...defaults,
        ...(g.schoolName ? { schoolName: g.schoolName } : {}),
        ...(g.schoolLevel ? { schoolLevel: g.schoolLevel } : {}),
        ...(g.grade ? { grade: String(g.grade) } : {}),
        ...(g.subject ? { subject: g.subject } : {}),
        ...(g.year ? { year: String(g.year) } : {}),
        ...(g.semester ? { semester: String(g.semester) } : {}),
        ...(g.examType ? { examType: g.examType } : {}),
      };
      const guessed = (Object.keys(g) as (keyof typeof g)[]).map((k) => (k === "semester" ? "semester" : k)) as (keyof RowMeta)[];
      return { id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 6)}`, file: f, answer: "", meta, guessed, status: "ready", msg: "", ratio: 0 };
    });
    // 정답표 짝짓기
    const allRows = [...rows, ...newRows];
    const pairs = pairAnswers([...allRows.map((r) => r.file.name), ...newAnswers.map((a) => a.name)]);
    setRows(allRows.map((r) => (r.answer ? r : { ...r, answer: pairs.get(r.file.name) ?? "" })));
    setAnswers(newAnswers);
    setWarnings(warn);
  };

  const patchRow = (id: string, f: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...f } : r)));
  const patchMeta = (id: string, f: Partial<RowMeta>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, meta: { ...r.meta, ...f }, guessed: r.guessed.filter((k) => !(k in f)) } : r)));
  const applyDefaultsToAll = () => setRows((rs) => rs.map((r) => (r.status === "ready" ? { ...r, meta: { ...defaults }, guessed: [] } : r)));

  const start = async () => {
    setRunning(true);
    try {
      await navigator.storage?.persist?.();
    } catch {
      /* 영구 저장 요청 실패는 무시 */
    }
    const known = new Map(userRef.current.papers.map((p) => [p.fileHash, p.fileName]));
    for (const r of rows) {
      if (r.status !== "ready" && r.status !== "error") continue;
      patchRow(r.id, { status: "running", msg: "파일 확인 중", ratio: 0 });
      try {
        const hash = await hashFile(r.file);
        const dup = known.get(hash);
        if (dup) {
          patchRow(r.id, { status: "dup", msg: `이미 등록된 시험지와 같은 파일 (${dup}) — 기존 분석 결과 사용`, ratio: 1 });
          continue;
        }
        const m = r.meta;
        const year = m.year ? Number(m.year) : null;
        const grade = m.grade ? Number(m.grade) : null;
        const curriculum = m.curriculum === "auto" ? suggestCurriculum(year, grade) : m.curriculum === "unknown" ? null : m.curriculum;
        const answerFile = answers.find((a) => a.name === r.answer) ?? null;
        const apply = await registerAndAnalyze(
          r.file, answerFile,
          {
            schoolName: m.schoolName, schoolLevel: m.schoolLevel, grade, subject: m.subject, year,
            semester: m.semester ? (Number(m.semester) as 1 | 2) : null, examType: m.examType, curriculum, source: common.source, permission: common.permission,
          },
          userRef.current,
          (msg, ratio) => patchRow(r.id, { msg, ratio }),
          { ocrMode: common.ocrMode },
        );
        update(apply);
        known.set(hash, r.file.name);
        patchRow(r.id, { status: "done", msg: "분석 완료 — 검토가 필요합니다", ratio: 1 });
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        const quota = /quota|storage|space/i.test(text);
        patchRow(r.id, { status: "error", msg: quota ? "브라우저 저장 공간이 부족합니다. 다 쓴 시험지를 지우거나 다른 브라우저를 써 주세요." : `오류: ${text}`, ratio: 0 });
      }
      refreshStorage();
    }
    setRunning(false);
    refreshStorage();
  };

  const [bundleMsg, setBundleMsg] = useState<string | null>(null);
  const loadBundles = async (list: FileList | null) => {
    for (const f of Array.from(list ?? [])) {
      try {
        setBundleMsg(`${f.name} 읽는 중…`);
        const b = await readBundle(f);
        const apply = await importBundle(b, (n, t) => setBundleMsg(`${b.title ?? f.name}: 페이지 이미지 저장 ${n}/${t}`));
        update(apply);
        setBundleMsg(`${b.title ?? f.name}: 시험지 ${b.data.papers?.length ?? 0}개, 문항 ${b.data.questions?.length ?? 0}개를 불러왔습니다. 분석 결과 검토에서 확인해 주세요.`);
      } catch (e) {
        setBundleMsg(`${f.name}: 불러오지 못했습니다 (${e instanceof Error ? e.message : String(e)})`);
        return;
      }
    }
    refreshStorage();
  };

  const pending = rows.filter((r) => r.status === "ready" || r.status === "error").length;
  const finished = rows.filter((r) => r.status === "done" || r.status === "dup").length;
  const totalBytes = rows.reduce((n, r) => n + r.file.size, 0);
  const myPapers = [...user.papers].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const usedAnswers = new Set(rows.map((r) => r.answer).filter(Boolean));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-black">기출문제 등록</h1>
        {storage && storage.quota > 0 && (
          <p className="text-xs text-slate-500">
            브라우저 저장 공간: {mb(storage.usage)}MB 사용 / 약 {(storage.quota / 1024 / 1024 / 1024).toFixed(1)}GB 사용 가능
          </p>
        )}
      </div>

      <LockedImport onDone={refreshStorage} />

      {/* 기본 정보 */}
      <section className="card space-y-3">
        <div>
          <h2 className="font-bold">기본 정보</h2>
          <p className="text-xs text-slate-500">새로 넣는 파일에 먼저 채워지는 값입니다. 파일 이름에 학교·연도·학기·중간/기말·학년·과목이 있으면 그 값으로 자동으로 채우고(<span className="rounded bg-sky-100 px-1">파란 칸</span>), 아래 표에서 파일마다 고칠 수 있습니다.</p>
        </div>
        <MetaFields meta={defaults} onChange={(f) => setDefaults({ ...defaults, ...f })} thisYear={thisYear} />
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">글자 읽기 방식</label>
            <select className="field" value={common.ocrMode} onChange={(e) => setCommon({ ...common, ocrMode: e.target.value as "auto" | "always" })}>
              <option value="auto">자동 (권장) — PDF 글자 정보가 정상이면 그대로, 깨졌거나 스캔본이면 OCR</option>
              <option value="always">모든 쪽 정밀 OCR — 느리지만 PDF 글자 정보를 믿기 어려울 때</option>
            </select>
          </div>
          <div>
            <label className="label">원본 출처 (모든 파일)</label>
            <input className="field" value={common.source} onChange={(e) => setCommon({ ...common, source: e.target.value })} placeholder="예: 본인 보유 시험지, ○○ 선생님 제공" />
          </div>
          <div>
            <label className="label">이용 권한 (모든 파일)</label>
            <select className="field" value={common.permission} onChange={(e) => setCommon({ ...common, permission: e.target.value as ExamPaper["permission"] })}>
              <option value="private_owner">본인 보유 (나만 사용)</option>
              <option value="school_provided">학교·교사 제공</option>
              <option value="public_allowed">이용이 허용된 공개 자료</option>
              <option value="licensed">이용 권한 확보 자료</option>
            </select>
          </div>
        </div>
      </section>

      {/* 한꺼번에 올리기 */}
      <section
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
        className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${drag ? "border-emerald-500 bg-emerald-50" : "border-slate-300 bg-white"}`}
      >
        <p className="text-3xl">📂</p>
        <p className="font-bold">시험지·정답표 파일을 여기로 한꺼번에 끌어다 놓으세요</p>
        <p className="text-xs text-slate-500">
          PDF · JPG · PNG · 파일당 최대 {MAX_FILE_MB}MB · 한 번에 최대 {MAX_FILES}개 · 이름에 &lsquo;정답&rsquo;·&lsquo;답지&rsquo;가 들어간 파일은 정답표로 보고 같은 이름의 시험지와 짝지어 줍니다
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <label className="btn-primary cursor-pointer">
            파일 여러 개 선택
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={running} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </label>
          <label className="btn-ghost cursor-pointer">
            폴더 통째로 선택
            <input ref={dirInput} type="file" multiple className="hidden" disabled={running} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
      </section>

      {warnings.length > 0 && (
        <ul className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{warnings.map((w, i) => <li key={i}>• {w}</li>)}</ul>
      )}

      {rows.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-600">
              올릴 시험지 {rows.length}개 ({mb(totalBytes)}MB){answers.length ? ` · 정답표 ${answers.length}개` : ""}
            </h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <button className="btn-ghost px-3 py-1 text-xs" disabled={running} onClick={applyDefaultsToAll}>기본 정보를 대기 파일 모두에 적용</button>
              <button className="btn-ghost px-3 py-1 text-xs" disabled={running} onClick={() => { setRows(rows.filter((r) => r.status === "ready" || r.status === "error" || r.status === "running")); }}>완료된 줄 지우기</button>
              <button className="btn-ghost px-3 py-1 text-xs" disabled={running} onClick={() => { setRows([]); setAnswers([]); }}>목록 비우기</button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  {["파일", "학교", "학교급", "학년", "과목", "연도", "학기", "시험", "교육과정", "정답표", "상태", ""].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const lock = r.status !== "ready" && r.status !== "error";
                  const g = (k: keyof RowMeta) => (r.guessed.includes(k) ? "bg-sky-50 border-sky-300" : "");
                  return (
                    <tr key={r.id} className="border-t border-slate-100 align-top">
                      <td className="max-w-[180px] px-2 py-2">
                        <p className="truncate font-semibold" title={r.file.name}>{r.file.name}</p>
                        <p className="text-slate-400">{mb(r.file.size)}MB</p>
                      </td>
                      <td className="px-1 py-1"><input className={`field w-28 px-2 py-1 text-xs ${g("schoolName")}`} disabled={lock} value={r.meta.schoolName} placeholder="모름" onChange={(e) => patchMeta(r.id, { schoolName: e.target.value })} /></td>
                      <td className="px-1 py-1">
                        <select className={`field w-16 px-1 py-1 text-xs ${g("schoolLevel")}`} disabled={lock} value={r.meta.schoolLevel} onChange={(e) => patchMeta(r.id, { schoolLevel: e.target.value as SchoolLevel })}>
                          <option value="middle">중</option><option value="high">고</option>
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <select className={`field w-16 px-1 py-1 text-xs ${g("grade")}`} disabled={lock} value={r.meta.grade} onChange={(e) => patchMeta(r.id, { grade: e.target.value })}>
                          {["1", "2", "3"].map((x) => <option key={x}>{x}</option>)}<option value="">모름</option>
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <select className={`field w-20 px-1 py-1 text-xs ${g("subject")}`} disabled={lock} value={r.meta.subject} onChange={(e) => patchMeta(r.id, { subject: e.target.value as Subject })}>
                          {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                      </td>
                      <td className="px-1 py-1"><input className={`field w-20 px-2 py-1 text-xs ${g("year")}`} disabled={lock} value={r.meta.year} placeholder="모름" onChange={(e) => patchMeta(r.id, { year: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></td>
                      <td className="px-1 py-1">
                        <select className={`field w-16 px-1 py-1 text-xs ${g("semester")}`} disabled={lock} value={r.meta.semester} onChange={(e) => patchMeta(r.id, { semester: e.target.value })}>
                          <option value="1">1</option><option value="2">2</option><option value="">모름</option>
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <select className={`field w-28 px-1 py-1 text-xs ${g("examType")}`} disabled={lock} value={r.meta.examType} onChange={(e) => patchMeta(r.id, { examType: e.target.value as ExamType })}>
                          {EXAM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <select className="field w-24 px-1 py-1 text-xs" disabled={lock} value={r.meta.curriculum} onChange={(e) => patchMeta(r.id, { curriculum: e.target.value as RowMeta["curriculum"] })}>
                          <option value="auto">추정 ({suggestCurriculum(Number(r.meta.year) || null, Number(r.meta.grade) || null) ?? "?"})</option>
                          <option value="2022">2022</option><option value="2015">2015</option><option value="unknown">모름</option>
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <select className="field w-36 px-1 py-1 text-xs" disabled={lock} value={r.answer} onChange={(e) => patchRow(r.id, { answer: e.target.value })}>
                          <option value="">없음 (정답 미확인)</option>
                          {answers.map((a) => <option key={a.name} value={a.name} disabled={usedAnswers.has(a.name) && r.answer !== a.name}>{a.name}</option>)}
                        </select>
                      </td>
                      <td className="w-44 px-2 py-2">
                        <p className={r.status === "done" ? "text-emerald-700" : r.status === "dup" ? "text-amber-700" : r.status === "error" ? "text-red-700" : "text-slate-600"}>
                          {r.status === "ready" ? "대기" : r.msg}
                        </p>
                        {r.status === "running" && (
                          <div className="mt-1 h-1.5 rounded-full bg-slate-200"><div className="h-1.5 rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.round(r.ratio * 100)}%` }} /></div>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        {!lock && <button className="text-red-600" onClick={() => setRows(rows.filter((x) => x.id !== r.id))} aria-label="빼기">✕</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {answers.filter((a) => !usedAnswers.has(a.name)).length > 0 && (
            <p className="text-xs text-amber-800">짝을 찾지 못한 정답표: {answers.filter((a) => !usedAnswers.has(a.name)).map((a) => a.name).join(", ")} — 위 표의 &lsquo;정답표&rsquo; 칸에서 직접 골라 주세요.</p>
          )}

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={common.rights} onChange={(e) => setCommon({ ...common, rights: e.target.checked })} />
            <span>이 시험지들을 이용할 권한이 있습니다. 파일은 서버로 보내지 않고 <b>이 브라우저 안에만</b> 저장·분석됩니다. 이름·학번 칸은 자동으로 찾아 문제집 출력 시 가립니다.</span>
          </label>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {running && <span className="text-xs text-slate-600">진행 {finished}/{rows.length} — 창을 닫지 말고 기다려 주세요. 파일은 하나씩 차례로 분석합니다.</span>}
            {!running && finished > 0 && pending === 0 && <span className="text-xs text-emerald-700">모두 끝났습니다. 아래 목록에서 &lsquo;분석 결과 검토&rsquo;를 눌러 확인해 주세요.</span>}
            <button className="btn-primary" disabled={!common.rights || running || pending === 0} onClick={start}>
              {running ? "분석 중…" : `${pending}개 모두 등록하고 분석하기`}
            </button>
          </div>
        </section>
      )}

      <section className="card flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <p className="font-bold">분석 묶음 파일 불러오기</p>
          <p className="text-xs text-slate-500">미리 분석해 둔 시험지 묶음(.json)을 한 번에 넣습니다. 페이지 이미지·문항·지문·보기·정답이 함께 들어 있고, 이 브라우저에만 저장됩니다.</p>
          {bundleMsg && <p className="mt-1 text-xs text-emerald-700">{bundleMsg}</p>}
        </div>
        <label className="btn-ghost cursor-pointer">
          묶음 파일 선택 (여러 개 가능)
          <input type="file" multiple accept=".json,application/json" className="hidden" onChange={(e) => { loadBundles(e.target.files); e.target.value = ""; }} />
        </label>
      </section>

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
                      {sourceName(school?.name, p)} · {p.grade ? `${school?.schoolLevel === "middle" ? "중" : "고"}${p.grade}` : "학년 미확인"} · {p.year ?? "연도 미확인"} · {examTypeLabel(p.examType)} ·{" "}
                      {p.curriculum ? `${p.curriculum} 개정` : "교육과정 미확인"} · {p.pageCount}쪽 · 문항 {qs.length}개 (검토 완료 {reviewed}) · {p.hasAnswerSheet ? "정답표 있음" : "정답 미확인"}
                    </p>
                  </div>
                  <span className={`chip ${reviewed === qs.length && qs.length ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                    {reviewed === qs.length && qs.length ? "검토 완료" : "검토 필요"}
                  </span>
                  <Link className="btn-ghost px-3 py-1 text-xs" href={`/review?paper=${p.id}`}>분석 결과 검토</Link>
                  <button className="text-xs text-red-600 hover:underline" onClick={() => confirm("이 시험지와 분석 결과, 저장된 원본 파일을 삭제할까요?") && deletePaper(p.id).then(refreshStorage)}>삭제</button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function MetaFields({ meta, onChange, thisYear }: { meta: RowMeta; onChange: (f: Partial<RowMeta>) => void; thisYear: number }) {
  const suggested = suggestCurriculum(Number(meta.year) || null, Number(meta.grade) || null);
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <div>
        <label className="label">학교명</label>
        <input className="field" value={meta.schoolName} onChange={(e) => onChange({ schoolName: e.target.value })} placeholder="모르면 비워 두세요" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">학교급</label>
          <select className="field" value={meta.schoolLevel} onChange={(e) => onChange({ schoolLevel: e.target.value as SchoolLevel })}>
            <option value="middle">중학교</option>
            <option value="high">고등학교</option>
          </select>
        </div>
        <div>
          <label className="label">학년</label>
          <select className="field" value={meta.grade} onChange={(e) => onChange({ grade: e.target.value })}>
            {["1", "2", "3"].map((g) => <option key={g} value={g}>{g}학년</option>)}
            <option value="">모름</option>
          </select>
        </div>
      </div>
      <div>
        <label className="label">과목</label>
        <div className="flex flex-wrap gap-1">
          {SUBJECTS.map((s) => (
            <button key={s.id} onClick={() => onChange({ subject: s.id })} className={`chip px-2.5 py-1.5 ${meta.subject === s.id ? `${s.tone} text-white` : s.soft}`}>{s.label}</button>
          ))}
        </div>
      </div>
      <div>
        <label className="label">교육과정</label>
        <select className="field" value={meta.curriculum} onChange={(e) => onChange({ curriculum: e.target.value as RowMeta["curriculum"] })}>
          <option value="auto">연도·학년으로 추정{suggested ? ` (${suggested})` : ""}</option>
          <option value="2022">2022 개정</option>
          <option value="2015">2015 개정</option>
          <option value="unknown">모름</option>
        </select>
      </div>
      <div>
        <label className="label">출제 연도</label>
        <select className="field" value={meta.year} onChange={(e) => onChange({ year: e.target.value })}>
          {Array.from({ length: 15 }, (_, i) => String(thisYear - i)).map((y) => <option key={y}>{y}</option>)}
          <option value="">모름</option>
        </select>
      </div>
      <div>
        <label className="label">학기</label>
        <select className="field" value={meta.semester} onChange={(e) => onChange({ semester: e.target.value })}>
          <option value="1">1학기</option>
          <option value="2">2학기</option>
          <option value="">모름</option>
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="label">시험 종류</label>
        <select className="field" value={meta.examType} onChange={(e) => onChange({ examType: e.target.value as ExamType })}>
          {EXAM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </div>
      <p className="sm:col-span-4 text-xs text-slate-500">2022 개정은 2025년 1학년, 2026년 1~2학년, 2027년 전 학년에 적용됩니다. 학교 편성에 따라 다를 수 있으니 알면 직접 골라 주세요.</p>
    </div>
  );
}
