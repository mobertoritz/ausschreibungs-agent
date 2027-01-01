// =====================================================================
//  TGA-CAD – Rohrarten und ihre Darstellung
//
//  Rohrart  = woraus das Rohr ist (Kupfer, HT …). Maße stehen in rechnen/werte.js (rohre), damit
//             Zeichnung, Berechnung und Materialliste dieselben Durchmesser benutzen.
//             Am Element: e.rohrart. Fehlt sie, gilt die Vorgabe des Gewerks aus
//             einstellungen.berechnung (rohr_aw, rohr_tw, rohr_hz), dieselbe wie im Fenster „Berechnen“.
//  Stil     = wie es gezeichnet wird. Jede Rohrart bringt einen mit (Id „rohr:kupfer“), eigene kommen dazu.
//             einstellungen.rohrdarstellung = { modus, farbe3d, mindest, stile: { [id]: Stil }, zuordnung: { [rohrart]: Stil-Id } }
//             Am Element: e.stil (geht vor der Zuordnung).
//  Modus    = einstrich | mehrstrich | dreid (schattiertes Rohr). Ein Stil mit art: "" folgt diesem Schalter.
//
//  Keine Oberfläche, keine Abhängigkeit von FreeCAD. szene.js holt sich hier das Planbild der Leitungen,
//  freecad-tga die Körper für die 3D-Ansicht (rohrkoerper).
// =====================================================================
import { bauElemente, gebaut, gebauteLeitungen } from "./abwasser-boegen.js";
import { MEDIEN, abstand, lot, neueId, passt, punktZ } from "./modell.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";

// farbe: Material. marke: Zeichen auf dem Einstrich. bogen: Radius / Außendurchmesser.
// muffe: Verbindung am Formstück [Breite / Außendurchmesser, Länge in m, beidseitig]
export const ROHRARTEN = {
  ht: { kurz: "HT", farbe: "#a3a9b0", marke: "", bogen: 0.8, muffe: [1.14, 0.06, false] },
  kg: { kurz: "KG", farbe: "#d9823b", marke: "quer", bogen: 0.8, muffe: [1.15, 0.07, false] },
  pe: { kurz: "PE", farbe: "#4a4f57", marke: "punkt", bogen: 0.9, muffe: [1.05, 0.015, true] },
  sml: { kurz: "SML", farbe: "#a4513f", marke: "quer2", bogen: 0.9, muffe: [1.1, 0.05, true] },
  silent: { kurz: "Schallschutz", farbe: "#8fa9bf", marke: "kreis", bogen: 0.8, muffe: [1.14, 0.06, false] },
  verbund: { kurz: "Verbund", farbe: "#e6e9ed", marke: "kreis", bogen: 1.6, muffe: [1.3, 0.03, true] },
  kupfer: { kurz: "Kupfer", farbe: "#d08a57", marke: "", bogen: 1.2, muffe: [1.12, 0.025, true] },
  edelstahl: { kurz: "Edelstahl", farbe: "#c3cbd4", marke: "schraeg", bogen: 1.2, muffe: [1.15, 0.03, true] },
  ppr: { kurz: "PP-R", farbe: "#7fb77e", marke: "punkt", bogen: 0.7, muffe: [1.35, 0.02, true] },
  cstahl: { kurz: "C-Stahl", farbe: "#8d96a1", marke: "schraeg2", bogen: 1.2, muffe: [1.15, 0.03, true] },
  stahl: { kurz: "Stahl", farbe: "#5f6670", marke: "quer", bogen: 1.0, muffe: [1.25, 0.02, true] },
};
export const MODI = { einstrich: "Einstrich", mehrstrich: "Mehrstrich", dreid: "3D-Rohr" };
export const MARKEN = { "": "keine", schraeg: "Schrägstrich", schraeg2: "zwei Schrägstriche", quer: "Querstrich", quer2: "zwei Querstriche", kreis: "Kreis", punkt: "Punkt", kurz: "Kurzname im Strich" };
const LINIEN = ["voll", "strich", "strichpunkt", "punkt"], FELD = { abwasser: "rohr_aw", trinkwasser: "rohr_tw", heizung: "rohr_hz" };
const FARBE = /^#[0-9a-f]{6}$/i;

