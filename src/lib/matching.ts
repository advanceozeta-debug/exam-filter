// 시험 범위 매칭 알고리즘 (기획서 10장)
// 순수 함수로만 구성한다. AI 분석 결과(문항·개념·연결 관계)를 입력으로 받아
// 각 문항을 범위 내 / 일부 포함 / 범위 외 / 확인 필요 로 분류하고 판단 근거를 남긴다.

import { NATIONAL_EXAM_TYPES } from "./types";
import type {
  Compatibility,
  Dataset,
  ExamPaper,
  ExamRange,
  MatchResult,
  MatchStatus,
  Question,
  Reason,
} from "./types";

/** 5-5 최종 시험 범위 = 기본 + 추가 - 제외 */
export function effectiveRange(range: ExamRange) {
  const excludedConcepts = new Set(range.excluded.conceptIds);
  const excludedWorks = new Set(range.excluded.workIds);
  const concepts = new Set(
    [...range.base.conceptIds, ...range.additional.conceptIds].filter((c) => !excludedConcepts.has(c)),
  );
  const works = new Set(
    [...range.base.workIds, ...range.additional.workIds].filter((w) => !excludedWorks.has(w)),
  );
  return { concepts, works, excludedConcepts, excludedWorks };
}

/** 5-4 제외 범위와 포함 범위가 충돌하면 사용자에게 확인을 요청해야 한다. */
export function rangeConflicts(range: ExamRange) {
  const included = new Set([...range.base.conceptIds, ...range.additional.conceptIds]);
  const includedWorks = new Set([...range.base.workIds, ...range.additional.workIds]);
  return {
    conceptIds: range.excluded.conceptIds.filter((c) => included.has(c)),
    workIds: range.excluded.workIds.filter((w) => includedWorks.has(w)),
  };
}

/** 5-6 검색 범위 설정: 분류 이전에 검색 대상에서 빼는 조건 (분류 결과가 아님) */
export function passesSearchOptions(q: Question, paper: ExamPaper, range: ExamRange): boolean {
  const o = range.options;
  if (paper.subject !== range.subject) return false;
  if (paper.curriculum === "2015" && !o.include2015) return false;
  // 외부 기출(학력평가·모의평가·수능)은 학교와 상관없이 '외부 기출 포함'을 켰을 때만
  if (paper.examType && NATIONAL_EXAM_TYPES.includes(paper.examType)) {
    if (!o.includeNational) return false;
  } else if (range.schoolId) {
    const same = paper.schoolId === range.schoolId;
    if (o.sameSchoolOnly && !same) return false;
    if (!same && !o.includeOtherSchools) return false;
  }
  if (o.yearFrom && paper.year && paper.year < o.yearFrom) return false;
  if (o.yearTo && paper.year && paper.year > o.yearTo) return false;
  if (o.formats.length && !o.formats.includes(q.format)) return false;
  if (o.difficulties.length && q.difficulty && !o.difficulties.includes(q.difficulty)) return false;
  return true;
}

const severity: Record<MatchStatus, number> = { in_range: 0, partial: 1, review_required: 2, out_of_range: 3 };

