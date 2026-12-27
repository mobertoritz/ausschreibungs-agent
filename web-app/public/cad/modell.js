// =====================================================================
//  TGA-CAD – Datenmodell (Grundlage für Zeichnen, Einlesen, Berechnen, Routing, Schema)
//  Läuft unverändert im Browser, im Worker und in den Tests. Keine Abhängigkeiten.
//  Ausführliche Beschreibung mit Beispielen: public/../CAD.md
//
//  Regeln, auf die sich alle Teile verlassen:
//   - Längen in Metern, x nach rechts, y nach oben, Winkel in Grad gegen den Uhrzeigersinn.
//   - Punkte sind [x, y] oder [x, y, z]. z zählt ab Oberkante Fertigfußboden des Geschosses;
//     die Höhe im Gebäude ist geschoss.z + z (Funktion hoeheAbs). Fehlt z, gilt element.z, sonst 0.
//   - Alles Gezeichnete steht flach in projekt.elemente und kennt sein Geschoss und seinen Layer.
//   - Verbunden ist, was sich berührt (Toleranz 1 cm) und zum Medium passt. Es gibt keine
//     gespeicherten Verweise, die veralten können. Das Netz liefert die Funktion netz().
//   - Papiermaße (Schrift, Strichstärke, Symbole) in mm auf dem ausgedruckten Plan.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { eintrag } from "./bauteile.js";
import { stilPruefen } from "./stile.js";

export const FORMAT = "tga-cad";
export const VERSION = 1;
export const TOLERANZ = 0.01; // m: näher zusammen = verbunden

// --- Medien ------------------------------------------------------------------
// gruppe: was miteinander verbunden sein darf (Entlüftung hängt am Abwasser)
export const MEDIEN = {
  sw: { name: "Schmutzwasser", kurz: "SW", gewerk: "abwasser", gruppe: "abwasser", dn: 100, gefaelle: 1 },
  rw: { name: "Regenwasser", kurz: "RW", gewerk: "abwasser", gruppe: "regen", dn: 100, gefaelle: 1 },
  mw: { name: "Mischwasser", kurz: "MW", gewerk: "abwasser", gruppe: "abwasser", dn: 150, gefaelle: 1 },
  lu: { name: "Entlüftung", kurz: "LÜ", gewerk: "abwasser", gruppe: "abwasser", dn: 100 },
  twk: { name: "Trinkwasser kalt", kurz: "TWK", gewerk: "trinkwasser", gruppe: "twk", dn: 15 },
  tww: { name: "Trinkwasser warm", kurz: "TWW", gewerk: "trinkwasser", gruppe: "tww", dn: 15 },
  twz: { name: "Zirkulation", kurz: "TWZ", gewerk: "trinkwasser", gruppe: "twz", dn: 12 },
  hvl: { name: "Heizung Vorlauf", kurz: "HVL", gewerk: "heizung", gruppe: "hvl", dn: 15 },
  hrl: { name: "Heizung Rücklauf", kurz: "HRL", gewerk: "heizung", gruppe: "hrl", dn: 15 },
};
export const GEWERKE = { abwasser: "Entwässerung", trinkwasser: "Trinkwasser", heizung: "Heizung", bau: "Gebäude", allgemein: "Allgemein" };
export const DN_REIHE = { abwasser: [40, 50, 56, 70, 90, 100, 125, 150, 200], trinkwasser: [10, 12, 15, 20, 25, 32, 40, 50], heizung: [10, 12, 15, 20, 25, 32, 40, 50, 65, 80] };
// Mischwasser nimmt auch Regenwasser auf
export function passt(m1, m2) {
  if (m1 === m2) return true;
  const a = MEDIEN[m1], b = MEDIEN[m2];
  if (!a || !b) return false;
  return a.gruppe === b.gruppe || (m1 === "mw" && m2 === "rw") || (m1 === "rw" && m2 === "mw");
}

// --- Steigstränge ------------------------------------------------------------
// oben/unten: was der Strang über bzw. unter diesem Geschoss macht ("" = nichts, "leitung", "lueftung").
// fluss: Pfeilrichtung im Symbol ("auf" | "ab" | null)
export const PFEILE = {
  start_auf: { name: "Beginnt hier, geht nach oben", oben: "leitung", unten: "", fluss: "auf" },
  start_ab: { name: "Beginnt hier, geht nach unten", oben: "", unten: "leitung", fluss: "ab" },
  ende_von_unten: { name: "Kommt von unten, endet hier", oben: "", unten: "leitung", fluss: "auf" },
  ende_von_oben: { name: "Kommt von oben, endet hier", oben: "leitung", unten: "", fluss: "ab" },
  durch_auf: { name: "Geht durch, von unten nach oben", oben: "leitung", unten: "leitung", fluss: "auf" },
  durch_ab: { name: "Geht durch, von oben nach unten", oben: "leitung", unten: "leitung", fluss: "ab" },
  ab_lueftung: { name: "Geht nach unten, Entlüftung nach oben", oben: "lueftung", unten: "leitung", fluss: "ab" },
  ende_lueftung: { name: "Endet hier in der Grundleitung, Entlüftung nach oben", oben: "lueftung", unten: "", fluss: "ab" },
  durch_lueftung: { name: "Nur Entlüftung, geht nach oben durch", oben: "lueftung", unten: "lueftung", fluss: "auf" },
};

