/*
 * Ease Studio — panel controller: wires the editor, physics, library and host.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  var settings = Library.loadSettings();
  var ui = settings.ui || {};
  settings.folders = Library.useFolders(settings.folders);
  var migrated = false;
  try { migrated = Library.migrateLegacy(); } catch (e) { console.warn(e); }

  var S = {
    mode: ui.mode || 'bezier',
    curves: ui.curves || [[0.333, 0, 0.667, 1], [0.333, 0, 0.667, 1]],
    perAxis: !!ui.perAxis,
    axis: 0,
    spring: ui.spring || { mass: 1, stiffness: 180, damping: 12, velocity: 0 },
    bounce: ui.bounce || { bounces: 3, restitution: 0.5 },
    springApply: ui.springApply || 'bake',
    playing: ui.playing !== false,
    applyMode: 'both',
    tab: ui.tab === 'team' ? 'shared' : (ui.tab || 'presets'),
    search: '',
    tag: null,
    selectedId: null,
    durationMs: ui.durationMs || 400,
    exportFormat: ui.exportFormat || 'css',
    libs: { mine: null, shared: null },
    sharedErrors: [],
    sharedMissing: false
  };

  // ---- helpers ------------------------------------------------------------------

  function status(msg, kind) {
    var s = $('status');
    s.textContent = msg || '';
    s.className = 'status' + (kind ? ' ' + kind : '');
  }

  function bindSeg(node, cb) {
    node.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-v]');
      if (!b) return;
      setSeg(node, b.dataset.v);
      cb(b.dataset.v);
    });
  }
  function setSeg(node, v) {
    Array.prototype.forEach.call(node.querySelectorAll('button[data-v]'), function (b) { b.classList.toggle('on', b.dataset.v === String(v)); });
  }

  var saveTimer = null;
  function saveUI() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      settings.ui = {
        mode: S.mode, curves: S.curves, perAxis: S.perAxis, spring: S.spring, bounce: S.bounce,
        springApply: S.springApply, playing: S.playing, tab: S.tab, durationMs: S.durationMs, exportFormat: S.exportFormat
      };
      try { Library.saveSettings(settings); } catch (e) { console.warn(e); }
    }, 400);
  }

  function copyText(text) {
    var ta = el('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    if (!ok && navigator.clipboard) navigator.clipboard.writeText(text);
    status('Copied to clipboard', 'ok');
  }

  // ---- current curve ------------------------------------------------------------

  function currentPreset() {
    if (S.mode === 'bezier') return { name: 'Custom ease', type: 'bezier', params: S.curves[S.axis].slice() };
    if (S.mode === 'spring') return { name: 'Custom spring', type: 'spring', params: clone(S.spring) };
    return { name: 'Custom bounce', type: 'bounce', params: clone(S.bounce) };
  }

  var bakeCache = { key: null, value: null };
  function currentModel() { return EasePhysics.model(currentPreset()); }
  function currentBake() {
    var p = currentPreset(), key = JSON.stringify([p.type, p.params]);
    if (bakeCache.key !== key) bakeCache = { key: key, value: EasePhysics.bake(EasePhysics.model(p)) };
    return bakeCache.value;
  }

  function plans() {
    if (S.mode === 'bezier') {
      var cs = S.perAxis ? S.curves : [S.curves[0]];
      return cs.map(EaseCurve.bezierPlan);
    }
    return [currentBake().keys];
  }

  // ---- editor (with on-curve preview ball) -------------------------------------------

  var editor = new GraphEditor($('graph'));
  editor.onChange = function (curves, final) {
    S.curves = curves.map(function (c) { return c.slice(); });
    S.axis = editor.active;
    setSeg($('axisSeg'), S.axis);
    syncFields();
    if (final) { editor.restart(); saveUI(); S.selectedId = null; markSelected(); }
  };
  var previewModel = null;

  function refresh() {
    var isB = S.mode === 'bezier';
    setSeg($('modeSeg'), S.mode);
    $('bezierControls').hidden = !isB;
    $('springControls').hidden = S.mode !== 'spring';
    $('bounceControls').hidden = S.mode !== 'bounce';
    $('applyMode').hidden = !isB;
    $('axisSeg').hidden = !(isB && S.perAxis);
    setSeg($('axisSeg'), S.axis);

    editor.curves = S.curves.map(function (c) { return c.slice(); });
    editor.perAxis = isB && S.perAxis;
    editor.active = S.axis;
    if (isB) { editor.model = null; editor.bakeKeys = null; previewModel = null; editor.duration = 0.8; }
    else {
      previewModel = currentModel();
      editor.model = previewModel;
      editor.duration = previewModel.duration || 1.2;
      editor.bakeKeys = (S.mode === 'bounce' || S.springApply === 'bake') ? currentBake().keys : null;
    }
    editor.draw();

    var label = 'Apply';
    if (S.mode === 'spring') label = S.springApply === 'expr' ? 'Add spring expression' : 'Bake spring';
    if (S.mode === 'bounce') label = 'Bake bounce';
    $('btnApply').textContent = label;
    syncFields();
  }

  function syncFields() {
    var c = S.curves[S.axis];
    if (document.activeElement !== $('cssField')) $('cssField').value = EaseCurve.toCSS(c);
    if (S.mode === 'spring') {
      var m = previewModel || currentModel();
      $('springMeta').textContent = Math.round(m.duration * 1000) + 'ms · ratio ' + m.zeta.toFixed(2) +
        (S.springApply === 'bake' ? ' · ' + currentBake().keys.length + ' keys' : '');
    }
    if (S.mode === 'bounce') $('bounceMeta').textContent = currentBake().keys.length + ' keyframes when baked · timing follows your keys';
    pairSliders();
  }

  // range + number pairs for physics params
  var SLIDERS = [
    ['Stiffness', 'spring', 'stiffness'], ['Damping', 'spring', 'damping'], ['Mass', 'spring', 'mass'], ['Velocity', 'spring', 'velocity'],
    ['Bounces', 'bounce', 'bounces'], ['Restitution', 'bounce', 'restitution']
  ];
  function pairSliders() {
    SLIDERS.forEach(function (d) {
      var v = S[d[1]][d[2]];
      if (document.activeElement !== $('s' + d[0])) $('s' + d[0]).value = v;
      if (document.activeElement !== $('n' + d[0])) $('n' + d[0]).value = v;
      drawFill($('s' + d[0]));
    });
  }

  // ---- value fill (STYLE.md section 5) -----------------------------------------------
  // Ink fill that "warbles" into cyan, magenta and yellow copies as the value grows.

  var SVGNS = 'http://www.w3.org/2000/svg';
  function warblePath(x0, x1, cy, v, phase, dir) {
    var k = Math.max(0, (v - 0.3) / 0.7), amp = 6.8 * Math.pow(k, 1.6);
    var lam = 64 - 16 * k, shift = 3 * k, len = Math.max(x1 - x0, 1), d = '';
    for (var x = x0; x <= x1; x += 1.5) {
      var t = (x - x0) / len, env = Math.pow(t, 1.2);
      d += (d ? ' L ' : 'M ') + (x + dir * shift * env).toFixed(2) + ' ' +
        (cy + amp * env * Math.sin((2 * Math.PI * (x - x0)) / lam + phase)).toFixed(2);
    }
    return d;
  }
  function setupFill(range) {
    var track = el('div', 'track');
    range.parentNode.insertBefore(track, range);
    var svg = document.createElementNS(SVGNS, 'svg');
    var mk = function (tag, cls) { var n = document.createElementNS(SVGNS, tag); n.setAttribute('class', cls); svg.appendChild(n); return n; };
    range._fill = { svg: svg, rail: mk('rect', 'rail'), seps: [mk('path', 'sep sep-1'), mk('path', 'sep sep-2'), mk('path', 'sep sep-3')], ink: mk('rect', 'ink') };
    track.appendChild(svg);
    track.appendChild(range);
  }
  var PHASES = [[0, -1], [2.2, 1], [4.24, 0]], wavePhase = 0;
  function drawFill(range) {
    var f = range._fill;
    if (!f) return;
    var w = range.clientWidth || 280, min = +range.min, max = +range.max;
    var v = Math.max(0, Math.min(1, (+range.value - min) / (max - min))), thumb = 8 + v * (w - 16);
    f.rail.setAttribute('x', 0); f.rail.setAttribute('y', 6); f.rail.setAttribute('width', w); f.rail.setAttribute('height', 4); f.rail.setAttribute('rx', 2);
    f.ink.setAttribute('x', 0); f.ink.setAttribute('y', 6); f.ink.setAttribute('width', thumb); f.ink.setAttribute('height', 4); f.ink.setAttribute('rx', 2);
    var sw = 4 + Math.max(0, v - 0.58) * 3, blur = v < 0.58 ? 0.25 : 0.5;
    f.seps.forEach(function (p, i) {
      p.setAttribute('d', v > 0.3 ? warblePath(2, thumb, 8, v, PHASES[i][0] + wavePhase, PHASES[i][1]) : '');
      p.setAttribute('stroke-width', sw);
      p.style.filter = 'blur(' + blur + 'px)';
    });
  }
  // Let the wave drift while a value is changing, then settle.
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, driftUntil = 0, drifting = false;
  function drift() {
    if (reduceMotion) return;
    driftUntil = performance.now() + 900;
    if (drifting) return;
    drifting = true;
    (function tick() {
      wavePhase += 0.03;
      SLIDERS.forEach(function (d) { drawFill($('s' + d[0])); });
      if (performance.now() < driftUntil) requestAnimationFrame(tick); else drifting = false;
    })();
  }
  SLIDERS.forEach(function (d) { setupFill($('s' + d[0])); });
  SLIDERS.forEach(function (d) {
    ['s', 'n'].forEach(function (pre) {
      $(pre + d[0]).addEventListener('input', function (e) {
        var v = parseFloat(e.target.value);
        if (!isFinite(v)) return;
        S[d[1]][d[2]] = v;
        S.selectedId = null;
        drift();
        refresh();
        markSelected();
        saveUI();
      });
    });
    $('s' + d[0]).addEventListener('change', function () { editor.restart(); });
  });

  // ---- play / pause -------------------------------------------------------------------

  function setPlaying(on) {
    S.playing = on;
    editor.setPlaying(on);
    $('btnPlay').innerHTML = on
      ? '<svg width="12" height="12" viewBox="0 0 10 10"><rect x="2" y="1.5" width="2" height="7" rx=".6" fill="currentColor"/><rect x="6" y="1.5" width="2" height="7" rx=".6" fill="currentColor"/></svg>'
      : '<svg width="12" height="12" viewBox="0 0 10 10"><path d="M2.5 1.6v6.8a.5.5 0 0 0 .76.43l5.4-3.4a.5.5 0 0 0 0-.86l-5.4-3.4A.5.5 0 0 0 2.5 1.6z" fill="currentColor"/></svg>';
    $('btnPlay').title = on ? 'Pause preview' : 'Play preview';
    $('btnPlay').classList.toggle('on', on);
    saveUI();
  }
  $('btnPlay').addEventListener('click', function () { setPlaying(!S.playing); });

  // ---- bezier controls ---------------------------------------------------------------

  function setCurve(c, axis) {
    axis = axis == null ? S.axis : axis;
    S.curves[axis] = [EaseCurve.clamp(c[0], 0, 1), c[1], EaseCurve.clamp(c[2], 0, 1), c[3]];
    refresh();
    editor.restart();
    saveUI();
  }

  $('cssField').addEventListener('change', function (e) {
    var c = EaseCurve.parseCSS(e.target.value);
    if (c) setCurve(c); else status('Could not read that curve — paste cubic-bezier(x1, y1, x2, y2)', 'err');
  });
  $('btnCopyCss').addEventListener('click', function () { copyText(EaseCurve.toCSS(S.curves[S.axis])); });

  function setPerAxis(on) {
    S.perAxis = on;
    if (on) S.curves[1] = S.curves[1] || S.curves[0].slice(); else S.axis = 0;
    refresh();
    saveUI();
  }

  function readKeys() {
    Host.call('es_read').then(function (r) {
      if (!r.ok) return status(r.error, 'err');
      var c = EaseCurve.fromAE(r.outSpeed, r.outInf, r.inSpeed, r.inInf, r.avg);
      if (!c) return status('Those keyframes do not change value.', 'err');
      S.mode = 'bezier';
      setCurve(c);
      status('Read curve from ' + (r.property || 'keyframes'), 'ok');
    });
  }

  $('btnCurveMenu').addEventListener('click', function (e) {
    var b = e.currentTarget.getBoundingClientRect(), items = [
      { label: 'Read curve from selected keys', action: readKeys }
    ];
    if (S.mode === 'bezier') {
      items.push('-',
        { label: 'Reverse (swap in / out)', action: function () { setCurve(EaseCurve.reverse(S.curves[S.axis])); } },
        { label: 'Make symmetric', action: function () { setCurve(EaseCurve.symmetric(S.curves[S.axis])); } },
        { label: 'Reset to Easy Ease', action: function () { setCurve([0.333, 0, 0.667, 1]); } },
        '-',
        { label: (S.perAxis ? '✓ ' : '') + 'Separate X / Y curves', action: function () { setPerAxis(!S.perAxis); } });
    }
    menu(b.right - 190, b.bottom + 4, items);
  });

  bindSeg($('axisSeg'), function (v) { S.axis = +v; refresh(); });
  bindSeg($('modeSeg'), function (v) { S.mode = v; S.selectedId = null; refresh(); markSelected(); editor.restart(); saveUI(); });
  $('applyMode').addEventListener('change', function (e) { S.applyMode = e.target.value; });
  bindSeg($('springApplySeg'), function (v) { S.springApply = v; refresh(); saveUI(); });

  // ---- host actions -------------------------------------------------------------------

  function report(res, verb) {
    if (!res || !res.ok) { status((res && res.error) || 'Something went wrong.', 'err'); return false; }
    var msg = verb + ' ' + res.count + (res.count === 1 ? ' keyframe' : ' keyframes');
    if (res.target === 'layers') msg = 'Staggered ' + res.count + ' layers';
    if (res.mock) msg += ' (browser preview — not connected to After Effects)';
    if (res.warnings && res.warnings.length) status(msg + ' · ' + res.warnings.join(' '), 'warn');
    else status(msg, 'ok');
    return true;
  }

  function pushRecent(p) {
    var key = JSON.stringify([p.type, p.params]);
    settings.recents = [Library.normalize(p)].concat((settings.recents || []).filter(function (r) {
      return JSON.stringify([r.type, r.params]) !== key;
    })).slice(0, 10);
    saveUI();
    if (S.tab === 'recent') renderLibrary();
  }

  function apply(allKeys) {
    var p = selectedPreset() || currentPreset(), call;
    if (S.mode === 'spring' && S.springApply === 'expr') {
      if (allKeys) { status('Expressions apply to selected properties — use Apply instead.', 'warn'); return; }
      call = Host.call('es_springExpr', S.spring);
    } else {
      call = Host.call('es_apply', { curves: plans(), mode: S.mode === 'bezier' ? S.applyMode : 'both', allKeys: !!allKeys });
    }
    status('Working…');
    call.then(function (res) {
      var verb = S.mode === 'spring' && S.springApply === 'expr' ? 'Added spring to' : S.mode === 'bezier' ? 'Eased' : 'Baked';
      if (S.mode === 'spring' && S.springApply === 'expr' && res && res.ok) {
        status('Added spring expression to ' + res.count + ' propert' + (res.count === 1 ? 'y' : 'ies') +
          (res.warnings && res.warnings.length ? ' · ' + res.warnings.join(' ') : ''), res.warnings && res.warnings.length ? 'warn' : 'ok');
        pushRecent(p);
        return;
      }
      if (report(res, verb)) pushRecent(p);
    });
  }

  function selectedPreset() {
    if (!S.selectedId) return null;
    var all = listFor(S.tab);
    for (var i = 0; i < all.length; i++) if (all[i].id === S.selectedId) return all[i];
    return null;
  }

  $('btnApply').addEventListener('click', function () { apply(false); });
  $('btnApplyAll').addEventListener('click', function () { apply(true); });

  $('btnStagger').addEventListener('click', function () {
    var dist = $('stDist').value === 'curve';
    if (dist && S.mode !== 'bezier') { status('"Follow current curve" needs a Bezier curve.', 'warn'); return; }
    Host.call('es_stagger', {
      frames: parseFloat($('stFrames').value) || 0,
      target: $('stTarget').value,
      order: $('stOrder').value,
      seed: Math.floor(Math.random() * 1e9),
      curve: dist ? S.curves[0] : null,
      reverse: $('stReverse').checked
    }).then(function (res) { report(res, 'Moved'); });
  });

  // ---- modal + menu ----------------------------------------------------------------------

  function modal(title, body, buttons) {
    var m = $('modal'), actions = $('modalActions');
    $('modalTitle').textContent = title;
    var b = $('modalBody');
    b.innerHTML = '';
    if (typeof body === 'string') b.appendChild(el('p', null, body)); else b.appendChild(body);
    actions.innerHTML = '';
    function close() { m.hidden = true; document.removeEventListener('keydown', onKey, true); }
    function onKey(e) {
      if (e.key === 'Escape' || e.keyCode === 27) { e.preventDefault(); close(); }
      if ((e.key === 'Enter' || e.keyCode === 13) && e.target.tagName !== 'TEXTAREA') {
        var p = buttons.filter(function (x) { return x.primary; })[0];
        if (p) { e.preventDefault(); if (p.onClick(close) !== false) close(); }
      }
    }
    buttons.forEach(function (btn) {
      var x = el('button', btn.primary ? 'primary' : '', btn.label);
      x.addEventListener('click', function () { if (!btn.onClick || btn.onClick(close) !== false) close(); });
      actions.appendChild(x);
    });
    document.addEventListener('keydown', onKey, true);
    m.hidden = false;
    var first = b.querySelector('input, select, textarea');
    if (first) setTimeout(function () { first.focus(); if (first.select) first.select(); }, 0);
    return close;
  }
  $('modal').addEventListener('mousedown', function (e) { if (e.target === $('modal')) $('modal').hidden = true; });

  function field(label, value, attrs) {
    var l = el('label', null, label), i = el('input');
    i.value = value == null ? '' : value;
    Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); });
    l.appendChild(i);
    return { label: l, input: i };
  }

  function menu(x, y, items) {
    var m = $('menu');
    m.innerHTML = '';
    items.forEach(function (it) {
      if (it === '-') { m.appendChild(el('hr')); return; }
      var b = el('button', it.danger ? 'danger' : '', it.label);
      b.addEventListener('click', function () { m.hidden = true; it.action(); });
      m.appendChild(b);
    });
    m.hidden = false;
    var r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) + 'px';
  }
  document.addEventListener('mousedown', function (e) { if (!$('menu').hidden && !$('menu').contains(e.target)) $('menu').hidden = true; });

  // ---- library -----------------------------------------------------------------------------

  function loadLibs() {
    S.libs.mine = Library.loadLib(Library.personalFile());
    var shared = Library.loadShared();
    S.libs.shared = { presets: shared.presets };
    S.sharedErrors = shared.errors;
    S.sharedMissing = shared.missing;
  }

  // Only your own library ("mine") is editable; shared presets are read-only files.
  function libUpdate(which, fn) {
    try {
      S.libs[which] = Library.updateLib(Library.personalFile(), fn);
    } catch (e) {
      status('Could not save library: ' + e.message, 'err');
    }
    renderLibrary();
  }

  function builtins() { return EaseCurve.PRESETS.concat(EasePhysics.PRESETS); }

  function listFor(tab) {
    if (tab === 'presets') return builtins();
    if (tab === 'recent') return settings.recents || [];
    var lib = S.libs[tab];
    return lib ? lib.presets : [];
  }

  function matches(p) {
    if (S.tag && (p.tags || []).indexOf(S.tag) < 0) return false;
    var q = S.search.trim().toLowerCase();
    if (!q) return true;
    return q.split(/\s+/).every(function (term) {
      if (term.charAt(0) === '#') return (p.tags || []).some(function (t) { return t.toLowerCase().indexOf(term.slice(1)) === 0; });
      return (p.name + ' ' + (p.group || '') + ' ' + p.type + ' ' + (p.tags || []).join(' ')).toLowerCase().indexOf(term) >= 0;
    });
  }

  function renderTags(list) {
    var bar = $('tagBar'), tags = {};
    bar.innerHTML = '';
    list.forEach(function (p) { (p.tags || []).forEach(function (t) { tags[t] = 1; }); });
    Object.keys(tags).sort().forEach(function (t) {
      var b = el('span', 'tag' + (S.tag === t ? ' on' : ''), '#' + t);
      b.addEventListener('click', function () { S.tag = S.tag === t ? null : t; renderLibrary(); });
      bar.appendChild(b);
    });
    if (S.tag && !tags[S.tag]) S.tag = null;
  }

  function loadPreset(p) {
    S.mode = p.type;
    if (p.type === 'bezier') S.curves[S.axis] = p.params.slice();
    else if (p.type === 'spring') S.spring = clone(p.params);
    else S.bounce = clone(p.params);
    S.selectedId = p.id;
    refresh();
    markSelected();
    editor.restart();
    saveUI();
  }

  function markSelected() {
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (c) { c.classList.toggle('sel', c.dataset.id === S.selectedId); });
  }

  function icon(name) {
    var s = document.createElementNS(SVGNS, 'svg'), u = document.createElementNS(SVGNS, 'use');
    s.setAttribute('class', 'ic');
    u.setAttribute('href', '#i-' + name);
    s.appendChild(u);
    return s;
  }

  function emptyState(text, btnLabel, action, ic) {
    var d = el('div', 'empty');
    if (ic) { var c = el('div', 'empty-ic'); c.appendChild(icon(ic)); d.appendChild(c); }
    d.appendChild(el('div', null, text));
    if (btnLabel) {
      var b = el('button', null, btnLabel);
      b.addEventListener('click', action);
      d.appendChild(b);
    }
    return d;
  }

  function renderLibrary() {
    setSeg($('libTabs'), S.tab);
    var grid = $('grid'), full = listFor(S.tab), list = full.filter(matches), editable = S.tab === 'mine';
    renderTags(full);
    grid.innerHTML = '';

    if (!full.length) {
      if (S.tab === 'shared' && Library.usesDisk && !Library.sharedDir()) {
        grid.appendChild(emptyState('Pick a folder to share presets with your team or across your machines. A Dropbox, Google Drive, iCloud or OneDrive folder works well.', 'Choose shared folder', function () { chooseShared(); }, 'folder'));
      } else if (S.tab === 'shared' && S.sharedMissing) {
        grid.appendChild(emptyState('Can\u2019t find the shared folder. It may be offline, renamed or moved.', 'Choose another folder', function () { chooseShared(); }, 'folder'));
      } else {
        var msg = S.tab === 'recent' ? 'Curves you apply show up here.'
          : S.tab === 'shared' ? (Library.usesDisk ? 'No shared presets yet. Save one to Mine, then use Share in its menu.' : 'Shared presets are available inside After Effects.')
          : 'No saved presets yet. Shape a curve and press Save.';
        grid.appendChild(emptyState(msg));
      }
      return;
    }
    if (!list.length) { grid.appendChild(emptyState('Nothing matches “' + S.search + '”.')); return; }

    if (editable) list = list.slice().sort(function (a, b) { return (b.fav ? 1 : 0) - (a.fav ? 1 : 0); });

    var lastGroup = null, cards = [];
    list.forEach(function (p) {
      if (S.tab === 'presets' && p.group !== lastGroup) { grid.appendChild(el('div', 'group', p.group)); lastGroup = p.group; }
      var card = el('div', 'card' + (p.id === S.selectedId ? ' sel' : ''));
      card.dataset.id = p.id;
      card.title = p.name + (p.tags && p.tags.length ? '  #' + p.tags.join(' #') : '') + '\nClick to load · Double-click to apply';
      var cv = el('canvas');
      card.appendChild(cv);
      card.appendChild(el('div', 'name', p.name));
      if (editable) {
        var star = el('span', 'star' + (p.fav ? ' on' : ''), '★');
        card.appendChild(star);
        star.addEventListener('click', function (e) {
          e.stopPropagation();
          libUpdate(S.tab, function (d) { d.presets.forEach(function (q) { if (q.id === p.id) q.fav = !q.fav; }); });
        });
      }
      var more = el('button', 'more');
      more.appendChild(icon('more'));
      more.title = 'More';
      card.appendChild(more);
      more.addEventListener('click', function (e) { e.stopPropagation(); itemMenu(p, e.clientX, e.clientY); });
      card.addEventListener('click', function () { loadPreset(p); });
      card.addEventListener('dblclick', function () { loadPreset(p); apply(false); });
      card.addEventListener('contextmenu', function (e) { e.preventDefault(); itemMenu(p, e.clientX, e.clientY); });

      if (editable && !S.search && !S.tag) {
        card.draggable = true;
        card.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', p.id); });
        card.addEventListener('dragover', function (e) { e.preventDefault(); card.classList.add('dragover'); });
        card.addEventListener('dragleave', function () { card.classList.remove('dragover'); });
        card.addEventListener('drop', function (e) {
          e.preventDefault();
          card.classList.remove('dragover');
          var from = e.dataTransfer.getData('text/plain');
          if (from && from !== p.id) libUpdate(S.tab, function (d) {
            var i = d.presets.findIndex(function (q) { return q.id === from; });
            if (i < 0) return;
            var moved = d.presets.splice(i, 1)[0];
            var j = d.presets.findIndex(function (q) { return q.id === p.id; });
            d.presets.splice(j < 0 ? d.presets.length : j, 0, moved);
          });
        });
      }
      grid.appendChild(card);
      cards.push([cv, p]);
    });
    requestAnimationFrame(function () { cards.forEach(function (c) { drawThumb(c[0], c[1]); }); });
  }

  function itemMenu(p, x, y) {
    var items = [
      { label: 'Apply', action: function () { loadPreset(p); apply(false); } },
      { label: 'Export code…', action: function () { exportModal(p); } }
    ];
    if (S.tab === 'mine') {
      items.push('-',
        { label: 'Rename…', action: function () { renamePreset(p); } },
        { label: 'Edit tags…', action: function () { tagPreset(p); } },
        { label: p.fav ? 'Remove favourite' : 'Add favourite', action: function () { libUpdate('mine', function (d) { d.presets.forEach(function (q) { if (q.id === p.id) q.fav = !q.fav; }); }); } },
        { label: 'Replace with current curve', action: function () {
          var c = currentPreset();
          libUpdate('mine', function (d) { d.presets.forEach(function (q) { if (q.id === p.id) { q.type = c.type; q.params = c.params; } }); });
          status('Updated “' + p.name + '”', 'ok');
        } },
        { label: 'Share…', action: function () { shareModal(p); } },
        '-',
        { label: 'Delete', danger: true, action: function () { deletePreset(p); } });
    } else {
      items.push('-', { label: 'Save copy to Mine', action: function () { copyToMine(p); } });
    }
    menu(x, y, items);
  }

  function copyToMine(p) {
    var copy = Library.normalize(Object.assign({}, p, { id: null, fav: false, readOnly: false, created: Date.now() }));
    libUpdate('mine', function (d) { d.presets.push(copy); });
    status('Copied “' + p.name + '” to Mine', 'ok');
  }

  // ---- folders -------------------------------------------------------------------------

  function saveFolders() {
    settings.folders = { library: Library.libraryDir(), shared: Library.sharedDir() };
    try { Library.saveSettings(settings); } catch (e) { status('Could not save settings: ' + e.message, 'err'); }
  }

  function pickFolder(title) {
    if (!Host.inAE) { status('Choosing folders works inside After Effects.', 'warn'); return null; }
    return Host.openDialog(title, [], true);
  }

  function chooseLibrary(after) {
    var dir = pickFolder('Choose a library folder');
    if (!dir) return;
    try {
      var how = Library.setLibraryDir(dir);
      saveFolders(); loadLibs(); renderLibrary();
      status(how === 'copied' ? 'Library moved. Your presets were copied to the new folder.' : 'Using the presets already in that folder.', 'ok');
      if (after) after();
    } catch (e) { status('Could not use that folder: ' + e.message, 'err'); }
  }

  function useDefaultLibrary(after) {
    try {
      Library.setLibraryDir(Library.defaultLibraryDir);
      saveFolders(); loadLibs(); renderLibrary();
      status('Using the default library folder.', 'ok');
      if (after) after();
    } catch (e) { status('Could not use the default folder: ' + e.message, 'err'); }
  }

  function chooseShared(after) {
    var dir = pickFolder('Choose a shared folder');
    if (!dir) return;
    Library.setSharedDir(dir);
    saveFolders(); loadLibs();
    S.tab = 'shared';
    renderLibrary();
    status('Shared folder set. ' + S.libs.shared.presets.length + ' preset' + (S.libs.shared.presets.length === 1 ? '' : 's') + ' found.', 'ok');
    if (after) after();
  }

  function removeShared(after) {
    Library.setSharedDir(null);
    saveFolders(); loadLibs(); renderLibrary();
    status('Stopped using the shared folder. Its files are untouched.', 'ok');
    if (after) after();
  }

  // Copies a preset from Mine into the shared folder as its own file.
  function shareModal(p) {
    if (!Library.usesDisk) { status('Sharing works inside After Effects.', 'warn'); return; }
    if (!Library.sharedDir()) { chooseShared(function () { shareModal(p); }); return; }
    var wrap = el('div');
    wrap.appendChild(el('p', null, 'Adds a copy to your shared folder. Everyone who uses that folder gets it.'));
    wrap.appendChild(el('div', 'path', Library.sharedDir()));
    modal('Share \u201c' + p.name + '\u201d', wrap, [
      { label: 'Cancel' },
      { label: 'Share', primary: true, onClick: function () {
        try {
          var file = Library.writeSharedPreset(p);
          loadLibs(); renderLibrary();
          status('Shared as ' + file.split(/[\\\/]/).pop(), 'ok');
        } catch (e) { status('Could not share: ' + e.message, 'err'); }
      } }
    ]);
  }

  function renamePreset(p) {
    var f = field('Name', p.name, { maxlength: 60 });
    modal('Rename preset', f.label, [
      { label: 'Cancel' },
      { label: 'Rename', primary: true, onClick: function () {
        var name = f.input.value.trim();
        if (!name) return false;
        libUpdate('mine', function (d) { d.presets.forEach(function (q) { if (q.id === p.id) q.name = name; }); });
      } }
    ]);
  }

  function parseTags(s) {
    return s.split(/[,#]/).map(function (t) { return t.trim().toLowerCase().replace(/\s+/g, '-'); }).filter(Boolean)
      .filter(function (t, i, a) { return a.indexOf(t) === i; });
  }

  function tagPreset(p) {
    var f = field('Tags (comma separated)', (p.tags || []).join(', '), { placeholder: 'ui, entrance, brand' });
    modal('Edit tags', f.label, [
      { label: 'Cancel' },
      { label: 'Save', primary: true, onClick: function () {
        var tags = parseTags(f.input.value);
        libUpdate('mine', function (d) { d.presets.forEach(function (q) { if (q.id === p.id) q.tags = tags; }); });
      } }
    ]);
  }

  function deletePreset(p) {
    modal('Delete “' + p.name + '”?', 'This cannot be undone.', [
      { label: 'Cancel' },
      { label: 'Delete', primary: true, onClick: function () {
        libUpdate('mine', function (d) { d.presets = d.presets.filter(function (q) { return q.id !== p.id; }); });
        if (S.selectedId === p.id) S.selectedId = null;
      } }
    ]);
  }

  $('btnSave').addEventListener('click', function () {
    var cur = currentPreset(), wrap = el('div');
    var name = field('Name', '', { maxlength: 60, placeholder: cur.type === 'bezier' ? 'e.g. Card entrance' : 'e.g. Playful pop' });
    var tags = field('Tags (optional)', '', { placeholder: 'ui, entrance, brand' });
    wrap.appendChild(name.label); wrap.appendChild(tags.label);
    if (S.mode === 'bezier' && S.perAxis) wrap.appendChild(el('p', null, 'Saves the ' + (S.axis ? 'Y' : 'X') + ' curve (the one being edited).'));
    modal('Save to Mine', wrap, [
      { label: 'Cancel' },
      { label: 'Save', primary: true, onClick: function () {
        var n = name.input.value.trim();
        if (!n) { name.input.focus(); return false; }
        var p = Library.normalize({ name: n, type: cur.type, params: cur.params, tags: parseTags(tags.input.value) });
        S.tab = 'mine';
        libUpdate('mine', function (d) { d.presets.push(p); });
        S.selectedId = p.id;
        markSelected();
        status('Saved “' + n + '”', 'ok');
      } }
    ]);
  });

  // ---- export -----------------------------------------------------------------------------

  function download(name, text) {
    var a = el('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function saveFile(defaultName, text, types) {
    if (!Host.inAE) { download(defaultName, text); return; }
    var path = Host.saveDialog('Save', types || ['json'], defaultName);
    if (!path) return;
    try { Library.writeText(path, text); status('Saved ' + path, 'ok'); } catch (e) { status('Could not save: ' + e.message, 'err'); }
  }

  function exportModal(p) {
    if (!p) { var cur = currentPreset(); p = Object.assign(cur, { name: (selectedPreset() || {}).name || cur.name }); }
    var wrap = el('div'), row = el('div', 'row');
    var fmt = el('select', 'grow');
    EaseExport.FORMATS.forEach(function (f) { fmt.appendChild(new Option(f.label, f.id)); });
    fmt.value = S.exportFormat;
    var dur = el('input');
    dur.type = 'number'; dur.value = S.durationMs; dur.style.width = '64px'; dur.title = 'Duration (ms)';
    var durLabel = el('span', 'meta', 'ms');
    row.appendChild(fmt);
    if (p.type !== 'spring') { row.appendChild(dur); row.appendChild(durLabel); }
    var ta = el('textarea');
    ta.readOnly = true;
    wrap.appendChild(row);
    wrap.appendChild(ta);
    function update() {
      S.durationMs = parseInt(dur.value, 10) || 400;
      S.exportFormat = fmt.value;
      ta.value = EaseExport.code(p, fmt.value, { durationMs: S.durationMs });
      saveUI();
    }
    fmt.addEventListener('change', update);
    dur.addEventListener('input', update);
    update();
    modal('Export “' + p.name + '”', wrap, [
      { label: 'Close' },
      { label: 'Copy', primary: true, onClick: function () { copyText(ta.value); } }
    ]);
  }
  $('btnExport').addEventListener('click', function () { exportModal(); });

  // ---- import / library menu ---------------------------------------------------------------

  function importText(text) {
    var items;
    try { items = Library.parseImport(JSON.parse(text)); } catch (e) { status('That file is not valid JSON.', 'err'); return; }
    if (!items.length) { status('No presets found in that file.', 'warn'); return; }
    libUpdate('mine', function (d) {
      var ids = {};
      d.presets.forEach(function (q) { ids[q.id] = 1; });
      items.forEach(function (q) { if (ids[q.id]) q.id = Library.uid(); d.presets.push(q); });
    });
    S.tab = 'mine';
    renderLibrary();
    status('Imported ' + items.length + ' preset' + (items.length === 1 ? '' : 's') + ' into Mine', 'ok');
  }

  function importFile() {
    if (Host.inAE) {
      var path = Host.openDialog('Import presets', ['json']);
      if (path) importText(Library.readText(path));
      return;
    }
    var inp = el('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () { var f = inp.files[0]; if (f) f.text().then(importText); };
    inp.click();
  }

  $('btnLibMenu').addEventListener('click', function (e) {
    var list = listFor(S.tab).filter(matches), label = { presets: 'built-in presets', mine: 'my library', shared: 'shared presets', recent: 'recent curves' }[S.tab];
    var items = [
      { label: 'Import presets…', action: importFile },
      { label: 'Export ' + label + ' (JSON)…', action: function () {
        saveFile('ease-studio-' + S.tab + '.json', JSON.stringify({ version: 1, presets: list }, null, 2));
      } },
      { label: 'Export ' + label + ' as design tokens…', action: function () {
        saveFile('motion.tokens.json', JSON.stringify(EaseExport.tokens(list), null, 2));
      } }
    ];
    if (Library.usesDisk) {
      items.push('-', { label: 'Open library folder', action: function () { Host.reveal(Library.libraryDir()); } });
      if (Library.sharedDir()) items.push({ label: 'Open shared folder', action: function () { Host.reveal(Library.sharedDir()); } });
      items.push({ label: 'Folder settings…', action: openSettings });
    }
    menu(e.clientX - 180, e.clientY + 8, items);
  });

  // ---- theme ------------------------------------------------------------------------------

  function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('es-theme', t); } catch (e) {}
    GraphEditor.refreshTheme();
    editor.draw();
    renderLibrary();
    SLIDERS.forEach(function (d) { drawFill($('s' + d[0])); });
  }
  function themeToggle() {
    var g = el('div', 'theme-toggle');
    g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Theme');
    [['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']].forEach(function (t) {
      var b = el('button', currentTheme() === t[0] ? 'on' : '');
      b.title = t[2]; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(currentTheme() === t[0]));
      b.appendChild(icon(t[1]));
      b.addEventListener('click', function () {
        setTheme(t[0]);
        Array.prototype.forEach.call(g.children, function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      });
      g.appendChild(b);
    });
    return g;
  }

  // ---- settings ---------------------------------------------------------------------------

  function section(title) {
    var s = el('div', 'section');
    s.appendChild(el('h4', null, title));
    return s;
  }
  function btn(label, fn) { var b = el('button', null, label); b.addEventListener('click', fn); return b; }

  function openSettings() {
    var wrap = el('div'), close;
    var reopen = function () { if (close) close(); openSettings(); };

    var lib = section('Library folder');
    lib.appendChild(el('p', null, 'Where your own presets are saved. Pick a synced folder to use them on several machines.'));
    lib.appendChild(el('div', 'path', Library.usesDisk ? Library.personalFile() : 'Browser storage (preview mode)'));
    if (Library.usesDisk) {
      var r1 = el('div', 'row');
      r1.appendChild(btn('Change\u2026', function () { chooseLibrary(reopen); }));
      if (Library.libraryDir() !== Library.defaultLibraryDir) r1.appendChild(btn('Use default', function () { useDefaultLibrary(reopen); }));
      r1.appendChild(btn('Open', function () { Host.reveal(Library.libraryDir()); }));
      lib.appendChild(r1);
    }
    wrap.appendChild(lib);

    var sh = section('Shared folder');
    sh.appendChild(el('p', null, 'Optional. Presets here show in the Shared tab, one file each. Point your team at the same synced folder.'));
    sh.appendChild(el('div', 'path', Library.sharedDir() || 'Not set'));
    if (S.sharedMissing) sh.appendChild(el('p', null, 'Can\u2019t reach this folder right now.'));
    if (S.sharedErrors && S.sharedErrors.length) sh.appendChild(el('p', null, 'Skipped unreadable files: ' + S.sharedErrors.join(', ')));
    if (Library.usesDisk) {
      var r2 = el('div', 'row');
      r2.appendChild(btn(Library.sharedDir() ? 'Change\u2026' : 'Choose\u2026', function () { chooseShared(reopen); }));
      if (Library.sharedDir()) {
        r2.appendChild(btn('Stop using', function () { removeShared(reopen); }));
        r2.appendChild(btn('Open', function () { Host.reveal(Library.sharedDir()); }));
      }
      sh.appendChild(r2);
    }
    wrap.appendChild(sh);

    var look = section('Appearance');
    look.appendChild(themeToggle());
    wrap.appendChild(look);

    var about = section('About');
    about.appendChild(el('p', null, Host.inAE ? 'Connected to After Effects.' : 'Browser preview. Actions are simulated.'));
    wrap.appendChild(about);

    close = modal('Settings', wrap, [{ label: 'Done', primary: true }]);
  }
  $('btnSettings').addEventListener('click', openSettings);

  bindSeg($('libTabs'), function (v) { S.tab = v; S.tag = null; renderLibrary(); saveUI(); });
  $('search').addEventListener('input', function (e) { S.search = e.target.value; renderLibrary(); });

  // ---- boot ------------------------------------------------------------------------------------

  var thumbTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(function () { renderLibrary(); SLIDERS.forEach(function (d) { drawFill($('s' + d[0])); }); }, 150);
  });

  Host.loadHost().then(function () { return Host.call('es_ping'); }).then(function (r) {
    if (!Host.inAE) status('Browser preview mode — open inside After Effects to apply curves.', 'warn');
    else if (!r || !r.ok) status('Could not reach After Effects scripting: ' + ((r && r.error) || 'unknown error'), 'err');
  });

  loadLibs();
  refresh();
  setPlaying(S.playing);
  renderLibrary();
  if (migrated) status('Your presets now live in ' + Library.libraryDir() + '. Change this in Settings.', 'ok');

  // Pick up edits that arrive through a synced folder.
  if (Library.usesDisk) Library.watch(function () { loadLibs(); renderLibrary(); });
})();
