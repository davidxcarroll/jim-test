// Inline script injected into <head>. It runs before any Next.js bundle, so it
// still works when CSS/JS chunks fail to load — the usual failure when an iOS
// home-screen web app resumes a stale page (assets renamed by a newer deploy,
// or the network not ready yet on wake).
//
// It reloads the page when:
//  - a /_next/ stylesheet or script fails to load
//  - a ChunkLoadError surfaces at runtime
//  - after load, globals.css never applied (checked via --jc-css-ok)
//  - the app returns from the background after a long absence
//
// Reloads are capped (MAX_ATTEMPTS per WINDOW_MS) with a growing delay so a
// genuinely offline device doesn't loop.
export const resumeRecoveryScript = `
(function () {
  var KEY = 'jc-recovery';
  var MAX_ATTEMPTS = 3;
  var WINDOW_MS = 60 * 1000;
  var STALE_MS = 30 * 60 * 1000;
  var pending = false;

  function readState() {
    try {
      var s = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (s && Date.now() - s.first < WINDOW_MS) return s;
    } catch (e) {}
    return { first: Date.now(), count: 0 };
  }

  function reload(reason) {
    if (pending) return;
    var s = readState();
    if (s.count >= MAX_ATTEMPTS) return;
    s.count += 1;
    try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    pending = true;
    var delay = [0, 1500, 4000][s.count - 1] || 4000;
    try { console.warn('[recovery] reloading:', reason); } catch (e) {}
    setTimeout(function () { location.reload(); }, delay);
  }

  window.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t === window) return;
    var url = t.href || t.src || '';
    if (url.indexOf('/_next/') !== -1) reload('asset failed: ' + url);
  }, true);

  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    var msg = r ? String(r.name || '') + ' ' + String(r.message || r) : '';
    if (/ChunkLoadError|Loading (CSS )?chunk/i.test(msg)) reload('chunk: ' + msg);
  });

  window.addEventListener('load', function () {
    setTimeout(function () {
      var ok = getComputedStyle(document.documentElement).getPropertyValue('--jc-css-ok');
      if (!ok || !ok.trim()) reload('stylesheet missing');
    }, 300);
  });

  var hiddenAt = 0;
  function markHidden() { hiddenAt = Date.now(); }
  function checkStale(why) {
    if (hiddenAt && Date.now() - hiddenAt > STALE_MS) {
      hiddenAt = 0;
      try { sessionStorage.removeItem(KEY); } catch (e) {}
      reload(why);
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') markHidden();
    else checkStale('resumed after long background');
  });
  window.addEventListener('pagehide', markHidden);
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) checkStale('restored from page cache');
  });
})();
`
