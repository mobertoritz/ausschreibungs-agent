// =====================================================================
//  TGA-CAD – Durchbrüche in Wänden und Decken, Schlitze in Wänden (Rechenkern, ohne Oberfläche)
//  Findet, wo Leitungen und Steigstränge durch Wände und Decken gehen, fasst dicht nebeneinander liegende
//  zusammen und führt sie als eigene Elemente im Projekt (Plan, Liste, 3D, IFC).
//
//  Element: { typ: "durchbruch", art: "wand"|"decke"|"boden"|"senkrecht"|"waagerecht" (Schlitze), nr, geschoss, p: [x, y] (Mitte), z (Mitte über dem Fußboden, nur Wand),
//             winkel (Grad, Richtung der Wand), form: "rund"|"eckig", breite, hoehe, tiefe, wand?, els: [Leitungen, Stränge], medien,
//             status: siehe STATUS, notiz, auto?, fest? (Maße von Hand), entfallen? }
//    Schlitz: breite immer entlang der Wand (waagerecht = Länge), hoehe nach oben, tiefe = Schlitztiefe, p = Mitte des Schlitzes, seite = ±1.
//    rund: breite = Durchmesser. Decke: breite in x-, hoehe in y-Richtung.
//  Deckendurchbrüche stehen im Geschoss unter der Decke, Bodendurchbrüche nur in der untersten Bodenplatte.
//
//  Zuschlag und Stufen sind übliche Erfahrungswerte, keine Normwerte. Brandschutz (Abschottung, Abstände) prüft das Programm nicht.
// =====================================================================
import { MEDIEN, PFEILE, abstand, dnBei, geschoss as geschossVon, geschosseSortiert, inWand, istSchlitz, lot, neuesElement, punktZ, raumBei, rund, strangVerlauf } from "./modell.js";
import { regelnAus } from "./routing.js";
import { daemmungEng, daemmungVon } from "./daemmung.js";
import { bauAus, daemmLage, koerper, lagenVon, radius } from "./hoehen.js";
import { pruefen3d } from "./pruefen-3d.js";
import { dbLage, dbMasse } from "./szene.js";
import { grenzen, schlitzUrteil } from "./schlitz-grenzen.js";

export const ARTEN = { wand: { name: "Wanddurchbruch", kurz: "WD" }, decke: { name: "Deckendurchbruch", kurz: "DD" }, boden: { name: "Bodendurchbruch", kurz: "BD" }, senkrecht: { name: "Schlitz senkrecht", kurz: "SL" }, waagerecht: { name: "Schlitz waagerecht", kurz: "SL" } };
export const STATUS = { geplant: "geplant", angefragt: "beim Statiker/Architekten", frei: "freigegeben", abgelehnt: "abgelehnt", pruefen: "geändert, neu prüfen" };
export const REGELN = [
  { id: "luft", name: "Luft rundum", standard: 0.03, min: 0, max: 0.3, hilfe: "Zuschlag auf jeder Seite, zusätzlich zur Dämmung der Leitung." },
  { id: "stufe", name: "Maße aufrunden auf", standard: 0.05, min: 0.01, max: 0.1, hilfe: "Eckige Durchbrüche werden auf dieses Maß aufgerundet, runde auf ganze Zentimeter." },
  { id: "zusammen", name: "Zusammenfassen bis Abstand", standard: 0.1, min: 0, max: 0.5, hilfe: "Liegen zwei Durchbrüche oder Schlitze näher beieinander, wird daraus einer." },
  { id: "rest", name: "Schlitze: warnen, wenn weniger Wand bleibt als", standard: 0.115, min: 0, max: 0.5, hilfe: "Nur ein Hinweis. Ob ein Schlitz zulässig ist, entscheidet der Statiker." },
];
export function einstellung(p) {
  const s = (p.einstellungen || {}).durchbrueche || {};
  return { ...Object.fromEntries(REGELN.map((r) => [r.id, Number.isFinite(s[r.id]) ? Math.min(r.max, Math.max(r.min, s[r.id])) : r.standard])), rund: s.rund !== false };
}
export const geplante = (p) => p.elemente.filter((e) => e.typ === "durchbruch");
const auf = (x, s) => rund(Math.ceil(x / s - 1e-6) * s, 3);

