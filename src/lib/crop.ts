"use client";

// 원본 페이지 이미지에서 영역을 잘라낸다 (기획서 11-1). 개인정보 영역은 흰색으로 가린다 (21장).

import { idbGet } from "./idb";
import type { PaperPage, SourceRegion } from "./types";

const cache = new Map<string, Promise<ImageBitmap | null>>();

export function loadPageBitmap(key: string): Promise<ImageBitmap | null> {
  if (!cache.has(key)) {
    cache.set(
      key,
      idbGet<Blob>(key)
        .then((b) => (b ? createImageBitmap(b) : null))
        .catch(() => null),
    );
  }
  return cache.get(key)!;
}

export function clearPageCache(prefix: string) {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
}

export async function pageObjectUrl(key: string): Promise<string | null> {
  const b = await idbGet<Blob>(key).catch(() => null);
  return b ? URL.createObjectURL(b) : null;
}

/** 여러 영역(여러 단·페이지)을 위에서 아래로 이어 붙인 캔버스 하나를 만든다. */
export async function cropRegions(pages: PaperPage[], paperId: string, regions: SourceRegion[]): Promise<HTMLCanvasElement | null> {
  const parts: HTMLCanvasElement[] = [];
  const sorted = [...regions].sort((a, b) => a.page - b.page || (a.order ?? 0) - (b.order ?? 0) || a.x - b.x || a.y - b.y);
  for (const r of sorted) {
    const page = pages.find((p) => p.paperId === paperId && p.index === r.page);
    if (!page) return null;
    const bmp = await loadPageBitmap(page.imageKey);
    if (!bmp) return null;
    const sx = Math.round(r.x * bmp.width);
    const sy = Math.round(r.y * bmp.height);
    const sw = Math.max(1, Math.round(r.width * bmp.width));
    const sh = Math.max(1, Math.round(r.height * bmp.height));
    const c = document.createElement("canvas");
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
    ctx.fillStyle = "#fff";
    for (const pv of page.privacy) {
      ctx.fillRect(pv.x * bmp.width - sx, pv.y * bmp.height - sy, pv.width * bmp.width, pv.height * bmp.height);
    }
    parts.push(c);
  }
  if (!parts.length) return null;
  for (let i = 0; i < parts.length; i++) parts[i] = trimBottom(parts[i]);
  const W = Math.max(...parts.map((p) => p.width));
  const H = parts.reduce((n, p) => n + p.height, 0);
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  let y = 0;
  for (const p of parts) {
    ctx.drawImage(p, 0, y);
    y += p.height;
  }
  return out;
}

/** 영역 아래쪽의 빈 여백을 잘라낸다 (문항 영역은 다음 문항 직전까지 잡기 때문에 여백이 생길 수 있음) */
export function trimBottom(c: HTMLCanvasElement, pad = 12): HTMLCanvasElement {
  const ctx = c.getContext("2d")!;
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  const dark = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return data[i] < 200 || data[i + 1] < 200 || data[i + 2] < 200;
  };
  // 위아래로 길게 이어진 세로선(단 구분선·테두리)은 내용으로 보지 않는다
  const ignore = new Uint8Array(width);
  const step = Math.max(1, Math.floor(height / 200));
  for (let x = 0; x < width; x++) {
    let n = 0;
    let t = 0;
    for (let y = 0; y < height; y += step) {
      t++;
      if (dark(x, y)) n++;
    }
    if (n / t > 0.6) ignore[x] = 1;
  }
  let last = -1;
  for (let y = height - 1; y >= 0 && last < 0; y--) {
    for (let x = 0; x < width; x++) {
      if (!ignore[x] && dark(x, y)) {
        last = y;
        break;
      }
    }
  }
  if (last < 0 || last + pad >= height - 1) return c;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = Math.max(1, last + pad);
  out.getContext("2d")!.drawImage(c, 0, 0);
  return out;
}
