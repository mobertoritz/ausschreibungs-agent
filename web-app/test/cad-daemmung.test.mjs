// Dicke der Dämmung nach Rohr und Lage, und: beide Häuser bleiben auch nach dem Berechnen ohne Zusammenstoß
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { DAEMMUNG, daemmungEng, daemmungNach, daemmungVon } from "../public/cad/daemmung.js";
import { koerper } from "../public/cad/hoehen.js";
import { neuesElement } from "../public/cad/modell.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { berechne, eintragen } from "../public/cad/rechnen/netz-cad.js";
import { regelnAus, standardRegeln } from "../public/cad/routing.js";
import { anwenden3d, platzSchaffen, verlegen3d } from "../public/cad/routing-3d.js";
import { mehrfamilienhaus } from "./hilfe/grundrisse.mjs";

const rechnen = (p) => eintragen(p, berechne(p)), fehler = (p) => pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => m.geschoss + ": " + m.text);

test("Dicke je Rohr und Lage: warm im Schacht 20, 30 oder so dick wie das Rohr, im beheizten Bereich 9 mm", () => {
  const mm = (...x) => Math.round(daemmungNach(...x) * 1000);
  assert.deepEqual([12, 20, 25, 32, 40, 65, 125].map((dn) => mm("hvl", dn, "schacht")), [20, 20, 30, 30, 40, 65, 100]);
  for (const lage of ["keller", "decke", "bodenkalt"]) assert.equal(mm("tww", 25, lage), 30, lage);
  assert.equal(mm("hrl", 25, "boden"), 9); assert.equal(mm("tww", 15, "wand"), 9);
  assert.equal(mm("twz", 15, "boden"), 20, "Zirkulation immer voll");
  assert.deepEqual(["schacht", "decke", "boden", "keller"].map((l) => mm("twk", 20, l)), [13, 13, 9, 9]);
  assert.equal(mm("sw", 100, "schacht"), 0);
  assert.equal(daemmungEng(0.03), 0.015); assert.equal(daemmungEng(DAEMMUNG.beheizt), DAEMMUNG.beheizt); assert.equal(daemmungEng(0), 0);
});

test("Einstellung: von selbst nach Rohr und Lage, eine eigene Dicke gilt überall, auch in älteren Projekten", () => {
  assert.equal(daemmungVon(standardRegeln(), "hvl", 25, "keller"), 0.03);
  const alt = regelnAus({ heizung: { daemmung: 0.013 } });
  assert.equal(alt.heizung.daemmart, "fest"); assert.equal(daemmungVon(alt, "hvl", 25, "keller"), 0.013); assert.equal(daemmungVon(alt, "tww", 25, "keller"), 0.03);
  assert.equal(regelnAus({ heizung: { daemmung: 0.013, daemmart: "auto" } }).heizung.daemmart, "auto");
});

test("Im Modell zählt die Lage: gleiches Rohr im Keller dicker als im Fußboden darüber", () => {
  const p = mehrfamilienhaus();
  for (const [gid, z] of [["kg", 2], ["og", -0.1]]) p.elemente.push(neuesElement("leitung", { geschoss: gid, medium: "hvl", dn: 25, punkte: [[2, 2, z], [4, 2, z]], id: "h-" + gid }));
  const k = koerper(p, standardRegeln()), r = (id) => k.find((x) => x.el === id);
  assert.ok(Math.abs(r("h-kg").r - r("h-og").r - 0.021) < 1e-6);
  assert.ok(r("h-kg").eng < r("h-kg").r); assert.equal(r("h-og").eng, r("h-og").r);
});

for (const [name, haus, gids] of [["Beispielhaus", beispielProjekt, ["eg", "og"]], ["Mehrfamilienhaus", mehrfamilienhaus, ["kg", "eg", "og"]]]) {
  test(`${name}: verlegen, berechnen, Platz schaffen, noch einmal berechnen – kein Zusammenstoß`, async () => {
    const p = haus(); anwenden3d(p, verlegen3d(p, { geschosse: gids, ersetzen: true })); assert.deepEqual(fehler(p), []);
    rechnen(p); const hand = p.elemente.find((e) => e.typ === "leitung" && e.medium === "sw").id;
    const vorher = JSON.stringify(p.elemente), e = await platzSchaffen(p, { rechnen, frist: 900, feinschliff: 15 }); assert.equal(JSON.stringify(p.elemente), vorher, "ändert das Projekt nicht selbst");
    if (e.umwege.length) assert.ok(e.umwege.every((u) => gids.includes(u.geschoss) && u.medien.every((m) => m !== "sw")), "Abwasser behält seinen Weg");
    anwenden3d(p, e); assert.ok(p.elemente.some((x) => x.id === hand)); assert.deepEqual(fehler(p), []);
    rechnen(p); assert.deepEqual(fehler(p), []);
    if (haus === mehrfamilienhaus) for (const l of p.elemente) if (l.typ === "leitung" && l.geschoss !== "kg") for (const q of l.punkte) assert.ok(q[0] < 7.72 || q[0] > 10.28, `${l.medium} verlässt die Wohnung: ${q}`);
  });
}
