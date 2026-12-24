// =====================================================================
//  TGA-CAD – Bearbeiten: reine Rechenfunktionen auf dem Projekt (ohne Oberfläche, testbar)
//  Alle Funktionen ändern das übergebene Projekt direkt.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { MEDIEN, TOLERANZ, abstand, anschluesse, geschosseSortiert, geschoss, insWelt, lot, neueId, neuesElement, passt, pfeilVorschlag, rund, strangVerlauf } from "./modell.js";
import { breite } from "./schrift.js";
import { grenzen, leseWinkel, oeffnungLage, szene, textInhalt, wandUmriss } from "./szene.js";

const P = (q) => [rund(q[0]), rund(q[1]), ...(q.length > 2 ? [q[2]] : [])];
const nahe = (a, b) => abstand(a, b) <= TOLERANZ * 1.5;

// --- Leitungsweg mit Knick -------------------------------------------------------
// Weg von a nach b nur in 45°-Schritten. variante 0: erst gerade, dann 45° · 1: erst 45°, dann gerade · 2/3: rechtwinklig
export function knick(a, b, variante = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], ax = Math.abs(dx), ay = Math.abs(dy), e = 0.003;
  if (ax < e || ay < e || Math.abs(ax - ay) < e) return [a, b];
  if (variante === 2) return [a, [b[0], a[1]], b];
  if (variante === 3) return [a, [a[0], b[1]], b];
  const d = Math.min(ax, ay), sx = Math.sign(dx), sy = Math.sign(dy);
  const m = variante === 1 ? [a[0] + sx * d, a[1] + sy * d] : [b[0] - sx * d, b[1] - sy * d];
  return [a, m, b];
}
// Überflüssige Punkte (doppelt oder auf gerader Linie) entfernen
export function bereinigen(punkte) {
  const l = punkte.filter((q, i) => !i || abstand(q, punkte[i - 1]) > 0.001 || (q[2] ?? null) !== (punkte[i - 1][2] ?? null));
  return l.filter((q, i) => {
    if (!i || i === l.length - 1 || q.length > 2) return true;
    const a = l[i - 1], b = l[i + 1], k = (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]), s = (q[0] - a[0]) * (b[0] - q[0]) + (q[1] - a[1]) * (b[1] - q[1]);
    return Math.abs(k) > 1e-6 || s < 0;
  }).map(P);
}
// Parallele im Abstand d (links positiv), Ecken auf Gehrung
export function versetzt(pk, d) {
  if (!d) return pk.map((q) => [...q]);
  const r = []; for (let i = 1; i < pk.length; i++) { const l = abstand(pk[i], pk[i - 1]) || 1; r.push([(pk[i][0] - pk[i - 1][0]) / l, (pk[i][1] - pk[i - 1][1]) / l]); }
  return pk.map((q, i) => {
    const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i)], na = [-a[1], a[0]], nb = [-b[1], b[0]], m = [na[0] + nb[0], na[1] + nb[1]], l2 = (m[0] * m[0] + m[1] * m[1]) / 2;
    const f = l2 < 0.1 ? 0 : d / l2;
    return P(f ? [q[0] + m[0] * f, q[1] + m[1] * f] : [q[0] + nb[0] * d, q[1] + nb[1] * d]);
  });
}

