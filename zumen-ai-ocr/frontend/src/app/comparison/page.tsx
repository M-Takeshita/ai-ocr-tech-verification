import { Card, SectionTitle } from "@/components/ui";

export default function ComparisonPage() {
  return (
    <div className="space-y-8">
      <SectionTitle
        eyebrow="Comparison"
        title="モデル比較"
        body="Priority 4 向けの比較画面です。バックエンドには `/api/ai/compare-providers` を用意済みで、UI は結果表示に拡張しやすい構成にしています。"
      />
      <Card className="space-y-3">
        <div className="font-semibold">比較観点</div>
        <ul className="list-disc space-y-2 pl-5 text-sm text-slate-600">
          <li>出力 JSON の比較</li>
          <li>処理時間、成功/失敗、エラー内容</li>
          <li>プロバイダー別のプロンプトとモデル名</li>
          <li>将来的なコスト比較の表示</li>
        </ul>
      </Card>
    </div>
  );
}
