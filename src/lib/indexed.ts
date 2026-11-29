// 데이터셋 조회 색인: 문항이 수백~수천 개일 때 배열을 매번 처음부터 찾지 않도록 id → 항목 Map을 만든다.
// 같은 데이터셋 객체에 대해서는 한 번만 만들고 재사용한다 (데이터가 바뀌면 새 객체가 되므로 자동으로 새로 만듦).

import type { Concept, CurriculumMapping, Dataset, ExamPaper, Material, Passage, Question, School, Work } from "./types";

// 키에 null/undefined를 넣어도 되도록 (없는 값이면 undefined를 돌려준다)
type K = string | null | undefined;
export interface DatasetIndex {
  questions: Map<K, Question>;
  papers: Map<K, ExamPaper>;
  concepts: Map<K, Concept>;
  passages: Map<K, Passage>;
  materials: Map<K, Material>;
  schools: Map<K, School>;
  works: Map<K, Work>;
  mappingByOld: Map<K, CurriculumMapping>;
  mappingByNew: Map<K, CurriculumMapping>;
  questionsByPaper: Map<string, Question[]>;
}

const cache = new WeakMap<Dataset, DatasetIndex>();

const byId = <T extends { id: string }>(arr: T[]) => {
  const m = new Map<K, T>();
  for (const x of arr) if (!m.has(x.id)) m.set(x.id, x);
  return m;
};

export function idx(ds: Dataset): DatasetIndex {
  let i = cache.get(ds);
  if (i) return i;
  const mappingByOld = new Map<K, CurriculumMapping>();
  const mappingByNew = new Map<K, CurriculumMapping>();
  for (const m of ds.mappings) {
    if (!mappingByOld.has(m.oldConceptId)) mappingByOld.set(m.oldConceptId, m);
    if (m.newConceptId && !mappingByNew.has(m.newConceptId)) mappingByNew.set(m.newConceptId, m);
  }
  const questionsByPaper = new Map<string, Question[]>();
  for (const q of ds.questions) (questionsByPaper.get(q.examPaperId) ?? questionsByPaper.set(q.examPaperId, []).get(q.examPaperId)!).push(q);
  i = {
    questions: byId(ds.questions),
    papers: byId(ds.papers),
    concepts: byId(ds.concepts),
    passages: byId(ds.passages),
    materials: byId(ds.materials),
    schools: byId(ds.schools),
    works: byId(ds.works),
    mappingByOld,
    mappingByNew,
    questionsByPaper,
  };
  cache.set(ds, i);
  return i;
}
