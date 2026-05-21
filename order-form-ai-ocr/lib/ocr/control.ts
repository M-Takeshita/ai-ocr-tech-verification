import { logOcrError, logOcrEvent } from "@/lib/ocr/log";
import type { OcrModel } from "@/types/ocr";

type RetryOptions = {
  provider: OcrModel;
  maxRetries: number;
  baseDelayMs: number;
};

type LimitTask<T> = () => Promise<T>;

type OutputMode = "layout_only" | "layout_with_structured";

type ErrorType = "rate_limit" | "timeout" | "auth" | "model_not_found" | "unknown";

type MutableError = Error & {
  status?: number;
  headers?: Headers | Record<string, string>;
  response?: {
    status?: number;
    headers?: Headers | Record<string, string>;
  };
  cause?: unknown;
};

const globalLimit = createLimiter(getPositiveNumber(process.env.OCR_GLOBAL_CONCURRENCY, 3));

const providerLimits: Record<OcrModel, ReturnType<typeof createLimiter>> = {
  openai: createLimiter(getPositiveNumber(process.env.OPENAI_CONCURRENCY, 2)),
  gemini: createLimiter(getPositiveNumber(process.env.GEMINI_CONCURRENCY, 2)),
  gemini3: createLimiter(getPositiveNumber(process.env.GEMINI3_CONCURRENCY, 1)),
  claude: createLimiter(getPositiveNumber(process.env.CLAUDE_CONCURRENCY, 1)),
  qwen: createLimiter(getPositiveNumber(process.env.QWEN_CONCURRENCY, 1))
};

export async function runWithProviderControl<T>(params: {
  provider: OcrModel;
  model: string;
  execute: () => Promise<T>;
}): Promise<T> {
  const { provider, model, execute } = params;

  logOcrEvent("info", provider, "request_start", {
    model,
    concurrency: getProviderConcurrency(provider),
    maxTokens: getProviderMaxTokens(provider),
    outputMode: getProviderOutputMode(provider)
  });

  try {
    const result = await globalLimit(() =>
      providerLimits[provider](() =>
        withTimeout(
          withProviderRetry(execute, getProviderRetryOptions(provider)),
          getPositiveNumber(process.env.OCR_PROVIDER_TIMEOUT_MS, 120000)
        )
      )
    );
    logOcrEvent("info", provider, "request_success", { model });
    return result;
  } catch (error) {
    logOcrError(provider, {
      event: "request_error",
      model,
      errorType: classifyProviderError(error),
      message: String(getErrorMessage(error))
    });
    throw error;
  }
}

export function getProviderMaxTokens(provider: OcrModel): number {
  switch (provider) {
    case "claude":
      return getPositiveNumber(process.env.CLAUDE_MAX_TOKENS, 1200);
    case "openai":
      return getPositiveNumber(process.env.OPENAI_MAX_OUTPUT_TOKENS, 1500);
    case "gemini3":
      return getPositiveNumber(process.env.GEMINI3_MAX_OUTPUT_TOKENS, 1200);
    case "gemini":
      return getPositiveNumber(process.env.GEMINI_MAX_OUTPUT_TOKENS, 1500);
    case "qwen":
      return getPositiveNumber(process.env.QWEN_MAX_TOKENS, 1500);
  }
}

export function getProviderOutputMode(provider: OcrModel): OutputMode {
  switch (provider) {
    case "claude":
      return normalizeOutputMode(process.env.CLAUDE_OUTPUT_MODE);
    case "openai":
      return normalizeOutputMode(process.env.OPENAI_OUTPUT_MODE);
    case "gemini3":
      return normalizeOutputMode(process.env.GEMINI3_OUTPUT_MODE);
    case "gemini":
      return normalizeOutputMode(process.env.GEMINI_OUTPUT_MODE);
    case "qwen":
      return normalizeOutputMode(process.env.QWEN_OUTPUT_MODE);
  }
}

export function getProviderConcurrency(provider: OcrModel): number {
  switch (provider) {
    case "claude":
      return getPositiveNumber(process.env.CLAUDE_CONCURRENCY, 1);
    case "openai":
      return getPositiveNumber(process.env.OPENAI_CONCURRENCY, 2);
    case "gemini3":
      return getPositiveNumber(process.env.GEMINI3_CONCURRENCY, 1);
    case "gemini":
      return getPositiveNumber(process.env.GEMINI_CONCURRENCY, 2);
    case "qwen":
      return getPositiveNumber(process.env.QWEN_CONCURRENCY, 1);
  }
}

export function classifyProviderError(error: unknown): ErrorType {
  const message = String(getErrorMessage(error)).toLowerCase();
  const status = getErrorStatus(error);

  if (
    status === 429 ||
    message.includes("rate_limit") ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("resource_exhausted") ||
    message.includes("quota") ||
    message.includes("throttle")
  ) {
    return "rate_limit";
  }

  if (status === 401 || status === 403 || message.includes("api key")) {
    return "auth";
  }

  if (status === 404 || (message.includes("model") && message.includes("not"))) {
    return "model_not_found";
  }

  if (message.includes("timeout")) {
    return "timeout";
  }

  return "unknown";
}

