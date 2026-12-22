// Anschreiben an Firmen aus den Vergabeportalen (src/anschreiben.js) und Absender unter allen Mails (src/firma.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { d1, EINSTELLUNGEN } from "./hilfe/d1.mjs";
import { ANSCHREIBEN, trefferAnschreiben } from "../src/anschreiben.js";
import { firmaLaden, firmaSpeichern, sigWerte, FIRMA_STANDARD } from "../src/firma.js";
import { regelnLaden, signaturText, angabenErgaenzen } from "../src/anfragen.js";
import { kundenAngaben } from "../src/kundendaten.js";
import { entwurfDaten } from "../../src/worker.js";
import heizlast from "../../src/regeln/heizlast.js";
import bim from "../../src/regeln/bim.js";
import entwaesserung from "../../src/regeln/entwaesserung.js";

const VERBOTEN = /Glückwunsch|gratul|Zuschlag|Bekanntmachung|dieses Projekt|diesen Auftrag|Neubau Feuerwache|Stadt Musterstadt|https?:\/\/|\{\w+\}|DEIN/i;
const alt = (fachgebiet) => ({ id: fachgebiet + "|1", art: "Zuschlag", fachgebiet, titel: "Neubau Feuerwache", auftraggeber: "Stadt Musterstadt",
  link: "https://example.org/1", ki: { note: 5, begruendung: "passt", einstieg: "Glückwunsch zum Neubau Feuerwache." },
  entwurf: { an: "buero@example.org", betreff: "Heizlast für: Neubau Feuerwache", text: "herzlichen Glückwunsch zum Zuschlag für „Neubau Feuerwache“\n\nMit freundlichen Grüßen\nDEIN NAME\nBIM und CAD\nDEINE TELEFONNUMMER" } });

test("Gespeicherte Entwürfe: kein Glückwunsch, kein Bauvorhaben, dafür Frage nach Interesse und voller Absender", async () => {
  const f = await firmaLaden(d1([EINSTELLUNGEN]));
  for (const fach of Object.keys(ANSCHREIBEN)) {
    const t = trefferAnschreiben(alt(fach), f);
    assert.doesNotMatch(t.entwurf.text + t.entwurf.betreff, VERBOTEN, fach);
    assert.match(t.entwurf.text, /grundsätzlich Interesse an Zuarbeit/);
    assert.match(t.entwurf.text, /Mit freundlichen Grüßen\nMoritz Eisbach\nHasenpfad 63, 42929 Wermelskirchen\nTel\. 01525 2190276\n/);
    assert.equal(t.entwurf.an, "buero@example.org");
    assert.equal(t.ki.einstieg, "");
    assert.equal(t.titel, "Neubau Feuerwache"); // als Info für Mo bleibt der Titel
  }
});

test("Agent schreibt neue Entwürfe ohne Glückwunsch und Bauvorhaben", () => {
  for (const R of [heizlast, bim, entwaesserung]) {
    const e = entwurfDaten({ ...alt(R.id), mailGewinner: "a@example.org" }, { VORLAGEN: R.vorlagen, ABSENDER: {} });
    assert.doesNotMatch(e.text + e.betreff, VERBOTEN, R.id);
  }
});

test("Andere Entwürfe behalten ihren Text und bekommen den Absender, Treffer ohne Entwurf bleiben gleich", () => {
  const v = trefferAnschreiben({ art: "Vorinformation", fachgebiet: "bim", entwurf: { an: "", betreff: "B", text: "Text\nDEIN NAME\nBIM und CAD\nDEINE TELEFONNUMMER" } }, FIRMA_STANDARD);
  assert.equal(v.entwurf.text, "Text\nMoritz Eisbach\nHasenpfad 63, 42929 Wermelskirchen\nBIM und CAD\nTel. 01525 2190276");
  const s = { art: "Stellenanzeige", ki: { einstieg: "Sie suchen Verstärkung." } };
  assert.deepEqual(trefferAnschreiben(s, FIRMA_STANDARD), s);
});

test("Absender: leere Felder kommen aus dem Impressum, eigene Eingaben gehen vor", async () => {
  const env = d1([EINSTELLUNGEN]);
  await firmaSpeichern(env, { name: "", tel: "0211 123456" });
  const s = await sigWerte(env);
  assert.equal(s.sig_name, "Moritz Eisbach");
  assert.equal(s.sig_tel, "0211 123456");
  assert.equal(s.sig_ort, "42929 Wermelskirchen");
});

test("Impressum der Website und Absender in der App stimmen überein", () => {
  const imp = fs.readFileSync(new URL("../../website-bimundcad/impressum.html", import.meta.url), "utf8");
  for (const v of Object.values(FIRMA_STANDARD)) assert.ok(imp.includes(v), v);
});

test("Signatur unter Antworten hat Name, Anschrift und Telefon, auch bei gespeicherter alter Standard-Signatur", async () => {
  const env = d1([EINSTELLUNGEN]);
  env.roh.prepare("INSERT INTO einstellungen VALUES ('anfrage_regeln',?)").run(JSON.stringify({ signatur: "Viele Grüße\n{sig_name}\nheizlast-profi.de · Tel. {sig_tel}" }));
  for (const [k, web] of [["heizlast", "heizlast-profi.de"], ["bim", "BIM und CAD · bimundcad.de"]]) {
    assert.equal(await signaturText(env, await regelnLaden(env, k)), `Viele Grüße\nMoritz Eisbach\nHasenpfad 63, 42929 Wermelskirchen\nTel. 01525 2190276\n${web}`);
  }
});

test("Unsere Anschrift aus der zitierten Signatur gilt nicht als Adresse des Kunden", () => {
  const sig = "\n\nViele Grüße\nMoritz Eisbach\nHasenpfad 63, 42929 Wermelskirchen\nTel. 01525 2190276";
  assert.equal(kundenAngaben("Hallo, Pläne kommen morgen." + sig).adresse, undefined);
  assert.equal(angabenErgaenzen({}, "Hallo" + sig).plz, undefined);
  assert.equal(kundenAngaben("Unser Haus: Lindenweg 4, 42929 Wermelskirchen" + sig).adresse, "Lindenweg 4, 42929 Wermelskirchen");
});

test("Briefe: allgemeine Frage nach Interesse, kein Glückwunsch", () => {
  const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  const v = app.match(/const BRIEF_VORLAGEN = \{[\s\S]*?\n\};/)[0];
  assert.equal(v.match(/grundsätzlich Interesse an einer solchen Zuarbeit/g).length, 3);
  assert.doesNotMatch(v, /Glückwunsch|Zuschlag/);
});
