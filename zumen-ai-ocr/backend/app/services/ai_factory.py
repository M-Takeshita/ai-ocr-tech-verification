from __future__ import annotations

from app.config import get_settings
from app.services.ai.base import BaseAIClient
from app.services.ai.claude_client import ClaudeClient
from app.services.ai.gemini_client import GeminiClient
from app.services.ai.openai_client import OpenAIClient


def get_ai_client(provider: str, model: str | None = None) -> BaseAIClient:
    settings = get_settings()
    if provider == "gemini":
        return GeminiClient("gemini", model or settings.gemini_default_model, settings.gemini_api_key)
    if provider == "openai":
        return OpenAIClient("openai", model or settings.openai_default_model, settings.openai_api_key)
    if provider == "claude":
        return ClaudeClient("claude", model or settings.claude_default_model, settings.anthropic_api_key)
    raise ValueError("Unsupported AI provider")
