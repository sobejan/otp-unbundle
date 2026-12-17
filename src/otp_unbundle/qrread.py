"""Read every QR code in an image (PNG, JPG, WebP, HEIC with the [heic] extra)."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tif", ".tiff", ".heic", ".heif"}
MAX_SIDE = 2400  # downscale huge phone photos; QR detection does not need more
UPSCALE_BELOW = 600  # tiny screenshots decode better when enlarged


def _register_heic() -> bool:
    try:
        from pillow_heif import register_heif_opener  # type: ignore[import-not-found]
    except ImportError:
        return False
    register_heif_opener()
    return True


def load_image(path: Path) -> np.ndarray:
    """Load an image as an 8-bit grayscale numpy array, honouring EXIF rotation."""
    if path.suffix.lower() in (".heic", ".heif") and not _register_heic():
        raise ValueError(
            "HEIC support needs the extra: pipx install '.[heic]' (or convert the photo to PNG/JPG)"
        )
    try:
        with Image.open(path) as img:
            gray = ImageOps.exif_transpose(img).convert("L")
    except (OSError, Image.DecompressionBombError) as exc:
        raise ValueError(f"cannot open image: {exc}") from exc
    longest = max(gray.size)
    if longest > MAX_SIDE:
        scale = MAX_SIDE / longest
        gray = gray.resize((int(gray.width * scale), int(gray.height * scale)), Image.LANCZOS)
    elif longest < UPSCALE_BELOW:
        factor = max(2, UPSCALE_BELOW // max(longest, 1))
        gray = gray.resize((gray.width * factor, gray.height * factor), Image.NEAREST)
    return np.asarray(gray)


def _decode_opencv(gray: np.ndarray) -> list[str]:
    import cv2

    detectors = []
    if hasattr(cv2, "QRCodeDetectorAruco"):
        detectors.append(cv2.QRCodeDetectorAruco())
    detectors.append(cv2.QRCodeDetector())
    found: list[str] = []
    for detector in detectors:
        try:
            ok, texts, _points, _ = detector.detectAndDecodeMulti(gray)
        except cv2.error:
            ok, texts = False, ()
        if ok:
            found += [t for t in texts if t]
        if not found:
            text, _points, _ = detector.detectAndDecode(gray)
            if text:
                found.append(text)
        if found:
            return found
    return found


def _decode_zbar(gray: np.ndarray) -> list[str]:
    try:
        from pyzbar.pyzbar import ZBarSymbol, decode  # type: ignore[import-not-found]
    except (ImportError, OSError):
        return []
    return [r.data.decode("utf-8", errors="replace") for r in decode(gray, symbols=[ZBarSymbol.QRCODE])]


def _padded(gray: np.ndarray) -> np.ndarray:
    """Add a white quiet zone; tightly cropped screenshots often lack one."""
    pad = max(gray.shape) // 10 + 8
    return np.pad(gray, pad, mode="constant", constant_values=255)


def decode_qr_image(path: Path) -> list[str]:
    """Return the text of every QR code found in the image, in a stable order, without duplicates."""
    gray = load_image(path)
    results: list[str] = []
    # Union of every decoder/variant: one detector can miss a code in a multi-QR screenshot.
    for candidate in (gray, _padded(gray)):
        results += _decode_opencv(candidate) + _decode_zbar(candidate)
    return list(dict.fromkeys(results))
