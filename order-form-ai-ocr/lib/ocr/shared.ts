import { z } from "zod";
import type { OcrResult } from "@/types/ocr";

const ocrResultSchema = z.object({
  text: z.string(),
  layoutText: z.string().optional(),
  structuredData: z.unknown().optional(),
  confidence: z.number().int().min(0).max(100),
  notes: z.string().optional().default(""),
  tables: z
    .array(
      z.object({
        title: z.string().optional(),
        markdown: z.string().optional(),
        rows: z.array(z.record(z.string())).optional()
      })
    )
    .optional(),
  fields: z.record(z.union([z.string(), z.number(), z.null(), z.array(z.unknown())])).optional(),
  unreadableParts: z.array(z.string()).optional(),
  rawResponse: z.unknown().optional(),
  usage: z.unknown().optional(),
  tokenUsage: z
    .object({
      inputTokens: z.number(),
      outputTokens: z.number(),
      totalTokens: z.number(),
      cachedTokens: z.number().optional(),
      reasoningTokens: z.number().optional(),
      imageTokens: z.number().optional(),
      source: z.literal("api")
    })
    .optional(),
  warnings: z.array(z.string()).optional(),
  provider: z.enum(["openai", "gemini", "gemini3", "claude", "qwen"]).optional(),
  model: z.string().optional(),
  structured: z
    .object({
      rows: z.array(z.record(z.string()))
    })
    .nullable()
    .optional()
});

type UnknownRecord = Record<string, unknown>;

function extractJsonObject(raw: string): string {
  const start = raw.indexOf("{");

  if (start === -1) {
    throw new Error("OCRレスポンスのJSON解析に失敗しました。");
  }

  let depth = 0;
  let inString = false;
  let isEscaped = false;

  for (let index = start; index < raw.length; index += 1) {
    const char = raw[index];

    if (inString) {
      if (isEscaped) {
        isEscaped = false;
        continue;
      }

      if (char === "\\") {
        isEscaped = true;
        continue;
      }

      if (char === "\"") {
        inString = false;
      }

      continue;
    }

    if (char === "\"") {
      inString = true;
      continue;
    }

    if (char === "{") {
      depth += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;

      if (depth === 0) {
        return raw.slice(start, index + 1);
      }
    }
  }

  throw new Error("OCRレスポンスのJSON解析に失敗しました。");
}

export function parseOcrJson(raw: string): OcrResult {
  const cleaned = stripMarkdownCodeFence(raw);

  try {
    const json = JSON.parse(extractJsonObject(cleaned));
    return ocrResultSchema.parse(normalizeOcrJson(json));
  } catch {
    const rescuedLayoutText = extractLayoutLikeFieldText(cleaned);
    if (rescuedLayoutText) {
      return ocrResultSchema.parse({
        text: rescuedLayoutText,
        layoutText: rescuedLayoutText,
        structuredData: undefined,
        confidence: 0,
        notes: "Incomplete JSON-like response was converted from layout_text.",
        structured: null
      });
    }

    if (looksLikeStructuredKeyValueText(cleaned)) {
      const structuredData = parseYamlLikeTextToObject(cleaned);
      const layoutText = buildLayoutTextFromStructuredData(structuredData);

      return ocrResultSchema.parse({
        text: layoutText || cleaned,
        layoutText: layoutText || cleaned,
        structuredData,
        confidence: 0,
        notes: "Structured YAML-like response was converted to layout text.",
        structured: null
      });
    }

    return ocrResultSchema.parse({
      text: cleaned,
      layoutText: cleaned,
      structuredData: undefined,
      confidence: 0,
      notes: "",
      structured: null
    });
  }
}

export function buildImageParts(previewImages: string[]): Array<{ type: string; text?: string; image_url?: string }> {
  return previewImages.map((imageUrl, index) => ({
    type: "text",
    text: `Page ${index + 1}`
  })).flatMap((label, index) => [
    label,
    {
      type: "image_url",
      image_url: previewImages[index]
    }
  ]);
}

function normalizeOcrJson(input: unknown): OcrResult {
  const candidate = unwrapOcrCandidate(input);
  const layoutText =
    pickString(candidate, ["layout_text", "layoutText"]) || undefined;
  const structuredData = pickStructuredData(candidate);
  const builtLayoutText = structuredData ? buildLayoutTextFromStructuredData(structuredData) : "";
  const text = layoutText || builtLayoutText || pickBestText(candidate, input);
  const confidence = pickConfidence(candidate);
  const notes = pickString(candidate, ["notes", "note", "comment", "comments", "warning"]) || "";
  const structured = pickStructured(candidate);

  return {
    text,
    layoutText: layoutText || builtLayoutText || text,
    structuredData,
    confidence,
    notes,
    structured
  };
}

