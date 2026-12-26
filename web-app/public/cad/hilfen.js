// =====================================================================
//  TGA-CAD – Zeichenhilfen: mehrere Leitungen nebeneinander, teilen, über- und unterqueren, gleiche auswählen (Rechenkern, testbar)
//  Alle Funktionen außer gleiche() ändern das übergebene Projekt direkt.
// =====================================================================
import { MEDIEN, abstand, geschosseSortiert, lot, neueId, neuesElement, punktZ, raumBei, rund, flaeche } from "./modell.js";
import { bereinigen, versetzt } from "./bearbeiten.js";
import { KATALOG } from "./katalog.js";
import { eintrag } from "./bauteile.js";
import { rohrartVon } from "./rohre.js";

// --- Pakete: Reihenfolge von links nach rechts in Zeichenrichtung
export const PAKETE = { heizung: { name: "Vorlauf + Rücklauf", medien: ["hvl", "hrl"] }, wasser: { name: "Kalt + Warm", medien: ["twk", "tww"] }, wasser3: { name: "Kalt + Warm + Zirkulation", medien: ["twk", "tww", "twz"] }, alle: { name: "Kalt + Warm + Vorlauf + Rücklauf", medien: ["twk", "tww", "hvl", "hrl"] } };
export const paketWege = (punkte, anzahl, abst) => Array.from({ length: anzahl }, (_, i) => versetzt(punkte, ((anzahl - 1) / 2 - i) * abst));
// f: { geschoss, punkte, paket, abstand, dn: { medium: DN }, z: { medium: Höhe } } → neue Ids
export function paketZeichnen(p, f) {
  const medien = (PAKETE[f.paket] || {}).medien; if (!medien) throw new Error("Dieses Leitungspaket gibt es nicht.");
  const punkte = bereinigen(f.punkte); if (punkte.length < 2) return [];
  return paketWege(punkte, medien.length, f.abstand).map((w, i) => { const m = medien[i], e = neuesElement("leitung", { geschoss: f.geschoss, medium: m, layer: m, punkte: w, z: (f.z || {})[m] ?? 0, dn: (f.dn || {})[m] || MEDIEN[m].dn, ...((f.rohrart || {})[m] ? { rohrart: f.rohrart[m] } : {}) }); p.elemente.push(e); return e.id; });
}

// --- Stelle auf der Leitung: { i (Strecke), t, punkt mit Höhe, s }
export function stelle(e, q) {
  let best = null, s = 0;
  for (let i = 1; i < e.punkte.length; i++) {
    const a = e.punkte[i - 1], b = e.punkte[i], l = lot(a, b, q), len = Math.hypot(abstand(a, b), punktZ(e, b) - punktZ(e, a));
    if (abstand(a, b) > 1e-4 && (!best || l.d < best.d)) best = { d: l.d, i, t: l.t, s: s + l.t * len, punkt: [rund(l.p[0]), rund(l.p[1]), ...(a[2] != null || b[2] != null ? [rund(punktZ(e, a) + (punktZ(e, b) - punktZ(e, a)) * l.t)] : [])] };
    s += len;
  }
  return best;
}
const leitung = (p, id) => { const e = p.elemente.find((x) => x.id === id); if (!e || e.typ !== "leitung") throw new Error("Bitte eine Leitung anklicken."); return e; };

// Leitung an einem Punkt teilen. Beide Teile bleiben verbunden, haben aber eigene Eigenschaften. Liefert die Id des neuen Teils.
export function teilen(p, id, q) {
  const e = leitung(p, id), x = stelle(e, q), ende = [e.punkte[0], e.punkte[e.punkte.length - 1]];
  if (!x || ende.some((r) => abstand(r, x.punkt) < 0.02)) throw new Error("Hier endet die Leitung schon. Bitte weiter innen anklicken.");
  const vorn = e.punkte.slice(0, x.i), hinten = e.punkte.slice(x.i), neu = { ...JSON.parse(JSON.stringify(e)), id: neueId() };
  if (abstand(vorn[vorn.length - 1], x.punkt) > 0.002) vorn.push(x.punkt);
  if (abstand(hinten[0], x.punkt) > 0.002) hinten.unshift([...x.punkt]);
  e.punkte = vorn; neu.punkte = hinten; for (const y of [e, neu]) { delete y.abschnitte; delete y.auto; }
  p.elemente.push(neu);
  // Beschriftung bleibt bei dem Teil, an dem sie steht
  for (const t of p.elemente) if (t.typ === "text" && t.bezug === id && stelle(neu, t.ziel || t.p).d < stelle(e, t.ziel || t.p).d) t.bezug = neu.id;
  return neu.id;
}

