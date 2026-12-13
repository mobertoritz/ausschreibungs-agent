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
