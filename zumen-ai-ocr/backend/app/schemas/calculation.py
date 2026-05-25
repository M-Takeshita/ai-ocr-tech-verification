from __future__ import annotations

import uuid
from decimal import Decimal

from pydantic import BaseModel


class CommentExtractRequest(BaseModel):
    checked_document_id: uuid.UUID
    revised_document_id: uuid.UUID | None = None
    provider: str
    model: str | None = None


class ReflectionCheckRequest(BaseModel):
    checked_document_id: uuid.UUID
    revised_document_id: uuid.UUID
    provider: str
    model: str | None = None


class CalculationCommentRead(BaseModel):
    id: uuid.UUID
    checked_document_id: uuid.UUID
    ai_run_id: uuid.UUID | None
    page_number: int
    bbox: dict | None
    handwritten_text: str
    normalized_instruction: str | None
    target_type: str | None
    target_text: str | None
    surrounding_text: str | None
    instruction_type: str | None
    expected_change: str | None
    confidence: Decimal | None

    model_config = {"from_attributes": True}


class CalculationCheckResultRead(BaseModel):
    id: uuid.UUID
    comment_id: uuid.UUID
    revised_document_id: uuid.UUID
    ai_run_id: uuid.UUID | None
    matched_page_number: int | None
    matched_text: str | None
    matched_bbox: dict | None
    status: str
    reason: str | None
    confidence: Decimal | None
    user_review_status: str | None
    user_comment: str | None

    model_config = {"from_attributes": True}


class CalculationReviewCreate(BaseModel):
    user_review_status: str
    user_comment: str | None = None
