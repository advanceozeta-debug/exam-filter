"use client";

// AI 분석 검토 화면 (기획서 13-6): 원본 시험지와 분석 결과를 비교하고 수정한다.

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useData, uid, type UserData } from "@/lib/userdata";
import { pageObjectUrl } from "@/lib/crop";
import { reanalyzePaper, reOcrPaper } from "@/lib/analysis/pipeline";
import { EXAM_TYPES, subjectMeta, DIFFICULTY_LABEL } from "@/lib/labels";
import type { Difficulty, ExamType, Material, Passage, Question, SourceRegion } from "@/lib/types";
import { idx } from "@/lib/indexed";

type Sel = { kind: "question" | "passage" | "material" | "privacy"; id: string } | null;

const COLORS = {
  passage: { stroke: "#2563eb", fill: "rgba(37,99,235,0.10)" }, // 공통 지문: 파란색
  question: { stroke: "#16a34a", fill: "rgba(22,163,74,0.08)" }, // 개별 문항: 초록색
  material: { stroke: "#9333ea", fill: "rgba(147,51,234,0.10)" }, // 보기: 보라색
  instruction: { stroke: "#ca8a04", fill: "rgba(234,179,8,0.18)" }, // 지시문: 노란색
  review: { stroke: "#ea580c", fill: "rgba(234,88,12,0.10)" }, // 확인 필요: 주황색
  privacy: { stroke: "#475569", fill: "rgba(71,85,105,0.35)" },
};

export default function ReviewPage() {
  return (
    <Suspense fallback={null}>
      <Review />
    </Suspense>
  );
}

