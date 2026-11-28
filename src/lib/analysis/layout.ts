// 시험지 구조 분석 (기획서 7장, 8장) — 규칙 기반.
// 입력: 페이지별 텍스트 줄과 위치(PDF 텍스트 또는 OCR 결과, 0~1 정규화 좌표)
// 출력: 지문·자료·문항과 원본 영역 좌표, 연결 관계, 검토 사유
// 불확실한 것은 추측해서 확정하지 않고 reviewNotes 와 needs_review 로 남긴다.

import type { Concept, Material, OcrLine, Passage, Question, QuestionReference, SourceRegion, Work } from "../types";

export interface PageInput {
  index: number;
  lines: OcrLine[];
  meanConfidence?: number;
}

export interface LayoutResult {
  passages: Passage[];
  materials: Material[];
  questions: Question[];
  privacy: Record<number, SourceRegion[]>;
  paperNotes: string[];
  unknownWorkTitles: string[];
}

interface PLine extends OcrLine {
  page: number;
  col: number; // 0 왼쪽, 1 오른쪽, -1 전체 폭
  colX0: number;
  colX1: number;
}

const RE_RANGE = /^\s*[\[［(]\s*(\d{1,2})\s*[~∼～〜\-–—]\s*(\d{1,2})\s*[\]］)]/;
const RE_Q = /^\s*(\d{1,2})\s*[.．。)]\s*(?=\S)/;
const RE_ESSAY = /^\s*[\[<〈(［]?\s*서\s*술\s*형\s*(\d{1,2})\s*[\]>〉)］.]?/;
const RE_LOOSE_INSTR = /^\s*다음\s*(글|자료|그래프|표|그림|실험|대화|\(가\))[^.?]*(물음에\s*답|답하시오)/;
const RE_BOGI = /[<〈＜《]\s*보\s*기\s*[>〉＞》]/;
const RE_CHOICE = /[①②③④⑤]/;
const RE_REF = /(윗\s*글|위\s*글|위의\s*글|위\s*자료|위의\s*자료|위\s*그래프|위\s*표|위\s*그림|위\s*실험|위\s*대화|\(\s*[가나다라]\s*\))/;
const RE_PRIVACY = /(성\s*명|이\s*름|학\s*번|반\s*[:：]?\s*번|수\s*험\s*번\s*호)/;
const RE_FOOTER = /^\s*[-–]?\s*\d{1,2}\s*[-–]?\s*$|^\s*\d{1,2}\s*\/\s*\d{1,2}\s*$/;
const RE_DEP = /(\d{1,2})\s*번\s*(에서|의)\s*(구한|얻은|결과|답|값)/g;
const RE_TITLE = /「\s*([^」]{1,40})\s*」|『\s*([^』]{1,40})\s*』/g;
const KO_COUNT: Record<string, number> = { 두: 2, 세: 3, 네: 4, 다섯: 5 };

const COL_BOTTOM = 0.965;

/** 2단 시험지인지 판단하고 각 줄을 단에 배정한다. */
export function assignColumns(page: PageInput): PLine[] {
  const ls = page.lines.filter((l) => l.text.trim());
  const rightStarts = ls.filter((l) => l.x >= 0.47);
  const leftNarrow = ls.filter((l) => l.x < 0.47 && l.x + l.w <= 0.56);
  const twoCol = ls.length >= 6 && rightStarts.length >= Math.max(3, ls.length * 0.15) && leftNarrow.length >= 3;
  let boundary = 0.5;
  if (twoCol) {
    const leftMaxEnd = Math.max(...leftNarrow.map((l) => l.x + l.w));
    const rightMin = Math.min(...rightStarts.map((l) => l.x));
    boundary = Math.min(Math.max((leftMaxEnd + rightMin) / 2, 0.45), 0.55);
  }
  return ls.map((l) => {
    if (!twoCol) return { ...l, page: page.index, col: 0, colX0: 0, colX1: 1 };
    if (l.x < boundary && l.x + l.w > boundary + 0.05) return { ...l, page: page.index, col: -1, colX0: 0, colX1: 1 };
    return l.x >= boundary - 0.01
      ? { ...l, page: page.index, col: 1, colX0: boundary, colX1: 1 }
      : { ...l, page: page.index, col: 0, colX0: 0, colX1: boundary };
  });
}

