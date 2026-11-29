"use client";

// 교육과정 데이터 관리 (기획서 3-4, 19장 3단계)
// 공식 원문(NCIC 등)에서 옮긴 내용만 입력하도록 안내한다. 앱이 성취기준·단원을 지어내지 않는다.

import { useState } from "react";
import { useData, uid, type UserData } from "@/lib/userdata";
import { SUBJECTS, COMPAT_LABEL, subjectMeta } from "@/lib/labels";
import type { Compatibility, Concept, Curriculum, CurriculumStandard, SchoolLevel, Subject, Textbook, Work } from "@/lib/types";
import { idx } from "@/lib/indexed";

type Tab = "concepts" | "works" | "standards" | "mappings" | "textbooks" | "backup";

export default function CurriculumPage() {
  const { ready } = useData();
  const [tab, setTab] = useState<Tab>("concepts");
  const [subject, setSubject] = useState<Subject>("korean");
  if (!ready) return null;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">교육과정 관리</h1>
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
        성취기준·단원·세부 개념은 <b>공식 자료에서 옮겨 입력</b>해 주세요. 이 프로그램은 교육과정을 추측해서 만들지 않습니다.
        자료: <a className="underline" href="https://ncic.re.kr/" target="_blank" rel="noreferrer">국가교육과정정보센터</a> ·{" "}
        <a className="underline" href="https://www.moe.go.kr/" target="_blank" rel="noreferrer">교육부</a> ·{" "}
        <a className="underline" href="https://www.law.go.kr/" target="_blank" rel="noreferrer">국가법령정보센터</a>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SUBJECTS.map((s) => (
          <button key={s.id} onClick={() => setSubject(s.id)} className={`chip px-3 py-1.5 ${subject === s.id ? `${s.tone} text-white` : s.soft}`}>{s.label}</button>
        ))}
      </div>
      <div className="flex gap-1 overflow-x-auto">
        {([["concepts", "단원·세부 개념"], ["works", "작품·본문"], ["standards", "성취기준"], ["mappings", "2015→2022 대응표"], ["textbooks", "교과서"], ["backup", "가져오기·내보내기"]] as [Tab, string][]).map(([t, l]) => (
          <button key={t} onClick={() => setTab(t)} className={`btn shrink-0 ${tab === t ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>{l}</button>
        ))}
      </div>
      {tab === "concepts" && <Concepts subject={subject} />}
      {tab === "works" && <Works subject={subject} />}
      {tab === "standards" && <Standards subject={subject} />}
      {tab === "mappings" && <Mappings subject={subject} />}
      {tab === "textbooks" && <Textbooks subject={subject} />}
      {tab === "backup" && <Backup />}
    </div>
  );
}

function Concepts({ subject }: { subject: Subject }) {
  const { user, update, dataset } = useData();
  const [f, setF] = useState({ curriculum: "2022" as Curriculum, schoolLevel: "middle" as SchoolLevel, grade: "1", unit: "", name: "", keywords: "", subSubject: "" });
  const list = user.concepts.filter((c) => c.subject === subject);
  const samples = dataset.concepts.filter((c) => c.subject === subject && !user.concepts.some((u) => u.id === c.id));
  const add = () => {
    const c: Concept = {
      id: uid("C"), curriculum: f.curriculum, subject, schoolLevel: f.schoolLevel, grade: Number(f.grade) || undefined, unit: f.unit.trim(), name: f.name.trim(),
      subSubject: f.subSubject || undefined, keywords: f.keywords.split(",").map((k) => k.trim()).filter(Boolean), userDefined: true,
    };
    update((d) => ({ ...d, concepts: [...d.concepts, c] }));
    setF({ ...f, name: "", keywords: "" });
  };
  return (
    <div className="space-y-4">
      <div className="card grid gap-2 text-sm sm:grid-cols-7">
        <Sel label="교육과정" value={f.curriculum} onChange={(v) => setF({ ...f, curriculum: v as Curriculum })} options={[["2022", "2022 개정"], ["2015", "2015 개정"]]} />
        <Sel label="학교급" value={f.schoolLevel} onChange={(v) => setF({ ...f, schoolLevel: v as SchoolLevel })} options={[["middle", "중"], ["high", "고"]]} />
        <Sel label="학년" value={f.grade} onChange={(v) => setF({ ...f, grade: v })} options={[["1", "1"], ["2", "2"], ["3", "3"], ["", "학년군"]]} />
        <In label="세부 교과목" value={f.subSubject} onChange={(v) => setF({ ...f, subSubject: v })} />
        <In label="단원" value={f.unit} onChange={(v) => setF({ ...f, unit: v })} />
        <In label="세부 개념" value={f.name} onChange={(v) => setF({ ...f, name: v })} />
        <In label="검색 키워드 (쉼표)" value={f.keywords} onChange={(v) => setF({ ...f, keywords: v })} />
        <div className="sm:col-span-7 flex justify-end">
          <button className="btn-primary" disabled={!f.unit.trim() || !f.name.trim()} onClick={add}>개념 추가</button>
        </div>
      </div>
      <p className="text-xs text-slate-500">검색 키워드는 업로드한 시험지 문항에서 개념 후보를 자동 제안할 때 씁니다 (예: 음운 변동 → 비음화, 유음화, 구개음화).</p>
      <Table
        head={["교육과정", "학교급·학년", "단원", "세부 개념", "키워드", ""]}
        rows={list.map((c) => [c.curriculum, `${c.schoolLevel === "high" ? "고" : "중"}${c.grade ?? ""}`, c.unit, c.name, (c.keywords ?? []).join(", "),
          <button key="d" className="text-red-600" onClick={() => update((d) => ({ ...d, concepts: d.concepts.filter((x) => x.id !== c.id) }))}>삭제</button>])}
        empty={`${subjectMeta(subject).label} 과목에 직접 입력한 개념이 없습니다.`}
      />
      {samples.length > 0 && <p className="text-xs text-slate-500">예시 데이터 개념 {samples.length}개는 별도로 들어 있습니다 (홈 설정에서 예시 데이터를 끄면 사라집니다).</p>}
    </div>
  );
}

function Works({ subject }: { subject: Subject }) {
  const { user, update } = useData();
  const [f, setF] = useState({ title: "", author: "", kind: "literature" as NonNullable<Work["kind"]>, aliases: "" });
  const list = user.works.filter((w) => w.subject === subject);
  return (
    <div className="space-y-4">
      <div className="card grid gap-2 text-sm sm:grid-cols-5">
        <In label="작품명 / 본문 제목" value={f.title} onChange={(v) => setF({ ...f, title: v })} />
        <In label="작가 / 교과서 단원" value={f.author} onChange={(v) => setF({ ...f, author: v })} />
        <Sel label="종류" value={f.kind} onChange={(v) => setF({ ...f, kind: v as NonNullable<Work["kind"]> })} options={[["literature", "문학 작품"], ["textbook", "교과서 본문"], ["external", "외부 지문"]]} />
        <In label="다른 표기 (쉼표)" value={f.aliases} onChange={(v) => setF({ ...f, aliases: v })} />
        <div className="flex items-end">
          <button className="btn-primary w-full" disabled={!f.title.trim()} onClick={() => {
            update((d) => ({ ...d, works: [...d.works, { id: uid("W"), title: f.title.trim(), author: f.author || undefined, subject, kind: f.kind, aliases: f.aliases.split(",").map((x) => x.trim()).filter(Boolean) }] }));
            setF({ ...f, title: "", author: "", aliases: "" });
          }}>추가</button>
        </div>
      </div>
      <p className="text-xs text-slate-500">시험지 지문에 「작품명」이 나오면 자동으로 연결합니다. 이미 분석한 시험지는 검토 화면에서 지문의 작품을 직접 지정할 수 있습니다.</p>
      <Table head={["제목", "작가/단원", "종류", "다른 표기", ""]}
        rows={list.map((w) => [w.title, w.author ?? "", w.kind ?? "", (w.aliases ?? []).join(", "), <button key="d" className="text-red-600" onClick={() => update((d) => ({ ...d, works: d.works.filter((x) => x.id !== w.id) }))}>삭제</button>])}
        empty="등록한 작품·본문이 없습니다." />
    </div>
  );
}

function Standards({ subject }: { subject: Subject }) {
  const { user, update } = useData();
  const [f, setF] = useState({ curriculum: "2022" as Curriculum, schoolLevel: "middle" as SchoolLevel, gradeBand: "1-3", code: "", content: "", source: "" });
  const list = user.standards.filter((s) => s.subject === subject);
  return (
    <div className="space-y-4">
      <div className="card grid gap-2 text-sm sm:grid-cols-6">
        <Sel label="교육과정" value={f.curriculum} onChange={(v) => setF({ ...f, curriculum: v as Curriculum })} options={[["2022", "2022 개정"], ["2015", "2015 개정"]]} />
        <Sel label="학교급" value={f.schoolLevel} onChange={(v) => setF({ ...f, schoolLevel: v as SchoolLevel })} options={[["middle", "중"], ["high", "고"]]} />
        <In label="학년(군)" value={f.gradeBand} onChange={(v) => setF({ ...f, gradeBand: v })} />
        <In label="공식 코드" value={f.code} onChange={(v) => setF({ ...f, code: v })} />
        <div className="sm:col-span-2"><In label="공식 출처 (문서명·URL)" value={f.source} onChange={(v) => setF({ ...f, source: v })} /></div>
        <div className="sm:col-span-6">
          <label className="label">성취기준 내용 (원문 그대로)</label>
          <textarea className="field" rows={2} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} />
        </div>
        <div className="sm:col-span-6 flex justify-end">
          <button className="btn-primary" disabled={!f.code.trim() || !f.content.trim() || !f.source.trim()} onClick={() => {
            const s: CurriculumStandard = { id: uid("S"), subject, curriculum: f.curriculum, schoolLevel: f.schoolLevel, gradeBand: f.gradeBand, code: f.code.trim(), content: f.content.trim(), source: f.source.trim() };
            update((d) => ({ ...d, standards: [...d.standards, s] }));
            setF({ ...f, code: "", content: "" });
          }}>성취기준 추가 (출처 필수)</button>
        </div>
      </div>
      <Table head={["교육과정", "학교급", "코드", "내용", "출처", ""]}
        rows={list.map((s) => [s.curriculum, `${s.schoolLevel === "high" ? "고" : "중"} ${s.gradeBand}`, s.code, s.content, s.source, <button key="d" className="text-red-600" onClick={() => update((d) => ({ ...d, standards: d.standards.filter((x) => x.id !== s.id) }))}>삭제</button>])}
        empty="등록한 성취기준이 없습니다." />
    </div>
  );
}

function Mappings({ subject }: { subject: Subject }) {
  const { update, dataset, user } = useData();
  const olds = dataset.concepts.filter((c) => c.subject === subject && c.curriculum === "2015");
  const news = dataset.concepts.filter((c) => c.subject === subject && c.curriculum === "2022");
  const [f, setF] = useState({ old: "", neu: "", compat: "compatible" as Compatibility, level: "", rationale: "" });
  const list = dataset.mappings.filter((m) => olds.some((o) => o.id === m.oldConceptId));
  const name = (id: string | null) => (id ? idx(dataset).concepts.get(id)?.name ?? id : "(삭제됨)");
  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500">2015 개정 기출문제를 쓰려면 그 문항의 개념이 2022 개정의 어떤 개념에 해당하는지 대응이 필요합니다. 교육과정 비교 자료·해설서를 근거로 입력하세요. 대응이 없는 2015 문항은 &lsquo;확인 필요&rsquo;로 분류됩니다.</p>
      <div className="card grid gap-2 text-sm sm:grid-cols-5">
        <Sel label="2015 개념" value={f.old} onChange={(v) => setF({ ...f, old: v })} options={[["", "선택…"], ...olds.map((c) => [c.id, `${c.unit} › ${c.name}`] as [string, string])]} />
        <Sel label="2022 개념" value={f.neu} onChange={(v) => setF({ ...f, neu: v })} options={[["", "없음(삭제된 개념)"], ...news.map((c) => [c.id, `${c.unit} › ${c.name}`] as [string, string])]} />
        <Sel label="호환성" value={f.compat} onChange={(v) => setF({ ...f, compat: v as Compatibility })} options={Object.entries(COMPAT_LABEL) as [string, string][]} />
        <In label="학습 수준 차이" value={f.level} onChange={(v) => setF({ ...f, level: v })} />
        <In label="판단 근거 (자료명)" value={f.rationale} onChange={(v) => setF({ ...f, rationale: v })} />
        <div className="sm:col-span-5 flex justify-end">
          <button className="btn-primary" disabled={!f.old || !f.rationale.trim()} onClick={() => {
            update((d) => ({ ...d, mappings: [...d.mappings.filter((m) => m.oldConceptId !== f.old), { oldConceptId: f.old, newConceptId: f.neu || null, compatibility: f.compat, levelDifference: f.level || undefined, rationale: f.rationale.trim() }] }));
            setF({ ...f, old: "", neu: "", level: "", rationale: "" });
          }}>대응 저장</button>
        </div>
      </div>
      <Table head={["2015 개념", "2022 개념", "호환성", "수준 차이", "근거", ""]}
        rows={list.map((m) => [name(m.oldConceptId), name(m.newConceptId), COMPAT_LABEL[m.compatibility], m.levelDifference ?? "", m.rationale,
          user.mappings.includes(m) ? <button key="d" className="text-red-600" onClick={() => update((d) => ({ ...d, mappings: d.mappings.filter((x) => x !== m) }))}>삭제</button> : <span key="s" className="text-slate-400">예시</span>])}
        empty="대응표가 비어 있습니다." />
    </div>
  );
}

function Textbooks({ subject }: { subject: Subject }) {
  const { user, update, dataset } = useData();
  const [f, setF] = useState({ publisher: "", leadAuthor: "", edition: "", grade: "1", schoolLevel: "middle" as SchoolLevel });
  const [unit, setUnit] = useState({ tb: "", name: "", from: "", to: "", concepts: [] as string[], works: [] as string[] });
  const list = user.textbooks.filter((t) => t.subject === subject);
  const concepts = dataset.concepts.filter((c) => c.subject === subject && c.curriculum === "2022");
  const works = dataset.works.filter((w) => !w.subject || w.subject === subject);
  return (
    <div className="space-y-4">
      <div className="card grid gap-2 text-sm sm:grid-cols-6">
        <In label="출판사" value={f.publisher} onChange={(v) => setF({ ...f, publisher: v })} />
        <In label="대표 저자" value={f.leadAuthor} onChange={(v) => setF({ ...f, leadAuthor: v })} />
        <In label="판본" value={f.edition} onChange={(v) => setF({ ...f, edition: v })} />
        <Sel label="학교급" value={f.schoolLevel} onChange={(v) => setF({ ...f, schoolLevel: v as SchoolLevel })} options={[["middle", "중"], ["high", "고"]]} />
        <Sel label="학년" value={f.grade} onChange={(v) => setF({ ...f, grade: v })} options={[["1", "1"], ["2", "2"], ["3", "3"]]} />
        <div className="flex items-end">
          <button className="btn-primary w-full" disabled={!f.publisher.trim() || !f.leadAuthor.trim()} onClick={() => {
            const t: Textbook = { id: uid("TB"), curriculum: "2022", subject, schoolLevel: f.schoolLevel, grade: Number(f.grade), publisher: f.publisher.trim(), leadAuthor: f.leadAuthor.trim(), edition: f.edition || undefined, units: [] };
            update((d) => ({ ...d, textbooks: [...d.textbooks, t] }));
          }}>교과서 추가</button>
        </div>
      </div>
      {list.map((t) => (
        <div key={t.id} className="card space-y-2 text-sm">
          <div className="flex justify-between">
            <p className="font-bold">{t.publisher} ({t.leadAuthor}) {t.edition ?? ""} · {t.schoolLevel === "high" ? "고" : "중"}{t.grade}</p>
            <button className="text-xs text-red-600" onClick={() => update((d) => ({ ...d, textbooks: d.textbooks.filter((x) => x.id !== t.id) }))}>삭제</button>
          </div>
          <Table head={["단원", "페이지", "개념", "작품/본문"]} rows={t.units.map((u) => [u.name, `${u.pageFrom ?? "?"}~${u.pageTo ?? "?"}`, u.conceptIds.map((id) => concepts.find((c) => c.id === id)?.name ?? id).join(", "), u.workIds.map((id) => works.find((w) => w.id === id)?.title ?? id).join(", ")])} empty="단원이 없습니다." />
          {unit.tb === t.id ? (
            <div className="space-y-2 rounded-lg bg-slate-50 p-2">
              <div className="grid grid-cols-3 gap-2">
                <In label="단원명" value={unit.name} onChange={(v) => setUnit({ ...unit, name: v })} />
                <In label="시작 쪽" value={unit.from} onChange={(v) => setUnit({ ...unit, from: v })} />
                <In label="끝 쪽" value={unit.to} onChange={(v) => setUnit({ ...unit, to: v })} />
              </div>
              <div className="flex flex-wrap gap-1">
                {concepts.map((c) => <button key={c.id} onClick={() => setUnit({ ...unit, concepts: unit.concepts.includes(c.id) ? unit.concepts.filter((x) => x !== c.id) : [...unit.concepts, c.id] })} className={`chip border ${unit.concepts.includes(c.id) ? "bg-slate-900 text-white" : "bg-white"}`}>{c.name}</button>)}
                {works.map((w) => <button key={w.id} onClick={() => setUnit({ ...unit, works: unit.works.includes(w.id) ? unit.works.filter((x) => x !== w.id) : [...unit.works, w.id] })} className={`chip border ${unit.works.includes(w.id) ? "bg-blue-700 text-white" : "bg-white"}`}>{w.title}</button>)}
              </div>
              <button className="btn-primary text-xs" disabled={!unit.name.trim()} onClick={() => {
                update((d) => ({ ...d, textbooks: d.textbooks.map((x) => (x.id === t.id ? { ...x, units: [...x.units, { name: unit.name.trim(), pageFrom: Number(unit.from) || undefined, pageTo: Number(unit.to) || undefined, conceptIds: unit.concepts, workIds: unit.works }] } : x)) }));
                setUnit({ tb: "", name: "", from: "", to: "", concepts: [], works: [] });
              }}>단원 저장</button>
            </div>
          ) : (
            <button className="btn-ghost text-xs" onClick={() => setUnit({ tb: t.id, name: "", from: "", to: "", concepts: [], works: [] })}>+ 단원 추가 (페이지 ↔ 개념 연결)</button>
          )}
        </div>
      ))}
      <p className="text-xs text-slate-500">교과서 단원에 페이지와 개념을 연결해 두면, 시험 범위 설정에서 &lsquo;교과서 페이지 번호&rsquo;로 범위를 고를 수 있습니다.</p>
    </div>
  );
}

const CURRICULUM_KEYS = ["concepts", "works", "standards", "mappings", "textbooks"] as const;

function Backup() {
  const { user, replaceAll, update } = useData();
  const [msg, setMsg] = useState("");
  const download = (name: string, data: unknown) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };
  const importFile = async (file: File | undefined, mode: "curriculum" | "all") => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (mode === "all") {
        if (!Array.isArray(data.papers) || !Array.isArray(data.questions)) throw new Error("전체 백업 형식이 아닙니다.");
        replaceAll(data as UserData);
        setMsg("전체 데이터를 불러왔습니다. (원본 이미지 파일은 백업에 포함되지 않아 문제집 PDF에는 텍스트로 대신 표시될 수 있습니다)");
      } else {
        let added = 0;
        update((d) => {
          const next = { ...d } as UserData;
          for (const k of CURRICULUM_KEYS) {
            const arr = Array.isArray(data[k]) ? data[k] : [];
            if (k === "mappings") {
              next.mappings = [...d.mappings.filter((m) => !arr.some((n: { oldConceptId: string }) => n.oldConceptId === m.oldConceptId)), ...arr];
            } else {
              const cur = d[k] as { id: string }[];
              const ids = new Set(arr.map((x: { id: string }) => x.id));
              (next[k] as { id: string }[]) = [...cur.filter((x) => !ids.has(x.id)), ...arr];
            }
            added += arr.length;
          }
          return next;
        });
        setMsg(`교육과정 데이터 ${added}건을 가져왔습니다.`);
      }
    } catch (e) {
      setMsg(`가져오기 실패: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <div className="space-y-4 text-sm">
      <div className="card space-y-2">
        <p className="font-bold">교육과정 데이터 (JSON)</p>
        <p className="text-xs text-slate-500">선생님·친구와 같은 교육과정 데이터를 나눠 쓸 수 있습니다. 형식: {"{ concepts: [], works: [], standards: [], mappings: [], textbooks: [] }"}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => download("exam-filter-curriculum.json", Object.fromEntries(CURRICULUM_KEYS.map((k) => [k, user[k]])))}>내보내기</button>
          <label className="btn-ghost cursor-pointer">가져오기<input type="file" accept=".json" className="hidden" onChange={(e) => importFile(e.target.files?.[0], "curriculum")} /></label>
        </div>
      </div>
      <div className="card space-y-2">
        <p className="font-bold">전체 백업</p>
        <p className="text-xs text-slate-500">분석 결과·오답 노트·교육과정을 한 파일로 저장합니다. 원본 시험지 파일은 포함되지 않습니다.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => download("exam-filter-backup.json", user)}>백업 파일 저장</button>
          <label className="btn-ghost cursor-pointer">백업 불러오기 (현재 데이터 대체)<input type="file" accept=".json" className="hidden" onChange={(e) => importFile(e.target.files?.[0], "all")} /></label>
        </div>
      </div>
      {msg && <p className="text-emerald-700">{msg}</p>}
    </div>
  );
}

function In({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="field" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Sel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div>
      <label className="label">{label}</label>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 text-slate-500">
          <tr>{head.map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">{r.map((c, j) => <td key={j} className="px-3 py-2 align-top">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