export function classifyQuestion(q: Question, ds: Dataset, range: ExamRange): MatchResult {
  const reasons: Reason[] = [];
  const add = (step: string, effect: Reason["effect"], text: string) => reasons.push({ step, effect, text });
  const paper = ds.papers.find((p) => p.id === q.examPaperId);
  let compatibility: Compatibility = "compatible";

  if (!paper) {
    add("자료", "review_required", "문항이 속한 시험지 정보를 찾을 수 없습니다.");
    return finish(q.id, "review_required", reasons);
  }

  // 0. 분석 상태
  if (q.analysisStatus === "review_required" || q.analysisStatus === "failed") {
    add("분석 상태", "review_required", "AI가 문항을 정확하게 읽지 못해 검토가 필요합니다.");
  }

  // 1. 과목
  if (paper.subject !== range.subject) {
    add("1. 과목", "out_of_range", "선택한 과목과 다릅니다.");
    return finish(q.id, "out_of_range", reasons, compatibility);
  }

  // 2. 학교급·학년
  const paperLevel = ds.schools.find((s) => s.id === paper.schoolId)?.schoolLevel;
  if (paperLevel && paperLevel !== range.schoolLevel) {
    add("2. 학교급", "out_of_range", "학교급이 다릅니다.");
  }
  if (paper.grade == null) {
    add("2. 학년", "review_required", "시험지의 학년 정보가 확인되지 않았습니다.");
  }

  // 3. 출제 당시 교육과정
  if (!paper.curriculum) {
    add("3. 교육과정", "review_required", "출제 당시 교육과정을 확인할 수 없습니다.");
    compatibility = "review_required";
  } else {
    add("3. 교육과정", "info", `${paper.curriculum} 개정 교육과정 시험지입니다.`);
  }

  // 4. 2022 개정과의 호환성 + 개념을 2022 기준 ID로 변환
  /**
   * 다른 교육과정의 개념인데 대응표가 없을 때:
   * 시험 범위에 이름이 같은 개념이 있으면 같은 개념일 수 있으니 '확인 필요',
   * 없으면 범위와 관계없는 개념으로 보고 '범위 외' (대응표가 없다는 이유만으로 확인 필요가 쏟아지지 않도록)
   */
  const rangeConcepts = [...range.base.conceptIds, ...range.additional.conceptIds];
  const norm = (t: string) => t.replace(/[\s·()（）,]/g, "");
  const noMapping = (concept: { id: string; name: string; curriculum: string }) => {
    const same = rangeConcepts.find((id) => {
      const rc = ds.concepts.find((x) => x.id === id);
      return rc && norm(rc.name) === norm(concept.name);
    });
    if (same) {
      add("4. 호환성", "review_required", `'${concept.name}'(${concept.curriculum} 개정)은 시험 범위의 같은 이름 개념과 같은지 대응 자료가 없어 확인이 필요합니다.`);
      compatibility = worse(compatibility, "review_required");
      coreAs2022.push(same);
    } else {
      add("4. 호환성", "info", `'${concept.name}'은(는) ${concept.curriculum} 개정 개념이고, 시험 범위(${range.curriculum} 개정)에 대응하는 개념이 없습니다.`);
      compatibility = worse(compatibility, "review_required");
      coreAs2022.push(`__unmapped__${concept.id}`);
    }
  };
  const core = q.concepts.filter((c) => c.role === "core");
  const prereq = q.concepts.filter((c) => c.role === "prerequisite");
  const coreAs2022: (string | null)[] = [];

  for (const c of core) {
    const concept = ds.concepts.find((x) => x.id === c.conceptId);
    if (!concept) {
      add("4. 호환성", "review_required", `개념(${c.conceptId}) 정보가 교육과정 데이터에 없습니다.`);
      compatibility = worse(compatibility, "review_required");
      coreAs2022.push(null);
      continue;
    }
    if (concept.curriculum === range.curriculum) {
      coreAs2022.push(concept.id);
      continue;
    }
    // 시험 범위가 2015 개정이면 2022 개념을 대응표로 거꾸로 찾는다
    if (range.curriculum === "2015" && concept.curriculum === "2022") {
      const back = ds.mappings.find((x) => x.newConceptId === concept.id);
      if (!back) {
        noMapping(concept);
      } else {
        if (back.compatibility !== "compatible") compatibility = worse(compatibility, back.compatibility);
        add("4. 호환성", back.compatibility === "compatible" ? "info" : back.compatibility === "incompatible" ? "out_of_range" : back.compatibility, `'${concept.name}' → 2015 대응: ${back.rationale}`);
        coreAs2022.push(back.compatibility === "incompatible" ? null : back.oldConceptId);
      }
      continue;
    }
    const m = ds.mappings.find((x) => x.oldConceptId === concept.id);
    if (!m) {
      noMapping(concept);
    } else if (m.compatibility === "incompatible") {
      add("4. 호환성", "out_of_range", `'${concept.name}'은(는) 2022 개정에서 호환되지 않습니다: ${m.rationale}`);
      compatibility = worse(compatibility, "incompatible");
      coreAs2022.push(null);
    } else if (m.compatibility === "partial") {
      add("4. 호환성", "partial", `'${concept.name}' 일부 호환: ${m.rationale}`);
      compatibility = worse(compatibility, "partial");
      coreAs2022.push(m.newConceptId);
    } else if (m.compatibility === "review_required") {
      add("4. 호환성", "review_required", `'${concept.name}' 호환 여부 확인 필요: ${m.rationale}`);
      compatibility = worse(compatibility, "review_required");
      coreAs2022.push(m.newConceptId);
    } else {
      add("4. 호환성", "info", `'${concept.name}' 호환 가능: ${m.rationale}`);
      coreAs2022.push(m.newConceptId);
    }
  }

  // 5·7·8. 핵심 출제 개념이 최종 시험 범위에 포함되는지 (추가 범위 반영, 제외 범위 우선)
  const eff = effectiveRange(range);
  const nameOf = (id: string) => { const k = id.replace(/^__unmapped__/, ""); return ds.concepts.find((x) => x.id === k)?.name ?? k; };
  if (core.length === 0) {
    add("5. 핵심 개념", "review_required", "핵심 출제 개념이 분석되지 않았습니다.");
  } else {
    const ids = coreAs2022.filter((x): x is string => !!x);
    const excludedHit = ids.filter((id) => eff.excludedConcepts.has(id));
    const inHit = ids.filter((id) => eff.concepts.has(id));
    if (excludedHit.length) {
      add("8. 제외 범위", "out_of_range", `제외 범위에 해당하는 개념: ${excludedHit.map(nameOf).join(", ")}`);
    }
    if (ids.length > 0) {
      if (inHit.length === ids.length) {
        add("5. 핵심 개념", "in_range", `핵심 개념이 모두 시험 범위에 포함됩니다: ${inHit.map(nameOf).join(", ")}`);
      } else if (inHit.length > 0) {
        const outside = ids.filter((id) => !eff.concepts.has(id) && !eff.excludedConcepts.has(id));
        add("5. 핵심 개념", "partial", `일부 핵심 개념만 범위에 해당합니다. 범위 밖: ${outside.map(nameOf).join(", ")}`);
      } else if (!excludedHit.length) {
        add("5. 핵심 개념", "out_of_range", `주요 평가 개념이 시험 범위에 없습니다: ${ids.map(nameOf).join(", ")}`);
      }
    }
  }

  // 9. 선수 개념은 범위 밖이어도 제외 사유가 아니다
  if (prereq.length) {
    add("9. 선수 개념", "info", `선수 개념(${prereq.map((p) => nameOf(p.conceptId)).join(", ")})은 범위 판단에서 제외했습니다.`);
  }

  // 6. 작품·본문·지문 조건
  const rangeHasWorks = eff.works.size > 0 || eff.excludedWorks.size > 0;
  for (const ref of q.references.filter((r) => r.targetType === "passage")) {
    const p = ds.passages.find((x) => x.id === ref.targetId);
    if (!p) continue; // 10단계에서 누락으로 처리
    if (p.workId && eff.excludedWorks.has(p.workId)) {
      add("6. 작품 조건", "out_of_range", `제외 범위의 작품을 사용합니다: ${workTitle(ds, p.workId)}`);
    } else if (p.workId && rangeHasWorks && !eff.works.has(p.workId)) {
      if (p.passageType === "external" && range.options.allowExternalPassages) {
        add("6. 작품 조건", "info", `외부 지문(${workTitle(ds, p.workId)}) — 외부 지문 허용 설정으로 포함합니다.`);
      } else {
        add("6. 작품 조건", "review_required", `시험 범위에 없는 작품/본문을 함께 사용합니다: ${workTitle(ds, p.workId)}`);
      }
    } else if (p.workId && eff.works.has(p.workId)) {
      add("6. 작품 조건", "info", `시험 범위 작품/본문: ${workTitle(ds, p.workId)}`);
    }
  }

  // 10. 필요한 지문·자료가 모두 존재하는지
  for (const ref of q.references) {
    const exists =
      ref.targetType === "passage"
        ? ds.passages.some((p) => p.id === ref.targetId)
        : ds.materials.some((m) => m.id === ref.targetId);
    if (ref.required && !exists) {
      add("10. 필수 자료", "review_required", `필수 ${ref.targetType === "passage" ? "지문" : "자료"}(${ref.targetId})가 누락되었습니다.`);
    } else if (ref.reviewStatus === "needs_review") {
      add("10. 연결 관계", "review_required", `지문/자료(${ref.targetId})와의 연결 관계가 불확실합니다.`);
    }
  }

  // 7-8 선행 문항 의존
  for (const pid of q.prerequisiteQuestionIds) {
    const pq = ds.questions.find((x) => x.id === pid);
    if (!pq) {
      add("선행 문항", "review_required", `선행 문항(${pid})을 찾을 수 없습니다.`);
      continue;
    }
    const pr = classifyQuestion({ ...pq, prerequisiteQuestionIds: [] }, ds, range);
    if (pr.status === "in_range") {
      add("선행 문항", "info", `원본 ${pq.originalNumber}번 결과를 사용합니다. 문제집에 함께 포함됩니다.`);
    } else {
      add("선행 문항", "review_required", `선행 문항(원본 ${pq.originalNumber}번)이 범위 내가 아니므로 자동 추출하지 않습니다.`);
    }
  }

  // 11. 최종 분류: 범위 외 > 확인 필요 > 일부 포함 > 범위 내
  let status: MatchStatus = "in_range";
  for (const r of reasons) if (r.effect !== "info" && severity[r.effect] > severity[status]) status = r.effect;
  if (!reasons.some((r) => r.effect === "in_range") && status === "in_range") status = "review_required";
  return finish(q.id, status, reasons, compatibility);
}

