import { test } from "node:test";
import assert from "node:assert/strict";
import { shkId, shkSauber } from "../src/shk.js";

test("gleiche Firma trotz Rechtsform = gleiche ID", () => {
  assert.equal(shkId("Muster Heizung GmbH"), "muster heizung");
  assert.equal(shkId("Muster Heizung"), "muster heizung");
  assert.equal(shkId("Müller Haustechnik GmbH & Co. KG"), "müller haustechnik");
});

test("nur erlaubte Felder, Projekte als Zahl", () => {
  const s = shkSauber({ name: " A ", projekte: "3", boese: "x", status: "Partner" });
  assert.deepEqual(s, { name: "A", projekte: 3, status: "Partner" });
  assert.equal(shkSauber({ projekte: "-2" }).projekte, 0);
});

test("Startliste: Pflichtfelder, keine doppelten Firmen", async () => {
  const { SHK_STARTLISTE } = await import("../src/shk-startliste.js");
  assert.ok(SHK_STARTLISTE.length >= 30);
  const ids = SHK_STARTLISTE.map((b) => shkId(b.name));
  assert.equal(new Set(ids).size, ids.length);
  for (const b of SHK_STARTLISTE) {
    assert.ok(b.name && b.strasse && /^\d{5} \S/.test(b.ort), b.name);
    if (b.mail) assert.match(b.mail, /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i, b.name);
  }
});
