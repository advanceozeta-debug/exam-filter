// 맞춤형 문제집 구성 (기획서 7-5, 7-7, 7-8, 11-3, 11-4, 11-5)
// 선택된 문항에 필요한 지문·보기·자료를 모으고, 공통 지문은 한 번만 출력한다.
// 원본 지시문은 수정하지 않고, 일부 문항만 포함되면 별도 안내 문구를 덧붙인다.

import type { Dataset, Material, Passage, Question } from "./types";

export type WorkbookBlock =
  | { kind: "passage"; passage: Passage; note?: string }
  | { kind: "material"; material: Material; note?: string }
  | { kind: "question"; question: Question; workbookNumber: number; addedAsPrerequisite: boolean };

export interface WorkbookIssue {
  questionId: string;
  text: string;
}

export interface AssembledWorkbook {
  blocks: WorkbookBlock[];
  issues: WorkbookIssue[]; // 11-5 검증 실패 → 자동 출력하지 않고 검토 표시
}

export function assembleWorkbook(ds: Dataset, orderedIds: string[]): AssembledWorkbook {
  const issues: WorkbookIssue[] = [];
  const byId = new Map(ds.questions.map((q) => [q.id, q]));

  // 선행 문항을 앞에 끼워 넣고 중복 제거
  const finalIds: { id: string; prereq: boolean }[] = [];
  const seen = new Set<string>();
  const push = (id: string, prereq: boolean, depth = 0) => {
    if (seen.has(id) || depth > 10) return;
    const q = byId.get(id);
    if (!q) {
      issues.push({ questionId: id, text: "문항 정보를 찾을 수 없습니다." });
      return;
    }
    for (const p of q.prerequisiteQuestionIds) push(p, true, depth + 1);
    seen.add(id);
    finalIds.push({ id, prereq });
  };
  for (const id of orderedIds) push(id, false);

  const included = new Set(finalIds.map((x) => x.id));
  const emitted = new Set<string>();
  const blocks: WorkbookBlock[] = [];
  let n = 0;

  for (const { id, prereq } of finalIds) {
    const q = byId.get(id)!;
    let broken = false;
    const pending: WorkbookBlock[] = [];
    const pendingIds: string[] = [];

    // 필요한 지문/공통 자료를 문항 앞에 (한 번만)
    for (const ref of q.references.filter((r) => r.required)) {
      if (ref.targetType === "passage") {
        const p = ds.passages.find((x) => x.id === ref.targetId);
        if (!p) {
          broken = true;
          issues.push({ questionId: id, text: `필수 지문(${ref.targetId})이 누락되어 출력하지 않았습니다.` });
          continue;
        }
        if (emitted.has(p.id) || pendingIds.includes(p.id)) continue;
        pendingIds.push(p.id);
        pending.push({ kind: "passage", passage: p, note: subsetNote(ds, p.id, p.instructionRange, included) });
      } else {
        const m = ds.materials.find((x) => x.id === ref.targetId);
        if (!m) {
          broken = true;
          issues.push({ questionId: id, text: `필수 자료(${ref.targetId})가 누락되어 출력하지 않았습니다.` });
          continue;
        }
        if (!m.isCommon || m.embeddedInQuestionId) continue; // 개별 보기는 문항 뒤에, 문항 영역 안 보기는 따로 출력하지 않음
        if (emitted.has(m.id) || pendingIds.includes(m.id)) continue;
        pendingIds.push(m.id);
        pending.push({ kind: "material", material: m, note: subsetNote(ds, m.id, undefined, included) });
      }
    }
    // 하나라도 누락되면 이 문항과 그 문항을 위해 모은 자료를 모두 출력하지 않는다
    if (broken) continue;
    pendingIds.forEach((x) => emitted.add(x));
    blocks.push(...pending);
    n++;
    blocks.push({ kind: "question", question: q, workbookNumber: n, addedAsPrerequisite: prereq });

    // 개별 보기·자료는 해당 문항에만
    for (const ref of q.references.filter((r) => r.required && r.targetType === "material")) {
      const m = ds.materials.find((x) => x.id === ref.targetId);
      if (m && !m.isCommon && !m.embeddedInQuestionId && !emitted.has(m.id)) {
        emitted.add(m.id);
        blocks.push({ kind: "material", material: m });
      }
    }
  }
  return { blocks, issues };
}

/** 11-4 '원본 1~3번 공통 지문이며, 이 문제집에는 원본 1번과 3번 문항만 포함되어 있습니다.' */
function subsetNote(ds: Dataset, targetId: string, range: [number, number] | undefined, included: Set<string>) {
  const users = ds.questions.filter((q) => q.references.some((r) => r.targetId === targetId));
  if (users.length < 2) return undefined;
  const nums = users.map((q) => q.originalNumber).sort((a, b) => a - b);
  const inc = users.filter((q) => included.has(q.id)).map((q) => q.originalNumber).sort((a, b) => a - b);
  if (inc.length === users.length) return undefined;
  const [lo, hi] = range ?? [nums[0], nums[nums.length - 1]];
  return `원본 ${lo}~${hi}번 공통 ${range ? "지문" : "자료"}이며, 이 문제집에는 원본 ${joinKo(inc)} 문항만 포함되어 있습니다.`;
}

function joinKo(nums: number[]) {
  const s = nums.map((x) => `${x}번`);
  if (s.length <= 1) return s.join("");
  return `${s.slice(0, -1).join(", ")}과 ${s[s.length - 1]}`;
}
