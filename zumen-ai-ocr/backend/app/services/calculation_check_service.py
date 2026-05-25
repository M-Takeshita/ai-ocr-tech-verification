from __future__ import annotations

from pathlib import Path
import re
from difflib import SequenceMatcher

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.calculation import CalculationCheckResult, CalculationComment
from app.models.document import Document, DocumentPage
from app.services.ai_factory import get_ai_client
from app.services.ai_run_service import AIRunService


class CalculationCheckService:
    def __init__(self, comment_prompt_path: Path, reflection_prompt_path: Path):
        self.comment_prompt = comment_prompt_path.read_text(encoding="utf-8")
        self.reflection_prompt = reflection_prompt_path.read_text(encoding="utf-8")

    def extract_comments(
        self,
        db: Session,
        checked_document_id,
        provider: str,
        model: str | None,
        revised_document_id=None,
    ) -> list[CalculationComment]:
        document = db.scalar(
            select(Document)
            .where(Document.id == checked_document_id)
            .options(selectinload(Document.pages))
        )
        if not document:
            return []
        revised_document = None
        if revised_document_id:
            revised_document = db.scalar(
                select(Document)
                .where(Document.id == revised_document_id)
                .options(selectinload(Document.pages))
            )
        checked_pages = sorted(document.pages, key=lambda page: page.page_number)
        revised_pages_by_number = {
            page.page_number: page
            for page in sorted((revised_document.pages if revised_document else []), key=lambda page: page.page_number)
        }
        comments_payload = self._extract_comment_candidates(checked_pages, revised_pages_by_number)
        client = get_ai_client(provider, model)
        run = AIRunService.create_run(
            db,
            provider=provider,
            model=client.model,
            task_type="comment_extract",
            prompt_text=self.comment_prompt,
            input_json={
                "checked_document_id": str(checked_document_id),
                "revised_document_id": str(revised_document_id) if revised_document_id else None,
                "comment_candidates": comments_payload,
            },
        )
        response = {
            "result": {"comments": comments_payload},
            "latency_ms": 0,
            "token_usage_json": {"input_tokens": 0, "output_tokens": 0},
            "estimated_cost": 0,
        }
        AIRunService.complete_run(
            db,
            run,
            output_json=response["result"],
            latency_ms=response.get("latency_ms"),
            token_usage_json=response.get("token_usage_json"),
            estimated_cost=response.get("estimated_cost"),
        )
        comments = []
        db.query(CalculationComment).filter(CalculationComment.checked_document_id == checked_document_id).delete()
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
        revised_document = db.scalar(
            select(Document)
            .where(Document.id == revised_document_id)
            .options(selectinload(Document.pages))
        )
        comments = db.scalars(select(CalculationComment).where(CalculationComment.checked_document_id == checked_document_id)).all()
        if not checked_document or not revised_document or not comments:
            return []
        revised_pages_by_number = {
            page.page_number: page
            for page in sorted(revised_document.pages, key=lambda page: page.page_number)
        }
        comment_payloads = [
            {
                "id": str(comment.id),
                "page_number": comment.page_number,
                "handwritten_text": comment.handwritten_text,
                "target_text": comment.target_text,
                "normalized_instruction": comment.normalized_instruction,
                "surrounding_text": comment.surrounding_text,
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
        response = {
            "result": {"results": self._check_reflection_candidates(comment_payloads, revised_pages_by_number)},
            "latency_ms": 0,
            "token_usage_json": {"input_tokens": 0, "output_tokens": 0},
            "estimated_cost": 0,
        }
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

    @staticmethod
    def _extract_comment_candidates(
        checked_pages: list[DocumentPage],
        revised_pages_by_number: dict[int, DocumentPage],
    ) -> list[dict]:
        comments: list[dict] = []
        for checked_page in checked_pages:
            checked_lines = CalculationCheckService._text_lines(checked_page.extracted_text or "")
            revised_lines = CalculationCheckService._text_lines(
                (revised_pages_by_number.get(checked_page.page_number).extracted_text or "")
                if revised_pages_by_number.get(checked_page.page_number)
                else ""
            )
            for line_text in checked_lines:
                best_ratio = CalculationCheckService._best_text_ratio(line_text, revised_lines)
                if not CalculationCheckService._is_diff_candidate(line_text, best_ratio):
                    continue
                instruction_type = CalculationCheckService._infer_instruction_type(line_text)
                comments.append(
                    {
                        "page_number": checked_page.page_number,
                        "bbox": None,
                        "handwritten_text": line_text,
                        "normalized_instruction": line_text,
                        "target_type": "formula" if CalculationCheckService._contains_formula(line_text) else "text",
                        "target_text": line_text,
                        "surrounding_text": line_text,
                        "instruction_type": instruction_type,
                        "expected_change": "修正後計算書で該当箇所の変更を確認する",
                        "confidence": round(max(0.45, min(0.9, (1 - best_ratio) * 0.9)), 4),
                    }
                )
        return comments

    @staticmethod
    def _check_reflection_candidates(comment_payloads: list[dict], revised_pages_by_number: dict[int, DocumentPage]) -> list[dict]:
        results: list[dict] = []
        for comment in comment_payloads:
            page_number = comment.get("page_number")
            revised_lines = CalculationCheckService._text_lines(
                (revised_pages_by_number.get(page_number).extracted_text or "")
                if revised_pages_by_number.get(page_number)
                else ""
            )
            target_text = comment.get("target_text") or comment.get("surrounding_text") or ""
            if not revised_lines or not target_text:
                results.append(
                    {
                        "comment_id": comment["id"],
                        "matched_page_number": None,
                        "matched_text": None,
                        "matched_bbox": None,
                        "status": "needs_review",
                        "reason": "修正後計算書の対応ページを確認できませんでした",
                        "confidence": 0.35,
                    }
                )
                continue
            best_line = max(revised_lines, key=lambda line: CalculationCheckService._line_similarity(target_text, line))
            similarity = CalculationCheckService._line_similarity(target_text, best_line)
            checked_numbers = CalculationCheckService._extract_numbers(target_text)
            revised_numbers = CalculationCheckService._extract_numbers(best_line)
            number_changed = checked_numbers != revised_numbers and bool(revised_numbers)
            if similarity >= 0.92 and not number_changed:
                status = "not_reflected"
                reason = "修正後計算書でも対象記述がほぼ同一です"
                confidence = 0.72
            elif similarity >= 0.55 and number_changed:
                status = "reflected"
                reason = "対象記述に数値変更があり、修正が反映された可能性が高いです"
                confidence = 0.78
            elif similarity >= 0.45:
                status = "partially_reflected"
                reason = "対象記述は見つかりましたが、変更内容の断定はできません"
                confidence = 0.58
            else:
                status = "needs_review"
                reason = "対応箇所候補の一致度が低く、人手確認が必要です"
                confidence = 0.4
            results.append(
                {
                    "comment_id": comment["id"],
                    "matched_page_number": page_number,
                    "matched_text": best_line,
                    "matched_bbox": None,
                    "status": status,
                    "reason": reason,
                    "confidence": confidence,
                }
            )
        return results

    @staticmethod
    def _page_lines(page: DocumentPage | None) -> list[dict]:
        if not page or not page.layout_json:
            return []
        layout = page.layout_json
        texts = layout.get("text", [])
        confs = layout.get("conf", [])
        lefts = layout.get("left", [])
        tops = layout.get("top", [])
        widths = layout.get("width", [])
        heights = layout.get("height", [])
        blocks = layout.get("block_num", [])
        pars = layout.get("par_num", [])
        lines = layout.get("line_num", [])
        groups: dict[tuple[int, int, int], dict] = {}
        for index, raw_text in enumerate(texts):
            text = (raw_text or "").strip()
            if not text:
                continue
            key = (int(blocks[index]), int(pars[index]), int(lines[index]))
            group = groups.setdefault(
                key,
                {"texts": [], "confs": [], "left": [], "top": [], "right": [], "bottom": []},
            )
            group["texts"].append(text)
            try:
                conf_value = float(confs[index])
            except Exception:
                conf_value = 0.0
            group["confs"].append(max(conf_value, 0.0))
            left = int(lefts[index])
            top = int(tops[index])
            width = int(widths[index])
            height = int(heights[index])
            group["left"].append(left)
            group["top"].append(top)
            group["right"].append(left + width)
            group["bottom"].append(top + height)
        normalized_lines = []
        for group in groups.values():
            normalized_lines.append(
                {
                    "text": " ".join(group["texts"]).strip(),
                    "confidence": sum(group["confs"]) / len(group["confs"]) if group["confs"] else 0.0,
                    "bbox": {
                        "left": min(group["left"]),
                        "top": min(group["top"]),
                        "right": max(group["right"]),
                        "bottom": max(group["bottom"]),
                    },
                }
            )
        normalized_lines.sort(key=lambda item: (item["bbox"]["top"], item["bbox"]["left"]))
        return normalized_lines

    @staticmethod
    def _best_line_ratio(text: str, lines: list[dict]) -> float:
        if not lines:
            return 0.0
        return max(CalculationCheckService._line_similarity(text, line["text"]) for line in lines)

    @staticmethod
    def _is_comment_candidate(text: str, confidence: float, best_ratio: float) -> bool:
        normalized = text.strip()
        if len(normalized) < 4:
            return False
        if best_ratio > 0.72:
            return False
        if confidence > 72 and CalculationCheckService._contains_formula(normalized):
            return False
        return confidence < 65 or CalculationCheckService._looks_handwritten(normalized)

    @staticmethod
    def _text_lines(text: str) -> list[str]:
        lines = []
        for raw_line in text.splitlines():
            normalized = re.sub(r"\s+", " ", raw_line).strip()
            if len(normalized) < 6:
                continue
            if normalized in {"-", "=", "ーー", "—"}:
                continue
            lines.append(normalized)
        return lines

    @staticmethod
    def _best_text_ratio(text: str, lines: list[str]) -> float:
        if not lines:
            return 0.0
        return max(CalculationCheckService._line_similarity(text, line) for line in lines)

    @staticmethod
    def _is_diff_candidate(text: str, best_ratio: float) -> bool:
        if len(text) < 8:
            return False
        if best_ratio > 0.82:
            return False
        boilerplate_patterns = [
            r"設計条件",
            r"作用荷重",
            r"断面性能",
            r"許容応力度",
            r"図面番号",
            r"作成年月",
            r"会社名",
            r"事業所名",
        ]
        if any(re.search(pattern, text) for pattern in boilerplate_patterns):
            return False
        return bool(re.search(r"\d", text)) or CalculationCheckService._contains_formula(text)

    @staticmethod
    def _looks_handwritten(text: str) -> bool:
        symbols = sum(1 for char in text if char in "→←↔※!?+-/()[]{}<>")
        return symbols >= 2 or len(re.findall(r"[A-Za-z]", text)) >= 3

    @staticmethod
    def _nearest_printed_line(comment_line: dict, page_lines: list[dict]) -> dict | None:
        comment_top = comment_line["bbox"]["top"]
        candidates = [
            line
            for line in page_lines
            if line is not comment_line and line["confidence"] >= 65 and line["text"] != comment_line["text"]
        ]
        if not candidates:
            return None
        return min(candidates, key=lambda line: abs(line["bbox"]["top"] - comment_top))

    @staticmethod
    def _infer_instruction_type(text: str) -> str:
        if any(token in text for token in ["修正", "訂正", "→", "⇒"]):
            return "modify"
        if any(token in text for token in ["削除", "消す"]):
            return "delete"
        if any(token in text for token in ["追加", "追記"]):
            return "add"
        if any(token in text for token in ["再計算", "再検討"]):
            return "recalculate"
        return "confirm"

    @staticmethod
    def _contains_formula(text: str) -> bool:
        return bool(re.search(r"[\dA-Za-z]+\s*[=×xX*/+-]\s*[\dA-Za-z]+", text))

    @staticmethod
    def _line_similarity(left: str, right: str) -> float:
        left_normalized = re.sub(r"\s+", "", left)
        right_normalized = re.sub(r"\s+", "", right)
        if not left_normalized or not right_normalized:
            return 0.0
        return SequenceMatcher(None, left_normalized, right_normalized).ratio()

    @staticmethod
    def _extract_numbers(text: str) -> list[str]:
        return re.findall(r"\d+(?:\.\d+)?", text)
