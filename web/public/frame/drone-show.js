/* Drone show: thousands of tiny glowing drones rise from behind a city skyline, swirl into a turning
 * globe, then fly into a portrait made from a photo and hold it like real drone-show footage, with a
 * name written in drones underneath and fireworks (with synthesized firecracker sound) around it.
 *
 * Plain ES2017, one <canvas>, no libraries and no network. Used by the frame (frame-extras.js) as
 *   var show = window.DroneShow.create(canvas, { photo: dataUrl, name: "ISHU", sound: true,
 *                                                 loop: false, endAt: 19.3, onEnd: fn });
 *   show.reveal();  show.setSound(true);  show.stop();
 *   window.DroneShow.prepare(dataUrl, cb)  analyses the photo ahead of time (1-2 s of work on an old
 *                                          phone), so the show starts instantly when it's needed.
 * Slow phones: the show measures its own frame rate and steps down (sharper canvas off, fewer
 * firework sparks) instead of stuttering, and its clock follows real time, so it ends on schedule.
 * Every number below was tuned by testing; keep them unless you test again.
 */
(function () {
  "use strict";

  // ------------------------------------------------------------ helpers ---
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smoothstep(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function smootherstep(x) { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function percentile(arr, p) {
    if (!arr.length) return 0;
    var s = Array.prototype.slice.call(arr).sort(function (a, b) { return a - b; });
    return s[clamp(Math.floor(p * (s.length - 1)), 0, s.length - 1)];
  }
  function lum(r, g, b) { return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }

  // Show timeline (seconds in the 27 s loop).
  var LOOP = 27, T_LIFT = 1.2, T_GLOBE = 4, T_TURN = 4.8, T_FACE = 8.3, T_HOLD_END = 19.3,
      T_BACK_GLOBE = 22.8, T_LAND = 26.2, T_FADE = 26;

  // ---------------------------------------------------------- the photo ---
  // Draws an image (or a crop of it) into a small canvas 360 px wide and returns its pixels.
  function readPixels(img, crop) {
    var sw = crop ? crop.w : img.naturalWidth || img.width;
    var sh = crop ? crop.h : img.naturalHeight || img.height;
    var AW = 360, AH = Math.max(40, Math.round(360 * sh / sw));
    var c = document.createElement("canvas");
    c.width = AW; c.height = AH;
    var x = c.getContext("2d");
    x.drawImage(img, crop ? crop.x : 0, crop ? crop.y : 0, sw, sh, 0, 0, AW, AH);
    return { AW: AW, AH: AH, data: x.getImageData(0, 0, AW, AH).data, srcW: sw, srcH: sh };
  }

  // a) Background removal. Returns a Uint8Array mask (1 = subject) or null when it can't separate.
  function removeBackground(P, oval) {
    var AW = P.AW, AH = P.AH, d = P.data, N = AW * AH;
    // Learn the background from the top 3 rows and the outer 3 columns of the upper 62%.
    var samples = [];
    function addSample(x, y) { var i = (y * AW + x) * 4; if (d[i + 3] >= 128) samples.push([d[i], d[i + 1], d[i + 2]]); }
    for (var y = 0; y < 3; y++) for (var x = 0; x < AW; x++) addSample(x, y);
    for (y = 3; y < AH * 0.62; y++) for (x = 0; x < 3; x++) { addSample(x, y); addSample(AW - 1 - x, y); }
    var clusters = [];
    if (samples.length) {
      // k-means, k = 4, 10 iterations.
      var k = 4, cent = [];
      for (var c = 0; c < k; c++) cent.push(samples[Math.floor((c + 0.5) * samples.length / k)].slice());
      var counts = [];
      for (var it = 0; it < 10; it++) {
        var sum = [], n;
        for (c = 0; c < k; c++) sum.push([0, 0, 0]);
        counts = [0, 0, 0, 0];
        for (var s = 0; s < samples.length; s++) {
          var p = samples[s], best = 0, bd = 1e9;
          for (c = 0; c < k; c++) {
            var dr = p[0] - cent[c][0], dg = p[1] - cent[c][1], db = p[2] - cent[c][2];
            var dd = dr * dr + dg * dg + db * db;
            if (dd < bd) { bd = dd; best = c; }
          }
          sum[best][0] += p[0]; sum[best][1] += p[1]; sum[best][2] += p[2]; counts[best]++;
        }
        for (c = 0; c < k; c++) if (counts[c]) { n = counts[c]; cent[c] = [sum[c][0] / n, sum[c][1] / n, sum[c][2] / n]; }
      }
      for (c = 0; c < k; c++) if (counts[c] >= samples.length * 0.1) clusters.push(cent[c]);
    }
    var bgDist = new Float32Array(N);
    function distTo(r, g, b) {
      var bd = 1e9;
      for (var c = 0; c < clusters.length; c++) {
        var dr = r - clusters[c][0], dg = g - clusters[c][1], db = b - clusters[c][2];
        var dd = dr * dr + dg * dg + db * db;
        if (dd < bd) bd = dd;
      }
      return Math.sqrt(bd);
    }
    for (var i = 0; i < N; i++) bgDist[i] = clusters.length ? distTo(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) : 1e9;
    var sd = samples.map(function (p) { return distTo(p[0], p[1], p[2]); });
    var spread = percentile(sd, 0.85);
    var tol = clamp(spread * 1.6 + 16, 24, 72);

    function protectedPx(x, y) {
      var ex = (x - oval.cx) / oval.rx, ey = (y - oval.cy) / oval.ry;
      return ex * ex + ey * ey <= 1;
    }
    // Flood-fill the background from all four borders.
    var bg = new Uint8Array(N), stack = [];
    function tryPush(x, y) {
      var i = y * AW + x;
      if (bg[i]) return;
      var transparent = d[i * 4 + 3] < 128;
      if (!transparent && (bgDist[i] >= tol || protectedPx(x, y))) return;
      bg[i] = 1; stack.push(i);
    }
    for (x = 0; x < AW; x++) { tryPush(x, 0); tryPush(x, AH - 1); }
    for (y = 0; y < AH; y++) { tryPush(0, y); tryPush(AW - 1, y); }
    while (stack.length) {
      i = stack.pop();
      x = i % AW; y = (i - x) / AW;
      if (x > 0) tryPush(x - 1, y);
      if (x < AW - 1) tryPush(x + 1, y);
      if (y > 0) tryPush(x, y - 1);
      if (y < AH - 1) tryPush(x, y + 1);
    }
    // Keep only the largest connected piece of what's left.
    var mask = largestPiece(bg, AW, AH);
    var kept = 0;
    for (i = 0; i < N; i++) kept += mask[i];
    if (kept < N * 0.05 || kept > N * 0.92) return null;
    return mask;
  }

  function largestPiece(bg, AW, AH) {
    var N = AW * AH, label = new Int32Array(N), bestLabel = 0, bestSize = 0, cur = 0, stack = [];
    for (var s = 0; s < N; s++) {
      if (bg[s] || label[s]) continue;
      cur++; var size = 0; label[s] = cur; stack.push(s);
      while (stack.length) {
        var i = stack.pop(); size++;
        var x = i % AW, y = (i - x) / AW;
        var nb = [x > 0 ? i - 1 : -1, x < AW - 1 ? i + 1 : -1, y > 0 ? i - AW : -1, y < AH - 1 ? i + AW : -1];
        for (var k = 0; k < 4; k++) { var j = nb[k]; if (j >= 0 && !bg[j] && !label[j]) { label[j] = cur; stack.push(j); } }
      }
      if (size > bestSize) { bestSize = size; bestLabel = cur; }
    }
    var mask = new Uint8Array(N);
    for (s = 0; s < N; s++) mask[s] = label[s] === bestLabel && bestLabel ? 1 : 0;
    return mask;
  }

  function isSkinYCbCr(r, g, b) {
    var Y = 0.299 * r + 0.587 * g + 0.114 * b;
    var Cb = 128 - 0.1687 * r - 0.3313 * g + 0.5 * b;
    var Cr = 128 + 0.5 * r - 0.4187 * g - 0.0813 * b;
    return Y > 30 && Cr > 136 && Cr < 178 && Cb > 80 && Cb < 132 && r > b;
  }

  // b) Face finding inside the subject. Returns { box: {x,y,w,h}, oval: {cx,cy,rx,ry} }.
  function findFace(P, mask) {
    var AW = P.AW, AH = P.AH, d = P.data, N = AW * AH, i, x, y;
    var subjTop = AH, subjBot = 0, colourSum = 0, count = 0;
    for (i = 0; i < N; i++) if (mask[i]) {
      y = Math.floor(i / AW);
      if (y < subjTop) subjTop = y;
      if (y > subjBot) subjBot = y;
      var r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      colourSum += Math.max(r, g, b) - Math.min(r, g, b); count++;
    }
    var subjH = Math.max(1, subjBot - subjTop);
    var cand = new Uint8Array(N);
    if (count && colourSum / count < 16) {
      // Black-and-white photo: the brighter pixels in the upper 70% of the subject.
      var ls = [];
      for (i = 0; i < N; i++) if (mask[i] && Math.floor(i / AW) < subjTop + subjH * 0.7) ls.push(lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]));
      var cut = percentile(ls, 0.62);
      for (i = 0; i < N; i++) if (mask[i] && Math.floor(i / AW) < subjTop + subjH * 0.7 && lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > cut) cand[i] = 1;
    } else {
      var skinY = [];
      for (i = 0; i < N; i++) if (mask[i] && isSkinYCbCr(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) { cand[i] = 1; skinY.push(lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])); }
      var p90 = percentile(skinY, 0.9);
      for (i = 0; i < N; i++) if (cand[i] && lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) <= 0.55 * p90) cand[i] = 0;
      // Faces sit in the upper part of a bust; this keeps arms and chest from merging into the face blob.
      for (i = 0; i < N; i++) if (cand[i] && Math.floor(i / AW) > subjTop + subjH * 0.6) cand[i] = 0;
    }
    // Connected blobs.
    var label = new Int32Array(N), minSize = Math.max(30, N * 0.0004), best = null, bestScore = -1, cur = 0, stack = [];
    for (var s = 0; s < N; s++) {
      if (!cand[s] || label[s]) continue;
      cur++; label[s] = cur; stack.push(s);
      var area = 0, x0 = AW, x1 = 0, y0 = AH, y1 = 0;
      while (stack.length) {
        i = stack.pop(); area++;
        x = i % AW; y = (i - x) / AW;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && cand[i - 1] && !label[i - 1]) { label[i - 1] = cur; stack.push(i - 1); }
        if (x < AW - 1 && cand[i + 1] && !label[i + 1]) { label[i + 1] = cur; stack.push(i + 1); }
        if (y > 0 && cand[i - AW] && !label[i - AW]) { label[i - AW] = cur; stack.push(i - AW); }
        if (y < AH - 1 && cand[i + AW] && !label[i + AW]) { label[i + AW] = cur; stack.push(i + AW); }
      }
      if (area < minSize) continue;
      var bw = x1 - x0 + 1, bh = y1 - y0 + 1, aspect = bh / bw, fill = area / (bw * bh);
      var score = Math.sqrt(area) *
        (aspect >= 0.7 && aspect <= 3 ? 1 : 0.35) *
        (fill > 0.4 ? 1 : fill > 0.25 ? 0.6 : 0.3) *
        (x0 === 0 || y0 === 0 || x1 === AW - 1 || y1 === AH - 1 ? 0.12 : 1) *
        (area > N * 0.25 ? 0.1 : 1) *
        (1 - 0.7 * Math.abs((x0 + x1) / 2 - AW / 2) / (AW / 2)) *
        clamp(1 - 0.6 * ((y0 + y1) / 2 - subjTop) / subjH, 0.2, 1);
      if (score > bestScore) { bestScore = score; best = { label: cur, x0: x0, x1: x1, y0: y0, y1: y1 }; }
    }
    if (!best) {
      var dw = AW * 0.26, dh = dw * 1.32;
      return { box: { x: AW / 2 - dw / 2, y: AH * 0.35 - dh / 2, w: dw, h: dh }, oval: { cx: AW / 2, cy: AH * 0.35, rx: dw / 2 * 1.06, ry: dh / 2 * 1.06 } };
    }
    // Size the face from the TOP 45% of the blob's rows (before neck, shoulders or a hand).
    var rows = Math.max(1, Math.round((best.y1 - best.y0 + 1) * 0.45)), widths = [], centres = [];
    for (y = best.y0; y < best.y0 + rows; y++) {
      var a = -1, z = -1;
      for (x = best.x0; x <= best.x1; x++) if (label[y * AW + x] === best.label) { if (a < 0) a = x; z = x; }
      if (a >= 0) { widths.push(z - a + 1); centres.push((a + z) / 2); }
    }
    var fw = Math.max(8, percentile(widths, 0.7));
    var fcx = centres.reduce(function (p, q) { return p + q; }, 0) / Math.max(1, centres.length);
    var fh = fw * 1.32, ftop = best.y0 - 0.08 * fw;
    return {
      box: { x: fcx - fw / 2, y: ftop, w: fw, h: fh },
      oval: { cx: fcx, cy: ftop + fh / 2, rx: fw / 2 * 1.06, ry: fh / 2 * 1.06 }
    };
  }

  // A soft head-and-shoulders shape around the face, for photos where the background can't be separated.
  function fallbackMask(P, face) {
    var AW = P.AW, AH = P.AH, m = new Uint8Array(AW * AH), o = face.oval;
    for (var y = 0; y < AH; y++) for (var x = 0; x < AW; x++) {
      var hx = (x - o.cx) / (o.rx * 1.45), hy = (y - (o.cy - o.ry * 0.12)) / (o.ry * 1.3);
      var sx = (x - o.cx) / (o.rx * 3.4), sy = (y - (o.cy + o.ry * 3.1)) / (o.ry * 2.1);
      var nx = (x - o.cx) / (o.rx * 0.75), ny = (y - (o.cy + o.ry * 1.2)) / (o.ry * 0.9);
      if (hx * hx + hy * hy <= 1 || sx * sx + sy * sy <= 1 || nx * nx + ny * ny <= 1) m[y * AW + x] = 1;
    }
    return m;
  }

  // Full analysis: a) background, b) face, c) re-crop small people, d) exposure, e) skin, f) bust.
  function analyse(img) {
    function pass(P) {
      var first = removeBackground(P, { cx: P.AW * 0.5, cy: P.AH * 0.42, rx: P.AW * 0.13, ry: P.AH * 0.18 });
      var all = new Uint8Array(P.AW * P.AH); all.fill(1);
      var face = findFace(P, first || all);
      var o = face.oval;
      var mask = removeBackground(P, { cx: o.cx, cy: o.cy, rx: o.rx * 1.2, ry: o.ry * 1.2 });
      var separated = !!mask;
      if (!mask) mask = fallbackMask(P, face);
      else face = findFace(P, mask);
      return { P: P, mask: mask, face: face, separated: separated };
    }
    var R = pass(readPixels(img));
    var f = R.face.box;
    if (f.h < R.P.AH * 0.24 && f.w < R.P.AW * 0.26) {
      // c) A small person: crop the original around the face and redo once.
      var k = R.P.srcW / R.P.AW;
      var cw = 3.6 * f.w * k, ch = 3.3 * f.h * k;
      var cx = (f.x + f.w / 2) * k - cw / 2, cy = f.y * k - 0.75 * f.h * k;
      cx = clamp(cx, 0, Math.max(0, R.P.srcW - cw)); cy = clamp(cy, 0, Math.max(0, R.P.srcH - ch));
      cw = Math.min(cw, R.P.srcW - cx); ch = Math.min(ch, R.P.srcH - cy);
      R = pass(readPixels(img, { x: cx, y: cy, w: cw, h: ch }));
    }
    var P = R.P, AW = P.AW, AH = P.AH, N = AW * AH, d = P.data, mask = R.mask, face = R.face, o = face.oval, i, x, y;
    function inOval(x, y, s) { var ex = (x - o.cx) / (o.rx * s), ey = (y - o.cy) / (o.ry * s); return ex * ex + ey * ey <= 1; }

    // d) Exposure: stretch 2% → 0 and 98.5% → 1 inside the subject, then gamma so the face's 60% → 0.66.
    var L = new Float32Array(N), sub = [], faceLs = [];
    for (i = 0; i < N; i++) {
      L[i] = lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      if (mask[i]) sub.push(L[i]);
    }
    var lo = percentile(sub, 0.02), hi = Math.max(lo + 0.02, percentile(sub, 0.985));
    for (y = 0; y < AH; y++) for (x = 0; x < AW; x++) if (inOval(x, y, 1) && mask[y * AW + x]) faceLs.push(clamp((L[y * AW + x] - lo) / (hi - lo), 0, 1));
    var f60 = clamp(percentile(faceLs, 0.6), 0.02, 0.98);
    var gamma = Math.log(0.66) / Math.log(f60);
    var px = new Float32Array(N * 3);
    for (i = 0; i < N; i++) {
      var nl = Math.pow(clamp((L[i] - lo) / (hi - lo), 0, 1), gamma);
      if (L[i] > 0.004) {
        var k2 = nl / L[i];
        px[i * 3] = Math.min(255, d[i * 4] * k2); px[i * 3 + 1] = Math.min(255, d[i * 4 + 1] * k2); px[i * 3 + 2] = Math.min(255, d[i * 4 + 2] * k2);
      } else { px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = nl * 255; }
      L[i] = lum(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
    }

    // e) Skin map from the face's average colour (centre half of the face oval).
    var fr = 0, fg = 0, fb = 0, fl = 0, fn = 0;
    for (y = 0; y < AH; y++) for (x = 0; x < AW; x++) if (inOval(x, y, 0.5)) { i = y * AW + x; fr += px[i * 3]; fg += px[i * 3 + 1]; fb += px[i * 3 + 2]; fl += L[i]; fn++; }
    fn = Math.max(1, fn); fr /= fn; fg /= fn; fb /= fn; fl /= fn;
    var FACE_L = Math.max(0.3, fl);
    var skin = new Uint8Array(N);
    for (i = 0; i < N; i++) {
      var dr = px[i * 3] - fr, dg = px[i * 3 + 1] - fg, db = px[i * 3 + 2] - fb;
      if (Math.sqrt(dr * dr + dg * dg + db * db) < 62 && L[i] > 0.6 * fl) skin[i] = 1;
    }

    // f) Bust: a gentle curve with rounded shoulders instead of the photo's straight bottom.
    var bust = new Uint8Array(N);
    for (y = 0; y < AH; y++) for (x = 0; x < AW; x++) {
      i = y * AW + x;
      var dx = (x - o.cx) / (AW / 2);
      if (mask[i] && y < AH * 0.985 - AH * 0.06 * dx * dx) bust[i] = 1;
    }
    return { AW: AW, AH: AH, px: px, L: L, mask: mask, bust: bust, skin: skin, face: face, FACE_L: FACE_L,
      skinColour: [fr, fg, fb], separated: R.separated };
  }

  // -------------------------------------------------------- drone colour ---
  function tint(r, g, b) {
    var c = [r * 1.35 + 30, g * 1.35 + 20, b * 1.35 + 25];
    var m = (c[0] + c[1] + c[2]) / 3;
    for (var k = 0; k < 3; k++) c[k] = Math.max(0, m + (c[k] - m) * 1.45);
    var mx = Math.max(c[0], c[1], c[2], 1);
    for (k = 0; k < 3; k++) c[k] = c[k] * 255 / mx;
    return c;
  }
  function rgbStr(c) { return "rgb(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + ")"; }
  function toWhite(c, t) { return [lerp(c[0], 255, t), lerp(c[1], 255, t), lerp(c[2], 255, t)]; }
  function hueSat(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, dl = mx - mn;
    var l = (mx + mn) / 2, s = dl === 0 ? 0 : dl / (1 - Math.abs(2 * l - 1));
    if (dl) {
      if (mx === r) h = 60 * (((g - b) / dl) % 6);
      else if (mx === g) h = 60 * ((b - r) / dl + 2);
      else h = 60 * ((r - g) / dl + 4);
    }
    if (h < 0) h += 360;
    return [h, s];
  }

  // ------------------------------------------------------- drone font ---
  var O_ = [[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0]];
  var P_ = [[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]];
  var FONT = {
    A: [[[0, 6], [2, 0], [4, 6]], [[0.7, 4], [3.3, 4]]],
    B: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]], [[3, 3], [4, 4], [4, 5], [3, 6], [0, 6]]],
    C: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]],
    D: [[[0, 0], [0, 6], [2.5, 6], [4, 4.5], [4, 1.5], [2.5, 0], [0, 0]]],
    E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
    F: [[[4, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]],
    G: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 3.5], [2.5, 3.5]]],
    H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
    I: [[[1, 0], [3, 0]], [[2, 0], [2, 6]], [[1, 6], [3, 6]]],
    J: [[[4, 0], [4, 5], [3, 6], [1, 6], [0, 5]]],
    K: [[[0, 0], [0, 6]], [[4, 0], [0, 3.5]], [[1.3, 2.6], [4, 6]]],
    L: [[[0, 0], [0, 6], [4, 6]]],
    M: [[[0, 6], [0, 0], [2, 3], [4, 0], [4, 6]]],
    N: [[[0, 6], [0, 0], [4, 6], [4, 0]]],
    O: [O_], P: [P_], Q: [O_, [[2.5, 4.5], [4, 6]]], R: [P_, [[2, 3], [4, 6]]],
    S: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 2], [1, 3], [3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
    T: [[[0, 0], [4, 0]], [[2, 0], [2, 6]]],
    U: [[[0, 0], [0, 5], [1, 6], [3, 6], [4, 5], [4, 0]]],
    V: [[[0, 0], [2, 6], [4, 0]]],
    W: [[[0, 0], [1, 6], [2, 3], [3, 6], [4, 0]]],
    X: [[[0, 0], [4, 6]], [[4, 0], [0, 6]]],
    Y: [[[0, 0], [2, 3], [4, 0]], [[2, 3], [2, 6]]],
    Z: [[[0, 0], [4, 0], [0, 6], [4, 6]]],
    "0": [O_], "1": [[[1, 1], [2, 0], [2, 6]], [[1, 6], [3, 6]]],
    "2": [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [0, 6], [4, 6]]],
    "3": [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [1.5, 3]], [[3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
    "4": [[[3, 6], [3, 0], [0, 4], [4, 4]]],
    "5": [[[4, 0], [0, 0], [0, 3], [3, 3], [4, 4], [4, 5], [3, 6], [0, 6]]],
    "6": [[[4, 0.5], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]],
    "7": [[[0, 0], [4, 0], [1.5, 6]]],
    "8": [[[1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3]]],
    "9": [[[4, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6]]],
    "-": [[[1, 3], [3, 3]]], "!": [[[2, 0], [2, 4.2]], [[2, 6], [2, 6]]], ".": [[[2, 6], [2, 6]]],
    "♥": [[[2, 6], [0, 3], [0, 1], [1, 0], [2, 1], [3, 0], [4, 1], [4, 3], [2, 6]]],
    "❤": [[[2, 6], [0, 3], [0, 1], [1, 0], [2, 1], [3, 0], [4, 1], [4, 3], [2, 6]]]
  };

  // Drone positions (screen px) along the strokes of the name. Returns [{x,y}].
  function nameDots(name, cx, top, textH, W) {
    name = String(name || "").toUpperCase().slice(0, 24);
    if (!name.trim()) return [];
    var unit = textH / 6, n = name.length;
    var total = function (u) { return (n * 4 + (n - 1) * 1.6) * u; };
    if (total(unit) > W * 0.82) unit = W * 0.82 / (n * 4 + (n - 1) * 1.6);
    var step = 0.78 * unit, x0 = cx - total(unit) / 2, y0 = top + (textH - 6 * unit) / 2, out = [];
    for (var ci = 0; ci < n; ci++) {
      var g = FONT[name[ci]];
      if (!g) continue;
      var ox = x0 + ci * 5.6 * unit;
      g.forEach(function (line) {
        if (line.length === 2 && line[0][0] === line[1][0] && line[0][1] === line[1][1]) { out.push({ x: ox + line[0][0] * unit, y: y0 + line[0][1] * unit }); return; }
        for (var s = 0; s < line.length - 1; s++) {
          var ax = line[s][0], ay = line[s][1], bx = line[s + 1][0], by = line[s + 1][1];
          var len = Math.hypot(bx - ax, by - ay) * unit, k = Math.max(1, Math.round(len / step));
          for (var j = 0; j <= k; j++) out.push({ x: ox + lerp(ax, bx, j / k) * unit, y: y0 + lerp(ay, by, j / k) * unit });
        }
      });
    }
    // Remove duplicates closer than 0.7 steps (corners, joins).
    var kept = [], minD = 0.7 * step;
    out.forEach(function (p) {
      for (var i = 0; i < kept.length; i++) if (Math.abs(kept[i].x - p.x) < minD && Math.abs(kept[i].y - p.y) < minD && Math.hypot(kept[i].x - p.x, kept[i].y - p.y) < minD) return;
      kept.push(p);
    });
    return kept;
  }

  // ------------------------------------------------------- the formation ---
  // Places every drone for a given screen size. Returns { drones, layout }.
  function buildFormation(A, W, H, name) {
    var AW = A.AW, AH = A.AH, px = A.px, L = A.L, face = A.face, o = face.oval, FACE_L = A.FACE_L;
    var horizon = H * 0.965;
    var textH = name ? Math.min(H * 0.06, W * 0.1) : 0, gap = name ? H * 0.02 : 0;
    var room = horizon - H * (W > H ? 0.14 : 0.11);
    var scale = Math.min(W * 0.9 / AW, (room - textH - gap) / AH);
    var pw = AW * scale, ph = AH * scale;
    var spare = room - ph - gap - textH;
    var top = Math.max(H * 0.025, W > H ? spare - H * 0.04 : spare * 0.45);
    var left = (W - pw) / 2;
    function inOval(x, y, s) { var ex = (x - o.cx) / (o.rx * s), ey = (y - o.cy) / (o.ry * s); return ex * ex + ey * ey <= 1; }

    var skinArea = 0;
    for (var i = 0; i < AW * AH; i++) if (A.bust[i]) { var yy = Math.floor(i / AW), xx = i - yy * AW; if (A.skin[i] || inOval(xx, yy, 1)) skinArea++; }
    var sp = Math.max(5, Math.sqrt(skinArea * scale * scale / (2400 * 0.62 * clamp(pw / 900, 0.6, 1))));
    var rad = Math.max(1, Math.round(sp / scale * 0.4));
    var spP = sp / scale; // spacing in photo pixels

    // Integral image of brightness, for the 17x17 local average.
    var integ = new Float64Array((AW + 1) * (AH + 1));
    for (var y = 0; y < AH; y++) { var row = 0; for (var x = 0; x < AW; x++) { row += L[y * AW + x]; integ[(y + 1) * (AW + 1) + x + 1] = integ[y * (AW + 1) + x + 1] + row; } }
    function boxMean(cx, cy, r) {
      var x0 = clamp(Math.round(cx) - r, 0, AW), x1 = clamp(Math.round(cx) + r + 1, 0, AW);
      var y0 = clamp(Math.round(cy) - r, 0, AH), y1 = clamp(Math.round(cy) + r + 1, 0, AH);
      var a = (x1 - x0) * (y1 - y0);
      if (a <= 0) return 0;
      return (integ[y1 * (AW + 1) + x1] - integ[y0 * (AW + 1) + x1] - integ[y1 * (AW + 1) + x0] + integ[y0 * (AW + 1) + x0]) / a;
    }
    // Average photo colour and stats over a patch.
    function patch(cx, cy, r) {
      var R = 0, G = 0, B = 0, Ls = 0, n = 0, skinN = 0, dark = 0, white = 0;
      var x0 = Math.max(0, Math.round(cx - r)), x1 = Math.min(AW - 1, Math.round(cx + r));
      var y0 = Math.max(0, Math.round(cy - r)), y1 = Math.min(AH - 1, Math.round(cy + r));
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var i = y * AW + x, l = L[i];
        R += px[i * 3]; G += px[i * 3 + 1]; B += px[i * 3 + 2]; Ls += l; n++;
        if (A.skin[i]) skinN++;
        if (l < FACE_L * 0.38) dark++;
        if (l > FACE_L * 0.95) { var hs = hueSat(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]); if (hs[1] < 0.35) white++; }
      }
      n = Math.max(1, n);
      return { r: R / n, g: G / n, b: B / n, L: Ls / n, skin: skinN / n, dark: dark / n, white: white / n };
    }

    // Spatial hash (photo coords) so no two drones get too close.
    var cell = spP, hash = {}, drones = [];
    function key(cx, cy) { return cx + "," + cy; }
    function near(x, y, minD) {
      var cx = Math.floor(x / cell), cy = Math.floor(y / cell), r = Math.ceil(minD / cell);
      for (var gx = cx - r; gx <= cx + r; gx++) for (var gy = cy - r; gy <= cy + r; gy++) {
        var b = hash[key(gx, gy)];
        if (!b) continue;
        for (var k = 0; k < b.length; k++) { var dx = b[k].px - x, dy = b[k].py - y; if (dx * dx + dy * dy < minD * minD) return true; }
      }
      return false;
    }
    function fadeAt(y) { return 0.12 + 0.88 * smoothstep((AH * 0.985 - y) / (AH * 0.2)); }
    function add(xp, yp, colour, kind, extra) {
      var dr = { px: xp, py: yp, tx: left + xp * scale, ty: top + yp * scale, col: colour, kind: kind, alpha: fadeAt(yp) };
      if (extra) for (var k in extra) dr[k] = extra[k];
      var hk = key(Math.floor(xp / cell), Math.floor(yp / cell));
      (hash[hk] = hash[hk] || []).push(dr);
      drones.push(dr);
      return dr;
    }
    function skinColour(p) { var c = tint(p.r, p.g, p.b), v = Math.min(1, 0.5 + 0.7 * Math.pow(p.L, 0.9)); return [c[0] * v, c[1] * v, c[2] * v]; }
    function lineColour(p) { var c = tint(p.r, p.g, p.b); return [c[0] * 0.62 + 76.5, c[1] * 0.62 + 76.5, c[2] * 0.62 + 76.5]; }
    var fb = face.box;
    function isFaceSpot(x, y) { return inOval(x, y, 1); }

    // 1) Silhouette along the real edge of the subject (not the bust's bottom curve).
    for (y = 1; y < AH - 1; y++) for (x = 1; x < AW - 1; x++) {
      i = y * AW + x;
      if (!A.bust[i]) continue;
      if (A.mask[i - 1] && A.mask[i + 1] && A.mask[i - AW] && A.mask[i + AW]) continue;
      if (near(x, y, 0.92 * spP)) continue;
      // Direction into the subject.
      var nx = 0, ny = 0;
      for (var oy = -2; oy <= 2; oy++) for (var ox = -2; ox <= 2; ox++) {
        var xx2 = x + ox, yy2 = y + oy;
        if (xx2 >= 0 && yy2 >= 0 && xx2 < AW && yy2 < AH && A.mask[yy2 * AW + xx2]) { nx += ox; ny += oy; }
      }
      var nl = Math.hypot(nx, ny) || 1;
      var sx = clamp(x + nx / nl * 2.2 * rad, 0, AW - 1), sy = clamp(y + ny / nl * 2.2 * rad, 0, AH - 1);
      var p = patch(sx, sy, rad);
      add(x, y, p.skin > 0.5 ? skinColour(p) : lineColour(p), p.skin > 0.5 ? "skin" : "line");
    }

    // 2) Skin fill on a hex grid, with gaps for eyes, brows, nostrils and the smile.
    var eyeTop = fb.y + fb.h * 0.12, eyeBot = fb.y + fb.h * 0.5;
    for (var r2 = 0, gy2 = spP * 0.5; gy2 < AH; r2++, gy2 += spP * 0.866) {
      for (var gx2 = (r2 % 2 ? spP / 2 : 0) + spP * 0.25; gx2 < AW; gx2 += spP) {
        var ix = Math.round(gx2), iy = Math.round(gy2);
        if (ix < 0 || iy < 0 || ix >= AW || iy >= AH || !A.bust[iy * AW + ix]) continue;
        var onFace = isFaceSpot(gx2, gy2);
        var pp = patch(gx2, gy2, rad);
        if (!onFace && pp.skin <= 0.5) continue;
        if (near(gx2, gy2, 0.62 * spP)) continue;
        if (onFace) {
          var hs2 = hueSat(pp.r, pp.g, pp.b);
          var lips = (hs2[0] < 15 || hs2[0] > 335) && hs2[1] > 0.3;
          var gapSpot = !lips && (pp.dark > 0.3 || pp.L < 0.8 * boxMean(gx2, gy2, 8) || pp.L < FACE_L * 0.6);
          var inEyeBand = gy2 > eyeTop && gy2 < eyeBot;
          var wide = inEyeBand ? patch(gx2, gy2, rad * 2) : null;
          var eyeish = wide && wide.dark > 0.04 && wide.white > 0.02;
          if (gapSpot) {
            // A dark eye spot gets a hidden drone that only lights up as an eyelid while blinking.
            if (eyeish && pp.dark > 0.15) add(gx2, gy2, skinColour({ r: A.skinColour[0], g: A.skinColour[1], b: A.skinColour[2], L: FACE_L }), "lid", { hidden: true });
            continue;
          }
          add(gx2, gy2, skinColour(pp), "skin", { face: true, eye: !!eyeish });
        } else {
          add(gx2, gy2, skinColour(pp), "skin");
        }
      }
    }

    // 3) Hair and clothes as lines along the strongest brightness edges.
    var blur = new Float32Array(AW * AH);
    for (y = 0; y < AH; y++) for (x = 0; x < AW; x++) {
      var s3 = 0, n3 = 0;
      for (oy = -1; oy <= 1; oy++) for (ox = -1; ox <= 1; ox++) { var x3 = x + ox, y3 = y + oy; if (x3 >= 0 && y3 >= 0 && x3 < AW && y3 < AH) { s3 += L[y3 * AW + x3]; n3++; } }
      blur[y * AW + x] = s3 / n3;
    }
    var grads = [];
    for (y = 1; y < AH - 1; y++) for (x = 1; x < AW - 1; x++) {
      i = y * AW + x;
      if (!A.bust[i] || A.skin[i] || inOval(x, y, 1)) continue;
      var gxv = blur[i + 1] - blur[i - 1], gyv = blur[i + AW] - blur[i - AW];
      grads.push({ i: i, g: gxv * gxv + gyv * gyv });
    }
    var cut = percentile(grads.map(function (q) { return q.g; }), 0.62);
    grads = grads.filter(function (q) { return q.g > cut; }).sort(function (a, b) { return b.g - a.g; });
    var headTop = fb.y - fb.h * 0.25, sideSpan = AH * 0.55;
    for (var gi = 0; gi < grads.length; gi++) {
      i = grads[gi].i; x = i % AW; y = (i - x) / AW;
      if (near(x, y, 0.98 * spP)) continue;
      var p4 = patch(x, y, rad);
      var ex2 = (x - o.cx) / o.rx, ey2 = (y - o.cy) / o.ry;
      var outside = Math.sqrt(ex2 * ex2 + ey2 * ey2) - 1;
      var hairW = p4.L < 0.45 ? clamp((y - headTop) / sideSpan, 0, 1) * smoothstep(outside / 0.6) : 0;
      add(x, y, lineColour(p4), "line", { hair: hairW, side: x < o.cx ? -1 : 1 });
    }

    // The name in single-stroke drone letters.
    var nameTop = top + ph + gap;
    var nd = nameDots(name, W / 2, nameTop, textH, W);
    nd.forEach(function (q) { drones.push({ px: -1, py: -1, tx: q.x, ty: q.y, col: [255, 196, 140], kind: "name", alpha: 1 }); });

    // Each drone's small random delay when the formation changes shape.
    drones.forEach(function (dr) { dr.d = Math.random() * 0.22; });
    var faceBottom = top + (fb.y + fb.h) * scale;
    return {
      drones: drones,
      layout: { W: W, H: H, horizon: horizon, top: top, left: left, pw: pw, ph: ph, textH: textH, gap: gap, scale: scale, sp: sp,
        R: Math.max(1.4, sp * 0.2), faceCx: left + o.cx * scale, faceBottom: faceBottom,
        faceRect: { x: left + o.cx * scale - o.rx * scale, y: top + o.cy * scale - o.ry * scale, w: o.rx * 2 * scale, h: o.ry * 2 * scale } }
    };
  }
  function skinColourStatic(A) {
    var c = tint(A.skinColour[0], A.skinColour[1], A.skinColour[2]), v = Math.min(1, 0.5 + 0.7 * Math.pow(A.FACE_L, 0.9));
    return [c[0] * v, c[1] * v, c[2] * v];
  }

  // Launch spots behind the skyline and globe points for every drone.
  function assignPaths(F) {
    var D = F.drones, N = D.length, W = F.layout.W, H = F.layout.H, Lo = F.layout;
    var byX = D.slice().sort(function (a, b) { return a.tx - b.tx; });
    var cols = Math.max(1, Math.ceil(N / 10));
    byX.forEach(function (dr, i) {
      var col = Math.floor(i / 10), row = i % 10;
      dr.lx = W * 0.06 + col / cols * W * 0.88;
      dr.ly = H * 0.975 + row * H * 0.0016;
    });
    // Fibonacci sphere, y from top (-1) to bottom (+1).
    var pts = [], ga = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < N; i++) {
      var y = -1 + (2 * i + 1) / N, r = Math.sqrt(Math.max(0, 1 - y * y)), th = ga * i;
      pts.push({ x: Math.cos(th) * r, y: y, z: Math.sin(th) * r });
    }
    var byY = D.slice().sort(function (a, b) { return a.ty - b.ty; });
    var bands = Math.max(1, Math.round(Math.sqrt(N) / 1.4));
    for (var b = 0; b < bands; b++) {
      var a0 = Math.floor(b * N / bands), a1 = Math.floor((b + 1) * N / bands);
      var ds = byY.slice(a0, a1).sort(function (p, q) { return p.tx - q.tx; });
      var ps = pts.slice(a0, a1).sort(function (p, q) { return p.x - q.x; });
      for (var k = 0; k < ds.length; k++) { ds[k].gx = ps[k].x; ds[k].gy = ps[k].y; ds[k].gz = ps[k].z; }
    }
    var blockH = Lo.ph + Lo.gap + Lo.textH;
    Lo.gcx = Lo.left + Lo.pw / 2;
    Lo.gcy = Lo.top + blockH * 0.47;
    Lo.gr = 0.4 * Math.min(Lo.pw, blockH);
  }

  // ------------------------------------------------------------ skyline ---
  function renderSkyline(W, H, dpr) {
    var c = document.createElement("canvas");
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    var x = c.getContext("2d");
    x.scale(dpr, dpr);
    var base = H * 0.965;
    var glow = x.createLinearGradient(0, H * 0.8, 0, base);
    glow.addColorStop(0, "rgba(70,35,90,0)");
    glow.addColorStop(1, "rgba(90,45,80,0.45)");
    x.fillStyle = glow;
    x.fillRect(0, H * 0.8, W, base - H * 0.8);
    var wk = clamp(W / 1100, 0.45, 1), bx = 0;
    while (bx < W) {
      var bw = (18 + Math.random() * 55) * wk;
      var bh = H * (0.03 + Math.random() * Math.random() * (W > H ? 0.10 : 0.07));
      x.fillStyle = "#030306";
      x.fillRect(bx, base - bh, bw + 0.5, bh + 1);
      if (Math.random() < 0.12) x.fillRect(bx + bw / 2 - 1, base - bh - H * 0.025, 2, H * 0.025);
      for (var wy = base - bh + 4; wy < base - 3; wy += 7) for (var wx = bx + 3; wx < bx + bw - 3; wx += 6) {
        if (Math.random() < 0.06) {
          x.fillStyle = "rgba(255," + Math.round(190 + Math.random() * 50) + ",120," + (0.25 + Math.random() * 0.35).toFixed(2) + ")";
          x.fillRect(wx, wy, 2, 2);
        }
      }
      bx += bw;
    }
    x.fillStyle = "#000";
    x.fillRect(0, base, W, H - base);
    return c;
  }

  // -------------------------------------------------------------- sound ---
  function Sound() {
    this.ctx = null; this.on = false;
  }
  Sound.prototype.ensure = function () {
    if (this.ctx) return this.ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    var ctx = this.ctx = new AC();
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.7; this.master.connect(comp);
    var len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return ctx;
  };
  Sound.prototype.setOn = function (v) {
    this.on = v;
    if (v) {
      var c = this.ensure();
      if (c && c.resume && c.state !== "closed") {
        try { var r = c.resume(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ }
      }
    }
  };
  Sound.prototype.out = function (pan) {
    var ctx = this.ctx, g = ctx.createGain();
    if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.master); }
    else g.connect(this.master);
    return g;
  };
  Sound.prototype.noiseSrc = function (t) {
    var s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    s.start(t, Math.random() * 1.5);
    return s;
  };
  Sound.prototype.launch = function (pan, flight) {
    if (!this.on || !this.ctx || this.ctx.state !== "running") return;
    var ctx = this.ctx, t = ctx.currentTime;
    if (Math.random() < 0.55) {
      var o = ctx.createOscillator(), g = this.out(pan);
      o.type = "sine";
      o.frequency.setValueAtTime(rand(700, 1000), t);
      o.frequency.exponentialRampToValueAtTime(rand(1800, 2700), t + flight);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.035, t + 0.05);
      g.gain.setValueAtTime(0.035, t + flight * 0.85); g.gain.linearRampToValueAtTime(0.0001, t + flight);
      o.connect(g); o.start(t); o.stop(t + flight + 0.05);
    }
    var n = this.noiseSrc(t), bp = ctx.createBiquadFilter(), g2 = this.out(pan);
    bp.type = "bandpass"; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(2500, t); bp.frequency.exponentialRampToValueAtTime(5000, t + flight);
    g2.gain.setValueAtTime(0.05, t); g2.gain.exponentialRampToValueAtTime(0.0005, t + flight);
    n.connect(bp); bp.connect(g2); n.stop(t + flight + 0.05);
  };
  Sound.prototype.burst = function (pan, far, willow, crackle) {
    if (!this.on || !this.ctx || this.ctx.state !== "running") return;
    var ctx = this.ctx, t = ctx.currentTime + 0.04 + far * 0.18, vol = 1 - far * 0.55;
    // Thump.
    var o = ctx.createOscillator(), g = this.out(pan);
    o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.45);
    g.gain.setValueAtTime(0.9 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    o.connect(g); o.start(t); o.stop(t + 0.5);
    // Rumble.
    var rl = rand(1.2, 2), n = this.noiseSrc(t), lp = ctx.createBiquadFilter(), g2 = this.out(pan);
    lp.type = "lowpass"; lp.frequency.setValueAtTime(1200, t); lp.frequency.exponentialRampToValueAtTime(160, t + rl);
    g2.gain.setValueAtTime(0.5 * vol, t); g2.gain.exponentialRampToValueAtTime(0.001, t + rl);
    n.connect(lp); lp.connect(g2); n.stop(t + rl + 0.05);
    // Crack.
    var n2 = this.noiseSrc(t), hp = ctx.createBiquadFilter(), g3 = this.out(pan);
    hp.type = "highpass"; hp.frequency.value = 2000;
    g3.gain.setValueAtTime(0.6 * vol, t); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    n2.connect(hp); hp.connect(g3); n2.stop(t + 0.13);
    // Crackle: tiny high-pass pops.
    if (willow || crackle) {
      var start = t + (willow ? 1.4 : 0.8), pops = Math.floor(rand(26, 56));
      for (var i = 0; i < pops; i++) {
        var pt = start + Math.random() * 1.1, dur = rand(0.012, 0.032);
        var ns = this.noiseSrc(pt), h2 = ctx.createBiquadFilter(), g4 = this.out(pan + rand(-0.15, 0.15));
        h2.type = "highpass"; h2.frequency.value = 3000;
        g4.gain.setValueAtTime(rand(0.08, 0.22) * vol, pt); g4.gain.exponentialRampToValueAtTime(0.001, pt + dur);
        ns.connect(h2); h2.connect(g4); ns.stop(pt + dur + 0.01);
      }
    }
  };

  // ---------------------------------------------------------- fireworks ---
  var PALETTE = [[0, 30], [45, 55], [120, 160], [190, 210], [280, 320], [330, 350]];
  function Fireworks(sound) { this.rockets = []; this.sparks = []; this.flashes = []; this.next = 0.5; this.sound = sound; }
  Fireworks.prototype.reset = function () { this.rockets = []; this.sparks = []; this.flashes = []; this.next = 0.5; };
  Fireworks.prototype.launch = function (Lo, silent) {
    var W = Lo.W, H = Lo.H, pad = Math.min(W, H) * 0.1, tx, ty;
    var box = { x0: Lo.left - pad, x1: Lo.left + Lo.pw + pad, y0: Lo.top - pad, y1: Lo.top + Lo.ph + Lo.gap + Lo.textH + pad };
    for (var k = 0; k < 30; k++) {
      tx = W * rand(0.04, 0.96); ty = Lo.horizon * rand(0.08, 0.8);
      if (tx < box.x0 || tx > box.x1 || ty < box.y0 || ty > box.y1) break;
    }
    var r = { sx: tx + rand(-W * 0.03, W * 0.03), sy: Lo.horizon, tx: tx, ty: ty, age: 0, dur: rand(0.9, 1.5) };
    this.rockets.push(r);
    if (!silent) this.sound.launch(tx / W * 2 - 1, r.dur);
    return r;
  };
  Fireworks.prototype.explode = function (x, y, Lo, silent) {
    var M = Math.min(Lo.W, Lo.H), n = Math.floor(rand(110, 190) * (Lo.sparkScale || 1)), willow = Math.random() < 0.18;
    var ring = !willow && Math.random() < 0.3, pal = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    var base = M * rand(0.2, 0.32);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = ring ? base : base * Math.sqrt(Math.random());
      var col = willow ? "255,200,120" : null;
      if (!col) { var h = rand(pal[0], pal[1]); col = hslToRgb(h, 1, 0.64).join(","); }
      this.sparks.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0,
        max: willow ? rand(2.6, 3.6) : rand(1.3, 2.2), drag: willow ? 1.6 : 1.1, rgb: "rgb(" + col + ")" });
    }
    this.flashes.push({ x: x, y: y, age: 0 });
    if (!silent) this.sound.burst(x / Lo.W * 2 - 1, clamp(1 - y / Lo.horizon, 0, 1) * 0.5 + Math.random() * 0.3, willow, Math.random() < 0.35);
  };
  Fireworks.prototype.step = function (dt, t, Lo, active) {
    if (active) {
      this.next -= dt;
      if (this.next <= 0) {
        var busy = t > 6 && t < 20;
        this.launch(Lo);
        if (busy && Math.random() < 0.3 * (Lo.sparkScale || 1)) this.launch(Lo);
        this.next = busy ? rand(0.3, 0.8) : rand(0.9, 2.2);
      }
    }
    var g = Lo.H * 0.09;
    for (var i = this.rockets.length - 1; i >= 0; i--) {
      var r = this.rockets[i]; r.age += dt;
      if (r.age >= r.dur) { this.explode(r.tx, r.ty, Lo); this.rockets.splice(i, 1); }
    }
    for (i = this.sparks.length - 1; i >= 0; i--) {
      var s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.max) { this.sparks.splice(i, 1); continue; }
      var k = Math.exp(-s.drag * dt);
      s.vx *= k; s.vy = s.vy * k + g * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
    }
    for (i = this.flashes.length - 1; i >= 0; i--) { this.flashes[i].age += dt; if (this.flashes[i].age > 0.6) this.flashes.splice(i, 1); }
  };
  Fireworks.prototype.draw = function (x, Lo) {
    x.save();
    x.globalCompositeOperation = "lighter";
    var M = Math.min(Lo.W, Lo.H);
    if (!Lo.noFlash) this.flashes.forEach(function (f) {
      var a = 0.22 * (1 - f.age / 0.6), rr = 0.32 * M;
      var gr = x.createRadialGradient(f.x, f.y, 0, f.x, f.y, rr);
      gr.addColorStop(0, "rgba(255,220,180," + a.toFixed(3) + ")");
      gr.addColorStop(1, "rgba(255,220,180,0)");
      x.fillStyle = gr;
      x.fillRect(f.x - rr, f.y - rr, rr * 2, rr * 2);
    });
    x.lineCap = "round";
    x.lineWidth = 1.8;
    this.rockets.forEach(function (r) {
      var e = 1 - Math.pow(1 - r.age / r.dur, 2);
      var cx = lerp(r.sx, r.tx, e), cy = lerp(r.sy, r.ty, e);
      var e2 = 1 - Math.pow(1 - Math.max(0, r.age - 0.06) / r.dur, 2);
      x.strokeStyle = "rgba(255,220,180,0.8)";
      x.beginPath(); x.moveTo(lerp(r.sx, r.tx, e2), lerp(r.sy, r.ty, e2)); x.lineTo(cx, cy); x.stroke();
    });
    this.sparks.forEach(function (s) {
      var u = s.life / s.max, a = Math.pow(1 - u, 1.5);
      if (u > 0.6) a *= 0.6 + 0.4 * Math.sin(40 * s.life);
      if (a <= 0.01) return;
      x.globalAlpha = a;
      x.strokeStyle = s.rgb;
      x.beginPath(); x.moveTo(s.x - s.vx * 0.07, s.y - s.vy * 0.07); x.lineTo(s.x, s.y); x.stroke();
    });
    x.globalAlpha = 1;
    x.restore();
  };
  function hslToRgb(h, s, l) {
    h /= 360;
    function f(n) { var k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }
    return [f(0), f(8), f(4)];
  }

  // ------------------------------------------------------ drone sprites ---
  // Drawing two arcs per drone per frame is the slowest part on an old phone, so each drone colour
  // (rounded to 16 levels per channel) is painted once into an atlas and stamped with drawImage.
  function buildAtlas(drones, R, dpr) {
    var keys = {}, list = [];
    function q(v) { return Math.min(15, Math.round(v / 17)); }
    drones.forEach(function (dr) {
      var k = q(dr.col[0]) * 256 + q(dr.col[1]) * 16 + q(dr.col[2]);
      if (keys[k] === undefined) { keys[k] = list.length; list.push(dr.col); }
      dr.sprite = keys[k];
    });
    var cell = Math.ceil((R * 2 + 2) * dpr), perRow = Math.max(1, Math.min(list.length, Math.floor(2048 / cell)));
    var c = document.createElement("canvas");
    c.width = cell * perRow; c.height = cell * Math.ceil(list.length / perRow);
    var x = c.getContext("2d");
    var r = R * dpr, rc = R * 0.58 * dpr;
    list.forEach(function (col, i) {
      var cx = (i % perRow) * cell + cell / 2, cy = Math.floor(i / perRow) * cell + cell / 2;
      x.fillStyle = rgbStr(col); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
      x.fillStyle = rgbStr(toWhite(col, 0.7)); x.beginPath(); x.arc(cx, cy, rc, 0, Math.PI * 2); x.fill();
    });
    return { canvas: c, cell: cell, perRow: perRow, size: cell / dpr, keys: keys, list: list };
  }
  function spriteFor(atlas, col) {
    function q(v) { return Math.min(15, Math.round(v / 17)); }
    var k = q(col[0]) * 256 + q(col[1]) * 16 + q(col[2]);
    return atlas.keys[k];
  }

  // Analyses kept by photo, so prepare() ahead of time makes create() start instantly.
  var prepared = { photo: null, A: null };
  function prepare(photo, cb) {
    if (prepared.photo === photo && prepared.A) { if (cb) cb(true); return; }
    var img = new Image();
    img.onload = function () {
      try { prepared = { photo: photo, A: analyse(img) }; } catch (e) { if (cb) cb(false); return; }
      if (cb) cb(true);
    };
    img.onerror = function () { if (cb) cb(false); };
    img.src = photo;
  }

  // Quality steps for slow phones: 0 = full, 1 = 1x canvas and fewer sparks, 2 = also no flashes.
  var SLOW_MS = 42, QUALITY_MAX = 2;

  // ----------------------------------------------------------- the show ---
  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext("2d");
    var sound = new Sound(), fw = new Fireworks(sound);
    var A = null, F = null, sky = null, atlas = null, bg = null, W = 0, H = 0, dpr = 1;
    var t = 0, clock = 0, last = 0, raf = 0, stopped = false, ended = false;
    var quality = opts.quality || 0, slowSum = 0, slowN = 0, settle = 0;
    var name = opts.name == null ? "" : String(opts.name).trim();
    var loop = opts.loop !== false, endAt = opts.endAt || null;

    function layout() {
      var r = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width || window.innerWidth)); H = Math.max(1, Math.round(r.height || window.innerHeight));
      dpr = quality > 0 ? 1 : Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      sky = renderSkyline(W, H, dpr);
      bg = null;
      if (A) {
        // Keep the same formation (and its random launch order) when only the quality changes.
        if (!F || F.layout.W !== W || F.layout.H !== H) { F = buildFormation(A, W, H, name); assignPaths(F); }
        F.layout.sparkScale = quality > 0 ? 0.55 : 1;
        F.layout.noFlash = quality > 1;
        atlas = buildAtlas(F.drones, F.layout.R, dpr);
        F.layout.skinSprite = spriteFor(atlas, skinColourStatic(A));
      }
    }

    // Steps quality down when the average frame over ~1 s is slower than SLOW_MS. Never steps back up.
    function watchSpeed(ms) {
      if (quality >= QUALITY_MAX || !F) return;
      if (settle > 0) { settle--; return; }
      slowSum += ms; slowN++;
      if (slowN < 30) return;
      var avg = slowSum / slowN;
      slowSum = 0; slowN = 0;
      if (avg > SLOW_MS) { quality++; settle = 20; layout(); }
    }

    function globePos(dr, rot, Lo) {
      var c = Math.cos(rot), s = Math.sin(rot);
      var x = dr.gx * c + dr.gz * s, z = -dr.gx * s + dr.gz * c;
      var p = 1 / (1.6 - z * 0.5);
      return { x: Lo.gcx + x * p * 1.25 * Lo.gr, y: Lo.gcy + dr.gy * p * 1.25 * Lo.gr, b: 0.35 + 0.65 * (z + 1) / 2 };
    }
    function q(dr, t0, t1) { return smootherstep(((t - t0) / (t1 - t0) - dr.d) / (1 - dr.d)); }

    // Blinks at T mod 15.5 = 1.2, 5.1, 5.45, 9.6, 13.4, each 0.26 s.
    function blinkAmount() {
      var T = clock % 15.5, starts = [1.2, 5.1, 5.45, 9.6, 13.4];
      for (var i = 0; i < starts.length; i++) { var u = (T - starts[i]) / 0.26; if (u >= 0 && u <= 1) return Math.pow(Math.sin(Math.PI * u), 0.7); }
      return 0;
    }

    function frame(now) {
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      var ms = last ? now - last : 16;
      // Follow real time down to ~8 fps so the show keeps its length on a slow phone; longer gaps
      // (the tab was hidden, a long task) are not skipped over.
      var dt = Math.min(0.12, ms / 1000);
      last = now;
      watchSpeed(ms);
      t += dt; clock += dt;
      if (endAt && t >= endAt && !ended) { ended = true; if (opts.onEnd) opts.onEnd(); }
      if (t >= LOOP) { if (loop) { t -= LOOP; fw.next = 0.5; } else t = LOOP - 0.001; }
      draw(dt);
    }

    function draw(dt) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!bg) {
        bg = ctx.createLinearGradient(0, 0, 0, H * 0.965);
        bg.addColorStop(0, "#010207"); bg.addColorStop(1, "#0a0b1a");
      }
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      if (!F) { if (sky) ctx.drawImage(sky, 0, 0, W, H); return; }
      var Lo = F.layout;
      fw.step(dt, t, Lo, t > 2 && t < 25);
      fw.draw(ctx, Lo);

      var rot = 2 * Math.PI * (smootherstep((t - 1.5) / 6.5) + smootherstep((t - 19.6) / 6.5));
      var breath = 1 + 0.007 * Math.sin(2 * Math.PI * clock / 4.8);
      var lift = -0.003 * Lo.ph * (0.5 + 0.5 * Math.sin(2 * Math.PI * clock / 4.8));
      var blink = blinkAmount();
      var D = F.drones, AT = atlas.canvas, cell = atlas.cell, per = atlas.perRow, size = atlas.size, half = size / 2;
      for (var i = 0; i < D.length; i++) {
        var dr = D[i];
        // Portrait target, alive (breathing, hair sway).
        var px = dr.tx, py = dr.ty;
        if (dr.kind !== "name") {
          px = Lo.faceCx + (px - Lo.faceCx) * breath;
          py = Lo.faceBottom + (py - Lo.faceBottom) * breath + lift;
          if (dr.hair) {
            var w = dr.hair, ph = clock;
            px += w * (3.4 * Math.sin(1.1 * ph - py * 0.011) + Math.sin(2.3 * ph + py * 0.03)) + w * dr.side * 1.1 * Math.sin(0.55 * ph - py * 0.0055);
            py += w * 0.6 * Math.sin(1.1 * ph - py * 0.011 + 1.3);
          }
        }
        var pa = dr.alpha, sprite = dr.sprite;
        if (dr.hidden) pa = blink > 0 ? dr.alpha * blink : 0;
        else if (dr.eye && blink > 0.5) sprite = Lo.skinSprite;
        var x, y, a;
        if (t < T_LIFT) {
          x = dr.lx; y = dr.ly; a = 0.5 * smootherstep((t - dr.d * 2.5) / 0.5);
        } else if (t < T_GLOBE) {
          var G = globePos(dr, rot, Lo), k = q(dr, T_LIFT, T_GLOBE);
          x = lerp(dr.lx, G.x, k); y = lerp(dr.ly, G.y, k); a = lerp(0.5, G.b, k);
        } else if (t < T_TURN) {
          G = globePos(dr, rot, Lo); x = G.x; y = G.y; a = G.b;
        } else if (t < T_FACE) {
          G = globePos(dr, rot, Lo); k = q(dr, T_TURN, T_FACE);
          x = lerp(G.x, px, k); y = lerp(G.y, py, k); a = lerp(G.b, pa, k);
        } else if (t < T_HOLD_END) {
          x = px; y = py; a = pa;
        } else if (t < T_BACK_GLOBE) {
          G = globePos(dr, rot, Lo); k = q(dr, T_HOLD_END, T_BACK_GLOBE);
          x = lerp(px, G.x, k); y = lerp(py, G.y, k); a = lerp(pa, G.b, k);
        } else {
          G = globePos(dr, rot, Lo); k = q(dr, T_BACK_GLOBE, T_LAND);
          x = lerp(G.x, dr.lx, k); y = lerp(G.y, dr.ly, k); a = lerp(G.b, 0.5, k);
          if (t > T_FADE) a *= 1 - clamp(t - T_FADE, 0, 1);
        }
        // Hidden eyelid drones stay dark outside the hold.
        if (dr.hidden && (t < T_FACE || t > T_HOLD_END)) continue;
        if (a <= 0.01) continue;
        ctx.globalAlpha = a;
        ctx.drawImage(AT, (sprite % per) * cell, Math.floor(sprite / per) * cell, cell, cell, x - half, y - half, size, size);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(sky, 0, 0, W, H);
    }

    function onResize() { layout(); }
    window.addEventListener("resize", onResize);

    function begin(analysis) {
      if (stopped) return;
      A = analysis;
      layout();
      t = 0; last = 0; settle = 20;
      if (opts.onReady) opts.onReady(true);
    }
    layout();
    raf = requestAnimationFrame(frame);
    if (opts.sound) sound.setOn(true);
    if (opts.photo && prepared.photo === opts.photo && prepared.A) begin(prepared.A);
    else if (opts.photo) {
      // Give the browser a frame to paint the skyline before the heavy analysis blocks it.
      setTimeout(function () {
        prepare(opts.photo, function (ok) {
          if (stopped) return;
          if (ok) begin(prepared.A); else if (opts.onReady) opts.onReady(false);
        });
      }, 50);
    } else if (opts.onReady) setTimeout(function () { opts.onReady(false); }, 0);

    return {
      reveal: function () { if (t < T_TURN) { t = T_TURN; } },
      replay: function () { t = 0; ended = false; fw.reset(); },
      time: function () { return t; },
      ready: function () { return !!F; },
      quality: function () { return quality; },
      setSound: function (v) { sound.setOn(!!v); },
      soundOn: function () { return sound.on; },
      // Test hook: jump to a moment in the loop.
      seek: function (s) { t = s; },
      stop: function () {
        stopped = true;
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        sound.on = false;
        if (sound.ctx && sound.ctx.close && sound.ctx.state !== "closed") {
          try { var r = sound.ctx.close(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ }
        }
      }
    };
  }

  window.DroneShow = { create: create, analyse: analyse, prepare: prepare };
})();