// --- Layer -------------------------------------------------------------------
// staerke in mm auf dem Papier, linie: voll | strich | strichpunkt | punkt, aci = AutoCAD-Farbnummer für DXF
const L = (id, name, farbe, aci, staerke, linie, gewerk, mehr) => ({ id, name, farbe, aci, staerke, linie, gewerk, sichtbar: true, gesperrt: false, drucken: true, ...mehr });
export const STANDARD_LAYER = [
  L("plan", "0_Grundriss_Hinterlegung", "#8a94a3", 8, 0.13, "voll", "bau"),
  L("wand", "BAU_Waende", "#4b5563", 252, 0.35, "voll", "bau"),
  L("oeffnung", "BAU_Fenster_Tueren", "#6b7280", 9, 0.18, "voll", "bau"),
  L("raum", "BAU_Raeume", "#6b7280", 9, 0.13, "voll", "bau"),
  L("sw", "ABW_Schmutzwasser", "#8b4a12", 34, 0.5, "voll", "abwasser"),
  L("rw", "ABW_Regenwasser", "#0b7fc7", 150, 0.5, "voll", "abwasser"),
  L("mw", "ABW_Mischwasser", "#7a3ea8", 200, 0.5, "voll", "abwasser"),
  L("lu", "ABW_Entlueftung", "#8b4a12", 34, 0.35, "strich", "abwasser"),
  L("twk", "TW_Kalt", "#15803d", 94, 0.35, "voll", "trinkwasser"),
  L("tww", "TW_Warm", "#dc2626", 1, 0.35, "strich", "trinkwasser"),
  L("twz", "TW_Zirkulation", "#c026d3", 6, 0.35, "strichpunkt", "trinkwasser"),
  L("hvl", "HZ_Vorlauf", "#be123c", 240, 0.35, "voll", "heizung"),
  L("hrl", "HZ_Ruecklauf", "#1d4ed8", 5, 0.35, "strich", "heizung"),
  L("hz_fbh", "HZ_Fussbodenheizung", "#be123c", 240, 0.18, "voll", "heizung"),
  L("sanitaer", "SAN_Gegenstaende", "#111827", 7, 0.25, "voll", "abwasser"),
  L("tw_geraete", "TW_Armaturen", "#111827", 7, 0.25, "voll", "trinkwasser"),
  L("hz_geraete", "HZ_Heizflaechen_Geraete", "#111827", 7, 0.25, "voll", "heizung"),
  L("text", "TXT_Beschriftung", "#111827", 7, 0.18, "voll", "allgemein"),
  L("mass", "MASS_Bemassung", "#374151", 8, 0.13, "voll", "allgemein"),
  L("durchbruch", "DB_Durchbrueche", "#c2410c", 30, 0.35, "voll", "bau"),
  L("schnitt", "SCHN_Schnittlinien", "#111827", 7, 0.5, "strichpunkt", "allgemein"),
  L("bereich", "HILF_Leitungsbereiche", "#d97706", 30, 0.18, "strich", "allgemein", { drucken: false }),
  L("hilfe", "HILF_Linien", "#6b7280", 9, 0.18, "strichpunkt", "allgemein"),
];

// --- Element-Typen -------------------------------------------------------------
export const TYPEN = {
  wand: "Wand", oeffnung: "Fenster/Tür", raum: "Raum", gegenstand: "Gegenstand", leitung: "Leitung", strang: "Steigstrang",
  text: "Beschriftung", mass: "Maßkette", linie: "Linie", bereich: "Leitungsbereich",
  durchbruch: "Durchbruch", schnitt: "Schnittlinie", heizkreis: "Heizkreis",
};
export const BEREICH_ARTEN = { trasse: "Leitungen hier führen", sperre: "Keine Leitungen", schacht: "Schacht" };

// --- Anlegen -------------------------------------------------------------------
let zaehler = 0;
export const neueId = (vor = "e") => vor + Date.now().toString(36) + (zaehler++).toString(36) + Math.random().toString(36).slice(2, 6);
const klon = (x) => JSON.parse(JSON.stringify(x));
export const rund = (x, n = 4) => { const f = 10 ** n; return Math.round((Number(x) || 0) * f) / f; };

export function neuesProjekt(name = "Neues Projekt", mehr = {}) {
  return {
    format: FORMAT, version: VERSION, name, massstab: 50,
    plankopf: { bauvorhaben: name, bauherr: "", plan: "", nummer: "", datum: "" },
    geschosse: [{ id: "eg", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.75 }],
    layer: klon(STANDARD_LAYER), hintergrund: [], elemente: [], einstellungen: {}, ...mehr,
  };
}
// Durchbruch-Element, das in einer Wand sitzt: Wanddurchbruch oder Schlitz
export const inWand = (e) => e.art !== "decke" && e.art !== "boden", istSchlitz = (e) => e.art === "senkrecht" || e.art === "waagerecht";
export function neuesElement(typ, felder = {}) {
  const std = {
    wand: { layer: "wand", dicke: 0.24, art: "aussen" }, oeffnung: { layer: "oeffnung", art: "fenster", breite: 1, hoehe: 1.3, bruestung: 0.9 },
    raum: { layer: "raum", name: "Raum", nr: "", nutzung: "", temperatur: null, heizlast: null, heizflaeche: { art: "", vorlauf: null, ruecklauf: null } },
    gegenstand: { drehung: 0, spiegel: false, werte: {} }, leitung: { z: 0 }, strang: { pfeil: "durch_ab" },
    text: { layer: "text", hoehe: 2.5, drehung: 0, vorlage: "" }, mass: { layer: "mass", winkel: 0, hoehe: 2.5 },
    linie: { layer: "hilfe", geschlossen: false }, bereich: { layer: "bereich", art: "trasse", medien: [] },
    durchbruch: { layer: "durchbruch", art: "wand", form: "eckig", winkel: 0, status: "geplant", notiz: "", els: [], medien: [] }, schnitt: { layer: "schnitt", name: "A", seite: 1, tiefe: 3 },
    heizkreis: { layer: "hz_fbh", raum: "", verteiler: "", nr: 1, abstand: 0.15, z: -0.04 }, // Rohrschlange der Fußbodenheizung: ein Rohr vom Verteiler durch den Raum und zurück (fbh-schlangen.js)
  }[typ];
  if (!std) throw new Error("Unbekannter Elementtyp: " + typ);
  const e = { id: neueId(), typ, geschoss: "", ...klon(std), ...felder };
  if ((typ === "leitung" || typ === "strang") && !e.layer) e.layer = e.medium;
  if ((typ === "leitung" || typ === "strang") && !e.dn) e.dn = (MEDIEN[e.medium] || {}).dn || 0;
  if (typ === "gegenstand") {
    const k = KATALOG[e.art];
    if (!e.layer) e.layer = k ? k.layer : "sanitaer";
    // Normwerte (l/s, W) vorbelegen; an jedem Gegenstand einzeln änderbar
    e.werte = { ...((k && k.werte) || {}), ...e.werte };
  }
  return e;
}

