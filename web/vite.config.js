import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { thirdPartyLicenses } from "./build/third-party-licenses.js";

const FONT_LICENSE = "node_modules/@astryxdesign/theme-neutral/fonts/figtree.LICENSE.txt";

// The page must work offline, under a strict CSP, and when opened straight from disk.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  // Astryx's Layer injects one fixed <style id="astryx-layer-slide-rules"> for popover and
  // toast motion. Allow exactly that block by hash instead of 'unsafe-inline'. Re-check the
  // hash (the browser console prints it) whenever @astryxdesign/core is upgraded.
  "style-src 'self' 'sha256-7RCzpugkJ4JcWivB/25TI7s8Lxo575bXK3fGWOd+B9E='",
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
  plugins: [react(), offlineHtml(), thirdPartyLicenses({ fontLicense: FONT_LICENSE })],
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
      onwarn(warning, warn) {
        // Astryx lazy-loads a few parts with import(); in one IIFE those are inlined and
        // import.meta is replaced by {}, which is harmless here (nothing reads import.meta.url).
        if (warning.code === "EMPTY_IMPORT_META") return;
        warn(warning);
      },
    },
  },
});
