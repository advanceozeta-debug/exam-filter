"use client";

// 열쇠 링크(…/exam-filter/#k=비밀번호)로 들어오면 비밀번호를 입력하지 않아도 잠긴 기출을 알아서 불러온다.
// 열쇠는 이 브라우저에 기억해 두고, 사이트에 새 묶음이 올라오면 다음 방문 때 그것도 알아서 불러온다.
// '#' 뒤의 내용은 서버로 보내지지 않으므로 사이트 기록에 비밀번호가 남지 않는다.
import { useEffect, useRef, useState } from "react";
import { useData } from "@/lib/userdata";
import { useStore } from "@/lib/store";
import { listLocked, WrongPasswordError } from "@/lib/locked";
import { forgetUnlock, getSavedUnlock, saveUnlock, useLockedImport } from "@/lib/useLockedImport";

export function AutoUnlock() {
  const { ready: dataReady } = useData();
  const { ready: storeReady } = useStore();
  const importLocked = useLockedImport();
  const started = useRef(false);
  const [msg, setMsg] = useState<{ tone: "info" | "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!dataReady || !storeReady || started.current) return;
    started.current = true;
    const fromLink = new URLSearchParams(location.hash.slice(1)).get("k");
    if (fromLink) history.replaceState(null, "", location.pathname + location.search); // 주소창에서 열쇠를 지운다
    const saved = getSavedUnlock();
    const pw = fromLink ?? saved?.pw;
    if (!pw) return;
    // 열쇠는 바로 기억 (불러오는 도중 창을 닫아도 다음에 이어서 불러오도록)
    if (fromLink && saved?.pw !== fromLink) saveUnlock(fromLink, []);
    (async () => {
      const entries = await listLocked();
      if (!entries.length) return;
      // 같은 열쇠로 같은 묶음을 이미 불러왔으면 다시 받지 않는다
      const same = saved && saved.pw === pw && entries.every((e) => saved.files.includes(e.file));
      if (same) return;
      const todo = saved && saved.pw === pw ? entries.filter((e) => !saved.files.includes(e.file)) : entries;
      try {
        const r = await importLocked(todo, pw, true, (t) => setMsg({ tone: "info", text: t }));
        // 일부만 받은 경우에도 전체 목록을 기억
        if (todo.length !== entries.length) saveUnlock(pw, entries.map((e) => e.file));
        setMsg({ tone: "ok", text: `기출 ${r.questions}문항을 불러왔습니다. 시험 범위를 정하면 맞춤 검색·문법 모아 보기에서 볼 수 있습니다.` });
        setTimeout(() => setMsg(null), 6000);
      } catch (e) {
        if (e instanceof WrongPasswordError) forgetUnlock();
        setMsg({ tone: "err", text: e instanceof WrongPasswordError ? "링크의 열쇠가 맞지 않습니다. 비밀번호로 직접 불러와 주세요." : `기출을 불러오지 못했습니다: ${e instanceof Error ? e.message : String(e)}` });
      }
    })();
  }, [dataReady, storeReady, importLocked]);

  if (!msg) return null;
  return (
    <div className={`fixed inset-x-0 top-14 z-20 mx-auto w-fit max-w-[92vw] rounded-xl px-4 py-2 text-sm shadow-lg ${msg.tone === "err" ? "bg-red-600 text-white" : msg.tone === "ok" ? "bg-emerald-600 text-white" : "bg-slate-900 text-white"}`}>
      {msg.tone === "info" && "기출 불러오는 중 · "}{msg.text}
      {msg.tone !== "info" && <button className="ml-3 underline" onClick={() => setMsg(null)}>닫기</button>}
    </div>
  );
}
