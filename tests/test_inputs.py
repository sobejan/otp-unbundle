from __future__ import annotations

import json
from pathlib import Path

import pytest

from otp_unbundle.exporter import build_files, slugify, write_directory, write_encrypted_zip
from otp_unbundle.importers import EncryptedExportError, import_json_text
from otp_unbundle.inputs import load_input, load_inputs, merge_accounts
from otp_unbundle.migration import build_migration_uri
from otp_unbundle.otpauth import build_uri
from otp_unbundle.sample import SAMPLE_ACCOUNTS, sample_migration_uris, write_samples

# --- multi-batch merging -------------------------------------------------------


def test_merges_batches_and_dedupes(accounts) -> None:
    first = build_migration_uri(accounts[:3], batch_size=2, batch_index=0, batch_id=9)
    second = build_migration_uri(accounts[2:], batch_size=2, batch_index=1, batch_id=9)
    merged = merge_accounts(load_inputs([first, second, first]))
    assert merged.accounts == accounts
    assert merged.duplicates == 4  # accounts[2] twice, plus the repeated first batch (3)
    assert merged.warnings == ()


def test_warns_about_missing_batch(accounts) -> None:
    only_first = build_migration_uri(accounts[:2], batch_size=3, batch_index=0, batch_id=5)
    merged = merge_accounts(load_inputs([only_first]))
    assert len(merged.warnings) == 1
    assert "2, 3" in merged.warnings[0]


def test_plain_otpauth_uri_and_migration_uri_mix(accounts) -> None:
    merged = merge_accounts(load_inputs([build_uri(accounts[0]), build_migration_uri(accounts[1:])]))
    assert merged.accounts == accounts


def test_text_file_with_uris(tmp_path: Path, accounts) -> None:
    path = tmp_path / "uris.txt"
    path.write_text("# my export\n" + "\n".join(build_uri(a) for a in accounts) + "\n\n")
    assert load_input(str(path)).accounts == accounts


def test_bad_inputs_become_errors_not_crashes(tmp_path: Path) -> None:
    result = load_inputs(["otpauth://totp/x", "does-not-exist.png", "otpauth-migration://offline?data=%%%"])
    assert len(result.errors) == 3
    assert result.accounts == ()


# --- QR images (round trip through real QR encode + decode) --------------------


def test_reads_multiple_qr_codes_from_one_image(tmp_path: Path) -> None:
    write_samples(tmp_path)
    merged = merge_accounts(load_input(str(tmp_path / "sample-export-both-qr-codes.png")))
    assert merged.accounts == SAMPLE_ACCOUNTS
    assert merged.warnings == ()


def test_reads_single_export_qr(tmp_path: Path) -> None:
    write_samples(tmp_path)
    result = load_input(str(tmp_path / "sample-export-1-of-2.png"))
    assert result.accounts == SAMPLE_ACCOUNTS[:3]
    assert "not provided" in merge_accounts(result).warnings[0]


def test_sample_uris_decode_to_sample_accounts() -> None:
    assert merge_accounts(load_inputs(list(sample_migration_uris()))).accounts == SAMPLE_ACCOUNTS


# --- other app exports ------------------------------------------------------------


def test_aegis_plain_json(accounts) -> None:
    entries = [
        {
            "type": a.type,
            "name": a.account,
            "issuer": a.issuer,
            "info": {
                "secret": a.secret,
                "algo": a.algorithm,
                "digits": a.digits,
                "period": a.period,
                "counter": a.counter,
            },
        }
        for a in accounts
    ] + [{"type": "steam", "name": "skip me", "issuer": "Steam", "info": {"secret": "JBSWY3DPEHPK3PXP"}}]
    data = {"version": 1, "header": {"slots": None, "params": None}, "db": {"version": 2, "entries": entries}}
    found, warnings = import_json_text(json.dumps(data), "aegis.json")
    assert tuple(found) == accounts
    assert len(warnings) == 1 and "steam" in warnings[0]


def test_aegis_encrypted_is_explained() -> None:
    data = {"header": {"slots": [{}]}, "db": "base64-ciphertext"}
    with pytest.raises(EncryptedExportError):
        import_json_text(json.dumps(data), "aegis.json")


def test_2fas_json(accounts) -> None:
    services = [
        {
            "name": a.issuer or "Service",
            "secret": a.secret,
            "otp": {
                "account": a.account,
                "issuer": a.issuer,
                "digits": a.digits,
                "period": a.period,
                "algorithm": a.algorithm,
                "tokenType": a.type.upper(),
                "counter": a.counter,
            },
        }
        for a in accounts[:3]
    ]
    found, warnings = import_json_text(json.dumps({"schemaVersion": 4, "services": services}), "x.2fas")
    assert tuple(found) == accounts[:3] and warnings == []


def test_authy_style_list(accounts) -> None:
    items = [
        {"name": f"{a.issuer}:{a.account}", "secret": a.secret, "digits": a.digits} for a in accounts[:1]
    ]
    found, _ = import_json_text(json.dumps(items), "authy.json")
    assert found[0].secret == accounts[0].secret
    assert (found[0].issuer, found[0].account) == ("Example Co", "user@example.com")


def test_generic_json_with_uris(accounts) -> None:
    found, _ = import_json_text(
        json.dumps({"items": [{"login": {"totp": build_uri(accounts[0])}}]}), "bw.json"
    )
    assert tuple(found) == accounts[:1]


# --- export ----------------------------------------------------------------------


def test_build_files_layout(accounts) -> None:
    files = build_files(accounts)
    assert "01-example-co-user-example-com/qr.png" in files
    assert files["01-example-co-user-example-com/qr.png"].startswith(b"\x89PNG")
    assert b"<svg" in files["02-widget-inc-user/qr.svg"]
    assert files["03-counter-ltd-user/uri.txt"].decode().strip() == build_uri(accounts[2])
    rows = json.loads(files["accounts.json"])
    assert [r["secret"] for r in rows] == [a.secret for a in accounts]
    assert files["accounts.csv"].decode().splitlines()[0].startswith("issuer,account,secret")


def test_write_directory_refuses_non_empty(tmp_path: Path, accounts) -> None:
    files = build_files(accounts[:1])
    write_directory(files, tmp_path / "out")
    assert ((tmp_path / "out" / "accounts.csv").stat().st_mode & 0o777) == 0o600
    with pytest.raises(FileExistsError):
        write_directory(files, tmp_path / "out")
    write_directory(files, tmp_path / "out", force=True)


def test_encrypted_zip_needs_password(tmp_path: Path, accounts) -> None:
    import pyzipper

    path = write_encrypted_zip(build_files(accounts[:1]), tmp_path / "out.zip", "correct horse")
    with pyzipper.AESZipFile(path) as archive:
        with pytest.raises(RuntimeError):
            archive.read("accounts.csv")
        archive.setpassword(b"correct horse")
        assert archive.read("accounts.csv").startswith(b"issuer,")


def test_slugify() -> None:
    assert slugify("Ünïcode Bank: me@x.com") == "unicode-bank-me-x-com"
    assert slugify("!!!") == "account"


def test_errors_never_echo_the_secret() -> None:
    uri = "otpauth://totp/Example:me?secret=NOT*BASE32*SECRET"
    errors = load_input(uri).errors
    assert errors and "NOT*BASE32" not in errors[0]
    errors = load_input("otpauth-migration://offline?data=%%%SECRETDATA").errors
    assert errors and "SECRETDATA" not in errors[0]
