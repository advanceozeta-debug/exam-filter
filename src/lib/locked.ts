"use client";

// 비밀번호로 잠긴 분석 묶음 (사이트에 함께 올라가 있지만, 비밀번호 없이는 내용을 볼 수 없다)
// 형식: "EFLOCK1"(7바이트) + salt(16) + iv(12) + AES-256-GCM 암호문(gzip으로 압축한 묶음 JSON)
// 키: PBKDF2-SHA256(비밀번호, salt, 2,000,000회)

import { BASE_PATH } from "./analysis/ingest";
import type { Bundle } from "./bundle";

export interface LockedEntry {
  file: string;
  label: string;
  bytes: number;
}

const MAGIC = "EFLOCK1";
// 비밀번호가 짧아도 하나씩 대입해 보기 어렵도록 반복 횟수를 크게 잡는다
export const PBKDF2_ITER = 2_000_000;

export async function listLocked(): Promise<LockedEntry[]> {
  try {
    const r = await fetch(`${BASE_PATH}/locked/index.json`, { cache: "no-cache" });
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j.files) ? j.files : [];
  } catch {
    return [];
  }
}

export async function deriveKey(password: string, salt: Uint8Array, iterations = PBKDF2_ITER) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
}

export class WrongPasswordError extends Error {}

export async function openLocked(entry: LockedEntry, password: string, onProgress: (msg: string) => void): Promise<Bundle> {
  onProgress(`${entry.label} 내려받는 중 (${(entry.bytes / 1024 / 1024).toFixed(0)}MB)`);
  const r = await fetch(`${BASE_PATH}/locked/${entry.file}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`파일을 받지 못했습니다 (${r.status})`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (new TextDecoder().decode(buf.slice(0, 7)) !== MAGIC) throw new Error("잠긴 묶음 파일 형식이 아닙니다.");
  const salt = buf.slice(7, 23);
  const iv = buf.slice(23, 35);
  onProgress(`${entry.label} 잠금 푸는 중`);
  let plain: ArrayBuffer | null = null;
  // 예전 형식(반복 31만 회)으로 잠긴 파일도 열 수 있도록 차례로 시도
  for (const it of [PBKDF2_ITER, 310_000]) {
    try {
      plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await deriveKey(password, salt, it), buf.slice(35));
      break;
    } catch {
      /* 다음 방식 시도 */
    }
  }
  if (!plain) throw new WrongPasswordError("비밀번호가 맞지 않습니다.");
  const text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  const b = JSON.parse(text) as Bundle;
  if (b.format !== "exam-filter-bundle") throw new Error("묶음 내용이 올바르지 않습니다.");
  return b;
}
