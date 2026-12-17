"""otp-unbundle command line interface."""

from __future__ import annotations

import argparse
import getpass
import shlex
import sys
from collections.abc import Sequence
from pathlib import Path

from rich.console import Console
from rich.markup import escape
from rich.table import Table
from rich.text import Text

from . import __version__
from .exporter import build_files, write_directory, write_encrypted_zip
from .inputs import MergeResult, load_inputs, merge_accounts
from .models import OtpAccount
from .otpauth import build_uri
from .qrgen import qr_terminal
from .sample import write_samples
from .totp import current_code, seconds_left

console = Console()
err = Console(stderr=True)

SECRET_WARNING = (
    "WARNING: this output contains your 2FA secrets. Anyone who sees these files or this screen "
    "can generate your codes. Import them, verify, then delete the output."
)


def _load(inputs: Sequence[str]) -> MergeResult | None:
    loaded = load_inputs(inputs)
    for message in loaded.errors:
        err.print(f"[red]error:[/red] {message}", highlight=False)
    merged = merge_accounts(loaded)
    for message in merged.warnings:
        err.print(f"[yellow]warning:[/yellow] {message}", highlight=False)
    if not merged.accounts:
        err.print("[bold red]No accounts found.[/bold red]")
        return None
    if merged.duplicates:
        err.print(f"[dim]Merged {merged.duplicates} duplicate account(s).[/dim]")
    return merged


def _code_cell(account: OtpAccount) -> Text:
    code = current_code(account)
    if account.type == "hotp":
        return Text(f"{code} (counter {account.counter})", style="bold cyan")
    return Text.assemble((code, "bold green"), (f" {seconds_left(account):>2}s", "dim"))


def accounts_table(accounts: Sequence[OtpAccount], show_code: bool) -> Table:
    table = Table(title=f"{len(accounts)} account(s)", header_style="bold", title_style="bold")
    table.add_column("#", justify="right", style="dim")
    table.add_column("Issuer", style="bold", overflow="fold")
    table.add_column("Account", overflow="fold")
    key_width = max((len(a.secret) for a in accounts), default=16)
    table.add_column("Setup key", style="yellow", no_wrap=True, min_width=key_width)
    table.add_column("Type")
    table.add_column("Algorithm")
    table.add_column("Digits", justify="right")
    table.add_column("Period", justify="right")
    if show_code:
        table.add_column("Code now")
    for index, account in enumerate(accounts, 1):
        row = [
            str(index),
            account.issuer or "-",
            account.account or "-",
            account.secret,
            account.type.upper(),
            account.algorithm,
            str(account.digits),
            f"{account.period}s" if account.type == "totp" else "-",
        ]
        table.add_row(*row, *([_code_cell(account)] if show_code else []))
    return table


def show_qr_walkthrough(accounts: Sequence[OtpAccount], show_code: bool) -> None:
    """Show one scannable QR at a time; Enter moves on, q quits."""
    interactive = sys.stdin.isatty() and sys.stdout.isatty()
    for index, account in enumerate(accounts, 1):
        if interactive:
            console.clear()
        console.rule(f"[bold]{index}/{len(accounts)}  {account.display_name}")
        console.print(Text(qr_terminal(build_uri(account)), style="bright_white on black"))
        console.print(
            f"Setup key: [yellow]{account.secret}[/yellow]  ({account.type.upper()}, "
            f"{account.algorithm}, {account.digits} digits)",
            highlight=False,
        )
        if show_code:
            console.print(Text("Code now:  ").append(_code_cell(account)))
        if interactive and index < len(accounts):
            answer = console.input("[dim]Scan it, then press Enter for the next account (q to quit): [/dim]")
            if answer.strip().lower() == "q":
                break
    if interactive:
        console.input("[dim]Done. Press Enter to clear the screen.[/dim]")
        console.clear()


