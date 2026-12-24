import test from "node:test";
import assert from "node:assert/strict";
import { neuesElement, neuesProjekt, anschluesse, netz } from "../public/cad/modell.js";
import { punktSetzen, streckeSchieben, verschieben } from "../public/cad/bearbeiten.js";

const bau = (...l) => { const p = neuesProjekt("Test"); for (const [typ, f] of l) p.elemente.push(neuesElement(typ, { geschoss: "eg", ...f })); return p; };
const rohr = (id, punkte, mehr = {}) => ["leitung", { id, medium: "sw", punkte, ...mehr }];
const pk = (p, id) => p.elemente.find((e) => e.id === id).punkte;

test("Mittlere Strecke schieben: Nachbarn werden länger oder kürzer, Abzweig, Ventil und Text kommen mit", () => {
  const p = bau(rohr("h", [[0, 0], [0, 2], [4, 2], [4, 5]]), rohr("z", [[2, 4], [2, 2]]), rohr("y", [[1, 0.5], [1, 2]]), ["gegenstand", { id: "v", art: "tw_absperr", p: [3, 2] }], ["text", { id: "t", bezug: "h", p: [2, 2.1], auto: { p: [2, 2.1], vorlage: "" } }]);
  streckeSchieben(p, "h", 1, 0.3, 1);
  assert.deepEqual(pk(p, "h"), [[0, 0], [0, 3], [4, 3], [4, 5]]);
  assert.deepEqual(pk(p, "z"), [[2, 4], [2, 3]]); assert.deepEqual(pk(p, "y"), [[1, 0.5], [1, 3]]);
  assert.deepEqual(p.elemente.find((e) => e.id === "v").p, [3, 3]); assert.deepEqual(p.elemente.find((e) => e.id === "t").p, [2, 3.1]); assert.deepEqual(p.elemente.find((e) => e.id === "t").auto.p, [2, 3.1]);
});
test("45°-Bögen bleiben 45°, die Strecke dreht sich nicht um", () => {
  const p = bau(rohr("h", [[0, 0], [2, 0], [3, 1], [6, 1]])); streckeSchieben(p, "h", 2, 0, 0.5);
  assert.deepEqual(pk(p, "h"), [[0, 0], [2, 0], [3.5, 1.5], [6, 1.5]]);
  const q = bau(rohr("h", [[0, 0], [1, 1], [3, 1], [4, 0]])); streckeSchieben(q, "h", 1, 0, 5); // läuft oben zusammen
  const l = pk(q, "h"); assert.ok(l[2][0] - l[1][0] >= 0.019, JSON.stringify(l));
});
test("Ende am Anschluss bleibt dran und bekommt einen Bogen, auch wenn die ganze Leitung verschoben wird", () => {
  for (const art of ["strecke", "ganz"]) {
    const p = bau(["gegenstand", { id: "wc", art: "wc", p: [1, 0] }], ["strang", { id: "s", medium: "sw", strang: "SW 1", p: [6, 0] }]), a = anschluesse(p.elemente[0]).find((x) => x.medium === "sw").p;
    p.elemente.push(neuesElement("leitung", { id: "l", geschoss: "eg", medium: "sw", punkte: [[a[0], a[1]], [6, a[1]]] })); p.elemente[1].p = [6, a[1]];
    if (art === "ganz") verschieben(p, ["l"], 0, 0.8); else streckeSchieben(p, "l", 0, 0, 0.8);
    assert.deepEqual(pk(p, "l").map((q) => q.map((x) => Math.round(x * 1000) / 1000)), [[a[0], a[1]], [a[0], a[1] + 0.8], [6, a[1] + 0.8], [6, a[1]]].map((q) => q.map((x) => Math.round(x * 1000) / 1000)), art);
    assert.equal(netz(p, { medien: ["sw"] }).offen.length, 0, art);
    if (art === "ganz") { verschieben(p, ["l"], 0, 1, { loesen: true }); assert.ok(netz(p, { medien: ["sw"] }).offen.length > 0, "gelöst"); }
  }
});
test("Abzweig rutscht auf der Hauptleitung entlang, am Ende der Hauptleitung entsteht ein Bogen", () => {
  const neu = () => bau(rohr("h", [[0, 0], [5, 0]]), rohr("z", [[2, 0], [2, 3]]));
  let p = neu(); verschieben(p, ["z"], 1, 0); assert.deepEqual(pk(p, "z"), [[3, 0], [3, 3]]);
  p = neu(); streckeSchieben(p, "z", 0, 1, 0); assert.deepEqual(pk(p, "z"), [[3, 0], [3, 3]]);
  p = neu(); verschieben(p, ["z"], 9, 0); assert.deepEqual(pk(p, "z"), [[2, 0], [11, 0], [11, 3]]);
  p = neu(); verschieben(p, ["z"], 1, 1); assert.deepEqual(pk(p, "z"), [[3, 0], [3, 4]]);
});
test("Leitung an Leitung: Ecke wandert gemeinsam, gerade Fortsetzung bleibt stehen", () => {
  const p = bau(rohr("a", [[0, 0], [3, 0]]), rohr("b", [[3, 0], [3, 4]])); streckeSchieben(p, "a", 0, 0, 1);
  assert.deepEqual(pk(p, "a"), [[0, 1], [3, 1]]); assert.deepEqual(pk(p, "b"), [[3, 1], [3, 4]]);
  const q = bau(rohr("a", [[0, 0], [3, 0]]), rohr("b", [[3, 0], [6, 0]])); streckeSchieben(q, "a", 0, 0, 1);
  assert.deepEqual(pk(q, "a"), [[0, 1], [3, 1], [3, 0]]); assert.deepEqual(pk(q, "b"), [[3, 0], [6, 0]]);
});
test("Eckpunkt ziehen: Abzweige auf beiden Strecken kommen mit, mit loesen nicht", () => {
  const neu = () => bau(rohr("h", [[0, 0], [4, 0], [4, 4]]), rohr("z", [[2, 3], [2, 0]]));
  const p = neu(); punktSetzen(p, "h", "punkte", 1, [4, 1]); assert.deepEqual(pk(p, "z"), [[2, 3], [2, 0.5]]); assert.equal(netz(p, { medien: ["sw"] }).netze.length, 1);
  const q = neu(); punktSetzen(q, "h", "punkte", 1, [4, 1], { loesen: true }); assert.deepEqual(pk(q, "z"), [[2, 3], [2, 0]]);
});
test("Leitungsende vom Anschluss wegziehen lässt andere Leitungen am Anschluss", () => {
  const p = bau(["strang", { id: "s", medium: "sw", strang: "SW 1", p: [3, 0] }], rohr("a", [[0, 0], [3, 0]]), rohr("b", [[3, 0], [3, 4]])); punktSetzen(p, "a", "punkte", 1, [2, 1]);
  assert.deepEqual(pk(p, "a"), [[0, 0], [2, 1]]); assert.deepEqual(pk(p, "b"), [[3, 0], [3, 4]]);
});
test("Mit Höhen: Fallrohr am Anschluss bleibt stehen, die Strecke schiebt sich auf ihrer Höhe", () => {
  const p = bau(["strang", { id: "s", medium: "sw", strang: "SW 1", p: [0, 0] }], rohr("a", [[0, 0, 0.5], [0, 0, 0.1], [3, 0, 0.1], [3, 0, 0.9]])); streckeSchieben(p, "a", 1, 0, 1);
  assert.deepEqual(pk(p, "a"), [[0, 0, 0.5], [0, 0, 0.1], [0, 1, 0.1], [3, 1, 0.1], [3, 1, 0.9]]);
  const q = bau(["strang", { id: "s", medium: "sw", strang: "SW 1", p: [3, 0] }], rohr("a", [[0, 0, 0.1], [3, 0, 0.1], [3, 0, 0.9]])); verschieben(q, ["a"], 0, 1);
  assert.deepEqual(pk(q, "a"), [[0, 1, 0.1], [3, 1, 0.1], [3, 0, 0.1], [3, 0, 0.9]]);
});