// --- Nachschlagen ------------------------------------------------------------
export const geschoss = (p, id) => p.geschosse.find((g) => g.id === id);
export const layerVon = (p, id) => p.layer.find((l) => l.id === id);
export const geschosseSortiert = (p) => [...p.geschosse].sort((a, b) => a.z - b.z);
export const punktZ = (e, pt) => (pt && pt.length > 2 && pt[2] != null ? pt[2] : e.z || 0);
export const hoeheAbs = (p, e, pt) => ((geschoss(p, e.geschoss) || {}).z || 0) + punktZ(e, pt);
export const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Punkt aus dem Koordinatensystem eines Gegenstands (Ursprung = Mitte Wandseite, y zeigt in den Raum) in den Grundriss
export function insWelt(e, q) {
  const w = ((e.drehung || 0) * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w), x = e.spiegel ? -q[0] : q[0], y = q[1] + (e.vorwand || 0); // steht er vor einer Vorwand, rückt alles um deren Tiefe vor
  const r = [rund(e.p[0] + x * c - y * s), rund(e.p[1] + x * s + y * c)];
  if (q.length > 2 && q[2] != null) r.push(q[2]);
  return r;
}
// Rohrmitte der Wandanschlüsse vor (+) oder hinter (−) der Fläche, an der das Gerät hängt, in m: [Trinkwasser, Abwasser, dickes Abwasser]
const ROHRMITTE = { wand: [-0.04, -0.05, -0.065], vorwand: [-0.04, -0.05, -0.065], putz: [0.03, 0.04, 0.06] };
// Oberkante der Vorwand über dem Fußboden: über der höchsten Wandscheibe, mindestens 1,15 m
export const vorwandHoehe = (e) => rund(Math.max(1.15, ...(eintrag(e).anschluesse || []).map((a) => (a.p[2] || 0) + 0.15)) + (e.z || 0), 3);
// Stelle längs der Wand bei einem gestreckten Gegenstand: Das Gerät wächst mit, was daneben sitzt, behält seinen Abstand
export function laengs(e, k, x) {
  const f = e.breite && k && k.breite ? e.breite / k.breite : 1, h = k && k.breite ? k.breite / 2 : 0;
  return Math.abs(x) <= h ? x * f : Math.sign(x) * (h * f + Math.abs(x) - h);
}
// Grundfläche eines Geräts, durch das keine Leitung laufen soll (Vieleck im Grundriss), sonst null. rand: ringsum dazu (Meter)
export function hindernis(e, rand = 0) {
  const k = e.typ === "gegenstand" && eintrag(e), h = k && k.hindernis;
  if (!h) return null;
  if (h === "rund") { const r = k.breite / 2; return Array.from({ length: 24 }, (_, i) => insWelt(e, [(r + rand) * Math.cos((i * Math.PI) / 12), r + (r + rand) * Math.sin((i * Math.PI) / 12)])); }
  const [x, y, b, t] = Array.isArray(h) ? h : [-k.breite / 2, 0, k.breite, k.tiefe], x0 = laengs(e, k, x) - rand, x1 = laengs(e, k, x + b) + rand;
  return [[x0, y - rand], [x1, y - rand], [x1, y + t + rand], [x0, y + t + rand]].map((q) => insWelt(e, q));
}
// Leitungen, die durch ein Gerät laufen: [{ el: Leitung, geraet }]. 1 cm Spiel, damit ein Anschluss am Rand nicht zählt.
export function durchGeraete(p, gid, leitungen = p.elemente) {
  const r = [];
  for (const g of p.elemente) {
    const v = g.geschoss === gid && hindernis(g, -0.01); if (!v) continue;
    for (const l of leitungen) if (l.typ === "leitung" && l.geschoss === gid && l.punkte.some((b, i) => {
      if (!i) return false;
      const a = l.punkte[i - 1], n = Math.max(1, Math.ceil(abstand(a, b) / 0.01));
      for (let j = 0; j <= n; j++) if (imUmriss(v, [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n])) return true;
      return false;
    })) r.push({ el: l, geraet: g });
  }
  return r;
}
// Anschlüsse eines Gegenstands im Grundriss: [{ id, medium, dn, p:[x,y,z], richtung:Grad, stutzen?:[[x,y]…] }]
// richtung: dorthin verlässt die Leitung den Gegenstand (für Routing)
export function anschluesse(e, massstab = 50) {
  if (e.typ === "strang") return [{ id: "strang", medium: e.medium, dn: e.dn, p: [e.p[0], e.p[1]], richtung: null }];
  if (e.typ !== "gegenstand") return [];
  const k = eintrag(e);
  const f = k && k.papier ? massstab / 1000 : 1;
  const x = (v) => (f === 1 ? laengs(e, k, v) : v * f), tief = (a) => (a.wandseitig && ROHRMITTE[e.einbau] ? ROHRMITTE[e.einbau][MEDIEN[a.medium].gewerk !== "abwasser" ? 0 : a.dn < 80 ? 1 : 2] : a.p[1] * f);
  return ((e.anschluesse || (k && k.anschluesse)) || []).filter((a) => !(a.medium === "hvl" && e.art === "pufferspeicher" && e.werte && e.werte.anschlussart === "ruecklauf")).map((a) => ({ id: a.id, medium: a.medium, dn: a.dn, // Reihenspeicher: nur Rücklauf
    ...(a.scheibe && !e.ohneScheiben ? { scheibe: true } : {}),
    ...(a.stutzen ? { stutzen: a.stutzen.map((q) => insWelt(e, [x(q[0]), q[1] * f])) } : {}),
    ...(a.wandseitig ? { wandseitig: true } : {}), ...(a.wandseitig && e.einbau && e.einbau !== "putz" ? { inWand: true } : {}),
    p: insWelt(e, [x(a.p[0]), tief(a), (a.p[2] || 0) + (e.z || 0)]),
    richtung: a.richtung == null ? null : ((((e.spiegel ? 180 - a.richtung : a.richtung) + (e.drehung || 0)) % 360) + 360) % 360 }));
}
// Sitzen die Anschlüsse neben dem Gerät frei im Raum? Nicht in oder hinter einer Wand und nicht in einem anderen Gegenstand.
export function anschluesseFrei(p, e) {
  const an = anschluesse(e, p.massstab).filter((a) => a.stutzen); if (!an.length) return true;
  const hier = p.elemente.filter((x) => x.geschoss === e.geschoss && x.id !== e.id);
  return an.every((a) => hier.every((x) => {
    const von = a.stutzen[0], nach = a.p;
    if (x.typ === "wand") { const l = abstand(x.a, x.b) || 1; for (let i = 0; i <= 8; i++) { const q = [von[0] + ((nach[0] - von[0]) * i) / 8, von[1] + ((nach[1] - von[1]) * i) / 8], f = lot(x.a, x.b, q); if (f.d < x.dicke / 2 + 0.02 && f.t >= 0 && f.t <= 1 && l > 0.01) return false; } return true; }
    if (x.typ !== "gegenstand") return true;
    const k = eintrag(x); if (!k.breite || k.papier || k.mittig) return true;
    const b = (x.breite || k.breite) / 2, r = 0.02; return !imUmriss([[-b - r, 0], [b + r, 0], [b + r, k.tiefe + r], [-b - r, k.tiefe + r]].map((q) => insWelt(x, q)), nach);
  }));
}
// Welche Seite passt: true = gespiegelt. Bleibt bei der jetzigen Seite, solange sie frei ist oder die andere auch nicht hilft.
export function freieSeite(p, e) { return anschluesseFrei(p, e) || !anschluesseFrei(p, { ...e, spiegel: !e.spiegel }) ? !!e.spiegel : !e.spiegel; }
export const leitungLaenge = (e) => { let s = 0; for (let i = 1; i < e.punkte.length; i++) s += Math.hypot(abstand(e.punkte[i], e.punkte[i - 1]), punktZ(e, e.punkte[i]) - punktZ(e, e.punkte[i - 1])); return s; };
export function flaeche(umriss) { let a = 0; for (let i = 0; i < umriss.length; i++) { const [x1, y1] = umriss[i], [x2, y2] = umriss[(i + 1) % umriss.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a) / 2; }
export function mitte(umriss) {
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < umriss.length; i++) { const p = umriss[i], q = umriss[(i + 1) % umriss.length], f = p[0] * q[1] - q[0] * p[1]; a += f; x += (p[0] + q[0]) * f; y += (p[1] + q[1]) * f; }
  if (Math.abs(a) < 1e-9) return [umriss.reduce((s, p) => s + p[0], 0) / umriss.length, umriss.reduce((s, p) => s + p[1], 0) / umriss.length];
  return [x / (3 * a), y / (3 * a)];
}
export function imUmriss(umriss, [x, y]) {
  let d = false;
  for (let i = 0, j = umriss.length - 1; i < umriss.length; j = i++) {
    const [xi, yi] = umriss[i], [xj, yj] = umriss[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}
// Raum an einem Punkt. Gegenstände stehen genau auf der Raumkante, deshalb zählt der Rand (2 cm) mit.
export function raumBei(p, gid, pt) {
  const l = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid);
  return l.find((e) => imUmriss(e.umriss, pt)) || l.find((e) => e.umriss.some((q, i) => lot(q, e.umriss[(i + 1) % e.umriss.length], pt).d <= 0.02)) || null;
}
// Raum, in dem ein Gegenstand oder Steigstrang steht, sonst null (draußen). Es zählt, wo das Gerät steht, nicht nur der Punkt an der Wand:
// Von Hand gesetzte Teile stecken oft ein Stück in der Wand, eingelesene Räume enden manchmal etwas davor.
export function raumVon(p, e) {
  if (!e || !e.p) return null;
  const R = p.elemente.filter((x) => x.typ === "raum" && x.geschoss === e.geschoss), in_ = (q) => R.find((r) => imUmriss(r.umriss, q)) || null, k = e.typ === "gegenstand" && KATALOG[e.art];
  if (k && !k.papier && !k.mittig && !k.inLeitung) {
    const vorn = (y) => in_(insWelt(e, [0, y])), m = vorn(k.tiefe / 2), h = in_(e.p), r = m && m === h ? m : vorn(k.tiefe) || m || vorn(0.1) || h; if (r) return r; // die Vorderkante entscheidet, der Rücken kann durch eine dünne Wand ragen
    for (let y = k.tiefe / 2; y <= k.tiefe + 0.3; y += 0.05) { const x = vorn(y); if (x) return x; } // steckt in der Wand: der Raum, in den er zeigt
  }
  const nah = R.map((r) => [Math.min(...r.umriss.map((q, i) => lot(q, r.umriss[(i + 1) % r.umriss.length], e.p).d)), r]).sort((a, b) => a[0] - b[0])[0], drin = in_(e.p); if (drin || !nah) return drin;
  const inMauer = !(k && !k.papier && !k.mittig) && p.elemente.some((w) => { if (w.typ !== "wand" || w.geschoss !== e.geschoss) return false; const f = lot(w.a, w.b, e.p); return f.d <= w.dicke / 2 + 0.01; });
  return nah[0] <= (inMauer ? 0.3 : 0.02) ? nah[1] : null;
}
// Fußpunkt auf Strecke a–b: { p, t (0..1), d }
export function lot(a, b, p) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0, q = [a[0] + t * dx, a[1] + t * dy];
  return { p: q, t, d: abstand(q, p) };
}
// Wand unter dem Dach: `oben` = Verlauf der Oberkante [[Weg ab a, Höhe], …]. Höhe der Wand an der Stelle s
export function wandHoeheBei(w, s, sonst = Infinity) {
  const l = w.oben; if (!l || !l.length) return w.hoehe || sonst;
  const i = l.findIndex((q) => q[0] >= s); if (i <= 0) return (i ? l[l.length - 1] : l[0])[1];
  const [a, b] = [l[i - 1], l[i]]; return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0] || 1);
}
// Strang durch alle Geschosse: Elemente mit gleichem Schlüssel `strang`, von unten nach oben
export const strangVerlauf = (p, key) => p.elemente.filter((e) => e.typ === "strang" && e.strang === key)
  .sort((a, b) => (geschoss(p, a.geschoss) || {}).z - (geschoss(p, b.geschoss) || {}).z);
