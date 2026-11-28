import { describe, expect, it } from "vitest";
import { classifyQuestion, rangeConflicts, searchQuestions } from "../matching";
import { assembleWorkbook } from "../workbook";
import { sampleDataset as ds } from "../sample-data";
import type { ExamRange } from "../types";

const baseOptions = {
  include2015: true, sameSchoolOnly: false, includeOtherSchools: true,
  formats: [], difficulties: [], allowExternalPassages: false,
} as ExamRange["options"];

const koreanRange: ExamRange = {
  id: "R1", schoolId: "SCH-A", schoolLevel: "middle", grade: 1, subject: "korean", examType: "midterm_1", curriculum: "2022",
  base: { conceptIds: ["K22-THEME", "K22-FIG"], workIds: ["W-A"] },
  additional: { conceptIds: [], workIds: [] },
  excluded: { conceptIds: [], workIds: [] },
  options: baseOptions,
};

const mathRange: ExamRange = {
  ...koreanRange, id: "R2", subject: "math",
  base: { conceptIds: ["M22-COORD", "M22-PROP"], workIds: [] },
};

const status = (id: string, range: ExamRange) => classifyQuestion(ds.questions.find((q) => q.id === id)!, ds, range).status;

describe("10-3 공통 지문과 개별 문항의 범위 판단", () => {
  it("작품 A + 비유법 범위에서 1·2번 범위 내, 3번 범위 외, 4번 확인 필요", () => {
    expect(status("EX-K1-Q1", koreanRange)).toBe("in_range");
    expect(status("EX-K1-Q2", koreanRange)).toBe("in_range");
    expect(status("EX-K1-Q3", koreanRange)).toBe("out_of_range");
    expect(status("EX-K1-Q4", koreanRange)).toBe("review_required");
  });

  it("모든 판단에 근거가 기록된다", () => {
    for (const q of ds.questions.filter((x) => x.examPaperId === "EX-K1")) {
      expect(classifyQuestion(q, ds, koreanRange).reasons.length).toBeGreaterThan(0);
    }
  });
});

describe("제외 범위 우선 (5-4)", () => {
  it("제외 개념은 기본 범위에 있어도 범위 외", () => {
    const r = { ...koreanRange, excluded: { conceptIds: ["K22-FIG"], workIds: [] } };
    expect(status("EX-K1-Q2", r)).toBe("out_of_range");
    expect(rangeConflicts(r).conceptIds).toEqual(["K22-FIG"]);
  });
  it("제외 작품을 쓰는 문항은 범위 외", () => {
    const r = { ...koreanRange, excluded: { conceptIds: [], workIds: ["W-A"] } };
    expect(status("EX-K1-Q1", r)).toBe("out_of_range");
  });
  it("추가 범위로 들어온 개념은 포함된다", () => {
    const r = { ...koreanRange, additional: { conceptIds: ["K22-PHON"], workIds: [] } };
    expect(status("EX-K1-Q3", r)).toBe("in_range");
  });
});

describe("2015 개정 호환성과 선수 개념", () => {
  it("호환 가능 2015 문항은 범위 내, 선수 개념(사칙계산)은 제외 사유가 아님", () => {
    expect(status("EX-M1-Q10", mathRange)).toBe("in_range");
  });
  it("호환 불가 개념은 범위 외", () => {
    expect(status("EX-M1-Q13", mathRange)).toBe("out_of_range");
  });
  it("필수 자료 누락 / 인식 오류는 확인 필요", () => {
    expect(status("EX-M1-Q14", mathRange)).toBe("review_required");
  });
  it("2015 포함을 끄면 2015 문항은 검색 대상에서 빠진다", () => {
    const { results } = searchQuestions(ds, { ...mathRange, options: { ...baseOptions, include2015: false } });
    expect(results.map((r) => r.questionId)).toEqual(["EX-M2-Q5"]);
  });
  it("다른 학교 미포함이면 다른 학교 문항이 빠진다", () => {
    const { results } = searchQuestions(ds, { ...mathRange, options: { ...baseOptions, includeOtherSchools: false } });
    expect(results.some((r) => r.questionId === "EX-M2-Q5")).toBe(false);
  });
});

describe("7-8 문항 간 의존 관계", () => {
  it("선행 문항이 범위 내면 의존 문항도 범위 내", () => {
    expect(status("EX-M1-Q12", mathRange)).toBe("in_range");
  });
  it("선행 문항이 범위 밖이면 확인 필요", () => {
    // 선행 문항(11번)만 범위 밖이 되도록 11번의 핵심 개념을 호환 불가 개념으로 바꾼 데이터
    const ds2 = { ...ds, questions: ds.questions.map((q) => (q.id === "EX-M1-Q11" ? { ...q, concepts: [{ conceptId: "M15-X", role: "core" as const }] } : q)) };
    const q12 = ds2.questions.find((q) => q.id === "EX-M1-Q12")!;
    expect(classifyQuestion(q12, ds2, mathRange).status).toBe("review_required");
  });
});

