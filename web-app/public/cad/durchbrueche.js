// =====================================================================
//  TGA-CAD – Durchbrüche in Wänden und Decken (Rechenkern, ohne Oberfläche)
//  Findet, wo Leitungen und Steigstränge durch Wände und Decken gehen, fasst dicht nebeneinander liegende
//  zusammen und führt sie als eigene Elemente im Projekt (Plan, Liste, 3D, IFC).
//
//  Element: { typ: "durchbruch", art: "wand"|"decke"|"boden", nr, geschoss, p: [x, y] (Mitte), z (Mitte über dem Fußboden, nur Wand),
//             winkel (Grad, Richtung der Wand), form: "rund"|"eckig", breite, hoehe, tiefe, wand?, els: [Leitungen, Stränge], medien,
//             status: siehe STATUS, notiz, auto?, fest? (Maße von Hand), entfallen? }
//    rund: breite = Durchmesser. Decke: breite in x-, hoehe in y-Richtung.
//  Deckendurchbrüche stehen im Geschoss unter der Decke, Bodendurchbrüche nur in der untersten Bodenplatte.
//
//  Zuschlag und Stufen sind übliche Erfahrungswerte, keine Normwerte. Brandschutz (Abschottung, Abstände) prüft das Programm nicht.
// =====================================================================
import { MEDIEN, PFEILE, abstand, dnBei, geschoss as geschossVon, geschosseSortiert, lot, neuesElement, punktZ, raumBei, rund, strangVerlauf } from "./modell.js";
import { regelnAus } from "./routing.js";
import { bauAus, daemmungVon, radius } from "./hoehen.js";
import { pruefen3d } from "./pruefen-3d.js";
import { dbLage, dbMasse } from "./szene.js";

