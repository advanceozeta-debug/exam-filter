"use client";

// 외부 기출문제 가져오기 (기획서 6-1)
// 이용이 허용된 공개 기출만 대상으로 한다. 유료 사이트의 접근 제한을 우회하거나 자동으로 긁어 오지 않는다.
// 이 사이트는 서버가 없어 다른 사이트의 파일을 대신 내려받을 수 없으므로(브라우저 보안 정책),
// 공식 사이트에서 직접 내려받은 파일을 '한꺼번에 올리기'로 등록하는 방식이다.

import Link from "next/link";
import { useData } from "@/lib/userdata";
import { NATIONAL_EXAM_TYPES } from "@/lib/types";
import { examTypeLabel, subjectMeta } from "@/lib/labels";

const SOURCES = [
  {
    name: "대학수학능력시험 홈페이지 (한국교육과정평가원)",
    url: "https://www.suneung.re.kr",
    what: "수능 · 6월/9월 수능 모의평가 문제지와 정답표",
    how: "자료마당 → 기출문제 → '대학수학능력시험' 또는 '수능 모의평가' 탭에서 학년도·영역을 골라 내려받기 (로그인 없이 가능)",
    who: "고3 (고1·2도 연습용)",
  },
  {
    name: "EBSi",
    url: "https://www.ebsi.co.kr",
    what: "전국연합학력평가(고1·2·3)와 모의평가 문제지·정답·해설",
    how: "로그인 → 학년 선택 → 기출문제 → 연도·월·영역을 골라 출력/내려받기",
    who: "고1·고2·고3",
  },
  {
    name: "시·도교육청 (학력평가 주관 교육청)",
    url: "",
    what: "교육청이 시험 당일·이후 공개하는 학력평가 문제지 (교육청마다 공개 범위가 다름)",
    how: "해당 교육청 누리집의 진로진학·학력평가 게시판에서 확인",
    who: "고1·고2·고3",
  },
];

export default function ExternalPage() {
  const { dataset: ds, ready } = useData();
  if (!ready) return null;
  const national = ds.papers.filter((p) => p.examType && NATIONAL_EXAM_TYPES.includes(p.examType));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">외부 기출문제 가져오기</h1>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
        <p className="font-bold">학교 시험 외에 공개된 전국 단위 기출(수능·모의평가·학력평가)도 함께 쓸 수 있습니다.</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">
          <li>아래 공식 사이트에서 문제지와 정답표 PDF를 직접 내려받습니다.</li>
          <li>
            <Link href="/papers" className="font-bold underline">기출문제 등록</Link>의 한꺼번에 올리기 칸에 파일을 모두 끌어다 놓습니다.
            파일 이름에 &lsquo;2024 6월 모의평가 국어&rsquo;, &lsquo;2025 3월 학력평가 고1 수학&rsquo;처럼 쓰여 있으면 시험 종류·연도·학년·과목이 자동으로 채워지고, &lsquo;정답&rsquo;이 들어간 파일은 정답표로 짝지어집니다.
          </li>
          <li>시험 범위 설정의 검색 조건에서 <b>&lsquo;외부 기출 포함&rsquo;</b>을 켜면 검색·모의고사에 함께 나옵니다. (기본은 학교 기출만)</li>
        </ol>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {SOURCES.map((s) => {
          const body = (<>
            <p className="font-bold">{s.name}{s.url ? " ↗" : ""}</p>
            {s.url && <p className="text-xs text-slate-500">{s.url.replace("https://", "")}</p>}
            <p className="text-sm">{s.what}</p>
            <p className="text-xs text-slate-600">{s.how}</p>
            <p className="text-xs text-slate-500">대상: {s.who}</p>
          </>);
          return s.url ? (
            <a key={s.name} href={s.url} target="_blank" rel="noreferrer" className="card block space-y-1 hover:border-slate-400">{body}</a>
          ) : (
            <div key={s.name} className="card space-y-1">{body}</div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <p className="mb-1 font-bold text-slate-800">이용할 때 지켜 주세요</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>공식 사이트가 허용한 방법(로그인 포함)으로 내려받은 파일만 올려 주세요. 유료 기출 사이트의 자료를 무단으로 올리거나 접근 제한을 우회하지 않습니다.</li>
          <li>시험지에 실린 문학 작품·지문 등은 저작권이 따로 있을 수 있습니다. 만든 문제집은 <b>본인 학습용</b>으로만 쓰고 인터넷에 다시 올리거나 나눠 주지 마세요.</li>
          <li>이 사이트는 파일을 서버로 보내지 않고 내 브라우저에만 저장하며, 다른 사람에게 공유하지 않습니다.</li>
          <li>수능·모의평가·학력평가는 학교 내신과 출제 범위가 다르므로, 검색 결과의 판단 근거(개념·교육과정)를 꼭 확인하세요.</li>
        </ul>
      </div>

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-600">등록된 외부 기출 ({national.length})</h2>
        {national.length === 0 ? (
          <p className="text-sm text-slate-500">아직 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {national.map((p) => (
              <li key={p.id} className="card flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className={`chip ${subjectMeta(p.subject).soft}`}>{subjectMeta(p.subject).label}</span>
                <span className="flex-1">{p.fileName ?? p.id} · {p.year ?? "연도 미확인"} · {examTypeLabel(p.examType)} · {p.grade ? `고${p.grade}` : "학년 미확인"}</span>
                <Link className="btn-ghost px-3 py-1 text-xs" href={`/review?paper=${p.id}`}>분석 결과 검토</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
