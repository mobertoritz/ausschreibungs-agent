// Tests: Betriebe aus OpenStreetMap (src/shk-osm.js) und Anrufliste (public/shk.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { osmAbfrage, osmZuBetrieb, osmAuswerten, osmUebernehmen, OSM_SERVER } from "../src/shk-osm.js";
import { shkApi } from "../src/shk.js";

const WK = [51.139, 7.217];
const el = (id, tags, lat = 51.15, lon = 7.2, type = "node") => ({ type, id, lat, lon, tags });
const BEISPIEL = { elements: [
  el(1, { craft: "hvac", name: "Muster Haustechnik GmbH", "addr:street": "Hauptstr.", "addr:housenumber": "5", "addr:postcode": "42929", "addr:city": "Wermelskirchen", phone: "+49 2196 1234", email: "info@muster.de", website: "https://www.muster.de/" }),
  el(2, { craft: "plumber", name: "Weit Weg Sanitär", "contact:phone": "0221 999", "addr:city": "Köln" }, 50.94, 6.96),
  el(3, { craft: "heating_engineer", name: "Muster Haustechnik", phone: "02196 1" }, 51.2, 7.3), // doppelt (Rechtsform)
  el(4, { craft: "hvac", name: "Ohne Kontakt" }),                                                   // weder Telefon noch Adresse
  el(5, { craft: "plumber", name: "Alt", phone: "1", disused: "yes" }),
  { type: "way", id: 6, center: { lat: 51.14, lon: 7.22 }, tags: { craft: "plumber;hvac", name: "Nah Dran KG", "addr:street": "Weg", "addr:housenumber": "1", "addr:postcode": "42929", "addr:city": "Wermelskirchen", email: "kaputt@", phone: "02196 2" } },
] };

test("Abfrage: Handwerke, Umkreis in Metern, begrenzt", () => {
  const q = osmAbfrage(51.1, 7.2, 80);
  assert.match(q, /around:80000,51.1,7.2/);
  assert.match(q, /hvac\|plumber\|heating_engineer/);
  assert.match(q, /out center tags/);
  assert.match(osmAbfrage(51, 7, 9999), /around:300000/);
  assert.ok(OSM_SERVER.every((u) => u.includes("overpass-api.de")), "nur der deutsche FOSSGIS-Server");
});

test("Element → Betrieb mit Firmendaten und Quelle", () => {
  const b = osmZuBetrieb(BEISPIEL.elements[0], WK);
  assert.equal(b.name, "Muster Haustechnik GmbH");
  assert.equal(b.strasse, "Hauptstr. 5");
  assert.equal(b.ort, "42929 Wermelskirchen");
  assert.equal(b.telefon, "+49 2196 1234");
  assert.equal(b.mail, "info@muster.de");
  assert.equal(b.web, "www.muster.de");
  assert.equal(b.quelle, "OpenStreetMap");
  assert.equal(b.quelle_url, "https://www.openstreetmap.org/node/1");
  assert.ok(b.km > 0 && b.km < 3);
  assert.equal(osmZuBetrieb(BEISPIEL.elements[3], WK), null);
  assert.equal(osmZuBetrieb(BEISPIEL.elements[4], WK), null);
  const w = osmZuBetrieb(BEISPIEL.elements[5], WK);
  assert.equal(w.mail, "", "kaputte Mail wird verworfen");
  assert.equal(w.schwerpunkt, "Sanitär, Heizung, Lüftung, Klima");
});

test("Auswerten: doppelte raus, nächste zuerst", () => {
  const l = osmAuswerten(BEISPIEL, WK);
  assert.deepEqual(l.map((b) => b.name), ["Nah Dran KG", "Muster Haustechnik GmbH", "Weit Weg Sanitär"]);
});

function fakeDb(vorhanden = []) {
  const ids = new Set(vorhanden), eingefuegt = [];
  const stmt = (sql) => ({
    sql, args: [], bind(...a) { this.args = a; return this; },
    async all() { return { results: [...ids].map((id) => ({ id })) }; },
    async first() { return null; }, async run() { return { meta: { changes: 1 } }; },
  });
  return { eingefuegt, DB: { prepare: stmt, async batch(s) { for (const x of s) if (x.sql.startsWith("INSERT INTO shk_betriebe")) { eingefuegt.push(x.args); ids.add(x.args[0]); } return []; } } };
}

test("Übernehmen: zweiter Server als Ersatz, max, Vorhandene zählen nicht", async () => {
  const env = fakeDb(["weit weg sanitär"]);
  const aufrufe = [];
  const abruf = async (url, o) => {
    aufrufe.push(url);
    assert.match(decodeURIComponent(o.body), /around:50000/);
    if (url === OSM_SERVER[0]) return { ok: false, status: 504 };
    return { ok: true, json: async () => BEISPIEL };
  };
  let uebergeben = null;
  const r = await osmUebernehmen(env, { lat: WK[0], lon: WK[1], km: 50, max: 1 }, async (_, l) => { uebergeben = l; return { neu: l.length }; }, abruf);
  assert.equal(aufrufe.length, 2);
  assert.equal(r.neu, 1);
  assert.deepEqual(uebergeben.map((b) => b.name), ["Nah Dran KG"]);
  assert.ok(!("km" in uebergeben[0]), "km wird nicht gespeichert");
});