// --- Rohrarten und Maße ---------------------------------------------------------
// „22x1“, „110x2,7“ → Außendurchmesser in mm
export const aussen = (bez, dn) => { const m = /^(\d+(?:,\d+)?)x/.exec(bez || ""); return m ? Number(m[1].replace(",", ".")) : Number(dn) || 15; };
const fuerGewerk = (r, gewerk) => (r.gewerke ? r.gewerke.includes(gewerk) : gewerk !== "abwasser"); // eigene Rohre aus der Werte-Datei gelten für Druckleitungen
export const rohrIds = (gewerk, W = WERTE_STANDARD) => Object.keys(W.rohre).filter((k) => W.rohre[k].reihe && fuerGewerk(W.rohre[k], gewerk));
/** Auswahl für ein Gewerk: [{ id, name, kurz, farbe, reihe: [{ dn, bez, da, di }] }] */
export const rohrarten = (gewerk) => rohrIds(gewerk).map((id) => ({ id, name: WERTE_STANDARD.rohre[id].name, ...ansehen(id), reihe: WERTE_STANDARD.rohre[id].reihe.map(([dn, bez, di]) => ({ dn, bez, da: aussen(bez, dn), di })) }));
const ansehen = (id) => { const r = ROHRARTEN[id] || {}; return { kurz: r.kurz || (WERTE_STANDARD.rohre[id] || {}).name || id, farbe: r.farbe || "#b8bec6" }; };
export const rohrVorgabe = (p, gewerk, W = WERTE_STANDARD) => {
  const v = ((p.einstellungen || {}).berechnung || {})[FELD[gewerk]];
  return v && (!W.rohre[v] || fuerGewerk(W.rohre[v], gewerk)) ? v : W[gewerk].rohr;
};
/** Rohrart eines Elements (Leitung oder Strang). Was nicht zum Gewerk passt, zählt nicht. */
export function rohrartVon(p, e, W = WERTE_STANDARD) {
  const g = MEDIEN[e.medium].gewerk;
  return e.rohrart && W.rohre[e.rohrart] && fuerGewerk(W.rohre[e.rohrart], g) ? e.rohrart : rohrVorgabe(p, g, W);
}
export const rohrName = (p, e) => (WERTE_STANDARD.rohre[rohrartVon(p, e)] || {}).name || rohrartVon(p, e);
/** Maß zu einer Nennweite: { dn, bez, da, di, da_ist } . Gibt es die Nennweite nicht, ist fehlt = true. */
export function rohrMass(art, dn, bez = "") {
  const reihe = (WERTE_STANDARD.rohre[art] || {}).reihe || [], r = (bez && reihe.find((x) => x[1] === bez)) || reihe.find((x) => x[0] === dn);
  if (r) return { dn, bez: r[1], da: aussen(r[1], dn), di: r[2] };
  return { dn, bez: /x/.test(bez) ? bez : "", da: aussen(bez, dn), di: null, fehlt: true };
}
/** Nächste lieferbare Nennweite (gleich oder größer), sonst die größte */
export function dnPassend(art, dn) { const l = ((WERTE_STANDARD.rohre[art] || {}).reihe || []).map((x) => x[0]); return l.length ? l.find((x) => x >= dn) ?? l[l.length - 1] : dn; }
const dnVon = (e) => (e.typ === "strang" && !e.dnFest && e.dnBerechnet) || e.dn;
const abschnitte = (e) => (e.dnFest ? [] : e.abschnitte || []);
/** Außendurchmesser in m an der Stelle s (nur Leitung) */
export function rohrAussen(p, e, s = 0) {
  const a = e.typ === "strang" ? (!e.dnFest && e.berechnet) || {} : abschnitte(e).find((x) => s >= x.von - 1e-6 && s <= x.bis + 1e-6) || {};
  return rohrMass(rohrartVon(p, e), a.dn || dnVon(e), a.rohr).da / 1000;
}

// Neue Rohrart: Nennweiten bleiben, wenn es sie gibt, sonst die nächstgrößere. Gerechnetes (l/s, m/s, Druck) gilt dann nicht mehr.
function umstellen(p, e, fn) {
  const alt = rohrartVon(p, e); fn(); const neu = rohrartVon(p, e);
  if (alt === neu) return { gleich: true };
  let groesser = false; delete e.material;
  const weite = (dn) => { const n = dnPassend(neu, dn); if (n !== dn) groesser = true; return n; }, kurz = (x) => { const dn = weite(x.dn), m = rohrMass(neu, dn); return { von: x.von, bis: x.bis, dn, rohr: m.bez, text: MEDIEN[e.medium].gewerk === "abwasser" ? "DN " + dn : m.bez }; };
  const gerechnet = !!(e.abschnitte || e.berechnet);
  if (e.abschnitte) e.abschnitte = e.abschnitte.map(kurz);
  if (e.berechnet) { e.berechnet = kurz(e.berechnet); e.dnBerechnet = e.berechnet.dn; }
  e.dn = weite(e.dn);
  return { groesser, gerechnet };
}
const zaehlen = (l) => ({ geaendert: l.filter((x) => !x.gleich).length, groesser: l.filter((x) => x.groesser).length, rechnen: l.some((x) => x.gerechnet) });
/** Rohrart an Leitungen und Strängen setzen ("" = Vorgabe). Stränge gelten in allen Geschossen. → { geaendert, groesser, rechnen, falsch } */
export function rohrartSetzen(p, ids, art) {
  const nr = new Set(ids), strang = new Set(p.elemente.filter((e) => nr.has(e.id) && e.typ === "strang" && e.strang).map((e) => e.strang)), aus = []; let falsch = 0;
  for (const e of p.elemente) {
    if (!(e.typ === "leitung" || e.typ === "strang") || !(nr.has(e.id) || (e.typ === "strang" && strang.has(e.strang)))) continue;
    if (art && !rohrIds(MEDIEN[e.medium].gewerk).includes(art)) { falsch++; continue; }
    aus.push(umstellen(p, e, () => { if (art) e.rohrart = art; else delete e.rohrart; }));
  }
  return { ...zaehlen(aus), falsch };
}
/** Vorgabe eines Gewerks: gilt für alles ohne eigene Rohrart */
export function rohrVorgabeSetzen(p, gewerk, art) {
  if (!rohrIds(gewerk).includes(art)) throw new Error("Diese Rohrart gibt es für das Gewerk nicht.");
  const alle = p.elemente.filter((e) => (e.typ === "leitung" || e.typ === "strang") && MEDIEN[e.medium].gewerk === gewerk), alt = p.einstellungen || (p.einstellungen = {}), neu = { ...alt.berechnung, [FELD[gewerk]]: art };
  const aus = alle.map((e) => { const q = { einstellungen: { ...alt } }; return umstellen(q, e, () => { q.einstellungen = { ...alt, berechnung: neu }; }); });
  p.einstellungen.berechnung = neu;
  return zaehlen(aus);
}

