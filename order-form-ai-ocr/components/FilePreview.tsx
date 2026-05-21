"use client";

import { useEffect, useState } from "react";
import type { OcrPreviewPage } from "@/types/ocr";

type Props = {
  pages: OcrPreviewPage[];
  selectedPageNumbers?: number[];
  disabled?: boolean;
  onTogglePage?: (pageNumber: number) => void;
  onSelectAllPages?: () => void;
  onClearPageSelection?: () => void;
};

export function FilePreview({
  pages,
  selectedPageNumbers = [],
  disabled = false,
  onTogglePage,
  onSelectAllPages,
  onClearPageSelection
}: Props) {
  const [pageIndex, setPageIndex] = useState(0);
  const page = pages[pageIndex];

  useEffect(() => {
    if (pageIndex >= pages.length) {
      setPageIndex(0);
    }
  }, [pageIndex, pages.length]);

  if (!page) {
    return (
      <div className="rounded-[28px] border border-slate-200 bg-white/60 p-8 text-sm text-slate-500">
        プレビューはここに表示されます。
      </div>
    );
  }

  return (
    <div className="rounded-[28px] border border-slate-200 bg-white/80 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-700">
          元画像プレビュー
        </p>
        {pages.length > 1 ? (
          <div className="flex items-center gap-2">
            <button
              className="rounded-full border border-slate-300 px-3 py-1 text-sm disabled:opacity-40"
              disabled={pageIndex === 0}
              onClick={() => setPageIndex((current) => current - 1)}
              type="button"
            >
              前へ
            </button>
            <span className="text-sm text-slate-500">
              {pageIndex + 1} / {pages.length}
            </span>
            <button
              className="rounded-full border border-slate-300 px-3 py-1 text-sm disabled:opacity-40"
              disabled={pageIndex === pages.length - 1}
              onClick={() => setPageIndex((current) => current + 1)}
              type="button"
            >
              次へ
            </button>
          </div>
        ) : null}
      </div>
      {pages.length > 1 ? (
        <div className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-slate-700">
              OCR対象ページ
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 transition hover:border-amber-600 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={disabled}
                onClick={onSelectAllPages}
                type="button"
              >
                全選択
              </button>
              <button
                className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 transition hover:border-amber-600 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={disabled}
                onClick={onClearPageSelection}
                type="button"
              >
                解除
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {pages.map((previewPage, index) => {
              const selected = selectedPageNumbers.includes(previewPage.pageNumber);
              return (
                <button
                  key={previewPage.pageNumber}
                  className={`rounded-full border px-3 py-1 text-sm transition ${
                    selected
                      ? "border-amber-700 bg-amber-100 text-amber-900"
                      : "border-slate-300 bg-white text-slate-600"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                  disabled={disabled}
                  onClick={() => {
                    setPageIndex(index);
                    onTogglePage?.(previewPage.pageNumber);
                  }}
                  type="button"
                >
                  {selected ? "✓ " : ""}
                  P{previewPage.pageNumber}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">
            {selectedPageNumbers.length} / {pages.length} ページをOCR対象に選択中
          </p>
        </div>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt={`Preview page ${page.pageNumber}`}
        className="max-h-[720px] w-full rounded-2xl object-contain"
        src={page.dataUrl}
      />
    </div>
  );
}
