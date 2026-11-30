// Run: node test/host.test.js
// Loads jsx/host.jsx against a small mock of the After Effects keyframe API and
// checks that the resulting keyframes interpolate the way the curve says they should.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const C = require('../js/curve.js');
const P = require('../js/physics.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// ---- mock AE -------------------------------------------------------------------
const PropertyType = { PROPERTY: 6212, INDEXED_GROUP: 6213, NAMED_GROUP: 6214 };
const PropertyValueType = {
  NO_VALUE: 6412, ThreeD_SPATIAL: 6413, ThreeD: 6414, TwoD_SPATIAL: 6415, TwoD: 6416, OneD: 6417,
  COLOR: 6418, CUSTOM_VALUE: 6419, MARKER: 6420, LAYER_INDEX: 6421, MASK_INDEX: 6422, SHAPE: 6423, TEXT_DOCUMENT: 6424
};
const KeyframeInterpolationType = { LINEAR: 6612, BEZIER: 6613, HOLD: 6614 };
class KeyframeEase { constructor(speed, influence) { this.speed = speed; this.influence = influence; } }

class Prop {
  constructor(name, pvt, keys, opts = {}) {
    this.name = name; this.matchName = opts.matchName || name;
    this.propertyType = PropertyType.PROPERTY; this.propertyValueType = pvt; this.canVaryOverTime = true;
    this.canSetExpression = true; this.expression = '';
    this.isSpatial = pvt === PropertyValueType.TwoD_SPATIAL || pvt === PropertyValueType.ThreeD_SPATIAL;
    this.easeDims = pvt === PropertyValueType.TwoD ? 2 : pvt === PropertyValueType.ThreeD ? 3 : 1;
    this.keys = keys.map(k => this.mkKey(k.time, k.value));
    (opts.selected || []).forEach(i => { this.keys[i - 1].sel = true; });
  }
  mkKey(time, value) {
    const e = () => Array.from({ length: this.easeDims }, () => new KeyframeEase(0, 16.666667));
    const z = Array.isArray(value) ? value.map(() => 0) : null;
    return { time, value, inE: e(), outE: e(), inI: KeyframeInterpolationType.LINEAR, outI: KeyframeInterpolationType.LINEAR, inT: z, outT: z, sel: false };
  }
  get numKeys() { return this.keys.length; }
  get selectedKeys() { return this.keys.map((k, i) => (k.sel ? i + 1 : 0)).filter(Boolean); }
  k(i) { if (i < 1 || i > this.keys.length) throw new Error('bad key ' + i); return this.keys[i - 1]; }
  keyTime(i) { return this.k(i).time; }
  keyValue(i) { return this.k(i).value; }
  keyInTemporalEase(i) { return this.k(i).inE.map(e => new KeyframeEase(e.speed, e.influence)); }
  keyOutTemporalEase(i) { return this.k(i).outE.map(e => new KeyframeEase(e.speed, e.influence)); }
  setTemporalEaseAtKey(i, inE, outE) {
    if (inE.length !== this.easeDims || outE.length !== this.easeDims) throw new Error('ease dimension mismatch');
    [...inE, ...outE].forEach(e => { if (!(e.influence >= 0.1 && e.influence <= 100) || !isFinite(e.speed)) throw new Error('bad ease ' + JSON.stringify(e)); });
    this.k(i).inE = inE; this.k(i).outE = outE;
  }
  keyInInterpolationType(i) { return this.k(i).inI; }
  keyOutInterpolationType(i) { return this.k(i).outI; }
  setInterpolationTypeAtKey(i, a, b) { this.k(i).inI = a; this.k(i).outI = b; }
  setTemporalContinuousAtKey() {} setTemporalAutoBezierAtKey() {}
  keyTemporalContinuous() { return false; } keyTemporalAutoBezier() { return false; }
  setSpatialContinuousAtKey() {} setSpatialAutoBezierAtKey() {}
  keySpatialContinuous() { return false; } keySpatialAutoBezier() { return false; } keyRoving() { return false; }
  keyInSpatialTangent(i) { return this.k(i).inT; } keyOutSpatialTangent(i) { return this.k(i).outT; }
  setSpatialTangentsAtKey(i, a, b) { this.k(i).inT = a; this.k(i).outT = b; }
  setSelectedAtKey(i, s) { this.k(i).sel = s; }
  setValueAtKey(i, v) { this.k(i).value = v; }
  addKey(t) {
    const existing = this.keys.findIndex(k => Math.abs(k.time - t) < 1e-9);
    if (existing >= 0) return existing + 1;
    const val = this.valueAt(t);
    const key = this.mkKey(t, val);
    let idx = this.keys.findIndex(k => k.time > t);
    if (idx < 0) idx = this.keys.length;
    this.keys.splice(idx, 0, key);
    return idx + 1;
  }
  removeKey(i) { this.keys.splice(i - 1, 1); }

  // AE-style temporal interpolation for one ease dimension (non-spatial props).
  valueAt(t, dim = 0) {
    const ks = this.keys, scalar = v => (Array.isArray(v) ? v[dim] : v);
    if (!ks.length) return 0;
    if (t <= ks[0].time) return ks[0].value;
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i], b = ks[i + 1];
      if (t > b.time) continue;
      const dt = b.time - a.time, va = scalar(a.value), vb = scalar(b.value), dv = vb - va;
      const oe = a.outE[Math.min(dim, a.outE.length - 1)], ie = b.inE[Math.min(dim, b.inE.length - 1)];
      if (Math.abs(dv) < 1e-12) return a.value;
      const x1 = oe.influence / 100, y1 = (oe.speed * x1 * dt) / dv;
      const x2 = 1 - ie.influence / 100, y2 = 1 - (ie.speed * (ie.influence / 100) * dt) / dv;
      return va + dv * C.evaluate([x1, y1, x2, y2], (t - a.time) / dt);
    }
    return ks[ks.length - 1].value;
  }
}

