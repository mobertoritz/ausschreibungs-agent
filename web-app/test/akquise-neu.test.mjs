// Tests für die neue Akquise-Seite: Bereiche, eine Anrufliste, Chancen je Firma, Quellen, Feiertage, Suche nach Telefonnummer
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const lies = (f) => fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
function laden() {
  const stub = { appendChild() {}, set textContent(v) {}, style: {}, dataset: {}, classList: { add() {}, remove() {} } };
  const ctx = {
    console, Math, Date, JSON, Object, Set, Map, Promise, String, Number, RegExp, parseInt, Array,
    document: { createElement: () => stub, head: stub, documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} },
    window: { addEventListener() {}, removeEventListener() {}, ICON: {} }, localStorage: { getItem: () => null },
  };
  vm.createContext(ctx);
  const pro = lies("pro.js"), nummer = pro.match(/^const nurNummer = .*$/m)[0];
  vm.runInContext(`
    const S = { plz: {}, einst: {}, heimat: null, bueros: [], treffer: [], suche: "" };
    const REITER = [["Akquise", [["bueros", "Büros", "x"]]]]; const REITER_NAME = {};
    var inhalt = () => {}, render = () => {}, schliesseDetail = () => {}, bDetail = () => "", gefilterteBueros = () => [];
    const BUERO_AKTIV = ["Brief geschickt", "Gespräch"];
    const heute = () => new Date(2026, 11, 14);
    const iso = (d) => d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : "";
    const de = (d) => d ? iso(d) : ""; const tageText = (d) => iso(d);
    const datum = (s) => { const m = String(s || "").match(/^(\\d{4})-(\\d{2})-(\\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
    const plusTage = (n) => { const d = heute(); d.setDate(d.getDate() + n); return d; };
    const bueroId = (n) => String(n).toLowerCase().replace(/ gmbh$/, "");
    const findeOrt = () => null; const speichere = async () => ({ ok: true }); const toast = () => {};
    const $ = () => null; const esc = (t) => String(t ?? "");
  ` + lies("shk.js") + lies("akquise.js") + lies("anruf.js") + nummer + `
    globalThis.T = { akqTrefferBereich, akqBueroBereiche, akqPasst, akqPlan, akqAnrufe, akqChancen, akqQuellen, akqBueroScore, akqBeruf, shkFeiertag, shkWerktag, nurNummer, SHK, S };`, ctx);
  return ctx.T;
}
const gleich = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

test("Bereich: Feld vom Agenten geht vor, sonst nach Fachgebiet; Entwässerung gehört zu BIM und CAD", () => {
  const T = laden();
  assert.equal(T.akqTrefferBereich({ bereich: "bim", fachgebiet: "heizlast" }), "bim");
  assert.equal(T.akqTrefferBereich({ fachgebiet: "heizlast" }), "heizlast");
  assert.equal(T.akqTrefferBereich({ fachgebiet: "entwaesserung" }), "bim");
  gleich(T.akqBueroBereiche({ leistung: "Heizlast, BIM/CAD" }), ["heizlast", "bim"]);
  gleich(T.akqBueroBereiche({ herkunft: [{ fachgebiet: "heizlast" }] }), ["heizlast"]);
  gleich(T.akqBueroBereiche({}), ["bim"]);
  gleich(T.akqBueroBereiche({ bereich: "bim", leistung: "Architektur" }), ["bim"]);
  gleich(T.akqBueroBereiche({ bereich: "bim", leistung: "TGA-Planung" }), ["bim", "heizlast"]); // TGA braucht auch Heizlast
  gleich(T.akqBueroBereiche({ bereich: "heizlast" }), ["heizlast"]);
  assert.ok(T.akqBueroScore({ status: "Neu", leistung: "TGA-Planung" }).punkte > T.akqBueroScore({ status: "Neu", leistung: "Architektur" }).punkte);
  assert.equal(T.akqPasst(T.akqTrefferBereich({ fachgebiet: "eigen" }), "heizlast"), true); // unbekannt: überall sichtbar
});

test("Eine Anrufliste: Wartende zuerst, danach Betriebe und Büros nach Punkten; Umschalter trennt sauber", () => {
  const T = laden();
  T.SHK.liste = [{ id: "s1", name: "Nah", telefon: "1", status: "Neu", km: 5, verlauf: [] }];
  T.S.bueros = [
    { id: "b1", name: "Gewinner", telefon: "2", status: "Neu", km: 5, herkunft: [{ fachgebiet: "bim" }], verlauf: [] },
    { id: "b2", name: "Wartet", telefon: "3", status: "Gespräch", wv_d: new Date(2026, 11, 11), wvfaellig: true, leistung: "BIM", verlauf: [] },
    { id: "b3", name: "Ohne Nummer", telefon: "", status: "Neu", leistung: "BIM", verlauf: [] },
  ];
  const alle = T.akqAnrufe(T.akqPlan());
  assert.equal(alle[0].id, "b2"); assert.equal(alle[0].seit, "seit 3 Tagen dran");
  gleich(alle.map((x) => x.id).sort(), ["b1", "b2", "s1"]);
  gleich(T.akqAnrufe(T.akqPlan("heizlast")).map((x) => x.id), ["s1"]);
  gleich(T.akqAnrufe(T.akqPlan("bim")).map((x) => x.id), ["b2", "b1"]);
  assert.match(alle.find((x) => x.id === "b1").warum, /gewonnen/);
});

