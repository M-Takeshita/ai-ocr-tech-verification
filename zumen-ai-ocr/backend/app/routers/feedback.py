from fastapi import APIRouter

router = APIRouter(prefix="/feedback", tags=["feedback"])


@router.get("")
def placeholder_feedback_route():
    return {"detail": "Feedback routes are handled under specific feature endpoints."}
