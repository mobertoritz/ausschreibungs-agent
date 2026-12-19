// HOAI-Honorarrechner TGA (public/hoai.js): Tafelwerte § 56 Abs. 1, Interpolation § 13, LPH-Anteile § 55
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { Math, Number, String, JSON, Object, Array, Set };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL("../public/hoai.js", import.meta.url), "utf8") +
  "\nglobalThis.H = { HOAI_TAFEL_TGA, HOAI_LPH, hoaiGrundhonorar, hoaiRechnen, hoaiLphText, hoaiPositionen };", ctx);
const H = ctx.H;

test("Tafel: Stützstellen genau wie im Verordnungstext, Zonen schließen lückenlos an", () => {
  assert.equal(H.HOAI_TAFEL_TGA.length, 20);
  assert.equal(H.hoaiGrundhonorar(5000, 1, 0), 2132);
  assert.equal(H.hoaiGrundhonorar(5000, 3, 100), 3405);
  assert.equal(H.hoaiGrundhonorar(100000, 2, 0), 27150);
  assert.equal(H.hoaiGrundhonorar(100000, 2, 100), 31872);
  assert.equal(H.hoaiGrundhonorar(4000000, 3, 100), 658331);
  assert.equal(H.hoaiGrundhonorar(250000, 2, 50), (55726 + 65418) / 2);
  for (const r of H.HOAI_TAFEL_TGA) assert.ok(r[1] < r[2] && r[2] < r[3] && r[3] < r[4]);
  assert.equal(H.HOAI_LPH.reduce((s, l) => s + l[2], 0), 100);
});

test("Interpolation linear zwischen den Stützstellen (§ 13)", () => {
  // 120.000 € liegt zwischen 100.000 (27.150) und 150.000 (37.311), Zone II Basissatz
  assert.equal(H.hoaiGrundhonorar(120000, 2, 0), Math.round((27150 + (37311 - 27150) * 0.4) * 100) / 100);
  assert.equal(H.hoaiGrundhonorar(4999, 1), null);
  assert.equal(H.hoaiGrundhonorar(4000001, 1), null);
});

test("Berechnung: mehrere Anlagengruppen, LPH-Auswahl, LPH 5 gekürzt, Zuschläge", () => {
  const e = { gruppen: [{ nr: 1, kosten: 50000, zone: 2 }, { nr: 2, kosten: 120000, zone: 2 }], satz: 0, lph: [1, 2, 3, 4, 5], lph5_ohne_schlitz: true, umbau: 20, nebenkosten: 5 };
  const r = H.hoaiRechnen(e);
  assert.equal(r.fehler.length, 0);
  assert.equal(r.prozent, 2 + 9 + 17 + 2 + 18);
  assert.equal(r.gruppen[0].grund, 15729);
  assert.equal(r.gruppen[0].honorar, Math.round(15729 * 48) / 100);
  const summe = r.gruppen[0].honorar + r.gruppen[1].honorar;
  assert.equal(r.honorar, Math.round(summe * 100) / 100);
  assert.equal(r.umbau, Math.round(r.honorar * 20) / 100);
  assert.equal(r.neben, Math.round((r.honorar + r.umbau) * 5) / 100);
  assert.equal(r.gesamt, Math.round((r.honorar + r.umbau + r.neben) * 100) / 100);
  assert.equal(H.hoaiLphText([1, 2, 3, 5, 8, 9]), "1–3, 5 und 8–9");
  const pos = H.hoaiPositionen(e, r);
  assert.equal(pos.length, 4);
  assert.match(pos[1].text, /Anlagengruppe 2: Wärmeversorgungsanlagen/);
  assert.match(pos[1].text, /Leistungsphasen 1–5/);
  assert.equal(Math.round(pos.reduce((s, p) => s + p.preis, 0) * 100) / 100, r.gesamt);
});

test("Leer- und Fehlerzustände", () => {
  assert.ok(H.hoaiRechnen({ gruppen: [], lph: [1] }).fehler.some((t) => /mindestens eine Anlagengruppe/.test(t)));
  assert.ok(H.hoaiRechnen({ gruppen: [{ nr: 2, kosten: 50000, zone: 1 }], lph: [] }).fehler.some((t) => /Leistungsphase/.test(t)));
  const r = H.hoaiRechnen({ gruppen: [{ nr: 2, kosten: 3000, zone: 1 }], lph: [1, 2] });
  assert.ok(r.fehler.some((t) => /außerhalb der Honorartafel/.test(t)));
  assert.equal(r.gesamt, 0);
});
