"""Core data model: one immutable OTP account."""

from __future__ import annotations

import base64
from dataclasses import dataclass, field

ALGORITHMS = ("SHA1", "SHA256", "SHA512", "MD5")
OTP_TYPES = ("totp", "hotp")
DEFAULT_PERIOD = 30
DEFAULT_DIGITS = 6


def bytes_to_base32(secret: bytes) -> str:
    """Encode raw secret bytes as RFC 4648 Base32 without '=' padding."""
    return base64.b32encode(secret).decode("ascii").rstrip("=")


def base32_to_bytes(secret: str) -> bytes:
    """Decode a Base32 setup key, tolerating spaces, dashes, lowercase and missing padding."""
    cleaned = "".join(secret.split()).replace("-", "").upper().rstrip("=")
    if not cleaned:
        raise ValueError("empty secret")
    padded = cleaned + "=" * (-len(cleaned) % 8)
    try:
        return base64.b32decode(padded)
    except ValueError as exc:  # binascii.Error subclasses ValueError
        raise ValueError(f"invalid Base32 secret: {exc}") from exc


def normalize_secret(secret: str) -> str:
    """Return the canonical form of a Base32 secret (uppercase, no spaces, no padding)."""
    return bytes_to_base32(base32_to_bytes(secret))


def split_label(name: str, issuer: str) -> tuple[str, str]:
    """Split a Google-style 'Issuer:account' name into (issuer, account)."""
    name = name.strip()
    issuer = issuer.strip()
    if ":" in name:
        prefix, rest = name.split(":", 1)
        prefix, rest = prefix.strip(), rest.strip()
        if not issuer:
            return prefix, rest
        if prefix.lower() == issuer.lower():
            return issuer, rest
    return issuer, name


@dataclass(frozen=True)
class OtpAccount:
    """A single TOTP/HOTP account. Immutable: use dataclasses.replace for changes."""

    secret: str  # Base32, no padding
    account: str = ""
    issuer: str = ""
    type: str = "totp"
    algorithm: str = "SHA1"
    digits: int = DEFAULT_DIGITS
    period: int = DEFAULT_PERIOD
    counter: int = 0
    source: str | None = field(default=None, compare=False)

    def __post_init__(self) -> None:
        if not self.secret:
            raise ValueError("account has an empty secret")
        if self.type not in OTP_TYPES:
            raise ValueError(f"unsupported OTP type: {self.type!r}")
        if self.algorithm not in ALGORITHMS:
            raise ValueError(f"unsupported algorithm: {self.algorithm!r}")
        if self.digits not in (6, 7, 8):
            raise ValueError(f"unsupported digit count: {self.digits!r}")
        if self.period <= 0:
            raise ValueError(f"invalid period: {self.period!r}")

    @property
    def dedupe_key(self) -> tuple[str, str, str, str]:
        return (self.type, self.secret, self.issuer.lower(), self.account.lower())

    @property
    def display_name(self) -> str:
        if self.issuer and self.account:
            return f"{self.issuer} ({self.account})"
        return self.issuer or self.account or "Unnamed account"

    def to_dict(self) -> dict:
        from .otpauth import build_uri  # local import avoids a cycle

        return {
            "issuer": self.issuer,
            "account": self.account,
            "secret": self.secret,
            "type": self.type,
            "algorithm": self.algorithm,
            "digits": self.digits,
            "period": self.period,
            "counter": self.counter,
            "uri": build_uri(self),
        }