function finish(questionId: string, status: MatchStatus, reasons: Reason[], compatibility: Compatibility = "review_required"): MatchResult {
  return { questionId, status, compatibility, reasons };
}

const compatOrder: Compatibility[] = ["compatible", "partial", "review_required", "incompatible"];
function worse(a: Compatibility, b: Compatibility): Compatibility {
  return compatOrder.indexOf(b) > compatOrder.indexOf(a) ? b : a;
}

function workTitle(ds: Dataset, id: string) {
  return ds.works.find((w) => w.id === id)?.title ?? id;
}

export interface SearchSummary {
  results: MatchResult[];
  counts: Record<MatchStatus, number> & { total: number; c2022: number; c2015: number };
}

export function searchQuestions(ds: Dataset, range: ExamRange): SearchSummary {
  const candidates = ds.questions.filter((q) => {
    const paper = ds.papers.find((p) => p.id === q.examPaperId);
    return paper && passesSearchOptions(q, paper, range);
  });
  const results = candidates.map((q) => classifyQuestion(q, ds, range));
  const counts = { total: results.length, in_range: 0, partial: 0, out_of_range: 0, review_required: 0, c2022: 0, c2015: 0 };
  for (const r of results) {
    counts[r.status]++;
    if (r.status === "in_range") {
      const q = ds.questions.find((x) => x.id === r.questionId)!;
      const cur = ds.papers.find((p) => p.id === q.examPaperId)?.curriculum;
      if (cur === "2022") counts.c2022++;
      if (cur === "2015") counts.c2015++;
    }
  }
  // 13-5 2022 개정 문항 우선 표시
  const cur = (r: MatchResult) =>
    ds.papers.find((p) => p.id === ds.questions.find((q) => q.id === r.questionId)?.examPaperId)?.curriculum;
  results.sort((a, b) => severity[a.status] - severity[b.status] || (cur(a) === "2022" ? -1 : 0) - (cur(b) === "2022" ? -1 : 0));
  return { results, counts };
}
