// Außen-Wärmepumpe: „Ganzes Haus“ hält Abstand zu Fenstern, Türen und Lichtschächten, der Abstand ist je Gerät einstellbar, und ohne Platz sagt das Programm Bescheid
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { fragen, pruefliste, schritt, uebernehmen } from "../public/cad/ganzes-haus.js";
import { technikSetzen } from "../public/cad/ganzes-haus-platz.js";
import { anschluesse, geschossUebernehmen, insWelt, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { SCHUTZABSTAND, schutzabstand, schutzStellen, zuNah } from "../public/cad/schutzabstand.js";
import { GRUNDRISSE, mehrfamilienhaus } from "./hilfe/grundrisse.mjs";
import * as hf from "../src/heizlast/heizflaechen.js";

// Ein Raum „Technik“ (Innenmaß b × 4 m), Außenwände 0,4 m. oeffnungen: [Wand 0 unten, 1 rechts, 2 oben, 3 links; Art, Mitte ab Wandanfang, Breite]
function haus(oeffnungen, b = 10, t = 4) {
  const p = neuesProjekt("Test"), E = [[-0.2, -0.2], [b + 0.2, -0.2], [b + 0.2, t + 0.2], [-0.2, t + 0.2]];
  geschossUebernehmen(p, { name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.75, raeume: [{ name: "Technik", umriss: [[0, 0], [b, 0], [b, t], [0, t]] }], waende: E.map((a, i) => ({ id: "w" + i, a, b: E[(i + 1) % 4], dicke: 0.4, art: "aussen" })),
    oeffnungen: oeffnungen.map(([w, art, abstand, breite]) => ({ wand: "w" + w, art, abstand, breite, hoehe: 1.2, bruestung: art === "tuer" ? 0 : 0.9 })) }, { geschoss: "eg" });
  return p;
}
const setze = (p, mehr) => technikSetzen(p, { heizung: "heizkoerper", erzeuger: "aussen", ...mehr }), wpVon = (e) => e.neu.find((x) => x.art === "waermepumpe");
// Unabhängig nachgemessen: Punkte alle 5 cm auf dem Geräterand gegen Punkte alle 5 cm auf der Öffnung
function gemessen(p, wp) {
  const rand = [], w = new Map(p.elemente.map((e) => [e.id, e])); let d = Infinity;
  for (let x = -0.55; x <= 0.551; x += 0.05) for (const y of [0, 0.5]) rand.push(insWelt(wp, [x, y])); for (let y = 0; y <= 0.501; y += 0.05) for (const x of [-0.55, 0.55]) rand.push(insWelt(wp, [x, y]));
  for (const o of p.elemente) if (o.typ === "oeffnung" && o.geschoss === wp.geschoss && w.get(o.wand).art === "aussen") {
    const { a, b, dicke } = w.get(o.wand), l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (let s = -o.breite / 2; s <= o.breite / 2 + 1e-9; s += 0.05) for (const q of [-dicke / 2, dicke / 2]) for (const r of rand) d = Math.min(d, Math.hypot(a[0] + u[0] * (o.abstand + s) - u[1] * q - r[0], a[1] + u[1] * (o.abstand + s) + u[0] * q - r[1]));
  }
  return d;
}

test("Musterhäuser: 1 m Abstand zu allen Fenstern und Türen", () => {
  for (const [name, bauen] of [["Beispielhaus", beispielProjekt], ["Bungalow", GRUNDRISSE.bungalow], ["Mehrfamilienhaus", mehrfamilienhaus]]) {
    const p = bauen(); p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung"].includes(e.typ));
    const wp = wpVon(setze(p)); assert.ok(wp, name); assert.ok(gemessen(p, wp) >= 0.99, `${name}: nur ${gemessen(p, wp).toFixed(2)} m`);
  }
});

test("Fenster und Tür in derselben Wand und ums Eck", () => {
  for (const o of [[[2, "fenster", 5.2, 1.2]], [[0, "tuer", 5.2, 1]], [[0, "fenster", 5.2, 1.5], [2, "fenster", 5.2, 1.5], [1, "tuer", 1, 1], [3, "fenster", 3.2, 1]]]) {
    const p = haus(o), wp = wpVon(setze(p)); assert.ok(wp); assert.ok(gemessen(p, wp) >= 0.99, `${gemessen(p, wp)}`); assert.deepEqual(zuNah(p, wp), []);
  }
});

test("Abstand ist je Gerät einstellbar, ohne Angabe gilt die Vorgabe", () => {
  const p = haus([[0, "fenster", 5.2, 1.5], [2, "fenster", 5.2, 1.5]]);
  assert.equal(SCHUTZABSTAND, 1); assert.equal(wpVon(setze(p)).werte.schutzabstand, 1);
  const weit = wpVon(setze(p, { schutzabstand: 2 })); assert.equal(weit.werte.schutzabstand, 2); assert.ok(gemessen(p, weit) >= 1.99);
  for (const [w, soll] of [[undefined, 1], [{}, 1], [{ schutzabstand: null }, 1], [{ schutzabstand: 0 }, 0], [{ schutzabstand: 2.5 }, 2.5]]) assert.equal(schutzabstand({ werte: w }), soll);
  // Auch bei Abstand 0 steht das Gerät nie vor einer Öffnung
  const q = haus([[0, "fenster", 5.2, 1.5], [2, "fenster", 5.2, 1.5], [1, "fenster", 2.2, 3], [3, "fenster", 2.2, 3]]); assert.ok(gemessen(q, wpVon(setze(q, { schutzabstand: 0 }))) > 0.3);
});

test("Lichtschacht: als Ablauf oder als benannte Fläche eingezeichnet", () => {
  const ohne = haus([]), wp0 = wpVon(setze(ohne)), vor = insWelt(wp0, [0, 0.25]);
  for (const el of [neuesElement("gegenstand", { geschoss: "eg", art: "lichtschachtablauf", p: vor }), neuesElement("bereich", { geschoss: "eg", art: "sperre", name: "Lichtschacht", umriss: [[-0.5, -0.4], [0.5, -0.4], [0.5, 0.4], [-0.5, 0.4]].map(([x, y]) => [vor[0] + x, vor[1] + y]) })]) {
    const p = haus([]); p.elemente.push(el); assert.equal(zuNah(p, wp0)[0].luft, 0);
    const wp = wpVon(setze(p)); assert.ok(wp); assert.deepEqual(zuNah(p, wp), []); assert.notDeepEqual(wp.p, wp0.p);
  }
});

test("Andere Geschosse: Kellerfenster zählen, Fenster weit oben nicht, Innentüren nie", () => {
  const p = haus([]); p.geschosse.push({ id: "kg", name: "Keller", kurz: "KG", z: -2.6, hoehe: 2.6 }, { id: "og", name: "Obergeschoss", kurz: "OG", z: 2.75, hoehe: 2.75 });
  const w = p.elemente.find((e) => e.typ === "wand"), je = {};
  for (const g of ["kg", "og"]) { const x = { ...structuredClone(w), id: "w_" + g, geschoss: g }, o = neuesElement("oeffnung", { geschoss: g, wand: x.id, art: "fenster", abstand: 5.2, breite: 1, hoehe: 0.5, bruestung: g === "kg" ? 2 : 0.9 }); je[g] = o.id; p.elemente.push(x, o); }
  const innen = neuesElement("wand", { geschoss: "eg", a: [5, 0], b: [5, 4], dicke: 0.115, art: "innen" }), tuer = neuesElement("oeffnung", { geschoss: "eg", wand: innen.id, art: "tuer", abstand: 0.6, breite: 0.9, hoehe: 2 }); p.elemente.push(innen, tuer);
  assert.ok(!schutzStellen(p, "eg").some((s) => s.el === tuer.id));
  const wp = neuesElement("gegenstand", { geschoss: "eg", art: "waermepumpe", p: [5, -0.8], drehung: 180 }); // genau vor beiden Fenstern
  assert.deepEqual(zuNah(p, wp).map((x) => x.el), [je.kg]); assert.match(zuNah(p, wp)[0].name, /Keller/);
});

test("Kein Platz: Gerät wird nicht gesetzt, die Prüfliste sagt warum und was zu tun ist", async () => {
  const p = haus([[0, "fenster", 1.6, 1.5], [0, "fenster", 3.7, 1.5], [1, "tuer", 2.2, 1.6], [2, "fenster", 1.7, 1.5], [2, "fenster", 3.7, 1.5], [3, "fenster", 2.2, 1.6]], 5);
  const e = setze(p); assert.equal(wpVon(e), undefined); assert.ok(e.draussen.wegen.length); assert.ok(!e.fehlt.includes("Wärmepumpe außen"), "keine zweite Meldung");
  uebernehmen(p, (await schritt(p, "technik", { erzeuger: "aussen" }, { hf })).aenderung);
  const m = pruefliste(p).filter((x) => /Wärmepumpe/.test(x.text)); assert.equal(m.length, 1); assert.equal(m[0].stufe, "fehlt");
  assert.match(m[0].text, /nicht gesetzt.*1 m Abstand.*Im Weg sind zum Beispiel (Fenster|Tür).*von Hand/); assert.ok(m[0].els.every((i) => p.elemente.some((x) => x.id === i && x.typ === "oeffnung")));
  assert.ok(wpVon(setze(p, { schutzabstand: 0.3 })), "mit kleinerem Abstand passt es");
  p.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art: "waermepumpe", p: [2.5, -4], drehung: 180 })); assert.ok(!pruefliste(p).some((x) => /Wärmepumpe/.test(x.text)), "von Hand gesetzt: erledigt");
});

