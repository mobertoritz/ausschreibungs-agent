// =====================================================================
//  TGA-CAD – Schlitze in tragenden Wänden: Was geht ohne Nachweis? (Rechenkern, ohne Oberfläche)
//  schlitzUrteil() sagt zu jedem Schlitz: "frei" (darf gefräst werden), "mauern" (nur, wenn er beim Mauern ausgespart wird)
//  oder "statiker" (braucht einen Nachweis).
//
//  Die Grenzen stammen aus einem frei zugänglichen Merkblatt zum Eurocode 6 (DGfM/ZDB, 2. Auflage 11/2015, nach DIN EN 1996-1-1/NA:2012-05,
//  Tabellen NA.19 und NA.20). UNGEPRÜFT: nicht mit der Norm selbst abgeglichen, spätere Ausgaben können abweichen. Im Fenster „Durchbrüche“ änderbar.
//  Ob eine Wand trägt, weiß das Programm nicht. Es rechnet deshalb so, als ob jede Wand trägt.
// =====================================================================
import { abstand, geschoss as geschossVon, istSchlitz, rund } from "./modell.js";
import { bauAus } from "./hoehen.js";

export const SPALTEN = [
  { id: "tief", name: "senkrecht gefräst: Tiefe" }, { id: "breit", name: "senkrecht gefräst: Breite" }, { id: "waag", name: "waagerecht: Tiefe" }, { id: "kurz", name: "waagerecht bis 1,25 m lang: Tiefe" },
  { id: "mauerBreit", name: "beim Mauern ausgespart: Breite" }, { id: "mauerRest", name: "beim Mauern ausgespart: Wand, die bleibt" },
];
// Je Wanddicke, alles in Meter, 0 = nicht erlaubt
export const GRENZEN = [
  { ab: 0.115, tief: 0.01, breit: 0.1, waag: 0, kurz: 0, mauerBreit: 0, mauerRest: 0 },
  { ab: 0.15, tief: 0.02, breit: 0.1, waag: 0, kurz: 0, mauerBreit: 0, mauerRest: 0 },
  { ab: 0.175, tief: 0.03, breit: 0.1, waag: 0, kurz: 0.025, mauerBreit: 0.26, mauerRest: 0.115 },
  { ab: 0.2, tief: 0.03, breit: 0.125, waag: 0, kurz: 0.025, mauerBreit: 0.3, mauerRest: 0.115 },
  { ab: 0.24, tief: 0.03, breit: 0.15, waag: 0.015, kurz: 0.025, mauerBreit: 0.385, mauerRest: 0.115 },
  { ab: 0.3, tief: 0.03, breit: 0.2, waag: 0.02, kurz: 0.03, mauerBreit: 0.385, mauerRest: 0.175 },
  { ab: 0.365, tief: 0.03, breit: 0.2, waag: 0.02, kurz: 0.03, mauerBreit: 0.385, mauerRest: 0.24 },
];
// Unten an der Wand (bis 1 m hoch) darf es ab 24 cm Wand tiefer sein. Waagerecht nur dicht an Decke oder Boden. Dazu Abstände zu Fenstern und Türen.
const FEST = { untenBis: 1, untenAb: 0.24, untenTief: 0.08, untenBreit: 0.12, rand: 0.4, kurzBis: 1.25, oeffnung: 0.115, oeffnungKurz: 0.49, oeffnungMauer: 0.24, je: 2 };
const E = 1e-6, cm = (x) => String(rund(x * 100, 1)).replace(".", ",");

// Tabelle samt eigener Werte des Projekts: einstellungen.durchbrueche.grenzen = { "0.24": { tief: 0.04 } }
export function grenzen(p) {
  const eigen = ((p.einstellungen || {}).durchbrueche || {}).grenzen || {};
  return GRENZEN.map((z) => ({ ...z, ...Object.fromEntries(SPALTEN.map(({ id }) => [id, (eigen[z.ab] || {})[id]]).filter(([, v]) => Number.isFinite(v) && v >= 0 && v <= 1)) }));
}

