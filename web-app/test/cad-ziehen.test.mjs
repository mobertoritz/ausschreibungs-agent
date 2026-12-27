// Direkt mit der Maus ziehen: Was danach mit angeschlossenen Leitungen passiert und wovor gewarnt wird
import test from "node:test";
import assert from "node:assert/strict";
import { anschluesse, durchGeraete, netz, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { drehen, istSchraeg, verschieben } from "../public/cad/bearbeiten.js";
import { probe, umsetzen } from "../public/cad/ziehen.js";

const bau = (...l) => { const p = neuesProjekt("Test"); for (const [typ, f] of l) p.elemente.push(neuesElement(typ, { geschoss: "eg", ...f })); return p; };
const el = (p, id) => p.elemente.find((e) => e.id === id), kopie = (p) => JSON.parse(JSON.stringify(p));
const schraeg = (p) => p.elemente.filter((e) => e.typ === "leitung" && e.punkte.some((q, i) => i && istSchraeg(e.punkte[i - 1], q))).map((e) => e.id);
const haus = () => { const p = beispielProjekt(), hk = p.elemente.find((e) => e.art === "heizkoerper" && e.geschoss === "eg" && e.p[0] > 7); return { p, hk, offen: netz(p, {}).offen.length }; };

test("Gegenstand an der Wand entlang: Der Abzweig rutscht auf der Hauptleitung mit, der Stutzen bleibt gerade", () => {
  const p = bau(["wand", { id: "w", a: [0, -0.1], b: [8, -0.1], dicke: 0.2 }], ["gegenstand", { id: "wc", art: "wc", p: [2, 0] }]), a = anschluesse(el(p, "wc")).find((x) => x.medium === "twk").p;
  p.elemente.push(neuesElement("leitung", { id: "h", geschoss: "eg", medium: "twk", punkte: [[0.5, 1.5], [6, 1.5]] }), neuesElement("leitung", { id: "s", geschoss: "eg", medium: "twk", punkte: [[a[0], 1.5], [a[0], a[1]]] }));
  for (const q of [umsetzen(kopie(p), "wc", [2.5, 0], 0), verschieben(kopie(p), ["wc"], 0.5, 0)]) {
    assert.deepEqual(el(q, "s").punkte.map((k) => k.map((x) => +x.toFixed(3))), [[a[0] + 0.5, 1.5], [a[0] + 0.5, a[1]]].map((k) => k.map((x) => +x.toFixed(3))));
    assert.deepEqual(schraeg(q), []);
  }
  const weit = verschieben(kopie(p), ["wc"], 5, 0); // über das Ende der Hauptleitung hinaus: bleibt dran, mit Bogen
  assert.deepEqual(schraeg(weit), []); assert.equal(netz(weit, { medien: ["twk"] }).netze.length, 1);
});
test("Hauptleitung ganz verschoben: Stutzen bleiben gerade und hängen dran", () => {
  const p = bau(["leitung", { id: "h", medium: "twk", punkte: [[0, 2], [6, 2]] }], ["leitung", { id: "s", medium: "twk", punkte: [[2, 2], [2, 0]] }], ["leitung", { id: "t", medium: "twk", punkte: [[4, 2], [4, 0]] }]);
  verschieben(p, ["h"], 0.4, 0.3); assert.deepEqual(schraeg(p), []); assert.equal(netz(p, { medien: ["twk"] }).netze.length, 1);
});
test("Beispielhaus: Heizkörper an die Nachbarwand, Leitungen kommen von vorn und laufen nicht hindurch", () => {
  const { p, hk, offen } = haus(), vorher = durchGeraete(p, "eg").length, warnung = probe(kopie(p), "umsetzen", [hk.id, [9.82, 2], 90], [hk.id]).warnung;
  umsetzen(p, hk.id, [9.82, 2], 90);
  assert.equal(el(p, hk.id).drehung, 90); assert.equal(durchGeraete(p, "eg").length, vorher); assert.equal(netz(p, {}).offen.length, offen); assert.deepEqual(schraeg(p), []); assert.deepEqual(warnung, []);
});
test("Gelöst bleibt gelöst, und das wird gemeldet", () => {
  const { p, hk } = haus(), alt = p.elemente.filter((e) => e.typ === "leitung").map((e) => e.punkte), r = probe(p, "umsetzen", [hk.id, [hk.p[0], hk.p[1] + 1], 0, { loesen: true }], [hk.id]);
  assert.deepEqual(p.elemente.filter((e) => e.typ === "leitung").map((e) => e.punkte), alt); assert.ok(r.warnung.some((t) => /nicht mehr angeschlossen/.test(t)), r.warnung.join());
});
test("Warnungen: durch ein Gerät, längs in der Wand, außerhalb; Üblicher Zug ohne Warnung", () => {
  const { p, hk } = haus(), zug = (...a) => probe(kopie(p), ...a).warnung.join(" | "), l = p.elemente.find((e) => e.typ === "leitung" && e.medium === "hvl" && e.punkte.some((q) => q[0] === 8.78));
  assert.equal(zug("streckeSchieben", [l.id, 0, 0, 0.3], [l.id]), "");
  assert.match(zug("streckeSchieben", [l.id, 0, 0, -0.9], [l.id]), /längs in der Wand/);
  assert.match(zug("streckeSchieben", [l.id, 0, 0, -3], [l.id]), /außerhalb/);
  assert.match(zug("umsetzen", [hk.id, [8.2, -2], 0], [hk.id]), /Heizkörper steht außerhalb/);
  const sp = p.elemente.find((e) => e.art === "speicher"), k = p.elemente.find((e) => e.typ === "leitung" && e.medium === "twk" && e.punkte.length === 4);
  assert.match(zug("streckeSchieben", [k.id, 1, 0, sp.p[1] - 0.3 - 7.05], [k.id]), /läuft durch: Warmwasserspeicher/);
});
test("WC an eine andere Wand: Vorwand oder Schlitz wird neu entschieden, an derselben Wand bleibt es", () => {
  const p = bau(["wand", { id: "w", a: [0, 0], b: [4, 0], dicke: 0.2, art: "aussen" }], ["wand", { id: "v", a: [0, 4], b: [4, 4], dicke: 0.36, art: "innen" }], ["gegenstand", { id: "wt", art: "waschtisch", p: [1, 0.1], einbau: "putz" }]);
  umsetzen(p, "wt", [2, 0.1], 0); assert.equal(el(p, "wt").einbau, "putz");
  umsetzen(p, "wt", [2, 3.82], 180); assert.equal(el(p, "wt").einbau, "wand"); assert.equal(el(p, "wt").drehung, 180);
});
test("Drehen um den Anschlagpunkt: nichts reißt ab", () => {
  const { p, hk, offen } = haus(); drehen(p, [hk.id], 90, hk.p); assert.equal(netz(p, {}).offen.length, offen); assert.deepEqual(schraeg(p), []);
});
