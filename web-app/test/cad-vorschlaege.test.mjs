import test from "node:test";
import assert from "node:assert/strict";
import { GRUNDRISSE, mehrfamilienhaus } from "./hilfe/grundrisse.mjs";
import { vorschlaege, vorschlaegeLangsam, kennwerte, kennText, schritteVon } from "../public/cad/vorschlaege.js";
import { verlegen, anwenden, medienMitBedarf, regelnAus } from "../public/cad/routing.js";
import { straengeSetzen, ausstattungFuer, platzieren } from "../public/cad/platzieren.js";
import { imUmriss, netz } from "../public/cad/modell.js";

for (const [name, bau] of Object.entries(GRUNDRISSE)) test(`${name}: je Gewerk mindestens drei verschiedene Vorschläge, alle vollständig angeschlossen`, () => {
  const p = bau(), vorher = JSON.stringify(p);
  // Die Heizung rechnet am längsten, sie läuft hier nur an zwei Grundrissen. Alle: CAD_ALLES=1 node --test test/cad-vorschlaege.test.mjs
  for (const s of schritteVon(medienMitBedarf(p, "eg"))) {
    if (s.gewerk === "heizung" && !["beispiel", "haus"].includes(name) && !process.env.CAD_ALLES) continue;
    const l = vorschlaege(p, { geschoss: "eg", medien: s.medien });
    assert.ok(l.length >= 3 && l.length <= 5, `${s.gewerk}: ${l.length}`);
    assert.equal(new Set(l.map((v) => v.name)).size, l.length, "Namen eindeutig");
    assert.equal(l[0].name, "Nach deinen Einstellungen");
    for (const v of l) {
      assert.deepEqual(v.erg.fehler, [], v.name);
      assert.match(v.text, /^[\d,]+ m · \d+ (Bogen|Bögen) · \d+ Wanddurchbr/);
      const q = anwenden(structuredClone(p), v.erg);
      for (const m of s.medien) for (const o of netz(q, { medien: m === "sw" ? ["sw", "mw"] : [m] }).offen) assert.fail(`${v.name}: offen ${JSON.stringify(o)}`);
    }
    // Wer „kürzester“ heißt, muss es auch sein
    for (const [n, feld] of [["Kürzester Weg", "laenge"], ["Wenigste Bögen", "boegen"], ["Wenigste Wanddurchbrüche", "durchbrueche"]]) { const v = l.find((x) => x.name === n); if (v) assert.equal(v.kennwerte[feld], Math.min(...l.map((x) => x.kennwerte[feld]))); }
  }
  assert.equal(JSON.stringify(p), vorher, "Projekt bleibt unverändert");
});

test("Kennwerte: Tür zählt nicht, zwei Rohre im selben Loch zählen einmal, senkrechte Stücke stören nicht", () => {
  const p = { elemente: [{ id: "w", typ: "wand", geschoss: "eg", a: [0, 0], b: [10, 0], dicke: 0.2 }, { id: "t", typ: "oeffnung", art: "tuer", geschoss: "eg", wand: "w", abstand: 5, breite: 1 }] };
  const l = (medium, ...punkte) => ({ typ: "leitung", geschoss: "eg", medium, punkte });
  const k = kennwerte(p, "eg", { neu: [l("hvl", [2, 1, 0], [2, 1, 2], [2, -1, 2]), l("hrl", [2.1, 1], [2.1, -1]), l("twk", [5, 1], [5, -1]), l("twk", [1, 0.5], [3, 0.5])], entfernt: [], bilanz: { hvl: { boegen: 1 } } });
  assert.deepEqual(k, { laenge: 8, boegen: 1, durchbrueche: 1, kreuzungen: 2 });
  assert.equal(kennText(k), "8 m · 1 Bogen · 1 Wanddurchbruch · 2 Kreuzungen");
});

test("Mit Pausen kommt dasselbe heraus, der Vorschlag der KI steht vorn", async () => {
  const p = GRUNDRISSE.haus(), o = { geschoss: "eg", medien: ["hvl", "hrl"], lauf: "x" }, ohneId = (l) => l.map((v) => [v.name, v.text]);
  let schritte = 0; assert.deepEqual(ohneId(await vorschlaegeLangsam(p, o, () => schritte++)), ohneId(vorschlaege(p, o))); assert.ok(schritte > 3);
  const l = vorschlaege(p, { ...o, plan: { hvl: { verlegeart: "einzel" }, hrl: { verlegeart: "einzel" } } });
  assert.equal(l[0].name, "Vorschlag der KI"); assert.ok(l[0].ki); assert.equal(l[1].name, "Nach deinen Einstellungen");
  assert.equal(vorschlaege(p, { ...o, max: 1 }).length, 1);
});