// --- Stile ------------------------------------------------------------------------
const STIL = { name: "", art: "", farbe: "", staerke: null, linie: "", marke: "", abstand: 45, mittellinie: true, fuellung: "rohrart", formstuecke: true, daemmung: 0 };
export const stilVorgabe = (rohrart) => ({ ...STIL, id: "rohr:" + rohrart, name: (WERTE_STANDARD.rohre[rohrart] || {}).name || rohrart, marke: (ROHRARTEN[rohrart] || {}).marke || "", rohrart });
const zahlIn = (x, von, bis, sonst) => (x !== null && x !== "" && Number.isFinite(Number(x)) ? Math.min(bis, Math.max(von, Number(x))) : sonst);
// Kaputte oder fremde Angaben dürfen nie das Zeichnen aufhalten
function saeubern(s, vor = STIL) {
  s = { ...vor, ...(s && typeof s === "object" ? s : {}) };
  return { ...(vor.rohrart ? { rohrart: vor.rohrart } : {}), id: String(s.id || ""), name: String(s.name || vor.name || "Stil").slice(0, 60), art: MODI[s.art] ? s.art : "", farbe: FARBE.test(s.farbe) ? s.farbe : "", staerke: zahlIn(s.staerke, 0.05, 2, null),
    linie: LINIEN.includes(s.linie) ? s.linie : "", marke: MARKEN[s.marke] ? s.marke : "", abstand: zahlIn(s.abstand, 10, 300, 45), mittellinie: !!s.mittellinie,
    fuellung: ["", "rohrart", "medium"].includes(s.fuellung) || FARBE.test(s.fuellung) ? s.fuellung : "rohrart", formstuecke: !!s.formstuecke, daemmung: zahlIn(s.daemmung, 0, 200, 0) };
}
export function darstellung(p) {
  const d = (p.einstellungen || {}).rohrdarstellung || {}, istO = (x) => (x && typeof x === "object" ? x : {});
  return { modus: MODI[d.modus] ? d.modus : "einstrich", farbe3d: d.farbe3d === "rohrart" ? "rohrart" : "medium", mindest: zahlIn(d.mindest, 0, 5, 0.8), stile: istO(d.stile), zuordnung: istO(d.zuordnung) };
}
const schreibe = (p, neu) => { p.einstellungen = p.einstellungen || {}; p.einstellungen.rohrdarstellung = { ...darstellung(p), ...neu }; };
/** Umschalten: { modus?, farbe3d?, mindest? } */
export function darstellungSetzen(p, neu) { schreibe(p, neu); p.einstellungen.rohrdarstellung = darstellung(p); }
/** Alle Stile: je Rohrart der mitgelieferte (geändert = true, wenn angepasst), danach die eigenen */
export function stile(p) {
  const d = darstellung(p), fest = Object.keys(ROHRARTEN).map((r) => { const v = stilVorgabe(r), g = d.stile[v.id]; return { ...(g ? saeubern({ ...g, id: v.id }, v) : v), geaendert: !!g }; });
  return [...fest, ...Object.entries(d.stile).filter(([id]) => !id.startsWith("rohr:")).map(([id, s]) => ({ ...saeubern({ ...s, id }), eigen: true })).sort((a, b) => a.name.localeCompare(b.name, "de"))];
}
export function stilNach(p, id) {
  const d = darstellung(p);
  if (id && id.startsWith("rohr:")) { const v = stilVorgabe(id.slice(5)); return d.stile[id] ? saeubern({ ...d.stile[id], id }, v) : v; }
  return id && Object.hasOwn(d.stile, id) ? saeubern({ ...d.stile[id], id }) : null;
}
/** Gültiger Stil: am Element, sonst Zuordnung der Rohrart, sonst der mitgelieferte */
export function stilVon(p, e) { const r = rohrartVon(p, e); return stilNach(p, e.stil) || stilNach(p, darstellung(p).zuordnung[r]) || stilNach(p, "rohr:" + r); }
/** Stil anlegen (ohne id) oder ändern. Wirft bei fehlendem oder doppeltem Namen. → Id */
export function stilSpeichern(p, stil) {
  const name = String(stil.name || "").trim(), id = stil.id || neueId("stil");
  if (!name) throw new Error("Bitte dem Stil einen Namen geben.");
  if (stile(p).some((s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase())) throw new Error(`Einen Stil „${name}“ gibt es schon. Bitte einen anderen Namen wählen.`);
  const { id: _i, rohrart: _r, ...rest } = saeubern({ ...stil, name, id }, id.startsWith("rohr:") ? stilVorgabe(id.slice(5)) : STIL);
  schreibe(p, { stile: { ...darstellung(p).stile, [id]: rest } });
  return id;
}
/** Eigenen Stil löschen bzw. mitgelieferten zurücksetzen. Was ihn benutzt, fällt auf den Stil seiner Rohrart zurück. */
export function stilLoeschen(p, id) {
  const d = darstellung(p), stileNeu = { ...d.stile }; delete stileNeu[id];
  schreibe(p, { stile: stileNeu, zuordnung: id.startsWith("rohr:") ? d.zuordnung : Object.fromEntries(Object.entries(d.zuordnung).filter(([, s]) => s !== id)) });
  if (!id.startsWith("rohr:")) for (const e of p.elemente) if (e.stil === id) delete e.stil;
}
/** Eigene Strichstärken der Stile umrechnen (Plan in anderem Maßstab, siehe layout.js) */
export function rohrLinien(p, dick) {
  const s = darstellung(p).stile;
  if (Object.keys(s).length) schreibe(p, { stile: Object.fromEntries(Object.entries(s).map(([id, x]) => [id, x && Number(x.staerke) > 0 ? { ...x, staerke: dick(Number(x.staerke)) } : x])) });
}
/** Diese Rohrarten bekommen den Stil, andere geben ihn ab */
export function stilZuordnen(p, id, rohrartenNeu) {
  const z = Object.fromEntries(Object.entries(darstellung(p).zuordnung).filter(([, s]) => s !== id));
  for (const r of rohrartenNeu) if (ROHRARTEN[r]) z[r] = id;
  schreibe(p, { zuordnung: z });
}
export function stilSetzen(p, ids, id) {
  const nr = new Set(ids); let n = 0; if (id && !stilNach(p, id)) throw new Error("Diesen Stil gibt es nicht mehr.");
  for (const e of p.elemente) if (nr.has(e.id) && e.typ === "leitung" && (e.stil || "") !== (id || "")) { if (id) e.stil = id; else delete e.stil; n++; }
  return n;
}
/** Gemerkte Stile in ein neues Projekt übernehmen. Vorhandene bleiben. */
export function stileUebernehmen(p, gemerkt) {
  const g = darstellung({ einstellungen: { rohrdarstellung: gemerkt } }), d = darstellung(p), alle = { ...g.stile, ...d.stile };
  schreibe(p, { stile: alle, zuordnung: { ...Object.fromEntries(Object.entries(g.zuordnung).filter(([, s]) => alle[s] || s.startsWith("rohr:"))), ...d.zuordnung } });
}

// --- Geometrie ----------------------------------------------------------------------
const minus = (a, b) => a.map((x, i) => x - b[i]), auf = (a, u, t) => a.map((x, i) => x + u[i] * t), laenge = (v) => Math.hypot(...v), punktP = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const richtung = (a, b) => { const d = minus(b, a), l = laenge(d) || 1; return d.map((x) => x / l); };
// Läufe gleicher Dimension: [{ da (m), dn, p: [[x, y, z]…] }], z über dem Fußboden
export function laeufe(p, e) {
  const art = rohrartVon(p, e), l = abschnitte(e), aus = []; let s = 0;
  for (let i = 1; i < e.punkte.length; i++) {
    const a = [e.punkte[i - 1][0], e.punkte[i - 1][1], punktZ(e, e.punkte[i - 1])], b = [e.punkte[i][0], e.punkte[i][1], punktZ(e, e.punkte[i])], len = laenge(minus(b, a)); if (len < 1e-5) continue;
    const u = richtung(a, b), g = [0, ...l.flatMap((x) => [x.von - s, x.bis - s]).filter((t) => t > 1e-4 && t < len - 1e-4).sort((x, y) => x - y), len].filter((t, k, r) => !k || t - r[k - 1] > 1e-4);
    for (let k = 1; k < g.length; k++) {
      const m = s + (g[k - 1] + g[k]) / 2, x = l.find((y) => m >= y.von - 1e-6 && m <= y.bis + 1e-6), dn = (x && x.dn) || e.dn, da = rohrMass(art, dn, x && x.rohr).da / 1000, q = g[k] === len ? b : auf(a, u, g[k]), v = aus[aus.length - 1];
      if (v && Math.abs(v.da - da) < 1e-6) v.p.push(q); else aus.push({ da, dn, p: [v ? v.p[v.p.length - 1] : a, q] });
    }
    s += len;
  }
  return aus;
}
/** Handelsüblicher Bogen, der am nächsten liegt */
export const bogenMass = (grad) => [15, 30, 45, 67, 90].reduce((a, b) => (Math.abs(b - grad) < Math.abs(a - grad) ? b : a));
// Knicke als Bogen. → { p: Weg mit Bogenpunkten, bogen: [{ a, b, u, v, mitte, achse?, r, w, vor, nach }], gerade: [[a, b]…] }
export function runden(weg, radius, da) {
  const p = weg.filter((q, i) => !i || laenge(minus(q, weg[i - 1])) > 1e-4), aus = [p[0]], bogen = [], gerade = []; let ab = p[0];
  for (let i = 1; i < p.length - 1; i++) {
    const c = p[i], u = richtung(p[i - 1], c), v = richtung(c, p[i + 1]), w = Math.acos(Math.max(-1, Math.min(1, punktP(u, v))));
    if (w < 0.03) continue;
    const frei = Math.min(laenge(minus(c, p[i - 1])) / (i === 1 ? 1 : 2), laenge(minus(p[i + 1], c)) / (i === p.length - 2 ? 1 : 2)), tan = Math.tan(w / 2), t = Math.min(radius * tan, frei * 0.98), r = t / tan;
    if (w > 2.7 || r < da * 0.5) { aus.push(c); gerade.push([ab, c]); ab = c; continue; } // zu eng: spitze Ecke
    const a = auf(c, u, -t), b = auf(c, v, t), n0 = auf(v, u, -punktP(u, v)), nl = laenge(n0), n = n0.map((x) => x / nl), mitte = auf(a, n, r), k = Math.max(2, Math.ceil(w / 0.27));
    for (let j = 0; j <= k; j++) { const f = (w * j) / k; aus.push(mitte.map((x, q) => x - n[q] * r * Math.cos(f) + u[q] * r * Math.sin(f))); }
    bogen.push({ a, b, u, v, mitte, r, w, vor: laenge(minus(a, ab)), nach: laenge(minus(p[i + 1], b)) }); gerade.push([ab, a]); ab = b;
  }
  if (p.length > 1) { aus.push(p[p.length - 1]); gerade.push([ab, p[p.length - 1]]); }
  return { p: aus, bogen, gerade: gerade.filter(([a, b]) => laenge(minus(b, a)) > 1e-5) };
}
// Parallele im Grundriss, d > 0 links
function versatz(p, d) {
  return p.map((q, i) => {
    const u = i ? richtung(p[i - 1], q) : richtung(q, p[1]), v = i < p.length - 1 ? richtung(q, p[i + 1]) : u, n = [-(u[1] + v[1]), u[0] + v[0]], l = Math.hypot(...n) || 1, c = Math.max(0.34, (n[0] * -u[1] + n[1] * u[0]) / l);
    return [q[0] + ((n[0] / l) * d) / c, q[1] + ((n[1] / l) * d) / c];
  });
}
const band = (p, r, s = -r) => [...versatz(p, r), ...versatz(p, s).reverse()];
const kreis = (x, y, r, n = 20) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n)]);
const mische = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");

