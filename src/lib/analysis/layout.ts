// 시험지 구조 분석 (기획서 7장, 8장) — 규칙 기반.
// 입력: 페이지별 텍스트 줄과 위치(PDF 텍스트 또는 OCR 결과, 0~1 정규화 좌표)
// 출력: 지문·자료·문항과 원본 영역 좌표, 연결 관계, 검토 사유
// 불확실한 것은 추측해서 확정하지 않고 reviewNotes 와 needs_review 로 남긴다.

import type { Concept, Material, OcrLine, Passage, Question, QuestionReference, SourceRegion, Work } from "../types";

export interface PageInput {
  index: number;
  lines: OcrLine[];
  meanConfidence?: number;
  hLines?: HLine[]; // 페이지 이미지에서 찾은 가로선 (보기 상자 테두리 등)
}

/** 가로선 (0~1 정규화) */
export interface HLine {
  y: number;
  x0: number;
  x1: number;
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

const RE_RANGE = /^\s*[\[［(]\s*(\d{1,3})\s*[~∼～〜\-–—]\s*(\d{1,3})\s*[\]］)]/;
// '2.7~3.3' 같은 소수는 문항 번호가 아니다
const RE_Q = /^\s*(\d{1,3})\s*([.．。)])(?!\d)\s*(?=\S)/;
const RE_QUESTION_LIKE = /\?|？|\[\s*\d+(\.\d+)?\s*점\s*\]|것은|고르|시오|하시오|쓰시오/;
const RE_ESSAY = /^\s*[\[<〈(［]?\s*(서\s*술\s*형|서\s*답\s*형|논\s*술\s*형|단\s*답\s*형)\s*(\d{1,2})\s*[\]>〉)］.]?/;
const DASH = "[~∼～〜\\-–—]";
const RE_ESSAY_HEAD = /^\s*[<〈(\[［]\s*(서\s*답\s*형|서\s*술\s*형|단\s*답\s*형|논\s*술\s*형)\s*(?:문\s*항|문\s*제)?\s*[>〉)\]］]\s*$/;
const RE_INSTR_MIXED = new RegExp(`^\\s*[\\[［(]\\s*(?:(?:선택형|객관식)\\s*(\\d{1,2})(?:\\s*${DASH}\\s*(\\d{1,2}))?)?\\s*,?\\s*(?:(?:서답형|서술형|논술형|단답형)\\s*(\\d{1,2})(?:\\s*${DASH}\\s*(\\d{1,2}))?)?\\s*[\\]］)]`);
const RE_INSTR_NUMW = new RegExp(`^\\s*[\\[［(]\\s*(\\d{1,2})(?:\\s*${DASH}\\s*(\\d{1,2}))?\\s*,\\s*(?:서답형|서술형|논술형|단답형)\\s*(\\d{1,2})(?:\\s*${DASH}\\s*(\\d{1,2}))?\\s*[\\]］)]`);
/** 지시문 범위: [1~3], [선택형 1~6, 서답형 1~3], [서답형 2] 등 */
export function parseInstruction(t: string): { range?: [number, number]; writtenRange?: [number, number] } | null {
  // '[24] 다음 글을 읽고 물음에 답하시오.'처럼 한 문항짜리 지시문 ('[1] 이생은…' 같은 본문 속 번호는 제외)
  const single = t.match(/^\s*\*?\s*[[［]\s*(\d{1,3})\s*[\]］]\s*(.*)$/);
  if (single && /다음|아래|위/.test(single[2]) && /답하시오|물음/.test(single[2])) return { range: [Number(single[1]), Number(single[1])] };
  const plain = t.match(RE_RANGE);
  if (plain) {
    const a = Number(plain[1]);
    const b = Number(plain[2]);
    return a <= b && b - a < 15 ? { range: [a, b] } : null;
  }
  let m = t.match(RE_INSTR_MIXED);
  // '[10, 서답형2] 다음 글을 읽고…'처럼 선택형 번호에 '선택형'이라는 말이 없는 형식
  const nw = t.match(RE_INSTR_NUMW);
  if ((!m || (!m[1] && !m[3])) && nw) m = nw;
  // '※ 다음 글을 읽고 물음에 답하시오. (선택형 4-6)'처럼 범위가 끝 괄호에 있는 형식
  if ((!m || (!m[1] && !m[3])) && /^\s*※?\s*(다음|<\s*보\s*기|\[\s*보\s*기|위)/.test(t)) {
    const tail = t.match(new RegExp(`[(（]\\s*(?:(?:선택형|객관식)\\s*(\\d{1,2})(?:\\s*${DASH}\\s*(\\d{1,2}))?)?\\s*,?\\s*(?:(?:서답형|서술형|논술형|단답형)\\s*(\\d{1,2})(?:\\s*${DASH}\\s*(\\d{1,2}))?)?\\s*[)）]\\s*$`));
    if (tail && (tail[1] || tail[3])) m = tail;
    else {
      const nums = t.match(/(\d{1,3})\s*번\s*(?:과|와|,|~|∼|～|-|부터)\s*(\d{1,3})\s*번/);
      if (nums && /물음|답하시오/.test(t)) return { range: [Number(nums[1]), Number(nums[2])] };
    }
  }
  if (!m || (!m[1] && !m[3])) return null;
  // '[서술형 1] 이차정사각행렬…'처럼 서답형 문항 번호표는 지시문이 아니다 (범위도 '다음 … 물음' 같은 말도 없을 때)
  if (!m[1] && !m[4] && !/물음/.test(t.slice(m[0].length))) return null;
  const out: { range?: [number, number]; writtenRange?: [number, number] } = {};
  if (m[1]) out.range = [Number(m[1]), Number(m[2] ?? m[1])];
  if (m[3]) out.writtenRange = [Number(m[3]), Number(m[4] ?? m[3])];
  if (out.range && (out.range[0] > out.range[1] || out.range[1] - out.range[0] >= 15)) return null;
  return out;
}
const RE_LOOSE_INSTR = /^\s*다음\s*(글|자료|그래프|표|그림|실험|대화|\(가\))[^.?]*(물음에\s*답|답하시오)/;
// <보기> 표시: 괄호 모양이 여러 가지이고 OCR이 괄호를 다른 글자로 읽는 경우도 있다
const RE_BOGI_AT_START = /^\s*[-─━=~·]*\s*[<〈＜《(（[［【「く{]?\s*보\s*기\s*[>〉＞》)）\]］】」}]?\s*[-─━=~·]*\s*/;
/** 보기 상자의 제목 줄인지: '<보기>'만 있거나 바로 내용이 오는 줄. '<보기>를 참고할 때' 같은 문장 속 언급은 제외 */
export function isBogiLabel(t: string) {
  const m = t.match(RE_BOGI_AT_START);
  if (!m) return false;
  const rest = t.slice(m[0].length);
  return !/^(를|을|에서|에|의|와|과|로|는|은|처럼|대로|같이|중|에서)/.test(rest);
}
const RE_GANADA_ITEM = /^\s*[ㄱㄴㄷㄹㅁ]\s*[.．,)]/;
const RE_CHOICE = /[①②③④⑤]/;
const RE_REF = /(윗\s*글|위\s*글|위의\s*글|위\s*자료|위의\s*자료|위\s*그래프|위\s*표|위\s*그림|위\s*실험|위\s*대화|\(\s*[가나다라]\s*\))/;
const RE_PRIVACY = /(성\s*명|이\s*름|학\s*번|반\s*[:：]?\s*번|수\s*험\s*번\s*호)/;
const RE_FOOTER = /^\s*[-–]?\s*\d{1,2}\s*[-–]?\s*$|^\s*\d{1,2}\s*\/\s*\d{1,2}\s*$|저작권은.*있습니다|\(\s*\d{1,2}\s*\/\s*\d{1,2}\s*\)\s*$|수고하셨습니다/;
const RE_DEP = /(\d{1,2})\s*번\s*(에서|의)\s*(구한|얻은|결과|답|값)/g;
const RE_TITLE = /「\s*([^」]{1,40})\s*」|『\s*([^』]{1,40})\s*』/g;
const KO_COUNT: Record<string, number> = { 두: 2, 세: 3, 네: 4, 다섯: 5 };

