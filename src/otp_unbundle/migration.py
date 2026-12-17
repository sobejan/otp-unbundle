"""Decode (and encode) Google Authenticator otpauth-migration:// export payloads.

Schema (from Google Authenticator's MigrationPayload):

    message MigrationPayload {
      enum Algorithm  { UNSPECIFIED = 0; SHA1 = 1; SHA256 = 2; SHA512 = 3; MD5 = 4; }
      enum DigitCount { UNSPECIFIED = 0; SIX = 1; EIGHT = 2; }
      enum OtpType    { UNSPECIFIED = 0; HOTP = 1; TOTP = 2; }
      message OtpParameters {
        bytes secret = 1; string name = 2; string issuer = 3;
        Algorithm algorithm = 4; DigitCount digits = 5; OtpType type = 6; int64 counter = 7;
      }
      repeated OtpParameters otp_parameters = 1;
      int32 version = 2; int32 batch_size = 3; int32 batch_index = 4; int32 batch_id = 5;
    }
"""

from __future__ import annotations

import base64
import binascii
import re
from dataclasses import dataclass
from urllib.parse import quote, unquote, urlsplit

from .models import OtpAccount, base32_to_bytes, bytes_to_base32, split_label
from .protobuf import ProtobufError, encode_field, iter_fields

SCHEME = "otpauth-migration"

ALGORITHM_BY_ENUM = {0: "SHA1", 1: "SHA1", 2: "SHA256", 3: "SHA512", 4: "MD5"}
ENUM_BY_ALGORITHM = {"SHA1": 1, "SHA256": 2, "SHA512": 3, "MD5": 4}
DIGITS_BY_ENUM = {0: 6, 1: 6, 2: 8}
ENUM_BY_DIGITS = {6: 1, 8: 2}
TYPE_BY_ENUM = {0: "totp", 1: "hotp", 2: "totp"}
ENUM_BY_TYPE = {"hotp": 1, "totp": 2}

_DATA_PARAM = re.compile(r"(?:^|[?&])data=([^&#]*)", re.IGNORECASE)


@dataclass(frozen=True)
class MigrationBatch:
    """One decoded export QR code."""

    accounts: tuple[OtpAccount, ...]
    version: int = 0
    batch_size: int = 1
    batch_index: int = 0
    batch_id: int = 0


def is_migration_uri(text: str) -> bool:
    return text.strip().lower().startswith(SCHEME + ":")


def extract_data_param(uri: str) -> str:
    """Pull the raw (still percent-encoded) data= value out of a migration URI.

    We deliberately avoid urllib's parse_qs here: it converts '+' to ' ',
    which corrupts Base64. That is the single most common bug in these tools.
    """
    query = urlsplit(uri.strip()).query
    match = _DATA_PARAM.search(query)
    if not match or not match.group(1):
        raise ValueError("otpauth-migration URI has no data= parameter")
    return match.group(1)


def decode_base64_data(raw: str) -> bytes:
    """Decode the data= value, tolerating every encoding mangling seen in the wild."""
    text = unquote(raw).strip()
    # A '+' that went through form-decoding somewhere becomes a space: put it back.
    text = text.replace(" ", "+").replace("\n", "").replace("\r", "")
    # Accept URL-safe Base64 too.
    text = text.replace("-", "+").replace("_", "/")
    text = text.rstrip("=")
    text += "=" * (-len(text) % 4)
    try:
        return base64.b64decode(text, validate=True)
    except binascii.Error as exc:
        raise ValueError(f"data= is not valid Base64: {exc}") from exc


def _parse_otp_parameters(blob: bytes, source: str | None) -> OtpAccount:
    secret = b""
    name = issuer = ""
    algorithm = digits = otp_type = counter = 0
    for field_no, _wire, value in iter_fields(blob):
        if field_no == 1 and isinstance(value, bytes):
            secret = value
        elif field_no == 2 and isinstance(value, bytes):
            name = value.decode("utf-8", errors="replace")
        elif field_no == 3 and isinstance(value, bytes):
            issuer = value.decode("utf-8", errors="replace")
        elif field_no == 4 and isinstance(value, int):
            algorithm = value
        elif field_no == 5 and isinstance(value, int):
            digits = value
        elif field_no == 6 and isinstance(value, int):
            otp_type = value
        elif field_no == 7 and isinstance(value, int):
            counter = value
    if not secret:
        raise ValueError(f"account {name or issuer or '?'} has an empty secret")
    issuer, account = split_label(name, issuer)
    return OtpAccount(
        secret=bytes_to_base32(secret),
        account=account,
        issuer=issuer,
        type=TYPE_BY_ENUM.get(otp_type, "totp"),
        algorithm=ALGORITHM_BY_ENUM.get(algorithm, "SHA1"),
        digits=DIGITS_BY_ENUM.get(digits, 6),
        counter=counter,
        source=source,
    )


def parse_payload(payload: bytes, source: str | None = None) -> MigrationBatch:
    """Decode raw MigrationPayload protobuf bytes."""
    accounts: list[OtpAccount] = []
    meta = {"version": 0, "batch_size": 1, "batch_index": 0, "batch_id": 0}
    meta_fields = {2: "version", 3: "batch_size", 4: "batch_index", 5: "batch_id"}
    try:
        for field_no, _wire, value in iter_fields(payload):
            if field_no == 1 and isinstance(value, bytes):
                accounts.append(_parse_otp_parameters(value, source))
            elif field_no in meta_fields and isinstance(value, int):
                meta[meta_fields[field_no]] = value
    except ProtobufError as exc:
        raise ValueError(f"export payload is corrupt: {exc}") from exc
    if not accounts:
        raise ValueError("export payload contains no accounts")
    return MigrationBatch(accounts=tuple(accounts), **meta)


def parse_migration_uri(uri: str, source: str | None = None) -> MigrationBatch:
    """Decode an otpauth-migration://offline?data=... URI."""
    if not is_migration_uri(uri):
        raise ValueError("not an otpauth-migration:// URI")
    return parse_payload(decode_base64_data(extract_data_param(uri)), source)


# --- Encoding (used for tests and the sample QR; never needed for real use) ---


def _encode_otp_parameters(account: OtpAccount) -> bytes:
    name = f"{account.issuer}:{account.account}" if account.issuer else account.account
    return b"".join(
        [
            encode_field(1, base32_to_bytes(account.secret)),
            encode_field(2, name),
            encode_field(3, account.issuer),
            encode_field(4, ENUM_BY_ALGORITHM[account.algorithm]),
            encode_field(5, ENUM_BY_DIGITS.get(account.digits, 1)),
            encode_field(6, ENUM_BY_TYPE[account.type]),
            encode_field(7, account.counter),
        ]
    )


def build_payload(
    accounts: list[OtpAccount] | tuple[OtpAccount, ...],
    batch_size: int = 1,
    batch_index: int = 0,
    batch_id: int = 0,
) -> bytes:
    parts = [encode_field(1, _encode_otp_parameters(acc)) for acc in accounts]
    parts += [
        encode_field(2, 1),
        encode_field(3, batch_size),
        encode_field(4, batch_index),
        encode_field(5, batch_id),
    ]
    return b"".join(parts)


def build_migration_uri(
    accounts: list[OtpAccount] | tuple[OtpAccount, ...],
    batch_size: int = 1,
    batch_index: int = 0,
    batch_id: int = 0,
) -> str:
    payload = build_payload(accounts, batch_size, batch_index, batch_id)
    data = base64.b64encode(payload).decode("ascii")
    return f"{SCHEME}://offline?data={quote(data, safe='')}"
