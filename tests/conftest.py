"""Shared fixtures. Every secret here is a generated dummy: never put real secrets in this folder."""

from __future__ import annotations

import pytest

from otp_unbundle.models import OtpAccount, bytes_to_base32


def dummy_secret(label: str) -> str:
    return bytes_to_base32(f"test-only-{label}".encode("ascii").ljust(20, b"x")[:20])


@pytest.fixture
def accounts() -> tuple[OtpAccount, ...]:
    return (
        OtpAccount(secret=dummy_secret("a"), issuer="Example Co", account="user@example.com"),
        OtpAccount(
            secret=dummy_secret("b"), issuer="Widget Inc", account="user", algorithm="SHA512", digits=8
        ),
        OtpAccount(secret=dummy_secret("c"), issuer="Counter Ltd", account="user", type="hotp", counter=42),
        OtpAccount(secret=dummy_secret("d"), issuer="", account="no-issuer@example.org"),
    )
