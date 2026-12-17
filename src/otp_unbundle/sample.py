"""Dummy accounts for demos and tests. These secrets are fake and protect nothing."""

from __future__ import annotations

from pathlib import Path

from .migration import build_migration_uri
from .models import OtpAccount, bytes_to_base32
from .qrgen import qr_png


def _fake_secret(label: str) -> str:
    return bytes_to_base32(f"otp-unbundle-{label}".encode("ascii").ljust(20, b"-")[:20])


SAMPLE_ACCOUNTS: tuple[OtpAccount, ...] = (
    OtpAccount(secret=_fake_secret("one"), issuer="Acme Cloud", account="alice@example.com"),
    OtpAccount(secret=_fake_secret("two"), issuer="Demo Mail", account="alice"),
    OtpAccount(
        secret=_fake_secret("three"), issuer="Test VPN", account="alice", algorithm="SHA256", digits=8
    ),
    OtpAccount(secret=_fake_secret("four"), issuer="Sample Forum", account="alice", type="hotp", counter=5),
    OtpAccount(secret=_fake_secret("five"), issuer="", account="bob@example.org"),
)
SAMPLE_BATCH_ID = 424242


def sample_migration_uris() -> tuple[str, str]:
    """The sample accounts split across two QR codes, like a large Google export."""
    first, second = SAMPLE_ACCOUNTS[:3], SAMPLE_ACCOUNTS[3:]
    return (
        build_migration_uri(first, batch_size=2, batch_index=0, batch_id=SAMPLE_BATCH_ID),
        build_migration_uri(second, batch_size=2, batch_index=1, batch_id=SAMPLE_BATCH_ID),
    )


def write_samples(out_dir: Path) -> list[Path]:
    """Write two export QR PNGs, one image containing both, and the raw URLs."""
    from io import BytesIO

    from PIL import Image

    out_dir.mkdir(parents=True, exist_ok=True)
    uris = sample_migration_uris()
    written: list[Path] = []
    images = []
    for index, uri in enumerate(uris, 1):
        png = qr_png(uri)
        path = out_dir / f"sample-export-{index}-of-{len(uris)}.png"
        path.write_bytes(png)
        written.append(path)
        images.append(Image.open(BytesIO(png)).convert("L"))

    gap = 40
    width = sum(img.width for img in images) + gap * (len(images) + 1)
    height = max(img.height for img in images) + gap * 2
    canvas = Image.new("L", (width, height), 255)
    x = gap
    for img in images:
        canvas.paste(img, (x, gap))
        x += img.width + gap
    combined = out_dir / "sample-export-both-qr-codes.png"
    canvas.save(combined)
    written.append(combined)

    urls = out_dir / "sample-export-urls.txt"
    urls.write_text("\n".join(uris) + "\n", encoding="utf-8")
    written.append(urls)
    return written