/** 단별 읽기 순서: 페이지 → (상단 전체폭) → 왼쪽 단 → 오른쪽 단 → (하단 전체폭) */
export function readingOrder(pages: PageInput[]): PLine[] {
  const out: PLine[] = [];
  for (const p of [...pages].sort((a, b) => a.index - b.index)) {
    const ls = assignColumns(p);
    const cols = ls.filter((l) => l.col >= 0);
    const firstColY = cols.length ? Math.min(...cols.map((l) => l.y)) : 1;
    // 사진이 약간 기울어도 상단 전체폭 줄(제목·구분선)을 머리글로 보도록 여유를 둔다
    const top = ls.filter((l) => l.col === -1 && l.y < firstColY + 0.03).sort((a, b) => a.y - b.y);
    const bottom = ls.filter((l) => l.col === -1 && l.y >= firstColY + 0.03).sort((a, b) => a.y - b.y);
    out.push(...top, ...cols.filter((l) => l.col === 0).sort((a, b) => a.y - b.y), ...cols.filter((l) => l.col === 1).sort((a, b) => a.y - b.y), ...bottom);
  }
  return out;
}

type Block =
  | { kind: "header"; lines: PLine[] }
  | { kind: "passage"; lines: PLine[]; range?: [number, number]; countHint?: number; loose: boolean }
  | { kind: "question"; lines: PLine[]; number: number; label: string; essay: boolean };

