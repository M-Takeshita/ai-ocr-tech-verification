from __future__ import annotations

from decimal import Decimal
from typing import Optional

from sqlalchemy import Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.common import CreatedAtMixin, UUIDPrimaryKeyMixin


class AIRun(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "ai_runs"

    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    model: Mapped[str] = mapped_column(String(128), nullable=False)
    task_type: Mapped[str] = mapped_column(String(64), nullable=False)
    input_json: Mapped[Optional[dict]] = mapped_column(JSONB)
    output_json: Mapped[Optional[dict]] = mapped_column(JSONB)
    prompt_text: Mapped[str] = mapped_column(Text(), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    error_message: Mapped[Optional[str]] = mapped_column(Text())
    latency_ms: Mapped[Optional[int]] = mapped_column(Integer)
    token_usage_json: Mapped[Optional[dict]] = mapped_column(JSONB)
    estimated_cost: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 4))
