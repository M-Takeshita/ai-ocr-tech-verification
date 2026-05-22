from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", ".env.example"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Gate PoC API"
    api_prefix: str = "/api"
    database_url: str = Field(alias="DATABASE_URL")
    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    openai_default_model: str = Field(default="gpt-4.1", alias="OPENAI_DEFAULT_MODEL")
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_default_model: str = Field(
        default="gemini-2.5-flash",
        alias="GEMINI_DEFAULT_MODEL",
    )
    anthropic_api_key: str = Field(default="", alias="ANTHROPIC_API_KEY")
    claude_default_model: str = Field(
        default="claude-3-5-sonnet",
        alias="CLAUDE_DEFAULT_MODEL",
    )
    upload_dir: Path = Field(default=Path("./uploads"), alias="UPLOAD_DIR")
    page_image_dir: Path = Field(default=Path("./page_images"), alias="PAGE_IMAGE_DIR")
    cors_origins: str = Field(default="http://localhost:3000", alias="CORS_ORIGINS")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def sqlalchemy_database_url(self) -> str:
        if self.database_url.startswith("postgresql://"):
            return self.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
        return self.database_url


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    settings.page_image_dir.mkdir(parents=True, exist_ok=True)
    return settings