// --- Stellen finden: { art, geschoss, wand?, p, z, s?, bx, by (halbe Größe mit Dämmung), el, medium }
function stellen(p) {
  const nachId = new Map(p.elemente.map((e) => [e.id, e])), regeln = regelnAus((p.einstellungen || {}).routing), bau = bauAus((p.einstellungen || {}).routing), sort = geschosseSortiert(p), aus = [];
  const lagen = new Map(), L = (gid) => { if (!lagen.has(gid)) lagen.set(gid, lagenVon(p, gid, bau)); return lagen.get(gid); };
  const r = (medium, dn, lage = "schacht") => { const d = daemmungVon(regeln, medium, dn, lage); return radius(medium, dn, lage === "schacht" ? d : daemmungEng(d)); }, unter = (gid) => sort[sort.findIndex((g) => g.id === gid) - 1];
  const hatHoehen = (e) => e.punkte.some((q) => q.length > 2 && q[2] != null);
  // Trifft die Leitung die Wand schräg, wird das Loch breiter
  const schraeg = (e, w, q) => {
    let best = { d: Infinity, f: 1 }; const wl = abstand(w.a, w.b) || 1;
    for (let i = 1; i < e.punkte.length; i++) { const a = e.punkte[i - 1], b = e.punkte[i], l = abstand(a, b); if (l < 0.002) continue; const d = lot(a, b, q).d; if (d < best.d) best = { d, f: Math.abs(((b[0] - a[0]) * (w.b[1] - w.a[1]) - (b[1] - a[1]) * (w.b[0] - w.a[0])) / (l * wl)), l }; }
    const sin = Math.max(best.f, 0.3); return { quer: 1 / sin, versatz: (w.dicke * Math.sqrt(1 - sin * sin)) / sin / 2 };
  };
  const wand = (e, w, q, z, dn, gid) => { const x = r(e.medium, dn, daemmLage(L(gid), z, bau)), k = schraeg(e, w, q); aus.push({ art: "wand", geschoss: gid, wand: w.id, p: [q[0], q[1]], z, bx: x * k.quer + k.versatz, by: x, el: e.id, medium: e.medium }); };
  const decke = (art, gid, e, q, dn) => aus.push({ art, geschoss: gid, p: [q[0], q[1]], z: null, bx: r(e.medium, dn), by: r(e.medium, dn), el: e.id, medium: e.medium });

  for (const d of pruefen3d(p).durchbrueche) {
    const e = nachId.get(d.el);
    if (d.art === "wand") wand(e, nachId.get(d.wand), d.p, d.z, d.dn, d.geschoss);
    else if (d.platte) decke("boden", d.geschoss, e, d.p, d.dn);
    else if (d.oben) decke("decke", d.geschoss, e, d.p, d.dn);
    else if (unter(d.geschoss)) decke("decke", unter(d.geschoss).id, e, d.p, d.dn);
  }
  // Leitungen ohne eigene Höhen (nur im Grundriss gezeichnet)
  for (const e of p.elemente) if (e.typ === "leitung" && e.punkte.length > 1 && !hatHoehen(e)) {
    let s = 0;
    for (let i = 1; i < e.punkte.length; i++) {
      const a = e.punkte[i - 1], b = e.punkte[i], l = abstand(a, b);
      if (l > 0.002) for (const w of p.elemente) if (w.typ === "wand" && w.geschoss === e.geschoss) {
        const wl = abstand(w.a, w.b) || 1, u = [(w.b[0] - w.a[0]) / wl, (w.b[1] - w.a[1]) / wl], quer = (q) => (q[0] - w.a[0]) * -u[1] + (q[1] - w.a[1]) * u[0], d1 = quer(a), d2 = quer(b);
        if (d1 * d2 >= 0 || Math.abs(d1 - d2) < 1e-6) continue;
        const t = d1 / (d1 - d2), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], k = (q[0] - w.a[0]) * u[0] + (q[1] - w.a[1]) * u[1], z = punktZ(e, a); if (k < 0 || k > wl) continue;
        const frei = p.elemente.some((o) => o.typ === "oeffnung" && o.wand === w.id && Math.abs(k - o.abstand) < o.breite / 2 && (o.art === "tuer" ? z < o.hoehe : z > (o.bruestung || 0) && z < (o.bruestung || 0) + o.hoehe));
        if (!frei) wand(e, w, q, z, dnBei(e, s + l * t), e.geschoss);
      }
      s += l;
    }
  }
  // Steigstränge: nach oben durch die Decke. Fehlt der Strang im Geschoss darunter, zählt der Weg nach unten.
  for (const e of p.elemente) if (e.typ === "strang" && PFEILE[e.pfeil]) {
    const pf = PFEILE[e.pfeil], dn = e.dnFest ? e.dn : e.dnBerechnet || e.dn, u = unter(e.geschoss);
    if (pf.oben) decke("decke", e.geschoss, e, e.p, dn);
    if (pf.unten && !u) decke("boden", e.geschoss, e, e.p, dn);
    else if (pf.unten && !strangVerlauf(p, e.strang).some((x) => x.geschoss === u.id && PFEILE[x.pfeil].oben && abstand(x.p, e.p) < 0.05)) decke("decke", u.id, e, e.p, dn);
  }
  return { aus, nachId, bau };
}

