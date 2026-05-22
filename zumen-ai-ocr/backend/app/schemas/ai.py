from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, Field


class DesignConditionValue(BaseModel):
    value: str | float | int | dict | list | None = None
    confidence: float = 0
    evidence_pages: list[int] = Field(default_factory=list)
    evidence_text: str = ""


class DesignConditionPayload(BaseModel):
    gate_name: str
    gate_type: DesignConditionValue = Field(default_factory=DesignConditionValue)
    width_mm: DesignConditionValue = Field(default_factory=DesignConditionValue)
    height_mm: DesignConditionValue = Field(default_factory=DesignConditionValue)
    span_mm: DesignConditionValue = Field(default_factory=DesignConditionValue)
    quantity: DesignConditionValue = Field(default_factory=DesignConditionValue)
    door_material: DesignConditionValue = Field(default_factory=DesignConditionValue)
    frame_material: DesignConditionValue = Field(default_factory=DesignConditionValue)
    operation_type: DesignConditionValue = Field(default_factory=DesignConditionValue)
    opening_device: DesignConditionValue = Field(default_factory=DesignConditionValue)
    design_water_level_m: DesignConditionValue = Field(default_factory=DesignConditionValue)
    load_condition: DesignConditionValue = Field(default_factory=DesignConditionValue)
    installation_type: DesignConditionValue = Field(default_factory=DesignConditionValue)
    paint_spec: DesignConditionValue = Field(default_factory=DesignConditionValue)
    special_notes: DesignConditionValue = Field(default_factory=DesignConditionValue)


class DesignConditionExtractRequest(BaseModel):
    project_ids: list[uuid.UUID]
    provider: str
    model: str | None = None


class DesignConditionRecordRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    ai_run_id: uuid.UUID | None
    gate_name: str
    gate_type: str | None
    width_mm: Decimal | None
    height_mm: Decimal | None
    span_mm: Decimal | None
    quantity: Decimal | None
    door_material: str | None
    frame_material: str | None
    operation_type: str | None
    opening_device: str | None
    design_water_level_m: Decimal | None
    load_condition: str | None
    installation_type: str | None
    paint_spec: str | None
    special_notes: dict | None
    evidence_json: dict | None
    confidence: Decimal | None
    reviewed_by_user: bool

    model_config = {"from_attributes": True}


class AIRunRead(BaseModel):
    id: uuid.UUID
    provider: str
    model: str
    task_type: str
    input_json: dict[str, Any] | None
    output_json: dict[str, Any] | None
    prompt_text: str
    status: str
    error_message: str | None
    latency_ms: int | None
    token_usage_json: dict[str, Any] | None
    estimated_cost: Decimal | None

    model_config = {"from_attributes": True}
