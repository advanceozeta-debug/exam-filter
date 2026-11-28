import { describe, expect, it } from "vitest";
import { guessMeta, pairAnswers } from "../bulk";

describe("파일 이름으로 시험 정보 추측", () => {
  it("학교·연도·학기·시험·학년·과목", () => {
    expect(guessMeta("2024_한빛중_1학기_중간_2학년_국어.pdf")).toEqual({
      year: 2024, semester: 1, examType: "midterm_1", schoolName: "한빛중학교", schoolLevel: "middle", grade: 2, subject: "korean",
    });
    expect(guessMeta("서울고등학교 2023 2학기 기말 고1 수학.pdf")).toMatchObject({ schoolName: "서울고등학교", schoolLevel: "high", year: 2023, examType: "final_2", grade: 1, subject: "math" });
  });
  it("정보가 없으면 비워 둔다", () => {
    expect(guessMeta("scan0001.jpg")).toEqual({});
  });
});

describe("정답표 짝짓기", () => {
  it("이름이 같으면 짝, 애매하면 짝짓지 않는다", () => {
    const m = pairAnswers(["2024 한빛중 중간 국어.pdf", "2024 한빛중 중간 국어 정답.pdf", "2023 한빛중 기말 수학.pdf", "2023 한빛중 기말 수학 답지.jpg", "답지.png"]);
    expect(m.get("2024 한빛중 중간 국어.pdf")).toBe("2024 한빛중 중간 국어 정답.pdf");
    expect(m.get("2023 한빛중 기말 수학.pdf")).toBe("2023 한빛중 기말 수학 답지.jpg");
    expect([...m.values()]).not.toContain("답지.png");
  });
});

describe("외부 기출 파일 이름", () => {
  it("모의평가·학력평가·수능", () => {
    expect(guessMeta("2025학년도 6월 모의평가 국어.pdf")).toMatchObject({ examType: "mopyeong", schoolLevel: "high", grade: 3, subject: "korean", year: 2025 });
    expect(guessMeta("2024 3월 학력평가 고1 수학.pdf")).toMatchObject({ examType: "hakpyeong", schoolLevel: "high", grade: 1, subject: "math" });
    expect(guessMeta("2026 수능 영어 정답.pdf")).toMatchObject({ examType: "suneung", subject: "english" });
  });
});
