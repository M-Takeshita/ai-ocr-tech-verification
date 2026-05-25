from __future__ import annotations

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


def _extract_first_number(text: str, pattern: str | None = None) -> float | None:
    compiled_pattern = pattern or r"(\d+(?:\.\d+)?)"
    match = re.search(compiled_pattern, text, flags=re.IGNORECASE)
    return float(match.group(1)) if match else None


def _find_line_matching(text: str, patterns: list[str]) -> str:
    for line in text.splitlines():
        normalized = line.strip()
        if not normalized:
            continue
        if any(re.search(pattern, normalized, flags=re.IGNORECASE) for pattern in patterns):
            return normalized
    return ""


def _find_all_lines_matching(text: str, patterns: list[str], limit: int = 5) -> list[str]:
    lines = []
    for line in text.splitlines():
        normalized = line.strip()
        if not normalized:
            continue
        if any(re.search(pattern, normalized, flags=re.IGNORECASE) for pattern in patterns):
            lines.append(normalized)
        if len(lines) >= limit:
            break
    return lines


def _value_payload(value: Any, confidence: float, evidence_text: str, evidence_pages: list[int] | None = None) -> dict[str, Any]:
    return {
        "value": value,
        "confidence": confidence,
        "evidence_pages": evidence_pages or ([1] if evidence_text else []),
        "evidence_text": evidence_text,
    }


