import type { Metadata } from "next";

import "@/app/globals.css";
import { AppShell } from "@/components/shell";

export const metadata: Metadata = {
  title: "Gate PoC Console",
  description: "類似実績抽出・計算書指摘反映チェック簡易検証システム",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
