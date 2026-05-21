import OpenAI from "openai";
import { createProviderError } from "@/lib/ocr/control";
import { logOcrError, logOcrRequest, logOcrResponse } from "@/lib/ocr/log";
import { parseOcrJson } from "@/lib/ocr/shared";
import { normalizeOpenAiTokenUsage } from "@/lib/ocr/usage";
import type { OcrResult } from "@/types/ocr";

export async function runOpenAiOcr(params: {
  previewImages: string[];
  prompt: string;
  maxTokens: number;
}): Promise<OcrResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("APIキーが設定されていません。");
  }

  const client = new OpenAI({ apiKey });
  const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";

  const content: OpenAI.Responses.ResponseInputItem.Message["content"] = [
    {
      type: "input_text",
      text: params.prompt
    },
    ...params.previewImages.map((imageUrl) => ({
      type: "input_image" as const,
      image_url: imageUrl,
      detail: "high" as const
    }))
  ];

  const requestPayload: Parameters<typeof client.responses.create>[0] = {
    model,
    max_output_tokens: params.maxTokens,
    input: [
      {
        role: "user",
        content
      }
    ]
  };

  logOcrRequest("openai", requestPayload);

  try {
    const response = await client.responses.create(
      requestPayload
    ) as OpenAI.Responses.Response;
    logOcrResponse("openai", response);
    return {
      ...parseOcrJson(response.output_text),
      provider: "openai",
      model,
      rawResponse: response,
      usage: response.usage,
      tokenUsage: normalizeOpenAiTokenUsage(response.usage)
    };
  } catch (error) {
    logOcrError("openai", error);
    throw createProviderError({
      message: error instanceof Error ? error.message : "OpenAI OCR処理に失敗しました。",
      status: (error as { status?: number } | undefined)?.status,
      headers: (error as { headers?: Headers | Record<string, string> } | undefined)?.headers,
      cause: error
    });
  }
}
