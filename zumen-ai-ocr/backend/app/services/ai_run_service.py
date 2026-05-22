from __future__ import annotations

from decimal import Decimal
from typing import Any

from sqlalchemy.orm import Session

from app.models.ai_run import AIRun


class AIRunService:
    @staticmethod
    def create_run(
        db: Session,
        *,
        provider: str,
        model: str,
        task_type: str,
        prompt_text: str,
        input_json: dict[str, Any],
    ) -> AIRun:
        run = AIRun(
            provider=provider,
            model=model,
            task_type=task_type,
            prompt_text=prompt_text,
            input_json=input_json,
            status="running",
        )
        db.add(run)
        db.flush()
        return run

    @staticmethod
    def complete_run(
        db: Session,
        run: AIRun,
        *,
        output_json: dict[str, Any] | None,
        latency_ms: int | None,
        token_usage_json: dict[str, Any] | None,
        estimated_cost: float | int | Decimal | None,
        status: str = "succeeded",
        error_message: str | None = None,
    ) -> AIRun:
        run.output_json = output_json
        run.latency_ms = latency_ms
        run.token_usage_json = token_usage_json
        run.estimated_cost = Decimal(str(estimated_cost or 0))
        run.status = status
        run.error_message = error_message
        db.add(run)
        db.flush()
        return run
