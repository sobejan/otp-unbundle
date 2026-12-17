/* Base32 / Base64 helpers and a minimal protobuf reader/writer. No dependencies. */
(function (ns) {
  "use strict";

  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  /** Raw bytes -> RFC 4648 Base32 without padding. */
  function bytesToBase32(bytes) {
    let bits = 0;
    let value = 0;
    let out = "";
    for (const byte of bytes) {
      value = (value << 8) | byte;
      bits += 8;
      while (bits >= 5) {
        out += B32[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }

  /** Base32 (any case, spaces, dashes, padding) -> bytes. Throws on invalid input. */
  function base32ToBytes(text) {
    const clean = String(text).replace(/[\s-]/g, "").replace(/=+$/, "").toUpperCase();
    if (!clean) throw new Error("empty secret");
    let bits = 0;
    let value = 0;
    const out = [];
    for (const ch of clean) {
      const index = B32.indexOf(ch);
      if (index < 0) throw new Error("invalid Base32 character: " + ch);
      value = (value << 5) | index;
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 255);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  }

  const normalizeSecret = (text) => bytesToBase32(base32ToBytes(text));

  /** Tolerant Base64 decode: fixes '+' turned into ' ', URL-safe alphabet, missing padding. */
  function base64ToBytes(text) {
    let clean = String(text).trim().replace(/ /g, "+").replace(/[\r\n]/g, "");
    clean = clean.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
    clean += "=".repeat((4 - (clean.length % 4)) % 4);
    if (!/^[A-Za-z0-9+/]*=*$/.test(clean)) throw new Error("data= is not valid Base64");
    const binary = atob(clean);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  }

  function bytesToBase64(bytes) {
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  }

  /* ---- protobuf wire format (varint + length-delimited only) ---- */

  function readVarint(buf, pos) {
    let result = 0n;
    let shift = 0n;
    for (;;) {
      if (pos >= buf.length) throw new Error("truncated varint");
      const byte = buf[pos++];
      result |= BigInt(byte & 0x7f) << shift;
      if (!(byte & 0x80)) return [result, pos];
      shift += 7n;
      if (shift >= 64n) throw new Error("varint too long");
    }
  }

  /** Returns [{field, wire, value}] where value is a Number (varint) or Uint8Array. */
  function readFields(buf) {
    const fields = [];
    let pos = 0;
    while (pos < buf.length) {
      const [key, afterKey] = readVarint(buf, pos);
      pos = afterKey;
      const field = Number(key >> 3n);
      const wire = Number(key & 7n);
      if (field === 0) throw new Error("invalid field number 0");
      if (wire === 0) {
        const [value, next] = readVarint(buf, pos);
        fields.push({ field, wire, value: Number(BigInt.asIntN(64, value)) });
        pos = next;
      } else if (wire === 2) {
        const [len, next] = readVarint(buf, pos);
        const end = next + Number(len);
        if (end > buf.length) throw new Error("truncated field");
        fields.push({ field, wire, value: buf.subarray(next, end) });
        pos = end;
      } else if (wire === 1) {
        pos += 8;
      } else if (wire === 5) {
        pos += 4;
      } else {
        throw new Error("unsupported wire type " + wire);
      }
      if (pos > buf.length) throw new Error("truncated field");
    }
    return fields;
  }

  function encodeVarint(n) {
    let value = BigInt.asUintN(64, BigInt(n));
    const out = [];
    do {
      let byte = Number(value & 0x7fn);
      value >>= 7n;
      if (value) byte |= 0x80;
      out.push(byte);
    } while (value);
    return out;
  }

  function encodeField(field, value) {
    if (typeof value === "number") return [...encodeVarint((field << 3) | 0), ...encodeVarint(value)];
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
    return [...encodeVarint((field << 3) | 2), ...encodeVarint(bytes.length), ...bytes];
  }

  ns.encoding = {
    bytesToBase32,
    base32ToBytes,
    normalizeSecret,
    base64ToBytes,
    bytesToBase64,
    readFields,
    encodeField,
  };
})((window.OTPU = window.OTPU || {}));