test("Route POST /shk/osm legt neue Betriebe an", async () => {
  const env = fakeDb(["weit weg sanitär"]);
  const alt = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => BEISPIEL });
  try {
    const r = await shkApi(env, "/shk/osm", "POST", { lat: WK[0], lon: WK[1], km: 80, max: 1000 });
    assert.equal(r.ok, true);
    assert.equal(r.gefunden, 3);
    assert.equal(r.schon_da, 1);
    assert.equal(r.neu, 2);
    assert.deepEqual(env.eingefuegt.map((a) => a[0]), ["nah dran", "muster haustechnik"]);
    globalThis.fetch = async () => { throw new Error("offline"); };
    const f = await shkApi(env, "/shk/osm", "POST", {});
    assert.equal(f.ok, false);
    assert.match(f.fehler, /nicht erreichbar/);
  } finally { globalThis.fetch = alt; }
});

// --- Anrufliste im Browser-Code ---
function oberflaeche() {
  const stub = { appendChild() {}, set textContent(v) {} };
  const ctx = { console, Math, Date, JSON, Object, Set, Map, Promise, String, Number, Array,
    document: { createElement: () => stub, head: stub, querySelector: () => null }, window: { addEventListener() {}, removeEventListener() {} } };
  vm.createContext(ctx);
  vm.runInContext(`
    const S = { suche: "", heimat: null, einst: {} };
    const REITER = [["Akquise", [["bueros", "Büros", "x"]]]]; const REITER_NAME = {};
    var inhalt = () => {}, render = () => {}, schliesseDetail = () => {};
    const heute = () => new Date(2026, 11, 11); // Freitag
    const plusTage = (n) => { const d = heute(); d.setDate(d.getDate() + n); return d; };
    const iso = (d) => d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : "";
    const de = (d) => d ? d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
    function datum(s) { if (!s) return null; const [y, m, t] = String(s).split("-").map(Number); return new Date(y, m - 1, t); }
    const $ = () => null; const esc = (t) => String(t); const toast = () => {};
  ` + fs.readFileSync(new URL("../public/shk.js", import.meta.url), "utf8") + `
    globalThis.T = { shkAnrufQueue, shkAnrufErgebnis, shkWerktag, SHK_STATUS };`, ctx);
  return ctx.T;
}

test("Anrufliste: nur mit Telefon, nicht gesperrt, WV fällig, vereinbarter Rückruf vor neuen, dann nächste zuerst", () => {
  const T = oberflaeche();
  const d = (s) => { const [y, m, t] = s.split("-").map(Number); return new Date(y, m - 1, t); };
  const l = [
    { name: "B", telefon: "1", status: "Neu", km: 20 },
    { name: "A", telefon: "1", status: "Neu", km: 5 },
    { name: "ohne Tel", telefon: "", status: "Neu", km: 1 },
    { name: "gesperrt", telefon: "1", status: "Kein Interesse / Sperre", km: 1 },
    { name: "später dran", telefon: "1", status: "Angerufen", km: 1, wv_d: d("2026-12-20") },
    { name: "fällig", telefon: "1", status: "Angerufen", km: 30, wv_d: d("2026-12-10") },
  ];
  assert.deepEqual(T.shkAnrufQueue(l).map((b) => b.name), ["fällig", "A", "B"]);
});

test("Anruf-Ergebnisse: Status, Wiedervorlage, Kommentar in Notiz und Verlauf", () => {
  const T = oberflaeche();
  assert.ok(T.SHK_STATUS.includes("Angerufen"));
  assert.equal(T.shkWerktag(1).getDay(), 1, "Freitag + 1 → Montag");
  const b = { notiz: "alt", verlauf: [] };
  let [f, v] = T.shkAnrufErgebnis(b, "kein", "rechnet selbst");
  assert.equal(f.status, "Kein Interesse / Sperre");
  assert.match(v, /^Anruf: kein Interesse.*rechnet selbst$/);
  assert.match(f.notiz, /^alt\n11\.12\.2026 Anruf: rechnet selbst$/);
  [f, v] = T.shkAnrufErgebnis(b, "nachhaken", "", "2027-01-08");
  assert.deepEqual([f.status, f.wiedervorlage, "notiz" in f], ["Angerufen", "2027-01-08", false]);
  assert.match(v, /08\.01\.2027/);
  [f] = T.shkAnrufErgebnis(b, "interessiert", "");
  assert.deepEqual([f.status, f.einwand], ["Gespräch", "Interesse"]);
  [f, v] = T.shkAnrufErgebnis(b, "nicht", "");
  assert.equal(f.wiedervorlage, "2026-12-14");
  assert.match(v, /1\. Versuch/);
  const oft = { verlauf: [["", "Anruf: nicht erreicht"], ["", "Anruf: nicht erreicht"]] };
  [f, v] = T.shkAnrufErgebnis(oft, "nicht", "");
  assert.equal(f.wiedervorlage, "2026-12-18", "ab dem 3. Versuch eine Woche Pause");
  [f] = T.shkAnrufErgebnis(b, "spaeter", "");
  assert.equal(f.status, "Später");
});
