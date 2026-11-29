import { describe, expect, it } from "vitest";
import { analyzeLayout, parseAnswerSheet, readingOrder } from "../analysis/layout";
import type { OcrLine } from "../types";

// 2단 시험지를 흉내 낸 줄 데이터
const L = (text: string, x: number, y: number, w = 0.4): OcrLine => ({ text, x, y, w, h: 0.015 });
const page1: OcrLine[] = [
  L("2025학년도 1학기 중간고사 국어 1학년", 0.2, 0.03, 0.6),
  L("1학년 반 번 이름", 0.6, 0.06, 0.3),
  L("[1~3] 다음 글을 읽고 물음에 답하시오.", 0.06, 0.12),
  L("「봄길」 돌담 아래 햇살은", 0.06, 0.15),
  L("오래 접어 둔 편지처럼", 0.06, 0.17),
  L("1. 윗글의 주제로 적절한 것은?", 0.06, 0.4),
  L("① 가 ② 나 ③ 다 ④ 라 ⑤ 마", 0.06, 0.43),
  L("2. <보기>를 참고할 때 적절한 것은?", 0.06, 0.55),
  L("<보기>", 0.06, 0.58),
  L("비유는 다른 대상에 빗대는 것", 0.06, 0.6),
  L("① 가 ② 나 ③ 다 ④ 라 ⑤ 마", 0.06, 0.65),
  L("3. 윗글의 표현 방법은?", 0.53, 0.12),
  L("① 가 ② 나 ③ 다 ④ 라 ⑤ 마", 0.53, 0.15),
  L("4. 3번에서 구한 결과를 이용하여 쓰시오.", 0.53, 0.3),
  L("- 1 -", 0.48, 0.95, 0.04),
];
const page2: OcrLine[] = [
  L("다음 자료를 보고 두 물음에 답하시오.", 0.06, 0.1),
  L("(표) 인구 변화", 0.06, 0.13),
  L("5. 위 자료에 대한 설명으로 옳은 것은?", 0.06, 0.3),
  L("① ② ③ ④ ⑤", 0.06, 0.33),
  L("6. 위 자료를 해석한 것은?", 0.06, 0.5),
  L("① ② ③ ④ ⑤", 0.06, 0.53),
  L("서술형 1. 윗글의 주제를 쓰시오.", 0.53, 0.1),
  L("(조건) 한 문장으로 쓸 것", 0.53, 0.13),
  L("답:", 0.53, 0.3),
];

const r = analyzeLayout("T", [{ index: 1, lines: page1 }, { index: 2, lines: page2 }], {
  works: [{ id: "W1", title: "봄길" }],
  concepts: [{ id: "C1", curriculum: "2022", subject: "korean", unit: "문학", name: "비유", schoolLevel: "middle" }],
});
const q = (n: number) => r.questions.find((x) => x.originalNumber === n)!;

describe("2단 읽기 순서", () => {
  it("왼쪽 단 다음 오른쪽 단", () => {
    const order = readingOrder([{ index: 1, lines: page1 }]).map((l) => l.text.slice(0, 2));
    expect(order.indexOf("3.")).toBeGreaterThan(order.indexOf("2."));
  });
});

describe("구조 분석", () => {
  it("문항 번호를 모두 찾는다", () => {
    expect(r.questions.map((x) => x.displayNumber)).toEqual(["1", "2", "3", "4", "5", "6", "서술형 1"]);
  });
  it("[1~3] 지시문의 공통 지문을 1~3번에 연결하고 4번에는 연결하지 않는다", () => {
    const p = r.passages[0];
    expect(p.instructionRange).toEqual([1, 3]);
    expect(p.workId).toBe("W1");
    for (const n of [1, 2, 3]) expect(q(n).references.some((x) => x.targetId === p.id && x.reviewStatus === "confirmed")).toBe(true);
    expect(q(4).references.some((x) => x.targetId === p.id)).toBe(false);
  });
  it("2번의 <보기>는 2번에만 연결된 개별 보기", () => {
    expect(r.materials).toHaveLength(1);
    expect(r.materials[0].embeddedInQuestionId).toBe(q(2).id);
    expect(q(1).references.some((x) => x.targetType === "material")).toBe(false);
  });
  it("'두 물음' 지시문은 다음 두 문항에 연결", () => {
    const p = r.passages[1];
    expect(q(5).references[0].targetId).toBe(p.id);
    expect(q(6).references[0].targetId).toBe(p.id);
  });
  it("선행 문항 관계", () => {
    expect(q(4).prerequisiteQuestionIds).toEqual([q(3).id]);
  });
  it("서술형 형식 / 객관식 형식", () => {
    expect(q(101).format).toBe("written");
    expect(q(1).format).toBe("multiple_choice");
  });
  it("이름 줄은 개인정보 영역, 쪽 번호는 영역에서 제외", () => {
    expect(r.privacy[1]).toHaveLength(1);
    expect(r.questions.some((x) => x.analysisText?.includes("- 1 -"))).toBe(false);
  });
  it("문항 영역은 다음 문항 시작 직전까지 (그림 포함)", () => {
    const reg = q(1).regions[0];
    expect(reg.y + reg.height).toBeLessThanOrEqual(0.55);
    expect(reg.y + reg.height).toBeGreaterThan(0.5);
  });
  it("개념은 자동 제안만 하고 문항은 검토 대상", () => {
    expect(q(2).concepts.map((c) => c.conceptId)).toEqual(["C1"]);
    expect(r.questions.every((x) => x.analysisStatus === "review_required")).toBe(true);
  });
});

