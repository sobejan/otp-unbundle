#!/usr/bin/env bash
# Regenerates the self-hosted font subsets in src/theme/fonts from the pinned @fontsource
# packages. Needs fonttools and brotli (pip install fonttools brotli). Run from web/ after
# npm ci, and commit the result: the build itself never runs this.
set -euo pipefail
cd "$(dirname "$0")/.."
out=src/theme/fonts
features='kern,liga,calt,ccmp,locl,mark,mkmk,tnum,case'

# Roboto Flex, weight axis only: ASCII, Latin-1 and the typographic punctuation the UI uses.
pyftsubset node_modules/@fontsource-variable/roboto-flex/files/roboto-flex-latin-wght-normal.woff2 \
  --unicodes='U+0020-007E,U+00A0-00FF,U+2013-2014,U+2018-201D,U+2022,U+2026,U+2190-2193,U+2212' \
  --layout-features="$features" --flavor=woff2 --output-file="$out/roboto-flex-wght.woff2"

# Roboto Mono, weight axis only: digits and capitals (live codes, Base32 setup keys) plus the
# mask dots. Anything else in a monospace element falls back to the system monospace font.
pyftsubset node_modules/@fontsource-variable/roboto-mono/files/roboto-mono-latin-wght-normal.woff2 \
  --unicodes='U+0020,U+0030-0039,U+0041-005A,U+00B7,U+2022,U+2026' \
  --layout-features="$features" --flavor=woff2 --output-file="$out/roboto-mono-wght.woff2"

ls -l "$out"
