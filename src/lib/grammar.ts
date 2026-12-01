// 문법 모아 보기: 검색 결과 중 문법(언어) 단원 문항만 골라 단원별로 묶는다.
// 시험 범위가 바뀌면 검색 결과가 바뀌므로 이 묶음도 자동으로 다시 만들어진다.
import type { Concept, Dataset, ExamRange, MatchResult, MatchStatus } from "./types";
import { passesSearchOptions, searchQuestions } from "./matching";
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
  if (/-(문학|독서|화작|심화국어)-/.test(c.id)) return null;
  if (/-(언매|화법과언어|문법)-/.test(c.id)) return GRAMMAR_UNITS.find((u) => u.keys.includes(tail)) ?? null;
  if (NOT_GRAMMAR.test(c.name)) return null;
  return GRAMMAR_UNITS.find((u) => u.names.test(c.name)) ?? null;
}

// ---- 문법 문제 유형 (단원보다 한 단계 자세한 분류) ----
// 출제의도 → 발문(첫 줄) → 문항 전체 글 순서로 찾고, 문항의 단원 안에서만 고른다.
export interface GrammarType {
  key: string;
  unit: string;
  name: string;
  kw: RegExp;
}

export const GRAMMAR_TYPES: GrammarType[] = [
  { key: "nature", unit: "nature", name: "언어의 본질·특성", kw: /자의성|역사성|사회성|창조성|규칙성|언어의 (특성|본질)/ },
  { key: "phon-sys", unit: "phon", name: "음운 체계(자음·모음)", kw: /음운 체계|자음 체계|모음 체계|단모음|이중 ?모음|반모음|조음 (위치|방법)|최소 대립|음운의 (개념|특성)|변별/ },
  { key: "phon-change", unit: "phon", name: "음운 변동", kw: /음운 ?(의)? ?변동|교체|탈락|첨가|축약|비음화|유음화|구개음화|된소리되기|경음화|자음군 단순화|음절의 끝소리|동화/ },
  { key: "phon-std", unit: "phon", name: "표준 발음", kw: /표준 발음|발음법|발음/ },
  { key: "word-pos", unit: "word", name: "품사", kw: /품사|명사|대명사|수사|동사|형용사|관형사|감탄사|조사|체언|용언|수식언|독립언/ },
  { key: "word-form", unit: "word", name: "단어의 형성(형태소·합성·파생)", kw: /합성어|파생어|접사|어근|형태소|단일어|복합어|단어의 (형성|짜임|구조|구성)|형성 방법/ },
  { key: "word-infl", unit: "word", name: "용언의 활용", kw: /활용|어간|어미|불규칙/ },
  { key: "lex-rel", unit: "lex", name: "단어의 의미 관계", kw: /유의|반의|상하|다의어|동음이의|의미 관계|중심적 의미|주변적 의미|의미 (변화|확대|축소|이동)/ },
  { key: "lex-dict", unit: "lex", name: "국어사전 활용", kw: /사전|표제어|뜻풀이|문형 정보/ },
  { key: "lex-voc", unit: "lex", name: "어휘의 체계와 양상", kw: /고유어|한자어|전문어|유행어|은어|신어|관용|속담|어휘/ },
  { key: "sent-comp", unit: "sent", name: "문장 성분·서술어 자릿수", kw: /문장 성분|주어|서술어|목적어|보어|관형어|부사어|독립어|자릿수|필수적/ },
  { key: "sent-struct", unit: "sent", name: "문장의 짜임(안은·이어진 문장)", kw: /안은 ?문장|안긴 ?문장|이어진 ?문장|홑문장|겹문장|명사절|관형사절|관형절|부사절|서술절|인용절|대등하게|종속적으로|문장의 짜임/ },
  { key: "gram-hon", unit: "gram", name: "높임 표현", kw: /높임|존대|하십시오체|해요체/ },
  { key: "gram-tense", unit: "gram", name: "시간 표현", kw: /시제|시간 표현|동작상|진행상|완료상|과거|미래/ },
  { key: "gram-pass", unit: "gram", name: "피동·사동 표현", kw: /피동|사동/ },
  { key: "gram-neg", unit: "gram", name: "부정 표현", kw: /부정 ?(표현|문)|‘안’|‘못’|-지 (않|못|말)/ },
  { key: "gram-end", unit: "gram", name: "문장 유형·종결·인용 표현", kw: /평서문|의문문|명령문|청유문|감탄문|종결 (어미|표현)|문장의 종결|문장 유형|인용/ },
  { key: "disc", unit: "disc", name: "담화(지시·대용·접속 표현)", kw: /담화|발화|지시 표현|대용|접속 표현|맥락/ },
  { key: "norm-spell", unit: "norm", name: "한글 맞춤법·띄어쓰기", kw: /맞춤법|띄어쓰기|사이시옷|소리대로|어법에 맞도록|표기|문장 부호|잘못 적/ },
  { key: "norm-std", unit: "norm", name: "표준어 규정", kw: /표준어/ },
  { key: "norm-foreign", unit: "norm", name: "외래어·로마자 표기", kw: /외래어 표기|로마자 표기/ },
  { key: "hist", unit: "hist", name: "중세·근대 국어", kw: /중세|근대|훈민정음|15세기|옛/ },
];
// 유형을 찾지 못한 문항은 단원별 '기타'로
export const otherTypeKey = (unit: string) => `${unit}-etc`;
export const typeName = (key: string) =>
  GRAMMAR_TYPES.find((t) => t.key === key)?.name ?? `기타 ${GRAMMAR_UNITS.find((u) => otherTypeKey(u.key) === key)?.name ?? ""}`.trim();
