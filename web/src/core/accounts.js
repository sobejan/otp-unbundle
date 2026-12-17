/* Account model, otpauth:// URIs, Google migration payloads and other-app JSON imports. */
(function (ns) {
  "use strict";

  const enc = ns.encoding;
  const ALGORITHMS = ["SHA1", "SHA256", "SHA512", "MD5"];
  const ALGO_BY_ENUM = { 0: "SHA1", 1: "SHA1", 2: "SHA256", 3: "SHA512", 4: "MD5" };
  const DIGITS_BY_ENUM = { 0: 6, 1: 6, 2: 8 };
  const TYPE_BY_ENUM = { 0: "totp", 1: "hotp", 2: "totp" };
  const ENUM_BY_ALGO = { SHA1: 1, SHA256: 2, SHA512: 3, MD5: 4 };

  function splitLabel(name, issuer) {
    name = String(name || "").trim();
    issuer = String(issuer || "").trim();
    const colon = name.indexOf(":");
    if (colon >= 0) {
      const prefix = name.slice(0, colon).trim();
      const rest = name.slice(colon + 1).trim();
      if (!issuer) return [prefix, rest];
      if (prefix.toLowerCase() === issuer.toLowerCase()) return [issuer, rest];
    }
    return [issuer, name];
  }

  /** Create a validated, frozen account object. */
  function makeAccount(fields) {
    const type = String(fields.type || "totp").toLowerCase();
    const algorithm = String(fields.algorithm || "SHA1").toUpperCase().replace("-", "");
    const digits = Number(fields.digits || 6);
    const period = Number(fields.period || 30);
    if (type !== "totp" && type !== "hotp") throw new Error("unsupported type " + type);
    if (!ALGORITHMS.includes(algorithm)) throw new Error("unsupported algorithm " + algorithm);
    if (![6, 7, 8].includes(digits)) throw new Error("unsupported digits " + digits);
    if (!(period > 0)) throw new Error("invalid period");
    return Object.freeze({
      secret: enc.normalizeSecret(fields.secret),
      issuer: String(fields.issuer || "").trim(),
      account: String(fields.account || "").trim(),
      type,
      algorithm,
      digits,
      period,
      counter: Number(fields.counter || 0),
      source: fields.source || "",
    });
  }

  const dedupeKey = (a) => [a.type, a.secret, a.issuer.toLowerCase(), a.account.toLowerCase()].join("\u0000");

  /* ---- otpauth:// ---- */

  const q = (s) => encodeURIComponent(s).replace(/%40/g, "@");

  function buildUri(a) {
    const label = a.issuer ? q(a.issuer) + ":" + q(a.account) : q(a.account);
    const params = [["secret", a.secret]];
    if (a.issuer) params.push(["issuer", a.issuer]);
    params.push(["algorithm", a.algorithm], ["digits", String(a.digits)]);
    params.push(a.type === "hotp" ? ["counter", String(a.counter)] : ["period", String(a.period)]);
    const query = params.map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
    return "otpauth://" + a.type + "/" + label + "?" + query;
  }

  function parseUri(uri, source) {
    const match = /^otpauth:\/\/([^/?#]+)\/?([^?#]*)\??([^#]*)/i.exec(String(uri).trim());
    if (!match) throw new Error("not an otpauth:// URI");
    const params = {};
    for (const pair of match[3].split("&")) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const key = decodeURIComponent(eq < 0 ? pair : pair.slice(0, eq)).toLowerCase();
      params[key] = eq < 0 ? "" : decodeURIComponent(pair.slice(eq + 1)); // '+' stays '+'
    }
    if (!params.secret) throw new Error("otpauth URI has no secret");
    const raw = match[2];
    let issuer;
    let account;
    const colon = raw.indexOf(":");
    if (colon >= 0) {
      issuer = params.issuer || decodeURIComponent(raw.slice(0, colon));
      account = decodeURIComponent(raw.slice(colon + 1));
    } else {
      [issuer, account] = splitLabel(decodeURIComponent(raw), params.issuer);
    }
    return makeAccount({
      secret: params.secret,
      issuer,
      account,
      type: match[1],
      algorithm: params.algorithm,
      digits: params.digits,
      period: params.period,
      counter: params.counter,
      source,
    });
  }

  /* ---- otpauth-migration:// (Google Authenticator export) ---- */

  const isMigrationUri = (text) => /^\s*otpauth-migration:/i.test(text);

  function parseOtpParameters(bytes, source) {
    const f = { secret: null, name: "", issuer: "", algorithm: 0, digits: 0, type: 0, counter: 0 };
    const td = new TextDecoder();
    for (const { field, value } of enc.readFields(bytes)) {
      if (field === 1 && value instanceof Uint8Array) f.secret = value;
      else if (field === 2 && value instanceof Uint8Array) f.name = td.decode(value);
      else if (field === 3 && value instanceof Uint8Array) f.issuer = td.decode(value);
      else if (field === 4) f.algorithm = value;
      else if (field === 5) f.digits = value;
      else if (field === 6) f.type = value;
      else if (field === 7) f.counter = value;
    }
    if (!f.secret || !f.secret.length) throw new Error("an account has an empty secret");
    const [issuer, account] = splitLabel(f.name, f.issuer);
    return makeAccount({
      secret: enc.bytesToBase32(f.secret),
      issuer,
      account,
      type: TYPE_BY_ENUM[f.type] || "totp",
      algorithm: ALGO_BY_ENUM[f.algorithm] || "SHA1",
      digits: DIGITS_BY_ENUM[f.digits] || 6,
      counter: f.counter,
      source,
    });
  }

  function parseMigrationUri(uri, source) {
    const match = /[?&]data=([^&#]*)/i.exec(String(uri).trim());
    if (!match || !match[1]) throw new Error("otpauth-migration URI has no data= parameter");
    // decodeURIComponent, never a form decoder: '+' is a legal Base64 character.
    let raw = match[1];
    try {
      raw = decodeURIComponent(raw);
    } catch (_) {
      /* already-decoded data with a stray '%' */
    }
    const payload = enc.base64ToBytes(raw);
    const batch = { accounts: [], version: 0, batchSize: 1, batchIndex: 0, batchId: 0 };
    for (const { field, value } of enc.readFields(payload)) {
      if (field === 1 && value instanceof Uint8Array) batch.accounts.push(parseOtpParameters(value, source));
      else if (field === 2) batch.version = value;
      else if (field === 3) batch.batchSize = value;
      else if (field === 4) batch.batchIndex = value;
      else if (field === 5) batch.batchId = value;
    }
    if (!batch.accounts.length) throw new Error("export payload contains no accounts");
    return Object.freeze(batch);
  }

  function buildMigrationUri(accounts, batchSize, batchIndex, batchId) {
    const bytes = [];
    for (const a of accounts) {
      const name = a.issuer ? a.issuer + ":" + a.account : a.account;
      const otp = [
        ...enc.encodeField(1, enc.base32ToBytes(a.secret)),
        ...enc.encodeField(2, name),
        ...enc.encodeField(3, a.issuer),
        ...enc.encodeField(4, ENUM_BY_ALGO[a.algorithm]),
        ...enc.encodeField(5, a.digits === 8 ? 2 : 1),
        ...enc.encodeField(6, a.type === "hotp" ? 1 : 2),
        ...enc.encodeField(7, a.counter),
      ];
      bytes.push(...enc.encodeField(1, new Uint8Array(otp)));
    }
    bytes.push(...enc.encodeField(2, 1), ...enc.encodeField(3, batchSize));
    bytes.push(...enc.encodeField(4, batchIndex), ...enc.encodeField(5, batchId));
    return "otpauth-migration://offline?data=" + encodeURIComponent(enc.bytesToBase64(bytes));
  }

  /* ---- other apps' plain JSON exports ---- */

  function fromJson(text, source) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error("not valid JSON");
    }
    const accounts = [];
    const warnings = [];
    const collect = (items, convert, label) =>
      items.forEach((item, i) => {
        try {
          accounts.push(convert(item));
        } catch (e) {
          warnings.push(label + ": skipped entry #" + (i + 1) + ": " + e.message);
        }
      });

    if (data && data.header && "db" in data) {
      if (typeof data.db === "string") throw new Error("This Aegis export is encrypted. Export it again without encryption.");
      collect(data.db.entries || [], (e) => makeAccount({
        secret: e.info.secret, issuer: e.issuer, account: e.name, type: e.type,
        algorithm: e.info.algo, digits: e.info.digits, period: e.info.period, counter: e.info.counter, source,
      }), "Aegis");
    } else if (data && (data.services || data.servicesEncrypted)) {
      if (!data.services || !data.services.length) throw new Error("This 2FAS export is encrypted. Export it again without a password.");
      collect(data.services, (s) => {
        const otp = s.otp || {};
        return makeAccount({
          secret: s.secret, issuer: otp.issuer || s.name, account: otp.account || otp.label, type: otp.tokenType,
          algorithm: otp.algorithm, digits: otp.digits, period: otp.period, counter: otp.counter, source,
        });
      }, "2FAS");
    } else if (Array.isArray(data) && data.length && data.every((i) => i && i.secret)) {
      collect(data, (i) => {
        const [issuer, account] = splitLabel(i.name || i.account || i.label, i.issuer);
        return makeAccount({ ...i, issuer, account, source });
      }, "JSON");
    } else {
      const uris = [];
      (function walk(node) {
        if (typeof node === "string" && /^otpauth:\/\//i.test(node.trim())) uris.push(node);
        else if (node && typeof node === "object") Object.values(node).forEach(walk);
      })(data);
      if (!uris.length) throw new Error("No accounts found (expected Aegis, 2FAS, Authy-style or otpauth:// URIs).");
      collect(uris, (u) => parseUri(u, source), "JSON");
    }
    return { accounts, warnings };
  }

  ns.accounts = {
    makeAccount,
    dedupeKey,
    splitLabel,
    buildUri,
    parseUri,
    isMigrationUri,
    parseMigrationUri,
    buildMigrationUri,
    fromJson,
  };
})((window.OTPU = window.OTPU || {}));