// --- Zusammenfassen: liefert Durchbrüche ohne Nummer. Ändert p nicht.
export function ermitteln(p, opt = {}) {
  const E = { ...einstellung(p), ...opt }, { aus, nachId, bau } = stellen(p), gruppen = new Map(), erg = [], will = opt.geschosse && new Set(opt.geschosse);
  for (const x of aus) {
    if (will && !will.has(x.geschoss)) continue;
    const k = [x.art, x.geschoss, x.wand || ""].join("|"), w = x.wand && nachId.get(x.wand); if (!gruppen.has(k)) gruppen.set(k, []);
    // Rechteck in der Ebene des Bauteils: Wand = (Weg entlang, Höhe), Decke = (x, y)
    const m = w ? [((x.p[0] - w.a[0]) * (w.b[0] - w.a[0]) + (x.p[1] - w.a[1]) * (w.b[1] - w.a[1])) / (abstand(w.a, w.b) || 1), x.z] : x.p;
    gruppen.get(k).push({ teile: [x], b: [m[0] - x.bx - E.luft, m[1] - x.by - E.luft, m[0] + x.bx + E.luft, m[1] + x.by + E.luft] });
  }
  for (const l of gruppen.values()) {
    for (let neu = true; neu;) {
      neu = false;
      for (let i = 0; i < l.length && !neu; i++) for (let j = i + 1; j < l.length && !neu; j++) {
        const a = l[i].b, b = l[j].b, dx = Math.max(a[0] - b[2], b[0] - a[2]), dy = Math.max(a[1] - b[3], b[1] - a[3]);
        if (dx > E.zusammen + 1e-6 || dy > E.zusammen + 1e-6 || (dx > 0 && dy > 0)) continue;
        l[i] = { teile: [...l[i].teile, ...l[j].teile], b: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] }; l.splice(j, 1); neu = true;
      }
    }
    for (const g of l) {
      const x = g.teile[0], w = x.wand && nachId.get(x.wand), els = [...new Set(g.teile.map((t) => t.el))], [x0, y0, x1, y1] = g.b, m = [(x0 + x1) / 2, (y0 + y1) / 2], wl = w && (abstand(w.a, w.b) || 1);
      const alleine = g.teile.every((t) => abstand(t.p, x.p) < 0.01 && Math.abs((t.z || 0) - (x.z || 0)) < 0.01), rundes = E.rund && alleine && Math.abs(x1 - x0 - (y1 - y0)) < 0.02, b = rundes ? auf(Math.max(x1 - x0, y1 - y0), 0.01) : auf(x1 - x0, E.stufe);
      erg.push({ art: x.art, geschoss: x.geschoss, form: rundes ? "rund" : "eckig", breite: b, hoehe: rundes ? b : auf(y1 - y0, E.stufe), tiefe: rund(w ? w.dicke : bau.decke, 3),
        p: w ? [rund(w.a[0] + ((w.b[0] - w.a[0]) / wl) * m[0]), rund(w.a[1] + ((w.b[1] - w.a[1]) / wl) * m[0])] : [rund(m[0]), rund(m[1])],
        z: w ? rund(m[1], 3) : null, winkel: w ? rund((Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180) / Math.PI, 2) : 0, wand: x.wand || null, els, medien: [...new Set(g.teile.map((t) => t.medium))] });
    }
  }
  return erg;
}

