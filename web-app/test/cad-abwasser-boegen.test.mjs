// Abwasser wird mit zwei Bögen zu 45° gebaut statt mit einem zu 90°: von Hand gezeichnet, gezogen, automatisch und per Chat,
// am Fuß des Fallstrangs, am Abzweig und in allen Ausgaben. „Ganzes Haus“ prüft nichtsOffen() in test/hilfe/haus-pruefen.mjs mit.
import test from "node:test";
import assert from "node:assert/strict";
import { FUSS_GERADE, bauElemente, gebaut, gebauteLeitungen } from "../public/cad/abwasser-boegen.js";
import { punktSetzen, streckeSchieben, verschieben } from "../public/cad/bearbeiten.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { rechnen, verstehen } from "../public/cad/chat.js";
import { koerper } from "../public/cad/hoehen.js";
import { projektIfc } from "../public/cad/ifc-tga.js";
import { materialliste } from "../public/cad/material.js";
import { anschluesse, leitungLaenge, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { praxisPruefen } from "../public/cad/praxis-pruefen.js";
import { rohrkoerper } from "../public/cad/rohre.js";
import { anwenden3d, verlegen3d } from "../public/cad/routing-3d.js";
import { szene } from "../public/cad/szene.js";
import { steileEcken } from "./hilfe/bogen-pruefen.mjs";

function leer(geschosse = 1) {
  const p = neuesProjekt("Bögen"); p.geschosse = Array.from({ length: geschosse }, (_, i) => ({ ...p.geschosse[0], id: "g" + i, name: "G" + i, z: i * 2.8, hoehe: 2.8 }));
  const dazu = (typ, x) => { const e = neuesElement(typ, { geschoss: "g0", ...x }); p.elemente.push(e); return e; };
  return { p, dazu, rohr: (punkte, dn = 100, mehr = {}) => dazu("leitung", { medium: "sw", layer: "sw", dn, punkte, ...mehr }), strang: (q, i, pfeil) => dazu("strang", { medium: "sw", layer: "sw", p: q, dn: 100, strang: "SW 1", geschoss: "g" + i, pfeil }) };
}
const boegen = (p) => Object.fromEntries(materialliste(p).formstuecke.filter((x) => /^Bogen/.test(x.art)).map((x) => [x.art, x.gesamt]));
const alles45 = (p) => { assert.deepEqual(gebaut(p).eng, []); assert.deepEqual(steileEcken(p), []); };

test("Eine Ecke im Grundriss und eine von senkrecht nach waagerecht werden je zwei Bögen mit 45°", () => {
  const r = leer(), e = r.rohr([[1, 1, 1], [1, 1, 0], [3, 1, -0.02], [3, 4, -0.05]]), vorher = JSON.stringify(e);
  alles45(r.p); assert.deepEqual(boegen(r.p), { "Bogen 45°": 4 }); assert.equal(JSON.stringify(e), vorher, "gespeichert bleibt der gezeichnete Weg");
  const [l] = gebauteLeitungen(r.p, e); assert.equal(l.punkte.length, 6); assert.ok(leitungLaenge(l) < leitungLaenge(e) && leitungLaenge(l) > leitungLaenge(e) - 0.15);
  // andere Leitungen behalten ihre Bögen mit 90°
  const w = leer(); w.dazu("leitung", { medium: "twk", layer: "twk", dn: 20, punkte: [[1, 1, 0], [3, 1, 0], [3, 4, 0]] }); assert.deepEqual(boegen(w.p), { "Bogen 90°": 1 });
});

test("Grundriss, 3D, Prüfung auf Zusammenstoß und IFC zeigen dieselben Bögen", () => {
  const r = leer(), e = r.rohr([[1, 1, 1], [1, 1, 0], [3, 1, -0.02], [3, 4, -0.05]]);
  const plan = szene(r.p, "g0").filter((t) => t.e === e.id && t.p); assert.ok(plan.some((t) => t.p.some(([x, y]) => x > 2.8 && x < 2.99 && Math.abs(y - 1) < 1e-6)), "Schräge im Grundriss"); assert.ok(!plan.some((t) => t.p.some(([x, y]) => Math.hypot(x - 3, y - 1) < 0.01)), "keine Ecke mehr");
  const k = rohrkoerper(r.p)[e.id]; assert.equal(k.bogen.length, 4); for (const b of k.bogen) assert.ok(Math.abs(b[3] - 45) < 3, String(b[3])); assert.equal(k.kugeln.length, 0, "keine spitze Ecke");
  assert.equal(koerper(r.p, null).filter((x) => x.el === e.id).length, 5);
  const ifc = projektIfc(r.p), text = typeof ifc === "string" ? ifc : ifc.text || ifc.ifc || JSON.stringify(ifc); assert.equal((text.match(/'Bogen 45/g) || []).length, 4); assert.ok(!/'Bogen 90/.test(text));
});

test("Fuß des Fallstrangs: zwei Bögen mit 45°, über 10 m Fallhöhe 25 cm Rohr dazwischen", () => {
  for (const [n, gerade] of [[2, false], [5, true]]) {
    const r = leer(n); for (let i = 0; i < n; i++) r.strang([2, 2], i, i ? (i === n - 1 ? "ab_lueftung" : "durch_ab") : "ende_von_oben");
    const e = r.rohr([[2, 2, 0], [2, 2, -0.6], [6, 2, -0.64]]); alles45(r.p); const f = gebaut(r.p).fuss.get(r.p.elemente[0].id); assert.equal(f.gerade >= FUSS_GERADE - 0.002, gerade); assert.deepEqual(boegen(r.p), { "Bogen 45°": 2 });
    // endet der Strang genau auf der liegenden Leitung, hört das Fallrohr über den Bögen auf
    e.punkte = [[2, 2, 0], [6, 2, -0.04]]; const g = gebaut(r.p); assert.deepEqual(g.eng, []); const z = g.strang.get(r.p.elemente[0].id); assert.ok(z > 0.03, String(z)); assert.deepEqual(boegen(r.p), { "Bogen 45°": 2 });
    assert.equal(rohrkoerper(r.p)[r.p.elemente[0].id].unten, Math.round(z * 1e5) / 1e5); assert.ok(koerper(r.p, null).some((x) => x.strang && Math.abs(x.a[2] - z) < 1e-9));
  }
});

test("Ein rechtwinkliger Zulauf, auch von oben, wird ein Abzweig mit 45° in Fließrichtung", () => {
  const r = leer(); r.strang([6, 2], 0, "ende_von_oben"); const haupt = r.rohr([[1, 2, 0], [6, 2, -0.05]]), seite = r.rohr([[3, 4, 0], [3, 2, -0.02]], 50), oben = r.rohr([[4, 2, 1], [4, 2, -0.03]], 50); r.dazu("gegenstand", { art: "wc", p: [1, 2], drehung: 0 });
  alles45(r.p); for (const [e, x] of [[seite, 3], [oben, 4]]) { const q = gebauteLeitungen(r.p, e)[0].punkte.at(-1); assert.ok(q[0] > x + 0.03 && q[0] < x + 0.3, "mündet stromabwärts: " + q); }
  // kehrt sich die Fließrichtung um, wandert der Abzweig auf die andere Seite
  r.p.elemente[0].p = [1, 2]; haupt.punkte = [[1, 2, -0.05], [6, 2, 0]]; seite.punkte[1][2] = -0.03; oben.punkte[1][2] = -0.02; r.p.elemente = r.p.elemente.filter((e) => e.typ !== "gegenstand"); alles45(r.p); assert.ok(gebauteLeitungen(r.p, seite)[0].punkte.at(-1)[0] < 2.97);
});

test("Läuft eine Leitung von zwei Seiten in einen Abzweig, entstehen zwei Zuläufe", () => {
  const r = leer(); r.strang([3, 5], 0, "ende_von_oben"); const e = r.rohr([[2, 2, 0.5], [2, 2, 0], [3, 2, -0.01], [3, 2, 0.5]], 50); r.rohr([[3, 2, -0.01], [3, 5, -0.04]], 50);
  assert.deepEqual(gebaut(r.p).eng, []); assert.equal(gebauteLeitungen(r.p, e).length, 2); for (const w of gebauteLeitungen(r.p, e)) assert.ok(w.punkte.length > 1); assert.equal(bauElemente(r.p).filter((x) => x.id === e.id).length, 2);
});

test("Nur im Grundriss gezeichnet: Das senkrechte Stück zum Gegenstand gehört dazu", () => {
  const r = leer(), g = r.dazu("gegenstand", { art: "waschtisch", p: [2, 0], drehung: 0 }), a = anschluesse(g, r.p.massstab).find((x) => x.medium === "sw"), e = r.rohr([[a.p[0], a.p[1], -0.05], [a.p[0], 3, -0.08]], 50);
  assert.ok(a.p[2] > 0.3); alles45(r.p); const q = gebauteLeitungen(r.p, e)[0].punkte; assert.ok(Math.abs(q[0][2] - a.p[2]) < 1e-6); assert.deepEqual(boegen(r.p), { "Bogen 45°": 2 });
});

test("Kein Platz: Das CAD meldet die Stelle, statt still 90° zu nehmen", () => {
  const r = leer(); r.strang([1, 1.06], 0, "ende_von_oben"); r.rohr([[4, 1, 0], [6, 1, -0.02], [6, 1.06, -0.02], [1, 1.06, -0.07]]);
  const eng = gebaut(r.p).eng; assert.ok(eng.length); const m = praxisPruefen(r.p).filter((x) => x.regel === "abwasser-bogen"); assert.equal(m.length, 1); assert.match(m[0].text, /kein Platz für zwei Bögen mit 45°/); assert.ok(m[0].p[0] > 5.9);
});

test("Verschieben, Strecke ziehen und Punkt ziehen: Die Bögen wandern mit", () => {
  const r = leer(), e = r.rohr([[1, 1, 1], [1, 1, 0], [3, 1, -0.02], [3, 4, -0.05]]);
  verschieben(r.p, [e.id], 0.5, 0.5); alles45(r.p); assert.ok(r.p.elemente[0].punkte.some((q) => Math.abs(q[0] - 1.5) < 1e-6));
  streckeSchieben(r.p, e.id, 2, 0.4, 0); alles45(r.p); punktSetzen(r.p, e.id, "punkte", 3, [4.2, 5, -0.05]); alles45(r.p); assert.ok(boegen(r.p)["Bogen 45°"] >= 4);
});

test("Automatisch verlegt und per Chat neu verlegt: überall 45°", () => {
  const p = beispielProjekt(); assert.deepEqual(steileEcken(p), []);
  const auto = structuredClone(p); auto.elemente = auto.elemente.filter((e) => !(e.typ === "leitung" && ["sw", "mw"].includes(e.medium))); anwenden3d(auto, verlegen3d(auto, { medien: ["sw"], geschosse: auto.geschosse.map((g) => g.id), frist: 900 }));
  assert.ok(auto.elemente.some((e) => e.typ === "leitung" && e.medium === "sw")); assert.deepEqual(steileEcken(auto), []); assert.deepEqual(gebaut(auto).eng, []);
  const C = { geschoss: "og", markiert: [] };
  for (const satz of ["Verleg das Abwasser im Obergeschoss neu", "Verschieb die Badewanne 20 cm nach links"]) { const r = rechnen(auto, verstehen(satz, auto, C).befehle, C); assert.ok(r.projekt, satz); assert.deepEqual(steileEcken(r.projekt), [], satz); assert.ok(r.bild.teile.length); }
});
