import test from "node:test";
import assert from "node:assert/strict";
import { neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { layerListe, layerSchieben, nachbarn } from "../public/cad/reihenfolge.js";
import { szene } from "../public/cad/szene.js";
import { dxfProjekt, pdfProjekt } from "../public/cad/ausgabe.js";

const haus = () => { const p = neuesProjekt("Test"); for (const [typ, f] of [
  ["wand", { id: "w", a: [0, 0], b: [6, 0] }], ["gegenstand", { id: "sp", art: "speicher", p: [2, 2] }], ["leitung", { id: "ab", medium: "sw", punkte: [[0, 2], [4, 2]] }],
  ["leitung", { id: "kw", medium: "twk", punkte: [[0, 3], [4, 3]] }], ["strang", { id: "st", medium: "sw", strang: "SW 1", p: [4, 2] }], ["text", { id: "tx", text: "Hallo", p: [3, 3] }],
]) p.elemente.push(neuesElement(typ, { geschoss: "eg", ...f })); return p; };
const folge = (p, opt) => [...new Set(szene(p, "eg", opt).filter((t) => !t.anschluss).map((t) => t.e))];

test("Ohne Einstellung bleibt die übliche Reihenfolge, ohne eigene Höhen", () => {
  const p = haus(), f = folge(p); assert.ok(f.indexOf("sp") < f.indexOf("ab") && f.indexOf("ab") < f.indexOf("st") && f.at(-1) === "tx" && f[0] === "w"); assert.ok(szene(p, "eg").every((t) => t.v == null));
});
test("Abwasser unter den Speicher: zwei Schritte nach hinten, der Speicher verdeckt das Rohr", () => {
  const p = haus(); let r = layerSchieben(p, "sw", "zurueck"); // erst unter die anderen Leitungen
  assert.ok(r.geaendert); assert.deepEqual(folge(p), ["w", "sp", "ab", "st", "kw", "tx"]); assert.ok(r.unter.includes("TW_Kalt"));
  r = layerSchieben(p, "sw", "zurueck"); assert.deepEqual(folge(p), ["w", "ab", "st", "sp", "kw", "tx"]); assert.ok(r.unter.includes("TW_Armaturen") && r.ueber.includes("BAU_Waende"));
  const weiss = szene(p, "eg").find((t) => t.e === "sp"); assert.equal(weiss.fuell, "papier"); assert.ok(weiss.ohneRand);
  layerSchieben(p, "sw", "vor"); layerSchieben(p, "sw", "vor"); assert.ok(folge(p).indexOf("ab") > folge(p).indexOf("kw"));
});
test("Speicher vor alles, ganz nach hinten, zurück zur üblichen Reihenfolge", () => {
  const p = haus(), vorher = folge(p);
  layerSchieben(p, "tw_geraete", "ganz_vor"); assert.equal(folge(p).at(-1), "sp"); assert.equal(layerListe(p)[0], "tw_geraete"); assert.deepEqual(nachbarn(p, "tw_geraete").unter, []);
  assert.equal(layerSchieben(p, "tw_geraete", "ganz_vor").geaendert, false); assert.equal(layerSchieben(p, "tw_geraete", "vor").geaendert, false);
  layerSchieben(p, "tw_geraete", "ganz_zurueck"); assert.equal(folge(p)[0], "sp");
  layerSchieben(p, "tw_geraete", "standard"); assert.deepEqual(folge(p), vorher); assert.ok(!("reihe" in p.layer.find((l) => l.id === "tw_geraete")));
});
test("Höhen für FreeCAD steigen in derselben Reihenfolge wie im PDF, Einstellung übersteht Speichern", () => {
  let p = haus(); layerSchieben(p, "sw", "zurueck"); layerSchieben(p, "sw", "zurueck"); layerSchieben(p, "twk", "ganz_vor"); p = pruefen(JSON.parse(JSON.stringify(p))).projekt;
  const v = (id) => szene(p, "eg", { alleLayer: true }).find((t) => t.e === id).v; assert.ok(v("ab") > 40 && v("ab") < v("st") && v("st") < 100 && v("kw") > 1240); assert.equal(v("sp"), undefined);
  assert.ok(pdfProjekt(p, { geschosse: ["eg"] }).length > 500);
  const d = dxfProjekt(p, { geschosse: ["eg"] }).replace(/\r/g, ""), nr = (l) => d.indexOf("\n" + l + "\n", d.indexOf("ENTITIES")); assert.ok(nr("ABW_Schmutzwasser") < nr("TW_Kalt"));
});
test("Verständliche Absagen", () => {
  assert.throws(() => layerSchieben(haus(), "plan", "vor"), /immer ganz hinten/); assert.throws(() => layerSchieben(haus(), "gibtsnicht", "vor"), /gibt es nicht/);
});
