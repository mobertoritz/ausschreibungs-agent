// TGA-CAD, Rechenkerne: Beispiele gegen unabhängige Quellen und Handrechnung
import test from "node:test";
import assert from "node:assert/strict";
import { teilgefuellt, rohr, dichte, zaehigkeit } from "../public/cad/rechnen/hydraulik.js";
import { abwasserRechnen } from "../public/cad/rechnen/abwasser.js";
import { WERTE_STANDARD, werteMischen, werteFehler } from "../public/cad/rechnen/werte.js";

const nah = (ist, soll, proz, was = "") => assert.ok(Math.abs(ist - soll) <= Math.abs(soll) * proz / 100, `${was} ${ist} statt ${soll} (±${proz} %)`);
const mit80 = werteMischen({ abwasser: { dn_auswahl: [40, 50, 70, 80, 100, 125, 150, 200] } });
const G = WERTE_STANDARD.gegenstaende;

test("Wasser: Dichte und Zähigkeit", () => {
  nah(dichte(10), 999.7, 0.05); nah(dichte(60), 983.2, 0.05);
  nah(zaehigkeit(20) * 1e6, 1.004, 2); nah(zaehigkeit(60) * 1e6, 0.474, 2);
});

test("Abwasser: Abflussvermögen wie in den Tabellen von Geberit und im SBZ-Beispiel", () => {
  const g = teilgefuellt(101, 1, 0.5); nah(g.q, 2.86, 1); nah(g.v, 0.71, 1);
  // SBZ Monteur: DN 100, halb voll: 1,8 l/s bei 0,5 cm/m und 3,0 l/s bei 1,4 cm/m
  nah(teilgefuellt(96, 0.5, 0.5).q, 1.8, 3); nah(teilgefuellt(96, 1.4, 0.5).q, 3.0, 3);
});

test("Abwasser: Fallleitung im Wohnhaus wie im SBZ-Beispiel (ΣDU 7,6 → 2,0 l/s → DN 80)", () => {
  const bad = [G.bidet, G.wc, G.waschtisch, { ...G.dusche, du: 0.8 }];
  const r = abwasserRechnen([{ id: "f", nach: null, art: "fallstrang", gegenstaende: [...bad, ...bad] }], { k: 0.5, werte: mit80 });
  nah(r.teile.f.summeDu, 7.6, 0.01); nah(r.teile.f.durchfluss, 2.0, 0.01); assert.equal(r.teile.f.dn, 80);
  assert.match(r.teile.f.rechenweg.join(), /√7,6 = 1,38 l\/s, größter Einzelwert 2,0/);
  // Mit der üblichen Auswahl DN 90 statt DN 80
  assert.equal(abwasserRechnen([{ id: "f", nach: null, art: "fallstrang", gegenstaende: [...bad, ...bad] }]).teile.f.dn, 90);
});

test("Abwasser: Einzel- und Sammelanschluss wie im SBZ-Beispiel (Bidet und Waschtisch → DN 40, DN 40, DN 50)", () => {
  const r = abwasserRechnen([
    { id: "b", nach: "s", gegenstaende: [G.bidet], laenge: 1.5, hoehe: 0.3 }, { id: "w", nach: "s", gegenstaende: [G.waschtisch], laenge: 1, boegen: 1, hoehe: 0.5 },
    { id: "s", nach: null, laenge: 2, hoehe: 0.7 }]);
  assert.deepEqual([r.teile.b.dn, r.teile.w.dn, r.teile.s.dn], [40, 40, 50]);
  assert.equal(r.teile.s.art, "sammelanschluss"); assert.deepEqual(r.meldungen, []);
});

test("Abwasser: Sammelleitung wie im SBZ-Beispiel (28,2 → 2,65 l/s, bei 0,7 cm/m DN 125, bei 2,5 cm/m DN 100)", () => {
  const t = (gefaelle) => abwasserRechnen([{ id: "a", nach: "g", art: "fallstrang", du: 24.6, wc: 6, du_max: 2.5 }, { id: "g", nach: null, du: 3.6, wc: 1, gefaelle }], { k: 0.5, werte: mit80 }).teile.g;
  nah(t(0.7).durchfluss, 2.65, 0.5); assert.equal(t(0.7).dn, 125); assert.equal(t(2.5).dn, 100); assert.equal(t(1).art, "grundleitung");
});

test("Abwasser: Fehler verständlich", () => {
  const lang = abwasserRechnen([{ id: "a", nach: null, gegenstaende: [G.waschtisch], laenge: 5.2, boegen: 4 }]);
  assert.match(lang.teile.a.warnung, /Belüftung nötig: 5,2 m lang statt höchstens 4,0 m, 4 Bögen statt höchstens 3/);
  const fest = abwasserRechnen([{ id: "a", nach: null, gegenstaende: [G.wc], laenge: 1, dnFest: 50 }]);
  assert.match(fest.teile.a.warnung, /Festgelegt ist DN 50, nötig wäre DN 90/); assert.equal(fest.teile.a.dn, 50);
  const kreis = abwasserRechnen([{ id: "a", nach: "b" }, { id: "b", nach: "a" }]);
  assert.match(kreis.meldungen[0].text, /im Kreis/);
  assert.match(abwasserRechnen([{ id: "a", nach: null, art: "fallstrang", du: 2000 }]).teile.a.warnung, /mehrere Stränge/);
  // Fünf Küchen: DN 70 reicht hydraulisch, ist aber nicht erlaubt
  assert.equal(abwasserRechnen([{ id: "a", nach: null, art: "fallstrang", gegenstaende: Array(5).fill(G.spuele) }]).teile.a.dn, 90);
});
