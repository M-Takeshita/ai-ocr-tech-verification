import uuid
from decimal import Decimal

from sqlalchemy import Boolean, ForeignKey, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import TimestampMixin, UUIDPrimaryKeyMixin


class ExtractedDesignCondition(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "extracted_design_conditions"

    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)
    ai_run_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("ai_runs.id"))
    gate_name: Mapped[str] = mapped_column(String(255), nullable=False)
    gate_type: Mapped[str | None] = mapped_column(String(255))
    width_mm: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    height_mm: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    span_mm: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    door_material: Mapped[str | None] = mapped_column(String(255))
    frame_material: Mapped[str | None] = mapped_column(String(255))
    operation_type: Mapped[str | None] = mapped_column(String(255))
    opening_device: Mapped[str | None] = mapped_column(String(255))
    design_water_level_m: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    load_condition: Mapped[str | None] = mapped_column(Text())
    installation_type: Mapped[str | None] = mapped_column(String(255))
    paint_spec: Mapped[str | None] = mapped_column(Text())
    special_notes: Mapped[dict | None] = mapped_column(JSONB)
    evidence_json: Mapped[dict | None] = mapped_column(JSONB)
    confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 4))
    reviewed_by_user: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at = TimestampMixin.created_at

    project = relationship("Project", back_populates="design_conditions")
