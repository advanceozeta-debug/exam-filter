"use client";

// 사용자 데이터(업로드한 시험지 분석 결과, 직접 입력한 교육과정, 오답 노트 등)를 IndexedDB에 보관하고
// 예시 데이터와 합쳐 화면에 제공한다. 백엔드가 생기면 load/save 를 서버 API로 바꾸면 된다.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { idbGet, idbSet, idbDelPrefix } from "./idb";
import { sampleDataset } from "./sample-data";
import type { Dataset, MockExam, WrongAnswer } from "./types";

export interface UserData extends Dataset {
  standards: NonNullable<Dataset["standards"]>;
  textbooks: NonNullable<Dataset["textbooks"]>;
  pages: NonNullable<Dataset["pages"]>;
  wrongAnswers: WrongAnswer[];
  mockExams: MockExam[];
  showSamples: boolean;
}

export const emptyUserData = (): UserData => ({
  schools: [], concepts: [], mappings: [], works: [], papers: [], passages: [], materials: [], questions: [],
  standards: [], textbooks: [], pages: [], wrongAnswers: [], mockExams: [], showSamples: true,
});

interface Ctx {
  ready: boolean;
  user: UserData;
  dataset: Dataset; // 예시 + 사용자 데이터
  update: (fn: (d: UserData) => UserData) => void;
  /** 미뤄 둔 저장을 지금 바로 끝낸다 (큰 묶음을 불러온 직후 새로고침해도 사라지지 않도록) */
  saveNow: () => Promise<void>;
  deletePaper: (paperId: string) => Promise<void>;
  replaceAll: (d: UserData) => void;
}

const KEY = "userdata:v1";
const DataCtx = createContext<Ctx | null>(null);

export function mergeDatasets(a: Dataset, b: Dataset): Dataset {
  const uniq = <T extends { id: string }>(x: T[], y: T[]) => {
    const ids = new Set(y.map((i) => i.id));
    return [...x.filter((i) => !ids.has(i.id)), ...y];
  };
  return {
    schools: uniq(a.schools, b.schools),
    concepts: uniq(a.concepts, b.concepts),
    mappings: [...a.mappings.filter((m) => !b.mappings.some((n) => n.oldConceptId === m.oldConceptId)), ...b.mappings],
    works: uniq(a.works, b.works),
    papers: uniq(a.papers, b.papers),
    passages: uniq(a.passages, b.passages),
    materials: uniq(a.materials, b.materials),
    questions: uniq(a.questions, b.questions),
    standards: uniq(a.standards ?? [], b.standards ?? []),
    textbooks: uniq(a.textbooks ?? [], b.textbooks ?? []),
    pages: [...(a.pages ?? []), ...(b.pages ?? [])],
  };
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserData>(emptyUserData);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    idbGet<UserData>(KEY)
      .then((d) => d && setUser({ ...emptyUserData(), ...d }))
      .catch(() => undefined)
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  // 저장은 몰아서 한 번에 (고칠 때마다 수 MB를 바로 쓰면 화면이 버벅인다). 창을 닫거나 숨길 때는 바로 저장.
  const latest = useRef(user);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    latest.current = user;
    if (!loaded.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      idbSet(KEY, latest.current).catch(() => undefined);
    }, 800);
  }, [user]);
  useEffect(() => {
    const flush = () => {
      if (timer.current && loaded.current) {
        clearTimeout(timer.current);
        timer.current = null;
        idbSet(KEY, latest.current).catch(() => undefined);
      }
    };
    const onVis = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const update = useCallback((fn: (d: UserData) => UserData) => setUser((d) => fn(d)), []);
  const saveNow = useCallback(
    () =>
      new Promise<void>((resolve) => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        // 아직 화면에 반영되지 않은 변경까지 포함한 최신 상태를 받아 저장
        setUser((d) => {
          idbSet(KEY, d).then(() => resolve(), () => resolve());
          return d;
        });
      }),
    [],
  );
  const replaceAll = useCallback((d: UserData) => setUser({ ...emptyUserData(), ...d }), []);

  const deletePaper = useCallback(async (paperId: string) => {
    setUser((d) => {
      const qids = new Set(d.questions.filter((q) => q.examPaperId === paperId).map((q) => q.id));
      return {
        ...d,
        papers: d.papers.filter((p) => p.id !== paperId),
        passages: d.passages.filter((p) => p.examPaperId !== paperId),
        materials: d.materials.filter((m) => m.examPaperId !== paperId),
        questions: d.questions.filter((q) => q.examPaperId !== paperId),
        pages: d.pages.filter((p) => p.paperId !== paperId),
        wrongAnswers: d.wrongAnswers.filter((w) => !qids.has(w.questionId)),
      };
    });
    await idbDelPrefix(`file:${paperId}`);
  }, []);

  const dataset = useMemo(() => (user.showSamples ? mergeDatasets(sampleDataset, user) : mergeDatasets(emptyUserData(), user)), [user]);

  return <DataCtx.Provider value={{ ready, user, dataset, update, saveNow, deletePaper, replaceAll }}>{children}</DataCtx.Provider>;
}

export function useData() {
  const c = useContext(DataCtx);
  if (!c) throw new Error("DataProvider missing");
  return c;
}

export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
