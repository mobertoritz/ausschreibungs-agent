import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { jsonFinden, zusammenfuehren, pdfBilder, grundrissAuslesenFrei, FREI_STANDARD } from "../src/heizlast/erfassen-frei.js";
import { bewerten } from "../src/heizlast/vision-test.js";
import { entwurfAusErfassung } from "../src/heizlast/erfassen.js";

const wahrheit = JSON.parse(fs.readFileSync(new URL("../public/heizlast-test/wahrheit.json", import.meta.url)));

test("JSON aus Modelltext holen (Markdown, Denkblock, Klammern in Texten)", () => {
  assert.deepEqual(jsonFinden('<think>{x}</think>Hier:\n```json\n{"a": "b}", "c": [1]}\n```'), { a: "b}", c: [1] });
  assert.equal(jsonFinden("kein json"), null);
});

test("Antworten werden in die Claude-Form gebracht und sind rechenbar", () => {
  const d = zusammenfuehren([{ name: "eg.png", daten: { nordpfeil: true, geschoss: { name: "EG", lage: "Erdgeschoss", raumhoehe: "2,50" },
    raeume: [{ name: "Küche", nutzung: "Kueche", flaeche: "11,20 m²", laenge: 3.5, breite: 3.2,
      aussenwaende: [{ richtung: "Nord", laenge: 3.865, fenster: [{ breite: "1,26", hoehe: 1.385 }] }, { richtung: "E" }] }] } }], FREI_STANDARD);
  const r = d.geschosse[0].raeume[0];
  assert.equal(d.geschosse[0].lage, "erdgeschoss");
  assert.equal(d.geschosse[0].raumhoehe, 2.5);
  assert.equal(r.flaeche_plan, 11.2);
  assert.equal(r.nutzung, "kueche");
  assert.deepEqual(r.aussenwaende.map((w) => w.richtung), ["N", "O"]);
  assert.equal(r.aussenwaende[0].fenster[0].breite, 1.26);
  const e = entwurfAusErfassung(d, {});
  assert.equal(e.raeume.length, 1);
  assert.match(e.hinweise_ki[0], /Kostenloses Modell/);
});

test("Eingescannte PDF: JPG wird herausgezogen, Vektor-PDF meldet Umwandeln", async () => {
  const jpg = "\xFF\xD8\xFF\xE0" + "x".repeat(50) + "\xFF\xD9";
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /XObject /Subtype /Image /Width 2000 /Height 1400 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n${jpg}\nendstream\nendobj\n%%EOF`;
  const b = pdfBilder(btoa(pdf));
  assert.equal(b.length, 1);
  assert.equal(atob(b[0].daten), jpg);
  await assert.rejects(grundrissAuslesenFrei(async () => ({}), FREI_STANDARD, [{ name: "cad.pdf", typ: "application/pdf", daten: btoa("%PDF-1.4 nur Linien") }]), /Browser/);
});

test("Bewertung gegen den Musterplan", async () => {
  const antwort = { geschoss: { name: "EG", lage: "erdgeschoss", raumhoehe: 2.5 }, raeume: wahrheit.raeume.map((r) => ({
    name: r.name, nutzung: r.nutzung, flaeche: r.flaeche, laenge: r.laenge, breite: r.breite,
    aussenwaende: r.aussen.map((a) => ({ richtung: a, fenster: r.fenster.filter((f) => f.richtung === a), tueren: r.tueren.filter((f) => f.richtung === a) })) })) };
  const aufrufe = [];
  const ai = async (m, e) => { aufrufe.push(e); return { response: JSON.stringify(antwort), usage: { prompt_tokens: 1, completion_tokens: 2 } }; };
  const r = await grundrissAuslesenFrei(ai, FREI_STANDARD, [{ name: "p.png", typ: "image/png", daten: "AAAA" }]);
  assert.equal(bewerten(r.daten, wahrheit).gesamt, 100);
  assert.equal(aufrufe[0].messages[1].content[1].image_url.url, "data:image/png;base64,AAAA");
  r.daten.geschosse[0].raeume.pop();
  assert.ok(bewerten(r.daten, wahrheit).gesamt < 100);
});
