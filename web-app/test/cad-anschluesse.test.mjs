// Heizkörper und andere Geräte: runde Anschlüsse mit Abstand, Leitungen enden genau daran und laufen nie hindurch
import test from "node:test";
import assert from "node:assert/strict";
import { KATALOG } from "../public/cad/katalog.js";
import { MEDIEN, abstand, anschluesse, anschluesseFrei, durchGeraete, freieSeite, hindernis, imUmriss, lot, netz, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { anwenden, verlegen } from "../public/cad/routing.js";
import { platzieren } from "../public/cad/platzieren.js";
import { einzelTeile } from "../public/cad/szene.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { GRUNDRISSE } from "./hilfe/grundrisse.mjs";

const rand = (v, q) => Math.min(...v.map((a, i) => { const b = v[(i + 1) % v.length], l = abstand(a, b) || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l / l)); return Math.hypot(q[0] - a[0] - t * (b[0] - a[0]), q[1] - a[1] - t * (b[1] - a[1])); }));
const geraete = Object.keys(KATALOG).filter((a) => KATALOG[a].hindernis);

test("Kein Anschluss liegt in seinem Gerät, Heizkörper haben zwei getrennte runde Anschlüsse mit Abstand", () => {
  assert.ok(geraete.includes("heizkoerper") && geraete.includes("badheizkoerper"));
  for (const art of geraete) for (const drehung of [0, 37, 90, 180, 270]) for (const spiegel of [false, true]) for (const breite of KATALOG[art].streckbar ? [undefined, 0.5, 2.4] : [undefined]) {
    const e = neuesElement("gegenstand", { geschoss: "eg", art, p: [3, 2], drehung, spiegel, breite }), was = `${art} ${drehung} ${spiegel} ${breite}`, an = anschluesse(e), innen = hindernis(e, -0.005);
    for (const a of an) assert.ok(!imUmriss(innen, a.p), was + " " + a.id);
    if (!/heizkoerper/.test(art)) continue;
    assert.deepEqual(an.map((a) => a.medium), ["hvl", "hrl"]); assert.ok(abstand(an[0].p, an[1].p) > 0.1, was);
    for (const a of an) { const d = rand(hindernis(e), a.p); assert.ok(d > 0.07 && d < 0.18, `${was}: ${d}`); assert.ok(rand(hindernis(e), a.stutzen[0]) < 0.001, was + " Stutzen beginnt am Gerät"); }
    const punkte = einzelTeile({ massstab: 50, layer: neuesProjekt().layer, elemente: [] }, e).filter((t) => t.anschluss && t.zu);
    assert.equal(punkte.length, 2); assert.ok(punkte.every((t) => !t.nurSchirm), "auch im Ausdruck");
    const r = punkte.map((t, i) => t.p.map((q) => abstand(q, an[i].p))); assert.ok(r.every((l) => Math.max(...l) - Math.min(...l) < 0.001), "rund, auch wenn der Heizkörper gestreckt ist");
  }
});

test("Automatisch verlegt: jede Leitung endet am eigenen runden Anschluss, keine läuft durch ein Gerät", () => {
  for (const [name, bauen] of Object.entries(GRUNDRISSE)) {
    const p = bauen(), gid = p.geschosse[0].id, e = verlegen(p, { geschoss: gid, medien: ["twk", "tww", "hvl", "hrl"] }); anwenden(p, e);
    assert.deepEqual(durchGeraete(p, gid).map((x) => `${name}: ${x.el.medium} durch ${x.geraet.art}`), []);
    if (e.fehler.length) continue;
    for (const g of p.elemente.filter((x) => x.typ === "gegenstand" && x.geschoss === gid && /heizkoerper/.test(x.art))) for (const a of anschluesse(g))
      assert.ok(p.elemente.some((l) => l.typ === "leitung" && l.medium === a.medium && l.punkte.some((q, i) => i && lot(l.punkte[i - 1], q, a.p).d < 0.003)), `${name}: ${g.art} ${a.medium}`);
  }
});

