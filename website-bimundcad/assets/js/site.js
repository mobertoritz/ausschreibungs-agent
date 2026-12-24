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

  // Steigleitungen am Seitenrand: laufen senkrecht und wachsen beim Scrollen mit nach unten.
  // Sie liegen nur im freien Rand neben dem Text. Reicht der Platz nicht, werden es zwei statt vier.
  (function () {
    var main = d.querySelector('main'), NS = 'http://www.w3.org/2000/svg';
    if (!main || !d.querySelector('main .blattkopf')) return;
    var svg = d.createElementNS(NS, 'svg'), wege = [], ist = 0, soll = 0, bild = 0, masse = '';
    svg.setAttribute('class', 'steig'); svg.setAttribute('aria-hidden', 'true'); main.appendChild(svg);
    var FARBEN = ['#e5484d', '#3d7bf0', '#1fae7a', '#a8713d'];
    function sichtbare(q) { return Array.prototype.filter.call(main.querySelectorAll(q), function (e) { return e.offsetWidth; }); }
    function baue() {
      var koepfe = sichtbare('.blattkopf'); if (!koepfe.length) return;
      var oben = main.getBoundingClientRect().top, B = main.offsetWidth, H = main.offsetHeight, y = function (e) { return e.getBoundingClientRect().top - oben; };
      var start = y(koepfe[0].closest('section')), innen = koepfe[0].getBoundingClientRect().left;
      var neu = [B, H, start, innen].map(Math.round).join(); if (neu === masse) return; masse = neu;
      var n = innen >= 74 ? 4 : 2, schritt = n > 2 ? 9 : 5, rand = n > 2 ? 34 : Math.max(9, innen / 2 - 2);
      svg.setAttribute('viewBox', '0 0 ' + B + ' ' + H); svg.setAttribute('width', B); svg.setAttribute('height', H);
      svg.textContent = ''; wege = [];
      function leitung(weg, lang, ab, i) {
        var p = d.createElementNS(NS, 'path'); p.setAttribute('d', weg); p.setAttribute('stroke', FARBEN[i]); p.style.strokeDasharray = lang;
        svg.appendChild(p); wege.push({ p: p, lang: lang, ab: ab });
      }
      function stelle(i) { return innen - rand - i * schritt; }
      for (var i = 0; i < n; i++) leitung('M' + stelle(i) + ' ' + start + 'V' + H, H - start, start, i);
      // Abzweige: je Abschnitt geht eine Leitung an die Linie über der Überschrift
      koepfe.forEach(function (k, j) {
        var yz = k.querySelector('.bk-zeile').getBoundingClientRect().bottom - oben - .5, i = j % n;
        leitung('M' + stelle(i) + ' ' + yz + 'H' + innen, innen - stelle(i), yz, i);
      });
      ziel(); if (ruhig) ist = soll; male();
    }
    function ziel() {
      var o = main.getBoundingClientRect().top, blick = innerHeight * .72 - o;
      soll = ruhig || innerHeight - o >= main.offsetHeight - 40 ? main.offsetHeight + 60 : blick;
    }
    function male() {
      wege.forEach(function (w) {
        var g = ist - w.ab;
        w.p.style.strokeDashoffset = Math.max(0, w.lang - Math.max(0, g));
        w.p.style.visibility = g > 0 ? '' : 'hidden';
      });
    }
    function lauf() {
      ist += (soll - ist) * .14;
      if (Math.abs(soll - ist) < .6) { ist = soll; bild = 0; } else bild = requestAnimationFrame(lauf);
      male();
    }
    function los() { ziel(); if (!bild && !ruhig) bild = requestAnimationFrame(lauf); }
    baue(); los();
    addEventListener('scroll', los, { passive: true });
    if ('ResizeObserver' in w) new ResizeObserver(function () { baue(); los(); }).observe(main); else addEventListener('resize', baue);
  })();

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

  // Untermenü „Leistungen“: Mit der Maus öffnet es sich von selbst (CSS), Tippen und Tastatur laufen über den Knopf
  (function () {
    var knopf = d.getElementById('menue-leistungen'); if (!knopf) return;
    function setze(auf) { knopf.setAttribute('aria-expanded', auf ? 'true' : 'false'); }
    knopf.addEventListener('click', function () { setze(knopf.getAttribute('aria-expanded') !== 'true'); });
    d.addEventListener('click', function (e) { if (!knopf.parentNode.contains(e.target)) setze(false); });
    knopf.parentNode.addEventListener('focusout', function (e) { if (e.relatedTarget && !knopf.parentNode.contains(e.relatedTarget)) setze(false); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && knopf.getAttribute('aria-expanded') === 'true') { setze(false); knopf.focus(); } });
    addEventListener('pageshow', function () { setze(false); });
  })();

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

