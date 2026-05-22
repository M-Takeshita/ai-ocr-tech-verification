"use client";

import { useMemo, useState, useTransition } from "react";

import { api } from "@/lib/api";
import type { DesignCondition, Project, Provider, SimilarityResult } from "@/lib/types";
import { Button, Card, Input, SectionTitle, Select } from "@/components/ui";

const providers: Provider[] = ["gemini", "openai", "claude"];

type UploadedByProject = Record<string, { drawing?: string; specification?: string }>;

export function SimilarityWorkbench({ projects }: { projects: Project[] }) {
  const [provider, setProvider] = useState<Provider>("gemini");
  const [model, setModel] = useState("");
  const [uploaded, setUploaded] = useState<UploadedByProject>({});
  const [conditions, setConditions] = useState<DesignCondition[]>([]);
  const [results, setResults] = useState<SimilarityResult[]>([]);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  const completedProjects = useMemo(() => projects.filter((item) => item.project_type === "completed"), [projects]);
  const targetProject = useMemo(() => projects.find((item) => item.project_type === "target"), [projects]);

  async function handleUpload(projectId: string, documentType: string, file: File | null) {
    if (!file) return;
    const formData = new FormData();
    formData.append("project_id", projectId);
    formData.append("document_type", documentType);
    formData.append("file", file);
    await api.uploadDocument(formData);
    setUploaded((prev) => ({
      ...prev,
      [projectId]: {
        ...prev[projectId],
        [documentType === "drawing" ? "drawing" : "specification"]: file.name,
      },
    }));
    setMessage(`${file.name} をアップロードしました。`);
  }

  function extractConditions() {
    startTransition(() => {
      void (async () => {
        const extracted = await api.extractDesignConditions({
          project_ids: projects.map((project) => project.id),
          provider,
          model: model || undefined,
        });
        setConditions(extracted);
        setMessage("設計条件を抽出しました。");
      })();
    });
  }

  function runSimilarity() {
    if (!targetProject) return;
    startTransition(() => {
      void (async () => {
        const response = await api.runSimilarity({
          target_project_id: targetProject.id,
          candidate_project_ids: completedProjects.map((project) => project.id),
          provider,
          model: model || undefined,
        });
        setResults(response);
        setMessage("類似度計算を実行しました。");
      })();
    });
  }

  async function sendFeedback(resultId: string, rating: string) {
    await api.submitSimilarityFeedback(resultId, { rating });
    setMessage(`評価を登録しました: ${rating}`);
  }

  return (
    <div className="space-y-8">
      <SectionTitle eyebrow="Similarity" title="類似実績抽出" body="A/B/C を完了実績、D を新規設計対象として資料を登録し、設計条件抽出と類似ランキングを実行します。" />
      <Card className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((project) => (
            <div key={project.id} className="rounded-3xl border border-line bg-stone-50 p-5">
              <div className="mb-1 font-semibold">{project.name}</div>
              <div className="mb-4 text-xs uppercase tracking-[0.2em] text-slate-500">{project.project_type}</div>
              <div className="space-y-3">
                <label className="block text-sm">
                  <span className="mb-2 block">図面アップロード</span>
                  <Input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(event) => handleUpload(project.id, "drawing", event.target.files?.[0] ?? null)} />
                </label>
                <div className="text-xs text-slate-500">{uploaded[project.id]?.drawing ?? "未登録"}</div>
                <label className="block text-sm">
                  <span className="mb-2 block">仕様書アップロード</span>
                  <Input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(event) => handleUpload(project.id, "specification", event.target.files?.[0] ?? null)} />
                </label>
                <div className="text-xs text-slate-500">{uploaded[project.id]?.specification ?? "未登録"}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded-3xl border border-dashed border-line p-5">
          <div className="text-sm font-semibold">AIプロバイダー</div>
          <Select value={provider} onChange={(event) => setProvider(event.target.value as Provider)}>
            {providers.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <Input placeholder="モデル名を上書きする場合のみ入力" value={model} onChange={(event) => setModel(event.target.value)} />
          <Button className="w-full" disabled={pending || projects.length === 0} onClick={extractConditions}>
            設計条件を抽出
          </Button>
          <Button className="w-full" variant="secondary" disabled={pending || conditions.length === 0} onClick={runSimilarity}>
            類似度を計算
          </Button>
          <div className="text-xs text-slate-500">{message}</div>
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold">設計条件抽出結果</div>
          <div className="text-xs text-slate-500">AI抽出値 / 信頼度 / 根拠を一覧表示</div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-slate-500">
                <th className="px-3 py-2">案件</th>
                <th className="px-3 py-2">ゲート形式</th>
                <th className="px-3 py-2">幅</th>
                <th className="px-3 py-2">高さ</th>
                <th className="px-3 py-2">材質</th>
                <th className="px-3 py-2">開閉方式</th>
                <th className="px-3 py-2">信頼度</th>
              </tr>
            </thead>
            <tbody>
              {conditions.map((condition) => (
                <tr key={condition.id} className="border-b border-line/70">
                  <td className="px-3 py-3">{condition.gate_name}</td>
                  <td className="px-3 py-3">{condition.gate_type ?? "-"}</td>
                  <td className="px-3 py-3">{condition.width_mm ?? "-"}</td>
                  <td className="px-3 py-3">{condition.height_mm ?? "-"}</td>
                  <td className="px-3 py-3">{condition.door_material ?? "-"}</td>
                  <td className="px-3 py-3">{condition.operation_type ?? "-"}</td>
                  <td className="px-3 py-3">{condition.confidence ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="space-y-5">
        <div className="font-semibold">類似実績ランキング</div>
        <div className="grid gap-4">
          {results.map((result) => (
            <div key={result.id} className="rounded-3xl border border-line bg-stone-50 p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm text-slate-500">{result.rank}位</div>
                  <div className="text-xl font-semibold">候補案件 {result.candidate_project_id}</div>
                </div>
                <div className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white">
                  類似度 {Math.round(Number(result.score) * 100)}%
                </div>
              </div>
              <p className="mt-4 whitespace-pre-line text-sm leading-6 text-slate-700">{result.reason ?? "理由未生成"}</p>
              <div className="mt-4 flex gap-3">
                <Button variant="secondary">詳細を見る</Button>
                <Button onClick={() => sendFeedback(result.id, "good")}>妥当</Button>
                <Button variant="ghost" onClick={() => sendFeedback(result.id, "bad")}>違う</Button>
              </div>
            </div>
          ))}
          {results.length === 0 ? <div className="text-sm text-slate-500">まだ類似結果はありません。</div> : null}
        </div>
      </Card>
    </div>
  );
}
