/* UI controller. All untrusted text (issuer, account names) goes through textContent, never innerHTML. */
(function (ns) {
  "use strict";

  const A = ns.accounts;
  const out = ns.output;
  const $ = (id) => document.getElementById(id);
  const MAX_MESSAGES = 6;
  const LOW_SECONDS = 5;

  let state = Object.freeze({ accounts: [], keys: new Set(), batches: [] });
  let stopCamera = null;
  const cards = new Map(); // dedupeKey -> card elements

  /* ---------- messages ---------- */

  function say(text, kind) {
    const list = $("messages");
    const item = document.createElement("li");
    item.className = "is-" + (kind || "ok");
    item.textContent = text;
    list.prepend(item);
    while (list.children.length > MAX_MESSAGES) list.lastElementChild.remove();
  }

  /* ---------- parsing ---------- */

  function parseText(text, source) {
    const lines = String(text).split(/\s*[\r\n]+\s*/).map((l) => l.trim()).filter(Boolean);
    const found = { accounts: [], batches: [], errors: [] };
    const candidates = lines.filter((l) => /^otpauth/i.test(l));
    if (!candidates.length) found.errors.push(source + ": no otpauth:// or otpauth-migration:// URI found");
    for (const line of candidates) {
      try {
        if (A.isMigrationUri(line)) {
          const batch = A.parseMigrationUri(line, source);
          found.accounts.push(...batch.accounts);
          found.batches.push(batch);
        } else {
          found.accounts.push(A.parseUri(line, source));
        }
      } catch (e) {
        found.errors.push(source + ": " + e.message);
      }
    }
    return found;
  }

  function missingBatchWarnings(batches) {
    const byId = new Map();
    for (const b of batches) {
      if (b.batchSize <= 1) continue;
      const entry = byId.get(b.batchId) || { size: b.batchSize, seen: new Set() };
      byId.set(b.batchId, { size: Math.max(entry.size, b.batchSize), seen: new Set([...entry.seen, b.batchIndex]) });
    }
    const warnings = [];
    byId.forEach(({ size, seen }) => {
      const missing = [];
      for (let i = 0; i < size; i++) if (!seen.has(i)) missing.push(i + 1);
      if (missing.length) {
        warnings.push(`This export has ${size} QR codes; still missing QR code ${missing.join(", ")}. Add it to get every account.`);
      }
    });
    return warnings;
  }

  function absorb(found) {
    found.errors.forEach((e) => say(e, "error"));
    const fresh = found.accounts.filter((a, i, list) =>
      !state.keys.has(A.dedupeKey(a)) && list.findIndex((b) => A.dedupeKey(b) === A.dedupeKey(a)) === i
    );
    const dupes = found.accounts.length - fresh.length;
    state = Object.freeze({
      accounts: [...state.accounts, ...fresh],
      keys: new Set([...state.keys, ...fresh.map(A.dedupeKey)]),
      batches: [...state.batches, ...found.batches],
    });
    if (fresh.length) say(`Added ${fresh.length} account${fresh.length === 1 ? "" : "s"}${dupes ? `, skipped ${dupes} duplicate${dupes === 1 ? "" : "s"}` : ""}.`, "ok");
    else if (dupes) say(`Already have ${dupes === 1 ? "that account" : "those " + dupes + " accounts"}.`, "warn");
    if (found.batches.length) missingBatchWarnings(state.batches).forEach((w) => say(w, "warn"));
    fresh.forEach(renderCard);
    syncResults();
    tick();
  }

  /* ---------- inputs ---------- */

  async function handleFile(file) {
    const name = file.name || "pasted image";
    try {
      if (/\.(json|2fas|aegis)$/i.test(name) || file.type === "application/json") {
        const { accounts, warnings } = A.fromJson(await file.text(), name);
        warnings.forEach((w) => say(w, "warn"));
        return absorb({ accounts, batches: [], errors: [] });
      }
      if (/\.txt$/i.test(name) || file.type === "text/plain") return absorb(parseText(await file.text(), name));
      const texts = await ns.scan.scanImageFile(file);
      if (!texts.length) return say(name + ": no QR code found. Try a sharper, uncropped screenshot.", "error");
      const merged = { accounts: [], batches: [], errors: [] };
      texts.forEach((t, i) => {
        const r = parseText(t, texts.length > 1 ? `${name} #${i + 1}` : name);
        merged.accounts.push(...r.accounts);
        merged.batches.push(...r.batches);
        merged.errors.push(...r.errors);
      });
      absorb(merged);
    } catch (e) {
      say(name + ": " + e.message, "error");
    }
  }

  async function handleFiles(files) {
    for (const file of files) await handleFile(file);
  }

  function wireInputs() {
    const drop = $("drop");
    $("file-input").addEventListener("change", (e) => {
      handleFiles([...e.target.files]);
      e.target.value = "";
    });
    ["dragenter", "dragover"].forEach((t) =>
      window.addEventListener(t, (e) => {
        e.preventDefault();
        drop.classList.add("is-over");
      })
    );
    ["dragleave", "drop"].forEach((t) =>
      window.addEventListener(t, (e) => {
        e.preventDefault();
        if (t === "drop" || e.relatedTarget === null) drop.classList.remove("is-over");
      })
    );
    window.addEventListener("drop", (e) => {
      const files = [...(e.dataTransfer?.files || [])];
      if (files.length) return handleFiles(files);
      const text = e.dataTransfer?.getData("text/plain");
      if (text) absorb(parseText(text, "dropped text"));
    });

    window.addEventListener("paste", (e) => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) {
        e.preventDefault();
        return handleFiles(files);
      }
      if (e.target === $("paste-text")) return;
      const text = e.clipboardData?.getData("text/plain");
      if (text && /otpauth/i.test(text)) {
        e.preventDefault();
        absorb(parseText(text, "pasted text"));
      }
    });

    $("paste-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const box = $("paste-text");
      if (!box.value.trim()) return box.focus();
      absorb(parseText(box.value, "pasted URL"));
      box.value = "";
    });

    $("sample-btn").addEventListener("click", () => {
      const fake = (label) => ns.encoding.bytesToBase32(new TextEncoder().encode(("otp-unbundle-" + label).padEnd(20, "-")));
      const accounts = [
        A.makeAccount({ secret: fake("one"), issuer: "Acme Cloud", account: "alice@example.com" }),
        A.makeAccount({ secret: fake("two"), issuer: "Demo Mail", account: "alice" }),
        A.makeAccount({ secret: fake("three"), issuer: "Test VPN", account: "alice", algorithm: "SHA256", digits: 8 }),
        A.makeAccount({ secret: fake("four"), issuer: "Sample Forum", account: "alice", type: "hotp", counter: 5 }),
        A.makeAccount({ secret: fake("five"), account: "bob@example.org" }),
      ];
      const uris = [A.buildMigrationUri(accounts.slice(0, 3), 2, 0, 424242), A.buildMigrationUri(accounts.slice(3), 2, 1, 424242)];
      absorb(parseText(uris.join("\n"), "sample"));
    });

    $("camera-btn").addEventListener("click", () => (stopCamera ? closeCamera() : openCamera()));
    $("camera-stop").addEventListener("click", closeCamera);
  }

  async function openCamera() {
    const status = $("camera-status");
    $("camera").hidden = false;
    $("camera-btn").setAttribute("aria-pressed", "true");
    try {
      stopCamera = await ns.scan.startCamera($("camera-video"), (text) => {
        const found = parseText(text, "camera");
        const batch = found.batches[0];
        status.textContent = batch && batch.batchSize > 1
          ? `Got QR code ${batch.batchIndex + 1} of ${batch.batchSize}. Show the next one.`
          : "Got it. Show another QR code, or stop the camera.";
        absorb(found);
      });
    } catch (e) {
      say("Camera: " + (e.name === "NotAllowedError" ? "permission was denied." : e.message), "error");
      closeCamera();
    }
  }

  function closeCamera() {
    if (stopCamera) stopCamera();
    stopCamera = null;
    $("camera").hidden = true;
    $("camera-btn").setAttribute("aria-pressed", "false");
  }

  /* ---------- cards ---------- */

  const MASK = "•••• •••• •••• •••• ••••";
  const groupKey = (s) => s.replace(/(.{4})/g, "$1 ").trim();
  const hueOf = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

  async function copy(text, button, doneLabel) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    const original = button.textContent;
    button.textContent = doneLabel || "Copied";
    button.classList.add("is-done");
    setTimeout(() => {
      button.textContent = original;
      button.classList.remove("is-done");
    }, 1400);
  }

  function setRevealed(el, account, revealed) {
    el.key.textContent = revealed ? groupKey(account.secret) : MASK;
    el.key.classList.toggle("is-masked", !revealed);
    el.reveal.textContent = revealed ? "Hide" : "Reveal";
    el.reveal.setAttribute("aria-pressed", String(revealed));
  }

  function renderCard(account) {
    const node = $("card-template").content.firstElementChild.cloneNode(true);
    const q = (sel) => node.querySelector(sel);
    const el = {
      node, key: q(".key"), reveal: q(".reveal"), code: q(".code"), timer: q(".timer"), fill: q(".timer-fill"),
    };
    const title = account.issuer || account.account || "Unnamed account";
    const uri = A.buildUri(account);

    q(".issuer").textContent = title;
    q(".account").textContent = account.issuer ? account.account : "";
    q(".avatar").textContent = title.trim().charAt(0).toUpperCase() || "?";
    q(".avatar").style.setProperty("--hue", String(hueOf(title)));
    q(".meta").textContent = [account.type.toUpperCase(), account.algorithm,
      account.digits + " digits", account.type === "hotp" ? "counter " + account.counter : account.period + "s"].join("\n");
    q(".source").textContent = "from " + account.source;

    const canvas = q(".qr");
    out.drawQr(canvas, uri, 6);
    canvas.setAttribute("aria-label", "QR code for " + title);

    setRevealed(el, account, $("reveal-all").checked);
    el.reveal.addEventListener("click", () => setRevealed(el, account, el.reveal.getAttribute("aria-pressed") !== "true"));
    q(".copy-key").addEventListener("click", (e) => copy(account.secret, e.currentTarget));
    q(".copy-uri").addEventListener("click", (e) => copy(uri, e.currentTarget));
    el.code.addEventListener("click", () => {
      if (el.code.dataset.raw) {
        navigator.clipboard?.writeText(el.code.dataset.raw).catch(() => {});
        el.code.classList.add("is-copied");
        setTimeout(() => el.code.classList.remove("is-copied"), 600);
      }
    });
    q(".download-png").addEventListener("click", async () => {
      try {
        out.download(await out.pngBlob(uri), out.slugify(title + " " + account.account) + ".png");
      } catch (e) {
        say("PNG download failed: " + e.message, "error");
      }
    });

    cards.set(A.dedupeKey(account), { account, el });
    $("grid").appendChild(node);
  }

  async function tick() {
    const now = Date.now();
    for (const { account, el } of cards.values()) {
      let code = null;
      try {
        code = await out.currentCode(account, now);
      } catch (_) {
        code = null;
      }
      if (code === null) {
        el.code.textContent = account.algorithm === "MD5" ? "MD5: not supported in browsers" : "Code unavailable here";
        el.code.classList.add("is-na");
        el.timer.hidden = true;
        continue;
      }
      el.code.dataset.raw = code;
      el.code.textContent = code.length === 6 ? code.slice(0, 3) + " " + code.slice(3) : code.length === 8 ? code.slice(0, 4) + " " + code.slice(4) : code;
      if (account.type === "hotp") {
        el.timer.hidden = true;
        continue;
      }
      const left = out.secondsLeft(account, now);
      el.fill.style.transform = "scaleX(" + (left / account.period).toFixed(3) + ")";
      el.timer.classList.toggle("is-low", left <= LOW_SECONDS);
      el.code.title = `Copy code (${left}s left)`;
    }
  }

  /* ---------- results bar ---------- */

  function syncResults() {
    const n = state.accounts.length;
    $("results").hidden = n === 0;
    $("count").textContent = String(n);
  }

  function wireResults() {
    $("reveal-all").addEventListener("change", (e) => {
      cards.forEach(({ account, el }) => setRevealed(el, account, e.target.checked));
    });
    $("zip-btn").addEventListener("click", async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      button.textContent = "Building ZIP…";
      try {
        out.download(await out.buildZip(state.accounts), "otp-unbundle-accounts.zip");
        say("ZIP downloaded. It contains every secret in plain form: delete it once you have imported.", "warn");
      } catch (err) {
        say("ZIP failed: " + err.message, "error");
      } finally {
        button.disabled = false;
        button.textContent = "Download all as ZIP";
      }
    });
    $("clear-btn").addEventListener("click", () => {
      closeCamera();
      state = Object.freeze({ accounts: [], keys: new Set(), batches: [] });
      cards.clear();
      $("grid").replaceChildren();
      $("messages").replaceChildren();
      $("reveal-all").checked = false;
      syncResults();
      say("Cleared. Nothing was stored anywhere; closing the tab is enough.", "ok");
    });
  }

  /* ---------- connection badge ---------- */

  function syncNetwork() {
    const offline = !navigator.onLine;
    $("net-status").classList.toggle("is-offline", offline);
    $("net-text").textContent = offline ? "Offline. Perfect." : "Online · you can switch WiFi off now";
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("paste-key").textContent = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl";
    wireInputs();
    wireResults();
    syncNetwork();
    window.addEventListener("online", syncNetwork);
    window.addEventListener("offline", syncNetwork);
    setInterval(tick, 1000);
    if (location.hash === "#sample") $("sample-btn").click();
  });
})((window.OTPU = window.OTPU || {}));
