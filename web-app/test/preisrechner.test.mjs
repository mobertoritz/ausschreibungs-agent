// Preisrechner im Angebot (public/preisrechner.js): Wohneinheiten, Eilzuschlag, Partnerrabatt, Preisliste für die Website
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { d1, EINSTELLUNGEN } from "./hilfe/d1.mjs";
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
  const env = d1([EINSTELLUNGEN, VORGANG_SCHEMA, `CREATE TABLE heizlast_projekte (id TEXT PRIMARY KEY)`]);
  const r = await vorgaengeApi(env, null, "/vorgaenge/einstellungen", "PUT", { preisregeln: { eil_prozent: 999, eil_stunden: 0, we_ab: 1, we_aufpreis: 35.5, partner_rabatt: 80 } });
  assert.deepEqual({ ...r.einstellungen.preisregeln }, { eil_prozent: 200, eil_stunden: 24, we_ab: 2, we_aufpreis: 35.5, partner_rabatt: 50 });
});
