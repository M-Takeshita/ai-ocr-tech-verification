from __future__ import annotations

import uuid
from decimal import Decimal

from pydantic import BaseModel


class SimilarityRunRequest(BaseModel):
    target_project_id: uuid.UUID
    candidate_project_ids: list[uuid.UUID]
    provider: str
    model: str | None = None


class SimilarityResultRead(BaseModel):
    id: uuid.UUID
    target_project_id: uuid.UUID
    candidate_project_id: uuid.UUID
    score: Decimal
    rank: int
    score_breakdown: dict | None
    reason: str | None
    differences: dict | None
    recommendation: str | None
    ai_run_id: uuid.UUID | None

    model_config = {"from_attributes": True}


class SimilarityFeedbackCreate(BaseModel):
    rating: str
    comment: str | None = None