export const ARTEN = { wand: { name: "Wanddurchbruch", kurz: "WD" }, decke: { name: "Deckendurchbruch", kurz: "DD" }, boden: { name: "Bodendurchbruch", kurz: "BD" } };
export const STATUS = { geplant: "geplant", angefragt: "beim Statiker/Architekten", frei: "freigegeben", abgelehnt: "abgelehnt", pruefen: "geändert, neu prüfen" };
export const REGELN = [
  { id: "luft", name: "Luft rundum", standard: 0.03, min: 0, max: 0.3, hilfe: "Zuschlag auf jeder Seite, zusätzlich zur Dämmung der Leitung." },
  { id: "stufe", name: "Maße aufrunden auf", standard: 0.05, min: 0.01, max: 0.1, hilfe: "Eckige Durchbrüche werden auf dieses Maß aufgerundet, runde auf ganze Zentimeter." },
  { id: "zusammen", name: "Zusammenfassen bis Abstand", standard: 0.1, min: 0, max: 0.5, hilfe: "Liegen zwei Durchbrüche näher beieinander, wird daraus einer." },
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
  const r = (medium, dn) => radius(medium, dn, daemmungVon(regeln, medium)), unter = (gid) => sort[sort.findIndex((g) => g.id === gid) - 1];
  const hatHoehen = (e) => e.punkte.some((q) => q.length > 2 && q[2] != null);
  // Trifft die Leitung die Wand schräg, wird das Loch breiter
  const schraeg = (e, w, q) => {
    let best = { d: Infinity, f: 1 }; const wl = abstand(w.a, w.b) || 1;
    for (let i = 1; i < e.punkte.length; i++) { const a = e.punkte[i - 1], b = e.punkte[i], l = abstand(a, b); if (l < 0.002) continue; const d = lot(a, b, q).d; if (d < best.d) best = { d, f: Math.abs(((b[0] - a[0]) * (w.b[1] - w.a[1]) - (b[1] - a[1]) * (w.b[0] - w.a[0])) / (l * wl)), l }; }
    const sin = Math.max(best.f, 0.3); return { quer: 1 / sin, versatz: (w.dicke * Math.sqrt(1 - sin * sin)) / sin / 2 };
  };
  const wand = (e, w, q, z, dn, gid) => { const x = r(e.medium, dn), k = schraeg(e, w, q); aus.push({ art: "wand", geschoss: gid, wand: w.id, p: [q[0], q[1]], z, bx: x * k.quer + k.versatz, by: x, el: e.id, medium: e.medium }); };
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

// --- Mit dem Projekt abgleichen: Nummern, Freigaben und Notizen bleiben erhalten.
// Liefert { neu, geaendert, gleich, entfernt, entfallen } als Listen von Nummern. opt.probe: nur zählen, nichts ändern.
export function abgleichen(p, opt = {}) {
  if (opt.probe) p = JSON.parse(JSON.stringify(p));
  const will = opt.geschosse && new Set(opt.geschosse), erg = { neu: [], geaendert: [], gleich: [], entfernt: [], entfallen: [] }, soll = ermitteln(p, opt);
  const alt = new Set(geplante(p).filter((e) => e.auto && (!will || will.has(e.geschoss)))), noch = [];
  // Zuerst die nächstliegenden Paare, damit benachbarte Durchbrüche ihre Nummern nicht tauschen
  const paare = soll.flatMap((s) => [...alt].filter((a) => a.art === s.art && a.geschoss === s.geschoss && (a.wand || null) === s.wand).map((a) => ({ s, a, d: Math.hypot(abstand(a.p, s.p), (a.z || 0) - (s.z || 0)), els: s.els.some((i) => (a.els || []).includes(i)) })))
    .filter((x) => x.d < (x.els ? 1.5 : 0.25)).sort((x, y) => x.d - y.d);
  const fertig = new Set();
  for (const { s, a } of paare) {
    if (fertig.has(s) || !alt.has(a)) continue;
    fertig.add(s); alt.delete(a); const war = a.entfallen; delete a.entfallen;
    // Von Hand gesetzte Maße bleiben, solange die Leitungen hineinpassen
    const passtNoch = a.fest && Math.abs(a.p[0] - s.p[0]) < 0.02 && Math.abs(a.p[1] - s.p[1]) < 0.02 && Math.abs((a.z || 0) - (s.z || 0)) < 0.02 && a.breite >= s.breite - 0.001 && a.hoehe >= s.hoehe - 0.001;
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
export function naechsteNr(p, art, gid) {
  const g = geschossVon(p, gid) || {}, vor = `${ARTEN[art].kurz}-${String(g.kurz || g.name || "").replace(/[\s.]/g, "")}-`, n = geplante(p).map((e) => (String(e.nr).startsWith(vor) ? +String(e.nr).slice(vor.length) || 0 : 0));
  return vor + String(Math.max(0, ...n) + 1).padStart(2, "0");
}
export function einfuegen(p, felder) {
  const e = neuesElement("durchbruch", { ...felder, nr: felder.nr || naechsteNr(p, felder.art, felder.geschoss) });
  p.elemente.push(e); return e;
}
// Von Hand an eine Stelle setzen: in der Wand unter dem Punkt, sonst in der Decke darüber
export function vonHand(p, gid, q, { breite = 0.2, hoehe = 0.2, uk = 0.3, form = "eckig" } = {}) {
  const w = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid).map((e) => ({ e, l: lot(e.a, e.b, q) })).filter((x) => x.l.d <= x.e.dicke / 2 + 0.05).sort((a, b) => a.l.d - b.l.d)[0], h = form === "rund" ? breite : hoehe;
  const e = einfuegen(p, w ? { art: "wand", geschoss: gid, wand: w.e.id, p: [rund(w.l.p[0]), rund(w.l.p[1])], z: rund(uk + h / 2, 3), winkel: rund((Math.atan2(w.e.b[1] - w.e.a[1], w.e.b[0] - w.e.a[0]) * 180) / Math.PI, 2), tiefe: w.e.dicke, form, breite, hoehe: h, els: [], medien: [] }
    : { art: "decke", geschoss: gid, wand: null, p: [rund(q[0]), rund(q[1])], z: null, winkel: 0, tiefe: bauAus((p.einstellungen || {}).routing).decke, form, breite, hoehe: h, els: [], medien: [] });
  return e.id;
}

// --- Texte
export const unterkante = (e) => (e.art === "wand" ? e.z - (e.form === "rund" ? e.breite : e.hoehe) / 2 : null);

// Liste für Fenster und Excel, nach Geschoss und Nummer
export function liste(p) {
  const nachId = new Map(p.elemente.map((e) => [e.id, e])), reihe = geschosseSortiert(p).map((g) => g.id), bau = bauAus((p.einstellungen || {}).routing);
  return geplante(p).sort((a, b) => reihe.indexOf(a.geschoss) - reihe.indexOf(b.geschoss) || String(a.nr).localeCompare(String(b.nr), "de", { numeric: true })).map((e) => {
    const g = geschossVon(p, e.geschoss), w = nachId.get(e.wand), raum = raumBei(p, e.geschoss, e.p) || (w && [1, -1].map((v) => { const a = (e.winkel * Math.PI) / 180, d = (w.dicke / 2 + 0.1) * v; return raumBei(p, e.geschoss, [e.p[0] - Math.sin(a) * d, e.p[1] + Math.cos(a) * d]); }).find(Boolean));
    const leitungen = (e.els || []).map((i) => nachId.get(i)).filter(Boolean).map((x) => (x.typ === "strang" ? `Strang ${x.strang} DN ${x.dnFest ? x.dn : x.dnBerechnet || x.dn}` : `${MEDIEN[x.medium].kurz} DN ${dnBei(x, stationNah(x, e.p))}`));
    const uk = unterkante(e), unten = e.art === "decke" ? g.z + g.hoehe - bau.aufbau - bau.decke : e.art === "boden" ? g.z - bau.aufbau - bau.decke : g.z + uk;
    return { e, id: e.id, nr: e.nr, geschoss: g.name, raum: raum ? [raum.nr, raum.name].filter(Boolean).join(" ") : "", art: ARTEN[e.art].name, bauteil: e.art === "wand" ? (w ? (w.art === "innen" ? "Innenwand" : "Außenwand") : "Wand fehlt") : e.art === "boden" ? "Bodenplatte" : "Decke", masse: dbMasse(e), lage: dbLage(e), uk, ukAbs: rund(unten, 3), leitungen: [...new Set(leitungen)], gewerke: [...new Set((e.medien || []).map((m) => MEDIEN[m].gewerk))], status: e.entfallen ? "entfällt" : STATUS[e.status] || e.status, notiz: e.notiz || "" };
  });
}
function stationNah(e, q) { let s = 0, best = [Infinity, 0]; for (let i = 1; i < e.punkte.length; i++) { const l = abstand(e.punkte[i - 1], e.punkte[i]), x = lot(e.punkte[i - 1], e.punkte[i], q), lang = Math.hypot(l, punktZ(e, e.punkte[i]) - punktZ(e, e.punkte[i - 1])); if (x.d < best[0]) best = [x.d, s + x.t * lang]; s += lang; } return best[1]; }
// Tabelle für Excel: [Blattname, Zeilen], Maße in cm und m
export function tabelle(p) {
  const G = { abwasser: "Entwässerung", trinkwasser: "Trinkwasser", heizung: "Heizung" };
  return ["Durchbrüche", [["Nr.", "Geschoss", "Raum", "Art", "Bauteil", "Form", "Breite / Ø (cm)", "Höhe / Länge (cm)", "Tiefe (cm)", "UK über Fußboden (m)", "UK über ±0,00 (m)", "Gewerk", "Leitungen", "Stand", "Bemerkung"],
    ...liste(p).map((z) => [z.nr, z.geschoss, z.raum, z.art, z.bauteil, z.e.form, rund(z.e.breite * 100, 1), z.e.form === "rund" ? null : rund(z.e.hoehe * 100, 1), rund(z.e.tiefe * 100, 1), z.uk == null ? null : rund(z.uk, 3), z.ukAbs, z.gewerke.map((x) => G[x]).join(", "), z.leitungen.join(", "), z.status, z.notiz])]];
}
