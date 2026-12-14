// Tests für „Akquise heute“ (public/akquise.js) und den Lead-Score in public/shk.js
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function laden(einst = {}) {
  const stub = { appendChild() {}, set textContent(v) {} };
  const ctx = {
    console, Math, Date, JSON, Object, Set, Map, Promise, String, Number, RegExp, parseInt, Array,
    document: { createElement: () => stub, head: stub, documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} },
    window: { addEventListener() {}, removeEventListener() {} }, localStorage: { getItem: () => null },
  };
  ctx.window.ICON = {};
  vm.createContext(ctx);
  vm.runInContext(`
    const S = { plz: {}, einst: ${JSON.stringify(einst)}, heimat: null, bueros: [], treffer: [], suche: "" };
    const REITER = [["Akquise", [["bueros", "Büros", "x"]]]]; const REITER_NAME = {};
    var inhalt = () => {}, render = () => {}, schliesseDetail = () => {};
    const heute = () => new Date(2026, 11, 14); // Montag
    const iso = (d) => d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : "";
    const de = (d) => d ? d.toLocaleDateString("de-DE") : "";
    const datum = (s) => { const m = String(s || "").match(/^(\\d{4})-(\\d{2})-(\\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
    const plusTage = (n) => { const d = heute(); d.setDate(d.getDate() + n); return d; };
    const findeOrt = () => null; const speichere = async () => ({ ok: true }); const toast = () => {};
    const $ = () => null; const esc = (t) => String(t ?? "");
  ` + fs.readFileSync(new URL("../public/shk.js", import.meta.url), "utf8")
    + fs.readFileSync(new URL("../public/akquise.js", import.meta.url), "utf8") + `
    globalThis.T = { akqFirma, akqZeit, akqAktivitaeten, akqProTag, akqSerie, akqStatistik, akqBesteZeit, akqPlan, shkScore, shkAnrufQueue, SHK, S, REITER };`, ctx);
  return ctx.T;
}

test("Zeitstempel aus Server und Browser werden gelesen", () => {
  const T = laden();
  const a = T.akqZeit("14.12.2026, 05:23"), b = T.akqZeit("4.12.2026, 16:07:12");
  assert.equal(a.getDate(), 14); assert.equal(a.getHours(), 5);
  assert.equal(b.getDate(), 4); assert.equal(b.getMonth(), 11); assert.equal(b.getHours(), 16);
  assert.equal(T.akqZeit("kaputt"), null);
});

test("Aktivitäten: Anrufe, Erreicht, Interesse, Briefe, Statuswechsel", () => {
  const T = laden();
  const shk = [{ name: "A", verlauf: [
    ["14.12.2026, 08:10", "Anruf: nicht erreicht (1. Versuch)"],
    ["14.12.2026, 09:15", "Anruf: interessiert, Mail am Telefon erlaubt; Status: Neu → Gespräch"],
    ["13.12.2026, 10:00", "Brief: SHK Erstbrief; Status: Neu → Brief 1 geschickt"],
    ["10.12.2026, 10:00", "Projekt erhalten; Status: Gespräch → Probeprojekt"],
  ] }];
  const bueros = [{ name: "B", verlauf: [["14.12.2026, 11:00", "Brief geschickt (Entwässerung)"], ["14.12.2026, 12:00", "Status: Brief geschickt → Antwort erhalten"]] }];
  const akt = T.akqAktivitaeten(shk, bueros);
  const zahl = (art) => akt.filter((a) => a.art === art).length;
  assert.equal(zahl("anruf"), 2); assert.equal(zahl("erreicht"), 1); assert.equal(zahl("interesse"), 1);
  assert.equal(zahl("brief"), 2); assert.equal(zahl("gespraech"), 1); assert.equal(zahl("probe"), 1); assert.equal(zahl("antwort"), 1);
  assert.equal(T.akqProTag(akt)["2026-12-14"], 3); // 2 Anrufe + 1 Büro-Brief
  const st = T.akqStatistik(akt, "2026-12-14");
  assert.equal(st.kontakte, 3); assert.equal(st.erreichtQuote, 0.5);
});

test("Serie zählt Werktage in Folge, Wochenende unterbricht nicht", () => {
  const T = laden();
  const p = { "2026-12-09": 10, "2026-12-10": 10, "2026-12-11": 12 }; // Mi–Fr, Sa/So frei, heute (Mo) noch nichts
  assert.equal(T.akqSerie(p, 10), 3);
  p["2026-12-14"] = 10; assert.equal(T.akqSerie(p, 10), 4);
  p["2026-12-10"] = 3; assert.equal(T.akqSerie(p, 10), 2);
  assert.equal(T.akqSerie({}, 10), 0);
});

