import { FILE_TYPE_ERROR_MESSAGE } from "@/lib/constants";
import { SUPPORTED_FILE_TYPES } from "@/types/ocr";

export function validateFile(file: File | null): string | null {
  if (!file) {
    return "ファイルを選択してください。";
  }

  if (!SUPPORTED_FILE_TYPES.includes(file.type as (typeof SUPPORTED_FILE_TYPES)[number])) {
    return FILE_TYPE_ERROR_MESSAGE;
  }

  return null;
}

export function isPdfFile(file: File): boolean {
  return file.type === "application/pdf";
}