export function isRetryableProviderError(error: unknown): boolean {
  const errorType = classifyProviderError(error);
  return errorType === "rate_limit" || errorType === "timeout";
}

export function getRetryAfterMs(error: unknown): number | null {
  const mutableError = error as MutableError | undefined;
  const headers =
    mutableError?.headers ??
    mutableError?.response?.headers ??
    (mutableError?.cause as MutableError | undefined)?.headers ??
    (mutableError?.cause as MutableError | undefined)?.response?.headers;

  const retryAfter =
    getHeaderValue(headers, "retry-after");

  if (!retryAfter) {
    return null;
  }

  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds)) {
    return seconds * 1000;
  }

  const date = Date.parse(retryAfter);
  if (!Number.isNaN(date)) {
    return Math.max(0, date - Date.now());
  }

  return null;
}

export function createProviderError(params: {
  message: string;
  status?: number;
  headers?: Headers | Record<string, string>;
  payload?: unknown;
  cause?: unknown;
}): Error {
  const error = new Error(params.message, params.cause ? { cause: params.cause } : undefined) as MutableError & {
    payload?: unknown;
  };

  error.status = params.status;
  error.headers = params.headers;
  error.payload = params.payload;
  return error;
}

async function withProviderRetry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      const retryable = isRetryableProviderError(error);
      if (!retryable || attempt === options.maxRetries) {
        throw error;
      }

      const retryAfterMs = getRetryAfterMs(error);
      const delayMs = retryAfterMs ?? options.baseDelayMs * Math.pow(2, attempt);

      logOcrEvent("info", options.provider, "request_retry", {
        attempt: attempt + 1,
        maxRetries: options.maxRetries,
        delayMs,
        errorType: classifyProviderError(error),
        message: String(getErrorMessage(error))
      });

      await sleep(delayMs);
    }
  }

  throw lastError;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutId: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(createProviderError({ message: `OCR provider timeout after ${timeoutMs}ms` }));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

function getProviderRetryOptions(provider: OcrModel): RetryOptions {
  switch (provider) {
    case "claude":
      return {
        provider,
        maxRetries: getNonNegativeNumber(process.env.CLAUDE_RETRY_MAX, 3),
        baseDelayMs: getPositiveNumber(process.env.CLAUDE_RETRY_BASE_DELAY_MS, 20000)
      };
    case "openai":
      return {
        provider,
        maxRetries: getNonNegativeNumber(process.env.OPENAI_RETRY_MAX, 3),
        baseDelayMs: getPositiveNumber(process.env.OPENAI_RETRY_BASE_DELAY_MS, 10000)
      };
    case "gemini3":
      return {
        provider,
        maxRetries: getNonNegativeNumber(process.env.GEMINI3_RETRY_MAX, 5),
        baseDelayMs: getPositiveNumber(process.env.GEMINI3_RETRY_BASE_DELAY_MS, 30000)
      };
    case "gemini":
      return {
        provider,
        maxRetries: getNonNegativeNumber(process.env.GEMINI_RETRY_MAX, 3),
        baseDelayMs: getPositiveNumber(process.env.GEMINI_RETRY_BASE_DELAY_MS, 10000)
      };
    case "qwen":
      return {
        provider,
        maxRetries: getNonNegativeNumber(process.env.QWEN_RETRY_MAX, 3),
        baseDelayMs: getPositiveNumber(process.env.QWEN_RETRY_BASE_DELAY_MS, 15000)
      };
  }
}

function createLimiter(concurrency: number) {
  let activeCount = 0;
  const queue: Array<() => void> = [];

  const next = () => {
    activeCount -= 1;
    const job = queue.shift();
    if (job) {
      job();
    }
  };

  return async function limit<T>(task: LimitTask<T>): Promise<T> {
    if (activeCount >= concurrency) {
      await new Promise<void>((resolve) => {
        queue.push(resolve);
      });
    }

    activeCount += 1;

    try {
      return await task();
    } finally {
      next();
    }
  };
}

function getHeaderValue(headers: Headers | Record<string, string> | undefined, key: string): string | undefined {
  if (!headers) {
    return undefined;
  }

  if (headers instanceof Headers) {
    return headers.get(key) || undefined;
  }

  const normalizedKey = key.toLowerCase();
  const entry = Object.entries(headers).find(([headerKey]) => headerKey.toLowerCase() === normalizedKey);
  return entry?.[1];
}

function getErrorStatus(error: unknown): number | undefined {
  const mutableError = error as MutableError | undefined;
  return (
    mutableError?.status ??
    mutableError?.response?.status ??
    (mutableError?.cause as MutableError | undefined)?.status ??
    (mutableError?.cause as MutableError | undefined)?.response?.status
  );
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error ?? "");
}

function normalizeOutputMode(value: string | undefined): OutputMode {
  return value === "layout_with_structured" ? "layout_with_structured" : "layout_only";
}

function getPositiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getNonNegativeNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
