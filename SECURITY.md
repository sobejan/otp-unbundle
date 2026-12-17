# Security policy

otp-unbundle handles 2FA secrets, so security reports are welcome and taken seriously.

## Supported versions

Only the latest code on `main` (the CLI and the web app at <https://sobejan.github.io/otp-unbundle/>) gets fixes.

## Reporting a vulnerability

Please report privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/sobejan/otp-unbundle/security/advisories/new)). Don't open a public issue for a security problem.

Include what you found, how to reproduce it, and what an attacker could do with it. **Never include real 2FA secrets or export QR codes**; use the fake accounts from `otp-unbundle sample` or the web app's **Load sample** button.

## What counts

Examples of what is in scope:

- the web app making any network request after load, or any way past its Content Security Policy;
- secrets left behind in browser storage, files, logs or error messages;
- CLI output that other users on the machine can read;
- a crafted QR code, URI, image or JSON file that crashes the decoder or runs code;
- problems in the GitHub Actions workflows or the published Pages build.

Out of scope: attacks that need an already-compromised machine or browser, and secrets someone chose to paste into another site.
