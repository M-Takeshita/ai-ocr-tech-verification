"use client";

import { useState } from "react";
import { OcrResultDebug } from "@/components/OcrResultDebug";
import type { OcrResult } from "@/types/ocr";

type Props = {
  result: OcrResult;
};

type TabKey = "layout" | "structured" | "raw";

export function OcrResultPanel({ result }: Props) {
  const [tab, setTab] = useState<TabKey>("raw");
  const geminiRawText = extractGeminiRawText(result);
  const layoutText = geminiRawText || result.layoutText || result.text;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[
          { key: "layout" as const, label: "レイアウト表示" },
          { key: "raw" as const, label: "Raw Response" },
          { key: "structured" as const, label: "構造化データ" }
        ].map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                active
                  ? "border-amber-700 bg-amber-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:border-amber-600"
              }`}
              onClick={() => setTab(item.key)}
              type="button"
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "layout" ? (
        <div>
          <p className="text-sm font-medium text-slate-700">読み取り全文</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-2xl bg-slate-950 p-4 text-sm text-slate-100">
            {layoutText}
          </pre>
        </div>
      ) : null}

      {tab === "raw" ? (
        <div>
          <p className="text-sm font-medium text-slate-700">Raw Response</p>
          <pre className="mt-2 overflow-x-auto rounded-2xl bg-slate-950 p-4 text-sm text-slate-100">
            {JSON.stringify(result.rawResponse || result.structuredData || result, null, 2)}
          </pre>
        </div>
      ) : null}

      {tab === "structured" ? (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-700">構造化データ</p>
            <pre className="mt-2 overflow-x-auto rounded-2xl bg-slate-950 p-4 text-sm text-slate-100">
              {JSON.stringify(
                result.structuredData || result.fields || result.structured || {},
                null,
                2
              )}
            </pre>
          </div>
          <OcrResultDebug hideRawResponse result={result} />
        </div>
      ) : null}
    </div>
  );
}

function extractGeminiRawText(result: OcrResult): string {
  if (result.provider !== "gemini3") {
    return "";
  }

  const rawResponse = result.rawResponse as
    | {
        body?: {
          candidates?: Array<{
            content?: {
              parts?: Array<{ text?: string }>;
            };
          }>;
        };
      }
    | undefined;

  const texts =
    rawResponse?.body?.candidates?.flatMap((candidate) =>
      candidate.content?.parts?.flatMap((part) =>
        typeof part.text === "string" && part.text.trim() ? [part.text] : []
      ) || []
    ) || [];

  return texts.join("\n\n");
}
