"""Write per-account folders (qr.png, qr.svg, uri.txt) plus accounts.csv / accounts.json."""

from __future__ import annotations

import csv
import io
import json
import os
import re
import unicodedata
from collections.abc import Iterable
from pathlib import Path

from .models import OtpAccount
from .otpauth import build_uri
from .qrgen import qr_png, qr_svg

CSV_FIELDS = ("issuer", "account", "secret", "type", "algorithm", "digits", "period", "counter", "uri")
MAX_SLUG = 60
FILE_MODE = 0o600
DIR_MODE = 0o700


def slugify(text: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", ascii_text).strip("-").lower()
    return slug[:MAX_SLUG].strip("-") or "account"


def folder_name(index: int, account: OtpAccount) -> str:
    label = " ".join(part for part in (account.issuer, account.account) if part)
    return f"{index:02d}-{slugify(label)}"


def _csv_bytes(rows: list[dict]) -> bytes:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_FIELDS, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue().encode("utf-8")


def build_files(accounts: Iterable[OtpAccount]) -> dict[str, bytes]:
    """Return {relative path: file bytes} for the whole export, without touching disk."""
    files: dict[str, bytes] = {}
    rows: list[dict] = []
    for index, account in enumerate(accounts, 1):
        uri = build_uri(account)
        folder = folder_name(index, account)
        files[f"{folder}/qr.png"] = qr_png(uri)
        files[f"{folder}/qr.svg"] = qr_svg(uri)
        files[f"{folder}/uri.txt"] = (uri + "\n").encode("utf-8")
        rows.append({**account.to_dict(), "folder": folder})
    files["accounts.csv"] = _csv_bytes(rows)
    files["accounts.json"] = (json.dumps(rows, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    return files


def write_directory(files: dict[str, bytes], out_dir: Path, force: bool = False) -> Path:
    """Write files with owner-only permissions. Refuses to mix into a non-empty folder unless forced."""
    if out_dir.exists() and any(out_dir.iterdir()) and not force:
        raise FileExistsError(f"{out_dir} is not empty (use --force to overwrite)")
    out_dir.mkdir(parents=True, exist_ok=True, mode=DIR_MODE)
    for rel_path, content in files.items():
        target = out_dir / rel_path
        target.parent.mkdir(parents=True, exist_ok=True, mode=DIR_MODE)
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, FILE_MODE)
        with os.fdopen(fd, "wb") as handle:
            handle.write(content)
    return out_dir


def write_encrypted_zip(files: dict[str, bytes], zip_path: Path, password: str, force: bool = False) -> Path:
    """Write everything straight into an AES-256 encrypted zip: plaintext never hits the disk."""
    import pyzipper

    if not password:
        raise ValueError("an empty password is not allowed")
    if zip_path.exists() and not force:
        raise FileExistsError(f"{zip_path} already exists (use --force to overwrite)")
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(zip_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, FILE_MODE)
    with (
        os.fdopen(fd, "wb") as handle,
        pyzipper.AESZipFile(
            handle, "w", compression=pyzipper.ZIP_DEFLATED, encryption=pyzipper.WZ_AES
        ) as archive,
    ):
        archive.setpassword(password.encode("utf-8"))
        archive.setencryption(pyzipper.WZ_AES, nbits=256)
        for rel_path, content in files.items():
            archive.writestr(rel_path, content)
    return zip_path
