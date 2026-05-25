import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.document import Document
from app.models.project import Project
from app.models.similarity import SimilarityResult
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
    rows = list(
        db.scalars(
            select(SimilarityResult)
            .where(SimilarityResult.target_project_id == target_project_id)
            .order_by(SimilarityResult.rank.asc())
        ).all()
    )
    candidate_ids = [row.candidate_project_id for row in rows]
    projects_by_id = {
        project.id: project
        for project in db.scalars(select(Project).where(Project.id.in_(candidate_ids))).all()
    }
    approved_drawings_by_project = {
        document.project_id: document
        for document in db.scalars(
            select(Document).where(
                Document.project_id.in_(candidate_ids),
                Document.document_type == "approved_drawing",
            )
        ).all()
    }
    return [
        {
            "id": row.id,
            "target_project_id": row.target_project_id,
            "candidate_project_id": row.candidate_project_id,
            "candidate_project_name": projects_by_id.get(row.candidate_project_id).name if projects_by_id.get(row.candidate_project_id) else None,
            "score": row.score,
            "rank": row.rank,
            "score_breakdown": row.score_breakdown,
            "reason": row.reason,
            "differences": row.differences,
            "recommendation": row.recommendation,
            "ai_run_id": row.ai_run_id,
            "approved_drawing_document_id": approved_drawings_by_project.get(row.candidate_project_id).id if approved_drawings_by_project.get(row.candidate_project_id) else None,
            "approved_drawing_file_name": approved_drawings_by_project.get(row.candidate_project_id).file_name if approved_drawings_by_project.get(row.candidate_project_id) else None,
        }
        for row in rows
    ]


@router.get("/results/detail/{result_id}", response_model=SimilarityResultRead)
def get_similarity_result_detail(result_id: uuid.UUID, db: Session = Depends(get_db)):
    result = db.get(SimilarityResult, result_id)
    if not result:
        raise HTTPException(status_code=404, detail="Result not found")
    project = db.get(Project, result.candidate_project_id)
    approved_drawing = db.scalar(
        select(Document).where(
            Document.project_id == result.candidate_project_id,
            Document.document_type == "approved_drawing",
        )
    )
    return {
        "id": result.id,
        "target_project_id": result.target_project_id,
        "candidate_project_id": result.candidate_project_id,
        "candidate_project_name": project.name if project else None,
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


@router.post("/results/{result_id}/feedback", status_code=status.HTTP_201_CREATED)
def create_similarity_feedback(result_id: uuid.UUID, payload: SimilarityFeedbackCreate, db: Session = Depends(get_db)):
    feedback = service.add_feedback(db, result_id, payload.rating, payload.comment)
    return {"id": feedback.id, "target_id": str(result_id), "rating": feedback.rating}
