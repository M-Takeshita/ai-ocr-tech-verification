"use client";

import { useMemo, useState } from "react";
import { BatchModelSelector } from "@/components/BatchModelSelector";
import { BatchOcrResults } from "@/components/BatchOcrResults";
import { FilePreview } from "@/components/FilePreview";
import { FileUpload } from "@/components/FileUpload";
import { ModeSelector } from "@/components/ModeSelector";
import { OcrResult } from "@/components/OcrResult";
import { SingleModelSelector } from "@/components/SingleModelSelector";
import { DEFAULT_BATCH_MODELS, DEFAULT_SINGLE_MODEL } from "@/lib/constants";
import { createPreviewPages, fileToDataUrl } from "@/lib/client/pdf";
import type {
  BatchOcrApiResponse,
  BatchOcrModelResult,
  OcrApiResponse,
  OcrMode,
  OcrModel,
  OcrPreviewPage,
  OcrResult as OcrResultType,
  SingleOcrApiResponse
} from "@/types/ocr";

type UploadItem = {
  id: string;
  file: File;
  sourceFileDataUrl: string;
  previewPages: OcrPreviewPage[];
  selectedPageNumbers: number[];
  status: "idle" | "processing" | "completed" | "error";
  singleResult?: OcrResultType;
  batchResults?: BatchOcrModelResult[];
  error?: string;
};

