// Run: node test/physics.test.js
const assert = require('assert');
const P = require('../js/physics.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

function maxPlanError(model, plan) {
  let worst = 0;
  for (let i = 0; i <= 1000; i++) {
    const u = i / 1000, e = Math.abs(P.planEval(plan.keys, u) - model.f(u));
    if (e > worst) worst = e;
  }
  return worst;
}

// Springs start at 0 with the requested velocity and settle on 1
for (const preset of P.PRESETS.filter(p => p.type === 'spring')) {
  const m = P.spring(preset.params);
  near(m.f(0), 0, 1e-9, `${preset.name} start`);
  near(m.f(0.999), 1, 0.002, `${preset.name} settles`);
  assert.ok(m.duration > 0.05 && m.duration < 30, `${preset.name} duration ${m.duration}`);
}

{
  const m = P.spring({ mass: 1, stiffness: 100, damping: 10, velocity: 3 });
  near(m.d(0) / m.duration, 3, 1e-6, 'initial velocity honoured');
}

// Under-damped springs overshoot; over-damped ones do not
{
  const wobbly = P.spring({ mass: 1, stiffness: 180, damping: 8 });
  const molasses = P.spring({ mass: 1, stiffness: 280, damping: 120 });
  let maxW = 0, maxM = 0;
  for (let i = 0; i <= 500; i++) { maxW = Math.max(maxW, wobbly.f(i / 500)); maxM = Math.max(maxM, molasses.f(i / 500)); }
  assert.ok(maxW > 1.2, 'wobbly overshoots');
  assert.ok(maxM <= 1.0005, 'molasses does not overshoot');
}

// Baked keyframes reproduce the physics within tolerance
for (const preset of P.PRESETS) {
  const m = P.model(preset), plan = P.bake(m), err = maxPlanError(m, plan);
  assert.ok(plan.keys.length >= 2 && plan.keys.length <= 24, `${preset.name} key count ${plan.keys.length}`);
  assert.ok(err < 0.03, `${preset.name} bake error ${err.toFixed(4)} with ${plan.keys.length} keys`);
  plan.keys.forEach((k, i) => {
    if (i > 0) assert.ok(k.inInf >= 0.1 && k.inInf <= 100, 'in influence range');
    if (i < plan.keys.length - 1) assert.ok(k.outInf >= 0.1 && k.outInf <= 100, 'out influence range');
  });
}

// Bounce: correct number of impacts, all landing exactly on the target
{
  const m = P.bounce({ bounces: 3, restitution: 0.5 });
  assert.strictEqual(m.contacts.length, 3);
  m.contacts.forEach(c => near(m.f(c), 1, 1e-9, 'impact on target'));
  assert.ok(m.d(m.contacts[0], 'left') > 0 && m.d(m.contacts[0], 'right') < 0, 'velocity flips at impact');
}

console.log('physics tests passed');
