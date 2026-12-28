'use strict';

/**
 * Kamera-Erkennung: nimmt das Live-Bild auf, vergleicht es mit einem
 * Referenzbild des leeren Boards und erkennt den Punkt, an dem ein Dart
 * stehen geblieben ist (Frame-Differenz + Blob-Suche). Der Treffer wird
 * über die Board-Kalibrierung in ein Segment übersetzt.
 */
const Vision = {
  video: null,
  overlay: null,
  octx: null,
  stream: null,
  running: false,
  raf: 0,

  // Kalibrierung, normalisiert auf die Video-Box (0..1)
  calib: null,          // { cx, cy, r }
  calibrating: false,   // Schritt 1/2 aktiv

  // Verarbeitung
  procH: 180,
  procW: 240,
  pcanvas: null,
  pctx: null,
  baseline: null,
  candidate: null,      // { x, y, frames } in Proc-Koordinaten
  lastHit: null,        // { x, y } in Proc-Koordinaten, für das Overlay
  cooldownUntil: 0,
  rebaseAt: 0,
  lastTick: 0,
  detectMinArea: 10,

  onDart: null,         // callback(hit) – hit von scoreFromPoint

  STORAGE_KEY: 'dartAutoScoring.calib',

  async start(video, overlay) {
    this.video = video;
    this.overlay = overlay;
    this.octx = overlay.getContext('2d');
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = this.stream;
    await new Promise((res) => { video.onloadedmetadata = res; });
    await video.play();

    this._resize();
    this.pcanvas = document.createElement('canvas');
    this.pctx = this.pcanvas.getContext('2d', { willReadFrequently: true });
    this.baseline = null;
    this.candidate = null;
    this.lastHit = null;
    this._loadCalib();
    this.running = true;
    this.lastTick = 0;
    this._tick();
  },

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
  },

  /** Kalibrierung starten: die nächsten zwei Taps sind Mitte / Rand. */
  beginCalibration() {
    this.calibrating = 'center';
    this._setCalStatus('Mitte des Boards antippen');
  },

  /** Tap auf dem Overlay (normalisierte Koordinaten 0..1). */
  tap(nx, ny) {
    if (!this.calibrating) return;
    if (this.calibrating === 'center') {
      this.calib = { cx: nx, cy: ny, r: 0.3 };
      this.calibrating = 'radius';
      this._setCalStatus('Jetzt den äußeren Rand des Doppelrings antippen');
    } else {
      const w = this.overlay.clientWidth || 1;
      const h = this.overlay.clientHeight || 1;
      // Radius in Pixeln messen, relativ zur Bildbreite speichern
      const rPx = Math.hypot((nx - this.calib.cx) * w, (ny - this.calib.cy) * h);
      if (rPx / w < 0.05) {
        this._setCalStatus('Zu nah an der Mitte – bitte erneut antippen');
        return;
      }
      this.calib.r = rPx / w;
      this.calibrating = false;
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.calib));
      this.baseline = null; // Referenzbild neu aufnehmen
      this._setCalStatus('Kalibriert ✓');
    }
  },

  resetBaseline() {
    this.baseline = null;
    this.candidate = null;
  },

  // ---------- intern ----------

  _resize() {
    const v = this.video;
    const ratio = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 4 / 3;
    this.procW = Math.round(this.procH * ratio);
  },

  _loadCalib() {
    try {
      const s = localStorage.getItem(this.STORAGE_KEY);
      if (s) this.calib = JSON.parse(s);
    } catch (e) { /* ohne Kalibrierung weiter */ }
  },

  _setCalStatus(t) {
    const el = document.getElementById('calStatus');
    if (el) el.textContent = t;
  },

  _tick() {
    if (!this.running) return;
    this.raf = requestAnimationFrame(() => this._tick());

    const now = performance.now();
    if (now - this.lastTick < 70) return; // ~14 fps reicht
    this.lastTick = now;

    const v = this.video;
    if (!v.videoWidth) return;

    this.pcanvas.width = this.procW;
    this.pcanvas.height = this.procH;
    this.pctx.drawImage(v, 0, 0, this.procW, this.procH);
    const gray = this._toGray(
      this.pctx.getImageData(0, 0, this.procW, this.procH).data
    );

    if (!this.baseline) {
      this.baseline = gray.slice();
    } else if (now >= this.rebaseAt) {
      // Dart steckt inzwischen im Board -> neues Referenzbild
      this.baseline = gray.slice();
    }

    this._detect(gray, now);
    this._drawOverlay();
  },

  _toGray(data) {
    const n = data.length / 4;
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const j = i * 4;
      out[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
    }
    return out;
  },

  _detect(gray, now) {
    const W = this.procW, H = this.procH, total = W * H;
    const mask = new Uint8Array(total);
    let changed = 0;
    for (let i = 0; i < total; i++) {
      if (Math.abs(gray[i] - this.baseline[i]) > 38) { mask[i] = 1; changed++; }
    }

    // Große Aenderung = Licht/Kamera hat sich bewegt -> nur neu referenzieren
    if (changed > total * 0.18) {
      this.baseline = gray.slice();
      this.candidate = null;
      this._setDet('Referenzbild neu aufgenommen');
      return;
    }

    if (changed < this.detectMinArea || now < this.cooldownUntil) {
      if (now >= this.cooldownUntil) this.candidate = null;
      return;
    }

    const blob = this._largestBlob(mask, W, H);
    if (!blob || blob.area < this.detectMinArea || blob.area > total * 0.06) return;

    // Muss im/nah am Board liegen (Pixel-Distanz zur kalibrierten Mitte)
    if (this.calib && this.calib.r > 0) {
      const dxPx = (blob.cx / W - this.calib.cx) * W;
      const dyPx = (blob.cy / H - this.calib.cy) * H;
      if (Math.hypot(dxPx, dyPx) > this.calib.r * W * 1.35) return;
    }

    // Stabilitaet: fliegende Darts wandern, steckende bleiben
    if (this.candidate &&
        Math.hypot(blob.cx - this.candidate.x, blob.cy - this.candidate.y) < 5) {
      this.candidate.frames++;
    } else {
      this.candidate = { x: blob.cx, y: blob.cy, frames: 1 };
    }

    if (this.candidate.frames < 4) {
      this._setDet('Bewegung erkannt …');
      return;
    }

    // Dart erkannt!
    this.lastHit = { x: blob.cx, y: blob.cy };
    this.cooldownUntil = now + 2500;
    this.rebaseAt = now + 1600;
    this.candidate = null;

    let hit = null;
    if (!this.calib || !(this.calib.r > 0)) {
      this._setDet('Ohne Kalibrierung keine Wertung – bitte kalibrieren');
      return;
    }
    const dx = ((blob.cx / W - this.calib.cx) * W) / (this.calib.r * W);
    const dy = ((blob.cy / H - this.calib.cy) * H) / (this.calib.r * W);
    hit = scoreFromPoint(dx, dy);

    this._setDet(hit ? ('Erkannt: ' + hit.label + ' (' + hit.value + ')')
                     : 'Dart erkannt, aber außerhalb des Boards');
    if (hit && this.onDart) this.onDart(hit);
  },

  _largestBlob(mask, W, H) {
    const seen = new Uint8Array(W * H);
    const stack = new Int32Array(W * H);
    let best = null;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || seen[i]) continue;
      let sp = 0;
      stack[sp++] = i; seen[i] = 1;
      let area = 0, sx = 0, sy = 0;
      while (sp > 0) {
        const j = stack[--sp];
        const x = j % W;
        area++; sx += x; sy += (j - x) / W;
        if (x > 0     && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; stack[sp++] = j - 1; }
        if (x < W - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; stack[sp++] = j + 1; }
        if (j >= W     && mask[j - W] && !seen[j - W]) { seen[j - W] = 1; stack[sp++] = j - W; }
        if (j < mask.length - W && mask[j + W] && !seen[j + W]) { seen[j + W] = 1; stack[sp++] = j + W; }
      }
      if (!best || area > best.area) {
        best = { area, cx: sx / area, cy: sy / area };
      }
    }
    return best;
  },

  _drawOverlay() {
    const c = this.overlay;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = this.octx;
    ctx.clearRect(0, 0, w, h);

    if (this.calib) {
      ctx.strokeStyle = 'rgba(79, 140, 255, .9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(this.calib.cx * w, this.calib.cy * h, this.calib.r * w, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(79, 140, 255, .9)';
      ctx.beginPath();
      ctx.arc(this.calib.cx * w, this.calib.cy * h, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.lastHit) {
      ctx.strokeStyle = 'rgba(55, 201, 120, .95)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc((this.lastHit.x / this.procW) * w,
              (this.lastHit.y / this.procH) * h, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
  },

  _setDet(t) {
    const el = document.getElementById('detStatus');
    if (el) el.textContent = t;
  }
};
