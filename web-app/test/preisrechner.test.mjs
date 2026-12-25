// Preisrechner im Angebot (public/preisrechner.js): Wohneinheiten, Eilzuschlag, Partnerrabatt, Preisliste für die Website
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { d1, EINSTELLUNGEN, BUCHUNGEN } from "./hilfe/d1.mjs";
import { vorgaengeApi, VORGANG_SCHEMA } from "../src/vorgaenge.js";

const ctx = { Math, Number, String, JSON, Object, Array, Set, Date };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL("../public/preisrechner.js", import.meta.url), "utf8") + "\nglobalThis.P = { preisBerechnen, preislisteFuerWebsite };", ctx);
const { preisBerechnen, preislisteFuerWebsite } = ctx.P;
const EFH = { text: "Heizlast Einfamilienhaus", einheit: "psch.", preis: 199 };
const MFH = { text: "Heizlast Zwei- oder Mehrfamilienhaus", einheit: "psch.", preis: 400 };
const R = { eil_prozent: 50, eil_stunden: 24, we_ab: 3, we_aufpreis: 40, partner_rabatt: 10 };

test("Festpreis: Paket allein, Eilzuschlag, Wohneinheiten nur bei MFH, Rabatt zuletzt", () => {
  assert.equal(preisBerechnen(EFH, { we: 1 }, R).summe, 199);
  assert.equal(preisBerechnen(EFH, { we: 8 }, R).positionen.length, 1);
  const m = preisBerechnen(MFH, { we: 6, eil: true, partner: true }, R);
  // 400 + 4 × 40 = 560; Eil 50 % = 280 → 840; Rabatt 10 % = −84 → 756
  assert.equal(m.positionen[1].menge, 4);
  assert.equal(m.positionen[2].preis, 280);
  assert.equal(m.positionen[3].preis, -84);
  assert.equal(m.summe, 756);
  assert.match(preisBerechnen({ ...EFH, preis: 0 }, {}, R).fehler, /kein Preis/);
  assert.match(preisBerechnen({ text: "Std", stunden: true, preis: 80 }, {}, R).fehler, /Aufwand/);
  assert.match(preisBerechnen(null, {}, R).fehler, /Paket/);
});

test("Preisliste für die Website: nur Festpreise", () => {
  const l = preislisteFuerWebsite({ heizlast: [EFH, MFH, { text: "Aufwand", stunden: true, preis: 80 }, { text: "ohne", preis: 0 }] }, R);
  assert.equal(l.pakete.heizlast.length, 2);
  assert.equal(l.pakete.heizlast[1].mfh, true);
  assert.equal(l.regeln.eil_prozent, 50);
});

test("Regeln speichern: Grenzen werden eingehalten", async () => {
  const env = d1([EINSTELLUNGEN, BUCHUNGEN, VORGANG_SCHEMA, `CREATE TABLE heizlast_projekte (id TEXT PRIMARY KEY)`]);
  const r = await vorgaengeApi(env, null, "/vorgaenge/einstellungen", "PUT", { preisregeln: { eil_prozent: 999, eil_stunden: 0, we_ab: 1, we_aufpreis: 35.5, partner_rabatt: 80 } });
  assert.deepEqual({ ...r.einstellungen.preisregeln }, { eil_prozent: 200, eil_stunden: 24, eil_werktage_bim: 2, we_ab: 2, we_aufpreis: 35.5, partner_rabatt: 50 });
});

test("bimundcad.de: Festpreise, Express in Werktagen, kein WE-Zuschlag bis 6 Wohneinheiten", async () => {
  const { STANDARD_PAKETE, paketeAuffrischen, bimPaketWahl } = await import("../src/vorgaenge.js");
  const l = STANDARD_PAKETE.bim;
  const preis = (re) => l.find((p) => re.test(p.text)).preis;
  assert.equal(preis(/^Entwässerungsgesuch Ein- oder Zweifamilienhaus nach/), 750);
  assert.equal(preis(/Versickerung/), 950);
  assert.equal(preis(/^Entwässerungsgesuch Mehrfamilienhaus/), 1250);
  assert.equal(preis(/^Überflutungsnachweis/), 250);
  assert.deepEqual(l.filter((p) => /^Lüftungskonzept/.test(p.text)).map((p) => p.preis), [390, 590, 990, 25]);
  const mfh = l.find((p) => /^Entwässerungsgesuch Mehrfamilienhaus/.test(p.text));
  const x = preisBerechnen(mfh, { we: 6, eil: true }, R, "bim");
  assert.equal(x.positionen.length, 2);
  assert.match(x.positionen[1].text, /in 2 Werktagen/);
  assert.equal(x.summe, 1875);
  // Paketwahl aus der Anfrage nach Text
  assert.match(l[bimPaketWahl(l, { leistungsart: "entwaesserung", gebaeudetyp: "Mehrfamilienhaus" })].text, /Mehrfamilienhaus/);
  assert.match(l[bimPaketWahl(l, { leistungsart: "lueftung", gebaeudetyp: "EFH" })].text, /^Lüftungskonzept nach/);
  assert.match(l[bimPaketWahl(l, { leistungsart: "bim" })].text, /^BIM-Datenarbeit/);
  assert.match(l[bimPaketWahl(l, { leistungsart: "tga" })].text, /^TGA-Planung/);
  // Gespeicherte alte Standardpakete werden durch die neuen ersetzt, eigene bleiben
  const alt = { bim: [{ text: "Entwässerungsgesuch Einfamilienhaus nach DIN 1986-100: Lageplan und Grundrisse der Grundstücksentwässerung, Schnitte, Bemessung, Formulare der Kommune", preis: 750 },
    { text: "Mein eigenes Paket", preis: 99 }] };
  const f = paketeAuffrischen(alt);
  assert.ok(f.bim.some((p) => p.text === "Mein eigenes Paket"));
  assert.ok(f.bim.some((p) => p.preis === 1250));
  assert.ok(!f.bim.some((p) => p.text.startsWith("Entwässerungsgesuch Einfamilienhaus nach")));
  const eigen = { bim: [{ text: "Nur meins", preis: 1 }] };
  assert.equal(paketeAuffrischen(eigen), eigen);
});