/* Revit-Plugins: nachgebaute Revit-Oberfläche. Bauteil-Generator, Parameter übertragen, Nummerieren. Alles nur im Browser. */
(function () {
  var rv = document.getElementById('rv');
  if (!rv) return;
  var NS = 'http://www.w3.org/2000/svg';
  var teileEl = document.getElementById('rv-teile'), eig = document.getElementById('rv-eig'), status = document.getElementById('rv-status');
  var dlg = document.getElementById('rv-dialog'), dInhalt = document.getElementById('rv-d-inhalt'), dTitel = document.getElementById('rv-d-titel');
  var ART = {
    hk: { name: 'Plattenheizkörper', kurz: 'HK', typen: ['Typ 11', 'Typ 22', 'Typ 33'], b: [400, 3000, 1000], h: [300, 900, 600], ifc: 'IfcSpaceHeater', system: 'Heizung VL/RL',
      plaetze: [[100, 222], [200, 222], [320, 222], [140, 222], [360, 222]] },
    la: { name: 'Deckenauslass', kurz: 'LA', typen: ['Drallauslass', 'Schlitzauslass', 'Lochgitter'], b: [300, 1200, 600], h: [300, 625, 600], ifc: 'IfcAirTerminal', system: 'Zuluft',
      plaetze: [[90, 110], [180, 110], [300, 110], [360, 170], [130, 170], [290, 170]] },
    bsk: { name: 'Brandschutzklappe', kurz: 'BSK', typen: ['EI 90 S, Motor', 'EI 90 S, Schmelzlot', 'EI 30 S, Motor'], b: [200, 1500, 400], h: [100, 800, 200], ifc: 'IfcDamper', system: 'Zuluft',
      plaetze: [[240, 48], [120, 48], [340, 48]] }
  };
  var teile = [
    { id: 1, art: 'hk', typ: 'Typ 22', b: 1000, h: 600, x: 100, y: 222, merk: ['her', 'ifc'], nr: 'HK-02-001', neu: false },
    { id: 2, art: 'la', typ: 'Drallauslass', b: 600, h: 600, x: 300, y: 110, merk: ['ifc'], nr: '', neu: false }
  ];
  var gewaehlt = 1, naechsteId = 3;
  function raum(t) { return t.x < 240 ? ['2.14', 'G1.E02.R214'] : ['2.15', 'G1.E02.R215']; }
  function el(n, a, p) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function zeichne(g, t, s) {
    s = s || 1;
    if (t.art === 'hk') { var w = Math.max(24, t.b / 1000 * 56) * s, hh = 10 * s; el('rect', { x: -w / 2, y: -hh / 2, width: w, height: hh, class: 'rv-k' }, g); for (var i = -w / 2 + 5 * s; i < w / 2 - 2; i += 5 * s) el('path', { d: 'M' + i + ' ' + (-hh / 2 + 2) + 'V' + (hh / 2 - 2), class: 'rv-f' }, g); }
    else if (t.art === 'la') { var q = Math.max(12, t.b / 600 * 22) * s; el('rect', { x: -q / 2, y: -q / 2, width: q, height: q, class: 'rv-k' }, g); el('path', { d: 'M' + (-q / 2) + ' ' + (-q / 2) + 'L' + q / 2 + ' ' + q / 2 + 'M' + q / 2 + ' ' + (-q / 2) + 'L' + (-q / 2) + ' ' + q / 2, class: 'rv-f' }, g); if (t.typ === 'Drallauslass') el('circle', { r: q / 3, class: 'rv-f' }, g); }
    else { var bw = 16 * s, bh = Math.max(10, t.h / 200 * 12) * s; el('rect', { x: -bw / 2, y: -bh / 2, width: bw, height: bh, class: 'rv-k' }, g); el('path', { d: 'M' + (-bw / 2) + ' ' + bh / 2 + 'L' + bw / 2 + ' ' + (-bh / 2), class: 'rv-f' }, g); el('circle', { cx: bw / 2 + 5 * s, cy: 0, r: 3 * s, class: 'rv-f rot' }, g); }
  }
  function plan() {
    teileEl.innerHTML = '';
    teile.forEach(function (t) {
      var g = el('g', { class: 'rv-teil' + (t.id === gewaehlt ? ' an' : '') + (t.neu ? ' neu' : ''), transform: 'translate(' + t.x + ' ' + t.y + ')', tabindex: '0', role: 'button', 'aria-label': ART[t.art].name + ' ' + (t.nr || 'ohne Nummer') }, teileEl);
      el('rect', { x: -22, y: -16, width: 44, height: 32, class: 'rv-treffer' }, g);
      zeichne(g, t);
      if (t.nr) { var tx = el('text', { x: 0, y: t.art === 'hk' ? -11 : 22, class: 'rv-t rv-nr', 'text-anchor': 'middle' }, g); tx.textContent = t.nr; }
      g.addEventListener('click', function () { waehle(t.id); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); waehle(t.id); } });
      t.neu = false;
    });
  }
  function zeile(a, b, neu) { return '<dt>' + a + '</dt><dd' + (neu ? ' class="neu"' : '') + '>' + b + '</dd>'; }
  function eigenschaften(geaendert) {
    var t = teile.filter(function (x) { return x.id === gewaehlt; })[0];
    if (!t) { eig.innerHTML = '<p class="rv-leer">Kein Bauteil gewählt</p>'; return; }
    var a = ART[t.art], r = raum(t), c = geaendert || {}, m = t.merk;
    var h = '<p class="rv-typ"><b>' + a.name + '</b><span>' + t.typ + '</span></p><dl>' +
      zeile('Breite', t.b + ' mm') + zeile('Höhe', t.h + ' mm') + zeile('System', a.system) +
      zeile('Pos.-Nr.', t.nr || '<i>fehlt</i>', c.nr) + zeile('Raum', t.raum ? r[0] : '<i>fehlt</i>', c.raum) + zeile('OKS', t.raum ? r[1] : '<i>fehlt</i>', c.raum) +
      zeile('Hersteller', m.indexOf('her') > -1 ? 'Muster GmbH' : '<i>leer</i>', c.her) + zeile('IFC', m.indexOf('ifc') > -1 ? a.ifc : '<i>leer</i>', c.ifc) +
      zeile('Wartung', m.indexOf('wart') > -1 ? 'jährlich' : '<i>leer</i>', c.wart) + '</dl>';
    var voll = [t.nr, t.raum, m.indexOf('her') > -1, m.indexOf('ifc') > -1, m.indexOf('wart') > -1].filter(Boolean).length;
    h += '<div class="pruef">Merkmalliste <span class="' + (voll === 5 ? 'ok">✓ vollständig' : 'nok">' + voll + ' von 5') + '</span><div class="balken" style="--w:' + voll * 20 + '%"><b></b></div></div>';
    eig.innerHTML = h;
  }
  function waehle(id) { gewaehlt = id; plan(); eigenschaften(); }
  function melde(t) { status.textContent = t; status.classList.remove('blink'); void status.offsetWidth; status.classList.add('blink'); }
  // ---------- Dialoge
  var offenVon = null;
  function oeffne(titel, html, knopf) { offenVon = knopf; dTitel.textContent = titel; dInhalt.innerHTML = html; dlg.hidden = false; var f = dInhalt.querySelector('select,input,button'); if (f) f.focus(); }
  function schliesse() { dlg.hidden = true; if (offenVon) offenVon.focus(); }
  dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.closest('.rv-zu') || e.target.closest('[data-abbr]')) schliesse(); });
  dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') schliesse(); });
  function opts(liste, wahl) { return liste.map(function (o) { var v = Array.isArray(o) ? o[0] : o, n = Array.isArray(o) ? o[1] : o; return '<option value="' + v + '"' + (v === wahl ? ' selected' : '') + '>' + n + '</option>'; }).join(''); }
  function generator(knopf) {
    oeffne('Bauteil-Generator', '<form class="rv-form" id="rv-gen"><div class="rv-spalten"><div>' +
      '<label><span>Kategorie</span><select name="art">' + opts([['hk', 'Plattenheizkörper'], ['la', 'Deckenauslass'], ['bsk', 'Brandschutzklappe']], 'la') + '</select></label>' +
      '<label><span>Typ</span><select name="typ"></select></label>' +
      '<div class="rv-zwei"><label><span>Breite mm</span><input name="b" type="number" step="50"></label><label><span>Höhe mm</span><input name="h" type="number" step="50"></label></div>' +
      '<fieldset><legend>Merkmale mitgeben</legend><label class="rv-haken"><input type="checkbox" name="m" value="her" checked> Hersteller, Artikel-Nr.</label><label class="rv-haken"><input type="checkbox" name="m" value="ifc" checked> IFC-Klasse</label><label class="rv-haken"><input type="checkbox" name="m" value="wart"> Wartungsdaten</label></fieldset>' +
      '</div><div class="rv-vorschau"><svg viewBox="-60 -40 120 80" id="rv-vor"></svg><p class="mono" id="rv-vor-text"></p></div></div>' +
      '<div class="rv-d-fuss"><button type="button" class="rv-btn" data-abbr>Abbrechen</button><button type="submit" class="rv-btn haupt">Erzeugen und einfügen</button></div></form>', knopf);
    var f = document.getElementById('rv-gen');
    function artWechsel() { var a = ART[f.art.value]; f.typ.innerHTML = opts(a.typen, a.typen[1] && f.art.value === 'hk' ? 'Typ 22' : a.typen[0]); f.b.value = a.b[2]; f.h.value = a.h[2]; f.b.min = a.b[0]; f.b.max = a.b[1]; f.h.min = a.h[0]; f.h.max = a.h[1]; vor(); }
    function werte() { var a = ART[f.art.value]; return { art: f.art.value, typ: f.typ.value, b: Math.min(a.b[1], Math.max(a.b[0], +f.b.value || a.b[2])), h: Math.min(a.h[1], Math.max(a.h[0], +f.h.value || a.h[2])), merk: Array.prototype.filter.call(f.m, function (x) { return x.checked; }).map(function (x) { return x.value; }) }; }
    function vor() { var w = werte(), sv = document.getElementById('rv-vor'); sv.innerHTML = ''; var g = el('g', { class: 'rv-teil an' }, sv); zeichne(g, w, 1.6); document.getElementById('rv-vor-text').textContent = ART[w.art].kurz + ' · ' + w.typ + ' · ' + w.b + ' × ' + w.h + ' · ' + (5 + w.merk.length * 3) + ' Parameter'; }
    f.art.addEventListener('change', artWechsel); f.addEventListener('input', vor); f.addEventListener('change', function (e) { if (e.target.name !== 'art') vor(); });
    artWechsel();
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var w = werte(), a = ART[w.art];
      var belegt = teile.map(function (t) { return t.x + ',' + t.y; }), platz = a.plaetze.filter(function (p) { return belegt.indexOf(p[0] + ',' + p[1]) < 0; })[0];
      if (!platz) { document.getElementById('rv-vor-text').textContent = 'Kein freier Platz mehr für diese Kategorie. Erst ein Bauteil entfernen: Seite neu laden.'; return; }
      var t = { id: naechsteId++, art: w.art, typ: w.typ, b: w.b, h: w.h, x: platz[0], y: platz[1], merk: w.merk, nr: '', raum: false, neu: true };
      teile.push(t); schliesse(); gewaehlt = t.id; plan(); eigenschaften({ her: w.merk.indexOf('her') > -1, ifc: w.merk.indexOf('ifc') > -1, wart: w.merk.indexOf('wart') > -1 });
      melde('Familie „' + a.name + ' ' + w.b + '×' + w.h + '“ erzeugt · ' + (5 + w.merk.length * 3) + ' Parameter · in Raum ' + raum(t)[0] + ' eingefügt');
    });
  }
  function parameter(knopf) {
    var t = teile.filter(function (x) { return x.id === gewaehlt; })[0];
    if (!t) { melde('Erst ein Bauteil im Grundriss anklicken.'); return; }
    var gleiche = teile.filter(function (x) { return x.art === t.art; }).length;
    oeffne('Parameter übertragen', '<form class="rv-form" id="rv-par"><p class="rv-hinweis">Quelle: ' + ART[t.art].name + ' ' + (t.nr || '(ohne Nummer)') + '</p>' +
      '<label class="rv-haken"><input type="checkbox" name="raum" checked> Raum und OKS aus dem Raum übernehmen</label>' +
      '<label class="rv-haken"><input type="checkbox" name="her"' + (t.merk.indexOf('her') > -1 ? '' : ' checked') + '> Hersteller und Artikel-Nr. ergänzen</label>' +
      '<label class="rv-haken"><input type="checkbox" name="wart" checked> Wartungsintervall setzen</label>' +
      '<label class="rv-haken"><input type="checkbox" name="alle"' + (gleiche > 1 ? ' checked' : '') + '> Auf alle ' + gleiche + ' Bauteile dieser Kategorie anwenden</label>' +
      '<div class="rv-d-fuss"><button type="button" class="rv-btn" data-abbr>Abbrechen</button><button type="submit" class="rv-btn haupt">Übernehmen</button></div></form>', knopf);
    document.getElementById('rv-par').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target, ziel = f.alle.checked ? teile.filter(function (x) { return x.art === t.art; }) : [t], c = {};
      ziel.forEach(function (x) {
        if (f.raum.checked) { x.raum = true; c.raum = true; }
        if (f.her.checked && x.merk.indexOf('her') < 0) { x.merk.push('her'); c.her = true; }
        if (f.wart.checked && x.merk.indexOf('wart') < 0) { x.merk.push('wart'); c.wart = true; }
      });
      schliesse(); plan(); eigenschaften(c);
      melde('Parameter an ' + ziel.length + ' Bauteil' + (ziel.length > 1 ? 'e' : '') + ' übertragen · Rückgängig mit Strg+Z');
    });
  }
  function nummerieren() {
    var z = {};
    teile.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (t) { z[t.art] = (z[t.art] || 0) + 1; t.nr = ART[t.art].kurz + '-02-' + ('00' + z[t.art]).slice(-3); });
    plan(); eigenschaften({ nr: true }); melde(teile.length + ' Bauteile nummeriert, je Kategorie von oben links · 0 doppelt');
  }
  rv.querySelectorAll('.rv-werkzeug').forEach(function (k) {
    k.addEventListener('click', function () { var d = k.getAttribute('data-dialog'); if (d === 'gen') generator(k); else if (d === 'par') parameter(k); else nummerieren(); });
  });
  teile[0].raum = true;
  plan(); eigenschaften();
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