// → { stufe: "frei"|"mauern"|"statiker", text } oder null, wenn e kein Schlitz ist oder die Wand fehlt
export function schlitzUrteil(p, e, tabelle = grenzen(p)) {
  const w = istSchlitz(e) && p.elemente.find((x) => x.id === e.wand), g = w && geschossVon(p, e.geschoss); if (!g) return null;
  const z = [...tabelle].reverse().find((x) => w.dicke >= x.ab - 1e-3), wl = abstand(w.a, w.b) || 1, S = (q) => ((q[0] - w.a[0]) * (w.b[0] - w.a[0]) + (q[1] - w.a[1]) * (w.b[1] - w.a[1])) / wl;
  if (!z) return { stufe: "statiker", text: `Statiker nötig: Für Wände unter ${cm(tabelle[0].ab)} cm ist kein Schlitz vorgesehen.` };
  const m = S(e.p), von = m - e.breite / 2, bis = m + e.breite / 2, uk = e.z - e.hoehe / 2, ok = e.z + e.hoehe / 2, bau = bauAus((p.einstellungen || {}).routing);
  const andere = p.elemente.filter((x) => x !== e && x.typ === "durchbruch" && x.wand === w.id && istSchlitz(x) && !x.entfallen), seite = (x) => x.seite || 1;
  const gegen = Math.max(0, ...andere.filter((x) => seite(x) !== seite(e) && Math.abs(S(x.p) - m) < (x.breite + e.breite) / 2 - E && Math.abs(x.z - e.z) < (x.hoehe + e.hoehe) / 2 - E).map((x) => x.tiefe));
  // Abstand entlang der Wand zur nächsten Öffnung, die auf gleicher Höhe liegt
  const oeff = Math.min(Infinity, ...p.elemente.filter((o) => o.typ === "oeffnung" && o.wand === w.id).filter((o) => { const u = o.art === "tuer" ? -bau.aufbau : o.bruestung || 0; return u < ok - E && (o.art === "tuer" ? 0 : u) + o.hoehe > uk + E; }).map((o) => Math.max(0, Math.abs(o.abstand - m) - (o.breite + e.breite) / 2)));
  const darf = (x) => x > E, statiker = (warum) => ({ stufe: "statiker", text: `Statiker nötig: ${warum}` });

  if (e.art === "waagerecht") {
    if (gegen) return statiker("Auf der Rückseite sitzt auch ein Schlitz.");
    if (!darf(z.waag) && !darf(z.kurz)) return statiker(`In ${cm(w.dicke)} cm dicken Wänden sind waagerechte Schlitze nicht vorgesehen.`);
    if (ok > -bau.aufbau + FEST.rand + E && uk < g.hoehe - bau.aufbau - bau.decke - FEST.rand - E) return statiker(`Waagerechte Schlitze gehen nur bis ${cm(FEST.rand)} cm über dem Rohboden oder unter der Decke.`);
    if (darf(z.waag) && e.tiefe <= z.waag + E) return { stufe: "frei", text: "Darf gefräst werden." };
    const kurz = e.breite <= FEST.kurzBis + E;
    if (kurz && e.tiefe <= z.kurz + E) return oeff < FEST.oeffnungKurz - E ? statiker(`Nur ${cm(oeff)} cm neben einer Öffnung, nötig sind ${cm(FEST.oeffnungKurz)} cm.`) : { stufe: "frei", text: "Darf gefräst werden." };
    const t = kurz ? Math.max(z.waag, z.kurz) : z.waag; return statiker(darf(t) ? `Waagerecht sind hier höchstens ${cm(t)} cm Tiefe vorgesehen.` : `Waagerecht geht hier nur bis ${cm(FEST.kurzBis)} cm Länge.`);
  }
  const summe = e.breite + andere.filter((x) => x.art === "senkrecht" && Math.abs(S(x.p) - m) <= FEST.je / 2).reduce((s, x) => s + x.breite, 0), summeMax = z.mauerBreit * Math.min(1, wl / FEST.je);
  if (darf(z.mauerBreit) && summe > summeMax + E && summe > e.breite + E) return statiker(`Alle Schlitze auf 2 m Wand sind zusammen ${cm(summe)} cm breit, vorgesehen sind ${cm(summeMax)} cm.`);
  const unten = w.dicke >= FEST.untenAb - 1e-3 && ok <= FEST.untenBis + E && e.tiefe <= FEST.untenTief + E && e.breite <= FEST.untenBreit + E;
  if (!gegen && oeff >= FEST.oeffnung - E && (unten || (e.tiefe <= z.tief + E && e.breite <= z.breit + E))) return { stufe: "frei", text: "Darf gefräst werden." };
  const gefraest = `Gefräst sind höchstens ${cm(z.tief)} cm Tiefe und ${cm(z.breit)} cm Breite vorgesehen.`, rest = w.dicke - e.tiefe - gegen, luft = Math.max(FEST.oeffnungMauer, 2 * e.breite);
  if (!darf(z.mauerBreit)) return statiker(gefraest);
  if (rest < z.mauerRest - E) return statiker(`Es bleiben nur ${cm(Math.max(0, rest))} cm Wand, nötig sind ${cm(z.mauerRest)} cm${gegen ? ". Auf der Rückseite sitzt auch ein Schlitz" : ""}.`);
  if (e.breite > summeMax + E) return statiker(`${cm(e.breite)} cm Breite sind zu viel, vorgesehen sind ${cm(summeMax)} cm.`);
  if (oeff < luft - E) return statiker(`Nur ${cm(oeff)} cm neben einer Öffnung, nötig sind ${cm(luft)} cm.`);
  return { stufe: "mauern", text: `Nur beim Mauern aussparen, nicht nachträglich fräsen. ${gefraest}` };
}
