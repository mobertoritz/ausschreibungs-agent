import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { netz, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { gleiche, paketZeichnen, raumbuch, teilen, umgehen } from "../public/cad/hilfen.js";
import { NACH, faerbung } from "../public/cad/faerbung.js";
import { projektIfc } from "../public/cad/ifc-tga.js";
import { abgleichen } from "../public/cad/durchbrueche.js";
import { berechne, eintragen } from "../public/cad/rechnen/netz-cad.js";
import { naechsterName, schnittBild, schnittDxf, schnittPdf } from "../public/cad/schnitt.js";
import { teileSvg } from "../public/cad/bild-svg.js";

const mitRohr = (medium = "twk", punkte = [[0, 0], [4, 0], [4, 3]]) => { const p = neuesProjekt("x"), e = neuesElement("leitung", { geschoss: p.geschosse[0].id, medium, layer: medium, z: 0.1, dn: 20, punkte }); p.elemente.push(e); return { p, e }; };
const schnitt = (f = {}) => neuesElement("schnitt", { geschoss: "eg", a: [-1, 3], b: [12, 3], seite: 1, tiefe: 6, ...f });

test("Paket: parallel, gleicher Abstand auch nach der Ecke", () => {
  const p = neuesProjekt("x"), ids = paketZeichnen(p, { geschoss: "eg", punkte: [[0, 0], [4, 0], [4, 3]], paket: "wasser3", abstand: 0.1 }), l = ids.map((i) => p.elemente.find((e) => e.id === i));
  assert.deepEqual(l.map((e) => e.medium), ["twk", "tww", "twz"]); assert.deepEqual(l.map((e) => Math.round(e.punkte[0][1] * 1000)), [100, 0, -100]); assert.deepEqual(l.map((e) => Math.round(e.punkte[2][0] * 1000)), [3900, 4000, 4100]);
  assert.deepEqual(paketZeichnen(p, { geschoss: "eg", punkte: [[0, 0]], paket: "heizung", abstand: 0.1 }), []); assert.throws(() => paketZeichnen(p, { punkte: [], paket: "gibtsnicht" }), /gibt es nicht/);
});
test("Teilen: verbunden, Länge gleich, Fehler am Ende", () => {
  const { p, e } = mitRohr(), vorn = netz(p).kanten.reduce((s, k) => s + k.laenge, 0), neu = teilen(p, e.id, [2, 0.02]), n = netz(p);
  assert.equal(n.netze.length, 1); assert.ok(Math.abs(n.kanten.reduce((s, k) => s + k.laenge, 0) - vorn) < 1e-6); assert.deepEqual(p.elemente.find((x) => x.id === neu).punkte[0], [2, 0]);
  assert.throws(() => teilen(p, e.id, [0, 0]), /endet/); assert.throws(() => teilen(p, "nix", [0, 0]), /Leitung anklicken/);
});
test("Umgehen: Sprung nach oben, auch über eine Ecke, Abwasser nicht", () => {
  const { p, e } = mitRohr(); umgehen(p, e.id, [4, 1], [3, 0], 0.15);
  assert.deepEqual(e.punkte, [[0, 0, 0.1], [3, 0, 0.1], [3, 0, 0.25], [4, 0, 0.25], [4, 1, 0.25], [4, 1, 0.1], [4, 3, 0.1]]);
  assert.throws(() => umgehen(p, e.id, [1, 0], [1.01, 0], 0.1), /dicht/); assert.throws(() => umgehen(p, e.id, [1, 0], [2, 0], 0), /1 cm/);
  const a = mitRohr("sw"); assert.throws(() => umgehen(a.p, a.e.id, [1, 0], [2, 0], 0.1), /Gefälle/);
});
test("Gleiche auswählen", () => {
  const p = beispielProjekt(), e = p.elemente.find((x) => x.typ === "leitung" && x.medium === "twk"), alle = gleiche(p, [e.id], { merkmale: ["medium"] });
  assert.ok(alle.length > 1); assert.ok(alle.every((i) => p.elemente.find((x) => x.id === i).medium === "twk")); assert.ok(gleiche(p, [e.id], { merkmale: ["medium"], geschoss: "eg" }).length < alle.length); assert.deepEqual(gleiche(p, []), []);
});
test("Einfärben ändert das Projekt nicht und erfasst jeden Meter", () => {
  const p = beispielProjekt(); eintragen(p, berechne(p, {})); const vorher = JSON.stringify(p), rohre = p.elemente.filter((e) => e.typ === "leitung").length;
  for (const n of Object.keys(NACH).filter((x) => x && !x.startsWith("raum_"))) { const f = faerbung(p, n); assert.ok(f.legende.length, n); assert.equal(Object.keys(f.teile).filter((i) => p.elemente.find((e) => e.id === i).typ === "leitung").length, rohre, n); }
  assert.equal(JSON.stringify(p), vorher); assert.match(faerbung(neuesProjekt("x"), "dn").hinweis, /keine Leitungen/); assert.match(faerbung(beispielProjekt(), "v").hinweis, /Berechnen/); assert.deepEqual(faerbung(p, "").legende, []);
});
test("IFC: Rohre, Gegenstände, Durchbrüche, Systeme, eindeutige Kennungen", () => {
  const p = beispielProjekt(); abgleichen(p); const { text, zahl } = projektIfc(p);
  for (const [k, n] of [["IFCPIPESEGMENT(", zahl.rohre], [".PROVISIONFORVOID.", zahl.durchbrueche]]) assert.equal(text.split(k).length - 1, n, k);
  for (const k of ["IFCSANITARYTERMINAL(", "IFCDISTRIBUTIONSYSTEM(", "IFCSPACE(", "IFCWALL("]) assert.ok(text.includes(k), k);
  const ids = [...text.matchAll(/=IFC\w+\('([0-9A-Za-z_$]{22})'/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length); assert.doesNotMatch(text.replace(/'[^']*'/g, ""), /NaN|undefined|Infinity/);
  assert.throws(() => projektIfc(neuesProjekt("leer")), /kein Gebäude/); assert.equal(projektIfc(mitRohr().p).zahl.rohre, 2, "auch ohne Wände");
});
test("Raumbuch: ein Raum je Zeile, leer ohne Räume", () => {
  const p = beispielProjekt(), [[, raeume], [, dinge]] = raumbuch(p); assert.equal(raeume.length - 1, p.elemente.filter((e) => e.typ === "raum").length); assert.ok(raeume.every((z) => z.length === raeume[0].length)); assert.ok(dinge.some((z) => z[3] === "WC" && z[2] === "Bad")); assert.deepEqual(raumbuch(neuesProjekt("x")), []);
});
test("Schnitt: Leitungen auf echter Höhe, Blickrichtung, Tiefe, Ausgabe", () => {
  const p = beispielProjekt(), s = schnitt(), b = schnittBild(p, s, { hinterWand: true }); assert.ok(b.anzahl.leitungen > 5 && b.anzahl.waende > 2);
  const flach = schnittBild(p, schnitt({ tiefe: 0.1 }), { hinterWand: true }); assert.ok(flach.anzahl.leitungen < b.anzahl.leitungen);
  const wo = (x) => x.teile.find((t) => t.e && t.zu && p.elemente.find((e) => e.id === t.e && e.typ === "oeffnung")), h = schnittBild(p, schnitt({ seite: -1 })); assert.ok(wo(b) && wo(h));
  const { p: q, e } = mitRohr("twk", [[1, 1], [3, 1]]); e.z = 0.5; const c = schnittBild(q, schnitt({ a: [0, 0], b: [4, 0], tiefe: 2 })), r = c.teile.filter((t) => t.e === e.id && t.p && t.p.length === 2)[0]; assert.deepEqual(r.p.map((x) => x.map((y) => Math.round(y * 100) / 100)), [[1, 0.5], [3, 0.5]]);
  const d = schnittBild(q, schnitt({ a: [0, 2], b: [4, 2], seite: -1, tiefe: 2 })).teile.filter((t) => t.e === e.id && t.p && t.p.length === 2)[0]; assert.deepEqual(d.p.map((x) => Math.round(x[0])).sort(), [1, 3]);
  assert.match(teileSvg(b.teile, b.layer, 50).svg, /^<svg/); assert.ok(schnittPdf(p, [s]).length > 5000); assert.match(schnittDxf(p, s), /SCHN_Decken/); assert.equal(naechsterName(p), "A"); p.elemente.push(s); assert.equal(naechsterName(p), "B");
});
test("Schnitt ohne Haus und bei falscher Geschosshöhe sagt, was los ist", () => {
  assert.match(schnittBild(neuesProjekt("x"), schnitt()).meldungen.join(" "), /trifft kein Gebäude/); const p = beispielProjekt(); p.geschosse[0].hoehe = 2.2; assert.match(schnittBild(p, schnitt()).meldungen.join(" "), /Geschosshöhe 2,2/);
});
