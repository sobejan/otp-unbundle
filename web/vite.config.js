import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { md3Tokens } from "./build/md3-tokens.js";
import { thirdPartyLicenses } from "./build/third-party-licenses.js";

// Fonts the page ships, with the license each is distributed under.
const FONTS = [
  { name: "Roboto Flex font (OFL-1.1)", license: "node_modules/@fontsource-variable/roboto-flex/LICENSE" },
  { name: "Roboto Mono font (OFL-1.1)", license: "node_modules/@fontsource-variable/roboto-mono/LICENSE" },
];

// Material 3 colour scheme seed: a deep teal, calm and far from the error red.
const SEED = "#006B5E";
const CUSTOM_COLORS = { warning: "#F2A900" };

// The page must work offline, under a strict CSP, and when opened straight from disk.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  // One static stylesheet. Nothing injects <style> at runtime; inline custom properties are
  // set through CSSOM, which style-src does not govern.
  "style-src 'self'",
  "img-src 'self' blob:", // blob: for the <img> fallback that decodes dropped images
  "font-src 'self'",
  "media-src mediastream:", // the webcam preview
  "connect-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "manifest-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Production only: add the CSP and emit a classic deferred script so file:// works. */
function offlineHtml() {
  return {
    name: "otp-unbundle-offline-html",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        return html
          .replace("<!-- CSP -->", `<meta http-equiv="Content-Security-Policy" content="${CSP}">`)
          .replace(/<script type="module" crossorigin/g, "<script defer")
          .replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"');
      },
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    md3Tokens({ seed: SEED, customs: CUSTOM_COLORS }),
    offlineHtml(),
    thirdPartyLicenses({ fonts: FONTS }),
  ],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      // A classic script, not a module: module scripts are blocked on file://.
      output: { format: "iife" },
    },
  },
});
