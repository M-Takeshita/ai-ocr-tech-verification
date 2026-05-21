export type OcrModel = "openai" | "gemini" | "claude" | "qwen";

export type OcrMode = "single" | "batch";

export type StructuredRow = Record<string, string>;

export type OcrTable = {
  title?: string;
  markdown?: string;
  rows?: StructuredRow[];
};

export type OcrExtractedFields = Record<string, string | number | null | Array<unknown>>;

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

export const OCR_MODELS: Array<{ label: string; value: OcrModel }> = [
  { label: "OpenAI", value: "openai" },
  { label: "Gemini", value: "gemini" },
  { label: "Claude", value: "claude" },
  { label: "Qwen", value: "qwen" }
];

export const SUPPORTED_FILE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp"
] as const;
