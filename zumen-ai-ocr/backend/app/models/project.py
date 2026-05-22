from __future__ import annotations

from typing import Optional

from sqlalchemy import Text, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import TimestampMixin, UUIDPrimaryKeyMixin


class Project(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "projects"

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    project_type: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text())

    documents = relationship("Document", back_populates="project", cascade="all, delete-orphan")
    design_conditions = relationship(
        "ExtractedDesignCondition",
        back_populates="project",
        cascade="all, delete-orphan",
    )
