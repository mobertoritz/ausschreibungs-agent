// Tests für „Büros anrufen, Mail danach“ (public/anruf.js) und das Zählen in „Akquise heute“
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function laden() {
  const stub = { appendChild() {}, set textContent(v) {} };
  const ctx = {
    console, Math, Date, JSON, Object, Set, Map, Promise, String, Number, RegExp, parseInt, Array, Error,
    document: { createElement: () => stub, head: stub, documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} },
    window: { addEventListener() {}, removeEventListener() {} }, localStorage: { getItem: () => null },
  };
  ctx.window.ICON = {};
  vm.createContext(ctx);
  vm.runInContext(`
    const S = { plz: {}, einst: {}, heimat: null, bueros: [], treffer: [], suche: "", bStatus: "Alle" };
    const REITER = [["Akquise", [["bueros", "Büros", "x"]]]]; const REITER_NAME = {};
    const BUERO_STATUS = ["Neu", "Brief geplant", "Brief geschickt", "2. Brief geschickt", "Gespräch", "Antwort erhalten", "Kunde", "Kein Bedarf", "Kein Interesse / Sperre"];
    var inhalt = () => {}, render = () => {}, schliesseDetail = () => {}, bDetail = () => {}, gefilterteBueros = () => S.bueros;
    const heute = () => new Date(2026, 11, 18); // Freitag
    const iso = (d) => d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : "";
    const de = (d) => d ? d.toLocaleDateString("de-DE") : "";
    const datum = (s) => { const m = String(s || "").match(/^(\\d{4})-(\\d{2})-(\\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
    const plusTage = (n) => { const d = heute(); d.setDate(d.getDate() + n); return d; };
    const findeOrt = () => null; const speichere = async () => ({ ok: true }); const toast = () => {};
    const $ = () => null; const esc = (t) => String(t ?? "");
    const leistungFuer = (b) => { const t = String(b.leistung || "").toLowerCase(); return t.includes("entw") ? "Entwässerung" : t.includes("heiz") ? "Heizlast" : t.includes("bim") ? "BIM" : null; };
  ` + fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8").match(/function mailGruss[\s\S]*?\n\}\n/)[0]
    + fs.readFileSync(new URL("../public/shk.js", import.meta.url), "utf8")
    + fs.readFileSync(new URL("../public/akquise.js", import.meta.url), "utf8")
    + fs.readFileSync(new URL("../public/anruf.js", import.meta.url), "utf8") + `
    globalThis.T = { bAnrufErgebnis, bAnrufQueue, bAnrufMail, bVersuche, bNochmal, akqAktivitaeten, akqPlan, S };`, ctx);
  return ctx.T;
}
const tag = (d) => new Date(d).toISOString().slice(0, 10);
const A = { name: "Mo Muster", firma: "BIM und CAD", telefon: "0123 456", mail: "info@bimundcad.de", web: "bimundcad.de" };

test("Erreicht – Interesse: Status Gespräch, Wiedervorlage in einer Woche", () => {
  const T = laden();
  const [f, text] = T.bAnrufErgebnis({ status: "Neu", verlauf: [] }, "interesse", "Herr Meier, Projekte im Frühjahr");
  assert.equal(f.status, "Gespräch");
  assert.equal(f.wiedervorlage, "2026-12-28"); // 7 Tage später wäre Weihnachten, also der nächste Werktag
  assert.match(text, /^Anruf: erreicht, Interesse/);
  assert.match(text, /Status: Neu → Gespräch/);
  assert.match(f.notiz, /Anruf: Herr Meier/);
});

test("Nicht erreicht: bleibt anrufbar, nächster Werktag, ab dem 3. Versuch eine Woche", () => {
  const T = laden();
  const b = { status: "Neu", verlauf: [] };
  const [f1, t1] = T.bAnrufErgebnis(b, "nicht", "");
  assert.equal(f1.status, undefined); // Status bleibt
  assert.equal(f1.wiedervorlage, "2026-12-21"); // Freitag → Montag
  assert.match(t1, /nicht erreicht \(1\. Versuch\)/);
  b.verlauf = [["17.12.2026, 09:00", "Anruf: nicht erreicht (1. Versuch), nochmal anrufen"], ["18.12.2026, 09:00", "Anruf: nicht erreicht (2. Versuch), nochmal anrufen"]];
  assert.equal(T.bVersuche(b), 2);
  assert.equal(T.bNochmal(b), true);
  const [f3, t3] = T.bAnrufErgebnis(b, "nicht", "");
  assert.equal(f3.wiedervorlage, "2026-12-28");
  assert.match(t3, /3\. Versuch/);
});

