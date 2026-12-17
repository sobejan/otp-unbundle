"""Export output must stay owner-only and must not leak account names or follow symlinks."""

from __future__ import annotations

import os
import struct
import sys
from pathlib import Path

import pytest

from otp_unbundle.exporter import build_files, write_directory, write_encrypted_zip

posix_only = pytest.mark.skipif(sys.platform == "win32", reason="POSIX permission bits")
AES_EXTRA_ID = 0x9901
AES_256_STRENGTH = 3


def _mode(path: Path) -> int:
    return path.stat().st_mode & 0o777


@posix_only
def test_force_tightens_an_existing_loose_folder(tmp_path: Path, accounts) -> None:
    out = tmp_path / "out"
    out.mkdir(mode=0o755)
    os.chmod(out, 0o755)
    stale = out / "accounts.csv"
    stale.write_text("old")
    os.chmod(stale, 0o644)

    write_directory(build_files(accounts), out, force=True)

    assert _mode(out) == 0o700
    assert _mode(stale) == 0o600
    assert stale.read_text().startswith("issuer,")
    assert all(_mode(p) == (0o700 if p.is_dir() else 0o600) for p in out.rglob("*"))


@posix_only
def test_refuses_to_write_through_a_symlinked_file(tmp_path: Path, accounts) -> None:
    out = tmp_path / "out"
    out.mkdir()
    outside = tmp_path / "outside.csv"
    (out / "accounts.csv").symlink_to(outside)
    with pytest.raises(ValueError, match="symlink"):
        write_directory(build_files(accounts), out, force=True)
    assert not outside.exists()


@posix_only
def test_refuses_a_symlinked_output_folder(tmp_path: Path, accounts) -> None:
    real = tmp_path / "real"
    real.mkdir()
    (tmp_path / "link").symlink_to(real)
    with pytest.raises(ValueError, match="symlink"):
        write_directory(build_files(accounts), tmp_path / "link", force=True)


def test_hidden_names_use_numbered_folders(accounts) -> None:
    files = build_files(accounts, hide_names=True)
    folders = sorted({name.split("/")[0] for name in files if "/" in name})
    assert folders == ["01", "02", "03", "04"]
    assert not any("example" in name for name in files)


def _aes_strengths(path: Path) -> set[int]:
    import zipfile

    strengths = set()
    with zipfile.ZipFile(path) as archive:
        for info in archive.infolist():
            extra, pos = info.extra, 0
            while pos + 4 <= len(extra):
                header_id, size = struct.unpack("<HH", extra[pos : pos + 4])
                if header_id == AES_EXTRA_ID:
                    strengths.add(extra[pos + 8])
                pos += 4 + size
    return strengths


@posix_only
def test_encrypted_zip_is_aes256_and_owner_only(tmp_path: Path, accounts) -> None:
    path = tmp_path / "out.zip"
    path.write_text("old")
    os.chmod(path, 0o644)
    write_encrypted_zip(build_files(accounts, hide_names=True), path, "correct horse", force=True)
    assert _aes_strengths(path) == {AES_256_STRENGTH}
    assert _mode(path) == 0o600


def test_encrypted_zip_refuses_existing_file_and_empty_password(tmp_path: Path, accounts) -> None:
    path = tmp_path / "out.zip"
    path.write_text("old")
    files = build_files(accounts[:1])
    with pytest.raises(FileExistsError):
        write_encrypted_zip(files, path, "correct horse")
    with pytest.raises(ValueError):
        write_encrypted_zip(files, tmp_path / "new.zip", "")
