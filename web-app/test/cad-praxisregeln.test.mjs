// Praxisregeln: Je Regel ein Fall, der sie verletzt, und ein guter Fall, der keine Meldung gibt. Dazu ganze Häuser und der KI-Vorschlag.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRUEFUNGEN, praxisPruefen, praxisZahl } from "../public/cad/praxis-pruefen.js";
import { GRUPPEN, PRAXISREGELN, SICHERHEIT, alsText, herkunft, praxisRegel } from "../public/cad/praxisregeln.js";
import { anschluesse, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { anwenden, regelnAus, verlegen, verlegenMitPlan } from "../public/cad/routing.js";
import { anwenden3d, verlegen3d } from "../public/cad/routing-3d.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { verlegenMitKi } from "../public/cad/routing-ki.js";
import { beispielProjekt as enges } from "../public/cad/beispiel-routing.js";
import { beispielProjekt as haus } from "../public/cad/beispiel.js";
import { GRUNDRISSE, mehrfamilienhaus } from "./hilfe/grundrisse.mjs";

// Ein Raum 6 × 4 m, oben die Außenwand (y = 4), unten eine Innenwand (y = 0). Leitungen mit echten Höhen.
function raum(regel, name = "Bad") {
  const p = neuesProjekt("Raum"), g = p.geschosse[0].id, dazu = (typ, x) => { const e = neuesElement(typ, { geschoss: g, ...x }); p.elemente.push(e); return e; };
  const wand = dazu("wand", { a: [0, -0.06], b: [6, -0.06], dicke: 0.12, art: "innen" }), aussen = dazu("wand", { a: [0, 4.18], b: [6, 4.18], dicke: 0.36, art: "aussen" });
  dazu("raum", { name, umriss: [[0, 0], [6, 0], [6, 4], [0, 4]] });
  return { p, g, wand, aussen, dazu, rohr: (medium, punkte, dn, mehr) => dazu("leitung", { medium, layer: medium, dn: dn || (medium === "sw" ? 50 : 15), punkte, ...mehr }), strang: (medium, q, mehr = {}) => dazu("strang", { medium, layer: medium, p: q, dn: medium === "sw" ? 100 : 20, pfeil: "ende_von_oben", ...mehr }), pruef: () => praxisPruefen(p, { regeln: [regel] }) };
}
const B = -0.1; // Höhe im Fußbodenaufbau
const schlecht = (r, text, n) => { const l = r.pruef(); assert.ok(l.length, "Verstoß wird erkannt"); assert.match(l[0].text, text); assert.equal(l[0].stufe, "hinweis"); assert.ok(l[0].els.length && l[0].stellen.length && l[0].p.every(Number.isFinite)); if (n) assert.equal(l.length, n); return l; };
const gut = (r) => assert.deepEqual(r.pruef().map((m) => m.text), []);

const anschluss = (p, e, m) => anschluesse(e, p.massstab).find((a) => a.medium === m).p.slice(0, 2);

const FAELLE = {
  "boden-trasse"() {
    const bau = (ys) => { const r = raum("boden-trasse"); ys.forEach((y) => r.rohr("twk", [[1, y, B], [5, y, B]])); return r; };
    schlecht(bau([1, 1.12, 1.24, 1.36]), /auf \d+ cm Breite nebeneinander.*30 cm/); gut(bau([1, 1.06, 1.12, 1.18])); gut(bau([1, 1.1, 1.6, 1.7]));
  },
  "boden-wand"() {
    const bau = (y) => { const r = raum("boden-wand"); r.rohr("twk", [[1, y, B], [5, y, B]]); return r; };
    schlecht(bau(0.08), /dicht an der Wand.*20 cm/); gut(bau(0.25));
    const v = bau(0.08); v.dazu("gegenstand", { art: "waschtisch", p: [1.2, 0], drehung: 0, einbau: "vorwand", vorwand: 0.15 }); v.dazu("gegenstand", { art: "waschtisch", p: [4.8, 0], drehung: 0, einbau: "vorwand", vorwand: 0.15 }); gut(v);
  },
  "tuer-laibung"() {
    const bau = (x) => { const r = raum("tuer-laibung"); r.dazu("oeffnung", { wand: r.wand.id, art: "tuer", abstand: 3, breite: 0.9, hoehe: 2.01 }); r.rohr("hvl", [[x, 1, B], [x, -1, B]]); return r; };
    schlecht(bau(2.6), /in der Tür zu nah am Rand/); gut(bau(3));
  },
  "vorwand-noetig"() {
    const bau = (z) => { const r = raum("vorwand-noetig"); r.rohr("twk", [[1, 0.06, z], [5, 0.06, z]]); return r; };
    schlecht(bau(0.3), /keine Vorwand vorgesehen/); gut(bau(B)); const k = bau(0.3); k.p.geschosse[0].name = "Kellergeschoss"; gut(k);
    const flach = raum("vorwand-noetig"); flach.rohr("twk", [[1, 0.06], [5, 0.06]]); gut(flach); // in 2D gezeichnet: Höhe unbekannt
  },
  "wand-gerade"() {
    const bau = (x) => { const r = raum("wand-gerade"); r.rohr("hvl", [[2, 0.5, B], [x, -0.5, B]]); return r; };
    schlecht(bau(3), /schräg durch eine Wand/); gut(bau(2));
  },
  "aussenwand-frost"() {
    const bau = (y) => { const r = raum("aussenwand-frost"); r.rohr("twk", [[1, y, 0.5], [5, y, 0.5]]); return r; };
    schlecht(bau(4.1), /in der Außenwand entlang.*einfrieren/); gut(bau(3.9)); gut(bau(-0.06));
    const r = raum("aussenwand-frost"); r.dazu("gegenstand", { art: "waschtisch", p: [3, 4], drehung: 180, einbau: "wand" }); r.rohr("hvl", [[1, 1, B], [2, 1, B]]); schlecht(r, /Schlitz einer Außenwand/);
  },
  "schlitz-rest"() {
    const bau = (einbau) => { const r = raum("schlitz-rest"); r.dazu("gegenstand", { art: "waschtisch", p: [3, 0], drehung: 0, einbau, vorwand: 0.15 }); r.rohr("hvl", [[1, 1, B], [2, 1, B]]); return r; };
    schlecht(bau("wand"), /üblich sind mindestens 11,5 cm/); gut(bau("vorwand"));
  },
  "gleiche-parallel"() {
    const bau = (m, y) => { const r = raum("gleiche-parallel"); r.rohr("twk", [[1, 1, B], [5, 1, B]]); r.rohr(m, [[1, y, B], [5, y, B]]); return r; };
    schlecht(bau("twk", 1.2), /gemeinsame Leitung mit Abzweigen/); gut(bau("tww", 1.2)); gut(bau("twk", 2));
    const r = bau("twk", 1.2); r.p.einstellungen = { ...r.p.einstellungen, routing: { trinkwasser: { verlegeart: "einzel" } } }; gut(r); // Einzelanschlüsse ab Verteiler sind gewollt
  },
  "kalt-ueber-warm"() {
    const bau = (a, b) => { const r = raum("kalt-ueber-warm"); r.rohr("twk", [[1, 1, a], [5, 1, a]]); r.rohr("hvl", [[1, 1, b], [5, 1, b]]); return r; };
    schlecht(bau(-0.05, -0.12), /Kaltwasser liegt direkt über einer warmen/); gut(bau(-0.12, -0.05));
  },
  "schacht-kalt"() {
    const bau = (l) => { const r = raum("schacht-kalt"); l.forEach((m, i) => r.strang(m, [1 + i * 0.1, 1])); return r; };
    schlecht(bau(["sw", "tww", "twk", "hvl"]), /zwischen warmen Leitungen/); gut(bau(["sw", "twk", "tww", "hvl"]));
  },
  "abwasser-bogen"() {
    // Hin und mit einem kurzen Stück gleich wieder zurück: Die beiden Ecken brauchen Rohr dazwischen
    const bau = (kurz) => { const r = raum("abwasser-bogen"); r.strang("sw", [1, 1 + kurz]); r.rohr("sw", [[3, 0.5, 0.5], [3, 1, B], [4, 1, B - 0.01], [4, 1 + kurz, B - 0.02], [1, 1 + kurz, B - 0.05]], 90); return r; };
    schlecht(bau(0.05), /kein Platz für zwei Bögen mit 45°/); gut(bau(0.4));
    const um = raum("abwasser-bogen"); um.strang("sw", [5, 1]); um.rohr("sw", [[1, 1, B], [3, 1, B], [1.5, 1.6, B], [5, 1, B]]); schlecht(um, /Gegenrichtung/);
  },
  "abwasser-abzweig"() {
    const bau = (stiche) => { const r = raum("abwasser-abzweig"); r.strang("sw", [5.5, 2]); r.dazu("gegenstand", { art: "waschtisch", p: [1, 0], drehung: 0 }); const q = anschluss(r.p, r.p.elemente.at(-1), "sw"); r.rohr("sw", [[...q, 0.5], [...q, B], [q[0], 1.7, B], [q[0] + 0.3, 2, B], [5.5, 2, B]]);
      for (const [x, seite, schraeg] of stiche) { const g = r.dazu("gegenstand", { art: "waschtisch", p: [x, seite > 0 ? 4 : 0], drehung: seite > 0 ? 180 : 0 }), a = anschluss(r.p, g, "sw"); r.rohr("sw", [[...a, 0.5], [...a, B], ...(schraeg ? [[a[0], 2 + seite * 0.3, B], [a[0] + 0.3, 2, B]] : [[a[0], 2, B]])]); } return r; };
    gut(bau([[3, 1, true]])); gut(bau([[3, 1, false]])); // rechtwinklig gezeichnet: Bogen und Abzweig mit 45° passen hin
    const e = bau([]); for (const x of [3, 3.03]) e.rohr("sw", [[x, 2 + (x > 3 ? -0.5 : 0.5), B + 0.01], [x, 2, B]]); e.rohr("sw", [[3.05, 2.5, B + 0.01], [3.05, 2, B]]); schlecht(e, /kein Platz für einen Abzweig mit 45°/);
    const d = bau([[3, 1, true]]), [ziel] = d.p.elemente.filter((e) => e.typ === "leitung").at(-1).punkte.slice(-1); const g = d.dazu("gegenstand", { art: "waschtisch", p: [ziel[0] - 0.3, 0], drehung: 0 }), a = anschluss(d.p, g, "sw"); d.rohr("sw", [[...a, 0.5], [...a, B], [a[0], 2 - (ziel[0] - a[0]), B], ziel]);
    assert.ok(d.pruef().some((m) => /von beiden Seiten/.test(m.text)), "Doppelabzweig");
  },
  "abwasser-anschluss"() {
    const bau = (x, dn, z = B) => { const r = raum("abwasser-anschluss"); r.strang("sw", [x, 1]); const e = r.dazu("gegenstand", { art: dn > 70 ? "wc" : "waschtisch", p: [0.6, 0], drehung: 0 }), q = anschluss(r.p, e, "sw"); r.rohr("sw", [[...q, 0.5], [...q, z], [q[0], 1, z], [x, 1, z]], dn); return r; };
    schlecht(bau(5.6, 50), /Weiter Weg zum Fallstrang: Waschtisch.* [56](,\d)? m.*4 m/); gut(bau(3, 50)); gut(bau(5.6, 100)); // große Rohre dürfen länger sein
    const hoch = bau(3, 50); hoch.p.elemente.find((e) => e.art === "waschtisch").z = 0.8; schlecht(hoch, /Großer Höhenunterschied im Anschluss.*höchstens 1 m/);
  },
  "abwasser-enger"() {
    const bau = (a, b) => { const r = raum("abwasser-enger"); r.strang("sw", [5, 1]); const e = r.dazu("gegenstand", { art: "waschtisch", p: [1, 0], drehung: 0 }), q = anschluss(r.p, e, "sw"); r.rohr("sw", [[...q, 0.5], [...q, B], [q[0], 1, B], [3, 1, B]], a); r.rohr("sw", [[3, 1, B], [5, 1, B]], b); return r; };
    schlecht(bau(90, 50), /in Fließrichtung enger/); gut(bau(50, 90)); gut(bau(50, 50));
  },
  "abwasser-ruhe"() {
    const bau = (name) => { const r = raum("abwasser-ruhe", name); r.rohr("sw", [[1, 1, B], [5, 1, B]]); return r; };
    schlecht(bau("Schlafzimmer"), /läuft durch Schlafzimmer.*hört man/); gut(bau("Bad"));
    const r = raum("abwasser-ruhe", "Kinderzimmer"); r.strang("sw", [3, 1]); schlecht(r, /Fallstrang steht in Kinderzimmer/);
  },
  "abwasser-reinigung"() {
    const bau = (n) => { const r = raum("abwasser-reinigung"); r.rohr("sw", [[1, 1, -0.8], [5, 1, -0.85]], 100); for (let i = 0; i < n; i++) r.dazu("gegenstand", { art: "revision", p: [2 + i, 1], drehung: 0 }); return r; };
    schlecht(bau(0), /keine Reinigungsöffnung.*alle 20 m/); gut(bau(1));
  },
  "fallstrang-fuss"() {
    const bau = (n) => { const r = raum("fallstrang-fuss"); r.p.geschosse = Array.from({ length: n }, (_, i) => ({ ...r.p.geschosse[0], id: i ? "g" + i : r.g, name: i ? i + ". Obergeschoss" : "Erdgeschoss", z: i * 2.8, hoehe: 2.8 })); r.p.geschosse.forEach((g, i) => r.dazu("strang", { geschoss: g.id, medium: "sw", layer: "sw", p: [3, 1], dn: 100, strang: "S1", pfeil: i === 0 ? "ende_von_oben" : i === n - 1 ? "start_ab" : "durch_ab" })); return r; };
    schlecht(bau(5), /fällt 11,2 m.*zwei Bögen mit 45°/); gut(bau(3));
    const mit = (x) => { const r = bau(5); r.rohr("sw", [[3, 1, 0], [3, 1, -0.6], [6, 1, -0.63]], 100); r.rohr("sw", [[x, 2, -0.5], [x, 1, -0.6 - (x - 3) * 0.01]], 50); return r; };
    gut(mit(5)); schlecht(mit(3.8), /ersten Meter/); // Bögen mit 25 cm Rohr dazwischen baut das CAD selbst
  },
};

for (const regel of Object.keys(PRUEFUNGEN)) test(`Regel ${regel}: ${praxisRegel(regel).titel}`, () => { assert.ok(FAELLE[regel], "Zu jeder Regel gehört ein Testfall"); FAELLE[regel](); });

test("Sammlung: jede Regel mit Quelle und Sicherheit, PRAXISREGELN.md ist aktuell", () => {
  assert.equal(new Set(PRAXISREGELN.map((r) => r.id)).size, PRAXISREGELN.length);
  for (const r of PRAXISREGELN) {
    assert.ok(GRUPPEN[r.gruppe] && SICHERHEIT[r.sicherheit] && r.titel && r.regel.length > 40, r.id); assert.ok(r.quellen.length && r.quellen.every(([n, u]) => n && /^https?:\/\//.test(u)), r.id + " hat Quellen");
    if (r.wirkt.includes("prüfen")) assert.ok(PRUEFUNGEN[r.id] || r.pruefung, r.id + ": prüft das Programm wirklich?");
  }
  for (const id of Object.keys(PRUEFUNGEN)) { assert.ok(praxisRegel(id).wirkt.includes("prüfen"), id); assert.match(herkunft(id), /nicht mit der Norm abgeglichen\. Quelle: ./); }
  assert.equal(readFileSync(new URL("../PRAXISREGELN.md", import.meta.url), "utf8"), alsText(), "node scripts/praxisregeln-doku.mjs ausführen");
});

// Diese Hinweise kann nur der Planer lösen: Lage der Reinigungsöffnung, Belüftung oder ein näherer Fallstrang
const PLANER = new Set(["abwasser-reinigung", "abwasser-anschluss"]);
for (const [name, bau, geschosse] of [["Beispielhaus", haus, ["eg", "og"]], ["Mehrfamilienhaus", mehrfamilienhaus, ["kg", "eg", "og"]], ["Enge Wohnung", enges, ["eg"]]]) test(`${name}: verlegt ohne Zusammenstoß und ohne Verstoß gegen die Praxisregeln`, () => {
  const p = bau(), e = verlegen3d(p, { geschosse, ersetzen: true }); anwenden3d(p, e); assert.deepEqual(e.fehler, []);
  const m = pruefen3d(p, { praxis: true }).meldungen; assert.deepEqual(m.filter((x) => x.stufe === "fehler").map((x) => x.text), []);
  const l = m.filter((x) => x.art === "praxis"); assert.deepEqual(l.filter((x) => !PLANER.has(x.regel)).map((x) => `${x.geschoss} ${x.regel} ${JSON.stringify(x.stellen)}`), []);
  assert.ok(l.length <= 3); assert.ok(e.pruefung.meldungen.some((x) => x.art === "praxis"), "steht auch im Ergebnis des Verlegens");
  assert.ok(!pruefen3d(p).meldungen.some((x) => x.art === "praxis"), "nur auf Wunsch, kostet beim Suchen sonst Zeit");
});

// Aufgezeichnete Antwort eines echten Aufrufs (24.12.2026): Kaltwasser lief damit dreimal nebeneinander, dicht an der Wand
const punkte = (l) => l.map(([x, y]) => ({ x, y })), weg = (medium, wege) => ({ medium, verlegeart: "baum", reihenfolge: [], wege: wege.map(punkte), lage: "wie_regel", grund: "" });
const ANTWORT = { medien: [
  weg("tww", [[[436, 432], [436, 418], [6, 418], [6, 558]], [[328, 418], [328, 613]], [[436, 418], [488, 418], [488, 694], [669, 694]]]),
  weg("twk", [[[446, 432], [446, 424], [14, 424], [14, 543]], [[318, 424], [318, 694], [402, 694]], [[446, 424], [496, 424], [496, 686], [715, 686]]]),
], hinweise: [] };
test("KI-Vorschlag: gleiche Leitungen werden zusammengefasst, Wunschwege halten Abstand zur Wand", async () => {
  const p = enges(), e = await verlegenMitKi(p, { geschoss: "eg", medien: ["sw", "tww", "twk", "hvl", "hrl"] }, async () => ({ antwort: ANTWORT })); anwenden(p, e);
  assert.deepEqual(e.fehler, []); assert.deepEqual(praxisPruefen(p, { regeln: ["gleiche-parallel", "boden-wand", "boden-trasse"] }).map((m) => m.text), []);
  // An der Wand zwischen Bad und WC (x um 3 m) steigt nur noch ein Kaltwasserrohr auf
  const n = p.elemente.filter((l) => l.typ === "leitung" && l.medium === "twk").flatMap((l) => l.punkte.slice(1).map((q, i) => [l.punkte[i], q])).filter(([a, b]) => Math.abs(a[0] - b[0]) < 0.01 && a[0] > 2.6 && a[0] < 3.6 && Math.min(a[1], b[1]) < 5 && Math.max(a[1], b[1]) > 5);
  assert.ok(n.length <= 1, `${n.length} Kaltwasserleitungen nebeneinander`);
});
test("KI-Vorschlag, der sich schlechter bauen lässt, wird verworfen", () => {
  const O = { geschoss: "eg", medien: ["twk"] }, schlimm = { twk: { verlegeart: "einzel", wege: [[[4.46, 4.32], [4.46, 4.13], [0.05, 4.13], [0.05, 5.4]]] } }, zahl = (e) => { const p = enges(); anwenden(p, e); return praxisZahl(praxisPruefen(p)); };
  const roh = verlegen(enges(), { ...O, plan: schlimm }), basis = verlegen(enges(), O); assert.ok(zahl(roh) > zahl(basis), "der Plan ist wirklich schlechter");
  const e = verlegenMitPlan(enges(), { ...O, plan: schlimm }); assert.deepEqual(e.verworfen, ["twk"]); assert.equal(zahl(e), zahl(basis));
});
test("Abstand zur Wand im Fußboden lässt sich ausschalten", () => {
  const O = { geschoss: "eg", medien: ["hvl"] }, nah = (h) => { const p = GRUNDRISSE.wohnung(), R = regelnAus({ heizung: h }); anwenden(p, verlegen(p, { ...O, regeln: R })); return praxisZahl(praxisPruefen(p, { regeln: ["boden-wand"] })); };
  assert.equal(nah({}), 0); assert.ok(nah({ bodenabstand: 0 }) > 0);
});
