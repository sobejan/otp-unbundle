from __future__ import annotations

import pyotp
import pytest

from otp_unbundle.models import OtpAccount, split_label
from otp_unbundle.otpauth import build_uri, parse_uri
from otp_unbundle.totp import current_code, seconds_left

# The published RFC 4226 / RFC 6238 test secret "12345678901234567890" in Base32. Not a real key.
RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # gitleaks:allow


def test_build_totp_uri(accounts) -> None:
    uri = build_uri(accounts[0])
    assert uri == (
        f"otpauth://totp/Example%20Co:user@example.com?secret={accounts[0].secret}"
        "&issuer=Example%20Co&algorithm=SHA1&digits=6&period=30"
    )


def test_build_hotp_uri_uses_counter(accounts) -> None:
    uri = build_uri(accounts[2])
    assert uri.startswith("otpauth://hotp/Counter%20Ltd:user?")
    assert "counter=42" in uri and "period" not in uri


def test_build_uri_without_issuer(accounts) -> None:
    uri = build_uri(accounts[3])
    assert uri.startswith("otpauth://totp/no-issuer@example.org?secret=")
    assert "issuer=" not in uri


def test_uri_round_trip(accounts) -> None:
    for account in accounts:
        assert parse_uri(build_uri(account)) == account


def test_uri_is_readable_by_pyotp(accounts) -> None:
    parsed = pyotp.parse_uri(build_uri(accounts[0]))
    assert parsed.secret == accounts[0].secret
    assert parsed.issuer == "Example Co"


def test_special_characters_are_escaped() -> None:
    account = OtpAccount(secret="JBSWY3DPEHPK3PXP", issuer="A&B Co: Ltd", account="me+tag@example.com")
    assert parse_uri(build_uri(account)) == account


def test_parse_uri_accepts_lowercase_spaced_secret() -> None:
    account = parse_uri("otpauth://totp/Foo:bar?secret=jbsw y3dp ehpk 3pxp&issuer=Foo")
    assert account.secret == "JBSWY3DPEHPK3PXP"
    assert (account.issuer, account.account) == ("Foo", "bar")


@pytest.mark.parametrize(
    "uri",
    [
        "https://example.com",
        "otpauth://totp/Foo:bar?issuer=Foo",
        "otpauth://steam/Foo?secret=JBSWY3DPEHPK3PXP",
        "otpauth://totp/Foo?secret=JBSWY3DPEHPK3PXP&algorithm=SHA3",
    ],
)
def test_parse_uri_rejects_bad_input(uri: str) -> None:
    with pytest.raises(ValueError):
        parse_uri(uri)


@pytest.mark.parametrize(
    ("name", "issuer", "expected"),
    [
        ("Issuer:acct", "Issuer", ("Issuer", "acct")),
        ("Issuer:acct", "", ("Issuer", "acct")),
        ("acct", "Issuer", ("Issuer", "acct")),
        ("Other:acct", "Issuer", ("Issuer", "Other:acct")),
    ],
)
def test_split_label(name: str, issuer: str, expected: tuple[str, str]) -> None:
    assert split_label(name, issuer) == expected


def test_current_code_matches_rfc6238_vector() -> None:
    # RFC 6238 test secret "12345678901234567890", T=59 -> 94287082 (SHA1, 8 digits)
    account = OtpAccount(secret=RFC_SECRET, digits=8)
    assert current_code(account, now=59) == "94287082"
    assert seconds_left(account, now=59) == 1


def test_account_validation() -> None:
    with pytest.raises(ValueError):
        OtpAccount(secret="")
    with pytest.raises(ValueError):
        OtpAccount(secret="JBSWY3DPEHPK3PXP", digits=5)


def test_hotp_code_uses_the_stored_counter() -> None:
    # RFC 4226 appendix D: secret "12345678901234567890", counter 5 -> 254676
    account = OtpAccount(secret=RFC_SECRET, type="hotp", counter=5)
    assert current_code(account) == "254676"
    assert seconds_left(account) == 0
