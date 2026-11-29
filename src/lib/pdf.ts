"use client";

// 원본 문항 기반 PDF 문제집 (기획서 11장, 19장 5단계)
// 원본 시험지에서 잘라낸 영역 이미지를 그대로 배치한다. 문제 내용은 다시 쓰지 않는다.
// 안내 문구·출처·제목처럼 프로그램이 덧붙이는 글자만 별도로 그려 넣는다.

import { PDFDocument } from "pdf-lib";
import { cropRegions } from "./crop";
import { examTypeLabel, sourceName } from "./labels";
import type { AssembledWorkbook, WorkbookBlock } from "./workbook";
import type { Dataset, SourceRegion } from "./types";
import { idx } from "./indexed";

const A4 = { w: 595.28, h: 841.89 };
const M = { x: 42, top: 48, bottom: 48 };
const CW = A4.w - M.x * 2;
const FONT = `"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif`;

export interface PdfResult {
  bytes: Uint8Array;
  skipped: { questionId: string; text: string }[];
  pageCount: number;
}

export async function buildWorkbookPdf(ds: Dataset, wb: AssembledWorkbook, title: string, opts: { includeAnswers?: boolean } = {}): Promise<PdfResult> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator("Exam Filter");
  const skipped = [...wb.issues];
  let page = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M.top;

  const size = (canvas: HTMLCanvasElement, ptPerPx: number) => {
    let w = canvas.width * ptPerPx;
    let h = canvas.height * ptPerPx;
    if (w > CW) {
      h *= CW / w;
      w = CW;
    }
    return Math.min(h, A4.h - M.top - M.bottom);
  };
  /** 함께 붙어 있어야 하는 블록(출처 줄 + 문항)이 남은 공간에 안 들어가면 새 쪽에서 시작 */
  const keepTogether = (heights: number[]) => {
    const total = heights.reduce((a, b) => a + b + 6, 0);
    if (y - total < M.bottom && y < A4.h - M.top - 1) {
      page = pdf.addPage([A4.w, A4.h]);
      y = A4.h - M.top;
    }
  };
  const place = async (canvas: HTMLCanvasElement, ptPerPx: number, gapAfter = 8) => {
    let w = canvas.width * ptPerPx;
    let h = canvas.height * ptPerPx;
    if (w > CW) {
      h *= CW / w;
      w = CW;
    }
    const maxH = A4.h - M.top - M.bottom;
    if (h > maxH) {
      w *= maxH / h;
      h = maxH;
    }
    // 남은 공간이 쪽의 절반 이상이면 조금 줄여서라도 이어 붙인다 (출처 줄과 떨어지지 않게)
    const room = y - M.bottom;
    if (h > room && room > maxH * 0.5 && h <= maxH) {
      w *= room / h;
      h = room;
    }
    if (y - h < M.bottom) {
      page = pdf.addPage([A4.w, A4.h]);
      y = A4.h - M.top;
    }
    const img = await pdf.embedJpg(dataUrlBytes(canvas.toDataURL("image/jpeg", 0.92)));
    page.drawImage(img, { x: M.x, y: y - h, width: w, height: h });
    y -= h + gapAfter;
  };
  const text = (s: string, size: number, o: { bold?: boolean; color?: string; bg?: string; gap?: number } = {}) =>
    place(textCanvas(s, size, o), 1 / 3, o.gap ?? 6);

  await text(title, 18, { bold: true, gap: 4 });
  const papers = new Set(wb.blocks.filter((b) => b.kind === "question").map((b) => (b as Extract<WorkbookBlock, { kind: "question" }>).question.examPaperId));
  await text(`실제 기출문제 ${wb.blocks.filter((b) => b.kind === "question").length}문항 · 시험지 ${papers.size}개 · Exam Filter로 원본 영역을 그대로 추출`, 9, { color: "#64748b", gap: 14 });

  const answers: string[] = [];
  for (const b of wb.blocks) {
    if (b.kind === "passage") {
      if (b.note) await text(`※ ${b.note}`, 9, { color: "#1e40af", bg: "#eff6ff" });
      await region(b.passage.examPaperId, b.passage.regions, b.passage.previewText, b.passage.instructionText);
    } else if (b.kind === "material") {
      if (b.note) await text(`※ ${b.note}`, 9, { color: "#6b21a8", bg: "#faf5ff" });
      await region(b.material.examPaperId, b.material.regions, b.material.previewText);
    } else {
      const q = b.question;
      const p = idx(ds).papers.get(q.examPaperId);
      const school = sourceName(idx(ds).schools.get(p?.schoolId)?.name, p);
      const src = `[문제집 ${b.workbookNumber}]  출처: ${school} ${p?.year ?? ""} ${examTypeLabel(p?.examType ?? null)} 원본 ${q.displayNumber ?? q.originalNumber}번${b.addedAsPrerequisite ? " · 다음 문항의 선행 문항" : ""}${p?.isSample ? " · 예시 데이터" : ""}`;
      const label = textCanvas(src, 8.5, { color: "#475569" });
      const pg = (ds.pages ?? []).find((x) => x.paperId === q.examPaperId);
      const crop = pg && q.regions.length ? await cropRegions(ds.pages ?? [], q.examPaperId, q.regions) : null;
      keepTogether([label.height / 3, crop && pg ? size(crop, A4.w / pg.width) : 40]);
      await place(label, 1 / 3, 3);
      if (crop && pg) await place(crop, A4.w / pg.width);
      else await region(q.examPaperId, q.regions, q.previewText);
      y -= 8;
      answers.push(`${b.workbookNumber}. ${q.originalAnswer ?? "정답 미확인"}`);
    }
  }

  if (opts.includeAnswers) {
    page = pdf.addPage([A4.w, A4.h]);
    y = A4.h - M.top;
    await text("정답 (원본 정답표 기준)", 14, { bold: true, gap: 10 });
    for (let i = 0; i < answers.length; i += 5) await text(answers.slice(i, i + 5).join("     "), 10);
  }

  // 쪽 번호
  const pages = pdf.getPages();
  for (let i = 0; i < pages.length; i++) {
    const c = textCanvas(`- ${i + 1} / ${pages.length} -`, 8, { color: "#94a3b8" });
    const img = await pdf.embedJpg(dataUrlBytes(c.toDataURL("image/jpeg", 0.9)));
    pages[i].drawImage(img, { x: (A4.w - c.width / 3) / 2, y: 20, width: c.width / 3, height: c.height / 3 });
  }

  return { bytes: await pdf.save(), skipped, pageCount: pages.length };

  async function region(paperId: string, regions: SourceRegion[], fallback: string, instruction?: string) {
    const pg = (ds.pages ?? []).find((x) => x.paperId === paperId);
    if (pg && regions.length) {
      const c = await cropRegions(ds.pages ?? [], paperId, regions);
      if (c) {
        await place(c, A4.w / pg.width);
        return;
      }
    }
    // 예시 데이터(원본 이미지 없음): 저장된 텍스트를 그대로 표시
    if (instruction) await text(instruction, 10, { bold: true, gap: 2 });
    await text(fallback, 10.5, { bg: "#f8fafc" });
  }
}

