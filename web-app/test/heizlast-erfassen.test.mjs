// Tests für die Grundriss-Erfassung, ohne echten Claude-Aufruf (Attrappe statt API)
import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { grundrissAuslesen, entwurfAusErfassung, nachrichtBauen, geschossRang, kostenDollar, fehlerText, ERFASSUNG_SCHEMA } from "../src/heizlast/erfassen.js";
import { kennungenBehalten, heizlastApi, heizlastUebernehmen, HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { d1, EINSTELLUNGEN } from "./hilfe/d1.mjs";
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
  ], { baujahr: 1965 }, attrappe({ stop_reason: "end_turn", model: "claude-opus-5-6", usage: {}, content: [{ type: "text", text: JSON.stringify(BEISPIEL_ERFASSUNG) }] }, m));
  assert.equal(r.daten.geschosse.length, 2);
  const inhalt = m.params.messages[0].content;
  assert.equal(inhalt[0].type, "document");
  assert.equal(inhalt[1].type, "image");
  assert.match(inhalt[2].text, /Baujahr: 1965/);
  assert.equal(m.params.model, "claude-opus-5-6");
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

// Kleine Helfer für erfundene Häuser
const kiRaum = (name, nutzung, mehr = {}) => ({ name, nutzung, beheizt: true, flaeche_plan: 20, laenge: 5, breite: 4, raumhoehe: 2.5, dachschraege: false, aussenwaende: [], nachbarn: [], unsicher: null, ...mehr });
const kiWand = (richtung, laenge) => ({ richtung, laenge, laenge_quelle: "masskette", fenster: [], tueren: [] });
const haus = (...geschosse) => ({ plan_hinweise: "", unklarheiten: [], geschosse });
const teil = (e, raum, text) => e.raeume.find((r) => r.name === raum).bauteile.find((b) => b.bezeichnung.includes(text));

test("Zwei Obergeschosse: nur das oberste bekommt die oberste Decke", () => {
  assert.ok(geschossRang({ name: "2. OG", lage: "obergeschoss" }) > geschossRang({ name: "1. OG", lage: "obergeschoss" }));
  const e = entwurfAusErfassung(haus(
    { name: "EG", lage: "erdgeschoss", raeume: [kiRaum("Unten", "wohnen")] },
    { name: "2. OG", lage: "obergeschoss", raeume: [kiRaum("Oben", "wohnen")] },
    { name: "1. OG", lage: "obergeschoss", raeume: [kiRaum("Mitte", "wohnen")] },
  ));
  assert.ok(teil(e, "Oben", "Oberste Geschossdecke"));
  assert.equal(e.raeume.find((r) => r.name === "Mitte").bauteile.length, 0);
});

test("Beheizter Keller: Wände und Boden am Erdreich, zur Kontrolle markiert", () => {
  const e = entwurfAusErfassung(haus(
    { name: "KG", lage: "keller", raeume: [kiRaum("Hobby", "wohnen", { aussenwaende: [kiWand("N", 5)] })] },
    { name: "EG", lage: "erdgeschoss", raeume: [kiRaum("Wohnen", "wohnen", { aussenwaende: [kiWand("N", 5)] })] },
  ));
  const w = teil(e, "Hobby", "Kellerwand");
  assert.deepEqual([w.typ, w.gegen], ["KW", "erdreich"]);
  assert.ok(w.unsicher);
  assert.equal(teil(e, "Hobby", "Bodenplatte").gegen, "erdreich");
  assert.equal(teil(e, "Wohnen", "Außenwand").gegen, "aussen");
});

test("Teilweise beheizter Keller: Räume darüber bekommen einen markierten Boden", () => {
  const e = entwurfAusErfassung(haus(
    { name: "KG", lage: "keller", raeume: [kiRaum("Hobby", "wohnen"), kiRaum("Lager", "nebenraum", { beheizt: false })] },
    { name: "EG", lage: "erdgeschoss", raeume: [kiRaum("Wohnen", "wohnen")] },
  ));
  const b = teil(e, "Wohnen", "unbeheiztem Raum darunter");
  assert.equal(b.gegen, "unbeheizt");
  assert.ok(b.unsicher);
});

