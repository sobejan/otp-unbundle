"""End-to-end CLI runs on the fake sample export."""

from __future__ import annotations

import shlex
from pathlib import Path

import pytest

from otp_unbundle import cli
from otp_unbundle.sample import SAMPLE_ACCOUNTS, sample_migration_uris

SAMPLE_PNG = Path(__file__).resolve().parents[1] / "examples" / "sample-export-both-qr-codes.png"


def test_decode_prints_every_account_and_a_warning(capsys) -> None:
    assert cli.main(["decode", *sample_migration_uris(), "--current-code"]) == 0
    out, err = capsys.readouterr()
    assert all(a.secret in out for a in SAMPLE_ACCOUNTS)
    assert "WARNING" in err


def test_decode_reads_the_sample_image(capsys) -> None:
    assert cli.main(["decode", str(SAMPLE_PNG)]) == 0
    assert "5 account(s)" in capsys.readouterr().out


def test_decode_with_no_accounts_fails(tmp_path: Path, capsys) -> None:
    empty = tmp_path / "empty.txt"
    empty.write_text("nothing here\n")
    assert cli.main(["decode", str(empty)]) == 1
    assert "No accounts found" in " ".join(capsys.readouterr().err.split())


def test_export_quotes_the_delete_hint(tmp_path: Path, capsys) -> None:
    out = tmp_path / "my out [1]"
    assert cli.main(["export", *sample_migration_uris(), "--out", str(out)]) == 0
    err = capsys.readouterr().err
    assert f"rm -rf -- {shlex.quote(str(out))}" in err
    assert (out / "accounts.csv").is_file()


def test_export_refuses_a_non_empty_folder(tmp_path: Path, capsys) -> None:
    (tmp_path / "keep.txt").write_text("x")
    assert cli.main(["export", *sample_migration_uris(), "--out", str(tmp_path)]) == 1
    assert "not empty" in " ".join(capsys.readouterr().err.split())  # rich wraps at the terminal width


def test_encrypted_export_uses_numbered_names(tmp_path: Path, monkeypatch) -> None:
    import pyzipper

    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt="": "correct horse")
    assert cli.main(["export", *sample_migration_uris(), "--out", str(tmp_path / "x"), "--encrypt"]) == 0
    with pyzipper.AESZipFile(tmp_path / "x.zip") as archive:
        names = archive.namelist()
    assert "01/uri.txt" in names
    assert not any("acme" in name for name in names)


def test_encrypted_export_rejects_mismatched_passwords(tmp_path: Path, monkeypatch, capsys) -> None:
    answers = iter(["correct horse", "wrong horse"])
    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt="": next(answers))
    assert cli.main(["export", *sample_migration_uris(), "--out", str(tmp_path / "x"), "--encrypt"]) == 1
    assert "do not match" in " ".join(capsys.readouterr().err.split())


def test_sample_writes_the_example_files(tmp_path: Path) -> None:
    assert cli.main(["sample", "--out", str(tmp_path)]) == 0
    assert (tmp_path / "sample-export-both-qr-codes.png").is_file()


def test_version_flag(capsys) -> None:
    with pytest.raises(SystemExit) as exit_info:
        cli.main(["--version"])
    assert exit_info.value.code == 0
    assert "otp-unbundle" in capsys.readouterr().out


def test_show_qr_prints_each_account_without_a_terminal(capsys) -> None:
    assert cli.main(["decode", *sample_migration_uris(), "--show-qr", "--current-code"]) == 0
    out = capsys.readouterr().out
    assert out.count("Setup key:") == len(SAMPLE_ACCOUNTS)
    assert "█" in out and "Code now:" in out


def test_export_can_show_codes_after_writing(tmp_path: Path, capsys, monkeypatch) -> None:
    monkeypatch.setattr(cli.console, "width", 200)  # keep the table on one line per account
    assert cli.main(["export", *sample_migration_uris(), "--out", str(tmp_path / "o"), "--current-code"]) == 0
    assert "839451" in capsys.readouterr().out  # the sample HOTP account at counter 5
