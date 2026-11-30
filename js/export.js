/*
 * Ease Studio — developer handoff: turn a preset into code for other platforms,
 * and a whole library into W3C design tokens.
 * preset = { name, type: 'bezier'|'spring'|'bounce', params }
 */
(function (factory) {
  var curve = (typeof window !== 'undefined' && window.EaseCurve) || (typeof require === 'function' ? require('./curve.js') : null);
  var physics = (typeof window !== 'undefined' && window.EasePhysics) || (typeof require === 'function' ? require('./physics.js') : null);
  var api = factory(curve, physics);
  if (typeof window !== 'undefined') window.EaseExport = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(function (EaseCurve, EasePhysics) {
  'use strict';

  var r = function (v, d) { return EaseCurve.round(v, d == null ? 3 : d); };
  var f = function (v) { return r(v) + 'f'; };

  var FORMATS = [
    { id: 'css', label: 'CSS' },
    { id: 'swiftui', label: 'SwiftUI' },
    { id: 'compose', label: 'Jetpack Compose' },
    { id: 'android', label: 'Android (View)' },
    { id: 'figma', label: 'Figma' },
    { id: 'lottie', label: 'Lottie' },
    { id: 'json', label: 'Ease Studio JSON' }
  ];

  function slug(name) {
    return String(name || 'ease').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ease';
  }
  function camel(name) {
    return slug(name).replace(/-([a-z0-9])/g, function (_, c) { return c.toUpperCase(); });
  }

  // CSS linear() samples — exact for physics as far as the eye can tell.
  function linearFn(model, n) {
    n = n || 60;
    var pts = [], i;
    for (i = 0; i <= n; i++) pts.push(r(model.f(i / n), 4));
    return 'linear(' + pts.join(', ') + ')';
  }

  function springDerived(p) {
    var zeta = p.damping / (2 * Math.sqrt(p.stiffness * p.mass));
    var w0 = Math.sqrt(p.stiffness / p.mass);
    return { zeta: zeta, response: 2 * Math.PI / w0, stiffnessPerMass: p.stiffness / p.mass };
  }

  function code(preset, format, opts) {
    opts = opts || {};
    var ms = Math.round(opts.durationMs || 400), s = r(ms / 1000), name = preset.name || 'Ease';
    var model = EasePhysics.model(preset);
    var natural = model.duration ? Math.round(model.duration * 1000) : ms;

    if (format === 'json') return JSON.stringify({ name: name, type: preset.type, params: preset.params }, null, 2);

    if (preset.type === 'bezier') {
      var c = preset.params.map(function (v) { return r(v); });
      switch (format) {
        case 'css':
          return '/* ' + name + ' */\n' +
            '--ease-' + slug(name) + ': cubic-bezier(' + c.join(', ') + ');\n\n' +
            'transition: transform ' + ms + 'ms var(--ease-' + slug(name) + ');';
        case 'swiftui':
          return '// ' + name + '\nlet ' + camel(name) + ' = Animation.timingCurve(' + c.join(', ') + ', duration: ' + s + ')';
        case 'compose':
          return '// ' + name + '\nval ' + camel(name) + ' = CubicBezierEasing(' + c.map(f).join(', ') + ')\n' +
            'val ' + camel(name) + 'Spec = tween<Float>(durationMillis = ' + ms + ', easing = ' + camel(name) + ')';
        case 'android':
          return '// ' + name + '\nval interpolator = PathInterpolator(' + c.map(f).join(', ') + ')\n' +
            'view.animate().setInterpolator(interpolator).setDuration(' + ms + 'L)';
        case 'figma':
          return name + '\nEasing: Custom bezier\n' + c.join(', ') + '\nDuration: ' + ms + 'ms';
        case 'lottie':
          return '"o": { "x": [' + c[0] + '], "y": [' + c[1] + '] },\n"i": { "x": [' + c[2] + '], "y": [' + c[3] + '] }';
      }
    }

    if (preset.type === 'spring') {
      var p = model.params, dv = springDerived(p);
      switch (format) {
        case 'css':
          return '/* ' + name + ' — spring, natural duration ' + natural + 'ms */\n' +
            '--ease-' + slug(name) + ': ' + linearFn(model) + ';\n\n' +
            'transition: transform ' + natural + 'ms var(--ease-' + slug(name) + ');';
        case 'swiftui':
          return '// ' + name + '\nlet ' + camel(name) + ' = Animation.interpolatingSpring(mass: ' + r(p.mass) + ', stiffness: ' + r(p.stiffness) +
            ', damping: ' + r(p.damping) + ', initialVelocity: ' + r(p.velocity) + ')';
        case 'compose':
          return '// ' + name + '\nval ' + camel(name) + 'Spec = spring<Float>(\n    dampingRatio = ' + f(dv.zeta) + ',\n    stiffness = ' + f(dv.stiffnessPerMass) + '\n)';
        case 'android':
          return '// ' + name + '\nval force = SpringForce(1f)\n    .setDampingRatio(' + f(dv.zeta) + ')\n    .setStiffness(' + f(dv.stiffnessPerMass) + ')\n' +
            'SpringAnimation(view, DynamicAnimation.TRANSLATION_X).setSpring(force).setStartVelocity(' + f(p.velocity) + ')';
        case 'figma':
          return name + '\nEasing: Custom spring\nMass: ' + r(p.mass) + '\nStiffness: ' + r(p.stiffness) + '\nDamping: ' + r(p.damping);
        case 'lottie':
          return '// Lottie has no spring easing. Bake it in After Effects (Spring → Apply with "Bake keys")\n// and export with Bodymovin — the baked keyframes carry the motion.';
      }
    }

    // bounce
    switch (format) {
      case 'css':
        return '/* ' + name + ' — bounce */\n--ease-' + slug(name) + ': ' + linearFn(model, 90) + ';\n\n' +
          'transition: transform ' + ms + 'ms var(--ease-' + slug(name) + ');';
      case 'figma':
        return name + '\nFigma has no bounce easing. Use Smart Animate with "Bouncy" spring,\nor chain the baked keyframes as separate frames.';
      case 'lottie':
        return '// Bake the bounce in After Effects (Bounce → Apply) and export with Bodymovin.';
      default:
        return '// ' + name + ' — no native bounce easing on this platform.\n' +
          '// Sampled progress (0→1) you can feed into a keyframe/linear interpolator:\n' +
          '// ' + linearFn(model, 30).replace(/^linear\(|\)$/g, '');
    }
  }

  // W3C Design Tokens (DTCG) — beziers as cubicBezier, springs as grouped numbers.
  function tokens(presets, groupName) {
    var easing = {}, spring = {}, bounce = {};
    (presets || []).forEach(function (p) {
      var key = slug(p.name), desc = (p.tags && p.tags.length) ? p.tags.join(', ') : undefined;
      if (p.type === 'bezier') {
        easing[key] = { $type: 'cubicBezier', $value: p.params.map(function (v) { return r(v); }) };
        if (desc) easing[key].$description = desc;
      } else if (p.type === 'spring') {
        var m = EasePhysics.spring(p.params), q = m.params;
        spring[key] = {
          mass: { $type: 'number', $value: r(q.mass) },
          stiffness: { $type: 'number', $value: r(q.stiffness) },
          damping: { $type: 'number', $value: r(q.damping) },
          velocity: { $type: 'number', $value: r(q.velocity) },
          duration: { $type: 'duration', $value: Math.round(m.duration * 1000) + 'ms' },
          linear: { $type: 'string', $value: linearFn(m) }
        };
        if (desc) spring[key].$description = desc;
      } else {
        var b = EasePhysics.bounce(p.params);
        bounce[key] = {
          bounces: { $type: 'number', $value: b.params.bounces },
          restitution: { $type: 'number', $value: r(b.params.restitution) },
          linear: { $type: 'string', $value: linearFn(b, 90) }
        };
      }
    });
    var out = {}, root = out[groupName || 'motion'] = {};
    if (Object.keys(easing).length) root.easing = easing;
    if (Object.keys(spring).length) root.spring = spring;
    if (Object.keys(bounce).length) root.bounce = bounce;
    return out;
  }

  return { FORMATS: FORMATS, code: code, tokens: tokens, slug: slug };
});
