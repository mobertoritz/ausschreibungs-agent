// Kundendaten aus Mails und Formularen (fester Code). Start: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { kundenAngaben, dateiLinks, fremdeLinks, formularFelder, eigenerText } from "../src/kundendaten.js";

test("Formspree-Formular: Name, Telefon, Gebäudetyp", () => {
  const t = "vorname: Erika\nnachname: Musterfrau\nemail: erika@example.org\ntelefon: 0171 2345678\ngebaeudetyp: Doppelhaushälfte\nanfrage_als: SHK-Fachbetrieb\nnachricht: Wir wohnen in der Lindenstraße 12a, 42897 Remscheid. Baujahr 1972.";
  const g = kundenAngaben(t);
  assert.equal(g.name, "Erika Musterfrau");
  assert.equal(g.telefon, "0171 2345678");
  assert.equal(g.gebaeudetyp, "Doppelhaushälfte");
  assert.equal(g.anfrage_als, "SHK-Fachbetrieb");
  assert.equal(g.adresse, "Lindenstraße 12a, 42897 Remscheid");
});

test("Freie Mail: Anschrift und Telefon, eigene Signatur im Zitat wird ignoriert", () => {
  const t = `Hallo Herr Eisbach,\nunser Haus steht in der Am Hang Weg 3, 51465 Bergisch Gladbach.\nErreichbar unter +49 (0) 2202 / 123456.\n\nAm 10.12.2026 um 10:00 schrieb info@heizlast-profi.de:\n> Moritz Eisbach, Hasenpfad 63, 42929 Wermelskirchen\n> Tel. 01525 2190276`;
  const g = kundenAngaben(t, { eigeneTelefone: ["01525 2190276"] });
  assert.equal(g.plz, "51465");
  assert.equal(g.ort, "Bergisch Gladbach");
  assert.match(g.telefon, /2202/);
  assert.ok(!/Hasenpfad/.test(g.adresse || ""));
});

test("Eigene Telefonnummer wird nicht als Kundentelefon genommen", () => {
  const g = kundenAngaben("Rufen Sie mich an: 01525 2190276", { eigeneTelefone: ["01525 2190276"] });
  assert.equal(g.telefon, undefined);
});

test("PLZ ist keine Telefonnummer, Jahreszahl auch nicht", () => {
  const g = kundenAngaben("Haus in 42929 Wermelskirchen, gebaut 1965, 140 m²");
  assert.equal(g.telefon, undefined);
  assert.equal(g.plz, "42929");
});

test("Download-Links: PDF, Dropbox, Formspree; WeTransfer nur als Hinweis", () => {
  const t = "Pläne: https://example.org/plaene/EG.pdf. Und https://www.dropbox.com/s/abc/OG.pdf?dl=0 sowie https://formspree.io/f/xyz/files/123 und https://we.tl/t-abc123 und https://example.org/seite";
  const l = dateiLinks(t);
  assert.deepEqual(l.map((x) => x.name), ["EG.pdf", "OG.pdf", "123"]);
  assert.equal(l[0].typ, "application/pdf");
  assert.match(l[1].url, /dl=1/);
  assert.deepEqual(fremdeLinks(t), ["https://we.tl/t-abc123"]);
});

test("Zitate und Formularfelder", () => {
  assert.equal(eigenerText("neu\n> alt\nnoch neu").trim(), "neu\nnoch neu");
  assert.deepEqual(formularFelder("Telefon: 0221 123456\nirgendwas"), { telefon: "0221 123456" });
});

test("Straßenschreibweisen", () => {
  const f = (t) => kundenAngaben(t).adresse;
  assert.equal(f("Gladbacher Str. 88, 41460 Neuss"), "Gladbacher Str. 88, 41460 Neuss");
  assert.equal(f("Adresse: Hauptstr. 5\n50667 Köln"), "Hauptstr. 5, 50667 Köln");
  assert.equal(f("wohnen Am Hang 3 in 51465 Bergisch Gladbach"), "Am Hang 3, 51465 Bergisch Gladbach");
  assert.equal(f("Objekt: Kölner Straße 120-122, 42897 Remscheid"), "Kölner Straße 120-122, 42897 Remscheid");
  assert.equal(f("60311 Frankfurt am Main, Zeil 5"), "60311 Frankfurt am Main");
});
