// Speichern bei Funkloch (public/app.js): Änderungen werden wiederholt, Anlegen/Senden nie
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const stueck = app.slice(app.indexOf("async function api("), app.indexOf("async function laden()"));
function neu(antworten) {
  const rufe = [];
  const ctx = vm.createContext({ console, Map, Promise, Error, JSON, zeigeLogin() {}, toast() {}, window: { addEventListener() {} }, setTimeout: (f) => setTimeout(f, 1),
    fetch: async (url, o) => { rufe.push(o.method + " " + (o.body || "")); const a = antworten.shift(); if (a === "weg") throw new TypeError("Failed to fetch"); return { ok: a < 400, status: a, json: async () => (a < 400 ? { ok: 1 } : { fehler: "kaputt" }) }; } });
  vm.runInContext(stueck + "\nglobalThis.speichere = speichere;", ctx);
  return { rufe, speichere: ctx.speichere };
}

test("PUT: nach zwei Funklöchern doch gespeichert", async () => {
  const t = neu(["weg", "weg", 200]);
  assert.equal((await t.speichere("/x", "PUT", { a: 1 })).ok, 1);
  assert.equal(t.rufe.length, 3);
});
test("PUT: ältere Änderung überschreibt nie die neuere", async () => {
  const t = neu(["weg", 200, 200]);
  await Promise.all([t.speichere("/x", "PUT", { a: 1 }), t.speichere("/x", "PUT", { a: 2 })]);
  assert.deepEqual(t.rufe, ['PUT {"a":1}', 'PUT {"a":1}', 'PUT {"a":2}']);
});
test("PUT: gibt nach vier Versuchen mit Fehler auf, das nächste Speichern geht wieder", async () => {
  const t = neu(["weg", "weg", "weg", "weg", 200]);
  await assert.rejects(t.speichere("/x", "PUT", {}), /keine Verbindung/);
  assert.equal((await t.speichere("/x", "PUT", {})).ok, 1);
});
test("Serverfehler und POST werden nicht wiederholt", async () => {
  const a = neu([500]); await assert.rejects(a.speichere("/x", "PUT", {}), /kaputt/); assert.equal(a.rufe.length, 1);
  const b = neu(["weg"]); await assert.rejects(b.speichere("/x", "POST", {})); assert.equal(b.rufe.length, 1);
});
