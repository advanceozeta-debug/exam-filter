"use client";

// 1단계 상태 저장소: 브라우저 localStorage 에만 저장한다 (백엔드 확정 전).
// 백엔드가 정해지면 이 파일의 load/save 를 API 호출로 교체한다.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { ExamRange, Subject } from "./types";

export interface RegisteredPaper {
  id: string;
  fileName: string;
  fileSize: number;
  fileHash: string; // SHA-256 (6-4 중복 업로드 확인)
  answerFileName?: string;
  schoolName: string;
  schoolLevel: "middle" | "high";
  grade: number;
  subject: Subject;
  year: number;
  examType: string;
  curriculum: "2015" | "2022" | "unknown";
  status: "pending_analysis"; // 2단계(AI 분석) 연결 전
  createdAt: string;
}

export const defaultRange = (subject: Subject = "korean"): ExamRange => ({
  id: "local",
  schoolId: "SCH-A",
  schoolLevel: "middle",
  grade: 1,
  subject,
  examType: "midterm_1",
  curriculum: "2022",
  base: { conceptIds: [], workIds: [] },
  additional: { conceptIds: [], workIds: [] },
  excluded: { conceptIds: [], workIds: [] },
  options: {
    include2015: true,
    sameSchoolOnly: false,
    includeOtherSchools: true,
    formats: [],
    difficulties: [],
    allowExternalPassages: false,
  },
});

interface State {
  range: ExamRange;
  workbook: string[];
  workbookTitle: string;
  papers: RegisteredPaper[];
}

interface Ctx extends State {
  ready: boolean;
  setRange: (r: ExamRange) => void;
  toggleWorkbook: (id: string) => void;
  setWorkbook: (ids: string[]) => void;
  setWorkbookTitle: (t: string) => void;
  addPaper: (p: RegisteredPaper) => void;
  removePaper: (id: string) => void;
}

const KEY = "exam-filter:v1";
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ range: defaultRange(), workbook: [], workbookTitle: "나의 기출문제집", papers: [] });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 저장된 값 1회 복원
      if (raw) setState((s) => ({ ...s, ...JSON.parse(raw) }));
    } catch {
      /* 저장소 사용 불가 시 기본값 사용 */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state, ready]);

  const setRange = useCallback((range: ExamRange) => setState((s) => ({ ...s, range })), []);
  const toggleWorkbook = useCallback(
    (id: string) =>
      setState((s) => ({ ...s, workbook: s.workbook.includes(id) ? s.workbook.filter((x) => x !== id) : [...s.workbook, id] })),
    [],
  );
  const setWorkbook = useCallback((workbook: string[]) => setState((s) => ({ ...s, workbook })), []);
  const setWorkbookTitle = useCallback((workbookTitle: string) => setState((s) => ({ ...s, workbookTitle })), []);
  const addPaper = useCallback((p: RegisteredPaper) => setState((s) => ({ ...s, papers: [p, ...s.papers] })), []);
  const removePaper = useCallback((id: string) => setState((s) => ({ ...s, papers: s.papers.filter((p) => p.id !== id) })), []);

  return (
    <StoreCtx.Provider value={{ ...state, ready, setRange, toggleWorkbook, setWorkbook, setWorkbookTitle, addPaper, removePaper }}>
      {children}
    </StoreCtx.Provider>
  );
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("StoreProvider missing");
  return c;
}
