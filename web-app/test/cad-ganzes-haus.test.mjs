// „Ganzes Haus“: aus dem leeren Beispielhaus wird die ganze Haustechnik. Rechenkern ohne Oberfläche; das Fenster prüft freecad-tga/test/ganzeshaus.py.
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { verschieben } from "../public/cad/bearbeiten.js";
import { SCHRITTE, ausHaus, fragen, pruefenVorher, pruefliste, schritt, stand, uebernehmen, zuruecknehmen } from "../public/cad/ganzes-haus.js";
import { durchGeraete, neuesElement, pruefen } from "../public/cad/modell.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { speicherUndDehnung } from "./hilfe/haus-pruefen.mjs";
import { wieEinMonteur } from "./hilfe/verlege-maengel.mjs";
import * as hf from "../src/heizlast/heizflaechen.js";

const klon = (x) => JSON.parse(JSON.stringify(x));
function leeresHaus() { const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung"].includes(e.typ)); p.layouts = []; return p; }
const bild = (p) => JSON.stringify(p.elemente.map((e) => Object.fromEntries(Object.entries(e).sort())).sort((a, b) => (a.id < b.id ? -1 : 1)));
async function lauf(p, wahl = {}, ab = SCHRITTE[0].id, bis = "plaene", hilfe = {}) {
  const ids = SCHRITTE.map((s) => s.id), l = ids.slice(ids.indexOf(ab), ids.indexOf(bis) + 1);
  for (const id of l) uebernehmen(p, (await schritt(p, id, wahl, { hf, ...hilfe })).aenderung);
  return p;
}
const stoesse = (p) => pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => m.text), fehlt = (p) => pruefliste(p).filter((x) => x.stufe === "fehlt").map((x) => x.text);
const anzahl = (p, typ) => p.elemente.filter((e) => e.typ === typ).length;
const start = leeresHaus(), fertig = await lauf(klon(start), {}, undefined, undefined, { frist: 900 }); // einmal rechnen, alle Prüfungen teilen es sich

test("vom leeren Gebäude bis zu den Plänen: alles da, nichts stößt zusammen, nichts fehlt", () => {
  assert.equal(stand(fertig).fertig, true);
  for (const art of ["hausanschluss", "waermeerzeuger", "speicher", "kanal", "wc", "spuele", "heizkoerper"]) assert.ok(fertig.elemente.some((e) => e.art === art), art);
  for (const m of ["sw", "twk", "tww", "hvl", "hrl"]) assert.ok(fertig.elemente.some((e) => e.typ === "leitung" && e.medium === m), m);
  assert.deepEqual(stoesse(fertig), []); assert.deepEqual(fehlt(fertig), []); for (const g of fertig.geschosse) assert.equal(durchGeraete(fertig, g.id).length, 0);
  assert.ok(anzahl(fertig, "durchbruch") > 5); assert.ok(fertig.einstellungen.schemaAbwasser && fertig.einstellungen.schemaTrinkwasser); assert.ok(fertig.layouts.length >= 6);
  assert.doesNotThrow(() => pruefen(fertig));
  assert.equal(new Set(fertig.elemente.map((e) => e.id)).size, fertig.elemente.length, "jede Id nur einmal");
});

// Dasselbe Haus gleich mit den Augen eines Monteurs, die anderen Häuser: cad-verlegen-monteur*.test.mjs
// Grenzen 12-27 neu gemessen: Mit den echten Heizkörpergrößen liegen die Leitungen anders. Vorher 9 Kreuzungen, 3 mit Abwasser, 90 % nebeneinander, 0,5 m eng.
// Oben liegt die Engstelle an der Wanne: Zwischen Wand und Abwasserrohr sind nur 20 cm Platz für kalt und warm. Mehr Abstand gäbe es nur mit einem
// Treppenweg und einer weiteren Kreuzung mit dem Abwasser, das ist schlechter. Bessern würde es erst ein anderer Weg des Abwassers
test("Beispielhaus: verlegt, wie ein Monteur es bauen würde", () => wieEinMonteur(fertig, { kreuzungen: { eg: 11, sonst: 9 }, abwasser: { eg: 4, sonst: 3 }, paar: { eg: 0.83, sonst: 0.9 }, kaltEng: { eg: 0.5, sonst: 2.2 } }));
test("Beispielhaus: Speicher und Gefäß gerechnet, Wärmedehnung geprüft", () => speicherUndDehnung(fertig, 1));

