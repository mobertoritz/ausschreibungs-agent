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
import { gebaeudeErkennen, raeumeErgaenzen, wandUmriss, de } from "./erkennen.js";
import { massstabMitKi, kiInGebaeude } from "./ki.js";
import { abstand, grenzen, punktInPoly, runden } from "./geometrie.js";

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

// Scans: mehrere Deutungen rechnen (Strichstärke, Wände hohl oder gefüllt) und die mit dem stimmigsten Grundriss nehmen
export function guete(geb) {
  let z = 0; for (const r of geb.raeume) z += r.flaeche >= 2.5 ? 1 + Math.min(r.flaeche, 25) / 25 : r.flaeche >= 1 ? 0.3 : -0.2;
  return z - 0.06 * geb.waende.filter((w) => w.unsicher).length - 0.04 * geb.oeffnungen.filter((o) => o.unsicher).length - 0.02 * geb.waende.length;
}
function besteVariante(plan, f, ursprung, opt) {
  let best = null;
  for (const linien of plan.varianten) {
    const m = inMeter({ ...plan, linien }, f, ursprung);
    for (const gefuellt of [undefined, true, false]) {
      const geb = gebaeudeErkennen(m, { ...opt, gefuellt }), q = guete(geb);
      if (!best || q > best.q + 0.001) best = { q, m, geb };
    }
  }
  return best;
}

