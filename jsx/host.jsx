/*
 * Ease Studio — After Effects host script (ExtendScript / ES3).
 *
 * Entry points (called from the panel via evalScript, each returns JSON text):
 *   es_ping()
 *   es_apply({ curves: [plan, plan?], mode: 'both'|'start'|'end', allKeys: bool })
 *   es_read()
 *   es_stagger({ frames, order, seed, target, curve, reverse })
 *   es_springExpr({ mass, stiffness, damping })
 *
 * A plan is a list of normalised keys { t, y, inSlope, inInf, outSlope, outInf }
 * (see js/curve.js). Two keys = ease an existing segment; more = bake new keys.
 */
var ES = {};

ES.str = function (s) {
  return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + '"';
};

ES.stringify = function (v) {
  var i, out;
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return isFinite(v) ? String(v) : 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') return ES.str(v);
  if (v instanceof Array) {
    out = [];
    for (i = 0; i < v.length; i++) out.push(ES.stringify(v[i]));
    return '[' + out.join(',') + ']';
  }
  out = [];
  for (i in v) if (v.hasOwnProperty(i)) out.push(ES.str(i) + ':' + ES.stringify(v[i]));
  return '{' + out.join(',') + '}';
};

ES.run = function (fn) {
  try {
    return ES.stringify(fn());
  } catch (e) {
    var msg = (e && e.message) ? e.message : String(e);
    if (e && e.line && !e.userFacing) msg += ' (host.jsx line ' + e.line + ')';
    return ES.stringify({ ok: false, error: msg });
  }
};

ES.fail = function (msg) {
  var e = new Error(msg);
  e.userFacing = true;
  throw e;
};

ES.keys = function (o) { var r = [], k; for (k in o) if (o.hasOwnProperty(k)) r.push(k); return r; };

ES.comp = function () {
  var c = app.project ? app.project.activeItem : null;
  if (!c || !(c instanceof CompItem)) ES.fail('Open a composition first.');
  return c;
};

// ---- property helpers -------------------------------------------------------

ES.canEase = function (p) {
  if (!p || p.propertyType !== PropertyType.PROPERTY || !p.canVaryOverTime || p.numKeys < 1) return false;
  var t = p.propertyValueType, V = PropertyValueType;
  return t !== V.NO_VALUE && t !== V.CUSTOM_VALUE && t !== V.MARKER && t !== V.LAYER_INDEX &&
    t !== V.MASK_INDEX && t !== V.TEXT_DOCUMENT;
};

ES.canMove = function (p) {
  return p && p.propertyType === PropertyType.PROPERTY && p.numKeys > 0 &&
    p.propertyValueType !== PropertyValueType.MARKER;
};

ES.walk = function (group, test, out) {
  for (var i = 1; i <= group.numProperties; i++) {
    var p;
    try { p = group.property(i); } catch (e) { continue; }
    if (!p) continue;
    if (p.propertyType === PropertyType.PROPERTY) { if (test(p)) out.push(p); }
    else ES.walk(p, test, out);
  }
  return out;
};

ES.info = function (p) {
  var t = p.propertyValueType, V = PropertyValueType;
  return {
    spatial: t === V.TwoD_SPATIAL || t === V.ThreeD_SPATIAL,
    numeric: t !== V.SHAPE,
    dims: p.keyInTemporalEase(1).length
  };
};

// Selected keyframes grouped by property. allKeys = every key on the selection.
ES.targets = function (allKeys) {
  var comp = ES.comp(), layers = comp.selectedLayers, res = [], i, j, k;
  for (i = 0; i < layers.length; i++) {
    var sel = layers[i].selectedProperties, props = [];
    for (j = 0; j < sel.length; j++) if (ES.canEase(sel[j])) props.push(sel[j]);
    if (allKeys && !props.length) ES.walk(layers[i], ES.canEase, props);
    for (j = 0; j < props.length; j++) {
      var p = props[j], keys = [];
      if (allKeys) { for (k = 1; k <= p.numKeys; k++) keys.push(k); }
      else { var sk = p.selectedKeys; for (k = 0; k < sk.length; k++) keys.push(sk[k]); }
      if (keys.length) res.push({ prop: p, layer: layers[i], keys: keys });
    }
  }
  return res;
};

