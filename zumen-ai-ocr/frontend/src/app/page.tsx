import Link from "next/link";

import { Card, SectionTitle } from "@/components/ui";

const menus = [
  {
    href: "/similarity",
    title: "類似実績抽出",
    body: "A/B/C/D の図面・仕様書から設計条件を抽出し、類似度順にランキングします。",
  },
  {
    href: "/calculation",
    title: "計算書指摘反映チェック",
    body: "チェック後計算書の手書き指摘候補を抽出し、修正後計算書への反映状況を確認します。",
  },
  {
    href: "/settings",
    title: "AI設定",
    body: "処理ごとに Gemini / OpenAI / Claude とモデル名を切り替える運用設定画面です。",
  },
  {
    href: "/comparison",
    title: "モデル比較",
    body: "同一資料に対する AI 実行の比較を行う前提の確認画面です。",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-10">
      <SectionTitle
        eyebrow="Top"
        title="類似実績抽出・計算書指摘反映チェック"
        body="PoC前の簡易検証用として、AI の候補提示と人の確認を前提にした操作画面を実装しています。"
      />
      <div className="grid gap-5 md:grid-cols-2">
        {menus.map((menu) => (
          <Link key={menu.href} href={menu.href}>
            <Card className="h-full transition hover:-translate-y-1 hover:border-accent">
              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-[0.24em] text-warm">Menu</div>
                <div className="font-display text-2xl font-semibold">{menu.title}</div>
                <p className="text-sm leading-6 text-slate-600">{menu.body}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
