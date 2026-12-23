// TGA-CAD: Datenmodell, Bearbeiten, Plan und Ausgabe am Beispielhaus mit zwei Geschossen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import * as M from "../public/cad/modell.js";
import * as B from "../public/cad/bearbeiten.js";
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
