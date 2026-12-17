// Vite plugin: serves the generated Material 3 colour tokens as `virtual:md3-colors.css`.
// The generator runs at build time only, so the colour library never reaches the bundle.
import { fileURLToPath } from "node:url";
import { build } from "vite";

const ID = "virtual:md3-colors.css";
const GENERATOR = fileURLToPath(new URL("./md3-scheme.js", import.meta.url));

/** Bundles the generator in memory and imports it. Node cannot load
    @material/material-color-utilities directly: its ESM uses extensionless imports. */
async function loadGenerator() {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    ssr: { noExternal: true },
    build: { ssr: GENERATOR, write: false, rollupOptions: { output: { format: "es" } } },
  });
  const { code } = (Array.isArray(result) ? result[0] : result).output[0];
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

export function md3Tokens(options) {
  let css;
  return {
    name: "otp-unbundle-md3-tokens",
    resolveId(id) {
      return id === ID ? ID : null;
    },
    async load(id) {
      if (id !== ID) return null;
      css ??= (await loadGenerator()).schemeCss(options);
      return css;
    },
  };
}