test("Nichts anzuschließen oder kein Ziel: ein leerer Eintrag mit der Meldung statt Absturz", () => {
  const p = GRUNDRISSE.wohnung(); p.elemente = p.elemente.filter((e) => e.typ !== "strang");
  const l = vorschlaege(p, { geschoss: "eg", medien: ["sw"] });
  assert.equal(l.length, 1); assert.equal(l[0].erg.neu.length, 0); assert.match(l[0].erg.fehler[0].text, /fehlt/);
});

test("Bevorzugter Raum zieht die Leitung an", () => {
  const p = GRUNDRISSE.wohnung(), ohne = regelnAus({ heizung: { bogen: 0.6 } }), R = regelnAus({ heizung: { bogen: 0.6, bevorzugen: "flur" } }), flur = p.elemente.find((e) => e.name === "Flur").umriss;
  const imFlur = (e) => { let n = 0; for (const x of e.neu) x.punkte.slice(1).forEach((q, i) => { const a = x.punkte[i], l = Math.hypot(q[0] - a[0], q[1] - a[1]); for (let k = 0; k < 100; k++) { const t = (k + 0.5) / 100; if (imUmriss(flur, [a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t])) n += l / 100; } }); return n; };
  const o = { geschoss: "eg", medien: ["hvl"] };
  assert.ok(imFlur(verlegen(p, { ...o, regeln: R })) > imFlur(verlegen(p, { ...o, regeln: ohne })) + 2);
});

test("Mehrfamilienhaus: jede Wohnung bekommt ihren Strangsatz, keine Leitung quert das Treppenhaus", () => {
  const p = mehrfamilienhaus(), st = p.elemente.filter((e) => e.typ === "strang");
  for (const k of ["SW", "TWW", "TWK", "TWZ", "HVL", "HRL"]) for (const g of ["kg", "eg", "og"]) assert.deepEqual(st.filter((e) => e.geschoss === g && e.strang.startsWith(k + " ")).map((e) => e.strang).sort(), [k + " 1", k + " 2"], g);
  assert.ok(st.filter((e) => e.strang.endsWith(" 1")).every((e) => e.p[0] < 9) && st.filter((e) => e.strang.endsWith(" 2")).every((e) => e.p[0] > 9), "gleiche Nummer = gleicher Schacht");
  assert.deepEqual([straengeSetzen(p, { geschoss: "eg" }).neu.length, straengeSetzen(p, { geschoss: "eg" }).geaendert.length], [0, 0], "nichts doppelt");
  const e = verlegen(p, { geschoss: "og" }); assert.deepEqual(e.fehler, []);
  for (const l of e.neu) for (const q of l.punkte) assert.ok(q[0] < 7.72 || q[0] > 10.28, `im Treppenhaus: ${q}`);
  // Nur ein Schacht ist schon belegt: Der zweite wird für die ferne Wohnung ergänzt
  const halb = structuredClone(p); halb.elemente = halb.elemente.filter((x) => !(x.typ === "strang" && x.strang.endsWith(" 2")));
  const n = straengeSetzen(halb, { geschoss: "og" }); assert.equal(n.neu.length, 18); assert.ok(n.neu.every((x) => x.p[0] > 9));
});

test("Zwei Schächte dicht beieinander: ein Strangsatz reicht", () => {
  const p = GRUNDRISSE.wohnung(); p.elemente = p.elemente.filter((e) => e.typ !== "strang");
  const s = p.elemente.find((e) => e.typ === "bereich"); p.elemente.push({ ...structuredClone(s), id: "s2", umriss: s.umriss.map((q) => [q[0] - 2, q[1]]) });
  const n = straengeSetzen(p, { geschoss: "eg" }).neu.filter((e) => ["sw", "twk", "tww"].includes(e.medium)); assert.equal(n.length, 3);
});

test("Waschküche ist keine Küche und bekommt einen Bodenablauf", () => {
  assert.equal(ausstattungFuer({ name: "Waschküche" }).id, "waschkueche"); assert.equal(ausstattungFuer({ name: "Küche" }).id, "kueche"); assert.equal(ausstattungFuer({ name: "Wohnküche" }).id, "kueche");
  const p = mehrfamilienhaus(true); p.elemente = p.elemente.filter((e) => e.typ !== "gegenstand");
  assert.deepEqual(platzieren(p, { geschoss: "kg" }).neu.map((e) => e.art).sort(), ["ausguss", "bodenablauf", "waschmaschine"]);
});
