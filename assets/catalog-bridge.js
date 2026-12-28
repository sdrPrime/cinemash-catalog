// CINEMASH local catalog bridge — loads ./catalog.json relative to index.html.
// Falls back silently to the bundled CC0 Wikidata fallback list when unavailable.
(function () {
  var URL_ = './catalog.json';
  window.BH_SOURCE = { mode: 'local', count: (window.BH_MOVIES || []).length, url: URL_ };
  function accept(data, mode) {
    var list = (data && data.movies) || [];
    var ok = list.filter(function (m) { return m && m.t && m.y && (m.i === 'B' || m.i === 'H'); });
    if (ok.length < 20) return false;
    window.BH_MOVIES = ok;
    window.BH_SOURCE = { mode: mode, count: ok.length, url: URL_, generated: data.generated, source: data.source || 'Wikidata CC0' };
    return true;
  }
  try {
    var cached = localStorage.getItem('bh_catalog_cache_v2');
    if (cached) accept(JSON.parse(cached), 'cache');
  } catch (e) {}
  fetch(URL_).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function (data) {
    if (accept(data, 'catalog')) {
      try { localStorage.setItem('bh_catalog_cache_v2', JSON.stringify(data)); } catch (e) {}
    }
  }).catch(function (e) {
    window.BH_SOURCE.error = String(e && e.message || e);
  }).finally(function () {
    window.dispatchEvent(new CustomEvent('bh:movies-ready', { detail: window.BH_SOURCE }));
  });
})();
