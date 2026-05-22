# Gate PoC Console

類似実績抽出と計算書指摘反映チェックの簡易検証システムです。

## 構成

- `backend/`: FastAPI, SQLAlchemy, Alembic, PostgreSQL 向け API
- `frontend/`: Next.js, React, TypeScript, Tailwind CSS の UI

## Docker 起動

```bash
cp .env.docker.example .env
docker compose up --build
```

起動先:

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- PostgreSQL: `localhost:5432`

Docker 構成ではバックエンド起動時に自動で `alembic upgrade head` を実行します。

## バックエンド起動

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload
```

## フロントエンド起動

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

## 実装済みの中心範囲

- 案件 CRUD
- 文書アップロードと PDF ページ画像化
- AI プロバイダー抽象化
- AI 実行ログ保存
- 設計条件抽出 API
- 類似度計算 API
- 手書き指摘抽出 API
- 指摘反映チェック API
- トップ、AI 設定、類似実績抽出、計算書チェック、比較画面

## 注意

- AI クライアントは PoC 向けの共通抽象層を用意しており、現在はヒューリスティック実装で JSON を返します。
- 実際の Gemini / OpenAI / Claude API 呼び出しは、各クライアント差し替えで拡張できます。
- ローカルの `backend/.env` で `localhost` を使う設定と、Docker 内の `db` ホスト名を使う設定は分けています。Docker 利用時はルートの `.env` を使ってください。
