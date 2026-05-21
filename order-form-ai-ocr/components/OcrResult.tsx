import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { OcrResultPanel } from "@/components/OcrResultPanel";
import { TokenUsageCard } from "@/components/TokenUsageCard";
import type { OcrResult as OcrResultType } from "@/types/ocr";

type Props = {
  result?: OcrResultType;
  error?: string | null;
  loading?: boolean;
};

export function OcrResult({ result, error, loading = false }: Props) {
  return (
    <div className="rounded-[28px] border border-slate-200 bg-white/80 p-6">
      <h2 className="text-lg font-semibold text-slate-900">読み取り結果</h2>
      {loading ? (
        <p className="mt-4 text-sm text-slate-500">OCRを実行しています...</p>
      ) : null}
      {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}
      {result ? (
        <div className="mt-4 space-y-5">
          <div className="flex flex-wrap items-start gap-3">
            <ConfidenceBadge confidence={result.confidence} />
            <div className="min-w-[280px] flex-1">
              <TokenUsageCard usage={result.tokenUsage} />
            </div>
          </div>
          {result.notes ? (
            <div>
              <p className="text-sm font-medium text-slate-700">補足情報</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{result.notes}</p>
            </div>
          ) : null}
          <OcrResultPanel result={result} />
        </div>
      ) : null}
      {!loading && !error && !result ? (
        <p className="mt-4 text-sm text-slate-500">OCR結果はここに表示されます。</p>
      ) : null}
    </div>
  );
}
