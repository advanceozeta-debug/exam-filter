"use client";

// 문법 모아 보기: 지금 시험 범위의 실제 기출 중 문법 문항만 단원별로 (범위를 바꾸면 자동으로 다시 묶임)
// 스크롤을 줄이도록 '한 문제씩' 보기(이전·다음, 키보드 ←→, 휴대폰은 옆으로 밀기)와 '목록' 보기를 둔다.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { useData } from "@/lib/userdata";
import { grammarCandidates, grammarSetting, groupGrammar, measuredRate, typeName, type SourceFilter } from "@/lib/grammar";
import { NoteQuestion } from "@/components/NoteQuestion";
import { DIFFICULTY_LABEL, MATCH_LABEL, examTypeLabel, sourceName } from "@/lib/labels";
import { idx } from "@/lib/indexed";
import type { Dataset, MatchResult, MatchStatus } from "@/lib/types";

type Mode = "one" | "list";

export default function GrammarPage() {
  const { range, workbook, toggleWorkbook, ready } = useStore();
  const { dataset: ds, ready: dataReady } = useData();
  const [withPartial, setWithPartial] = useState(false);
  const [source, setSource] = useState<SourceFilter>("all");
  const [unit, setUnit] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("one");
  const [pos, setPos] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  // 휴대폰에서는 유형 칸이 화면을 다 차지하므로 하나 고르면 접는다 (컴퓨터에서는 늘 펼쳐 둠)
  const [picker, setPicker] = useState(false);

  const setting = grammarSetting(range);
  const results = useMemo(() => grammarCandidates(ds, range), [ds, range]);
  const groups = useMemo(() => {
    const statuses: MatchStatus[] = withPartial ? ["in_range", "partial"] : ["in_range"];
    return groupGrammar(ds, results, { statuses, source, types: grammarSetting(range).types });
  }, [ds, results, withPartial, source, range]);
  const total = groups.reduce((n, g) => n + g.results.length, 0);
  const current = unit ? groups.filter((g) => g.key === unit) : groups;
  const list = useMemo(() => current.flatMap((g) => g.results.map((r) => ({ r, unitName: g.name }))), [current]);
  const at = Math.min(pos, Math.max(0, list.length - 1));


  if (!ready || !dataReady) return null;
  const addAll = (ids: string[]) => ids.forEach((id) => !workbook.includes(id) && toggleWorkbook(id));
  const inRangeIds = list.filter((x) => x.r.status === "in_range").map((x) => x.r.questionId);
  const noRange = range.base.conceptIds.length + range.additional.conceptIds.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black">문법 모아 보기</h1>
          <p className="text-sm text-slate-500">
            {setting.separate ? "문법 범위" : `${range.schoolLevel === "middle" ? "중" : "고"}${range.grade} ${examTypeLabel(range.examType)} 시험 범위`}에서 고른 유형의 실제 기출 문법 문항 ·{" "}
            {setting.types.length ? setting.types.map(typeName).join(", ") : "모든 유형"}
          </p>
        </div>
        <Link href="/range#grammar" className="btn-ghost">문법 범위 수정</Link>
      </div>

      {range.subject !== "korean" ? (
        <p className="card text-sm">문법 모아 보기는 국어 과목에서 쓸 수 있습니다. <Link href="/range" className="font-bold underline">시험 범위</Link>에서 과목을 국어로 바꿔 주세요.</p>
      ) : noRange && !setting.separate ? (
        <p className="card text-sm">시험 범위가 아직 없습니다. <Link href="/range" className="font-bold underline">시험 범위</Link>에서 음운·단어·문장 같은 문법 단원을 골라 주세요.</p>
      ) : null}

      {/* 조건: 한 줄씩 짧게 */}
      <section className="card space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <Seg value={mode} onChange={setMode} items={[["one", "한 문제씩"], ["list", "목록"]]} />
          <Seg value={source} onChange={(v) => { setSource(v); setPos(0); }} items={[["all", "전체"], ["school", "학교"], ["national", "학평·모평·수능"]]} />
          {!setting.separate && <label className="flex items-center gap-1 text-xs text-slate-600">
            <input type="checkbox" checked={withPartial} onChange={(e) => { setWithPartial(e.target.checked); setPos(0); }} />
            일부 포함도
          </label>}
        </div>
        {/* 유형을 한 줄로 늘어놓지 않고 단원별 칸으로 나눠 한눈에 보이게 */}
        <div className="flex items-center justify-between gap-2">
          <UnitChip on={unit === null} onClick={() => { setUnit(null); setPos(0); setPicker(false); }} label={`전체 ${total}문항`} />
          <button className="truncate text-xs text-slate-600 sm:pointer-events-none" onClick={() => setPicker(!picker)}>
            {unit ? <>지금: <b className="text-emerald-700">{groups.find((g) => g.key === unit)?.name}</b></> : "유형 고르기"}
            <span className="ml-1 font-bold text-emerald-700 sm:hidden">{picker ? "접기 ▴" : "바꾸기 ▾"}</span>
          </button>
        </div>
        <div className={`${picker ? "grid" : "hidden"} gap-1.5 sm:grid sm:grid-cols-2 lg:grid-cols-3`}>
          {[...new Set(groups.map((g) => g.unitName))].map((un) => (
            <div key={un} className="rounded-lg bg-slate-50 px-2 py-1.5">
              <p className="mb-1 text-[11px] font-bold text-slate-500">{un}</p>
              <div className="flex flex-wrap gap-1">
                {groups.filter((g) => g.unitName === un).map((g) => (
                  <UnitChip key={g.key} on={unit === g.key} onClick={() => { setUnit(unit === g.key ? null : g.key); setPos(0); setPicker(false); }}
                    label={`${g.name.replace(/^기타 .*/, "기타")} ${g.results.length}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
        {source !== "school" && !range.options.includeNational && (
          <p className="text-xs text-amber-700">학평·모평·수능 문항을 보려면 <Link href="/range" className="underline">시험 범위</Link>에서 &lsquo;외부 기출 포함&rsquo;을 켜 주세요.</p>
        )}
      </section>

      {list.length === 0 ? (
        range.subject === "korean" && <p className="py-8 text-center text-sm text-slate-500">고른 문법 유형에 해당하는 문항이 없습니다. <Link href="/range#grammar" className="underline">문법 범위</Link>에서 유형을 바꾸거나, 기출을 불러왔는지 확인해 주세요.</p>
      ) : mode === "one" ? (
        <OneByOne ds={ds} item={list[at]} index={at} count={list.length} onMove={(d) => setPos(Math.max(0, Math.min(list.length - 1, at + d)))}
          inWorkbook={workbook.includes(list[at].r.questionId)} onToggle={() => toggleWorkbook(list[at].r.questionId)} />
      ) : (
        <div className="card divide-y divide-slate-100 p-0">
          {list.map(({ r, unitName }, i) => (
            <Row key={r.questionId} ds={ds} r={r} unitName={unit ? null : unitName} open={open === r.questionId}
              onOpen={() => setOpen(open === r.questionId ? null : r.questionId)}
              onStudy={() => { setPos(i); setMode("one"); window.scrollTo({ top: 0 }); }}
              inWorkbook={workbook.includes(r.questionId)} onToggle={() => toggleWorkbook(r.questionId)} />
          ))}
        </div>
      )}

      {inRangeIds.length > 0 && (
        <div className="text-center">
          <button className="btn-ghost" onClick={() => addAll(inRangeIds)}>
            {unit ? "이 유형" : "고른 유형"} {inRangeIds.length}문항 모두 문제집에 추가
          </button>
        </div>
      )}
    </div>
  );
}

function Seg<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
      {items.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${value === v ? "bg-slate-900 text-white" : "text-slate-600"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function UnitChip({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className={`chip shrink-0 whitespace-nowrap border ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
      {label}
    </button>
  );
}

function info(ds: Dataset, r: MatchResult) {
  const q = idx(ds).questions.get(r.questionId)!;
  const p = idx(ds).papers.get(q.examPaperId);
  const school = idx(ds).schools.get(p?.schoolId);
  const src = `${sourceName(school?.name, p)} ${p?.year ?? ""} ${p?.schoolId ? examTypeLabel(p.examType) : ""}`.replace(/\s+/g, " ").trim();
  return { q, p, src, rate: measuredRate(q.reviewNotes) };
}

/** 한 문제씩 보기: 이전·다음 버튼, 키보드 ←→, 휴대폰은 옆으로 밀기. 정답은 눌러야 보인다. */
function OneByOne({ ds, item, index, count, onMove, inWorkbook, onToggle }: {
  ds: Dataset; item: { r: MatchResult; unitName: string }; index: number; count: number; onMove: (d: number) => void; inWorkbook: boolean; onToggle: () => void;
}) {
  const { q, src, rate } = info(ds, item.r);
  // 정답은 문제마다 다시 가려지도록 '정답을 연 문항'을 기억
  const [ansFor, setAnsFor] = useState<string | null>(null);
  const showAns = ansFor === q.id;
  const touch = useRef<number | null>(null);
  const { user, update } = useData();
  const inWrong = user.wrongAnswers.some((w) => w.questionId === q.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "ArrowRight") onMove(1);
      if (e.key === "ArrowLeft") onMove(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onMove]);

  return (
    <div className="space-y-3 pb-20">
      <article
        className="card space-y-3"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current == null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 60) onMove(dx < 0 ? 1 : -1);
        }}
      >
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <span className="chip bg-emerald-50 text-emerald-700">{item.unitName}</span>
          {item.r.status !== "in_range" && <span className={`chip ${MATCH_LABEL[item.r.status].cls}`}>{MATCH_LABEL[item.r.status].label}</span>}
          <span>{src} · {q.displayNumber ?? q.originalNumber}번</span>
          {q.difficulty && <span>· 난이도 {DIFFICULTY_LABEL[q.difficulty]}</span>}
          {rate != null && <span>· 정답률 {rate}%</span>}
        </div>
        <NoteQuestion key={q.id} ds={ds} q={q} />
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-ghost" onClick={() => setAnsFor(showAns ? null : q.id)}>{showAns ? `정답 ${q.originalAnswer ?? "미확인"}` : "정답 보기"}</button>
          <button className="btn-ghost" disabled={inWrong}
            onClick={() => update((d) => ({ ...d, wrongAnswers: [...d.wrongAnswers, { questionId: q.id, reason: "", log: [], state: "todo", createdAt: new Date().toISOString() }] }))}>
            {inWrong ? "오답 노트에 있음" : "오답 노트에"}
          </button>
          <button className={inWorkbook ? "btn-ghost" : "btn-primary"} onClick={onToggle}>{inWorkbook ? "문제집에서 빼기" : "문제집에 추가"}</button>
        </div>
      </article>

      {/* 화면 아래에 붙어 있는 이동 막대 */}
      <div data-bottombar className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2">
          <button className="btn-ghost min-w-24" disabled={index === 0} onClick={() => { onMove(-1); window.scrollTo({ top: 0 }); }}>◀ 이전</button>
          <span className="text-sm font-bold tabular-nums">{index + 1} / {count}</span>
          <button className="btn-primary min-w-24" disabled={index >= count - 1} onClick={() => { onMove(1); window.scrollTo({ top: 0 }); }}>다음 ▶</button>
        </div>
      </div>
    </div>
  );
}

/** 목록 한 줄: 누르면 그 자리에서 펼쳐 보기 */
function Row({ ds, r, unitName, open, onOpen, onStudy, inWorkbook, onToggle }: {
  ds: Dataset; r: MatchResult; unitName: string | null; open: boolean; onOpen: () => void; onStudy: () => void; inWorkbook: boolean; onToggle: () => void;
}) {
  const { q, src, rate } = info(ds, r);
  const title = (q.analysisText ?? q.previewText ?? "").replace(/^\s*\d+\s*[.．]\s*/, "").split(/[\n①]/)[0].slice(0, 70);
  return (
    <div className="px-3 py-2">
      <div className="flex items-start gap-2">
        <button className="min-w-0 flex-1 text-left" onClick={onOpen}>
          <p className="truncate text-sm font-semibold">{open ? "▾" : "▸"} {title}</p>
          <p className="text-xs text-slate-500">
            {unitName && `${unitName} · `}{src} {q.displayNumber ?? q.originalNumber}번{q.difficulty ? ` · ${DIFFICULTY_LABEL[q.difficulty]}` : ""}{rate != null ? ` · 정답률 ${rate}%` : ""}
          </p>
        </button>
        <button className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${inWorkbook ? "bg-slate-100 text-slate-600" : "bg-emerald-600 text-white"}`} onClick={onToggle}>
          {inWorkbook ? "담음" : "+ 담기"}
        </button>
      </div>
      {open && (
        <div className="mt-2 space-y-2">
          <NoteQuestion key={q.id} ds={ds} q={q} />
          <div className="flex justify-center gap-2 text-xs">
            <span className="text-slate-500">정답 {q.originalAnswer ?? "미확인"}</span>
            <button className="font-semibold underline" onClick={onStudy}>여기서부터 한 문제씩 보기</button>
          </div>
        </div>
      )}
    </div>
  );
}
