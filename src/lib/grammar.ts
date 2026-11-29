// 문법 모아 보기: 검색 결과 중 문법(언어) 단원 문항만 골라 단원별로 묶는다.
// 시험 범위가 바뀌면 검색 결과가 바뀌므로 이 묶음도 자동으로 다시 만들어진다.
import type { Concept, Dataset, MatchResult, MatchStatus } from "./types";
import { idx } from "./indexed";
import { NATIONAL_EXAM_TYPES } from "./types";

export interface GrammarUnit {
  key: string;
  name: string;
  /** 개념 ID 끝부분(예: C-2015-언매-phon) 또는 개념 이름으로 찾는다 */
  keys: string[];
  names: RegExp;
}

// 교과서 문법 단원 순서
export const GRAMMAR_UNITS: GrammarUnit[] = [
  { key: "nature", name: "언어의 본질·특성", keys: ["nature"], names: /언어의 (특성|본질)|자의성|역사성|사회성/ },
  { key: "phon", name: "음운 체계와 음운 변동", keys: ["phon"], names: /음운|음절|발음/ },
  { key: "word", name: "품사와 단어의 형성", keys: ["word"], names: /품사|단어의 형성|형태소|단어의 짜임/ },
  { key: "lex", name: "어휘·단어의 의미 관계", keys: ["lex"], names: /어휘|의미 관계|사전/ },
  { key: "sent", name: "문장 성분과 문장의 짜임", keys: ["sent"], names: /문장 성분|문장의 짜임|안은 ?문장|이어진 ?문장/ },
  { key: "gram", name: "문법 요소(높임·시간·피동·사동·부정)", keys: ["gram"], names: /문법 요소|높임|시간 표현|피동|사동|부정 표현/ },
  { key: "disc", name: "담화", keys: ["disc"], names: /담화/ },
  { key: "norm", name: "국어 규범(맞춤법·표준어·표기)", keys: ["norm"], names: /맞춤법|표준어|표기법|국어 규범/ },
  { key: "hist", name: "국어의 변천(중세·근대 국어)", keys: ["hist"], names: /중세|근대 국어|국어의 (변화|변천|역사)|훈민정음/ },
];

// 문법이 아닌 영역(같은 이름이 섞여 들어오지 않도록)
const NOT_GRAMMAR = /매체|화법|작문|문학|독서|발표|토론|협상|면담|쓰기|읽기/;

/** 개념이 어느 문법 단원인지 (문법이 아니면 null) */
export function grammarUnitOf(c: Concept | undefined): GrammarUnit | null {
  if (!c || c.subject !== "korean") return null;
  const tail = c.id.split("-").pop() ?? "";
  // 우리가 만든 분류(언매·화법과언어·문법)는 ID 끝으로 바로 판단
  if (/-(언매|화법과언어|문법)-/.test(c.id)) return GRAMMAR_UNITS.find((u) => u.keys.includes(tail)) ?? null;
  if (NOT_GRAMMAR.test(c.name)) return null;
  return GRAMMAR_UNITS.find((u) => u.names.test(c.name)) ?? null;
}

export interface GrammarGroup {
  unit: GrammarUnit;
  results: MatchResult[];
  school: number;
  national: number;
  /** 정답률이 있는 문항들의 평균 (학평·모평·수능 해설 기준) */
  avgRate: number | null;
}

export type SourceFilter = "all" | "school" | "national";

/** 문항 검토 메모에 적힌 실제 정답률 (예: '실제 정답률 62.7%') */
export function measuredRate(notes: string[] | undefined): number | null {
  for (const n of notes ?? []) {
    const m = n.match(/정답률\s*([\d.]+)%/);
    if (m) return Number(m[1]);
  }
  return null;
}

export function groupGrammar(ds: Dataset, results: MatchResult[], opt: { statuses: MatchStatus[]; source: SourceFilter }): GrammarGroup[] {
  const I = idx(ds);
  const byUnit = new Map<string, MatchResult[]>();
  for (const r of results) {
    if (!opt.statuses.includes(r.status)) continue;
    const q = I.questions.get(r.questionId);
    if (!q) continue;
    const paper = I.papers.get(q.examPaperId);
    const national = !!paper?.examType && NATIONAL_EXAM_TYPES.includes(paper.examType);
    if (opt.source === "school" && national) continue;
    if (opt.source === "national" && !national) continue;
    // 한 문항은 첫 번째 문법 핵심 개념의 단원에만 넣는다 (같은 문항이 두 번 나오지 않도록)
    const unit = q.concepts.filter((c) => c.role === "core").map((c) => grammarUnitOf(I.concepts.get(c.conceptId))).find(Boolean);
    if (!unit) continue;
    (byUnit.get(unit.key) ?? byUnit.set(unit.key, []).get(unit.key)!).push(r);
  }
  return GRAMMAR_UNITS.filter((u) => byUnit.has(u.key)).map((unit) => {
    const list = byUnit.get(unit.key)!;
    const info = list.map((r) => {
      const q = I.questions.get(r.questionId)!;
      const p = I.papers.get(q.examPaperId);
      return { r, q, p, national: !!p?.examType && NATIONAL_EXAM_TYPES.includes(p.examType), rate: measuredRate(q.reviewNotes) };
    });
    // 학교 기출 먼저, 그다음 최근 시험 순
    info.sort((a, b) => Number(a.national) - Number(b.national) || (b.p?.year ?? 0) - (a.p?.year ?? 0) || a.q.originalNumber - b.q.originalNumber);
    const rates = info.map((x) => x.rate).filter((x): x is number => x != null);
    return {
      unit,
      results: info.map((x) => x.r),
      school: info.filter((x) => !x.national).length,
      national: info.filter((x) => x.national).length,
      avgRate: rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10 : null,
    };
  });
}