// Zwischen zwei Punkten über oder unter einer anderen Leitung durch: dz Meter höher (negativ = tiefer), mit senkrechten Stücken
export function umgehen(p, id, q1, q2, dz) {
  const e = leitung(p, id); if (MEDIEN[e.medium].gewerk === "abwasser") throw new Error("Abwasser braucht durchgehendes Gefälle und kann nicht über andere Leitungen springen. Bitte die andere Leitung ausweichen lassen.");
  if (!Number.isFinite(dz) || Math.abs(dz) < 0.01) throw new Error("Bitte eine Höhe von mindestens 1 cm eingeben.");
  let a = stelle(e, q1), b = stelle(e, q2); if (a.s > b.s) [a, b] = [b, a];
  if (b.s - a.s < 0.05) throw new Error("Die beiden Punkte liegen zu dicht beieinander, mindestens 5 cm.");
  const h = (q) => [q[0], q[1], rund(punktZ(e, q))], hoch = (q) => [q[0], q[1], rund(q[2] + dz)], A = h(a.punkt), B = h(b.punkt);
  const l = [...e.punkte.slice(0, a.i).map(h), A, hoch(A), ...e.punkte.slice(a.i, b.i).map(h).map(hoch), hoch(B), B, ...e.punkte.slice(b.i).map(h)];
  e.punkte = l.filter((q, i) => !i || abstand(q, l[i - 1]) > 0.001 || Math.abs(q[2] - l[i - 1][2]) > 0.001); delete e.abschnitte; delete e.auto;
  return id;
}

// --- Gleiche auswählen: alles, was in den gewählten Merkmalen übereinstimmt. ids = Vorbilder → Ids
export const MERKMALE = { leitung: { medium: "gleiches Medium", dn: "gleiche Nennweite", rohrart: "gleiche Rohrart" }, strang: { medium: "gleiches Medium", dn: "gleiche Nennweite", rohrart: "gleiche Rohrart", strang: "gleicher Strang" }, gegenstand: { art: "gleiche Art" }, wand: { art: "innen oder außen", dicke: "gleiche Dicke" }, oeffnung: { art: "Fenster oder Tür", breite: "gleiche Breite" }, text: { vorlage: "gleiche Vorlage", hoehe: "gleiche Schrifthöhe" }, durchbruch: { art: "gleiche Art", form: "rund oder eckig", status: "gleicher Stand" }, raum: { nutzung: "gleiche Nutzung" } };
export function gleiche(p, ids, { merkmale = [], geschoss: gid = null } = {}) {
  const set = new Set(ids), vor = p.elemente.filter((e) => set.has(e.id)), an = new Set(p.layer.filter((l) => l.sichtbar !== false).map((l) => l.id));
  const wert = (e, m) => String((m === "rohrart" && rohrartVon(p, e)) || (m === "dn" && !e.dnFest && e.dnBerechnet) || (e[m] ?? "")), k = (e) => [e.typ, ...Object.keys(MERKMALE[e.typ] || {}).filter((m) => merkmale.includes(m)).map((m) => wert(e, m))].join("|"), will = new Set(vor.map(k));
  return p.elemente.filter((e) => will.has(k(e)) && an.has(e.layer) && (!gid || e.geschoss === gid)).map((e) => e.id);
}

// --- Raumbuch: je Raum Fläche, Temperatur, Heizlast und was darin steht. Für Excel: [[Blattname, Zeilen], …]
export function raumbuch(p) {
  const kopf = ["Geschoss", "Nr.", "Raum", "Fläche (m²)", "Höhe (m)", "Volumen (m³)", "Temperatur (°C)", "Heizlast (W)", "Heizlast (W/m²)", "Heizfläche", "Ausstattung"], dinge = [["Geschoss", "Nr.", "Raum", "Gegenstand", "Breite (m)", "Leistung (W)"]], zeilen = [], zahl = (x, n = 2) => (x == null || !Number.isFinite(+x) ? null : rund(+x, n));
  const H = { fbh: "Fußbodenheizung", heizkoerper: "Heizkörper" };
  for (const g of geschosseSortiert(p)) {
    const im = new Map(); for (const e of p.elemente) if (e.typ === "gegenstand" && e.geschoss === g.id && !(KATALOG[e.art] || {}).inLeitung) { const r = raumBei(p, g.id, e.p); if (!im.has(r)) im.set(r, []); im.get(r).push(e); }
    const name = (e) => e.name || (KATALOG[e.art] || {}).name || e.art, wo = (r) => (r ? [g.name, r.nr || "", r.name || ""] : [g.name, "", "außerhalb der Räume"]);
    for (const r of p.elemente.filter((e) => e.typ === "raum" && e.geschoss === g.id).sort((a, b) => String(a.nr || "").localeCompare(String(b.nr || ""), "de", { numeric: true }))) {
      const A = flaeche(r.umriss), h = r.hoehe || g.hoehe, l = im.get(r) || [], n = new Map(); for (const e of l) n.set(name(e), (n.get(name(e)) || 0) + 1);
      zeilen.push([...wo(r), zahl(A), zahl(h), zahl(A * h), zahl(r.temperatur, 1), zahl(r.heizlast, 0), r.heizlast ? zahl(r.heizlast / A, 1) : null, H[(r.heizflaeche || {}).art] || (l.some((e) => /heizkoerper/.test(e.art)) ? H.heizkoerper : ""), [...n].map(([t, z]) => (z > 1 ? z + " × " : "") + t).join(", ")]);
    }
    for (const [r, l] of im) for (const e of l) dinge.push([...wo(r), name(e), zahl(e.breite ?? (eintrag(e).papier ? null : eintrag(e).breite)), zahl((e.werte || {}).leistung, 0)]);
  }
  return zeilen.length ? [["Räume", [kopf, ...zeilen]], ["Ausstattung", dinge]] : [];
}