export default function HomePage() {
  const [mode, setMode] = useState<OcrMode>("single");
  const [singleModel, setSingleModel] = useState<OcrModel>(DEFAULT_SINGLE_MODEL);
  const [batchModels, setBatchModels] = useState<OcrModel[]>(DEFAULT_BATCH_MODELS);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedItemId) || items[0],
    [items, selectedItemId]
  );

  async function handleFilesSelected(files: File[]) {
    setError(null);

    const nextItems = await Promise.all(
      files.map(async (file) => {
        const previewPages = await createPreviewPages(file);

        return {
          id: createItemId(file),
          file,
          sourceFileDataUrl: await fileToDataUrl(file),
          previewPages,
          selectedPageNumbers: previewPages.map((page) => page.pageNumber),
          status: "idle" as const
        };
      })
    );

    setItems((current) => {
      const merged = [...current, ...nextItems];
      return dedupeItems(merged);
    });
    setSelectedItemId((current) => current || nextItems[0]?.id || null);
  }

  function toggleBatchModel(model: OcrModel) {
    setBatchModels((current) =>
      current.includes(model)
        ? current.filter((item) => item !== model)
        : [...current, model]
    );
  }

  function toggleSelectedPage(itemId: string, pageNumber: number) {
    setItems((current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              selectedPageNumbers: item.selectedPageNumbers.includes(pageNumber)
                ? item.selectedPageNumbers.filter((value) => value !== pageNumber)
                : [...item.selectedPageNumbers, pageNumber].sort((a, b) => a - b)
            }
          : item
      )
    );
  }

  function selectAllPages(itemId: string) {
    setItems((current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              selectedPageNumbers: item.previewPages.map((page) => page.pageNumber)
            }
          : item
      )
    );
  }

  function clearPageSelection(itemId: string) {
    setItems((current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              selectedPageNumbers: []
            }
          : item
      )
    );
  }

  async function handleSubmit() {
    if (items.length === 0) {
      setError("ファイルを選択してください。");
      return;
    }

    if (mode === "single" && !singleModel) {
      setError("AIモデルを選択してください。");
      return;
    }

    if (mode === "batch" && batchModels.length === 0) {
      setError("比較対象のAIモデルを1つ以上選択してください。");
      return;
    }

    const itemWithoutSelectedPages = items.find((item) => item.selectedPageNumbers.length === 0);
    if (itemWithoutSelectedPages) {
      setError(`OCR対象ページを選択してください: ${itemWithoutSelectedPages.file.name}`);
      setSelectedItemId(itemWithoutSelectedPages.id);
      return;
    }

    setLoading(true);
    setError(null);
    setItems((current) =>
      current.map((item) => ({
        ...item,
        status: "idle",
        error: undefined,
        singleResult: undefined,
        batchResults: mode === "batch" ? batchModels.map((model) => ({ model, success: false })) : undefined
      }))
    );

    for (const item of items) {
      const selectedPreviewPages = getSelectedPreviewPages(item);

      setItems((current) =>
        current.map((currentItem) =>
          currentItem.id === item.id
            ? { ...currentItem, status: "processing", error: undefined }
            : currentItem
        )
      );

      try {
        const json = await executeOcrRequest({
          fileName: item.file.name,
          fileType: item.file.type,
          mode,
          model: mode === "single" ? singleModel : undefined,
          models: mode === "batch" ? batchModels : undefined,
          sourceFileDataUrl: item.sourceFileDataUrl,
          selectedPageNumbers: item.selectedPageNumbers,
          totalPageCount: item.previewPages.length,
          previewPages: selectedPreviewPages
        });

        if (json.mode === "single") {
          const singleResponse = json as SingleOcrApiResponse;
          setItems((current) =>
            current.map((currentItem) =>
              currentItem.id === item.id
                ? {
                    ...currentItem,
                    status: singleResponse.success ? "completed" : "error",
                    singleResult: singleResponse.result,
                    error: singleResponse.error
                  }
                : currentItem
            )
          );
        } else {
          const batchResponse = json as BatchOcrApiResponse;
          setItems((current) =>
            current.map((currentItem) =>
              currentItem.id === item.id
                ? {
                    ...currentItem,
                    status: batchResponse.success ? "completed" : "error",
                    batchResults: batchResponse.results || [],
                    error: batchResponse.error
                  }
                : currentItem
            )
          );
        }
      } catch (caughtError) {
        const message =
          caughtError instanceof Error
            ? caughtError.message
            : "OCR処理に失敗しました。時間をおいて再度お試しください。";
        setItems((current) =>
          current.map((currentItem) =>
            currentItem.id === item.id
              ? { ...currentItem, status: "error", error: message }
              : currentItem
          )
        );
      }
    }

    setLoading(false);
  }

  function handleDownloadTxt(item: UploadItem) {
    const content = buildTxtContent(item, mode);
    const baseName = getBaseFileName(item.file.name);
    downloadTextFile(`${baseName}_読み取り結果.txt`, content);
  }

  function handleDownloadStructuredTxt(item: UploadItem) {
    const content = buildStructuredTxtContent(item, mode);
    const baseName = getBaseFileName(item.file.name);
    downloadTextFile(`${baseName}_構造化データ.txt`, content);
  }

  async function handleDownloadAll(kind: "layout" | "structured") {
    const completedItems = items.filter(hasDownloadableResult);

    for (const item of completedItems) {
      if (kind === "layout") {
        handleDownloadTxt(item);
      } else {
        handleDownloadStructuredTxt(item);
      }

      await sleep(250);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-8 md:px-8">
      <section className="glass-panel rounded-[36px] px-6 py-8 md:px-8">
        <div className="max-w-3xl">
          <p className="text-sm uppercase tracking-[0.28em] text-amber-700">AI OCR Verification</p>
          <h1 className="mt-3 text-3xl font-semibold text-slate-900 md:text-5xl">
            AI-OCR検証システム
          </h1>
          <p className="mt-4 text-sm leading-7 text-slate-600 md:text-base">
            注文伝票のOCR結果を、単体比較または一括比較で検証します。複数ファイルをまとめてアップロードし、順次OCR実行とTXT出力ができます。
          </p>
        </div>
      </section>

      <section className="glass-panel grid gap-6 rounded-[36px] p-6 md:p-8">
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-6">
            <div className="space-y-3">
              <p className="text-sm font-medium text-slate-700">検証モード</p>
              <ModeSelector mode={mode} onChange={setMode} />
            </div>

            <FileUpload
              disabled={loading}
              fileNames={items.map((item) => item.file.name)}
              onFilesSelected={handleFilesSelected}
            />

            {mode === "single" ? (
              <SingleModelSelector model={singleModel} onChange={setSingleModel} />
            ) : (
              <BatchModelSelector selectedModels={batchModels} onToggle={toggleBatchModel} />
            )}

            <div className="flex flex-wrap items-center gap-4">
              <button
                className="rounded-full bg-amber-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-amber-300"
                disabled={loading || items.length === 0}
                onClick={handleSubmit}
                type="button"
              >
                {mode === "single" ? "一括読み取り" : "一括比較OCR"}
              </button>
              {error ? <p className="text-sm text-red-700">{error}</p> : null}
            </div>
          </div>

          <div className="rounded-[28px] border border-slate-200 bg-white/80 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-slate-700">アップロード一覧</h2>
              <span className="text-sm text-slate-500">{items.length}件</span>
            </div>
            {items.some(hasDownloadableResult) ? (
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:border-amber-600 hover:text-amber-700"
                  onClick={() => void handleDownloadAll("layout")}
                  type="button"
                >
                  全件読み取り結果TXT
                </button>
                <button
                  className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:border-amber-600 hover:text-amber-700"
                  onClick={() => void handleDownloadAll("structured")}
                  type="button"
                >
                  全件構造化データTXT
                </button>
              </div>
            ) : null}
            <div className="grid gap-3">
              {items.length > 0 ? (
                items.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 transition ${
                      selectedItem?.id === item.id
                        ? "border-amber-700 bg-amber-50"
                        : "border-slate-200 bg-white hover:border-amber-400"
                    }`}
                  >
                    <button
                      className="w-full text-left"
                      onClick={() => setSelectedItemId(item.id)}
                      type="button"
                    >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{item.file.name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {item.previewPages.length}ページ / OCR対象 {item.selectedPageNumbers.length}ページ
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusTone(item.status)}`}>
                        {statusLabel(item.status)}
                      </span>
                    </div>
                    {item.error ? (
                      <p className="mt-2 text-xs text-red-700">{item.error}</p>
                    ) : null}
                    </button>
                    {hasDownloadableResult(item) ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 transition hover:border-amber-600 hover:text-amber-700"
                          onClick={() => handleDownloadTxt(item)}
                          type="button"
                        >
                          読み取り結果TXT
                        </button>
                        <button
                          className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 transition hover:border-amber-600 hover:text-amber-700"
                          onClick={() => handleDownloadStructuredTxt(item)}
                          type="button"
                        >
                          構造化データTXT
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-500">
                  アップロードしたファイルがここに並びます。
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">OCR結果</h2>
              {selectedItem && (selectedItem.singleResult || selectedItem.batchResults?.length) ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-amber-600 hover:text-amber-700"
                    onClick={() => handleDownloadTxt(selectedItem)}
                    type="button"
                  >
                    読み取り結果TXT
                  </button>
                  <button
                    className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-amber-600 hover:text-amber-700"
                    onClick={() => handleDownloadStructuredTxt(selectedItem)}
                    type="button"
                  >
                    構造化データTXT
                  </button>
                </div>
              ) : null}
            </div>

            {mode === "single" ? (
              <OcrResult
                error={selectedItem?.error || null}
                loading={selectedItem?.status === "processing"}
                result={selectedItem?.singleResult}
              />
            ) : selectedItem?.batchResults?.length ? (
              <BatchOcrResults
                pendingModels={selectedItem.status === "processing" ? batchModels : []}
                results={selectedItem.batchResults}
              />
            ) : (
              <div className="rounded-[28px] border border-slate-200 bg-white/80 p-6 text-sm text-slate-500">
                OCR結果はここに表示されます。
              </div>
            )}
          </div>

          <FilePreview
            disabled={loading}
            onClearPageSelection={() => {
              if (selectedItem) {
                clearPageSelection(selectedItem.id);
              }
            }}
            onSelectAllPages={() => {
              if (selectedItem) {
                selectAllPages(selectedItem.id);
              }
            }}
            onTogglePage={(pageNumber) => {
              if (selectedItem) {
                toggleSelectedPage(selectedItem.id, pageNumber);
              }
            }}
            pages={selectedItem?.previewPages || []}
            selectedPageNumbers={selectedItem?.selectedPageNumbers || []}
          />
        </div>
      </section>
    </main>
  );
}

async function executeOcrRequest(payload: {
  fileName: string;
  fileType: string;
  mode: OcrMode;
  model?: OcrModel;
  models?: OcrModel[];
  sourceFileDataUrl?: string;
  selectedPageNumbers?: number[];
  totalPageCount?: number;
  previewPages: OcrPreviewPage[];
}): Promise<OcrApiResponse> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 600_000);

  try {
    const response = await fetch("/api/ocr", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    const json = (await response.json()) as OcrApiResponse;
    if (!response.ok) {
      throw new Error(json.error || "OCR処理に失敗しました。時間をおいて再度お試しください。");
    }

    return json;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function buildTxtContent(item: UploadItem, mode: OcrMode): string {
  if (mode === "single") {
    return item.singleResult?.layoutText || item.singleResult?.text || "";
  }

  return (item.batchResults || [])
    .map((result) => {
      const header = `[${result.model}]`;
      if (!result.success) {
        return `${header}\n${result.error || "OCR処理に失敗しました。"}\n`;
      }

      return `${header}\n${result.result?.layoutText || result.result?.text || ""}\n`;
    })
    .join("\n");
}

function buildStructuredTxtContent(item: UploadItem, mode: OcrMode): string {
  if (mode === "single") {
    return JSON.stringify(
      item.singleResult?.structuredData ||
        item.singleResult?.fields ||
        item.singleResult?.structured ||
        {},
      null,
      2
    );
  }

  return (item.batchResults || [])
    .map((result) => {
      const header = `[${result.model}]`;
      if (!result.success) {
        return `${header}\n${result.error || "OCR処理に失敗しました。"}\n`;
      }

      return `${header}\n${JSON.stringify(
        result.result?.structuredData ||
          result.result?.fields ||
          result.result?.structured ||
          {},
        null,
        2
      )}\n`;
    })
    .join("\n");
}

function downloadTextFile(fileName: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function createItemId(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function getBaseFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "");
}

function hasDownloadableResult(item: UploadItem): boolean {
  return Boolean(item.singleResult || item.batchResults?.length);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function dedupeItems(items: UploadItem[]): UploadItem[] {
  const map = new Map<string, UploadItem>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

function getSelectedPreviewPages(item: UploadItem): OcrPreviewPage[] {
  const selectedPageSet = new Set(item.selectedPageNumbers);
  return item.previewPages.filter((page) => selectedPageSet.has(page.pageNumber));
}

function statusLabel(status: UploadItem["status"]): string {
  switch (status) {
    case "processing":
      return "処理中";
    case "completed":
      return "完了";
    case "error":
      return "エラー";
    default:
      return "待機中";
  }
}

function statusTone(status: UploadItem["status"]): string {
  switch (status) {
    case "processing":
      return "bg-amber-100 text-amber-800";
    case "completed":
      return "bg-emerald-100 text-emerald-800";
    case "error":
      return "bg-rose-100 text-rose-800";
    default:
      return "bg-slate-100 text-slate-700";
  }
}
