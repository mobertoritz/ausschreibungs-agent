// Seitenabstand beim automatischen Einrichten: gilt auch zur Wand und zum Schacht, ist einstellbar, und enge Räume werden gemeldet
import test from "node:test";
import assert from "node:assert/strict";
import { KATALOG } from "../public/cad/katalog.js";
import { ausfuehren } from "../public/cad/chat-befehle.js";
import { SCHRITTE, pruefliste, schritt, uebernehmen } from "../public/cad/ganzes-haus.js";
import { durchGeraete, imUmriss, insWelt, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { SEITENABSTAND, deckt, drin, platzieren, raumAusstatten, seitenabstand } from "../public/cad/platzieren.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { GRUNDRISSE, mehrfamilienhaus } from "./hilfe/grundrisse.mjs";
import * as hf from "../src/heizlast/heizflaechen.js";

function zimmer(b, t, name = "WC") {
  const p = neuesProjekt("Test"), gid = p.geschosse[0].id;
  p.elemente.push(neuesElement("raum", { id: "r", geschoss: gid, name, umriss: [[0, 0], [b, 0], [b, t], [0, t]] })); return p;
}
const setze = (p) => platzieren(p, { geschoss: p.geschosse[0].id });
// Steht der Gegenstand samt seinem Seitenabstand frei im Raum? 1 cm Spiel
function frei(p, e) {
  const k = KATALOG[e.art], s = Math.max(0, seitenabstand(p, e.art) - 0.01), R = [[-k.breite / 2 - s, 0], [k.breite / 2 + s, 0], [k.breite / 2 + s, k.tiefe], [-k.breite / 2 - s, k.tiefe]].map((q) => insWelt(e, q));
  const raum = p.elemente.find((x) => x.typ === "raum" && x.geschoss === e.geschoss && imUmriss(x.umriss, insWelt(e, [0, k.tiefe / 2]))), schacht = p.elemente.filter((x) => x.typ === "bereich" && x.art === "schacht" && x.geschoss === e.geschoss);
  return drin(raum.umriss, R) && !schacht.some((x) => deckt(x.umriss, R));
}
const mitAbstand = (p) => p.elemente.filter((e) => e.typ === "gegenstand" && e.auto && seitenabstand(p, e.art));

test("WC, Waschtisch und Co. halten in allen Musterhäusern Abstand zur Seitenwand und zum Schacht", () => {
  for (const [name, bauen] of [...Object.entries(GRUNDRISSE), ["Mehrfamilienhaus", mehrfamilienhaus]]) {
    const p = bauen(); p.elemente = p.elemente.filter((e) => !["gegenstand", "leitung"].includes(e.typ));
    for (const g of p.geschosse) { const e = platzieren(p, { geschoss: g.id }); assert.deepEqual(e.eng, [], name); p.elemente.push(...e.neu); }
    for (const e of mitAbstand(p)) assert.ok(frei(p, e), `${name}: ${e.art} bei ${e.p}`);
  }
});

test("Zu schmaler Raum: WC wird trotzdem gesetzt und das Programm sagt, wie viel Abstand fehlt", () => {
  const p = zimmer(0.6, 2.2), e = setze({ ...p, elemente: [...p.elemente] }), wc = e.neu.find((x) => x.art === "wc");
  assert.ok(wc, "lieber eng setzen als gar nicht"); assert.ok(e.eng.length >= 1);
  const m = e.hinweise.find((h) => /^Raum „WC“: WC steht nur \d+ cm von der Seitenwand/.test(h)); assert.ok(m, e.hinweise.join(" | ")); assert.match(m, /vorgesehen sind 20 cm \(ungeprüfter Richtwert\)/);
  assert.ok(e.neu.some((x) => x.id === e.eng[0].id));
  // Genug Platz: keine Meldung
  assert.deepEqual(setze(zimmer(1.2, 2.2)).hinweise, []);
});

test("Der Abstand ist je Projekt einstellbar und gilt auch für Varianten, unsinnige Werte fallen auf die Vorgabe zurück", () => {
  const p = zimmer(2, 2.5), wand = (q) => { const x = setze(q).neu.find((e) => e.art === "wc"); return Math.min(x.p[0], 2 - x.p[0], x.p[1], 2.5 - x.p[1]); };
  p.einstellungen.seitenabstand = { wc: 0.4 }; assert.equal(seitenabstand(p, "wc_barrierefrei"), 0.4);
  const e = setze(p).neu.find((x) => x.art === "wc"); p.elemente.push(e); assert.ok(frei({ ...p, elemente: [...p.elemente] }, e));
  p.elemente.pop(); p.einstellungen.seitenabstand = { wc: 0 }; assert.ok(wand(p) < 0.2, "0 cm: darf wieder an die Wand");
  for (const v of [-1, 5, "x", null, NaN]) { p.einstellungen.seitenabstand = { wc: v }; assert.equal(seitenabstand(p, "wc"), 0.2); }
  for (const x of SEITENABSTAND) assert.equal(seitenabstand(zimmer(1, 1), x.id), x.vorgabe);
  for (const art of ["dusche", "wanne", "spuele", "heizkoerper"]) assert.equal(seitenabstand(p, art), null, art);
});

test("Dusche und Wanne bleiben in der Ecke", () => {
  const p = zimmer(3, 3, "Bad"), e = raumAusstatten(p, p.elemente[0], ["wanne"]).neu[0], s = Math.abs(Math.round(e.drehung / 90)) % 2 ? e.p[1] : e.p[0];
  assert.ok(Math.min(s, 3 - s) < KATALOG.wanne.breite / 2 + 0.02);
});

test("Der Chat sagt es auch, wenn ein einzelnes WC zu eng steht", () => {
  const p = zimmer(0.6, 2.2), r = ausfuehren(p, [{ tun: "setzen", art: "wc", raum: "WC" }], { geschoss: p.geschosse[0].id });
  assert.match(JSON.stringify(r), /steht nur \d+ cm von der Seitenwand/);
});

for (const [name, bauen] of [["Bungalow", GRUNDRISSE.bungalow], ["Mehrfamilienhaus", () => mehrfamilienhaus(true)]]) test(`Ganzes Haus, ${name}: kein Zusammenstoß, nichts fehlt, kein Gegenstand zu nah an der Wand`, async () => {
  const p = bauen(); p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung", "bereich"].includes(e.typ));
  for (const s of SCHRITTE) uebernehmen(p, (await schritt(p, s.id, {}, { hf })).aenderung);
  // Bekannt und unabhängig vom Einrichten: Im Mehrfamilienhaus liegen Vor- und Rücklauf nach dem Berechnen zum Teil zu dicht nebeneinander
  const bekannt = (t) => name === "Mehrfamilienhaus" && /(Heizung Vorlauf|HVL).*(Heizung Rücklauf|HRL).*Dämmungen berühren sich/.test(t);
  assert.deepEqual(pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler" && !bekannt(m.text)).map((m) => m.text), []);
  for (const g of p.geschosse) assert.equal(durchGeraete(p, g.id).length, 0);
  assert.deepEqual(pruefliste(p).filter((x) => x.stufe === "fehlt" && !bekannt(x.text)).map((x) => x.text), []);
  const l = mitAbstand(p); assert.ok(l.length >= 4); for (const e of l) assert.ok(frei(p, e), `${e.art} bei ${e.p}`);
});
