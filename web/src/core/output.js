/* TOTP/HOTP codes (Web Crypto), QR rendering (canvas, PNG, SVG) and the ZIP bundle. */
(function (ns) {
  "use strict";

  const enc = ns.encoding;
  const HASH = { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" };
  const QR_SCALE = 10;
  const QR_BORDER = 4;

  /* ---- one-time codes ---- */

  const keyCache = new Map();

  /** Forget every cached HMAC key, e.g. when the user clears the page. */
  const clearKeys = () => keyCache.clear();

  async function hmacKey(account) {
    const id = account.algorithm + ":" + account.secret;
    if (!keyCache.has(id)) {
      const raw = enc.base32ToBytes(account.secret);
      const params = { name: "HMAC", hash: HASH[account.algorithm] };
      keyCache.set(id, crypto.subtle.importKey("raw", raw, params, false, ["sign"]));
    }
    return keyCache.get(id);
  }

  /** Returns the current code, or null when the browser cannot compute it (MD5, no Web Crypto). */
  async function currentCode(account, nowMs) {
    if (!HASH[account.algorithm] || !(window.crypto && crypto.subtle)) return null;
    const counter =
      account.type === "hotp" ? account.counter : Math.floor((nowMs || Date.now()) / 1000 / account.period);
    const msg = new Uint8Array(8);
    let c = BigInt(counter);
    for (let i = 7; i >= 0; i--) {
      msg[i] = Number(c & 0xffn);
      c >>= 8n;
    }
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(account), msg));
    const offset = mac[mac.length - 1] & 0x0f;
    const bin =
      ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
    return String(bin % 10 ** account.digits).padStart(account.digits, "0");
  }

  const secondsLeft = (account, nowMs) =>
    account.period - (Math.floor((nowMs || Date.now()) / 1000) % account.period);

  /* ---- QR codes ---- */

  function qrMatrix(text) {
    const qr = window.qrcode(0, "M");
    qr.addData(text, "Byte");
    qr.make();
    const size = qr.getModuleCount();
    const rows = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      for (let c = 0; c < size; c++) row.push(qr.isDark(r, c));
      rows.push(row);
    }
    return rows;
  }

  function drawQr(canvas, text, scale) {
    const matrix = qrMatrix(text);
    const s = scale || QR_SCALE;
    const total = (matrix.length + QR_BORDER * 2) * s;
    canvas.width = total;
    canvas.height = total;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, total, total);
    ctx.fillStyle = "#000";
    matrix.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) ctx.fillRect((c + QR_BORDER) * s, (r + QR_BORDER) * s, s, s);
      })
    );
    return canvas;
  }

  const pngBlob = (text) =>
    new Promise((resolve, reject) =>
      drawQr(document.createElement("canvas"), text).toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))),
        "image/png"
      )
    );

  function svgText(text) {
    const matrix = qrMatrix(text);
    const total = matrix.length + QR_BORDER * 2;
    let path = "";
    matrix.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) path += "M" + (c + QR_BORDER) + " " + (r + QR_BORDER) + "h1v1h-1z";
      })
    );
    return (
      '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" width="' +
      total * QR_SCALE + '" height="' + total * QR_SCALE + '" shape-rendering="crispEdges">' +
      '<title>otpauth QR code</title><rect width="100%" height="100%" fill="#fff"/>' +
      '<path fill="#000" d="' + path + '"/></svg>\n'
    );
  }

  /* ---- export bundle (same layout as the CLI) ---- */

  function slugify(text) {
    const slug = String(text)
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60)
      .replace(/-+$/, "");
    return slug || "account";
  }

  const folderName = (index, a) =>
    String(index).padStart(2, "0") + "-" + slugify([a.issuer, a.account].filter(Boolean).join(" "));

  const csvCell = (v) => (/[",\n\r]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));

  async function buildZip(accounts) {
    const zip = new window.JSZip();
    const rows = [];
    for (const [i, a] of accounts.entries()) {
      const uri = ns.accounts.buildUri(a);
      const folder = zip.folder(folderName(i + 1, a));
      folder.file("qr.png", await pngBlob(uri));
      folder.file("qr.svg", svgText(uri));
      folder.file("uri.txt", uri + "\n");
      const { source, ...rest } = a;
      rows.push({ ...rest, uri, folder: folderName(i + 1, a) });
    }
    const cols = ["issuer", "account", "secret", "type", "algorithm", "digits", "period", "counter", "uri"];
    const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n");
    zip.file("accounts.csv", csv + "\r\n");
    zip.file("accounts.json", JSON.stringify(rows, null, 2) + "\n");
    return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  ns.output = { clearKeys, currentCode, secondsLeft, drawQr, pngBlob, svgText, buildZip, download, slugify, folderName };
})((window.OTPU = window.OTPU || {}));
