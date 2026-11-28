// 유사 기출문제 묶기 (기획서 14-2): 실제 기출문제 중 같은 작품·본문 또는 같은 핵심 개념을 쓰는 문항.
// 새로운 유사 문제를 만들지 않는다.

import type { Dataset, Question } from "./types";

export interface SimilarHit {
  question: Question;
  reasons: string[];
  score: number;
}

export function similarQuestions(ds: Dataset, q: Question, limit = 10): SimilarHit[] {
  const works = (x: Question) =>
    new Set(x.references.filter((r) => r.targetType === "passage").map((r) => ds.passages.find((p) => p.id === r.targetId)?.workId).filter(Boolean) as string[]);
  const core = (x: Question) => new Set(x.concepts.filter((c) => c.role === "core").map((c) => to2022(ds, c.conceptId)));
  const myWorks = works(q);
  const myCore = core(q);
  const subject = ds.papers.find((p) => p.id === q.examPaperId)?.subject;
  const hits: SimilarHit[] = [];
  for (const o of ds.questions) {
    if (o.id === q.id || ds.papers.find((p) => p.id === o.examPaperId)?.subject !== subject) continue;
    const reasons: string[] = [];
    let score = 0;
    for (const w of works(o)) if (myWorks.has(w)) {
      reasons.push(`같은 작품/본문: ${ds.works.find((x) => x.id === w)?.title ?? w}`);
      score += 2;
    }
    for (const c of core(o)) if (c && myCore.has(c)) {
      reasons.push(`같은 개념: ${ds.concepts.find((x) => x.id === c)?.name ?? c}`);
      score += 1;
    }
    if (o.questionType && o.questionType === q.questionType && score > 0) score += 0.5;
    if (score > 0) hits.push({ question: o, reasons, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** 2015 개념은 대응표로 2022 개념 ID로 바꿔 비교한다 */
export function to2022(ds: Dataset, conceptId: string): string {
  const c = ds.concepts.find((x) => x.id === conceptId);
  if (c?.curriculum === "2015") return ds.mappings.find((m) => m.oldConceptId === conceptId)?.newConceptId ?? conceptId;
  return conceptId;
}
