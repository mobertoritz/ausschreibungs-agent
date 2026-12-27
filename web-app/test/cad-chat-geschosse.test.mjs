// Geschosse, Maßstab und Farben per Chat
import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { rechnen, verstehen } from "../public/cad/chat.js";
import { antwortPruefen } from "../public/cad/chat-ki.js";
import { pruefen } from "../public/cad/modell.js";

const C = { geschoss: "eg", auswahl: [], vorlieben: [] };
const sag = (satz, p = beispielProjekt()) => { const v = verstehen(satz, p, C); assert.ok(v && v.befehle, `${satz}: ${JSON.stringify(v)}`); const r = rechnen(p, v.befehle, C); return { ...r, alt: p, p: r.projekt, text: r.zeilen.map((z) => z.text).join(" ") }; };
const namen = (p) => p.geschosse.map((g) => g.name), bau = (p, gid) => p.elemente.filter((e) => e.geschoss === gid && ["wand", "oeffnung", "raum"].includes(e.typ)).length;

test("Geschoss anlegen: darüber, darunter, leer, mit Höhe", () => {
  for (const satz of ["Leg ein Obergeschoss an", "Ich brauche noch ein Geschoss oben drauf", "Neues Geschoss darüber"]) {
    const r = sag(satz), n = r.p.geschosse.at(-1); assert.deepEqual(namen(r.p), ["Erdgeschoss", "Obergeschoss", "2. Obergeschoss"], satz); assert.equal(n.kurz, "2OG"); assert.equal(n.z, 5.6);
    assert.equal(bau(r.p, n.id), bau(r.alt, "og")); assert.deepEqual(r.aktionen, [{ art: "geschoss", id: n.id }]); assert.equal(r.bild, null); assert.doesNotThrow(() => pruefen(r.p));
    const w = new Set(r.p.elemente.filter((e) => e.typ === "wand" && e.geschoss === n.id).map((e) => e.id)); assert.ok(r.p.elemente.filter((e) => e.typ === "oeffnung" && e.geschoss === n.id).every((e) => w.has(e.wand)), "Fenster sitzen in den neuen Wänden");
  }
  const k = sag("Mach einen Keller drunter"); assert.equal(k.p.geschosse[0].name, "Kellergeschoss"); assert.equal(k.p.geschosse[0].z, -2.5); assert.match(sag("Leg einen Keller an", k.p === undefined ? undefined : k.p).text, /gibt es schon/);
  const d = sag("Bau ein leeres Dachgeschoss, 3 m hoch"); assert.equal(d.p.geschosse.at(-1).hoehe, 3); assert.equal(bau(d.p, d.p.geschosse.at(-1).id), 0);
});

test("Geschoss löschen: nur wenn klar ist, welches", () => {
  for (const satz of ["Lösch das Obergeschoss", "Kannst du bitte die obere Etage löschen?"]) { const r = sag(satz); assert.deepEqual(namen(r.p), ["Erdgeschoss"], satz); assert.ok(r.bild, "Vorschau zeigt, was wegfällt"); }
  assert.deepEqual(namen(sag("Lösch dieses Geschoss").p), ["Obergeschoss"]);
  const f = verstehen("Lösch das Geschoss", beispielProjekt(), C); assert.match(f.frage, /Welches Geschoss/); assert.equal(f.optionen.length, 2);
  assert.match(sag("Lösch das Erdgeschoss", sag("Lösch das Obergeschoss").p).text, /letzte Geschoss/);
  for (const satz of ["Lösche im Obergeschoss alle Leitungen", "Lösch alle Heizkörper im Obergeschoss"]) assert.equal(namen(sag(satz).p).length, 2, satz);
});

test("Geschoss umbenennen und Höhe ändern", () => {
  for (const [satz, n] of [["Nenn das Obergeschoss Dachgeschoss", "Dachgeschoss"], ["Das Obergeschoss heißt jetzt Dachwohnung", "Dachwohnung"], ["Benenne das Obergeschoss in 1. OG links um", "1. OG links"]]) assert.equal(sag(satz).p.geschosse[1].name, n, satz);
  const h = sag("Mach das Erdgeschoss 20 cm höher").p; assert.deepEqual(h.geschosse.map((g) => [g.z, g.hoehe]), [[0, 3], [3, 2.8]]);
  assert.equal(sag("Das oberste Geschoss soll 3 m hoch sein").p.geschosse[1].hoehe, 3); assert.match(sag("Das Erdgeschoss ist 50 cm hoch").text, /zwischen/);
  assert.match(sag("Wie hoch ist das Erdgeschoss?").text, /Erdgeschoss: 2,80 m/); assert.match(sag("Welche Geschosse gibt es?").text, /Obergeschoss/);
});

test("Maßstab und Farben", () => {
  assert.equal(sag("Stell den Maßstab auf 1:100").p.massstab, 100); assert.match(sag("Maßstab 1:33").text, /gibt es hier nicht/);
  const r = sag("Mach die Heizung lila"), f = (p, i) => p.layer.find((l) => l.id === i).farbe; assert.equal(f(r.p, "hvl"), f(r.p, "hrl")); assert.notEqual(f(r.p, "hvl"), f(r.alt, "hvl")); assert.ok(r.sofort);
  assert.notEqual(f(sag("Zeig das Trinkwasser in dunkelblau").p, "twk"), f(r.alt, "twk"));
});

test("Die KI kommt an dieselben Befehle", () => {
  const p = beispielProjekt(), ki = (b) => antwortPruefen({ befehle: [b] }, p, C).befehle;
  assert.deepEqual(ki({ tun: "geschoss", satz: "neues Kellergeschoss darunter" }), [{ tun: "geschoss", tat: "neu", unten: true, name: "Kellergeschoss" }]);
  assert.deepEqual(ki({ tun: "geschoss", satz: "Obergeschoss löschen" }), [{ tun: "geschoss", tat: "loeschen", geschoss: "og" }]);
  assert.equal(ki({ tun: "geschoss", satz: "Obergeschoss heißt Dachgeschoss" })[0].name, "Dachgeschoss"); assert.equal(ki({ tun: "geschoss", satz: "Erdgeschoss 2,80 m hoch" })[0].hoehe, 2.8);
  assert.match(antwortPruefen({ befehle: [{ tun: "geschoss", satz: "Geschoss löschen" }] }, p, C).frage, /Welches/);
  assert.deepEqual(ki({ tun: "massstab", wert: 100 }), [{ tun: "massstab", wert: 100 }]); assert.equal(ki({ tun: "layer", medien: ["hvl"], satz: "lila" })[0].farbe, "lila");
});
