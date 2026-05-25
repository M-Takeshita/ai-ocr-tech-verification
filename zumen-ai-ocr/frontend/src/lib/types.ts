export type Provider = "gemini" | "openai" | "claude";

export type Project = {
  id: string;
  name: string;
  project_type: string;
  description?: string | null;
};

export type DesignCondition = {
  id: string;
  project_id: string;
  gate_name: string;
  gate_type?: string | null;
  width_mm?: string | null;
  height_mm?: string | null;
  span_mm?: string | null;
  quantity?: string | null;
  door_material?: string | null;
  frame_material?: string | null;
  operation_type?: string | null;
  opening_device?: string | null;
  design_water_level_m?: string | null;
  load_condition?: string | null;
  installation_type?: string | null;
  paint_spec?: string | null;
  special_notes?: Record<string, unknown> | null;
  evidence_json?: Record<string, unknown> | null;
  confidence?: string | null;
};

export type SimilarityResult = {
  id: string;
  target_project_id: string;
  candidate_project_id: string;
  candidate_project_name?: string | null;
  score: string;
  rank: number;
  score_breakdown?: Record<string, number> | null;
  reason?: string | null;
  differences?: Record<string, unknown> | null;
  recommendation?: string | null;
  approved_drawing_document_id?: string | null;
  approved_drawing_file_name?: string | null;
};

export type CalculationComment = {
  id: string;
  page_number: number;
  handwritten_text: string;
  target_text?: string | null;
  target_type?: string | null;
  instruction_type?: string | null;
  confidence?: string | null;
};

export type CalculationCheckResult = {
  id: string;
  comment_id: string;
  matched_text?: string | null;
  status: string;
  reason?: string | null;
  confidence?: string | null;
  user_review_status?: string | null;
};
