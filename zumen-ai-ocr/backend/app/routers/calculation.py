import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.calculation import CalculationCheckResult
from app.schemas.calculation import CalculationCheckResultRead, CalculationReviewCreate

router = APIRouter(tags=["calculation"])


@router.post("/calculation-comments/extract")
def route_comment_extract():
    return {"detail": "Use /ai/extract-handwritten-comments"}


@router.post("/calculation-checks/run")
def route_reflection_check():
    return {"detail": "Use /ai/check-comment-reflection"}


@router.get("/calculation-checks/{check_id}/results", response_model=list[CalculationCheckResultRead])
def get_check_results(check_id: uuid.UUID, db: Session = Depends(get_db)):
    return list(
        db.scalars(select(CalculationCheckResult).where(CalculationCheckResult.ai_run_id == check_id)).all()
    )


@router.post("/calculation-checks/results/{result_id}/review", status_code=status.HTTP_200_OK)
def review_check_result(result_id: uuid.UUID, payload: CalculationReviewCreate, db: Session = Depends(get_db)):
    result = db.get(CalculationCheckResult, result_id)
    if not result:
        raise HTTPException(status_code=404, detail="Result not found")
    result.user_review_status = payload.user_review_status
    result.user_comment = payload.user_comment
    db.add(result)
    db.commit()
    db.refresh(result)
    return result
