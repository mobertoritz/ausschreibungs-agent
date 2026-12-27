// Revit-Datei → Gebäude (public/cad/einlesen/revit-haus.js, freecad-tga/tga/revit.py). Ohne fremde Dateien: Die IFC hier ist so gebaut, wie der Umwandler sie liefert.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gebaeudeAusIfc, ifcUebernehmen } from "../public/cad/einlesen/ifc-gebaeude.js";
import { gebaeudeIfc } from "../public/cad/einlesen/ifc.js";
import { revitAnpassen, weggelassen } from "../public/cad/einlesen/revit-haus.js";
import { neuesProjekt, pruefen } from "../public/cad/modell.js";

const nah = (a, b, t) => assert.ok(Math.abs(a - b) <= t, `${a} statt ${b}`);
const raum = (id, name, x1, y1, x2, y2) => ({ id, name, umriss: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] });
// Haus 10 × 8 m mit Küche, Bad und Wohnen. Räume wie vom Umwandler: bis zur Wandmitte statt bis zur Wand
function datei(aendern = () => {}) {
  const w = (id, a, b, dicke, art) => ({ id, a, b, dicke, hoehe: 2.6, art }), g = { id: "g0", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.8,
    waende: [w("s", [0.15, 0.15], [9.85, 0.15], 0.3, "aussen"), w("o", [9.85, 0.15], [9.85, 7.85], 0.3, "aussen"), w("n", [9.85, 7.85], [0.15, 7.85], 0.3, "aussen"), w("w", [0.15, 7.85], [0.15, 0.15], 0.3, "aussen"), w("m", [4, 0.15], [4, 7.85], 0.2, "innen"), w("q", [0.15, 4], [4, 4], 0.1, "innen")],
    oeffnungen: [{ id: "f1", wand: "s", art: "fenster", abstand: 7, breite: 2, hoehe: 1.4, bruestung: 0.9 }],
    raeume: [raum("1", "Küche", 0.15, 0.15, 4, 4), raum("2", "Bad", 0.15, 4, 4, 7.85), raum("3", "Wohnen", 4, 0.15, 9.85, 7.85)] };
  aendern(g); return gebaeudeAusIfc(gebaeudeIfc([g], { projekt: "Test" }));
}
const nach = (h, name) => h.geschosse[0].raeume.find((r) => r.name === name), sagt = (h, r, stufe) => h.hinweise.some((x) => r.test(x.text) && (!stufe || x.stufe === stufe));

test("Raumflächen kommen aus den Wänden, Namen aus der Datei", () => {
  const vorher = datei(); nah(nach(vorher, "Wohnen").flaeche, 5.85 * 7.7, 0.05); // zu groß
  const h = revitAnpassen(datei(), { revit: 2024, glas: 0, hinweise: [] });
  assert.equal(h.geschosse[0].raeume.length, 3); assert.equal(h.programm, "Revit 2024");
  nah(nach(h, "Wohnen").flaeche, 5.6 * 7.4, 0.05); nah(nach(h, "Küche").flaeche, 3.6 * 3.65, 0.05); nah(nach(h, "Bad").flaeche, 3.6 * 3.65, 0.05);
  assert.equal(nach(h, "Bad").nutzung, nach(vorher, "Bad").nutzung); assert.ok(h.geschosse[0].raeume.every((r) => !r.unsicher)); assert.ok(!h.hinweise.some((x) => x.stufe === "warnung"), JSON.stringify(h.hinweise));
  const p = neuesProjekt(); ifcUebernehmen(p, h); assert.deepEqual(pruefen(p).probleme, []); nah(p.elemente.find((e) => e.typ === "raum" && e.name === "Wohnen").flaeche ?? 41.44, 41.44, 0.05);
});

test("Raum ohne Namen, zwei Räume ohne Wand dazwischen und offener Raum werden gesagt und markiert", () => {
  const ohne = revitAnpassen(datei((g) => { g.raeume.splice(1, 1); }), { revit: 2024, hinweise: ["1 room left out, the walls imported do not enclose its box (ids 7)"] });
  assert.equal(ohne.geschosse[0].raeume.length, 3); assert.match(nach(ohne, "Raum 1").unsicher, /Raumname fehlt/); assert.ok(sagt(ohne, /1 Raum hat keinen Namen/, "warnung")); assert.ok(nach(ohne, "Raum 1").id);
  const zwei = revitAnpassen(datei((g) => { g.waende.pop(); }), { revit: 2024, hinweise: [] }), k = zwei.geschosse[0].raeume.find((r) => /Küche/.test(r.name));
  assert.equal(zwei.geschosse[0].raeume.length, 2); assert.match(k.name, /Bad/); assert.match(k.unsicher, /2 Räume/); nah(k.flaeche, 3.6 * 7.4, 0.05); assert.ok(sagt(zwei, /mehrere Räume ohne Wand/, "warnung"));
  const offen = revitAnpassen(datei((g) => { g.waende[1].b = [9.85, 3]; }), { revit: 2024, hinweise: [] });
  assert.match(nach(offen, "Wohnen").unsicher, /Wandmitte/); assert.ok(sagt(offen, /nicht ganz von Wänden umschlossen/, "warnung")); assert.ok(!nach(offen, "Küche").unsicher);
});

