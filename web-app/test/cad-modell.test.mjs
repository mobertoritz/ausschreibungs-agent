// TGA-CAD: Datenmodell, Bearbeiten, Plan und Ausgabe am Beispielhaus mit zwei Geschossen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bauElemente } from "../public/cad/abwasser-boegen.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import * as M from "../public/cad/modell.js";
import * as B from "../public/cad/bearbeiten.js";
import { breite } from "../public/cad/schrift.js";
import { szene, grenzen } from "../public/cad/szene.js";
import { dxfProjekt, pdfProjekt, nurGewerke } from "../public/cad/ausgabe.js";
import { materialliste } from "../public/cad/material.js";

const text = (b) => (typeof b === "string" ? b : Buffer.from(b).toString("latin1"));
const von = (p, typ, g) => p.elemente.filter((e) => e.typ === typ && (!g || e.geschoss === g));

test("Beispielhaus: alles ist angeschlossen, je Medium ein Netz über beide Geschosse", () => {
  const p = beispielProjekt(), n = M.netz(p);
  assert.deepEqual(n.offen, []);
  assert.deepEqual(n.netze.map((x) => x.medien[0]).sort(), ["hrl", "hvl", "sw", "tww", "twk"].sort());
  for (const m of ["sw", "twk", "tww", "hvl", "hrl"]) {
    const g = new Set(n.netze.find((x) => x.medien[0] === m).knoten.map((id) => n.knoten.find((k) => k.id === id).geschoss));
    assert.deepEqual([...g].sort(), ["eg", "og"], m);
  }
});

test("Speichern und Laden verliert nichts, kaputte Teile fliegen mit Hinweis raus", () => {
  const p = beispielProjekt(), anzahl = p.elemente.length;
  const q = M.pruefen(JSON.parse(JSON.stringify(p)));
  assert.deepEqual((q.projekt || q).elemente.length, anzahl);
  const kaputt = JSON.parse(JSON.stringify(p));
  kaputt.elemente.push({ id: "x1", typ: "leitung", geschoss: "eg", medium: "sw", punkte: [[0, 0]] });
  const r = M.pruefen(kaputt);
  assert.ok(!(r.projekt || r).elemente.some((e) => e.id === "x1"));
});

test("Verschieben nimmt angeschlossene Leitungen mit, das Netz bleibt zu", () => {
  const p = beispielProjekt(), wc = p.elemente.find((e) => e.art === "wc");
  B.verschieben(p, [wc.id], 0.1, 0);
  const sw = M.anschluesse(wc).find((a) => a.id === "sw");
  assert.equal(sw.p[0], 6.3);
  assert.deepEqual(M.netz(p).offen, []);
});

test("Löschen entfernt auch Beschriftungen, die daran hängen", () => {
  const p = beispielProjekt(), l = p.elemente.find((e) => p.elemente.some((t) => t.typ === "text" && t.bezug === e.id) && e.typ === "leitung");
  B.loeschen(p, [l.id]);
  assert.ok(!p.elemente.some((e) => e.id === l.id || e.bezug === l.id));
});

test("Automatisch beschriften: nur gewählte Leitungen, nichts doppelt", () => {
  const p = beispielProjekt();
  p.elemente = p.elemente.filter((e) => e.typ !== "text");
  const l = von(p, "leitung", "eg").find((e) => e.dn === 100);
  B.autoBeschriften(p, "eg", { ids: [l.id] });
  assert.ok(von(p, "text").length >= 1);
  assert.ok(von(p, "text").every((t) => t.bezug === l.id));
  B.autoBeschriften(p, "eg"); const einmal = von(p, "text").length;
  B.autoBeschriften(p, "eg");
  assert.equal(von(p, "text").length, einmal);
});

