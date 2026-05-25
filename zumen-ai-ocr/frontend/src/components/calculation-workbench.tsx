"use client";

import { useState, useTransition } from "react";

import { api } from "@/lib/api";
import type { CalculationCheckResult, CalculationComment, Project, Provider } from "@/lib/types";
import { Button, Card, Input, SectionTitle, Select } from "@/components/ui";

const providers: Provider[] = ["gemini", "openai", "claude"];

export function CalculationWorkbench({ projects }: { projects: Project[] }) {
  const [commentProvider, setCommentProvider] = useState<Provider>("gemini");
  const [reflectionProvider, setReflectionProvider] = useState<Provider>("openai");
  const [checkedDocumentId, setCheckedDocumentId] = useState("");
  const [revisedDocumentId, setRevisedDocumentId] = useState("");
  const [comments, setComments] = useState<CalculationComment[]>([]);
  const [results, setResults] = useState<CalculationCheckResult[]>([]);
  const [pending, startTransition] = useTransition();
  const calculationProjects = projects.filter((item) => item.project_type === "calculation");

  async function createCalculationProjectIfNeeded() {
    if (calculationProjects.length > 0) return;
    await api.createProject({ name: "計算書チェック案件", project_type: "calculation" });
    window.location.reload();
  }

  async function uploadCalculation(documentType: "checked_calc" | "revised_calc", file: File | null) {
    if (!file) return;
    let projectId = calculationProjects[0]?.id;
    if (!projectId) {
      await createCalculationProjectIfNeeded();
      return;
    }
    const formData = new FormData();
    formData.append("project_id", projectId);
    formData.append("document_type", documentType);
    formData.append("file", file);
    const document = await api.uploadDocument(formData);
    if (documentType === "checked_calc") setCheckedDocumentId(document.id);
    if (documentType === "revised_calc") setRevisedDocumentId(document.id);
  }

  function extractComments() {
    if (!checkedDocumentId) return;
    startTransition(() => {
      void (async () => {
        setComments(
          await api.extractComments({
            checked_document_id: checkedDocumentId,
            revised_document_id: revisedDocumentId || undefined,
            provider: commentProvider,
          }),
        );
      })();
    });
  }

  function checkReflection() {
    if (!checkedDocumentId || !revisedDocumentId) return;
    startTransition(() => {
      void (async () => {
        setResults(
          await api.checkReflection({
            checked_document_id: checkedDocumentId,
            revised_document_id: revisedDocumentId,
            provider: reflectionProvider,
          }),
        );
      })();
    });
  }

  return (
    <div className="space-y-8">
      <SectionTitle eyebrow="Calculation" title="計算書指摘反映チェック" body="チェック後計算書と修正後計算書を登録し、手書き指摘候補の抽出と反映判定を行います。" />
      <Card className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="font-semibold">計算書アップロード</div>
          <label className="block text-sm">
            <span className="mb-2 block">チェック後計算書</span>
            <Input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(event) => uploadCalculation("checked_calc", event.target.files?.[0] ?? null)} />
          </label>
          <div className="text-xs text-slate-500">
            {checkedDocumentId ? (
              <a className="text-accent underline" href={api.getDocumentOcrTextUrl(checkedDocumentId)} target="_blank" rel="noreferrer">
                {checkedDocumentId}
              </a>
            ) : (
              "未登録"
            )}
          </div>
          <label className="block text-sm">
            <span className="mb-2 block">修正後計算書</span>
            <Input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(event) => uploadCalculation("revised_calc", event.target.files?.[0] ?? null)} />
          </label>
          <div className="text-xs text-slate-500">
            {revisedDocumentId ? (
              <a className="text-accent underline" href={api.getDocumentOcrTextUrl(revisedDocumentId)} target="_blank" rel="noreferrer">
                {revisedDocumentId}
              </a>
            ) : (
              "未登録"
            )}
          </div>
        </div>
        <div className="space-y-4">
          <div className="font-semibold">AI選択</div>
          <div>
            <div className="mb-2 text-sm">OCR読取AI</div>
            <Select value={commentProvider} onChange={(event) => setCommentProvider(event.target.value as Provider)}>
              {providers.map((item) => <option key={item}>{item}</option>)}
            </Select>
          </div>
          <div>
            <div className="mb-2 text-sm">反映判定AI</div>
            <Select value={reflectionProvider} onChange={(event) => setReflectionProvider(event.target.value as Provider)}>
              {providers.map((item) => <option key={item}>{item}</option>)}
            </Select>
          </div>
          <div className="flex gap-3">
            <Button onClick={extractComments} disabled={pending || !checkedDocumentId}>指摘抽出</Button>
            <Button variant="secondary" onClick={checkReflection} disabled={pending || !checkedDocumentId || !revisedDocumentId}>
              反映判定
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="mb-4 font-semibold">OCR差分候補一覧</div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-slate-500">
                <th className="px-3 py-2">No</th>
                <th className="px-3 py-2">ページ</th>
                <th className="px-3 py-2">指摘内容</th>
                <th className="px-3 py-2">指摘対象</th>
                <th className="px-3 py-2">種別</th>
                <th className="px-3 py-2">信頼度</th>
              </tr>
            </thead>
            <tbody>
              {comments.map((comment, index) => (
                <tr key={comment.id} className="border-b border-line/70">
                  <td className="px-3 py-3">{index + 1}</td>
                  <td className="px-3 py-3">{comment.page_number}</td>
                  <td className="px-3 py-3">{comment.handwritten_text}</td>
                  <td className="px-3 py-3">{comment.target_text ?? "-"}</td>
                  <td className="px-3 py-3">{comment.instruction_type ?? "-"}</td>
                  <td className="px-3 py-3">{comment.confidence ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div className="mb-4 font-semibold">反映チェック結果</div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-slate-500">
                <th className="px-3 py-2">No</th>
                <th className="px-3 py-2">修正後確認結果</th>
                <th className="px-3 py-2">判定</th>
                <th className="px-3 py-2">信頼度</th>
                <th className="px-3 py-2">理由</th>
              </tr>
            </thead>
            <tbody>
              {results.map((result, index) => (
                <tr key={result.id} className="border-b border-line/70">
                  <td className="px-3 py-3">{index + 1}</td>
                  <td className="px-3 py-3">{result.matched_text ?? "-"}</td>
                  <td className="px-3 py-3">{result.status}</td>
                  <td className="px-3 py-3">{result.confidence ?? "-"}</td>
                  <td className="px-3 py-3">{result.reason ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
