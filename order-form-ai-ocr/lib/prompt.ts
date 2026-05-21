import type { OcrModel } from "@/types/ocr";
import { getProviderOutputMode } from "@/lib/ocr/control";

export function getPrompt(model: OcrModel): string {
  const modelPromptMap: Record<OcrModel, string | undefined> = {
    openai: process.env.OCR_PROMPT_OPENAI,
    gemini: process.env.OCR_PROMPT_GEMINI,
    gemini3: process.env.OCR_PROMPT_GEMINI3,
    claude: process.env.OCR_PROMPT_CLAUDE,
    qwen: process.env.OCR_PROMPT_QWEN
  };

  if (modelPromptMap[model]) {
    return modelPromptMap[model];
  }

  return buildOcrPrompt(model);
}

function buildOcrPrompt(model: OcrModel): string {
  const outputMode = getProviderOutputMode(model);

  if (model === "gemini3") {
    return buildGemini35FlashOcrPrompt(outputMode);
  }

  if (outputMode === "layout_only") {
    return [
      "この画像をOCRしてください。",
      "以下のJSON形式のみで返してください。",
      "Markdownコードブロックは付けないでください。",
      "説明文も付けないでください。",
      "{",
      '  "layout_text": "",',
      '  "unreadable_parts": [],',
      '  "confidence": 0',
      "}",
      "ルール:",
      "- layout_text には画像内に実際に書かれている文字だけを入れてください",
      "- document_type や date などのプロパティ名は入れないでください",
      "- 元画像の改行・配置・行順にできるだけ近づけてください",
      "- 表や明細がある場合はヘッダー行も必ず含めてください",
      "- 読めない文字は推測せず unreadable_parts に入れてください",
      "- confidence は 0 から 100 の整数で返してください",
      "- JSON以外を返さないでください"
    ].join("\n");
  }

  const commonLines = [
    "この画像をOCRしてください。",
    "以下のJSON形式のみで返してください。",
    "Markdownのコードブロックは付けないでください。",
    "説明文も付けないでください。",
    "{",
    '  "layout_text": "",',
    '  "structured_data": {},',
    '  "tables": [],',
    '  "unreadable_parts": [],',
    '  "notes": [],',
    '  "confidence": 0',
    "}",
    "重要:",
    "- layout_text には、画像内に実際に書かれている文字だけを入れてください",
    "- layout_text には document_type や date などのプロパティ名を入れないでください",
    "- layout_text は、元画像の配置・改行・行順にできるだけ近づけてください",
    "- 表や明細がある場合は、ヘッダー行も必ずOCR結果に含めてください",
    "- 表や明細がある場合は、列名、見出し、単位などのヘッダー情報を省略しないでください",
    "- 表や明細がある場合は、列の位置関係が分かるように空白を使って整形してください",
    "- structured_data には、抽出できた項目をJSONで入れてください",
    "- structured_data に表を含める場合も、ヘッダー名を欠落させないでください",
    "- tables に表を入れる場合は、ヘッダー行を markdown と rows の両方に含めてください",
    "- 読めない文字は推測せず、不明な箇所は unreadable_parts に入れてください",
    "- confidence は 0 から 100 の整数で返してください",
    "- JSON以外の文字列は出力しないでください"
  ];

  if (model === "qwen") {
    return [
      ...commonLines.slice(0, 6),
      '  "raw_text": "",',
      ...commonLines.slice(6),
      "- raw_text にも画像内で読み取れたすべての文字を必ず入れてください",
      "- 指定項目に該当しない文字も raw_text から削除しないでください",
      "- fields を返す場合は読めない項目を空文字ではなく null にしてください"
    ].join("\n");
  }

  return commonLines.join("\n");
}

function buildGemini35FlashOcrPrompt(outputMode: "layout_only" | "layout_with_structured"): string {
  void outputMode;
  return `OCR処理してください。すべて読み取ってください。文字については要約せず、読み取れたものをそのまま出力してください。`;
}
