// BIM und CAD: Ankunft auf einer Leistungsseite. Kommt man von der Startseite, steht zuerst das Schlussbild der
// Kamerafahrt da, gleitet an die Stelle der Grafik im Seitenkopf und geht dort in sie über. Sonst passiert hier nichts.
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
  // Ziel ist immer die Grafik, die auf der Unterseite ohnehin steht: Phasenfeld, Fenster, Zeichnung oder Bild.
  function ziel() {
    var alle = d.querySelectorAll('.held-raster > div:nth-child(2) .fenster, .held-raster .blick img, .held-raster > div:nth-child(2) svg, .held-raster .phasen'), i, q;
    for (i = 0; i < alle.length; i++) { q = alle[i].getBoundingClientRect(); if (q.width && q.top < innerHeight - 60 && !(alle[i].matches('svg') && alle[i].closest('.fenster'))) return { el: alle[i], r: q }; }
    return null;
  }
  function los() {
    if (weg) return;
    if (!bild.complete || !bild.naturalWidth) return raus(); // Bild noch nicht da: Seite einfach zeigen
    var z = ziel(), W = innerWidth, H = innerHeight;
    if (!z) { box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease', fill: 'forwards' }).onfinish = raus; return; }
    var links = Math.max(0, z.r.left), rechts = Math.min(W, z.r.right), r = { left: links, top: z.r.top, width: rechts - links, height: z.r.height };
    var gleich = z.el.matches('img'), ZU = 680, NAHT = 780, AB = ZU - 120;
    // 1. Das Modell gleitet an die Stelle der Grafik
    var opt = { duration: ZU, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' };
    box.animate([{ left: 0, top: 0, width: W + 'px', height: H + 'px' }, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }], opt);
    bild.animate([masse(W, H), masse(r.width, r.height)], opt);
    if (gleich) { box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: ZU, fill: 'forwards' }).onfinish = raus; return; }
    // 2. Noch im Gleiten läuft eine Linie darüber, wie am Schieberegler der Startseite: rechts Modell, links schon die Zeichnung
    var naht = d.createElement('i'); naht.className = 'naht'; box.appendChild(naht);
    var n = { duration: NAHT, delay: AB, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'forwards' };
    bild.style.position = 'absolute';
    var huelle = d.createElement('div'); huelle.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:var(--tusche)'; huelle.appendChild(bild); box.insertBefore(huelle, naht);
    box.classList.add('weich');
    huelle.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }], n);
    naht.animate([{ left: '0%', opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .92 }, { left: '100%', opacity: 0 }], n).onfinish = raus;
  }
  d.addEventListener('DOMContentLoaded', function () { requestAnimationFrame(function () { requestAnimationFrame(los); }); });
  setTimeout(raus, 4000);
  ['wheel', 'pointerdown', 'touchmove', 'keydown'].forEach(function (n) { addEventListener(n, raus, { passive: true, once: true }); });
  addEventListener('pagehide', raus);
})();
