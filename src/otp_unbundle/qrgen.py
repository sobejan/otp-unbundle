"""Generate QR codes (PNG, SVG, terminal) with segno - pure Python, no Pillow needed."""

from __future__ import annotations

import io

import segno

PNG_SCALE = 10
SVG_SCALE = 10
BORDER = 4  # the spec-mandated quiet zone


def make_qr(text: str) -> segno.QRCode:
    return segno.make_qr(text, error="m")


def qr_png(text: str) -> bytes:
    buffer = io.BytesIO()
    make_qr(text).save(buffer, kind="png", scale=PNG_SCALE, border=BORDER)
    return buffer.getvalue()


def qr_svg(text: str) -> bytes:
    buffer = io.BytesIO()
    make_qr(text).save(
        buffer, kind="svg", scale=SVG_SCALE, border=BORDER, xmldecl=True, title="otpauth QR code"
    )
    return buffer.getvalue()


def qr_terminal(text: str) -> str:
    """Render with Unicode half blocks, dark modules on a light background so phones can scan it."""
    qr = make_qr(text)
    matrix = [list(row) for row in qr.matrix_iter(scale=1, border=BORDER)]
    if len(matrix) % 2:
        matrix.append([0] * len(matrix[0]))
    blocks = {(0, 0): "█", (1, 1): " ", (1, 0): "▄", (0, 1): "▀"}
    lines = []
    for top, bottom in zip(matrix[0::2], matrix[1::2]):
        lines.append("".join(blocks[(bool(t), bool(b))] for t, b in zip(top, bottom)))
    return "\n".join(lines)