// Segments between neighbouring selected keys. A lone key eases into and out of it.
ES.segments = function (p, keys, mode) {
  var segs = [], i, setOut = mode !== 'end', setIn = mode !== 'start';
  keys.sort(function (a, b) { return a - b; });
  if (keys.length === 1) {
    var k = keys[0];
    if (k > 1 && setIn) segs.push({ a: k - 1, b: k, setOut: false, setIn: true });
    if (k < p.numKeys && setOut) segs.push({ a: k, b: k + 1, setOut: true, setIn: false });
    return segs;
  }
  for (i = 0; i < keys.length - 1; i++) {
    if (keys[i + 1] === keys[i] + 1) segs.push({ a: keys[i], b: keys[i + 1], setOut: setOut, setIn: setIn });
  }
  return segs;
};

ES.sub = function (a, b) {
  if (!(a instanceof Array)) return a - b;
  var r = [];
  for (var i = 0; i < a.length; i++) r.push(a[i] - b[i]);
  return r;
};
ES.addv = function (a, b) {
  var r = [];
  for (var i = 0; i < a.length; i++) r.push(a[i] + (b[i] || 0));
  return r;
};
ES.len = function (v) {
  if (!(v instanceof Array)) return Math.abs(v);
  var s = 0;
  for (var i = 0; i < v.length; i++) s += v[i] * v[i];
  return Math.sqrt(s);
};
ES.lerp = function (a, b, t) {
  if (!(a instanceof Array)) return a + (b - a) * t;
  var r = [];
  for (var i = 0; i < a.length; i++) r.push(a[i] + (b[i] - a[i]) * t);
  return r;
};
ES.zeros = function (v) {
  var r = [];
  for (var i = 0; i < v.length; i++) r.push(0);
  return r;
};

// Spatial speed is measured along the motion path (a cubic in space).
ES.pathLength = function (p, a, b) {
  var P0 = p.keyValue(a), P3 = p.keyValue(b);
  var P1 = ES.addv(P0, p.keyOutSpatialTangent(a)), P2 = ES.addv(P3, p.keyInSpatialTangent(b));
  var len = 0, prev = P0, n = 32, i, d;
  for (i = 1; i <= n; i++) {
    var t = i / n, u = 1 - t, pt = [];
    for (d = 0; d < P0.length; d++) pt.push(u * u * u * P0[d] + 3 * u * u * t * P1[d] + 3 * u * t * t * P2[d] + t * t * t * P3[d]);
    len += ES.len(ES.sub(pt, prev));
    prev = pt;
  }
  return len;
};

// Average speed per ease dimension for the segment a → b.
ES.avgs = function (p, inf, a, b, straight) {
  var dt = p.keyTime(b) - p.keyTime(a), va = p.keyValue(a), vb = p.keyValue(b), r = [], i;
  if (!inf.numeric || dt <= 0) return [0];
  if (inf.spatial) return [(straight ? ES.len(ES.sub(vb, va)) : ES.pathLength(p, a, b)) / dt];
  if (va instanceof Array) {
    if (inf.dims === 1) return [ES.len(ES.sub(vb, va)) / dt];
    for (i = 0; i < inf.dims; i++) r.push((vb[i] - va[i]) / dt);
    return r;
  }
  return [(vb - va) / dt];
};

ES.curveFor = function (p, dim, curves) {
  if (curves.length < 2) return curves[0];
  if (p.matchName === 'ADBE Position_1') return curves[1];
  if (p.matchName === 'ADBE Position_0' || p.matchName === 'ADBE Position_2') return curves[0];
  return dim === 1 ? curves[1] : curves[0];
};

