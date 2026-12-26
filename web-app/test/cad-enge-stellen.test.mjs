// Handbuch-Beispielhaus: Zwei dicke Heizungsrohre passten im Erdgeschoss nicht über die Warmwasserleitung (12-26).
// Dazu die Zeitgrenze von „Enge Stellen lösen“ und die Meldung, was übrig bleibt.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { anwenden3d, platzSchaffen, verlegen3d } from "../public/cad/routing-3d.js";
import { platzText } from "../public/cad/platz-text.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { berechne, eintragen } from "../public/cad/rechnen/netz-cad.js";
import * as hf from "../src/heizlast/heizflaechen.js";

const haus = () => JSON.parse(readFileSync(new URL("./hilfe/handbuch-haus.json", import.meta.url)));
const fehler = (p) => pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => m.text), rechnen = (x) => eintragen(x, berechne(x, { hf }));

test("Handbuch-Haus: in 3D verlegen findet gleich einen passenden Weg, auch nach dem Berechnen", async () => {
  const p = haus(), e = verlegen3d(p, { geschosse: p.geschosse.map((g) => g.id) }); anwenden3d(p, e);
  assert.deepEqual(e.fehler, []); assert.deepEqual(fehler(p), []);
  rechnen(p); anwenden3d(p, await platzSchaffen(p, { rechnen })); assert.deepEqual(fehler(p), []);
});

test("Handbuch-Haus: „Enge Stellen lösen“ räumt die alten Fehler auf", async () => {
  const p = haus(), vorher = fehler(p).length; assert.equal(vorher, 2);
  const e = await platzSchaffen(p); assert.equal(e.zeitUm, false); anwenden3d(p, e); assert.deepEqual(fehler(p), []);
  assert.match(platzText(p, vorher, e), /^Alle engen Stellen sind gelöst\. Neuer Weg in Erdgeschoss/);
});

// Nach „Ganzes Haus“, verschobenem Heizkörper, neu verlegt und berechnet: Vor- und Rücklauf lagen 1 cm zu dicht. Jeder einzelne neue Weg
// machte woanders eine neue enge Stelle, erst Vorlauf und danach Rücklauf löst es
test("Handbuch-Haus: Hilft kein einzelner neuer Weg, wird von einem Zwischenstand aus weitergesucht", async () => {
  const p = JSON.parse(readFileSync(new URL("./hilfe/handbuch-haus-eng.json", import.meta.url))), vorher = fehler(p); assert.equal(vorher.length, 1); assert.match(vorher[0], /Rücklauf DN 32 und Heizung Vorlauf DN 32/);
  const e = await platzSchaffen(p, { rechnen, frist: 900, feinschliff: 5 }); anwenden3d(p, e); assert.deepEqual(fehler(p), []);
  assert.deepEqual(e.umwege.map((u) => u.geschoss), ["eg"]); rechnen(p); assert.deepEqual(fehler(p), [], "auch nach dem Berechnen");
});

test("„Enge Stellen lösen“ hört nach der Zeitgrenze auf, verschlechtert nichts und sagt, was man tun kann", async () => {
  const p = haus(), t = Date.now(), e = await platzSchaffen(p, { frist: 0 }), dauer = Date.now() - t;
  assert.equal(e.zeitUm, true); assert.ok(dauer < 10000, `${dauer} ms`);
  anwenden3d(p, e); assert.ok(fehler(p).length <= 2 && fehler(p).length > 0);
  const text = platzText(p, 2, e); assert.match(text, /nach knapp einer Minute aufgehört/); assert.match(text, /\(Erdgeschoss\)/); assert.match(text, /Das kannst du tun: Verschiebe/);
  assert.match(platzText(p, 5, { ...e, zeitUm: false }), /^Von 5 engen Stellen/);
});
