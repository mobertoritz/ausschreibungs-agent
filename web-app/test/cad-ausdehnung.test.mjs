// TGA-CAD: Ausdehnungsgefäße und Rohrschellen, gegen fertige Werte der Fachseite nachgerechnet
import test from "node:test";
import assert from "node:assert/strict";
import { ausdehnungProzent, gefaessHeizung, gefaessTrinkwasser } from "../public/cad/rechnen/ausdehnung.js";
import { werteMischen, werteFehler, WERTE_STANDARD } from "../public/cad/rechnen/werte.js";
import { berechne, eintragen } from "../public/cad/rechnen/netz-cad.js";
import { neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { schellenAbstand, schellenZahl } from "../public/cad/schellen.js";
import { materialliste } from "../public/cad/material.js";
import { leistungen, setze } from "../public/cad/mengen.js";
import * as hf from "../src/heizlast/heizflaechen.js";
import { musterhaus } from "./hilfe/cad-musterhaus.mjs";

const el = (p, id) => p.elemente.find((e) => e.id === id), nah = (a, b, t, was) => assert.ok(Math.abs(a - b) <= t, `${was || ""} ${a} statt ${b}`);
const ding = (p, id, geschoss, art, f = {}) => { const e = neuesElement("gegenstand", { id, geschoss, art, p: [1, 1], ...f }); p.elemente.push(e); return e; };
const texte = (g) => g.meldungen.map((m) => m.text).join("|");

test("Heizung: fertige Werte der Fachseite (110 °C) kommen heraus", () => {
  const werte = werteMischen({ ausdehnung: { prozent: { 110: 5.03 } } }); // 5,03 % aus dem ersten Wert zurückgerechnet, die übrigen 14 sind die Probe
  for (const [inhalt, ...soll] of [[100, 18.7, 28.1, 24.1], [300, 42.2, 63.3, 54.3], [500, 65.7, 98.5, 84.5]])
    [[3, 1], [3, 1.5], [2.5, 1]].forEach(([ventil, vordruck], i) => nah(gefaessHeizung({ inhalt, hoehe: 5, temp: 110, ventil, vordruck }, { werte }).noetig, soll[i], 0.06, `${inhalt} l`));
});
test("Heizung von Hand gerechnet: 200 l, 70 °C, 6 m hoch; kleines Gefäß; hohes Haus", () => {
  // Ve = 200 · 2,24 % = 4,48 l; Vorlage 3 l; p0 = 1,0 bar; pe = 2,5 bar; Faktor 1,5 / 3,5 → 7,48 / 0,4286 = 17,45 l → 18 l
  const r = gefaessHeizung({ inhalt: 200, hoehe: 6, temp: 70 }); nah(r.noetig, 17.45, 0.01); assert.equal(r.liter, 18); assert.equal(r.vordruck, 1); nah(r.fuelldruck, 1.3, 1e-9);
  // 80 l: Ve 1,79 l, Vorlage 20 % des Gefäßes → 1,79 / (0,4286 − 0,2) = 7,84 l → 8 l
  const k = gefaessHeizung({ inhalt: 80, hoehe: 5, temp: 70 }); nah(k.noetig, 7.84, 0.01); assert.equal(k.liter, 8);
  nah(gefaessHeizung({ inhalt: 200, hoehe: 12, temp: 70 }).vordruck, 1.5, 1e-9);
  assert.match(texte(gefaessHeizung({ inhalt: 200, hoehe: 22, temp: 70 })), /Sicherheitsventil mit 3,0 bar passt nicht/);
  assert.match(texte(gefaessHeizung({ inhalt: 90000, hoehe: 5, temp: 70 })), /auf mehrere Gefäße/);
  const z = gefaessHeizung({ inhalt: 200, hoehe: 6, temp: 70, gewaehlt: 12 }); assert.equal(z.liter, 12); assert.equal(z.reicht, false); assert.match(texte(z), /zu klein/);
  assert.equal(ausdehnungProzent(120), null); nah(ausdehnungProzent(55), 1.405, 1e-9);
});
test("Trinkwasser: Tabelle der Fachseite je 100 l Speicher, auch „nicht möglich“", () => {
  const soll = { 3: [5.8, 3.9, 3.3], 3.5: [8, 4.6, 3.6], 4: [12.9, 5.5, 4], 4.5: [0, 6.8, 4.6], 5: [0, 9.4, 5.3], 5.5: [0, 0, 6.4], 6: [0, 0, 7.9] };
  for (const [d, l] of Object.entries(soll)) [6, 8, 10].forEach((ventil, i) => { const r = gefaessTrinkwasser({ speicher: 100, ruhedruck: Number(d), ventil }); if (l[i]) nah(r.noetig, l[i], 0.12, `${d}/${ventil}`); else assert.match(texte(r), /Druckminderer auf höchstens/); });
  assert.equal(gefaessTrinkwasser({ speicher: 300, ruhedruck: 4, ventil: 10 }).liter, 18); assert.equal(gefaessTrinkwasser({ speicher: 200, ruhedruck: 4, ventil: 10 }).liter, 12);
});
test("Musterhaus: Größe aus der Zeichnung, eintragen, von Hand, speichern", () => {
  let p = musterhaus(); const we = el(p, "we"); let g = berechne(p, { hf }).heizung.gefaess;
  assert.ok(g.liter > 0); assert.match(texte(g), /noch keins gesetzt/); assert.match(texte(g), /Wasserinhalt nicht eingetragen/);
  const vorher = g.inhalt; we.werte = { ...we.werte, inhalt: 40 }; g = berechne(p, { hf }).heizung.gefaess; nah(g.inhalt - vorher, 40, 1e-6);
  nah(g.inhalt, g.posten.reduce((s, x) => s + x[1], 0), 1e-9); assert.deepEqual(g.posten.map((x) => x[0].split(" (")[0]).slice(0, 3), ["Rohre", "Heizkörper", "Fußbodenheizung"]);
  ding(p, "ag", "eg", "hz_mag"); let r = berechne(p, { hf }); assert.ok(eintragen(p, r, ["heizung"]) > 0); assert.equal(el(p, "ag").berechnet.liter, r.heizung.gefaess.liter);
  p = pruefen(JSON.parse(JSON.stringify(p))).projekt; assert.ok(leistungen(p).titel.flatMap((t) => t.positionen).some((x) => x.kurz === `Ausdehnungsgefäß, ${r.heizung.gefaess.liter} l`));
  el(p, "ag").werte = { liter: 80 }; r = berechne(p, { hf }); assert.equal(r.heizung.gefaess.liter, 80); assert.equal(r.heizung.gefaess.hand, true);
  p.einstellungen.berechnung = { ...p.einstellungen.berechnung, gefaess_ventil: 2.5, gefaess_temp: 90 }; assert.ok(berechne(p, { hf }).heizung.gefaess.noetig > r.heizung.gefaess.noetig);
  ding(p, "ps", "eg", "pufferspeicher", { p: [4, 7] }); r = berechne(p, { hf }); assert.equal(r.heizung.gefaess.liter, null); assert.match(texte(r.heizung.gefaess), /Pufferspeicher: Bitte unten den Inhalt/);
  eintragen(p, r, ["heizung"]); assert.equal(el(p, "ag").berechnet, undefined, "veraltete Größe verschwindet");
});
test("Musterhaus Trinkwasser: ohne Speicherinhalt Meldung, sonst Größe; leeres Projekt bleibt still", () => {
  const p = musterhaus(); assert.match(texte(berechne(p, { hf }).trinkwasser.gefaess), /Warmwasserspeicher: Bitte unten den Inhalt/);
  el(p, "sb").werte = { ...el(p, "sb").werte, inhalt: 300 }; ding(p, "ag", "eg", "tw_mag"); const r = berechne(p, { hf }); assert.equal(r.trinkwasser.gefaess.liter, 18); assert.match(texte(r.trinkwasser.gefaess), /Ruhedruck von 4,0 bar ist angenommen/);
  eintragen(p, r, ["trinkwasser"]); assert.equal(el(p, "ag").berechnet.liter, 18);
  ding(p, "ag2", "eg", "tw_mag"); assert.match(texte(berechne(p, { hf }).trinkwasser.gefaess), /Mehrere Ausdehnungsgefäße/);
  const l = berechne(neuesProjekt("leer"), { hf }); assert.equal(l.heizung.gefaess, null); assert.equal(l.trinkwasser.gefaess, null);
  assert.deepEqual(werteFehler({ ausdehnung: { heizung: { ventil: 2.5 } } }), []); assert.ok(werteFehler({ ausdehnung: { heizung: { ventil: "3" } } }).length); assert.ok(WERTE_STANDARD.ausdehnung);
});
test("Gefäß an der Leitung stört die Rohrberechnung nicht", () => {
  const p = musterhaus(), fehler = (r) => [...r.heizung.meldungen, ...r.trinkwasser.meldungen].filter((m) => m.stufe !== "info").map((m) => m.text), vorher = fehler(berechne(p, { hf }));
  const [a, b] = [el(p, "hrl_haupt").punkte, el(p, "twk_eg").punkte], mitte = (q, r) => [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2];
  const h = mitte(a[1], a[2]), k = mitte(b[1], b[2]);
  ding(p, "ag", "eg", "hz_mag", { p: [h[0], h[1] - 0.5] }); ding(p, "at", "eg", "tw_mag", { p: [k[0] + 0.5, k[1]] });
  p.elemente.push(neuesElement("leitung", { id: "l1", geschoss: "eg", medium: "hrl", dn: 15, punkte: [[h[0], h[1] - 0.5], h] }), neuesElement("leitung", { id: "l2", geschoss: "eg", medium: "twk", dn: 15, punkte: [[k[0] + 0.5, k[1]], k] }));
  const r = berechne(p, { hf }); assert.deepEqual(fehler(r), vorher);
  const [n, e] = r.heizung.netze[1], x = e[n.kanten.find((y) => y.el === "l1").id]; assert.equal(x.dn, 12); assert.match(x.rechenweg[0], /Ausdehnungsgefäß, Anlage bis 20 kW/);
});
test("Rohrschellen: Abstand je Rohrart, Stückzahl von Hand nachgezählt", () => {
  assert.equal(schellenAbstand("kupfer", 22), 2); assert.equal(schellenAbstand("verbund", 32), 1.5); assert.equal(schellenAbstand("ppr", 20, { warm: true }), 0.85); assert.equal(schellenAbstand("kg", 110), null);
  assert.equal(schellenAbstand("ht", 110), 1.1); assert.equal(schellenAbstand("ht", 110, { senkrecht: true }), 2); assert.equal(schellenAbstand("kupfer", 22, { eigen: { kupfer: 1.5 } }), 1.5);
  assert.equal(schellenZahl(4, "kupfer", 22, "twk"), 2); assert.equal(schellenZahl(4.1, "kupfer", 22, "twk"), 3); assert.equal(schellenZahl(0.3, "kupfer", 22, "twk"), 0); assert.equal(schellenZahl(2.75, "ht", 110, "sw", { strang: true }), 2);
  const p = neuesProjekt("Schellen"), L = (medium, dn, rohrart, punkte, f = {}) => p.elemente.push(neuesElement("leitung", { geschoss: "eg", medium, dn, dnFest: true, rohrart, punkte, ...f }));
  L("twk", 20, "kupfer", [[0, 0], [4, 0], [4, 3]]); // 4 m und 3 m bei 2 m Abstand: 2 + 2
  L("sw", 100, "ht", [[0, 5, 0.3], [2.2, 5, 0.3]]); L("sw", 100, "ht", [[0, 8, -0.8], [5, 8, -0.8]]); L("sw", 100, "kg", [[0, 9, 0.3], [5, 9, 0.3]]); // 2,2 m bei 1,1 m: 2; im Erdreich und KG: keine
  assert.deepEqual(materialliste(p).schellen.map((x) => [x.medium, x.da, x.gesamt]), [["sw", 110, 2], ["twk", 22, 4]]);
  const pos = () => leistungen(p).titel.flatMap((t) => t.positionen).filter((x) => /^Rohrschelle/.test(x.kurz)); assert.deepEqual(pos().map((x) => [x.kurz, x.menge, x.einheit]), [["Rohrschelle für Rohr 110 mm, HT-Rohr", 2, "St"], ["Rohrschelle für Rohr 22 mm, Kupferrohr", 4, "St"]]);
  assert.match(leistungen(p).hinweise.join(" "), /noch nicht mit Norm oder Hersteller/); setze(p, { schellen_abstand: { kupfer: 1 }, zuschlag: 10 }); assert.equal(pos()[1].menge, 7);
  setze(p, { schellen: false }); assert.equal(pos().length, 0); assert.match(leistungen(p).titel[0].positionen[0].lang, /Verbindungs- und Befestigungsmaterial/);
});
