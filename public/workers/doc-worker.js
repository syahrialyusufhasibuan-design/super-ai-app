/**
 * SuperAI Studio Doc Worker — isolasi CPU (lint HTML / validasi deck JSON)
 * Tidak punya DOM. Hanya postMessage.
 */
self.onmessage = function (ev) {
  var data = ev.data || {};
  var id = data.id;
  var type = data.type;
  try {
    if (type === 'lint-html') {
      var html = String(data.html || '');
      var problems = [];
      if (!/viewport/i.test(html)) problems.push('missing viewport meta');
      if (!/<\/html>/i.test(html)) problems.push('unclosed </html>');
      if (!/<!doctype/i.test(html)) problems.push('missing doctype');
      if (html.length > 400000) problems.push('html too large');
      self.postMessage({ id: id, ok: true, problems: problems });
      return;
    }
    if (type === 'validate-deck') {
      var deck = data.deck || {};
      var issues = [];
      if (!deck.title) issues.push('title kosong');
      if (!Array.isArray(deck.slides) || !deck.slides.length) issues.push('slides kosong');
      else {
        deck.slides.forEach(function (s, i) {
          if (!s || !s.title) issues.push('slide ' + (i + 1) + ' tanpa title');
        });
      }
      self.postMessage({ id: id, ok: issues.length === 0, issues: issues });
      return;
    }
    self.postMessage({ id: id, ok: false, error: 'unknown type' });
  } catch (e) {
    self.postMessage({ id: id, ok: false, error: String(e && e.message ? e.message : e) });
  }
};
