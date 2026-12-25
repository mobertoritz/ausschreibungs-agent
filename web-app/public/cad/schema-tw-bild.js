// =====================================================================
//  TGA-CAD – Strangschema Trinkwasser: Zeichnung
//  Gleiches Blatt wie beim Abwasser (Zeichenteile in mm, siehe schema-bild.js): Schnitt durchs Haus, Gegenstände auf dem Fußboden.
//  Die Verteilung liegt unter der Decke, je Medium auf eigener Höhe (oben Zirkulation, darunter warm, dann kalt), und fällt zu den Entnahmestellen ab.
//  Jeder Ast des Netzes bekommt eine „Lage“: eine waagerechte Linie auf einer Höhe. Zweigt er ab, liegt der Abzweig eine Lage tiefer.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { textBreite, einbauBreite, halbeBreite, einbauZeichnen, symbolTeile, symbolHoehe, kuerzel, kuerzen, geschosseTeile, tabelleTeile, legendeTeile, legendeEintraege, schieben, zeichenDa } from "./schema-zeichen.js";
import { MEDIEN_TW, MEDIUM_NAME, mitScheibe, istErwaermer, direkte } from "./schema-tw-modell.js";

// fall = Platz für „DN 12“ an der Leitung zum Gegenstand · lage, lageTeile = Abstand der waagerechten Leitungen, mit Einbauteilen darauf mehr · paar = kalt und warm am Gegenstand · strang = Abstand der Steigleitungen
const M = { links: 36, rand: 6, dach: 27, decke: 2.4, sohle: 3.4, lage: 5.5, lageTeile: 7, fall: 11, paar: 1.7, strang: 5.6, neben: 9, luecke: 5, platz: 8 };
const DICKE = { strang: 0.8, verteilung: 0.6, stich: 0.5 };
const zahl = (v, n = 1) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });
// Wo die Leitungen am Gegenstand ankommen, gemessen von seiner Mitte
const versatz = (g, m) => (g.art === "hausanschluss" ? 0 : g.art === "speicher" ? { twk: -3.6, twz: 0, tww: 3.6 }[m] : m === "twk" ? (istErwaermer(g.art) ? -M.paar : M.paar) : istErwaermer(g.art) ? M.paar : -M.paar);