test("Beste Anrufzeit nur mit genug Anrufen je Stunde", () => {
  const T = laden();
  const akt = [];
  for (let i = 0; i < 4; i++) akt.push({ art: "anruf", std: 7 }, { art: "erreicht", std: 7 });
  for (let i = 0; i < 4; i++) akt.push({ art: "anruf", std: 10 });
  akt.push({ art: "anruf", std: 15 }, { art: "erreicht", std: 15 });
  const z = T.akqBesteZeit(akt);
  assert.deepEqual(z.map((x) => x.std), [7, 10]);
  assert.equal(z[0].quote, 1); assert.equal(z[1].quote, 0);
});

test("Lead-Score: Interesse und Wärmepumpe vorne, ohne Telefon und Nicht-Erreichen hinten", () => {
  const T = laden();
  const warm = { name: "W", status: "Gespräch", einwand: "Interesse", telefon: "1", km: 10 };
  const wp = { name: "P", status: "Neu", schwerpunkt: "Wärmepumpen", telefon: "1", km: 10 };
  const kalt = { name: "K", status: "Neu", telefon: "1", km: 80 };
  const ohne = { name: "O", status: "Neu", km: 10 };
  const oft = { name: "N", status: "Neu", telefon: "1", km: 10, verlauf: [["", "Anruf: nicht erreicht (1. Versuch)"], ["", "Anruf: nicht erreicht (2. Versuch)"], ["", "Anruf: nicht erreicht (3. Versuch)"]] };
  const s = (b) => T.shkScore(b, new Set()).punkte;
  assert.ok(s(warm) > s(wp) && s(wp) > s(kalt) && s(kalt) > s(ohne), [s(warm), s(wp), s(kalt), s(ohne)].join());
  assert.ok(s(oft) < s({ ...oft, verlauf: [] }));
  assert.equal(s({ ...warm, status: "Kein Interesse / Sperre" }), 0);
  assert.ok(T.shkScore({ ...kalt, plz: "42929" }, new Set(["42"])).punkte > s({ ...kalt, plz: "42929" }));
  for (const b of [warm, wp, kalt, ohne, oft]) { const n = s(b); assert.ok(n >= 0 && n <= 100); }
});

test("Anrufliste sortiert nach Lead-Score, Tagesplan trennt warm und kalt", () => {
  const T = laden();
  const h = new Date(2026, 11, 14);
  T.SHK.liste = [
    { id: "a", name: "A", status: "Neu", telefon: "1", km: 50 },
    { id: "b", name: "B", status: "Neu", telefon: "1", km: 5, schwerpunkt: "Wärmepumpe" },
    { id: "c", name: "C", status: "Angerufen", telefon: "1", km: 20, wv_d: h },
    { id: "d", name: "D", status: "Brief 1 geschickt", strasse: "X 1", ort: "42929 W", wv_d: h },
    { id: "e", name: "E", status: "Kein Interesse / Sperre", telefon: "1" },
  ];
  assert.deepEqual([...T.shkAnrufQueue(T.SHK.liste).map((b) => b.id)], ["c", "b", "a"]);
  const p = T.akqPlan();
  assert.deepEqual([...p.warm.map((x) => x.id)], ["c"]);
  assert.deepEqual([...p.anrufe.map((b) => b.id)], ["b", "a"]);
  assert.deepEqual([...p.briefeShk.map((b) => b.id)], ["d"]);
});

test("Reiter wird oben in „Akquise“ eingehängt", () => {
  const T = laden();
  const akq = T.REITER.find(([g]) => g === "Akquise")[1];
  assert.equal(akq[0][0], "akquise");
  assert.ok(akq.some(([k]) => k === "shk"));
});

test("Firma hinter einem Treffer: erster Gewinner, sonst Auftraggeber", () => {
  const T = laden();
  assert.equal(T.akqFirma({ gewinner: "Büro A GmbH; Büro B", auftraggeber: "Stadt X" }), "Büro A GmbH");
  assert.equal(T.akqFirma({ auftraggeber: "Planer Y" }), "Planer Y");
  assert.equal(T.akqFirma({}), "");
});