// opt.faktor = vom Nutzer festgelegter Maßstab (Meter je Einheit) geht immer vor
export function erkennen(plan, opt = {}) {
  let ms = opt.faktor ? { faktor: opt.faktor, sicher: true, text: "Maßstab von Hand festgelegt" } : plan.ki ? massstabMitKi(plan) : massstabFinden(plan);
  if (!ms.faktor) return { massstab: ms, plan, m: null, gebaeude: null, fehler: "Der Maßstab ist nicht zu erkennen. Bitte zwei Punkte mit bekanntem Abstand anklicken und das Maß eintragen, zum Beispiel eine Außenwand." };
  const lauf = (f) => {
    const g = planGrenzen(plan), { m, geb: erst } = plan.varianten ? besteVariante(plan, f, [g.x1, g.y1], opt) : (() => { const m = inMeter(plan, f, [g.x1, g.y1]); return { m, geb: gebaeudeErkennen(m, opt) }; })();
    let geb = erst, ki = null;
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
  if (g.teile > 1) l.push({ art: "hinweis", stufe: "warnung", text: `Auf dem Blatt sind ${g.teile} getrennte Zeichnungen. Mit „Ausschnitt“ ein Geschoss auswählen, dann das nächste.` });
  for (const w of g.warnungen) l.push({ ...w, art: "hinweis" });
  const mitte = (w) => ({ x: (w.a[0] + w.b[0]) / 2, y: (w.a[1] + w.b[1]) / 2 });
  for (const w of g.waende) if (w.unsicher) l.push({ stufe: "warnung", art: "wand", id: w.id, text: w.unsicher, ...mitte(w) });
  for (const o of g.oeffnungen) if (o.unsicher) { const w = g.waende.find((x) => x.id === o.wand); if (w) l.push({ stufe: "warnung", art: "oeffnung", id: o.id, text: o.unsicher, ...mitte(w) }); }
  for (const r of g.raeume) if (r.unsicher) l.push({ stufe: "warnung", art: "raum", id: r.id, text: `${r.name}: ${r.unsicher}`, x: r.polygon[0][0], y: r.polygon[0][1] });
  return l;
}

// Wohin mit dem Gebäude? Erstes Geschoss: äußere Hausecke auf 0/0. Jedes weitere so verschieben, dass
// möglichst viele Wände über denen des vorhandenen Geschosses liegen. Liefert { dx, dy, sicher }.
export function ausrichtung(geb, vorhanden = null) {
  const u = grenzen(geb.waende.flatMap(wandUmriss));
  if (!vorhanden || !vorhanden.length) return { dx: -u.x1, dy: -u.y1, sicher: true };
  const achsen = (l, k) => l.filter((w) => Math.abs(w.a[k] - w.b[k]) < 0.02).map((w) => ({ v: (w.a[k] + w.b[k]) / 2, l: abstand(w.a, w.b), d: w.dicke }));
  const stimmen = (k) => { // k = 0: senkrechte Wände geben dx, k = 1: waagerechte geben dy
    const alt = achsen(vorhanden, k), neu = achsen(geb.waende, k), v = alt.flatMap((a) => neu.map((n) => ({ d: a.v - n.v, g: Math.min(a.l, n.l) * (Math.abs(a.d - n.d) < 0.03 ? 1 : 0.3) })));
    let best = null; for (const x of v) { const nah = v.filter((y) => Math.abs(y.d - x.d) < 0.03), g = nah.reduce((z, y) => z + y.g, 0); if (!best || g > best.g) best = { g, d: nah.reduce((z, y) => z + y.d * y.g, 0) / g }; }
    return best && { d: best.d, anteil: best.g / Math.min(alt.reduce((z, x) => z + x.l, 0), neu.reduce((z, x) => z + x.l, 0)) };
  };
  const x = stimmen(0), y = stimmen(1), a = grenzen(vorhanden.flatMap(wandUmriss));
  return { dx: x ? x.d : a.x1 - u.x1, dy: y ? y.d : a.y1 - u.y1, sicher: !!(x && y && x.anteil > 0.45 && y.anteil > 0.45) };
}
// Maßstab ändern, ohne neu zu erkennen: von Hand korrigierte Wände und Namen bleiben erhalten
export function skalieren(geb, q) {
  const p = (x) => [runden(x[0] * q), runden(x[1] * q)];
  return { ...geb, waende: geb.waende.map((w) => ({ ...w, a: p(w.a), b: p(w.b), dicke: runden(w.dicke * q) })), oeffnungen: geb.oeffnungen.map((o) => ({ ...o, abstand: runden(o.abstand * q), breite: runden(o.breite * q) })),
    raeume: geb.raeume.map((r) => ({ ...r, polygon: r.polygon.map(p), flaeche: runden(r.flaeche * q * q, 2) })) };
}

export function fuerZeichenflaeche(stand, { name = "Erdgeschoss", kurz = "EG", z = 0, hoehe = null, versatz = null } = {}) {
  const { dx, dy } = versatz || { dx: 0, dy: 0 }, v = (p) => [runden(p[0] + dx), runden(p[1] + dy)];
  const g = stand.gebaeude, h = g.raeume.map((r) => r.hoehe).filter(Boolean), raumhoehe = hoehe || (h.length ? Math.max(...h) : 2.5);
  return { name, kurz, z, hoehe: raumhoehe,
    waende: g.waende.map((w) => ({ id: w.id, a: v(w.a), b: v(w.b), dicke: w.dicke, hoehe: raumhoehe, art: w.art, unsicher: w.unsicher || null })),
    oeffnungen: g.oeffnungen.filter((o) => g.waende.some((w) => w.id === o.wand)).map(({ art, ...o }) => ({ ...o, art: art === "fenster" ? "fenster" : "tuer", ...(art === "durchgang" ? { durchgang: true } : {}) })),
    raeume: g.raeume.map((r) => ({ id: r.id, name: r.name, nutzung: r.nutzung, umriss: r.polygon.map(v), flaeche: r.flaeche, flaeche_plan: r.flaeche_plan ?? null, hoehe: r.hoehe || raumhoehe, beheizt: r.beheizt, unsicher: r.unsicher || null })) };
}
// Raumstempel (Name, m², lichte Höhe) im Raum: die schreibt FreeCAD am erkannten Raum selbst, sonst stünde alles doppelt da
const stempel = (t, raeume) => { const r = raeume.find((x) => punktInPoly(t.x, t.y, x.polygon)); return !!r && (t.text.trim() === r.name || /^\D{0,12}\d+[.,]?\d*\s*(m²|m2|qm)$|^(LH|RH|LRH)\b/i.test(t.text.trim())); };
// Plan als Hintergrund: { layer, linien:[[x1,y1,x2,y2,layerNr]], texte }
export function hintergrund(m0, versatz = null, raeume = []) {
  const m = versatz ? inMeter(m0, 1, [-versatz.dx, -versatz.dy]) : m0;
  const layer = [], nr = new Map(), n = (l) => { const k = l || "Plan"; if (!nr.has(k)) { nr.set(k, layer.length); layer.push(k); } return nr.get(k); };
  const linien = m.linien.map((l) => [runden(l.a[0]), runden(l.a[1]), runden(l.b[0]), runden(l.b[1]), n(l.layer)]);
  for (const b of m.boegen) { const t = Math.max(3, Math.ceil(Math.abs(b.w2 - b.w1) / 0.2)), p = (i) => { const w = b.w1 + ((b.w2 - b.w1) * i) / t; return [runden(b.m[0] + b.r * Math.cos(w)), runden(b.m[1] + b.r * Math.sin(w))]; }; for (let i = 0; i < t; i++) linien.push([...p(i), ...p(i + 1), n(b.layer)]); }
  return { layer, linien, texte: m0.texte.filter((t) => !stempel(t, raeume)).map((t) => ({ ...t, x: t.x + (versatz?.dx || 0), y: t.y + (versatz?.dy || 0) })).map((t) => ({ x: runden(t.x), y: runden(t.y), h: runden(t.h), text: t.text, winkel: t.winkel || 0 })) };
}
// Auflösung, mit der eine gescannte PDF-Seite (Größe in Punkt) in ein Bild umgerechnet wird
// Möglichst die echte Auflösung des Scans: Umrechnen macht Striche unscharf
export const scanDpi = (plan) => Math.min(plan.bildDpi >= 140 && plan.bildDpi <= 310 ? plan.bildDpi : 250, Math.round((4500 * 72) / Math.max(plan.breite, plan.hoehe)));