function makeEnv(layers) {
  class CompItem {}
  const comp = Object.assign(new CompItem(), { frameDuration: 1 / 25, selectedLayers: layers });
  const ctx = {
    app: { project: { activeItem: comp }, version: 'mock', beginUndoGroup() {}, endUndoGroup() {} },
    CompItem, PropertyType, PropertyValueType, KeyframeInterpolationType, KeyframeEase
  };
  vm.createContext(ctx);
  // Arrays must come from the script's own realm or `instanceof Array` fails, as in AE.
  const CtxArray = vm.runInContext('Array', ctx), conv = v => (Array.isArray(v) ? CtxArray.from(v) : v);
  layers.forEach(l => l.selectedProperties.forEach(p => p.keys.forEach(k => {
    k.value = conv(k.value); k.inT = conv(k.inT); k.outT = conv(k.outT);
  })));
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../jsx/host.jsx'), 'utf8'), ctx);
  const call = (fn, arg) => JSON.parse(ctx[fn](arg));
  return { call, comp };
}
const layer = (props, extra = {}) => Object.assign({ selectedProperties: props, numProperties: props.length, property: i => props[i - 1], startTime: 0, index: 1 }, extra);

function checkSegment(prop, a, b, curve, dim = 0, tol = 0.002, label = '') {
  const ka = prop.keys[a - 1], kb = prop.keys[b - 1];
  const va = Array.isArray(ka.value) ? ka.value[dim] : ka.value, vb = Array.isArray(kb.value) ? kb.value[dim] : kb.value;
  for (let i = 1; i < 20; i++) {
    const u = i / 20, t = ka.time + u * (kb.time - ka.time);
    const got = prop.valueAt(t, dim), want = va + (vb - va) * curve(u);
    near(got, want, Math.abs(vb - va) * tol + 1e-9, `${label} u=${u}`);
  }
}

// 1. Opacity 0 → 100, Out Back overshoot
{
  const c = [0.34, 1.56, 0.64, 1];
  const op = new Prop('Opacity', PropertyValueType.OneD, [{ time: 0, value: 0 }, { time: 1, value: 100 }], { selected: [1, 2] });
  const { call } = makeEnv([layer([op])]);
  const r = call('es_apply', { curves: [C.bezierPlan(c)], mode: 'both', allKeys: false });
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.count, 2);
  checkSegment(op, 1, 2, u => C.evaluate(c, u), 0, 0.002, 'opacity out-back');

  const read = call('es_read');
  const back = C.fromAE(read.outSpeed, read.outInf, read.inSpeed, read.inInf, read.avg);
  back.forEach((v, i) => near(v, c[i], 2e-3, 'read back ' + i));
}

// 2. Decreasing value + three keys: both segments eased, middle key gets in and out
{
  const c = [0.65, 0, 0.35, 1];
  const rot = new Prop('Rotation', PropertyValueType.OneD, [{ time: 0, value: 90 }, { time: 0.5, value: -30 }, { time: 2, value: 45 }], { selected: [1, 2, 3] });
  const { call } = makeEnv([layer([rot])]);
  assert.ok(call('es_apply', { curves: [C.bezierPlan(c)], mode: 'both' }).ok);
  checkSegment(rot, 1, 2, u => C.evaluate(c, u), 0, 0.002, 'rotation seg1');
  checkSegment(rot, 2, 3, u => C.evaluate(c, u), 0, 0.002, 'rotation seg2');
}

