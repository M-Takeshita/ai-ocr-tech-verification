"use client";

import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import type { OcrPreviewPage } from "@/types/ocr";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

const PDF_PREVIEW_SCALE = 3;

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("ファイルの読み込みに失敗しました。"));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("ファイルの読み込みに失敗しました。"));
        return;
      }

      resolve(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function createPreviewPages(file: File): Promise<OcrPreviewPage[]> {
  if (file.type !== "application/pdf") {
    return [
      {
        dataUrl: await fileToDataUrl(file),
        pageNumber: 1
      }
    ];
  }

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pages: OcrPreviewPage[] = [];

  for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex += 1) {
    const page = await pdf.getPage(pageIndex);
    const viewport = page.getViewport({ scale: PDF_PREVIEW_SCALE });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("PDFプレビューの生成に失敗しました。");
    }

    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    await page.render({
      canvasContext: context,
      viewport
    }).promise;

    pages.push({
      dataUrl: canvas.toDataURL("image/png"),
      pageNumber: pageIndex
    });
  }

  return pages;
}
