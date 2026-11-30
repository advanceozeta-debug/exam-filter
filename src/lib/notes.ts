// 문항별 필기(펜으로 그린 선)와 풀이 메모. 이 브라우저(IndexedDB)에만 저장된다.
// 선의 좌표는 문제 그림의 '가로 폭'을 1로 놓은 값이라 화면 크기가 바뀌어도 같은 자리에 그려진다.
import { idbDel, idbGet, idbSet } from "./idb";

export type Tool = "pen" | "hl" | "eraser" | "move";
export interface Stroke {
  tool: "pen" | "hl";
  color: string;
  /** 굵기 (가로 폭 대비) */
  w: number;
  /** [x, y, x, y, …] (가로 폭 대비) */
  pts: number[];
}
export interface QuestionNote {
  strokes: Stroke[];
  memo: string;
  /** 문제 아래 빈 풀이 공간의 높이 (가로 폭 대비, 0이면 없음) */
  space?: number;
  updatedAt: string;
}

const key = (qid: string) => `note:${qid}`;
const INDEX = "notes:index";

export const loadNote = async (qid: string): Promise<QuestionNote | null> => (await idbGet<QuestionNote>(key(qid)).catch(() => null)) ?? null;

export async function saveNote(qid: string, note: QuestionNote) {
  const empty = !note.strokes.length && !note.memo.trim() && !note.space;
  const index = new Set((await idbGet<string[]>(INDEX).catch(() => null)) ?? []);
  if (empty) {
    await idbDel(key(qid));
    index.delete(qid);
  } else {
    await idbSet(key(qid), note);
    index.add(qid);
  }
  await idbSet(INDEX, [...index]);
  notify();
}

/** 필기나 메모가 있는 문항 ID 목록 */
export const noteIndex = async (): Promise<string[]> => (await idbGet<string[]>(INDEX).catch(() => null)) ?? [];

// 다른 화면(목록의 ✎ 표시)에 알리기
const listeners = new Set<() => void>();
export const onNotesChange = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const notify = () => listeners.forEach((f) => f());

/** 점 (x, y)에서 반지름 r 안에 지나가는 선인지 (지우개) */
export function strokeHit(s: Stroke, x: number, y: number, r: number): boolean {
  const p = s.pts;
  const rr = (r + s.w / 2) ** 2;
  for (let i = 0; i < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1];
    const bx = p[i + 2] ?? ax, by = p[i + 3] ?? ay;
    // 선분 ab와 점 사이 거리
    const dx = bx - ax, dy = by - ay;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
    const cx = ax + t * dx - x, cy = ay + t * dy - y;
    if (cx * cx + cy * cy <= rr) return true;
  }
  return false;
}

/** 너무 촘촘한 점은 줄여 저장 크기를 줄인다 */
export function simplify(pts: number[], minDist = 0.002): number[] {
  if (pts.length <= 4) return pts;
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length - 2; i += 2) {
    const dx = pts[i] - out[out.length - 2], dy = pts[i + 1] - out[out.length - 1];
    if (dx * dx + dy * dy >= minDist * minDist) out.push(pts[i], pts[i + 1]);
  }
  out.push(pts[pts.length - 2], pts[pts.length - 1]);
  return out.map((v) => Math.round(v * 10000) / 10000);
}
