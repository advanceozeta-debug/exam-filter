// 한꺼번에 올리기: 파일 이름에서 시험 정보를 추측하고(사용자가 확인·수정), 정답표 파일을 시험지와 짝지어 준다.
// 추측은 기본값일 뿐이며, 확인되지 않은 값은 '모름'으로 남긴다.

import type { ExamType, SchoolLevel, Subject } from "./types";

export const ACCEPT_EXT = /\.(pdf|jpe?g|png)$/i;
export const MAX_FILE_MB = 300; // 파일 1개 최대 용량
export const MAX_FILES = 200; // 한 번에 올릴 수 있는 파일 수

export interface GuessedMeta {
  schoolName?: string;
  schoolLevel?: SchoolLevel;
  grade?: number;
  subject?: Subject;
  year?: number;
  semester?: 1 | 2;
  examType?: ExamType;
}

const SUBJECT_WORDS: [RegExp, Subject][] = [
  [/국어|문학|독서|화법|언어와\s*매체|korean/i, "korean"],
  [/영어|english/i, "english"],
  [/수학|대수|미적분|확률과\s*통계|기하|math/i, "math"],
  [/사회|지리|역사|한국사|정치|경제|윤리|법과|통합사회|social/i, "social"],
  [/과학|물리|화학|생명|지구|통합과학|science/i, "science"],
  [/정보|인공지능|프로그래밍|informatics/i, "info"],
];

export function guessMeta(fileName: string): GuessedMeta {
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[_\-.()[\]]+/g, " ");
  const g: GuessedMeta = {};
  const y = name.match(/(20\d{2})/);
  if (y) g.year = Number(y[1]);
  const sem = name.match(/([12])\s*학기/);
  if (sem) g.semester = Number(sem[1]) as 1 | 2;
  // 외부 시험: 학력평가·모의평가·수능·학업성취도평가
  if (/학력\s*평가|학평|전국\s*연합/.test(name)) g.examType = "hakpyeong";
  else if (/모의\s*평가|모평|평가원/.test(name)) g.examType = "mopyeong";
  else if (/수능|수학\s*능력\s*시험/.test(name)) g.examType = "suneung";
  else if (/학업\s*성취도/.test(name)) g.examType = "achievement";
  const mid = /중간/.test(name);
  const fin = /기말/.test(name);
  if ((mid || fin) && !g.examType) {
    const s = g.semester ?? 1;
    g.examType = (mid ? `midterm_${s}` : `final_${s}`) as ExamType;
  }
  const school = name.match(/([가-힣A-Za-z0-9]+?)(중학교|고등학교|여자중학교|여자고등학교|중|고)(?=\s|$|\d)/);
  if (school && school[1].length >= 1 && !/^\d+$/.test(school[1])) {
    const high = /고/.test(school[2]);
    g.schoolLevel = high ? "high" : "middle";
    g.schoolName = school[1] + (high ? (school[2].startsWith("여자") ? "여자고등학교" : "고등학교") : school[2].startsWith("여자") ? "여자중학교" : "중학교");
  }
  const gr = name.match(/([123])\s*학년/) ?? name.match(/(?:중|고)\s*([123])(?![\d학])/);
  if (g.examType && ["hakpyeong", "mopyeong", "suneung"].includes(g.examType) && !g.schoolLevel) g.schoolLevel = "high";
  if (g.examType === "mopyeong" || g.examType === "suneung") g.grade ??= 3;
  if (gr) g.grade = Number(gr[1]);
  for (const [re, s] of SUBJECT_WORDS) if (re.test(name)) {
    g.subject = s;
    break;
  }
  return g;
}

export const isAnswerFile = (name: string) => /정답|답지|해답|답안|answer|key/i.test(name);

/** 정답표 파일을 같은 이름(정답·답지 같은 말을 뺀 이름)의 시험지와 짝짓는다. */
export function pairAnswers(names: string[]): Map<string, string> {
  const norm = (n: string) =>
    n.replace(/\.[^.]+$/, "").replace(/정답표?|답지|해답|답안|문제지?|시험지|answer|key|exam/gi, "").replace(/[\s_\-.()[\]]+/g, "").toLowerCase();
  const exams = names.filter((n) => !isAnswerFile(n));
  const out = new Map<string, string>(); // 시험지 이름 → 정답표 이름
  for (const a of names.filter(isAnswerFile)) {
    const key = norm(a);
    const exact = exams.find((e) => norm(e) === key && !out.has(e));
    if (exact) {
      out.set(exact, a);
      continue;
    }
    // 정확히 같지 않으면 연도·학기·시험·과목 정보가 모두 같은 시험지가 하나뿐일 때만 짝짓는다
    const ga = guessMeta(a);
    const cands = exams.filter((e) => {
      if (out.has(e)) return false;
      const ge = guessMeta(e);
      return ga.year === ge.year && ga.examType === ge.examType && ga.subject === ge.subject && ga.schoolName === ge.schoolName && (ga.year || ga.subject);
    });
    if (cands.length === 1) out.set(cands[0], a);
  }
  return out;
}
