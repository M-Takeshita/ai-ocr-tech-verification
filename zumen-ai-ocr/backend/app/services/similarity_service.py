from __future__ import annotations

import re
from collections import Counter
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.models.design_condition import ExtractedDesignCondition
from app.models.document import Document
from app.models.feedback import Feedback
from app.models.project import Project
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
        candidate_ids = [candidate.project_id for candidate in candidates]
        document_rows = db.scalars(
            select(Document)
            .where(Document.project_id.in_(candidate_ids + [target_project_id]))
            .options(selectinload(Document.pages))
        ).all()
        projects_by_id = {
            project.id: project
            for project in db.scalars(select(Project).where(Project.id.in_(candidate_ids))).all()
        }
        documents_by_project = {}
        for document in document_rows:
            documents_by_project.setdefault(document.project_id, []).append(document)
        approved_drawings_by_project = {}
        for document in document_rows:
            if document.project_id in candidate_ids and document.document_type == "approved_drawing":
                approved_drawings_by_project[document.project_id] = document
        db.execute(delete(SimilarityResult).where(SimilarityResult.target_project_id == target_project_id))
        ranked_rows = []
        target_documents = documents_by_project.get(target_project_id, [])
        for candidate in candidates:
            candidate_documents = documents_by_project.get(candidate.project_id, [])
            breakdown = self._score_breakdown(target, candidate, target_documents, candidate_documents)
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
            candidate_project = projects_by_id.get(candidate.project_id)
            approved_drawing = approved_drawings_by_project.get(candidate.project_id)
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
            db.flush()
            results.append(
                {
                    "id": result.id,
                    "target_project_id": result.target_project_id,
                    "candidate_project_id": result.candidate_project_id,
                    "candidate_project_name": candidate_project.name if candidate_project else None,
                    "score": result.score,
                    "rank": result.rank,
                    "score_breakdown": result.score_breakdown,
                    "reason": result.reason,
                    "differences": result.differences,
                    "recommendation": result.recommendation,
                    "ai_run_id": result.ai_run_id,
                    "approved_drawing_document_id": approved_drawing.id if approved_drawing else None,
                    "approved_drawing_file_name": approved_drawing.file_name if approved_drawing else None,
                }
            )
        db.commit()
        return results

    def add_feedback(self, db: Session, result_id, rating: str, comment: str | None) -> Feedback:
        feedback = Feedback(target_type="similarity", target_id=result_id, rating=rating, comment=comment)
        db.add(feedback)
        db.commit()
        db.refresh(feedback)
        return feedback

    @staticmethod
    def _score_breakdown(
        target: ExtractedDesignCondition,
        candidate: ExtractedDesignCondition,
        target_documents: list[Document],
        candidate_documents: list[Document],
    ) -> dict:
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
        order_drawing_text_score = SimilarityService._document_type_similarity(
            target_documents,
            candidate_documents,
            "order_drawing",
        )
        specification_text_score = SimilarityService._document_type_similarity(
            target_documents,
            candidate_documents,
            "specification",
        )
        approved_drawing_text_score = SimilarityService._document_type_similarity(
            target_documents,
            candidate_documents,
            "approved_drawing",
        )
        drawing_text_score = max(order_drawing_text_score, approved_drawing_text_score)
        document_text_score = (drawing_text_score * 0.6) + (specification_text_score * 0.4)
        condition_score = (
            gate_type_score * 0.20
            + dimension_score * 0.25
            + material_score * 0.20
            + operation_score * 0.15
            + quantity_score * 0.10
            + notes_score * 0.10
        )
        total_score = (
            document_text_score * 0.65
            + condition_score * 0.35
        )
        return {
            "document_text_score": round(document_text_score, 4),
            "drawing_text_score": round(drawing_text_score, 4),
            "order_drawing_text_score": round(order_drawing_text_score, 4),
            "specification_text_score": round(specification_text_score, 4),
            "approved_drawing_text_score": round(approved_drawing_text_score, 4),
            "condition_score": round(condition_score, 4),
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
        if not left and not right:
            return 0.0
        if not left or not right:
            return 0.15
        if str(left).strip().lower() == str(right).strip().lower():
            return 1.0
        if str(left).strip().lower() in str(right).strip().lower() or str(right).strip().lower() in str(left).strip().lower():
            return 0.7
        return 0.0

    @staticmethod
    def _numeric_score(left, right) -> float:
        if left is None and right is None:
            return 0.0
        if left is None or right is None:
            return 0.15
        left_float = float(left)
        right_float = float(right)
        if left_float == 0:
            return 0.0
        return max(0.0, 1 - abs(left_float - right_float) / left_float)

    @staticmethod
    def _document_type_similarity(
        target_documents: list[Document],
        candidate_documents: list[Document],
        document_type: str,
    ) -> float:
        target_text = SimilarityService._joined_document_text(target_documents, document_type)
        candidate_text = SimilarityService._joined_document_text(candidate_documents, document_type)
        if not target_text and not candidate_text:
            return 0.0
        if not target_text or not candidate_text:
            return 0.1
        return SimilarityService._token_cosine_similarity(target_text, candidate_text)

    @staticmethod
    def _joined_document_text(documents: list[Document], document_type: str) -> str:
        texts: list[str] = []
        for document in documents:
            if document.document_type != document_type:
                continue
            texts.extend((page.extracted_text or "") for page in document.pages)
        return "\n".join(texts)

    @staticmethod
    def _token_cosine_similarity(left_text: str, right_text: str) -> float:
        left_counter = Counter(SimilarityService._tokenize(left_text))
        right_counter = Counter(SimilarityService._tokenize(right_text))
        if not left_counter or not right_counter:
            return 0.0
        intersection = set(left_counter) & set(right_counter)
        numerator = sum(left_counter[token] * right_counter[token] for token in intersection)
        left_norm = sum(value * value for value in left_counter.values()) ** 0.5
        right_norm = sum(value * value for value in right_counter.values()) ** 0.5
        if left_norm == 0 or right_norm == 0:
            return 0.0
        return min(1.0, numerator / (left_norm * right_norm))

    @staticmethod
    def _tokenize(text: str) -> list[str]:
        normalized = text.lower()
        tokens = re.findall(r"[一-龥ぁ-んァ-ヶーa-z0-9]{2,}", normalized)
        stop_words = {
            "参考図",
            "図面",
            "図面番号",
            "会社名",
            "事業所名",
            "作成年月",
            "縮尺",
            "工事名",
            "図面名",
            "令和",
        }
        return [token for token in tokens if token not in stop_words]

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
