from __future__ import annotations

import base64
from urllib.parse import quote

import pytest

from otp_unbundle.migration import (
    build_migration_uri,
    build_payload,
    decode_base64_data,
    extract_data_param,
    parse_migration_uri,
    parse_payload,
)
from otp_unbundle.models import base32_to_bytes, bytes_to_base32
from otp_unbundle.protobuf import ProtobufError, encode_field, encode_varint, iter_fields, read_varint

# --- protobuf ---------------------------------------------------------------


@pytest.mark.parametrize("value", [0, 1, 127, 128, 300, 2**31, 2**63 - 1])
def test_varint_round_trip(value: int) -> None:
    assert read_varint(encode_varint(value), 0) == (value, len(encode_varint(value)))


def test_iter_fields_reads_varint_and_bytes() -> None:
    blob = encode_field(1, b"\x01\x02") + encode_field(2, "hi") + encode_field(5, 9)
    assert list(iter_fields(blob)) == [(1, 2, b"\x01\x02"), (2, 2, b"hi"), (5, 0, 9)]


def test_iter_fields_rejects_truncated_data() -> None:
    with pytest.raises(ValueError):
        list(iter_fields(encode_field(1, b"abcdef")[:-2]))


# --- Base32 -----------------------------------------------------------------


def test_bytes_to_base32_has_no_padding() -> None:
    assert bytes_to_base32(b"Hello!") == "JBSWY3DPEE"  # would be JBSWY3DPEE====== padded
    assert "=" not in bytes_to_base32(bytes(range(7)))


def test_base32_round_trip_tolerates_formatting() -> None:
    raw = b"\x00\xffdummy-bytes"
    key = bytes_to_base32(raw)
    messy = " ".join(key[i : i + 4] for i in range(0, len(key), 4)).lower()
    assert base32_to_bytes(messy) == raw


def test_base32_rejects_garbage() -> None:
    with pytest.raises(ValueError):
        base32_to_bytes("not base32 !!!")


# --- MigrationPayload decoding ---------------------------------------------


def test_decodes_every_field(accounts) -> None:
    batch = parse_migration_uri(build_migration_uri(accounts, batch_size=3, batch_index=1, batch_id=77))
    assert batch.accounts == accounts
    assert (batch.version, batch.batch_size, batch.batch_index, batch.batch_id) == (1, 3, 1, 77)
    hotp = batch.accounts[2]
    assert (hotp.type, hotp.counter) == ("hotp", 42)
    assert (batch.accounts[1].algorithm, batch.accounts[1].digits) == ("SHA512", 8)


def test_secret_bytes_become_unpadded_base32(accounts) -> None:
    batch = parse_payload(build_payload(accounts[:1]))
    assert batch.accounts[0].secret == accounts[0].secret
    assert "=" not in batch.accounts[0].secret


def test_handwritten_payload_matches_google_schema() -> None:
    """Build the protobuf by hand, field by field, as Google Authenticator does."""
    secret = b"dummy-secret-bytes!!"
    otp = b"".join(
        [
            encode_field(1, secret),
            encode_field(2, "Example:me@example.com"),
            encode_field(3, "Example"),
            encode_field(4, 2),  # SHA256
            encode_field(5, 2),  # EIGHT digits
            encode_field(6, 2),  # TOTP
        ]
    )
    payload = encode_field(1, otp) + encode_field(2, 1) + encode_field(3, 1)
    (account,) = parse_payload(payload).accounts
    assert account.issuer == "Example"
    assert account.account == "me@example.com"  # "Issuer:" prefix stripped
    assert account.secret == base64.b32encode(secret).decode().rstrip("=")
    assert (account.algorithm, account.digits, account.type, account.period) == ("SHA256", 8, "totp", 30)


def test_unspecified_enums_fall_back_to_defaults() -> None:
    payload = encode_field(1, encode_field(1, b"0123456789") + encode_field(2, "plain"))
    (account,) = parse_payload(payload).accounts
    assert (account.algorithm, account.digits, account.type) == ("SHA1", 6, "totp")


def test_empty_payload_is_rejected() -> None:
    with pytest.raises(ValueError, match="no accounts"):
        parse_payload(encode_field(2, 1))


# --- URL encoding pitfalls ---------------------------------------------------


