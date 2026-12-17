"""Importers for plain (unencrypted) JSON exports from other authenticator apps.

Supported:
  * Aegis     - plain JSON export (db.entries[])
  * 2FAS      - plain .2fas / JSON export (services[])
  * Authy     - Authy has no official export. Community extraction tools emit
                either a list of {name, secret, digits, ...} objects or
                otpauth:// URIs; both shapes are accepted here.
  * Generic   - any JSON list/object holding otpauth:// strings.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from typing import Any, Callable

from .models import DEFAULT_DIGITS, DEFAULT_PERIOD, OtpAccount, normalize_secret, split_label
from .otpauth import parse_uri


class EncryptedExportError(ValueError):
    """The export is encrypted; ask the user to re-export without a password."""


def _algo(value: Any) -> str:
    text = str(value or "SHA1").upper().replace("-", "")
    return text if text in ("SHA1", "SHA256", "SHA512", "MD5") else "SHA1"


def _account(source: str, **kwargs: Any) -> OtpAccount:
    issuer, account = split_label(str(kwargs.pop("name", "") or ""), str(kwargs.pop("issuer", "") or ""))
    return OtpAccount(
        secret=normalize_secret(str(kwargs["secret"])),
        account=account,
        issuer=issuer,
        type=str(kwargs.get("type") or "totp").lower(),
        algorithm=_algo(kwargs.get("algorithm")),
        digits=int(kwargs.get("digits") or DEFAULT_DIGITS),
        period=int(kwargs.get("period") or DEFAULT_PERIOD),
        counter=int(kwargs.get("counter") or 0),
        source=source,
    )


def _collect(
    items: Iterable[Any], convert: Callable[[Any], OtpAccount], label: str
) -> tuple[list[OtpAccount], list[str]]:
    accounts: list[OtpAccount] = []
    warnings: list[str] = []
    for index, item in enumerate(items):
        try:
            accounts.append(convert(item))
        except (KeyError, TypeError, ValueError) as exc:
            warnings.append(f"{label}: skipped entry #{index + 1}: {exc}")
    return accounts, warnings


def import_aegis(data: dict, source: str) -> tuple[list[OtpAccount], list[str]]:
    db = data.get("db")
    if isinstance(db, str):
        raise EncryptedExportError("this Aegis export is encrypted; export again with encryption turned off")

    def convert(entry: dict) -> OtpAccount:
        otp_type = str(entry.get("type", "totp")).lower()
        if otp_type not in ("totp", "hotp"):
            raise ValueError(f"type {otp_type!r} is not a standard TOTP/HOTP account")
        info = entry["info"]
        return _account(
            source,
            name=entry.get("name", ""),
            issuer=entry.get("issuer", ""),
            secret=info["secret"],
            type=otp_type,
            algorithm=info.get("algo"),
            digits=info.get("digits"),
            period=info.get("period"),
            counter=info.get("counter"),
        )

    return _collect(db["entries"], convert, "Aegis")


def import_2fas(data: dict, source: str) -> tuple[list[OtpAccount], list[str]]:
    if data.get("servicesEncrypted") and not data.get("services"):
        raise EncryptedExportError("this 2FAS export is encrypted; export again without a password")

    def convert(service: dict) -> OtpAccount:
        otp = service.get("otp", {})
        otp_type = str(otp.get("tokenType", "TOTP")).lower()
        if otp_type not in ("totp", "hotp"):
            raise ValueError(f"type {otp_type!r} is not a standard TOTP/HOTP account")
        return _account(
            source,
            name=otp.get("account") or otp.get("label") or "",
            issuer=otp.get("issuer") or service.get("name", ""),
            secret=service["secret"],
            type=otp_type,
            algorithm=otp.get("algorithm"),
            digits=otp.get("digits"),
            period=otp.get("period"),
            counter=otp.get("counter"),
        )

    return _collect(data["services"], convert, "2FAS")


def _find_uris(node: Any) -> list[str]:
    if isinstance(node, str):
        return [node] if node.strip().lower().startswith("otpauth://") else []
    if isinstance(node, dict):
        return [uri for value in node.values() for uri in _find_uris(value)]
    if isinstance(node, list):
        return [uri for value in node for uri in _find_uris(value)]
    return []


def import_generic(data: Any, source: str) -> tuple[list[OtpAccount], list[str]]:
    """Authy-style lists of {name, secret, digits} plus any JSON containing otpauth:// URIs."""
    if isinstance(data, list) and data and all(isinstance(i, dict) and "secret" in i for i in data):

        def convert(item: dict) -> OtpAccount:
            return _account(
                source,
                name=item.get("name") or item.get("account") or item.get("label") or "",
                issuer=item.get("issuer", ""),
                secret=item["secret"],
                type=item.get("type"),
                algorithm=item.get("algorithm"),
                digits=item.get("digits"),
                period=item.get("period"),
                counter=item.get("counter"),
            )

        return _collect(data, convert, "JSON")

    uris = _find_uris(data)
    if not uris:
        raise ValueError(
            "no accounts found in this JSON file (expected Aegis, 2FAS, Authy-style or otpauth:// URIs)"
        )
    return _collect(uris, lambda uri: parse_uri(uri, source), "JSON")


def import_json_text(text: str, source: str) -> tuple[list[OtpAccount], list[str]]:
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValueError(f"not valid JSON: {exc}") from exc
    if isinstance(data, dict) and isinstance(data.get("db"), (dict, str)) and "header" in data:
        return import_aegis(data, source)
    if isinstance(data, dict) and ("services" in data or "servicesEncrypted" in data):
        return import_2fas(data, source)
    return import_generic(data, source)
