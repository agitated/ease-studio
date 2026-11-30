// Run: node test/curve.test.js
const assert = require('assert');
const C = require('../js/curve.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// evaluate(): endpoints, linear and symmetry
near(C.evaluate([0, 0, 1, 1], 0.37), 0.37, 1e-6, 'linear');
near(C.evaluate([0.42, 0, 0.58, 1], 0.5), 0.5, 1e-6, 'symmetric midpoint');
assert.strictEqual(C.evaluate([0.3, 0, 0.7, 1], 0), 0);
assert.strictEqual(C.evaluate([0.3, 0, 0.7, 1], 1), 1);

// bezier → AE (speed, influence) → bezier round trip, incl. overshoot presets
for (const p of C.PRESETS) {
  const c = p.params;
  if (c[0] < 0.01 || c[2] > 0.99) continue; // zero-length handles are clamped by design
  const avg = 250; // any non-zero average speed, units/sec
  const plan = C.bezierPlan(c);
  const back = C.fromAE(plan[0].outSlope * avg, plan[0].outInf, plan[1].inSlope * avg, plan[1].inInf, avg);
  for (let i = 0; i < 4; i++) near(back[i], c[i], 2e-3, `${p.name} [${i}]`);
}

// negative change (value decreasing) still round-trips
{
  const c = [0.34, 1.56, 0.64, 1], avg = -80, plan = C.bezierPlan(c);
  const back = C.fromAE(plan[0].outSlope * avg, plan[0].outInf, plan[1].inSlope * avg, plan[1].inInf, avg);
  for (let i = 0; i < 4; i++) near(back[i], c[i], 2e-3, `negative avg [${i}]`);
}

// zero-length handles produce finite values and sane influences
{
  const plan = C.bezierPlan([0, 0, 1, 1]);
  assert.ok(isFinite(plan[0].outSlope) && isFinite(plan[1].inSlope));
  near(plan[0].outSlope, 1, 1e-9, 'linear start slope');
  near(plan[0].outInf, 0.1, 1e-9, 'min influence');
}

// CSS helpers
assert.deepStrictEqual(C.parseCSS('cubic-bezier(0.25, 0.1, 0.25, 1)'), [0.25, 0.1, 0.25, 1]);
assert.deepStrictEqual(C.parseCSS('.2,-0.5,1.4,1'), [0.2, -0.5, 1, 1]);
assert.strictEqual(C.parseCSS('nope'), null);
assert.strictEqual(C.toCSS([0.1234, 0, 0.5, 1]), 'cubic-bezier(0.123, 0, 0.5, 1)');
assert.deepStrictEqual(C.reverse([0.32, 0, 0.67, 0]), [0.33, 1, 0.68, 1]);

console.log('curve tests passed');
