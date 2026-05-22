from __future__ import annotations

from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.design_condition import ExtractedDesignCondition
from app.models.feedback import Feedback
from app.models.similarity import SimilarityResult
from app.services.ai_factory import get_ai_client
from app.services.ai_run_service import AIRunService


class SimilarityService:
    def run_similarity(
        self,
        db: Session,
        *,
        target_project_id,
        candidate_project_ids: list,
        provider: str,
        model: str | None,
    ) -> list[SimilarityResult]:
        target = db.scalar(select(ExtractedDesignCondition).where(ExtractedDesignCondition.project_id == target_project_id))
        candidates = db.scalars(
            select(ExtractedDesignCondition).where(ExtractedDesignCondition.project_id.in_(candidate_project_ids))
        ).all()
        if not target or not candidates:
            return []

        client = get_ai_client(provider, model)
        db.execute(delete(SimilarityResult).where(SimilarityResult.target_project_id == target_project_id))
        ranked_rows = []
        for candidate in candidates:
            breakdown = self._score_breakdown(target, candidate)
            run = AIRunService.create_run(
                db,
                provider=provider,
                model=client.model,
                task_type="similarity_reason",
                prompt_text="Generate similarity reason and differences in JSON.",
                input_json={"target_project_id": str(target_project_id), "candidate_project_id": str(candidate.project_id), "breakdown": breakdown},
            )
            response = client.generate_similarity_reason(
                target_condition=self._condition_dict(target),
                candidate_condition=self._condition_dict(candidate),
                score_detail=breakdown,
            )
            AIRunService.complete_run(
                db,
                run,
                output_json=response["result"],
                latency_ms=response.get("latency_ms"),
                token_usage_json=response.get("token_usage_json"),
                estimated_cost=response.get("estimated_cost"),
            )
            ranked_rows.append((candidate, breakdown, run.id, response["result"]))

        ranked_rows.sort(key=lambda row: row[1]["total_score"], reverse=True)
        results = []
        for index, (candidate, breakdown, ai_run_id, reason_payload) in enumerate(ranked_rows, start=1):
            result = SimilarityResult(
                target_project_id=target_project_id,
                candidate_project_id=candidate.project_id,
                score=Decimal(str(round(breakdown["total_score"], 4))),
                rank=index,
                score_breakdown=breakdown,
                reason="\n".join(reason_payload.get("reason", [])),
                differences=reason_payload.get("differences"),
                recommendation=reason_payload.get("recommendation"),
                ai_run_id=ai_run_id,
            )
            db.add(result)
            results.append(result)
        db.commit()
        return results

    def add_feedback(self, db: Session, result_id, rating: str, comment: str | None) -> Feedback:
        feedback = Feedback(target_type="similarity", target_id=result_id, rating=rating, comment=comment)
        db.add(feedback)
        db.commit()
        db.refresh(feedback)
        return feedback

    @staticmethod
    def _score_breakdown(target: ExtractedDesignCondition, candidate: ExtractedDesignCondition) -> dict:
        gate_type_score = SimilarityService._categorical_score(target.gate_type, candidate.gate_type)
        width_score = SimilarityService._numeric_score(target.width_mm, candidate.width_mm)
        height_score = SimilarityService._numeric_score(target.height_mm, candidate.height_mm)
        dimension_score = (width_score + height_score) / 2
        material_score = (
            SimilarityService._categorical_score(target.door_material, candidate.door_material)
            + SimilarityService._categorical_score(target.frame_material, candidate.frame_material)
        ) / 2
        operation_score = SimilarityService._categorical_score(target.operation_type, candidate.operation_type)
        quantity_score = SimilarityService._numeric_score(target.quantity, candidate.quantity)
        notes_score = SimilarityService._categorical_score(
            str(target.special_notes or ""),
            str(candidate.special_notes or ""),
        )
        total_score = (
            gate_type_score * 0.20
            + dimension_score * 0.25
            + material_score * 0.20
            + operation_score * 0.15
            + quantity_score * 0.10
            + notes_score * 0.10
        )
        return {
            "gate_type_score": gate_type_score,
            "dimension_score": dimension_score,
            "material_score": material_score,
            "operation_score": operation_score,
            "quantity_score": quantity_score,
            "notes_score": notes_score,
            "width_score": width_score,
            "height_score": height_score,
            "total_score": round(total_score, 4),
        }

    @staticmethod
    def _categorical_score(left, right) -> float:
        if not left or not right:
            return 0.3
        if str(left).strip().lower() == str(right).strip().lower():
            return 1.0
        if str(left).strip().lower() in str(right).strip().lower() or str(right).strip().lower() in str(left).strip().lower():
            return 0.7
        return 0.0

    @staticmethod
    def _numeric_score(left, right) -> float:
        if left is None or right is None:
            return 0.3
        left_float = float(left)
        right_float = float(right)
        if left_float == 0:
            return 0.0
        return max(0.0, 1 - abs(left_float - right_float) / left_float)

    @staticmethod
    def _condition_dict(condition: ExtractedDesignCondition) -> dict:
        return {
            "gate_type": condition.gate_type,
            "width_mm": float(condition.width_mm) if condition.width_mm is not None else None,
            "height_mm": float(condition.height_mm) if condition.height_mm is not None else None,
            "quantity": float(condition.quantity) if condition.quantity is not None else None,
            "door_material": condition.door_material,
            "frame_material": condition.frame_material,
            "operation_type": condition.operation_type,
            "special_notes": condition.special_notes,
        }
