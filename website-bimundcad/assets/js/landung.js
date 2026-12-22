// BIM und CAD: Ankunft auf einer Leistungsseite. Kommt man von der Startseite, steht zuerst das Schlussbild der
// Kamerafahrt da, schrumpft in den Seitenkopf und gibt die Seite frei. Sonst passiert hier nichts.
(function () {
  var d = document, w = window, nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (!d.documentElement.animate || (nav && nav.type !== 'navigate') || w.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try { var von = new URL(d.referrer); if (von.origin !== location.origin || von.pathname.replace(/index\.html$/, '') !== location.pathname.replace(/[^/]*$/, '')) return; } catch (e) { return; }
  var name = location.hash.slice(1) || location.pathname.split('/').pop().replace(/\.html$/, '');
  if (['tga-planung', 'bim-datenarbeit', 'bim-bauteile', 'revit-plugins', 'entwaesserungsgesuche', 'lueftungskonzept'].indexOf(name) < 0) return;
  var box = d.createElement('div'), bild = new Image(), weg = false; box.className = 'landung'; box.setAttribute('aria-hidden', 'true'); bild.alt = ''; bild.decoding = 'sync';
  function raus() { if (!weg) { weg = true; box.remove(); } }
  bild.onerror = raus; bild.src = 'assets/img/halt-' + name + '.webp?v=1'; box.appendChild(bild); d.body.appendChild(box);
  // Bild zeigt 1,8 × 1,5 Einheiten, eine Einheit ist die Bildhöhe der Kamera. Gleiche Formel wie in fahrt.js.
  function masse(b, h) { var a = b / h, k = a < 1.3 ? Math.min(1.5, 1.3 / a) : a > 1.8 ? 1.8 / a : 1; return { width: 1.8 * h / k + 'px', height: 1.5 * h / k + 'px' }; }
  Object.assign(bild.style, masse(innerWidth, innerHeight));
  function ziel() {
    var alle = d.querySelectorAll('.held-raster > div:nth-child(2), .held-raster > div:nth-child(2) .fenster, .held-raster .blick img'), r = null;
    Array.prototype.forEach.call(alle, function (e) { var q = e.getBoundingClientRect(); if (q.width) r = r && r.top <= q.top && r.height < q.height && !e.matches('img') ? r : q; });
    return r;
  }
  function los() {
    if (weg) return;
    if (!bild.complete || !bild.naturalWidth) return raus(); // Bild noch nicht da: Seite einfach zeigen
    var r = ziel(), W = innerWidth, H = innerHeight;
    if (!r || r.top > H - 60) { box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease', fill: 'forwards' }).onfinish = raus; return; }
    var opt = { duration: 620, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' };
    box.animate([{ left: 0, top: 0, width: W + 'px', height: H + 'px' }, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }], opt);
    bild.animate([masse(W, H), masse(r.width, r.height)], opt).onfinish = function () {
      box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).onfinish = raus;
    };
  }
  d.addEventListener('DOMContentLoaded', function () { requestAnimationFrame(function () { requestAnimationFrame(los); }); });
  setTimeout(raus, 4000);
  ['wheel', 'pointerdown', 'touchmove', 'keydown'].forEach(function (n) { addEventListener(n, raus, { passive: true, once: true }); });
  addEventListener('pagehide', raus);
})();