function unwrapOcrCandidate(input: unknown): UnknownRecord {
  if (!isRecord(input)) {
    throw new Error("OCRレスポンスのJSON形式が不正です。");
  }

  const nestedKeys = ["result", "data", "output", "response"];

  for (const key of nestedKeys) {
    const value = input[key];
    if (isRecord(value)) {
      return value;
    }
  }

  return input;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickString(record: UnknownRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) {
        return trimmed;
      }
    }
  }

  return undefined;
}

function pickBestText(record: UnknownRecord, originalInput: unknown): string {
  const directText = pickString(record, [
    "text",
    "content",
    "fullText",
    "full_text",
    "ocrText",
    "ocr_text",
    "transcript",
    "message",
    "body",
    "rawText",
    "raw_text",
    "plainText",
    "plain_text"
  ]);

  if (directText) {
    return directText;
  }

  const linesText = pickStringArray(record, [
    "lines",
    "texts",
    "paragraphs",
    "segments"
  ]);
  if (linesText) {
    return linesText;
  }

  const formattedRecordText = formatValueAsText(record, 0);
  if (formattedRecordText) {
    return formattedRecordText;
  }

  const structuredText = textFromStructured(record);
  if (structuredText) {
    return structuredText;
  }

  const recursiveText = findNestedText(record);
  if (recursiveText) {
    return recursiveText;
  }

  if (isRecord(originalInput) && originalInput !== record) {
    const rootFormattedText = formatValueAsText(originalInput, 0);
    if (rootFormattedText) {
      return rootFormattedText;
    }
  }

  return stringifyFallback(record);
}

function pickConfidence(record: UnknownRecord): number {
  const rawValue =
    record.confidence ??
    record.score ??
    record.selfConfidence ??
    record.self_confidence ??
    record.selfAssessedConfidence ??
    record.self_assessed_confidence;

  if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
    return normalizeConfidence(rawValue);
  }

  if (typeof rawValue === "string") {
    const parsed = Number(rawValue.replace("%", "").trim());
    if (Number.isFinite(parsed)) {
      return normalizeConfidence(parsed);
    }
  }

  return 0;
}

function pickStringArray(record: UnknownRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (!Array.isArray(value)) {
      continue;
    }

    const text = value
      .map((item) => {
        if (typeof item === "string") {
          return item.trim();
        }

        if (isRecord(item)) {
          return pickString(item, ["text", "content", "value"]) || "";
        }

        return "";
      })
      .filter(Boolean)
      .join("\n");

    if (text) {
      return text;
    }
  }

  return undefined;
}

function normalizeConfidence(value: number): number {
  if (value >= 0 && value <= 1) {
    return Math.round(value * 100);
  }

  return Math.max(0, Math.min(100, Math.round(value)));
}

function pickStructured(record: UnknownRecord): OcrResult["structured"] {
  const structured = record.structured ?? record.structured_data;
  if (structured === null) {
    return null;
  }

  if (isStructured(structured)) {
    return structured;
  }

  const rows = record.rows;
  if (Array.isArray(rows)) {
    return { rows: normalizeRows(rows) };
  }

  for (const value of Object.values(record)) {
    if (Array.isArray(value) && value.every(isRecord)) {
      const normalizedRows = normalizeRows(value);
      if (normalizedRows.length > 0) {
        return { rows: normalizedRows };
      }
    }
  }

  return null;
}

function pickStructuredData(record: UnknownRecord): unknown {
  if (record.structured_data !== undefined) {
    return record.structured_data;
  }

  if (record.fields !== undefined) {
    return {
      fields: record.fields,
      tables: record.tables ?? [],
      unreadable_parts: record.unreadable_parts ?? [],
      notes: record.notes ?? []
    };
  }

  const filteredEntries = Object.entries(record).filter(([key]) => {
    return ![
      "text",
      "layout_text",
      "layoutText",
      "raw_text",
      "rawText",
      "confidence",
      "notes",
      "structured",
      "tables",
      "unreadable_parts"
    ].includes(key);
  });

  return filteredEntries.length > 0 ? Object.fromEntries(filteredEntries) : undefined;
}