test("Leitung, die an der Wand entlang will, geht um einen Heizkörper herum; die Prüfung erkennt eine von Hand hindurch gezeichnete", () => {
  const p = GRUNDRISSE.wohnung(), hk = p.elemente.find((e) => e.art === "heizkoerper"), v = hindernis(hk), m = [(v[0][0] + v[2][0]) / 2, (v[0][1] + v[2][1]) / 2];
  const quer = neuesElement("leitung", { geschoss: "eg", medium: "twk", punkte: [[m[0] - 1, m[1] - 1], [m[0] + 1, m[1] + 1]] });
  assert.equal(durchGeraete(p, "eg", [quer])[0].geraet.id, hk.id);
});

test("Anschlüsse in der Wand: Heizkörper kommt auf die andere Seite, außer es hängt schon etwas daran", () => {
  const p = neuesProjekt(); p.elemente.push(neuesElement("wand", { geschoss: "eg", a: [0, 0], b: [6, 0], dicke: 0.3 }), neuesElement("wand", { geschoss: "eg", a: [3, 0], b: [3, 4], dicke: 0.12, art: "innen" }));
  const e = neuesElement("gegenstand", { geschoss: "eg", art: "heizkoerper", p: [2.4, 0.15], drehung: 0 }); p.elemente.push(e);
  assert.equal(anschluesseFrei(p, e), false); assert.equal(freieSeite(p, e), true); assert.equal(freieSeite(p, { ...e, p: [1.5, 0.15] }), false);
  p.elemente.push(neuesElement("strang", { geschoss: "eg", medium: "hvl", p: [0.5, 3], pfeil: "ende_von_unten" }), neuesElement("strang", { geschoss: "eg", medium: "hrl", p: [0.8, 3], pfeil: "ende_von_unten" }));
  const mit = structuredClone(p), a = anschluesse(e)[0].p, r = verlegen(p, { geschoss: "eg" }); assert.deepEqual(r.geaendert, [{ id: e.id, spiegel: true }]); assert.ok(!p.elemente.find((x) => x.id === e.id).spiegel, "Projekt erst beim Übernehmen ändern");
  anwenden(p, r); assert.ok(p.elemente.find((x) => x.id === e.id).spiegel); for (const m of ["hvl", "hrl"]) assert.deepEqual(netz(p, { medien: [m] }).offen, []);
  mit.elemente.push(neuesElement("leitung", { geschoss: "eg", medium: "hvl", punkte: [[a[0], a[1]], [a[0], 2]] }));
  assert.equal(verlegen(mit, { geschoss: "eg" }).geaendert, undefined);
});

test("Automatisch gesetzte Heizkörper haben Platz für ihre Anschlüsse", () => {
  let n = 0;
  for (const [name, bauen] of Object.entries(GRUNDRISSE)) { const p = bauen(); p.elemente = p.elemente.filter((e) => !["gegenstand", "leitung"].includes(e.typ)); const e = platzieren(p, { geschoss: p.geschosse[0].id }); p.elemente.push(...e.neu); for (const h of e.neu.filter((x) => KATALOG[x.art].streckbar)) { n++; assert.ok(anschluesseFrei(p, h), `${name}: ${h.art} bei ${h.p}`); } }
  assert.ok(n > 5);
});

test("Beispiel: die von Hand gezeichneten Leitungen treffen die Anschlüsse und laufen durch kein Gerät", () => { // Abwasser liegt hier als Grundleitung unter dem Fußboden
  const p = beispielProjekt();
  for (const g of p.geschosse) assert.deepEqual(durchGeraete(p, g.id).filter((x) => MEDIEN[x.el.medium].gewerk !== "abwasser").map((x) => `${g.id} ${x.el.medium} durch ${x.geraet.art}`), []);
  for (const m of ["hvl", "hrl"]) { const n = netz(p, { medien: [m] }); assert.deepEqual(n.offen, []); assert.equal(n.netze.length, 1); }
});