describe("문제집 구성 (11-3, 11-4, 7-5)", () => {
  it("1·3번만 고르면 공통 지문 1회 + 안내 문구, 2번의 개별 보기는 빠진다", () => {
    const wb = assembleWorkbook(ds, ["EX-K1-Q1", "EX-K1-Q3"]);
    const kinds = wb.blocks.map((b) => (b.kind === "question" ? `Q${b.question.originalNumber}` : b.kind === "passage" ? b.passage.id : b.material.id));
    expect(kinds).toEqual(["P-K1-A", "Q1", "Q3"]);
    const p = wb.blocks[0];
    expect(p.kind === "passage" && p.note).toBe("원본 1~4번 공통 지문이며, 이 문제집에는 원본 1번과 3번 문항만 포함되어 있습니다.");
  });
  it("2번만 고르면 공통 지문 A와 개별 보기 B를 모두 가져온다", () => {
    const wb = assembleWorkbook(ds, ["EX-K1-Q2"]);
    const ids = wb.blocks.map((b) => (b.kind === "question" ? b.question.id : b.kind === "passage" ? b.passage.id : b.material.id));
    expect(ids).toEqual(["P-K1-A", "EX-K1-Q2", "B-K1-2"]);
  });
  it("4번은 (가)와 (나)를 모두 포함한다", () => {
    const wb = assembleWorkbook(ds, ["EX-K1-Q4"]);
    expect(wb.blocks.filter((b) => b.kind === "passage").length).toBe(2);
  });
  it("의존 문항을 고르면 선행 문항이 앞에 자동 포함된다", () => {
    const wb = assembleWorkbook(ds, ["EX-M1-Q12"]);
    const qs = wb.blocks.filter((b) => b.kind === "question");
    expect(qs.map((b) => b.kind === "question" && [b.question.originalNumber, b.addedAsPrerequisite])).toEqual([[11, true], [12, false]]);
  });
  it("필수 자료가 누락된 문항은 출력하지 않고 검토 대상으로 표시", () => {
    const wb = assembleWorkbook(ds, ["EX-M1-Q14"]);
    expect(wb.blocks.length).toBe(0);
    expect(wb.issues.length).toBe(1);
  });
});

import { composeMock } from "../mock";
import { similarQuestions } from "../similar";

describe("모의고사 (14-3)", () => {
  it("실제 후보 문항만 쓰고 부족하면 부족 수를 알린다", () => {
    const cands = ["EX-K1-Q1", "EX-K1-Q2"];
    const p = composeMock(ds, cands, { count: 5, difficultyRatio: { low: 1, mid: 1, high: 1 }, writtenRatio: 0, balanceUnits: true, seed: 7 });
    expect(p.questionIds.every((id) => cands.includes(id))).toBe(true);
    expect(p.questionIds).toHaveLength(2);
    expect(p.shortfall).toBe(3);
  });
  it("선행 문항은 바로 앞에 함께 들어간다", () => {
    const p = composeMock(ds, ["EX-M1-Q11", "EX-M1-Q12"], { count: 2, difficultyRatio: { low: 1, mid: 1, high: 1 }, writtenRatio: 0.5, balanceUnits: false, seed: 3 });
    expect(p.questionIds.indexOf("EX-M1-Q11")).toBeLessThan(p.questionIds.indexOf("EX-M1-Q12"));
  });
});

describe("유사 기출 (14-2)", () => {
  it("같은 작품·같은 개념(2015→2022 대응 포함)으로 묶는다", () => {
    const q = ds.questions.find((x) => x.id === "EX-M2-Q5")!;
    const ids = similarQuestions(ds, q).map((h) => h.question.id);
    expect(ids).toContain("EX-M1-Q11"); // 2015 정비례 → 2022 정비례
    const k = similarQuestions(ds, ds.questions.find((x) => x.id === "EX-K1-Q1")!);
    expect(k[0].reasons.join()).toContain("같은 작품");
  });
});

describe("외부 기출 검색 조건", () => {
  it("외부 기출 포함을 켜야 학력평가 문항이 검색된다", () => {
    const ds2 = { ...ds, papers: ds.papers.map((p) => (p.id === "EX-M2" ? { ...p, examType: "hakpyeong" as const, schoolId: null } : p)) };
    const off = searchQuestions(ds2, mathRange).results.map((r) => r.questionId);
    const on = searchQuestions(ds2, { ...mathRange, options: { ...baseOptions, includeNational: true } }).results.map((r) => r.questionId);
    expect(off).not.toContain("EX-M2-Q5");
    expect(on).toContain("EX-M2-Q5");
  });
});