function stripMarkdownCodeFence(content: string): string {
  return content
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```yaml\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
}

function extractLayoutLikeFieldText(text: string): string | undefined {
  const keys = ["layout_text", "raw_text", "text"];

  for (const key of keys) {
    const extracted = extractQuotedFieldValue(text, key);
    if (extracted) {
      return decodeEscapedText(extracted);
    }
  }

  return undefined;
}

function extractQuotedFieldValue(text: string, key: string): string | undefined {
  const keyPattern = new RegExp(`["']${escapeRegExp(key)}["']\\s*:\\s*["']`, "i");
  const matched = keyPattern.exec(text);

  if (!matched || matched.index === undefined) {
    return undefined;
  }

  const startIndex = matched.index + matched[0].length;
  let value = "";
  let isEscaped = false;

  for (let index = startIndex; index < text.length; index += 1) {
    const char = text[index];

    if (isEscaped) {
      value += `\\${char}`;
      isEscaped = false;
      continue;
    }

    if (char === "\\") {
      isEscaped = true;
      continue;
    }

    if (char === "\"") {
      break;
    }

    value += char;
  }

  const trimmed = value.trim();
  return trimmed || undefined;
}

function decodeEscapedText(value: string): string {
  const normalized = value
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\"/g, "\"")
    .replace(/\\\\/g, "\\");

  return normalized.trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function looksLikeStructuredKeyValueText(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return false;
  }

  const keyValueLineCount = lines.filter((line) => {
    return /^[a-zA-Z0-9_]+:\s*/.test(line) || /^-\s+[a-zA-Z0-9_]+:\s*/.test(line);
  }).length;

  return keyValueLineCount >= Math.max(2, Math.ceil(lines.length * 0.3));
}

function parseYamlLikeTextToObject(text: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  const stack: Array<{ indent: number; container: unknown; key?: string; parent?: unknown }> = [
    { indent: -1, container: root }
  ];

  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    if (!rawLine.trim()) {
      continue;
    }

    const indent = rawLine.match(/^\s*/)![0].length;
    const trimmed = rawLine.trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }

    const current = stack[stack.length - 1];
    const keyValueMatch = trimmed.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    const arrayKeyValueMatch = trimmed.match(/^-\s+([a-zA-Z0-9_]+):\s*(.*)$/);

    if (keyValueMatch) {
      const [, key, rawValue] = keyValueMatch;
      const value = normalizeYamlScalar(rawValue);

      if (rawValue === "") {
        const nextContainer: Record<string, unknown> = {};
        assignToContainer(current.container, key, nextContainer);
        stack.push({ indent, container: nextContainer, key, parent: current.container });
      } else {
        assignToContainer(current.container, key, value);
      }

      continue;
    }

    if (arrayKeyValueMatch) {
      const [, key, rawValue] = arrayKeyValueMatch;
      const parentArray = ensureArrayContainer(current);
      const entry: Record<string, unknown> = {
        [key]: normalizeYamlScalar(rawValue)
      };
      parentArray.push(entry);
      stack.push({ indent, container: entry });
      continue;
    }

    if (trimmed.startsWith("- ")) {
      const parentArray = ensureArrayContainer(current);
      parentArray.push(normalizeYamlScalar(trimmed.slice(2)));
      continue;
    }

    appendMultilineValue(current.container, current.key, trimmed);
  }

  return root;
}

function assignToContainer(container: unknown, key: string, value: unknown) {
  if (Array.isArray(container)) {
    const last = container[container.length - 1];
    if (isRecord(last)) {
      last[key] = value;
      return;
    }
  }

  if (isRecord(container)) {
    container[key] = value;
  }
}

function ensureArrayContainer(state: { container: unknown; key?: string; parent?: unknown }): unknown[] {
  if (Array.isArray(state.container)) {
    return state.container;
  }

  if (
    state.parent &&
    state.key &&
    isRecord(state.parent) &&
    isRecord(state.container) &&
    Object.keys(state.container).length === 0
  ) {
    const existing = state.parent[state.key];
    if (Array.isArray(existing)) {
      state.container = existing;
      return existing;
    }

    const nextArray: unknown[] = [];
    state.parent[state.key] = nextArray;
    state.container = nextArray;
    return nextArray;
  }

  if (!state.key || !isRecord(state.container)) {
    return [];
  }

  const currentValue = state.container[state.key];
  if (Array.isArray(currentValue)) {
    return currentValue;
  }

  const nextArray: unknown[] = [];
  state.container[state.key] = nextArray;
  return nextArray;
}

function appendMultilineValue(container: unknown, key: string | undefined, value: string) {
  if (!key) {
    return;
  }

  if (isRecord(container)) {
    const currentValue = container[key];
    if (typeof currentValue === "string") {
      container[key] = `${currentValue}\n${value}`;
      return;
    }
  }

  if (Array.isArray(container)) {
    const last = container[container.length - 1];
    if (typeof last === "string") {
      container[container.length - 1] = `${last}\n${value}`;
      return;
    }

    if (isRecord(last) && typeof last[key] === "string") {
      last[key] = `${last[key]}\n${value}`;
    }
  }
}

function normalizeYamlScalar(value: string): unknown {
  const trimmed = value.trim();

  if (trimmed === "") {
    return "";
  }

  if (trimmed === "null") {
    return null;
  }

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }

  return trimmed;
}

function buildLayoutTextFromStructuredData(value: unknown): string {
  return layoutFromValue(value, 0)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function layoutFromValue(value: unknown, depth: number): string {
  if (depth > 6 || value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    const items = value
      .map((item) => layoutFromValue(item, depth + 1))
      .filter(Boolean);
    return items.join("\n");
  }

  if (!isRecord(value)) {
    return "";
  }

  const sections: string[] = [];
  const entries = Object.entries(value);

  if (entries.length > 0 && entries.every(([, entryValue]) => !isRecord(entryValue) && !Array.isArray(entryValue))) {
    const inline = entries
      .map(([, entryValue]) => layoutFromValue(entryValue, depth + 1))
      .filter(Boolean);
    return inline.join(" ");
  }

  for (const [, entryValue] of entries) {
    const rendered = layoutFromValue(entryValue, depth + 1);
    if (rendered) {
      sections.push(rendered);
    }
  }

  return sections.join("\n\n");
}

function textFromStructured(record: UnknownRecord): string | undefined {
  const structured = pickStructured(record);
  if (!structured?.rows.length) {
    return undefined;
  }

  return structured.rows
    .map((row) =>
      Object.entries(row)
        .map(([key, value]) => `${key}: ${value}`)
        .join(" | ")
    )
    .join("\n");
}

function findNestedText(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || undefined;
  }

  if (Array.isArray(value)) {
    const combined = value
      .map((item) => findNestedText(item) || "")
      .filter(Boolean)
      .join("\n");
    return combined || undefined;
  }

  if (!isRecord(value)) {
    return undefined;
  }

  const preferred = pickString(value, ["text", "content", "value", "label", "caption"]);
  if (preferred) {
    return preferred;
  }

  for (const nestedValue of Object.values(value)) {
    const nestedText = findNestedText(nestedValue);
    if (nestedText) {
      return nestedText;
    }
  }

  return undefined;
}

function isStructured(value: unknown): value is NonNullable<OcrResult["structured"]> {
  return isRecord(value) && Array.isArray(value.rows);
}

function normalizeRows(rows: unknown[]): Array<Record<string, string>> {
  return rows
    .filter(isRecord)
    .map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [key, stringifyCell(value)])
      )
    );
}

function stringifyCell(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value);
}

function stringifyFallback(record: UnknownRecord): string {
  const filteredEntries = Object.entries(record).filter(([key]) => {
    return !["confidence", "score", "notes", "note", "structured", "rows"].includes(key);
  });

  if (filteredEntries.length === 0) {
    return "";
  }

  return filteredEntries
    .map(([key, value]) => `${key}: ${stringifyCell(value)}`)
    .join("\n");
}

function formatValueAsText(value: unknown, depth: number): string {
  if (depth > 5) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (value === null || value === undefined) {
    return "";
  }

  if (Array.isArray(value)) {
    const formattedItems = value
      .map((item, index) => {
        const formattedItem = formatValueAsText(item, depth + 1);
        if (!formattedItem) {
          return "";
        }

        if (isRecord(item)) {
          return `- ${formattedItem}`;
        }

        if (formattedItem.includes("\n")) {
          return `- ${formattedItem}`;
        }

        return formattedItem;
      })
      .filter(Boolean);

    return formattedItems.join("\n");
  }

  if (!isRecord(value)) {
    return "";
  }

  const entries = Object.entries(value)
    .filter(([, entryValue]) => {
      if (entryValue === null || entryValue === undefined) {
        return false;
      }

      if (Array.isArray(entryValue)) {
        return entryValue.length > 0;
      }

      return true;
    })
    .map(([key, entryValue]) => {
      const formattedValue = formatValueAsText(entryValue, depth + 1);

      if (typeof entryValue === "string" && formattedValue === "") {
        return `${key}:`;
      }

      if (!formattedValue) {
        return "";
      }

      if (formattedValue.includes("\n")) {
        return `${key}:\n${indentMultiline(formattedValue)}`;
      }

      return `${key}: ${formattedValue}`;
    })
    .filter(Boolean);

  return entries.join("\n");
}

function indentMultiline(value: string): string {
  return value
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
}