test("die Abwasserleitung läuft gerade zum Kanalanschluss", () => {
  const k = fertig.elemente.find((e) => e.art === "kanal"), l = fertig.elemente.find((e) => e.typ === "leitung" && e.medium === "sw" && [e.punkte[0], e.punkte.at(-1)].some((q) => Math.hypot(q[0] - k.p[0], q[1] - k.p[1]) < 0.02));
  const q = l.punkte.filter((a, i, x) => !i || Math.hypot(a[0] - x[i - 1][0], a[1] - x[i - 1][1]) > 0.01), [a, b] = Math.hypot(q[0][0] - k.p[0], q[0][1] - k.p[1]) < 0.02 ? [q[1], q[0]] : q.slice(-2);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.2, "kein Knick kurz vor dem Anschluss");
});

test("Prüfliste: Annahmen sind als ungeprüft genannt, jeder Eintrag zeigt auf vorhandene Bauteile", () => {
  const l = pruefliste(fertig), ids = new Set(fertig.elemente.map((e) => e.id)), t = l.map((x) => x.text).join("\n");
  for (const x of l) for (const i of x.els) assert.ok(ids.has(i), x.text);
  assert.match(t, /Heizlast in .* grob mit 60 W\/m².*Ungeprüft/); assert.match(t, /Schacht 1.*Brandschutz/); assert.match(t, /Kanalamt/);
  // Echte Heizlast eingetragen: Die Annahme verschwindet aus der Liste. Vorher lässt sich die Angabe noch ändern.
  assert.deepEqual(fragen(fertig).map((f) => f.id), ["heizung", "erzeuger", "puffer", "schutzabstand", "gelaende", "technikraum", "watt"]);
  const h = klon(fertig); for (const e of h.elemente) if (e.typ === "raum" && e.heizlast) e.heizlast += 5; assert.doesNotMatch(pruefliste(h).map((x) => x.text).join(), /grob mit/); assert.ok(!fragen(h).some((f) => f.id === "watt"));
  // Eine Leitung gelöscht: Die Liste nennt sofort, was jetzt fehlt
  const p = klon(fertig), weg = p.elemente.find((e) => e.typ === "leitung" && e.medium === "tww"); p.elemente = p.elemente.filter((e) => e !== weg); assert.ok(fehlt(p).some((x) => /Trinkwasser warm|Warmwasser|TWW/.test(x)), fehlt(p).join());
});

test("alles zurücknehmen: Gebäude wieder genau wie vorher", () => {
  const p = klon(fertig); assert.ok(zuruecknehmen(p) > 100); assert.equal(bild(p), bild(start)); assert.equal(p.layouts.length, 0); assert.equal(stand(p).begonnen, false);
});

test("von Hand Verschobenes bleibt, die mitgezogenen Leitungen werden neu verlegt", async () => {
  const p = klon(fertig), hk = p.elemente.find((e) => e.art === "heizkoerper"); verschieben(p, [hk.id], 0.2, 0); const ort = [...hk.p];
  assert.equal(ausHaus(hk), false); assert.deepEqual(p.elemente.filter((e) => e.typ === "leitung" && !ausHaus(e)), [], "nur mitgezogen ist nicht von Hand geändert");
  await lauf(p, {}, "heizung", "plaene", { frist: 900, feinschliff: 10 }); assert.deepEqual(p.elemente.find((e) => e.id === hk.id).p, ort); assert.deepEqual(fehlt(p), []);
  zuruecknehmen(p); assert.deepEqual(p.elemente.filter((e) => ["gegenstand", "leitung", "strang", "text"].includes(e.typ)).map((e) => e.id), [hk.id]);
});

