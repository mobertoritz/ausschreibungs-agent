// =====================================================================
//  TGA-CAD – Strangschema als DXF und PDF
//  Übersetzt die Zeichenteile aus schemaZeichnen() (mm auf dem Blatt) für die gemeinsame Ausgabe (ausgabe.js).
//  Schema ohne Maßstab: massstab 1000, damit ist 1 mm auf dem Papier 1 m in den Teilen.
// =====================================================================
import { dxfText, pdfDatei, planSeite } from "./ausgabe.js";

const kreis = (x, y, r) => Array.from({ length: 32 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 16), y + r * Math.sin((i * Math.PI) / 16)]);
const ROT = "#dc2626";
// mitteY: Die Ausgabe setzt Text auf die Mitte seiner Höhe, die Zeichenteile nennen die Grundlinie
function teile(bild, mitteY) {
  return bild.teile.map((f) => {
    const farbe = f.warnung || f.fehler ? { farbe: ROT } : {};
    if (f.t === "t") {
      const w = f.dreh || 0, a = (w * Math.PI) / 180, h = mitteY(f) ? f.h / 2 : 0;
      return { l: f.layer, t: f.text, x: f.x - Math.sin(a) * h, y: f.y + Math.cos(a) * h, h: f.h, w, anker: f.anker, fett: f.fett, ...farbe };
    }
    const p = []; if (f.t === "l") for (let i = 0; i < f.p.length; i += 2) p.push([f.p[i], f.p[i + 1]]);
    return { l: f.layer, p: f.t === "k" ? kreis(f.x, f.y, f.r) : p, zu: f.t === "k" || !!f.zu, fuell: f.voll === "weiss" ? "papier" : typeof f.voll === "string" ? f.voll : f.voll ? "layer" : null, wand: f.wand, linie: f.s || "voll", staerke: f.b, ...farbe };
  });
}
// Nur Layer, die vorkommen, und immer sichtbar. Rot für Warnungen bekommt einen eigenen Layer, damit es auch im DXF rot ist.
function layerFuer(bild, layer, warnung = "ABW_Schema_Warnung") {
  const da = new Set(bild.teile.map((f) => f.layer));
  return [...layer.filter((l) => da.has(l.id)).map((l) => ({ ...l, sichtbar: true, drucken: true })), { id: "schema_warnung", name: warnung, farbe: ROT, aci: 1, staerke: 0.5, linie: "voll" }];
}
export const schemaDxf = (bild, layer, warnung) => dxfText({ layer: layerFuer(bild, layer, warnung), massstab: 1000, einheit: "m", teile: teile(bild, () => true).map((t) => (t.farbe ? { ...t, l: "schema_warnung" } : t)) }).replace("$INSUNITS\r\n70\r\n6", "$INSUNITS\r\n70\r\n4");
export function schemaPdf(bild, layer, projekt, titel = "Strangschema Abwasser") {
  const daten = { layer: layerFuer(bild, layer), teile: teile(bild, (f) => f.anker === "m"), plankopf: { bauvorhaben: projekt.name, ...projekt.plankopf, plan: titel, masstabText: "ohne" } };
  // Kleinstes Blatt, auf dem das Schema höchstens um ein Viertel verkleinert wird (auf A0 so weit wie nötig)
  let fehler;
  for (const format of ["A4", "A3", "A2", "A1", "A0"]) for (const massstab of format === "A0" ? [1000, 1330, 1800, 2500, 4000] : [1000, 1100, 1200, 1330]) {
    try { return pdfDatei({ titel, seiten: [planSeite({ ...daten, massstab, format })] }); } catch (e) { fehler = e; }
  }
  throw fehler;
}
