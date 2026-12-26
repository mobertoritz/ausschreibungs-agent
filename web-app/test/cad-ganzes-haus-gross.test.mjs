// „Ganzes Haus“ im Mehrfamilienhaus ab leerem Gebäude: vor und nach dem Berechnen stößt nichts zusammen, auch nicht im Schacht und am Heizgerät
import test from "node:test";
import assert from "node:assert/strict";
import { SCHRITTE, schritt, uebernehmen } from "../public/cad/ganzes-haus.js";
import { inPlaetze } from "../public/cad/ganzes-haus-hilfe.js";
import { daemmungVon } from "../public/cad/daemmung.js";
import { bauAus, radius } from "../public/cad/hoehen.js";
import { abstand, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { straengeSetzen } from "../public/cad/platzieren.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { standardRegeln } from "../public/cad/routing.js";
import { mehrfamilienhaus } from "./hilfe/grundrisse.mjs";
import { einrichtungFrei, nichtsOffen, speicherUndDehnung } from "./hilfe/haus-pruefen.mjs";
import { wieEinMonteur } from "./hilfe/verlege-maengel.mjs";
import * as hf from "../src/heizlast/heizflaechen.js";

const regeln = standardRegeln(), platz = (a, b, dn) => [a, b].reduce((s, m) => s + radius(m, dn, daemmungVon(regeln, m, dn, "schacht")), 0);
const fehler = (p) => pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => `${m.geschoss}: ${m.text}`);

test("Stränge in einem automatischen Schacht werden mit Platz für ihre Dämmung aufgereiht", () => {
  const p = neuesProjekt("Test"), gid = p.geschosse[0].id;
  p.elemente.push(neuesElement("bereich", { geschoss: gid, art: "schacht", umriss: [[0, 0], [1, 0], [1, 0.3], [0, 0.3]], haus: { s: "technik", spur: "" } }));
  for (const [i, m] of ["sw", "twk", "tww", "hvl", "hrl"].entries()) p.elemente.push(neuesElement("strang", { geschoss: gid, medium: m, strang: m, p: [0.3 + i * 0.01, 0.15] }));
  assert.equal(inPlaetze(p, new Set()), true);
  const l = ["sw", "twk", "tww", "hvl", "hrl"].map((m) => p.elemente.find((e) => e.strang === m).p);
  for (let i = 1; i < l.length; i++) assert.ok(abstand(l[i - 1], l[i]) > 0.09, `${i}: ${abstand(l[i - 1], l[i])}`);
});

test("Vor- und Rücklauf stehen auch im selbst gezeichneten Schacht weit genug auseinander", () => {
  const p = mehrfamilienhaus(true); p.elemente = p.elemente.filter((e) => e.typ !== "strang");
  const neu = straengeSetzen(p, { geschoss: "eg" }).neu, von = (m) => neu.filter((e) => e.medium === m && e.geschoss === "eg");
  assert.ok(von("hvl").length); for (const v of von("hvl")) assert.ok(Math.min(...von("hrl").map((r) => abstand(r.p, v.p))) >= platz("hvl", "hrl", 25) + bauAus().luft - 1e-6);
});

const p = mehrfamilienhaus(true); // einmal rechnen, die Prüfungen danach teilen es sich
test("Mehrfamilienhaus von leer bis berechnet: nach jedem Schritt kein Zusammenstoß", async () => {
  p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung", "bereich"].includes(e.typ));
  for (const { id } of SCHRITTE) { uebernehmen(p, (await schritt(p, id, {}, { hf, frist: 900 })).aenderung); assert.deepEqual(fehler(p), [], id); }
  const dick = p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === "kg" && e.medium === "hvl").flatMap((e) => (e.abschnitte || []).map((a) => a.dn));
  assert.ok(Math.max(...dick) >= 40, "die Rohre am Heizgerät sind wirklich dicker geworden");
  wieEinMonteur(p, { treppen: { kg: 0, sonst: 2 }, kreuzungen: 18, abwasser: { kg: 9, sonst: 13 }, paar: { kg: 0.86, sonst: 0.9 }, zirkulation: { kg: 0.94, sonst: 0 }, kaltEng: { kg: 1.2, sonst: 5 } });
});
test("Mehrfamilienhaus: nichts offen, kein Gegenstand zu nah an der Wand", () => { nichtsOffen(p); einrichtungFrei(p); });
test("Mehrfamilienhaus: Speicher und Gefäß für vier Wohnungen gerechnet, Wärmedehnung geprüft", () => speicherUndDehnung(p, 4));
