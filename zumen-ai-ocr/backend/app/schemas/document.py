from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel


class DocumentRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    document_type: str
    file_name: str
    file_path: str
    mime_type: str
    page_count: int
    created_at: datetime

    model_config = {"from_attributes": True}


class DocumentPageRead(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID
    page_number: int
    image_path: str
    extracted_text: str | None
    layout_json: dict | None
    created_at: datetime

    model_config = {"from_attributes": True}
