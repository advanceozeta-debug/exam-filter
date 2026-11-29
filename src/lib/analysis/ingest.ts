"use client";

// 파일 전처리 (기획서 7-2) — 브라우저에서 실행
// 1) PDF는 페이지별로 이미지로 렌더링하고 텍스트 레이어(좌표 포함)를 읽는다.
// 2) 텍스트가 거의 없거나 깨진 페이지(스캔본, 한글 글꼴이 깨진 HWP 변환 PDF)와 사진은
//    OCR(Tesseract.js, 한국어+영어)로 글자와 위치를 읽는다.
// OCR 오류를 줄이기 위해: 약 300dpi로 확대 → 흑백·대비 보정·이진화 → 2단이면 단별로 따로 인식 → 기울기 자동 보정
// 원본 파일은 수정하지 않고 그대로 보관한다.

import type { OcrLine } from "../types";
import type { HLine } from "./layout";

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const RENDER_WIDTH = 1400; // 렌더링 이미지 폭(px) — 문항 영역을 잘라 쓸 때의 화질
const MIN_TEXT_CHARS = 8; // 이보다 텍스트가 적으면 스캔 페이지로 본다
const OCR_WIDTH = 2480; // OCR용 이미지 폭 (A4 약 300dpi)

export interface IngestOptions {
  /** auto: PDF 글자 정보가 정상이면 그대로, 아니면 OCR / always: 모든 쪽을 정밀 OCR */
  ocrMode?: "auto" | "always";
}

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

export async function ingestFile(file: Blob & { name?: string }, onProgress: Progress, opts: IngestOptions = {}): Promise<IngestedPage[]> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name ?? "");
  return isPdf ? ingestPdf(file, onProgress, opts) : ingestImage(file, onProgress);
}

