"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";

const LINKS = [
  { href: "/", label: "홈" },
  { href: "/papers", label: "기출문제 등록" },
  { href: "/external", label: "외부 기출" },
  { href: "/range", label: "시험 범위" },
  { href: "/search", label: "맞춤 검색" },
  { href: "/grammar", label: "문법 모아 보기" },
  { href: "/workbook", label: "나의 문제집" },
  { href: "/curriculum", label: "교육과정" },
  { href: "/trends", label: "출제 경향" },
  { href: "/mock", label: "모의고사" },
  { href: "/wrong", label: "오답 노트" },
];

export function Nav() {
  const path = usePathname();
  const { workbook } = useStore();
  return (
    <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-4 overflow-x-auto px-4 py-3">
        <Link href="/" className="shrink-0 text-lg font-black tracking-tight">
          Exam<span className="text-emerald-600">Filter</span>
        </Link>
        <nav className="flex gap-1 text-sm">
          {LINKS.map((l) => {
            const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`shrink-0 rounded-lg px-3 py-1.5 font-medium ${active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {l.label}
                {l.href === "/workbook" && workbook.length > 0 && (
                  <span className="ml-1 rounded-full bg-emerald-500 px-1.5 text-[10px] text-white">{workbook.length}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
