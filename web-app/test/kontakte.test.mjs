// Tests für die Kontakte-Kartei (public/kontakte.js) und Soll/Ist im Projekt (public/projekte.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function laden(datei, export_) {
  const ctx = { console, Math, Date, JSON, Object, Set, Map, Promise, String, Number, Array, document: { querySelectorAll: () => [] }, window: {} };
  vm.createContext(ctx);
  vm.runInContext(`
    const S = { einst: {}, bueros: [], treffer: [], reiter: "heute" };
    const REITER = [["Start", [["heute", "Übersicht", "home"]]], ["Akquise", [["bueros", "Büros", "x"]]]]; const REITER_NAME = {};
    var inhalt = () => "alt", schliesseDetail = () => {};
    const $ = () => null; const esc = (t) => String(t);
  ` + fs.readFileSync(new URL("../public/" + datei, import.meta.url), "utf8") + `\nglobalThis.T = { ${export_} };`, ctx);
  return ctx.T;
}

const K = laden("kontakte.js", "koSammeln, koNorm, KO_FILTER, REITER, REITER_NAME");

const QUELLEN = {
  vorgaenge: [
    { id: "v1", status: "Bezahlt", projekt_nr: "2026-004", titel: "EFH Remscheid", angelegt: "2026-11-02",
      kunde: { name: "Familie Krüger", mail: "Krueger@Example.de", ort: "42853 Remscheid", strasse: "Lindenweg 4" },
      angebot: { nummer: "AN-2026-001", datum: "2026-11-02", positionen: [{ menge: 1, preis: 199 }] },
      rechnung: { festgeschrieben: "2026-11-20T10:00:00Z", datum: "2026-11-20", positionen: [{ menge: 1, preis: 199 }] } },
    { id: "v2", status: "Angebot gesendet", titel: "Anbau", angelegt: "2026-12-10",
      kunde: { name: "Krüger", mail: "krueger@example.de" }, angebot: { nummer: "AN-2026-005", positionen: [{ menge: 1, preis: 299 }] }, rechnung: {} },
    { id: "v3", status: "Beauftragt", titel: "Entwässerung MFH", kunde: { firma: "Planungsbüro Hahn GmbH", name: "Frau Hahn", mail: "info@hahn.example" },
      angebot: { positionen: [{ menge: 1, preis: 750 }] }, rechnung: {} },
  ],
  heizlast: [{ id: "h1", name: "EFH Krüger", kunde: "Familie Krüger", adresse: "Lindenweg 4, 42853 Remscheid", geaendert: "2026-11-15T08:00:00Z" }],
  anfragen: [
    { id: "a1", von_name: "Krüger", von_mail: "krueger@example.de", betreff: "Heizlast", status: "Gesendet", eingang: "2026-10-30T09:00:00Z" },
    { id: "a2", von_name: "Werbung", von_mail: "news@spam.example", status: "Aussortiert" },
  ],
  bueros: [{ id: "hahn", name: "Planungsbüro Hahn GmbH", ort: "42651 Solingen", status: "Kunde", telefon: "0212 123" }],
  shk: [{ id: "s1", name: "Heizung Müller GmbH", mail: "info@mueller.example", ort: "42929 Wermelskirchen", status: "Neu" }],
  buchungen: [
    { id: "g1", art: "einnahme", partner: "Planungsbüro Hahn GmbH", betrag: 890, status: "bezahlt", datum: "2026-06-01", nummer: "RE-2026-010" },
    { id: "g2", art: "einnahme", partner: "Planungsbüro Hahn GmbH", betrag: 450, status: "offen", datum: "2026-12-01", nummer: "RE-2026-017" },
    { id: "g3", art: "ausgabe", partner: "Planungsbüro Hahn GmbH", betrag: 99, status: "bezahlt", datum: "2026-06-01" },
    { id: "g4", art: "einnahme", partner: "Familie Krüger", betrag: 199, status: "bezahlt", datum: "2026-11-25" },
  ],
  zeiten: [{ bezug: "v:v1", minuten: 180 }, { bezug: "v:v3", minuten: 60 }, { bezug: "b:hahn", minuten: 30 }, { bezug: "", minuten: 500 }],
  aufgaben: [{ id: "t1", titel: "Hahn anrufen", bezug: "b:hahn", erledigt: 0, faellig: "2026-12-15" }, { id: "t2", titel: "alt", bezug: "v:v3", erledigt: 1 }],
};

