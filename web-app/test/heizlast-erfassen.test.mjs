// Tests für die Grundriss-Erfassung, ohne echten Claude-Aufruf (Attrappe statt API)
import { test } from "node:test";
import assert from "node:assert/strict";
import { grundrissAuslesen, entwurfAusErfassung, nachrichtBauen, ERFASSUNG_SCHEMA } from "../src/heizlast/erfassen.js";
import { BEISPIEL_ERFASSUNG, BEISPIEL_GEBAEUDE } from "../src/heizlast/beispiel.js";
import { berechne, pruefeErfassung } from "../src/heizlast/rechnen.js";

const attrappe = (antwort, merker = {}) => ({
  beta: { messages: { stream: (params) => { merker.params = params; return { finalMessage: async () => antwort }; } } },
});

test("Ohne Schlüssel kommt eine verständliche Meldung", async () => {
  await assert.rejects(grundrissAuslesen({}, [{ name: "a.pdf", typ: "application/pdf", daten: "AA" }]), /Schlüssel/);
});

test("Anfrage an Claude: PDF als Dokument, Bild als Bild, Schema und Modell gesetzt", async () => {
  const m = {};
  const r = await grundrissAuslesen({}, [
    { name: "EG.pdf", typ: "application/pdf", daten: "QQ==" },
    { name: "OG.jpg", typ: "image/jpeg", daten: "QQ==" },
  ], { baujahr: 1965 }, attrappe({ stop_reason: "end_turn", model: "claude-opus-5-5", usage: {}, content: [{ type: "text", text: JSON.stringify(BEISPIEL_ERFASSUNG) }] }, m));
  assert.equal(r.daten.geschosse.length, 2);
  const inhalt = m.params.messages[0].content;
  assert.equal(inhalt[0].type, "document");
  assert.equal(inhalt[1].type, "image");
  assert.match(inhalt[2].text, /Baujahr: 1965/);
  assert.equal(m.params.model, "claude-opus-5-5");
  assert.equal(m.params.output_config.format.type, "json_schema");
});

test("Ablehnung und abgeschnittene Antwort werden gemeldet", async () => {
  const d = [{ name: "a.png", typ: "image/png", daten: "QQ==" }];
  await assert.rejects(grundrissAuslesen({}, d, {}, attrappe({ stop_reason: "refusal", content: [] })), /abgelehnt/);
  await assert.rejects(grundrissAuslesen({}, d, {}, attrappe({ stop_reason: "max_tokens", content: [] })), /zu lang/);
  assert.throws(() => nachrichtBauen([{ name: "x.dwg", typ: "application/acad", daten: "" }]), /nicht unterstützt/);
});

test("Schema: jedes Objekt ist streng (alle Felder Pflicht, keine Zusatzfelder)", () => {
  const pruefe = (s, pfad) => {
    if (s.anyOf) return s.anyOf.forEach((x) => pruefe(x, pfad));
    if (s.type === "object") {
      assert.equal(s.additionalProperties, false, pfad);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), pfad);
      for (const [k, v] of Object.entries(s.properties)) pruefe(v, pfad + "." + k);
    }
    if (s.type === "array") pruefe(s.items, pfad + "[]");
  };
  pruefe(ERFASSUNG_SCHEMA, "$");
});

test("Beispiel: Entwurf aus der Erfassung lässt sich ohne Fehler rechnen", () => {
  const e = entwurfAusErfassung(BEISPIEL_ERFASSUNG, BEISPIEL_GEBAEUDE);
  assert.equal(e.raeume.length, 8);
  const bad = e.raeume.find((r) => r.name === "Bad");
  assert.ok(bad.bauteile.some((b) => b.gegen === "beheizt"), "Bad grenzt an kühlere Räume");
  assert.ok(bad.bauteile.some((b) => b.katalog === "DE_OBEN"), "OG hat oberste Geschossdecke");
  const wohnen = e.raeume.find((r) => r.name === "Wohnen/Essen");
  assert.ok(wohnen.bauteile.some((b) => b.katalog === "FB_UNTEN"), "EG hat Kellerdecke");
  const projekt = { gebaeude: BEISPIEL_GEBAEUDE, raeume: e.raeume };
  const erg = berechne(projekt);
  assert.deepEqual(erg.hinweise.filter((h) => h.stufe === "fehler"), []);
  assert.ok(erg.gebaeude.phi_HL > 5000 && erg.gebaeude.phi_HL < 20000, String(erg.gebaeude.phi_HL));
  assert.deepEqual(pruefeErfassung(projekt).filter((h) => h.stufe !== "info"), []);
  for (const r of erg.raeume) console.log(r.name.padEnd(14), Math.round(r.phi_HL), "W", Math.round(r.w_m2), "W/m²");
  console.log("Gebäude", Math.round(erg.gebaeude.phi_HL), "W, Summe Räume", Math.round(erg.gebaeude.summe_raeume));
});
