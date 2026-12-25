import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../public/cad/schema-tw-modell.js";
import { twZeichnen, twZielBei } from "../public/cad/schema-tw-bild.js";
import { bildSvg } from "../public/cad/schema-bild.js";
import { schemaDxf, schemaPdf } from "../public/cad/schema-ausgabe.js";
import { ERWEITERUNGEN } from "../public/cad/erweiterungen.js";
import { neuesProjekt } from "../public/cad/modell.js";
import { berechne } from "../public/cad/rechnen/netz-cad.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { beispielProjekt as engeWohnung } from "../public/cad/beispiel-routing.js";
import { anwenden3d, verlegen3d } from "../public/cad/routing-3d.js";
import { ueberdeckungen, doppelt } from "./hilfe/ueberdeckung.mjs";
import { musterhaus } from "./hilfe/cad-musterhaus.mjs";

const verlegt = (p) => anwenden3d(p, verlegen3d(p, { geschosse: p.geschosse.map((g) => g.id), ersetzen: true }));
const zeichne = (s, p) => twZeichnen(s, S.twRechnen(s, p), {});
const sauber = (s, p, was) => { const b = zeichne(s, p); assert.deepEqual(ueberdeckungen(b), [], was); assert.deepEqual(doppelt(b), [], was); return b; };
const finde = (s, art) => s.gegenstaende.find((g) => g.art === art);

test("Grundriss → Schema Trinkwasser: Gegenstände, Strang, Hausanschluss und Speicher kommen an", () => {
  const p = musterhaus(), { schema: s, hinweise } = S.twAusProjekt(p);
  assert.deepEqual(hinweise.filter((h) => h.stufe === "fehler"), []);
  assert.deepEqual(s.gegenstaende.map((g) => g.art).sort(), ["dusche", "hausanschluss", "speicher", "spuele", "waschtisch", "wc"]);
  assert.equal(s.straenge.length, 1); assert.deepEqual(Object.keys(s.straenge[0].namen), ["twk", "tww"]);
  assert.deepEqual(S.twPruefen(s), []); assert.ok(S.twLesen(JSON.parse(JSON.stringify(s))), "gespeichertes Schema lässt sich wieder lesen");
  assert.equal(s.stempel, S.twStempel(p)); p.elemente = p.elemente.filter((e) => e.art !== "dusche"); assert.notEqual(s.stempel, S.twStempel(p), "geänderter Grundriss fällt auf");
});

test("Nennweiten im Schema sind dieselben wie im Fenster „Berechnen“", () => {
  const p = musterhaus(), s = S.twAusProjekt(p).schema, r = S.twRechnen(s, p), je = new Map(); let n = 0;
  for (const [netz, e] of berechne(p).trinkwasser.netze) for (const k of netz.kanten) if (k.el && e[k.id]) je.set(k.el, (je.get(k.el) || new Set()).add(e[k.id].dn));
  for (const e of s.strecken) if (e.els.length === 1) { assert.ok(je.get(e.els[0]).has(r.strecken[e.id].dn), e.els[0]); n++; }
  assert.ok(n > 5, `${n} Leitungen verglichen`);
});

test("Beispielhaus automatisch verlegt: ohne Überdeckungen, Wandscheiben an den Entnahmestellen", () => {
  const p = verlegt(beispielProjekt()), s = S.twAusProjekt(p).schema, svg = (b) => bildSvg(b, p.layer);
  const mit = svg(sauber(s, p, "ohne Armaturen")); assert.match(mit, />Wandscheibe</); assert.match(mit, /noch nicht mit der Norm geprüft/);
  assert.ok(S.armaturenErgaenzen(s) > 5); assert.equal(S.armaturenErgaenzen(s), 0, "nichts doppelt"); sauber(s, p, "mit Armaturen");
  for (const g of s.gegenstaende) g.ohneScheiben = true; assert.doesNotMatch(svg(zeichne(s, p)), />Wandscheibe</);
});

test("Fehlen Hausanschluss und Speicher, steht das lesbar in der Zeichnung und in den Hinweisen", () => {
  assert.equal(S.twAusProjekt(neuesProjekt()).schema, null);
  const p = verlegt(engeWohnung()), { schema: s, hinweise } = S.twAusProjekt(p), b = sauber(s, p, "ohne Quelle"), t = b.teile.map((x) => x.text);
  assert.ok(t.includes("Hausanschluss fehlt") && t.includes("Speicher fehlt")); assert.ok(hinweise.some((h) => /Hausanschluss/.test(h.text)));
});

