import type { OcrModel } from "@/types/ocr";

export const DEFAULT_SINGLE_MODEL: OcrModel = "openai";
export const DEFAULT_BATCH_MODELS: OcrModel[] = [
  "openai",
  "gemini",
  "gemini3",
  "claude",
  "qwen"
];

export const FILE_TYPE_ERROR_MESSAGE =
  "対応していないファイル形式です。PDF、PNG、JPG、JPEG、WebP のいずれかをアップロードしてください。";
