// Kontakt-Mails der Agent-Treffer: nur verschlüsselt im öffentlichen Repo (src/treffer-geheim.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { trefferVerbergen, trefferAufdecken, mailsBehalten } from "../src/treffer-geheim.js";

const T = { id: "bim|1", titel: "BIM-Koordination", mailGewinner: "anna.muster@buero.example", mailAuftraggeber: "vergabe@stadt.example",
  entwurf: { an: "anna.muster@buero.example", betreff: "Zuschlag", text: "Guten Tag" } };

test("Ohne Schlüssel: Mails fliegen ganz raus, Rest bleibt", async () => {
  const v = await trefferVerbergen(T, "");
  assert.equal(v.mailGewinner, undefined);
  assert.equal(v.mailAuftraggeber, undefined);
  assert.equal(v.entwurf.an, "");
  assert.equal(v.entwurf.text, "Guten Tag");
  assert.equal(v.geheim, undefined);
  assert.ok(!JSON.stringify(v).includes("@"));
  assert.equal(T.mailGewinner, "anna.muster@buero.example", "Original unverändert");
});

test("Mit Schlüssel: verschlüsselt, App deckt mit gleichem Schlüssel wieder auf", async () => {
  const v = await trefferVerbergen(T, "geheim-123");
  assert.ok(v.geheim && !JSON.stringify(v).includes("@"));
  const a = await trefferAufdecken(v, "geheim-123");
  assert.equal(a.mailGewinner, T.mailGewinner);
  assert.equal(a.mailAuftraggeber, T.mailAuftraggeber);
  assert.equal(a.entwurf.an, T.entwurf.an);
  assert.equal(a.geheim, undefined);
  const falsch = await trefferAufdecken(v, "anderer");
  assert.equal(falsch.mailGewinner, undefined, "falscher Schlüssel: keine Mails, kein Absturz");
  // zweiter Agent-Lauf über den schon verschlüsselten Treffer: Geheimnis bleibt erhalten
  const nochmal = await trefferVerbergen(v, "geheim-123");
  assert.equal(nochmal.geheim, v.geheim);
});

test("App behält schon gespeicherte Mails, wenn keine mitkommen", () => {
  const neu = { id: "bim|1", titel: "neu", entwurf: { an: "", text: "x" } };
  const m = mailsBehalten(neu, T);
  assert.equal(m.mailGewinner, T.mailGewinner);
  assert.equal(m.entwurf.an, T.entwurf.an);
  assert.equal(m.titel, "neu");
  assert.equal(mailsBehalten(neu, null), neu);
});

test("Öffentliches Repo: keine E-Mail-Adressen in Trefferdatei und SHK-Startliste", () => {
  const mail = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/;
  for (const f of ["../daten/treffer.json", "src/shk-startliste.js"]) {
    const s = fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!mail.test(s), f + " enthält eine E-Mail-Adresse: " + (s.match(mail) || [])[0]);
  }
});