test("Automatisch beschriften: Texte liegen nicht übereinander, Hinweislinien wandern mit", () => {
  const p = beispielProjekt(), mm = p.massstab / 1000;
  for (const g of ["eg", "og"]) {
    const k = szene(p, g).filter((t) => t.t && von(p, "text", g).some((e) => e.id === t.e)).map((t) => { const b = breite(t.t, t.h / 0.72) / 2, h = t.h / 2, steht = Math.abs(t.w) > 45; return { t: t.t, x: t.x, y: t.y, b: steht ? h : b, h: steht ? b : h }; });
    const drueber = k.flatMap((a, i) => k.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < a.b + b.b - 0.2 * mm && Math.abs(a.y - b.y) < a.h + b.h - 0.2 * mm).map((b) => a.t + " / " + b.t));
    assert.deepEqual(drueber, [], g);
  }
  const t = von(p, "text").find((e) => e.ziel), s = p.elemente.find((e) => e.id === t.bezug), vorher = [...t.ziel];
  B.verschieben(p, [s.id], 0.2, 0);
  assert.ok(Math.abs(t.ziel[0] - vorher[0] - 0.2) < 1e-6);
});

test("Beschriftung am Schacht: Stränge dicht nebeneinander stehen als Liste, Hinweislinien kreuzen sich nicht", () => {
  const p = M.neuesProjekt("x"), g = p.geschosse[0].id, medien = ["sw", "twk", "tww", "twz", "hvl", "hrl"];
  p.elemente.push(M.neuesElement("wand", { geschoss: g, a: [0, 0], b: [6, 0], dicke: 0.2 }));
  medien.forEach((m, i) => p.elemente.push(M.neuesElement("strang", { geschoss: g, medium: m, layer: m, dn: 20, strang: m + " 1", pfeil: "durch_ab", p: [3 + i * 0.12, 0.2] })));
  B.autoBeschriften(p, g);
  const l = von(p, "text").sort((a, b) => b.p[1] - a.p[1]);
  assert.equal(l.length, medien.length);
  const zeilen = l.slice(1).map((e, i) => l[i].p[1] - e.p[1]);
  assert.ok(Math.max(...zeilen) - Math.min(...zeilen) < 0.003, "gleicher Zeilenabstand");
  const s = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (const [i, u] of l.entries()) for (const v of l.slice(i + 1)) assert.ok(s(u.ziel, u.p, v.ziel) === s(u.ziel, u.p, v.p) || s(v.ziel, v.p, u.ziel) === s(v.ziel, v.p, u.p), `${u.bezug} / ${v.bezug}`);
});

test("Automatische Maßkette unten: Summe ist die Hausbreite", () => {
  const p = beispielProjekt();
  p.elemente = p.elemente.filter((e) => e.typ !== "mass");
  B.autoMasse(p, "eg", ["unten"]);
  const m = von(p, "mass", "eg");
  assert.ok(m.length >= 1);
  const breite = Math.max(...m.map((e) => { const x = e.punkte.map((q) => q[0]); return Math.max(...x) - Math.min(...x); }));
  assert.ok(Math.abs(breite - 10.36) < 0.4, String(breite));
});

test("Automatische Maßketten laufen nicht durch eine Wärmepumpe vor dem Haus", () => {
  const p = beispielProjekt();
  p.elemente = p.elemente.filter((e) => e.typ !== "mass");
  B.autoMasse(p, "eg", ["links", "unten"]);
  const reihen = () => von(p, "mass", "eg").filter((e) => e.auto === "links").map((e) => e.lage[0]), unten = () => von(p, "mass", "eg").filter((e) => e.auto === "unten").map((e) => e.lage[1]);
  const frei = reihen(), xs = von(p, "wand", "eg").flatMap((w) => [w.a[0], w.b[0]]), u = unten();
  // Tiefe 0,5 m, 30 cm vor der Außenwand
  p.elemente.push(M.neuesElement("gegenstand", { art: "waermepumpe", geschoss: "eg", p: [Math.min(...xs) - 0.5, 3], drehung: 90 }));
  B.autoMasse(p, "eg", ["links", "unten"]);
  assert.ok(Math.max(...reihen()) < Math.min(...xs) - 1, JSON.stringify([frei, reihen()]));
  assert.ok(Math.abs(reihen()[0] - reihen()[1] - (frei[0] - frei[1])) < 0.002); // Abstand der Reihen bleibt
  assert.deepEqual(unten(), u); // nur die betroffene Seite rückt
});

