// Alles, was per Knopf geht, geht auch im Chat. Fehlt ein neuer Knopf, ein neues Fenster oder ein Zeichenwerkzeug, wird dieser Test rot.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verstehen } from "../public/cad/chat.js";
import { ausfuehren, BEFEHLE } from "../public/cad/chat-befehle.js";
import { antwortPruefen } from "../public/cad/chat-ki.js";
import { ANDERS, KNOEPFE, ZEICHNEN } from "../public/cad/chat-knoepfe.js";
import { ERWEITERUNGEN } from "../public/cad/erweiterungen.js";
import { beispielProjekt } from "../public/cad/beispiel.js";

const lies = (n) => readFileSync(new URL("../../freecad-tga/tga/" + n, import.meta.url), "utf8"), p = beispielProjekt();
const V = (t, ctx = {}) => { const v = verstehen(t, p, { geschoss: "eg", ki: true, ...ctx }); assert.ok(v && v.befehle, t + " → " + JSON.stringify(v)); return v.befehle; };

test("Jeder Knopf aus befehle.py ist im Chat erreichbar", () => {
  const da = [...lies("befehle.py").matchAll(/^@?befehl\("(\w+)"/gm)].map((m) => m[1]); assert.ok(da.length > 25);
  for (const n of da) assert.ok(KNOEPFE[n] || n in ANDERS, `Knopf „${n}“ fehlt in chat-knoepfe.js`);
  for (const n of [...Object.keys(KNOEPFE), ...Object.keys(ANDERS)]) assert.ok(da.includes(n), `„${n}“ gibt es nicht mehr`);
  for (const b of Object.values(ANDERS)) if (b) assert.ok(BEFEHLE.includes(b), b);
  const werkzeuge = lies("werkzeuge.py").match(/^ALLE = .*in \((.*?)\)\}/m)[1].split(", ").map((x) => x.toLowerCase());
  for (const w of werkzeuge) assert.ok(ZEICHNEN[w] || ["gegenstand", "verschieben", "griffe"].includes(w), `Zeichenwerkzeug „${w}“ fehlt`); // die drei haben eigene Befehle oder Knöpfe
});

test("Sätze zu den Knöpfen", () => {
  for (const [t, id] of [["Erstelle mir ein PDF vom Erdgeschoss", "PDF"], ["Druck das mal aus", "PDF"], ["Speicher das Haus als IFC für Revit", "IFC"], ["Ich brauche eine DXF für AutoCAD", "DXF"], ["Mach mir eine Materialliste", "Material"], ["Erstelle das Raumbuch", "Raumbuch"], ["Neues Projekt", "Neu"], ["Teile die Leitung", "Teilen"], ["Öffne das Beispielhaus", "Beispiel"], ["Verbinde mich mit dem Auftragsmanager", "Verbinden"], ["Zeig die Werkzeuge als Fenster", "Werkzeuge"]]) assert.deepEqual(V(t), [{ tun: "knopf", id }], t);
  assert.deepEqual(V("Zeichne eine Kaltwasserleitung"), [{ tun: "zeichnen", werkzeug: "leitung", medium: "twk" }]); assert.deepEqual(V("Zeichne einen Schacht"), [{ tun: "zeichnen", werkzeug: "bereich" }]);
  // Was es schon gab, bleibt
  assert.equal(V("Zeichne das ganze Haus")[0].id, "ganzes_haus"); assert.equal(V("Lade die IFC-Datei")[0].id, "ifc_einlesen"); assert.equal(V("Verbinde das Waschbecken im Bad mit dem Schacht", { geschoss: "og" })[0].tun, "verlegen"); assert.equal(V("Blende die Heizung aus")[0].tun, "layer");
});

test("Ausführen: Aktion für FreeCAD, ohne Auswahl ein klarer Hinweis, die Zeichnung bleibt", () => {
  const r = ausfuehren(p, [{ tun: "knopf", id: "PDF" }], { geschoss: "eg" }); assert.deepEqual(r.aktionen, [{ art: "knopf", id: "PDF" }]); assert.ok(!r.projekt);
  const m = ausfuehren(p, [{ tun: "knopf", id: "MassWand" }], { geschoss: "eg", auswahl: [] }); assert.equal(m.aktionen.length, 0); assert.match(m.zeilen[0].text, /zuerst im Plan/);
  assert.match(ausfuehren(p, [{ tun: "zeichnen", werkzeug: "leitung", medium: "twk" }], { geschoss: "eg" }).zeilen[0].text, /Leitung zeichnen \(.*kalt\)/i);
  assert.ok(ERWEITERUNGEN.length); for (const e of ERWEITERUNGEN) assert.deepEqual(ausfuehren(p, [{ tun: "fenster", id: e.id }], { geschoss: "eg" }).aktionen, [{ art: "fenster", id: e.id }]);
});

test("KI darf Knöpfe drücken, aber nur bekannte", () => {
  const K = (b) => antwortPruefen({ befehle: [b], frage: "", antwort: "" }, p, { geschoss: "eg" });
  assert.deepEqual(K({ tun: "knopf", knopf: "Raumbuch" }).befehle, [{ tun: "knopf", id: "Raumbuch" }]); assert.ok(!(K({ tun: "knopf", knopf: "constructor" }) || {}).befehle);
});