/** 단원마다 고를 수 있는 유형 (기타 포함, 기타가 유일한 유형인 단원은 하나만) */
export const typesOfUnit = (unit: string) => {
  const ts = GRAMMAR_TYPES.filter((t) => t.unit === unit).map((t) => t.key);
  return ts.length > 1 ? [...ts, otherTypeKey(unit)] : ts;
};

/** 문항의 문법 단원과 유형(최대 2개). 문법 문항이 아니면 null */
export function grammarTypesOf(
  q: { concepts: { conceptId: string; role: string }[]; questionType?: string | null; analysisText?: string | null; previewText?: string },
  conceptOf: (id: string) => Concept | undefined,
): { unit: GrammarUnit; types: string[] } | null {
  const unit = q.concepts.filter((c) => c.role === "core").map((c) => grammarUnitOf(conceptOf(c.conceptId))).find(Boolean);
  if (!unit) return null;
  const cands = GRAMMAR_TYPES.filter((t) => t.unit === unit.key);
  if (cands.length === 1) return { unit, types: [cands[0].key] };
  const text = q.analysisText ?? q.previewText ?? "";
  const stem = text.split(/[?？]/)[0];
  for (const src of [q.questionType ?? "", stem, text]) {
    const hit = cands.filter((t) => t.kw.test(src));
    if (hit.length) return { unit, types: hit.slice(0, 2).map((t) => t.key) };
  }
  // 단원 안에서 못 찾으면 출제의도만 보고 다른 단원 유형도 찾아본다 (예: 문장 단원의 '인용 표현')
  const other = GRAMMAR_TYPES.find((t) => t.kw.test(q.questionType ?? ""));
  if (other) return { unit: GRAMMAR_UNITS.find((u) => u.key === other.unit) ?? unit, types: [other.key] };
  return { unit, types: [otherTypeKey(unit.key)] };
}

// ---- 문법 범위 (시험 범위 설정의 '문법 범위'): 문법 모아 보기에서 풀 유형만 고른다 ----
export type SourceFilter = "all" | "school" | "national";

/** 문항 검토 메모에 적힌 실제 정답률 (예: '실제 정답률 62.7%') */
export function measuredRate(notes: string[] | undefined): number | null {
  for (const n of notes ?? []) {
    const m = n.match(/정답률\s*([\d.]+)%/);
    if (m) return Number(m[1]);
  }
  return null;
}

/** 문법 범위 설정 (없으면: 시험 범위와 따로, 모든 유형) */
export const grammarSetting = (range: ExamRange) => ({ separate: range.grammar?.separate ?? true, types: range.grammar?.types ?? [] });

/**
 * 문법 모아 보기의 후보 문항.
 * 따로 정하기: 검색 조건(과목·외부 기출·연도 등)만 맞으면 모든 문법 문항이 후보 (시험 범위 개념과 무관)
 * 시험 범위 따라가기: 맞춤 검색 결과 그대로
 */
