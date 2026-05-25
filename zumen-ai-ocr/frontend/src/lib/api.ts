import type {
  CalculationCheckResult,
  CalculationComment,
  DesignCondition,
  Project,
  SimilarityResult,
} from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return (await response.json()) as T;
}

export const api = {
  baseUrl: API_BASE,
  listProjects: () => request<Project[]>("/projects"),
  createProject: (payload: { name: string; project_type: string; description?: string }) =>
    request<Project>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadDocument: async (formData: FormData) => {
    const response = await fetch(`${API_BASE}/documents/upload`, {
      method: "POST",
      body: formData,
    });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return response.json();
  },
  extractDesignConditions: (payload: { project_ids: string[]; provider: string; model?: string }) =>
    request<DesignCondition[]>("/ai/extract-design-conditions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runSimilarity: (payload: { target_project_id: string; candidate_project_ids: string[]; provider: string; model?: string }) =>
    request<SimilarityResult[]>("/similarity/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitSimilarityFeedback: (resultId: string, payload: { rating: string; comment?: string }) =>
    request(`/similarity/results/${resultId}/feedback`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  extractComments: (payload: { checked_document_id: string; revised_document_id?: string; provider: string; model?: string }) =>
    request<CalculationComment[]>("/ai/extract-handwritten-comments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  checkReflection: (payload: { checked_document_id: string; revised_document_id: string; provider: string; model?: string }) =>
    request<CalculationCheckResult[]>("/ai/check-comment-reflection", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getDocumentOcrTextUrl: (documentId: string) => `${API_BASE}/documents/${documentId}/ocr-text`,
};
