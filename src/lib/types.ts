// 도메인 타입 — db/schema.sql 과 1:1로 대응한다.

export type Subject = "korean" | "english" | "math" | "social" | "science";
export type SchoolLevel = "middle" | "high";
export type Curriculum = "2015" | "2022";
export type ExamType = "midterm_1" | "final_1" | "midterm_2" | "final_2" | "other";
export type AnalysisStatus = "pending" | "analyzing" | "analyzed" | "review_required" | "verified" | "failed";
export type ReviewStatus = "unreviewed" | "confirmed" | "needs_review" | "corrected";
export type Compatibility = "compatible" | "partial" | "incompatible" | "review_required";
export type MatchStatus = "in_range" | "partial" | "out_of_range" | "review_required";
export type QuestionFormat = "multiple_choice" | "written";
export type Difficulty = "low" | "mid" | "high";

export interface School {
  id: string;
  name: string;
  schoolLevel: SchoolLevel;
  region?: string;
}

export interface Concept {
  id: string;
  curriculum: Curriculum;
  subject: Subject;
  unit: string;
  name: string;
  schoolLevel: SchoolLevel;
  grade?: number;
}

export interface CurriculumMapping {
  oldConceptId: string; // 2015
  newConceptId: string | null; // 2022 (삭제된 개념이면 null)
  compatibility: Compatibility;
  levelDifference?: string;
  rationale: string;
}

export interface Work {
  id: string;
  title: string;
  author?: string;
}

export interface SourceRegion {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  order?: number;
}

export interface Passage {
  id: string;
  examPaperId: string;
  passageType: "literature" | "nonfiction" | "textbook" | "external" | "dialogue";
  label?: string; // (가), (나)
  workId?: string;
  isCommon: boolean;
  instructionText?: string; // 원본 지시문 그대로
  instructionRange?: [number, number];
  previewText: string; // 1단계: 원본 이미지 대신 표시할 텍스트
  regions: SourceRegion[];
}

export interface Material {
  id: string;
  examPaperId: string;
  materialType: "보기" | "표" | "그래프" | "그림" | "지도" | "실험 자료" | "수식" | "공통 조건";
  isCommon: boolean;
  previewText: string;
  regions: SourceRegion[];
}

export interface QuestionReference {
  targetType: "passage" | "material";
  targetId: string;
  required: boolean;
  reviewStatus: ReviewStatus;
  rationale?: string;
}

export interface QuestionConcept {
  conceptId: string;
  role: "core" | "prerequisite";
  rationale?: string;
}

export interface Question {
  id: string;
  examPaperId: string;
  originalNumber: number;
  questionType: string;
  format: QuestionFormat;
  previewText: string;
  difficulty?: Difficulty;
  difficultySource?: "ai_estimated" | "measured";
  originalAnswer: string | null; // 정답표가 없으면 null
  analysisStatus: AnalysisStatus;
  references: QuestionReference[];
  concepts: QuestionConcept[];
  prerequisiteQuestionIds: string[];
  regions: SourceRegion[];
}

export interface ExamPaper {
  id: string;
  schoolId: string | null;
  year: number | null;
  grade: number | null;
  semester: 1 | 2 | null;
  examType: ExamType | null;
  subject: Subject;
  subSubject?: string;
  curriculum: Curriculum | null;
  source: string;
  permission: "private_owner" | "school_provided" | "public_allowed" | "licensed";
  analysisStatus: AnalysisStatus;
  isSample: boolean; // 예시 데이터 표시용
}

export interface RangeSpec {
  conceptIds: string[];
  workIds: string[];
  freeText?: string;
}

export interface SearchOptions {
  include2015: boolean;
  sameSchoolOnly: boolean;
  includeOtherSchools: boolean;
  yearFrom?: number;
  yearTo?: number;
  formats: QuestionFormat[];
  difficulties: Difficulty[];
  desiredCount?: number;
  allowExternalPassages: boolean;
}

export interface ExamRange {
  id: string;
  schoolId: string | null;
  schoolLevel: SchoolLevel;
  grade: number;
  subject: Subject;
  examType: ExamType;
  examDate?: string;
  curriculum: Curriculum;
  textbook?: { publisher: string; leadAuthor: string; edition?: string };
  base: RangeSpec;
  additional: RangeSpec;
  excluded: RangeSpec;
  options: SearchOptions;
}

export interface Dataset {
  schools: School[];
  concepts: Concept[];
  mappings: CurriculumMapping[];
  works: Work[];
  papers: ExamPaper[];
  passages: Passage[];
  materials: Material[];
  questions: Question[];
}

export interface Reason {
  step: string; // 10-1 판단 순서의 단계
  effect: MatchStatus | "info";
  text: string;
}

export interface MatchResult {
  questionId: string;
  status: MatchStatus;
  compatibility: Compatibility;
  reasons: Reason[];
}
