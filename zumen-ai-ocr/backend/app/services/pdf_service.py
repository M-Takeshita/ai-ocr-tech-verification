from pathlib import Path

import fitz

from app.services.ocr_service import OCRService


class PDFService:
    @staticmethod
    def render_document(input_path: Path, output_dir: Path) -> list[dict]:
        output_dir.mkdir(parents=True, exist_ok=True)
        document = fitz.open(input_path)
        pages: list[dict] = []
        for index, page in enumerate(document, start=1):
            pixmap = page.get_pixmap(matrix=fitz.Matrix(2, 2))
            image_path = output_dir / f"page_{index}.png"
            pixmap.save(image_path)
            extracted_text, layout_json = OCRService.extract_from_image(image_path)
            pages.append(
                {
                    "page_number": index,
                    "image_path": str(image_path),
                    "extracted_text": extracted_text,
                    "layout_json": layout_json,
                }
            )
        return pages
