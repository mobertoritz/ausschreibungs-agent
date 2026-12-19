// BIM und CAD: Kopfbild Entwässerung. Geht die Schritte Regen, Versickern, Schmutzwasser, Rückstau durch.
// Die Bewegung selbst steckt in style.css (Abschnitt „Animierte Kopfbilder“); hier nur Schrittwechsel und Pause.
// Ohne dieses Skript steht der erste Schritt fertig da. Bei „Bewegung reduzieren“ wechselt nichts von selbst.
(function () {
  var d = document, w = window;
  var ruhig = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  Array.prototype.forEach.call(d.querySelectorAll('.anim-entw'), function (fig) {
    var wahl = fig.querySelectorAll('.anim-wahl'), text = fig.querySelector('.anim-text'), anzeige = fig.querySelector('[data-anzeige]');
    var akt = 0, nutzer = false, sichtbar = false;
    fig.classList.add('anim-bereit');

    function waehle(i) {
      akt = i;
      var el = wahl[i];
      fig.setAttribute('data-phase', el.getAttribute('data-phase'));
      wahl.forEach(function (x, k) { x.classList.toggle('an', k === i); x.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
      if (text) text.innerHTML = el.getAttribute('data-text');
      if (anzeige) anzeige.textContent = el.querySelector('em').textContent;
    }
    wahl.forEach(function (el, i) {
      el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', 'Schritt ' + (i + 1) + ': ' + el.querySelector('em').textContent);
      var los = function () { nutzer = true; waehle(i); };
      el.addEventListener('click', los);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); los(); } });
    });
    waehle(0);

    if (!ruhig) setInterval(function () { if (sichtbar && !nutzer && !d.hidden) waehle((akt + 1) % wahl.length); }, 4600);

    if ('IntersectionObserver' in w) {
      new IntersectionObserver(function (es) {
        sichtbar = es[0].isIntersecting;
        fig.classList.toggle('laeuft', sichtbar);
        if (sichtbar) fig.classList.add('gezeichnet');
      }, { threshold: 0.15 }).observe(fig);
    } else { sichtbar = true; fig.classList.add('gezeichnet', 'laeuft'); }
  });
})();
