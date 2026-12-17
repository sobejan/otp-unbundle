// Runs the browser decoder (web/src/core) under Node and checks it agrees with the Python CLI.
// Usage: node tests/web/core.test.js   (Node 18+, no dependencies)
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const { pathToFileURL } = require("node:url");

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
    for (const name of ["jsqr", "jszip", "qrcode-generator", "react-dom", "@material-symbols/svg-400", "Roboto Flex"]) {
      assert.ok(notices.includes(name), `THIRD_PARTY_LICENSES.txt covers ${name}`);
    }
    assert.match(notices, /Apache License\s+Version 2\.0/, "jsQR's Apache-2.0 text is included");
  }

  // 7. Protobuf reader: skips fixed-width fields, rejects malformed input.
  const bytes = (...b) => Uint8Array.from(b);
  const fields = encoding.readFields(bytes(0x49, 0, 0, 0, 0, 0, 0, 0, 0, 0x0a, 1, 0x78, 0x55, 0, 0, 0, 0, 0x10, 7));
  assert.deepEqual(Array.from(fields, (f) => [f.field, f.wire]), [[1, 2], [2, 0]]);
  const malformed = {
    "fixed64 cut short": bytes(0x49, 0, 0, 0),
    "fixed32 cut short": bytes(0x55, 0, 0),
    "field 0": bytes(0x00, 1),
    "group wire type": bytes(0x0b),
    "varint over 64 bits": bytes(0x08, ...Array(10).fill(0xff)),
    "length past the end": bytes(0x0a, 5, 1, 2),
  };
  for (const [name, buf] of Object.entries(malformed)) {
    assert.throws(() => encoding.readFields(buf), /./, name); // errors come from the vm realm: match the message
  }
  assert.throws(() => A.parseMigrationUri("otpauth-migration://offline?data=", "x"), /no data=/);
  assert.throws(() => A.parseMigrationUri("otpauth-migration://offline?data=!!!", "x"), /Base64/);

  // 8. Other apps' JSON exports.
  const s1 = all[0].secret;
  const aegis = { header: {}, db: { entries: [
    { type: "totp", name: "me", issuer: "Aegis Co", info: { secret: s1, algo: "SHA1", digits: 6, period: 30 } },
    { type: "steam", name: "bad", issuer: "X", info: { secret: s1 } },
  ] } };
  const fromAegis = A.fromJson(JSON.stringify(aegis), "a.json");
  assert.equal(fromAegis.accounts.length, 1);
  assert.equal(fromAegis.accounts[0].issuer, "Aegis Co");
  assert.match(fromAegis.warnings[0], /Aegis: skipped entry #2/);
  assert.throws(() => A.fromJson(JSON.stringify({ header: {}, db: "ciphertext" })), /encrypted/);
  const twofas = { services: [{ name: "Two", secret: s1, otp: { account: "me", digits: 8, algorithm: "SHA256" } }] };
  assert.deepEqual(
    (({ issuer, account, digits, algorithm }) => ({ issuer, account, digits, algorithm }))(A.fromJson(JSON.stringify(twofas)).accounts[0]),
    { issuer: "Two", account: "me", digits: 8, algorithm: "SHA256" }
  );
  assert.throws(() => A.fromJson(JSON.stringify({ servicesEncrypted: "x" })), /encrypted/);
  assert.equal(A.fromJson(JSON.stringify([{ name: "Authy:me", secret: s1 }])).accounts[0].issuer, "Authy");
  assert.equal(A.fromJson(JSON.stringify({ deep: { list: [A.buildUri(all[1])] } })).accounts[0].issuer, "Demo Mail");
  assert.throws(() => A.fromJson("{not json"), /not valid JSON/);
  assert.throws(() => A.fromJson("{}"), /No accounts found/);

  // 9. The web store: parsing, batch merging, dedupe, missing-batch warnings. State is never mutated.
  globalThis.window = context;
  const store = await import(pathToFileURL(path.join(root, "web/src/lib/accounts-store.js")).href);
  const sample = store.parseText(store.sampleText(), "Sample");
  assert.deepEqual(sample.accounts.map((a) => a.secret), all.map((a) => a.secret), "web sample == CLI sample");
  assert.equal(sample.batches.length, 2);
  assert.match(store.parseText("hello", "x").errors[0], /no otpauth/);
  const mixed = store.parseText(`${uris[0]}\notpauth://totp/bad?secret=@@\n${A.buildUri(all[4])}`, "mix");
  assert.equal(mixed.accounts.length, 4);
  assert.equal(mixed.errors.length, 1);

  const first = store.absorb(store.EMPTY_STATE, store.parseText(uris[0], "a"));
  assert.equal(first.added, 3);
  assert.deepEqual(store.EMPTY_STATE.accounts, [], "absorb does not mutate the previous state");
  assert.ok(Object.isFrozen(first.state));
  assert.deepEqual(store.missingBatchWarnings(first.state.batches), ["This export has 2 QR codes. Still missing: QR code 2."]);
  const again = store.absorb(first.state, store.parseText(uris[0], "a"));
  assert.deepEqual([again.added, again.duplicates, again.state.accounts.length], [0, 3, 3]);
  const both = store.absorb(again.state, store.mergeFound([store.parseText(uris[1], "b")]));
  assert.equal(both.state.accounts.length, 5);
  assert.deepEqual(store.missingBatchWarnings(both.state.batches), []);
  assert.deepEqual(store.missingBatchWarnings([{ batchSize: 1, batchIndex: 0, batchId: 0 }]), []);

  // 10. Clearing the page also drops cached HMAC keys.
  assert.equal(typeof output.clearKeys, "function");
  output.clearKeys();
  assert.equal(await output.currentCode(all[3]), "839451");

  console.log("web core: all checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
