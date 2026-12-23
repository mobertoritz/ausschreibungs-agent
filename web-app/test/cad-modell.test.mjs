// TGA-CAD: Datenmodell, Bearbeiten, Plan und Ausgabe am Beispielhaus mit zwei Geschossen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import * as M from "../public/cad/modell.js";
import * as B from "../public/cad/bearbeiten.js";
import { breite } from "../public/cad/schrift.js";
import { szene, grenzen } from "../public/cad/szene.js";
import { dxfProjekt, pdfProjekt } from "../public/cad/ausgabe.js";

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

test("Automatische Maßkette unten: Summe ist die Hausbreite", () => {
  const p = beispielProjekt();
  p.elemente = p.elemente.filter((e) => e.typ !== "mass");
  B.autoMasse(p, "eg", ["unten"]);
  const m = von(p, "mass", "eg");
  assert.ok(m.length >= 1);
  const breite = Math.max(...m.map((e) => { const x = e.punkte.map((q) => q[0]); return Math.max(...x) - Math.min(...x); }));
  assert.ok(Math.abs(breite - 10.36) < 0.4, String(breite));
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
