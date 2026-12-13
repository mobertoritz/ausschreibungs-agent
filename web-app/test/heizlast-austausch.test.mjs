// Austauschformate (DXF, IFC, CSV) und PDF-Bericht der Heizlast
import { test } from "node:test";
import assert from "node:assert/strict";
import { BEISPIEL_ERFASSUNG, BEISPIEL_GEBAEUDE } from "../src/heizlast/beispiel.js";
import { entwurfAusErfassung } from "../src/heizlast/erfassen.js";
import { berechne } from "../src/heizlast/rechnen.js";
import { dxf, ifc, csv, cp1252, ifcGuid, raumGeometrie, polyFlaeche } from "../src/heizlast/austausch.js";
import { berichtPdf, jpegAusBase64 } from "../src/heizlast/bericht-pdf.js";

function projekt(mitZeichnung = true) {
  const g = structuredClone(BEISPIEL_GEBAEUDE);
  const raeume = entwurfAusErfassung(BEISPIEL_ERFASSUNG, g).raeume;
  const p = { id: "test", name: "EFH Probe", gebaeude: g, raeume, zeichnungen: [] };
  if (mitZeichnung) p.zeichnungen.push({ id: "d:1", datei: "d", seite: 1, b: 2000, h: 1400, m_pro_px: 0.01,
    raeume: { [raeume[0].id]: { u: [[0, 0], [600, 0], [600, 475], [0, 475]], p: [300, 240] }, [raeume[1].id]: { p: [800, 150] } } });
  return { p, e: berechne(p, {}) };
}

test("Geometrie: gezeichneter Umriss in Metern, Rest als Schema", () => {
  const { p, e } = projekt();
  const geo = raumGeometrie(p, e);
  assert.equal(geo.length, p.raeume.length);
  const w = geo.find((a) => a.raum.id === p.raeume[0].id);
  assert.equal(w.quelle, "plan");
  assert.ok(Math.abs(polyFlaeche(w.poly) - 28.5) < 0.01, "6,00 × 4,75 m = 28,5 m²");
  assert.equal(geo.find((a) => a.raum.id === p.raeume[1].id).quelle, "stempel");
  assert.ok(geo.filter((a) => a.quelle === "schema").length >= 5);
});

test("DXF: R12, Ebenen, Stempel mit Heizlast, Windows-1252", () => {
  const { p, e } = projekt();
  const t = dxf(p, e, { projekt: "EFH Probe" });
  assert.match(t, /AC1009/);
  for (const l of ["HL_RAUM", "HL_STEMPEL", "HL_LEISTUNG", "HL_SCHEMA"]) assert.ok(t.includes(l), l);
  assert.equal((t.match(/\r\nPOLYLINE\r\n/g) || []).length, p.raeume.length);
  const r0 = e.raeume[0];
  assert.ok(t.includes(Math.round(r0.phi_HL).toLocaleString("de-DE") + " W"));
  const b = cp1252("Küche Φ 20 °C");
  assert.equal(b[1], 0xfc); // ü
  assert.ok(!Array.from(b).includes(63), "kein Fragezeichen");
  assert.ok(t.trimEnd().endsWith("EOF"));
});

test("IFC: IFC4 mit IfcSpace je Raum und Heizlast-Eigenschaften", () => {
  const { p, e } = projekt();
  const t = ifc(p, e, { projekt: "EFH Probe", zeit: "2026-12-13T00:00:00Z" });
  assert.match(t, /FILE_SCHEMA\(\('IFC4'\)\)/);
  assert.equal((t.match(/=IFCSPACE\(/g) || []).length, p.raeume.length);
  assert.ok(t.includes("'TotalHeatLoss'") && t.includes("'Pset_SpaceThermalDesign'") && t.includes("'HL_Heizlast'") && t.includes("'NetFloorArea'"));
  assert.ok(t.includes("\\X2\\00FC\\X0\\"), "Umlaute als \\X2\\");
  // gleiche Eingabe → gleiche Datei (stabile GUIDs)
  assert.equal(t, ifc(p, e, { projekt: "EFH Probe", zeit: "2026-12-13T00:00:00Z" }));
  const g = ifcGuid("abc");
  assert.equal(g.length, 22); assert.match(g, /^[0-3][0-9A-Za-z_$]{21}$/);
});

test("CSV: Raumliste mit deutschem Komma und Gebäudezeile", () => {
  const { p, e } = projekt(false);
  const t = csv(p, e);
  const z = t.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(z[0].split(";").length, 15);
  assert.ok(z[1].includes("28,5"));
  assert.ok(z.some((x) => x.includes("Gebäudeheizlast")));
});

test("PDF-Bericht: gültiges PDF mit Grundriss-Bild", () => {
  const { p, e } = projekt();
  // kleinstes gültiges JPEG (1×1 Pixel)
  const jpg = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
  const bild = jpegAusBase64(jpg);
  assert.equal(bild.b, 1); assert.equal(bild.h, 1);
  const pr = { id: "t", name: "EFH Probe", kunde: "Max Muster", adresse: "Testweg 5", dateien: [], daten: { gebaeude: p.gebaeude, raeume: p.raeume } };
  const u = berichtPdf(pr, e, { firma: { name: "Test" }, plaene: [{ ...bild, titel: "EG" }] });
  const t = new TextDecoder("latin1").decode(u);
  assert.ok(t.startsWith("%PDF-1.4"));
  assert.ok(t.includes("/Subtype /Image") && t.includes("/DCTDecode"));
  assert.ok(t.includes("Raumweise Heizlastberechnung"));
  assert.match(t, /Seite 1 von \d/);
  // xref-Positionen stimmen
  const xref = Number(t.match(/startxref\n(\d+)/)[1]);
  assert.equal(t.slice(xref, xref + 4), "xref");
  const pos = [...t.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  pos.forEach((p0, i) => assert.ok(t.slice(p0).startsWith(`${i + 1} 0 obj`), "Objekt " + (i + 1)));
});