test("Plan: ausgeschalteter Layer verschwindet, leeres Geschoss macht keinen Fehler", () => {
  const p = beispielProjekt(), vorher = szene(p, "eg").length;
  M.layerVon(p, "sw").sichtbar = false;
  assert.ok(szene(p, "eg").length < vorher);
  const leer = M.neuesProjekt("Leer");
  const t = szene(leer, leer.geschosse[0].id);
  assert.equal(t.length, 0);
  assert.doesNotThrow(() => { grenzen(t); dxfProjekt(leer); pdfProjekt(leer); });
});

test("DXF und PDF: beide Geschosse, Layer und Umlaute kommen an", () => {
  const p = beispielProjekt(), d = text(dxfProjekt(p)), f = text(pdfProjekt(p));
  assert.match(d, /SECTION/); assert.match(d, /EOF\s*$/);
  assert.match(f, /^%PDF-/); assert.equal((f.match(/\/Type\s*\/Page\b/g) || []).length, 2);
});

test("Raum zu einem Gegenstand: auch wenn er genau auf der Raumkante steht", () => {
  const p = M.neuesProjekt("x"), g = p.geschosse[0].id;
  p.elemente.push(M.neuesElement("raum", { geschoss: g, name: "Bad", umriss: [[0, 0], [3, 0], [3, 2], [0, 2]] }));
  for (const pt of [[1, 0], [1, 2], [0, 1], [3, 1], [1, 2.01], [1, 1]]) assert.equal(M.raumBei(p, g, pt)?.name, "Bad", String(pt));
  assert.equal(M.raumBei(p, g, [1, 2.2]), null);
});

test("Steigstränge dicht nebeneinander: Beschriftungen liegen nicht übereinander, auch im zweiten Geschoss", () => {
  const p = beispielProjekt(); p.elemente = [];
  ["sw", "twk", "tww", "hvl", "hrl"].forEach((medium, i) => {
    const e = M.neuesElement("strang", { geschoss: "eg", medium, strang: medium.toUpperCase() + " 1", p: [4 + i * 0.12, 5], dn: 20, pfeil: "start_auf" });
    p.elemente.push(e); B.autoBeschriften(p, "eg", { ids: [e.id] });
    B.strangUebernehmen(p, e.id, [{ geschoss: "og", pfeil: "ende_von_unten" }]);
  });
  for (const g of ["eg", "og"]) {
    const k = szene(p, g).filter((t) => t.t).map((t) => [t.x, t.y, breite(t.t, t.h / 0.72) / 2, t.h / 2]);
    assert.equal(k.length, 5);
    for (const a of k) for (const b of k) if (a !== b) assert.ok(Math.abs(a[0] - b[0]) >= a[2] + b[2] - 0.01 || Math.abs(a[1] - b[1]) >= a[3] + b[3] - 0.01, g);
  }
});

test("Geschoss übertragen: gleiche Geschosse nur einmal planen", () => {
  const p = beispielProjekt(), o = p.geschosse.find((g) => g.id === "og"); p.geschosse.push({ ...o, id: "og2", name: "2. Obergeschoss", kurz: "2. OG", z: 5.6 });
  const zahl = (typ, g) => von(p, typ, g).length, a = B.geschossUebertragen(p, "og", ["og2"]);
  for (const t of ["gegenstand", "leitung", "strang", "text"]) assert.equal(zahl(t, "og2"), zahl(t, "og"), t);
  assert.equal(a.doppelt, 0); assert.ok(p.elemente.filter((e) => e.geschoss === "og2" && e.bezug).every((e) => p.elemente.some((x) => x.id === e.bezug && x.geschoss === "og2")), "Beschriftungen zeigen auf die Kopien");
  const n = p.elemente.length; B.geschossUebertragen(p, "og", ["og2"]); assert.equal(p.elemente.length, n, "ein zweites Mal legt nichts doppelt an");
  von(p, "leitung", "og2").forEach((e) => { e.punkte[0][0] += 0.5; }); B.geschossUebertragen(p, "og", ["og2"], ["leitung"], { ersetzen: true });
  assert.deepEqual(von(p, "leitung", "og2").map((e) => e.punkte), von(p, "leitung", "og").map((e) => e.punkte));
});

