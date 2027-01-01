// Fragen beantworten, Fenster, Räume meiden und alle Felder aus „Eigenschaften“ im Chat. Fehlt ein neues Feld, wird der erste Test rot.
import test from "node:test";
import assert from "node:assert/strict";
import { verstehen } from "../public/cad/chat.js";
import { ausfuehren } from "../public/cad/chat-befehle.js";
import { antwortPruefen } from "../public/cad/chat-ki.js";
import { EIGENEN, FELDER } from "../public/cad/chat-felder.js";
import { eigenschaften } from "../public/cad/eigenschaften.js";
import { KATALOG } from "../public/cad/katalog.js";
import { neuesElement } from "../public/cad/modell.js";
import { szene } from "../public/cad/szene.js";
import { beispielProjekt } from "../public/cad/beispiel.js";

const tu = (satz, mehr = {}) => { const p = mehr.p || beispielProjekt(), ctx = { geschoss: "og", ki: true, vorlieben: [], tag: "2026-12-27", auswahl: [], ...mehr }, v = verstehen(satz, p, ctx); assert.ok(v && v.befehle, satz + " → " + JSON.stringify(v)); const r = ausfuehren(p, v.befehle, ctx); return { p, v, r, text: r.zeilen.map((z) => z.text).join(" "), neu: r.projekt }; };

test("Jedes Feld aus „Eigenschaften“ ist im Chat erreichbar", () => {
  const p = beispielProjekt(), da = new Set(), dazu = Object.keys(KATALOG).flatMap((art) => [{ art }, { art, werte: { norm: 900 } }]).map((x) => neuesElement("gegenstand", { geschoss: "eg", p: [2, 2], ...x }));
  dazu.push(neuesElement("text", { geschoss: "eg", p: [1, 1], text: "Hallo" })); p.elemente.push(...dazu);
  for (const e of p.elemente) for (const g of (eigenschaften(p, [e.id]) || { gruppen: [] }).gruppen) for (const f of g.felder) if (f.art !== "info" && !f.key.startsWith("merkmal:")) da.add(f.key);
  assert.ok(da.size > 30); for (const k of da) assert.ok(FELDER[k] || EIGENEN.includes(k), `Feld „${k}“ fehlt in chat-felder.js`);
  for (const k of [...Object.keys(FELDER), ...EIGENEN]) assert.ok(da.has(k), `Feld „${k}“ gibt es nicht mehr`);
});

test("Übrige Eigenschaften setzen", () => {
  const e = (x, f) => x.neu.elemente.find(f), bad = (art) => (y) => y.art === art && y.geschoss === "og";
  assert.equal(e(tu("Hersteller der Badewanne ist Kaldewei"), bad("wanne")).merkmale[0].wert, "Kaldewei");
  assert.ok(tu("Alle Innenwände 12 cm dick").neu.elemente.filter((x) => x.typ === "wand" && x.art === "innen" && x.geschoss === "og").every((x) => x.dicke === 0.12));
  assert.equal(e(tu("Raumnummer vom Bad ist 1.04"), (x) => x.typ === "raum" && x.name === "Bad").nr, "1.04");
  assert.equal(e(tu("Anschlusswert vom WC auf 2,5"), bad("wc")).werte.du, 2.5); assert.equal(e(tu("Das WC im Bad in die Vorwand einbauen"), bad("wc")).einbauWahl, "vorwand");
  assert.equal(e(tu("Waschbecken im Bad ohne Wandscheiben"), bad("waschtisch")).ohneScheiben, true); assert.match(tu("Der Abwasserstrang im Bad heißt SW 7").text, /SW 7/);
  assert.equal(e(tu("Oberkante vom Abwasserstrang im Bad auf 2,4 m"), (x) => x.typ === "strang" && x.bis != null).bis, 2.4);
  assert.match(tu("Normleistung vom Heizkörper im Bad 900 Watt").text, /900 W/);
  // Was schon eigene Befehle hat, bleibt
  assert.equal(tu("Mach die Warmwasserleitung im Bad auf DN 20").v.befehle[0].tun, "nennweite"); assert.equal(tu("Lösch das WC im Bad").v.befehle[0].tun, "loeschen");
});

