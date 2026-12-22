// „Dein Tag“ (public/heute.js): eine Liste aus allen Quellen, richtige Reihenfolge, nichts doppelt
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = vm.createContext({ console, Math, Date, Map, Set, String, Object });
vm.runInContext(fs.readFileSync(new URL("../public/heute.js", import.meta.url), "utf8") + "\nglobalThis.T = { tagSammeln, tagNaechste };", ctx);
const tag = (n) => new Date(2026, 11, 22 + n);
const datum = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const liste = (q) => ctx.T.tagSammeln({ h: tag(0), datum, ...q });
const keys = (l) => [...l.map((x) => x.key)];

test("Leer: nichts zu tun, kein Fehler", () => assert.equal(liste({}).length, 0));

test("Reihenfolge: Zusage, Dringendes, wartender Kunde, Geld, dann normale To-dos", () => {
  const l = liste({
    aufgaben: [{ id: "normal", titel: "Ablage", faellig: "2026-12-22", prioritaet: 4 }, { id: "alt", titel: "Alt", faellig: "2026-12-20", prioritaet: 4 },
      { id: "p1", titel: "Wichtig", faellig: "2026-12-22", prioritaet: 1 }, { id: "spaeter", titel: "Morgen", faellig: "2026-12-23", prioritaet: 1 },
      { id: "fertig", titel: "Fertig", faellig: "2026-12-22", prioritaet: 1, erledigt: 1 }],
    freigaben: [{ id: "r", art: "rechnung", vorgang_id: "1", titel: "Rechnung stellen", betrag: 199 }, { id: "a", art: "anfrage", anfrage_id: "9", titel: "Anfrage beantworten" },
      { id: "z", art: "zusage", vorgang_id: "2", titel: "Zusage", betrag: 500 }],
  });
  assert.deepEqual(keys(l), ["v:2", "todo:p1", "a:9", "v:1", "todo:alt", "todo:normal"]);
});

test("Dieselbe Sache steht nur einmal da, das Dringendere gewinnt, der Betrag bleibt", () => {
  const l = liste({
    freigaben: [{ id: "n", art: "nachfassen", vorgang_id: "1", titel: "Nachfragen", betrag: 300 }, { id: "e", art: "erinnerung", vorgang_id: "1", titel: "Zahlungserinnerung" }],
    vorgaenge: [{ id: "1", status: "Beauftragt", frist: "2026-12-19", titel: "EFH", kunde: { name: "Muster" } }],
  });
  assert.equal(l.length, 1);
  assert.equal(l[0].titel, "Abgabe überfällig seit 3 Tagen");
  assert.equal(l[0].betrag, 300);
  assert.deepEqual([...l[0].weitere].sort(), ["Nachfragen", "Zahlungserinnerung"]);
});

test("To-do zu einem Auftrag oder Büro ersetzt dessen Wiedervorlage", () => {
  const l = liste({
    aufgaben: [{ id: "x", titel: "Anrufen", faellig: "2026-12-22", prioritaet: 3, bezug: "t:T1" }, { id: "y", titel: "Büro", faellig: "2026-12-22", prioritaet: 3, bezug: "b:B1" }],
    treffer: [{ id: "T1", offen: true, wvfaellig: true, wv_d: tag(-1), status: "Angefragt", titel: "A" }, { id: "T2", offen: true, wvfaellig: true, wv_d: tag(-1), status: "Angefragt", titel: "B" }],
    bueros: [{ id: "B1", name: "Büro 1", status: "Brief geschickt", wv_d: tag(0) }, { id: "B2", name: "Büro 2", status: "Kein Interesse / Sperre", wv_d: tag(0) }],
  });
  assert.deepEqual(keys(l), ["todo:y", "todo:x", "t:T2"].sort((a, b) => keys(l).indexOf(a) - keys(l).indexOf(b)));
  assert.equal(l.length, 3);
});

test("Fristen nur für Aufträge, an denen Mo dran ist", () => {
  const f = (status) => ({ id: status, offen: true, frist_d: tag(1), status, titel: status });
  assert.deepEqual(keys(liste({ treffer: [f("Neu"), f("Angefragt")] })), ["t:Angefragt"]);
});

test("Rückruf und Büro-Wiedervorlage zum selben Büro nur einmal", () => {
  const l = liste({ warm: [{ typ: "buero", id: "B1", name: "Büro 1", meta: "Gespräch" }], bueros: [{ id: "B1", name: "Büro 1", status: "Gespräch", wv_d: tag(0) }] });
  assert.equal(l.length, 1);
  assert.equal(l[0].art, "anruf");
});

test("Der Reihe nach: überspringt Erledigtes und hört am Ende auf", () => {
  const { tagNaechste } = ctx.T, keys = ["a", "b", "c"];
  assert.equal(tagNaechste(keys, 0, new Set(keys)), 0);
  assert.equal(tagNaechste(keys, 1, new Set(["a", "c"])), 2);
  assert.equal(tagNaechste(keys, 3, new Set(keys)), -1);
  assert.equal(tagNaechste(keys, 0, new Set()), -1);
});

test("Nächster Schritt: nur bei Bezug ohne weitere offene Aufgabe", () => {
  const src = fs.readFileSync(new URL("../public/aufgaben.js", import.meta.url), "utf8").match(/function aOhneNaechsten\(.*\n/)[0];
  const f = vm.runInNewContext(src + "aOhneNaechsten");
  const a = { id: "1", bezug: "v:9" };
  assert.equal(f({ id: "1", bezug: "" }, []), false);
  assert.equal(f(a, [a, { id: "2", bezug: "v:9", erledigt: 1 }]), true);
  assert.equal(f(a, [a, { id: "2", bezug: "v:9" }]), false);
});
