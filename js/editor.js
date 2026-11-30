/*
 * Ease Studio — canvas graph editor, motion preview and preset thumbnails.
 */
(function () {
  'use strict';

  // Colours come from the theme tokens in css/style.css (--graph-*), so the graph
  // follows light and dark mode. Call GraphEditor.refreshTheme() after switching.
  var COL = {};
  var TOKENS = { bg: 'bg', grid: 'grid', frame: 'frame', guide: 'guide', x: 'x', y: 'y',
    handle: 'handle', stem: 'stem', ghost: 'ghost', bake: 'bake', text: 'text' };
  function readTheme() {
    var cs = window.getComputedStyle(document.documentElement);
    Object.keys(TOKENS).forEach(function (k) { COL[k] = (cs.getPropertyValue('--graph-' + TOKENS[k]) || '').trim() || '#888'; });
  }
  readTheme();
  var PAD_X = 16, PAD_Y = 14, HIT = 12;

  function dpr() { return window.devicePixelRatio || 1; }

  function setupCanvas(c, w, h) {
    var r = dpr();
    c.width = Math.round(w * r);
    c.height = Math.round(h * r);
    c.style.height = h + 'px';
    var ctx = c.getContext('2d');
    ctx.setTransform(r, 0, 0, r, 0, 0);
    return ctx;
  }

  function sampleFn(fn, n) {
    var pts = [];
    for (var i = 0; i <= n; i++) pts.push([i / n, fn(i / n)]);
    return pts;
  }

  // ---- Graph editor ---------------------------------------------------------

  function GraphEditor(canvas) {
    this.c = canvas;
    this.curves = [[0.333, 0, 0.667, 1], [0.333, 0, 0.667, 1]];
    this.perAxis = false;
    this.active = 0;
    this.model = null;      // physics model when not in bezier mode
    this.bakeKeys = null;   // baked keyframes to show as dots
    this.onChange = null;   // (curves, final) => void
    this.drag = null;
    this.frozen = null;
    this.hover = null;
    this.playing = false;
    this.duration = 0.8;    // seconds for one pass of the preview ball
    this.start = performance.now();
    this.raf = null;

    var self = this;
    canvas.addEventListener('pointerdown', function (e) { self.down(e); });
    canvas.addEventListener('pointermove', function (e) { self.move(e); });
    canvas.addEventListener('pointerup', function (e) { self.up(e); });
    canvas.addEventListener('pointercancel', function (e) { self.up(e); });
    canvas.addEventListener('dblclick', function (e) { self.dbl(e); });
    window.addEventListener('resize', function () { self.resize(); });
    this.resize();
  }

  GraphEditor.prototype.resize = function () {
    var w = this.c.clientWidth || 300;
    this.w = w;
    this.h = Math.round(Math.max(140, Math.min(w * 0.68, 260)));
    this.ctx = setupCanvas(this.c, this.w, this.h);
    this.draw();
  };

  GraphEditor.prototype.visibleCurves = function () {
    return this.perAxis ? [0, 1] : [0];
  };

  GraphEditor.prototype.range = function () {
    if (this.frozen) return this.frozen;
    var lo = -0.2, hi = 1.2, self = this;
    if (this.model) {
      for (var i = 0; i <= 200; i++) {
        var v = this.model.f(i / 200);
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
    } else {
      this.visibleCurves().forEach(function (i) {
        var c = self.curves[i];
        lo = Math.min(lo, c[1], c[3]);
        hi = Math.max(hi, c[1], c[3]);
      });
    }
    var m = (hi - lo) * 0.06;
    return { lo: lo - m, hi: hi + m };
  };

  GraphEditor.prototype.toPx = function (x, y, r) {
    r = r || this.range();
    return [PAD_X + x * (this.w - 2 * PAD_X), PAD_Y + (r.hi - y) / (r.hi - r.lo) * (this.h - 2 * PAD_Y)];
  };

  GraphEditor.prototype.fromPx = function (px, py, r) {
    r = r || this.range();
    return [(px - PAD_X) / (this.w - 2 * PAD_X), r.hi - (py - PAD_Y) / (this.h - 2 * PAD_Y) * (r.hi - r.lo)];
  };

  GraphEditor.prototype.draw = function () {
    var ctx = this.ctx, w = this.w, h = this.h, r = this.range(), self = this, i;
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, w, h);

    // grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = COL.grid;
    ctx.beginPath();
    for (i = 1; i < 4; i++) {
      var gx = this.toPx(i / 4, 0, r)[0];
      ctx.moveTo(Math.round(gx) + 0.5, 0); ctx.lineTo(Math.round(gx) + 0.5, h);
    }
    for (var gy = Math.ceil(r.lo * 4) / 4; gy <= r.hi; gy += 0.25) {
      var py = Math.round(this.toPx(0, gy, r)[1]) + 0.5;
      ctx.moveTo(0, py); ctx.lineTo(w, py);
    }
    ctx.stroke();

    // 0 and 1 guides + frame
    ctx.strokeStyle = COL.guide;
    ctx.setLineDash([3, 3]);
    [0, 1].forEach(function (v) {
      var p = Math.round(self.toPx(0, v, r)[1]) + 0.5;
      ctx.beginPath(); ctx.moveTo(PAD_X, p); ctx.lineTo(w - PAD_X, p); ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.strokeStyle = COL.frame;
    var a = this.toPx(0, 0, r), b = this.toPx(1, 1, r);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.strokeStyle = COL.ghost; ctx.stroke();

    if (this.model) {
      this.drawFn(this.model.f, COL.x, r, 300);
      this.drawBall(this.model.f, COL.x, r);
      if (this.bakeKeys) {
        ctx.fillStyle = COL.bake;
        this.bakeKeys.forEach(function (k) {
          var p = self.toPx(k.t, k.y, r);
          ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.PI / 4);
          ctx.fillRect(-3.5, -3.5, 7, 7);
          ctx.restore();
        });
      }
      return;
    }

    // inactive curve first so the active one sits on top
    var order = this.visibleCurves().slice().sort(function (p, q) { return (p === self.active) - (q === self.active); });
    order.forEach(function (idx) {
      var c = self.curves[idx], col = idx === 1 ? COL.y : COL.x, active = idx === self.active;
      ctx.globalAlpha = active ? 1 : 0.45;
      self.drawFn(function (x) { return EaseCurve.evaluate(c, x); }, col, r, 160);
      if (active) self.drawHandles(c, col, r);
      ctx.globalAlpha = 1;
      self.drawBall(function (x) { return EaseCurve.evaluate(c, x); }, col, r);
    });
  };

  // Progress through the preview loop (0..1), or null while paused / between loops.
  GraphEditor.prototype.phase = function () {
    if (!this.playing) return null;
    var dur = Math.max(0.2, Math.min(this.duration || 0.8, 3)) * 1000, pause = 500;
    var t = (performance.now() - this.start) % (dur + pause);
    return Math.min(t / dur, 1);
  };

  GraphEditor.prototype.drawBall = function (fn, col, r) {
    var u = this.phase();
    if (u === null || this.drag) return;
    var p = this.toPx(u, fn(u), r), ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 6, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COL.bg;
    ctx.stroke();
  };

  GraphEditor.prototype.setPlaying = function (on) {
    this.playing = !!on;
    this.start = performance.now();
    var self = this;
    cancelAnimationFrame(this.raf);
    if (this.playing) (function loop() { self.draw(); self.raf = requestAnimationFrame(loop); })();
    else this.draw();
  };

  GraphEditor.prototype.restart = function () { this.start = performance.now(); };

  GraphEditor.prototype.drawFn = function (fn, col, r, n) {
    var ctx = this.ctx, self = this;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    sampleFn(fn, n).forEach(function (pt, i) {
      var p = self.toPx(pt[0], pt[1], r);
      if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
    });
    ctx.stroke();
  };

  GraphEditor.prototype.drawHandles = function (c, col, r) {
    var ctx = this.ctx, p0 = this.toPx(0, 0, r), p3 = this.toPx(1, 1, r);
    var p1 = this.toPx(c[0], c[1], r), p2 = this.toPx(c[2], c[3], r), self = this;
    ctx.strokeStyle = COL.stem;
    ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.moveTo(p3[0], p3[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    [[p1, 1], [p2, 2]].forEach(function (h) {
      var hot = (self.drag && self.drag.h === h[1]) || self.hover === h[1];
      ctx.beginPath();
      ctx.arc(h[0][0], h[0][1], hot ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = COL.handle; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.stroke();
    });
    ctx.fillStyle = col;
    [p0, p3].forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, Math.PI * 2); ctx.fill(); });
  };

  GraphEditor.prototype.pos = function (e) {
    var b = this.c.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };

  GraphEditor.prototype.hit = function (pt) {
    if (this.model) return null;
    var r = this.range(), best = null, self = this;
    var order = [this.active].concat(this.visibleCurves().filter(function (i) { return i !== self.active; }));
    order.forEach(function (idx) {
      if (best) return;
      var c = self.curves[idx];
      [[1, c[0], c[1]], [2, c[2], c[3]]].forEach(function (h) {
        var p = self.toPx(h[1], h[2], r), d = Math.hypot(p[0] - pt[0], p[1] - pt[1]);
        if (d <= HIT && (!best || d < best.d)) best = { idx: idx, h: h[0], d: d };
      });
    });
    return best;
  };

  GraphEditor.prototype.down = function (e) {
    var h = this.hit(this.pos(e));
    if (!h) return;
    this.c.setPointerCapture(e.pointerId);
    this.active = h.idx;
    this.frozen = this.range();
    this.drag = h;
    this.move(e);
  };

  GraphEditor.prototype.move = function (e) {
    var pt = this.pos(e);
    if (!this.drag) {
      var h = this.hit(pt), hv = h && h.idx === this.active ? h.h : null;
      this.c.style.cursor = h ? 'grab' : 'default';
      if (hv !== this.hover) { this.hover = hv; this.draw(); }
      return;
    }
    var v = this.fromPx(pt[0], pt[1], this.frozen), c = this.curves[this.active].slice();
    var x = EaseCurve.clamp(v[0], 0, 1), y = v[1];
    if (e.shiftKey) { x = Math.round(x * 20) / 20; y = Math.round(y * 20) / 20; }
    x = EaseCurve.round(x); y = EaseCurve.round(y);
    if (this.drag.h === 1) { c[0] = x; c[1] = y; } else { c[2] = x; c[3] = y; }
    this.curves[this.active] = c;
    this.draw();
    if (this.onChange) this.onChange(this.curves, false);
  };

  GraphEditor.prototype.up = function () {
    if (!this.drag) return;
    this.drag = null;
    this.frozen = null;
    this.draw();
    if (this.onChange) this.onChange(this.curves, true);
  };

  GraphEditor.prototype.dbl = function (e) {
    var h = this.hit(this.pos(e));
    if (!h) return;
    var c = this.curves[h.idx].slice();
    if (h.h === 1) { c[0] = 0.333; c[1] = 0; } else { c[2] = 0.667; c[3] = 1; }
    this.curves[h.idx] = c;
    this.draw();
    if (this.onChange) this.onChange(this.curves, true);
  };

  // ---- Thumbnails ------------------------------------------------------------

  function drawThumb(canvas, preset) {
    var w = canvas.clientWidth || 64, h = canvas.clientHeight || 40, ctx = setupCanvas(canvas, w, h);
    canvas.style.height = '';
    var m;
    try { m = EasePhysics.model(preset); } catch (e) { return; }
    var lo = 0, hi = 1, pts = [], n = preset.type === 'bezier' ? 48 : 96, i;
    for (i = 0; i <= n; i++) { var v = m.f(i / n); pts.push(v); if (v < lo) lo = v; if (v > hi) hi = v; }
    var pad = 5, sy = (h - 2 * pad) / (hi - lo);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = COL.grid; ctx.lineWidth = 1;
    ctx.beginPath();
    var y0 = h - pad - (0 - lo) * sy, y1 = h - pad - (1 - lo) * sy;
    ctx.moveTo(pad, y0); ctx.lineTo(w - pad, y0); ctx.moveTo(pad, y1); ctx.lineTo(w - pad, y1); ctx.stroke();
    ctx.strokeStyle = COL.x;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    pts.forEach(function (v, j) {
      var x = pad + j / n * (w - 2 * pad), y = h - pad - (v - lo) * sy;
      if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }

  GraphEditor.refreshTheme = readTheme;
  window.GraphEditor = GraphEditor;
  window.drawThumb = drawThumb;
})();
