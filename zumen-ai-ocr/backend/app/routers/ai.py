from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.ai_run import AIRun
from app.models.calculation import CalculationCheckResult, CalculationComment
from app.schemas.ai import AIRunRead, DesignConditionExtractRequest, DesignConditionRecordRead
from app.schemas.calculation import (
    CalculationCheckResultRead,
    CalculationCommentRead,
    CommentExtractRequest,
    ReflectionCheckRequest,
)
from app.services.calculation_check_service import CalculationCheckService
from app.services.extraction_service import ExtractionService

router = APIRouter(prefix="/ai", tags=["ai"])

PROMPT_DIR = Path(__file__).resolve().parent.parent / "prompts"

design_service = ExtractionService(PROMPT_DIR / "design_condition_extract.txt")
calc_service = CalculationCheckService(
    PROMPT_DIR / "handwritten_comment_extract.txt",
    PROMPT_DIR / "reflection_check.txt",
)


@router.post("/extract-design-conditions", response_model=list[DesignConditionRecordRead])
def extract_design_conditions(payload: DesignConditionExtractRequest, db: Session = Depends(get_db)):
    return design_service.extract_for_projects(db, payload.project_ids, payload.provider, payload.model)


@router.post("/extract-handwritten-comments", response_model=list[CalculationCommentRead])
def extract_handwritten_comments(payload: CommentExtractRequest, db: Session = Depends(get_db)):
    return calc_service.extract_comments(
        db,
        payload.checked_document_id,
        payload.provider,
        payload.model,
        revised_document_id=payload.revised_document_id,
    )


@router.post("/check-comment-reflection", response_model=list[CalculationCheckResultRead])
def check_comment_reflection(payload: ReflectionCheckRequest, db: Session = Depends(get_db)):
    return calc_service.run_reflection_check(
        db,
        checked_document_id=payload.checked_document_id,
        revised_document_id=payload.revised_document_id,
        provider=payload.provider,
        model=payload.model,
    )


@router.post("/compare-providers", response_model=list[AIRunRead])
def compare_providers(payload: DesignConditionExtractRequest, db: Session = Depends(get_db)):
    runs = []
    for provider in ["gemini", "openai", "claude"]:
        design_service.extract_for_projects(db, payload.project_ids, provider, payload.model)
        run = db.scalar(select(AIRun).where(AIRun.provider == provider).order_by(AIRun.created_at.desc()))
        if run:
            runs.append(run)
    return runs
