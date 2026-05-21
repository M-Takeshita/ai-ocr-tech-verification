type LogLevel = "info" | "error";

type OcrLogEntry = {
  timestamp: string;
  scope: "ocr-api";
  provider: string;
  event: string;
  payload: unknown;
};

export function logOcrEvent(level: LogLevel, provider: string, event: string, payload: unknown) {
  writeLog(level, {
    timestamp: new Date().toISOString(),
    scope: "ocr-api",
    provider,
    event,
    payload
  });
}

export function logOcrRequest(provider: string, payload: unknown) {
  logOcrEvent("info", provider, "request", payload);
}

export function logOcrResponse(provider: string, payload: unknown) {
  logOcrEvent("info", provider, "response", payload);
}

export function logOcrError(provider: string, payload: unknown) {
  logOcrEvent("error", provider, "error", payload);
}

function writeLog(level: LogLevel, entry: OcrLogEntry) {
  const output = safeStringify(entry);

  if (level === "error") {
    console.error(output);
    return;
  }

  console.log(output);
}

function safeStringify(value: unknown): string {
  const seen = new WeakSet<object>();

  return JSON.stringify(
    value,
    (_key, currentValue: unknown) => {
      if (currentValue instanceof Error) {
        return {
          name: currentValue.name,
          message: currentValue.message,
          stack: currentValue.stack
        };
      }

      if (typeof currentValue === "bigint") {
        return currentValue.toString();
      }

      if (typeof currentValue === "object" && currentValue !== null) {
        if (seen.has(currentValue)) {
          return "[Circular]";
        }

        seen.add(currentValue);
      }

      return currentValue;
    }
  );
}
