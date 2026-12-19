// BIM und CAD: kleine Helfer für alle Seiten (kein Tracking, keine Cookies)
(function () {
  var d = document, w = window;
  var ruhig = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Beim Scrollen: nur Bemaßungslinien und Strichzeichnungen zeichnen sich, Text steht sofort da
  var ziele = d.querySelectorAll('.blattkopf, .zeich');
  if ('IntersectionObserver' in w) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target, nr = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
        el.style.transitionDelay = Math.min(nr, 6) * 70 + 'ms';
        el.classList.add('da'); io.unobserve(el);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    ziele.forEach(function (el) {
      if (el.classList.contains('zeich')) { io.observe(el); return; }
      if (el.getBoundingClientRect().top > innerHeight * 0.92) { el.classList.add('zeige'); io.observe(el); }
      else el.classList.add('da');
    });
  } else ziele.forEach(function (el) { el.classList.add('da'); });

  // Kopfzeile auf der Startseite
  if (d.body.classList.contains('start')) {
    var f = function () { d.body.classList.toggle('gescrollt', scrollY > innerHeight * 0.6); };
    addEventListener('scroll', f, { passive: true }); f();
    // Koordinaten wie im CAD
    var bu = d.getElementById('buehne'), ko = d.getElementById('koord');
    if (bu && ko) bu.addEventListener('pointermove', function (e) {
      var r = bu.getBoundingClientRect();
      var x = ((e.clientX - r.left) / r.width * 72).toFixed(3), y = ((1 - (e.clientY - r.top) / r.height) * 45).toFixed(3);
      ko.textContent = 'X ' + x.replace('.', ',') + ' · Y ' + y.replace('.', ',') + ' · M 1:200';
    }, { passive: true });
  }

  // Menü schließen nach Klick
  d.querySelectorAll('nav.menue a').forEach(function (a) { a.addEventListener('click', function () { var s = d.getElementById('menue-schalter'); if (s) s.checked = false; }); });

  // Leuchtenplan: Bauteil anwählen, Eigenschaften lesen
  d.querySelectorAll('.fenster[data-leuchten]').forEach(function (fe) {
    var daten = JSON.parse(fe.getAttribute('data-leuchten'));
    var lums = fe.querySelectorAll('.lum'), q = function (id) { return fe.querySelector('#' + id); };
    var linie = q('lp-linie'), rahmen = q('lp-rahmen'), text = q('lp-text');
    var akt = -1, nutzer = false, sichtbar = false;
    function setze(dd, wert) { if (dd.textContent === wert) return; dd.textContent = wert; dd.classList.add('neu'); setTimeout(function () { dd.classList.remove('neu'); }, 500); }
    function waehle(i) {
      if (i === akt) return; akt = i;
      var l = daten[i], x = l[0], y = l[1], links = x > 230;
      lums.forEach(function (g, k) { g.classList.toggle('an', k === i); });
      var lx = links ? x - 9 : x + 9, ex = links ? x - 46 : x + 46, rx = links ? x - 120 : x + 44;
      linie.setAttribute('d', 'M' + lx + ' ' + (y - 9) + ' L' + ex + ' ' + (y - 34));
      rahmen.setAttribute('x', rx); rahmen.setAttribute('y', y - 46);
      text.setAttribute('x', rx + 7); text.setAttribute('y', y - 32); text.textContent = l[2];
      rahmen.setAttribute('fill', l[4] ? '#0f8f80' : '#b3262b');
      linie.setAttribute('stroke', l[4] ? '#5fd3c4' : '#ff8a8d');
      setze(q('lp-nr'), l[2]); setze(q('lp-raum'), l[3]); setze(q('lp-oks'), l[4] || '–'); setze(q('lp-typ'), l[5]); setze(q('lp-p'), l[6]);
      var p = q('lp-pruef');
      p.className = l[4] ? 'ok' : 'nok'; p.textContent = l[4] ? '✓ vollständig' : '✕ OKS fehlt';
    }
    lums.forEach(function (g) {
      var i = +g.getAttribute('data-i');
      g.addEventListener('pointerenter', function () { nutzer = true; waehle(i); });
      g.addEventListener('click', function () { nutzer = true; waehle(i); });
    });
    // Ohne Zutun langsam durchschalten, solange sichtbar
    if (!ruhig && 'IntersectionObserver' in w) {
      new IntersectionObserver(function (es) { sichtbar = es[0].isIntersecting; }).observe(fe);
      var folge = [4, 1, 2, 5, 6, 7, 10, 8, 3], n = 0;
      setInterval(function () { if (sichtbar && !nutzer) { n = (n + 1) % folge.length; waehle(folge[n]); } }, 1900);
      fe.addEventListener('pointerleave', function () { setTimeout(function () { nutzer = false; }, 4000); });
    }
    akt = 4;
  });

  // Leistungsphasen auswählen (TGA-Seite): Anfrage-Betreff füllt sich
  var ph = d.getElementById('phasen');
  if (ph) {
    var knopf = d.getElementById('phasen-knopf'), info = d.getElementById('phasen-text');
    var spanne = function (a) { // [2,3,4,6] -> "2–4, 6"
      var r = [], i = 0;
      while (i < a.length) { var j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; r.push(j > i + 1 ? a[i] + '–' + a[j] : (j > i ? a[i] + ', ' + a[j] : '' + a[i])); i = j + 1; }
      return r.join(', ');
    };
    ph.querySelectorAll('.phase').forEach(function (b) {
      b.addEventListener('click', function () {
        var an = !b.classList.contains('an'); b.classList.toggle('an', an); b.setAttribute('aria-pressed', an);
        var wahl = Array.prototype.map.call(ph.querySelectorAll('.phase.an'), function (x) { return +x.getAttribute('data-lph'); });
        if (!wahl.length) { info.textContent = 'Phasen anklicken, die Sie brauchen'; knopf.href = 'kontakt.html'; knopf.textContent = 'Planung anfragen'; return; }
        var s = spanne(wahl);
        info.textContent = 'Gewählt: LPH ' + s;
        knopf.textContent = 'LPH ' + s + ' anfragen';
        knopf.href = 'mailto:info@bimundcad.de?subject=' + encodeURIComponent('Anfrage TGA-Planung LPH ' + s);
      });
    });
  }
})();

