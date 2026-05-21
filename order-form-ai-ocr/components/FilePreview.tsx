"use client";

import { useState } from "react";
import type { OcrPreviewPage } from "@/types/ocr";

type Props = {
  pages: OcrPreviewPage[];
};

export function FilePreview({ pages }: Props) {
  const [pageIndex, setPageIndex] = useState(0);
  const page = pages[pageIndex];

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
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt={`Preview page ${page.pageNumber}`}
        className="max-h-[720px] w-full rounded-2xl object-contain"
        src={page.dataUrl}
      />
    </div>
  );
}
