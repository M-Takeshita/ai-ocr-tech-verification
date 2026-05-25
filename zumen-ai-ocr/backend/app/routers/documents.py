import uuid
import logging
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.database import get_db
from app.models.document import Document, DocumentPage
from app.models.project import Project
from app.schemas.document import DocumentPageRead, DocumentRead
from app.services.image_service import ImageService
from app.services.pdf_service import PDFService
from app.utils.file_utils import build_storage_path
from app.utils.file_utils import sanitize_filename

router = APIRouter(prefix="/documents", tags=["documents"])
logger = logging.getLogger(__name__)


@router.post("/upload", response_model=DocumentRead)
async def upload_document(
    project_id: uuid.UUID = Form(...),
    document_type: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> Document:
    settings = get_settings()
    try:
        if not db.get(Project, project_id):
            raise HTTPException(status_code=404, detail="Project not found")
        if not file.filename:
            raise HTTPException(status_code=400, detail="File name is required")
        try:
            storage_path = build_storage_path(settings.upload_dir, file.filename)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        storage_path.parent.mkdir(parents=True, exist_ok=True)
        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")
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
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        logger.exception("Document upload failed: project_id=%s document_type=%s file_name=%s", project_id, document_type, file.filename)
        raise HTTPException(status_code=500, detail=f"Document upload failed: {exc}") from exc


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


@router.get("/{document_id}/ocr-text")
def download_document_ocr_text(document_id: uuid.UUID, db: Session = Depends(get_db)) -> PlainTextResponse:
    document = db.scalar(select(Document).where(Document.id == document_id).options(selectinload(Document.pages)))
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    sorted_pages = sorted(document.pages, key=lambda item: item.page_number)
    text_blocks = []
    for page in sorted_pages:
        text_blocks.append(f"===== Page {page.page_number} =====")
        text_blocks.append((page.extracted_text or "").strip())
        text_blocks.append("")
    download_name = f"{Path(sanitize_filename(document.file_name)).stem}_ocr.txt"
    headers = {"Content-Disposition": f'attachment; filename="{download_name}"'}
    return PlainTextResponse("\n".join(text_blocks), headers=headers)