/* BIM-Bauteile: Typ wählen, Zeichnung und Typeigenschaften wechseln */
(function () {
  document.querySelectorAll('.fenster[data-typen]').forEach(function (fe) {
    var typen = JSON.parse(fe.getAttribute('data-typen'));
    var knoepfe = fe.querySelectorAll('.rk-knopf'), bilder = fe.querySelectorAll('.rk-typ');
    function setze(id, t) { var e = document.getElementById(id); if (e && e.textContent !== t) { e.textContent = t; e.classList.add('neu'); setTimeout(function () { e.classList.remove('neu'); }, 900); } }
    knoepfe.forEach(function (k) {
      k.addEventListener('click', function () {
        var i = +k.getAttribute('data-i'), t = typen[i];
        knoepfe.forEach(function (x) { var an = x === k; x.classList.toggle('an', an); x.setAttribute('aria-pressed', an ? 'true' : 'false'); });
        bilder.forEach(function (b) { b.classList.toggle('an', +b.getAttribute('data-i') === i); });
        setze('rk-typ', t[0]); setze('rk-h', t[1] + ' mm'); setze('rk-l', t[2] + ' mm'); setze('rk-t', t[3] + ' mm');
      });
    });
  });
})();

/* Revit-Plugins: Werkzeug anklicken, Beispiel-Protokoll zeigen */
(function () {
  document.querySelectorAll('.fenster[data-werkzeuge]').forEach(function (fe) {
    var wz = JSON.parse(fe.getAttribute('data-werkzeuge'));
    var knoepfe = fe.querySelectorAll('.pl-knopf'), titel = fe.querySelector('#pl-titel'), liste = fe.querySelector('#pl-zeilen'), prot = fe.querySelector('.pl-protokoll');
    knoepfe.forEach(function (k) {
      k.addEventListener('click', function () {
        var w = wz[+k.getAttribute('data-i')];
        knoepfe.forEach(function (x) { var an = x === k; x.classList.toggle('an', an); x.setAttribute('aria-pressed', an ? 'true' : 'false'); });
        titel.textContent = w[0];
        liste.innerHTML = '';
        w.slice(1).forEach(function (z) { var li = document.createElement('li'); li.textContent = z; liste.appendChild(li); });
        prot.classList.remove('laeuft'); void prot.offsetWidth; prot.classList.add('laeuft');
      });
    });
  });
})();