// --- Schlitze: Leitungen, die in der Wand entlang laufen (Achse innerhalb der Wand). Leitungen vor der Wand brauchen keinen.
const LAENGE = 0.2; // kürzere Stücke zählen nicht
export function schlitze(p, opt = {}) {
  const E = { ...einstellung(p), ...opt }, bau = bauAus((p.einstellungen || {}).routing), rohre = koerper(p, regelnAus((p.einstellungen || {}).routing)), will = opt.geschosse && new Set(opt.geschosse), erg = [];
  for (const w of p.elemente) if (w.typ === "wand" && (!will || will.has(w.geschoss))) {
    const g = geschossVon(p, w.geschoss), wl = abstand(w.a, w.b); if (!g || wl < LAENGE) continue;
    const u = [(w.b[0] - w.a[0]) / wl, (w.b[1] - w.a[1]) / wl], n = [-u[1], u[0]], S = (q) => (q[0] - w.a[0]) * u[0] + (q[1] - w.a[1]) * u[1], N = (q) => (q[0] - w.a[0]) * n[0] + (q[1] - w.a[1]) * n[1];
    const z0 = -bau.aufbau, z1 = g.hoehe - bau.aufbau - bau.decke, oeff = p.elemente.filter((o) => o.typ === "oeffnung" && o.wand === w.id).map((o) => { const uk = o.art === "tuer" ? z0 : o.bruestung || 0; return { s0: o.abstand - o.breite / 2, s1: o.abstand + o.breite / 2, z0: uk, z1: (o.art === "tuer" ? 0 : uk) + o.hoehe }; });
    const raumSeite = () => { const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], d = w.dicke / 2 + 0.1; return raumBei(p, w.geschoss, [m[0] + n[0] * d, m[1] + n[1] * d]) ? 1 : -1; }, topf = new Map();
    const innen = w.dicke / 2 - 0.005;
    for (const k of rohre) {
      const a = [S(k.a), N(k.a), k.a[2] - g.z], b = [S(k.b), N(k.b), k.b[2] - g.z], l = Math.hypot(b[0] - a[0], b[1] - a[1]), steil = l < Math.abs(b[2] - a[2]); let stuecke;
      if (steil) {
        const m = (a[0] + b[0]) / 2, u0 = Math.max(z0, Math.min(a[2], b[2])), o0 = Math.min(z1, Math.max(a[2], b[2])); if (m < 0 || m > wl || Math.abs((a[1] + b[1]) / 2) > innen) continue;
        stuecke = ohne([[u0, o0]], oeff.filter((o) => m > o.s0 && m < o.s1).map((o) => [o.z0, o.z1])).map(([x, y]) => [m - k.r - E.luft, x, m + k.r + E.luft, y]);
      } else {
        if (Math.abs(b[1] - a[1]) > 0.2 * l || Math.max(Math.abs(a[1]), Math.abs(b[1])) > innen) continue;
        const z = (s) => a[2] + ((b[2] - a[2]) * (s - a[0])) / (b[0] - a[0]), m = (a[2] + b[2]) / 2; if (m < z0 || m > z1) continue;
        stuecke = ohne([[Math.max(0, Math.min(a[0], b[0])), Math.min(wl, Math.max(a[0], b[0]))]], oeff.filter((o) => m > o.z0 && m < o.z1).map((o) => [o.s0, o.s1])).map(([x, y]) => [x, Math.max(z0, Math.min(z(x), z(y)) - k.r - E.luft), y, Math.min(z1, Math.max(z(x), z(y)) + k.r + E.luft)]);
      }
      const q = (a[1] + b[1]) / 2, seite = Math.abs(q) > 0.01 ? Math.sign(q) : raumSeite(), schl = (steil ? "senkrecht" : "waagerecht") + seite;
      for (const x of stuecke) if (x[2] - x[0] > 0.005 && x[3] - x[1] > 0.005) { if (!topf.has(schl)) topf.set(schl, []); topf.get(schl).push({ b: x, t: w.dicke / 2 - seite * q + k.r + E.luft, els: [k.el], medien: [k.medium] }); }
    }
    for (const [schl, l] of topf) {
      const art = schl.replace(/-?1$/, ""), seite = +schl.slice(art.length), senk = art === "senkrecht";
      for (let neu = true; neu;) {
        neu = false;
        for (let i = 0; i < l.length && !neu; i++) for (let j = i + 1; j < l.length && !neu; j++) {
          const a = l[i].b, b = l[j].b; if (Math.max(a[0] - b[2], b[0] - a[2]) > E.zusammen + 1e-6 || Math.max(a[1] - b[3], b[1] - a[3]) > E.zusammen + 1e-6) continue;
          l[i] = { b: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], t: Math.max(l[i].t, l[j].t), els: [...l[i].els, ...l[j].els], medien: [...l[i].medien, ...l[j].medien] }; l.splice(j, 1); neu = true;
        }
      }
      for (const x of l) {
        const [s0, u0, s1, o0] = x.b; if ((senk ? o0 - u0 : s1 - s0) < LAENGE) continue;
        const tiefe = Math.min(w.dicke, auf(x.t, 0.01)), d = seite * (w.dicke / 2 - tiefe / 2), m = (s0 + s1) / 2;
        erg.push({ art, geschoss: w.geschoss, form: "eckig", breite: senk ? auf(s1 - s0, E.stufe) : rund(s1 - s0, 2), hoehe: senk ? rund(o0 - u0, 2) : auf(o0 - u0, E.stufe), tiefe: rund(tiefe, 3), seite,
          p: [rund(w.a[0] + u[0] * m + n[0] * d), rund(w.a[1] + u[1] * m + n[1] * d)], z: rund((u0 + o0) / 2, 3), winkel: rund((Math.atan2(u[1], u[0]) * 180) / Math.PI, 2), wand: w.id, els: [...new Set(x.els)], medien: [...new Set(x.medien)] });
      }
    }
  }
  // Liegen zwei Wände übereinander (kommt beim Einlesen vor), zählt derselbe Schlitz nur einmal
  const gross = (x) => x.breite * x.hoehe, doppelt = (x, y) => { const c = (x.winkel * Math.PI) / 180, dx = y.p[0] - x.p[0], dy = y.p[1] - x.p[1], l = Math.abs(dx * Math.cos(c) + dy * Math.sin(c)), q = Math.abs(dy * Math.cos(c) - dx * Math.sin(c));
    return x.wand !== y.wand && x.art === y.art && x.geschoss === y.geschoss && y.els.every((i) => x.els.includes(i)) && Math.abs(Math.sin(((x.winkel - y.winkel) * Math.PI) / 180)) < 0.05 && l + y.breite / 2 < x.breite / 2 + 0.05 && q < (x.tiefe + y.tiefe) / 2 && Math.abs(x.z - y.z) + y.hoehe / 2 < x.hoehe / 2 + 0.05; };
  const aus = []; for (const y of [...erg].sort((a, b) => gross(b) - gross(a) || a.tiefe - b.tiefe)) if (!aus.some((x) => doppelt(x, y))) aus.push(y);
  return aus;
}
// Strecken [von, bis] ohne die Bereiche in weg
function ohne(l, weg) { for (const [a, b] of weg) l = l.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, a], [b, y]].filter(([c, d]) => d - c > 1e-6))); return l; }