test("Frei zeichnen: Strang, Gegenstände, Zirkulation, Geschoss übertragen und löschen", () => {
  const p = neuesProjekt(); p.geschosse = ["kg", "eg", "og"].map((i, n) => ({ id: i, name: i.toUpperCase(), kurz: i.toUpperCase(), z: (n - 1) * 2.8, hoehe: 2.8 }));
  const s = S.twNeu(p, { speicher: true }), b = S.twStrangSetzen(s, 0);
  assert.throws(() => S.zirkulationSetzen(s, b.id, true), /kein anderes Geschoss/);
  for (const [i, art] of ["waschtisch", "dusche", "wc"].entries()) S.twSetzen(s, { strang: b.id, geschoss: "og", seite: i === 1 ? "l" : "r", i }, art);
  S.zirkulationSetzen(s, b.id, true); assert.equal(b.namen.twz, "TWZ 1"); sauber(s, p, "Zirkulation");
  assert.equal(S.twGeschossKopieren(s, b.id, "og", ["eg"]), 3); sauber(s, p, "übertragen");
  const r = S.twRechnen(s, p); assert.ok(Object.values(r.strecken).every((x) => x.dn >= 12)); assert.ok(r.pumpe);
  S.armaturenErgaenzen(s); sauber(s, p, "Armaturen"); const pumpen = () => s.strecken.filter((e) => e.einbau.includes("tw_pumpe")).length; assert.equal(pumpen(), 1);
  S.twGeschossWeg(s, "og"); assert.equal(s.gegenstaende.filter((g) => g.an).length, 3); assert.equal(S.strangVon(s, b.id).namen.twz, "TWZ 1", "Zirkulation rückt mit herunter"); assert.equal(pumpen(), 1, "Pumpe bleibt"); sauber(s, p, "Geschoss weg");
  assert.throws(() => S.twGeschossWeg(s, "kg"), /Hausanschluss oder Speicher/); assert.throws(() => S.twEntfernen(s, finde(s, "hausanschluss").id), /nicht löschen/);
  S.twEntfernen(s, b.id); assert.equal(s.straenge.length, 0); assert.ok(S.twLesen(s)); sauber(s, p, "leer");
});

test("Bearbeiten: Weite festlegen, Gegenstand verschieben und tauschen, Ziel unter der Maus", () => {
  const p = musterhaus(), s = S.twAusProjekt(p).schema, wt = finde(s, "waschtisch"), e = s.strecken.find((x) => S.steigt(s, x) && x.m === "twk");
  e.dnFest = 25; assert.equal(S.twRechnen(s, p).strecken[e.id].dn, 25);
  S.twVerschieben(s, wt.id, { strang: wt.an, geschoss: "eg", seite: "r", i: 0 }); assert.equal(S.gegenstandVon(s, wt.id).geschoss, "eg"); sauber(s, p, "verschoben");
  const n = S.twArtAendern(s, wt.id, "wanne"); assert.equal(n.art, "wanne"); sauber(s, p, "getauscht");
  const b = zeichne(s, p), og = b.geschosse.at(-1), z = twZielBei(s, b, b.breite - 5, og.y + 5, "gegenstand"); assert.equal(z.geschoss, og.id); assert.equal(z.ziel.strang, s.straenge[0].id);
  const frei = S.twNeu(p, {}), fb = zeichne(frei, p); assert.match(twZielBei(frei, fb, fb.breite - 5, fb.geschosse.at(-1).y + 5, "gegenstand").fehler, /Zuerst einen Strang/);
});

test("Schema Trinkwasser als DXF und PDF, Fenster ist angemeldet", async () => {
  const p = musterhaus(), b = zeichne(S.twAusProjekt(p).schema, p);
  const dxf = schemaDxf(b, p.layer, "TW_Schema_Warnung"); assert.match(dxf, /TW_Kalt/); assert.match(dxf, /TW_Warm/); assert.doesNotMatch(dxf, /ABW_Schema/);
  const pdf = await schemaPdf(b, p.layer, p, "Strangschema Trinkwasser"); assert.equal(Buffer.from(pdf).subarray(0, 5).toString("latin1"), "%PDF-");
  assert.equal(ERWEITERUNGEN.find((e) => e.id === "schema_tw").datei, "/cad/schema-tw.js");
});
