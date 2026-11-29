// 실전 모의고사 구성 (기획서 14-3): 기존 기출문제만 조합한다. 부족하면 부족한 수를 알린다.

import type { Dataset, Difficulty, Question } from "./types";
import { idx } from "./indexed";

export interface MockSettings {
  count: number;
  difficultyRatio: Record<Difficulty, number>; // 비율(합 무관)
  writtenRatio: number; // 0~1, 서술형 비율
  balanceUnits: boolean;
  yearFrom?: number;
  yearTo?: number;
  seed?: number;
}

export interface MockPlan {
  questionIds: string[];
  shortfall: number;
  notes: string[];
}

function rng(seed: number) {
  let s = seed || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export function composeMock(ds: Dataset, candidateIds: string[], st: MockSettings): MockPlan {
  const rand = rng(st.seed ?? Date.now() % 2147483647);
  const notes: string[] = [];
  let pool = candidateIds
    .map((id) => idx(ds).questions.get(id))
    .filter((q): q is Question => !!q)
    .filter((q) => {
      const y = idx(ds).papers.get(q.examPaperId)?.year;
      return (!st.yearFrom || !y || y >= st.yearFrom) && (!st.yearTo || !y || y <= st.yearTo);
    });
  pool = pool.sort(() => rand() - 0.5);

  const unitOf = (q: Question) => ds.concepts.find((c) => c.id === q.concepts.find((x) => x.role === "core")?.conceptId)?.unit ?? "미분류";
  const wantWritten = Math.round(st.count * st.writtenRatio);
  const totalRatio = Object.values(st.difficultyRatio).reduce((a, b) => a + b, 0) || 1;
  const wantDiff = Object.fromEntries((Object.keys(st.difficultyRatio) as Difficulty[]).map((d) => [d, Math.round((st.count * st.difficultyRatio[d]) / totalRatio)])) as Record<Difficulty, number>;

  const chosen: Question[] = [];
  const take = (pred: (q: Question) => boolean, n: number) => {
    // 단원 균형: 단원별로 번갈아 뽑는다
    const left = pool.filter((q) => !chosen.includes(q) && pred(q));
    const byUnit = new Map<string, Question[]>();
    left.forEach((q) => (byUnit.get(unitOf(q)) ?? byUnit.set(unitOf(q), []).get(unitOf(q))!).push(q));
    const lists = st.balanceUnits ? [...byUnit.values()] : [left];
    let added = 0;
    while (added < n && lists.some((l) => l.length)) {
      for (const l of lists) {
        if (added >= n) break;
        const q = l.shift();
        if (q) {
          chosen.push(q);
          added++;
        }
      }
    }
    return added;
  };

  // 1) 형식 비율 → 2) 형식 안에서 난이도 비율 → 3) 남는 자리는 아무 문항으로
  for (const fmt of ["written", "multiple_choice"] as const) {
    const need = fmt === "written" ? wantWritten : st.count - wantWritten;
    let got = 0;
    for (const d of ["low", "mid", "high"] as const) {
      const share = Math.round((need * (wantDiff[d] / Math.max(1, st.count))));
      got += take((q) => q.format === fmt && q.difficulty === d, share);
    }
    got += take((q) => q.format === fmt, need - got);
    if (got < need) notes.push(`${fmt === "written" ? "서술형" : "객관식"} 문항이 ${need - got}개 부족해 다른 형식으로 채웠습니다.`);
  }
  take(() => true, st.count - chosen.length);
  if (pool.some((q) => !q.difficulty)) notes.push("난이도가 지정되지 않은 문항은 난이도 비율과 무관하게 채워질 수 있습니다.");

  // 선행 문항이 필요한 문항은 선행 문항을 바로 앞에 둔다 (선행 문항이 후보에 없으면 제외)
  const ids: string[] = [];
  for (const q of chosen) {
    const okPre = q.prerequisiteQuestionIds.every((p) => candidateIds.includes(p));
    if (!okPre) {
      notes.push(`원본 ${q.displayNumber ?? q.originalNumber}번은 선행 문항이 범위 밖이라 제외했습니다.`);
      continue;
    }
    for (const p of q.prerequisiteQuestionIds) if (!ids.includes(p)) ids.push(p);
    if (!ids.includes(q.id)) ids.push(q.id);
  }
  const final = ids.slice(0, Math.max(st.count, ids.length));
  return { questionIds: final, shortfall: Math.max(0, st.count - final.length), notes };
}
