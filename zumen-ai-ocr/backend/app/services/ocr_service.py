from __future__ import annotations

from pathlib import Path

import pytesseract
from PIL import Image, ImageOps
from pytesseract import Output


class OCRService:
    OCR_LANG = "jpn+eng"
    OCR_CONFIG = "--oem 3 --psm 6"

    @classmethod
    def extract_from_image(cls, image_path: Path) -> tuple[str, dict]:
        with Image.open(image_path) as source_image:
            image = cls._preprocess(source_image)
            text = pytesseract.image_to_string(
                image,
                lang=cls.OCR_LANG,
                config=cls.OCR_CONFIG,
            )
            layout = pytesseract.image_to_data(
                image,
                lang=cls.OCR_LANG,
                config=cls.OCR_CONFIG,
                output_type=Output.DICT,
            )
        return text, cls._normalize_layout(layout, image.width, image.height)

    @staticmethod
    def _preprocess(image: Image.Image) -> Image.Image:
        grayscale = ImageOps.grayscale(image)
        return ImageOps.autocontrast(grayscale)

    @staticmethod
    def _normalize_layout(layout: dict, width: int, height: int) -> dict:
        normalized = {key: value for key, value in layout.items() if isinstance(value, list)}
        normalized["image_width"] = width
        normalized["image_height"] = height
        return normalized
