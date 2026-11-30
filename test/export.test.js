// Run: node test/export.test.js
const assert = require('assert');
const X = require('../js/export.js');

const outBack = { name: 'Out Back', type: 'bezier', params: [0.34, 1.56, 0.64, 1], tags: ['ui'] };
const wobbly = { name: 'Wobbly', type: 'spring', params: { mass: 1, stiffness: 180, damping: 8, velocity: 0 } };
const bounce = { name: 'Bounce', type: 'bounce', params: { bounces: 3, restitution: 0.5 } };

assert.strictEqual(
  X.code(outBack, 'css', { durationMs: 300 }),
  '/* Out Back */\n--ease-out-back: cubic-bezier(0.34, 1.56, 0.64, 1);\n\ntransition: transform 300ms var(--ease-out-back);'
);
assert.strictEqual(X.code(outBack, 'swiftui', { durationMs: 300 }), '// Out Back\nlet outBack = Animation.timingCurve(0.34, 1.56, 0.64, 1, duration: 0.3)');
assert.ok(X.code(outBack, 'compose').includes('CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)'));
assert.ok(X.code(outBack, 'android').includes('PathInterpolator(0.34f, 1.56f, 0.64f, 1f)'));
assert.strictEqual(X.code(outBack, 'lottie'), '"o": { "x": [0.34], "y": [1.56] },\n"i": { "x": [0.64], "y": [1] }');

assert.ok(X.code(wobbly, 'swiftui').includes('interpolatingSpring(mass: 1, stiffness: 180, damping: 8, initialVelocity: 0)'));
assert.ok(X.code(wobbly, 'compose').includes('dampingRatio = 0.298f'));
const css = X.code(wobbly, 'css');
assert.ok(/linear\(0, .*, 1\)/.test(css), 'spring CSS uses linear() ending at 1');
assert.ok(X.code(wobbly, 'figma').includes('Stiffness: 180'));
assert.ok(X.code(bounce, 'css').includes('linear(0,'));

const t = X.tokens([outBack, wobbly, bounce]);
assert.deepStrictEqual(t.motion.easing['out-back'], { $type: 'cubicBezier', $value: [0.34, 1.56, 0.64, 1], $description: 'ui' });
assert.strictEqual(t.motion.spring.wobbly.stiffness.$value, 180);
assert.ok(/^\d+ms$/.test(t.motion.spring.wobbly.duration.$value));
assert.strictEqual(t.motion.bounce.bounce.bounces.$value, 3);

console.log('export tests passed');
