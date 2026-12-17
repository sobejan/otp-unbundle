"""Live one-time codes, so a secret can be checked against the original app before deleting anything."""

from __future__ import annotations

import hashlib
import time

import pyotp

from .models import OtpAccount

DIGESTS = {"SHA1": hashlib.sha1, "SHA256": hashlib.sha256, "SHA512": hashlib.sha512, "MD5": hashlib.md5}


def current_code(account: OtpAccount, now: float | None = None) -> str:
    """Return the current TOTP code, or the HOTP code at the stored counter."""
    digest = DIGESTS[account.algorithm]
    if account.type == "hotp":
        return pyotp.HOTP(account.secret, digits=account.digits, digest=digest).at(account.counter)
    totp = pyotp.TOTP(account.secret, digits=account.digits, digest=digest, interval=account.period)
    return totp.at(int(now if now is not None else time.time()))


def seconds_left(account: OtpAccount, now: float | None = None) -> int:
    if account.type == "hotp":
        return 0
    timestamp = int(now if now is not None else time.time())
    return account.period - timestamp % account.period
