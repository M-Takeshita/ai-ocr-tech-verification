import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.database import get_db
from app.models.document import Document, DocumentPage
from app.schemas.document import DocumentPageRead, DocumentRead
from app.services.image_service import ImageService
from app.services.pdf_service import PDFService
from app.utils.file_utils import build_storage_path

router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("/upload", response_model=DocumentRead)
async def upload_document(
    project_id: uuid.UUID = Form(...),
    document_type: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> Document:
    settings = get_settings()
    storage_path = build_storage_path(settings.upload_dir, file.filename or "upload.pdf")
    storage_path.parent.mkdir(parents=True, exist_ok=True)
    content = await file.read()
    storage_path.write_bytes(content)

    document = Document(
        project_id=project_id,
        document_type=document_type,
        file_name=file.filename or storage_path.name,
        file_path=str(storage_path),
        mime_type=file.content_type or "application/octet-stream",
        page_count=0,
    )
    db.add(document)
    db.flush()

    render_dir = settings.page_image_dir / str(document.id)
    extension = Path(document.file_name).suffix.lower()
    if extension == ".pdf":
        pages = PDFService.render_document(storage_path, render_dir)
    else:
        pages = ImageService.normalize_image(storage_path, render_dir)

    document.page_count = len(pages)
    for page_payload in pages:
        page = DocumentPage(document_id=document.id, **page_payload)
        db.add(page)
    db.commit()
    db.refresh(document)
    return document


@router.get("/{document_id}", response_model=DocumentRead)
def get_document(document_id: uuid.UUID, db: Session = Depends(get_db)) -> Document:
    document = db.get(Document, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    return document


@router.get("/{document_id}/pages", response_model=list[DocumentPageRead])
def list_document_pages(document_id: uuid.UUID, db: Session = Depends(get_db)) -> list[DocumentPage]:
    document = db.scalar(select(Document).where(Document.id == document_id).options(selectinload(Document.pages)))
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    return sorted(document.pages, key=lambda item: item.page_number)


@router.get("/{document_id}/pages/{page_number}/image")
def get_document_page_image(document_id: uuid.UUID, page_number: int, db: Session = Depends(get_db)) -> FileResponse:
    page = db.scalar(
        select(DocumentPage).where(DocumentPage.document_id == document_id, DocumentPage.page_number == page_number)
    )
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    return FileResponse(page.image_path)