ES.mkEase = function (slope, influence, avg, inf) {
  var speed = inf.numeric ? slope * avg : 0;
  if (inf.spatial) speed = Math.abs(speed);
  if (!isFinite(speed)) speed = 0;
  return new KeyframeEase(speed, Math.max(0.1, Math.min(100, influence)));
};

// Ease arrays must match the property's own ease dimension count.
ES.fitLen = function (arr, L) {
  var r = [];
  for (var i = 0; i < L; i++) r.push(arr[i] || arr[0]);
  return r;
};

ES.commit = function (p, k, e) {
  var BZ = KeyframeInterpolationType.BEZIER;
  var curIn = p.keyInTemporalEase(k), curOut = p.keyOutTemporalEase(k);
  var inE = e['in'] ? ES.fitLen(e['in'], curIn.length) : curIn;
  var outE = e.out ? ES.fitLen(e.out, curOut.length) : curOut;
  p.setInterpolationTypeAtKey(k, e['in'] ? BZ : p.keyInInterpolationType(k), e.out ? BZ : p.keyOutInterpolationType(k));
  p.setTemporalContinuousAtKey(k, false);
  p.setTemporalAutoBezierAtKey(k, false);
  p.setTemporalEaseAtKey(k, inE, outE);
};

ES.easeProp = function (t, o, warn) {
  var p = t.prop, inf = ES.info(p), segs = ES.segments(p, t.keys, o.mode), pending = {}, order = [], n = 0, i, d;
  if (o.curves.length > 1 && inf.spatial) warn['Separate dimensions on Position to ease X and Y independently.'] = 1;
  for (i = 0; i < segs.length; i++) {
    var s = segs[i], avgs = ES.avgs(p, inf, s.a, s.b, false), outE = [], inE = [];
    for (d = 0; d < inf.dims; d++) {
      var plan = ES.curveFor(p, d, o.curves), first = plan[0], last = plan[plan.length - 1];
      var avg = avgs.length > d ? avgs[d] : avgs[0];
      if (!inf.numeric && (Math.abs(first.outSlope) > 1e-3 || Math.abs(last.inSlope) > 1e-3)) {
        warn['Path/shape keyframes only take the influence part of a curve (speed stays 0).'] = 1;
      }
      outE.push(ES.mkEase(first.outSlope, first.outInf, avg, inf));
      inE.push(ES.mkEase(last.inSlope, last.inInf, avg, inf));
    }
    if (s.setOut) { if (!pending[s.a]) { pending[s.a] = {}; order.push(s.a); } pending[s.a].out = outE; }
    if (s.setIn) { if (!pending[s.b]) { pending[s.b] = {}; order.push(s.b); } pending[s.b]['in'] = inE; }
  }
  for (i = 0; i < order.length; i++) { ES.commit(p, order[i], pending[order[i]]); n++; }
  return n;
};

