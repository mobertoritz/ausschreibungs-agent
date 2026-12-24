import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { raeume, waende, wandAnsicht, wandDxf, wandPdf } from "../public/cad/wandansicht.js";

// Raum 4 × 3 m innen, Wände 24 cm. WC an der unteren Wand (y = 0), Blick in den Raum nach oben.
function bad(gegenUhr = true) {
  const p = neuesProjekt("Bad"), E = (typ, f) => { const e = neuesElement(typ, { geschoss: "eg", ...f }); p.elemente.push(e); return e; }, um = [[0, 0], [4, 0], [4, 3], [0, 3]], d = 0.12;
  const r = E("raum", { name: "Bad", umriss: gegenUhr ? um : um.slice().reverse() }), unten = E("wand", { a: [-d, -d], b: [4 + d, -d], dicke: 0.24 }); E("wand", { a: [4 + d, -d], b: [4 + d, 3 + d], dicke: 0.24 }); E("wand", { a: [4 + d, 3 + d], b: [-d, 3 + d], dicke: 0.24 }); E("wand", { a: [-d, 3 + d], b: [-d, -d], dicke: 0.24 });
  const wc = E("gegenstand", { art: "wc", p: [1, 0], drehung: 0, layer: "sanitaer" }), rohr = E("leitung", { medium: "twk", layer: "twk", dn: 15, dnFest: true, punkte: [[1, -0.05, 0.3], [2.5, -0.05, 0.3]] }); E("oeffnung", { wand: unten.id, art: "fenster", abstand: 3.12, breite: 0.8, hoehe: 1, bruestung: 1 });
  return { p, r, wc, rohr };
}
test("von innen gesehen: die Wand läuft von links nach rechts, egal wie der Raum gezeichnet ist", () => {
  for (const v of [true, false]) {
    const { p, r, wc } = bad(v), l = waende(p, r); assert.equal(l.length, 4); const w = l.find((x) => x.dinge.length); assert.equal(w.dinge[0].e.id, wc.id);
    assert.deepEqual(w.a, [4, 0], "wer nach unten schaut, hat x = 4 links"); assert.ok(Math.abs(w.dinge[0].s - 3) < 1e-9); assert.ok(l.every((x) => x.D([2, 1.5]) > 0), "Raum liegt vor jeder Wand");
  }
});
test("Ansicht: Gegenstand, Fenster, Leitung in der Wand gestrichelt, Achsmaße und Höhen", () => {
  const { p, r, wc, rohr } = bad(), b = wandAnsicht(p, r.id, { massstab: 20 }), t = b.teile.filter((x) => x.t).map((x) => x.t); assert.deepEqual(b.anzahl, { waende: 1, gegenstaende: 1, leitungen: 1 });
  assert.ok(b.teile.some((x) => x.e === wc.id)); assert.ok(b.teile.some((x) => x.e === rohr.id && x.linie === "strich")); for (const x of ["WC", "3,00", "1,00", "Fenster", "2,39"]) assert.ok(t.includes(x), `${x} fehlt in ${t.join(" | ")}`); assert.ok(t.some((x) => /^SW DN \d+ {2}\+0,\d\d$/.test(x)), t.join(" | "));
  assert.equal(wandAnsicht(p, r.id, { alle: true }).anzahl.waende, 4); assert.equal(wandAnsicht(p, r.id, { leitungen: false }).anzahl.leitungen, 0);
  rohr.punkte = rohr.punkte.map((q) => [q[0], 1.5, q[2]]); assert.equal(wandAnsicht(p, r.id).anzahl.leitungen, 0, "mitten im Raum gehört zu keiner Wand");
});
test("PDF und DXF, leerer Raum erklärt sich, fehlender Raum meldet einen Fehler", () => {
  const { p, r } = bad(), l = raeume(p); assert.equal(l[0].sanitaer, 1); assert.ok(wandPdf(p, l).length > 1000); assert.match(String(wandDxf(p, l[0])), /WAND_Ansicht/);
  p.elemente = p.elemente.filter((e) => !["gegenstand", "leitung"].includes(e.typ)); const b = wandAnsicht(p, r.id); assert.equal(b.teile.length, 0); assert.match(b.meldungen[0], /keine Gegenstände/); assert.throws(() => wandPdf(p, raeume(p)), /nichts zu zeigen/); assert.throws(() => wandAnsicht(p, "weg"), /gibt es nicht mehr/); assert.deepEqual(raeume(neuesProjekt("x")), []);
});
