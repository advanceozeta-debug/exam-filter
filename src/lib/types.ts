// 도메인 타입 — db/schema.sql 과 1:1로 대응한다.

export type Subject = "korean" | "english" | "math" | "social" | "science" | "info";
export type SchoolLevel = "middle" | "high";
export type Curriculum = "2015" | "2022";
export type ExamType = "midterm_1" | "final_1" | "midterm_2" | "final_2" | "other" | "hakpyeong" | "mopyeong" | "suneung" | "achievement";
/** 학교 내신 시험인지, 전국 단위 외부 시험(학력평가·모의평가·수능·학업성취도평가)인지 */
export const NATIONAL_EXAM_TYPES: ExamType[] = ["hakpyeong", "mopyeong", "suneung", "achievement"];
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
  subSubject?: string;
  keywords?: string[]; // 문항 텍스트에서 개념 후보를 찾을 때 쓰는 단어
  standardIds?: string[];
  userDefined?: boolean;
}

export interface CurriculumStandard {
  id: string;
  curriculum: Curriculum;
  schoolLevel: SchoolLevel;
  gradeBand: string;
  subject: Subject;
  subSubject?: string;
  code: string; // 공식 성취기준 코드 — 공식 원문에서 옮긴 것만
  content: string;
  source: string; // 공식 출처 URL/문서명
}

export interface Textbook {
  id: string;
  curriculum: Curriculum;
  subject: Subject;
  schoolLevel: SchoolLevel;
  grade: number;
  publisher: string;
  leadAuthor: string;
  edition?: string;
  units: { name: string; pageFrom?: number; pageTo?: number; conceptIds: string[]; workIds: string[] }[];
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
  subject?: Subject;
  kind?: "literature" | "textbook" | "external";
  aliases?: string[]; // 시험지에서 찾을 때 쓸 다른 표기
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
  instructionWrittenRange?: [number, number]; // [선택형 1~6, 서답형 1~3]의 서답형 범위
  instructionRegion?: SourceRegion; // 지시문 줄 위치 (검토 화면 노란색 표시)
  previewText: string; // 1단계: 원본 이미지 대신 표시할 텍스트
  regions: SourceRegion[];
}

export interface Material {
  id: string;
  examPaperId: string;
  materialType: "보기" | "표" | "그래프" | "그림" | "지도" | "실험 자료" | "수식" | "공통 조건";
  isCommon: boolean;
  embeddedInQuestionId?: string; // 문항 영역 안에 이미 포함된 보기 → 문제집에서 따로 출력하지 않음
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
  originalNumber: number; // 서술형 n 은 100+n 으로 저장
  displayNumber?: string; // 화면 표시용 원본 번호 (예: '서술형 2')
  analysisText?: string; // 검색·분석용 전체 텍스트 (출력은 원본 영역)
  questionType: string;
  format: QuestionFormat;
  previewText: string;
  difficulty?: Difficulty;
  difficultySource?: "ai_estimated" | "measured" | "user_estimated";
  originalAnswer: string | null; // 정답표가 없으면 null
  analysisStatus: AnalysisStatus;
  references: QuestionReference[];
  concepts: QuestionConcept[];
  prerequisiteQuestionIds: string[];
  regions: SourceRegion[];
  reviewNotes?: string[]; // 자동 분석이 남긴 검토 사유
  points?: number;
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
  fileName?: string;
  fileHash?: string;
  pageCount?: number;
  hasAnswerSheet?: boolean;
  analysisMethod?: string; // 예: 'PDF 텍스트 + 규칙 기반 분석', 'OCR + 규칙 기반 분석'
  reviewNotes?: string[];
  createdAt?: string;
}

export interface OcrLine {
  text: string;
  x: number; // 페이지 기준 0~1
  y: number;
  w: number;
  h: number;
  conf?: number;
}

export interface PaperPage {
  paperId: string;
  index: number; // 1부터
  width: number; // 렌더링 이미지 픽셀
  height: number;
  imageKey: string; // IndexedDB 키
  textSource: "pdf-text" | "ocr";
  lines: OcrLine[];
  privacy: SourceRegion[]; // 이름·학번 등 가릴 영역
  meanConfidence?: number;
  hLines?: { y: number; x0: number; x1: number }[]; // 페이지 이미지의 가로선 (상자 테두리)
}

export interface WrongAnswer {
  questionId: string;
  reason: string;
  myAnswer?: string;
  log: { at: string; result: "correct" | "wrong" | "unknown"; answer?: string }[];
  state: "todo" | "reviewing" | "done";
  createdAt: string;
}

export interface MockExam {
  id: string;
  title: string;
  createdAt: string;
  minutes: number;
  questionIds: string[];
  settings: Record<string, unknown>;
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
  includeNational?: boolean; // 외부 기출(전국연합학력평가·모의평가·수능 등) 포함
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
  /** 문법 범위 (문법 모아 보기용). separate: 시험 범위와 따로 정함, types: 풀 문법 유형 (비면 전부) */
  grammar?: { separate: boolean; types: string[] };
}

export interface Dataset {
  standards?: CurriculumStandard[];
  textbooks?: Textbook[];
  pages?: PaperPage[];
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
