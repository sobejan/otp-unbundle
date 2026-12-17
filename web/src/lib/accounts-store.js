// Pure helpers around the decoder in ../core: parse inputs, merge batches, dedupe.
// State objects are never mutated; every function returns new values.

const core = () => window.OTPU;

export const EMPTY_STATE = Object.freeze({ accounts: [], keys: [], batches: [] });

/** Parse text holding one or more otpauth / otpauth-migration URIs. */
export function parseText(text, source) {
  const A = core().accounts;
  const lines = String(text)
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter((l) => /^otpauth/i.test(l));
  const found = { accounts: [], batches: [], errors: [] };
  if (!lines.length) {
    return { ...found, errors: [`${source}: no otpauth:// or otpauth-migration:// URI found.`] };
  }
  for (const line of lines) {
    try {
      if (A.isMigrationUri(line)) {
        const batch = A.parseMigrationUri(line, source);
        found.accounts.push(...batch.accounts);
        found.batches.push(batch);
      } else {
        found.accounts.push(A.parseUri(line, source));
      }
    } catch (e) {
      found.errors.push(`${source}: ${e.message}`);
    }
  }
  return found;
}

/** Decode one dropped/pasted/selected file: image, JSON export or text file. */
export async function parseFile(file) {
  const name = file.name || "Pasted image";
  try {
    if (/\.(json|2fas|aegis)$/i.test(name) || file.type === "application/json") {
      const { accounts, warnings } = core().accounts.fromJson(await file.text(), name);
      return { accounts, batches: [], errors: [], warnings };
    }
    if (/\.txt$/i.test(name) || file.type === "text/plain") {
      return parseText(await file.text(), name);
    }
    const texts = await core().scan.scanImageFile(file);
    if (!texts.length) {
      return { accounts: [], batches: [], errors: [`${name}: no QR code found. Try a sharper, uncropped screenshot.`] };
    }
    return mergeFound(texts.map((t, i) => parseText(t, texts.length > 1 ? `${name} #${i + 1}` : name)));
  } catch (e) {
    return { accounts: [], batches: [], errors: [`${name}: ${e.message}`] };
  }
}

export function mergeFound(list) {
  return list.reduce(
    (acc, f) => ({
      accounts: [...acc.accounts, ...f.accounts],
      batches: [...acc.batches, ...f.batches],
      errors: [...acc.errors, ...f.errors],
      warnings: [...acc.warnings, ...(f.warnings || [])],
    }),
    { accounts: [], batches: [], errors: [], warnings: [] }
  );
}

/** Add newly found accounts to state, skipping duplicates. Returns {state, added, duplicates}. */
export function absorb(state, found) {
  const key = core().accounts.dedupeKey;
  const seen = new Set(state.keys);
  const fresh = [];
  for (const account of found.accounts) {
    const k = key(account);
    if (!seen.has(k)) {
      seen.add(k);
      fresh.push(account);
    }
  }
  return {
    state: Object.freeze({
      accounts: [...state.accounts, ...fresh],
      keys: [...seen],
      batches: [...state.batches, ...found.batches],
    }),
    added: fresh.length,
    duplicates: found.accounts.length - fresh.length,
  };
}

/** Warn when a multi-QR Google export is missing some of its QR codes. */
export function missingBatchWarnings(batches) {
  const byId = new Map();
  for (const b of batches) {
    if (b.batchSize <= 1) continue;
    const prev = byId.get(b.batchId) || { size: b.batchSize, seen: [] };
    byId.set(b.batchId, { size: Math.max(prev.size, b.batchSize), seen: [...prev.seen, b.batchIndex] });
  }
  return [...byId.values()].flatMap(({ size, seen }) => {
    const missing = Array.from({ length: size }, (_, i) => i).filter((i) => !seen.includes(i));
    return missing.length
      ? [`This export has ${size} QR codes. Still missing: QR code ${missing.map((i) => i + 1).join(", ")}.`]
      : [];
  });
}

/** Five fake accounts in two batches, identical to the CLI's `otp-unbundle sample`. */
export function sampleText() {
  const A = core().accounts;
  const fake = (label) =>
    core().encoding.bytesToBase32(new TextEncoder().encode(`otp-unbundle-${label}`.padEnd(20, "-")));
  const accounts = [
    A.makeAccount({ secret: fake("one"), issuer: "Acme Cloud", account: "alice@example.com" }),
    A.makeAccount({ secret: fake("two"), issuer: "Demo Mail", account: "alice" }),
    A.makeAccount({ secret: fake("three"), issuer: "Test VPN", account: "alice", algorithm: "SHA256", digits: 8 }),
    A.makeAccount({ secret: fake("four"), issuer: "Sample Forum", account: "alice", type: "hotp", counter: 5 }),
    A.makeAccount({ secret: fake("five"), account: "bob@example.org" }),
  ];
  return [
    A.buildMigrationUri(accounts.slice(0, 3), 2, 0, 424242),
    A.buildMigrationUri(accounts.slice(3), 2, 1, 424242),
  ].join("\n");
}