// --- Verschieben, Drehen, Spiegeln: angeschlossene Leitungen kommen mit --------------------------
const PUNKTFELDER = { wand: ["a", "b"], gegenstand: ["p"], strang: ["p"], durchbruch: ["p"], schnitt: ["a", "b"], text: ["p", "ziel"], mass: ["lage"], raum: ["textLage"] };
const LISTENFELDER = { leitung: "punkte", linie: "punkte", mass: "punkte", raum: "umriss", bereich: "umriss" };
function anwenden(e, fn, dreh, spiegel) {
  for (const f of PUNKTFELDER[e.typ] || []) if (e[f]) e[f] = P(fn(e[f]));
  const l = LISTENFELDER[e.typ]; if (l) e[l] = e[l].map((q) => P([...fn(q), ...q.slice(2)]));
  if (spiegel && (e.typ === "gegenstand")) { e.spiegel = !e.spiegel; e.drehung = (((-(e.drehung || 0)) % 360) + 360) % 360; }
  if (dreh && (e.typ === "gegenstand" || e.typ === "text")) e.drehung = ((((e.drehung || 0) + dreh) % 360) + 360) % 360;
  if (dreh && e.typ === "text") e.drehung = leseWinkel(e.drehung);
  if (dreh && e.typ === "mass") e.winkel = ((e.winkel || 0) + dreh) % 180;
}
// opt: { dreh: Grad, spiegel: true, loesen: true (Anschlüsse nicht mitnehmen) }
export function transformieren(p, ids, fn, opt = {}) {
  const set = new Set(ids), M = p.massstab, senkrecht = buendeln(p);
  // Steigstränge stehen senkrecht: gleicher Strang wandert in allen Geschossen mit
  if (!opt.loesen) for (const e of p.elemente) if (set.has(e.id) && e.typ === "strang" && e.strang) for (const s of strangVerlauf(p, e.strang)) if (s.medium === e.medium && nahe(s.p, e.p)) set.add(s.id);
  const bewegt = p.elemente.filter((e) => set.has(e.id)), halt = []; // Punkte, an denen andere Leitungen hängen können
  for (const e of bewegt) for (const a of anschluesse(e, M)) halt.push({ g: e.geschoss, m: a.medium, p: a.p });
  const rohre = bewegt.filter((e) => e.typ === "leitung").map((e) => ({ ...e, punkte: e.punkte.map((q) => [...q]) }));
  const haengt = (e, q) => halt.some((h) => h.g === e.geschoss && passt(h.m, e.medium) && nahe(h.p, q))
    || rohre.some((r) => r.geschoss === e.geschoss && passt(r.medium, e.medium) && r.punkte.some((_, i) => i && lot(r.punkte[i - 1], r.punkte[i], q).d <= TOLERANZ * 1.5));
  const vorher = opt.loesen ? [] : p.elemente.filter((e) => e.typ === "leitung").map((e) => ({ e, alt: e.punkte.map((q) => [...q]) }));
  if (!opt.loesen) for (const e of p.elemente) {
    if (set.has(e.id)) continue;
    if (e.typ === "leitung") {
      const n = e.punkte.length, enden = [[0, 1, 2], [n - 1, n - 2, n - 3]].filter(([i]) => haengt(e, e.punkte[i]));
      if (enden.length === 2 && n === 2) { e.punkte = e.punkte.map((q) => P([...fn(q), ...q.slice(2)])); delete e.abschnitte; continue; }
      for (const [i] of enden) endeSetzen(e, i, fn(e.punkte[i]), enden.length === 2 && n === 3);
    } else if (e.typ === "gegenstand" && (KATALOG[e.art] || {}).inLeitung && rohre.some((r) => r.geschoss === e.geschoss && r.punkte.some((_, i) => i && lot(r.punkte[i - 1], r.punkte[i], e.p).d <= TOLERANZ))) anwenden(e, fn, opt.dreh, false);
    else if (e.typ === "text" && set.has(e.bezug)) anwenden(e, fn, 0, false);
  }
  abzweigeNachziehen(vorher, set);
  for (const e of bewegt) { anwenden(e, fn, opt.dreh, opt.spiegel); delete e.abschnitte; }
  for (const [e, z] of senkrecht) e.punkte = e.punkte.flatMap((q, i) => z[i].map((h) => (h == null ? [q[0], q[1]] : [q[0], q[1], h])));
  return p;
}
// Senkrechte Stücke (gleiches x, y, andere Höhe) zählen beim Bewegen als ein Punkt. Liefert je Leitung die Höhen der Punkte.
function buendeln(p) {
  const aus = new Map();
  for (const e of p.elemente) {
    if (e.typ !== "leitung" || !e.punkte.some((q, i) => i && abstand(q, e.punkte[i - 1]) < 1e-4)) continue;
    const pts = [], z = [];
    for (const q of e.punkte) { const n = pts.length - 1; if (n >= 0 && abstand(pts[n], q) < 1e-4) z[n].push(q[2]); else { pts.push([...q]); z.push([q[2]]); } }
    if (pts.length < 2) continue; // rein senkrecht: beide Punkte gehen als Enden mit
    e.punkte = pts; aus.set(e, z);
  }
  return aus;
}
// Setzt ein Leitungsende um und nimmt den Nachbarpunkt quer mit, damit die Leitung gerade bleibt
function endeSetzen(e, i, z, nurEnde = false) {
  const n = e.punkte.length, vor = i ? -1 : 1, j = i + vor, k = j + vor, q = e.punkte[i], nb = e.punkte[j];
  if (n > 2 && !nurEnde) {
    const l = abstand(q, nb) || 1, u = [(nb[0] - q[0]) / l, (nb[1] - q[1]) / l], d = [z[0] - q[0], z[1] - q[1]], w = d[0] * u[0] + d[1] * u[1], quer = [d[0] - u[0] * w, d[1] - u[1] * w];
    const r = e.punkte[k], v = [r[0] - nb[0], r[1] - nb[1]], vl = Math.hypot(...v) || 1, sin = Math.abs(u[0] * v[1] - u[1] * v[0]) / vl;
    if (sin > 0.3 && Math.hypot(...quer) > 1e-6) { // entlang der nächsten Strecke schieben
      const nq = [-u[1], u[0]], t = (quer[0] * nq[0] + quer[1] * nq[1]) / ((v[0] * nq[0] + v[1] * nq[1]) / vl);
      e.punkte[j] = P([nb[0] + (v[0] / vl) * t, nb[1] + (v[1] / vl) * t, ...nb.slice(2)]);
    }
  }
  e.punkte[i] = P([...z, ...q.slice(2)]); delete e.abschnitte;
}
// Hat sich eine Leitung mitgezogen verformt, bleiben ihre Abzweige daran hängen (auch über mehrere Leitungen hinweg)
function abzweigeNachziehen(vorher, fest) {
  const anders = ({ e, alt }) => e.punkte.some((q, i) => !nahe(q, alt[i])), reihe = vorher.filter((x) => !fest.has(x.e.id) && anders(x)), fertig = new Set(reihe);
  while (reihe.length) {
    const h = reihe.shift(), neu = h.e.punkte;
    for (const x of vorher) {
      if (x === h || fertig.has(x) || fest.has(x.e.id) || x.e.geschoss !== h.e.geschoss || !passt(x.e.medium, h.e.medium)) continue;
      for (const i of [0, x.alt.length - 1]) {
        const q = x.alt[i], ecke = h.alt.findIndex((a) => nahe(a, q));
        let ziel = ecke >= 0 ? neu[ecke] : null;
        if (!ziel) for (let s = 1; s < h.alt.length && !ziel; s++) if (lot(h.alt[s - 1], h.alt[s], q).d <= TOLERANZ * 1.5) {
          const l = lot(neu[s - 1], neu[s], q); ziel = [neu[s - 1][0] + (neu[s][0] - neu[s - 1][0]) * l.t, neu[s - 1][1] + (neu[s][1] - neu[s - 1][1]) * l.t];
        }
        if (ziel && !nahe(ziel, q)) { endeSetzen(x.e, i, ziel.slice(0, 2)); if (!fertig.has(x)) { fertig.add(x); reihe.push(x); } }
      }
    }
  }
}
export const verschieben = (p, ids, dx, dy, opt) => transformieren(p, ids, (q) => [q[0] + dx, q[1] + dy], opt);
export function drehen(p, ids, grad, um) {
  const c = um || schwerpunkt(p, ids), w = (grad * Math.PI) / 180, C = Math.cos(w), S = Math.sin(w);
  return transformieren(p, ids, (q) => { const x = q[0] - c[0], y = q[1] - c[1]; return [c[0] + x * C - y * S, c[1] + x * S + y * C]; }, { dreh: grad });
}
export function spiegeln(p, ids) { const c = schwerpunkt(p, ids); return transformieren(p, ids, (q) => [2 * c[0] - q[0], q[1]], { spiegel: true }); }
export function schwerpunkt(p, ids) {
  const l = p.elemente.filter((e) => ids.has ? ids.has(e.id) : ids.includes(e.id));
  if (l.length === 1 && l[0].p) return l[0].p;
  const q = l.flatMap((e) => (e.p ? [e.p] : e.punkte || e.umriss || (e.a ? [e.a, e.b] : [])));
  if (!q.length) return [0, 0];
  const x = q.map((a) => a[0]), y = q.map((a) => a[1]);
  return [rund((Math.min(...x) + Math.max(...x)) / 2), rund((Math.min(...y) + Math.max(...y)) / 2)];
}
// Leitung mit Höhen anheben oder absenken. Senkrechte Stücke an den Enden behalten ihren Anschluss.
export function hoeheAendern(p, id, dz) {
  const e = p.elemente.find((x) => x.id === id); if (!e || e.typ !== "leitung") return p;
  const l = e.punkte, n = l.length, fest = (i, j) => n > 2 && abstand(l[i], l[j]) < 1e-4;
  const a = fest(0, 1), b = fest(n - 1, n - 2);
  e.punkte = l.map((q, i) => (q[2] == null || (i === 0 && a) || (i === n - 1 && b) ? q : [q[0], q[1], rund(q[2] + dz)]));
  delete e.abschnitte; return p;
}
// Einen einzelnen Punkt (Griff) versetzen
export function punktSetzen(p, id, feld, i, q) {
  const e = p.elemente.find((x) => x.id === id); if (!e) return p;
  if (i == null) e[feld] = P(q);
  else {
    const alt = [...e[feld][i]], hier = (j) => e[feld][j] && abstand(e[feld][j], alt) < 1e-4, gruppe = [i];
    if (e.typ === "leitung") { for (let j = i - 1; hier(j); j--) gruppe.push(j); for (let j = i + 1; hier(j); j++) gruppe.push(j); } // senkrechtes Stück bleibt senkrecht
    for (const j of gruppe) e[feld][j] = P([q[0], q[1], ...e[feld][j].slice(2)]);
  }
  if (e.typ === "leitung") { e.punkte = e.punkte.length > 2 ? bereinigen(e.punkte) : e.punkte; delete e.abschnitte; }
  return p;
}
export function loeschen(p, ids) {
  const set = new Set(ids), weg = new Set();
  for (const e of p.elemente) if (set.has(e.id) || (e.bezug && set.has(e.bezug)) || (e.wand && set.has(e.wand))) weg.add(e.id);
  p.elemente = p.elemente.filter((e) => !weg.has(e.id));
  return weg.size;
}
// Kopie der Auswahl (auch in ein anderes Geschoss). Liefert die neuen Ids. Stränge bekommen eine neue Nummer, außer beim Geschosswechsel.
export function kopieren(p, elemente, dx = 0, dy = 0, gid = null) {
  const karte = new Map(), neu = [], nummern = new Map();
  if (!gid) elemente = mitStrang(p, elemente);
  for (const e of elemente) {
    const k = JSON.parse(JSON.stringify(e)); k.id = neueId(); karte.set(e.id, k.id); delete k.abschnitte; delete k.dnBerechnet; delete k.berechnet;
    if (gid) k.geschoss = gid;
    if (k.typ === "strang" && (!gid || gid === e.geschoss)) { if (!nummern.has(e.strang)) nummern.set(e.strang, naechsterStrang(p, e.medium, [...nummern.values()])); k.strang = nummern.get(e.strang); }
    anwenden(k, (q) => [q[0] + dx, q[1] + dy]); neu.push(k);
  }
  for (const k of neu) { if (k.bezug) { if (karte.has(k.bezug)) k.bezug = karte.get(k.bezug); else if (gid) { k.text = textInhalt(p, k); k.vorlage = ""; k.bezug = null; } } if (k.wand) { if (!karte.has(k.wand)) k.weg = true; else k.wand = karte.get(k.wand); } }
  const ok = neu.filter((k) => !k.weg); p.elemente.push(...ok);
  return ok.map((k) => k.id);
}

