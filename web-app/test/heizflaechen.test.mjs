// Heizkörper-Check und hydraulischer Abgleich (src/heizlast/heizflaechen.js), PDF-Seiten und Excel
import { test } from "node:test";
import assert from "node:assert/strict";
import { BEISPIEL_ERFASSUNG, BEISPIEL_GEBAEUDE } from "../src/heizlast/beispiel.js";
import { entwurfAusErfassung } from "../src/heizlast/erfassen.js";
import { berechne } from "../src/heizlast/rechnen.js";
import {
  dtLn, leistungBei, plattenLeistung, normleistung, noetigerVorlauf, ruecklaufFuer, volumenstrom, kvWert,
  voreinstellung, tauschVorschlag, heizflaechenCheck, strangSchaetzen, DT_NORM,
} from "../src/heizlast/heizflaechen.js";
import { abgleichPdf } from "../src/heizlast/heizflaechen-pdf.js";
import { berichtPdf } from "../src/heizlast/bericht-pdf.js";
import { excelBlaetter, ventileBereinigen } from "../src/heizlast/api.js";

const nah = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt || ""} ${a} ≉ ${b}`);

function beispiel() {
  const g = structuredClone(BEISPIEL_GEBAEUDE);
  const raeume = entwurfAusErfassung(BEISPIEL_ERFASSUNG, g).raeume;
  const e = berechne({ gebaeude: g, raeume }, {});
  return { g, raeume, e };
}

test("Übertemperatur: 75/65/20 ergibt 49,83 K, Normleistung bleibt Normleistung", () => {
  nah(dtLn(75, 65, 20), DT_NORM, 0.01);
  nah(leistungBei(1000, 1.3, 75, 65, 20), 1000, 0.5);
  assert.equal(dtLn(40, 18, 20), null, "Rücklauf unter Raumtemperatur");
  // 55/45/20: Δθ = 29,7 K → (29,7/49,83)^1,3 ≈ 0,51 (bekannter Faustwert: ca. halbe Leistung)
  nah(leistungBei(1000, 1.3, 55, 45, 20) / 1000, 0.51, 0.01);
});

test("Plattenheizkörper: Länge linear, Höhe interpoliert, Typ 22 > Typ 11", () => {
  const a = plattenLeistung("22", 600, 1000), b = plattenLeistung("22", 600, 2000);
  nah(b, 2 * a, 0.01);
  assert.ok(plattenLeistung("22", 500, 1000) < a && plattenLeistung("22", 900, 1000) > a);
  nah(plattenLeistung("22", 650, 1000), (plattenLeistung("22", 600, 1000) + plattenLeistung("22", 700, 1000)) / 2, 0.01);
  assert.ok(plattenLeistung("11", 600, 1000) < a);
  assert.equal(plattenLeistung("99", 600, 1000), null);
});

test("Normleistung: Angabe geht vor, alte Angabe 90/70/20 wird umgerechnet, Glieder", () => {
  assert.equal(normleistung({ art: "platte", typ: "22", hoehe: 600, laenge: 1000, leistung: 1234 }).phi_n, 1234);
  const alt = normleistung({ art: "frei", leistung: 1000, bezug: "90/70/20" });
  assert.ok(alt.phi_n < 1000 && alt.phi_n > 650, "90/70 ist wärmer als 75/65 → Normleistung kleiner");
  nah(leistungBei(alt.phi_n, 1.3, 90, 70, 20), 1000, 0.5, "Rückrechnung");
  assert.equal(normleistung({ art: "glieder", glieder: 10, w_glied: 80 }).phi_n, 800);
  assert.equal(normleistung({ art: "glieder" }).phi_n, null);
});

test("Nötiger Vorlauf und Rücklauf sind Umkehrungen der Leistungsformel", () => {
  const vl = noetigerVorlauf(800, 1600, 1.3, 20, 10);
  nah(leistungBei(1600, 1.3, vl, vl - 10, 20), 800, 1);
  assert.ok(vl > 45 && vl < 65, "halbe Normleistung braucht etwa 55 °C");
  assert.equal(noetigerVorlauf(5000, 500, 1.3, 20, 10, 75), null, "unerreichbar");
  const rl = ruecklaufFuer(600, 1600, 1.3, 20, 55);
  nah(leistungBei(1600, 1.3, 55, rl, 20), 600, 1);
  assert.ok(rl > 20 && rl < 55);
  assert.equal(ruecklaufFuer(2000, 1000, 1.3, 20, 45), null, "zu klein, auch mit viel Wasser");
});

test("Volumenstrom, kv-Wert und Voreinstellung", () => {
  nah(volumenstrom(1163, 10), 100, 0.01);
  nah(kvWert(100, 100), 0.1 / Math.sqrt(0.1), 1e-6);
  const v = { name: "V", art: "stufen", stufen: [["1", 0.05], ["3", 0.2], ["2", 0.1], ["N", 0.6]] };
  assert.equal(voreinstellung(v, 0.08, 50).text, "2");
  assert.equal(voreinstellung(v, 0.05, 50).text, "1");
  const zuViel = voreinstellung(v, 0.9, 500);
  assert.equal(zuViel.text, "N"); assert.match(zuViel.hinweis, /reicht nicht/);
  assert.equal(voreinstellung({ name: "D", art: "dynamisch", raster: 10 }, null, 43).text, "50 l/h");
  assert.equal(voreinstellung(null, 0.1, 40).text, "");
});

test("Tauschvorschlag: erst stärkerer Typ in gleicher Größe, dann länger", () => {
  const k = { art: "platte", typ: "11", hoehe: 600, laenge: 1000 };
  const t1 = tauschVorschlag(plattenLeistung("21", 600, 1000) - 10, k);
  assert.equal(t1.typ, "21"); assert.equal(t1.laenge, 1000); assert.ok(!t1.laenger);
  const t2 = tauschVorschlag(plattenLeistung("33", 600, 1000) * 1.5, k);
  assert.ok(t2.laenger && t2.laenge >= 1500 && t2.phi_n >= plattenLeistung("33", 600, 1000) * 1.5);
  assert.equal(t2.hoehe, 600);
});

test("Gesamt-Check am Beispielhaus: Status, kritischer Raum, Abgleich, Pumpe", () => {
  const { e } = beispiel();
  const groß = (r) => ({ id: "k-" + r.id, raum: r.id, art: "platte", typ: "33", hoehe: 900, laenge: 2600 });
  const koerper = e.raeume.map(groß);
  koerper[1] = { id: "k-klein", raum: e.raeume[1].id, art: "platte", typ: "11", hoehe: 400, laenge: 500 };
  const fbhRaum = e.raeume[6]; // Bad
  koerper[6] = { id: "k-fbh", raum: fbhRaum.id, art: "fbh", flaeche: 6 };
  koerper.push({ id: "k-hk-bad", raum: fbhRaum.id, art: "frei", leistung: 800 });
  const ventile = [{ name: "Std", art: "stufen", stufen: [["1", 0.03], ["2", 0.06], ["3", 0.12], ["4", 0.25], ["N", 0.6]] }];
  const c = heizflaechenCheck({ auslegung: { vorlauf: 55, spreizung: 10, dp_ventil_mbar: 100, ventil: "Std", strang_m: 40 }, koerper }, e, { ventile });

  const klein = c.raeume[1];
  assert.equal(klein.status, "zu_klein");
  assert.equal(klein.koerper[0].tausch.typ != null, true);
  assert.ok(c.gebaeude.zu_klein >= 1);
  assert.equal(c.gebaeude.kritisch === klein.name || c.gebaeude.unerreichbar, true);
  // große Heizkörper reichen, der Rücklauf sinkt unter die Auslegung (weniger Wasser)
  const w = c.raeume[0];
  assert.equal(w.status, "ok");
  assert.ok(w.koerper[0].ruecklauf < 45, "überdimensioniert → kälterer Rücklauf");
  nah(w.koerper[0].lh, w.bedarf / (1.163 * (55 - w.koerper[0].ruecklauf)), 0.5);
  assert.ok(w.koerper[0].einstellung, "Stufe aus der Ventil-Tabelle");
  // Bad: FBH übernimmt bis 100 W/m², Heizkörper den Rest
  const bad = c.raeume[6];
  const fbh = bad.koerper.find((k) => k.art === "fbh");
  assert.ok(fbh.anteil <= 600 + 1e-6);
  const hk = bad.koerper.find((k) => k.art !== "fbh");
  nah(fbh.anteil + hk.anteil, bad.bedarf, 0.5);
  // Pumpe: Summe aller Volumenströme, Förderhöhe aus Rohr + Ventil
  const summe = c.raeume.flatMap((r) => r.koerper).reduce((s, k) => s + (k.lh || 0), 0);
  nah(c.gebaeude.volumenstrom, summe, 0.01);
  nah(c.gebaeude.dp_gesamt_mbar, 100 * 40 * 1.3 / 100 + 100, 0.01);
  assert.equal(c.gebaeude.strang_geschaetzt, false);
});

test("Räume ohne Heizfläche und fehlende Leistung werden gemeldet", () => {
  const { e } = beispiel();
  const c = heizflaechenCheck({ koerper: [{ id: "a", raum: e.raeume[0].id, art: "platte", typ: "22", hoehe: 600 }] }, e);
  assert.ok(c.hinweise.some((h) => /Leistung fehlt/.test(h.text)));
  assert.equal(c.gebaeude.ohne, e.raeume.length - 1);
  assert.ok(!c.hinweise.some((h) => /geschätzt/.test(h.text)), "ohne rechenbare Heizkörper keine Pumpenschätzung");
  const c2 = heizflaechenCheck({ koerper: [{ id: "a", raum: e.raeume[0].id, art: "frei", leistung: 3000 }] }, e);
  assert.ok(c2.hinweise.some((h) => /geschätzt/.test(h.text)));
  assert.ok(strangSchaetzen(140, 2) > 20 && strangSchaetzen(140, 2) < 80);
});

test("PDF: Monteur-Blatt und Bericht mit H 1/H 2, Excel mit zwei Blättern mehr", () => {
  const { g, raeume, e } = beispiel();
  const koerper = e.raeume.map((r) => ({ id: "k" + r.id, raum: r.id, art: "platte", typ: "22", hoehe: 600, laenge: 1200, ventil: "" }));
  const c = heizflaechenCheck({ koerper }, e);
  const p = { id: "t", name: "EFH Probe", kunde: "Test", adresse: "Teststr. 1", daten: { gebaeude: g, raeume, heizflaechen: { koerper } }, dateien: [] };
  const pdf = abgleichPdf(p, c, { firma: { name: "Mo" } });
  const text = new TextDecoder("latin1").decode(pdf);
  assert.match(text, /^%PDF/);
  assert.ok(text.includes("HEIZK") && text.includes("ABGLEICH"));
  assert.ok(!/\(\?/.test(text) && !text.includes("??"), "keine unbekannten Zeichen");
  const ohne = berichtPdf(p, e, {}), mit = berichtPdf(p, e, { heizflaechen: c });
  assert.ok(mit.length > ohne.length + 1000);
  assert.ok(new TextDecoder("latin1").decode(mit).includes("HYDRAULISCHER ABGLEICH"));
  const bl = excelBlaetter(p, e, c);
  assert.deepEqual(bl.map((b) => b.name).slice(-2), ["Heizkörper", "Abgleich"]);
  assert.equal(excelBlaetter(p, e).length, 4);
});

test("Ventile aus der App werden bereinigt", () => {
  const v = ventileBereinigen([{ name: " A ", stufen: [["1", "0,05"], ["", 1], ["2", "x"]] }, { name: "" }, { name: "D", art: "dynamisch", raster: "5" }]);
  assert.equal(v.length, 2);
  assert.deepEqual(v[0].stufen, [["1", 0.05]]);
  assert.equal(v[1].art, "dynamisch"); assert.equal(v[1].raster, 5);
});
