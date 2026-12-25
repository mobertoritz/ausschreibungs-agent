// KI-Hilfe fürs CAD, ohne echten Claude-Aufruf: selbst gebaute gute, schlechte und kaputte Antworten
import { test } from "node:test";
import assert from "node:assert/strict";
import { planBildLesen, antwortPruefen, cadKiApi, CAD_KI_SCHEMA } from "../src/cad-ki.js";
import { bildGroesse, passtInsBild, kiInPlan, kiRahmen, massstabMitKi } from "../public/cad/einlesen/ki.js";
import { erkennen, planAusBild, pruefliste } from "../public/cad/einlesen/ablauf.js";
import { haus, zeichnen, bild } from "./hilfe/einlesen-haus.mjs";

const B = 1300, H = 1220, eingabe = { bild: "QUJD", typ: "image/png", breite: B, hoehe: H };
const attrappe = (antworten, merker = { n: 0 }) => ({ beta: { messages: { stream: (p) => { merker.p = p; const a = antworten[Math.min(merker.n++, antworten.length - 1)]; return { finalMessage: async () => { if (a instanceof Error) throw a; return a; } }; } } } });
const sagt = (x) => ({ stop_reason: "end_turn", model: "claude-opus-5-6", usage: { input_tokens: 5000, output_tokens: 1000 }, content: [{ type: "text", text: typeof x === "string" ? x : JSON.stringify(x) }] });
const leer = { massstab: null, raeume: [], masse: [], oeffnungen: [], fehlende_waende: [], hinweise: [] };

test("Ohne Schlüssel: klare Meldung, der Rest geht weiter", async () => {
  await assert.rejects(planBildLesen({}, eingabe), (e) => e.code === "kein_schluessel" && e.status === 409 && /ohne KI eingelesen/.test(e.message));
  assert.deepEqual((await cadKiApi({}, "/cad-ki", "GET")).bereit, false);
});
test("Anfrage: Bild statt PDF, feste Form, absolute Bildpunkte", async () => {
  const m = { n: 0 }, r = await planBildLesen({}, eingabe, attrappe([sagt({ ...leer, raeume: [{ name: "Bad", x: 5, y: 9, flaeche_m2: 7.6, hoehe_m: 2.5 }] })], m));
  assert.equal(m.p.messages[0].content[0].type, "image"); assert.equal(m.p.output_config.format.schema, CAD_KI_SCHEMA); assert.match(m.p.messages[0].content[1].text, /1300 .*1220/); assert.match(m.p.system, /absolute Bildpunkte/);
  assert.equal(r.raeume[0].name, "Bad"); assert.ok(Math.abs(r.kosten - 0.04) < 1e-9);
});
test("Ungültige Bilder werden vor dem Aufruf abgelehnt", async () => {
  const c = attrappe([sagt(leer)]);
  await assert.rejects(planBildLesen({}, { ...eingabe, typ: "application/pdf" }, c), /PNG oder JPG/);
  await assert.rejects(planBildLesen({}, { ...eingabe, breite: 4000, hoehe: 3000 }, c), /zu groß/);
  await assert.rejects(planBildLesen({}, { ...eingabe, bild: "<<<" }, c), /beschädigt/);
  await assert.rejects(planBildLesen({}, {}, c), /fehlt das Bild/);
});
test("Kaputte Antwort: einmal neu versuchen, dann verständlich melden", async () => {
  let m = { n: 0 };
  assert.equal((await planBildLesen({}, eingabe, attrappe([sagt("{ kaputt"), sagt({ ...leer, massstab: "M 1:100" })], m))).massstab, 100); assert.equal(m.n, 2);
  for (const a of [sagt("kein json"), sagt("[]"), sagt("null"), sagt('{"foo":1}'), sagt(""), { stop_reason: "schema_enforcement_failed", content: [] }]) {
    m = { n: 0 }; await assert.rejects(planBildLesen({}, eingabe, attrappe([a], m)), /keine brauchbare Antwort/); assert.equal(m.n, 2);
  }
  await assert.rejects(planBildLesen({}, eingabe, attrappe([{ stop_reason: "refusal", content: [] }])), /nicht ausgewertet/);
  await assert.rejects(planBildLesen({}, eingabe, attrappe([{ stop_reason: "max_tokens", content: [] }])), /nur ein Geschoss/);
  await assert.rejects(planBildLesen({}, eingabe, attrappe([new Error("Netz weg")])), /Claude konnte den Plan nicht auslesen/);
});
test("Unsinn in der Antwort fällt weg und wird gezählt", () => {
  const d = antwortPruefen({ massstab: "ungefähr", raeume: [{ name: "Bad", x: 10, y: 10, flaeche_m2: -4, hoehe_m: 250 }, { name: "", x: 1, y: 1 }, { name: "Außerhalb", x: 9999, y: 1 }, { name: "<img onerror=x>Flur", x: 3, y: 3 }, null],
    masse: [{ meter: 3, x1: 5, y1: 5, x2: 5, y2: 5 }, { meter: "4", x1: 0, y1: 0, x2: 90, y2: 0 }, { text: "3,00", meter: 3, x1: 0, y1: 0, x2: 90, y2: 0 }], oeffnungen: [{ art: "loch", x: 1, y: 1 }], fehlende_waende: "nein", hinweise: [1, "Treppe unlesbar"] }, 100, 100);
  assert.deepEqual(d.raeume.map((r) => [r.name, r.flaeche_m2, r.hoehe_m]), [["Bad", null, null], ["img onerror=x Flur", null, null]]);
  assert.equal(d.masse.length, 1); assert.equal(d.oeffnungen.length, 0); assert.equal(d.massstab, null); assert.equal(d.verworfen, 6); assert.deepEqual(d.hinweise, ["Treppe unlesbar"]);
  assert.equal(antwortPruefen({ raeume: [{ name: "x", x: 0.4, y: -1 }] }, 100, 100), null);
});
test("Bildgröße: größtes Format, das Claude nicht selbst verkleinert", () => {
  assert.deepEqual(bildGroesse(1300, 1220), { breite: 1300, hoehe: 1220 });
  for (const [b, h] of [[3307, 2338], [2338, 3307], [9000, 1200], [4960, 7016]]) { const g = bildGroesse(b, h); assert.ok(passtInsBild(g.breite, g.hoehe)); assert.ok(Math.abs(g.breite / g.hoehe / (b / h) - 1) < 0.01); assert.ok(!passtInsBild(Math.round(g.breite * 1.03), Math.round(g.hoehe * 1.03))); }
});

