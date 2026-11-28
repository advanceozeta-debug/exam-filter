import { describe, expect, it } from "vitest";
import { binarizeData, findGutterData, normalizeOcrText, skewFromPoints, textLayerLooksBroken } from "../analysis/ingest";

describe("OCR 전처리", () => {
  it("기울기 추정: 1.5° 기울어진 글줄", () => {
    const pts: [number, number][] = [];
    const t = (1.5 * Math.PI) / 180;
    for (let line = -10; line <= 10; line++) for (let x = -250; x < 250; x += 2) pts.push([x, line * 20 + x * Math.tan(t)]);
    expect(skewFromPoints(pts, 500)).toBeCloseTo(1.5, 0);
  });
  it("이진화: 회색 바탕 위 진한 글자 → 흑백", () => {
    const d = new Uint8ClampedArray([200, 200, 200, 255, 60, 60, 60, 255, 190, 190, 190, 255, 70, 70, 70, 255]);
    binarizeData(d);
    expect([d[0], d[4], d[8], d[12]]).toEqual([255, 0, 255, 0]);
  });
  it("2단 가운데 빈 띠 찾기", () => {
    const W = 200, H = 200;
    const d = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 30; y < 190; y += 6) for (let x = 20; x < 180; x++) if (x < 90 || x > 110) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
    const g = findGutterData(d, W, H)!;
    expect(g).toBeGreaterThan(90);
    expect(g).toBeLessThan(110);
  });
  it("한 단짜리면 null", () => {
    const W = 200, H = 200;
    const d = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 30; y < 190; y += 6) for (let x = 20; x < 180; x++) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
    expect(findGutterData(d, W, H)).toBeNull();
  });
  it("깨진 PDF 글자 감지", () => {
    expect(textLayerLooksBroken("다음 글을 읽고 물음에 답하시오. 1. 윗글의 주제로 가장 적절한 것은?")).toBe(false);
    expect(textLayerLooksBroken(Array.from({ length: 24 }, (_, k) => String.fromCharCode(0xe001 + k)).join("") + " abc")).toBe(true);
    expect(textLayerLooksBroken("ÀÌ°ÍÀº ±úÁø ÇÑ±Û ¹®ÀÚ¿­ÀÔ´Ï´Ù ¾È³çÇÏ¼¼¿ä")).toBe(true);
  });
  it("기호 혼동 바로잡기", () => {
    expect(normalizeOcrText("［1-3］ 다음 글을")).toBe("[1~3] 다음 글을");
    expect(normalizeOcrText("3, 다음 중")).toBe("3. 다음 중");
  });
});
