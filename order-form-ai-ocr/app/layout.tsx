import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI-OCR検証システム",
  description: "注文伝票OCRの単体比較・一括比較を行う検証アプリ"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
