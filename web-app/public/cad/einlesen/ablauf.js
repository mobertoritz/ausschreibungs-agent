// =====================================================================
//  Einlesen von Anfang bis Ende, ohne Oberfläche:
//    plan  = await planOeffnen(bytes, name, { seite })      Datei lesen (DWG, DXF, PDF)
//    stand = erkennen(plan, { faktor, wandLayer, raumhoehe })  Maßstab + Gebäude
//    g     = fuerZeichenflaeche(stand, geschoss)              Format der Zeichenfläche / Heizlast
//  Scans: Der Aufrufer rechnet die PDF-Seite in ein Bild um (Canvas) und gibt es an planAusBild().
// =====================================================================
import { dwgLesen } from "../dwg.js";
import { pdfOeffnen, pdfSeiteLesen } from "./pdf.js";
import { scanLesen } from "./scan.js";
import { inMeter, massstabFinden, flaechenProbe, planGrenzen } from "./plan.js";
import { gebaeudeErkennen, raeumeErgaenzen, de } from "./erkennen.js";
import { massstabMitKi, kiInGebaeude } from "./ki.js";
import { runden } from "./geometrie.js";

export const DATEIARTEN = ".dwg,.dxf,.pdf,.png,.jpg,.jpeg";
export function dateiArt(bytes, name = "") {
  const k = String.fromCharCode(...bytes.subarray(0, 1024));
  if (/^AC10\d\d/.test(k)) return "dwg";
  if (k.includes("%PDF-")) return "pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "bild";
  if (k.startsWith("\u0089PNG")) return "bild";
  if (/^AutoCAD Binary DXF/.test(k) || /^\s*(0\s*\r?\n\s*SECTION|999)/.test(k)) return "dxf";
  const e = (name.match(/\.(\w+)$/) || [])[1];
  if (/^(dwg|dxf|pdf)$/i.test(e || "")) return e.toLowerCase(); // Der Leser meldet dann genau, was kaputt ist
  throw new Error("Diese Datei kann nicht gelesen werden. Möglich sind DWG, DXF, PDF, PNG und JPG.");
}
export async function planOeffnen(bytes, name = "", { seite = 1 } = {}) {
  if (!bytes || !bytes.length) throw new Error("Die Datei ist leer.");
  const art = dateiArt(bytes, name);
  if (art === "bild") return { quelle: "bild", bildNoetig: true, seiten: 1 };
  if (art !== "pdf") { const p = await dwgLesen(bytes, name); if (!p.linien.length) throw new Error("In der Zeichnung wurden keine Linien gefunden. Vielleicht liegt der Grundriss in einer externen Referenz, die nicht mitgeschickt wurde."); return { ...p, seiten: 1 }; }
  const doc = await pdfOeffnen(bytes);
  if (seite < 1 || seite > doc.numPages) throw new Error(`Das PDF hat nur ${doc.numPages} Seite${doc.numPages === 1 ? "" : "n"}.`);
  const p = await pdfSeiteLesen(doc, seite);
  if (!p.istScan && !p.linien.length) throw new Error("Auf dieser Seite ist keine Zeichnung.");
  return { ...p, seiten: doc.numPages, bildNoetig: p.istScan, doc };
}
// bild: { data, width, height } (RGBA). dpi nur bei PDF-Seiten: dann gilt ein gedruckter Maßstab „1:100“ direkt
export function planAusBild(bild, { dpi = null } = {}) { const p = scanLesen(bild); if (dpi) p.papier = 0.0254 / dpi; return p; }

// opt.faktor = vom Nutzer festgelegter Maßstab (Meter je Einheit) geht immer vor
export function erkennen(plan, opt = {}) {
  let ms = opt.faktor ? { faktor: opt.faktor, sicher: true, text: "Maßstab von Hand festgelegt" } : plan.ki ? massstabMitKi(plan) : massstabFinden(plan);
  if (!ms.faktor) return { massstab: ms, plan, m: null, gebaeude: null, fehler: "Der Maßstab ist nicht zu erkennen. Bitte zwei Punkte mit bekanntem Abstand anklicken und das Maß eintragen, zum Beispiel eine Außenwand." };
  const lauf = (f) => {
    const g = planGrenzen(plan), m = inMeter(plan, f, [g.x1, g.y1]);
    let geb = gebaeudeErkennen(m, opt), ki = null;
    if (plan.ki && geb.waende.length) { ki = kiInGebaeude(geb, plan, f, [g.x1, g.y1]); geb = raeumeErgaenzen(geb, m, opt); }
    return { m, geb, ki, probe: flaechenProbe(geb.raeume) };
  };
  let r = lauf(ms.faktor);
  if (!opt.faktor && r.probe && r.probe.einig && Math.abs(r.probe.faktor - 1) > 0.004) {
    // Gedruckte Raumflächen sagen übereinstimmend: Der Maßstab liegt daneben
    const f = ms.faktor * r.probe.faktor;
    if (!ms.sicher || plan.ki) { const neu = lauf(f); if (neu.probe && neu.probe.einig && Math.abs(neu.probe.faktor - 1) < Math.abs(r.probe.faktor - 1)) { r = neu; ms = { faktor: f, sicher: true, text: `Maßstab an ${neu.probe.raeume} gedruckten Raumflächen geprüft` }; } }
    else if (Math.abs(r.probe.faktor - 1) > 0.03) ms = { ...ms, sicher: false, text: `${ms.text}. Die gedruckten Raumflächen passen aber nicht dazu (Längen um ${de(Math.abs(r.probe.faktor - 1) * 100, 0)} % daneben), bitte prüfen` };
  } else if (!ms.sicher && r.probe && r.probe.einig) ms = { ...ms, sicher: true, text: `${ms.text.replace(/\. Bitte.*/, "")}, passt zu ${r.probe.raeume} gedruckten Raumflächen` };
  return { massstab: ms, plan, m: r.m, gebaeude: r.geb, ki: r.ki, fehler: null };
}

