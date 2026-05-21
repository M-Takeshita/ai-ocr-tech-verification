import OpenAI from "openai";
import { createProviderError } from "@/lib/ocr/control";
import { logOcrError, logOcrRequest, logOcrResponse } from "@/lib/ocr/log";
import { normalizeQwenTokenUsage } from "@/lib/ocr/usage";
import type { OcrExtractedFields, OcrResult, OcrTable, StructuredRow } from "@/types/ocr";

export async function runQwenOcr(params: {
  previewImages: string[];
  prompt: string;
  maxTokens: number;
}): Promise<OcrResult> {
  const apiKey = process.env.QWEN_API_KEY;
  if (!apiKey) {
    throw new Error("APIキーが設定されていません。");
  }

  const client = new OpenAI({
    apiKey,
    baseURL: process.env.QWEN_BASE_URL || "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
  });

  const model = process.env.QWEN_MODEL || "qwen-vl-max";
  const requestPayload: Parameters<typeof client.chat.completions.create>[0] = {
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
          ...params.previewImages.map((imageUrl) => ({
            type: "image_url" as const,
            image_url: {
              url: imageUrl
            }
          }))
        ]
      }
    ]
  };

  logOcrRequest("qwen", requestPayload);

  try {
    const response = await client.chat.completions.create(
      requestPayload
    ) as OpenAI.Chat.Completions.ChatCompletion;
    logOcrResponse("qwen", response);
    const text = response.choices[0]?.message?.content || "";
    const normalized = normalizeQwenResponse({
      model,
      content: text,
      rawResponse: response,
      usage: response.usage
    });

    logOcrResponse("qwen", {
      event: "normalized_response",
      model,
      hasRawText: Boolean(normalized.text),
      rawTextLength: normalized.text.length,
      fieldKeys: Object.keys(normalized.fields || {}),
      tableCount: normalized.tables?.length || 0,
      usage: response.usage
    });

    return normalized;
  } catch (error) {
    logOcrError("qwen", error);
    throw createProviderError({
      message: buildQwenErrorMessage(error),
      status: (error as { status?: number } | undefined)?.status,
      headers: (error as { headers?: Headers | Record<string, string> } | undefined)?.headers,
      cause: error
    });
  }
}

function buildQwenErrorMessage(error: unknown): string {
  const defaultMessage = "Qwen OCR処理に失敗しました。";

  if (!(error instanceof Error)) {
    return defaultMessage;
  }

  const message = error.message || defaultMessage;

  if (message.includes("Incorrect API key provided")) {
    return [
      "Qwen OCR処理に失敗しました。",
      "Model Studio の API キー自体が無効とは限らず、次のどれかの可能性があります。",
      "1. API キーのリージョンと QWEN_BASE_URL が不一致です。",
      "2. Model Studio のサービス有効化が未完了です。",
      "3. キーを作成した workspace と利用先モデルの権限が一致していません。",
      "4. 削除済みまたは失効した API キーです。",
      `詳細: ${message}`
    ].join(" ");
  }

  return message;
}

function normalizeQwenResponse(params: {
  model: string;
  content: string;
  rawResponse: unknown;
  usage: unknown;
}): OcrResult {
  const stripped = stripMarkdownCodeFence(params.content);

  try {
    const parsed = JSON.parse(stripped) as Record<string, unknown>;
    const fields = normalizeFields(parsed.fields, parsed);
    const tables = normalizeTables(parsed.tables);
    const rawText = pickRawText(parsed, fields, tables);
    const unreadableParts = normalizeStringArray(parsed.unreadable_parts);
    const notes = normalizeNotes(parsed.notes);
    const warnings = buildWarnings(rawText, fields, params.usage);

    return {
      provider: "qwen",
      model: params.model,
      text: rawText,
      layoutText:
        typeof parsed.layout_text === "string" && parsed.layout_text.trim()
          ? parsed.layout_text.trim()
          : rawText,
      structuredData: parsed.structured_data ?? parsed.fields ?? parsed,
      confidence: 0,
      notes: notes.join("\n"),
      tables,
      fields,
      unreadableParts,
      warnings,
      rawResponse: params.rawResponse,
      usage: params.usage,
      tokenUsage: normalizeQwenTokenUsage(params.usage),
      structured: tables.find((table) => table.rows?.length)?.rows
        ? {
            rows: tables.find((table) => table.rows?.length)?.rows || []
          }
        : null
    };
  } catch {
    return {
      provider: "qwen",
      model: params.model,
      text: stripped,
      layoutText: stripped,
      structuredData: undefined,
      confidence: 0,
      notes: "Qwen response could not be parsed as JSON. Displaying raw content.",
      tables: [],
      fields: {},
      unreadableParts: [],
      warnings: buildWarnings(stripped, {}, params.usage),
      rawResponse: params.rawResponse,
      usage: params.usage,
      tokenUsage: normalizeQwenTokenUsage(params.usage),
      structured: null
    };
  }
}

