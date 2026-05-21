export type OcrModel = "openai" | "gemini" | "gemini3" | "claude" | "qwen";

export type OcrMode = "single" | "batch";

export type StructuredRow = Record<string, string>;

export type OcrTable = {
  title?: string;
  markdown?: string;
  rows?: StructuredRow[];
};

export type OcrExtractedFields = Record<string, string | number | null | Array<unknown>>;

export type OcrTokenUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  imageTokens?: number;
  source: "api";
};

export type OcrResult = {
  text: string;
  layoutText?: string;
  structuredData?: unknown;
  confidence: number;
  notes?: string;
  tables?: OcrTable[];
  fields?: OcrExtractedFields;
  unreadableParts?: string[];
  rawResponse?: unknown;
  usage?: unknown;
  tokenUsage?: OcrTokenUsage;
  warnings?: string[];
  provider?: OcrModel;
  model?: string;
  structured?: {
    rows: StructuredRow[];
  } | null;
};

export type OcrPreviewPage = {
  dataUrl: string;
  pageNumber: number;
};

export type OcrRequestPayload = {
  fileName: string;
  fileType: string;
  mode: OcrMode;
  model?: OcrModel;
  models?: OcrModel[];
  sourceFileDataUrl?: string;
  selectedPageNumbers?: number[];
  totalPageCount?: number;
  previewPages: OcrPreviewPage[];
};

export type SingleOcrApiResponse = {
  success: boolean;
  mode: "single";
  model?: OcrModel;
  result?: OcrResult;
  previewImages?: string[];
  error?: string;
};

export type BatchOcrModelResult = {
  model: OcrModel;
  success: boolean;
  result?: OcrResult;
  error?: string;
};

export type BatchOcrApiResponse = {
  success: boolean;
  mode: "batch";
  results?: BatchOcrModelResult[];
  previewImages?: string[];
  error?: string;
};

export type OcrApiResponse = SingleOcrApiResponse | BatchOcrApiResponse;

export const OCR_PROVIDER_LABELS: Record<OcrModel, string> = {
  openai: "OpenAI",
  gemini: "Gemini",
  gemini3: "Gemini 3",
  claude: "Claude",
  qwen: "Qwen"
};

export const OCR_MODELS: Array<{ label: string; value: OcrModel }> = Object.entries(
  OCR_PROVIDER_LABELS
).map(([value, label]) => ({
  label,
  value: value as OcrModel
}));

export const SUPPORTED_FILE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp"
] as const;
