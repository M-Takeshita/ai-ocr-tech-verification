import { classifyProviderError, createProviderError } from "@/lib/ocr/control";
import { logOcrError, logOcrRequest, logOcrResponse } from "@/lib/ocr/log";
import { parseOcrJson } from "@/lib/ocr/shared";
import { normalizeGeminiTokenUsage } from "@/lib/ocr/usage";
import type { OcrModel, OcrResult } from "@/types/ocr";

type GeminiProvider = Extract<OcrModel, "gemini" | "gemini3">;

type GeminiPart =
  | { text: string }
  | {
      inlineData: {
        mimeType: string;
        data: string;
      };
    };
 
const GEMINI_INLINE_FILE_SIZE_LIMIT_BYTES = 20 * 1024 * 1024;

type GeminiRequestParams = {
  provider: GeminiProvider;
  previewImages: string[];
  sourceFile?: {
    fileName: string;
    fileType: string;
    dataUrl: string;
  };
  prompt: string;
  maxTokens: number;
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

export async function runGeminiOcr(params: GeminiRequestParams): Promise<OcrResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("APIキーが設定されていません。");
  }

  const primaryModel = getGeminiModel(params.provider);
  const requestPayload = await buildGeminiRequestPayload(apiKey, params);

  try {
    return await requestGeminiContent({
      apiKey,
      provider: params.provider,
      model: primaryModel,
      requestPayload
    });
  } catch (error) {
    if (!shouldRetryWithFallback(params.provider, error)) {
      logOcrError(params.provider, error);
      throw error;
    }

    const fallbackModel = getGeminiFallbackModel(params.provider);
    if (!fallbackModel || fallbackModel === primaryModel) {
      logOcrError(params.provider, error);
      throw error;
    }

    return requestGeminiContent({
      apiKey,
      provider: params.provider,
      model: fallbackModel,
      requestPayload
    }).catch((fallbackError) => {
      logOcrError(params.provider, fallbackError);
      throw fallbackError;
    });
  }
}

export function getGeminiModel(provider: GeminiProvider): string {
  if (provider === "gemini3") {
    return process.env.GEMINI3_MODEL || "gemini-3.5-flash";
  }

  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

export function getGeminiFallbackModel(provider: GeminiProvider): string | null {
  if (provider === "gemini3") {
    return process.env.GEMINI3_MODEL_FALLBACK || "gemini-3-flash-preview";
  }

  return process.env.GEMINI_MODEL_FALLBACK || null;
}

async function requestGeminiContent(params: {
  apiKey: string;
  provider: GeminiProvider;
  model: string;
  requestPayload: {
    contents: Array<{
      parts: GeminiPart[];
    }>;
    generationConfig: {
      temperature: number;
      maxOutputTokens: number;
    };
  };
}): Promise<OcrResult> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent`;
  const url = `${endpoint}?key=${params.apiKey}`;

  logOcrRequest(params.provider, {
    url: endpoint,
    method: "POST",
    body: params.requestPayload
  });

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(params.requestPayload)
  });

  const rawText = await response.text();
  let responsePayload: unknown = rawText;

  try {
    responsePayload = JSON.parse(rawText);
  } catch {
    responsePayload = rawText;
  }

  logOcrResponse(params.provider, {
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
    usageMetadata?: unknown;
  };

  const text = json.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  return {
    ...parseOcrJson(text),
    provider: params.provider,
    model: params.model,
    usage: json.usageMetadata,
    tokenUsage: normalizeGeminiTokenUsage(json.usageMetadata),
    rawResponse: {
      status: response.status,
      ok: response.ok,
      body: responsePayload
    }
  };
}

function shouldRetryWithFallback(provider: GeminiProvider, error: unknown): boolean {
  if (provider !== "gemini3") {
    return false;
  }

  const fallbackEnabled = process.env.GEMINI3_FALLBACK_ON_UNAVAILABLE;
  if (fallbackEnabled && fallbackEnabled.toLowerCase() === "false") {
    return false;
  }

  return classifyProviderError(error) === "model_not_found";
}

async function buildGeminiRequestPayload(apiKey: string, params: GeminiRequestParams) {
  void apiKey;

  return {
    contents: [
      {
        parts: [
          ...(await buildGeminiInputParts(apiKey, params)),
          { text: params.prompt }
        ]
      }
    ],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: params.maxTokens
    }
  };
}

async function buildGeminiInputParts(
  apiKey: string,
  params: GeminiRequestParams
): Promise<GeminiPart[]> {
  void apiKey;

  if (params.sourceFile) {
    return [dataUrlToGeminiSourcePart(params.sourceFile)];
  }

  return params.previewImages.map((image) => dataUrlToGeminiPart(image));
}

function dataUrlToGeminiSourcePart(
  sourceFile: NonNullable<GeminiRequestParams["sourceFile"]>
): GeminiPart {
  const parsed = parseDataUrl(sourceFile.dataUrl);
  const bytes = Buffer.from(parsed.data, "base64");
  const mimeType = sourceFile.fileType || parsed.mimeType;

  if (bytes.byteLength > GEMINI_INLINE_FILE_SIZE_LIMIT_BYTES) {
    throw new Error(
      `Geminiへ元ファイルを送信できません。20MB以下のファイルのみ対応しています: ${sourceFile.fileName} (${formatBytes(bytes.byteLength)})`
    );
  }

  return {
    inlineData: {
      mimeType,
      data: parsed.data
    }
  };
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const matched = dataUrl.match(/^data:(.+);base64,(.+)$/);
  if (!matched) {
    throw new Error("画像データの変換に失敗しました。");
  }

  return {
    mimeType: matched[1],
    data: matched[2]
  };
}

function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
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
