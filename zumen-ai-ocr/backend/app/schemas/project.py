from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel


class ProjectCreate(BaseModel):
    name: str
    project_type: str
    description: str | None = None


class ProjectUpdate(BaseModel):
    name: str | None = None
    project_type: str | None = None
    description: str | None = None


class ProjectRead(BaseModel):
    id: uuid.UUID
    name: str
    project_type: str
    description: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