// Muffen, Pressverbinder, Nähte an Bögen und Abzweigen: [{ p, u, l, r }] ab p in Richtung u
function verbinder(art, da, R, t) {
  const [breit, l, beide] = (ROHRARTEN[art] || ROHRARTEN.kupfer).muffe, aus = [], r = (da / 2) * breit;
  for (const b of R.bogen) { if (b.vor > l) aus.push({ p: b.a, u: b.u.map((x) => -x), l, r }); if (beide && b.nach > l) aus.push({ p: b.b, u: b.v, l, r }); }
  for (const x of t || []) { if (x.frei[0] > x.ab + l) aus.push({ p: auf(x.p, x.u, -x.ab), u: x.u.map((y) => -y), l, r: x.eigen ? r : (x.da / 2) * breit }); if ((beide || x.eigen) && !x.nurVor && x.frei[1] > x.ab + l) aus.push({ p: auf(x.p, x.u, x.ab), u: x.u, l, r: x.eigen ? r : (x.da / 2) * breit }); }
  return aus;
}
// Wo endet eine Leitung mitten auf einer anderen? Map Leitung-Id → { auf: Set der Hauptleitungen, stellen: [Muffen-Stellen] }
export function abzweige(p, gid) {
  const l = bauElemente(p).filter((e) => e.typ === "leitung" && e.geschoss === gid).map((e) => { const x = e.punkte.map((q) => q[0]), y = e.punkte.map((q) => q[1]); return { e, k: [Math.min(...x) - 0.02, Math.min(...y) - 0.02, Math.max(...x) + 0.02, Math.max(...y) + 0.02] }; });
  const aus = new Map(l.map(({ e }) => [e.id, { auf: new Set(), stellen: [] }])), da = new Map(l.map(({ e }) => [e.id, rohrAussen(p, e)]));
  for (const { e } of l) for (const ende of [0, 1]) {
    const q = ende ? e.punkte[e.punkte.length - 1] : e.punkte[0], nb = ende ? e.punkte[e.punkte.length - 2] : e.punkte[1], q3 = [q[0], q[1], punktZ(e, q)];
    for (const { e: h, k } of l) {
      if (h.id === e.id || q[0] < k[0] || q[0] > k[2] || q[1] < k[1] || q[1] > k[3] || !passt(e.medium, h.medium)) continue;
      const i = h.punkte.findIndex((b, j) => { if (!j) return false; const a = h.punkte[j - 1]; if (abstand(a, b) < 0.02) return false; const f = lot(a, b, q); return f.d < 0.012 && abstand(f.p, a) > 0.012 && abstand(f.p, b) > 0.012; });
      if (i < 1) continue;
      const a = h.punkte[i - 1], b = h.punkte[i], a3 = [a[0], a[1], punktZ(h, a)], b3 = [b[0], b[1], punktZ(h, b)], f = lot(a, b, q).t, m = a3.map((x, j) => x + (b3[j] - x) * f), u = richtung(a3, b3), D = da.get(h.id), d = da.get(e.id);
      aus.get(e.id).auf.add(h.id);
      aus.get(h.id).stellen.push({ p: m, u, ab: Math.max(d, 0.02) * 0.95, da: D, frei: [laenge(minus(m, a3)), laenge(minus(b3, m))] });
      const n3 = [nb[0], nb[1], punktZ(e, nb)]; if (Math.abs(q3[2] - m[2]) < 0.01) aus.get(e.id).stellen.push({ p: q3, u: richtung(q3, n3), ab: (D / 2) * 1.4 + 0.005, da: d, frei: [0, laenge(minus(n3, q3))], eigen: true });
      break;
    }
  }
  return aus;
}