def _payload_with_plus_and_slash(accounts) -> tuple[tuple, str]:
    """A payload whose Base64 contains '+' and '/' so every encoding path is exercised."""
    from otp_unbundle.models import OtpAccount

    extra = OtpAccount(secret=bytes_to_base32(bytes(range(200, 256)) * 2), issuer="Bytes", account="edge")
    batch = accounts + (extra,)
    data = base64.b64encode(build_payload(batch)).decode()
    assert "+" in data and "/" in data
    return batch, data


@pytest.mark.parametrize(
    "transform",
    [
        lambda d: quote(d, safe=""),  # properly percent-encoded (what Google produces)
        lambda d: d,  # raw, unescaped Base64 pasted by hand
        lambda d: d.replace("+", " "),  # '+' mangled into spaces by a form decoder
        lambda d: quote(d, safe="").replace("%2B", "+"),  # partially encoded
        lambda d: d.rstrip("="),  # padding stripped
        lambda d: d.replace("+", "-").replace("/", "_"),  # URL-safe alphabet
    ],
)
def test_data_param_survives_common_mangling(accounts, transform) -> None:
    batch, data = _payload_with_plus_and_slash(accounts)
    uri = f"otpauth-migration://offline?data={transform(data)}"
    assert parse_migration_uri(uri).accounts == batch


def test_extract_data_param_keeps_plus_signs() -> None:
    raw = "ab+c%2Fd%3D%3D"
    assert extract_data_param(f"otpauth-migration://offline?data={raw}&x=1") == raw
    assert decode_base64_data(raw) == base64.b64decode("ab+c/d==")


def test_missing_data_param_is_an_error() -> None:
    with pytest.raises(ValueError, match="data="):
        parse_migration_uri("otpauth-migration://offline?foo=bar")


# --- protobuf edge cases ----------------------------------------------------------


def test_iter_fields_skips_fixed64_and_fixed32() -> None:
    fixed64 = encode_varint(9 << 3 | 1) + bytes(8)
    fixed32 = encode_varint(10 << 3 | 5) + bytes(4)
    blob = fixed64 + encode_field(1, b"x") + fixed32 + encode_field(2, 7)
    assert list(iter_fields(blob)) == [(1, 2, b"x"), (2, 0, 7)]


@pytest.mark.parametrize(
    "blob",
    [
        encode_varint(9 << 3 | 1) + bytes(7),  # fixed64 cut short
        encode_varint(10 << 3 | 5) + bytes(3),  # fixed32 cut short
        encode_varint(0 << 3 | 0) + b"\x01",  # field number 0
        encode_varint(1 << 3 | 3),  # start-group wire type
        encode_varint(1 << 3 | 0) + b"\xff" * 10,  # varint longer than 64 bits
        encode_varint(1 << 3 | 0) + b"\x80",  # varint without its last byte
    ],
    ids=["fixed64", "fixed32", "field-0", "group", "long-varint", "cut-varint"],
)
def test_iter_fields_rejects_malformed_input(blob: bytes) -> None:
    with pytest.raises(ProtobufError):
        list(iter_fields(blob))


def test_encode_handles_negative_and_bool() -> None:
    assert read_varint(encode_varint(-1), 0)[0] == 2**64 - 1
    assert encode_field(3, True) == encode_field(3, 1)


def test_corrupt_payload_is_a_value_error() -> None:
    with pytest.raises(ValueError, match="corrupt"):
        parse_payload(encode_field(1, b"\x0a\x05ab"))  # inner secret claims 5 bytes, has 2


def test_account_without_secret_is_rejected() -> None:
    with pytest.raises(ValueError, match="empty secret"):
        parse_payload(encode_field(1, encode_field(2, "Example:me")))


def test_non_migration_uri_is_rejected() -> None:
    with pytest.raises(ValueError):
        parse_migration_uri("otpauth://totp/x?secret=JBSWY3DPEHPK3PXP")


def test_batches_with_different_ids_are_checked_separately(accounts) -> None:
    from otp_unbundle.inputs import load_inputs, merge_accounts

    uris = [
        build_migration_uri(accounts[:1], batch_size=2, batch_index=0, batch_id=1),
        build_migration_uri(accounts[1:2], batch_size=2, batch_index=1, batch_id=1),
        build_migration_uri(accounts[2:3], batch_size=3, batch_index=1, batch_id=2),
    ]
    warnings = merge_accounts(load_inputs(uris)).warnings
    assert len(warnings) == 1
    assert "Export 2 has 3 QR codes" in warnings[0] and "1, 3" in warnings[0]