// Welche Pfeilart passt im Geschoss darüber/darunter dazu?
export function pfeilVorschlag(pfeil, wohin) {
  const a = PFEILE[pfeil];
  if (wohin === "oben") { if (a.oben === "lueftung") return "durch_lueftung"; return a.fluss === "auf" ? "ende_von_unten" : "start_ab"; }
  if (a.unten === "lueftung") return "ab_lueftung";
  return a.fluss === "auf" ? "start_auf" : "ende_von_oben";
}

// Dimension einer Leitung an der Stelle s (Meter ab Anfang): berechnete Teilstrecke vor eingetragenem Wert.
// leitung.abschnitte = [{ von, bis, dn, … }] schreibt die Berechnung (netz() liefert dieselben Stationen).
export function dnBei(e, s = 0) {
  const a = !e.dnFest && (e.abschnitte || []).find((x) => s >= x.von - 1e-6 && s <= x.bis + 1e-6);
  return (a && a.dn) || e.dn;
}

// --- Netz ----------------------------------------------------------------------
// Baut aus den Berührungen das verbundene Netz über alle Geschosse.
//   knoten: { id, p:[x,y,zAbs], geschoss, art:"anschluss"|"strang"|"abzweig"|"verbindung"|"ende", grad, an:[{ el, anschluss }] }
//   kanten: { id, el, medium, dn, von, nach, laenge, s0, s1, strang? }   (Teilstrecke; Fließ-/Zeichenrichtung von → nach)
//     s0/s1 = Stationen auf der Leitung, dort trägt die Berechnung ihr Ergebnis ein (abschnitteSetzen)
//   netze:  [{ medien, knoten:[ids], kanten:[ids] }]   zusammenhängende Teile
//   offen:  Leitungsenden, die nirgends anschließen
// opt.medien = nur diese Medien, opt.armaturen: Gegenstände in der Leitung (Ventile) teilen sie, Standard ja
export function netz(p, opt = {}) {
  const will = opt.medien ? new Set(opt.medien) : null, M = p.massstab;
  const knoten = [], kanten = [], offen = [], raster = new Map();
  const r = (v) => Math.round(v / TOLERANZ);
  const lt = p.elemente.filter((e) => e.typ === "leitung" && e.punkte.length > 1 && (!will || will.has(e.medium)));
  // Leitungen, die nur senkrecht verlaufen: Im Grundriss liegen beide Enden auf einem Punkt. Dort gibt es je Höhe einen eigenen Knoten.
  const saeulen = [], senkrecht = (e) => e.punkte.every((q) => abstand(q, e.punkte[0]) <= TOLERANZ);
  const saeule = (gid, medium, pt) => saeulen.find((x) => x.gid === gid && passt(x.medium, medium) && abstand(x.p, pt) <= TOLERANZ);
  for (const e of lt) {
    if (!senkrecht(e)) continue;
    const z = [e.punkte[0], e.punkte[e.punkte.length - 1]].map((q) => hoeheAbs(p, e, q)); if (Math.abs(z[0] - z[1]) <= TOLERANZ) continue;
    let x = saeule(e.geschoss, e.medium, e.punkte[0]); if (!x) saeulen.push(x = { gid: e.geschoss, medium: e.medium, p: e.punkte[0], hoehen: [], belegt: new Set() });
    for (const h of z) if (!x.hoehen.some((y) => Math.abs(y - h) <= TOLERANZ)) x.hoehen.push(h);
  }
  const naechste = (l, z) => l.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
  for (const e of saeulen.length ? p.elemente : []) if (e.typ === "gegenstand") for (const a of anschluesse(e, M)) {
    const x = (!will || will.has(a.medium)) && saeule(e.geschoss, a.medium, a.p); if (x) x.belegt.add(naechste(x.hoehen, hoeheAbs(p, e, a.p)));
  }
  // Höhe des Knotens in der Säule (null = keine Säule). art: "anschluss", "strang", "ende" (Ende einer senkrechten Leitung) oder "leitung".
  // Eine andere Leitung hängt nur dann oben am Gegenstand, wenn sie wirklich auf dessen Höhe liegt.
  const stufe = (gid, medium, pt, z, art) => {
    const x = saeulen.length ? saeule(gid, medium, pt) : null; if (!x) return null;
    const frei = x.hoehen.filter((h) => !x.belegt.has(h)), nah = naechste(x.hoehen, z);
    return art === "anschluss" || art === "ende" || !frei.length || (art === "leitung" && Math.abs(nah - z) <= 0.05) ? nah : naechste(frei, z);
  };
  const finde = (gid, medium, pt, h) => {
    const [x, y] = [r(pt[0]), r(pt[1])];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const k of raster.get(gid + "|" + (x + i) + "|" + (y + j)) || []) if (passt(k.medium, medium) && abstand(k.p, pt) <= TOLERANZ && (h == null || k.stufe === h)) return k;
    return null;
  };
  const neu = (gid, medium, pt, z, art, h) => {
    const k = { id: "k" + knoten.length, p: [rund(pt[0]), rund(pt[1]), rund(z)], geschoss: gid, medium, art, grad: 0, an: [] };
    if (h != null) Object.defineProperty(k, "stufe", { value: h });
    knoten.push(k);
    const s = gid + "|" + r(pt[0]) + "|" + r(pt[1]);
    if (!raster.has(s)) raster.set(s, []);
    raster.get(s).push(k);
    return k;
  };
  // 1) Anschlüsse von Gegenständen und Strängen
  for (const e of p.elemente) {
    if (e.typ !== "gegenstand" && e.typ !== "strang") continue;
    for (const a of anschluesse(e, M)) {
      if (will && !will.has(a.medium)) continue;
      const art = e.typ === "strang" ? "strang" : "anschluss", z = hoeheAbs(p, e, a.p), h = stufe(e.geschoss, a.medium, a.p, z, art);
      const k = finde(e.geschoss, a.medium, a.p, h) || neu(e.geschoss, a.medium, a.p, z, art, h);
      if (e.typ === "strang") k.art = "strang";
      k.an.push({ el: e.id, anschluss: a.id });
    }
  }
  // 2) Leitungsenden
  for (const e of lt) for (const pt of [e.punkte[0], e.punkte[e.punkte.length - 1]]) {
    const z = hoeheAbs(p, e, pt), h = stufe(e.geschoss, e.medium, pt, z, senkrecht(e) ? "ende" : "leitung");
    if (!finde(e.geschoss, e.medium, pt, h)) neu(e.geschoss, e.medium, pt, z, "ende", h);
  }
  // 3) Leitungen an allen Knoten teilen, die auf ihnen liegen
  const jeG = new Map();
  for (const k of knoten) { if (!jeG.has(k.geschoss)) jeG.set(k.geschoss, []); jeG.get(k.geschoss).push(k); }
  for (const e of lt) {
    const auf = [], enden = [e.punkte[0], e.punkte[e.punkte.length - 1]]; let s = 0;
    if (senkrecht(e) && Math.abs(punktZ(e, enden[1]) - punktZ(e, enden[0])) > TOLERANZ) { // je Höhe ein Knoten, auch dazwischen
      const z0 = hoeheAbs(p, e, enden[0]), z1 = hoeheAbs(p, e, enden[1]);
      for (const k of jeG.get(e.geschoss) || []) if (k.stufe != null && passt(k.medium, e.medium) && abstand(k.p, enden[0]) <= TOLERANZ) {
        const t = (k.stufe - z0) / (z1 - z0); if (t > -0.02 && t < 1.02) auf.push({ k, s: Math.min(1, Math.max(0, t)) * Math.abs(z1 - z0) });
      }
    } else for (let i = 1; i < e.punkte.length; i++) {
      const a = e.punkte[i - 1], b = e.punkte[i], l = Math.hypot(abstand(a, b), punktZ(e, b) - punktZ(e, a));
      for (const k of jeG.get(e.geschoss) || []) {
        if (!passt(k.medium, e.medium)) continue;
        const q = lot(a, b, k.p);
        if (q.d > TOLERANZ) continue;
        if (k.stufe != null) { const am = enden.find((x) => abstand(x, k.p) <= TOLERANZ), z = am ? hoeheAbs(p, e, am) : hoeheAbs(p, e, a) + (punktZ(e, b) - punktZ(e, a)) * q.t; if (stufe(e.geschoss, e.medium, k.p, z, "leitung") !== k.stufe) continue; }
        // Endet die Leitung mit einem senkrechten Stück, gehört dessen Länge dazu
        const da = auf.find((x) => x.k === k), t = abstand(a, b) < 1e-6 ? 1 : q.t;
        if (!da) auf.push({ k, s: s + (abstand(a, b) < 1e-6 ? 0 : q.t) * l });
        else if (da.s > 1e-6 && i === e.punkte.length - 1 && Math.abs(da.s - s) < 1e-6 && t === 1 && abstand(a, b) < 1e-6) da.s = s + l;
      }
      s += l;
    }
    auf.sort((x, y) => x.s - y.s);
    for (let i = 1; i < auf.length; i++) {
      const u = auf[i - 1], v = auf[i], mitteS = (u.s + v.s) / 2;
      kanten.push({ id: "t" + kanten.length, el: e.id, medium: e.medium, dn: dnBei(e, mitteS), von: u.k.id, nach: v.k.id, laenge: rund(v.s - u.s), s0: rund(u.s), s1: rund(v.s) });
      u.k.grad++; v.k.grad++;
    }
  }
  // 4) Stränge zwischen den Geschossen
  const keys = new Set(p.elemente.filter((e) => e.typ === "strang" && e.strang && (!will || will.has(e.medium))).map((e) => e.strang));
  const kVon = (e) => knoten.find((k) => k.an.some((a) => a.el === e.id));
  for (const key of keys) {
    const l = strangVerlauf(p, key);
    for (let i = 1; i < l.length; i++) {
      const u = l[i - 1], o = l[i], ku = kVon(u), ko = kVon(o), pu = PFEILE[u.pfeil], po = PFEILE[o.pfeil];
      if (!ku || !ko || ku === ko || !pu || !po || !pu.oben || !po.unten) continue;
      const luft = pu.oben === "lueftung" || po.unten === "lueftung", ab = pu.fluss === "ab" && !luft;
      kanten.push({ id: "t" + kanten.length, el: ab ? o.id : u.id, strang: key, medium: luft ? "lu" : u.medium, dn: (ab ? o : u).dnBerechnet || (ab ? o : u).dn, von: (ab ? ko : ku).id, nach: (ab ? ku : ko).id, laenge: rund(Math.abs(ko.p[2] - ku.p[2])) });
      ku.grad++; ko.grad++;
    }
  }
  // Die Zirkulation endet mit Absicht auf der Warmwasserleitung
  const aufWarm = (k) => p.elemente.some((e) => e.typ === "leitung" && e.medium === "tww" && e.geschoss === k.geschoss && e.punkte.some((q, i) => i && lot(e.punkte[i - 1], q, k.p).d <= 0.02));
  for (const k of knoten) {
    if (k.art === "ende") { if (k.grad > 2) k.art = "abzweig"; else if (k.grad === 2) k.art = "verbindung"; else if (k.medium === "twz" && aufWarm(k)) k.art = "muendung"; else offen.push(k.id); }
  }
  // 5) zusammenhängende Teile
  const eltern = new Map(knoten.map((k) => [k.id, k.id]));
  const wurzel = (i) => { while (eltern.get(i) !== i) { eltern.set(i, eltern.get(eltern.get(i))); i = eltern.get(i); } return i; };
  for (const k of kanten) eltern.set(wurzel(k.von), wurzel(k.nach));
  const teile = new Map();
  for (const k of kanten) { const w = wurzel(k.von); if (!teile.has(w)) teile.set(w, { medien: new Set(), knoten: new Set(), kanten: [] }); const t = teile.get(w); t.medien.add(k.medium); t.knoten.add(k.von).add(k.nach); t.kanten.push(k.id); }
  return { knoten, kanten, offen, netze: [...teile.values()].map((t) => ({ medien: [...t.medien], knoten: [...t.knoten], kanten: t.kanten })) };
}
// Rechenergebnisse zurückschreiben: ergebnis = { [kantenId]: { dn, … } } zu genau diesem netz()-Ergebnis.
// Von Hand festgelegte Dimensionen (element.dnFest) bleiben gültig, das Ergebnis steht trotzdem daneben.
export function abschnitteSetzen(p, n, ergebnis) {
  const nachId = new Map(p.elemente.map((e) => [e.id, e])), neu = new Map();
  for (const k of n.kanten) {
    const x = ergebnis[k.id], e = nachId.get(k.el);
    if (!x || !e) continue;
    if (e.typ === "strang") { e.dnBerechnet = x.dn; e.berechnet = x; continue; }
    if (!neu.has(e)) neu.set(e, []);
    neu.get(e).push({ ...x, von: k.s0, bis: k.s1 });
  }
  for (const [e, l] of neu) e.abschnitte = l.sort((a, b) => a.von - b.von);
  return p;
}

