// BIM und CAD: kleine Helfer für alle Seiten (kein Tracking, keine Cookies)
(function () {
  var d = document, w = window;
  // Einblenden beim Scrollen
  var ziele = d.querySelectorAll('main section:not(.buehne) .kopfzeile, .karte, .ablauf li, .zahlen > div, .gewerke > div, .phasen-band > div, .grafik, .fenster, .preise, .liste, .portrait, .cta h2, .cta p, .phase');
  if ('IntersectionObserver' in w) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target, geschw = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
        el.style.transitionDelay = Math.min(geschw, 8) * 70 + 'ms';
        el.classList.add('da'); io.unobserve(el);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    ziele.forEach(function (el) { if (el.getBoundingClientRect().top > innerHeight * 0.92) { el.classList.add('zeige'); io.observe(el); } });
  }
  // Kopfzeile auf der Startseite
  if (d.body.classList.contains('start')) {
    var f = function () { d.body.classList.toggle('gescrollt', scrollY > innerHeight * 0.6); };
    addEventListener('scroll', f, { passive: true }); f();
  }
  // Menü schließen nach Klick
  d.querySelectorAll('nav.menue a').forEach(function (a) { a.addEventListener('click', function () { var s = d.getElementById('menue-schalter'); if (s) s.checked = false; }); });
  // Zahlen hochzählen
  var zahlen = d.querySelectorAll('[data-zahl]');
  if (zahlen.length && 'IntersectionObserver' in w) {
    var zo = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return; zo.unobserve(e.target);
        var el = e.target, ziel = +el.dataset.zahl, rest = el.innerHTML.replace(/^\d+/, ''), t0 = performance.now();
        (function s(t) { var k = Math.min(1, (t - t0) / 1200); el.innerHTML = Math.round(ziel * (1 - Math.pow(1 - k, 3))) + rest; if (k < 1) requestAnimationFrame(s); })(t0);
      });
    }, { threshold: .6 });
    zahlen.forEach(function (z) { zo.observe(z); });
  }
})();