// Ein Steigstrang ist ein Rohr durchs ganze Haus: Teile in den anderen Geschossen an derselben Stelle kommen mit (samt Beschriftung)
function mitStrang(p, elemente) {
  const da = new Set(elemente.map((e) => e.id)), mehr = [];
  for (const e of elemente) if (e.typ === "strang") for (const x of p.elemente) if (x.typ === "strang" && x.strang === e.strang && !da.has(x.id) && nahe(x.p, e.p)) { da.add(x.id); mehr.push(x, ...p.elemente.filter((t) => t.bezug === x.id && !da.has(t.id) && da.add(t.id))); }
  return [...elemente, ...mehr];
}

// --- Geschoss übertragen --------------------------------------------------------------
// Gleiche Geschosse nur einmal planen: Inhalt von „von“ in die Geschosse „nach“. was: Teilmenge von UEBERTRAGEN, ersetzen: dort vorher leeren.
// Steigstränge, die es dort schon gibt, bleiben. → { neu: Anzahl, doppelt: Anzahl schon vorhandener, ausgelassener Teile }
export const UEBERTRAGEN = { gegenstand: "Gegenstände", leitung: "Leitungen", strang: "Steigstränge", text: "Beschriftungen", mass: "Maßketten", bereich: "Schächte und Bereiche", linie: "Linien" };
export function geschossUebertragen(p, von, nach, was = Object.keys(UEBERTRAGEN), opt = {}) {
  const typen = new Set(was.filter((t) => UEBERTRAGEN[t])), erg = { neu: 0, doppelt: 0 }, quelle = p.elemente.filter((e) => e.geschoss === von && typen.has(e.typ));
  const ort = (e) => JSON.stringify([e.typ, e.art, e.medium, e.p, e.punkte, e.umriss, e.bezug ? null : e.text]);
  for (const gid of nach) {
    if (gid === von || !geschoss(p, gid)) continue;
    if (opt.ersetzen) loeschen(p, p.elemente.filter((e) => e.geschoss === gid && typen.has(e.typ) && e.typ !== "strang").map((e) => e.id));
    const dort = p.elemente.filter((e) => e.geschoss === gid), da = new Set(dort.map(ort)), straenge = new Set(dort.filter((e) => e.typ === "strang").map((e) => e.strang)), weg = new Set();
    for (const e of quelle) if (e.typ === "strang" ? straenge.has(e.strang) : da.has(ort(e)) && !e.bezug) weg.add(e.id);
    const nimm = quelle.filter((e) => !weg.has(e.id) && !(e.bezug && (weg.has(e.bezug) || !quelle.some((x) => x.id === e.bezug))));
    erg.doppelt += weg.size; erg.neu += kopieren(p, nimm, 0, 0, gid).length;
  }
  return erg;
}