/* BIM-Bauteile: 3D-Brandschutzklappe mit Detailstufen. three.js wird erst geladen, wenn der Abschnitt näher kommt. */
(function () {
  var box = document.querySelector('.lod[data-lod-texte]');
  if (!box) return;
  var texte = JSON.parse(box.getAttribute('data-lod-texte')), stufen = Object.keys(texte).sort();
  var knoepfe = box.querySelectorAll('.lod-knopf'), buehne = document.getElementById('lod-buehne'), lade = document.getElementById('lod-lade');
  var klappe = document.getElementById('lod-klappe'), modell = null, aktuell = '300';
  function $(id) { return document.getElementById(id); }
  function zeige(n) {
    aktuell = n;
    knoepfe.forEach(function (k) { var an = k.getAttribute('data-lod') === n; k.classList.toggle('an', an); k.setAttribute('aria-pressed', an ? 'true' : 'false'); });
    $('lod-nr').textContent = n; $('lod-name').textContent = texte[n][0]; $('lod-beschr').textContent = texte[n][1];
    var liste = [];
    stufen.forEach(function (s) { if (+s <= +n) texte[s][2].forEach(function (m) { liste.push([m, s === n]); }); });
    $('lod-merkmale').innerHTML = liste.map(function (m) { return '<li' + (m[1] ? ' class="neu"' : '') + '>' + m[0] + '</li>'; }).join('');
    $('lod-anzahl').textContent = liste.length;
    klappe.hidden = +n < 300;
    if (modell) modell.setzeLod(+n);
  }
  knoepfe.forEach(function (k) { k.addEventListener('click', function () { zeige(k.getAttribute('data-lod')); }); });
  box.querySelector('.lod-wahl').addEventListener('keydown', function (e) {
    var i = stufen.indexOf(aktuell);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') i = Math.min(stufen.length - 1, i + 1); else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') i = Math.max(0, i - 1); else return;
    e.preventDefault(); zeige(stufen[i]); box.querySelector('.lod-knopf[data-lod="' + stufen[i] + '"]').focus();
  });
  klappe.addEventListener('click', function () {
    var zu = klappe.getAttribute('aria-pressed') !== 'true';
    klappe.setAttribute('aria-pressed', zu ? 'true' : 'false'); klappe.textContent = zu ? 'Klappe öffnen' : 'Klappe auslösen';
    if (modell) modell.klappe(zu);
  });
  zeige('300');
  var geladen = false;
  function laden() {
    if (geladen) return; geladen = true;
    import('./bauteil3d.js?v=2').then(function (m) {
      modell = m.starteBauteil({ container: buehne, beiStufe: function (n, d) { $('lod-dreiecke').textContent = d.toLocaleString('de-DE') + ' Dreiecke'; } });
      if (!modell) { lade.textContent = '3D wird von diesem Browser nicht unterstützt'; return; }
      modell.setzeLod(+aktuell); buehne.classList.add('bereit');
    }).catch(function () { lade.textContent = '3D-Modell konnte nicht geladen werden'; });
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); laden(); } }, { rootMargin: '400px 0px' });
    io.observe(buehne);
  } else laden();
})();

