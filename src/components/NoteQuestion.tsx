"use client";

// 문제 그림 위에 펜으로 필기하고, 아래에 풀이 메모를 적는다. 이 브라우저에 자동 저장.
// 부모에서 key={q.id}로 써서 문항이 바뀌면 새로 시작한다.
import { useCallback, useEffect, useRef, useState } from "react";
import { QuestionPreview } from "@/components/QuestionPreview";
import { loadNote, saveNote, simplify, strokeHit, type Stroke, type Tool } from "@/lib/notes";
import type { Dataset, Question } from "@/lib/types";

const COLORS = [
  { c: "#111827", name: "검정" },
  { c: "#dc2626", name: "빨강" },
  { c: "#2563eb", name: "파랑" },
];
const HL = "#facc15";
const PEN_W = 0.004; // 가로 폭 대비
const HL_W = 0.022;

export function NoteQuestion({ ds, q }: { ds: Dataset; q: Question }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [memo, setMemo] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0].c);
  const [memoOpen, setMemoOpen] = useState(false);
  const [hist, setHist] = useState<Stroke[][]>([]);
  const live = useRef<Stroke | null>(null);
  const penSeen = useRef(false);
  const [saved, setSaved] = useState<"" | "saving" | "saved">("");
  // 문제 아래 빈 풀이 공간 (가로 폭 대비 높이), 크게 보기(화면 가득)
  const [space, setSpace] = useState(0);
  const [big, setBig] = useState(false);
  // 크게 보기에서 확대 (휴대폰처럼 화면이 좁을 때 문제 글자를 키워 쓰기)
  const [zoom, setZoom] = useState(1);

  // 불러오기
  useEffect(() => {
    let alive = true;
    loadNote(q.id).then((n) => {
      if (!alive) return;
      if (n) {
        setStrokes(n.strokes);
        setMemo(n.memo);
        setSpace(n.space ?? 0);
        if (n.memo) setMemoOpen(true);
      }
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [q.id]);

  // 자동 저장 (조금 기다렸다가)
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      setSaved("saving");
      saveNote(q.id, { strokes, memo, space, updatedAt: new Date().toISOString() }).then(() => setSaved("saved"));
    }, 600);
    return () => clearTimeout(t);
  }, [strokes, memo, space, loaded, q.id]);

  // 크게 보기에서 Esc로 닫기
  useEffect(() => {
    if (!big) return;
    // 크게 보기 동안 화면 아래 '이전·다음' 막대 등을 숨김 (globals.css)
    document.body.dataset.noteBig = "1";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBig(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      delete document.body.dataset.noteBig;
    };
  }, [big]);
  const startDrawing = () => {
    setDrawing(true);
    if (!space) setSpace(0.8); // 처음 필기할 때 문제 아래에 풀이 공간을 붙여 준다
  };

  // 그리기
  const redraw = useCallback(() => {
    const cv = canvas.current, box = wrap.current;
    if (!cv || !box) return;
    const W = box.clientWidth, H = box.clientHeight, dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
    }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const all = live.current ? [...strokes, live.current] : strokes;
    for (const s of all) {
      if (s.pts.length < 2) continue;
      g.globalAlpha = s.tool === "hl" ? 0.35 : 1;
      g.strokeStyle = s.color;
      g.lineWidth = s.w * W;
      g.lineCap = s.tool === "hl" ? "butt" : "round";
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(s.pts[0] * W, s.pts[1] * W);
      for (let i = 2; i < s.pts.length; i += 2) g.lineTo(s.pts[i] * W, s.pts[i + 1] * W);
      if (s.pts.length === 2) g.lineTo(s.pts[0] * W + 0.01, s.pts[1] * W);
      g.stroke();
    }
    g.globalAlpha = 1;
  }, [strokes]);

  useEffect(() => {
    redraw();
    const box = wrap.current;
    if (!box) return;
    // 문제 그림이 늦게 뜨거나 화면 폭이 바뀌면 다시 그린다
    const ro = new ResizeObserver(() => redraw());
    ro.observe(box);
    return () => ro.disconnect();
  }, [redraw]);

  const pos = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width];
  };
  const commit = (next: Stroke[]) => {
    setHist((h) => [...h.slice(-40), strokes]);
    setStrokes(next);
  };
  const erasing = useRef(false);

  const down = (e: React.PointerEvent) => {
    if (!drawing) return;
    if (e.pointerType === "pen") penSeen.current = true;
    // 펜(애플펜슬 등)을 쓰는 기기에서는 손바닥·손가락 터치는 무시
    if (e.pointerType === "touch" && penSeen.current) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    if (tool === "eraser") {
      erasing.current = true;
      setHist((h) => [...h.slice(-40), strokes]);
      setStrokes((s) => s.filter((st) => !strokeHit(st, x, y, 0.015)));
      return;
    }
    if (tool === "move") return;
    live.current = { tool, color: tool === "hl" ? HL : color, w: tool === "hl" ? HL_W : PEN_W, pts: [x, y] };
    redraw();
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing) return;
    if (e.pointerType === "touch" && penSeen.current) return;
    const [x, y] = pos(e);
    if (erasing.current) {
      setStrokes((s) => s.filter((st) => !strokeHit(st, x, y, 0.015)));
      return;
    }
    if (!live.current) return;
    // 빠르게 그을 때 빠진 점까지
    const evs = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
    const r = wrap.current!.getBoundingClientRect();
    if (evs.length > 1) for (const ev of evs) live.current.pts.push((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.width);
    else live.current.pts.push(x, y);
    redraw();
  };
  const up = () => {
    erasing.current = false;
    const s = live.current;
    live.current = null;
    if (s) commit([...strokes, { ...s, pts: simplify(s.pts) }]);
  };

  const undo = () => {
    const prev = hist[hist.length - 1];
    if (!prev) return;
    setHist(hist.slice(0, -1));
    setStrokes(prev);
  };

  return (
    <div className={big ? "fixed inset-0 z-50 space-y-2 overflow-auto bg-white px-3 pb-10" : "space-y-2"}>
      {/* 필기 도구 */}
      <div className={`flex flex-wrap items-center gap-1.5 ${drawing ? `sticky ${big ? "left-0 top-0 mx-auto max-w-5xl" : "top-14"} z-10 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-sm backdrop-blur` : ""}`}>
        {!drawing ? (
          <>
            <button className="btn-ghost px-3 py-1.5 text-xs" onClick={startDrawing}>✎ 필기하기</button>
            <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => { setBig(true); startDrawing(); }}>⛶ 크게 필기</button>
            <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setMemoOpen(!memoOpen)}>📝 풀이 메모{memo.trim() ? " ●" : ""}</button>
            {strokes.length > 0 && <span className="text-[11px] text-slate-500">필기 {strokes.length}획 저장됨</span>}
          </>
        ) : (
          <>
            {COLORS.map((c) => (
              <button key={c.c} title={c.name} aria-label={`${c.name} 펜`} onClick={() => { setTool("pen"); setColor(c.c); }}
                className={`h-8 w-8 rounded-full border-2 ${tool === "pen" && color === c.c ? "border-emerald-500 ring-2 ring-emerald-200" : "border-white"}`} style={{ background: c.c }} />
            ))}
            <ToolBtn on={tool === "hl"} onClick={() => setTool("hl")}>형광펜</ToolBtn>
            <ToolBtn on={tool === "eraser"} onClick={() => setTool("eraser")}>지우개</ToolBtn>
            <ToolBtn on={tool === "move"} onClick={() => setTool("move")}>✋ 이동</ToolBtn>
            <ToolBtn onClick={undo} disabled={!hist.length}>되돌리기</ToolBtn>
            <ToolBtn onClick={() => strokes.length && confirmClear() && commit([])}>모두 지우기</ToolBtn>
            <ToolBtn onClick={() => setSpace((v) => Math.min(4, Math.round((v + 0.5) * 10) / 10))}>+ 풀이 공간</ToolBtn>
            {space > 0 && <ToolBtn onClick={() => setSpace((v) => Math.max(0, Math.round((v - 0.5) * 10) / 10))}>− 공간</ToolBtn>}
            <ToolBtn on={big} onClick={() => { setBig(!big); setZoom(1); }}>{big ? "작게" : "⛶ 크게"}</ToolBtn>
            {big && (
              <span className="flex items-center gap-0.5 text-xs">
                <ToolBtn onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1}>－</ToolBtn>
                <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
                <ToolBtn onClick={() => setZoom((z) => Math.min(3, z + 0.5))} disabled={zoom >= 3}>＋</ToolBtn>
              </span>
            )}
            <button className="btn-primary ml-auto px-3 py-1.5 text-xs" onClick={() => { setDrawing(false); setBig(false); setZoom(1); }}>필기 끝</button>
          </>
        )}
      </div>

      <div className={big ? "mx-auto max-w-5xl" : ""}><QuestionPreview ds={ds} q={q} part="refs" /></div>
      <div ref={wrap} className={`relative ${big ? (zoom > 1 ? "[&>div]:max-w-none" : "mx-auto max-w-5xl [&>div]:max-w-none") : "mx-auto max-w-2xl"}`}
        style={big && zoom > 1 ? { width: `${zoom * 100}%` } : undefined}>
        <QuestionPreview ds={ds} q={q} part="question" />
        {space > 0 && (
          // 풀이 공간: 옅은 줄이 있는 빈 칸 (높이는 가로 폭 대비라 화면 크기가 바뀌어도 필기가 그대로 맞음)
          <div className="mt-2 rounded border border-dashed border-slate-300"
            style={{ paddingBottom: `${space * 100}%`, backgroundImage: "repeating-linear-gradient(to bottom, transparent 0 31px, #e2e8f0 31px 32px)" }} />
        )}
        <canvas
          ref={canvas}
          className={`absolute left-0 top-0 ${drawing && tool !== "move" ? "cursor-crosshair" : "pointer-events-none"}`}
          style={{ touchAction: drawing && tool !== "move" ? "none" : "auto" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={(e) => e.buttons === 0 && up()}
        />
      </div>
      {drawing && <p className="text-center text-[11px] text-slate-500">아래 줄 칸에 풀이를 쓰고, 모자라면 &lsquo;+ 풀이 공간&rsquo;을 누르세요. 필기 중에 화면을 옮기려면 &lsquo;✋ 이동&rsquo;을 누른 뒤 밀고, 다시 펜을 고르세요.</p>}

      {memoOpen && (
        <div className={`mx-auto ${big ? "max-w-5xl" : "max-w-2xl"}`}>
          <textarea
            className="field min-h-28 text-sm"
            placeholder="내 풀이, 헷갈린 점, 외울 것 등을 적어 두세요. 자동으로 저장됩니다."
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />
        </div>
      )}
      {saved === "saved" && (strokes.length > 0 || memo.trim()) && <p className="text-right text-[10px] text-slate-400">이 기기에 저장됨</p>}
    </div>
  );
}

function confirmClear() {
  return window.confirm("이 문제의 필기를 모두 지울까요? (되돌리기로 살릴 수 있어요)");
}

function ToolBtn({ on, onClick, disabled, children }: { on?: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button disabled={disabled} onClick={onClick}
      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
      {children}
    </button>
  );
}