test("Innenwand nur auf einer Seite genannt: die andere Seite wird ergänzt", () => {
  const nachbar = (raum_name, laenge) => ({ art: "raum", raum_name, geschoss: "EG", wandlaenge: laenge });
  const bau = (flur) => entwurfAusErfassung(haus({ name: "EG", lage: "erdgeschoss", raeume: [
    kiRaum("Bad", "bad", { nachbarn: [nachbar("Schlafen", 3)] }), kiRaum("Schlafen", "schlafen", { nachbarn: flur })] }));
  const e = bau([]);
  const hin = teil(e, "Bad", "Wand zu Schlafen"), her = teil(e, "Schlafen", "Wand zu Bad");
  assert.equal(her.laenge, 3);
  assert.equal(her.raum, e.raeume.find((r) => r.name === "Bad").id);
  assert.ok(!("_paar" in hin) && !("_paar" in her));
  assert.match(teil(bau([nachbar("Bad", 4.2)]), "Bad", "Wand zu Schlafen").unsicher, /4,2 m/);
});

test("Antwort passt nicht zum Format: einmal neu versuchen, dann verständliche Meldung", async () => {
  const d = [{ name: "a.png", typ: "image/png", daten: "QQ==" }];
  const falsch = { stop_reason: "schema_enforcement_failed", content: [] };
  const gut = { stop_reason: "end_turn", model: "claude-opus-5-6", usage: {}, content: [{ type: "text", text: JSON.stringify(BEISPIEL_ERFASSUNG) }] };
  const reihe = (...a) => { const c = { n: 0, beta: { messages: { stream: () => ({ finalMessage: async () => a[c.n++] }) } } }; return c; };
  const c = reihe(falsch, gut);
  assert.equal((await grundrissAuslesen({}, d, {}, c)).daten.geschosse.length, 2);
  assert.equal(c.n, 2);
  await assert.rejects(grundrissAuslesen({}, d, {}, reihe(falsch, falsch, gut)), /zweimal/);
});

test("Fehler von Claude in einfachen Worten, Kosten je Plan", () => {
  const api = (status, message) => Anthropic.APIError.generate(status, { error: { message } }, message, new Headers());
  assert.match(fehlerText(api(401, "invalid x-api-key")), /Schlüssel/);
  assert.match(fehlerText(api(400, "Your credit balance is too low")), /Guthaben/);
  assert.match(fehlerText(api(429, "rate")), /ausgelastet/);
  assert.match(fehlerText(api(529, "overloaded")), /nicht erreichbar/);
  assert.equal(kostenDollar("claude-opus-5-6", { input_tokens: 10000, output_tokens: 5000 }).toFixed(2), "0.14");
  assert.equal(kostenDollar("claude-opus-5-6", { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 10000, cache_read_input_tokens: 100000 }).toFixed(3), "0.070");
  assert.equal(kostenDollar("unbekannt", {}), null);
});

test("Erneutes Auslesen behält die Kennungen gleicher Räume", () => {
  const neu = [{ id: "n1", geschoss: "EG", name: "Bad", bauteile: [] }, { id: "n2", geschoss: "EG", name: "Flur", bauteile: [{ raum: "n1" }] }];
  const r = kennungenBehalten(neu, [{ id: "alt", geschoss: "EG", name: "bad" }]);
  assert.deepEqual(r.map((x) => x.id), ["alt", "n2"]);
  assert.equal(r[1].bauteile[0].raum, "alt");
});

test("Neues Projekt ohne Wärmebrücken-Zuschlag; alte Raumliste bleibt zum Zurückholen", async () => {
  const env = d1([...HEIZLAST_SCHEMA, EINSTELLUNGEN]);
  const p = await heizlastApi(env, "/heizlast", "POST", { name: "Muster" });
  assert.equal(p.daten.gebaeude.waermebruecke, undefined);
  await heizlastUebernehmen(env, p.id, BEISPIEL_ERFASSUNG, { modell: "claude-opus-5-6" });
  const z = await heizlastUebernehmen(env, p.id, BEISPIEL_ERFASSUNG, { modell: "claude-opus-5-6" });
  assert.equal(z.daten.raeume_vorher.raeume.length, 8);
  assert.deepEqual(z.daten.raeume.map((r) => r.id), z.daten.raeume_vorher.raeume.map((r) => r.id));
});
