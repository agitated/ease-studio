/*
 * Ease Studio — preset libraries and settings on disk.
 *
 * Library folder:  <chosen folder>/presets.json, your editable presets ("Mine").
 *                  Defaults to ~/Documents/Ease Studio. Point it at a synced folder
 *                  (Dropbox, Google Drive, iCloud, OneDrive) to use it on several machines.
 * Shared folder:   optional, <chosen folder>/*.json, one preset per file ("Shared").
 *                  Read-only in the panel; "Share…" adds a new file and never overwrites.
 *                  Point several people at the same synced folder to share presets.
 * Settings:        ~/Library/Application Support/EaseStudio/settings.json (Windows:
 *                  %APPDATA%\EaseStudio). Machine-local: folder choices, UI state, recents.
 * Falls back to localStorage when Node isn't available (browser dev mode).
 */
(function () {
  'use strict';
  var req = window.Host && Host.nodeRequire;
  var fs = req ? req('fs') : null, path = req ? req('path') : null, os = req ? req('os') : null;
  var isWin = navigator.platform.indexOf('Win') === 0;

  var configDir = fs
    ? (isWin ? path.join(os.homedir(), 'AppData', 'Roaming', 'EaseStudio') : path.join(os.homedir(), 'Library', 'Application Support', 'EaseStudio'))
    : 'browser';
  var defaultLibraryDir = fs ? path.join(os.homedir(), 'Documents', 'Ease Studio') : 'browser';
  var join = function (a, b) { return path ? path.join(a, b) : a + '/' + b; };

  var PRESETS_FILE = 'presets.json';
  var folders = { library: defaultLibraryDir, shared: null };

  function ensureDir(dir) {
    if (fs && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  function readText(file) {
    if (!fs) { try { return localStorage.getItem('es:' + file); } catch (e) { return null; } }
    try { return fs.readFileSync(file, 'utf8'); } catch (e) { return null; }
  }

  function writeText(file, text) {
    if (!fs) { try { localStorage.setItem('es:' + file, text); } catch (e) {} return; }
    ensureDir(path.dirname(file));
    var tmp = file + '.tmp-' + process.pid + '-' + Date.now();
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
  }

  function readJSON(file, fallback) {
    var t = readText(file);
    if (!t) return fallback;
    try { return JSON.parse(t); } catch (e) { return fallback; }
  }

  function exists(p) { return !!(fs && p && fs.existsSync(p)); }

  function mtime(file) {
    if (!fs) return 0;
    try { return fs.statSync(file).mtimeMs; } catch (e) { return 0; }
  }

  function isDir(p) {
    if (!fs || !p) return false;
    try { return fs.statSync(p).isDirectory(); } catch (e) { return false; }
  }

  function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function emptyLib() { return { version: 1, presets: [] }; }

  function loadLib(file) {
    var d = readJSON(file, null);
    if (!d || !Array.isArray(d.presets)) return emptyLib();
    d.presets = d.presets.map(normalize).filter(Boolean);
    return d;
  }

  function updateLib(file, fn) {
    var d = loadLib(file);
    fn(d);
    writeText(file, JSON.stringify(d, null, 2));
    return d;
  }

  // ---- import normalisation -------------------------------------------------

  function num(v) { v = +v; return isFinite(v) ? v : null; }
  function or(v, d) { v = num(v); return v === null ? d : v; }

  function normalize(p) {
    if (!p || typeof p !== 'object') return null;
    var type = p.type, params = p.params;
    if (!type) {
      if (Array.isArray(p.bezier)) { type = 'bezier'; params = p.bezier; }
      else if (typeof p.value === 'string' || Array.isArray(p.value)) { type = 'bezier'; params = EaseCurve.parseCSS(String(p.value)); }
      else if (p.stiffness != null) { type = 'spring'; params = p; }
    }
    if (type === 'bezier') {
      params = Array.isArray(params) ? params.map(num) : EaseCurve.parseCSS(params);
      if (!params || params.length < 4 || params.some(function (v) { return v === null; })) return null;
      params = [EaseCurve.clamp(params[0], 0, 1), params[1], EaseCurve.clamp(params[2], 0, 1), params[3]];
    } else if (type === 'spring') {
      params = { mass: or(params.mass, 1) || 1, stiffness: or(params.stiffness, 100) || 100, damping: or(params.damping, 10), velocity: or(params.velocity, 0) };
    } else if (type === 'bounce') {
      params = { bounces: Math.round(or(params.bounces, 3)), restitution: or(params.restitution, 0.5) };
    } else return null;
    return {
      id: p.id || uid(),
      name: String(p.name || 'Untitled').slice(0, 60),
      type: type,
      params: params,
      tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
      fav: !!p.fav,
      created: p.created || Date.now()
    };
  }

  // Accepts our library file, a bare array, or W3C design tokens.
  function parseImport(obj) {
    if (!obj) return [];
    if (Array.isArray(obj)) return obj.map(normalize).filter(Boolean);
    if (Array.isArray(obj.presets)) return obj.presets.map(normalize).filter(Boolean);
    var out = [];
    (function walk(node, name) {
      if (!node || typeof node !== 'object') return;
      if (node.$type === 'cubicBezier' && Array.isArray(node.$value)) {
        var b = normalize({ name: name, type: 'bezier', params: node.$value });
        if (b) out.push(b);
        return;
      }
      if (node.stiffness && node.stiffness.$value != null) {
        var s = normalize({
          name: name, type: 'spring',
          params: { mass: node.mass && node.mass.$value, stiffness: node.stiffness.$value, damping: node.damping && node.damping.$value, velocity: node.velocity && node.velocity.$value }
        });
        if (s) out.push(s);
        return;
      }
      Object.keys(node).forEach(function (k) {
        if (k.charAt(0) !== '$') walk(node[k], k.replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }));
      });
    })(obj, 'Imported');
    return out;
  }

  function slug(name) {
    return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'preset';
  }

  // Lists *.json preset files in a folder (skipping the library file itself).
  function jsonFiles(dir) {
    try {
      return fs.readdirSync(dir).filter(function (f) { return /\.json$/i.test(f) && f !== PRESETS_FILE && f.indexOf('.tmp-') < 0; }).sort();
    } catch (e) { return []; }
  }

  var Library = {
    usesDisk: !!fs,
    configDir: configDir,
    defaultLibraryDir: defaultLibraryDir,
    settingsFile: join(configDir, 'settings.json'),
    legacyFile: join(configDir, PRESETS_FILE),   // where presets lived before 1.1

    loadLib: loadLib,
    updateLib: updateLib,
    readText: readText,
    writeText: writeText,
    mtime: mtime,
    uid: uid,
    normalize: normalize,
    parseImport: parseImport,
    isDir: isDir,

    // ---- folders -------------------------------------------------------------

    libraryDir: function () { return folders.library; },
    sharedDir: function () { return folders.shared; },
    personalFile: function () { return join(folders.library, PRESETS_FILE); },

    // Applies the folders saved in settings. A missing library folder falls back to the default.
    useFolders: function (f) {
      f = f || {};
      folders.library = f.library || defaultLibraryDir;
      folders.shared = f.shared || null;
      return { library: folders.library, shared: folders.shared };
    },

    // Moves presets from the pre-1.1 location into the library folder once.
    migrateLegacy: function () {
      if (!fs || exists(Library.personalFile()) || !exists(Library.legacyFile)) return false;
      writeText(Library.personalFile(), readText(Library.legacyFile));
      return true;
    },

    // Points the library at another folder. If that folder has no presets.json yet,
    // the current presets are copied there so nothing is lost. Returns 'opened' or 'copied'.
    setLibraryDir: function (dir) {
      if (!fs) throw new Error('Needs After Effects');
      var target = join(dir, PRESETS_FILE), result = 'opened';
      if (!exists(target)) {
        var current = loadLib(Library.personalFile());
        writeText(target, JSON.stringify(current, null, 2));
        result = 'copied';
      }
      folders.library = dir;
      return result;
    },

    setSharedDir: function (dir) { folders.shared = dir || null; },

    // Reads every *.json in the shared folder. Bad files are skipped and reported in `errors`.
    loadShared: function () {
      var dir = folders.shared, out = { presets: [], errors: [], missing: false };
      if (!dir || !fs) return out;
      if (!isDir(dir)) { out.missing = true; return out; }
      jsonFiles(dir).forEach(function (f) {
        try {
          var obj = JSON.parse(fs.readFileSync(join(dir, f), 'utf8')), items;
          items = (obj && obj.type && obj.params ? [normalize(obj)] : parseImport(obj)).filter(Boolean);
          items.forEach(function (p, i) {
            p.id = 'shared-' + f.replace(/\.json$/i, '') + (i ? '-' + i : '');
            p.readOnly = true;
            p.file = f;
            out.presets.push(p);
          });
          if (!items.length) out.errors.push(f);
        } catch (e) { out.errors.push(f); }
      });
      out.presets.sort(function (a, b) { return a.name.localeCompare(b.name); });
      return out;
    },

    // Writes <shared>/<slug>.json without overwriting an existing file; returns the path.
    writeSharedPreset: function (p) {
      var dir = folders.shared;
      if (!fs) throw new Error('Needs After Effects');
      if (!dir) throw new Error('Choose a shared folder first');
      ensureDir(dir);
      var s = slug(p.name), file = join(dir, s + '.json'), n = 2;
      while (fs.existsSync(file)) file = join(dir, s + '-' + (n++) + '.json');
      var body = { name: p.name, type: p.type, params: p.params };
      if (p.tags && p.tags.length) body.tags = p.tags;
      fs.writeFileSync(file, JSON.stringify(body, null, 2) + '\n', 'utf8');
      return file;
    },

    // A cheap fingerprint of everything on disk the panel shows. Changes when a synced
    // folder brings in edits from another machine or person.
    signature: function () {
      if (!fs) return '';
      var parts = [mtime(Library.personalFile())];
      if (folders.shared && isDir(folders.shared)) {
        jsonFiles(folders.shared).forEach(function (f) { parts.push(f + ':' + mtime(join(folders.shared, f))); });
      }
      return parts.join('|');
    },

    // ---- settings --------------------------------------------------------------

    loadSettings: function () {
      var s = readJSON(Library.settingsFile, {}) || {};
      return {
        recents: Array.isArray(s.recents) ? s.recents.map(normalize).filter(Boolean) : [],
        ui: s.ui || {},
        folders: s.folders || {}
      };
    },
    saveSettings: function (s) { writeText(Library.settingsFile, JSON.stringify(s, null, 2)); },

    // Polls the fingerprint — fs.watch is unreliable on synced cloud folders.
    watch: function (onChange) {
      var seen = Library.signature();
      return setInterval(function () {
        var now = Library.signature();
        if (now !== seen) { seen = now; onChange(); }
      }, 3000);
    }
  };

  window.Library = Library;
})();
