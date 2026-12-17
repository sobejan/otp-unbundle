// Generates the Material 3 colour tokens as CSS from one seed colour. Runs at build time only
// (through Vite's module runner, since the library's ESM uses extensionless imports), so
// @material/material-color-utilities never ends up in the bundle.
import {
  Blend,
  Hct,
  MaterialDynamicColors,
  SchemeTonalSpot,
  argbFromHex,
  hexFromArgb,
} from "@material/material-color-utilities";

// Every colour role the stylesheets may use. Kebab-cased into --md-sys-color-<role>.
const ROLES = [
  "primary", "onPrimary", "primaryContainer", "onPrimaryContainer",
  "secondary", "onSecondary", "secondaryContainer", "onSecondaryContainer",
  "tertiary", "onTertiary", "tertiaryContainer", "onTertiaryContainer",
  "error", "onError", "errorContainer", "onErrorContainer",
  "surface", "surfaceDim", "surfaceBright",
  "surfaceContainerLowest", "surfaceContainerLow", "surfaceContainer",
  "surfaceContainerHigh", "surfaceContainerHighest",
  "onSurface", "onSurfaceVariant", "outline", "outlineVariant",
  "inverseSurface", "inverseOnSurface", "inversePrimary", "scrim", "shadow",
];

const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Tone-based roles for a custom colour, harmonised towards the seed as MD3 recommends. */
function customRoles(name, hex, seedArgb, isDark) {
  const hct = Hct.fromInt(Blend.harmonize(argbFromHex(hex), seedArgb));
  const tone = (t) => hexFromArgb(Hct.from(hct.hue, Math.max(hct.chroma, 48), t).toInt());
  const [c, on, container, onContainer] = isDark ? [80, 20, 30, 90] : [40, 100, 90, 10];
  return {
    [name]: tone(c),
    [`on-${name}`]: tone(on),
    [`${name}-container`]: tone(container),
    [`on-${name}-container`]: tone(onContainer),
  };
}

function tokens(seedHex, customs, isDark) {
  const seed = argbFromHex(seedHex);
  // The 2021 spec: the 2025 one lightens on-*-container text, which leaves error messages on
  // the error container at the bare 4.5:1 AA minimum.
  const scheme = new SchemeTonalSpot(Hct.fromInt(seed), isDark, 0, "2021");
  const out = {};
  for (const role of ROLES) out[kebab(role)] = hexFromArgb(MaterialDynamicColors[role].getArgb(scheme));
  for (const [name, hex] of Object.entries(customs)) Object.assign(out, customRoles(name, hex, seed, isDark));
  return out;
}

const block = (selector, scheme, values) =>
  `${selector} {\n  color-scheme: ${scheme};\n${Object.entries(values)
    .map(([k, v]) => `  --md-sys-color-${k}: ${v};`)
    .join("\n")}\n}`;

/** CSS for both schemes. Without data-theme the page follows prefers-color-scheme. */
export function schemeCss({ seed, customs = {} }) {
  const light = tokens(seed, customs, false);
  const dark = tokens(seed, customs, true);
  return [
    `/* Generated from seed ${seed} by web/build/md3-scheme.js. Do not edit. */`,
    block(':root, :root[data-theme="light"]', "light", light),
    `@media (prefers-color-scheme: dark) {\n${block(':root:not([data-theme="light"])', "dark", dark)}\n}`,
    block(':root[data-theme="dark"]', "dark", dark),
  ].join("\n\n");
}
