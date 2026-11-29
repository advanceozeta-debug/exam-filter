"use client";

// 분석 묶음 파일 불러오기: 미리 분석해 둔 시험지(문항·지문·보기·영역·정답·페이지 이미지)를 한 번에 넣는다.
// 묶음은 이 브라우저에만 저장되며, 이미 있는 같은 시험지는 새 내용으로 바뀐다.

import { idbSet } from "./idb";
import { clearPageCache } from "./crop";
import type { UserData } from "./userdata";

export interface Bundle {
  format: "exam-filter-bundle";
  version: number;
  title?: string;
  data: Partial<UserData>;
  images: Record<string, string>; // imageKey → base64 JPEG
}

export async function readBundle(file: File): Promise<Bundle> {
  const b = JSON.parse(await file.text()) as Bundle;
  if (b.format !== "exam-filter-bundle" || !b.data || !Array.isArray(b.data.papers)) throw new Error("Exam Filter 분석 묶음 파일이 아닙니다.");
  return b;
}

export async function importBundle(b: Bundle, onProgress: (done: number, total: number) => void): Promise<(d: UserData) => UserData> {
  const keys = Object.keys(b.images ?? {});
  let n = 0;
  for (const k of keys) {
    const bin = atob(b.images[k]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    await idbSet(k, new Blob([bytes], { type: "image/jpeg" }));
    n++;
    if (n % 5 === 0 || n === keys.length) onProgress(n, keys.length);
  }
  const d0 = b.data;
  const paperIds = new Set((d0.papers ?? []).map((p) => p.id));
  for (const id of paperIds) clearPageCache(`file:${id}:`);
  const merge = <T extends { id: string }>(cur: T[], add: T[] | undefined) => {
    const ids = new Set((add ?? []).map((x) => x.id));
    return [...cur.filter((x) => !ids.has(x.id)), ...(add ?? [])];
  };
  return (d) => ({
    ...d,
    schools: merge(d.schools, d0.schools),
    concepts: merge(d.concepts, d0.concepts),
    works: merge(d.works, d0.works),
    standards: merge(d.standards, d0.standards),
    mappings: [...d.mappings.filter((m) => !(d0.mappings ?? []).some((x) => x.oldConceptId === m.oldConceptId)), ...(d0.mappings ?? [])],
    papers: merge(d.papers, d0.papers),
    passages: [...d.passages.filter((p) => !paperIds.has(p.examPaperId)), ...(d0.passages ?? [])],
    materials: [...d.materials.filter((p) => !paperIds.has(p.examPaperId)), ...(d0.materials ?? [])],
    questions: [...d.questions.filter((p) => !paperIds.has(p.examPaperId)), ...(d0.questions ?? [])],
    pages: [...d.pages.filter((p) => !paperIds.has(p.paperId)), ...(d0.pages ?? [])],
  });
}