async function ingestPdf(file: Blob, onProgress: Progress, opts: IngestOptions): Promise<IngestedPage[]> {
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
    const items = (tc.items as Item[])
      .filter((it) => typeof it.str === "string" && it.str.trim())
      // 대각선 워터마크(학교 이름 등)처럼 회전된 글자는 뺀다
      .filter((it) => Math.abs(it.transform[1]) < Math.abs(it.transform[0]) * 0.05 && Math.abs(it.transform[2]) < Math.abs(it.transform[3]) * 0.05);
    const chars = items.reduce((n, it) => n + it.str.trim().length, 0);

    let lines: OcrLine[];
    let textSource: IngestedPage["textSource"] = "pdf-text";
    let meanConfidence: number | undefined;
    const broken = textLayerLooksBroken(items.map((it) => it.str).join(""));
    if (broken && chars >= MIN_TEXT_CHARS) onProgress(`${i}쪽의 PDF 글자 정보가 깨져 있어 OCR로 읽습니다`, (i - 0.6) / doc.numPages);
    if (chars >= MIN_TEXT_CHARS && !broken && opts.ocrMode !== "always") {
      const words = items.map((it) => {
        const t = pdfjs.Util.transform(viewport.transform, it.transform);
        const fh = Math.hypot(t[2], t[3]);
        return { text: it.str, x: t[4], y: t[5] - fh, w: it.width * viewport.scale, h: fh };
      });
      lines = groupWordsIntoLines(words, canvas.width, canvas.height);
    } else {
      ocr ??= await getOcr(onProgress);
      onProgress(`${i}/${doc.numPages}쪽 글자 인식(OCR) 중`, (i - 0.5) / doc.numPages);
      // OCR은 더 높은 해상도로 따로 렌더링해서 읽는다
      const ocrView = page.getViewport({ scale: OCR_WIDTH / base.width });
      const big = document.createElement("canvas");
      big.width = Math.round(ocrView.width);
      big.height = Math.round(ocrView.height);
      const bctx = big.getContext("2d")!;
      bctx.fillStyle = "#fff";
      bctx.fillRect(0, 0, big.width, big.height);
      await page.render({ canvasContext: bctx, canvas: big, viewport: ocrView }).promise;
      let ocrCanvas = big;
      const angle = estimateSkew(canvas);
      if (Math.abs(angle) >= 0.2) {
        ocrCanvas = rotateCanvas(big, -angle);
        const straight = rotateCanvas(canvas, -angle);
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(straight, 0, 0);
      }
      const r = await ocr.read(ocrCanvas);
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

async function ingestImage(file: Blob, onProgress: Progress): Promise<IngestedPage[]> {
  onProgress("이미지 불러오는 중", 0.05);
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
  let canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (canvas.width < 900) onProgress("해상도가 낮아 인식률이 떨어질 수 있습니다", 0.1);
  // 사진 기울기 보정: 보관용 페이지 이미지와 OCR 이미지를 같은 각도로 바로 세운다
  const angle = estimateSkew(canvas);
  if (Math.abs(angle) >= 0.2) {
    onProgress(`기울기 ${angle.toFixed(1)}° 보정`, 0.15);
    canvas = rotateCanvas(canvas, -angle);
  }
  const ocr = await getOcr(onProgress);
  onProgress("글자 인식(OCR) 중", 0.5);
  // 작은 사진은 확대해서 읽는다 (최대 2배)
  const up = Math.min(2 / scale, Math.max(1, OCR_WIDTH / canvas.width));
  const big = document.createElement("canvas");
  big.width = Math.round(canvas.width * up);
  big.height = Math.round(canvas.height * up);
  const bctx = big.getContext("2d")!;
  bctx.imageSmoothingQuality = "high";
  bctx.fillStyle = "#fff";
  bctx.fillRect(0, 0, big.width, big.height);
  if (Math.abs(angle) >= 0.2) bctx.drawImage(rotateCanvas(bmpToCanvas(bmp), -angle), 0, 0, big.width, big.height);
  else bctx.drawImage(bmp, 0, 0, big.width, big.height);
  const r = await ocr.read(big);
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
  await worker.setParameters({ preserve_interword_spaces: "1", user_defined_dpi: "300" });
  return {
    /** 결과 좌표는 0~1 정규화이므로 입력 해상도와 상관없이 페이지에 그대로 맞는다 */
    async read(source: HTMLCanvasElement) {
      const canvas = binarize(source);
      const W = canvas.width;
      const H = canvas.height;
      const gutter = findGutter(canvas);
      // 2단이면 단별로 나눠 인식해야 줄이 섞이지 않는다 (PSM 4: 한 단, 크기가 다른 줄)
      const rects = gutter
        ? [{ left: 0, top: 0, width: gutter, height: H }, { left: gutter, top: 0, width: W - gutter, height: H }]
        : [null];
      const words: { text: string; x: number; y: number; w: number; h: number; conf: number }[] = [];
      const confs: number[] = [];
      for (const rect of rects) {
        await worker.setParameters({ tessedit_pageseg_mode: (rect ? "4" : "3") as never });
        const { data } = await worker.recognize(canvas, rect ? { rectangle: rect } : {}, { blocks: true, text: true });
        confs.push(data.confidence);
        for (const b of data.blocks ?? [])
          for (const p of b.paragraphs)
            for (const l of p.lines)
              for (const w of l.words) {
                if (!w.text.trim()) continue;
                words.push({ text: w.text, conf: w.confidence, x: w.bbox.x0, y: w.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 });
              }
      }
      const lines: OcrLine[] = groupWordsIntoLines(words, W, H).map((l) => ({ ...l, text: normalizeOcrText(l.text) }));
      return { lines, confidence: confs.reduce((a, c) => a + c, 0) / Math.max(1, confs.length) };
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
      const gap = prev ? w.x - (prev.x + prev.w) : 0;
      // 큰 간격(표·2단 사이) 또는 페이지 가운데(단 경계)를 건너는 간격이면 다른 줄
      const crossesMiddle = prev && prev.x + prev.w < W * 0.52 && w.x > W * 0.48 && gap > Math.max(r.h, 1) * 0.3;
      // 문항 번호('1.')·선택지 표시(①)만 있는 조각 뒤의 내어쓰기 간격은 같은 줄로 본다
      const curText = cur.map((c) => c.text).join("");
      // '<보'와 '기>'처럼 자간이 넓어 떨어진 보기 제목도 한 줄로
      const isLabel = /^\s*(\d{1,2}\s*[.．)]|[①-⑤]|\(\d\)|(서답형|서술형|논술형)\s*\d{1,2}\.?)\s*$/.test(curText) || (/[<〈＜《([［【]\s*보\s*$/.test(curText) && /^\s*기/.test(w.text));
      const labelGap = isLabel && gap < Math.max(r.h, 1) * 4 && (!crossesMiddle || (prev && prev.x > W * 0.4));
      if (prev && !labelGap && (gap > Math.max(r.h, 1) * 1.5 || crossesMiddle)) {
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

/** PDF 글자 정보가 깨졌는지 (HWP 변환 PDF 등에서 글꼴 대응표가 없으면 이상한 기호가 나온다) */
export function textLayerLooksBroken(text: string): boolean {
  const t = text.replace(/\s/g, "");
  if (t.length < 20) return false;
  const pua = (t.match(/[\uE000-\uF8FF\uFFFD]/g) ?? []).length;
  const ok = (t.match(/[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9.,?!()[\]{}<>~:;'"%+\-=×÷/·…「」『』①-⑳㉠-㉿ⅰ-ⅹⅠ-Ⅹ〈〉《》※○●□■△▲▽▼◇◆☆★→←↑↓√∫∑πθαβγ°℃㎝㎏㎖㎞]/g) ?? []).length;
  return pua / t.length > 0.05 || ok / t.length < 0.75;
}

/** OCR 결과의 흔한 기호 혼동을 분석용 텍스트에서만 바로잡는다 (원본 이미지는 그대로) */
export function normalizeOcrText(t: string): string {
  return t
    .replace(/[［【]/g, "[")
    .replace(/[］】]/g, "]")
    .replace(/[〜∼～]/g, "~")
    .replace(/^(\s*\[\s*\d{1,2}\s*)[-–—~](\s*\d{1,2}\s*\])/, "$1~$2")
    .replace(/[＜]/g, "<")
    .replace(/[＞]/g, ">")
    .replace(/^(\s*)(\d{1,2})\s*[,，]\s+(?=\S)/, "$1$2. ") // '3, 다음' → '3. 다음'
    .replace(/\s{2,}/g, " ");
}

/** 흑백 변환 → 대비 늘리기 → 오츠 이진화 (OCR 전용 사본, 원본은 그대로) */
export function binarize(src: HTMLCanvasElement): HTMLCanvasElement {
  const W = src.width;
  const H = src.height;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, W, H);
  binarizeData(img.data);
  ctx.putImageData(img, 0, 0);
  return c;
}

export function binarizeData(d: Uint8ClampedArray) {
  const n = d.length / 4;
  const gray = new Uint8Array(n);
  const hist = new Array(256).fill(0);
  for (let i = 0; i < n; i++) {
    const g = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
    gray[i] = g;
    hist[gray[i]]++;
  }
  // 대비: 아래·위 1%를 잘라 0~255로 늘림
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < n * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < n * 0.01; hi--);
  const span = Math.max(1, hi - lo);
  const h2 = new Array(256).fill(0);
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(255, ((gray[i] - lo) * 255) / span)) | 0;
    gray[i] = v;
    h2[v]++;
  }
  // 오츠 임계값
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * h2[t];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 160;
  for (let t = 0; t < 256; t++) {
    wB += h2[t];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += t * h2[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  for (let i = 0; i < n; i++) {
    const v = gray[i] > thr ? 255 : 0;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
}

/** 2단 시험지의 가운데 빈 띠(또는 세로 구분선)를 찾는다. 없으면 null */
export function findGutter(canvas: HTMLCanvasElement): number | null {
  const W = canvas.width;
  const H = canvas.height;
  return findGutterData(canvas.getContext("2d")!.getImageData(0, 0, W, H).data, W, H);
}

export function findGutterData(d: Uint8ClampedArray, W: number, H: number): number | null {
  const y0 = Math.floor(H * 0.12);
  const y1 = Math.floor(H * 0.95);
  const rows = y1 - y0;
  const x0 = Math.floor(W * 0.35);
  const x1 = Math.floor(W * 0.65);
  const dark = new Float32Array(x1 - x0);
  for (let x = x0; x < x1; x++) {
    let n = 0;
    for (let y = y0; y < y1; y += 2) if (d[(y * W + x) * 4] < 128) n++;
    dark[x - x0] = n / (rows / 2);
  }
  // 1) 세로 구분선
  let line = -1;
  for (let i = 0; i < dark.length; i++) if (dark[i] > 0.6 && (line < 0 || dark[i] > dark[line])) line = i;
  if (line >= 0) return x0 + line;
  // 2) 거의 빈 세로 띠 (폭 1% 이상)
  let bestStart = -1;
  let bestLen = 0;
  let start = -1;
  for (let i = 0; i <= dark.length; i++) {
    if (i < dark.length && dark[i] < 0.004) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start > bestLen) {
        bestLen = i - start;
        bestStart = start;
      }
      start = -1;
    }
  }
  if (bestLen >= W * 0.01) {
    // 양쪽에 실제로 글자가 있는지 확인 (한 단짜리 시험지의 오른쪽 여백 오인 방지)
    const mid = x0 + bestStart + Math.floor(bestLen / 2);
    const inkL = columnInk(d, W, y0, y1, Math.floor(W * 0.08), mid - 5);
    const inkR = columnInk(d, W, y0, y1, mid + 5, Math.floor(W * 0.92));
    if (inkL > 0.01 && inkR > 0.01) return mid;
  }
  return null;
}

function columnInk(d: Uint8ClampedArray, W: number, y0: number, y1: number, xa: number, xb: number) {
  let n = 0;
  let t = 0;
  for (let y = y0; y < y1; y += 4)
    for (let x = xa; x < xb; x += 4) {
      t++;
      if (d[(y * W + x) * 4] < 128) n++;
    }
  return t ? n / t : 0;
}

function bmpToCanvas(bmp: ImageBitmap) {
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return c;
}

/** 같은 크기를 유지하며 회전 (빈 곳은 흰색) */
export function rotateCanvas(src: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

/**
 * 기울기 추정 (도 단위, 시계 방향 +). 줄어든 흑백 이미지에서 각도별로 가로 투영의 분산이
 * 가장 커지는(글줄이 가장 또렷하게 갈라지는) 각도를 찾는다. 범위 ±5°.
 */
export function estimateSkew(src: HTMLCanvasElement): number {
  const scale = Math.min(1, 600 / src.width);
  const W = Math.max(1, Math.round(src.width * scale));
  const H = Math.max(1, Math.round(src.height * scale));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(src, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const pts: [number, number][] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (d[i] + d[i + 1] + d[i + 2] < 3 * 140) pts.push([x - W / 2, y - H / 2]);
    }
  return skewFromPoints(pts, H);
}

export function skewFromPoints(pts: [number, number][], H: number): number {
  if (pts.length < 200) return 0;
  let best = 0;
  let bestScore = -1;
  const score = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    const sin = Math.sin(t);
    const cos = Math.cos(t);
    const bins = new Float32Array(H * 2 + 4);
    for (const [x, y] of pts) {
      const r = Math.round(y * cos - x * sin + H);
      if (r >= 0 && r < bins.length) bins[r]++;
    }
    let s = 0;
    for (let i = 1; i < bins.length; i++) s += (bins[i] - bins[i - 1]) ** 2;
    return s;
  };
  for (let deg = -5; deg <= 5; deg += 0.5) {
    const v = score(deg);
    if (v > bestScore) {
      bestScore = v;
      best = deg;
    }
  }
  for (let deg = best - 0.5; deg <= best + 0.5; deg += 0.1) {
    const v = score(deg);
    if (v > bestScore) {
      bestScore = v;
      best = deg;
    }
  }
  return Math.round(best * 10) / 10;
}
