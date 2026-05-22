import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.similarity import SimilarityResult
from app.schemas.project import ProjectRead
from app.schemas.similarity import SimilarityFeedbackCreate, SimilarityResultRead, SimilarityRunRequest
from app.services.similarity_service import SimilarityService

router = APIRouter(prefix="/similarity", tags=["similarity"])
service = SimilarityService()


@router.post("/run", response_model=list[SimilarityResultRead])
def run_similarity(payload: SimilarityRunRequest, db: Session = Depends(get_db)):
    return service.run_similarity(
        db,
        target_project_id=payload.target_project_id,
        candidate_project_ids=payload.candidate_project_ids,
        provider=payload.provider,
        model=payload.model,
    )


@router.get("/results/{target_project_id}", response_model=list[SimilarityResultRead])
def get_similarity_results(target_project_id: uuid.UUID, db: Session = Depends(get_db)):
    return list(
        db.scalars(
            select(SimilarityResult)
            .where(SimilarityResult.target_project_id == target_project_id)
            .order_by(SimilarityResult.rank.asc())
        ).all()
    )


@router.get("/results/detail/{result_id}", response_model=SimilarityResultRead)
def get_similarity_result_detail(result_id: uuid.UUID, db: Session = Depends(get_db)):
    result = db.get(SimilarityResult, result_id)
    if not result:
        raise HTTPException(status_code=404, detail="Result not found")
    return result


@router.post("/results/{result_id}/feedback", status_code=status.HTTP_201_CREATED)
def create_similarity_feedback(result_id: uuid.UUID, payload: SimilarityFeedbackCreate, db: Session = Depends(get_db)):
    feedback = service.add_feedback(db, result_id, payload.rating, payload.comment)
    return {"id": feedback.id, "target_id": str(result_id), "rating": feedback.rating}
