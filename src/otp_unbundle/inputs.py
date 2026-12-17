"""Turn CLI inputs (image paths, JSON/text files, raw URIs) into one merged account list."""

from __future__ import annotations

import sys
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path

from .importers import import_json_text
from .migration import MigrationBatch, is_migration_uri, parse_migration_uri
from .models import OtpAccount
from .otpauth import parse_uri
from .qrread import IMAGE_SUFFIXES, decode_qr_image

JSON_SUFFIXES = {".json", ".2fas", ".aegis"}


@dataclass(frozen=True)
class LoadResult:
    accounts: tuple[OtpAccount, ...] = ()
    batches: tuple[MigrationBatch, ...] = ()
    warnings: tuple[str, ...] = ()
    errors: tuple[str, ...] = ()

    def __add__(self, other: LoadResult) -> LoadResult:
        return LoadResult(
            self.accounts + other.accounts,
            self.batches + other.batches,
            self.warnings + other.warnings,
            self.errors + other.errors,
        )


@dataclass(frozen=True)
class MergeResult:
    accounts: tuple[OtpAccount, ...]
    duplicates: int = 0
    warnings: tuple[str, ...] = field(default_factory=tuple)


def parse_text_payload(text: str, source: str) -> LoadResult:
    """Parse one string that should be an otpauth-migration:// or otpauth:// URI."""
    text = text.strip()
    if is_migration_uri(text):
        batch = parse_migration_uri(text, source)
        return LoadResult(accounts=batch.accounts, batches=(batch,))
    if text.lower().startswith("otpauth://"):
        return LoadResult(accounts=(parse_uri(text, source),))
    # Never echo the text itself: a QR code can hold a password or other secret.
    kind = f"a {text.split(':', 1)[0][:20]!r} URI" if ":" in text else f"{len(text)} characters of text"
    raise ValueError(f"not an otpauth or otpauth-migration URI (found {kind})")


def _parse_lines(text: str, source: str) -> LoadResult:
    result = LoadResult()
    lines = [line.strip() for line in text.splitlines() if line.strip().lower().startswith("otpauth")]
    if not lines:
        return LoadResult(errors=(f"{source}: no otpauth URIs found",))
    for number, line in enumerate(lines, 1):
        try:
            result += parse_text_payload(line, f"{source}:{number}")
        except ValueError as exc:
            result += LoadResult(errors=(f"{source} line {number}: {exc}",))
    return result


def _load_image(path: Path) -> LoadResult:
    texts = decode_qr_image(path)
    if not texts:
        return LoadResult(errors=(f"{path}: no QR code found (try a sharper, uncropped screenshot)",))
    result = LoadResult()
    for index, text in enumerate(texts, 1):
        source = f"{path.name}#qr{index}" if len(texts) > 1 else path.name
        try:
            result += parse_text_payload(text, source)
        except ValueError as exc:
            result += LoadResult(errors=(f"{source}: {exc}",))
    return result


def _load_json(path: Path) -> LoadResult:
    accounts, warnings = import_json_text(path.read_text(encoding="utf-8"), path.name)
    return LoadResult(accounts=tuple(accounts), warnings=tuple(warnings))


def load_input(arg: str) -> LoadResult:
    """Load one CLI argument. Never raises for bad input: problems become errors."""
    try:
        if arg == "-":
            return _parse_lines(sys.stdin.read(), "stdin")
        stripped = arg.strip()
        if stripped.lower().startswith("otpauth"):
            try:
                return parse_text_payload(stripped, "argument")
            except ValueError as exc:  # the URI holds the secret: keep it out of the error
                return LoadResult(errors=(f"otpauth URI argument: {exc}",))
        path = Path(arg).expanduser()
        if not path.is_file():
            return LoadResult(errors=(f"{arg!r} is neither a file nor an otpauth URI",))
        suffix = path.suffix.lower()
        if suffix in IMAGE_SUFFIXES:
            return _load_image(path)
        if suffix in JSON_SUFFIXES:
            return _load_json(path)
        return _parse_lines(path.read_text(encoding="utf-8", errors="replace"), path.name)
    except (OSError, ValueError) as exc:
        return LoadResult(errors=(f"{arg}: {exc}",))


def load_inputs(args: Iterable[str]) -> LoadResult:
    result = LoadResult()
    for arg in args:
        result += load_input(arg)
    return result


def check_batches(batches: Iterable[MigrationBatch]) -> tuple[str, ...]:
    """Warn when a multi-QR Google export is missing one of its QR codes."""
    seen: dict[int, tuple[int, set[int]]] = {}
    for batch in batches:
        if batch.batch_size <= 1:
            continue
        size, indexes = seen.get(batch.batch_id, (batch.batch_size, set()))
        seen[batch.batch_id] = (max(size, batch.batch_size), indexes | {batch.batch_index})
    warnings = []
    for batch_id, (size, indexes) in seen.items():
        missing = sorted(set(range(size)) - indexes)
        if missing:
            human = ", ".join(str(i + 1) for i in missing)
            warnings.append(
                f"Export {batch_id} has {size} QR codes but QR code(s) {human} were not provided; "
                "some accounts may be missing."
            )
    return tuple(warnings)


def merge_accounts(result: LoadResult) -> MergeResult:
    """Merge every input, drop exact duplicates (same type, secret, issuer and account), keep order."""
    unique: dict[tuple[str, str, str, str], OtpAccount] = {}
    for account in result.accounts:
        unique.setdefault(account.dedupe_key, account)
    return MergeResult(
        accounts=tuple(unique.values()),
        duplicates=len(result.accounts) - len(unique),
        warnings=result.warnings + check_batches(result.batches),
    )