// Scan des Beispielhauses mit einer Antwort, wie Claude sie geben würde (Orte auf einige Bildpunkte genau)
const JE = 79;
function scanMitKi(aendern = (k) => k, wackeln = 3) {
  const h = haus("EG"), p = planAusBild(bild(zeichnen(h))), B2 = p.breite, H2 = p.hoehe, g = bildGroesse(B2, H2); let i = 0;
  const px = (x, y) => [(x + 2) * JE + (wackeln * ((i++ * 7) % 5 - 2)) / 2, H2 - (y + 4.7) * JE + (wackeln * ((i++ * 3) % 5 - 2)) / 2]; // gleiche Lage wie in bild()
  const ki = { ...leer, raeume: h.raeume.map((r) => { const [x, y] = px(r.x, r.y); return { name: r.name, x, y, flaeche_m2: r.flaeche, hoehe_m: 2.5 }; }),
    masse: [[0, 11.24, -1.4], [0, 1.2, -0.9], [3.21, 5.2, -0.9], [6.46, 8.6, -0.9], [1.2, 3.21, -0.9]].map(([a, b, y]) => { const [x1, y1] = px(a, y), [x2, y2] = px(b, y); return { text: String(b - a), meter: +(b - a).toFixed(3), x1, y1, x2, y2 }; }),
    oeffnungen: h.waende.flatMap((w) => w.o.map((o) => { const quer = w.r[2] - w.r[0] > w.r[3] - w.r[1], u = o[0] + o[1] / 2, [x, y] = quer ? px(u, (w.r[1] + w.r[3]) / 2) : px((w.r[0] + w.r[2]) / 2, u); return { art: o[3] === "F" ? "fenster" : "tuer", x, y, breite_m: o[1], hoehe_m: o[2], bruestung_m: o[4] ?? null }; })) };
  const geprueft = antwortPruefen(aendern(ki), B2, H2);
  return { h, p, plan: kiInPlan(p, geprueft, (x, y) => [(x * B2) / g.breite, H2 - (y * H2) / g.hoehe], B2 / g.breite) };
}
test("Scan mit guter KI-Antwort: Maßstab, Namen, Flächen und Fenstermaße stimmen", () => {
  const { h, plan } = scanMitKi(), s = erkennen(plan);
  assert.equal(s.massstab.sicher, true); assert.ok(Math.abs(s.massstab.faktor * JE - 1) < 0.01, s.massstab.text);
  for (const r of h.raeume) { const e = s.gebaeude.raeume.find((x) => x.name === r.name); assert.ok(e, r.name); assert.ok(Math.abs(e.flaeche / r.flaeche - 1) < 0.02, `${r.name} ${e.flaeche}`); assert.equal(e.hoehe, 2.5); }
  assert.deepEqual(s.gebaeude.oeffnungen.filter((o) => o.art === "fenster" && o.hoehe_angenommen), []);
  assert.deepEqual(pruefliste(s), []);
});
test("Scan mit widersprüchlichen Maßen: Maßstab bleibt als unsicher markiert", () => {
  const { plan } = scanMitKi((k) => ({ ...k, raeume: k.raeume.map((r) => ({ ...r, flaeche_m2: null })), masse: k.masse.map((m, i) => ({ ...m, meter: m.meter * (1 + i * 0.4) })) }));
  const ms = massstabMitKi(plan); assert.equal(ms.sicher, false); assert.match(ms.text, /nur geschätzt/);
  assert.equal(pruefliste(erkennen(plan))[0].art, "massstab");
});
test("KI widerspricht der sicheren Erkennung: nichts wird still geändert, sondern markiert", () => {
  const { plan } = scanMitKi((k) => ({ ...k, oeffnungen: k.oeffnungen.map((o) => ({ ...o, art: "tuer" })), fehlende_waende: [{ ...{ x1: 300, y1: 700, x2: 420, y2: 560 }, dicke_m: 0.115 }] })), s = erkennen(plan);
  assert.ok(s.gebaeude.oeffnungen.filter((o) => o.art === "fenster").length >= 8); assert.ok(pruefliste(s).some((x) => /KI liest hier eine Tür/.test(x.text)));
  assert.ok(s.gebaeude.waende.some((w) => w.ki && /KI ergänzt/.test(w.unsicher)));
});
test("Leere KI-Antwort ändert am Ergebnis ohne KI nichts", () => {
  const { p, plan } = scanMitKi(() => leer), a = erkennen(p, { faktor: 1 / JE }), b = erkennen(plan, { faktor: 1 / JE });
  assert.deepEqual(b.gebaeude.waende, a.gebaeude.waende); assert.equal(erkennen(plan).massstab.faktor, null);
});

