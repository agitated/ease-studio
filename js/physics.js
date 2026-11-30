/*
 * Ease Studio — spring and bounce physics, plus baking any curve model into
 * the minimum set of After Effects keyframes (a "plan", see curve.js).
 *
 * A model exposes:
 *   f(τ)          normalised progress at normalised time τ (0..1)
 *   d(τ, side)    d(progress)/dτ; side 'left' | 'right' matters at contacts
 *   contacts      τ values where velocity is discontinuous (bounce impacts)
 *   duration      natural duration in seconds (null when not meaningful)
 */
(function (factory) {
  var curve = (typeof window !== 'undefined' && window.EaseCurve) ||
    (typeof require === 'function' ? require('./curve.js') : null);
  var api = factory(curve);
  if (typeof window !== 'undefined') window.EasePhysics = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(function (EaseCurve) {
  'use strict';

  var SETTLE = 0.001;

  function springParams(p) {
    p = p || {};
    return {
      mass: Math.max(+p.mass || 1, 0.01),
      stiffness: Math.max(+p.stiffness || 100, 0.01),
      damping: Math.max(p.damping == null ? 10 : +p.damping, 0),
      velocity: +p.velocity || 0
    };
  }

  // Analytic damped spring from 0 to 1 (time in seconds).
  function springRaw(p) {
    var m = p.mass, k = p.stiffness, c = p.damping, v0 = p.velocity;
    var w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
    var x, dx;
    if (Math.abs(z - 1) < 1e-6) {
      var C = w0 - v0;
      x = function (t) { return 1 - Math.exp(-w0 * t) * (1 + C * t); };
      dx = function (t) { return Math.exp(-w0 * t) * (w0 * (1 + C * t) - C); };
    } else if (z < 1) {
      var a = z * w0, wd = w0 * Math.sqrt(1 - z * z), B = (a - v0) / wd;
      x = function (t) { return 1 - Math.exp(-a * t) * (Math.cos(wd * t) + B * Math.sin(wd * t)); };
      dx = function (t) { return Math.exp(-a * t) * ((a - B * wd) * Math.cos(wd * t) + (a * B + wd) * Math.sin(wd * t)); };
    } else {
      var s = Math.sqrt(z * z - 1), r1 = -w0 * (z - s), r2 = -w0 * (z + s);
      var C1 = (-v0 - r2) / (r1 - r2), C2 = 1 - C1;
      x = function (t) { return 1 - (C1 * Math.exp(r1 * t) + C2 * Math.exp(r2 * t)); };
      dx = function (t) { return -(C1 * r1 * Math.exp(r1 * t) + C2 * r2 * Math.exp(r2 * t)); };
    }
    return { x: x, dx: dx, w0: w0, zeta: z };
  }

  function settleTime(raw) {
    var step = 1 / 600, last = 0, t;
    for (t = 0; t < 30; t += step) {
      if (Math.abs(1 - raw.x(t)) > SETTLE) last = t;
    }
    return Math.max(last + step, 0.05);
  }

  function spring(params) {
    var p = springParams(params), raw = springRaw(p), T = settleTime(raw);
    return {
      kind: 'spring',
      params: p,
      duration: T,
      zeta: raw.zeta,
      w0: raw.w0,
      contacts: [],
      f: function (u) { return u <= 0 ? 0 : u >= 1 ? 1 : raw.x(u * T); },
      d: function (u) { return raw.dx(Math.min(Math.max(u, 0), 1) * T) * T; }
    };
  }

  // Ball dropped onto the target with gravity; restitution e per bounce.
  function bounce(params) {
    params = params || {};
    var n = Math.max(0, Math.round(params.bounces == null ? 3 : +params.bounces));
    var e = Math.min(Math.max(params.restitution == null ? 0.5 : +params.restitution, 0.05), 0.95);
    var starts = [0, 1], total = 1, i;
    for (i = 1; i <= n; i++) { total += 2 * Math.pow(e, i); starts.push(total); }
    var U = total;

    function locate(u) {
      for (var j = starts.length - 2; j >= 0; j--) if (u >= starts[j]) return j;
      return 0;
    }
    function prog(u, side) {
      if (u <= 0) return { y: 0, v: 0 };
      if (u >= U) return { y: 1, v: 2 * Math.pow(e, n) };
      var j = locate(u);
      if (side === 'left' && j > 0 && Math.abs(u - starts[j]) < 1e-9) j--;
      if (j === 0) return { y: u * u, v: 2 * u };
      var s = u - starts[j], v = 2 * Math.pow(e, j);
      return { y: 1 - (v * s - s * s), v: -(v - 2 * s) };
    }
    var contacts = [];
    for (i = 1; i < starts.length - 1; i++) contacts.push(starts[i] / U);

    return {
      kind: 'bounce',
      params: { bounces: n, restitution: e },
      duration: null,
      contacts: contacts,
      f: function (u) { return u <= 0 ? 0 : u >= 1 ? 1 : prog(u * U).y; },
      d: function (u, side) {
        if (u >= 1) return (n ? 2 * Math.pow(e, n) : 2) * U; // landing impact
        return prog(Math.max(u, 0) * U, side).v * U;
      }
    };
  }

  function bezierModel(c) {
    return {
      kind: 'bezier',
      params: c,
      duration: null,
      contacts: [],
      f: function (u) { return EaseCurve.evaluate(c, u); },
      d: function (u) { var h = 1e-4; return (EaseCurve.evaluate(c, Math.min(u + h, 1)) - EaseCurve.evaluate(c, Math.max(u - h, 0))) / (Math.min(u + h, 1) - Math.max(u - h, 0)); }
    };
  }

  function model(preset) {
    if (!preset) return null;
    if (preset.type === 'spring') return spring(preset.params);
    if (preset.type === 'bounce') return bounce(preset.params);
    return bezierModel(preset.params);
  }

  // ---- baking ------------------------------------------------------------

  function segBezier(a, b, s0, s1) { return [a, s0 * a, 1 - b, 1 - s1 * b]; }

  function fitSegment(m, ta, tb, ya, yb, sOut, sIn) {
    var dt = tb - ta, dy = yb - ya;
    if (Math.abs(dy) < 1e-9) return { outInf: 33.33, inInf: 33.33, err: 0 };
    var s0 = sOut * dt / dy, s1 = sIn * dt / dy, M = 24, us = [], ws = [], j;
    for (j = 0; j < M; j++) {
      var u = (j + 0.5) / M;
      us.push(u);
      ws.push((m.f(ta + u * dt) - ya) / dy);
    }
    function err(a, b) {
      var c = segBezier(a, b, s0, s1), worst = 0;
      for (var k = 0; k < M; k++) {
        var e = Math.abs(EaseCurve.evaluate(c, us[k]) - ws[k]);
        if (e > worst) worst = e;
      }
      return worst * Math.abs(dy);
    }
    var best = { a: 0.33, b: 0.33, e: Infinity }, a, b, e;
    for (a = 0.05; a <= 1.0001; a += 0.05) for (b = 0.05; b <= 1.0001; b += 0.05) {
      e = err(a, b);
      if (e < best.e) best = { a: a, b: b, e: e };
    }
    var ca = best.a, cb = best.b;
    for (a = Math.max(0.001, ca - 0.05); a <= Math.min(1, ca + 0.05) + 1e-9; a += 0.005) {
      for (b = Math.max(0.001, cb - 0.05); b <= Math.min(1, cb + 0.05) + 1e-9; b += 0.005) {
        e = err(a, b);
        if (e < best.e) best = { a: a, b: b, e: e };
      }
    }
    return { outInf: Math.min(Math.max(best.a * 100, 0.1), 100), inInf: Math.min(Math.max(best.b * 100, 0.1), 100), err: best.e };
  }

  function nearContact(m, a, b) {
    for (var i = 0; i < m.contacts.length; i++) if (m.contacts[i] > a && m.contacts[i] <= b) return true;
    return false;
  }

  // Key times: start, impacts, velocity reversals (until the wobble is invisible), end.
  function keyTimes(m, minAmp) {
    var N = 2000, times = [], i, stop = false;
    var prevT = 0, prevD = m.d(0, 'right');
    for (i = 1; i <= N && !stop; i++) {
      var t = i / N, dv = m.d(t, 'left');
      if (nearContact(m, prevT, t)) { prevT = t; prevD = m.d(t, 'right'); continue; }
      if (prevD * dv < 0) {
        var lo = prevT, hi = t;
        for (var k = 0; k < 40; k++) {
          var mid = (lo + hi) / 2;
          if (m.d(lo, 'right') * m.d(mid, 'left') <= 0) hi = mid; else lo = mid;
        }
        var te = (lo + hi) / 2;
        if (Math.abs(m.f(te) - 1) < minAmp) stop = true;
        else if (te > 1e-4 && te < 1 - 1e-4) times.push({ t: te, smooth: true });
      }
      prevT = t;
      prevD = dv;
    }
    m.contacts.forEach(function (c) { if (c > 1e-4 && c < 1 - 1e-4) times.push({ t: c, smooth: false }); });
    times.sort(function (a, b) { return a.t - b.t; });
    return times;
  }

  function bake(m, opts) {
    opts = opts || {};
    var minAmp = opts.minAmplitude || 0.004;
    var inner = keyTimes(m, minAmp);
    var keys = [{ t: 0, y: 0, outSlope: m.d(0, 'right') }];
    inner.forEach(function (k) {
      keys.push({
        t: k.t,
        y: m.f(k.t),
        inSlope: k.smooth ? 0 : m.d(k.t, 'left'),
        outSlope: k.smooth ? 0 : m.d(k.t, 'right')
      });
    });
    keys.push({ t: 1, y: 1, inSlope: m.kind === 'spring' ? 0 : m.d(1, 'left') });

    var tol = opts.tolerance || 0.008, maxKeys = opts.maxKeys || 24, errs = [], i;
    function fitAt(j) {
      var A = keys[j], Bk = keys[j + 1];
      var fit = fitSegment(m, A.t, Bk.t, A.y, Bk.y, A.outSlope, Bk.inSlope);
      A.outInf = fit.outInf;
      Bk.inInf = fit.inInf;
      errs[j] = fit.err;
    }
    for (i = 0; i < keys.length - 1; i++) fitAt(i);

    // Split the worst segment in time until every segment fits within tolerance.
    while (keys.length < maxKeys) {
      var worst = -1;
      for (i = 0; i < errs.length; i++) if (errs[i] > tol && (worst < 0 || errs[i] > errs[worst])) worst = i;
      if (worst < 0) break;
      var tm = (keys[worst].t + keys[worst + 1].t) / 2, s = m.d(tm, 'left');
      keys.splice(worst + 1, 0, { t: tm, y: m.f(tm), inSlope: s, outSlope: s });
      errs.splice(worst + 1, 0, 0);
      fitAt(worst);
      fitAt(worst + 1);
    }
    return { keys: keys, maxError: Math.max.apply(null, errs) };
  }

  // Evaluate a plan (as After Effects would interpolate it) at normalised time u.
  function planEval(keys, u) {
    if (u <= 0) return keys[0].y;
    if (u >= 1) return keys[keys.length - 1].y;
    for (var i = 0; i < keys.length - 1; i++) {
      var A = keys[i], Bk = keys[i + 1];
      if (u <= Bk.t) {
        var dt = Bk.t - A.t, dy = Bk.y - A.y;
        if (Math.abs(dy) < 1e-12) return A.y;
        var c = segBezier(A.outInf / 100, Bk.inInf / 100, A.outSlope * dt / dy, Bk.inSlope * dt / dy);
        return A.y + dy * EaseCurve.evaluate(c, (u - A.t) / dt);
      }
    }
    return 1;
  }

  var S = function (name, p) { return { id: 's-' + name.toLowerCase().replace(/\W+/g, '-'), group: 'Spring', name: name, type: 'spring', params: p }; };
  var BO = function (name, p) { return { id: 'o-' + name.toLowerCase().replace(/\W+/g, '-'), group: 'Bounce', name: name, type: 'bounce', params: p }; };
  var PRESETS = [
    S('Gentle', { mass: 1, stiffness: 120, damping: 14, velocity: 0 }),
    S('Wobbly', { mass: 1, stiffness: 180, damping: 8, velocity: 0 }),
    S('Elastic', { mass: 1, stiffness: 300, damping: 6, velocity: 0 }),
    S('Snappy', { mass: 1, stiffness: 400, damping: 28, velocity: 0 }),
    S('Stiff', { mass: 1, stiffness: 210, damping: 20, velocity: 0 }),
    S('Slow', { mass: 1, stiffness: 280, damping: 60, velocity: 0 }),
    S('Molasses', { mass: 1, stiffness: 280, damping: 120, velocity: 0 }),
    BO('Bounce Soft', { bounces: 2, restitution: 0.35 }),
    BO('Bounce', { bounces: 3, restitution: 0.5 }),
    BO('Bounce Lively', { bounces: 5, restitution: 0.62 })
  ];

  return {
    spring: spring,
    bounce: bounce,
    bezierModel: bezierModel,
    model: model,
    bake: bake,
    planEval: planEval,
    PRESETS: PRESETS
  };
});