// --- Steigstränge ------------------------------------------------------------------
export function naechsterStrang(p, medium, mehr = []) {
  const kurz = medium === "lu" ? "LÜ" : MEDIEN[medium].kurz, da = new Set([...p.elemente.filter((e) => e.typ === "strang").map((e) => e.strang), ...mehr]);
  for (let i = 1; ; i++) if (!da.has(kurz + " " + i)) return kurz + " " + i;
}
// Strang in weitere Geschosse übernehmen: ziele = [{ geschoss, pfeil }]
export function strangUebernehmen(p, id, ziele) {
  const e = p.elemente.find((x) => x.id === id), neu = [];
  for (const z of ziele) {
    const da = p.elemente.find((x) => x.typ === "strang" && x.strang === e.strang && x.geschoss === z.geschoss);
    if (da) { da.pfeil = z.pfeil; continue; }
    const k = neuesElement("strang", { geschoss: z.geschoss, medium: e.medium, layer: e.layer, strang: e.strang, p: [e.p[0], e.p[1]], dn: e.dn, pfeil: z.pfeil });
    p.elemente.push(k); neu.push(k.id);
    autoBeschriften(p, k.geschoss, { ids: [k.id] });
  }
  return neu;
}
// Vorschlag je Geschoss: zwischen den Enden „geht durch“, oben und unten passend
export function strangVorschlaege(p, e) {
  const l = geschosseSortiert(p), i = l.findIndex((g) => g.id === e.geschoss), aus = [];
  let pf = e.pfeil;
  for (let k = i + 1; k < l.length; k++) { pf = pfeilVorschlag(pf, "oben"); const da = strangVerlauf(p, e.strang).find((x) => x.geschoss === l[k].id); aus.push({ geschoss: l[k].id, pfeil: da ? da.pfeil : pf, da: !!da }); }
  pf = e.pfeil;
  for (let k = i - 1; k >= 0; k--) { pf = pfeilVorschlag(pf, "unten"); const da = strangVerlauf(p, e.strang).find((x) => x.geschoss === l[k].id); aus.unshift({ geschoss: l[k].id, pfeil: da ? da.pfeil : pf, da: !!da }); }
  return aus;
}

