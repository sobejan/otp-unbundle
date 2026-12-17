# otp-unbundle

**Split Google Authenticator export QR codes into individual 2FA accounts, offline.**

Google Authenticator's *Transfer accounts → Export accounts* packs many accounts into `otpauth-migration://offline?data=…` QR codes, and only Google Authenticator can read them. `otp-unbundle` decodes those QR codes and gives you, for **each** account:

1. its **Base32 setup key** (the secret),
2. a standard **`otpauth://totp/…` URI**,
3. its **own QR code** (PNG + SVG) that any authenticator app can scan: Google Authenticator, Authy, 1Password, Bitwarden, Aegis, 2FAS, Microsoft Authenticator, Proton Pass, and so on.

It comes in two forms that work the same way:

| | **Web app** | **CLI** |
|---|---|---|
| Where | [sobejan.github.io/otp-unbundle](https://sobejan.github.io/otp-unbundle/) (or build it and open `web/dist/index.html` locally) | `pipx install .` → `otp-unbundle` |
| Runs | 100% in your browser, zero network requests | 100% on your machine |
| Input | drag & drop, paste screenshot, paste URL, **live webcam scan** | image files, URLs, text/JSON files, stdin |
| Output | account cards with live codes, PNG per account, ZIP of everything | table, terminal QR codes, folders with PNG/SVG/URI, CSV/JSON, encrypted ZIP |

![Web app home](docs/web-app-home-md3.png)

![Decoded accounts in the web app](docs/web-app-accounts-md3.png)

![CLI decode output](docs/cli-decode.svg)

---

## Getting the export QR out of Google Authenticator

1. Open Google Authenticator, tap the menu (**☰** on iOS, **⋮** on Android) and choose **Transfer accounts → Export accounts**.
2. Select the accounts you want and tap **Next**. With more than about 10 accounts, Google splits the export across **several QR codes** ("1 of 3", "2 of 3", …). You need all of them.
3. Get the QR codes to otp-unbundle:
   - **iPhone:** take screenshots.
   - **Android:** screenshots are blocked on that screen. Use the web app's **Camera** tab on a second device (laptop webcam or another phone), or photograph the screen.
4. Feed every QR code in. Batches are merged, duplicates removed, and you get a warning if one of the batch's QR codes is missing.

> Try it first without touching a real account: the repo ships a sample export made of fake accounts in [`examples/`](examples/), and the web app has a **Load sample** button.

---

## Web app

**Use it:** <https://sobejan.github.io/otp-unbundle/>

- **Add your export** from the **Image**, **URL** or **Camera** tab: drop screenshots or photos on the drop zone (several QR codes in one image is fine), paste the `otpauth-migration://` or `otpauth://` URL, or scan live with your webcam (one batch after another, and it tells you which QR code to show next). Aegis / 2FAS / Authy-style JSON exports go in the Image tab too, and you can paste a screenshot anywhere on the page with ⌘V / Ctrl+V.
- **Each account becomes a card** with issuer, account name, its QR code to scan with your new app, and the live code with a countdown bar so you can check it matches (click the code to copy it; HOTP accounts show the next code instead). The setup key is masked until you click Show, and you can copy the key or the full `otpauth://` URI, or download the QR code as a PNG.
- **Show setup keys** reveals every key at once; **Clear** wipes the list.
- **Download all (.zip)** gives the same layout as the CLI: one folder per account with `qr.png`, `qr.svg`, `uri.txt`, plus `accounts.csv` and `accounts.json`.
- Light and dark themes (they follow your system until you pick one with the toggle in the top bar), and a single-column layout on phones. Every control works from the keyboard, and text meets WCAG AA contrast in both themes.

**Why you can trust it with secrets:**

- Everything ships from the same site: one bundled script, one stylesheet and the font files. No tracking, no analytics, nothing loaded from a CDN.
- A strict Content Security Policy (`default-src 'none'; connect-src 'none'; script-src 'self'; …`) means the browser itself **refuses** any network request the page might try to make. There is no `unsafe-inline` and no style exception at all (`style-src 'self'`): all styling is one static stylesheet. The policy is set in [`web/vite.config.js`](web/vite.config.js).
- It works with WiFi off: load the page, switch off your network, then use it. The status indicator in the top bar switches from "Online" to "Offline" when you are.
- Want to skip GitHub Pages entirely? Build it (`cd web && npm ci && npm run build`) and open `web/dist/index.html` straight from disk.

**How it's built:** React 19 with hand-built [Material Design 3](https://m3.material.io) components, bundled by [Vite](https://vite.dev) as a classic script so the page also runs from `file://`. The colour scheme is generated at build time from one seed colour with [material-color-utilities](https://github.com/material-foundation/material-color-utilities), which never ships in the bundle. Icons are [Material Symbols](https://github.com/google/material-design-icons) inlined as SVG paths, and the Roboto Flex and Roboto Mono fonts are self-hosted subsets (regenerate them with [`web/scripts/subset-fonts.sh`](web/scripts/subset-fonts.sh)). Nothing comes from Google Fonts or any other CDN. The decoder ([`web/src/core/`](web/src/core/)) is dependency-free vanilla JS shared with the Node test; the only other libraries are [jsQR](https://github.com/cozmo/jsQR), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) and [JSZip](https://github.com/Stuk/jszip), all pinned in [`web/package-lock.json`](web/package-lock.json).

## CLI

### Install

```bash
# needs Python 3.9+ and pipx (brew install pipx / apt install pipx)
git clone https://github.com/sobejan/otp-unbundle.git
cd otp-unbundle
pipx install .
# optional extras: HEIC photos, and the zbar QR decoder as a second engine
pipx install ".[heic]"          # or ".[heic,zbar]" (zbar also needs: brew install zbar)
```

### Commands

```bash
# Show every account: issuer, account, setup key, algorithm, digits, period
otp-unbundle decode export-1.png export-2.png

# Add the live code for each account, to compare with the old app before deleting anything
otp-unbundle decode export-*.png --current-code

# Show each account's QR in the terminal, one at a time: scan, press Enter, next
otp-unbundle decode export-*.png --show-qr --current-code

# Write one folder per account (qr.png, qr.svg, uri.txt) + accounts.csv + accounts.json
otp-unbundle export export-*.png --out ./out

# Same, but straight into an AES-256 encrypted zip (asks for a password; no plaintext on disk)
otp-unbundle export export-*.png --out ./accounts.zip --encrypt

# Inputs can be mixed: images, text files of URLs, JSON exports, or stdin
otp-unbundle decode export-1.png urls.txt aegis-export.json
# Pipe a copied export URL in rather than pasting it as an argument, which would land in your shell history
pbpaste | otp-unbundle decode -

# Generate the fake sample export QR codes to try things out
otp-unbundle sample --out ./sample
```

`export` output:

```
out/
├── 01-acme-cloud-alice-example-com/
│   ├── qr.png
│   ├── qr.svg
│   └── uri.txt
├── 02-demo-mail-alice/
│   └── …
├── accounts.csv
└── accounts.json
```

Files are written owner-only (`0600`, folders `0700`), also when `--force` overwrites an existing folder, and `export` refuses symlinks and won't write into a non-empty folder unless you pass `--force`. With `--encrypt`, the folders inside the zip are just numbered (`01/`, `02/`, …): zip file names are readable without the password, so they don't name your accounts.

### Supported inputs

| Input | Notes |
|---|---|
| Google Authenticator export QR (`otpauth-migration://`) | PNG, JPG, WebP, HEIC (with `[heic]`), screenshots or photos, several QR codes per image, several batches |
| `otpauth://totp/…` and `otpauth://hotp/…` | as QR images, pasted text or text files, so it doubles as a general QR ↔ URI converter |
| Aegis | **plain** (unencrypted) JSON export |
| 2FAS | **plain** `.2fas` / JSON export (no password) |
| Authy | Authy has no official export. JSON produced by community extraction tools (a list of `{name, secret, digits}` objects, or anything containing `otpauth://` URIs) is accepted |

Encrypted Aegis/2FAS exports are detected and you are told to re-export without encryption.

---

## Security notes

Your 2FA secrets are as sensitive as your passwords: anyone with a setup key can generate your codes forever.

- **Run it offline.** Use the CLI, or load the web app and turn WiFi off before adding your export.
- **Verify before deleting.** Use `--current-code` (CLI) or the live code on each card (web) and check it matches the code in your old app before removing anything from it.
- **Delete the output once imported.** `rm -rf out/` or delete the ZIP. Don't leave QR screenshots in your camera roll or cloud photo backup either.
- **Never commit or sync output folders.** The `.gitignore` here blocks `out/`, root-level images, `accounts.csv` and `accounts.json`, but keep exports out of Dropbox, iCloud Drive, Google Drive and git repos in general.
- Prefer `--encrypt` if the output has to exist for more than a few minutes, with a long passphrase: zip AES derives its key with only 1,000 PBKDF2 rounds, so a short password is easy to guess offline.
- Close the browser tab when you are done; nothing is stored in the page (no localStorage, no cookies, no service worker).

---

## How it works

The `data=` parameter is Base64 of a protobuf `MigrationPayload`:

```protobuf
message MigrationPayload {
  enum Algorithm  { ALGORITHM_UNSPECIFIED = 0; SHA1 = 1; SHA256 = 2; SHA512 = 3; MD5 = 4; }
  enum DigitCount { DIGIT_COUNT_UNSPECIFIED = 0; SIX = 1; EIGHT = 2; }
  enum OtpType    { OTP_TYPE_UNSPECIFIED = 0; HOTP = 1; TOTP = 2; }
  message OtpParameters {
    bytes secret = 1;  string name = 2;  string issuer = 3;
    Algorithm algorithm = 4;  DigitCount digits = 5;  OtpType type = 6;  int64 counter = 7;
  }
  repeated OtpParameters otp_parameters = 1;
  int32 version = 2;  int32 batch_size = 3;  int32 batch_index = 4;  int32 batch_id = 5;
}
```

- Both the CLI ([`src/otp_unbundle/protobuf.py`](src/otp_unbundle/protobuf.py)) and the web app ([`web/src/core/encoding.js`](web/src/core/encoding.js)) use a tiny hand-written protobuf reader, so there is no compiled `protobuf` dependency or generated code.
- Secret bytes become Base32 **without** `=` padding, which is what authenticator apps expect.
- The `data=` value is percent-decoded but **never form-decoded**. `+` is a valid Base64 character, and turning it into a space (as `parse_qs`/`unquote_plus` do) is the most common bug in tools like this. Spaces that were already mangled, URL-safe Base64 and missing padding are all repaired.
- Google often stores the name as `Issuer:account`; the duplicated issuer prefix is stripped so labels come out clean.
- Batches are grouped by `batch_id`; if `batch_index` values are missing from `0..batch_size-1` you get a warning naming the missing QR codes.
- Accounts are deduplicated on (type, secret, issuer, account).

## Development

```bash
uv venv && uv pip install -e ".[dev]"          # or: python -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/pytest                                # Python tests: dummy secrets only
.venv/bin/ruff check . && .venv/bin/ruff format --check .
(cd web && npm ci --ignore-scripts && npm run dev)   # web app with hot reload (Node 20.19+ or 22.12+)
(cd web && npm run build)                      # offline build in web/dist
node tests/web/core.test.js                     # web decoder agrees with the CLI; checks the CSP and licenses
```

Tests only use generated dummy accounts; never add real secrets to `tests/` or `examples/`. GitHub Actions runs ruff and both test suites on every push and builds and deploys `web/dist` to GitHub Pages from `main`. Dependabot keeps the pip, npm and Actions dependencies current.

To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Bundled libraries keep their own licenses: React, qrcode-generator, JSZip and most others are MIT, jsQR and the Material Symbols icons are Apache-2.0, and the Roboto Flex and Roboto Mono fonts are OFL-1.1. Every build ships their full license texts as `THIRD_PARTY_LICENSES.txt`, linked from the page footer.