test("Kein Platz am Technikraum: Das Gerät kommt vor einen anderen Raum, und das steht in der Prüfliste", async () => {
  const p = haus([[2, "fenster", 5.2, 9.4]]), r = p.elemente.find((e) => e.typ === "raum"); r.umriss = [[4, 2], [6, 2], [6, 4], [4, 4]];
  p.elemente.push(neuesElement("raum", { geschoss: "eg", name: "Flur", umriss: [[0, 0], [10, 0], [10, 2], [0, 2]] }));
  uebernehmen(p, (await schritt(p, "technik", { erzeuger: "aussen" }, { hf })).aenderung);
  const wp = p.elemente.find((e) => e.art === "waermepumpe"); assert.ok(wp); assert.deepEqual(zuNah(p, wp), []);
  const t = pruefliste(p).map((x) => x.text).join("\n"); assert.match(t, /steht vor „Flur“/); assert.match(t, /mindestens 1 m von Fenstern.*ungeprüft.*Hersteller/);
  wp.werte.schutzabstand = 9; assert.doesNotMatch(pruefliste(p).map((x) => x.text).join("\n"), /mindestens 1 m/, "geändert: Der alte Satz verschwindet");
});

test("Von Hand zu dicht gestellt: Die Prüfung meldet es, bis der Abstand passt", () => {
  const p = haus([[0, "fenster", 5.2, 1]]), wp = neuesElement("gegenstand", { geschoss: "eg", art: "waermepumpe", p: [6.3, -0.8], drehung: 180 }); p.elemente.push(wp);
  const m = () => pruefen3d(p).meldungen.filter((x) => x.art === "schutzabstand"); assert.equal(m().length, 1); assert.equal(m()[0].stufe, "hinweis"); assert.match(m()[0].text, /nur 0,\d+ m neben: Fenster „Technik“.*1 m Abstand \(ungeprüft/);
  wp.p = [7.6, -0.8]; assert.deepEqual(m(), []); wp.werte.schutzabstand = 3; assert.match(m()[0].text, /Eingestellt sind 3 m/);
});

test("Frage im Fenster: nur bei Wärmepumpe draußen, 1 m vorgewählt und als ungeprüft genannt", () => {
  const f = fragen(haus([])).find((x) => x.id === "schutzabstand"); assert.equal(f.vorgabe, 1); assert.deepEqual(f.nur.erzeuger, ["aussen"]); assert.match(f.hinweis, /ungeprüft.*Hersteller/); assert.ok(f.auswahl.some(([v]) => v === 1));
});

test("Vorlauf und Rücklauf am Gerät: Auch dicke gedämmte Rohre (DN 50) passen nebeneinander", () => {
  const p = haus([]), wp = neuesElement("gegenstand", { geschoss: "eg", art: "waermepumpe", p: [5, -0.8], drehung: 180 }), [v, r] = anschluesse(wp), rohr = (medium, a) => neuesElement("leitung", { geschoss: "eg", medium, dn: 50, punkte: [[a.p[0], a.p[1], 0.3], [a.p[0], a.p[1], 2]] });
  p.geschosse[0].name = "Keller"; p.elemente.push(wp, rohr("hvl", v), rohr("hrl", r)); assert.deepEqual(pruefen3d(p).meldungen.filter((m) => m.art === "stoss"), []); // im Keller gilt die dickste Dämmung
});

// Technik im Keller: Das Gerät gehört zum Geschoss Keller, steht aber auf dem Gelände
function mitKeller() {
  const p = haus([]); for (const e of p.elemente) e.geschoss = "kg";
  p.geschosse.unshift({ id: "kg", name: "Keller", kurz: "KG", z: -2.6, hoehe: 2.6 }); return p;
}
const unten = (p, e) => p.geschosse.find((g) => g.id === e.geschoss).z + (e.z || 0);

test("Technik im Keller: Die Wärmepumpe steht auf dem Gelände, die Höhe ist einstellbar", () => {
  const p = mitKeller(); assert.ok(Math.abs(unten(p, wpVon(setze(p)))) < 1e-6); assert.ok(Math.abs(unten(p, wpVon(setze(p, { gelaende: -0.3 }))) + 0.3) < 1e-6);
  const eg = haus([]); assert.equal(unten(eg, wpVon(setze(eg))), 0); assert.ok(Math.abs(unten(eg, wpVon(setze(eg, { gelaende: -0.45 }))) + 0.45) < 1e-6);
  const f = fragen(p).find((x) => x.id === "gelaende"); assert.equal(f.vorgabe, 0); assert.deepEqual(f.nur.erzeuger, ["aussen"]);
});

test("Technik im Keller: Rohre gehen vom Gerät hinunter und unter der Kellerdecke durch die Wand, ohne Fehler", async () => {
  for (const gelaende of [0, -0.45]) {
    const p = mitKeller(); p.elemente.push(neuesElement("gegenstand", { geschoss: "kg", art: "heizkoerper", p: [9, 4], drehung: 180 }));
    for (const s of ["technik", "heizung"]) uebernehmen(p, (await schritt(p, s, { erzeuger: "aussen", gelaende }, { hf })).aenderung);
    const wp = p.elemente.find((e) => e.art === "waermepumpe"), z = wp.z + 0.3;
    for (const a of anschluesse(wp)) {
      const l = p.elemente.find((e) => e.typ === "leitung" && e.medium === a.medium && e.punkte.some((q) => Math.hypot(q[0] - a.p[0], q[1] - a.p[1]) < 0.011 && Math.abs(q[2] - z) < 0.01)); assert.ok(l, `${a.medium} endet oben am Gerät`);
      const wand = pruefen3d(p).durchbrueche.filter((d) => d.art === "wand" && d.medium === a.medium && Math.hypot(d.p[0] - a.p[0], d.p[1] - a.p[1]) < 1.2); assert.equal(wand.length, 1); assert.ok(wand[0].z > 1.5 && wand[0].z < 2.3, `durch die Kellerwand bei ${wand[0].z} m`);
    }
    const pr = pruefen3d(p); assert.deepEqual(pr.meldungen.filter((m) => m.stufe === "fehler").map((m) => m.text), []); assert.ok(!pr.durchbrueche.some((d) => d.art === "decke"), "draußen gibt es keine Decke");
    assert.match(pruefliste(p).map((x) => x.text).join("\n"), gelaende ? /45 cm unter dem Fußboden/ : /auf Höhe vom Fußboden/);
  }
});
