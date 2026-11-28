"use client";

// 원본 문제 미리보기: 업로드한 시험지는 원본 영역 이미지를, 예시 데이터는 텍스트를 보여준다.

import { useEffect, useState } from "react";
import { cropRegions } from "@/lib/crop";
import type { Dataset, Question } from "@/lib/types";

export function RegionImage({ ds, paperId, regions, alt, className = "" }: { ds: Dataset; paperId: string; regions: Question["regions"]; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(regions);
  useEffect(() => {
    let alive = true;
    cropRegions(ds.pages ?? [], paperId, regions).then((c) => {
      if (!alive) return;
      if (c) setUrl(c.toDataURL("image/jpeg", 0.85));
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 영역이 바뀔 때만 다시 자른다
  }, [paperId, key]);
  if (failed) return <p className="text-xs text-orange-700">원본 이미지를 불러오지 못했습니다.</p>;
  if (!url) return <div className="h-16 animate-pulse rounded bg-slate-100" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={`w-full rounded border border-slate-200 bg-white ${className}`} />;
}

export function QuestionPreview({ ds, q }: { ds: Dataset; q: Question }) {
  const hasImages = (ds.pages ?? []).some((p) => p.paperId === q.examPaperId);
  const refs = q.references.map((ref) =>
    ref.targetType === "passage"
      ? { id: ref.targetId, kind: "지문", item: ds.passages.find((p) => p.id === ref.targetId), guess: ref.reviewStatus === "needs_review" }
      : { id: ref.targetId, kind: ds.materials.find((m) => m.id === ref.targetId)?.materialType ?? "자료", item: ds.materials.find((m) => m.id === ref.targetId), guess: ref.reviewStatus === "needs_review" },
  );

  if (hasImages) {
    return (
      <div className="space-y-2">
        {refs.filter((r) => r.kind === "지문" || (r.item && "isCommon" in r.item && r.item.isCommon && !("embeddedInQuestionId" in r.item && r.item.embeddedInQuestionId))).map((r) => (
          <details key={r.id} className="rounded-lg border-l-4 border-blue-400 bg-blue-50 px-2 py-1 text-xs">
            <summary className="cursor-pointer font-semibold">연결된 {r.kind}{r.guess ? " (추정 연결)" : ""} 보기</summary>
            {r.item ? <RegionImage ds={ds} paperId={q.examPaperId} regions={r.item.regions} alt={`${r.kind} 원본`} className="mt-1" /> : <p>누락됨</p>}
          </details>
        ))}
        <RegionImage ds={ds} paperId={q.examPaperId} regions={q.regions} alt={`원본 ${q.displayNumber ?? q.originalNumber}번`} />
        {refs.filter((r) => !r.item).map((r) => <p key={r.id} className="text-xs text-orange-700">필수 {r.kind}({r.id}) 누락</p>)}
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
