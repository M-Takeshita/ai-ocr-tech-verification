from pathlib import Path

import fitz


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
            pages.append(
                {
                    "page_number": index,
                    "image_path": str(image_path),
                    "extracted_text": page.get_text("text"),
                    "layout_json": page.get_text("dict"),
                }
            )
        return pages
