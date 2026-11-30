"use client";

// 원본 문제 미리보기: 업로드한 시험지는 원본 영역 이미지를, 예시 데이터는 텍스트를 보여준다.

import { useEffect, useRef, useState } from "react";
import { cropRegions } from "@/lib/crop";
import type { Dataset, Question } from "@/lib/types";
import { idx } from "@/lib/indexed";

// 잘라 낸 이미지는 한 번 만들면 다시 쓰고(같은 영역이면 바로 표시), 동시에 2개까지만 만든다 (화면 멈춤 방지)
const cropCache = new Map<string, Promise<string | null>>();
let running = 0;
const queue: (() => void)[] = [];
function limited<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const go = () => {
      running++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          running--;
          queue.shift()?.();
        });
    };
    if (running < 2) go();
    else queue.push(go);
  });
}
function cropUrl(ds: Dataset, paperId: string, regions: Question["regions"]): Promise<string | null> {
  const key = `${paperId}|${JSON.stringify(regions)}`;
  let p = cropCache.get(key);
  if (!p) {
    p = limited(() => cropRegions(ds.pages ?? [], paperId, regions)).then(
      (c) => (c ? new Promise<string | null>((res) => c.toBlob((b) => res(b ? URL.createObjectURL(b) : null), "image/jpeg", 0.85)) : null),
    );
    cropCache.set(key, p);
  }
  return p;
}

export function RegionImage({ ds, paperId, regions, alt, className = "" }: { ds: Dataset; paperId: string; regions: Question["regions"]; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(regions);
  // 화면에 가까워졌을 때만 자른다
  useEffect(() => {
    const el = box.current;
    if (!el || visible) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    cropUrl(ds, paperId, regions).then((u) => {
      if (!alive) return;
      if (u) setUrl(u);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 영역이 바뀔 때만 다시 자른다
  }, [paperId, key, visible]);
  if (failed) return <p className="text-xs text-orange-700">원본 이미지를 불러오지 못했습니다.</p>;
  if (!url) return <div ref={box} className="h-40 animate-pulse rounded bg-slate-100" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} loading="lazy" decoding="async" className={`w-full rounded border border-slate-200 bg-white ${className}`} />;
}

/** part: refs = 연결된 지문만, question = 문항 그림만 (필기 칸이 지문을 펼쳐도 밀리지 않도록 나눠 그릴 때) */
export function QuestionPreview({ ds, q, part = "all" }: { ds: Dataset; q: Question; part?: "all" | "refs" | "question" }) {
  const hasImages = (ds.pages ?? []).some((p) => p.paperId === q.examPaperId);
  const refs = q.references.map((ref) =>
    ref.targetType === "passage"
      ? { id: ref.targetId, kind: "지문", item: idx(ds).passages.get(ref.targetId), guess: ref.reviewStatus === "needs_review" }
      : { id: ref.targetId, kind: idx(ds).materials.get(ref.targetId)?.materialType ?? "자료", item: idx(ds).materials.get(ref.targetId), guess: ref.reviewStatus === "needs_review" },
  );

  if (hasImages) {
    return (
      // 넓은 화면에서 글자가 지나치게 커지지 않도록 시험지 한 단 정도 너비로
      <div className="mx-auto max-w-2xl space-y-2">
        {part !== "question" && refs.filter((r) => r.kind === "지문" || (r.item && "isCommon" in r.item && r.item.isCommon && !("embeddedInQuestionId" in r.item && r.item.embeddedInQuestionId))).map((r) => (
          <details key={r.id} className="rounded-lg border-l-4 border-blue-400 bg-blue-50 px-2 py-1 text-xs">
            <summary className="cursor-pointer font-semibold">연결된 {r.kind}{r.guess ? " (추정 연결)" : ""} 보기</summary>
            {r.item ? <RegionImage ds={ds} paperId={q.examPaperId} regions={r.item.regions} alt={`${r.kind} 원본`} className="mt-1" /> : <p>누락됨</p>}
          </details>
        ))}
        {part !== "refs" && <RegionImage ds={ds} paperId={q.examPaperId} regions={q.regions} alt={`원본 ${q.displayNumber ?? q.originalNumber}번`} />}
        {part !== "refs" && refs.filter((r) => !r.item).map((r) => <p key={r.id} className="text-xs text-orange-700">필수 {r.kind}({r.id}) 누락</p>)}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
      {refs.map((r) => (
        <div key={r.id} className={`rounded-lg border-l-4 px-3 py-1.5 text-xs ${r.item ? (r.kind === "지문" ? "border-blue-400 bg-blue-50" : "border-purple-400 bg-purple-50") : "border-orange-400 bg-orange-50"}`}>
          <b>{r.kind}{r.item && "label" in r.item && r.item.label ? ` ${r.item.label}` : ""}</b> {r.item ? r.item.previewText : `— 누락됨 (${r.id})`}
        </div>
      ))}
      <p className="rounded-lg border-l-4 border-green-500 bg-white px-3 py-2">{q.previewText}</p>
    </div>
  );
}