// Alles, was vor der Übernahme angesehen werden sollte: [{ text, stufe, art, id, x, y }]
export function pruefliste(stand) {
  const g = stand.gebaeude, l = [];
  if (!stand.massstab.sicher) l.push({ stufe: "fehler", art: "massstab", text: stand.massstab.text });
  if (!g) return l;
  for (const w of g.warnungen) l.push({ ...w, art: "hinweis" });
  const mitte = (w) => ({ x: (w.a[0] + w.b[0]) / 2, y: (w.a[1] + w.b[1]) / 2 });
  for (const w of g.waende) if (w.unsicher) l.push({ stufe: "warnung", art: "wand", id: w.id, text: w.unsicher, ...mitte(w) });
  for (const o of g.oeffnungen) if (o.unsicher) { const w = g.waende.find((x) => x.id === o.wand); if (w) l.push({ stufe: "warnung", art: "oeffnung", id: o.id, text: o.unsicher, ...mitte(w) }); }
  for (const r of g.raeume) if (r.unsicher) l.push({ stufe: "warnung", art: "raum", id: r.id, text: `${r.name}: ${r.unsicher}`, x: r.polygon[0][0], y: r.polygon[0][1] });
  return l;
}

export function fuerZeichenflaeche(stand, { name = "Erdgeschoss", kurz = "EG", z = 0, hoehe = null } = {}) {
  const g = stand.gebaeude, h = g.raeume.map((r) => r.hoehe).filter(Boolean), raumhoehe = hoehe || (h.length ? Math.max(...h) : 2.5);
  return { name, kurz, z, hoehe: raumhoehe,
    waende: g.waende.map((w) => ({ id: w.id, a: w.a, b: w.b, dicke: w.dicke, hoehe: raumhoehe, art: w.art, unsicher: w.unsicher || null })),
    oeffnungen: g.oeffnungen.filter((o) => g.waende.some((w) => w.id === o.wand)).map(({ art, ...o }) => ({ ...o, art: art === "fenster" ? "fenster" : "tuer", ...(art === "durchgang" ? { durchgang: true } : {}) })),
    raeume: g.raeume.map((r) => ({ id: r.id, name: r.name, nutzung: r.nutzung, umriss: r.polygon, flaeche: r.flaeche, flaeche_plan: r.flaeche_plan ?? null, hoehe: r.hoehe || raumhoehe, beheizt: r.beheizt, unsicher: r.unsicher || null })) };
}
// Plan als Hintergrund: { layer, linien:[[x1,y1,x2,y2,layerNr]], texte }
export function hintergrund(m) {
  const layer = [], nr = new Map(), n = (l) => { const k = l || "Plan"; if (!nr.has(k)) { nr.set(k, layer.length); layer.push(k); } return nr.get(k); };
  const linien = m.linien.map((l) => [runden(l.a[0]), runden(l.a[1]), runden(l.b[0]), runden(l.b[1]), n(l.layer)]);
  for (const b of m.boegen) { const t = Math.max(3, Math.ceil(Math.abs(b.w2 - b.w1) / 0.2)), p = (i) => { const w = b.w1 + ((b.w2 - b.w1) * i) / t; return [runden(b.m[0] + b.r * Math.cos(w)), runden(b.m[1] + b.r * Math.sin(w))]; }; for (let i = 0; i < t; i++) linien.push([...p(i), ...p(i + 1), n(b.layer)]); }
  return { layer, linien, texte: m.texte.map((t) => ({ x: runden(t.x), y: runden(t.y), h: runden(t.h), text: t.text, winkel: t.winkel || 0 })) };
}
// Auflösung, mit der eine gescannte PDF-Seite (Größe in Punkt) in ein Bild umgerechnet wird
export const scanDpi = (plan) => Math.min(250, Math.round((4500 * 72) / Math.max(plan.breite, plan.hoehe)));
