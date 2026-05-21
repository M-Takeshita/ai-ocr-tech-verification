import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { OcrResultPanel } from "@/components/OcrResultPanel";
import { TokenUsageCard } from "@/components/TokenUsageCard";
import { OCR_MODELS, type BatchOcrModelResult } from "@/types/ocr";

type Props = {
  results: BatchOcrModelResult[];
  pendingModels: string[];
};

export function BatchOcrResults({ results, pendingModels }: Props) {
  const modelNameMap = new Map(OCR_MODELS.map((model) => [model.value, model.label]));

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {results.map((result) => (
        <article
          key={result.model}
          className="rounded-[28px] border border-slate-200 bg-white/80 p-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                {modelNameMap.get(result.model)}
              </h3>
              {pendingModels.includes(result.model) ? (
                <p className="mt-1 text-sm text-slate-500">読み取り中...</p>
              ) : null}
            </div>
            {result.result ? <ConfidenceBadge confidence={result.result.confidence} /> : null}
          </div>
          {result.result?.tokenUsage ? (
            <div className="mt-4">
              <TokenUsageCard usage={result.result.tokenUsage} />
            </div>
          ) : null}
          {result.error ? (
            <p className="mt-4 text-sm text-red-700">{result.error}</p>
          ) : null}
          {result.result ? (
            <>
              {result.result.notes ? (
                <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">
                  {result.result.notes}
                </p>
              ) : null}
              <div className="mt-4">
                <OcrResultPanel result={result.result} />
              </div>
            </>
          ) : null}
        </article>
      ))}
    </div>
  );
}