/** 한글 글꼴을 PDF에 넣지 않고, 브라우저 글꼴로 그린 글자 이미지를 쓴다 (3배 해상도) */
function textCanvas(s: string, sizePt: number, o: { bold?: boolean; color?: string; bg?: string } = {}) {
  const k = 3;
  const px = sizePt * k;
  const maxW = CW * k;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = `${o.bold ? 700 : 400} ${px}px ${FONT}`;
  const lines: string[] = [];
  for (const para of s.split("\n")) {
    let cur = "";
    for (const ch of para) {
      if (ctx.measureText(cur + ch).width > maxW - (o.bg ? px : 0)) {
        lines.push(cur);
        cur = ch;
      } else cur += ch;
    }
    lines.push(cur);
  }
  const lh = px * 1.45;
  const pad = o.bg ? px * 0.5 : 0;
  c.width = Math.ceil(o.bg ? maxW : Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 2));
  c.height = Math.ceil(lines.length * lh + pad * 2);
  const g = c.getContext("2d")!;
  g.fillStyle = o.bg ?? "#ffffff";
  g.fillRect(0, 0, c.width, c.height);
  g.font = `${o.bold ? 700 : 400} ${px}px ${FONT}`;
  g.fillStyle = o.color ?? "#0f172a";
  g.textBaseline = "top";
  lines.forEach((l, i) => g.fillText(l, pad, pad + i * lh + px * 0.15));
  return c;
}

function dataUrlBytes(u: string) {
  const b64 = u.slice(u.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
