/*
 * Ease Studio — thin bridge to After Effects. Works without CSInterface.js.
 * Outside AE (plain browser) it runs in mock mode so the UI can be developed.
 */
(function () {
  'use strict';
  var cep = window.__adobe_cep__;
  var nodeRequire = (typeof window.cep_node !== 'undefined' && window.cep_node.require) ||
    (typeof window.require === 'function' ? window.require : null);

  function parse(raw) {
    if (raw === 'EvalScript error.' || raw === undefined) return { ok: false, error: 'After Effects script error. Reload the panel.' };
    try { return JSON.parse(raw); } catch (e) { return { ok: false, error: String(raw) }; }
  }

  function systemPath(type) {
    if (!cep) return '';
    var p = decodeURI(cep.getSystemPath(type));
    return navigator.platform.indexOf('Win') === 0 ? p.replace('file:///', '') : p.replace('file://', '');
  }

  var MOCK = {
    es_ping: { ok: true, version: 'mock' },
    es_apply: { ok: true, count: 2, warnings: [], mock: true },
    es_read: { ok: true, property: 'Position', avg: 400, outSpeed: 0, outInf: 75, inSpeed: 0, inInf: 90 },
    es_stagger: { ok: true, count: 4, mock: true },
    es_springExpr: { ok: true, count: 1, warnings: [], mock: true }
  };

  var Host = {
    inAE: !!cep,
    nodeRequire: nodeRequire,

    eval: function (script) {
      return new Promise(function (resolve) {
        if (!cep) return resolve(undefined);
        cep.evalScript(script, resolve);
      });
    },

    call: function (fn, arg) {
      if (!cep) {
        console.log('[mock host]', fn, arg);
        return Promise.resolve(MOCK[fn] || { ok: false, error: 'Not running inside After Effects.' });
      }
      var src = fn + '(' + (arg === undefined ? '' : JSON.stringify(arg)) + ')';
      return Host.eval(src).then(parse);
    },

    // Re-evaluate host.jsx so edits are picked up without restarting AE.
    loadHost: function () {
      if (!cep) return Promise.resolve();
      var file = systemPath('extension') + '/jsx/host.jsx';
      return Host.eval('$.evalFile(' + JSON.stringify(file) + ')');
    },

    extensionPath: function () { return systemPath('extension'); },

    openDialog: function (title, types, folder) {
      if (!window.cep || !window.cep.fs) return null;
      var r = window.cep.fs.showOpenDialogEx(false, !!folder, title, '', folder ? [] : types);
      return r && !r.err && r.data && r.data.length ? r.data[0] : null;
    },

    saveDialog: function (title, types, name) {
      if (!window.cep || !window.cep.fs) return null;
      var r = window.cep.fs.showSaveDialogEx(title, '', types, name);
      return r && !r.err && r.data ? r.data : null;
    },

    reveal: function (dir) {
      if (!nodeRequire) return;
      var cp = nodeRequire('child_process');
      var cmd = navigator.platform.indexOf('Win') === 0 ? 'explorer "' + dir + '"' : 'open "' + dir + '"';
      cp.exec(cmd);
    }
  };

  window.Host = Host;
})();