// 3. Scale (2D, non-spatial) with separate X / Y curves
{
  const cx = [0.16, 1, 0.3, 1], cy = [0.7, 0, 0.84, 0];
  const sc = new Prop('Scale', PropertyValueType.TwoD, [{ time: 0, value: [100, 100] }, { time: 0.8, value: [50, 220] }], { selected: [1, 2] });
  const { call } = makeEnv([layer([sc])]);
  assert.ok(call('es_apply', { curves: [C.bezierPlan(cx), C.bezierPlan(cy)], mode: 'both' }).ok);
  checkSegment(sc, 1, 2, u => C.evaluate(cx, u), 0, 0.002, 'scale x');
  checkSegment(sc, 1, 2, u => C.evaluate(cy, u), 1, 0.002, 'scale y');
}

// 4. "Start" mode only touches the first key's outgoing ease
{
  const op = new Prop('Opacity', PropertyValueType.OneD, [{ time: 0, value: 0 }, { time: 1, value: 100 }], { selected: [1, 2] });
  const before = op.keyInTemporalEase(2)[0];
  const { call } = makeEnv([layer([op])]);
  assert.ok(call('es_apply', { curves: [C.bezierPlan([0.9, 0, 1, 1])], mode: 'start' }).ok);
  assert.deepStrictEqual(op.keyInTemporalEase(2)[0], before);
  near(op.keyOutTemporalEase(1)[0].influence, 90, 1e-9, 'start influence');
}

// 5. Spatial Position: speeds are positive and measured along the path
{
  const pos = new Prop('Position', PropertyValueType.TwoD_SPATIAL, [{ time: 0, value: [0, 0] }, { time: 1, value: [300, 400] }], { selected: [1, 2] });
  const { call } = makeEnv([layer([pos])]);
  const r = call('es_apply', { curves: [C.bezierPlan([0.25, 1, 0.5, 1])], mode: 'both' });
  assert.ok(r.ok);
  near(pos.keyOutTemporalEase(1)[0].speed, 4 * 500, 1e-6, 'path speed = slope × distance/sec');
  assert.ok(pos.keyInTemporalEase(2)[0].speed >= 0);
}

// 6. Baking a spring onto a 1D property reproduces the physics
for (const name of ['Wobbly', 'Elastic', 'Molasses', 'Bounce']) {
  const preset = P.PRESETS.find(p => p.name === name), m = P.model(preset), plan = P.bake(m);
  const op = new Prop('X Position', PropertyValueType.OneD, [{ time: 1, value: 200 }, { time: 3, value: 800 }], { selected: [1, 2] });
  const { call } = makeEnv([layer([op])]);
  const r = call('es_apply', { curves: [plan.keys], mode: 'both' });
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(op.numKeys, plan.keys.length, name + ' key count');
  for (let i = 1; i < 200; i++) {
    const u = i / 200;
    near(op.valueAt(1 + 2 * u), 200 + 600 * m.f(u), 600 * 0.012, `${name} baked u=${u}`);
  }
}

// 7. Stagger layers by 3 frames in layer order
{
  const ls = [3, 1, 2].map(i => layer([], { index: i, startTime: 0 }));
  const { call } = makeEnv(ls);
  const r = call('es_stagger', { frames: 3, order: 'index', target: 'layers', curve: null, reverse: false });
  assert.ok(r.ok);
  const byIndex = ls.slice().sort((a, b) => a.index - b.index).map(l => Math.round(l.startTime * 25));
  assert.deepStrictEqual(byIndex, [0, 3, 6]);
}

// 8. Stagger keyframes keeps easing intact
{
  const c = [0.33, 1, 0.68, 1];
  const ops = [0, 1].map(() => new Prop('Opacity', PropertyValueType.OneD, [{ time: 0, value: 0 }, { time: 1, value: 100 }], { selected: [1, 2] }));
  const ls = ops.map((p, i) => layer([p], { index: i + 1 }));
  const { call } = makeEnv(ls);
  assert.ok(call('es_apply', { curves: [C.bezierPlan(c)], mode: 'both' }).ok);
  const st = call('es_stagger', { frames: 5, order: 'selection', target: 'keys', curve: null });
  assert.ok(st.ok, JSON.stringify(st));
  near(ops[1].keyTime(1), 0.2, 1e-9, 'second layer keys moved 5 frames');
  checkSegment(ops[1], 1, 2, u => C.evaluate(c, u), 0, 0.002, 'moved keys keep ease');
}

// 9. Helpful errors
{
  const { call } = makeEnv([]);
  const r = call('es_apply', { curves: [C.bezierPlan([0.3, 0, 0.7, 1])], mode: 'both' });
  assert.strictEqual(r.ok, false);
  assert.ok(/Select/.test(r.error));
}

console.log('host tests passed');