test("vorher Gezeichnetes bleibt stehen und wird benutzt", async () => {
  const p = leeresHaus(), bad = p.elemente.find((e) => e.typ === "raum" && /Technik/.test(e.name)), x = bad.umriss.map((q) => q[0]), y = bad.umriss.map((q) => q[1]);
  const we = neuesElement("gegenstand", { geschoss: bad.geschoss, art: "waermeerzeuger", p: [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2] }); p.elemente.push(we); const vorher = JSON.stringify(we);
  assert.ok(!fragen(p).some((f) => f.id === "erzeuger"), "keine Frage nach etwas, das schon dasteht");
  await lauf(p, {}, "technik", "straenge"); assert.equal(JSON.stringify(p.elemente.find((e) => e.id === we.id)), vorher); assert.equal(p.elemente.filter((e) => e.art === "waermeerzeuger").length, 1);
});

test("wer während der Rechnung zeichnet, verliert nichts", async () => {
  const p = klon(fertig), r = await schritt(p, "durchbrueche", {}, { hf }), l = p.elemente.find((e) => e.typ === "durchbruch" && ausHaus(e)); l.status = "frei"; const neu = neuesElement("text", { geschoss: "eg", text: "meins", p: [1, 1] }); p.elemente.push(neu);
  assert.ok(uebernehmen(p, r.aenderung) >= 1); assert.equal(p.elemente.find((e) => e.id === l.id).status, "frei"); assert.ok(p.elemente.some((e) => e.id === neu.id));
});

// Fußbodenheizung und Wärmepumpe draußen: cad-pufferspeicher.test.mjs, dort wird das Haus ohnehin gerechnet

test("nicht genug Gebäude: verständlicher Grund und nächster Schritt", () => {
  const nur = (...t) => { const p = leeresHaus(); p.elemente = p.elemente.filter((e) => t.includes(e.typ)); return pruefenVorher(p); };
  assert.match(nur().text, /kein Gebäude/); assert.match(nur("raum").text, /keine Wände/); assert.match(nur("wand").text, /keine Räume/);
  const p = leeresHaus(); for (const e of p.elemente) if (e.typ === "raum") e.name = ""; assert.match(pruefenVorher(p).naechstes, /Benenne die Räume/);
  for (const v of [nur(), nur("raum"), nur("wand"), pruefenVorher(p)]) { assert.equal(v.ok, false); assert.ok(v.naechstes); }
  assert.deepEqual(pruefenVorher(leeresHaus()), { ok: true, warnungen: [] });
  const weit = leeresHaus(); for (const e of weit.elemente) if (e.geschoss === "og" && e.typ === "wand") { e.a = [e.a[0] + 50, e.a[1]]; e.b = [e.b[0] + 50, e.b[1]]; } assert.match(pruefenVorher(weit).warnungen.join(), /übereinander/);
});

test("KI (nachgestellt): hilft sie nicht, gilt der eigene Weg, und das Ergebnis bleibt sauber", async () => {
  const vor = await lauf(leeresHaus(), {}, "technik", "straenge");
  for (const [name, frage, soll] of [["Fehler", async () => { throw new Error("kein Schlüssel"); }, /nicht geholfen \(kein Schlüssel\)/], ["Unsinn", async () => ({ antwort: "bla" }), /nicht geholfen/], ["schlechter Weg", async () => ({ antwort: { medien: [{ medium: "sw", wege: [[[100, 100], [900, 100], [900, 700]]], grund: "Umweg" }] } }), null]]) {
    const p = klon(vor); let n = 0; const r = await schritt(p, "abwasser", { ki: true }, { frage: async (t) => { n++; assert.match(t, /RÄUME/); return frage(t); } }); uebernehmen(p, r.aenderung);
    assert.ok(n >= 1, name); if (soll) assert.match(r.punkte.map((x) => x.text).join(), soll, name); assert.deepEqual(stoesse(p), [], name); assert.ok(p.elemente.some((e) => e.typ === "leitung" && e.medium === "sw"), name);
  }
  let n = 0; await schritt(klon(vor), "abwasser", {}, { frage: async () => { n++; } }); assert.equal(n, 0, "ohne Häkchen keine Anfrage");
});