ES.bakeProp = function (t, o, warn) {
  var p = t.prop, inf = ES.info(p), plan = o.curves[0], segs = [], n = 0, i, j;
  if (!inf.numeric) { warn['Physics can only be baked onto numeric properties (not paths).'] = 1; return 0; }
  var keys = t.keys.sort(function (a, b) { return a - b; });
  if (keys.length === 1) { if (keys[0] < p.numKeys) segs.push({ a: keys[0], b: keys[0] + 1 }); }
  else for (i = 0; i < keys.length - 1; i++) if (keys[i + 1] === keys[i] + 1) segs.push({ a: keys[i], b: keys[i + 1] });

  // Work backwards so inserted keys never shift segments still to be processed.
  for (i = segs.length - 1; i >= 0; i--) {
    var a = segs[i].a, b = segs[i].b, ta = p.keyTime(a), tb = p.keyTime(b), dt = tb - ta;
    var va = p.keyValue(a), vb = p.keyValue(b), zero = (va instanceof Array) ? ES.zeros(va) : null;
    if (inf.spatial) {
      p.setSpatialContinuousAtKey(a, false); p.setSpatialAutoBezierAtKey(a, false);
      p.setSpatialContinuousAtKey(b, false); p.setSpatialAutoBezierAtKey(b, false);
      p.setSpatialTangentsAtKey(a, p.keyInSpatialTangent(a), zero);
      p.setSpatialTangentsAtKey(b, zero, p.keyOutSpatialTangent(b));
    }
    var avgs = ES.avgs(p, inf, a, b, true), idx = [a];
    for (j = 1; j < plan.length - 1; j++) {
      var ki = p.addKey(ta + plan[j].t * dt);
      p.setValueAtKey(ki, ES.lerp(va, vb, plan[j].y));
      idx.push(ki);
    }
    idx.push(b + plan.length - 2);

    for (j = 0; j < idx.length; j++) {
      var k = idx[j], pk = plan[j], e = {}, d, ins = [], outs = [];
      for (d = 0; d < inf.dims; d++) {
        var avg = avgs.length > d ? avgs[d] : avgs[0];
        if (j > 0) ins.push(ES.mkEase(pk.inSlope, pk.inInf, avg, inf));
        if (j < idx.length - 1) outs.push(ES.mkEase(pk.outSlope, pk.outInf, avg, inf));
      }
      if (j > 0) e['in'] = ins;
      if (j < idx.length - 1) e.out = outs;
      ES.commit(p, k, e);
      if (inf.spatial && j > 0 && j < idx.length - 1) {
        p.setSpatialContinuousAtKey(k, false);
        p.setSpatialAutoBezierAtKey(k, false);
        p.setSpatialTangentsAtKey(k, zero, zero);
      }
      p.setSelectedAtKey(k, true);
    }
    n += idx.length;
  }
  if (segs.length && inf.spatial) warn['Baked Position keys use straight motion paths.'] = 1;
  return n;
};

function es_ping() {
  return ES.run(function () { return { ok: true, version: app.version }; });
}

function es_apply(o) {
  return ES.run(function () {
    var targets = ES.targets(o.allKeys), n = 0, warn = {}, i;
    if (!targets.length) {
      ES.fail(o.allKeys ? 'Select layers or properties with keyframes.' : 'Select two or more keyframes (or one keyframe between two others).');
    }
    var bake = o.curves[0].length > 2;
    app.beginUndoGroup(bake ? 'Ease Studio: Bake' : 'Ease Studio: Apply ease');
    try {
      for (i = 0; i < targets.length; i++) n += bake ? ES.bakeProp(targets[i], o, warn) : ES.easeProp(targets[i], o, warn);
    } finally {
      app.endUndoGroup();
    }
    if (!n) ES.fail('No keyframe pairs found. Select neighbouring keyframes.');
    return { ok: true, count: n, warnings: ES.keys(warn) };
  });
}

function es_read() {
  return ES.run(function () {
    var targets = ES.targets(false), i;
    for (i = 0; i < targets.length; i++) {
      var p = targets[i].prop, keys = targets[i].keys.sort(function (a, b) { return a - b; }), a, b;
      if (keys.length === 1) {
        if (keys[0] < p.numKeys) { a = keys[0]; b = keys[0] + 1; }
        else if (keys[0] > 1) { a = keys[0] - 1; b = keys[0]; }
        else continue;
      } else { a = keys[0]; b = keys[1]; }
      var inf = ES.info(p), avgs = ES.avgs(p, inf, a, b, false), d = 0, j;
      for (j = 1; j < avgs.length; j++) if (Math.abs(avgs[j]) > Math.abs(avgs[d])) d = j;
      if (!avgs[d]) continue;
      var outE = p.keyOutTemporalEase(a), inE = p.keyInTemporalEase(b), L = KeyframeInterpolationType.LINEAR;
      return {
        ok: true,
        property: p.name,
        avg: avgs[d],
        outSpeed: outE[Math.min(d, outE.length - 1)].speed,
        outInf: outE[Math.min(d, outE.length - 1)].influence,
        inSpeed: inE[Math.min(d, inE.length - 1)].speed,
        inInf: inE[Math.min(d, inE.length - 1)].influence,
        outLinear: p.keyOutInterpolationType(a) === L,
        inLinear: p.keyInInterpolationType(b) === L
      };
    }
    ES.fail('Select two neighbouring keyframes whose values change.');
  });
}