test("KI bekommt nur den bezeichneten Teil des Blatts", () => {
  const l = (x1, y1, x2, y2) => ({ a: [x1, y1], b: [x2, y2] }), linien = Array.from({ length: 30 }, (_, i) => l(300, 200 + 20 * i, 1000, 200 + 20 * i)), p = { breite: 2480, hoehe: 1754, linien, texte: [] };
  const r = kiRahmen(p); assert.deepEqual([r.x, r.y, r.b, r.h].map(Math.round), [244, 1754 - 780 - 56, 812, 692]);
  const kacheln = (g) => Math.ceil(g.breite / 28) * Math.ceil(g.hoehe / 28); assert.ok(kacheln(bildGroesse(r.b, r.h)) < 0.25 * kacheln(bildGroesse(2480, 1754)));
  const ganz = { x: 0, y: 0, b: 2480, h: 1754 };
  assert.deepEqual(kiRahmen({ ...p, linien: [...linien, l(20, 20, 2460, 1740)] }), ganz, "Blattrahmen: ganzes Blatt"); assert.deepEqual(kiRahmen({ ...p, linien: [] }), ganz);
  const k = kiRahmen({ ...p, linien: [...linien, l(20, 20, 2460, 1740)], ausschnitt: { x1: 280, y1: 180, x2: 1010, y2: 1000 } });
  assert.ok(k.x >= 280 && k.x + k.b <= 1010 && k.y >= 754 && k.y + k.h <= 1574, "nie über den gewählten Ausschnitt hinaus: " + JSON.stringify(k));
});
test("Zweites Geschoss auf demselben Blatt ablesen lässt das erste stehen", () => {
  const p = { breite: 2000, hoehe: 1000, linien: [], texte: [], masse: [] }, r = (name) => ({ raeume: [{ name, x: 50, y: 50 }], masse: [{ x1: 10, y1: 10, x2: 60, y2: 10, meter: 5, text: "5" }], oeffnungen: [{ art: "tuer", x: 20, y: 20 }], fehlende_waende: [], massstab: 100 });
  const lies = (q, name, x) => kiInPlan(q, r(name), (a, b) => [x + a, 1000 - b], 1, { x, y: 0, b: 900, h: 1000 }), namen = (q) => q.texte.map((t) => t.text).sort();
  const beide = lies(lies(p, "Küche", 0), "Bad", 1000); assert.deepEqual(namen(beide), ["Bad", "Küche", "M 1:100"]); assert.equal(beide.masse.length, 2); assert.equal(beide.ki.oeffnungen.length, 2);
  const neu = lies(beide, "Wohnen", 0); assert.deepEqual(namen(neu), ["Bad", "M 1:100", "Wohnen"]); assert.equal(neu.ki.oeffnungen.length, 2);
});
