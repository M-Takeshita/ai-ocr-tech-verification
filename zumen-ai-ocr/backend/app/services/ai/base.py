import json
import re
import time
from abc import ABC, abstractmethod
from typing import Any


class BaseAIClient(ABC):
    def __init__(self, provider: str, model: str, api_key: str = ""):
        self.provider = provider
        self.model = model
        self.api_key = api_key

    @abstractmethod
    def complete_json(self, task_type: str, prompt_text: str, payload: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

    def extract_design_conditions(self, document_pages: list[dict[str, Any]], prompt_config: str) -> dict[str, Any]:
        payload = {"pages": document_pages}
        return self.complete_json("design_extract", prompt_config, payload)

    def extract_handwritten_comments(self, document_pages: list[dict[str, Any]], prompt_config: str) -> dict[str, Any]:
        payload = {"pages": document_pages}
        return self.complete_json("comment_extract", prompt_config, payload)

    def check_comment_reflection(
        self,
        checked_pages: list[dict[str, Any]],
        revised_pages: list[dict[str, Any]],
        comments: list[dict[str, Any]],
        prompt_config: str,
    ) -> dict[str, Any]:
        payload = {
            "checked_pages": checked_pages,
            "revised_pages": revised_pages,
            "comments": comments,
        }
        return self.complete_json("reflection_check", prompt_config, payload)

    def generate_similarity_reason(
        self,
        target_condition: dict[str, Any],
        candidate_condition: dict[str, Any],
        score_detail: dict[str, Any],
    ) -> dict[str, Any]:
        prompt_text = "Generate concise similarity reasons and differences in JSON."
        payload = {
            "target": target_condition,
            "candidate": candidate_condition,
            "score_detail": score_detail,
        }
        return self.complete_json("similarity_reason", prompt_text, payload)


def _extract_first_number(text: str, unit_hint: str = "") -> float | None:
    pattern = r"(\d+(?:\.\d+)?)"
    match = re.search(pattern + (rf"\s*{re.escape(unit_hint)}" if unit_hint else ""), text, flags=re.IGNORECASE)
    if not match:
        match = re.search(pattern, text)
    return float(match.group(1)) if match else None


def _match_line(text: str, keywords: list[str]) -> str:
    for line in text.splitlines():
        lowered = line.lower()
        if all(keyword in lowered for keyword in keywords):
            return line.strip()
    return ""


class HeuristicAIClient(BaseAIClient):
    def complete_json(self, task_type: str, prompt_text: str, payload: dict[str, Any]) -> dict[str, Any]:
        start = time.perf_counter()
        if task_type == "design_extract":
            page_text = "\n".join(page.get("extracted_text", "") for page in payload["pages"])
            gate_name = _match_line(page_text, ["gate"]) or "Unknown Gate"
            result = {
                "gate_name": gate_name,
                "gate_type": self._value_from_text(page_text, ["gate", "type"]),
                "width_mm": self._number_value(page_text, ["width"]),
                "height_mm": self._number_value(page_text, ["height"]),
                "span_mm": self._number_value(page_text, ["span"]),
                "quantity": self._number_value(page_text, ["quantity"]),
                "door_material": self._value_from_text(page_text, ["door", "material"]),
                "frame_material": self._value_from_text(page_text, ["frame", "material"]),
                "operation_type": self._value_from_text(page_text, ["operation"]),
                "opening_device": self._value_from_text(page_text, ["opening", "device"]),
                "design_water_level_m": self._number_value(page_text, ["water", "level"]),
                "load_condition": self._value_from_text(page_text, ["load"]),
                "installation_type": self._value_from_text(page_text, ["installation"]),
                "paint_spec": self._value_from_text(page_text, ["paint"]),
                "special_notes": {
                    "value": {"notes": [line for line in page_text.splitlines() if "note" in line.lower()][:5]},
                    "confidence": 0.4,
                    "evidence_pages": [1],
                    "evidence_text": "heuristic_notes",
                },
            }
        elif task_type == "comment_extract":
            comments = []
            for index, page in enumerate(payload["pages"], start=1):
                text = page.get("extracted_text", "")
                if not text.strip():
                    continue
                comments.append(
                    {
                        "page_number": index,
                        "bbox": None,
                        "handwritten_text": "要確認",
                        "normalized_instruction": "手書き指摘の自動抽出は要確認",
                        "target_type": "text",
                        "target_text": text[:80],
                        "surrounding_text": text[:200],
                        "instruction_type": "confirm",
                        "expected_change": "document review required",
                        "confidence": 0.35,
                    }
                )
            result = {"comments": comments}
        elif task_type == "reflection_check":
            results = []
            revised_text = "\n".join(page.get("extracted_text", "") for page in payload["revised_pages"])
            for comment in payload["comments"]:
                target_text = comment.get("target_text") or ""
                matched = target_text and target_text in revised_text
                status = "partially_reflected" if matched else "needs_review"
                results.append(
                    {
                        "comment_id": comment["id"],
                        "matched_page_number": 1 if matched else None,
                        "matched_text": target_text[:200] if matched else None,
                        "matched_bbox": None,
                        "status": status,
                        "reason": "heuristic match" if matched else "manual confirmation required",
                        "confidence": 0.55 if matched else 0.4,
                    }
                )
            result = {"results": results}
        elif task_type == "similarity_reason":
            candidate = payload["candidate"]
            target = payload["target"]
            breakdown = payload["score_detail"]
            same_fields = []
            diff_fields = []
            for field in ["gate_type", "door_material", "operation_type"]:
                if candidate.get(field) and candidate.get(field) == target.get(field):
                    same_fields.append(field)
                else:
                    diff_fields.append(field)
            result = {
                "reason": [f"{field} is aligned" for field in same_fields] or ["basic attributes are partially aligned"],
                "differences": {field: {"target": target.get(field), "candidate": candidate.get(field)} for field in diff_fields},
                "recommendation": f"Review dimensions and notes. Total score={breakdown.get('total_score', 0):.2f}",
            }
        else:
            result = {}
        latency_ms = int((time.perf_counter() - start) * 1000)
        return {
            "result": result,
            "token_usage_json": {"input_tokens": 0, "output_tokens": len(json.dumps(result, ensure_ascii=False))},
            "estimated_cost": 0,
            "latency_ms": latency_ms,
        }

    def _number_value(self, text: str, keywords: list[str]) -> dict[str, Any]:
        line = _match_line(text, keywords)
        value = _extract_first_number(line) if line else None
        return {
            "value": value,
            "confidence": 0.55 if value is not None else 0.0,
            "evidence_pages": [1] if line else [],
            "evidence_text": line,
        }

    def _value_from_text(self, text: str, keywords: list[str]) -> dict[str, Any]:
        line = _match_line(text, keywords)
        value = line.split(":")[-1].strip() if ":" in line else line or None
        return {
            "value": value,
            "confidence": 0.5 if value else 0.0,
            "evidence_pages": [1] if line else [],
            "evidence_text": line,
        }
