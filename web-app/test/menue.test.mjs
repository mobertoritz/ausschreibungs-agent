// Menü (public/app.js): 11 Einträge, jede Ansicht genau einmal erreichbar, neue Reiter gehen nicht verloren
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const stueck = app.slice(app.indexOf("const REITER = ["), app.indexOf("// Handy: feste Leiste unten"));
function neu(mehr = []) {
  const ctx = vm.createContext({ Map });
  vm.runInContext(stueck + "\nglobalThis.T = { REITER, menueGruppen, menuePunkt };", ctx);
  // Diese Reiter hängen shk.js, karte.js, akquise.js, freigaben.js und kontakte.js selbst ein
  ctx.T.REITER.push(["Test", [["freigaben", "Freigaben", "glocke"], ["akquise", "Akquise heute", "ziel"], ["shk", "SHK", "h"], ["karte", "Karte", "k"], ["kontakte", "Kontakte", "p"], ...mehr]]);
  return ctx.T;
}
const punkte = (T) => T.menueGruppen().flatMap(([, l]) => [...l]);

test("11 Einträge, alle 18 Ansichten genau einmal", () => {
  const T = neu(), p = punkte(T), alle = p.flatMap((x) => [...x.unter].map(([k]) => k));
  assert.equal(p.length, 11);
  assert.equal(alle.length, 18);
  assert.deepEqual([...alle].sort(), [...T.REITER.flatMap(([, l]) => [...l].map(([k]) => k))].sort());
});
test("Unteransicht gehört zum richtigen Menüpunkt", () => {
  const T = neu();
  assert.equal(T.menuePunkt("karte").t, "Akquise");
  assert.equal(T.menuePunkt("heizlast").k, "projekte");
  assert.equal(T.menuePunkt("gibtsnicht"), undefined);
});
test("Neuer Reiter ohne festen Platz erscheint unter „Weitere“", () => {
  const g = neu([["neu", "Neuer Bereich", "x"]]).menueGruppen();
  assert.equal(g.at(-1)[0], "Weitere");
  assert.equal(g.at(-1)[1][0].k, "neu");
});