describe("정답표", () => {
  it("번호-답 쌍만 읽는다", () => {
    const m = parseAnswerSheet("1 ③ 2. ⑤ 3번 ① 서술형은 별도");
    expect([...m.entries()]).toEqual([[1, "③"], [2, "⑤"], [3, "①"]]);
  });
});

import { groupWordsIntoLines } from "../analysis/ingest";
describe("단어 → 줄 묶기", () => {
  it("같은 높이라도 2단 사이 간격에서 나누고, 순서를 가로로 맞춘다", () => {
    const w = (text: string, x: number, y: number) => ({ text, x, y, w: text.length * 10, h: 12 });
    const lines = groupWordsIntoLines([w("다른", 86, 101), w("3.", 600, 100), w("대상을", 50, 100), w("윗글", 630, 99)], 1000, 1000);
    expect(lines.map((l) => l.text)).toEqual(["대상을 다른", "3. 윗글"]);
  });
});

import { validateAiQuestion } from "../analysis/ai";
describe("AI 결과 검증 (16장 형식)", () => {
  it("기획서 예시 형식은 통과, 잘못된 좌표·정답 생성 표시는 실패", () => {
    const ok = { question_id: "Q002", exam_paper_id: "EXAM001", original_number: 2, required_passages: ["P001"], required_materials: ["B001"], required_questions: [], core_concepts: ["비유법"], prerequisite_concepts: [], match_status: "review_required", source_regions: [{ page: 1, x: 0.1, y: 0.4, width: 0.8, height: 0.25 }], difficulty_type: "ai_estimated", answer: null };
    expect(validateAiQuestion(ok).ok).toBe(true);
    expect(validateAiQuestion({ ...ok, source_regions: [{ page: 1, x: 2, y: 0, width: 1, height: 1 }] }).ok).toBe(false);
    expect(validateAiQuestion({ ...ok, match_status: "maybe" }).ok).toBe(false);
  });
});

import { findBogiBoxes, isBogiLabel } from "../analysis/layout";
import { findHLines } from "../analysis/ingest";

const P = (text: string, y: number, x = 0.06) => ({ text, x, y, w: 0.38, h: 0.015, page: 1, col: 0, colX0: 0, colX1: 0.5 });

describe("<보기> 찾기", () => {
  it("문장 속 '<보기>를'은 제목이 아니다", () => {
    expect(isBogiLabel("2. <보기>를 참고할 때")).toBe(false);
    expect(isBogiLabel("<보기>를 참고하여")).toBe(false);
    for (const t of ["<보기>", "〈 보 기 〉", "[보기]", "【보기】", "(보기)", "─ <보기> ─", "<보기> 비유는 대상을", "보 기", "く보기>"]) expect(isBogiLabel(t)).toBe(true);
  });
  it("문항 첫 줄이 아니라 제목 줄부터 선택지 앞까지", () => {
    const lines = [P("2. <보기>를 참고할 때 적절한 것은?", 0.3), P("<보기>", 0.33), P("비유는 다른 대상에 빗대는 것", 0.35), P("① 가 ② 나", 0.4)];
    const [b] = findBogiBoxes(lines, () => [], lines.map((l) => l.text).join("\n"));
    expect(b.region.y).toBeGreaterThan(0.32);
    expect(b.region.y + b.region.height).toBeLessThan(0.4);
    expect(b.text).not.toContain("참고할 때");
  });
  it("상자 테두리(가로선)에 맞춰 경계를 잡는다", () => {
    const lines = [P("3. 다음 <보기>에서 옳은 것은?", 0.3), P("<보기>", 0.335), P("ㄱ. 가", 0.36), P("ㄴ. 나", 0.38), P("① ㄱ ② ㄴ", 0.45)];
    const hl = [{ y: 0.33, x0: 0.05, x1: 0.45 }, { y: 0.42, x0: 0.05, x1: 0.45 }];
    const [b] = findBogiBoxes(lines, () => hl, "");
    expect(b.region.y).toBeLessThan(0.33);
    expect(b.region.y + b.region.height).toBeGreaterThan(0.42);
    expect(b.why).toContain("테두리");
  });
  it("제목 없이 ㄱ·ㄴ·ㄷ 항목만 있어도 보기로 본다", () => {
    const lines = [P("4. 옳은 것만을 있는 대로 고른 것은?", 0.3), P("ㄱ. 가", 0.33), P("ㄴ. 나", 0.35), P("ㄷ. 다", 0.37), P("① ㄱ ② ㄴ", 0.4)];
    const [b] = findBogiBoxes(lines, () => [], "");
    expect(b.text.startsWith("ㄱ.")).toBe(true);
    expect(b.sure).toBe(false);
  });
  it("제목 없는 상자는 가로선 두 줄로 찾고 '추정'으로 표시", () => {
    const lines = [P("5. 다음 자료에 대한 설명으로 옳은 것은?", 0.3), P("인구가 늘었다", 0.35), P("① ② ③", 0.42)];
    const [b] = findBogiBoxes(lines, () => [{ y: 0.33, x0: 0.05, x1: 0.45 }, { y: 0.39, x0: 0.05, x1: 0.45 }], "");
    expect(b.sure).toBe(false);
    expect(b.text).toBe("인구가 늘었다");
  });
});