test("Fragen beantwortet das Programm selbst", () => {
  assert.match(tu("Was für ein Heizkörper hängt im Kinderzimmer").text, /Typ 22.*Normleistung.*Gebraucht werden 950 W.*reicht/); assert.match(tu("Reicht der Heizkörper im Schlafzimmer für die Heizlast").text, /Das reicht/);
  const ohne = tu("Welche Räume haben keinen Heizkörper"); assert.match(ohne.text, /Erdgeschoss: Technik.*Obergeschoss: Flur/); assert.equal(ohne.neu, undefined);
  const p = beispielProjekt(), hk = p.elemente.filter((e) => e.art === "heizkoerper" && e.werte.leistung === 950)[0]; hk.werte.leistung = 3000; const klein = tu("Welche Heizkörper sind zu klein", { p }); assert.match(klein.text, /1 von 6 Heizkörpern ist zu klein.*„Kind“/); assert.equal(klein.r.naechstes[0].befehle[0].wert, "bedarf");
  assert.match(tu("Wie breit ist das Fenster in der Küche").text, /Breite 1,26 m/); assert.match(tu("Wo ist die Leitung zu dicht an der anderen").text, /keine Leitungen/);
  const q = beispielProjekt(); for (const [i, m] of ["twk", "hvl"].entries()) q.elemente.push(neuesElement("leitung", { geschoss: "og", medium: m, punkte: [[2, 2 + i * 0.05], [5, 2 + i * 0.05]] }));
  assert.match(tu("Wo liegt Kaltwasser zu nah an der Heizung", { p: q }).text, /nur 5 cm von Mitte zu Mitte/);
});

test("Fenster, ein Stück weiter, Räume meiden, Abstand kalt zu warm", () => {
  const x = tu("Setz unter jedes Fenster im Obergeschoss einen Heizkörper"), hk = (p) => p.elemente.filter((e) => e.art === "heizkoerper" && e.geschoss === "og").length; assert.equal(hk(x.neu), hk(x.p) + 4); assert.match(x.text, /schon einer/);
  const a = tu("Könntest du im Wohnzimmer den Heizkörper unter das andere Fenster hängen", { geschoss: "eg" }), wo = (p) => p.elemente.find((e) => e.art === "heizkoerper" && e.id === a.r.zeigen[0]).p; assert.notDeepEqual(wo(a.neu), wo(a.p));
  assert.match(tu("Ich hätte das Waschbecken in der Küche gern ein Stück weiter rechts", { geschoss: "eg" }).text, /10 cm nach rechts/);
  const m = tu("Das Trinkwasser soll nicht durch das Wohnzimmer laufen"); assert.match(m.neu.einstellungen.routing.trinkwasser.meiden, /Wohnen/); assert.equal(m.neu.einstellungen.routing.heizung, undefined);
  assert.equal(tu("Mach mehr Abstand zwischen Kaltwasser und Warmwasser").neu.einstellungen.routing.trinkwasser.kaltabstand, 0.3);
});

test("Nur das Abwasser zeigen: auch Beschriftung und Anschlusspunkte der anderen verschwinden", () => {
  const p = beispielProjekt(); ausfuehren(p, [], {}); const hvl = p.elemente.find((e) => e.typ === "leitung" && e.medium === "hvl" && e.geschoss === "og"), t = neuesElement("text", { geschoss: "og", bezug: hvl.id, vorlage: "DN {dn}", p: [1, 1] }); p.elemente.push(t);
  const nur = tu("Zeig mir nur das Abwasser", { p }).neu, teile = szene(nur, "og"); assert.ok(szene(p, "og").some((x) => x.e === t.id) && szene(p, "og").some((x) => x.m === "twk")); assert.ok(!teile.some((x) => x.e === t.id)); assert.ok(!teile.some((x) => x.m && !["sw", "mw", "rw", "lu"].includes(x.m)));
});

test("Dasselbe von der KI", () => {
  const p = beispielProjekt(), K = (a) => antwortPruefen({ befehle: [a] }, p, { geschoss: "og" }).befehle[0];
  assert.deepEqual(K({ tun: "setzen", art: "heizkoerper", geschoss: "OG", wohin: "fenster" }), { tun: "setzen", art: "heizkoerper", geschoss: "og", fenster: true }); assert.equal(K({ tun: "auskunft", auskunft: "teil", art: "heizkoerper", raum: "Kind" }).was, "teil");
  assert.deepEqual(K({ tun: "verlegen", medien: ["sw"], neu: true, ausser: ["Wohnen"] }).meiden, ["Wohnen"]); assert.equal(K({ tun: "eigenschaft", art: "wc", feld: "anderes", satz: "Hersteller Geberit" }).wert, "Geberit"); assert.deepEqual(K({ tun: "verschieben", art: "heizkoerper", wohin: "anderes_fenster" }).zu, { fenster: "anderes" });
});
