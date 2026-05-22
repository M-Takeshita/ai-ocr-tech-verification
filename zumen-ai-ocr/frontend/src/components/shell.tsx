import Link from "next/link";
import { ReactNode } from "react";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line/80 bg-white/70 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <Link href="/" className="font-display text-lg font-semibold tracking-[0.08em] text-ink">
            Gate PoC Console
          </Link>
          <nav className="flex gap-4 text-sm text-slate-600">
            <Link href="/similarity">類似実績抽出</Link>
            <Link href="/calculation">計算書指摘反映</Link>
            <Link href="/settings">AI設定</Link>
            <Link href="/comparison">モデル比較</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-10">{children}</main>
    </div>
  );
}
