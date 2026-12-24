// Wandscheiben: Trinkwasserleitungen enden genau daran, sie stehen im Plan, in der Wandansicht, in der DXF und in der Materialliste
import test from "node:test";
import assert from "node:assert/strict";
import { KATALOG, MIT_SCHEIBE } from "../public/cad/katalog.js";
import { abstand, anschluesse, neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { anwenden3d, verlegen3d } from "../public/cad/routing-3d.js";
import { einzelTeile, szene } from "../public/cad/szene.js";
import { materialliste } from "../public/cad/material.js";
import { leistungen } from "../public/cad/mengen.js";
import { raeume, wandAnsicht } from "../public/cad/wandansicht.js";
import { dxfProjekt } from "../public/cad/ausgabe.js";
import { beispielProjekt } from "../public/cad/beispiel.js";

const zeichen = (e, massstab = 50) => einzelTeile({ massstab, layer: neuesProjekt().layer, elemente: [] }, e).filter((t) => t.scheibe);
const scheiben = (p) => p.elemente.filter((e) => e.typ === "gegenstand").flatMap((e) => anschluesse(e).filter((a) => a.scheibe).map((a) => ({ ...a, e })));
const zahl = (p) => materialliste(p).formstuecke.filter((z) => /wandscheibe/i.test(z.art)).reduce((s, z) => s + z.gesamt, 0);

test("Jeder passende Gegenstand hat je Trinkwasseranschluss eine Wandscheibe, WC und Urinal nicht", () => {
  for (const art of MIT_SCHEIBE) for (const drehung of [0, 90, 215]) for (const spiegel of [false, true]) for (const m of [20, 50, 100]) {
    const e = neuesElement("gegenstand", { geschoss: "eg", art, p: [3, 2], drehung, spiegel }), an = anschluesse(e, m).filter((a) => /tw/.test(a.medium)), z = zeichen(e, m);
    assert.ok(an.length && an.every((a) => a.scheibe), art); assert.equal(z.length, an.length); assert.ok(z.every((t) => !t.nurSchirm), "auch im Ausdruck");
    z.forEach((t, i) => { const mitte = [(t.p[0][0] + t.p[1][0]) / 2, (t.p[0][1] + t.p[1][1]) / 2]; assert.ok(abstand(mitte, an[i].p) < 1e-6, "Platte sitzt am Anschluss"); });
    if (z.length > 1) assert.ok(abstand(z[0].p[0], z[0].p[1]) < abstand(an[0].p, an[1].p), "Platten überlappen nicht");
  }
  for (const art of ["wc", "urinal", "speicher", "heizkoerper"]) assert.ok(!KATALOG[art].anschluesse.some((a) => a.scheibe), art);
  const aus = neuesElement("gegenstand", { geschoss: "eg", art: "dusche", p: [0, 0], ohneScheiben: true }); assert.equal(zeichen(aus).length, 0); assert.ok(anschluesse(aus).length === 3);
});

test("Automatisch verlegt endet jede Leitung an der Wandscheibe, auch in der Höhe; Liste, Mengen, Wandansicht und DXF zeigen sie", () => {
  const p = beispielProjekt(), e = verlegen3d(p, { geschosse: p.geschosse.map((g) => g.id), medien: ["twk", "tww"], ersetzen: true }); anwenden3d(p, e);
  const l = scheiben(p); assert.ok(l.length > 4);
  for (const a of l) assert.ok(p.elemente.some((x) => x.typ === "leitung" && x.medium === a.medium && x.geschoss === a.e.geschoss && x.punkte.some((q) => abstand(q, a.p) < 0.002 && Math.abs(q[2] - a.p[2]) < 0.003)), `${a.e.art} ${a.medium}`);
  assert.equal(zahl(p), l.length);
  for (const g of p.geschosse) { const t = szene(p, g.id, { druck: true }), typ = new Map(p.elemente.map((x) => [x.id, x.typ])), erste = t.findIndex((x) => x.scheibe), rohr = t.findLastIndex((x) => typ.get(x.e) === "leitung"); assert.ok(erste < 0 || erste > rohr, "Wandscheibe liegt auf der Leitung"); }
  assert.ok(leistungen(p).titel.find((t) => t.id === "trinkwasser").positionen.some((x) => /^Wandscheibe DN/.test(x.kurz)));
  const r = raeume(p).find((x) => wandAnsicht(p, x.id).teile.some((t) => /Wandscheibe/.test(t.t || ""))); assert.ok(r);
  const wanne = l.find((a) => a.e.art === "wanne").e, dxf = (q) => dxfProjekt(q, { geschosse: [wanne.geschoss] }).length, vor = dxf(p), n = zahl(p);
  wanne.ohneScheiben = true; assert.ok(dxf(p) < vor); assert.equal(zahl(p), n - 2);
  assert.equal(pruefen(JSON.parse(JSON.stringify(p))).projekt.elemente.find((x) => x.id === wanne.id).ohneScheiben, true, "wird gespeichert");
});

test("Läuft die Leitung am Anschluss weiter, zählt eine Doppelwandscheibe", () => {
  const p = neuesProjekt(), g = p.geschosse[0].id, d = neuesElement("gegenstand", { geschoss: g, art: "dusche", p: [2, 0] }), a = anschluesse(d).find((x) => x.medium === "twk");
  p.elemente.push(d, neuesElement("leitung", { geschoss: g, medium: "twk", layer: "twk", dn: 15, punkte: [[a.p[0], 1], a.p.slice(0, 2)] }), neuesElement("leitung", { geschoss: g, medium: "twk", layer: "twk", dn: 15, punkte: [a.p.slice(0, 2), [4, 1]] }));
  const f = materialliste(p).formstuecke.filter((z) => /scheibe/i.test(z.art)).map((z) => [z.medium, z.art, z.gesamt]).sort(); assert.deepEqual(f, [["twk", "Doppelwandscheibe", 1], ["tww", "Wandscheibe", 1]]);
});
