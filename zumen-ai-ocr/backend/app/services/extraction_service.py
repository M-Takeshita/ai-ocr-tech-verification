from __future__ import annotations

from decimal import Decimal
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.models.design_condition import ExtractedDesignCondition
from app.models.document import Document
from app.models.project import Project
from app.services.ai_factory import get_ai_client
from app.services.ai_run_service import AIRunService


class ExtractionService:
    def __init__(self, prompt_path: Path):
        self.prompt_text = prompt_path.read_text(encoding="utf-8")

    def extract_for_projects(self, db: Session, project_ids: list, provider: str, model: str | None) -> list[ExtractedDesignCondition]:
        projects = db.scalars(
            select(Project).where(Project.id.in_(project_ids)).options(selectinload(Project.documents).selectinload(Document.pages))
        ).all()
        client = get_ai_client(provider, model)
        created_records: list[ExtractedDesignCondition] = []

        for project in projects:
            pages = []
            sorted_documents = sorted(
                project.documents,
                key=lambda document: self._document_priority(document.document_type),
            )
            for document in sorted_documents:
                pages.extend(
                    {
                        "document_id": str(document.id),
                        "document_type": document.document_type,
                        "page_number": page.page_number,
                        "extracted_text": page.extracted_text or "",
                        "image_path": page.image_path,
                    }
                    for page in document.pages
                )
            run = AIRunService.create_run(
                db,
                provider=provider,
                model=client.model,
                task_type="design_extract",
                prompt_text=self.prompt_text,
                input_json={"project_id": str(project.id), "pages": pages},
            )
            try:
                response = client.extract_design_conditions(pages, self.prompt_text)
                payload = response["result"]
                AIRunService.complete_run(
                    db,
                    run,
                    output_json=payload,
                    latency_ms=response.get("latency_ms"),
                    token_usage_json=response.get("token_usage_json"),
                    estimated_cost=response.get("estimated_cost"),
                )
                db.execute(delete(ExtractedDesignCondition).where(ExtractedDesignCondition.project_id == project.id))
                special_notes = self._raw_value(payload, "special_notes") or {}
                extracted_gate_name = payload.get("gate_name")
                if extracted_gate_name and extracted_gate_name != project.name:
                    special_notes = {
                        **special_notes,
                        "extracted_gate_name": extracted_gate_name,
                    }
                record = ExtractedDesignCondition(
                    project_id=project.id,
                    ai_run_id=run.id,
                    gate_name=project.name,
                    gate_type=self._value(payload, "gate_type"),
                    width_mm=self._decimal_value(payload, "width_mm"),
                    height_mm=self._decimal_value(payload, "height_mm"),
                    span_mm=self._decimal_value(payload, "span_mm"),
                    quantity=self._decimal_value(payload, "quantity"),
                    door_material=self._value(payload, "door_material"),
                    frame_material=self._value(payload, "frame_material"),
                    operation_type=self._value(payload, "operation_type"),
                    opening_device=self._value(payload, "opening_device"),
                    design_water_level_m=self._decimal_value(payload, "design_water_level_m"),
                    load_condition=self._value(payload, "load_condition"),
                    installation_type=self._value(payload, "installation_type"),
                    paint_spec=self._value(payload, "paint_spec"),
                    special_notes=special_notes,
                    evidence_json=self._evidence_json(payload),
                    confidence=Decimal(str(self._average_confidence(payload))),
                )
                db.add(record)
                created_records.append(record)
                db.flush()
            except Exception as exc:
                AIRunService.complete_run(
                    db,
                    run,
                    output_json=None,
                    latency_ms=None,
                    token_usage_json=None,
                    estimated_cost=None,
                    status="failed",
                    error_message=str(exc),
                )
                raise
        db.commit()
        return created_records

    @staticmethod
    def _value(payload: dict, field: str) -> str | None:
        field_payload = payload.get(field, {})
        return field_payload.get("value") if isinstance(field_payload, dict) else None

    @staticmethod
    def _raw_value(payload: dict, field: str):
        field_payload = payload.get(field, {})
        return field_payload.get("value") if isinstance(field_payload, dict) else None

    @staticmethod
    def _decimal_value(payload: dict, field: str) -> Decimal | None:
        value = ExtractionService._value(payload, field)
        return Decimal(str(value)) if value is not None else None

    @staticmethod
    def _evidence_json(payload: dict) -> dict:
        evidence = {}
        for key, value in payload.items():
            if isinstance(value, dict):
                evidence[key] = {
                    "confidence": value.get("confidence", 0),
                    "evidence_pages": value.get("evidence_pages", []),
                    "evidence_text": value.get("evidence_text", ""),
                }
        return evidence

    @staticmethod
    def _average_confidence(payload: dict) -> float:
        confidences = [
            float(value.get("confidence", 0))
            for value in payload.values()
            if isinstance(value, dict) and "confidence" in value
        ]
        return sum(confidences) / len(confidences) if confidences else 0

    @staticmethod
    def _document_priority(document_type: str) -> int:
        priorities = {
            "order_drawing": 0,
            "drawing": 0,
            "specification": 1,
            "approved_drawing": 2,
        }
        return priorities.get(document_type, 99)
