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
