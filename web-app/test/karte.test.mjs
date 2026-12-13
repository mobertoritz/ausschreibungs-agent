// Tests für den Reiter „Karte“ (public/karte.js): Kalenderwochen, Gebietszuordnung, Wochenplan
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function laden(plz, einst = {}) {
  const stub = { appendChild() {}, set textContent(v) {} };
  const ctx = {
    console, Math, Date, JSON, Object, Set, Map, Promise, Int16Array, String, Number,
    document: { createElement: () => stub, head: stub, documentElement: { dataset: {} }, querySelector: () => null },
    window: {}, localStorage: { getItem: () => null },
  };
  vm.createContext(ctx);
  vm.runInContext(`
    const S = { plz: ${JSON.stringify(plz)}, einst: ${JSON.stringify(einst)}, heimat: [51.14, 7.22], bueros: [], treffer: [] };
    const REITER = [["Akquise", [["bueros", "Büros", "x"]]]]; const REITER_NAME = {};
    var inhalt = () => {}, render = () => {}, schliesseDetail = () => {};
    const heute = () => { const d = new Date(2026, 11, 13); return d; };
    const iso = (d) => d.toISOString().slice(0, 10);
    function km(a, b) { // wie in app.js
      const r = Math.PI / 180, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r;
      const h = Math.sin(dla / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlo / 2) ** 2;
      return Math.round(6371 * 2 * Math.asin(Math.sqrt(h))); }
    const speichere = async () => ({ ok: true }); const toast = () => {};
    const $ = () => null; const esc = (t) => String(t);
  ` + fs.readFileSync(new URL("../public/karte.js", import.meta.url), "utf8") + `
    globalThis.T = { kaKw, kaKwPlus, kaGebietBei, kaVorschlag, kaFreieWoche, kaGebieteLaden, kaInfo, KA, REITER };`, ctx);
  return ctx.T;
}

const PLZ = {
  "42929": [51.14, 7.22, "Wermelskirchen", "Nordrhein-Westfalen"],
  "42103": [51.26, 7.15, "Wuppertal", "Nordrhein-Westfalen"],
  "51373": [51.03, 6.98, "Leverkusen", "Nordrhein-Westfalen"],
  "50667": [50.94, 6.96, "Köln", "Nordrhein-Westfalen"],
  "10115": [52.53, 13.38, "Berlin", "Berlin"],
  "80331": [48.14, 11.57, "München", "Bayern"],
};

test("Kalenderwoche nach ISO 8601", () => {
  const T = laden(PLZ);
  assert.equal(T.kaKw(new Date(2026, 11, 13)), "2026-W50");
  assert.equal(T.kaKw(new Date(2027, 0, 1)), "2026-W53");   // 1.1.2027 ist ein Freitag → KW 53 von 2026
  assert.equal(T.kaKw(new Date(2027, 0, 4)), "2027-W01");
  assert.equal(T.kaKwPlus("2026-W52", 1), "2026-W53");
  assert.equal(T.kaKwPlus("2026-W53", 1), "2027-W01");
});

test("Punkt gehört zum Gebiet der nächsten Postleitzahl", () => {
  const T = laden(PLZ);
  assert.equal(T.kaGebietBei(51.15, 7.2), 42);
  assert.equal(T.kaGebietBei(52.5, 13.4), 10);
  assert.equal(T.kaGebietBei(48.2, 11.6), 80);
  assert.equal(T.kaGebietBei(50.95, 6.95), 50);
});

test("Reiter Karte hängt sich unter Akquise ein", () => {
  const T = laden(PLZ);
  assert.ok(T.REITER[0][1].some(([k]) => k === "karte"));
});

test("Wochenplan: nächste offene Gebiete vom Standort aus, belegte Wochen überspringen", () => {
  const T = laden(PLZ, { karte_gebiete: JSON.stringify({ "42": { status: "Geplant", kw: "2026-W50" }, "51": { status: "Erledigt" } }) });
  T.kaGebieteLaden(); T.kaInfo();
  assert.deepEqual([...T.kaVorschlag(2)], ["50", "10"]); // 42 geplant, 51 erledigt
  assert.equal(T.kaFreieWoche(), "2026-W51");
});
