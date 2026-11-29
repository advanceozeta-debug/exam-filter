import { describe, expect, it } from "vitest";
import { grammarUnitOf, measuredRate } from "../grammar";
import type { Concept } from "../types";

const c = (id: string, name: string): Concept => ({ id, name, subject: "korean", curriculum: "2015", unit: "", schoolLevel: "high" }) as unknown as Concept;

describe("문법 단원 찾기", () => {
  it("우리 분류 ID는 끝부분으로", () => {
    expect(grammarUnitOf(c("C-2015-언매-phon", "음운 체계와 음운 변동"))?.key).toBe("phon");
    expect(grammarUnitOf(c("C-2022-화법과언어-hist", "중세·근대 국어"))?.key).toBe("hist");
    expect(grammarUnitOf(c("C-2015-언매-media", "매체 언어와 매체 자료"))).toBeNull();
    expect(grammarUnitOf(c("C-2022-화법과언어-debate", "토론"))).toBeNull();
  });
  it("직접 만든 개념은 이름으로, 문학·독서는 제외", () => {
    expect(grammarUnitOf(c("U-1", "음운의 변동"))?.key).toBe("phon");
    expect(grammarUnitOf(c("U-2", "높임 표현"))?.key).toBe("gram");
    expect(grammarUnitOf(c("C-2015-문학-mpoem", "현대시"))).toBeNull();
    expect(grammarUnitOf(c("C-2015-독서-read", "독서의 방법"))).toBeNull();
  });
  it("정답률 메모 읽기", () => {
    expect(measuredRate(["문항 풀 A의 3번", "실제 정답률 62.7% (응시자 98,000명)"])).toBe(62.7);
    expect(measuredRate(["정답률 자료 없음"])).toBeNull();
  });
});

import { grammarTypesOf } from "../grammar";
describe("문법 유형", () => {
  const cs = new Map([["C-2015-언매-phon", c("C-2015-언매-phon", "음운 체계와 음운 변동")], ["C-2015-언매-gram", c("C-2015-언매-gram", "문법 요소")], ["C-2015-독서-vocab", c("C-2015-독서-vocab", "어휘의 문맥적 의미")]]);
  const of = (id: string) => cs.get(id);
  const q = (cid: string, text: string, intent: string | null = null) => ({ concepts: [{ conceptId: cid, role: "core" }], questionType: intent, analysisText: text });
  it("출제의도 → 발문 순서로 유형을 찾는다", () => {
    expect(grammarTypesOf(q("C-2015-언매-phon", "1. <보기>의 ㉠~㉢에 대한 설명으로 적절한 것은? 비음화"), of)?.types).toEqual(["phon-change"]);
    expect(grammarTypesOf(q("C-2015-언매-phon", "1. <보기>를 보고 답하시오", "표준 발음법 이해하기"), of)?.types).toEqual(["phon-std"]);
    expect(grammarTypesOf(q("C-2015-언매-gram", "3. 밑줄 친 부분의 피동 표현으로 적절한 것은?"), of)?.types).toEqual(["gram-pass"]);
  });
  it("단서가 없으면 단원의 기타, 독서 어휘 문항은 문법이 아님", () => {
    expect(grammarTypesOf(q("C-2015-언매-gram", "5. ㉠~㉤에 대한 이해로 적절한 것은?"), of)?.types).toEqual(["gram-etc"]);
    expect(grammarTypesOf(q("C-2015-독서-vocab", "문맥상 바꿔 쓰기"), of)).toBeNull();
  });
});