def cmd_decode(args: argparse.Namespace) -> int:
    merged = _load(args.inputs)
    if merged is None:
        return 1
    err.print(f"[bold red]{SECRET_WARNING}[/bold red]")
    if args.show_qr:
        show_qr_walkthrough(merged.accounts, args.current_code)
    else:
        console.print(accounts_table(merged.accounts, args.current_code))
    return 0


def _ask_password() -> str:
    first = getpass.getpass("Zip password: ")
    if getpass.getpass("Repeat password: ") != first:
        raise ValueError("passwords do not match")
    if len(first) < 8:
        raise ValueError("use a password of at least 8 characters")
    return first


def cmd_export(args: argparse.Namespace) -> int:
    merged = _load(args.inputs)
    if merged is None:
        return 1
    files = build_files(merged.accounts, hide_names=args.encrypt)
    out = Path(args.out).expanduser()
    try:
        if args.encrypt:
            zip_path = out if out.suffix.lower() == ".zip" else out.with_suffix(".zip")
            target = write_encrypted_zip(files, zip_path, _ask_password(), force=args.force)
            what = "encrypted zip (AES-256)"
        else:
            target = write_directory(files, out, force=args.force)
            what = "folder"
    except (FileExistsError, ValueError, OSError) as exc:
        err.print(f"[red]error:[/red] {escape(str(exc))}")
        return 1
    console.print(f"Wrote {len(merged.accounts)} account(s) to {what}: [bold]{escape(str(target))}[/bold]")
    err.print(f"[bold red]{SECRET_WARNING}[/bold red]")
    if not args.encrypt:
        delete = escape(f"rm -rf -- {shlex.quote(str(target))}")
        err.print(
            f"[red]Never commit or sync this folder. Delete it with:[/red] [bold]{delete}[/bold]",
            highlight=False,
            soft_wrap=True,  # no hard line breaks inside a command meant to be copied
        )
    if args.show_qr:
        show_qr_walkthrough(merged.accounts, args.current_code)
    elif args.current_code:
        console.print(accounts_table(merged.accounts, True))
    return 0


def cmd_sample(args: argparse.Namespace) -> int:
    for path in write_samples(Path(args.out).expanduser()):
        console.print(f"wrote {path}", soft_wrap=True, highlight=False)
    console.print(
        "These use fake secrets. Try: [bold]otp-unbundle decode "
        f"{Path(args.out) / 'sample-export-both-qr-codes.png'} --current-code[/bold]"
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="otp-unbundle",
        description="Split Google Authenticator export QR codes into individual 2FA accounts. Fully offline.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    inputs_help = (
        "export QR images (PNG/JPG/HEIC), otpauth-migration:// or otpauth:// URIs, "
        "text files of URIs, Aegis/2FAS/Authy JSON, or - for stdin"
    )

    def add_common(p: argparse.ArgumentParser) -> None:
        p.add_argument("inputs", nargs="+", help=inputs_help)
        p.add_argument("--show-qr", action="store_true", help="show each QR in the terminal, one at a time")
        p.add_argument("--current-code", action="store_true", help="show the live code to verify each secret")

    decode = sub.add_parser("decode", help="print every account and its setup key")
    add_common(decode)
    decode.set_defaults(func=cmd_decode)

    export = sub.add_parser("export", help="write one folder per account with qr.png, qr.svg, uri.txt")
    add_common(export)
    export.add_argument("--out", default="out", help="output folder (default: ./out)")
    export.add_argument("--encrypt", action="store_true", help="write a password-protected AES zip instead")
    export.add_argument("--force", action="store_true", help="overwrite an existing output")
    export.set_defaults(func=cmd_export)

    sample = sub.add_parser("sample", help="write sample export QR codes with fake secrets to try the tool")
    sample.add_argument("--out", default="sample", help="output folder (default: ./sample)")
    sample.set_defaults(func=cmd_sample)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except KeyboardInterrupt:
        err.print("\n[dim]Interrupted.[/dim]")
        return 130
    except ValueError as exc:
        err.print(f"[red]error:[/red] {escape(str(exc))}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