// ---- stagger -----------------------------------------------------------------

ES.bez = function (c, x) {
  function coord(t, p1, p2) { var u = 1 - t; return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t; }
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  var lo = 0, hi = 1, t = x, i;
  for (i = 0; i < 50; i++) {
    var cx = coord(t, c[0], c[2]);
    if (Math.abs(cx - x) < 1e-7) break;
    if (cx < x) lo = t; else hi = t;
    t = (lo + hi) / 2;
  }
  return coord(t, c[1], c[3]);
};

ES.keyData = function (p, k) {
  var d = {
    time: p.keyTime(k), value: p.keyValue(k),
    inI: p.keyInInterpolationType(k), outI: p.keyOutInterpolationType(k),
    inE: p.keyInTemporalEase(k), outE: p.keyOutTemporalEase(k),
    tc: p.keyTemporalContinuous(k), tab: p.keyTemporalAutoBezier(k)
  };
  if (p.isSpatial) {
    d.inT = p.keyInSpatialTangent(k); d.outT = p.keyOutSpatialTangent(k);
    d.sc = p.keySpatialContinuous(k); d.sab = p.keySpatialAutoBezier(k); d.rov = p.keyRoving(k);
  }
  return d;
};

ES.restoreKey = function (p, d, time) {
  var k = p.addKey(time);
  p.setValueAtKey(k, d.value);
  p.setInterpolationTypeAtKey(k, d.inI, d.outI);
  try { p.setTemporalEaseAtKey(k, d.inE, d.outE); } catch (e1) {}
  try { p.setTemporalContinuousAtKey(k, d.tc); p.setTemporalAutoBezierAtKey(k, d.tab); } catch (e2) {}
  if (d.inT) {
    try {
      p.setSpatialTangentsAtKey(k, d.inT, d.outT);
      p.setSpatialContinuousAtKey(k, d.sc);
      p.setSpatialAutoBezierAtKey(k, d.sab);
      if (d.rov) p.setRovingAtKey(k, true);
    } catch (e3) {}
  }
  p.setSelectedAtKey(k, true);
};

ES.moveKeys = function (p, idx, delta) {
  if (!delta || !idx.length) return 0;
  idx.sort(function (a, b) { return a - b; });
  var data = [], i;
  for (i = 0; i < idx.length; i++) data.push(ES.keyData(p, idx[i]));
  for (i = idx.length - 1; i >= 0; i--) p.removeKey(idx[i]);
  for (i = 0; i < data.length; i++) ES.restoreKey(p, data[i], data[i].time + delta);
  return data.length;
};

function es_stagger(o) {
  return ES.run(function () {
    var comp = ES.comp(), sel = comp.selectedLayers, list = [], i, j;
    for (i = 0; i < sel.length; i++) list.push(sel[i]);
    if (list.length < 2) ES.fail('Select two or more layers to stagger.');

    if (o.order === 'index') list.sort(function (a, b) { return a.index - b.index; });
    else if (o.order === 'random') {
      var seed = (o.seed || 1) >>> 0;
      var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (i = list.length - 1; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); var tmp = list[i]; list[i] = list[j]; list[j] = tmp; }
    }
    if (o.reverse) list.reverse();

    var fd = comp.frameDuration, N = list.length, total = (+o.frames || 0) * (N - 1) * fd, moved = 0;
    app.beginUndoGroup('Ease Studio: Stagger');
    try {
      for (i = 0; i < N; i++) {
        var frac = i / (N - 1);
        if (o.curve) frac = ES.bez(o.curve, frac);
        var off = Math.round(frac * total / fd) * fd;
        if (!off) continue;
        var layer = list[i];
        if (o.target === 'keys') {
          var props = [], selProps = layer.selectedProperties, k;
          for (k = 0; k < selProps.length; k++) if (ES.canMove(selProps[k]) && selProps[k].selectedKeys.length) props.push(selProps[k]);
          var useSelected = props.length > 0;
          if (!useSelected) ES.walk(layer, ES.canMove, props);
          for (k = 0; k < props.length; k++) {
            var idx = [], q;
            if (useSelected) { var sk = props[k].selectedKeys; for (q = 0; q < sk.length; q++) idx.push(sk[q]); }
            else for (q = 1; q <= props[k].numKeys; q++) idx.push(q);
            moved += ES.moveKeys(props[k], idx, off);
          }
        } else {
          layer.startTime += off;
          moved++;
        }
      }
    } finally {
      app.endUndoGroup();
    }
    return { ok: true, count: moved, target: o.target };
  });
}