export function analyzeLayout(
  paperId: string,
  pages: PageInput[],
  ctx: { concepts?: Concept[]; works?: Work[] } = {},
): LayoutResult {
  const lines = readingOrder(pages);
  const paperNotes: string[] = [];
  const privacy: Record<number, SourceRegion[]> = {};

  // 1) 개인정보 줄 (첫 페이지 상단)과 바닥글 분리
  const body: PLine[] = [];
  const footerTop: Record<number, number> = {};
  for (const l of lines) {
    if (l.page === Math.min(...pages.map((p) => p.index)) && l.y < 0.25 && RE_PRIVACY.test(l.text)) {
      (privacy[l.page] ??= []).push({ page: l.page, x: Math.max(0, l.x - 0.01), y: Math.max(0, l.y - 0.005), width: Math.min(1, l.colX1 - l.x + 0.01), height: l.h + 0.01 });
    }
    if (l.y > 0.88 && RE_FOOTER.test(l.text)) {
      footerTop[l.page] = Math.min(footerTop[l.page] ?? 1, l.y);
      continue;
    }
    if (RE_PRIVACY.test(l.text) && l.y < 0.25) continue; // 이름·학번 칸은 문항 영역에 넣지 않는다
    if (l.col === -1 && l.y < 0.08 && l.page !== Math.min(...pages.map((p) => p.index))) continue; // 2쪽부터의 머리글
    body.push(l);
  }

  // 2) 블록 나누기
  const blocks: Block[] = [{ kind: "header", lines: [] }];
  let expected = 1;
  for (const l of body) {
    const t = l.text.trim();
    const range = t.match(RE_RANGE);
    const essay = t.match(RE_ESSAY);
    const q = t.match(RE_Q);
    const cur = blocks[blocks.length - 1];
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      if (a <= b && b - a < 10) {
        blocks.push({ kind: "passage", lines: [l], range: [a, b], loose: false });
        continue;
      }
    }
    if (essay && t.length > 4) {
      const n = Number(essay[1]);
      blocks.push({ kind: "question", lines: [l], number: 100 + n, label: `서술형 ${n}`, essay: true });
      continue;
    }
    if (q) {
      const n = Number(q[1]);
      // 번호가 앞 번호 다음이거나 크게 벗어나지 않을 때만 새 문항으로 인정 (본문 속 '3. ' 같은 오인 방지)
      const plausible = n >= 1 && n <= 60 && n >= expected - 1 && n <= expected + 3;
      const inPassageHead = cur.kind === "passage" && cur.lines.length <= 1;
      if (plausible && !inPassageHead) {
        blocks.push({ kind: "question", lines: [l], number: n, label: `${n}`, essay: false });
        expected = n + 1;
        continue;
      }
    }
    if (RE_LOOSE_INSTR.test(t) && cur.kind !== "passage") {
      const m = t.match(/(두|세|네|다섯)\s*물음/);
      blocks.push({ kind: "passage", lines: [l], loose: true, countHint: m ? KO_COUNT[m[1]] : undefined });
      continue;
    }
    cur.lines.push(l);
  }

  // 3) 영역 좌표 계산: 같은 페이지·단에서 다음 블록 시작 직전까지 (그림·그래프 포함되도록)
  const firstLineOfBlock = new Map<PLine, number>();
  blocks.forEach((b, i) => b.lines.forEach((l) => firstLineOfBlock.set(l, i)));
  const regionsOf = (bi: number): SourceRegion[] => {
    const b = blocks[bi];
    const groups = new Map<string, PLine[]>();
    for (const l of b.lines) {
      const k = `${l.page}:${l.col}`;
      (groups.get(k) ?? groups.set(k, []).get(k)!).push(l);
    }
    const regs: SourceRegion[] = [];
    let order = 0;
    for (const [, ls] of groups) {
      const top = Math.min(...ls.map((l) => l.y));
      const lastBottom = Math.max(...ls.map((l) => l.y + l.h));
      const { page, col, colX0, colX1 } = ls[0];
      // 같은 페이지·단에서 이 블록 뒤에 오는 다른 블록의 첫 줄
      const next = body
        .filter((l) => l.page === page && l.col === col && l.y > lastBottom - 0.001 && (firstLineOfBlock.get(l) ?? -1) > bi)
        .sort((a, c) => a.y - c.y)[0];
      const bottom = next ? next.y - 0.004 : col === -1 ? lastBottom + 0.01 : Math.min(COL_BOTTOM, (footerTop[page] ?? 1) - 0.006);
      const pad = 0.008;
      // 단 구분선이 들어가지 않도록 경계에서 조금 띄운다
      const x = Math.max(0, colX0 + (col === 1 ? 0.01 : 0.02));
      const x1 = Math.min(1, colX1 - (col === 0 ? 0.01 : 0.02));
      regs.push({ page, x, y: Math.max(0, top - pad), width: x1 - x, height: Math.max(0.01, Math.min(1, bottom) - Math.max(0, top - pad)), order: order++ });
    }
    return regs;
  };

  const passages: Passage[] = [];
  const materials: Material[] = [];
  const questions: Question[] = [];
  const unknownTitles = new Set<string>();
  const passageMeta: { passage: Passage; block: Extract<Block, { kind: "passage" }>; linked: number }[] = [];
  let lastPassage: (typeof passageMeta)[number] | null = null;
  const seenNumbers = new Map<number, Question>();

  blocks.forEach((b, bi) => {
    if (b.kind === "header") return;
    const text = b.lines.map((l) => l.text).join("\n");
    const lowConf = b.lines.some((l) => l.conf != null && l.conf < 60);

    if (b.kind === "passage") {
      const id = `${paperId}-P${passages.length + 1}`;
      const firstLine = b.lines[0].text.trim();
      const { workId, titles } = findWork(text, ctx.works ?? []);
      titles.forEach((t) => !workId && unknownTitles.add(t));
      const passage: Passage = {
        id, examPaperId: paperId, passageType: "nonfiction", workId, isCommon: true,
        instructionText: firstLine, instructionRange: b.range, previewText: text.slice(0, 400), regions: regionsOf(bi),
        instructionRegion: { page: b.lines[0].page, x: b.lines[0].x - 0.005, y: b.lines[0].y - 0.004, width: b.lines[0].w + 0.01, height: b.lines[0].h + 0.008 },
      };
      if (workId) passage.passageType = "literature";
      passages.push(passage);
      const meta = { passage, block: b, linked: 0 };
      passageMeta.push(meta);
      lastPassage = meta;
      return;
    }

    // 문항
    const id = `${paperId}-Q${b.label.replace(/\s/g, "")}`;
    const notes: string[] = [];
    const refs: QuestionReference[] = [];
    const n = b.number;

    // 공통 지문 연결
    const ranged = passageMeta.filter((m) => m.block.range && n >= m.block.range[0] && n <= m.block.range[1]);
    for (const m of ranged) {
      refs.push({ targetType: "passage", targetId: m.passage.id, required: true, reviewStatus: "confirmed", rationale: `지시문 ${m.passage.instructionText?.match(RE_RANGE)?.[0] ?? ""}의 적용 범위` });
      m.linked++;
    }
    if (!ranged.length && lastPassage && !lastPassage.block.range) {
      const lp: (typeof passageMeta)[number] = lastPassage;
      const hint = lp.block.countHint;
      if (hint && lp.linked < hint) {
        refs.push({ targetType: "passage", targetId: lp.passage.id, required: true, reviewStatus: "confirmed", rationale: `지시문의 '${hint}' 물음 표현` });
        lp.linked++;
      } else if (lp.linked === 0 || RE_REF.test(text)) {
        refs.push({ targetType: "passage", targetId: lp.passage.id, required: true, reviewStatus: "needs_review", rationale: "지시문에 범위 표시가 없어 위치·참조 표현으로 추정" });
        lp.linked++;
        notes.push("공통 지문 연결 범위가 명확하지 않습니다.");
      }
    }
    if (!refs.length && RE_REF.test(text)) {
      if (lastPassage) {
        refs.push({ targetType: "passage", targetId: lastPassage.passage.id, required: true, reviewStatus: "needs_review", rationale: "'윗글/위 자료' 참조 표현으로 직전 지문에 연결 (추정)" });
      }
      notes.push("지문·자료를 참조하지만 연결 범위가 명확하지 않습니다.");
    }

    // 문항 속 <보기>
    const bogiIdx = b.lines.findIndex((l) => RE_BOGI.test(l.text));
    if (bogiIdx >= 0 && bogiIdx < b.lines.length - 1) {
      const after = b.lines.slice(bogiIdx);
      const end = after.findIndex((l, i) => i > 0 && /^\s*[①②③④⑤]/.test(l.text));
      const bl = end > 0 ? after.slice(0, end) : after;
      const mid = `${paperId}-B${b.label.replace(/\s/g, "")}`;
      const top = Math.min(...bl.map((l) => l.y));
      const bottom = Math.max(...bl.map((l) => l.y + l.h));
      const f = bl[0];
      materials.push({
        id: mid, examPaperId: paperId, materialType: "보기", isCommon: false, embeddedInQuestionId: id,
        previewText: bl.map((l) => l.text).join("\n").slice(0, 300),
        regions: [{ page: f.page, x: f.colX0 + 0.02, y: top - 0.006, width: f.colX1 - f.colX0 - 0.04, height: bottom - top + 0.012 }],
      });
      refs.push({ targetType: "material", targetId: mid, required: true, reviewStatus: "confirmed", rationale: "문항 안의 <보기>" });
    }

    // 선택지 확인
    const isMC = RE_CHOICE.test(text) && !b.essay;
    if (isMC) {
      const missing = ["①", "②", "③", "④"].filter((c) => !text.includes(c));
      if (missing.length) notes.push(`선택지 ${missing.join("")}를 인식하지 못했습니다. 누락 여부를 확인해 주세요.`);
    }

    // 선행 문항
    const deps: number[] = [];
    for (const m of text.matchAll(RE_DEP)) if (Number(m[1]) !== n) deps.push(Number(m[1]));

    if (lowConf) notes.push("글자 인식 신뢰도가 낮은 줄이 있습니다. 원본과 비교해 주세요.");
    const pageSet = new Set(b.lines.map((l) => l.page));
    if (pageSet.size > 1) notes.push("문항이 여러 페이지에 걸쳐 있습니다. 연결된 영역을 확인해 주세요.");

    const q: Question = {
      id, examPaperId: paperId, originalNumber: n, displayNumber: b.label, questionType: b.essay ? "서술형" : isMC ? "객관식" : "미분류",
      format: isMC ? "multiple_choice" : "written", previewText: text.slice(0, 300), analysisText: text,
      originalAnswer: null, analysisStatus: "review_required", references: refs, concepts: suggestConcepts(text, ctx.concepts ?? []),
      prerequisiteQuestionIds: [], regions: regionsOf(bi), reviewNotes: notes,
      _deps: deps,
    } as Question & { _deps: number[] };

    const dup = seenNumbers.get(n);
    if (dup) {
      notes.push(`문항 번호 ${b.label}가 중복 인식되었습니다.`);
      dup.reviewNotes = [...(dup.reviewNotes ?? []), `문항 번호 ${b.label}가 중복 인식되었습니다.`];
      q.id = `${id}-dup${questions.length}`;
    }
    seenNumbers.set(n, q);
    questions.push(q);
  });

  // 선행 문항 ID 연결
  for (const q of questions as (Question & { _deps?: number[] })[]) {
    for (const d of q._deps ?? []) {
      const pq = seenNumbers.get(d);
      if (pq) q.prerequisiteQuestionIds.push(pq.id);
      else (q.reviewNotes ??= []).push(`${d}번 문항을 참조하지만 해당 문항을 찾지 못했습니다.`);
    }
    delete q._deps;
    q.reviewNotes!.push(q.concepts.length ? "핵심 개념은 키워드로 자동 제안된 것입니다. 확인해 주세요." : "핵심 출제 개념을 지정해 주세요.");
  }

  // 지시문 범위 안의 번호가 실제로 있는지
  for (const m of passageMeta) {
    if (m.block.range) {
      const [a, c] = m.block.range;
      for (let k = a; k <= c; k++) if (!seenNumbers.has(k)) paperNotes.push(`지시문 [${a}~${c}]의 ${k}번 문항을 찾지 못했습니다.`);
    } else if (m.linked === 0) {
      paperNotes.push(`'${m.passage.instructionText}' 지시문에 연결된 문항을 찾지 못했습니다.`);
    }
  }
  // 번호 연속성
  const nums = questions.map((q) => q.originalNumber).filter((x) => x < 100);
  if (nums.length) {
    const max = Math.max(...nums);
    const missing = [];
    for (let k = 1; k <= max; k++) if (!seenNumbers.has(k)) missing.push(k);
    if (missing.length) paperNotes.push(`문항 번호 ${missing.join(", ")}번을 찾지 못했습니다. 인식 오류 또는 누락일 수 있습니다.`);
  } else {
    paperNotes.push("문항 번호를 하나도 찾지 못했습니다. 검토 화면에서 직접 영역을 지정해 주세요.");
  }
  for (const p of pages) if (p.meanConfidence != null && p.meanConfidence < 55) paperNotes.push(`${p.index}쪽은 사진이 흐릿하거나 인식률이 낮습니다. 재업로드 또는 수동 수정을 권장합니다.`);

  return { passages, materials, questions, privacy, paperNotes, unknownWorkTitles: [...unknownTitles] };
}

