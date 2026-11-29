import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { DataProvider } from "@/lib/userdata";
import { Nav } from "@/components/Nav";
import { AutoUnlock } from "@/components/AutoUnlock";

export const metadata: Metadata = {
  title: "Exam Filter — 맞춤형 학교 기출문제 추출",
  description: "실제 학교 기출문제 중 내 시험 범위에 해당하는 문항만 골라 문제집으로 만듭니다.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <DataProvider>
        <StoreProvider>
          <Nav />
          <AutoUnlock />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">{children}</main>
          <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-500">
            Exam Filter · 새로운 문제를 생성하지 않습니다
          </footer>
        </StoreProvider>
        </DataProvider>
      </body>
    </html>
  );
}