// --- Prüfen und Reparieren (beim Laden, Speichern und nach dem Einlesen) ------------------------
const istP = (q) => Array.isArray(q) && q.length >= 2 && q.length <= 3 && Number.isFinite(q[0]) && Number.isFinite(q[1]) && (q[2] == null || Number.isFinite(q[2]));
const PFLICHT = {
  wand: (e) => istP(e.a) && istP(e.b) && e.dicke > 0, oeffnung: (e) => !!e.wand && Number.isFinite(e.abstand) && e.breite > 0,
  raum: (e) => Array.isArray(e.umriss) && e.umriss.length > 2 && e.umriss.every(istP), gegenstand: (e) => istP(e.p) && !!(KATALOG[e.art] || e.symbol),
  leitung: (e) => Array.isArray(e.punkte) && e.punkte.length > 1 && e.punkte.every(istP) && !!MEDIEN[e.medium], strang: (e) => istP(e.p) && !!MEDIEN[e.medium] && !!PFEILE[e.pfeil],
  text: (e) => istP(e.p), mass: (e) => Array.isArray(e.punkte) && e.punkte.length > 1 && e.punkte.every(istP) && istP(e.lage),
  linie: (e) => Array.isArray(e.punkte) && e.punkte.length > 1 && e.punkte.every(istP), bereich: (e) => Array.isArray(e.umriss) && e.umriss.length > 2 && e.umriss.every(istP),
  durchbruch: (e) => istP(e.p) && e.breite > 0 && e.hoehe > 0 && e.tiefe > 0 && ["wand", "decke", "boden", "senkrecht", "waagerecht"].includes(e.art) && (!inWand(e) || Number.isFinite(e.z)), schnitt: (e) => istP(e.a) && istP(e.b) && abstand(e.a, e.b) > 0.1 && e.tiefe > 0,
  heizkreis: (e) => Array.isArray(e.punkte) && e.punkte.length > 1 && e.punkte.every(istP),
};
// Liefert { projekt, probleme:[Text] }. Wirft nur, wenn es gar kein CAD-Projekt ist.
export function pruefen(roh) {
  if (!roh || typeof roh !== "object" || roh.format !== FORMAT) throw new Error("Das ist kein TGA-CAD-Projekt.");
  if (roh.version > VERSION) throw new Error("Dieses Projekt stammt aus einer neueren Version. Bitte die App neu laden.");
  const p = klon(roh), probleme = [];
  p.name = String(p.name || "Projekt").slice(0, 200);
  p.massstab = p.massstab > 0 ? p.massstab : 50;
  p.plankopf = p.plankopf || {}; p.einstellungen = p.einstellungen || {};
  p.geschosse = (Array.isArray(p.geschosse) ? p.geschosse : []).filter((g) => g && g.id && Number.isFinite(g.z));
  if (!p.geschosse.length) p.geschosse = neuesProjekt().geschosse;
  for (const g of p.geschosse) if (!(g.hoehe > 0)) g.hoehe = 2.75;
  p.layer = (Array.isArray(p.layer) ? p.layer : []).filter((l) => l && l.id);
  for (const l of STANDARD_LAYER) if (!layerVon(p, l.id)) p.layer.push(klon(l));
  p.hintergrund = (Array.isArray(p.hintergrund) ? p.hintergrund : []).filter((h) => h && h.id && geschoss(p, h.geschoss));
  const ids = new Set(); let kaputt = 0, doppelt = 0;
  p.elemente = (Array.isArray(p.elemente) ? p.elemente : []).filter((e) => {
    const ok = e && PFLICHT[e.typ] && geschoss(p, e.geschoss) && PFLICHT[e.typ](e);
    if (!ok) { kaputt++; return false; }
    if (!e.id || ids.has(e.id)) { e.id = neueId(); doppelt++; }
    ids.add(e.id);
    if (!layerVon(p, e.layer)) e.layer = layerVon(p, e.medium) ? e.medium : "hilfe";
    return true;
  });
  const ohne = p.elemente.length;
  p.elemente = p.elemente.filter((e) => e.typ !== "oeffnung" || ids.has(e.wand));
  kaputt += ohne - p.elemente.length;
  if (Array.isArray(p.layouts)) p.layouts = p.layouts.filter((l) => l && l.id && geschoss(p, l.geschoss)); else delete p.layouts;
  if (Array.isArray(p.beschriftungsstile)) p.beschriftungsstile = p.beschriftungsstile.map(stilPruefen);
  if (kaputt) probleme.push(`${kaputt} unvollständige${kaputt === 1 ? "s Element wurde" : " Elemente wurden"} weggelassen.`);
  if (doppelt) probleme.push(`${doppelt} doppelte Kennungen wurden neu vergeben.`);
  return { projekt: p, probleme };
}
// Kurzfassung für die Projektliste
export const kurz = (p) => ({ geschosse: p.geschosse.length, elemente: p.elemente.length, leitungen: p.elemente.filter((e) => e.typ === "leitung").length,
  gegenstaende: p.elemente.filter((e) => e.typ === "gegenstand").length, meter: Math.round(p.elemente.reduce((s, e) => s + (e.typ === "leitung" ? leitungLaenge(e) : 0), 0) * 10) / 10 });

