"use client";

// 잠긴 기출 묶음을 열어 이 브라우저에 넣는 공통 동작 (비밀번호 입력란과 '열쇠 링크' 자동 불러오기에서 함께 씀)
import { useCallback } from "react";
import { useData, type UserData } from "./userdata";
import { useStore } from "./store";
import { importBundle } from "./bundle";
import { NATIONAL_EXAM_TYPES } from "./types";
import { openLocked, type LockedEntry } from "./locked";

const KEY_STORE = "exam-filter:unlock";

/** 이 브라우저가 기억하는 열쇠와 마지막으로 불러온 묶음 파일 목록 */
export function getSavedUnlock(): { pw: string; files: string[] } | null {
  try {
    const j = JSON.parse(localStorage.getItem(KEY_STORE) ?? "null");
    return j && typeof j.pw === "string" ? { pw: j.pw, files: Array.isArray(j.files) ? j.files : [] } : null;
  } catch {
    return null;
  }
}
export function saveUnlock(pw: string, files: string[]) {
  try {
    localStorage.setItem(KEY_STORE, JSON.stringify({ pw, files }));
  } catch {
    /* 저장 못 해도 이번 불러오기는 그대로 */
  }
}
export function forgetUnlock() {
  try {
    localStorage.removeItem(KEY_STORE);
  } catch {
    /* 무시 */
  }
}

export function useLockedImport() {
  const { update, saveNow } = useData();
  const { range, setRange } = useStore();

  return useCallback(
    async (entries: LockedEntry[], pw: string, useNow: boolean, onMsg: (t: string) => void) => {
      let papers = 0;
      let questions = 0;
      let national = false;
      for (const e of entries) {
        const b = await openLocked(e, pw, onMsg);
        const apply = await importBundle(b, (n, t) => onMsg(`${b.title ?? e.label}: 페이지 이미지 저장 ${n}/${t}`));
        const ids = new Set((b.data.papers ?? []).map((p) => p.id));
        update((d: UserData) => {
          const next = apply(d);
          if (!useNow) return next;
          // 개념이 붙어 있고 원본 영역이 있는 문항은 바로 검색에 쓰도록 확인 완료로 (검토 화면에서 언제든 되돌릴 수 있음)
          return {
            ...next,
            questions: next.questions.map((q) =>
              ids.has(q.examPaperId) && q.concepts.some((c) => c.role === "core") && q.regions.length && !q.reviewNotes?.some((n) => n.includes("그림이 비어"))
                ? { ...q, analysisStatus: "verified" }
                : q,
            ),
          };
        });
        if ((b.data.papers ?? []).some((p) => p.examType && NATIONAL_EXAM_TYPES.includes(p.examType))) national = true;
        papers += b.data.papers?.length ?? 0;
        questions += b.data.questions?.length ?? 0;
      }
      onMsg("이 브라우저에 저장하는 중…");
      await saveNow();
      // 학평·모평·수능 문항이 들어 있으면 검색에 보이도록 '외부 기출 포함'을 켠다
      if (national && !range.options.includeNational) setRange({ ...range, options: { ...range.options, includeNational: true } });
      saveUnlock(pw, entries.map((e) => e.file));
      return { papers, questions, national };
    },
    [update, saveNow, range, setRange],
  );
}
