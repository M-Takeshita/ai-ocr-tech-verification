import { createProviderError } from "@/lib/ocr/control";
import { logOcrError, logOcrRequest, logOcrResponse } from "@/lib/ocr/log";
import { parseOcrJson } from "@/lib/ocr/shared";
import { normalizeClaudeTokenUsage } from "@/lib/ocr/usage";
import type { OcrResult } from "@/types/ocr";

function dataUrlToClaudeImage(dataUrl: string) {
  const matched = dataUrl.match(/^data:(.+);base64,(.+)$/);
  if (!matched) {
    throw new Error("画像データの変換に失敗しました。");
  }

  return {
    type: "image",
    source: {
      type: "base64",
      media_type: matched[1],
      data: matched[2]
    }
  };
}

export async function runClaudeOcr(params: {
  previewImages: string[];
  prompt: string;
  maxTokens: number;
}): Promise<OcrResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("APIキーが設定されていません。");
  }

  const model = process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514";
  const requestPayload = {
    model,
    max_tokens: params.maxTokens,
    temperature: 0,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: params.prompt
          },
          ...params.previewImages.map((image) => dataUrlToClaudeImage(image))
        ]
      }
    ]
  };

  logOcrRequest("claude", {
    url: "https://api.anthropic.com/v1/messages",
    method: "POST",
    body: requestPayload
  });

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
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

    logOcrResponse("claude", {
      status: response.status,
      ok: response.ok,
      body: responsePayload
    });

    if (!response.ok) {
      throw createProviderError({
        message: buildClaudeErrorMessage(response.status, responsePayload),
        status: response.status,
        headers: response.headers,
        payload: responsePayload
      });
    }

    const json = responsePayload as {
      content?: Array<{ type: string; text?: string }>;
      usage?: unknown;
    };
    const text = json.content?.map((item) => item.text || "").join("") || "";
    return {
      ...parseOcrJson(text),
      provider: "claude",
      model,
      rawResponse: {
        status: response.status,
        ok: response.ok,
        body: responsePayload
      },
      usage: json.usage,
      tokenUsage: normalizeClaudeTokenUsage(json.usage)
    };
  } catch (error) {
    logOcrError("claude", error);
    throw error;
  }
}

function buildClaudeErrorMessage(status: number, payload: unknown): string {
  const defaultMessage = `Claude OCR処理に失敗しました。(HTTP ${status})`;

  if (!isRecord(payload)) {
    return defaultMessage;
  }

  const error = payload.error;
  if (!isRecord(error)) {
    return defaultMessage;
  }

  const type = typeof error.type === "string" ? error.type : "unknown_error";
  const message =
    typeof error.message === "string" ? error.message : "詳細不明のエラーです。";

  return `Claude OCR処理に失敗しました。(${type}: ${message})`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
