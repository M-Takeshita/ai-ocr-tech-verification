import { getProviderMaxTokens, runWithProviderControl } from "@/lib/ocr/control";
import { getGeminiModel, runGeminiOcr } from "@/lib/ocr/gemini";
import { getPrompt } from "@/lib/prompt";
import { runClaudeOcr } from "@/lib/ocr/claude";
import { runOpenAiOcr } from "@/lib/ocr/openai";
import { runQwenOcr } from "@/lib/ocr/qwen";
import type { OcrModel, OcrResult } from "@/types/ocr";

export async function runOcr(params: {
  model: OcrModel;
  previewImages: string[];
  sourceFile?: {
    fileName: string;
    fileType: string;
    dataUrl: string;
  };
}): Promise<OcrResult> {
  const prompt = getPrompt(params.model);
  const maxTokens = getProviderMaxTokens(params.model);

  return runWithProviderControl({
    provider: params.model,
    model: resolveProviderModel(params.model),
    execute: async () => {
      switch (params.model) {
        case "openai":
          return runOpenAiOcr({ previewImages: params.previewImages, prompt, maxTokens });
        case "gemini":
        case "gemini3":
          return runGeminiOcr({
            provider: params.model,
            previewImages: params.previewImages,
            sourceFile: params.sourceFile,
            prompt,
            maxTokens
          });
        case "claude":
          return runClaudeOcr({ previewImages: params.previewImages, prompt, maxTokens });
        case "qwen":
          return runQwenOcr({ previewImages: params.previewImages, prompt, maxTokens });
        default: {
          const exhaustiveCheck: never = params.model;
          throw new Error(`未対応のモデルです: ${String(exhaustiveCheck)}`);
        }
      }
    }
  });
}

function resolveProviderModel(provider: OcrModel): string {
  switch (provider) {
    case "openai":
      return process.env.OPENAI_MODEL || "gpt-4.1-mini";
    case "gemini":
    case "gemini3":
      return getGeminiModel(provider);
    case "claude":
      return process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514";
    case "qwen":
      return process.env.QWEN_MODEL || "qwen-vl-max";
  }
}
