import { createProviderError } from "@/lib/ocr/control";
import { logOcrError, logOcrRequest, logOcrResponse } from "@/lib/ocr/log";
import { parseOcrJson } from "@/lib/ocr/shared";
import type { OcrResult } from "@/types/ocr";

type GeminiPart =
  | { text: string }
  | {
      inlineData: {
        mimeType: string;
        data: string;
      };
    };

function dataUrlToGeminiPart(dataUrl: string): GeminiPart {
  const matched = dataUrl.match(/^data:(.+);base64,(.+)$/);
  if (!matched) {
    throw new Error("画像データの変換に失敗しました。");
  }

  return {
    inlineData: {
      mimeType: matched[1],
      data: matched[2]
    }
  };
}

export async function runGeminiOcr(params: {
  previewImages: string[];
  prompt: string;
  maxTokens: number;
}): Promise<OcrResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("APIキーが設定されていません。");
  }

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const requestPayload = {
    contents: [
      {
        parts: [
          { text: params.prompt },
          ...params.previewImages.map((image) => dataUrlToGeminiPart(image))
        ]
      }
    ],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: params.maxTokens
    }
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  logOcrRequest("gemini", {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    method: "POST",
    body: requestPayload
  });

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestPayload)
    });

    const rawText = await response.text();
    let responsePayload: unknown = rawText;

    try {
      responsePayload = JSON.parse(rawText);
    } catch {
      responsePayload = rawText;
    }

    logOcrResponse("gemini", {
      status: response.status,
      ok: response.ok,
      body: responsePayload
    });

    if (!response.ok) {
      throw createProviderError({
        message: buildGeminiErrorMessage(response.status, responsePayload),
        status: response.status,
        headers: response.headers,
        payload: responsePayload
      });
    }

    const json = responsePayload as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const text = json.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
    return parseOcrJson(text);
  } catch (error) {
    logOcrError("gemini", error);
    throw error;
  }
}

function buildGeminiErrorMessage(status: number, payload: unknown): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "object" &&
    payload.error !== null
  ) {
    const error = payload.error as { message?: unknown; status?: unknown };
    const statusText = typeof error.status === "string" ? error.status : `HTTP ${status}`;
    const message = typeof error.message === "string" ? error.message : "詳細不明のエラーです。";
    return `Gemini OCR処理に失敗しました。(${statusText}: ${message})`;
  }

  return `Gemini OCR処理に失敗しました。(HTTP ${status})`;
}
