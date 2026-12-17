"""Parse and build standard otpauth:// URIs (Key Uri Format)."""

from __future__ import annotations

from urllib.parse import parse_qsl, quote, unquote, urlsplit

from .models import ALGORITHMS, DEFAULT_DIGITS, DEFAULT_PERIOD, OtpAccount, normalize_secret, split_label

SCHEME = "otpauth"
LABEL_SAFE = "@+"  # keep e-mail addresses readable in labels


def _query_params(query: str) -> dict[str, str]:
    """Parse a query string without turning '+' into ' ' (Base32 never has '+', labels might)."""
    pairs = parse_qsl(query.replace("+", "%2B"), keep_blank_values=True)
    return {key.lower(): value for key, value in pairs}


def _parse_label(raw_label: str, issuer_param: str) -> tuple[str, str]:
    """Split the label on its literal ':' before unquoting, so an escaped %3A inside a name survives."""
    if ":" in raw_label:
        label_issuer, account = (unquote(part).strip() for part in raw_label.split(":", 1))
        return (issuer_param or label_issuer).strip(), account
    return split_label(unquote(raw_label), issuer_param)


def parse_uri(uri: str, source: str | None = None) -> OtpAccount:
    """Parse one otpauth://totp/... or otpauth://hotp/... URI."""
    parts = urlsplit(uri.strip())
    if parts.scheme.lower() != SCHEME:
        raise ValueError("not an otpauth:// URI")
    otp_type = parts.netloc.lower()
    if otp_type not in ("totp", "hotp"):
        raise ValueError(f"unsupported OTP type in URI: {otp_type!r}")

    params = _query_params(parts.query)
    secret = params.get("secret", "")
    if not secret:
        raise ValueError("otpauth URI has no secret")

    issuer, account = _parse_label(parts.path.lstrip("/"), params.get("issuer", ""))

    algorithm = params.get("algorithm", "SHA1").upper().replace("-", "")
    if algorithm not in ALGORITHMS:
        raise ValueError(f"unsupported algorithm in URI: {algorithm!r}")

    return OtpAccount(
        secret=normalize_secret(secret),
        account=account,
        issuer=issuer,
        type=otp_type,
        algorithm=algorithm,
        digits=int(params.get("digits") or DEFAULT_DIGITS),
        period=int(params.get("period") or DEFAULT_PERIOD),
        counter=int(params.get("counter") or 0),
        source=source,
    )


def build_label(account: OtpAccount) -> str:
    name = quote(account.account, safe=LABEL_SAFE)
    if account.issuer:
        return f"{quote(account.issuer, safe=LABEL_SAFE)}:{name}"
    return name


def build_uri(account: OtpAccount) -> str:
    """Build a standard otpauth:// URI that any authenticator app can import."""
    params = [("secret", account.secret)]
    if account.issuer:
        params.append(("issuer", account.issuer))
    params.append(("algorithm", account.algorithm))
    params.append(("digits", str(account.digits)))
    if account.type == "hotp":
        params.append(("counter", str(account.counter)))
    else:
        params.append(("period", str(account.period)))
    query = "&".join(f"{key}={quote(value, safe='')}" for key, value in params)
    return f"{SCHEME}://{account.type}/{build_label(account)}?{query}"
