// BIM und CAD: Kopfbild Lüftungskonzept. Luft läuft durch die Wohnung, so schnell wie die gewählte Lüftungsstufe.
// Ohne dieses Skript steht die Zeichnung fertig da (Nennlüftung). Bei „Bewegung reduzieren“ bleibt sie ruhig.
(function () {
  var d = document, w = window;
  var ruhig = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  Array.prototype.forEach.call(d.querySelectorAll('.anim-lueftung'), function (fig) {
    var wahl = fig.querySelectorAll('.anim-wahl'), fl = fig.querySelectorAll('.fl'), ventile = fig.querySelectorAll('.ventil');
    var werte = fig.querySelectorAll('[data-al]'), anzeige = fig.querySelector('[data-anzeige]');
    var nl = 115, akt = 0, nutzer = false, sichtbar = false, ziel = 0, tempo = 0, weg = 0, winkel = 0, zuletzt = 0, laeuft = false;
    wahl.forEach(function (el, i) { if (el.classList.contains('an')) akt = i; });
    fig.classList.add('anim-bereit');
    if (!ruhig) fig.classList.add('anim-js');

    function waehle(i) {
      akt = i;
      var q = +wahl[i].getAttribute('data-q'), f = q / nl;
      wahl.forEach(function (el, k) { el.classList.toggle('an', k === i); el.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
      werte.forEach(function (t) { t.textContent = Math.round(+t.getAttribute('data-al') * f); });
      if (anzeige) anzeige.textContent = wahl[i].querySelector('em').textContent;
      ziel = q * 0.36;   // Teilchen in Zeichnungseinheiten je Sekunde
    }
    wahl.forEach(function (el, i) {
      el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', el.querySelector('em').textContent + ', ' + el.querySelector('strong').textContent);
      var los = function () { nutzer = true; waehle(i); };
      el.addEventListener('click', los);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); los(); } });
    });
    waehle(akt); tempo = ziel;

    function schritt(t) {
      if (!sichtbar || ruhig) { laeuft = false; return; }
      var dt = zuletzt ? Math.min((t - zuletzt) / 1000, 0.1) : 0; zuletzt = t;
      tempo += (ziel - tempo) * Math.min(1, dt * 2.5);   // sanft schneller oder langsamer werden
      weg = (weg + tempo * dt) % 1600; winkel = (winkel + tempo * dt * 6) % 360;
      for (var i = 0; i < fl.length; i++) fl[i].style.strokeDashoffset = -weg;
      for (var k = 0; k < ventile.length; k++) ventile[k].style.transform = 'rotate(' + winkel + 'deg)';
      w.requestAnimationFrame(schritt);
    }
    function start() { if (laeuft || ruhig) return; laeuft = true; zuletzt = 0; w.requestAnimationFrame(schritt); }

    // Langsam durch die Stufen gehen, bis jemand selbst wählt
    if (!ruhig) setInterval(function () { if (sichtbar && !nutzer && !d.hidden) waehle((akt + 1) % wahl.length); }, 3400);

    if ('IntersectionObserver' in w) {
      new IntersectionObserver(function (es) {
        sichtbar = es[0].isIntersecting;
        fig.classList.toggle('laeuft', sichtbar);
        if (sichtbar) { fig.classList.add('gezeichnet'); start(); }
      }, { threshold: 0.15 }).observe(fig);
    } else { sichtbar = true; fig.classList.add('gezeichnet', 'laeuft'); start(); }
  });
})();