test("Kein Bedarf: keine Mail, ruht ohne Wiedervorlage und fällt aus der Anrufliste", () => {
  const T = laden();
  const b = { id: "x", name: "X", telefon: "01", status: "Brief geschickt", verlauf: [] };
  const [f, text] = T.bAnrufErgebnis(b, "kein", "");
  assert.equal(f.status, "Kein Bedarf"); assert.equal(f.wiedervorlage, "");
  assert.match(text, /kein Bedarf – keine Mail/);
  Object.assign(b, f);
  assert.equal(T.bAnrufQueue([b]).length, 0);
  assert.throws(() => T.bAnrufErgebnis(b, "quatsch", ""));
});

test("Anrufliste: nur mit Telefon, fällig; Nochmal-anrufen-Fälle zuerst, dann Gewinner", () => {
  const T = laden();
  const h = new Date(2026, 11, 18);
  const liste = [
    { id: "a", name: "Anton", telefon: "01", status: "Neu", verlauf: [] },
    { id: "g", name: "Gewinner GmbH", telefon: "02", status: "Neu", verlauf: [], herkunft: [{ titel: "Los 3 Schule" }] },
    { id: "n", name: "Nochmal KG", telefon: "03", status: "Neu", wv_d: new Date(2026, 11, 18), verlauf: [["17.12.2026, 09:00", "Anruf: nicht erreicht (1. Versuch), nochmal anrufen"]] },
    { id: "s", name: "Später", telefon: "04", status: "Neu", wv_d: new Date(2026, 11, 22), verlauf: [] },
    { id: "o", name: "Ohne Telefon", telefon: "", status: "Neu", verlauf: [] },
    { id: "k", name: "Gesperrt", telefon: "05", status: "Kein Interesse / Sperre", verlauf: [] },
  ];
  assert.deepEqual(T.bAnrufQueue(liste, h).map((b) => b.id), ["n", "g", "a"]);
  // Nach einem erfolgreichen Gespräch ist es kein Nochmal-Fall mehr
  const n = liste[2];
  n.verlauf.push(["18.12.2026, 10:00", "Anruf: erreicht, Interesse – Mail mit Bezug auf das Telefonat"]);
  assert.equal(T.bNochmal(n), false);
});

test("Folge-Mail bezieht sich auf das Telefonat und erwähnt kein Los", () => {
  const T = laden();
  const b = { name: "Ing.-Büro Beispiel", leistung: "Entwässerung", herkunft: [{ titel: "Los 2: Kanalsanierung Musterstadt" }], bezug: "Sie haben den Zuschlag für „Los 2“ erhalten." };
  const m = T.bAnrufMail(b, A, "Frau Schmidt");
  assert.match(m.text, /^Guten Tag Frau Schmidt,/);
  assert.match(m.text, /Telefonat/);
  assert.match(m.betreff, /Telefonat/);
  assert.match(m.text, /DIN 1986-100/);
  assert.match(m.text, /BIM und CAD/);
  for (const t of [m.text, m.betreff]) {
    assert.doesNotMatch(t, /Los|Zuschlag|Kanalsanierung|Ausschreibung|Glückwunsch/);
  }
  // Ohne bekannte Leistung: allgemeiner Text
  const m2 = T.bAnrufMail({ name: "Y" }, A, "");
  assert.match(m2.text, /^Guten Tag,/);
  assert.match(m2.text, /Entwässerungsgesuchen, Heizlastberechnungen/);
  for (const l of ["Heizlast", "BIM"]) assert.match(T.bAnrufMail({ leistung: l }, A, "").text, l === "BIM" ? /Attribute/ : /DIN EN 12831-1/);
});

test("Akquise heute zählt Büro-Anrufe und plant Büros zum Anrufen statt Brief", () => {
  const T = laden();
  const bueros = [{ name: "B", verlauf: [
    ["18.12.2026, 08:10", "Anruf: nicht erreicht (1. Versuch), nochmal anrufen"],
    ["18.12.2026, 09:15", "Anruf: erreicht, Interesse – Mail mit Bezug auf das Telefonat; Status: Neu → Gespräch"],
    ["18.12.2026, 09:30", "Anruf: erreicht, kein Bedarf – keine Mail; Status: Neu → Kein Bedarf"],
  ] }];
  const akt = T.akqAktivitaeten([], bueros);
  const zahl = (art) => akt.filter((a) => a.art === art).length;
  assert.equal(zahl("anruf"), 3); assert.equal(zahl("erreicht"), 2); assert.equal(zahl("interesse"), 1);
  T.S.bueros = [
    { id: "t", name: "Mit Tel", telefon: "01", status: "Neu", verlauf: [] },
    { id: "o", name: "Ohne Tel", telefon: "", status: "Brief geplant", strasse: "x", ort: "y", verlauf: [] },
    { id: "w", name: "Warm", telefon: "02", status: "Gespräch", wv_d: new Date(2026, 11, 17), verlauf: [] },
  ];
  const p = T.akqPlan();
  assert.deepEqual(p.anrufeBuero.map((b) => b.id), ["t"]);
  assert.deepEqual(p.briefeBuero.map((b) => b.id), ["o"]);
  assert.ok(p.warm.some((x) => x.id === "w"));
});
