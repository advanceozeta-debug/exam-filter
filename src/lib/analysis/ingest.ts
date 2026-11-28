"use client";

// 파일 전처리 (기획서 7-2) — 브라우저에서 실행
// 1) PDF는 페이지별로 이미지로 렌더링하고 텍스트 레이어(좌표 포함)를 읽는다.
// 2) 텍스트가 거의 없는 페이지(스캔본)와 사진은 OCR(Tesseract.js, 한국어+영어)로 글자와 위치를 읽는다.
//    사진 기울기는 OCR 단계의 자동 회전 보정을 사용한다.
// 원본 파일은 수정하지 않고 그대로 보관한다.

import type { OcrLine } from "../types";
import type { HLine } from "./layout";

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const RENDER_WIDTH = 1400; // 렌더링 이미지 폭(px) — 문항 영역을 잘라 쓸 때의 화질
const MIN_TEXT_CHARS = 8; // 이보다 텍스트가 적으면 스캔 페이지로 본다

export interface IngestedPage {
  index: number;
  width: number;
  height: number;
  image: Blob;
  lines: OcrLine[];
  textSource: "pdf-text" | "ocr";
  meanConfidence?: number;
  hLines: HLine[];
}

export type Progress = (msg: string, ratio: number) => void;

export async function ingestFile(file: File, onProgress: Progress): Promise<IngestedPage[]> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  return isPdf ? ingestPdf(file, onProgress) : ingestImage(file, onProgress);
}

