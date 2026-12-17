/* Find every QR code in an image (BarcodeDetector when available, jsQR with masking otherwise)
   and scan the webcam live. */
(function (ns) {
  "use strict";

  const MAX_SIDE = 1600;
  const MAX_CODES = 16;

  async function loadBitmap(file) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (_) {
      // Some browsers (and HEIC outside Safari) fail createImageBitmap; try an <img>.
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      } catch (e) {
        const heic = /\.hei[cf]$/i.test(file.name || "") || /heic|heif/i.test(file.type || "");
        throw new Error(heic ? "This browser cannot read HEIC. Use Safari, or convert the photo to PNG/JPG." : "Cannot read this image.");
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }

  function toCanvas(source, maxSide) {
    const w = source.width || source.videoWidth;
    const h = source.height || source.videoHeight;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function detectNative(canvas) {
    if (typeof window.BarcodeDetector !== "function") return [];
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (!formats.includes("qr_code")) return [];
      const found = await new window.BarcodeDetector({ formats: ["qr_code"] }).detect(canvas);
      return found.map((b) => b.rawValue).filter(Boolean);
    } catch (_) {
      return [];
    }
  }

  /** jsQR finds one code per pass: paint over each hit and scan again to find the rest.
      region limits the search to part of the canvas (coordinates stay canvas-relative). */
  function detectJsQr(canvas, region) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const r = region || { x: 0, y: 0, w: canvas.width, h: canvas.height };
    const results = [];
    for (let i = 0; i < MAX_CODES; i++) {
      const { data, width, height } = ctx.getImageData(r.x, r.y, r.w, r.h);
      const hit = window.jsQR(data, width, height, { inversionAttempts: "attemptBoth" });
      if (!hit || !hit.data) break;
      results.push(hit.data);
      const l = hit.location;
      const pts = [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner];
      const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
      const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      pts.forEach((p, n) => {
        const x = r.x + cx + (p.x - cx) * 1.3;
        const y = r.y + cy + (p.y - cy) * 1.3;
        n ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
    }
    return results;
  }

  /** Several codes in one frame confuse jsQR's finder-pattern locator, so also scan
      overlapping windows: vertical strips, horizontal strips, then a 2x2 grid. */
  const WINDOWS = [
    [1 / 2, 1], [1, 1 / 2], [1 / 3, 1], [1, 1 / 3], [1 / 2, 1 / 2],
  ];

  function detectJsQrTiled(canvas) {
    const found = detectJsQr(canvas);
    const W = canvas.width;
    const H = canvas.height;
    for (const [fx, fy] of WINDOWS) {
      const w = Math.round(W * fx);
      const h = Math.round(H * fy);
      for (let y = 0; y + h <= H + 1; y += Math.max(1, Math.round(h / 2))) {
        for (let x = 0; x + w <= W + 1; x += Math.max(1, Math.round(w / 2))) {
          const region = { x, y, w: Math.min(w, W - x), h: Math.min(h, H - y) };
          if (region.w > 40 && region.h > 40) found.push(...detectJsQr(canvas, region));
          if (fx === 1) break;
        }
        if (fy === 1) break;
      }
    }
    return found;
  }

  /** All QR texts in an image file, deduplicated, in detection order. */
  async function scanImageFile(file) {
    const bitmap = await loadBitmap(file);
    try {
      const found = new Set(await detectNative(toCanvas(bitmap, 4000)));
      for (const side of [MAX_SIDE, 3200, 800]) {
        detectJsQrTiled(toCanvas(bitmap, side)).forEach((t) => found.add(t));
        if (found.size) break;
      }
      return [...found];
    } finally {
      if (bitmap.close) bitmap.close();
    }
  }

  /* ---- webcam ---- */

  /** Starts scanning; calls onText(text) for each new code. Returns a stop() function.
      If signal is aborted before the camera is running, the stream is released and this rejects
      with an AbortError, so a panel closed during the permission prompt never leaves it on. */
  async function startCamera(video, onText, signal) {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      throw new Error("Camera access needs HTTPS (or localhost) and a browser that supports it.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
      audio: false,
    });
    const release = () => stream.getTracks().forEach((track) => track.stop());
    const cancelled = () => new DOMException("Camera start cancelled", "AbortError");
    if (signal && signal.aborted) {
      release();
      throw cancelled();
    }
    try {
      video.srcObject = stream;
      video.setAttribute("playsinline", "");
      await video.play();
    } catch (e) {
      release();
      throw signal && signal.aborted ? cancelled() : e;
    }
    const seen = new Set();
    let running = true;
    let busy = false;
    const scanFrame = async () => {
      busy = true;
      try {
        const canvas = toCanvas(video, 960);
        const texts = (await detectNative(canvas)).concat(detectJsQr(canvas));
        texts.filter((t) => !seen.has(t)).forEach((t) => {
          seen.add(t);
          onText(t);
        });
      } finally {
        busy = false;
      }
    };
    const tick = async () => {
      if (!running) return;
      if (!busy && video.readyState >= 2) await scanFrame();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return function stop() {
      running = false;
      release();
      video.srcObject = null;
    };
  }

  ns.scan = { scanImageFile, startCamera };
})((window.OTPU = window.OTPU || {}));
