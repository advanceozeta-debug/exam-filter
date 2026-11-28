"use client";

// 시험지 1장을 등록하고 분석하는 전체 흐름 (기획서 2장 1~7단계)
// 업로드 → 중복 확인 → 전처리·텍스트 인식 → 구조 분석 → 정답표 연결 → 저장(검토 대기)

import { idbSet } from "../idb";
import { uid, type UserData } from "../userdata";
import type { Curriculum, ExamPaper, ExamType, PaperPage, SchoolLevel, Subject } from "../types";
import { extractText, ingestFile, sha256, type IngestOptions, type Progress } from "./ingest";
import { idbGet } from "../idb";
import { analyzeLayout, parseAnswerSheet } from "./layout";

export interface PaperMeta {
  schoolName: string;
  schoolLevel: SchoolLevel;
  grade: number | null;
  subject: Subject;
  subSubject?: string;
  year: number | null;
  semester: 1 | 2 | null;
  examType: ExamType | null;
  curriculum: Curriculum | null;
  source: string;
  permission: ExamPaper["permission"];
}

export async function hashFile(file: File) {
  return sha256(file);
}

export async function registerAndAnalyze(
  file: File,
  answerFile: File | null,
  meta: PaperMeta,
  user: UserData,
  onProgress: Progress,
  opts: IngestOptions = {},
): Promise<(d: UserData) => UserData> {
  const hash = await sha256(file);
  const paperId = `U${hash.slice(0, 10)}`;

  // 원본 보존
  await idbSet(`file:${paperId}:original`, file);
  if (answerFile) await idbSet(`file:${paperId}:answers`, answerFile);

  const pages = await ingestFile(file, onProgress, opts);
  const pageRecords: PaperPage[] = [];
  for (const p of pages) {
    const key = `file:${paperId}:page:${p.index}`;
    await idbSet(key, p.image);
    pageRecords.push({ paperId, index: p.index, width: p.width, height: p.height, imageKey: key, textSource: p.textSource, lines: p.lines, privacy: [], meanConfidence: p.meanConfidence, hLines: p.hLines });
  }

  onProgress("시험지 구조 분석 중", 0.95);
  const result = analyzeLayout(
    paperId,
    pages.map((p) => ({ index: p.index, lines: p.lines, meanConfidence: p.meanConfidence, hLines: p.hLines })),
    { concepts: user.concepts.filter((c) => c.subject === meta.subject), works: user.works.filter((w) => !w.subject || w.subject === meta.subject) },
  );
  for (const pr of pageRecords) pr.privacy = result.privacy[pr.index] ?? [];

  // 정답표 — 확인된 것만 연결, 나머지는 미확인
  const notes = [...result.paperNotes];
  if (answerFile) {
    onProgress("정답표 읽는 중", 0.97);
    const text = await extractText(answerFile, () => undefined);
    const answers = parseAnswerSheet(text);
    let linked = 0;
    for (const q of result.questions) {
      const a = answers.get(q.originalNumber);
      if (a && q.format === "multiple_choice") {
        q.originalAnswer = a;
        linked++;
      }
    }
    notes.push(`정답표에서 ${linked}개 문항의 정답을 연결했습니다. 나머지는 '정답 미확인'으로 둡니다.`);
  }
  if (result.unknownWorkTitles.length) notes.push(`등록되지 않은 작품명이 있습니다: ${result.unknownWorkTitles.map((t) => `「${t}」`).join(", ")} (교육과정 관리에서 작품을 추가하면 연결됩니다)`);

  const anyOcr = pages.some((p) => p.textSource === "ocr");
  const paper: ExamPaper = {
    id: paperId, schoolId: null, year: meta.year, grade: meta.grade, semester: meta.semester, examType: meta.examType,
    subject: meta.subject, subSubject: meta.subSubject, curriculum: meta.curriculum, source: meta.source || "사용자 업로드",
    permission: meta.permission, analysisStatus: "review_required", isSample: false, fileName: file.name, fileHash: hash,
    pageCount: pages.length, hasAnswerSheet: !!answerFile,
    analysisMethod: anyOcr ? "OCR(Tesseract) + 규칙 기반 구조 분석" : "PDF 텍스트 + 규칙 기반 구조 분석",
    reviewNotes: notes, createdAt: new Date().toISOString(),
  };
  onProgress("저장 중", 0.99);

  return (d) => {
    const schools = [...d.schools];
    if (meta.schoolName.trim()) {
      let s = schools.find((x) => x.name === meta.schoolName.trim() && x.schoolLevel === meta.schoolLevel);
      if (!s) {
        s = { id: uid("SCH"), name: meta.schoolName.trim(), schoolLevel: meta.schoolLevel };
        schools.push(s);
      }
      paper.schoolId = s.id;
    }
    return {
      ...d,
      schools,
      papers: [...d.papers.filter((p) => p.id !== paperId), paper],
      passages: [...d.passages.filter((p) => p.examPaperId !== paperId), ...result.passages],
      materials: [...d.materials.filter((m) => m.examPaperId !== paperId), ...result.materials],
      questions: [...d.questions.filter((q) => q.examPaperId !== paperId), ...result.questions],
      pages: [...d.pages.filter((p) => p.paperId !== paperId), ...pageRecords],
    };
  };
}