// --- Automatisch beschriften --------------------------------------------------------
// Jede Leitung (längste gerade Strecke), jeder Strang, die noch keine Beschriftung haben. Weicht vorhandenen Texten aus.
export function autoBeschriften(p, gid, opt = {}) {
  const nur = opt.ids ? new Set(opt.ids) : null, mm = p.massstab / 1000, h = opt.hoehe || 2.5, hat = new Set(p.elemente.filter((e) => e.typ === "text" && e.bezug).map((e) => e.bezug));
  const sicht = new Set(p.layer.filter((l) => l.sichtbar).map((l) => l.id)), kasten = [], texte = [], neu = []; // texte zählen beim Ausweichen doppelt
  const box = (x, y, w, len, hh) => { const c = Math.abs(Math.cos((w * Math.PI) / 180)), s = Math.abs(Math.sin((w * Math.PI) / 180)); const bx = (len * c + hh * s) / 2, by = (len * s + hh * c) / 2; return [x - bx, y - by, x + bx, y + by]; };
  for (const t of szene(p, gid)) if (t.t) texte.push(box(t.x, t.y, t.w, breite(t.t, t.h / 0.72) + 0.8 * mm, t.h * 1.2));
  for (const e of p.elemente) if (e.geschoss === gid && e.typ === "gegenstand") { // nicht über Gegenstände schreiben
    const k = KATALOG[e.art] || {}, b = e.breite || k.breite || 0.3, t = e.tiefe || k.tiefe || 0.3, q = [[-b / 2, 0], [b / 2, 0], [b / 2, t], [-b / 2, t]].map((x) => insWelt(e, x)), x = q.map((r) => r[0]), y = q.map((r) => r[1]);
    kasten.push([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]);
  }
  for (const e of p.elemente) if (e.geschoss === gid && e.typ === "strang") kasten.push([e.p[0] - 1.8 * mm, e.p[1] - 1.8 * mm, e.p[0] + 1.8 * mm, e.p[1] + 1.8 * mm]);
  const waende = p.elemente.filter((e) => e.geschoss === gid && e.typ === "wand");
  const strecken = [...p.elemente.filter((e) => e.geschoss === gid && e.typ === "leitung").flatMap((e) => e.punkte.slice(1).map((q, i) => [e.punkte[i], q])),
    ...waende.flatMap((w) => { const u = wandUmriss(w, waende); return u.map((q, i) => [q, u[(i + 1) % 4]]); })];
  const beruehrt = (k, c) => k[0] < c[2] && k[2] > c[0] && k[1] < c[3] && k[3] > c[1];
  const stoert = (c) => texte.filter((k) => beruehrt(k, c)).length * 6 + kasten.filter((k) => beruehrt(k, c)).length * 2
    + strecken.filter(([u, v]) => (u[0] > c[0] || v[0] > c[0]) && (u[0] < c[2] || v[0] < c[2]) && (u[1] > c[1] || v[1] > c[1]) && (u[1] < c[3] || v[1] < c[3]) && schneidetBox(u, v, c)).length;
  // stellen: direkt an der Leitung. punkte: von dort aus geht eine Hinweislinie ins Freie, wenn es an der Leitung zu eng ist
  const rein = (e, vorlage, stellen, punkte) => {
    const probe = neuesElement("text", { geschoss: gid, bezug: e.id, vorlage, hoehe: h, p: [0, 0] });
    let best = null;
    const nimm = (s, n, c) => { if (!best || n < best.n) best = { ...s, b: c, n }; };
    const kastenBei = (s) => { probe.p = s.p; probe.ziel = s.ziel; const z = textInhalt(p, probe).split("\n"), len = Math.max(...z.map((t) => breite(t, (h * mm) / 0.72))) + 0.8 * mm; return [box(s.p[0], s.p[1], s.w, len, h * mm * (1.2 + (z.length - 1) * 1.45)), len]; };
    for (const s of stellen) { const [c, len] = kastenBei(s), n = stoert(c) + (s.malus || 0) + (s.l && len > s.l ? 1.5 : 0); nimm(s, n, c); if (n <= (s.malus || 0)) break; }
    for (let r = 7; best && r <= 31 && best.n > 0.8 + r * 0.05; r += 4) for (const q of punkte) for (let g = 0; g < 12; g++) {
      const w = (g * Math.PI) / 6 + 0.26, s = { p: [q[0] + Math.cos(w) * r * 1.5 * mm, q[1] + Math.sin(w) * r * mm], w: 0, ziel: q }, grund = 0.8 + r * 0.05;
      if (grund >= best.n) break;
      const [c] = kastenBei(s);
      if (q[0] > c[0] && q[0] < c[2] && q[1] > c[1] && q[1] < c[3]) continue;
      nimm(s, grund + stoert(c) + texte.filter((k) => !(q[0] >= k[0] && q[0] <= k[2] && q[1] >= k[1] && q[1] <= k[3]) && schneidetBox(q, s.p, k)).length * 1.5 + strecken.filter(([u, v]) => kreuzen(q, s.p, u, v)).length * 0.3, c);
    }
    if (!best) return;
    const t = neuesElement("text", { geschoss: gid, bezug: e.id, vorlage, hoehe: h, p: P(best.p), drehung: best.w, ...(best.ziel ? { ziel: P(best.ziel) } : {}) });
    p.elemente.push(t); texte.push(best.b); neu.push(t.id);
    if (best.ziel) strecken.push([best.ziel, best.p]);
  };
  // Erst die mit wenig Ausweichplatz: Stränge, dann kurze Leitungen
  const laengste = (e) => (e.typ === "leitung" ? Math.max(...e.punkte.slice(1).map((q, i) => abstand(e.punkte[i], q))) : 0);
  for (const e of p.elemente.filter((x) => ["strang", "leitung", "durchbruch"].includes(x.typ)).sort((x, y) => laengste(x) - laengste(y))) {
    if (e.geschoss !== gid || !sicht.has(e.layer) || hat.has(e.id) || (nur && !nur.has(e.id))) continue;
    if (e.typ === "leitung") {
      const st = e.punkte.slice(1).map((b, i) => ({ a: e.punkte[i], b, l: abstand(e.punkte[i], b) })).sort((x, y) => y.l - x.l);
      if (!st.length || st[0].l < (opt.min ?? 0.6)) continue;
      const stellen = st.slice(0, 3).flatMap((s, r) => [0.5, 0.3, 0.7, 0.15, 0.85].flatMap((f, fi) => [1, -1].map((v, vi) => {
        const w = leseWinkel((Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) * 180) / Math.PI), n = [-Math.sin((w * Math.PI) / 180), Math.cos((w * Math.PI) / 180)], d = v * h * mm * 0.95;
        return { p: [s.a[0] + (s.b[0] - s.a[0]) * f + n[0] * d, s.a[1] + (s.b[1] - s.a[1]) * f + n[1] * d], w: rund(w, 1), l: s.l, malus: r * 0.6 + fi * 0.1 + vi * 0.05 }; })));
      rein(e, e.gefaelle && MEDIEN[e.medium].gewerk === "abwasser" && e.medium !== "lu" ? "{kurz} DN {dn}  {gefaelle}" : "{kurz} DN {dn}", stellen, st.slice(0, 2).flatMap((s) => [0.5, 0.25, 0.75].map((f) => [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f])));
    } else if (e.typ === "durchbruch") { const q = e.art === "wand" ? e.p : [e.p[0] + e.breite / 2, e.p[1] + e.hoehe / 2]; rein(e, "{nr}\n{masse}\n{lage}", [[13, 9], [-13, 9], [13, -9], [-13, -9]].map(([x, y], i) => ({ p: [q[0] + x * mm, q[1] + y * mm], w: 0, ziel: q, malus: i * 0.1 })), [q]); }
    else if (e.typ === "strang") rein(e, "{strang}  DN {dn}", [[11, -3.2], [-11, 3.2], [11, 0.5], [-12, -8], [12, 9.5]].map(([x, y], i) => ({ p: [e.p[0] + x * mm, e.p[1] + y * mm], w: 0, malus: i * 0.1 })), [e.p]);
  }
  return neu;
}
function kreuzen(a, b, c, d) { // ohne Berührung an den Enden
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9;
}
function schneidetBox(a, b, k) {
  let t0 = 0, t1 = 1; const d = [b[0] - a[0], b[1] - a[1]];
  for (const [q, r] of [[-d[0], a[0] - k[0]], [d[0], k[2] - a[0]], [-d[1], a[1] - k[1]], [d[1], k[3] - a[1]]]) { if (Math.abs(q) < 1e-12) { if (r < 0) return false; } else { const t = r / q; if (q < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); if (t0 > t1) return false; } }
  return true;
}