// Einstrich mit Marken; „Kurzname“ unterbricht den Strich
function einstrich(p2, st, art, mm, T, marken = true) {
  const f = { farbe: st.farbe || undefined, staerke: st.staerke || undefined, linie: st.linie || undefined }, zeichen = [], luecken = []; let s = 0;
  if (st.marke && marken) for (let i = 1; i < p2.length; i++) {
    const a = p2[i - 1], b = p2[i], l = abstand(a, b), u = richtung(a, b), n = [-u[1], u[0]], text = st.marke === "kurz" ? ansehen(art).kurz : "", br = text ? text.length * 1.35 + 1.6 : 3;
    if (l > (br + 7) * mm) { const z = Math.max(1, Math.round(l / (st.abstand * mm))); for (let k = 0; k < z; k++) { const t = z === 1 ? Math.max(l * 0.28, (br / 2 + 2) * mm) : (l * (k + 0.5)) / z, m = auf(a, u, t);
      const xy = (q, r) => [m[0] + (u[0] * q + n[0] * r) * mm, m[1] + (u[1] * q + n[1] * r) * mm], strich = (q, schief) => zeichen.push({ p: [xy(q - schief, -1.1), xy(q + schief, 1.1)], linie: "voll" });
      if (text) { luecken.push([s + t - (br / 2) * mm, s + t + (br / 2) * mm]); let w = (Math.atan2(u[1], u[0]) * 180) / Math.PI; w = ((w % 360) + 360) % 360; zeichen.push({ t: text, x: m[0], y: m[1], h: 1.8 * mm, w: w > 90.5 && w <= 270.5 ? (w + 180) % 360 : w, anker: "m" }); }
      else if (st.marke === "kreis" || st.marke === "punkt") zeichen.push({ p: kreis(m[0], m[1], (st.marke === "kreis" ? 0.85 : 0.65) * mm, 14), zu: true, fuell: st.marke === "kreis" ? "papier" : "layer", linie: "voll" });
      else for (const q of st.marke.endsWith("2") ? [-0.6, 0.6] : [0]) strich(q, st.marke.startsWith("schraeg") ? 0.65 : 0); } }
    s += l;
  }
  // Strich in Stücken zwischen den Lücken
  let teil = [p2[0]]; s = 0; let k = 0;
  for (let i = 1; i < p2.length; i++) {
    const a = p2[i - 1], l = abstand(a, p2[i]), u = richtung(a, p2[i]);
    while (k < luecken.length && luecken[k][0] < s + l) { teil.push(auf(a, u, luecken[k][0] - s)); T({ p: teil, ...f }); teil = [auf(a, u, luecken[k][1] - s)]; k++; }
    teil.push(p2[i]); s += l;
  }
  if (teil.length > 1) T({ p: teil, ...f });
  for (const z of zeichen) T({ ...z, farbe: f.farbe, staerke: z.p ? Math.min(st.staerke || 0.25, 0.25) : undefined });
}
const imPlan = (l) => l.filter((q, i) => !i || abstand(q, l[i - 1]) > 1e-4).map((q) => [q[0], q[1]]);

