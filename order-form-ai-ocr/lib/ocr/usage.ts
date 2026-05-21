import type { OcrTokenUsage } from "@/types/ocr";

export function normalizeOpenAiTokenUsage(usage: unknown): OcrTokenUsage | undefined {
  if (!isRecord(usage)) {
    return undefined;
  }

  const inputTokens = getNumber(usage.input_tokens) ?? 0;
  const outputTokens = getNumber(usage.output_tokens) ?? 0;
  const totalTokens = getNumber(usage.total_tokens) ?? inputTokens + outputTokens;
  const inputDetails = isRecord(usage.input_tokens_details) ? usage.input_tokens_details : undefined;
  const outputDetails = isRecord(usage.output_tokens_details) ? usage.output_tokens_details : undefined;

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    cachedTokens: getNumber(inputDetails?.cached_tokens),
    reasoningTokens: getNumber(outputDetails?.reasoning_tokens),
    source: "api"
  };
}

export function normalizeClaudeTokenUsage(usage: unknown): OcrTokenUsage | undefined {
  if (!isRecord(usage)) {
    return undefined;
  }

  const inputTokens = getNumber(usage.input_tokens) ?? 0;
  const outputTokens = getNumber(usage.output_tokens) ?? 0;
  const cacheCreationTokens = getNumber(usage.cache_creation_input_tokens) ?? 0;
  const cacheReadTokens = getNumber(usage.cache_read_input_tokens) ?? 0;

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    cachedTokens: cacheCreationTokens + cacheReadTokens || undefined,
    source: "api"
  };
}

export function normalizeGeminiTokenUsage(usage: unknown): OcrTokenUsage | undefined {
  if (!isRecord(usage)) {
    return undefined;
  }

  const inputTokens = getNumber(usage.promptTokenCount) ?? 0;
  const outputTokens = getNumber(usage.candidatesTokenCount) ?? 0;
  const totalTokens = getNumber(usage.totalTokenCount) ?? inputTokens + outputTokens;
  const cachedTokens = getNumber(usage.cachedContentTokenCount);
  const reasoningTokens = getNumber(usage.thoughtsTokenCount);
  const imageTokens = getModalityTokenCount(usage.promptTokensDetails, "IMAGE");

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    cachedTokens,
    reasoningTokens,
    imageTokens,
    source: "api"
  };
}

export function normalizeQwenTokenUsage(usage: unknown): OcrTokenUsage | undefined {
  if (!isRecord(usage)) {
    return undefined;
  }

  const inputTokens = getNumber(usage.prompt_tokens) ?? 0;
  const outputTokens = getNumber(usage.completion_tokens) ?? 0;
  const totalTokens = getNumber(usage.total_tokens) ?? inputTokens + outputTokens;
  const promptDetails = isRecord(usage.prompt_tokens_details) ? usage.prompt_tokens_details : undefined;

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    imageTokens: getNumber(promptDetails?.image_tokens),
    source: "api"
  };
}

export function mergeTokenUsage(usages: Array<OcrTokenUsage | undefined>): OcrTokenUsage | undefined {
  const definedUsages = usages.filter((usage): usage is OcrTokenUsage => Boolean(usage));
  if (definedUsages.length === 0) {
    return undefined;
  }

  return {
    inputTokens: sum(definedUsages.map((usage) => usage.inputTokens)),
    outputTokens: sum(definedUsages.map((usage) => usage.outputTokens)),
    totalTokens: sum(definedUsages.map((usage) => usage.totalTokens)),
    cachedTokens: sumOptional(definedUsages.map((usage) => usage.cachedTokens)),
    reasoningTokens: sumOptional(definedUsages.map((usage) => usage.reasoningTokens)),
    imageTokens: sumOptional(definedUsages.map((usage) => usage.imageTokens)),
    source: "api"
  };
}

function getModalityTokenCount(value: unknown, modality: string): number | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const matchedEntry = value.find(
    (entry) => isRecord(entry) && entry.modality === modality && typeof entry.tokenCount === "number"
  ) as { tokenCount: number } | undefined;

  return matchedEntry?.tokenCount;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function sumOptional(values: Array<number | undefined>): number | undefined {
  const definedValues = values.filter((value): value is number => typeof value === "number");
  return definedValues.length > 0 ? sum(definedValues) : undefined;
}

function getNumber(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