// ---- spring expression ---------------------------------------------------------

ES.SPRING_EXPR = [
  '// Ease Studio spring — tweak the "ES …" sliders on this layer',
  'var k = Math.max(effect("ES Stiffness")(1).value, 0.01);',
  'var c = Math.max(effect("ES Damping")(1).value, 0);',
  'var m = Math.max(effect("ES Mass")(1).value, 0.01);',
  'var out = value;',
  'if (numKeys > 1) {',
  '  var n = nearestKey(time).index;',
  '  if (key(n).time > time) n--;',
  '  if (n > 1) {',
  '    var t = time - key(n).time;',
  '    var v = velocityAtTime(key(n).time - thisComp.frameDuration / 10);',
  '    var w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m)), env;',
  '    if (z < 1) { var wd = w0 * Math.sqrt(1 - z * z); env = Math.exp(-z * w0 * t) * Math.sin(wd * t) / wd; }',
  '    else if (z == 1) { env = t * Math.exp(-w0 * t); }',
  '    else { var s = Math.sqrt(z * z - 1), r1 = -w0 * (z - s), r2 = -w0 * (z + s); env = (Math.exp(r1 * t) - Math.exp(r2 * t)) / (r1 - r2); }',
  '    out = add(value, mul(v, env));',
  '  }',
  '}',
  'out;'
].join('\n');

ES.path = function (p) {
  var path = [];
  while (p && p.parentProperty) { path.unshift(p.propertyIndex); p = p.parentProperty; }
  return path;
};

ES.resolve = function (layer, path) {
  var x = layer;
  for (var i = 0; i < path.length; i++) x = x.property(path[i]);
  return x;
};

ES.slider = function (layer, name, val) {
  var fx = layer.property('ADBE Effect Parade'), e = fx.property(name);
  if (!e) { e = fx.addProperty('ADBE Slider Control'); e.name = name; }
  var s = e.property(1);
  if (s.numKeys === 0) s.setValue(val);
};

function es_springExpr(o) {
  return ES.run(function () {
    var comp = ES.comp(), layers = comp.selectedLayers, n = 0, warn = {}, i, j;
    app.beginUndoGroup('Ease Studio: Spring expression');
    try {
      for (i = 0; i < layers.length; i++) {
        var layer = layers[i], sel = layer.selectedProperties, paths = [];
        for (j = 0; j < sel.length; j++) {
          var p = sel[j];
          if (ES.canEase(p) && p.canSetExpression && p.numKeys >= 2) {
            if (p.expression && p.expression.indexOf('Ease Studio spring') < 0) warn['Replaced an existing expression — undo to restore it.'] = 1;
            paths.push(ES.path(p));
          }
        }
        if (!paths.length) continue;
        // Adding effects invalidates property references, so resolve again by index path.
        ES.slider(layer, 'ES Stiffness', o.stiffness);
        ES.slider(layer, 'ES Damping', o.damping);
        ES.slider(layer, 'ES Mass', o.mass);
        for (j = 0; j < paths.length; j++) {
          ES.resolve(layer, paths[j]).expression = ES.SPRING_EXPR;
          n++;
        }
      }
    } finally {
      app.endUndoGroup();
    }
    if (!n) ES.fail('Select properties with at least two keyframes.');
    return { ok: true, count: n, warnings: ES.keys(warn) };
  });
}
