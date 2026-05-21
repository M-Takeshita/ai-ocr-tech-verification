import { NextResponse } from "next/server";
import { runOcr } from "@/lib/ocr";
import { mergeTokenUsage } from "@/lib/ocr/usage";
import type {
  BatchOcrApiResponse,
  BatchOcrModelResult,
  OcrApiResponse,
  OcrRequestPayload,
  OcrResult,
  SingleOcrApiResponse
} from "@/types/ocr";

export const maxDuration = 600;

function validatePayload(payload: OcrRequestPayload): string | null {
  if (!payload.fileName) {
    return "ファイルを選択してください。";
  }

  if (!payload.previewPages.length) {
    return "OCR対象のページ画像がありません。";
  }

  if (payload.mode === "single" && !payload.model) {
    return "AIモデルを選択してください。";
  }

  if (payload.mode === "batch" && (!payload.models || payload.models.length === 0)) {
    return "比較対象のAIモデルを1つ以上選択してください。";
  }

  return null;
}

function mergePageResults(pageResults: OcrResult[]): OcrResult {
  const mergedText =
    pageResults.length === 1
      ? pageResults[0].text
      : pageResults
          .map((pageResult, index) => `--- Page ${index + 1} ---\n${pageResult.text}`)
          .join("\n\n");
  const mergedLayoutText =
    pageResults.length === 1
      ? pageResults[0].layoutText || pageResults[0].text
      : pageResults
          .map(
            (pageResult, index) =>
              `--- Page ${index + 1} ---\n${pageResult.layoutText || pageResult.text}`
          )
          .join("\n\n");

  return {
    text: mergedText,
    layoutText: mergedLayoutText,
    confidence: Math.round(
      pageResults.reduce((sum, pageResult) => sum + pageResult.confidence, 0) / pageResults.length
    ),
    notes: pageResults
      .map((pageResult, index) =>
        pageResult.notes ? `Page ${index + 1}: ${pageResult.notes}` : ""
      )
      .filter(Boolean)
      .join("\n"),
    structured: pageResults.find((pageResult) => pageResult.structured)?.structured || null,
    tables: pageResults.flatMap((pageResult) => pageResult.tables || []),
    fields: Object.assign({}, ...pageResults.map((pageResult) => pageResult.fields || {})),
    unreadableParts: pageResults.flatMap((pageResult) => pageResult.unreadableParts || []),
    warnings: pageResults.flatMap((pageResult) => pageResult.warnings || []),
    rawResponse:
      pageResults.length === 1
        ? pageResults[0].rawResponse
        : pageResults.map((pageResult) => pageResult.rawResponse).filter(Boolean),
    usage:
      pageResults.length === 1
        ? pageResults[0].usage
        : pageResults.map((pageResult) => pageResult.usage).filter(Boolean),
    tokenUsage: mergeTokenUsage(pageResults.map((pageResult) => pageResult.tokenUsage)),
    structuredData:
      pageResults.length === 1
        ? pageResults[0].structuredData
        : pageResults.map((pageResult) => pageResult.structuredData).filter(Boolean),
    provider: pageResults[0]?.provider,
    model: pageResults[0]?.model
  };
}

async function runModelAcrossPages(model: NonNullable<OcrRequestPayload["model"]>, previewImages: string[]) {
  const pageResults = await Promise.all(
    previewImages.map(async (previewImage) => runOcr({ model, previewImages: [previewImage] }))
  );

  return mergePageResults(pageResults);
}

async function runModelForPayload(
  model: NonNullable<OcrRequestPayload["model"]>,
  payload: OcrRequestPayload
) {
  if (shouldUseSourceFileForGemini(model, payload)) {
    return runOcr({
      model,
      previewImages: payload.previewPages.map((page) => page.dataUrl),
      sourceFile: payload.sourceFileDataUrl
        ? {
            fileName: payload.fileName,
            fileType: payload.fileType,
            dataUrl: payload.sourceFileDataUrl
          }
        : undefined
    });
  }

  const previewImages = payload.previewPages.map((page) => page.dataUrl);
  return runModelAcrossPages(model, previewImages);
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as OcrRequestPayload;
    const errorMessage = validatePayload(payload);

    if (errorMessage) {
      return NextResponse.json<OcrApiResponse>(
        {
          success: false,
          mode: payload.mode,
          error: errorMessage
        } as OcrApiResponse,
        { status: 400 }
      );
    }

    const previewImages = payload.previewPages.map((page) => page.dataUrl);

    if (payload.mode === "single" && payload.model) {
      const result = await runModelForPayload(payload.model, payload);
      const response: SingleOcrApiResponse = {
        success: true,
        mode: "single",
        model: payload.model,
        result,
        previewImages
      };
      return NextResponse.json(response);
    }

    const models = payload.models || [];
    const settledResults = await Promise.allSettled(
      models.map(async (model) => ({
        model,
        result: await runModelForPayload(model, payload)
      }))
    );

    const results: BatchOcrModelResult[] = settledResults.map((settledResult, index) => {
      const model = models[index];

      if (settledResult.status === "fulfilled") {
        return {
          model,
          success: true,
          result: settledResult.value.result
        };
      }

      return {
        model,
        success: false,
        error: settledResult.reason instanceof Error
          ? settledResult.reason.message
          : "OCR処理に失敗しました。時間をおいて再度お試しください。"
      };
    });

    const hasSuccess = results.some((result) => result.success);
    const response: BatchOcrApiResponse = hasSuccess
      ? {
          success: true,
          mode: "batch",
          results,
          previewImages
        }
      : {
          success: false,
          mode: "batch",
          results,
          previewImages,
          error: "すべてのOCR処理に失敗しました。時間をおいて再度お試しください。"
        };

    return NextResponse.json(response, { status: hasSuccess ? 200 : 502 });
  } catch (error) {
    return NextResponse.json<OcrApiResponse>(
      {
        success: false,
        mode: "single",
        error: error instanceof Error ? error.message : "予期しないエラーが発生しました。"
      },
      { status: 500 }
    );
  }
}

function shouldUseSourceFileForGemini(model: OcrRequestPayload["model"], payload: OcrRequestPayload): boolean {
  if (model !== "gemini" && model !== "gemini3") {
    return false;
  }

  if (!payload.sourceFileDataUrl) {
    return false;
  }

  if (payload.fileType !== "application/pdf") {
    return true;
  }

  const selectedCount = payload.selectedPageNumbers?.length ?? payload.previewPages.length;
  const totalCount = payload.totalPageCount ?? payload.previewPages.length;
  return selectedCount === totalCount;
}