// ergebnis = Rückgabe von twRechnen(). Liefert { teile, breite, hoehe, stellen, … }
export function twZeichnen(s, ergebnis = { strecken: {} }, opt = {}) {
  const R = ergebnis.strecken, aus = [], G = [...s.geschosse].sort((a, b) => a.z - b.z), nr = new Map(G.map((g, i) => [g.id, i]));
  const kn = new Map(s.knoten.map((k) => [k.id, k])), ab = new Map(s.knoten.map((k) => [k.id, []])), ein = new Map();
  for (const e of s.strecken) { ab.get(e.von).push(e); ein.set(e.nach, e); }
  const senk = (e) => kn.get(e.von).geschoss !== kn.get(e.nach).geschoss, liegend = (k) => ab.get(k.id).filter((e) => !senk(e));
  const muendet = new Map(s.verbindungen.map((v) => [v.zirk, v.warm])), geg = new Map(s.gegenstaende.map((g) => [g.id, g]));

  // --- Spalten: wie viel Platz braucht was? ---
  // Einbauteile auf waagerechten Leitungen brauchen Platz vor dem ersten Gegenstand oder Strang dahinter
  const luft = new Map(), stich = (e) => { const k = kn.get(e.nach); return !!k.g && !senk(e) && !ab.get(k.id).length && k.m !== "twz"; };
  const folge = [...s.gegenstaende.filter((g) => !g.an && !g.nach).map((g) => g.id), ...s.straenge.flatMap((b) => [b.id, ...s.gegenstaende.filter((g) => g.an === b.id || g.nach === b.id).map((g) => g.id)])], platzIn = (i) => (i ? folge.indexOf(i) : Infinity);
  const erstes = (k) => [k.g || k.s, ...liegend(k).map((e) => erstes(kn.get(e.nach)))].reduce((a, b) => (platzIn(b) < platzIn(a) ? b : a), null);
  for (const e of s.strecken) if (!senk(e) && !stich(e) && einbauBreite(e)) {
    const q = kn.get(e.von), wo = e.m === "twz" && q.q ? "z" : erstes(kn.get(e.nach)); if (wo) luft.set(wo, Math.max(luft.get(wo) || 0, einbauBreite(e) + 5));
  }
  const platzVon = (g) => ({ l: Math.max(M.platz, M.paar + 1.9 + textBreite(kuerzel(g), 2.4, true) + 0.8), r: Math.max(M.platz, g.name ? Math.min(17, M.paar + 2.4 + textBreite(g.name, 1.7)) : 0) });
  const xg = new Map(), xs = new Map(), stellen = [], medienVon = (b) => MEDIEN_TW.filter((m) => b.namen[m]);
  const reihe = (liste, x, dir, ort) => { for (const g of liste) { const p = platzVon(g); x += dir * ((luft.get(g.id) || 0) + (dir > 0 ? p.l : p.r)); xg.set(g.id, x); stellen.push({ g: g.id, x, geschoss: g.geschoss, dir, ...ort }); x += dir * (dir > 0 ? p.r : p.l); } return x; };
  let x = 0;
  { let weit = 0; for (const g of G) weit = Math.max(weit, reihe(direkte(s, g.id), 0, 1, { strang: null })); x = weit + (weit ? 2 : 0); }
  const zLuft = luft.get("z") || 0;
  s.straenge.forEach((b, i) => {
    const med = medienVon(b), halb = ((med.length - 1) * M.strang) / 2, von = (seite, g) => s.gegenstaende.filter((q) => q.an === b.id && q.geschoss === g.id && q.seite === seite);
    const probe = (seite, dir) => { const alt = stellen.length, w = Math.max(...G.map((g) => { let e = reihe(von(seite, g), 0, 1, {}); if (seite === "r") e = reihe(direkte(s, g.id, b.id), e, 1, {}); return e; })); stellen.length = alt; return w; };
    const wl = probe("l"), wr = probe("r"), kopf = textBreite(b.name, 2.4, true) / 2 + 1;
    x += (luft.get(b.id) || 0) + (i ? 0 : zLuft); const X = x + Math.max(kopf, halb + (wl ? M.neben - 3 + wl : 4)); xs.set(b.id, { X, halb, med });
    let rechts = X + Math.max(kopf, halb + 4);
    for (const g of G) {
      reihe(von("l", g), X - halb - M.neben + 3, -1, { strang: b.id, seite: "l" });
      const e = reihe(von("r", g), X + halb + M.neben - 3, 1, { strang: b.id, seite: "r" }), d = direkte(s, g.id, b.id);
      rechts = Math.max(rechts, reihe(d, d.length ? e + (von("r", g).length ? 2 : 0) : e, 1, { strang: null, nach: b.id }));
    }
    stellen.push({ strangAchse: b.id, x: X }); x = rechts + M.luecke;
  });
  const xStrang = (b, m) => { const q = xs.get(b); return q.X - q.halb + q.med.indexOf(m) * M.strang; };

  // --- Lagen: Weg jedes Astes, Höhen folgen danach ---
  const lagen = [], liegt = [], faellt = [], punkte = new Map(), xk = new Map(), anLage = new Map();
  const neueLage = (k) => { const l = { geschoss: k.geschoss, m: k.m, a: Infinity, b: -Infinity }; lagen.push(l); return l; };
  const dazu = (l, ...v) => { for (const w of v) { l.a = Math.min(l.a, w); l.b = Math.max(l.b, w); } };
  const xZiel = (k) => (k.g ? xg.get(k.g) + versatz(geg.get(k.g), k.m) : k.s ? xStrang(k.s, k.m) : muendet.has(k.id) ? xk.get(muendet.get(k.id)) ?? null : null);
  const ziele = (k) => { const l = [], x = xZiel(k); if (x != null) l.push(x); for (const e of liegend(k)) l.push(...ziele(kn.get(e.nach))); return l; };
  const anStrang = (k, l) => { const i = k.id; if (!punkte.has(i)) punkte.set(i, []); punkte.get(i).push(l); };
  const abzweige = []; // Punkte im Netz
  function weiter(k, x, l, dir) {
    const kinder = liegend(k).map((e) => { const n = kn.get(e.nach), z = ziele(n); return { e, n, z, fern: z.length ? Math.max(...z.map((v) => v * dir)) : -Infinity }; });
    if (!kinder.length) return;
    const haupt = l && kinder.filter((c) => c.fern > x * dir + 0.01).sort((a, b) => b.fern - a.fern)[0];
    if (haupt) ast(haupt, x, l, dir);
    for (const c of kinder) {
      if (c === haupt) continue;
      if (l && (c.n.g || (c.n.s && !einbauBreite(c.e))) && Math.abs(xZiel(c.n) - x) < 0.01) { ast(c, x, l, dir); continue; } // fällt genau hier ab
      const m = c.z.length ? c.z.reduce((a, b) => a + b, 0) / c.z.length : x + 1, neu = neueLage(k), d = m < x ? -1 : 1;
      if (l) { faellt.push({ e: c.e, x, von: l, bis: neu }); abzweige.push({ x, l, m: k.m }); } else if (k.s) anStrang(k, neu); else anLage.set(c.e.id, neu);
      dazu(neu, x); ast(c, x, neu, d);
    }
  }
  function ast({ e, n, z }, x, l, dir) {
    let X = xZiel(n);
    if (X == null) { // Abzweig: genau über dem ersten Gegenstand oder Strang, wenn der hier abgeht, sonst kurz davor
      const direkt = liegend(n).map((q) => kn.get(q.nach)).filter((q) => (q.g ? !liegend(q).length : q.s && !einbauBreite(ein.get(q.id)))).map(xZiel).filter((v) => (v - x) * dir > 0.01);
      const teile = einbauBreite(e), knapp = x + dir * (teile ? teile + 4 : 3), vorn = z.map((v) => v * dir).filter((v) => v > x * dir + 0.01), erst = (vorn.length ? Math.min(...vorn) : -Infinity) * dir;
      X = direkt.some((v) => Math.abs(v - erst) < 0.01) ? erst : s.verbindungen.some((v) => v.warm === n.id) ? knapp : Number.isFinite(erst) && (erst - knapp) * dir > 6 ? erst - 6 * dir : knapp;
    } else if ((X - x) * dir < -0.01) dir = -dir;
    xk.set(n.id, X); anLage.set(n.id, l); dazu(l, x, X); if (Math.abs(X - x) > 0.01) liegt.push({ e, x1: x, x2: X, l });
    if (n.g) faellt.push({ e, x: X, von: l, g: geg.get(n.g), stich: stich(e) });
    else if (n.s) anStrang(n, l);
    else if (muendet.has(n.id)) faellt.push({ e, x: X, von: l, muendet: muendet.get(n.id) });
    if (n.g ? liegend(n).length : liegend(n).length > 1 || (n.s && ab.get(n.id).length)) abzweige.push({ x: X, l, m: n.m });
    weiter(n, X, l, dir);
  }
  const fehlt = [];
  for (const m of MEDIEN_TW) for (const q of s.knoten.filter((k) => k.m === m && k.q)) {
    const lauf = (k) => { if (k.s && !(ein.get(k.id) && !senk(ein.get(k.id)))) { xk.set(k.id, xStrang(k.s, m)); weiter(k, xStrang(k.s, m), null, 1); } for (const e of ab.get(k.id)) lauf(kn.get(e.nach)); };
    if (!q.s) {
      const z = ziele(q), X = q.g ? xZiel(q) : Math.min(...z) - 8; xk.set(q.id, X);
      for (const e of liegend(q)) { const l = neueLage(q), n = kn.get(e.nach), zz = ziele(n), mitte = zz.reduce((a, b) => a + b, 0) / (zz.length || 1); dazu(l, X); if (q.g) faellt.push({ e, x: X, von: l, g: geg.get(q.g), quelle: true }); else fehlt.push({ x: X, l, m }); ast({ e, n, z: zz }, X, l, mitte < X ? -1 : 1); }
    } else if (q.q === "fehlt") fehlt.push({ x: xStrang(q.s, m), k: q, m });
    lauf(q);
    // Oberes Ende eines Zirkulationsstrangs, das direkt auf dem Warmwasserstrang sitzt
    for (const k of s.knoten.filter((n) => n.m === m && n.s && muendet.has(n.id) && !punkte.has(n.id))) { const a = xStrang(k.s, m), X = xk.get(muendet.get(k.id)), e = ein.get(k.id); if (X == null || !e) continue; const l = neueLage(k); dazu(l, a, X); anStrang(k, l); liegt.push({ e, x1: a, x2: X, l }); faellt.push({ e, x: X, von: l, muendet: muendet.get(k.id) }); }
  }
  // Lagen desselben Mediums, die sich waagerecht überschneiden, kommen untereinander
  const hoehen = new Map();
  for (const g of G) {
    const h = { n: 0 }; hoehen.set(g.id, h);
    for (const m of ["twz", "tww", "twk"]) {
      const frei = [];
      for (const l of lagen.filter((q) => q.geschoss === g.id && q.m === m)) { let i = 0; while ((frei[i] || []).some((q) => l.a < q.b + 3 && q.a < l.b + 3)) i++; (frei[i] = frei[i] || []).push(l); l.nr = h.n + i; }
      h.n += frei.length;
    }
  }
  // --- Höhen der Geschosse ---
  let y = 0;
  for (const g of G) {
    const h = hoehen.get(g.id), da = s.gegenstaende.filter((q) => q.geschoss === g.id), oben = da.length ? Math.max(...da.map((q) => symbolHoehe(q.art))) + 3 : 6;
    h.stich = Math.max(0, ...s.strecken.filter((e) => stich(e) && kn.get(e.von).geschoss === g.id).map(einbauBreite));
    h.lage = liegt.some((q) => q.l.geschoss === g.id && !stich(q.e) && einbauBreite(q.e)) ? M.lageTeile : M.lage;
    h.y = y; h.zone = y + oben + (da.some((q) => q.name) ? 3 : 0); h.unten = h.zone + M.fall + (h.stich ? h.stich + 1.5 : 0); h.band = h.unten - y + Math.max(1, h.n) * h.lage + 1.5 + M.decke; y += h.band;
  }
  const yDach = y, yLage = (l) => { const h = hoehen.get(l.geschoss); return h.unten + (h.n - 1 - l.nr) * h.lage; };
  const ySitz = (g, m) => hoehen.get(g.geschoss).y + symbolHoehe(g.art) + (istErwaermer(g.art) || g.art === "hausanschluss" ? 0 : 2.6);

  // --- Zeichnen ---
  const text = (x, y, t, h, mehr = {}) => aus.push({ t: "t", x, y, text: t, h, anker: "m", layer: "text", ...mehr });
  const warnt = (e) => !!(R[e.id] && R[e.id].warnung), dn = (e) => (R[e.id] && R[e.id].durchfluss > 0 ? `DN ${R[e.id].dn}` : "");
  const strich = { twk: "voll", tww: "voll", twz: "strich" };
  const leitung = (p, e, b) => aus.push({ t: "l", p, layer: e.m, id: e.id, s: strich[e.m], b, warnung: warnt(e) });
  const senkrechte = [], hoch = (x, y1, y2, e, b) => { if (Math.abs(y1 - y2) < 0.01) return; leitung([x, y1, x, y2], e, b); senkrechte.push({ x, a: Math.min(y1, y2), b: Math.max(y1, y2) }); };
  for (const l of liegt) leitung([l.x1, yLage(l.l), l.x2, yLage(l.l)], l.e, DICKE.verteilung);
  const zeichen = [];
  for (const f of faellt) {
    const y1 = yLage(f.von);
    if (f.bis) { hoch(f.x, y1, yLage(f.bis), f.e, DICKE.verteilung); continue; }
    if (f.muendet) { const w = kn.get(f.muendet), l = anLage.get(w.id) || (punkte.get(w.id) || [])[0], y2 = l ? yLage(l) : hoehen.get(w.geschoss).unten - 5; hoch(f.x, y1, y2, f.e, DICKE.stich); aus.push({ t: "k", x: f.x, y: y2, r: 0.75, voll: true, b: 0.1, layer: "twz", id: f.e.id }); continue; }
    const y2 = ySitz(f.g, f.e.m); hoch(f.x, y1, y2, f.e, DICKE.stich); zeichen.push({ f, y: y2 });
    const kalt = f.x >= xg.get(f.g.id), t = dn(f.e), ye = einbauBreite(f.e), { unten, stich: hs } = hoehen.get(f.g.geschoss), yt = unten - 5.2 - (hs ? hs + 1.5 : 0);
    if (f.stich && ye) einbauZeichnen(aus, f.e, f.x, hoehen.get(f.g.geschoss).unten - 1.5 - halbeBreite(f.e.einbau.find(zeichenDa)), f.e.id, true);
    if (t && f.stich) text(kalt ? f.x + 2.5 : f.x - 1, yt, t, 2, { dreh: 90, id: f.e.id, warnung: warnt(f.e) });
  }
  // Steigleitungen
  const spanne = (k) => { const l = (punkte.get(k.id) || []).map(yLage), z = hoehen.get(k.geschoss); return l.length ? [Math.min(...l), Math.max(...l)] : [z.unten - 3, z.unten - 3]; };
  for (const b of s.straenge) for (const m of medienVon(b)) {
    const X = xStrang(b.id, m), da = s.knoten.filter((k) => k.s === b.id && k.m === m).sort((p, q) => nr.get(p.geschoss) - nr.get(q.geschoss));
    da.forEach((k, i) => {
      const e = s.strecken.find((q) => senk(q) && ((q.von === k.id && nr.get(kn.get(q.nach).geschoss) < nr.get(k.geschoss)) || (q.nach === k.id && nr.get(kn.get(q.von).geschoss) < nr.get(k.geschoss)))), [u, o] = spanne(k), letzter = i === da.length - 1;
      if (e) {
        const p = kn.get(e.von === k.id ? e.nach : e.von), von = spanne(p)[0]; hoch(X, von, letzter ? o : u, e, DICKE.strang);
        let gesetzt = false; const teile = einbauBreite(e);
        for (let n = nr.get(p.geschoss) + 1; n <= nr.get(k.geschoss); n++) { const h = hoehen.get(G[n].id), t = dn(e), mitte = Math.min(h.y + 9, (h.y + h.unten) / 2); if (teile && !gesetzt) { einbauZeichnen(aus, e, X, h.unten - 2 - halbeBreite(e.einbau.find(zeichenDa)), e.id, true); gesetzt = true; } if (t) text(X - 1, mitte, t, 2, { dreh: 90, id: e.id, warnung: warnt(e) }); }
      } else if (o > u) { const z = ein.get(k.id) || ab.get(k.id)[0]; if (z) hoch(X, u, o, z, DICKE.strang); }
      if (da.length === 1) { const y0 = spanne(k)[1], y1 = Math.min(hoehen.get(k.geschoss).y + hoehen.get(k.geschoss).band + 6, yDach); aus.push({ t: "l", p: [X, y0, X, y1], layer: m, id: b.id, s: "strich", b: DICKE.strang }); senkrechte.push({ x: X, a: y0, b: y1 }); }
      if ((ab.get(k.id).length && (ein.has(k.id) || ab.get(k.id).length > 1)) && punkte.has(k.id)) for (const l of punkte.get(k.id)) if (yLage(l) > spanne(da[0])[0] + 0.01 && !(letzter && yLage(l) === o) || (ab.get(k.id).filter((q) => !senk(q)).length && ein.has(k.id) && !senk(ein.get(k.id)))) abzweige.push({ x: X, l, m });
    });
    const kopf = b.namen[m]; text(X + 0.8, yDach + 1.8 + textBreite(kopf, 2.2, true) / 2, kopf, 2.2, { dreh: 90, fett: true, id: b.id, layer: m });
  }
  for (const b of s.straenge) text(xs.get(b.id).X, yDach + 15.5, b.name, 2.4, { fett: true, id: b.id });
  // Weiten über den waagerechten Leitungen, in der größten Lücke zwischen kreuzenden Leitungen
  for (const l of liegt) {
    const yl = yLage(l.l), a = Math.min(l.x1, l.x2), b = Math.max(l.x1, l.x2), t = dn(l.e), w = t ? textBreite(t, 2) + 1.2 : 0, teile = stich(l.e) ? 0 : einbauBreite(l.e), brauch = Math.max(w, teile ? teile + 1 : 0);
    const kreuz = senkrechte.filter((v) => v.x > a - 0.6 && v.x < b + 0.6 && v.b > yl - (teile ? 1.6 : -0.6) && v.a < yl + 3).map((v) => v.x), stufen = [a, ...kreuz, b].sort((p, q) => p - q);
    let best = [0, 0]; for (let i = 1; i < stufen.length; i++) if (stufen[i] - stufen[i - 1] > best[1] - best[0] + 0.01) best = [stufen[i - 1], stufen[i]];
    const mitte = (best[0] + best[1]) / 2;
    if (teile) einbauZeichnen(aus, l.e, mitte, yl, l.e.id, false, l.x2 < l.x1 !== (l.e.m === "twz"));
    if (t && best[1] - best[0] >= brauch) text(mitte, yl + (teile ? 2.5 : 0.9), t, 2, { id: l.e.id, warnung: warnt(l.e) });
  }
  const punkt = new Set();
  for (const p of abzweige) { const yy = yLage(p.l), i = [p.m, p.x.toFixed(1), yy.toFixed(1)].join(); if (!punkt.has(i)) { punkt.add(i); aus.push({ t: "k", x: p.x, y: yy, r: 0.65, voll: true, b: 0.1, layer: p.m }); } }
  // Anschluss am Gegenstand: Wandscheibe (doppelt, wenn die Leitung weiterläuft) oder runder Anschluss
  const scheibe = (x, y, doppelt, mehr) => [{ t: "l", p: [x - 1.4, y, x + 1.4, y], b: 0.6, s: "voll", layer: "tw_geraete", ...mehr }, { t: "l", p: [x - 0.7, y, x + 0.7, y, x, y - 1.3], zu: true, voll: true, b: 0.15, s: "voll", layer: "tw_geraete", ...mehr }, ...(doppelt ? [{ t: "l", p: [x - 1.4, y + 0.9, x + 1.4, y + 0.9], b: 0.3, s: "voll", layer: "tw_geraete", ...mehr }] : [])];
  const rund = (x, y, mehr) => [{ t: "k", x, y: y - 0.6, r: 0.6, voll: "weiss", b: 0.3, layer: "tw_geraete", ...mehr }];
  const arten = { einfach: 0, doppelt: 0, rund: 0 };
  for (const { f, y: yy } of zeichen) {
    if (istErwaermer(f.g.art) || f.g.art === "hausanschluss") continue;
    const da = mitScheibe(f.g, f.e.m), doppelt = da && ab.get(f.e.nach).length > 0; arten[da ? (doppelt ? "doppelt" : "einfach") : "rund"]++;
    aus.push(...(da ? scheibe(f.x, yy, doppelt, { id: f.g.id }) : rund(f.x, yy, { id: f.g.id })));
  }
  for (const g of s.gegenstaende) {
    const X = xg.get(g.id), h = hoehen.get(g.geschoss), top = h.y + symbolHoehe(g.art); aus.push(...symbolTeile(g, X, h.y).teile);
    const seitlich = istErwaermer(g.art) || g.art === "hausanschluss" ? (g.art === "speicher" ? 4.6 : g.art === "hausanschluss" ? 1 : M.paar + 1) : M.paar + 1.9;
    text(X - seitlich, top + 1, kuerzel(g), 2.4, { anker: "r", id: g.id, fett: true });
    if (g.name) text(X + M.paar + 1.9, top + 1, kuerzen(g.name, 1.7, 15), 1.7, { anker: "l", id: g.id });
  }
  const FEHLT = { twk: "Hausanschluss fehlt", tww: "Speicher fehlt", twz: "Speicher fehlt" };
  // Was im Weg ist: Leitungen und Texte. Der Hinweis kommt an die erste freie Stelle neben dem Kreuz.
  const kasten = (t) => { if (t.t === "l" && t.p) { const xx = t.p.filter((_, i) => !(i % 2)), yy = t.p.filter((_, i) => i % 2); return [Math.min(...xx), Math.min(...yy), Math.max(...xx), Math.max(...yy)]; } if (t.t !== "t") return null; const w = textBreite(t.text, t.h, t.fett); if (t.dreh) return [t.x - t.h, t.y - w / 2, t.x + 0.3, t.y + w / 2]; const x0 = t.anker === "r" ? t.x - w : t.anker === "l" ? t.x : t.x - w / 2; return [x0, t.y - 0.4, x0 + w, t.y + t.h]; };
  let rechts = 0;
  const kreuze = fehlt.map((f) => ({ ...f, y: f.l ? yLage(f.l) : spanne(f.k)[0] - 2.5 }));
  for (const f of kreuze) { const p = { fehler: true, layer: f.m, b: 0.5, s: "voll" }; aus.push({ t: "l", p: [f.x - 1.4, f.y - 1.4, f.x + 1.4, f.y + 1.4], ...p }, { t: "l", p: [f.x - 1.4, f.y + 1.4, f.x + 1.4, f.y - 1.4], ...p }); }
  for (const f of kreuze) {
    const zu = aus.map(kasten).filter(Boolean), t = FEHLT[f.m], w = textBreite(t, 2), frei = ([x, y]) => !zu.some((k) => k[0] < x + w + 0.4 && k[2] > x - 0.4 && k[1] < y + 2.4 && k[3] > y - 0.6);
    const orte = []; for (let i = 0; i < 40; i++) { const dy = -0.8 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.8; for (const dx of [2.2, 5.2, 9]) orte.push([f.x - dx - w, f.y + dy], [f.x + dx, f.y + dy]); }
    const o = orte.filter(frei).sort((p, q) => Math.hypot(Math.max(0, p[0] - f.x, f.x - p[0] - w), p[1] + 0.8 - f.y) - Math.hypot(Math.max(0, q[0] - f.x, f.x - q[0] - w), q[1] + 0.8 - f.y))[0] || [f.x + 9, f.y - 0.8];
    text(o[0], o[1], t, 2, { anker: "l", fehler: true }); rechts = Math.max(rechts, o[0] + w);
  }

  // --- Haus, Tabelle, Legende ---
  const xb = aus.flatMap((f) => (f.t === "t" ? (f.dreh ? [f.x] : f.anker === "r" ? [f.x - textBreite(f.text, f.h, f.fett)] : f.anker === "l" ? [f.x + textBreite(f.text, f.h, f.fett)] : [f.x]) : f.t === "l" ? f.p.filter((_, i) => i % 2 === 0) : [f.x]));
  const minX = Math.min(0, ...xb), innen = Math.max(minX + 60, x, ...xb), x1 = minX - 6 - M.links, h1 = x1 + M.links - 2, h2 = innen + 3;
  const bau = geschosseTeile({ geschosse: G, yVon: (i) => hoehen.get(G[i].id).y, yDach, x1, h1, h2, breite: M.links, decke: M.decke, sohle: M.sohle });
  // Die Hausanschlussleitung kommt von draußen durch die Wand
  for (const g of s.gegenstaende) if (g.art === "hausanschluss") { const yy = hoehen.get(g.geschoss).y + 5 * 1.35, X = xg.get(g.id) - 4 * 1.35; bau.push({ t: "l", p: [h1 - 5, yy, X, yy], b: DICKE.strang, s: "voll", layer: "twk", id: g.id }, { t: "l", p: [h1 - 2.6, yy + 1, h1 - 0.8, yy, h1 - 2.6, yy - 1], zu: true, voll: true, b: 0.1, s: "voll", layer: "twk", id: g.id }); }
  const alle = [...bau, ...aus], titelY = yDach + M.dach; let yu = -M.sohle - 8, maxX = Math.max(h2, rechts);
  if (opt.tabelle !== false && s.gegenstaende.length > 1) {
    const zeile = (name, e, id) => { const r = R[e.id]; return r && r.durchfluss > 0 && { id, felder: [name, e.m === "twz" ? "" : zahl(r.summe, 2), e.m === "twz" ? `${zahl(r.durchfluss, 0)} l/h` : `${zahl(r.durchfluss, 2)} l/s`, "DN " + r.dn, zahl(r.geschwindigkeit, 1), r.rohr] }; };
    const zeilen = [], ha = s.knoten.filter((k) => k.m === "twk" && k.q); for (const k of ha) for (const e of ab.get(k.id)) zeilen.push(zeile(k.g ? "Hausanschluss" : "Kaltwasser", e, e.id));
    for (const b of s.straenge) for (const m of medienVon(b)) { const e = s.strecken.filter((q) => q.m === m && senk(q) && (kn.get(q.von).s === b.id || kn.get(q.nach).s === b.id)).sort((p, q) => R[q.id] && R[p.id] ? R[q.id].durchfluss - R[p.id].durchfluss : 0)[0]; if (e) zeilen.push(zeile(b.namen[m], e, e.id)); }
    const voll = zeilen.filter(Boolean), sp = [0, 26, 50, 72, 85, 105], kopf = ["Leitung", "Summe l/s", "Spitze", "Weite", "m/s", "Rohr"], breit = 105 + Math.max(16, ...voll.map((z) => textBreite(z.felder[5], 2) + 3));
    const xt = x1, oben = yu;
    if (voll.length) {
      alle.push(...tabelleTeile(xt, yu, sp, kopf, voll, breit)); yu -= (voll.length + 1) * 4.4;
      const T = (t, mehr) => { alle.push({ t: "t", x: xt + 1, y: yu - 4, text: t, h: 2, anker: "l", layer: "text", ...mehr }); yu -= 4; };
      T("Nennweiten: noch nicht mit der Norm geprüft.", { fett: true, h: 2.2 });
      T(`Druck am Hausanschluss ${zahl(ergebnis.druck)} bar${ergebnis.druckAngenommen ? " (angenommen)" : ""}.${ergebnis.pumpe ? ` Zirkulationspumpe ${zahl(ergebnis.pumpe.lh, 0)} l/h, ${zahl(ergebnis.pumpe.meter)} m.` : ""}`);
      yu -= 4;
    }
    const da = new Set(aus.filter((f) => f.t === "l").map((f) => f.layer)), teile = new Set(s.strecken.flatMap((e) => e.einbau));
    const e = [...MEDIEN_TW.filter((m) => da.has(m)).map((m) => ({ n: MEDIUM_NAME[m], linie: m, s: strich[m] })), ...(arten.einfach ? [{ n: "Wandscheibe", zeichen: (x, y) => scheibe(x, y + 0.6) }] : []), ...(arten.doppelt ? [{ n: "Doppelwandscheibe", zeichen: (x, y) => scheibe(x, y + 0.4, true) }] : []), ...(arten.rund ? [{ n: "Anschluss ohne Wandscheibe", zeichen: (x, y) => rund(x, y + 0.6) }] : []), ...legendeEintraege(teile, s.gegenstaende)];
    const rechts = Math.max(h2, xt + breit), l = legendeTeile(e, { xNeben: voll.length ? xt + breit + 8 : Infinity, yNeben: oben, hNeben: (voll.length + 1) * 4.4 + 8, xUnten: xt + 1, yUnten: yu, rechts });
    alle.push(...l.teile); yu = l.y; maxX = Math.max(maxX, voll.length ? xt + breit : 0);
  }
  alle.push({ t: "t", x: x1 + 1, y: titelY + 6, text: s.titel || "Strangschema Trinkwasser", h: 5, anker: "l", layer: "text", fett: true });
  if (opt.untertitel) alle.push({ t: "t", x: x1 + 1, y: titelY + 1, text: opt.untertitel, h: 2.5, anker: "l", layer: "text" });
  const RAND = 5, dx = RAND - x1, dy = RAND - yu; schieben(alle, dx, dy);
  for (const q of stellen) q.x += dx;
  return { teile: alle, breite: maxX + dx + RAND, hoehe: titelY + 11 + RAND + dy, stellen, yDach: yDach + dy, geschosse: G.map((g) => ({ id: g.id, y: hoehen.get(g.id).y + dy, band: hoehen.get(g.id).band, unten: hoehen.get(g.id).unten + dy })) };
}

