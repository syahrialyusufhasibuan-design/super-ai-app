/**
 * SuperAI Studio Reason Worker: menjalankan fungsi solve() keluaran model dan membuktikan
 * hasilnya terhadap kasus uji. Tidak punya DOM. Semua perhitungan terjadi di thread terpisah,
 * jadi loop tanpa akhir tidak membekukan tab (induknya mematikan worker tepat waktu).
 */
self.onmessage = function (ev) {
  var data = ev.data || {};
  var id = data.id;
  var logs = [];

  function cap(level, args) {
    var text = args
      .map(function (a) {
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a);
        } catch (e) {
          return String(a);
        }
      })
      .join(' ');
    if (logs.length < 40) logs.push(level + ': ' + String(text).slice(0, 400));
  }

  function fmt(v) {
    if (typeof v === 'string') return v.length > 160 ? v.slice(0, 157) + '...' : v;
    try {
      var s = JSON.stringify(v);
      return s === undefined ? String(v) : s.length > 200 ? s.slice(0, 197) + '...' : s;
    } catch (e) {
      return String(v);
    }
  }

  function eq(a, b, tol) {
    tol = tol || 1e-6;
    if (typeof a === 'number' && typeof b === 'number') {
      if (!isFinite(a) || !isFinite(b)) return a === b;
      return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
    }
    if (typeof a === 'string' || typeof b === 'string') return String(a === null || a === undefined ? '' : a).trim() === String(b === null || b === undefined ? '' : b).trim();
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (!eq(a[i], b[i], tol)) return false;
      return true;
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      var ka = Object.keys(a);
      var kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (var j = 0; j < ka.length; j++) if (!eq(a[ka[j]], b[ka[j]], tol)) return false;
      return true;
    }
    return a === b;
  }

  try {
    var cases = Array.isArray(data.cases) ? data.cases : [];
    if (typeof data.code !== 'string' || !data.code.trim()) {
      self.postMessage({ id: id, ok: false, results: [], logs: logs, error: 'Tidak ada kode untuk dijalankan.' });
      return;
    }

    // console.* milik halaman tidak ada di worker, jadi dibuat tiruan agar log ikut dilaporkan.
    var console = {
      log: function () { cap('log', [].slice.call(arguments)); },
      warn: function () { cap('warn', [].slice.call(arguments)); },
      error: function () { cap('error', [].slice.call(arguments)); },
      info: function () { cap('info', [].slice.call(arguments)); },
    };

    var factory = new Function('console', '"use strict";' + data.code + '\n;return typeof solve === "function" ? solve : null;');
    var solve = factory(console);
    if (!solve) {
      self.postMessage({ id: id, ok: false, results: [], logs: logs, error: 'Kode dimuat tetapi tidak mendefinisikan function solve(input).' });
      return;
    }

    var results = cases.map(function (c) {
      var t0 = Date.now();
      var out;
      try {
        out = solve(c.input);
      } catch (e) {
        return { name: String(c.name || 'Kasus'), pass: false, expect: c.expect === undefined ? undefined : fmt(c.expect), ms: Date.now() - t0, error: String((e && e.message) || e) };
      }
      var hasExpect = c.expect !== undefined && c.expect !== null;
      var pass = hasExpect ? eq(out, c.expect) : true;
      return {
        name: String(c.name || 'Kasus'),
        pass: hasExpect ? pass : true,
        checked: hasExpect,
        expect: hasExpect ? fmt(c.expect) : undefined,
        got: fmt(out),
        ms: Date.now() - t0,
      };
    });

    var failed = results.filter(function (r) { return !r.pass; }).length;
    self.postMessage({ id: id, ok: failed === 0 && results.length > 0, results: results, logs: logs, failed: failed });
  } catch (e) {
    self.postMessage({ id: id, ok: false, results: [], logs: logs, error: String((e && e.message) || e) });
  }
};
