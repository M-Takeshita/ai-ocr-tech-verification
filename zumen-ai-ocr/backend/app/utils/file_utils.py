import re
import uuid
from pathlib import Path


ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}


def sanitize_filename(file_name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", file_name)
    return cleaned or "file"


def build_storage_path(base_dir: Path, original_name: str) -> Path:
    safe_name = sanitize_filename(original_name)
    extension = Path(safe_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported file extension: {extension}")
    return base_dir / f"{uuid.uuid4()}_{safe_name}"
