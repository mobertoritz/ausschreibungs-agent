// Tests für den IFC-Leser (public/ifc/ifc-lesen.js) mit der Beispiel-IFC aus test/hilfe/ifc-beispiel.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { farbeFuer, FARBEN } from "../public/ifc/ifc-ansicht.js";
import { ifcLesen, IfcFehler, textDekodieren, geometriePacken, geometrieEntpacken, zumSpeichern } from "../public/ifc/ifc-lesen.js";
import { kurzfassung } from "../src/ifc.js";
import { beispielIfc } from "./hilfe/ifc-beispiel.mjs";

const m = ifcLesen(beispielIfc());

test("Räume, Flächen und Geschosse", () => {
  assert.equal(m.schema, "IFC4");
  assert.deepEqual(m.geschosse.map((g) => g.name), ["EG", "OG"]);
  assert.equal(m.raeume.length, 9);
  const kueche = m.raeume.find((r) => r.nr === "0.02");
  assert.equal(kueche.name, "Küche");
  assert.equal(kueche.flaeche, 12.11);
  const wc = m.raeume.find((r) => r.nr === "0.04");
  assert.equal(wc.quelle, "Geometrie"); // ohne Mengen: aus der Raumform
  assert.equal(wc.flaeche, 3.95);
  assert.equal(m.raeume.find((r) => r.nr === "0.01").grenzen.aussen, 2);
});

test("Bauteile mit Eigenschaften und Schichtaufbau", () => {
  const wand = m.bauteile.find((b) => b.name === "AW Nord");
  assert.equal(wand.psets.Pset_WallCommon.ThermalTransmittance, 0.21);
  assert.deepEqual(wand.material.map((x) => x.dicke), [175, 140, 15]);
  assert.equal(wand.mengen.BaseQuantities.Length, 10);
  const fenster = m.bauteile.find((b) => b.art === "Fenster");
  assert.equal(fenster.typname, "Fenster 120/140 Uw 0,95");
  assert.equal(fenster.psets.Pset_WindowCommon.ThermalTransmittance, 0.95);
  assert.equal(m.arten.find((a) => a.art === "Wand").anzahl, 16);
});

test("3D-Form und Packen", () => {
  assert.ok(m.geometrie.teile.length > 30);
  assert.ok(Math.abs(m.geometrie.groesse[0] - 10.6) < 0.01);
  const g = geometrieEntpacken(geometriePacken(m.geometrie));
  assert.equal(g.teile.length, m.geometrie.teile.length);
  assert.equal(g.teile[2].pos[4], m.geometrie.teile[2].pos[4]);
});

test("Fehlerfälle und Umlaute", () => {
  assert.throws(() => ifcLesen("hallo"), (e) => e instanceof IfcFehler && e.code === "kein-ifc");
  assert.throws(() => ifcLesen(""), (e) => e.code === "leer");
  assert.throws(() => ifcLesen("ISO-10303-21;\nHEADER;ENDSEC;\nDATA;\nENDSEC;"), (e) => e.code === "kaputt");
  const abgeschnitten = beispielIfc().slice(0, 30000);
  assert.ok(ifcLesen(abgeschnitten).hinweise.some((h) => /abgeschnitten/.test(h)));
  assert.equal(textDekodieren("K\\X2\\00FC\\X0\\che \\X\\E4"), "Küche ä");
});

test("Speichern: Kurzfassung und Kürzen", () => {
  const k = kurzfassung(zumSpeichern(m));
  assert.equal(k.raeume, 9);
  assert.equal(k.bauteile, 34);
  const klein = zumSpeichern(m, 6000);
  assert.ok(klein.gekuerzt);
  assert.ok(JSON.stringify(klein).length < 15450);
});

test("Modell nur mit Räumen: Räume sind beim Öffnen da und kräftig gezeichnet", () => {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL("../public/projekte-ifc.js", import.meta.url), "utf8").match(/function ifcStart[\s\S]*?\n}\n/)[0] + "globalThis.f = ifcStart;", ctx);
  const start = (...k) => { const r = ctx.f(k.map((kat) => ({ kat }))); return [[...r.kats], r.raeume]; };
  assert.deepEqual(start("raum"), [[], true]);
  assert.deepEqual(start("raum", "moebel"), [[], true]);
  assert.deepEqual(start("moebel"), [["moebel"], false]);
  assert.deepEqual(start("wand", "raum", "moebel"), [["wand"], false]);
  assert.ok(farbeFuer("raum", false, true)[3] > 0.5);
  assert.notDeepEqual(farbeFuer("raum", false, true, 0), farbeFuer("raum", false, true, 1));
  assert.deepEqual(farbeFuer("raum", false, false), FARBEN.raum); // mit Bauteilen bleibt es der Hauch
});
