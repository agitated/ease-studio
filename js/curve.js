/*
 * Ease Studio — cubic-bezier math shared by the panel and the Node tests.
 *
 * A curve is [x1, y1, x2, y2] in normalised time/progress space (CSS style).
 * A "plan" is the list of normalised keyframes the host script applies:
 *   { t, y, inSlope, inInf, outSlope, outInf }
 * where t/y are 0..1, slopes are d(progress)/d(time) in normalised units and
 * influences are After Effects percentages (0.1..100).
 */
(function (factory) {
  var api = factory();
  if (typeof window !== 'undefined') window.EaseCurve = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(function () {
  'use strict';

  var EPS = 1e-3;
  var MIN_INF = 0.1;
  var MAX_INF = 100;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function round(v, d) { var p = Math.pow(10, d == null ? 3 : d); return Math.round(v * p) / p; }

  function coord(t, p1, p2) { var u = 1 - t; return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t; }
  function dcoord(t, p1, p2) { var u = 1 - t; return 3 * u * u * p1 + 6 * u * t * (p2 - p1) + 3 * t * t * (1 - p2); }

  // Find the bezier parameter t whose x coordinate equals x.
  function solveT(x, x1, x2) {
    var t = x, i, cx, d;
    for (i = 0; i < 8; i++) {
      cx = coord(t, x1, x2) - x;
      if (Math.abs(cx) < 1e-7) return t;
      d = dcoord(t, x1, x2);
      if (Math.abs(d) < 1e-6) break;
      t -= cx / d;
      if (t < 0 || t > 1) break;
    }
    var lo = 0, hi = 1;
    t = x;
    for (i = 0; i < 50; i++) {
      cx = coord(t, x1, x2);
      if (Math.abs(cx - x) < 1e-7) break;
      if (cx < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  }

  function evaluate(c, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return coord(solveT(x, c[0], c[2]), c[1], c[3]);
  }

  // Slope of the curve at its start and end, guarding zero-length handles.
  function endSlopes(c) {
    var x1 = c[0], y1 = c[1], x2 = c[2], y2 = c[3], s0, s1;
    if (x1 > EPS) s0 = y1 / x1;
    else if (Math.abs(y1) > EPS) s0 = y1 / EPS;
    else s0 = x2 > EPS ? y2 / x2 : 1;

    var dx = 1 - x2, dy = 1 - y2;
    if (dx > EPS) s1 = dy / dx;
    else if (Math.abs(dy) > EPS) s1 = dy / EPS;
    else s1 = 1 - x1 > EPS ? (1 - y1) / (1 - x1) : 1;
    return [s0, s1];
  }

  function bezierPlan(c) {
    var s = endSlopes(c);
    return [
      { t: 0, y: 0, outSlope: s[0], outInf: clamp(c[0] * 100, MIN_INF, MAX_INF) },
      { t: 1, y: 1, inSlope: s[1], inInf: clamp((1 - c[2]) * 100, MIN_INF, MAX_INF) }
    ];
  }

  // Convert After Effects keyframe eases back into a curve.
  // avg is the segment's average speed (value change / duration) in the same units.
  function fromAE(outSpeed, outInf, inSpeed, inInf, avg) {
    if (!avg) return null;
    var a = clamp(outInf / 100, 0, 1), b = clamp(inInf / 100, 0, 1);
    return [round(a), round(outSpeed / avg * a), round(1 - b), round(1 - inSpeed / avg * b)];
  }

  function reverse(c) { return [round(1 - c[2]), round(1 - c[3]), round(1 - c[0]), round(1 - c[1])]; }
  function symmetric(c) { return [c[0], c[1], round(1 - c[0]), round(1 - c[1])]; }

  function toCSS(c) {
    return 'cubic-bezier(' + c.map(function (v) { return round(v); }).join(', ') + ')';
  }

  function parseCSS(str) {
    if (!str) return null;
    var m = String(str).match(/-?\d*\.?\d+(?:e-?\d+)?/gi);
    if (!m || m.length < 4) return null;
    var c = m.slice(0, 4).map(Number);
    if (c.some(isNaN)) return null;
    c[0] = clamp(c[0], 0, 1);
    c[2] = clamp(c[2], 0, 1);
    return c;
  }

  function same(a, b) {
    for (var i = 0; i < 4; i++) if (Math.abs(a[i] - b[i]) > 1e-4) return false;
    return true;
  }

  var B = function (group, name, c) { return { id: 'b-' + name.toLowerCase().replace(/\W+/g, '-'), group: group, name: name, type: 'bezier', params: c }; };
  var PRESETS = [
    B('Basic', 'Linear', [0, 0, 1, 1]),
    B('Basic', 'Easy Ease', [0.333, 0, 0.667, 1]),
    B('Basic', 'Easy Ease In', [0.333, 0, 1, 1]),
    B('Basic', 'Easy Ease Out', [0, 0, 0.667, 1]),
    B('Basic', 'Material Standard', [0.2, 0, 0, 1]),
    B('Basic', 'Material Decelerate', [0.05, 0.7, 0.1, 1]),
    B('Basic', 'Material Accelerate', [0.3, 0, 0.8, 0.15]),
    B('Sine', 'In Sine', [0.12, 0, 0.39, 0]),
    B('Sine', 'Out Sine', [0.61, 1, 0.88, 1]),
    B('Sine', 'In Out Sine', [0.37, 0, 0.63, 1]),
    B('Quad', 'In Quad', [0.11, 0, 0.5, 0]),
    B('Quad', 'Out Quad', [0.5, 1, 0.89, 1]),
    B('Quad', 'In Out Quad', [0.45, 0, 0.55, 1]),
    B('Cubic', 'In Cubic', [0.32, 0, 0.67, 0]),
    B('Cubic', 'Out Cubic', [0.33, 1, 0.68, 1]),
    B('Cubic', 'In Out Cubic', [0.65, 0, 0.35, 1]),
    B('Quart', 'In Quart', [0.5, 0, 0.75, 0]),
    B('Quart', 'Out Quart', [0.25, 1, 0.5, 1]),
    B('Quart', 'In Out Quart', [0.76, 0, 0.24, 1]),
    B('Quint', 'In Quint', [0.64, 0, 0.78, 0]),
    B('Quint', 'Out Quint', [0.22, 1, 0.36, 1]),
    B('Quint', 'In Out Quint', [0.83, 0, 0.17, 1]),
    B('Expo', 'In Expo', [0.7, 0, 0.84, 0]),
    B('Expo', 'Out Expo', [0.16, 1, 0.3, 1]),
    B('Expo', 'In Out Expo', [0.87, 0, 0.13, 1]),
    B('Circ', 'In Circ', [0.55, 0, 1, 0.45]),
    B('Circ', 'Out Circ', [0, 0.55, 0.45, 1]),
    B('Circ', 'In Out Circ', [0.85, 0, 0.15, 1]),
    B('Back', 'In Back', [0.36, 0, 0.66, -0.56]),
    B('Back', 'Out Back', [0.34, 1.56, 0.64, 1]),
    B('Back', 'In Out Back', [0.68, -0.6, 0.32, 1.6])
  ];

  return {
    EPS: EPS,
    clamp: clamp,
    round: round,
    solveT: solveT,
    evaluate: evaluate,
    endSlopes: endSlopes,
    bezierPlan: bezierPlan,
    fromAE: fromAE,
    reverse: reverse,
    symmetric: symmetric,
    toCSS: toCSS,
    parseCSS: parseCSS,
    same: same,
    PRESETS: PRESETS
  };
});
