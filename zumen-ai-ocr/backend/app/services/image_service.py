from pathlib import Path

from PIL import Image

from app.services.ocr_service import OCRService


class ImageService:
    @staticmethod
    def normalize_image(input_path: Path, output_dir: Path) -> list[dict]:
        output_dir.mkdir(parents=True, exist_ok=True)
        image = Image.open(input_path)
        output_path = output_dir / "page_1.png"
        image.save(output_path)
        extracted_text, layout_json = OCRService.extract_from_image(output_path)
        return [
            {
                "page_number": 1,
                "image_path": str(output_path),
                "extracted_text": extracted_text,
                "layout_json": layout_json,
            }
        ]