test("Datei ganz ohne Räume: aus den Wänden erkannt, Meldung passt zu Revit", () => {
  const h = revitAnpassen(datei((g) => { g.raeume = []; }), { revit: 2019, hinweise: [] });
  assert.equal(h.geschosse[0].raeume.length, 3); assert.equal(new Set(h.geschosse[0].raeume.map((r) => r.id)).size, 3); assert.ok(h.geschosse[0].erkannt); assert.ok(sagt(h, /3 Räume haben keinen Namen/)); assert.ok(!sagt(h, /Architekten bitten/));
});

test("Glasfassade wird Außenwand mit großem Fenster und als vereinfacht gemeldet", () => {
  const text = gebaeudeIfc([{ id: "g0", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.8, oeffnungen: [], raeume: [raum("1", "Büro", 0.15, 0.15, 5.85, 4.85)],
    waende: [["s", [0.15, 0.15], [5.85, 0.15], 0.1], ["o", [5.85, 0.15], [5.85, 4.85], 0.3], ["n", [5.85, 4.85], [0.15, 4.85], 0.3], ["w", [0.15, 4.85], [0.15, 0.15], 0.3]].map(([id, a, b, dicke]) => ({ id, a, b, dicke, hoehe: 2.6, art: "aussen" })) }], { projekt: "Test" });
  const erste = /=IFCWALL\(/.test(text) ? "IFCWALL" : "IFCWALLSTANDARDCASE", h = revitAnpassen(gebaeudeAusIfc(text.replace(`=${erste}(`, "=IFCCURTAINWALL(")), { revit: 2024, glas: 1, hinweise: [] }), g = h.geschosse[0];
  assert.equal(g.waende.length, 4); const f = g.oeffnungen.find((o) => o.art === "fenster"); assert.ok(f && f.breite > 4, JSON.stringify(g.oeffnungen)); assert.equal(g.raeume.length, 1); assert.equal(g.raeume[0].name, "Büro"); assert.ok(!g.raeume[0].unsicher);
  const leer = revitAnpassen({ geschosse: [], hinweise: [{ text: "2 Wände haben in der Datei keine lesbare Form und fehlen.", stufe: "warnung" }] }, { revit: 2024 }); assert.ok(sagt(leer, /^2 Glasfassaden stecken in einer festen Wand und fehlen/, "warnung")); assert.ok(!sagt(leer, /lesbare Form/));
  assert.ok(sagt(h, /^1 Glasfassade ist vereinfacht/, "warnung")); assert.equal(h.hinweise.filter((x) => /Glasfassade/.test(x.text)).length, 1);
});

test("Meldungen des Umwandlers: gezählt und übersetzt, kein Englisch und keine Revit-Nummern im Fenster", () => {
  const l = ["12 rooms left out, the walls do not enclose it (ids 1, 2, …)", "1 room left out, it stands on no level (ids 9)", "3 walls left out, curved (ids 4, 5, 6)", "2 doors left out, no host (ids 7, 8)", "5 walls: the data does not say which side is the exterior (ids 1)", "4 Furniture Systems left out, the importer has no reader (ids 3)", "1 roof left out, x (ids 2)"];
  assert.deepEqual(weggelassen(l), { room: 13, wall: 3, door: 2, roof: 1 }); assert.deepEqual(weggelassen(undefined), {});
  const h = revitAnpassen(datei(), { revit: 2020, hinweise: l }), t = h.hinweise.map((x) => x.text).join("\n");
  assert.match(t, /3 Wände ließen sich nicht/); assert.match(t, /2 Fenster und Türen ließen sich nicht lesen und fehlen/); assert.match(t, /1 Decke oder Dachfläche fehlt/); assert.doesNotMatch(t, /left out|ids|undefined|NaN/);
});

// Annehmen, Umwandeln und alle Fehlerfälle im Python-Teil, mit einem nachgemachten Umwandler
const python = ["python3", "python"].find((p) => { try { return /Python 3/.test(execFileSync(p, ["--version"], { encoding: "utf8" })); } catch { return false; } }), pruefung = fileURLToPath(new URL("../../freecad-tga/test/revit_pruefen.py", import.meta.url));
test("Umwandler aufrufen: Erfolg, falsche Fassung, kaputte Datei, fehlendes Programm, Abbruch", { skip: !python || process.platform === "win32" || !existsSync(pruefung) }, () => {
  assert.match(execFileSync(python, [pruefung], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), /alles in Ordnung/);
});
