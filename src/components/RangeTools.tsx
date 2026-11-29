"use client";

// 시험 범위 보조 도구
// - PageRangePicker: 등록된 교과서 단원(페이지 ↔ 개념)으로 페이지 번호 범위를 개념으로 바꾼다 (5-2)
// - RangeExtractor: 시험 범위 안내문·학습지에서 작품명·개념 후보를 찾아 사용자 확인 후 추가 범위에 넣는다 (5-3)

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { useData } from "@/lib/userdata";
import { extractText } from "@/lib/analysis/ingest";

export function PageRangePicker() {
  const { range, setRange } = useStore();
  const { dataset } = useData();
  const books = (dataset.textbooks ?? []).filter((t) => t.subject === range.subject && t.schoolLevel === range.schoolLevel && t.grade === range.grade);
  const [bookId, setBookId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState("");
  const book = books.find((b) => b.id === bookId);

  if (!books.length) {
    return (
      <p className="text-xs text-slate-500">
        교과서 페이지 번호로 고르려면 <Link href="/curriculum" className="underline">교육과정 관리 › 교과서</Link>에 단원별 페이지를 먼저 등록해 주세요. 교과서 정보 없이 페이지 번호만으로는 범위를 판단하지 않습니다.
      </p>
    );
  }
  const apply = () => {
    if (!book) return;
    const a = Number(from);
    const b = Number(to || from);
    const units = book.units.filter((u) => u.pageFrom != null && u.pageTo != null && u.pageFrom <= b && u.pageTo >= a);
    const partial = units.filter((u) => u.pageFrom! < a || u.pageTo! > b);
    const conceptIds = [...new Set([...range.base.conceptIds, ...units.flatMap((u) => u.conceptIds)])];
    const workIds = [...new Set([...range.base.workIds, ...units.flatMap((u) => u.workIds)])];
    setRange({ ...range, textbook: { publisher: book.publisher, leadAuthor: book.leadAuthor, edition: book.edition }, base: { ...range.base, conceptIds, workIds } });
    setMsg(
      units.length
        ? `${units.map((u) => u.name).join(", ")} 단원의 개념·작품을 추가했습니다.${partial.length ? ` (${partial.map((u) => u.name).join(", ")} 단원은 일부 쪽만 포함 — 필요 없는 개념은 제외 범위에서 빼 주세요)` : ""}`
        : "해당 쪽에 등록된 단원이 없습니다.",
    );
  };
  return (
    <div className="rounded-lg bg-slate-50 p-3 text-xs">
      <p className="mb-2 font-semibold">교과서 페이지로 고르기</p>
      <div className="flex flex-wrap items-end gap-2">
        <select className="field w-auto" value={bookId} onChange={(e) => setBookId(e.target.value)}>
          <option value="">교과서 선택…</option>
          {books.map((b) => <option key={b.id} value={b.id}>{b.publisher} ({b.leadAuthor}) {b.edition ?? ""}</option>)}
        </select>
        <input className="field w-20" placeholder="시작 쪽" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span>~</span>
        <input className="field w-20" placeholder="끝 쪽" value={to} onChange={(e) => setTo(e.target.value)} />
        <button className="btn-ghost" disabled={!book || !from} onClick={apply}>적용</button>
      </div>
      {msg && <p className="mt-2 text-emerald-700">{msg}</p>}
    </div>
  );
}

export function RangeExtractor() {
  const { range, setRange } = useStore();
  const { dataset } = useData();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [found, setFound] = useState<{ concepts: string[]; works: string[]; unknownTitles: string[] } | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());

  const concepts = dataset.concepts.filter((c) => c.subject === range.subject && c.curriculum === range.curriculum);
  const works = dataset.works.filter((w) => !w.subject || w.subject === range.subject);

  const analyze = (t: string) => {
    const norm = t.replace(/\s/g, "");
    const cs = concepts.filter((c) => [c.name, ...(c.keywords ?? [])].some((k) => k.replace(/\s/g, "").length >= 2 && norm.includes(k.replace(/\s/g, "")))).map((c) => c.id);
    const titles = [...t.matchAll(/「\s*([^」]{1,40})\s*」|『\s*([^』]{1,40})\s*』|<\s*([^>]{2,40})\s*>/g)].map((m) => (m[1] ?? m[2] ?? m[3]).trim());
    const ws = works.filter((w) => [w.title, ...(w.aliases ?? [])].some((n) => n.replace(/\s/g, "").length >= 2 && norm.includes(n.replace(/\s|「|」/g, "")))).map((w) => w.id);
    const known = new Set(works.flatMap((w) => [w.title, ...(w.aliases ?? [])].map((x) => x.replace(/\s|「|」/g, ""))));
    const unknownTitles = [...new Set(titles.filter((x) => !known.has(x.replace(/\s/g, "")) && !/보기/.test(x)))];
    setFound({ concepts: cs, works: ws, unknownTitles });
    setPick(new Set([...cs, ...ws]));
  };

  const fromFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy("자료에서 글자를 읽는 중…");
    try {
      const t = await extractText(f, (m) => setBusy(m));
      setText(t);
      analyze(t);
    } catch (e) {
      setBusy("");
      alert(`읽기 실패: ${e instanceof Error ? e.message : e}`);
    }
    setBusy("");
  };

  const confirm = () => {
    if (!found) return;
    const cs = found.concepts.filter((c) => pick.has(c));
    const ws = found.works.filter((w) => pick.has(w));
    setRange({
      ...range,
      additional: {
        ...range.additional,
        conceptIds: [...new Set([...range.additional.conceptIds, ...cs])],
        workIds: [...new Set([...range.additional.workIds, ...ws])],
        freeText: [range.additional.freeText, text.slice(0, 500)].filter(Boolean).join("\n"),
      },
    });
    setFound(null);
    setText("");
  };

  const nameOf = (id: string) => concepts.find((c) => c.id === id)?.name ?? works.find((w) => w.id === id)?.title ?? id;

  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
      <p className="font-semibold">시험 범위 안내문·학습지·수업 프린트에서 찾기</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-ghost cursor-pointer">
          PDF·사진 올리기
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => fromFile(e.target.files?.[0])} />
        </label>
        <span className="text-slate-500">또는 아래에 붙여 넣기</span>
      </div>
      <textarea className="field" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="예: 국어 — 「봄길」, 비유적 표현, 음운 변동 (교과서 12~45쪽)" />
      <div className="flex items-center gap-2">
        <button className="btn-ghost" disabled={!text.trim() || !!busy} onClick={() => analyze(text)}>범위 찾기</button>
        {busy && <span className="text-slate-500">{busy}</span>}
      </div>
      {found && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
          <p className="font-semibold">찾은 항목 — 확인 후 추가하세요</p>
          {found.concepts.length + found.works.length === 0 && <p className="text-slate-500">등록된 개념·작품과 일치하는 것을 찾지 못했습니다.</p>}
          <div className="flex flex-wrap gap-1.5">
            {[...found.works, ...found.concepts].map((id) => (
              <label key={id} className="chip flex items-center gap-1 border bg-white px-2 py-1">
                <input type="checkbox" checked={pick.has(id)} onChange={() => setPick((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
                {nameOf(id)}
              </label>
            ))}
          </div>
          {found.unknownTitles.length > 0 && (
            <p className="text-amber-800">등록되지 않은 작품명: {found.unknownTitles.map((t) => `「${t}」`).join(", ")} — <Link href="/curriculum" className="underline">교육과정 관리 › 작품·본문</Link>에 추가하면 범위로 쓸 수 있습니다.</p>
          )}
          <div className="flex gap-2">
            <button className="btn-primary" disabled={pick.size === 0} onClick={confirm}>선택한 항목을 추가 범위에 넣기</button>
            <button className="btn-ghost" onClick={() => setFound(null)}>취소</button>
          </div>
          <p className="text-slate-500">올린 자료는 검색 기준으로만 쓰이며 기출문제로 표시되지 않습니다.</p>
        </div>
      )}
    </div>
  );
}
