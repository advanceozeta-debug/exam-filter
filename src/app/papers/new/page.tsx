"use client";

import { useState } from "react";
import { useStore, type RegisteredPaper } from "@/lib/store";
import { SUBJECTS, EXAM_TYPES, subjectMeta } from "@/lib/labels";
import { NotConnected } from "@/components/SampleNotice";
import type { Subject } from "@/lib/types";

const ACCEPT = ["application/pdf", "image/jpeg", "image/png"];
const ACCEPT_EXT = /\.(pdf|jpe?g|png)$/i;
const MAX_MB = 30;

async function sha256(file: File) {
  const buf = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function RegisterPaperPage() {
  const { ready } = useStore();
  // 현재 연도는 브라우저에서만 계산한다 (사전 렌더링 시점 고정 방지)
  return ready ? <RegisterPaper /> : null;
}

function RegisterPaper() {
  const { papers, addPaper, removePaper } = useStore();
  const year = new Date().getFullYear();
  const [form, setForm] = useState({
    schoolName: "", schoolLevel: "middle" as "middle" | "high", grade: 1, subject: "korean" as Subject,
    year, examType: "midterm_1", curriculum: "unknown" as RegisteredPaper["curriculum"], rights: false,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [answer, setAnswer] = useState<File | null>(null);
  const [messages, setMessages] = useState<{ tone: "ok" | "warn" | "err"; text: string }[]>([]);
  const [busy, setBusy] = useState(false);

  // 3-1 적용 일정: 2025 1학년, 2026 1~2학년, 2027 전 학년 → 그 외는 2015로 '추정'만 하고 사용자가 확정
  const suggested = form.year >= 2025 && form.grade <= form.year - 2024 ? "2022" : "2015";

  const pickFiles = (list: FileList | null) => {
    const ok: File[] = [];
    const errs: string[] = [];
    for (const f of Array.from(list ?? [])) {
      if (!ACCEPT.includes(f.type) && !ACCEPT_EXT.test(f.name)) errs.push(`${f.name}: PDF, JPG, JPEG, PNG만 업로드할 수 있습니다.`);
      else if (f.size > MAX_MB * 1024 * 1024) errs.push(`${f.name}: ${MAX_MB}MB를 넘습니다.`);
      else ok.push(f);
    }
    setFiles(ok);
    setMessages(errs.map((text) => ({ tone: "err", text })));
  };

  const submit = async () => {
    setBusy(true);
    const out: typeof messages = [];
    const known = new Map(papers.map((p) => [p.fileHash, p.fileName]));
    for (const f of files) {
      const hash = await sha256(f);
      const dupName = known.get(hash);
      if (dupName) {
        out.push({ tone: "warn", text: `${f.name}: 이미 등록된 시험지와 같은 파일입니다 (${dupName}). 다시 등록하지 않고 기존 등록을 사용합니다.` });
        continue;
      }
      known.set(hash, f.name);
      addPaper({
        id: `local-${hash.slice(0, 12)}`, fileName: f.name, fileSize: f.size, fileHash: hash, answerFileName: answer?.name,
        schoolName: form.schoolName.trim(), schoolLevel: form.schoolLevel, grade: form.grade, subject: form.subject,
        year: form.year, examType: form.examType, curriculum: form.curriculum, status: "pending_analysis",
        createdAt: new Date().toISOString(),
      });
      out.push({ tone: "ok", text: `${f.name}: 등록 정보를 저장했습니다.` });
    }
    setMessages(out);
    setFiles([]);
    setBusy(false);
  };

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const canSubmit = files.length > 0 && form.schoolName.trim() && form.rights && !busy;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">기출문제 등록</h1>

      <div className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">학교명</label>
          <input className="field" value={form.schoolName} onChange={(e) => set("schoolName", e.target.value)} placeholder="예: ○○중학교" />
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
            <select className="field" value={form.grade} onChange={(e) => set("grade", Number(e.target.value))}>
              {[1, 2, 3].map((g) => <option key={g} value={g}>{g}학년</option>)}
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
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">출제 연도</label>
            <select className="field" value={form.year} onChange={(e) => set("year", Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => year - i).map((y) => <option key={y}>{y}</option>)}
            </select>
          </div>
          <div>
            <label className="label">시험 종류</label>
            <select className="field" value={form.examType} onChange={(e) => set("examType", e.target.value)}>
              {EXAM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label">적용 교육과정</label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {(["2022", "2015", "unknown"] as const).map((c) => (
              <label key={c} className="flex items-center gap-1.5">
                <input type="radio" checked={form.curriculum === c} onChange={() => set("curriculum", c)} />
                {c === "unknown" ? "모름" : `${c} 개정`}
              </label>
            ))}
            <span className="text-xs text-slate-500">
              출제 연도·학년 기준 추정: <b>{suggested} 개정</b> (학교별 편성에 따라 다를 수 있어 직접 확인해 주세요)
            </span>
          </div>
        </div>
        <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">시험지 파일 (여러 개 가능 · PDF/JPG/PNG · 파일당 {MAX_MB}MB 이하)</label>
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="field" onChange={(e) => pickFiles(e.target.files)} />
            {files.length > 0 && <p className="mt-1 text-xs text-slate-500">{files.length}개 선택됨</p>}
          </div>
          <div>
            <label className="label">정답표 (선택)</label>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="field" onChange={(e) => setAnswer(e.target.files?.[0] ?? null)} />
            <p className="mt-1 text-xs text-slate-500">정답표가 없으면 정답은 &lsquo;미확인&rsquo;으로 둡니다. AI가 정답을 만들지 않습니다.</p>
          </div>
        </div>
        <label className="sm:col-span-2 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={form.rights} onChange={(e) => set("rights", e.target.checked)} />
          <span>이 시험지를 이용할 권한이 있습니다 (본인 보유 시험지, 학교·교사 제공 자료 등). 업로드한 시험지는 기본적으로 나만 볼 수 있습니다.</span>
        </label>
        <div className="sm:col-span-2 flex justify-end">
          <button className="btn-primary" disabled={!canSubmit} onClick={submit}>
            {busy ? "확인 중…" : "등록하기"}
          </button>
        </div>
      </div>

      {messages.length > 0 && (
        <ul className="space-y-1 text-sm">
          {messages.map((m, i) => (
            <li key={i} className={m.tone === "ok" ? "text-emerald-700" : m.tone === "warn" ? "text-amber-700" : "text-red-700"}>{m.text}</li>
          ))}
        </ul>
      )}

      <NotConnected>
        1단계에서는 등록 정보와 파일 해시(중복 확인용)만 이 브라우저에 저장합니다. 파일 업로드 저장소와 AI 구조 분석(진행률·분석 결과 확인·오류 수정)은 2단계에서 연결합니다.
      </NotConnected>

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-600">내가 등록한 시험지 ({papers.length})</h2>
        {papers.length === 0 ? (
          <p className="text-sm text-slate-500">아직 등록한 시험지가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {papers.map((p) => (
              <li key={p.id} className="card flex flex-wrap items-center gap-3 p-4">
                <span className={`chip ${subjectMeta(p.subject).soft}`}>{subjectMeta(p.subject).label}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{p.fileName}</p>
                  <p className="text-xs text-slate-500">
                    {p.schoolName} · {p.schoolLevel === "middle" ? "중" : "고"}{p.grade} · {p.year} · {EXAM_TYPES.find((t) => t.id === p.examType)?.label} ·{" "}
                    {p.curriculum === "unknown" ? "교육과정 미확인" : `${p.curriculum} 개정`}
                    {p.answerFileName ? " · 정답표 있음" : " · 정답 미확인"}
                  </p>
                </div>
                <span className="chip bg-slate-100 text-slate-600">AI 분석 대기 (2단계)</span>
                <button className="text-xs text-red-600 hover:underline" onClick={() => removePaper(p.id)}>삭제</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
