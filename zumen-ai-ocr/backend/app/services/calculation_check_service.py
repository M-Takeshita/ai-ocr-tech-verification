from __future__ import annotations

from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.calculation import CalculationCheckResult, CalculationComment
from app.models.document import Document
from app.services.ai_factory import get_ai_client
from app.services.ai_run_service import AIRunService


class CalculationCheckService:
    def __init__(self, comment_prompt_path: Path, reflection_prompt_path: Path):
        self.comment_prompt = comment_prompt_path.read_text(encoding="utf-8")
        self.reflection_prompt = reflection_prompt_path.read_text(encoding="utf-8")

    def extract_comments(self, db: Session, checked_document_id, provider: str, model: str | None) -> list[CalculationComment]:
        document = db.scalar(select(Document).where(Document.id == checked_document_id))
        if not document:
            return []
        pages = [
            {
                "page_number": page.page_number,
                "image_path": page.image_path,
                "extracted_text": page.extracted_text or "",
            }
            for page in document.pages
        ]
        client = get_ai_client(provider, model)
        run = AIRunService.create_run(
            db,
            provider=provider,
            model=client.model,
            task_type="comment_extract",
            prompt_text=self.comment_prompt,
            input_json={"checked_document_id": str(checked_document_id), "pages": pages},
        )
        response = client.extract_handwritten_comments(pages, self.comment_prompt)
        AIRunService.complete_run(
            db,
            run,
            output_json=response["result"],
            latency_ms=response.get("latency_ms"),
            token_usage_json=response.get("token_usage_json"),
            estimated_cost=response.get("estimated_cost"),
        )
        comments = []
        for comment_payload in response["result"].get("comments", []):
            comment = CalculationComment(
                checked_document_id=checked_document_id,
                ai_run_id=run.id,
                page_number=comment_payload.get("page_number", 1),
                bbox=comment_payload.get("bbox"),
                handwritten_text=comment_payload.get("handwritten_text", ""),
                normalized_instruction=comment_payload.get("normalized_instruction"),
                target_type=comment_payload.get("target_type"),
                target_text=comment_payload.get("target_text"),
                surrounding_text=comment_payload.get("surrounding_text"),
                instruction_type=comment_payload.get("instruction_type"),
                expected_change=comment_payload.get("expected_change"),
                confidence=comment_payload.get("confidence"),
            )
            db.add(comment)
            comments.append(comment)
        db.commit()
        return comments

    def run_reflection_check(
        self,
        db: Session,
        *,
        checked_document_id,
        revised_document_id,
        provider: str,
        model: str | None,
    ) -> list[CalculationCheckResult]:
        checked_document = db.scalar(select(Document).where(Document.id == checked_document_id))
        revised_document = db.scalar(select(Document).where(Document.id == revised_document_id))
        comments = db.scalars(select(CalculationComment).where(CalculationComment.checked_document_id == checked_document_id)).all()
        if not checked_document or not revised_document or not comments:
            return []
        checked_pages = [{"page_number": page.page_number, "extracted_text": page.extracted_text or ""} for page in checked_document.pages]
        revised_pages = [{"page_number": page.page_number, "extracted_text": page.extracted_text or ""} for page in revised_document.pages]
        comment_payloads = [
            {
                "id": str(comment.id),
                "target_text": comment.target_text,
                "normalized_instruction": comment.normalized_instruction,
            }
            for comment in comments
        ]
        client = get_ai_client(provider, model)
        run = AIRunService.create_run(
            db,
            provider=provider,
            model=client.model,
            task_type="reflection_check",
            prompt_text=self.reflection_prompt,
            input_json={"checked_document_id": str(checked_document_id), "revised_document_id": str(revised_document_id), "comments": comment_payloads},
        )
        response = client.check_comment_reflection(checked_pages, revised_pages, comment_payloads, self.reflection_prompt)
        AIRunService.complete_run(
            db,
            run,
            output_json=response["result"],
            latency_ms=response.get("latency_ms"),
            token_usage_json=response.get("token_usage_json"),
            estimated_cost=response.get("estimated_cost"),
        )
        results = []
        comments_by_id = {str(comment.id): comment for comment in comments}
        for payload in response["result"].get("results", []):
            source_comment = comments_by_id[payload["comment_id"]]
            result = CalculationCheckResult(
                comment_id=source_comment.id,
                revised_document_id=revised_document_id,
                ai_run_id=run.id,
                matched_page_number=payload.get("matched_page_number"),
                matched_text=payload.get("matched_text"),
                matched_bbox=payload.get("matched_bbox"),
                status=payload.get("status", "needs_review"),
                reason=payload.get("reason"),
                confidence=payload.get("confidence"),
            )
            db.add(result)
            results.append(result)
        db.commit()
        return results
