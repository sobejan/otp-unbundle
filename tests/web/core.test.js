// Runs the browser decoder (web/src/core) under Node and checks it agrees with the Python CLI.
// Usage: node tests/web/core.test.js   (Node 18+, no dependencies)
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const root = path.resolve(__dirname, "..", "..");
const context = { TextEncoder, TextDecoder, atob, btoa, crypto: webcrypto, BigInt };
context.window = context;
vm.createContext(context);
for (const file of ["encoding.js", "accounts.js", "output.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "web/src/core", file), "utf8"), context, { filename: file });
}
const { accounts: A, output, encoding } = context.OTPU;

async function main() {
  // 1. The committed sample export decodes to the expected fake accounts.
  const uris = fs.readFileSync(path.join(root, "examples/sample-export-urls.txt"), "utf8").trim().split("\n");
  const batches = uris.map((u) => A.parseMigrationUri(u, "sample"));
  const all = batches.flatMap((b) => b.accounts);
  assert.equal(all.length, 5);
  assert.deepEqual(batches.map((b) => [b.batchSize, b.batchIndex, b.batchId]), [[2, 0, 424242], [2, 1, 424242]]);
  assert.equal(all[0].issuer, "Acme Cloud");
  assert.equal(all[0].account, "alice@example.com");
  assert.equal(all[2].algorithm, "SHA256");
  assert.equal(all[2].digits, 8);
  assert.equal(all[3].type, "hotp");
  assert.equal(all[3].counter, 5);
  assert.ok(all.every((a) => !a.secret.includes("=")), "Base32 secrets must be unpadded");

  // 2. '+' mangled into spaces is repaired.
  const data = /data=([^&]*)/.exec(uris[0])[1];
  const mangled = "otpauth-migration://offline?data=" + decodeURIComponent(data).replace(/\+/g, " ");
  assert.deepEqual(A.parseMigrationUri(mangled, "x").accounts.map((a) => a.secret), batches[0].accounts.map((a) => a.secret));

  // 3. Building and re-parsing otpauth:// URIs round-trips.
  for (const a of all) {
    const back = A.parseUri(A.buildUri(a), a.source);
    assert.deepEqual({ ...back }, { ...a });
  }
  const tricky = A.makeAccount({ secret: "JBSWY3DPEHPK3PXP", issuer: "A&B Co: Ltd", account: "me+tag@example.com" });
  assert.deepEqual({ ...A.parseUri(A.buildUri(tricky)) }, { ...tricky });

  // 4. RFC 6238 test vector (SHA1, 8 digits, T=59s).
  const rfc = A.makeAccount({ secret: encoding.bytesToBase32(new TextEncoder().encode("12345678901234567890")), digits: 8 });
  assert.equal(await output.currentCode(rfc, 59 * 1000), "94287082");
  assert.equal(await output.currentCode(all[3]), "839451"); // HOTP counter 5, same as the Python CLI

  // 5. Migration encode/decode round trip.
  const rebuilt = A.parseMigrationUri(A.buildMigrationUri(all, 1, 0, 1), "x").accounts;
  assert.deepEqual(Array.from(rebuilt, (a) => a.secret), all.map((a) => a.secret));

  // 6. The page keeps its offline guarantees. The CSP is injected at build time, so check the
  // Vite config always and the built page when it exists (CI builds before deploying).
  const config = fs.readFileSync(path.join(root, "web/vite.config.js"), "utf8");
  assert.match(config, /connect-src 'none'/);
  const directives = config.match(/^\s*"[a-z-]+-src [^"]*"/gm) || [];
  assert.ok(directives.length > 3, "CSP directives found in vite.config.js");
  assert.ok(!directives.some((d) => /'unsafe-/.test(d)), "no unsafe CSP keywords");
  const pages = ["web/index.html", "web/dist/index.html"].filter((f) => fs.existsSync(path.join(root, f)));
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.doesNotMatch(html, /<script[^>]+src=["']https?:/i, `${page}: no remote scripts`);
    assert.doesNotMatch(html, /<link[^>]+href=["']https?:/i, `${page}: no remote stylesheets`);
  }
  if (pages.includes("web/dist/index.html")) {
    const built = fs.readFileSync(path.join(root, "web/dist/index.html"), "utf8");
    assert.match(built, /http-equiv="Content-Security-Policy"[^>]+connect-src 'none'/, "built page has the CSP");
    const notices = fs.readFileSync(path.join(root, "web/dist/THIRD_PARTY_LICENSES.txt"), "utf8");
    for (const name of ["jsqr", "jszip", "qrcode-generator", "react-dom", "@astryxdesign/core", "Figtree"]) {
      assert.ok(notices.includes(name), `THIRD_PARTY_LICENSES.txt covers ${name}`);
    }
    assert.match(notices, /Apache License\s+Version 2\.0/, "jsQR's Apache-2.0 text is included");
  }

  console.log("web core: all checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
