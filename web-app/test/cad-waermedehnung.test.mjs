// TGA-CAD: Wärmedehnung warmer Rohre und Größe des Warmwasserspeichers, von Hand und gegen die Fachseite nachgerechnet
import test from "node:test";
import assert from "node:assert/strict";
import { dehnung, geradeStrecken, laengenaenderung } from "../public/cad/rechnen/waermedehnung.js";
import { speicherGroesse, tempFaktor, wohnungenAusZeichnung } from "../public/cad/rechnen/speicher.js";
import { WERTE_STANDARD, werteFehler, werteMischen } from "../public/cad/rechnen/werte.js";
import { berechne } from "../public/cad/rechnen/netz-cad.js";
import { neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { SCHRITTE, pruefliste, schritt, uebernehmen } from "../public/cad/ganzes-haus.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import * as hf from "../src/heizlast/heizflaechen.js";
import { musterhaus } from "./hilfe/cad-musterhaus.mjs";
import { GRUNDRISSE, mehrfamilienhaus } from "./hilfe/grundrisse.mjs";

const nah = (a, b, t, was) => assert.ok(Math.abs(a - b) <= t, `${was || ""} ${a} statt ${b}`), texte = (x) => x.meldungen.map((m) => m.text).join("|"), el = (p, id) => p.elemente.find((e) => e.id === id);

test("Längenänderung und Dehnungsbogen von Hand gerechnet", () => {
  nah(laengenaenderung(10, WERTE_STANDARD.rohre.kupfer.dehnung, 50), 8.5, 1e-9, "Beispiel der Fachseite: 10 m Kupfer, 50 Grad");
  // Schenkel nach der Fachseite: Kupfer 0,32 · √(2,8 cm · 0,85 cm) = 0,494 m
  const k = dehnung({ laenge: 10, rohr: "kupfer", da: 28, temp: 60 }); assert.equal(k.zuLang, true); assert.equal(k.boegen, 1); nah(k.schenkel, 0.494, 0.001);
  // Stahl 60,3 mm, 25 m, 10 → 70 °C: 25 · 0,012 · 60 = 18 mm, zwei Bögen zu 9 mm: 0,205 · √(6,03 · 0,9) = 0,478 m
  const s = dehnung({ laenge: 25, rohr: "stahl", da: 60.3, temp: 70 }); nah(s.mm, 18, 1e-9); assert.equal(s.boegen, 2); nah(s.schenkel, 0.478, 0.001);
  assert.equal(dehnung({ laenge: 9.9, rohr: "kupfer", da: 28, temp: 60 }).zuLang, false); assert.equal(dehnung({ laenge: 9.9, rohr: "kupfer", da: 28, temp: 60, grenze: 5 }).zuLang, true);
  nah(dehnung({ laenge: 10, rohr: "kupfer", da: 28, temp: 60, einbau: 20 }).mm, 6.8, 1e-9); assert.equal(dehnung({ laenge: 50, rohr: "kupfer", da: 28, temp: 5 }).zuLang, false);
  assert.equal(dehnung({ laenge: 50, rohr: "ht", da: 50, temp: 60 }), null); assert.deepEqual(werteFehler({ dehnung: { grenze: 8 }, rohre: { kupfer: { bogen: 40 } }, speicher: { temp: 55 } }), []);
});

test("gerade Strecke: über Leitungen hinweg, kleiner Versatz zählt nicht als Ausgleich, Dehnungsbogen schon", () => {
  const t = (...q) => q.slice(1).map((b, i) => ({ a: [...q[i], 1], b: [...b, 1] })), l = (x, noetig = 0) => geradeStrecken(x, () => noetig).map((s) => Math.round(s.laenge * 100) / 100);
  assert.deepEqual(l([...t([0, 0], [5, 0]), ...t([12, 0], [5, 0])]), [12]); assert.deepEqual(l(t([0, 0], [6, 0], [6, 6])), [6, 6]);
  const versatz = t([0, 0], [6, 0], [6, 0.2], [12, 0.2]); assert.equal(l(versatz, 0.5)[0], 12); assert.equal(l(versatz, 0.1)[0], 6);
  const bogen = t([0, 0], [6, 0], [6, 0.8], [6.4, 0.8], [6.4, 0], [12, 0]); assert.equal(l(bogen, 0.5)[0], 6); assert.ok(l(bogen, 1)[0] > 11.9, "zu kurze Schenkel");
  assert.deepEqual(l([...t([0, 0], [4, 0], [4, 5]), ...t([4, 0], [4, -1])]), [6, 4], "Abzweig");
});

test("Zeichnung: lange Warmwasserleitung und hoher Strang werden gemeldet, der gezeichnete Bogen löst es", () => {
  const p = neuesProjekt("Dehnung"), gid = p.geschosse[0].id, dazu = (typ, id, f) => { const e = neuesElement(typ, { id, geschoss: gid, ...f }); p.elemente.push(e); return e; };
  dazu("leitung", "a", { medium: "tww", punkte: [[0, 0], [8, 0]], z: 2.4, dn: 25, rohrart: "kupfer" }); dazu("leitung", "b", { medium: "tww", punkte: [[8, 0], [14, 0]], z: 2.4, dn: 25, rohrart: "kupfer" }); dazu("leitung", "k", { medium: "twk", punkte: [[0, 1], [30, 1]], z: 2.4 });
  let d = berechne(p).trinkwasser.dehnung; nah(d.zeilen[0].laenge, 14, 0.01); nah(d.zeilen[0].mm, 11.9, 0.01); assert.equal(d.meldungen.length, 1, "kalte Leitung zählt nicht"); assert.match(texte(d), /Warmwasser: 14,0 m gerade ohne Ausgleich.*Kupferrohr.*12 mm länger.*einen Dehnungsbogen mit 0,60 m langen Schenkeln/);
  assert.ok(berechne(p).trinkwasser.meldungen.some((m) => /ohne Ausgleich/.test(m.text) && m.el === "a"));
  p.einstellungen.berechnung = { tw_temp: 70, dehn_einbau: 20, dehn_grenze: 15 }; d = berechne(pruefen(JSON.parse(JSON.stringify(p))).projekt).trinkwasser.dehnung; nah(d.zeilen[0].mm, 11.9, 0.01); assert.equal(d.meldungen.length, 0); p.einstellungen.berechnung = {};
  el(p, "a").punkte = [[0, 0], [7, 0], [7, 0.7], [7.4, 0.7], [7.4, 0], [8, 0]]; assert.equal(berechne(p).trinkwasser.dehnung.meldungen.length, 0); el(p, "a").punkte[2][1] = el(p, "a").punkte[3][1] = 0.2; assert.equal(berechne(p).trinkwasser.dehnung.meldungen.length, 1);
  // Strang durch fünf Geschosse, vier Abschnitte zu 3 m
  const q = neuesProjekt("Strang"); q.geschosse = [0, 1, 2, 3, 4].map((i) => ({ id: "g" + i, name: `Geschoss ${i}`, kurz: "G" + i, z: 3 * i, hoehe: 3 })); q.einstellungen.berechnung = { rohr_hz: "kupfer" };
  for (let i = 0; i < 5; i++) q.elemente.push(neuesElement("strang", { id: "s" + i, geschoss: "g" + i, medium: "hvl", strang: "VL 1", p: [1, 1], pfeil: i === 0 ? "start_auf" : i === 4 ? "ende_von_unten" : "durch_auf" }));
  const h = berechne(q).heizung.dehnung; nah(h.zeilen[0].laenge, 12, 0.7); assert.match(texte(h), /Vorlauf, Strang VL 1: .* gerade ohne Ausgleich/);
});

test("Speicher: Bedarfskennzahl von Hand, Größe, Temperatur, Grenzen", () => {
  const w = (raeume, bad, mehr = {}) => ({ name: "Wohnung", raeume, bad, ...mehr });
  const n = speicherGroesse({ wohnungen: [w(4, "wanne")] }); nah(n.n, 1, 1e-9, "Normalwohnung"); assert.equal(n.liter, 160);
  // 2 × 4 Zimmer mit Wanne, 2 × 3 Zimmer mit Dusche: (2 · 3,5 · 5820 + 2 · 2,7 · 3660) / 20370 = 60504 / 20370 = 2,97 → 200 l (3,5)
  const h = [w(4, "wanne"), w(4, "wanne"), w(3, "dusche"), w(3, "dusche")], a = speicherGroesse({ wohnungen: h }); nah(a.n, 2.97, 0.005); assert.equal(a.liter, 200); nah(a.personen, 12.4, 1e-9);
  // Mit 50 °C bleiben 55 %: 2,97 / 0,55 = 5,4 → 300 l; zwei Speicher: je 2,7 → 200 l
  assert.equal(speicherGroesse({ wohnungen: h, temp: 50 }).liter, 300); assert.equal(speicherGroesse({ wohnungen: h, temp: 50, anzahl: 2 }).liter, 200); nah(tempFaktor(52.5, WERTE_STANDARD.speicher.temp_faktor), 0.65, 1e-9);
  // Nur kleine Wohnungen: 2,5 statt 2 Personen
  nah(speicherGroesse({ wohnungen: [w(1, "wanne"), w(2, "wanne")] }).personen, 5, 1e-9); nah(speicherGroesse({ wohnungen: [w(1, "wanne"), w(4, "wanne")] }).personen, 5.5, 1e-9);
  assert.match(texte(speicherGroesse({ wohnungen: [w(4, "")] })), /Keine Badewanne und keine Dusche/); assert.match(texte(speicherGroesse({ wohnungen: h, temp: 40 })), /mindestens 45 °C/); assert.match(texte(speicherGroesse({ wohnungen: [w(4, "wanne", { personen: 0 })] })), /Personen eintragen/);
  const g = Array(10).fill(w(4, "wanne")); assert.equal(speicherGroesse({ wohnungen: g }).liter, 500); assert.match(texte(speicherGroesse({ wohnungen: g })), /Großanlage/); assert.match(texte(speicherGroesse({ wohnungen: Array(60).fill(w(4, "wanne")) })), /mehrere Speicher/);
  assert.equal(speicherGroesse({ wohnungen: [w(4, "wanne")] }, { werte: werteMischen({ speicher: { reihe: [[120, 1.2, 15], [160, 2.2, 19]] } }) }).liter, 120);
});

test("Musterhaus: Wohnung erkennen, Angaben ändern, Vorschlag füttert das Ausdehnungsgefäß", () => {
  let p = musterhaus(); const T = () => berechne(p, { hf }).trinkwasser; let t = T();
  assert.deepEqual(wohnungenAusZeichnung(p).map((w) => [w.raeume, w.bad]), [[2, "dusche"]]); assert.equal(t.speicher.liter, 160); nah(t.speicher.n, 2.5 * 3660 / 20370, 1e-9); assert.match(texte(t.gefaess), /Vorschlag für die Speichergröße übernehmen/); assert.equal(t.gefaess.liter, null);
  p.einstellungen.berechnung = { ...p.einstellungen.berechnung, wohnungen: { r_ku: { personen: 14, bad: "wanne" } } }; p = pruefen(JSON.parse(JSON.stringify(p))).projekt; t = T(); nah(t.speicher.n, 4, 1e-9); assert.equal(t.speicher.liter, 300);
  el(p, "sb").werte = { ...el(p, "sb").werte, inhalt: t.speicher.liter }; t = T(); assert.equal(t.gefaess.liter, 18); assert.equal(t.gefaess.inhalt, 300);
  el(p, "sb").werte.inhalt = 120; assert.match(texte(T().speicher), /120 l ist kleiner als der Vorschlag/);
  p.einstellungen.berechnung.nutzung = "buero"; assert.match(texte(T().speicher), /nur für Wohnhäuser/); p.einstellungen.berechnung.nutzung = "wohnen"; p.elemente = p.elemente.filter((e) => e.typ !== "raum"); assert.match(texte(T().speicher), /fehlen die Räume/);
  p.elemente = p.elemente.filter((e) => e.art !== "speicher"); assert.equal(T().speicher, null);
});

for (const [name, bauen, zahl] of [["Beispielhaus", beispielProjekt, 1], ["Bungalow", GRUNDRISSE.bungalow, 1], ["Mehrfamilienhaus", () => mehrfamilienhaus(true), 4]]) test(`Ganzes Haus, ${name}: Speicher und Gefäß gerechnet, Wärmedehnung geprüft, keine Fehler`, async () => {
  const p = bauen(); p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung", "bereich"].includes(e.typ)); p.layouts = [];
  for (const { id } of SCHRITTE.slice(0, SCHRITTE.findIndex((s) => s.id === "berechnung") + 1)) uebernehmen(p, (await schritt(p, id, {}, { hf })).aenderung);
  const { trinkwasser: t, heizung: h } = berechne(p, { hf }); assert.equal(t.speicher.wohnungen.length, zahl); assert.ok(!t.speicher.wohnungen.some((w) => w.angenommen)); assert.ok(t.gefaess.liter > 0); assert.equal(p.elemente.find((e) => e.art === "speicher").werte.inhalt, t.speicher.liter);
  assert.ok(t.dehnung.zeilen.length && h.dehnung.zeilen.length); for (const x of [t, h]) { assert.deepEqual(x.meldungen.filter((m) => m.stufe === "fehler"), []); for (const z of x.dehnung.zeilen) assert.equal(z.zuLang > 0, z.laenge >= 10 - 1e-6, z.name); }
  const l = pruefliste(p); assert.ok(l.some((x) => x.stufe === "angenommen" && /Warmwasserspeicher mit \d+ l/.test(x.text))); assert.deepEqual(l.filter((x) => x.stufe === "fehlt").map((x) => x.text), []); assert.deepEqual(pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => m.text), []);
});