// --- Mit dem Projekt abgleichen: Nummern, Freigaben und Notizen bleiben erhalten.
// Liefert { neu, geaendert, gleich, entfernt, entfallen } als Listen von Nummern. opt.probe: nur zählen, nichts ändern.
export function abgleichen(p, opt = {}) {
  if (opt.probe) p = JSON.parse(JSON.stringify(p));
  const will = opt.geschosse && new Set(opt.geschosse), erg = { neu: [], geaendert: [], gleich: [], entfernt: [], entfallen: [] }, soll = [...(opt.nurSchlitze ? [] : ermitteln(p, opt)), ...schlitze(p, opt)];
  const alt = new Set(geplante(p).filter((e) => e.auto && (!will || will.has(e.geschoss)) && (!opt.nurSchlitze || istSchlitz(e)))), noch = [];
  // Zuerst die nächstliegenden Paare, damit benachbarte Durchbrüche ihre Nummern nicht tauschen
  const paare = soll.flatMap((s) => [...alt].filter((a) => a.art === s.art && a.geschoss === s.geschoss && (a.wand || null) === s.wand).map((a) => ({ s, a, d: Math.hypot(abstand(a.p, s.p), (a.z || 0) - (s.z || 0)), els: s.els.some((i) => (a.els || []).includes(i)) })))
    .filter((x) => x.d < (x.els ? 1.5 : 0.25)).sort((x, y) => x.d - y.d);
  const fertig = new Set();
  for (const { s, a } of paare) {
    if (fertig.has(s) || !alt.has(a)) continue;
    fertig.add(s); alt.delete(a); const war = a.entfallen; delete a.entfallen;
    // Von Hand gesetzte Maße bleiben, solange die Leitungen hineinpassen
    const passtNoch = a.fest && Math.abs(a.p[0] - s.p[0]) < 0.02 && Math.abs(a.p[1] - s.p[1]) < 0.02 && Math.abs((a.z || 0) - (s.z || 0)) < 0.02 && a.breite >= s.breite - 0.001 && a.hoehe >= s.hoehe - 0.001 && (!istSchlitz(a) || a.tiefe >= s.tiefe - 0.001);
    const anders = !passtNoch && (abstand(a.p, s.p) > 0.005 || Math.abs((a.z || 0) - (s.z || 0)) > 0.005 || ["form", "breite", "hoehe", "tiefe"].some((k) => a[k] !== s[k]));
    a.els = s.els; a.medien = s.medien;
    if (anders) { Object.assign(a, s); delete a.fest; if (a.status !== "geplant") a.status = "pruefen"; }
    erg[anders || war ? "geaendert" : "gleich"].push(a.nr);
  }
  for (const a of alt) {
    if (["frei", "angefragt"].includes(a.status) || a.entfallen) { a.entfallen = true; erg.entfallen.push(a.nr); } // damit niemand vergeblich bohrt
    else { erg.entfernt.push(a.nr); noch.push(a.id); }
  }
  const weg = new Set(noch); p.elemente = p.elemente.filter((e) => !weg.has(e.id) && !weg.has(e.bezug));
  for (const s of soll.filter((x) => !fertig.has(x)).sort((a, b) => a.geschoss.localeCompare(b.geschoss) || a.art.localeCompare(b.art) || Math.round(b.p[1] - a.p[1]) || a.p[0] - b.p[0])) erg.neu.push(einfuegen(p, { ...s, auto: true }).nr);
  return erg;
}
// Nach dem Verlegen: Schlitze gehören immer dazu. Durchbrüche ziehen nur mit, wenn sie im Projekt schon geplant sind. Liefert { neu: Ids, … }
export function nachVerlegen(p, geschosse) {
  const da = new Set(geplante(p).map((e) => e.id)), geplant = geplante(p).some((e) => e.auto && !istSchlitz(e)), erg = abgleichen(p, { geschosse, nurSchlitze: !geplant });
  return { ...erg, ids: geplante(p).filter((e) => !da.has(e.id)).map((e) => e.id) };
}
export function naechsteNr(p, art, gid) {
  const g = geschossVon(p, gid) || {}, vor = `${ARTEN[art].kurz}-${String(g.kurz || g.name || "").replace(/[\s.]/g, "")}-`, n = geplante(p).map((e) => (String(e.nr).startsWith(vor) ? +String(e.nr).slice(vor.length) || 0 : 0));
  return vor + String(Math.max(0, ...n) + 1).padStart(2, "0");
}
export function einfuegen(p, felder) {
  const e = neuesElement("durchbruch", { ...felder, nr: felder.nr || naechsteNr(p, felder.art, felder.geschoss) });
  p.elemente.push(e); return e;
}
// Von Hand an eine Stelle setzen: in der Wand unter dem Punkt, sonst in der Decke darüber.
// schlitz: "senkrecht" | "waagerecht" mit tiefe, auf der Seite der Wand, die näher am Punkt liegt
export function vonHand(p, gid, q, { breite = 0.2, hoehe = 0.2, uk = 0.3, form = "eckig", schlitz = "", tiefe = 0.1 } = {}) {
  const w = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid).map((e) => ({ e, l: lot(e.a, e.b, q) })).filter((x) => x.l.d <= x.e.dicke / 2 + 0.05).sort((a, b) => a.l.d - b.l.d)[0], h = form === "rund" ? breite : hoehe;
  if (schlitz) {
    if (!w) throw new Error("Ein Schlitz braucht eine Wand. Bitte auf eine Wand klicken.");
    if (tiefe > w.e.dicke) throw new Error(`Die Wand ist nur ${String(rund(w.e.dicke * 100, 1)).replace(".", ",")} cm dick, der Schlitz soll ${String(rund(tiefe * 100, 1)).replace(".", ",")} cm tief werden.`);
    const wl = abstand(w.e.a, w.e.b) || 1, n = [-(w.e.b[1] - w.e.a[1]) / wl, (w.e.b[0] - w.e.a[0]) / wl], seite = (q[0] - w.l.p[0]) * n[0] + (q[1] - w.l.p[1]) * n[1] < 0 ? -1 : 1, d = seite * (w.e.dicke / 2 - tiefe / 2);
    return einfuegen(p, { art: schlitz, geschoss: gid, wand: w.e.id, p: [rund(w.l.p[0] + n[0] * d), rund(w.l.p[1] + n[1] * d)], z: rund(uk + hoehe / 2, 3), winkel: rund((Math.atan2(w.e.b[1] - w.e.a[1], w.e.b[0] - w.e.a[0]) * 180) / Math.PI, 2), form: "eckig", breite, hoehe, tiefe, seite, els: [], medien: [] }).id;
  }
  const e = einfuegen(p, w ? { art: "wand", geschoss: gid, wand: w.e.id, p: [rund(w.l.p[0]), rund(w.l.p[1])], z: rund(uk + h / 2, 3), winkel: rund((Math.atan2(w.e.b[1] - w.e.a[1], w.e.b[0] - w.e.a[0]) * 180) / Math.PI, 2), tiefe: w.e.dicke, form, breite, hoehe: h, els: [], medien: [] }
    : { art: "decke", geschoss: gid, wand: null, p: [rund(q[0]), rund(q[1])], z: null, winkel: 0, tiefe: bauAus((p.einstellungen || {}).routing).decke, form, breite, hoehe: h, els: [], medien: [] });
  return e.id;
}