/**
 * 문법은 국어 문항이므로, 시험 범위에서 다른 과목(수학 등)을 보고 있어도 국어 문법 문항을 찾는다.
 * '따로 정하기'에서는 학평·모평·수능과 2015 개정 문항도 늘 포함한다 (문법 문항 대부분이 외부 기출).
 */
export function grammarRange(range: ExamRange): ExamRange {
  const separate = grammarSetting(range).separate;
  return {
    ...range,
    subject: "korean",
    options: separate ? { ...range.options, includeNational: true, include2015: true } : range.options,
  };
}

export function grammarCandidates(ds: Dataset, rangeIn: ExamRange): MatchResult[] {
  const range = grammarRange(rangeIn);
  if (!grammarSetting(range).separate) return searchQuestions(ds, range).results;
  const I = idx(ds);
  const out: MatchResult[] = [];
  for (const q of ds.questions) {
    const p = I.papers.get(q.examPaperId);
    if (!p || q.analysisStatus === "review_required" || q.analysisStatus === "failed") continue;
    if (!passesSearchOptions(q, p, range)) continue;
    out.push({ questionId: q.id, status: "in_range", compatibility: "compatible", reasons: [{ step: "문법 범위", effect: "info", text: "시험 범위 설정의 문법 범위에서 고른 유형입니다." }] });
  }
  return out;
}

export interface GrammarGroup {
  key: string;
  name: string;
  unitName: string;
  results: MatchResult[];
  school: number;
  national: number;
  avgRate: number | null;
}

const TYPE_ORDER = GRAMMAR_UNITS.flatMap((u) => typesOfUnit(u.key));

/** 유형별 문항 수 (문법 범위 화면에 보여 줄 숫자) */
export function grammarTypeCounts(ds: Dataset, range: ExamRange, statuses: MatchStatus[] = ["in_range"]): Record<string, number> {
  const I = idx(ds);
  const cnt: Record<string, number> = {};
  for (const r of grammarCandidates(ds, range)) {
    if (!statuses.includes(r.status)) continue;
    const q = I.questions.get(r.questionId);
    const t = q && grammarTypesOf(q, (id) => I.concepts.get(id));
    if (t) for (const k of t.types) cnt[k] = (cnt[k] ?? 0) + 1;
  }
  return cnt;
}

/** 고른 유형의 문법 문항을 유형별로 묶는다 (한 문항은 고른 유형 중 첫 번째에만) */
export function groupGrammar(ds: Dataset, results: MatchResult[], opt: { statuses: MatchStatus[]; source: SourceFilter; types: string[] }): GrammarGroup[] {
  const I = idx(ds);
  const want = new Set(opt.types);
  const byType = new Map<string, { r: MatchResult; national: boolean; year: number; no: number; rate: number | null }[]>();
  for (const r of results) {
    if (!opt.statuses.includes(r.status)) continue;
    const q = I.questions.get(r.questionId);
    if (!q) continue;
    const paper = I.papers.get(q.examPaperId);
    const national = !!paper?.examType && NATIONAL_EXAM_TYPES.includes(paper.examType);
    if (opt.source === "school" && national) continue;
    if (opt.source === "national" && !national) continue;
    const t = grammarTypesOf(q, (id) => I.concepts.get(id));
    if (!t) continue;
    const key = want.size ? t.types.find((k) => want.has(k)) : t.types[0];
    if (!key) continue;
    (byType.get(key) ?? byType.set(key, []).get(key)!).push({ r, national, year: paper?.year ?? 0, no: q.originalNumber, rate: measuredRate(q.reviewNotes) });
  }
  return TYPE_ORDER.filter((k) => byType.has(k)).map((key) => {
    const list = byType.get(key)!;
    // 학교 기출 먼저, 그다음 최근 시험 순
    list.sort((a, b) => Number(a.national) - Number(b.national) || b.year - a.year || a.no - b.no);
    const rates = list.map((x) => x.rate).filter((x): x is number => x != null);
    const unitKey = GRAMMAR_TYPES.find((t) => t.key === key)?.unit ?? key.replace(/-etc$/, "");
    return {
      key,
      name: typeName(key),
      unitName: GRAMMAR_UNITS.find((u) => u.key === unitKey)?.name ?? "",
      results: list.map((x) => x.r),
      school: list.filter((x) => !x.national).length,
      national: list.filter((x) => x.national).length,
      avgRate: rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10 : null,
    };
  });
}
