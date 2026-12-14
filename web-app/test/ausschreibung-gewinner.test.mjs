// Ausschreibungs-Agent (src/worker.js im Hauptordner): Kontaktdaten des Gewinners aus Zuschlagsbekanntmachungen
import { test } from "node:test";
import assert from "node:assert/strict";
import { ocdsNormalisieren, ocdsKontakt } from "../../src/worker.js";

const release = (lieferanten) => ({
  id: "abc-12345678-1234-1234-1234-123456789abc", tag: ["award"],
  tender: { title: "Entwässerungsplanung Grundschule" },
  parties: [
    { name: "Stadt Solingen", roles: ["buyer"], address: { postalCode: "42651", locality: "Solingen" } },
    ...lieferanten,
  ],
});

test("ein Gewinner: Anschrift, Telefon und Website werden übernommen", () => {
  const n = ocdsNormalisieren(release([{ name: "Ingenieurbüro Muster GmbH", roles: ["supplier"],
    address: { streetAddress: "Hauptstr. 1", postalCode: "40210", locality: "Düsseldorf", countryName: "Deutschland" },
    contactPoint: { telephone: "0211 123456", url: "www.muster-ib.de", email: "info@muster-ib.de" } }]));
  assert.equal(n.art, "Zuschlag");
  assert.equal(n.gewinner, "Ingenieurbüro Muster GmbH");
  assert.equal(n.gewinnerStrasse, "Hauptstr. 1");
  assert.equal(n.gewinnerOrt, "40210 Düsseldorf");
  assert.equal(n.gewinnerTel, "0211 123456");
  assert.equal(n.gewinnerWeb, "www.muster-ib.de");
  assert.equal(n.gewinnerLand, "Deutschland");
});

test("mehrere Gewinner: keine Anschrift (nicht eindeutig)", () => {
  const n = ocdsNormalisieren(release([
    { name: "A GmbH", roles: ["supplier"], address: { streetAddress: "X 1", locality: "Köln" } },
    { name: "B GmbH", roles: ["supplier"], address: { streetAddress: "Y 2", locality: "Bonn" } },
  ]));
  assert.equal(n.gewinner, "A GmbH; B GmbH");
  assert.equal(n.gewinnerStrasse, undefined);
});

test("ungültige Website wird verworfen", () => {
  assert.equal(ocdsKontakt({ contactPoint: { url: "keine" } }).gewinnerWeb, "");
  assert.equal(ocdsKontakt({}).gewinnerOrt, "");
});

test("TED: doppelte Gewinner zusammengefasst, Ort nur bei einem Gewinner", async () => {
  const { tedNormalisieren } = await import("../../src/worker.js");
  const n = tedNormalisieren({ "publication-number": "1-2026", "notice-type": "can-standard", "notice-title": { deu: "BIM Planung" },
    "winner-name": { deu: ["Sweco GmbH", "Sweco GmbH"] }, "winner-city": { deu: ["Bremen"] }, "winner-country": ["DEU"] });
  assert.equal(n.gewinner, "Sweco GmbH");
  assert.equal(n.gewinnerOrt, "Bremen");
  const m = tedNormalisieren({ "publication-number": "2-2026", "notice-type": "can-standard", "winner-name": { deu: ["A GmbH", "B GmbH"] }, "winner-city": { deu: ["Köln", "Bonn"] } });
  assert.equal(m.gewinner, "A GmbH; B GmbH");
  assert.equal(m.gewinnerOrt, "");
});

test("Zuschläge an Behörden/Stadtwerke oder an den Auftraggeber selbst fliegen raus", async () => {
  const { gewinnerUnpassend } = await import("../../src/worker.js");
  assert.equal(gewinnerUnpassend({ art: "Zuschlag", gewinner: "Stadtverwaltung Neuwied" }), true);
  assert.equal(gewinnerUnpassend({ art: "Zuschlag", gewinner: "Badenova Wärmeplus GmbH & Co.KG" }), true);
  assert.equal(gewinnerUnpassend({ art: "Zuschlag", gewinner: "DB Netz AG (Bukr 16)" }), true);
  assert.equal(gewinnerUnpassend({ art: "Zuschlag", gewinner: "Muster AG", auftraggeber: "Muster AG" }), true);
  assert.equal(gewinnerUnpassend({ art: "Zuschlag", gewinner: "IAS Planungs GmbH", auftraggeber: "Stadt Nidda" }), false);
  assert.equal(gewinnerUnpassend({ art: "Zuschlag", gewinner: "Stadtwerke X; Ingenieurbüro Y" }), false);
  assert.equal(gewinnerUnpassend({ art: "Stellenanzeige", auftraggeber: "Stadt Köln" }), false);
});