// Tiefe eines Schlitzes ändern: Die Vorderkante bleibt an der Wandfläche
export function schlitzTiefe(e, tiefe) { const w = (e.winkel * Math.PI) / 180, d = ((e.tiefe - tiefe) / 2) * (e.seite || 1); e.p = [rund(e.p[0] - Math.sin(w) * d), rund(e.p[1] + Math.cos(w) * d)]; e.tiefe = tiefe; }

// --- Texte
export const unterkante = (e) => (inWand(e) ? e.z - (e.form === "rund" ? e.breite : e.hoehe) / 2 : null);

// Liste für Fenster und Excel, nach Geschoss und Nummer
export function liste(p) {
  const nachId = new Map(p.elemente.map((e) => [e.id, e])), reihe = geschosseSortiert(p).map((g) => g.id), mindest = einstellung(p).rest, tab = grenzen(p), bau = bauAus((p.einstellungen || {}).routing);
  return geplante(p).sort((a, b) => reihe.indexOf(a.geschoss) - reihe.indexOf(b.geschoss) || String(a.nr).localeCompare(String(b.nr), "de", { numeric: true })).map((e) => {
    const g = geschossVon(p, e.geschoss), w = nachId.get(e.wand), raum = raumBei(p, e.geschoss, e.p) || (w && (e.seite ? [e.seite, -e.seite] : [1, -1]).map((v) => { const a = (e.winkel * Math.PI) / 180, d = ((istSchlitz(e) ? e.tiefe : w.dicke) / 2 + 0.1) * v; return raumBei(p, e.geschoss, [e.p[0] - Math.sin(a) * d, e.p[1] + Math.cos(a) * d]); }).find(Boolean));
    const leitungen = (e.els || []).map((i) => nachId.get(i)).filter(Boolean).map((x) => (x.typ === "strang" ? `Strang ${x.strang} DN ${x.dnFest ? x.dn : x.dnBerechnet || x.dn}` : `${MEDIEN[x.medium].kurz} DN ${dnBei(x, stationNah(x, e.p))}`));
    const uk = unterkante(e), unten = e.art === "decke" ? g.z + g.hoehe - bau.aufbau - bau.decke : e.art === "boden" ? g.z - bau.aufbau - bau.decke : g.z + uk;
    return { e, id: e.id, nr: e.nr, geschoss: g.name, raum: raum ? [raum.nr, raum.name].filter(Boolean).join(" ") : "", art: ARTEN[e.art].name, bauteil: inWand(e) ? (w ? (w.art === "innen" ? "Innenwand" : "Außenwand") : "Wand fehlt") : e.art === "boden" ? "Bodenplatte" : "Decke", rest: istSchlitz(e) && w ? rund(Math.max(0, w.dicke - e.tiefe), 3) : null, knapp: istSchlitz(e) && !!w && w.dicke - e.tiefe < mindest - 1e-6, schlitz: e.entfallen ? null : schlitzUrteil(p, e, tab), masse: dbMasse(e), lage: dbLage(e), uk, ukAbs: rund(unten, 3), leitungen: [...new Set(leitungen)], gewerke: [...new Set((e.medien || []).map((m) => MEDIEN[m].gewerk))], status: e.entfallen ? "entfällt" : STATUS[e.status] || e.status, notiz: e.notiz || "" };
  });
}
function stationNah(e, q) { let s = 0, best = [Infinity, 0]; for (let i = 1; i < e.punkte.length; i++) { const l = abstand(e.punkte[i - 1], e.punkte[i]), x = lot(e.punkte[i - 1], e.punkte[i], q), lang = Math.hypot(l, punktZ(e, e.punkte[i]) - punktZ(e, e.punkte[i - 1])); if (x.d < best[0]) best = [x.d, s + x.t * lang]; s += lang; } return best[1]; }
// Tabelle für Excel: [Blattname, Zeilen], Maße in cm und m
export function tabelle(p) {
  const G = { abwasser: "Entwässerung", trinkwasser: "Trinkwasser", heizung: "Heizung" };
  return ["Durchbrüche und Schlitze", [["Nr.", "Geschoss", "Raum", "Art", "Bauteil", "Form", "Breite / Ø (cm)", "Höhe / Länge (cm)", "Tiefe (cm)", "Übrige Wand (cm)", "Schlitz in tragender Wand (ungeprüft)", "UK über Fußboden (m)", "UK über ±0,00 (m)", "Gewerk", "Leitungen", "Stand", "Bemerkung"],
    ...liste(p).map((z) => [z.nr, z.geschoss, z.raum, z.art, z.bauteil, z.e.form, rund(z.e.breite * 100, 1), z.e.form === "rund" ? null : rund(z.e.hoehe * 100, 1), rund(z.e.tiefe * 100, 1), z.rest == null ? null : rund(z.rest * 100, 1), z.schlitz ? z.schlitz.text : "", z.uk == null ? null : rund(z.uk, 3), z.ukAbs, z.gewerke.map((x) => G[x]).join(", "), z.leitungen.join(", "), z.status, z.notiz])]];
}