// Gemeinsam für Plan, Legende und Vorschaubild. R: [{ da, p }] in m
function malen(R, { st, art, modus, mm, mindest, layerfarbe, T, stellen, haarlinie = 0.18 }) {
  const m = st.art || modus;
  const F = st.fuellung === "rohrart" ? ansehen(art).farbe : st.fuellung === "medium" ? mische(layerfarbe || "#888888", "#ffffff", 0.45) : st.fuellung || "#ffffff", rand = { farbe: st.farbe || undefined, staerke: st.staerke || haarlinie, linie: "voll" };
  R.forEach((x, nr) => {
    const da = Math.max(x.da, mindest * mm), r = da / 2, eben = x.p.map((q) => [q[0], q[1], 0]), K = runden(imPlan(eben).map((q) => [...q, 0]), da * (ROHRARTEN[art] || { bogen: 1 }).bogen, da), weg = K.p;
    const V = st.formstuecke ? verbinder(art, da, K, nr ? [] : (stellen || []).map((y) => ({ ...y, p: [y.p[0], y.p[1], 0], u: [y.u[0], y.u[1], 0], da }))).filter((y) => Math.abs(laenge(y.u) - 1) < 0.05) : [];
    const rohr = (q, h, fuell) => { // Außenkante, Füllung, bei 3D Licht in der Mitte
      if (m === "dreid") { const d = fuell || "#d7dbe0"; T({ p: band(q, h), zu: true, fuell: mische(d, "#000000", 0.32), rohr: true, ...rand, staerke: st.staerke || 0.13 });
        for (const [f, c] of [[0.8, d], [0.5, mische(d, "#ffffff", 0.35)], [0.2, mische(d, "#ffffff", 0.7)]]) T({ p: band(q, h * f), zu: true, fuell: c, ohneRand: true, rohr: true });
      } else T({ p: band(q, h), zu: true, fuell: st.fuellung ? mische(fuell, "#ffffff", 0.35) : "papier", ...rand });
    };
    if (weg.length > 1) {
      if (st.daemmung) for (const h of [r + st.daemmung / 1000, -r - st.daemmung / 1000]) T({ p: versatz(weg, h), farbe: st.farbe || undefined, staerke: 0.13, linie: "strich" });
      rohr(weg, r, F);
      for (const v of V) rohr([v.p, auf(v.p, v.u, v.l)], v.r, F);
      if (m === "mehrstrich" && st.mittellinie) T({ p: weg.map((q) => [q[0], q[1]]), farbe: st.farbe || undefined, staerke: 0.13, linie: st.linie || undefined });
    }
    // Senkrechte Stücke sind von oben ein Kreis
    x.p.forEach((q, i) => { if (i && abstand(q, x.p[i - 1]) < 1e-4 && Math.abs(q[2] - x.p[i - 1][2]) > 0.02) { T({ p: kreis(q[0], q[1], r), zu: true, fuell: m === "dreid" ? mische(F, "#ffffff", 0.2) : "papier", ...rand }); } });
  });
}
/** Planbild einer Leitung. x.zweig = Ergebnis von abzweige() (fehlt es, ohne Muffen am Abzweig) */
export function rohrTeile(p, e, x, T) {
  const d = darstellung(p), st = stilVon(p, e), art = rohrartVon(p, e), mm = p.massstab / 1000, modus = st.art || d.modus;
  for (const b of gebauteLeitungen(p, e)) if (modus === "einstrich") { const l = imPlan(b.punkte); if (l.length > 1) einstrich(l, st, art, mm, T); else T({ p: b.punkte.map((q) => [q[0], q[1]]), farbe: st.farbe || undefined }); }
  else malen(laeufe(p, b), { st, art, modus, mm, mindest: d.mindest, layerfarbe: x.farbe && x.farbe[e.layer], T, stellen: ((x.zweig && x.zweig.get(e.id)) || {}).stellen });
}
/** Reihenfolge übereinander: höher liegt oben, Abzweige unter ihrer Hauptleitung. Map Id → 0, 1, 2 … */
export function rohrReihe(p, gid, zweig = abzweige(p, gid)) {
  const l = p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid).map((e) => ({ e, z: Math.max(...e.punkte.map((q) => Math.round(punktZ(e, q) * 50))), a: zweig.get(e.id).auf.size ? 0 : 1 }));
  l.sort((a, b) => a.z - b.z || a.a - b.a || a.e.dn - b.e.dn);
  // eine Hauptleitung immer über ihren Abzweigen, auch wenn der Abzweig höher beginnt
  const nr = new Map(l.map((x, i) => [x.e.id, i]));
  for (let n = 0; n < 4; n++) { let neu = false; for (const x of l) for (const h of zweig.get(x.e.id).auf) if (nr.get(h) < nr.get(x.e.id)) { nr.set(h, nr.get(x.e.id) + 0.5 / (n + 1)); neu = true; } if (!neu) break; }
  return new Map([...nr].sort((a, b) => a[1] - b[1]).map(([id], i) => [id, i]));
}
/** Musterstück für Auswahl, Vorschau und Legende: Teile in mm, breite × hoehe, Linie in der Mitte */
export function rohrProbe(stil, rohrart, { modus = "einstrich", breite = 14, dicke = 2, farbe = "#374151", linie = "voll", knick = 0, staerke = 0.35 } = {}) {
  const v = typeof stil === "string" ? stilVorgabe(stil.replace(/^rohr:/, "")) : saeubern(stil, stil.rohrart ? stilVorgabe(stil.rohrart) : STIL), aus = [], fest = (t) => aus.push({ linie, staerke, ...JSON.parse(JSON.stringify(t)), farbe: t.farbe || farbe });
  const p = knick ? [[0, 0, 0], [breite * 0.62, 0, 0], [breite * 0.62 + knick, -knick, 0], [breite, -knick, 0]] : [[0, 0, 0], [breite, 0, 0]];
  if ((v.art || modus) === "einstrich") einstrich(p.map((q) => [q[0], q[1]]), { ...v, abstand: Math.min(v.abstand, breite * 0.9), marke: v.marke === "kurz" && breite < 24 ? "" : v.marke }, rohrart, 1, fest);
  else malen([{ da: dicke, p }], { st: { ...v, daemmung: v.daemmung ? dicke * 350 : 0 }, art: rohrart, modus, mm: 1, mindest: 0, layerfarbe: farbe, T: fest, stellen: [] });
  return aus;
}
/** Körper für die 3D-Ansicht je Leitung und Strang, Höhen über ±0, in Metern:
 *  { Id: { farbe, r, zylinder: [[a, b, r]], bogen: [[a, richtung, mitte, winkel (Grad), r]], kugeln: [[p, r]] } } */