class HeuristicAIClient(BaseAIClient):
    def complete_json(self, task_type: str, prompt_text: str, payload: dict[str, Any]) -> dict[str, Any]:
        start = time.perf_counter()
        if task_type == "design_extract":
            result = self._extract_design_result(payload["pages"])
        elif task_type == "comment_extract":
            result = self._extract_comment_result(payload["pages"])
        elif task_type == "reflection_check":
            result = self._reflection_result(payload)
        elif task_type == "similarity_reason":
            result = self._similarity_reason_result(payload)
        else:
            result = {}
        latency_ms = int((time.perf_counter() - start) * 1000)
        return {
            "result": result,
            "token_usage_json": {"input_tokens": 0, "output_tokens": len(json.dumps(result, ensure_ascii=False))},
            "estimated_cost": 0,
            "latency_ms": latency_ms,
        }

    def _extract_design_result(self, pages: list[dict[str, Any]]) -> dict[str, Any]:
        order_text = self._joined_text(pages, "order_drawing")
        specification_text = self._joined_text(pages, "specification")
        approved_text = self._joined_text(pages, "approved_drawing")
        all_text = "\n".join(filter(None, [order_text, specification_text, approved_text]))

        gate_name_line = _find_line_matching(
            all_text,
            [
                r"[^\n]*排水門ゲート[^\n]*",
                r"[^\n]*吐出し水槽ゲート[^\n]*",
                r"[^\n]*フラップゲート[^\n]*",
                r"[^\n]*ローラーゲート[^\n]*",
            ],
        )
        gate_name = gate_name_line or "Gate Candidate"
        gate_type = self._gate_type(all_text)
        width = self._number_by_patterns(
            approved_text or all_text,
            [
                r"扉体幅\s*(\d+(?:\.\d+)?)",
                r"有効幅\s*(\d+(?:\.\d+)?)",
                r"純径間\s*(\d+(?:\.\d+)?)",
            ],
        )
        height = self._number_by_patterns(
            approved_text or all_text,
            [
                r"有効高\s*(\d+(?:\.\d+)?)",
                r"扉高\s*(\d+(?:\.\d+)?)",
                r"扉体高\s*(\d+(?:\.\d+)?)",
            ],
        )
        span = self._number_by_patterns(
            approved_text or all_text,
            [
                r"桁長\s*(\d+(?:\.\d+)?)",
                r"径間\s*(\d+(?:\.\d+)?)",
                r"スパン\s*(\d+(?:\.\d+)?)",
            ],
        )
        quantity = self._estimate_quantity(all_text)
        door_material = self._material_value(approved_text or all_text, [r"スキンプレート", r"戸当り", r"扉体"])
        frame_material = self._material_value(approved_text or all_text, [r"戸当り", r"支柱", r"框", r"フレーム"])
        operation_type = self._operation_type(all_text)
        opening_device = self._opening_device(all_text)
        water_level = self._number_by_patterns(
            order_text or all_text,
            [
                r"設計水位[^\d\-+]*([\-+]?\d+(?:\.\d+)?)",
                r"計画水位[^\d\-+]*([\-+]?\d+(?:\.\d+)?)",
                r"EL\.\+?([\-+]?\d+(?:\.\d+)?)m",
            ],
        )
        load_condition_line = _find_line_matching(all_text, [r"荷重", r"管理橋荷重", r"開閉荷重"])
        installation_line = _find_line_matching(all_text, [r"新設", r"更新", r"撤去"])
        paint_line = _find_line_matching(all_text, [r"塗装", r"溶融亜鉛メッキ", r"HDZT"])
        note_lines = _find_all_lines_matching(all_text, [r"特記事項", r"参考図", r"施工対象外", r"注意"])

        return {
            "gate_name": gate_name,
            "gate_type": gate_type,
            "width_mm": width,
            "height_mm": height,
            "span_mm": span,
            "quantity": quantity,
            "door_material": door_material,
            "frame_material": frame_material,
            "operation_type": operation_type,
            "opening_device": opening_device,
            "design_water_level_m": water_level,
            "load_condition": _value_payload(load_condition_line or None, 0.55 if load_condition_line else 0.0, load_condition_line),
            "installation_type": _value_payload(installation_line or None, 0.65 if installation_line else 0.0, installation_line),
            "paint_spec": _value_payload(paint_line or None, 0.7 if paint_line else 0.0, paint_line),
            "special_notes": _value_payload({"notes": note_lines}, 0.6 if note_lines else 0.0, "\n".join(note_lines)),
        }

    def _extract_comment_result(self, pages: list[dict[str, Any]]) -> dict[str, Any]:
        comments = []
        for index, page in enumerate(pages, start=1):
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
        return {"comments": comments}

    def _reflection_result(self, payload: dict[str, Any]) -> dict[str, Any]:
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
        return {"results": results}

    def _similarity_reason_result(self, payload: dict[str, Any]) -> dict[str, Any]:
        candidate = payload["candidate"]
        target = payload["target"]
        breakdown = payload["score_detail"]
        same_fields = []
        diff_fields = []
        field_labels = {
            "gate_type": "ゲート形式",
            "door_material": "扉体材質",
            "operation_type": "開閉方式",
        }
        for field in ["gate_type", "door_material", "operation_type"]:
            if candidate.get(field) and candidate.get(field) == target.get(field):
                same_fields.append(field_labels[field])
            else:
                diff_fields.append(field)
        reason_lines = [f"{field}が一致" for field in same_fields]
        if breakdown.get("document_text_score", 0) >= 0.6:
            reason_lines.append("図面の仕様内容が近い")
        if breakdown.get("specification_text_score", 0) >= 0.6:
            reason_lines.append("仕様書の仕様内容が近い")
        if breakdown.get("drawing_text_score", 0) >= 0.6:
            reason_lines.append("図面の仕様内容が近い")
        if breakdown.get("width_score", 0) >= 0.8:
            reason_lines.append("幅が近い")
        if breakdown.get("height_score", 0) >= 0.8:
            reason_lines.append("高さが近い")
        if not reason_lines:
            reason_lines.append("一部の設計条件が近い")
        return {
            "reason": reason_lines,
            "differences": {
                field_labels.get(field, field): {"target": target.get(field), "candidate": candidate.get(field)}
                for field in diff_fields
            },
            "recommendation": f"承諾図との比較確認を推奨。Total score={breakdown.get('total_score', 0):.2f}",
        }

    def _joined_text(self, pages: list[dict[str, Any]], document_type: str) -> str:
        return "\n".join(page.get("extracted_text", "") for page in pages if page.get("document_type") == document_type)

    def _number_by_patterns(self, text: str, patterns: list[str]) -> dict[str, Any]:
        for pattern in patterns:
            line = _find_line_matching(text, [pattern])
            if not line:
                continue
            value = _extract_first_number(line, pattern)
            if value is not None:
                return _value_payload(value, 0.82, line)
        return _value_payload(None, 0.0, "")

    def _gate_type(self, text: str) -> dict[str, Any]:
        candidates = [
            "排水門ゲート",
            "吐出し水槽ゲート",
            "フラップゲート",
            "ローラーゲート",
            "スライドゲート",
        ]
        for candidate in candidates:
            line = _find_line_matching(text, [re.escape(candidate)])
            if line:
                return _value_payload(candidate, 0.9, line)
        return _value_payload(None, 0.0, "")

    def _material_value(self, text: str, anchors: list[str]) -> dict[str, Any]:
        lines = _find_all_lines_matching(text, anchors + [r"SS400", r"SUS", r"SM400", r"STKR"])
        joined = "\n".join(lines)
        for token in ["SUS304", "SUS", "SS400", "SM400", "STKR400", "SC"]:
            if token in joined:
                return _value_payload(token, 0.72, joined)
        return _value_payload(None, 0.0, "")

    def _operation_type(self, text: str) -> dict[str, Any]:
        mappings = [
            ("ラック式", [r"ラック", r"ピニオン"]),
            ("ワイヤロープ式", [r"ワイヤロープ"]),
            ("スピンドル式", [r"スピンドル"]),
            ("電動", [r"電動機", r"開閉装置"]),
        ]
        for label, patterns in mappings:
            line = _find_line_matching(text, patterns)
            if line:
                return _value_payload(label, 0.75, line)
        return _value_payload(None, 0.0, "")

    def _opening_device(self, text: str) -> dict[str, Any]:
        line = _find_line_matching(text, [r"開閉装置", r"搭載型操作盤", r"ラック棒", r"電動機"])
        return _value_payload(line or None, 0.7 if line else 0.0, line)

    def _estimate_quantity(self, text: str) -> dict[str, Any]:
        gate_numbers = set(re.findall(r"No[,\.]?\s*(\d+)\s*ゲート", text, flags=re.IGNORECASE))
        if gate_numbers:
            evidence = " ".join(sorted(gate_numbers))
            return _value_payload(float(len(gate_numbers)), 0.8, evidence)
        line = _find_line_matching(text, [r"(\d+)\s*門"])
        value = _extract_first_number(line, r"(\d+)\s*門") if line else None
        return _value_payload(value, 0.65 if value is not None else 0.0, line)