export function findWork(text: string, works: Work[]) {
  const titles: string[] = [];
  for (const m of text.matchAll(RE_TITLE)) titles.push((m[1] ?? m[2]).trim());
  const norm = (s: string) => s.replace(/[\s「」『』()（）]/g, "").replace(/예시작품[A-Z]/g, "");
  for (const w of works) {
    const names = [w.title, ...(w.aliases ?? [])].map(norm).filter((x) => x.length >= 2);
    if (titles.some((t) => names.includes(norm(t))) || names.some((nm) => nm.length >= 3 && norm(text).includes(nm))) {
      return { workId: w.id, titles };
    }
  }
  return { workId: undefined, titles };
}

/** 개념 이름·키워드가 문항 텍스트에 나오면 핵심 개념 후보로 제안 (확정 아님) */
export function suggestConcepts(text: string, concepts: Concept[]) {
  const t = text.replace(/\s/g, "");
  return concepts
    .filter((c) => c.curriculum === "2022" || c.userDefined)
    .filter((c) => [c.name, ...(c.keywords ?? [])].some((k) => k.replace(/\s/g, "").length >= 2 && t.includes(k.replace(/\s/g, ""))))
    .slice(0, 3)
    .map((c) => ({ conceptId: c.id, role: "core" as const, rationale: "키워드 일치 (자동 제안)" }));
}

/** 정답표 텍스트에서 '1 ③ 2 ⑤' / '1. ③' 형태만 읽는다. 읽지 못한 번호는 비워 둔다. */
export function parseAnswerSheet(text: string): Map<number, string> {
  const out = new Map<number, string>();
  const re = /(\d{1,2})\s*[.)번:]?\s*([①②③④⑤])/g;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1]);
    if (!out.has(n)) out.set(n, m[2]);
  }
  return out;
}