// Wo landet ein Gegenstand oder Strang, wenn man an diese Stelle (mm) klickt?
// Liefert { ziel: { i } } für einen Strang, { ziel: { strang, geschoss, seite, nach?, i }, achse? } für einen Gegenstand oder { fehler: Text }
export function twZielBei(s, bild, x, y, was) {
  const achsen = bild.stellen.filter((q) => q.strangAchse).sort((a, b) => a.x - b.x);
  if (was === "strang") return { ziel: { i: achsen.filter((q) => q.x < x).length } };
  const g = bild.geschosse.reduce((a, b) => (y >= b.y - 1 ? b : a), bild.geschosse[0]), stufe = g.id, hier = bild.stellen.filter((q) => q.g && q.geschoss === stufe);
  const technik = s.gegenstaende.find((q) => q.art === "hausanschluss"), imGeschoss = technik && technik.geschoss === stufe;
  // Gehört zur Gruppe des nächsten Nachbarn, sonst zum nächsten Strang
  const nah = [...hier.map((q) => ({ q, d: Math.abs(q.x - x) })), ...achsen.map((q) => ({ q, d: Math.abs(q.x - x) }))].sort((a, b) => a.d - b.d)[0];
  if (!nah || (!achsen.length && !imGeschoss)) return { fehler: "Zuerst einen Strang setzen." };
  const q = nah.q, ziel = { strang: q.strangAchse || q.strang, geschoss: stufe };
  if (!ziel.strang && !imGeschoss) return { fehler: "Bitte neben einen Strang klicken." };
  const achse = ziel.strang ? achsen.find((a) => a.x != null && a.strangAchse === ziel.strang).x : null;
  if (ziel.strang) ziel.seite = x < achse ? "l" : "r"; else { ziel.seite = "r"; if (q.nach) ziel.nach = q.nach; }
  const dir = ziel.seite === "l" ? -1 : 1, reihe = hier.filter((p) => (ziel.strang ? p.strang === ziel.strang && p.seite === ziel.seite : !p.strang && p.nach === ziel.nach));
  ziel.i = reihe.filter((p) => (x - p.x) * dir > 0).length;
  return { ziel, achse, geschoss: stufe };
}