async function ingestPdf(file: File, onProgress: Progress): Promise<IngestedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${BASE_PATH}/pdf.worker.min.mjs`;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: IngestedPage[] = [];
  let ocr: Awaited<ReturnType<typeof getOcr>> | null = null;

  for (let i = 1; i <= doc.numPages; i++) {
    onProgress(`${i}/${doc.numPages}쪽 읽는 중`, (i - 1) / doc.numPages);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: RENDER_WIDTH / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport }).promise;

    // 텍스트 레이어
    const tc = await page.getTextContent();
    type Item = { str: string; transform: number[]; width: number };
    const items = (tc.items as Item[]).filter((it) => typeof it.str === "string" && it.str.trim());
    const chars = items.reduce((n, it) => n + it.str.trim().length, 0);

    let lines: OcrLine[];
    let textSource: IngestedPage["textSource"] = "pdf-text";
    let meanConfidence: number | undefined;
    if (chars >= MIN_TEXT_CHARS) {
      const words = items.map((it) => {
        const t = pdfjs.Util.transform(viewport.transform, it.transform);
        const fh = Math.hypot(t[2], t[3]);
        return { text: it.str, x: t[4], y: t[5] - fh, w: it.width * viewport.scale, h: fh };
      });
      lines = groupWordsIntoLines(words, canvas.width, canvas.height);
    } else {
      ocr ??= await getOcr(onProgress);
      onProgress(`${i}/${doc.numPages}쪽 글자 인식(OCR) 중`, (i - 0.5) / doc.numPages);
      const r = await ocr.read(canvas);
      lines = r.lines;
      meanConfidence = r.confidence;
      textSource = "ocr";
    }
    out.push({ index: i, width: canvas.width, height: canvas.height, image: await toBlob(canvas), lines, textSource, meanConfidence, hLines: detectHLines(canvas) });
  }
  await ocr?.done();
  onProgress("완료", 1);
  return out;
}

async function ingestImage(file: File, onProgress: Progress): Promise<IngestedPage[]> {
  onProgress("이미지 불러오는 중", 0.05);
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (canvas.width < 900) onProgress("해상도가 낮아 인식률이 떨어질 수 있습니다", 0.1);
  const ocr = await getOcr(onProgress);
  onProgress("글자 인식(OCR) 중", 0.5);
  const r = await ocr.read(canvas);
  await ocr.done();
  onProgress("완료", 1);
  return [{ index: 1, width: canvas.width, height: canvas.height, image: await toBlob(canvas), lines: r.lines, textSource: "ocr", meanConfidence: r.confidence, hLines: detectHLines(canvas) }];
}

async function getOcr(onProgress: Progress) {
  onProgress("글자 인식 엔진(한국어) 불러오는 중 — 처음 한 번은 시간이 걸립니다", 0.02);
  const { createWorker } = await import("tesseract.js");
  // 엔진·언어 데이터는 이 사이트에서 직접 제공한다 (외부 CDN 불필요)
  const worker = await createWorker(["kor", "eng"], 1, {
    workerPath: `${BASE_PATH}/tesseract/worker.min.js`,
    corePath: `${BASE_PATH}/tesseract`,
    langPath: `${BASE_PATH}/tesseract/lang`,
  });
  return {
    async read(canvas: HTMLCanvasElement) {
      const { data } = await worker.recognize(canvas, { rotateAuto: true }, { blocks: true, text: true });
      // 단어 단위로 받아 다시 줄로 묶는다 (OCR 줄이 2단을 가로질러 합쳐지는 것을 막기 위해)
      const words: { text: string; x: number; y: number; w: number; h: number; conf: number }[] = [];
      for (const b of data.blocks ?? [])
        for (const p of b.paragraphs)
          for (const l of p.lines)
            for (const w of l.words) {
              if (!w.text.trim()) continue;
              words.push({ text: w.text, conf: w.confidence, x: w.bbox.x0, y: w.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 });
            }
      const lines: OcrLine[] = groupWordsIntoLines(words, canvas.width, canvas.height);
      return { lines, confidence: data.confidence };
    },
    done: () => worker.terminate(),
  };
}

/** PDF 텍스트 조각을 줄 단위로 묶는다. 같은 높이라도 간격이 크면(2단) 다른 줄로 둔다. */
export function groupWordsIntoLines(
  words: { text: string; x: number; y: number; w: number; h: number; conf?: number }[],
  W: number,
  H: number,
): OcrLine[] {
  // 1) 높이(세로 중심)가 같은 단어끼리 묶고  2) 그 안에서 가로 간격이 크면(2단) 나눈다
  const sorted = [...words].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const rows: { cy: number; h: number; items: typeof words }[] = [];
  for (const w of sorted) {
    const cy = w.y + w.h / 2;
    const row = rows.find((r) => Math.abs(r.cy - cy) < Math.max(r.h, w.h) * 0.45);
    if (row) {
      row.items.push(w);
      row.cy = (row.cy * (row.items.length - 1) + cy) / row.items.length;
      row.h = Math.max(row.h, w.h);
    } else rows.push({ cy, h: w.h, items: [w] });
  }
  const lines: { items: typeof words }[] = [];
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    let cur: typeof words = [];
    for (const w of r.items) {
      const prev = cur[cur.length - 1];
      if (prev && w.x - (prev.x + prev.w) > Math.max(r.h, 1) * 2.5) {
        lines.push({ items: cur });
        cur = [];
      }
      cur.push(w);
    }
    if (cur.length) lines.push({ items: cur });
  }
  return lines.map(({ items }) => {
    items.sort((a, b) => a.x - b.x);
    let text = "";
    items.forEach((it, i) => {
      const prev = items[i - 1];
      if (prev && it.x - (prev.x + prev.w) > it.h * 0.2 && !text.endsWith(" ") && !it.text.startsWith(" ")) text += " ";
      text += it.text;
    });
    const x0 = Math.min(...items.map((i) => i.x));
    const y0 = Math.min(...items.map((i) => i.y));
    const x1 = Math.max(...items.map((i) => i.x + i.w));
    const y1 = Math.max(...items.map((i) => i.y + i.h));
    const confs = items.map((i) => i.conf).filter((c): c is number => c != null);
    return { text: text.trim(), x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H, conf: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : undefined };
  });
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("이미지 변환 실패"))), "image/jpeg", 0.88));
}

export async function sha256(file: Blob) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 텍스트만 필요한 경우(정답표, 시험 범위 안내문) */
export async function extractText(file: File, onProgress: Progress): Promise<string> {
  const pages = await ingestFile(file, onProgress);
  return pages
    .map((p) => [...p.lines].sort((a, b) => a.y - b.y || a.x - b.x).map((l) => l.text).join("\n"))
    .join("\n");
}

/**
 * 페이지 이미지에서 가로선(보기·자료 상자 테두리, 구분선)을 찾는다.
 * 어두운 점이 가로로 길게(폭의 12% 이상) 이어진 줄을 모아 정규화 좌표로 돌려준다.
 */
export function detectHLines(canvas: HTMLCanvasElement): HLine[] {
  const { width: W, height: H } = canvas;
  const data = canvas.getContext("2d")!.getImageData(0, 0, W, H).data;
  return findHLines(data, W, H);
}

export function findHLines(data: Uint8ClampedArray, W: number, H: number): HLine[] {
  const minRun = Math.round(W * 0.12);
  const raw: { y: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < H; y++) {
    let runStart = -1;
    let gap = 0;
    const row = y * W * 4;
    for (let x = 0; x <= W; x++) {
      const i = row + x * 4;
      const dark = x < W && data[i] + data[i + 1] + data[i + 2] < 3 * 150;
      if (dark) {
        if (runStart < 0) runStart = x;
        gap = 0;
      } else if (runStart >= 0) {
        gap++;
        // 점선·인쇄 끊김을 위해 짧은 틈은 허용
        if (gap > 4 || x === W) {
          const end = x - gap;
          if (end - runStart >= minRun) raw.push({ y, x0: runStart, x1: end });
          runStart = -1;
          gap = 0;
        }
      }
    }
  }
  // 굵은 선은 여러 줄로 잡히므로 가까운 것끼리 합친다
  const merged: { y: number; x0: number; x1: number; n: number }[] = [];
  for (const r of raw) {
    const m = merged.find((g) => Math.abs(g.y - r.y) <= 3 && Math.min(g.x1, r.x1) - Math.max(g.x0, r.x0) > (r.x1 - r.x0) * 0.6);
    if (m) {
      m.y = (m.y * m.n + r.y) / (m.n + 1);
      m.x0 = Math.min(m.x0, r.x0);
      m.x1 = Math.max(m.x1, r.x1);
      m.n++;
    } else merged.push({ ...r, n: 1 });
  }
  // 글자가 빽빽한 줄(검은 칠)을 선으로 오인하지 않도록 너무 두꺼운 것은 뺀다
  return merged.filter((m) => m.n <= 8).map((m) => ({ y: m.y / H, x0: m.x0 / W, x1: m.x1 / W }));
}