const COL_BOTTOM = 0.965;

/** 2단 시험지인지 판단하고 각 줄을 단에 배정한다. */
export function assignColumns(page: PageInput, singleColumn = false): PLine[] {
  const ls = page.lines.filter((l) => l.text.trim());
  const rightStarts = ls.filter((l) => l.x >= 0.47);
  const leftNarrow = ls.filter((l) => l.x < 0.47 && l.x + l.w <= 0.56);
  // 오른쪽 단이 그림 위주라 줄이 적어도, 같은 자리(단 시작선)에서 시작하는 줄이 여러 개면 두 단으로 본다
  const nearMid = rightStarts.filter((l) => l.x < 0.56);
  const aligned = nearMid.length ? Math.max(...nearMid.map((a) => nearMid.filter((b) => Math.abs(a.x - b.x) < 0.006).length)) : 0;
  const twoCol = !singleColumn && ls.length >= 6 && (rightStarts.length >= Math.max(3, ls.length * 0.15) || aligned >= 4) && leftNarrow.length >= 3;
  let boundary = 0.5;
  if (twoCol) {
    // 오른쪽 단의 왼쪽 끝: 가장 많이 나오는 시작 위치(최빈값)를 기준으로 한다 (들여쓰기·긴 줄에 흔들리지 않게)
    const hist = new Map<number, number>();
    for (const l of rightStarts) {
      const k = Math.round(l.x * 200);
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
    const mode = [...hist.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] / 200;
    const rightMin = Math.min(...rightStarts.filter((l) => l.x >= mode - 0.03).map((l) => l.x));
    const leftEnds = leftNarrow.map((l) => l.x + l.w).filter((e) => e < rightMin);
    const leftMaxEnd = leftEnds.length ? Math.max(...leftEnds) : rightMin - 0.02;
    boundary = Math.min(Math.max((leftMaxEnd + rightMin) / 2, 0.42), 0.58);
  }
  return ls.map((l) => {
    if (!twoCol) return { ...l, page: page.index, col: 0, colX0: 0, colX1: 1 };
    if (l.x < boundary - 0.03 && l.x + l.w > boundary + 0.05) return { ...l, page: page.index, col: -1, colX0: 0, colX1: 1 };
    return l.x >= boundary - 0.03
      ? { ...l, page: page.index, col: 1, colX0: boundary, colX1: 1 }
      : { ...l, page: page.index, col: 0, colX0: 0, colX1: boundary };
  });
}

/** 단별 읽기 순서: 페이지 → (상단 전체폭) → 왼쪽 단 → 오른쪽 단 → (하단 전체폭) */
export function readingOrder(pages: PageInput[], singleColumn = false): PLine[] {
  const out: PLine[] = [];
  for (const p of [...pages].sort((a, b) => a.index - b.index)) {
    const ls = assignColumns(p, singleColumn);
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
  | { kind: "passage"; lines: PLine[]; range?: [number, number]; writtenRange?: [number, number]; countHint?: number; loose: boolean }
  | { kind: "question"; lines: PLine[]; number: number; label: string; essay: boolean };

export function analyzeLayout(
  paperId: string,
  pages: PageInput[],
  ctx: { concepts?: Concept[]; works?: Work[]; singleColumn?: boolean; maxQuestion?: number; colTopY?: number } = {},
): LayoutResult {
  const lines = readingOrder(pages, ctx.singleColumn);
  const maxQ = ctx.maxQuestion ?? 60; // 문제 모음집은 번호가 수백 번까지 간다
  const paperNotes: string[] = [];
  const privacy: Record<number, SourceRegion[]> = {};

  // 0) 첫 쪽에서 시험 내용이 시작되는 높이 (지시문·문항 번호가 처음 나오는 곳)
  const firstPageIdx = Math.min(...pages.map((p) => p.index));
  const starts = lines.filter((l) => l.page === firstPageIdx && (parseInstruction(l.text.trim()) || RE_Q.test(l.text) || RE_LOOSE_INSTR.test(l.text.trim())) && !/^\s*\d{1,2}\.\d/.test(l.text));
  const firstStartY = starts.length ? Math.min(...starts.map((l) => l.y)) : 0;
  // 1) 개인정보 줄 (첫 페이지 상단)과 바닥글 분리
  const body: PLine[] = [];
  const footerTop: Record<number, number> = {};
  for (const l of lines) {
    if (l.page === Math.min(...pages.map((p) => p.index)) && l.y < 0.25 && RE_PRIVACY.test(l.text)) {
      (privacy[l.page] ??= []).push({ page: l.page, x: Math.max(0, l.x - 0.01), y: Math.max(0, l.y - 0.005), width: Math.min(1, l.colX1 - l.x + 0.01), height: l.h + 0.01 });
    }
    // 쪽 위쪽의 쪽 번호
    if (l.y < 0.05 && /^\s*\d{1,2}\s*$/.test(l.text)) continue;
    // 첫 쪽 머리글(시험 정보 표): 첫 지시문·문항보다 위에 있는 줄
    if (l.page === firstPageIdx && l.y < firstStartY - 0.004) continue;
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
  const seenNums = new Set<number>();
  const seenEssay = new Set<string>();
  // '단답형 1~2'와 '서술형 1~2'처럼 종류마다 번호를 새로 매기는 시험지: 뒤에 나온 종류는 앞 종류 다음 번호로
  const essayBase = new Map<string, number>();
  let essayMax = 0;
  const firstPage = Math.min(...pages.map((p) => p.index));
  // '<서답형>' 머리글 뒤에서 번호를 '1. 2.'로 다시 매기는 시험지
  let essaySection: string | null = null;
  for (const l of body) {
    const t = l.text.trim();
    let instr = parseInstruction(t);
    let essay = t.match(RE_ESSAY);
    // '[3 서술형]'처럼 번호가 앞에 오는 형식
    const essay2 = !essay ? t.match(/^\s*[\[［]\s*(\d{1,2})\s*(서\s*술\s*형|서\s*답\s*형|논\s*술\s*형|단\s*답\s*형)\s*[\]］]/) : null;
    if (essay2) essay = [essay2[0], essay2[2], essay2[1]] as unknown as RegExpMatchArray;
    // 원본 오타 '7, 그림은…' (마침표 대신 쉼표): 바로 다음 번호일 때만
    const comma = t.match(/^\s*(\d{1,2})\s*,\s*(?=[가-힣])/);
    const q = t.match(RE_Q) ?? (comma && Number(comma[1]) === expected && !essaySection ? ([comma[0], comma[1], "."] as unknown as RegExpMatchArray) : null);
    const cur = blocks[blocks.length - 1];
    const head = t.match(RE_ESSAY_HEAD);
    if (head && !(l.page === firstPage && l.y < 0.13)) essaySection = head[1].replace(/\s/g, "");
    if (essaySection) {
      // 서답형 구역의 지시문 [1-2]는 서답형 번호
      if (instr?.range && !instr.writtenRange) instr = { writtenRange: instr.range };
      const fam = essaySection === "단답형" ? essaySection : "서답형";
      const nextN = [...seenEssay].filter((k) => k.startsWith(fam)).length + 1;
      const rest = q ? t.slice(q[0].length) : "";
      // 상자 속 '1. 2. 3.' 목록과 구별: 문항처럼 보이는 줄만
      if (!essay && q && q[2] === "." && Number(q[1]) >= nextN && Number(q[1]) <= nextN + 3 && !seenEssay.has(`${fam}${q[1]}`) && (RE_QUESTION_LIKE.test(rest) || /^\s*(다음|그림|표|자료|아래)|서술|쓰시|들어갈|구하/.test(rest))) essay = [q[0], essaySection, q[1]] as unknown as RegExpMatchArray;
    }
    if (instr) {
      blocks.push({ kind: "passage", lines: [l], range: instr.range, writtenRange: instr.writtenRange, loose: false });
      continue;
    }
    // 서답형·서술형 문항 (표지의 '서답형' 표 칸 같은 숫자 없는 말은 제외)
    // 지문 속 빈칸 표시 '[서답형2] . In his …'(번호표 뒤에 한글이 없음)는 문항이 아니다
    const essayRest = essay ? t.slice(essay[0].length).trim() : "";
    if (essay && !(l.page === firstPage && l.y < 0.13) && (!essayRest || /[가-힣]/.test(essayRest))) {
      const n = Number(essay[2]);
      const word = essay[1].replace(/\s/g, "");
      // 서답형·서술형·논술형은 같은 번호 체계, 단답형만 따로
      const fam = word === "단답형" ? word : "서답형";
      if (!essayBase.has(fam)) essayBase.set(fam, essayBase.size ? essayMax : 0);
      if (!seenEssay.has(`${fam}${n}`)) {
        seenEssay.add(`${fam}${n}`);
        const num = essayBase.get(fam)! + n;
        essayMax = Math.max(essayMax, num);
        blocks.push({ kind: "question", lines: [l], number: 100 + num, label: `${word} ${n}`, essay: true });
        continue;
      }
    }
    if (q) {
      const n = Number(q[1]);
      // 번호가 앞 번호 다음이거나 크게 벗어나지 않을 때만 새 문항으로 인정 (본문 속 '3. ' 같은 오인 방지)
      // 이미 나온 번호는 다시 문항으로 보지 않는다 (지문·보기 속 '1. 2. 3.' 목록)
      let plausible = n >= 1 && n <= maxQ && !seenNums.has(n) && ((n >= expected - 1 && n <= expected + 3) || (RE_QUESTION_LIKE.test(t) && n <= expected + 8));
      // '3)'은 OCR이 선택지 ③을 잘못 읽은 경우가 많다: 바로 다음 번호이고 선택지 흔적이 없을 때만 문항으로 본다
      if (q[2] === ")") {
        const rest = t.slice(q[0].length);
        const choiceLike = /[@®©①②③④⑤]|\(\d\)|\s\d\)\s/.test(rest) || (cur.kind === "question" && /[①②③@®©]|\d\)/.test(cur.lines.map((x) => x.text).join(" ")) && n <= 5);
        plausible = plausible && n === expected && !choiceLike;
      }
      if (plausible) {
        blocks.push({ kind: "question", lines: [l], number: n, label: `${n}`, essay: false });
        seenNums.add(n);
        expected = Math.max(expected, n + 1);
        continue;
      }
      // 앞 문항의 상자 속 '3. 제작 내용'을 3번으로 잘못 잡았는데 진짜 3번 발문이 뒤에 나온 경우: 잘못 잡은 것을 앞 문항에 되돌린다
      const rest = t.slice(q[0].length);
      const STEM = /^\s*(다음|그림|표|자료|밑줄|윗글|위\s|<|〈|\(가\)|\[|두\s|세\s)/;
      if (q[2] === "." && seenNums.has(n) && n === expected - 1 && (RE_QUESTION_LIKE.test(rest) || STEM.test(rest))) {
        const idx = blocks.findIndex((b) => b.kind === "question" && !b.essay && b.number === n);
        const old = idx > 0 ? blocks[idx] : null;
        const oldHead = old ? old.lines.slice(0, 2).map((x) => x.text).join(" ").replace(/^\s*\d+\s*[.．]\s*/, "") : "";
        if (old && idx === blocks.length - 1 && !RE_QUESTION_LIKE.test(oldHead) && !STEM.test(oldHead)) {
          blocks[idx - 1].lines.push(...old.lines);
          blocks.splice(idx, 1);
          blocks.push({ kind: "question", lines: [l], number: n, label: `${n}`, essay: false });
          continue;
        }
      }
    }
    if (RE_LOOSE_INSTR.test(t) && cur.kind !== "passage") {
      const m = t.match(/(두|세|네|다섯)\s*물음/);
      blocks.push({ kind: "passage", lines: [l], loose: true, countHint: m ? KO_COUNT[m[1]] : undefined });
      continue;
    }
    cur.lines.push(l);
  }

  // '[서답형2] 다음 글을 읽고 물음에 답하시오.' 뒤에 따로 번호 붙은 문항이 없으면, 그 지시문 덩어리 자체가 서답형 2번 문항
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    if (b.kind !== "passage" || b.range || !b.writtenRange || b.writtenRange[0] !== b.writtenRange[1]) continue;
    const k = b.writtenRange[0];
    if (blocks.some((x) => x.kind === "question" && x.number === 100 + k)) continue;
    blocks[bi] = { kind: "question", lines: b.lines, number: 100 + k, label: `서답형 ${k}`, essay: true };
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
    let gi = 0;
    for (const [, ls] of groups) {
      let top = Math.min(...ls.map((l) => l.y));
      // 다음 단으로 이어지는 부분이 그 단의 맨 처음이면, 글자 없는 그림(보기 그림 등)이 위에 있을 수 있으므로 단 맨 위부터
      if (gi++ > 0) {
        const { page: pg, col: cl } = ls[0];
        const above = body.some((l) => l.page === pg && l.col === cl && l.y < top - 0.001 && (firstLineOfBlock.get(l) ?? -1) !== bi);
        if (!above) {
          const pageTop = ctx.colTopY ?? Math.min(...body.filter((l) => l.page === pg).map((l) => l.y));
          top = Math.min(top, pageTop);
        }
      }
      const lastBottom = Math.max(...ls.map((l) => l.y + l.h));
      const { page, col, colX0, colX1 } = ls[0];
      // 같은 페이지·단에서 이 블록 뒤에 오는 다른 블록의 첫 줄
      const next = body
        .filter((l) => l.page === page && l.col === col && l.y > lastBottom - 0.001 && (firstLineOfBlock.get(l) ?? -1) > bi)
        .sort((a, c) => a.y - c.y)[0];
      const bottom = next ? next.y - 0.004 : col === -1 ? lastBottom + 0.01 : Math.min(COL_BOTTOM, (footerTop[page] ?? 1) - 0.006);
      const pad = 0.008;
      // 단 구분선이 들어가지 않도록 경계에서 조금 띄운다
      // 단 경계 추정이 글자보다 안쪽이면 글자가 잘리므로, 이 단에 실제로 있는 글자의 끝까지는 넓힌다
      const colLines = body.filter((l) => l.page === page && l.col === col);
      const inkX0 = Math.min(...colLines.map((l) => l.x));
      const inkX1 = Math.max(...colLines.map((l) => l.x + l.w));
      const x = Math.max(0, Math.min(colX0 + (col === 1 ? 0.01 : 0.02), inkX0 - 0.008));
      const x1 = Math.min(1, Math.max(colX1 - (col === 0 ? 0.01 : 0.02), inkX1 + 0.008));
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
    let text = b.lines.map((l) => l.text).join("\n");
    if (b.kind === "question" && !RE_CHOICE.test(text)) text = restoreChoiceMarks(text);
    const lowConf = b.lines.some((l) => l.conf != null && l.conf < 60);

    if (b.kind === "passage") {
      const id = `${paperId}-P${passages.length + 1}`;
      const firstLine = b.lines[0].text.trim();
      const { workId, titles } = findWork(text, ctx.works ?? []);
      titles.forEach((t) => !workId && unknownTitles.add(t));
      const passage: Passage = {
        id, examPaperId: paperId, passageType: "nonfiction", workId, isCommon: true,
        instructionText: firstLine, instructionRange: b.range, instructionWrittenRange: b.writtenRange, previewText: text.slice(0, 400), regions: regionsOf(bi),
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
    const inR = (r: [number, number] | undefined, k: number) => !!r && k >= r[0] && k <= r[1];
    const ranged = passageMeta.filter((m) => (n < 100 ? inR(m.block.range, n) : inR(m.block.writtenRange, n - 100)));
    for (const m of ranged) {
      refs.push({ targetType: "passage", targetId: m.passage.id, required: true, reviewStatus: "confirmed", rationale: `지시문 ${m.passage.instructionText?.match(RE_RANGE)?.[0] ?? ""}의 적용 범위` });
      m.linked++;
    }
    if (!ranged.length && lastPassage && !lastPassage.block.range && !lastPassage.block.writtenRange) {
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
    const pageHL = (pg: number) => pages.find((p) => p.index === pg)?.hLines ?? [];
    for (const [k, box] of findBogiBoxes(b.lines, pageHL, text).entries()) {
      const mid = `${paperId}-B${b.label.replace(/\s/g, "")}${k ? `-${k + 1}` : ""}`;
      materials.push({
        id: mid, examPaperId: paperId, materialType: "보기", isCommon: false, embeddedInQuestionId: id,
        previewText: box.text.slice(0, 300), regions: [box.region],
      });
      refs.push({ targetType: "material", targetId: mid, required: true, reviewStatus: box.sure ? "confirmed" : "needs_review", rationale: box.why });
      if (!box.sure) notes.push(`${box.why} — 보기 영역을 확인해 주세요.`);
    }
    if (/보\s*기/.test(b.lines[0]?.text ?? "") && !materials.some((m) => m.embeddedInQuestionId === id)) {
      notes.push("문제에서 <보기>를 언급하지만 보기 영역을 찾지 못했습니다. 검토 화면에서 보기 영역을 지정해 주세요.");
    }

    // 선택지 확인
    const isMC = looksLikeChoices(text) && !b.essay;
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
    if (m.block.range || m.block.writtenRange) {
      if (m.block.range) {
        const [a, c] = m.block.range;
        for (let k = a; k <= c; k++) if (!seenNumbers.has(k)) paperNotes.push(`지시문 ${m.passage.instructionText?.match(/^[^\]］)]*[\]］)]/)?.[0] ?? ""}의 ${k}번 문항을 찾지 못했습니다.`);
      }
      if (m.block.writtenRange) {
        const [a, c] = m.block.writtenRange;
        for (let k = a; k <= c; k++) if (!seenNumbers.has(100 + k)) paperNotes.push(`지시문의 서답형 ${k}번 문항을 찾지 못했습니다.`);
      }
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

interface BogiBox {
  region: SourceRegion;
  text: string;
  sure: boolean;
  why: string;
}

/**
 * 문항 안의 <보기> 영역 찾기
 * 1) '<보기>' 제목 줄(문장 속 언급 제외) → 제목 줄부터 선택지 앞까지
 * 2) 제목이 없어도 ㄱ. ㄴ. ㄷ. 항목이 이어지면 보기로 본다
 * 3) 페이지 이미지의 가로선(상자 테두리)이 있으면 위·아래 경계를 테두리에 맞춘다
 * 4) 제목 없는 상자(가로선 두 줄로 둘러싸인 영역)는 '추정'으로 표시
 */
export function findBogiBoxes(lines: PLine[], hLinesOf: (page: number) => HLine[], fullText: string): BogiBox[] {
  const out: BogiBox[] = [];
  if (lines.length < 2) return out;
  const isChoice = (l: PLine) => /^\s*[①②③④⑤]/.test(l.text);
  const firstChoice = lines.findIndex((l, i) => i > 0 && isChoice(l));
  const bodyEnd = firstChoice > 0 ? firstChoice : lines.length;

  let start = -1;
  let why = "";
  let sure = true;
  for (let i = 0; i < bodyEnd; i++) {
    const t = lines[i].text.trim();
    // 문항 번호가 있는 첫 줄의 '<보기>를 참고하여'는 언급일 뿐 제목이 아니다
    if (i === 0 && /^\s*(\d{1,2}|서\s*술\s*형\s*\d{1,2})\s*[.．)]/.test(t)) continue;
    if (isBogiLabel(t) && t.replace(/\s/g, "").length <= 60) {
      start = i;
      why = "<보기> 제목 줄";
      break;
    }
  }
  if (start < 0) {
    const g = lines.findIndex((l, i) => i > 0 && i < bodyEnd && RE_GANADA_ITEM.test(l.text));
    if (g > 0 && lines.slice(g, bodyEnd).filter((l) => RE_GANADA_ITEM.test(l.text)).length >= 2) {
      start = g;
      why = "ㄱ·ㄴ·ㄷ 항목";
      sure = /보\s*기/.test(fullText);
    }
  }

  if (start >= 0) {
    const bl = lines.slice(start, bodyEnd);
    const f = bl[0];
    let top = Math.min(...bl.map((l) => l.y)) - 0.006;
    let bottom = Math.max(...bl.map((l) => l.y + l.h)) + 0.006;
    const hl = hLinesOf(f.page).filter((h) => overlap(h, f.colX0, f.colX1) > 0.5);
    // 테두리: 제목 줄 근처의 위쪽 선, 내용 아래 첫 선
    // 위쪽 테두리는 문항 첫 줄(발문)보다 아래에 있어야 한다 (단 위쪽 구분선 등 오인 방지)
    const stemBottom = lines[0].y + lines[0].h;
    const above = hl.filter((h) => h.y <= f.y + f.h && h.y >= f.y - 0.035 && h.y > stemBottom).sort((a, b) => b.y - a.y)[0];
    const limit = firstChoice > 0 ? lines[firstChoice].y : bottom + 0.15;
    const below = hl.filter((h) => h.y >= Math.max(...bl.map((l) => l.y)) && h.y <= limit + 0.002).sort((a, b) => a.y - b.y)[0];
    if (above) top = Math.min(top, above.y - 0.004);
    if (below) bottom = Math.max(bottom, below.y + 0.004);
    // 제목이 테두리 위에 걸치면 윗선이 두 조각으로 나뉘므로 같은 높이의 선을 모두 합친다
    const edges = hl.filter((h) => (above && Math.abs(h.y - above.y) < 0.004) || (below && Math.abs(h.y - below.y) < 0.004));
    const x0 = edges.length ? Math.min(...edges.map((h) => h.x0)) - 0.006 : f.colX0 + 0.02;
    const x1 = edges.length ? Math.max(...edges.map((h) => h.x1)) + 0.006 : f.colX1 - 0.02;
    out.push({
      region: { page: f.page, x: Math.max(0, x0), y: Math.max(0, top), width: Math.min(1, x1) - Math.max(0, x0), height: bottom - top },
      text: bl.map((l) => l.text).join("\n"),
      sure,
      why: why + (above && below ? " + 상자 테두리" : ""),
    });
    return out;
  }

  // 제목 없는 상자: 문항 첫 줄 아래 ~ 선택지 위에서 가로선 두 개가 같은 폭으로 마주 보는 곳
  const f = lines[0];
  const stemBottom = f.y + f.h;
  const limit = firstChoice > 0 ? lines[firstChoice].y : Math.max(...lines.map((l) => l.y + l.h));
  const pageLines = lines.filter((l) => l.page === f.page && l.col === f.col);
  const hl = hLinesOf(f.page)
    .filter((h) => h.y > stemBottom && h.y < limit && overlap(h, f.colX0, f.colX1) > 0.4)
    .sort((a, b) => a.y - b.y);
  for (let i = 0; i + 1 < hl.length; i++) {
    const a = hl[i];
    const c = hl.slice(i + 1).find((h) => Math.abs(h.x0 - a.x0) < 0.02 && Math.abs(h.x1 - a.x1) < 0.02 && h.y - a.y > 0.02);
    if (!c) continue;
    const inside = pageLines.filter((l) => l.y > a.y && l.y + l.h < c.y);
    if (!inside.length) continue;
    out.push({
      region: { page: f.page, x: a.x0 - 0.006, y: a.y - 0.004, width: a.x1 - a.x0 + 0.012, height: c.y - a.y + 0.008 },
      text: inside.map((l) => l.text).join("\n"),
      sure: false,
      why: /보\s*기/.test(fullText) ? "제목 없는 상자 (보기로 추정)" : "제목 없는 상자 (자료로 추정)",
    });
    break;
  }
  return out;
}

function overlap(h: HLine, x0: number, x1: number) {
  const o = Math.min(h.x1, x1) - Math.max(h.x0, x0);
  return o / Math.max(0.001, x1 - x0);
}

/** 선택지가 있는지: ①~⑤, 또는 OCR이 원문자를 (1)·@·® 등으로 읽은 흔적이 차례로 여럿 있을 때 */
export function looksLikeChoices(text: string) {
  if (RE_CHOICE.test(text)) return true;
  const paren = new Set([...text.matchAll(/\(([1-5])\)/g)].map((m) => m[1]));
  if (paren.size >= 4) return true;
  return (text.match(/(^|\s)[@®©]\s?\S/gm) ?? []).length >= 3;
}

const CHOICE_TOKEN = /(^|\s)(0\)|O\)|\(?[1-5]\)|@\)?|®|©|◎)(?=\s?\S)/g;
const CIRCLED = ["①", "②", "③", "④", "⑤"];
/**
 * OCR은 원문자 ①~⑤를 '0)', '(2)', '@', '®' 등으로 자주 잘못 읽는다.
 * 문항 안에 이런 표시가 3개 이상 차례로 나오면 분석용 텍스트에서만 ①~⑤로 바꾼다 (원본 이미지는 그대로).
 */
export function restoreChoiceMarks(text: string): string {
  const hits = [...text.matchAll(CHOICE_TOKEN)];
  if (hits.length < 3 || hits.length > 6) return text;
  let k = 0;
  return text.replace(CHOICE_TOKEN, (_m, pre) => `${pre}${CIRCLED[Math.min(4, k++)]} `);
}