export function rohrkoerper(p) {
  const aus = {}, n = (v) => v.map((x) => Math.round(x * 1e5) / 1e5);
  for (const g of p.geschosse) {
    const zweig = abzweige(p, g.id), hoch = (q) => n([q[0], q[1], q[2] + g.z]);
    for (const e of bauElemente(p)) {
      if (e.geschoss === g.id && e.typ === "heizkreis") { // Rohrschlange im Estrich, flach
        const r = 0.008, k = (aus[e.id] = { farbe: "", r, zylinder: [], bogen: [], kugeln: [] }), halb = e.punkte.reduce((s, q, i) => s + (i ? abstand(e.punkte[i - 1], q) : 0), 0) / 2;
        let s = 0, i = 1; while (i < e.punkte.length - 1 && s + abstand(e.punkte[i - 1], e.punkte[i]) < halb) { s += abstand(e.punkte[i - 1], e.punkte[i]); i++; }
        const a0 = e.punkte[i - 1], b0 = e.punkte[i], t = Math.min(1, (halb - s) / (abstand(a0, b0) || 1)), mitte = [a0[0] + (b0[0] - a0[0]) * t, a0[1] + (b0[1] - a0[1]) * t];
        for (const haelfte of [[...e.punkte.slice(0, i), mitte], [mitte, ...e.punkte.slice(i)]]) {
          if (k.zylinder.length) k.ruecklauf = [k.zylinder.length, k.bogen.length]; // ab hier Rücklauf, damit 3D dieselben Farben zeigt wie der Plan
          const R = runden(haelfte.map((q) => [q[0], q[1], e.z ?? -0.04]), Math.min(0.08, (e.abstand || 0.15) / 2), 2 * r);
          for (const [a, b] of R.gerade) if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-4) k.zylinder.push([hoch(a), hoch(b), r]); for (const b of R.bogen) k.bogen.push([hoch(b.a), n(b.u), hoch(b.mitte), Math.round((b.w * 18000) / Math.PI) / 100, r]);
        }
        continue;
      }
      if (e.geschoss !== g.id || (e.typ !== "leitung" && e.typ !== "strang")) continue;
      const art = rohrartVon(p, e), da = aus[e.id], k = da || (aus[e.id] = { farbe: ansehen(art).farbe, r: rohrAussen(p, e) / 2, zylinder: [], bogen: [], kugeln: [] });
      if (e.typ === "strang") { const u = gebaut(p).strang.get(e.id) ?? e.von; if (Number.isFinite(u)) k.unten = n([u + g.z])[0]; if (Number.isFinite(e.bis)) k.oben = n([e.bis + g.z])[0]; continue; } // Fallleitung endet über den Bögen am Fuß; von/bis siehe strangBereich()
      const formstuecke = stilVon(p, e).formstuecke;
      laeufe(p, e).forEach((x, nr) => {
        const R = runden(x.p, x.da * (ROHRARTEN[art] || { bogen: 1 }).bogen, x.da), r = x.da / 2;
        for (const [a, b] of R.gerade) k.zylinder.push([hoch(a), hoch(b), r]);
        for (const b of R.bogen) k.bogen.push([hoch(b.a), n(b.u), hoch(b.mitte), Math.round((b.w * 18000) / Math.PI) / 100, r]);
        R.gerade.forEach(([a], i) => { if (i && laenge(minus(R.gerade[i - 1][1], a)) < 1e-5) k.kugeln.push([hoch(a), r]); });
        if (formstuecke) for (const v of verbinder(art, x.da, R, nr || da ? [] : zweig.get(e.id).stellen.map((y) => ({ ...y, da: x.da })))) k.zylinder.push([hoch(v.p), hoch(auf(v.p, v.u, v.l)), v.r]);
      });
    }
  }
  return aus;
}
/** Hinweise fürs Rechnen: festgelegte Nennweite, die es in der Rohrart nicht gibt */
export function rohrPruefen(p, W = WERTE_STANDARD) {
  return p.elemente.filter((e) => (e.typ === "leitung" || e.typ === "strang") && e.dnFest).flatMap((e) => { const a = rohrartVon(p, e, W), r = W.rohre[a]; return r && r.reihe && !r.reihe.some((x) => x[0] === e.dn) ? [{ el: e.id, gewerk: MEDIEN[e.medium].gewerk, text: `${MEDIEN[e.medium].name}: DN ${e.dn} ist festgelegt, das gibt es als ${r.name} nicht. Lieferbar sind DN ${r.reihe.map((x) => x[0]).filter((x, i, l) => l.indexOf(x) === i).join(", ")}.` }] : []; });
}