// --- Automatische Maßketten ------------------------------------------------------------
// Außenmaße: je Seite eine Kette mit Öffnungen/Wandecken und davor das Gesamtmaß
export function autoMasse(p, gid, seiten = ["unten", "links"]) {
  const mm = p.massstab / 1000, waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid);
  if (!waende.length) return [];
  const ecken = waende.flatMap((w) => wandUmriss(w, waende)), xs = ecken.map((q) => q[0]), ys = ecken.map((q) => q[1]);
  const B = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], neu = [];
  p.elemente = p.elemente.filter((e) => !(e.typ === "mass" && e.geschoss === gid && e.auto && seiten.includes(e.auto)));
  for (const s of seiten) {
    const quer = s === "unten" || s === "oben" ? 1 : 0, laengs = 1 - quer, kante = { unten: B[1], oben: B[3], links: B[0], rechts: B[2] }[s], raus = s === "unten" || s === "links" ? -1 : 1;
    const pk = [];
    for (const w of waende) {
      const u = wandUmriss(w, waende), k = u.map((q) => q[quer]), nah = raus < 0 ? Math.min(...k) - kante : kante - Math.max(...k);
      if (nah > 0.05) continue; // nur Wände an dieser Außenseite
      const parallel = Math.abs(w.a[quer] - w.b[quer]) < 0.05;
      if (!parallel) { for (const q of u) if (Math.abs(q[quer] - kante) < 0.05) pk.push([q[0], q[1]]); continue; } // Querwand: beide Kanten
      const m = u.map((q) => q[laengs]); pk.push(quer ? [Math.min(...m), kante] : [kante, Math.min(...m)], quer ? [Math.max(...m), kante] : [kante, Math.max(...m)]);
      for (const o of p.elemente) if (o.typ === "oeffnung" && o.wand === w.id) { const g = oeffnungLage(o, w); for (const x of [g.s0, g.s1]) { const q = g.auf(x, 0); pk.push(quer ? [q[0], kante] : [kante, q[1]]); } }
    }
    const l = pk.map(P).sort((a, b) => a[laengs] - b[laengs]).filter((q, i, a) => !i || q[laengs] - a[i - 1][laengs] > 0.005);
    if (l.length < 2) continue;
    const lage = (n) => { const v = kante + raus * n * mm; return quer ? [l[0][0], v] : [v, l[0][1]]; }, winkel = quer ? 0 : 90;
    if (l.length > 2) neu.push(neuesElement("mass", { geschoss: gid, auto: s, winkel, punkte: l, lage: P(lage(12)) }));
    neu.push(neuesElement("mass", { geschoss: gid, auto: s, winkel, punkte: [l[0], l[l.length - 1]], lage: P(lage(l.length > 2 ? 20 : 12)) }));
  }
  p.elemente.push(...neu);
  return neu.map((e) => e.id);
}
// Lage der gewählten Gegenstände/Stränge zu den nächsten Wänden, waagerecht und senkrecht
export function masseZuWand(p, ids, gid) {
  const mm = p.massstab / 1000, set = new Set(ids), waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid);
  const el = p.elemente.filter((e) => set.has(e.id) && e.p && ["gegenstand", "strang", "durchbruch"].includes(e.typ) && e.geschoss === gid);
  if (!el.length) return [];
  const c = schwerpunkt(p, el.map((e) => e.id)), neu = [];
  for (const a of [0, 1]) {
    const q = 1 - a, werte = [...new Set(el.map((e) => rund(e.p[a], 3)))].sort((x, y) => x - y);
    let li = -Infinity, re = Infinity;
    for (const w of waende) { const u = wandUmriss(w, waende); for (let i = 0; i < 4; i++) { const s = u[i], t = u[(i + 1) % 4]; if (Math.min(s[q], t[q]) > c[q] || Math.max(s[q], t[q]) < c[q] || Math.abs(s[q] - t[q]) < 1e-6) continue; const v = s[a] + ((t[a] - s[a]) * (c[q] - s[q])) / (t[q] - s[q]); if (v <= werte[0] + 0.001 && v > li) li = v; if (v >= werte[werte.length - 1] - 0.001 && v < re) re = v; } }
    const l = [...(Number.isFinite(li) ? [li] : []), ...werte, ...(Number.isFinite(re) ? [re] : [])].filter((v, i, x) => !i || v - x[i - 1] > 0.01);
    if (l.length < 2) continue;
    const grenze = Math.max(...el.map((e) => e.p[q])) + 14 * mm, basis = (v) => { const e = el.find((y) => Math.abs(y.p[a] - v) < 0.002); return e ? e.p[q] : c[q]; };
    neu.push(neuesElement("mass", { geschoss: gid, winkel: a ? 90 : 0, punkte: l.map((v) => P(a ? [basis(v), v] : [v, basis(v)])), lage: P(a ? [grenze, l[0]] : [l[0], grenze]) }));
  }
  p.elemente.push(...neu);
  return neu.map((e) => e.id);
}

// --- Geschosse ----------------------------------------------------------------------
export function geschossNeu(p, felder, kopieVon) {
  const g = { id: neueId("g"), name: "Geschoss", kurz: "G", z: 0, hoehe: 2.75, ...felder }; p.geschosse.push(g);
  if (kopieVon) kopieren(p, p.elemente.filter((e) => e.geschoss === kopieVon && ["wand", "oeffnung", "raum"].includes(e.typ)), 0, 0, g.id);
  return g.id;
}
export function geschossLoeschen(p, id) { if (p.geschosse.length < 2) return false; p.geschosse = p.geschosse.filter((g) => g.id !== id); p.elemente = p.elemente.filter((e) => e.geschoss !== id); p.hintergrund = p.hintergrund.filter((h) => h.geschoss !== id); return true; }
export const inhaltGrenzen = (p, gid) => grenzen(szene(p, gid, { alleLayer: true }), p.hintergrund.filter((h) => h.geschoss === gid && h.sichtbar !== false));