/** 3-1 적용 일정에 따른 추정 (확정 아님) */
export function suggestCurriculum(year: number | null, grade: number | null): Curriculum | null {
  if (!year || !grade) return null;
  return year >= 2025 && grade <= year - 2024 ? "2022" : "2015";
}

/**
 * 이미 등록한 시험지를 저장된 페이지(글자 위치·이미지)로 다시 자동 분석한다.
 * 분석 규칙이 좋아졌을 때 쓰며, 검토 화면에서 직접 고친 내용은 사라진다.
 */
export async function reanalyzePaper(paperId: string, user: UserData): Promise<(d: UserData) => UserData> {
  const { loadPageBitmap } = await import("../crop");
  const { findHLines } = await import("./ingest");
  const paper = user.papers.find((p) => p.id === paperId);
  if (!paper) throw new Error("시험지를 찾을 수 없습니다.");
  const pages = user.pages.filter((p) => p.paperId === paperId).sort((a, b) => a.index - b.index);
  const withLines: (PaperPage & { hLines: NonNullable<PaperPage["hLines"]> })[] = [];
  for (const p of pages) {
    let hLines = p.hLines;
    if (!hLines) {
      const bmp = await loadPageBitmap(p.imageKey);
      if (bmp) {
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(bmp, 0, 0);
        hLines = findHLines(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      }
    }
    withLines.push({ ...p, hLines: hLines ?? [] });
  }
  const result = analyzeLayout(
    paperId,
    withLines.map((p) => ({ index: p.index, lines: p.lines, meanConfidence: p.meanConfidence, hLines: p.hLines })),
    { concepts: user.concepts.filter((c) => c.subject === paper.subject), works: user.works.filter((w) => !w.subject || w.subject === paper.subject) },
  );
  // 정답은 이전 결과에서 같은 번호로 옮긴다 (정답표 기준 값)
  const oldAnswers = new Map(user.questions.filter((q) => q.examPaperId === paperId).map((q) => [q.originalNumber, q.originalAnswer]));
  for (const q of result.questions) q.originalAnswer = oldAnswers.get(q.originalNumber) ?? null;
  return (d) => ({
    ...d,
    papers: d.papers.map((p) => (p.id === paperId ? { ...p, analysisStatus: "review_required", reviewNotes: [...result.paperNotes, "자동 분석을 다시 실행했습니다."] } : p)),
    passages: [...d.passages.filter((p) => p.examPaperId !== paperId), ...result.passages],
    materials: [...d.materials.filter((m) => m.examPaperId !== paperId), ...result.materials],
    questions: [...d.questions.filter((q) => q.examPaperId !== paperId), ...result.questions],
    pages: d.pages.map((p) => {
      const w = withLines.find((x) => x.paperId === p.paperId && x.index === p.index);
      return w ? { ...p, hLines: w.hLines, privacy: p.privacy.length ? p.privacy : result.privacy[p.index] ?? [] } : p;
    }),
  });
}

/**
 * 보관된 원본 파일을 정밀 OCR(고해상도·이진화·단별 인식·기울기 보정)로 다시 읽고 다시 분석한다.
 * 페이지 이미지도 새로 만든다 (기울기 보정이 반영되도록).
 */
export async function reOcrPaper(paperId: string, user: UserData, onProgress: Progress): Promise<(d: UserData) => UserData> {
  const file = await idbGet<File>(`file:${paperId}:original`);
  if (!file) throw new Error("원본 파일이 이 브라우저에 없습니다. (백업에서 불러온 시험지는 원본이 없을 수 있습니다)");
  const pages = await ingestFile(file, onProgress, { ocrMode: "always" });
  const pageRecords: PaperPage[] = [];
  for (const p of pages) {
    const key = `file:${paperId}:page:${p.index}`;
    await idbSet(key, p.image);
    pageRecords.push({ paperId, index: p.index, width: p.width, height: p.height, imageKey: key, textSource: p.textSource, lines: p.lines, privacy: [], meanConfidence: p.meanConfidence, hLines: p.hLines });
  }
  const { clearPageCache } = await import("../crop");
  clearPageCache(`file:${paperId}:`);
  const tmpUser: UserData = { ...user, pages: [...user.pages.filter((p) => p.paperId !== paperId), ...pageRecords] };
  const apply = await reanalyzePaper(paperId, tmpUser);
  return (d) => {
    const next = apply({ ...d, pages: [...d.pages.filter((p) => p.paperId !== paperId), ...pageRecords] });
    return { ...next, papers: next.papers.map((p) => (p.id === paperId ? { ...p, analysisMethod: "정밀 OCR(고해상도·이진화·단별 인식·기울기 보정) + 규칙 기반 구조 분석" } : p)) };
  };
}