test("gleiche Mail und gleicher Name ergeben einen Kontakt", () => {
  const l = K.koSammeln(QUELLEN);
  const krueger = l.filter((k) => k.mails.includes("krueger@example.de"));
  assert.equal(krueger.length, 1);
  const k = krueger[0];
  assert.deepEqual(Array.from(k.rollen).sort(), ["anfrage", "kunde", "rechnung"]);
  assert.deepEqual(Array.from(k.eintraege, (e) => e.typ).sort(), ["a", "g", "h", "v", "v"]);
  assert.equal(k.strasse, "Lindenweg 4");
  assert.equal(k.projekte, 2);
  assert.equal(k.angeboteOffen, 1);
  assert.equal(k.wiederkehrer, true);
  assert.equal(k.umsatz, 199);
  assert.equal(k.minuten, 180);
});

test("Büro, Projekt und Rechnungen derselben Firma werden zusammengeführt", () => {
  const l = K.koSammeln(QUELLEN);
  const hahn = l.filter((k) => k.anzeige === "Planungsbüro Hahn GmbH");
  assert.equal(hahn.length, 1);
  const k = hahn[0];
  assert.ok(k.rollen.has("buero") && k.rollen.has("kunde") && k.rollen.has("rechnung"));
  assert.equal(k.umsatz, 890);               // Ausgabe zählt nicht
  assert.equal(k.offen, 450);
  assert.equal(k.minuten, 90);               // Projekt-Zeit + Büro-Zeit
  assert.equal(k.tel, "0212 123");
  assert.equal(k.name, "Frau Hahn");
  assert.equal(k.wiederkehrer, true);        // zwei Rechnungen
  assert.ok(k.eintraege.some((e) => e.typ === "t" && e.titel === "Hahn anrufen"));
  assert.ok(!k.eintraege.some((e) => e.titel === "alt"), "erledigte To-dos nicht in der Akte");
});

test("aussortierte Anfragen und Ausgaben erzeugen keine Kontakte, Akte ist neueste zuerst", () => {
  const l = K.koSammeln(QUELLEN);
  assert.ok(!l.some((k) => k.mails.includes("news@spam.example")));
  assert.equal(l.length, 3);                 // Krüger, Hahn, Müller
  const k = l.find((x) => x.mails.includes("krueger@example.de"));
  const daten = Array.from(k.eintraege, (e) => e.datum);
  assert.deepEqual(daten, [...daten].sort().reverse());
  assert.equal(k.letzter, "2026-12-10");
});

test("Filter und Namensabgleich", () => {
  const l = K.koSammeln(QUELLEN);
  assert.equal(l.filter(K.KO_FILTER["SHK-Betriebe"]).length, 1);
  assert.equal(l.filter(K.KO_FILTER["Offene Posten"]).length, 2);  // Krüger (Angebot offen), Hahn (Rechnung offen)
  assert.equal(K.koNorm("Familie Krüger"), K.koNorm("krüger"));
  assert.equal(K.koNorm("Müller-Heizung GmbH"), "muller heizung gmbh");
  assert.equal(K.koSammeln({}).length, 0);
});

test("Kontakte hängt sich als Gruppe Stammdaten in die Navigation", () => {
  const g = K.REITER.find(([x]) => x === "Stammdaten");
  assert.ok(g && g[1][0][0] === "kontakte");
  assert.equal(K.REITER_NAME.kontakte, "Kontakte");
});

test("Soll/Ist: tatsächlicher Stundensatz und Stundenbudget", () => {
  const P = laden("projekte.js", "pjSollIst");
  const v = { angebot: { positionen: [{ menge: 1, preis: 390 }] }, rechnung: {} };
  const c = P.pjSollIst(v, [{ minuten: 240 }, { minuten: 120 }], 65);
  assert.equal(c.honorar, 390); assert.equal(c.stunden, 6); assert.equal(c.satz, 65); assert.equal(c.ampel, "gruen");
  assert.equal(c.budget, 6); assert.equal(c.rest, 0);
  const d = P.pjSollIst(v, [{ minuten: 600 }], 65);
  assert.equal(d.satz, 39); assert.equal(d.ampel, "rot"); assert.equal(d.rest, -4);
  // Nach dem Festschreiben zählt die Rechnung, ohne Zeiten kein Stundensatz
  const e = P.pjSollIst({ angebot: { positionen: [{ menge: 1, preis: 390 }] }, rechnung: { festgeschrieben: "x", positionen: [{ menge: 2, preis: 250 }] } }, [], 65);
  assert.equal(e.honorar, 500); assert.equal(e.satz, null); assert.equal(e.ampel, "");
});