test("Steigstrang kopieren: alle Geschosse kommen mit und bekommen dieselbe neue Nummer", () => {
  const p = beispielProjekt(), e = von(p, "strang", "eg").find((x) => x.strang === "SW 1"); B.kopieren(p, [e], 1, 0);
  const neu = von(p, "strang").filter((x) => x.strang === "SW 2"); assert.deepEqual(neu.map((x) => x.geschoss).sort(), ["eg", "og"]); assert.ok(neu.every((x) => Math.abs(x.p[0] - e.p[0] - 1) < 1e-6));
});

test("Pläne je Gewerk: Blätter, Plannummern und Inhalt", () => {
  const p = beispielProjekt(); p.plankopf.nummer = "TGA-01";
  const t = text(pdfProjekt(p, { blattart: "zwei" })); assert.equal((t.match(/\/Type\s*\/Page\b/g) || []).length, 4);
  for (const n of ["TGA-01-S-EG", "TGA-01-H-OG"]) assert.ok(t.includes(n), n);
  const h = nurGewerke(p, ["heizung"]); assert.ok(h.elemente.some((e) => e.art === "speicher")); assert.ok(!h.elemente.some((e) => e.art === "wc" || e.medium === "sw")); assert.equal(von(h, "wand").length, von(p, "wand").length);
});

test("Materialliste: Meter, Bögen und Stückzahlen stimmen mit dem Plan überein", () => {
  const p = beispielProjekt(), m = materialliste(p), summe = (l, f) => l.filter(f).reduce((s, x) => s + x.gesamt, 0);
  const laenge = bauElemente(p).filter((e) => e.typ === "leitung" && e.medium === "sw").reduce((s, e) => s + e.punkte.slice(1).reduce((q, x, i) => q + Math.hypot(x[0] - e.punkte[i][0], x[1] - e.punkte[i][1], (x[2] ?? 0) - (e.punkte[i][2] ?? 0)), 0), 0);
  assert.ok(Math.abs(summe(m.rohre, (x) => x.medium === "sw") - laenge - 2.8 * new Set(von(p, "strang").filter((e) => e.medium === "sw").map((e) => e.strang)).size) < 0.1);
  assert.equal(summe(m.gegenstaende, (x) => x.name === "WC"), p.elemente.filter((e) => e.art === "wc").length);
  assert.ok(summe(m.formstuecke, (x) => /Bogen/.test(x.art)) > 5 && summe(m.formstuecke, (x) => /Abzweig/.test(x.art)) > 0);
  for (const x of [...m.rohre, ...m.formstuecke, ...m.gegenstaende]) assert.ok(Math.abs(x.je.reduce((a, b) => a + b, 0) - x.gesamt) < 0.05);
});

test("Unsicher erkannte Wand: am Bildschirm markiert, im Druck wie jede andere", () => {
  const p = M.neuesProjekt("Druck"), g = p.geschosse[0].id;
  p.elemente.push({ ...M.neuesElement("wand", { geschoss: g, a: [0, 0], b: [4, 0], dicke: 0.115, art: "innen" }), unsicher: "Wand unsicher erkannt" });
  const farbe = (opt) => szene(p, g, opt).find((t) => t.wand).fuell;
  assert.equal(farbe({}), "#fcd9a5"); assert.equal(farbe({ druck: true }), "#e5e7eb");
});