function stripMarkdownCodeFence(content: string): string {
  return content
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
}

function normalizeFields(
  fieldsValue: unknown,
  rootValue: Record<string, unknown>
): OcrExtractedFields {
  const source = isRecord(fieldsValue)
    ? fieldsValue
    : Object.fromEntries(
        Object.entries(rootValue).filter(([key]) =>
          !["raw_text", "tables", "unreadable_parts", "notes"].includes(key)
        )
      );

  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, normalizeFieldValue(value)])
  );
}

function normalizeFieldValue(value: unknown): string | number | null | Array<unknown> {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }

  if (typeof value === "number") {
    return value;
  }

  if (Array.isArray(value)) {
    return value;
  }

  return JSON.stringify(value);
}

function normalizeTables(value: unknown): OcrTable[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(isRecord)
    .map((table) => ({
      title: typeof table.title === "string" ? table.title : undefined,
      markdown: typeof table.markdown === "string" ? table.markdown : undefined,
      rows: normalizeRows(table.rows)
    }));
}

function normalizeRows(value: unknown): StructuredRow[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(isRecord)
    .map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, cellValue]) => [key, stringifyValue(cellValue)])
      )
    );
}

function pickRawText(
  parsed: Record<string, unknown>,
  fields: OcrExtractedFields,
  tables: OcrTable[]
): string {
  if (typeof parsed.raw_text === "string" && parsed.raw_text.trim()) {
    return parsed.raw_text.trim();
  }

  const fieldLines = Object.entries(fields).map(([key, value]) => {
    if (Array.isArray(value)) {
      return `${key}: ${value.length > 0 ? JSON.stringify(value) : "未取得"}`;
    }

    return `${key}: ${value ?? "未取得"}`;
  });

  const tableLines = tables.flatMap((table) => {
    if (table.markdown?.trim()) {
      return [table.title ? `${table.title}` : "table", table.markdown.trim()];
    }

    if (table.rows?.length) {
      return table.rows.map((row) =>
        Object.entries(row)
          .map(([key, value]) => `${key}: ${value}`)
          .join(" | ")
      );
    }

    return [];
  });

  return [...fieldLines, ...tableLines].join("\n").trim();
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeNotes(value: unknown): string[] {
  if (Array.isArray(value)) {
    return normalizeStringArray(value);
  }

  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }

  return [];
}

function buildWarnings(rawText: string, fields: OcrExtractedFields, usage: unknown): string[] {
  const warnings: string[] = [];
  const imageTokens = getImageTokens(usage);
  const hasNoText = rawText.trim() === "" && Object.values(fields).every(isEmptyFieldValue);

  if (imageTokens > 0 && hasNoText) {
    warnings.push(
      "画像はQwenに送信されていますが、OCR結果が空でした。プロンプト、画像解像度、モデル、入力形式を確認してください。"
    );
  }

  return warnings;
}

function getImageTokens(usage: unknown): number {
  if (!isRecord(usage)) {
    return 0;
  }

  const details = usage.prompt_tokens_details;
  if (!isRecord(details)) {
    return 0;
  }

  return typeof details.image_tokens === "number" ? details.image_tokens : 0;
}

function isEmptyFieldValue(value: string | number | null | Array<unknown>): boolean {
  if (value === null) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.length === 0;
  }

  if (typeof value === "string") {
    return value.trim() === "";
  }

  return false;
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
