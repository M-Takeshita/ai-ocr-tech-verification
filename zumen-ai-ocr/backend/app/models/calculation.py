from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Optional

from sqlalchemy import ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.common import TimestampMixin, UUIDPrimaryKeyMixin


class CalculationComment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "calculation_comments"

    checked_document_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("documents.id"), nullable=False)
    ai_run_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("ai_runs.id"))
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    bbox: Mapped[Optional[dict]] = mapped_column(JSONB)
    handwritten_text: Mapped[str] = mapped_column(Text(), nullable=False)
    normalized_instruction: Mapped[Optional[str]] = mapped_column(Text())
    target_type: Mapped[Optional[str]] = mapped_column(String(64))
    target_text: Mapped[Optional[str]] = mapped_column(Text())
    surrounding_text: Mapped[Optional[str]] = mapped_column(Text())
    instruction_type: Mapped[Optional[str]] = mapped_column(String(64))
    expected_change: Mapped[Optional[str]] = mapped_column(Text())
    confidence: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 4))

class CalculationCheckResult(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "calculation_check_results"

    comment_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("calculation_comments.id"), nullable=False)
    revised_document_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("documents.id"), nullable=False)
    ai_run_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("ai_runs.id"))
    matched_page_number: Mapped[Optional[int]] = mapped_column(Integer)
    matched_text: Mapped[Optional[str]] = mapped_column(Text())
    matched_bbox: Mapped[Optional[dict]] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(64), nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text())
    confidence: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 4))
    user_review_status: Mapped[Optional[str]] = mapped_column(String(64))
    user_comment: Mapped[Optional[str]] = mapped_column(Text())