// --- Eingelesenes Geschoss übernehmen (Grundriss-Leser → Projekt) --------------------------------
// g = { name, kurz?, z, hoehe, waende:[{ id?, a, b, dicke, hoehe?, art, unsicher? }], oeffnungen:[{ id?, wand, art, abstand, breite, hoehe, bruestung }],
//       raeume:[{ id?, name, nr?, nutzung?, umriss, hoehe?, beheizt?, temperatur?, unsicher? }] }
// opt.geschoss = vorhandenes Geschoss füllen (dessen Wände, Öffnungen und Räume werden ersetzt, Leitungen und Gegenstände bleiben).
// opt.decke = Fußbodenaufbau + Rohdecke in m: g.hoehe ist dann die Raumhöhe aus dem Plan. Als Geschosshöhe zählt der Abstand zum Fußboden
// darüber, ohne Geschoss darüber Raumhöhe + decke. Das Geschoss darunter wird genauso angeglichen.
// Ändert p direkt, liefert die Id des Geschosses.
export function geschossUebernehmen(p, g, opt = {}) {
  let ziel = opt.geschoss && geschoss(p, opt.geschoss);
  if (ziel) {
    p.elemente = p.elemente.filter((e) => e.geschoss !== ziel.id || !["wand", "oeffnung", "raum"].includes(e.typ));
    for (const k of ["name", "kurz", "z", "hoehe"]) if (g[k] != null && g[k] !== "") ziel[k] = g[k];
  } else {
    ziel = { id: neueId("g"), name: g.name || "Geschoss", kurz: g.kurz || String(g.name || "G").slice(0, 3).toUpperCase(), z: Number(g.z) || 0, hoehe: g.hoehe > 0 ? g.hoehe : 2.75 };
    p.geschosse.push(ziel);
  }
  p.geschosse.sort((a, b) => a.z - b.z);
  if (opt.decke) {
    ziel.hoehe = rund(ziel.hoehe + opt.decke, 3);
    const i = p.geschosse.indexOf(ziel);
    for (const [u, o] of [[p.geschosse[i - 1], ziel], [ziel, p.geschosse[i + 1]]]) if (u && o) { const d = rund(o.z - u.z, 3); if (d >= 1.8 && d <= u.hoehe + 1.2) u.hoehe = d; } // größer: dazwischen fehlt noch ein Geschoss
  }
  const ids = new Set(p.elemente.map((e) => e.id)), neu = new Map();
  const rein = (typ, x) => {
    const e = neuesElement(typ, { ...x, geschoss: ziel.id });
    if (!x.id || ids.has(x.id)) e.id = neueId();
    ids.add(e.id); if (x.id) neu.set(x.id, e.id);
    p.elemente.push(e);
    return e;
  };
  for (const w of g.waende || []) rein("wand", w);
  for (const o of g.oeffnungen || []) if (neu.has(o.wand)) rein("oeffnung", { ...o, wand: neu.get(o.wand) });
  for (const r of g.raeume || []) rein("raum", r);
  return ziel.id;
}
