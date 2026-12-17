/* Resolve the saved theme before first paint. External same-origin file so the
   CSP `script-src 'self'` stays intact (no inline script). */
(function () {
  try {
    var pref = localStorage.getItem('pc-power-theme');
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved = pref === 'light' || pref === 'dark' ? pref : dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
  } catch {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
