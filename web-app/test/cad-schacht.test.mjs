import test from "node:test";
import assert from "node:assert/strict";
import { neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { pfeilFuer, schachtGroesse, schachtSetzen } from "../public/cad/schacht.js";
import { abgleichen, geplante } from "../public/cad/durchbrueche.js";
import { massLage, textInhalt } from "../public/cad/szene.js";
import { pdfProjekt } from "../public/cad/ausgabe.js";
import { durchbruchLayouts, fuerLayout, layoutDxf, layoutSeite, layoutsPdf } from "../public/cad/layout.js";

const ROHRE = [{ medium: "twk", dn: 25 }, { medium: "sw", dn: 100 }, { medium: "tww", dn: 20 }];
const haus = (waende = true) => { const p = neuesProjekt("Haus"); p.geschosse = [["ug", "Keller", -2.8], ["eg", "Erdgeschoss", 0], ["og", "Obergeschoss", 2.8]].map(([id, name, z]) => ({ id, name, kurz: id.toUpperCase(), z, hoehe: 2.8 }));
  if (waende) for (const g of p.geschosse) for (const [i, a, b] of [["1", [0, 0], [8, 0]], ["2", [8, 0], [8, 6]], ["3", [8, 6], [0, 6]], ["4", [0, 6], [0, 0]]]) p.elemente.push(neuesElement("wand", { id: g.id + i, geschoss: g.id, a, b, dicke: 0.3 })); return p; };

test("Schachtgröße folgt aus den Leitungen, Rohre überschneiden sich nicht und haben Luft bis zum Rand", () => {
  const p = haus(); for (const o of [{}, { reihen: 2 }, { gedreht: true }, { reihen: 2, gedreht: true }]) {
    const g = schachtGroesse(p, ROHRE, o); assert.equal(g.plaetze.length, 3);
    for (const [i, a] of g.plaetze.entries()) { assert.ok(Math.abs(a.x) + a.r + 0.03 <= g.breite / 2 + 1e-3 && Math.abs(a.y) + a.r + 0.03 <= g.tiefe / 2 + 1e-3, JSON.stringify([o, a, g])); for (const b of g.plaetze.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r + 0.049, JSON.stringify([o, a, b])); }
  }
  const eins = schachtGroesse(p, ROHRE), zwei = schachtGroesse(p, ROHRE, { reihen: 2 }), dreh = schachtGroesse(p, ROHRE, { gedreht: true });
  assert.ok(zwei.breite < eins.breite && zwei.tiefe > eins.tiefe); assert.deepEqual([dreh.breite, dreh.tiefe], [eins.tiefe, eins.breite]);
  assert.ok(schachtGroesse(p, [...ROHRE, { medium: "rw", dn: 100 }]).breite > eins.breite); assert.throws(() => schachtGroesse(p, []), /mindestens eine Leitung/);
});
test("Schacht setzen: Stränge mit passenden Pfeilen, ein gemeinsamer Deckendurchbruch je Geschoss in genau dieser Größe", () => {
  const p = haus(false), r = schachtSetzen(p, [3, 3], { rohre: ROHRE, von: "ug", bis: "og" }), pf = (n, g) => p.elemente.find((e) => e.typ === "strang" && e.strang === n && e.geschoss === g).pfeil;
  assert.deepEqual(r.straenge, ["SW 1", "TWK 1", "TWW 1"]); assert.deepEqual(["ug", "eg", "og"].map((g) => pf("SW 1", g)), ["ende_von_oben", "durch_ab", "ab_lueftung"]); assert.deepEqual(["ug", "eg", "og"].map((g) => pf("TWK 1", g)), ["start_auf", "durch_auf", "ende_von_unten"]);
  const d = geplante(p); assert.equal(d.length, 3); for (const x of d.filter((y) => y.geschoss !== "og")) { assert.equal(x.els.length, 3); assert.deepEqual([x.breite, x.hoehe], [r.breite, r.tiefe]); }
  assert.equal(d.find((x) => x.geschoss === "og").els.length, 1); // übers Dach geht nur die Entlüftung
  const nochmal = abgleichen(p); assert.deepEqual([nochmal.neu, nochmal.geaendert, nochmal.entfernt], [[], [], []]);
  assert.equal(schachtSetzen(p, [6, 3], { rohre: ROHRE }).name, "Schacht 2"); assert.equal(p.elemente.filter((e) => e.typ === "bereich").length, 6);
  assert.equal(pfeilFuer("twk", 0, 1), "durch_auf"); assert.equal(pfeilFuer("lu", 1, 3), "durch_lueftung");
});
test("Durchbruchsplan: nur Gebäude und Durchbrüche, Maße bis zur Wand, Leitungen stehen im Text, Zeichnung bleibt gleich", () => {
  const p = haus(); schachtSetzen(p, [1.15, 3], { rohre: ROHRE }); p.elemente.push(neuesElement("leitung", { geschoss: "eg", medium: "sw", dn: 100, z: 0.5, punkte: [[2, 1], [2, -1]] })); abgleichen(p);
  const ids = durchbruchLayouts(p); assert.equal(ids.length, 3); assert.deepEqual(durchbruchLayouts(p), ids); const vorher = JSON.stringify(p), l = p.layouts.find((x) => x.geschoss === "eg"), q = fuerLayout(p, l);
  assert.equal(JSON.stringify(p), vorher); assert.ok(!q.elemente.some((e) => ["leitung", "strang", "gegenstand"].includes(e.typ)));
  const dd = q.elemente.find((e) => e.typ === "durchbruch" && e.art === "decke" && e.geschoss === "eg"), wd = q.elemente.find((e) => e.art === "wand" && e.typ === "durchbruch");
  const m = q.elemente.filter((e) => e.auto === "durchbruch" && e.geschoss === "eg"), xs = m.filter((e) => e.winkel === 0).map((e) => massLage(e).punkte.map((k) => k.s));
  assert.ok(xs.some((k) => Math.abs(k[0] - 0.15) < 0.002 && Math.abs(k[1] - (dd.p[0] - dd.breite / 2)) < 0.002), JSON.stringify(xs)); // von der Innenkante der linken Wand
  assert.ok(m.some((e) => e.punkte.some((k) => Math.abs(k[0] - 2) < wd.breite) && e.punkte.every((k) => Math.abs(Math.abs(k[1]) - 0.15) < 0.002)));
  const t = q.elemente.find((e) => e.typ === "text" && e.bezug === dd.id), z = textInhalt(q, t); assert.match(z, /DD-EG-01/); assert.match(z, /SW 1 DN 100, TWK 1 DN 25/); assert.match(z, /cm/);
  const s = layoutSeite(p, l); assert.ok(s.papier.some((x) => String(x.t).includes("Deckendurchbruch")) && s.papier.some((x) => String(x.t).includes("Wanddurchbruch")));
  assert.ok(layoutsPdf(p, p.layouts).length > 1000); assert.match(layoutDxf(p, l), /DB_Durchbrueche/); assert.ok(pdfProjekt(p, { blattart: "durchbruch", massstab: 100 }).length > 1000);
});
test("Durchbruchsplan nur aus den Pfeilen, ohne Gebäude: Durchbrüche untereinander vermaßt", () => {
  const p = haus(false); schachtSetzen(p, [1, 1], { rohre: ROHRE }); schachtSetzen(p, [5, 3], { rohre: ROHRE.slice(1) }); durchbruchLayouts(p);
  const q = fuerLayout(p, p.layouts.find((l) => l.geschoss === "eg")), m = q.elemente.filter((e) => e.auto === "durchbruch" && e.geschoss === "eg"); assert.equal(m.length, 2); assert.ok(m.every((e) => massLage(e).punkte.length === 4));
  assert.throws(() => pdfProjekt(haus(), { blattart: "durchbruch" }), /noch keine Durchbrüche/);
});
