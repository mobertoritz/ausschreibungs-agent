// Schlitze in tragenden Wänden: Was darf gefräst werden, was nur beim Mauern, was braucht den Statiker?
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { abgleichen, liste, tabelle, vonHand } from "../public/cad/durchbrueche.js";
import { GRENZEN, grenzen, schlitzUrteil } from "../public/cad/schlitz-grenzen.js";

function haus(dicke, lang = 10) {
  const p = neuesProjekt("Schlitz"), g = p.geschosse[0].id; p.elemente.push(neuesElement("wand", { id: "w", geschoss: g, a: [0, 0], b: [lang, 0], dicke, art: "innen" }));
  const setze = (x, schlitz, breite, hoehe, tiefe, uk = 0.2, y = 0.05) => { const id = vonHand(p, g, [x, y], { schlitz, breite, hoehe, uk, tiefe }); return p.elemente.find((e) => e.id === id); };
  const was = (...a) => schlitzUrteil(p, setze(...a)).stufe, tuer = (abstand) => p.elemente.push(neuesElement("oeffnung", { geschoss: g, wand: "w", art: "tuer", abstand, breite: 1, hoehe: 2.1 }));
  return { p, g, setze, was, tuer };
}

test("Senkrecht: flach darf gefräst werden, tief nur beim Mauern, zu tief braucht den Statiker", () => {
  assert.equal(haus(0.24).was(3, "senkrecht", 0.15, 2, 0.03), "frei"); assert.equal(haus(0.24).was(3, "senkrecht", 0.15, 2, 0.04), "mauern"); assert.equal(haus(0.24).was(3, "senkrecht", 0.2, 2, 0.03), "mauern");
  assert.equal(haus(0.24).was(3, "senkrecht", 0.15, 2, 0.125), "mauern"); assert.equal(haus(0.24).was(3, "senkrecht", 0.15, 2, 0.13), "statiker"); assert.equal(haus(0.24).was(3, "senkrecht", 0.4, 2, 0.08), "statiker");
  assert.equal(haus(0.115).was(3, "senkrecht", 0.1, 2, 0.01), "frei"); assert.equal(haus(0.115).was(3, "senkrecht", 0.1, 2, 0.02), "statiker"); assert.equal(haus(0.1).was(3, "senkrecht", 0.1, 2, 0.01), "statiker");
  assert.equal(haus(0.365).was(3, "senkrecht", 0.2, 2, 0.12), "mauern"); assert.equal(haus(0.365).was(3, "senkrecht", 0.2, 2, 0.13), "statiker", "ab 36,5 cm müssen 24 cm bleiben");
});
test("Bis 1 m Höhe darf es ab 24 cm Wand 8 cm tief und 12 cm breit sein", () => {
  assert.equal(haus(0.24).was(3, "senkrecht", 0.12, 0.8, 0.08), "frei"); assert.equal(haus(0.24).was(3, "senkrecht", 0.12, 0.9, 0.08), "mauern"); assert.equal(haus(0.24).was(3, "senkrecht", 0.15, 0.8, 0.08), "mauern"); assert.equal(haus(0.175).was(3, "senkrecht", 0.12, 0.8, 0.05), "mauern");
});
test("Waagerecht: nur flach und nur dicht an Boden oder Decke", () => {
  assert.equal(haus(0.24).was(3, "waagerecht", 3, 0.1, 0.015, 0), "frei"); assert.equal(haus(0.24).was(3, "waagerecht", 3, 0.1, 0.02, 0), "statiker"); assert.equal(haus(0.24).was(3, "waagerecht", 1.25, 0.1, 0.025, 0), "frei");
  assert.equal(haus(0.24).was(3, "waagerecht", 3, 0.1, 0.01, 1), "statiker"); assert.equal(haus(0.115).was(3, "waagerecht", 1, 0.1, 0.01, 0), "statiker"); assert.equal(haus(0.24).was(3, "waagerecht", 3, 0.1, 0.01, 2.3), "frei", "unter der Decke");
  const k = haus(0.175); assert.match(schlitzUrteil(k.p, k.setze(3, "waagerecht", 3, 0.1, 0.02, 0)).text, /nur bis 125 cm Länge/);
});
test("Abstand zur Tür, Schlitz auf der Rückseite und viele Schlitze nebeneinander", () => {
  const nah = haus(0.24); nah.tuer(3); assert.equal(nah.was(3.62, "senkrecht", 0.1, 1.5, 0.03), "statiker"); assert.equal(nah.was(3.7, "senkrecht", 0.1, 1.5, 0.03), "frei");
  const kurz = haus(0.24); kurz.tuer(3); assert.equal(kurz.was(4.4, "waagerecht", 1, 0.1, 0.025, 0), "statiker"); assert.equal(kurz.was(4.6, "waagerecht", 1, 0.1, 0.025, 0), "frei");
  const r = haus(0.24), a = r.setze(3, "senkrecht", 0.1, 2, 0.07), b = r.setze(3, "senkrecht", 0.1, 2, 0.07, 0.2, -0.05); assert.equal(schlitzUrteil(r.p, a).stufe, "statiker"); assert.match(schlitzUrteil(r.p, b).text, /Rückseite/); b.entfallen = true; assert.equal(schlitzUrteil(r.p, a).stufe, "mauern");
  const v = haus(0.24), e = v.setze(3, "senkrecht", 0.15, 2, 0.03); v.setze(3.4, "senkrecht", 0.15, 2, 0.03); assert.equal(schlitzUrteil(v.p, e).stufe, "frei"); v.setze(3.8, "senkrecht", 0.15, 2, 0.03); assert.match(schlitzUrteil(v.p, e).text, /zusammen 45 cm breit/);
});
test("Eigene Werte gelten sofort, bleiben beim Speichern und verändern die Vorgabe nicht. Unsinn wird übergangen", () => {
  const h = haus(0.24), e = h.setze(3, "senkrecht", 0.15, 2, 0.04), vor = JSON.stringify(GRENZEN); assert.equal(schlitzUrteil(h.p, e).stufe, "mauern");
  h.p.einstellungen = { ...h.p.einstellungen, durchbrueche: { grenzen: { 0.24: { tief: 0.05, breit: "x", waag: -1 } } } }; assert.equal(schlitzUrteil(h.p, e).stufe, "frei"); assert.equal(grenzen(h.p)[4].breit, 0.15); assert.equal(grenzen(h.p)[4].waag, 0.015);
  const q = pruefen(JSON.parse(JSON.stringify(h.p))).projekt; assert.equal(grenzen(q)[4].tief, 0.05); assert.equal(JSON.stringify(GRENZEN), vor);
});
test("Liste und Excel: jeder Schlitz im Beispielhaus hat ein Urteil, Durchbrüche keins, fehlende Wand stört nicht", () => {
  const p = beispielProjekt(); abgleichen(p); const l = liste(p); const s = l.filter((x) => /Schlitz/.test(x.art)), d = l.filter((x) => !/Schlitz/.test(x.art)); assert.ok(d.length && d.every((x) => x.schlitz === null)); assert.ok(s.every((x) => ["frei", "mauern", "statiker"].includes(x.schlitz.stufe)));
  const h = haus(0.24), e = h.setze(3, "senkrecht", 0.15, 2, 0.04), z = tabelle(h.p)[1], i = z[0].indexOf("Schlitz in tragender Wand (ungeprüft)"); assert.match(z[1][i], /Nur beim Mauern/); assert.equal(z[1].length, z[0].length);
  h.p.elemente = h.p.elemente.filter((x) => x.id !== "w"); assert.equal(schlitzUrteil(h.p, e), null); assert.equal(liste(h.p)[0].schlitz, null);
});
