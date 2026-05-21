import type { OcrTokenUsage } from "@/types/ocr";

type Props = {
  usage?: OcrTokenUsage;
};

export function TokenUsageCard({ usage }: Props) {
  if (!usage) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">Tokens</p>
      <div className="mt-2 flex flex-wrap gap-3 text-sm text-slate-700">
        <span>Input: {usage.inputTokens.toLocaleString()}</span>
        <span>Output: {usage.outputTokens.toLocaleString()}</span>
        <span>Total: {usage.totalTokens.toLocaleString()}</span>
        {typeof usage.imageTokens === "number" ? (
          <span>Image: {usage.imageTokens.toLocaleString()}</span>
        ) : null}
        {typeof usage.reasoningTokens === "number" ? (
          <span>Reasoning: {usage.reasoningTokens.toLocaleString()}</span>
        ) : null}
      </div>
    </div>
  );
}
