# AI-OCR検証システム

注文伝票向けの AI-OCR 比較検証アプリです。Next.js App Router で構成し、単体比較と一括比較を同じ `/api/ocr` エンドポイントで扱います。

## セットアップ

```bash
cp .env.example .env
npm install
npm run dev
```

## 主な機能

- PDF / PNG / JPG / JPEG / WebP のアップロード
- 個別比較モード
- 一括比較モード
- PDF のページ展開とプレビュー
- OpenAI / Gemini / Gemini 3 / Claude / Qwen の切り替え
- モデル別プロンプトの `.env` 管理
- 一括比較時の `Promise.allSettled` による部分失敗許容

## 補足

- PDF はクライアント側でページ画像へ展開して API に渡します。
- `QWEN_BASE_URL` は OpenAI 互換 API のエンドポイントを想定しています。
- `OCR_LOG_API_REQUEST=false` で APIRequest ログを抑止できます。
- `OCR_LOG_API_RESPONSE=true` の間は API Response / Error ログをサーバーログへ JSON 形式で出力します。