/* Anfragebogen (kontakt.html): stellt aus den Angaben eine E-Mail zusammen. Speichert und sendet nichts. */
(function () {
  var f = document.getElementById('bogen');
  if (!f) return;
  var LISTEN = {
    tga: { name: 'TGA-Planung', umfang: ['Heizung', 'Lüftung', 'Sanitär', 'Entwässerung', 'LPH 1–4', 'LPH 5', 'LPH 6–7', 'LPH 8–9'],
      unterlagen: ['Architektenpläne (PDF)', 'DWG / IFC', 'Raumbuch', 'Baubeschreibung', 'Terminplan'] },
    bim: { name: 'BIM-Datenarbeit', umfang: ['Attribute ein-/auslesen', 'Positionsnummern', 'Ortskennzeichnung', 'Modellprüfung', 'Mengen / Listen'],
      unterlagen: ['IFC-Modell', 'Revit-Modell', 'AIA / BAP', 'Merkmalliste', 'Beispiel-Bauteil'] },
    bauteile: { name: 'BIM-Bauteile', umfang: ['Neue Familien', 'Baureihe / Typenkatalog', 'Parameter nach Merkmalliste', 'Rohr- / Kanalanschlüsse', 'IFC-Export', 'Bestand aufräumen'],
      unterlagen: ['Datenblatt', 'Maßzeichnung', 'STEP / DWG', 'Merkmalliste / AIA', 'Bürostandard', 'Revit-Version'] },
    plugin: { name: 'Revit-Plugin', umfang: ['Nummerieren', 'Excel-Abgleich', 'Räume / OKS', 'Prüfroutine', 'Pläne / Ansichten', 'Eigener Ablauf'],
      unterlagen: ['Bildschirmvideo', 'Beispielmodell', 'Excel-Liste', 'Bürostandard', 'Revit-Version'] },
    entw: { name: 'Entwässerungsgesuch', umfang: ['Paket 1: Einfamilienhaus', 'Paket 2: mit Versickerung', 'Paket 3: Mehrfamilienhaus', 'Gewerbe', 'Überflutungsnachweis', 'Einreichung durch BIM und CAD', 'Express'],
      unterlagen: ['Grundrisse', 'Schnitte', 'Lageplan', 'Bodengutachten', 'Formulare der Kommune'] },
    lueft: { name: 'Lüftungskonzept', umfang: ['Paket 1: Konzept', 'Paket 2: Konzept und Auslegung', 'Paket 3: Mehrfamilienhaus', 'Neubau', 'Sanierung', 'Heizlast dazu', 'Express'],
      unterlagen: ['Grundrisse mit Raumnutzung', 'Schnitt', 'Baujahr / Sanierungsstand', 'Messwert Luftdichtheit', 'Gerätewunsch'] },
    sonst: { name: 'Berechnung / Zeichnung', umfang: ['Heizlast DIN EN 12831', 'Rohrnetz', 'Luftmengen', 'TGA-Zeichnungen nach Vorlage'],
      unterlagen: ['Pläne (PDF)', 'DWG / IFC', 'Vorlagen / Plankopf', 'Bauteilaufbauten'] }
  };
  var vorschau = document.getElementById('bogen-vorschau'), mail = document.getElementById('bogen-mail'), kopie = document.getElementById('bogen-kopie');
  function wert(n) { var e = f.elements[n]; return e ? e.value.trim() : ''; }
  function leistung() { var e = f.querySelector('input[name=leistung]:checked'); return e ? e.value : 'tga'; }
  function haken() {
    var l = LISTEN[leistung()];
    Array.prototype.forEach.call(f.querySelectorAll('.b-haken'), function (box) {
      var feld = box.getAttribute('data-feld');
      box.innerHTML = l[feld].map(function (t) { return '<label><input type="checkbox" value="' + t + '"><span>' + t + '</span></label>'; }).join('');
    });
  }
  function gewaehlt(feld) {
    return Array.prototype.map.call(f.querySelectorAll('.b-haken[data-feld=' + feld + '] input:checked'), function (x) { return x.value; });
  }
  function text() {
    var l = LISTEN[leistung()], z = [];
    z.push('Guten Tag Herr Eisbach,', '', 'ich habe eine Anfrage: ' + l.name + '.', '');
    if (wert('objekt')) z.push('Projekt:     ' + wert('objekt'));
    if (wert('ort')) z.push('Ort:         ' + wert('ort'));
    if (wert('termin')) z.push('Termin:      ' + wert('termin'));
    var u = gewaehlt('umfang'); if (u.length) z.push('Umfang:      ' + u.join(', '));
    var d = gewaehlt('unterlagen'); if (d.length) z.push('Unterlagen:  ' + d.join(', '));
    if (wert('text')) z.push('', wert('text'));
    z.push('', 'Bitte um Preis und Liefertermin.', '', 'Viele Grüße');
    if (wert('name')) z.push(wert('name'));
    if (wert('tel')) z.push('Tel. ' + wert('tel'));
    return z.join('\n');
  }
  function betreff() { var b = 'Anfrage ' + LISTEN[leistung()].name; if (wert('objekt')) b += ': ' + wert('objekt'); if (wert('ort')) b += ', ' + wert('ort'); return b; }
  function neu() {
    var t = text();
    vorschau.textContent = t;
    mail.href = 'mailto:info@bimundcad.de?subject=' + encodeURIComponent(betreff()) + '&body=' + encodeURIComponent(t);
  }
  f.addEventListener('change', function (e) { if (e.target.name === 'leistung') haken(); neu(); });
  f.addEventListener('input', neu);
  f.addEventListener('submit', function (e) { e.preventDefault(); });
  kopie.addEventListener('click', function () {
    var t = 'An: info@bimundcad.de\nBetreff: ' + betreff() + '\n\n' + text();
    var ok = function () { kopie.textContent = 'Kopiert'; setTimeout(function () { kopie.textContent = 'Text kopieren'; }, 1800); };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(ok, function () {}); 
  });
  var q = /[?&]l=(\w+)/.exec(location.search), h = q ? q[1] : '', m = { tga: 'tga', bim: 'bim', bauteile: 'bauteile', plugin: 'plugin', entw: 'entw', lueft: 'lueft', sonst: 'sonst' };
  if (m[h]) { var r = f.querySelector('input[name=leistung][value=' + m[h] + ']'); if (r) r.checked = true; }
  haken(); neu();
})();
