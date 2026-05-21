import type { OcrExtractedFields, OcrResult } from "@/types/ocr";

type Props = {
  result: OcrResult;
  hideRawResponse?: boolean;
};

export function OcrResultDebug({ result, hideRawResponse = false }: Props) {
  const fieldEntries = Object.entries(result.fields || {});

  return (
    <>
      {fieldEntries.length > 0 ? (
        <div>
          <p className="text-sm font-medium text-slate-700">抽出項目</p>
          <div className="mt-2 grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
            {fieldEntries.map(([key, value]) => (
              <div key={key} className="grid grid-cols-[160px_1fr] gap-3">
                <span className="font-medium text-slate-700">{key}</span>
                <span className="whitespace-pre-wrap text-slate-600">
                  {formatFieldValue(value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {result.tables?.length ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-slate-700">表</p>
          {result.tables.map((table, index) => (
            <div key={index} className="rounded-2xl border border-slate-200 p-4">
              {table.title ? (
                <p className="mb-2 text-sm font-medium text-slate-800">{table.title}</p>
              ) : null}
              {table.markdown ? (
                <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 text-sm text-slate-100">
                  {table.markdown}
                </pre>
              ) : null}
              {table.rows?.length ? (
                <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="min-w-full border-collapse text-sm">
                    <thead className="bg-slate-100">
                      <tr>
                        {Object.keys(table.rows[0]).map((key) => (
                          <th key={key} className="border-b border-slate-200 px-3 py-2 text-left">
                            {key}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {Object.values(row).map((value, cellIndex) => (
                            <td
                              key={`${rowIndex}-${cellIndex}`}
                              className="border-b border-slate-100 px-3 py-2 align-top"
                            >
                              {value || "未取得"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <div>
        <p className="text-sm font-medium text-slate-700">読み取り不能箇所</p>
        <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          {result.unreadableParts?.length ? result.unreadableParts.join("\n") : "なし"}
        </div>
      </div>

      {result.warnings?.length ? (
        <div>
          <p className="text-sm font-medium text-amber-800">警告</p>
          <div className="mt-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {result.warnings.join("\n")}
          </div>
        </div>
      ) : null}

      {result.usage ? (
        <div>
          <p className="text-sm font-medium text-slate-700">Usage</p>
          {result.tokenUsage ? (
            <div className="mt-2 grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <div className="grid grid-cols-[160px_1fr] gap-3">
                <span className="font-medium">Input Tokens</span>
                <span>{result.tokenUsage.inputTokens.toLocaleString()}</span>
              </div>
              <div className="grid grid-cols-[160px_1fr] gap-3">
                <span className="font-medium">Output Tokens</span>
                <span>{result.tokenUsage.outputTokens.toLocaleString()}</span>
              </div>
              <div className="grid grid-cols-[160px_1fr] gap-3">
                <span className="font-medium">Total Tokens</span>
                <span>{result.tokenUsage.totalTokens.toLocaleString()}</span>
              </div>
              {typeof result.tokenUsage.imageTokens === "number" ? (
                <div className="grid grid-cols-[160px_1fr] gap-3">
                  <span className="font-medium">Image Tokens</span>
                  <span>{result.tokenUsage.imageTokens.toLocaleString()}</span>
                </div>
              ) : null}
              {typeof result.tokenUsage.cachedTokens === "number" ? (
                <div className="grid grid-cols-[160px_1fr] gap-3">
                  <span className="font-medium">Cached Tokens</span>
                  <span>{result.tokenUsage.cachedTokens.toLocaleString()}</span>
                </div>
              ) : null}
              {typeof result.tokenUsage.reasoningTokens === "number" ? (
                <div className="grid grid-cols-[160px_1fr] gap-3">
                  <span className="font-medium">Reasoning Tokens</span>
                  <span>{result.tokenUsage.reasoningTokens.toLocaleString()}</span>
                </div>
              ) : null}
            </div>
          ) : null}
          <pre className="mt-2 overflow-x-auto rounded-2xl bg-slate-950 p-4 text-sm text-slate-100">
            {JSON.stringify(result.usage, null, 2)}
          </pre>
        </div>
      ) : null}

      {result.rawResponse && !hideRawResponse ? (
        <div>
          <p className="text-sm font-medium text-slate-700">Raw Response</p>
          <pre className="mt-2 overflow-x-auto rounded-2xl bg-slate-950 p-4 text-sm text-slate-100">
            {JSON.stringify(result.rawResponse, null, 2)}
          </pre>
        </div>
      ) : null}
    </>
  );
}

function formatFieldValue(value: OcrExtractedFields[string] | undefined) {
  if (value === null || value === undefined) {
    return "未取得";
  }

  if (Array.isArray(value)) {
    return value.length > 0 ? JSON.stringify(value, null, 2) : "未取得";
  }

  if (typeof value === "string") {
    return value.trim() === "" ? "未取得" : value;
  }

  return String(value);
}