test("Neue Chancen: Gesuche oben, gleiche Firma nur einmal, Absagen und Gelesenes nicht", () => {
  const T = laden();
  const z = (id, gewinner, mehr) => ({ id, art: "Zuschlag", gewinner, titel: id, fachgebiet: "bim", punkte: 5, status: "Neu", ...mehr });
  const c = T.akqChancen([z("a", "Alpha GmbH"), z("b", "alpha", { punkte: 9 }), z("c", "Nein GmbH"), z("d", "Gelesen", { gelesen: 1 }),
    { id: "g", art: "Gesuch", titel: "Suche Zeichner", fachgebiet: "bim", status: "Neu", gelesen: 1 }, z("h", "Heiz", { fachgebiet: "heizlast" })],
    [{ id: "nein", status: "Kein Bedarf" }], "bim");
  gleich(c.map((x) => x.d.id), ["g", "b"]);
  assert.equal(c[1].alle.length, 2);
});

test("Quellen: mehrere mit + zählen einzeln, genutzt = bearbeitet oder als Büro angelegt", () => {
  const T = laden();
  const t = [{ quelle: "TED + Jobbörse", gefunden: "2026-12-10", fachgebiet: "bim", status: "Interessant" },
    { quelle: "TED", gefunden: "2026-12-10", fachgebiet: "bim", status: "Neu", art: "Zuschlag", gewinner: "Alpha GmbH" },
    { quelle: "TED", gefunden: "2026-12-10", fachgebiet: "bim", status: "Passt nicht" }, { quelle: "TED", gefunden: "2026-10-01", fachgebiet: "bim" }];
  gleich(T.akqQuellen(t, [{ id: "alpha" }], "bim", "2026-11-15"), [{ quelle: "TED", n: 3, genutzt: 2 }, { quelle: "Jobbörse", n: 1, genutzt: 1 }]);
});

test("Feiertage in NRW: fest, nach Ostern und zwischen den Jahren", () => {
  const T = laden(), f = (j, m, t) => T.shkFeiertag(new Date(j, m - 1, t));
  assert.equal(f(2026, 12, 24), "Heiligabend");
  assert.equal(f(2027, 3, 26), "Karfreitag"); assert.equal(f(2027, 3, 29), "Ostermontag"); // Ostern 28.3.2027
  assert.equal(f(2026, 5, 14), "Christi Himmelfahrt"); assert.equal(f(2026, 6, 4), "Fronleichnam"); // Ostern 5.4.2026
  assert.equal(f(2027, 12, 28), ""); assert.equal(f(2026, 12, 14), "");
  const d = T.shkWerktag(10); // 24.12. (Do) → 28.12. (Mo)
  assert.equal(`${d.getDate()}.${d.getMonth() + 1}`, "28.12");
});

test("Telefonnummern in jeder Schreibweise sind gleich", () => {
  const T = laden();
  for (const n of ["+49 212 1234-56", "0049 (0)212 123456", "0212/123456", "+49 (0) 212 123456"]) assert.equal(T.nurNummer(n), "0212123456", n);
  assert.equal(T.nurNummer(null), "");
});

test("Firmen mit Stellenanzeige: stehen auf der Anrufliste mit Grund, je Firma einmal, auch ohne Nummer", () => {
  const T = laden();
  const j = (id, auftraggeber, mehr) => ({ id: "bim|job:" + id, art: "Stellenanzeige", auftraggeber, titel: "BIM Modeller (m/w/d)", fachgebiet: "bim", gefunden: "2026-12-10", status: "Neu", km: 10, ...mehr });
  T.S.treffer = [j(1, "Alpha GmbH"), j(2, "Alpha GmbH"), j(3, "Heiz", { fachgebiet: "heizlast" }), j(4, "Alt", { gefunden: "2026-09-01" }),
    j(5, "Nein", { status: "Passt nicht" }), j(6, "Kennt"), j(7, "Gesperrt")];
  T.S.bueros = [{ id: "kennt", name: "Kennt", km: 10, telefon: "5", status: "Neu", leistung: "BIM", herkunft: [{ id: "bim|job:6" }], verlauf: [] },
    { id: "gesperrt", name: "Gesperrt", telefon: "6", status: "Kein Bedarf", leistung: "BIM", verlauf: [] },
    { id: "ohne", name: "Ohne", telefon: "", status: "Neu", leistung: "BIM", verlauf: [] }];
  const plan = T.akqPlan("bim"), l = T.akqAnrufe(plan);
  gleich(l.map((x) => [x.name, x.typ]), [["Kennt", "buero"], ["Alpha GmbH", "stelle"]]); // mit Nummer zuerst
  assert.ok(l.every((x) => /sucht gerade Leute/.test(x.warum) && !/gewonnen/.test(x.warum)));
  assert.equal(l[1].b.stellen.length, 2); assert.equal(l[1].tel, "");
  gleich(plan.neu, []); // nicht doppelt unter „Neue Chancen“
  gleich(plan.ohneTel.map((b) => b.id), ["ohne"]); // geht nicht mehr verloren
  gleich(T.akqAnrufe(T.akqPlan("heizlast")).map((x) => x.name), ["Heiz"]);
});

test("Berufsbezeichnung aus der Anzeige lässt sich vorlesen", () => {
  const T = laden();
  assert.equal(T.akqBeruf("Technischen Systemplaner/  Zeichner  (m/w/d) TGA"), "Technischen Systemplaner/ Zeichner TGA");
  assert.equal(T.akqBeruf("Ingenieur\\*in (m/w/d) der Fachrichtung HLS"), "Ingenieur*in der Fachrichtung HLS");
  assert.equal(T.akqBeruf("BIM Modeller Brückenbau (gn)"), "BIM Modeller Brückenbau");
});