function Review() {
  const params = useSearchParams();
  const paperId = params.get("paper") ?? "";
  const { user, update, ready } = useData();
  const paper = user.papers.find((p) => p.id === paperId);
  const pages = useMemo(() => user.pages.filter((p) => p.paperId === paperId).sort((a, b) => a.index - b.index), [user.pages, paperId]);
  const [pageIdx, setPageIdx] = useState(1);
  const [sel, setSel] = useState<Sel>(null);
  const [drawing, setDrawing] = useState(false);
  const [mode, setMode] = useState<"regions" | "text">("regions");
  const [hoverLine, setHoverLine] = useState<number | null>(null);
  const [ocrProgress, setOcrProgress] = useState<string | null>(null);

  if (!ready) return null;
  if (!paper) {
    return (
      <div className="card text-sm">
        시험지를 찾을 수 없습니다. <Link href="/papers" className="underline">기출문제 등록</Link>에서 다시 선택해 주세요.
      </div>
    );
  }

  const questions = user.questions.filter((q) => q.examPaperId === paperId).sort((a, b) => a.originalNumber - b.originalNumber);
  const passages = user.passages.filter((p) => p.examPaperId === paperId);
  const materials = user.materials.filter((m) => m.examPaperId === paperId);
  const page = pages.find((p) => p.index === pageIdx);

  const patch = (fn: (d: UserData) => UserData) => update(fn);
  const patchQ = (id: string, f: Partial<Question>) => patch((d) => ({ ...d, questions: d.questions.map((q) => (q.id === id ? { ...q, ...f } : q)) }));
  const patchP = (id: string, f: Partial<Passage>) => patch((d) => ({ ...d, passages: d.passages.map((q) => (q.id === id ? { ...q, ...f } : q)) }));
  const patchM = (id: string, f: Partial<Material>) => patch((d) => ({ ...d, materials: d.materials.map((q) => (q.id === id ? { ...q, ...f } : q)) }));

  const regionsOf = (s: NonNullable<Sel>): SourceRegion[] =>
    s.kind === "question" ? questions.find((q) => q.id === s.id)?.regions ?? []
      : s.kind === "passage" ? passages.find((q) => q.id === s.id)?.regions ?? []
        : s.kind === "material" ? materials.find((q) => q.id === s.id)?.regions ?? []
          : [];
  const setRegions = (s: NonNullable<Sel>, regions: SourceRegion[]) => {
    if (s.kind === "question") patchQ(s.id, { regions });
    if (s.kind === "passage") patchP(s.id, { regions });
    if (s.kind === "material") patchM(s.id, { regions });
  };

  const addRegion = (r: SourceRegion) => {
    if (!sel) return;
    if (sel.kind === "privacy") {
      patch((d) => ({ ...d, pages: d.pages.map((p) => (p.paperId === paperId && p.index === r.page ? { ...p, privacy: [...p.privacy, r] } : p)) }));
    } else {
      const cur = regionsOf(sel);
      setRegions(sel, [...cur, { ...r, order: cur.length }]);
    }
    setDrawing(false);
  };

  const addElement = (kind: "question" | "passage" | "material") => {
    const id = uid(`${paperId}-${kind[0].toUpperCase()}`);
    if (kind === "question") {
      const n = Math.max(0, ...questions.filter((q) => q.originalNumber < 100).map((q) => q.originalNumber)) + 1;
      const q: Question = {
        id, examPaperId: paperId, originalNumber: n, displayNumber: String(n), questionType: "미분류", format: "multiple_choice",
        previewText: `${n}번 (직접 지정)`, originalAnswer: null, analysisStatus: "review_required", references: [], concepts: [],
        prerequisiteQuestionIds: [], regions: [], reviewNotes: ["직접 추가한 문항입니다."],
      };
      patch((d) => ({ ...d, questions: [...d.questions, q] }));
    } else if (kind === "passage") {
      patch((d) => ({ ...d, passages: [...d.passages, { id, examPaperId: paperId, passageType: "nonfiction", isCommon: true, previewText: "(직접 지정한 지문)", regions: [] }] }));
    } else {
      patch((d) => ({ ...d, materials: [...d.materials, { id, examPaperId: paperId, materialType: "보기", isCommon: false, previewText: "(직접 지정한 자료)", regions: [] }] }));
    }
    setSel({ kind, id });
    setDrawing(true);
  };

  const deleteElement = (s: NonNullable<Sel>) => {
    patch((d) => ({
      ...d,
      questions: d.questions
        .filter((q) => !(s.kind === "question" && q.id === s.id))
        .map((q) => ({ ...q, references: q.references.filter((r) => r.targetId !== s.id), prerequisiteQuestionIds: q.prerequisiteQuestionIds.filter((x) => x !== s.id) })),
      passages: d.passages.filter((p) => !(s.kind === "passage" && p.id === s.id)),
      materials: d.materials.filter((m) => !(s.kind === "material" && m.id === s.id)),
    }));
    setSel(null);
  };

  const verifyAll = () => {
    patch((d) => ({
      ...d,
      questions: d.questions.map((q) =>
        q.examPaperId === paperId && q.concepts.some((c) => c.role === "core") && q.regions.length
          ? { ...q, analysisStatus: "verified", references: q.references.map((r) => ({ ...r, reviewStatus: "confirmed" })), concepts: q.concepts.map((c) => ({ ...c, rationale: c.rationale?.replace("자동 제안", "사용자 확인") })) }
          : q,
      ),
      papers: d.papers.map((p) => (p.id === paperId ? { ...p, analysisStatus: "verified" } : p)),
    }));
  };
  const unverifiable = questions.filter((q) => !q.concepts.some((c) => c.role === "core") || !q.regions.length).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link href="/papers" className="text-xs text-slate-500 underline">← 기출문제 등록</Link>
          <h1 className="text-2xl font-black">분석 결과 검토</h1>
          <p className="text-sm text-slate-500">{paper.fileName} · {paper.analysisMethod}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button className="btn-ghost" onClick={async () => {
            if (!confirm("저장된 페이지로 자동 분석을 다시 실행할까요? 검토 화면에서 직접 고친 영역·연결·개념은 사라집니다. (정답은 유지)")) return;
            try {
              update(await reanalyzePaper(paperId, user));
              setSel(null);
            } catch (e) {
              alert(`다시 분석하지 못했습니다: ${e instanceof Error ? e.message : e}`);
            }
          }}>자동 분석 다시 하기</button>
          <button className="btn-ghost" disabled={!!ocrProgress} onClick={async () => {
            if (!confirm("원본 파일을 정밀 OCR(고해상도·흑백 보정·단별 인식·기울기 보정)로 다시 읽을까요? 시간이 조금 걸리고, 직접 고친 영역·연결·개념은 사라집니다. (정답은 유지)")) return;
            try {
              setOcrProgress("시작");
              update(await reOcrPaper(paperId, user, (m, r) => setOcrProgress(`${m} (${Math.round(r * 100)}%)`)));
              setSel(null);
            } catch (e) {
              alert(`다시 읽지 못했습니다: ${e instanceof Error ? e.message : e}`);
            }
            setOcrProgress(null);
          }}>{ocrProgress ? `정밀 OCR 중… ${ocrProgress}` : "정밀 OCR로 다시 읽기"}</button>
          <span className="text-slate-500">{unverifiable > 0 && `개념 또는 영역이 없는 ${unverifiable}문항은 제외됩니다`}</span>
          <button className="btn-primary" onClick={verifyAll}>개념이 지정된 문항 모두 확인 완료</button>
        </div>
      </div>

      <PaperMetaEditor paperId={paperId} />

      {paper.reviewNotes && paper.reviewNotes.length > 0 && (
        <ul className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-900">
          {paper.reviewNotes.map((n, i) => <li key={i}>• {n}</li>)}
        </ul>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {/* 원본 + 영역 표시 */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-1">
            {pages.map((p) => (
              <button key={p.index} onClick={() => setPageIdx(p.index)} className={`chip border px-3 py-1 ${p.index === pageIdx ? "bg-slate-900 text-white" : "bg-white"}`}>
                {p.index}쪽{p.textSource === "ocr" ? " (OCR)" : ""}
              </button>
            ))}
            <span className="ml-auto flex flex-wrap gap-2 text-[11px]">
              {([["passage", "공통 지문"], ["question", "문항"], ["material", "보기·자료"], ["instruction", "지시문"], ["review", "확인 필요"], ["privacy", "가림"]] as const).map(([k, l]) => (
                <span key={k} className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border-2" style={{ borderColor: COLORS[k].stroke, background: COLORS[k].fill }} />{l}</span>
              ))}
            </span>
          </div>
          {page ? (
            <PageCanvas
              key={page.imageKey}
              imageKey={page.imageKey}
              aspect={page.height / page.width}
              pageIndex={page.index}
              drawing={drawing}
              onDraw={addRegion}
              textLines={mode === "text" ? page.lines : undefined}
              hoverLine={hoverLine}
              boxes={mode === "text" ? [] : [
                ...passages.flatMap((p) => p.regions.filter((r) => r.page === page.index).map((r, i) => ({ r, key: `p${p.id}${i}`, color: p.instructionText && !p.instructionRange ? COLORS.review : COLORS.passage, sel: { kind: "passage" as const, id: p.id }, label: p.instructionRange ? `지문 [${p.instructionRange.join("~")}]` : "지문" }))),
                ...passages.filter((p) => p.instructionRegion?.page === page.index).map((p) => ({ r: p.instructionRegion!, key: `i${p.id}`, color: COLORS.instruction, sel: { kind: "passage" as const, id: p.id }, label: "" })),
                ...questions.flatMap((q) => q.regions.filter((r) => r.page === page.index).map((r, i) => ({ r, key: `q${q.id}${i}`, color: q.analysisStatus === "verified" ? COLORS.question : COLORS.review, sel: { kind: "question" as const, id: q.id }, label: `${q.displayNumber ?? q.originalNumber}번` }))),
                ...materials.flatMap((m) => m.regions.filter((r) => r.page === page.index).map((r, i) => ({ r, key: `m${m.id}${i}`, color: COLORS.material, sel: { kind: "material" as const, id: m.id }, label: m.materialType }))),
                ...page.privacy.map((r, i) => ({ r, key: `v${i}`, color: COLORS.privacy, sel: { kind: "privacy" as const, id: String(i) }, label: "가림" })),
              ]}
              selected={sel}
              onSelect={(s) => setSel(s)}
            />
          ) : (
            <div className="card text-sm text-slate-500">페이지 이미지가 없습니다.</div>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost text-xs" onClick={() => addElement("question")}>+ 문항 추가</button>
            <button className="btn-ghost text-xs" onClick={() => addElement("passage")}>+ 공통 지문 추가</button>
            <button className="btn-ghost text-xs" onClick={() => addElement("material")}>+ 보기·자료 추가</button>
            <button className="btn-ghost text-xs" onClick={() => { setSel({ kind: "privacy", id: "new" }); setDrawing(true); }}>+ 개인정보 가림 영역</button>
            {sel && sel.kind !== "privacy" && (
              <button className={`btn text-xs ${drawing ? "bg-emerald-600 text-white" : "border border-emerald-600 text-emerald-700"}`} onClick={() => setDrawing(!drawing)}>
                {drawing ? "이미지 위를 드래그해 영역 지정…" : "선택한 항목에 영역 추가"}
              </button>
            )}
          </div>
        </section>

        {/* 목록 + 편집 */}
        <section className="space-y-3">
          <div className="flex gap-1">
            <button className={`btn ${mode === "regions" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`} onClick={() => setMode("regions")}>영역·연결 편집</button>
            <button className={`btn ${mode === "text" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`} onClick={() => setMode("text")}>인식된 글자 ({page?.lines.length ?? 0}줄)</button>
          </div>
          {mode === "text" && page && (
            <TextEditor
              lines={page.lines}
              source={page.textSource}
              confidence={page.meanConfidence}
              onHover={setHoverLine}
              onChange={(lines) => patch((d) => ({ ...d, pages: d.pages.map((p) => (p.paperId === paperId && p.index === page.index ? { ...p, lines } : p)) }))}
              onReanalyze={async () => {
                if (!confirm("고친 글자로 구조를 다시 나눌까요? 직접 고친 영역·연결·개념은 사라집니다. (정답은 유지)")) return;
                update(await reanalyzePaper(paperId, user));
                setMode("regions");
              }}
            />
          )}
          {mode === "regions" && (<>
          <div className="card max-h-64 space-y-1 overflow-y-auto p-3 text-xs">
            {passages.map((p) => (
              <ListRow key={p.id} active={sel?.id === p.id} onClick={() => setSel({ kind: "passage", id: p.id })} color={COLORS.passage.stroke}
                title={`지문 ${p.instructionRange ? `[${p.instructionRange.join("~")}]` : ""} ${p.label ?? ""}`} sub={p.instructionText ?? p.previewText} />
            ))}
            {questions.map((q) => (
              <ListRow key={q.id} active={sel?.id === q.id} onClick={() => { setSel({ kind: "question", id: q.id }); const pg = q.regions[0]?.page; if (pg) setPageIdx(pg); }}
                color={q.analysisStatus === "verified" ? COLORS.question.stroke : COLORS.review.stroke}
                title={`${q.displayNumber ?? q.originalNumber}번 · ${q.analysisStatus === "verified" ? "확인 완료" : "검토 필요"}`} sub={q.previewText} />
            ))}
            {materials.map((m) => (
              <ListRow key={m.id} active={sel?.id === m.id} onClick={() => setSel({ kind: "material", id: m.id })} color={COLORS.material.stroke} title={m.materialType} sub={m.previewText} />
            ))}
          </div>

          {sel?.kind === "question" && <QuestionEditor key={sel.id} q={questions.find((q) => q.id === sel.id)!} passages={passages} materials={materials} questions={questions} patchQ={patchQ} onDelete={() => deleteElement(sel)} onRegions={(r) => setRegions(sel, r)} />}
          {sel?.kind === "passage" && passages.find((p) => p.id === sel.id) && <PassageEditor key={sel.id} p={passages.find((p) => p.id === sel.id)!} patchP={patchP} onDelete={() => deleteElement(sel)} onRegions={(r) => setRegions(sel, r)} subject={paper.subject} />}
          {sel?.kind === "material" && materials.find((m) => m.id === sel.id) && <MaterialEditor key={sel.id} m={materials.find((m) => m.id === sel.id)!} patchM={patchM} onDelete={() => deleteElement(sel)} onRegions={(r) => setRegions(sel, r)} />}
          {sel?.kind === "privacy" && sel.id !== "new" && page && (
            <div className="card text-sm">
              <p className="font-bold">개인정보 가림 영역</p>
              <button className="mt-2 text-xs text-red-600 underline" onClick={() => { patch((d) => ({ ...d, pages: d.pages.map((p) => (p.paperId === paperId && p.index === page.index ? { ...p, privacy: p.privacy.filter((_, i) => i !== Number(sel.id)) } : p)) })); setSel(null); }}>이 가림 영역 삭제</button>
            </div>
          )}
          {!sel && <p className="text-sm text-slate-500">왼쪽 원본에서 상자를 누르거나 목록에서 항목을 골라 수정하세요.</p>}
          </>)}
        </section>
      </div>
    </div>
  );
}

function ListRow({ active, onClick, color, title, sub }: { active: boolean; onClick: () => void; color: string; title: string; sub: string }) {
  return (
    <button onClick={onClick} className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left ${active ? "bg-slate-100" : "hover:bg-slate-50"}`}>
      <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
      <span className="min-w-0">
        <b>{title}</b>
        <span className="block truncate text-slate-500">{sub}</span>
      </span>
    </button>
  );
}

function PageCanvas({ imageKey, aspect, pageIndex, boxes, selected, onSelect, drawing, onDraw, textLines, hoverLine }: {
  imageKey: string; aspect: number; pageIndex: number; textLines?: { x: number; y: number; w: number; h: number; conf?: number }[]; hoverLine?: number | null;
  boxes: { r: SourceRegion; key: string; color: { stroke: string; fill: string }; sel: NonNullable<Sel>; label: string }[];
  selected: Sel; onSelect: (s: NonNullable<Sel>) => void; drawing: boolean; onDraw: (r: SourceRegion) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let u: string | null = null;
    pageObjectUrl(imageKey).then((x) => {
      u = x;
      setUrl(x);
    });
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [imageKey]);

  const pos = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
  };
  const H = 1000 * aspect;

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-300 bg-white" style={{ aspectRatio: `1 / ${aspect}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt={`${pageIndex}쪽 원본`} className="absolute inset-0 h-full w-full select-none" draggable={false} />}
      <svg
        ref={ref}
        viewBox={`0 0 1000 ${H}`}
        className={`absolute inset-0 h-full w-full ${drawing ? "cursor-crosshair" : ""}`}
        onPointerDown={(e) => {
          if (!drawing) return;
          const p = pos(e);
          setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
          (e.target as Element).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => drag && setDrag({ ...drag, ...((p) => ({ x1: p.x, y1: p.y }))(pos(e)) })}
        onPointerUp={() => {
          if (drag) {
            const x = Math.min(drag.x0, drag.x1);
            const y = Math.min(drag.y0, drag.y1);
            const w = Math.abs(drag.x1 - drag.x0);
            const h = Math.abs(drag.y1 - drag.y0);
            if (w > 0.01 && h > 0.005) onDraw({ page: pageIndex, x, y, width: w, height: h });
          }
          setDrag(null);
        }}
      >
        {boxes.map((b) => {
          const active = selected && selected.kind === b.sel.kind && selected.id === b.sel.id;
          return (
            <g key={b.key} onClick={() => !drawing && onSelect(b.sel)} className="cursor-pointer">
              <rect x={b.r.x * 1000} y={b.r.y * H} width={b.r.width * 1000} height={b.r.height * H} fill={b.color.fill} stroke={b.color.stroke} strokeWidth={active ? 5 : 2} strokeDasharray={active ? "" : "8 4"} />
              <text x={b.r.x * 1000 + 4} y={b.r.y * H + 18} fontSize="16" fontWeight="700" fill={b.color.stroke}>{b.label}</text>
            </g>
          );
        })}
        {textLines?.map((l, i) => (
          <rect key={`t${i}`} x={l.x * 1000} y={l.y * H} width={l.w * 1000} height={l.h * H}
            fill={i === hoverLine ? "rgba(37,99,235,0.25)" : l.conf != null && l.conf < 70 ? "rgba(234,88,12,0.18)" : "rgba(100,116,139,0.06)"}
            stroke={i === hoverLine ? "#2563eb" : l.conf != null && l.conf < 70 ? "#ea580c" : "#94a3b8"} strokeWidth={i === hoverLine ? 3 : 1} />
        ))}
        {drag && <rect x={Math.min(drag.x0, drag.x1) * 1000} y={Math.min(drag.y0, drag.y1) * H} width={Math.abs(drag.x1 - drag.x0) * 1000} height={Math.abs(drag.y1 - drag.y0) * H} fill="rgba(16,185,129,0.15)" stroke="#059669" strokeWidth={3} />}
      </svg>
    </div>
  );
}

function RegionList({ regions, onChange }: { regions: SourceRegion[]; onChange: (r: SourceRegion[]) => void }) {
  return (
    <div>
      <p className="label">원본 영역 ({regions.length})</p>
      {regions.length === 0 && <p className="text-xs text-orange-700">영역이 없습니다. &lsquo;선택한 항목에 영역 추가&rsquo;를 누르고 원본 위를 드래그하세요.</p>}
      <ul className="space-y-0.5 text-xs">
        {regions.map((r, i) => (
          <li key={i} className="flex items-center gap-2">
            {r.page}쪽 · 위치 {(r.y * 100).toFixed(0)}% · 높이 {(r.height * 100).toFixed(0)}%
            <button className="text-red-600 underline" onClick={() => onChange(regions.filter((_, j) => j !== i))}>삭제</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuestionEditor({ q, passages, materials, questions, patchQ, onDelete, onRegions }: {
  q: Question; passages: Passage[]; materials: Material[]; questions: Question[];
  patchQ: (id: string, f: Partial<Question>) => void; onDelete: () => void; onRegions: (r: SourceRegion[]) => void;
}) {
  const { dataset } = useData();
  const paper = idx(dataset).papers.get(q.examPaperId)!;
  const concepts = dataset.concepts.filter((c) => c.subject === paper.subject && (!paper.curriculum || c.curriculum === paper.curriculum || c.userDefined));
  const [newConcept, setNewConcept] = useState("");
  const toggleRef = (targetType: "passage" | "material", targetId: string) => {
    const has = q.references.some((r) => r.targetId === targetId);
    patchQ(q.id, {
      references: has ? q.references.filter((r) => r.targetId !== targetId) : [...q.references, { targetType, targetId, required: true, reviewStatus: "confirmed", rationale: "사용자 지정" }],
    });
  };

  return (
    <div className="card space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <p className="font-bold">문항 {q.displayNumber ?? q.originalNumber}번</p>
        <button className="text-xs text-red-600 underline" onClick={onDelete}>문항 삭제</button>
      </div>
      {q.reviewNotes && q.reviewNotes.length > 0 && q.analysisStatus !== "verified" && (
        <ul className="rounded-lg bg-orange-50 p-2 text-xs text-orange-900">{q.reviewNotes.map((n, i) => <li key={i}>• {n}</li>)}</ul>
      )}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="label">원본 번호</label>
          <input className="field" value={q.displayNumber ?? String(q.originalNumber)} onChange={(e) => {
            const v = e.target.value;
            const m = v.match(/서술형\s*(\d+)/);
            patchQ(q.id, { displayNumber: v, originalNumber: m ? 100 + Number(m[1]) : Number(v.replace(/\D/g, "")) || q.originalNumber });
          }} />
        </div>
        <div>
          <label className="label">형식</label>
          <select className="field" value={q.format} onChange={(e) => patchQ(q.id, { format: e.target.value as Question["format"] })}>
            <option value="multiple_choice">객관식</option>
            <option value="written">서술형</option>
          </select>
        </div>
        <div>
          <label className="label">난이도 (사용자 판단)</label>
          <select className="field" value={q.difficulty ?? ""} onChange={(e) => patchQ(q.id, { difficulty: (e.target.value || undefined) as Difficulty | undefined, difficultySource: e.target.value ? "user_estimated" : undefined })}>
            <option value="">미지정</option>
            {(["low", "mid", "high"] as const).map((d) => <option key={d} value={d}>{DIFFICULTY_LABEL[d]}</option>)}
          </select>
        </div>
        <div>
          <label className="label">문항 유형</label>
          <input className="field" value={q.questionType} onChange={(e) => patchQ(q.id, { questionType: e.target.value })} />
        </div>
        <div>
          <label className="label">원본 정답 (정답표 기준)</label>
          <input className="field" value={q.originalAnswer ?? ""} placeholder="미확인" onChange={(e) => patchQ(q.id, { originalAnswer: e.target.value || null })} />
        </div>
        <div>
          <label className="label">배점</label>
          <input className="field" type="number" value={q.points ?? ""} onChange={(e) => patchQ(q.id, { points: e.target.value ? Number(e.target.value) : undefined })} />
        </div>
      </div>

      <div>
        <p className="label">연결된 지문·자료 (필수 참조)</p>
        <div className="flex flex-wrap gap-1.5">
          {passages.map((p) => {
            const ref = q.references.find((r) => r.targetId === p.id);
            return (
              <button key={p.id} onClick={() => toggleRef("passage", p.id)} className={`chip border px-2 py-1 ${ref ? (ref.reviewStatus === "needs_review" ? "border-orange-500 bg-orange-100" : "border-blue-500 bg-blue-100") : "bg-white"}`}>
                지문 {p.instructionRange ? `[${p.instructionRange.join("~")}]` : p.label ?? ""} {ref?.reviewStatus === "needs_review" && "(추정)"}
              </button>
            );
          })}
          {materials.map((m) => (
            <button key={m.id} onClick={() => toggleRef("material", m.id)} className={`chip border px-2 py-1 ${q.references.some((r) => r.targetId === m.id) ? "border-purple-500 bg-purple-100" : "bg-white"}`}>
              {m.materialType} {m.embeddedInQuestionId ? `(${questions.find((x) => x.id === m.embeddedInQuestionId)?.displayNumber}번 안)` : ""}
            </button>
          ))}
          {passages.length + materials.length === 0 && <span className="text-xs text-slate-500">이 시험지에 지문·자료가 없습니다.</span>}
        </div>
        {q.references.some((r) => r.reviewStatus === "needs_review") && (
          <button className="mt-1 text-xs text-blue-700 underline" onClick={() => patchQ(q.id, { references: q.references.map((r) => ({ ...r, reviewStatus: "confirmed" })) })}>추정된 연결을 확인 완료로</button>
        )}
      </div>

      <div>
        <p className="label">선행 문항 (이 문항을 풀려면 필요한 앞 문항)</p>
        <div className="flex flex-wrap gap-1.5">
          {questions.filter((x) => x.id !== q.id).map((x) => {
            const on = q.prerequisiteQuestionIds.includes(x.id);
            return (
              <button key={x.id} onClick={() => patchQ(q.id, { prerequisiteQuestionIds: on ? q.prerequisiteQuestionIds.filter((i) => i !== x.id) : [...q.prerequisiteQuestionIds, x.id] })}
                className={`chip border px-2 py-0.5 ${on ? "bg-slate-900 text-white" : "bg-white"}`}>{x.displayNumber ?? x.originalNumber}</button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="label">핵심 출제 개념 / 선수 개념</p>
        <ul className="space-y-1">
          {q.concepts.map((c) => {
            const con = idx(dataset).concepts.get(c.conceptId);
            return (
              <li key={c.conceptId} className="flex items-center gap-2 text-xs">
                <select className="rounded border px-1 py-0.5" value={c.role} onChange={(e) => patchQ(q.id, { concepts: q.concepts.map((x) => (x.conceptId === c.conceptId ? { ...x, role: e.target.value as "core" | "prerequisite" } : x)) })}>
                  <option value="core">핵심</option>
                  <option value="prerequisite">선수</option>
                </select>
                <span>{con ? `${con.unit} › ${con.name} (${con.curriculum})` : c.conceptId}</span>
                {c.rationale && <span className="text-slate-400">{c.rationale}</span>}
                <button className="ml-auto text-red-600" onClick={() => patchQ(q.id, { concepts: q.concepts.filter((x) => x.conceptId !== c.conceptId) })}>✕</button>
              </li>
            );
          })}
        </ul>
        <div className="mt-1 flex gap-1">
          <select className="field py-1 text-xs" value={newConcept} onChange={(e) => setNewConcept(e.target.value)}>
            <option value="">개념 선택…</option>
            {concepts.filter((c) => !q.concepts.some((x) => x.conceptId === c.id)).map((c) => <option key={c.id} value={c.id}>{c.unit} › {c.name} ({c.curriculum})</option>)}
          </select>
          <button className="btn-ghost px-2 py-1 text-xs" disabled={!newConcept} onClick={() => { patchQ(q.id, { concepts: [...q.concepts, { conceptId: newConcept, role: "core", rationale: "사용자 지정" }] }); setNewConcept(""); }}>추가</button>
        </div>
        {concepts.length === 0 && <p className="mt-1 text-xs text-slate-500">이 과목의 개념이 없습니다. <Link href="/curriculum" className="underline">교육과정 관리</Link>에서 개념을 추가하세요.</p>}
      </div>

      <RegionList regions={q.regions} onChange={onRegions} />
      {q.analysisText && (
        <details className="text-xs">
          <summary className="cursor-pointer text-slate-500">인식된 텍스트 보기 (검색·분석용, 출력에는 원본 이미지를 사용)</summary>
          <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2">{q.analysisText}</pre>
        </details>
      )}
      <div className="flex justify-end gap-2">
        {q.analysisStatus === "verified" ? (
          <button className="btn-ghost" onClick={() => patchQ(q.id, { analysisStatus: "review_required" })}>검토 필요로 되돌리기</button>
        ) : (
          <button className="btn-primary" disabled={!q.concepts.some((c) => c.role === "core") || !q.regions.length}
            onClick={() => patchQ(q.id, { analysisStatus: "verified", references: q.references.map((r) => ({ ...r, reviewStatus: "confirmed" })) })}>
            이 문항 확인 완료
          </button>
        )}
      </div>
    </div>
  );
}

function PassageEditor({ p, patchP, onDelete, onRegions, subject }: { p: Passage; patchP: (id: string, f: Partial<Passage>) => void; onDelete: () => void; onRegions: (r: SourceRegion[]) => void; subject: string }) {
  const { dataset } = useData();
  const works = dataset.works.filter((w) => !w.subject || w.subject === subject);
  return (
    <div className="card space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <p className="font-bold">공통 지문</p>
        <button className="text-xs text-red-600 underline" onClick={onDelete}>지문 삭제</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">원본 지시문 (그대로 보존)</label>
          <input className="field" value={p.instructionText ?? ""} onChange={(e) => patchP(p.id, { instructionText: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div>
            <label className="label">적용 시작 번호</label>
            <input className="field" type="number" value={p.instructionRange?.[0] ?? ""} onChange={(e) => patchP(p.id, { instructionRange: e.target.value ? [Number(e.target.value), p.instructionRange?.[1] ?? Number(e.target.value)] : undefined })} />
          </div>
          <div>
            <label className="label">끝 번호</label>
            <input className="field" type="number" value={p.instructionRange?.[1] ?? ""} onChange={(e) => p.instructionRange && patchP(p.id, { instructionRange: [p.instructionRange[0], Number(e.target.value)] })} />
          </div>
        </div>
        <div>
          <label className="label">지문 종류</label>
          <select className="field" value={p.passageType} onChange={(e) => patchP(p.id, { passageType: e.target.value as Passage["passageType"] })}>
            <option value="literature">문학 작품</option>
            <option value="textbook">교과서 본문</option>
            <option value="nonfiction">비문학·자료</option>
            <option value="external">외부 지문</option>
            <option value="dialogue">대화문</option>
          </select>
        </div>
        <div>
          <label className="label">작품 / 본문</label>
          <select className="field" value={p.workId ?? ""} onChange={(e) => patchP(p.id, { workId: e.target.value || undefined })}>
            <option value="">없음 / 모름</option>
            {works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
          </select>
        </div>
        <div>
          <label className="label">(가), (나) 표시</label>
          <input className="field" value={p.label ?? ""} onChange={(e) => patchP(p.id, { label: e.target.value || undefined })} />
        </div>
      </div>
      <p className="text-xs text-slate-500">지시문 범위를 바꾸면 문항의 연결은 문항 편집에서 직접 확인해 주세요.</p>
      <RegionList regions={p.regions} onChange={onRegions} />
    </div>
  );
}

function MaterialEditor({ m, patchM, onDelete, onRegions }: { m: Material; patchM: (id: string, f: Partial<Material>) => void; onDelete: () => void; onRegions: (r: SourceRegion[]) => void }) {
  return (
    <div className="card space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <p className="font-bold">보기·자료</p>
        <button className="text-xs text-red-600 underline" onClick={onDelete}>삭제</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">자료 유형</label>
          <select className="field" value={m.materialType} onChange={(e) => patchM(m.id, { materialType: e.target.value as Material["materialType"] })}>
            {["보기", "표", "그래프", "그림", "지도", "실험 자료", "수식", "공통 조건"].map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 pt-5 text-xs">
          <input type="checkbox" checked={m.isCommon} onChange={(e) => patchM(m.id, { isCommon: e.target.checked })} />
          여러 문항이 함께 쓰는 공통 자료
        </label>
        <label className="col-span-2 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={!!m.embeddedInQuestionId} onChange={(e) => patchM(m.id, { embeddedInQuestionId: e.target.checked ? m.embeddedInQuestionId ?? "embedded" : undefined })} />
          문항 영역 안에 이미 포함됨 (문제집에서 따로 출력하지 않음)
        </label>
      </div>
      <RegionList regions={m.regions} onChange={onRegions} />
    </div>
  );
}

function PaperMetaEditor({ paperId }: { paperId: string }) {
  const { user, update } = useData();
  const p = user.papers.find((x) => x.id === paperId)!;
  const set = (f: Partial<typeof p>) => update((d) => ({ ...d, papers: d.papers.map((x) => (x.id === paperId ? { ...x, ...f } : x)) }));
  const school = user.schools.find((s) => s.id === p.schoolId);
  return (
    <div className="card grid grid-cols-2 gap-2 p-3 text-xs sm:grid-cols-6">
      <div>
        <label className="label">학교</label>
        <p className="py-2">{school?.name ?? "미확인"}</p>
      </div>
      <div>
        <label className="label">과목</label>
        <p className="py-2">{subjectMeta(p.subject).label}</p>
      </div>
      <div>
        <label className="label">출제 연도</label>
        <input className="field" type="number" value={p.year ?? ""} onChange={(e) => set({ year: e.target.value ? Number(e.target.value) : null })} />
      </div>
      <div>
        <label className="label">학년</label>
        <input className="field" type="number" value={p.grade ?? ""} onChange={(e) => set({ grade: e.target.value ? Number(e.target.value) : null })} />
      </div>
      <div>
        <label className="label">시험 종류</label>
        <select className="field" value={p.examType ?? ""} onChange={(e) => set({ examType: (e.target.value || null) as ExamType | null })}>
          <option value="">미확인</option>
          {EXAM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </div>
      <div>
        <label className="label">교육과정</label>
        <select className="field" value={p.curriculum ?? ""} onChange={(e) => set({ curriculum: (e.target.value || null) as typeof p.curriculum })}>
          <option value="">미확인</option>
          <option value="2022">2022 개정</option>
          <option value="2015">2015 개정</option>
        </select>
      </div>
    </div>
  );
}

function TextEditor({ lines, source, confidence, onHover, onChange, onReanalyze }: {
  lines: { text: string; x: number; y: number; w: number; h: number; conf?: number }[];
  source: "pdf-text" | "ocr"; confidence?: number;
  onHover: (i: number | null) => void; onChange: (l: TextEditorProps["lines"]) => void; onReanalyze: () => void;
}) {
  const [onlyLow, setOnlyLow] = useState(false);
  const order = lines.map((l, i) => ({ l, i })).sort((a, b) => (a.l.x >= 0.47 ? 1 : 0) - (b.l.x >= 0.47 ? 1 : 0) || a.l.y - b.l.y);
  const low = lines.filter((l) => l.conf != null && l.conf < 70).length;
  return (
    <div className="card space-y-2 p-3 text-xs">
      <p className="text-slate-600">
        {source === "ocr" ? `OCR로 읽은 글자 · 평균 신뢰도 ${confidence != null ? Math.round(confidence) : "?"}% · 신뢰도 낮은 줄 ${low}개 (주황)` : "PDF에 들어 있는 글자 정보 (OCR 아님)"}
        <br />원본과 다른 글자를 고친 뒤 &lsquo;고친 글자로 다시 분석&rsquo;을 누르세요. 글자는 검색·분석에만 쓰이고 문제집에는 원본 이미지가 들어갑니다.
      </p>
      {source === "ocr" && (
        <label className="flex items-center gap-1"><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> 신뢰도 낮은 줄만 보기</label>
      )}
      <div className="max-h-[60vh] space-y-1 overflow-y-auto">
        {order.filter(({ l }) => !onlyLow || (l.conf != null && l.conf < 70)).map(({ l, i }) => (
          <div key={i} className="flex items-center gap-1" onMouseEnter={() => onHover(i)} onMouseLeave={() => onHover(null)}>
            <span className={`w-8 shrink-0 text-right ${l.conf != null && l.conf < 70 ? "font-bold text-orange-600" : "text-slate-400"}`}>{l.conf != null ? Math.round(l.conf) : ""}</span>
            <input className={`field px-2 py-1 text-xs ${l.conf != null && l.conf < 70 ? "border-orange-300 bg-orange-50" : ""}`} value={l.text}
              onFocus={() => onHover(i)}
              onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, text: e.target.value, conf: 100 } : x)))} />
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <button className="btn-primary" onClick={onReanalyze}>고친 글자로 다시 분석</button>
      </div>
    </div>
  );
}
type TextEditorProps = { lines: { text: string; x: number; y: number; w: number; h: number; conf?: number }[] };
