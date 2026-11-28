// ⚠️ 예시 데이터 — 실제 기출문제가 아니다.
// 학교, 작품, 문항, 교육과정 대응은 모두 데이터 구조와 매칭 로직을 확인하기 위해 만든 가상 자료다.
// 화면에서도 항상 '예시 데이터'로 표시한다. 2단계에서 실제 업로드·분석 결과로 대체된다.

import type { Dataset, SourceRegion } from "./types";

const r = (page: number, y: number, height: number, x = 0.06, width = 0.42): SourceRegion[] => [
  { page, x, y, width, height },
];

export const SAMPLE_NOTICE = "예시 데이터입니다. 실제 기출문제가 아니며, 화면과 매칭 로직 확인용 가상 자료입니다.";

export const sampleDataset: Dataset = {
  schools: [
    { id: "SCH-A", name: "예시중학교", schoolLevel: "middle", region: "예시시" },
    { id: "SCH-B", name: "가상중학교", schoolLevel: "middle", region: "예시시" },
  ],

  concepts: [
    // 국어 (2022)
    { id: "K22-THEME", curriculum: "2022", subject: "korean", unit: "문학", name: "작품의 주제", schoolLevel: "middle", grade: 1 },
    { id: "K22-FIG", curriculum: "2022", subject: "korean", unit: "문학", name: "비유적 표현", schoolLevel: "middle", grade: 1 },
    { id: "K22-COMP", curriculum: "2022", subject: "korean", unit: "문학", name: "작품 비교 감상", schoolLevel: "middle", grade: 1 },
    { id: "K22-PHON", curriculum: "2022", subject: "korean", unit: "문법", name: "음운 변동", schoolLevel: "middle", grade: 1 },
    { id: "K22-POS", curriculum: "2022", subject: "korean", unit: "문법", name: "품사", schoolLevel: "middle", grade: 1 },
    // 수학 (2022)
    { id: "M22-COORD", curriculum: "2022", subject: "math", unit: "좌표평면과 그래프", name: "순서쌍과 좌표", schoolLevel: "middle", grade: 1 },
    { id: "M22-PROP", curriculum: "2022", subject: "math", unit: "좌표평면과 그래프", name: "정비례와 반비례", schoolLevel: "middle", grade: 1 },
    { id: "M22-ARITH", curriculum: "2022", subject: "math", unit: "수와 연산", name: "정수와 유리수의 사칙계산", schoolLevel: "middle", grade: 1 },
    { id: "M22-STAT", curriculum: "2022", subject: "math", unit: "자료의 정리와 해석", name: "도수분포표와 히스토그램", schoolLevel: "middle", grade: 1 },
    // 수학 (2015) — 과거 시험지 문항의 개념
    { id: "M15-COORD", curriculum: "2015", subject: "math", unit: "좌표평면과 그래프", name: "순서쌍과 좌표", schoolLevel: "middle", grade: 1 },
    { id: "M15-PROP", curriculum: "2015", subject: "math", unit: "좌표평면과 그래프", name: "정비례와 반비례", schoolLevel: "middle", grade: 1 },
    { id: "M15-ARITH", curriculum: "2015", subject: "math", unit: "정수와 유리수", name: "정수와 유리수의 계산", schoolLevel: "middle", grade: 1 },
    { id: "M15-X", curriculum: "2015", subject: "math", unit: "예시 단원", name: "예시 삭제 개념", schoolLevel: "middle", grade: 1 },
  ],

  // 예시 대응표 — 공식 교육과정 자료로 검증한 것이 아니다 (3단계에서 NCIC 원문 기반으로 구축)
  mappings: [
    { oldConceptId: "M15-COORD", newConceptId: "M22-COORD", compatibility: "compatible", rationale: "예시 대응: 동일 개념으로 가정" },
    { oldConceptId: "M15-PROP", newConceptId: "M22-PROP", compatibility: "compatible", rationale: "예시 대응: 동일 개념으로 가정" },
    { oldConceptId: "M15-ARITH", newConceptId: "M22-ARITH", compatibility: "compatible", rationale: "예시 대응: 동일 개념으로 가정" },
    { oldConceptId: "M15-X", newConceptId: null, compatibility: "incompatible", rationale: "예시 대응: 현재 교육과정에서 삭제된 개념으로 가정" },
  ],

  works: [
    { id: "W-A", title: "「봄길」 (예시 작품 A)", author: "예시 작가" },
    { id: "W-B", title: "「겨울 강」 (예시 작품 B)", author: "가상 작가" },
  ],

  papers: [
    { id: "EX-K1", schoolId: "SCH-A", year: 2025, grade: 1, semester: 1, examType: "midterm_1", subject: "korean", curriculum: "2022", source: "예시 데이터", permission: "private_owner", analysisStatus: "analyzed", isSample: true },
    { id: "EX-M1", schoolId: "SCH-A", year: 2021, grade: 1, semester: 2, examType: "midterm_2", subject: "math", curriculum: "2015", source: "예시 데이터", permission: "private_owner", analysisStatus: "analyzed", isSample: true },
    { id: "EX-M2", schoolId: "SCH-B", year: 2025, grade: 1, semester: 2, examType: "midterm_2", subject: "math", curriculum: "2022", source: "예시 데이터", permission: "school_provided", analysisStatus: "analyzed", isSample: true },
  ],

  passages: [
    {
      id: "P-K1-A", examPaperId: "EX-K1", passageType: "literature", workId: "W-A", isCommon: true,
      instructionText: "[1~4] 다음 글을 읽고 물음에 답하시오.", instructionRange: [1, 4],
      previewText: "(예시 지문) 돌담 아래 ㉠햇살은 / 오래 접어 둔 편지처럼 펼쳐지고 …",
      regions: r(1, 0.08, 0.3),
    },
    {
      id: "P-K1-B", examPaperId: "EX-K1", passageType: "literature", workId: "W-B", isCommon: false, label: "(나)",
      previewText: "(예시 지문) 얼어붙은 강은 / 말을 아끼는 사람처럼 …",
      regions: r(2, 0.08, 0.18, 0.52),
    },
  ],

  materials: [
    { id: "B-K1-2", examPaperId: "EX-K1", materialType: "보기", isCommon: false, previewText: "<보기> (예시) 비유는 대상을 다른 대상에 빗대어 표현하는 방법이다.", regions: r(1, 0.62, 0.1) },
    { id: "G-M1-10", examPaperId: "EX-M1", materialType: "그래프", isCommon: true, previewText: "(예시 그래프) 원점을 지나는 직선 y = ax 와 점 A, B 가 표시된 좌표평면", regions: r(1, 0.1, 0.25) },
  ],

  questions: [
    // ---- 국어 예시 시험지 (10-3 예시 상황 재현) ----
    {
      id: "EX-K1-Q1", examPaperId: "EX-K1", originalNumber: 1, questionType: "주제 파악", format: "multiple_choice",
      previewText: "1. 윗글의 주제로 가장 적절한 것은? ① … ⑤ …", difficulty: "low", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [{ targetType: "passage", targetId: "P-K1-A", required: true, reviewStatus: "confirmed" }],
      concepts: [{ conceptId: "K22-THEME", role: "core" }], prerequisiteQuestionIds: [], regions: r(1, 0.4, 0.1),
    },
    {
      id: "EX-K1-Q2", examPaperId: "EX-K1", originalNumber: 2, questionType: "표현상 특징", format: "multiple_choice",
      previewText: "2. <보기>를 참고할 때, ㉠에 대한 설명으로 적절한 것은? ① … ⑤ …", difficulty: "mid", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [
        { targetType: "passage", targetId: "P-K1-A", required: true, reviewStatus: "confirmed" },
        { targetType: "material", targetId: "B-K1-2", required: true, reviewStatus: "confirmed" },
      ],
      concepts: [{ conceptId: "K22-FIG", role: "core" }], prerequisiteQuestionIds: [], regions: r(1, 0.52, 0.1),
    },
    {
      id: "EX-K1-Q3", examPaperId: "EX-K1", originalNumber: 3, questionType: "문법", format: "multiple_choice",
      previewText: "3. 윗글의 '햇살은'을 발음할 때 일어나는 음운 변동으로 옳은 것은? ① … ⑤ …", difficulty: "mid", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [{ targetType: "passage", targetId: "P-K1-A", required: true, reviewStatus: "confirmed" }],
      concepts: [{ conceptId: "K22-PHON", role: "core" }], prerequisiteQuestionIds: [], regions: r(1, 0.74, 0.1),
    },
    {
      id: "EX-K1-Q4", examPaperId: "EX-K1", originalNumber: 4, questionType: "작품 비교", format: "written",
      previewText: "4. 윗글과 (나)의 공통점을 서술하시오.", difficulty: "high", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [
        { targetType: "passage", targetId: "P-K1-A", required: true, reviewStatus: "confirmed" },
        { targetType: "passage", targetId: "P-K1-B", required: true, reviewStatus: "confirmed" },
      ],
      concepts: [{ conceptId: "K22-THEME", role: "core" }, { conceptId: "K22-COMP", role: "core" }], prerequisiteQuestionIds: [], regions: r(2, 0.3, 0.12, 0.52),
    },

    // ---- 수학 예시 시험지 (2015 개정, 공통 그래프 + 의존 문항) ----
    {
      id: "EX-M1-Q10", examPaperId: "EX-M1", originalNumber: 10, questionType: "좌표 읽기", format: "multiple_choice",
      previewText: "10. 위 그래프에서 점 A의 좌표는? ① … ⑤ …", difficulty: "low", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [{ targetType: "material", targetId: "G-M1-10", required: true, reviewStatus: "confirmed" }],
      concepts: [{ conceptId: "M15-COORD", role: "core" }, { conceptId: "M15-ARITH", role: "prerequisite" }], prerequisiteQuestionIds: [], regions: r(1, 0.38, 0.1),
    },
    {
      id: "EX-M1-Q11", examPaperId: "EX-M1", originalNumber: 11, questionType: "관계식 구하기", format: "multiple_choice",
      previewText: "11. 위 그래프가 나타내는 x와 y 사이의 관계식은? ① … ⑤ …", difficulty: "mid", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [{ targetType: "material", targetId: "G-M1-10", required: true, reviewStatus: "confirmed" }],
      concepts: [{ conceptId: "M15-PROP", role: "core" }], prerequisiteQuestionIds: [], regions: r(1, 0.5, 0.1),
    },
    {
      id: "EX-M1-Q12", examPaperId: "EX-M1", originalNumber: 12, questionType: "함숫값", format: "written",
      previewText: "12. 11번에서 구한 관계식을 이용하여 x = 6일 때 y의 값을 구하시오.", difficulty: "mid", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [{ targetType: "material", targetId: "G-M1-10", required: true, reviewStatus: "confirmed" }],
      concepts: [{ conceptId: "M15-PROP", role: "core" }], prerequisiteQuestionIds: ["EX-M1-Q11"], regions: r(1, 0.62, 0.1),
    },
    {
      id: "EX-M1-Q13", examPaperId: "EX-M1", originalNumber: 13, questionType: "예시", format: "multiple_choice",
      previewText: "13. (예시) 현재 교육과정에서 삭제된 개념을 묻는 문항", difficulty: "mid", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "analyzed",
      references: [], concepts: [{ conceptId: "M15-X", role: "core" }], prerequisiteQuestionIds: [], regions: r(1, 0.74, 0.1, 0.52),
    },
    {
      id: "EX-M1-Q14", examPaperId: "EX-M1", originalNumber: 14, questionType: "표 해석", format: "multiple_choice",
      previewText: "14. 위 표를 보고 … (표 영역이 인식되지 않음)", difficulty: "mid", difficultySource: "ai_estimated",
      originalAnswer: null, analysisStatus: "review_required",
      references: [{ targetType: "material", targetId: "T-M1-14-MISSING", required: true, reviewStatus: "needs_review" }],
      concepts: [{ conceptId: "M15-PROP", role: "core" }], prerequisiteQuestionIds: [], regions: r(2, 0.1, 0.12),
    },

    // ---- 다른 학교 예시 시험지 (2022 개정) ----
    {
      id: "EX-M2-Q5", examPaperId: "EX-M2", originalNumber: 5, questionType: "정비례", format: "multiple_choice",
      previewText: "5. y가 x에 정비례하고 x = 2일 때 y = 8이다. … ① … ⑤ …", difficulty: "low", difficultySource: "ai_estimated",
      originalAnswer: "③", analysisStatus: "verified",
      references: [], concepts: [{ conceptId: "M22-PROP", role: "core" }], prerequisiteQuestionIds: [], regions: r(1, 0.4, 0.1),
    },
  ],
};
