import type { ExamType, MatchStatus, Subject, Compatibility, Difficulty } from "./types";
import { NATIONAL_EXAM_TYPES } from "./types";

export const SUBJECTS: { id: Subject; label: string; icon: string; tone: string; soft: string; ring: string }[] = [
  { id: "korean", label: "국어", icon: "가", tone: "bg-red-600", soft: "bg-red-50 text-red-700", ring: "ring-red-500" },
  { id: "english", label: "영어", icon: "A", tone: "bg-blue-600", soft: "bg-blue-50 text-blue-700", ring: "ring-blue-500" },
  { id: "math", label: "수학", icon: "∑", tone: "bg-purple-600", soft: "bg-purple-50 text-purple-700", ring: "ring-purple-500" },
  { id: "social", label: "사회", icon: "◎", tone: "bg-orange-500", soft: "bg-orange-50 text-orange-700", ring: "ring-orange-500" },
  { id: "science", label: "과학", icon: "⚗", tone: "bg-green-600", soft: "bg-green-50 text-green-700", ring: "ring-green-500" },
  { id: "info", label: "정보", icon: "</>", tone: "bg-slate-700", soft: "bg-slate-100 text-slate-700", ring: "ring-slate-500" },
];
export const subjectMeta = (s: Subject) => SUBJECTS.find((x) => x.id === s)!;

export const EXAM_TYPES: { id: ExamType; label: string }[] = [
  { id: "midterm_1", label: "1학기 중간고사" },
  { id: "final_1", label: "1학기 기말고사" },
  { id: "midterm_2", label: "2학기 중간고사" },
  { id: "final_2", label: "2학기 기말고사" },
  { id: "other", label: "기타 시험" },
  { id: "hakpyeong", label: "전국연합학력평가 (외부)" },
  { id: "mopyeong", label: "수능 모의평가 (외부)" },
  { id: "suneung", label: "대학수학능력시험 (외부)" },
  { id: "achievement", label: "학업성취도평가 (외부)" },
];
export const examTypeLabel = (t: ExamType | null) => EXAM_TYPES.find((x) => x.id === t)?.label ?? "미확인";

export const MATCH_LABEL: Record<MatchStatus, { label: string; cls: string }> = {
  in_range: { label: "범위 내", cls: "bg-emerald-100 text-emerald-800" },
  partial: { label: "일부 포함", cls: "bg-amber-100 text-amber-800" },
  out_of_range: { label: "범위 외", cls: "bg-slate-200 text-slate-700" },
  review_required: { label: "확인 필요", cls: "bg-orange-100 text-orange-800" },
};

export const COMPAT_LABEL: Record<Compatibility, string> = {
  compatible: "호환 가능",
  partial: "일부 호환",
  incompatible: "호환 불가",
  review_required: "확인 필요",
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { low: "하", mid: "중", high: "상" };

/** 출처 학교 이름. 학평·모평·수능 같은 외부 기출은 학교가 없으므로 '외부 기출 (고N)'로 표시 */
export const sourceName = (schoolName: string | undefined, paper: { examType: ExamType | null; grade?: number | null } | undefined) =>
  schoolName ?? (paper?.examType && NATIONAL_EXAM_TYPES.includes(paper.examType) ? `외부 기출${paper.grade ? ` (고${paper.grade})` : ""}` : "학교 미확인");