describe("가로선 찾기", () => {
  it("길게 이어진 선만 찾는다", () => {
    const W = 100, H = 50;
    const d = new Uint8ClampedArray(W * H * 4).fill(255);
    const dot = (x: number, y: number) => { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; };
    for (let x = 10; x < 90; x++) dot(x, 20); // 긴 선
    for (let x = 10; x < 15; x++) dot(x, 30); // 짧은 글자 조각
    const h = findHLines(d, W, H);
    expect(h).toHaveLength(1);
    expect(h[0].y).toBeCloseTo(0.4);
  });
});

describe("OCR이 선택지를 '3)'으로 읽은 경우", () => {
  it("새 문항으로 오인하지 않는다", () => {
    const L2 = (text: string, y: number): OcrLine => ({ text, x: 0.06, y, w: 0.8, h: 0.015 });
    const r2 = analyzeLayout("O", [{ index: 1, lines: [L2("1. 주제로 적절한 것은?", 0.1), L2("0) 기다림 (2) 그리움", 0.13), L2("3) 분노 ® 체념", 0.16), L2("2. 다음 중 옳은 것은?", 0.3), L2("① 가 ② 나 ③ 다", 0.33)] }]);
    expect(r2.questions.map((q) => q.displayNumber)).toEqual(["1", "2"]);
  });
});

import { restoreChoiceMarks } from "../analysis/layout";
describe("원문자 복원 (분석용 텍스트)", () => {
  it("OCR이 잘못 읽은 선택지 표시를 차례로 ①~⑤로", () => {
    expect(restoreChoiceMarks("4. 기울기는? 0)1 (2)2 (3)3 @4 ®5")).toBe("4. 기울기는? ① 1 ② 2 ③ 3 ④ 4 ⑤ 5");
    expect(restoreChoiceMarks("서술형 (1) 답")).toBe("서술형 (1) 답");
  });
});

import { parseInstruction } from "../analysis/layout";
describe("지시문 범위 형식", () => {
  it("여러 학교 형식", () => {
    expect(parseInstruction("[1～2] 다음 글을 읽고 물음에 답하시오.")).toEqual({ range: [1, 2] });
    expect(parseInstruction("[선택형 1~6, 서답형 1~3] 다음 글을 읽고")).toEqual({ range: [1, 6], writtenRange: [1, 3] });
    expect(parseInstruction("[선택형 21, 서답형 3] 다음 글을 읽고")).toEqual({ range: [21, 21], writtenRange: [3, 3] });
    expect(parseInstruction("※ 다음 글을 읽고 물음에 답하시오. (선택형 4-6)")).toEqual({ range: [4, 6] });
    expect(parseInstruction("※ <보기>를 바탕으로 5번과 6번, 두 물음에 답하시오.")).toEqual({ range: [5, 6] });
    expect(parseInstruction("2. 윗글을 바탕으로 <보기>를")).toBeNull();
  });
});

describe("한 문항짜리 지시문", () => {
  it("[24] 다음 글을 읽고… 는 24번 지문, '[1] 이생은…'은 아님", () => {
    expect(parseInstruction("[24] 다음 글을 읽고 물음에 답하시오.")).toEqual({ range: [24, 24] });
    expect(parseInstruction("[1] 이생(이춘풍)은 명문가의 후손으로")).toBeNull();
  });
});
