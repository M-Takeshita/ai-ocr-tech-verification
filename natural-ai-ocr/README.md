# Natural AI OCR

PDF または画像をドラッグ&ドロップし、`OpenAI`、`Claude`、`Gemini` を切り替えて AI-OCR を実行する最小構成のアプリです。

## セットアップ

1. `.env.example` を `.env` にコピーします。
2. 利用するプロバイダーの API キーを設定します。
3. 必要ならモデル名を変更します。

```bash
cp .env.example .env
npm run dev
```

`http://127.0.0.1:3200` を開いて利用します。

## 環境変数

- `OPENAI_API_KEY`, `OPENAI_MODEL`
- `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`
- `GEMINI_API_KEY`, `GEMINI_MODEL`
- `OPENAI_MAX_OUTPUT_TOKENS`
- `ANTHROPIC_MAX_OUTPUT_TOKENS`
- `GEMINI_MAX_OUTPUT_TOKENS`
- `REQUEST_TIMEOUT_MS`
- `BODY_LIMIT_BYTES`
- `HOST`, `PORT`

## 仕様

- 対応ファイル: `PDF`, `PNG`, `JPG`, `JPEG`, `WEBP`, `GIF`
- UI でプロバイダーを選択
- 実際に使うモデル名は `.env` で切り替え
- 出力トークン数とタイムアウト時間も `.env` で調整可能
- OCR 結果はプレーンテキスト表示

## 注意

- PDF や画像の入力形式は各ベンダーの公式 API 仕様に合わせて送信しています。
- 選んだモデルが PDF / 画像入力に対応している必要があります。
- 大きいファイルは API 制限により失敗することがあります。
- 長文OCRでは、必要に応じて `.env` の `*_MAX_OUTPUT_TOKENS` と `REQUEST_TIMEOUT_MS` を増やしてください。
