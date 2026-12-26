// Messen, begradigen und die sparsame KI-Prüfung der verlegten Leitungen
import test from "node:test";
import assert from "node:assert/strict";
import { neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { aufwand, verlegeGuete } from "../public/cad/verlege-guete.js";
import { HOECHSTENS, kiPruefung, pruefText } from "../public/cad/ki-pruefung.js";
import { schritt } from "../public/cad/ganzes-haus.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { anwenden3d, verlegen3d, vorahnung } from "../public/cad/routing-3d.js";
import { GRUNDRISSE } from "./hilfe/grundrisse.mjs";
import { PRUEF_SCHEMA, routingKi } from "../src/cad/routing-ki.js";

const mit = (...l) => { const p = neuesProjekt("Geheimer Name"), geschoss = p.geschosse[0].id; for (const [medium, ...punkte] of l) p.elemente.push(neuesElement("leitung", { geschoss, medium, dn: 15, punkte: punkte.map((q) => [...q, -0.1]) })); return p; };
const guete = (p) => verlegeGuete(p, p.geschosse[0].id);

test("Treppenweg wird erkannt, ein einfacher Winkel nicht", () => {
  const treppe = mit(["hvl", [0, 0], [1, 0], [1, 1], [2, 1], [2, 2]]), winkel = mit(["hvl", [0, 0], [2, 0], [2, 2]]);
  assert.equal(guete(treppe).treppen.length, 1); assert.equal(guete(treppe).boegen, 3);
  assert.equal(guete(winkel).treppen.length, 0); assert.equal(guete(winkel).boegen, 1);
  assert.ok(aufwand(winkel, winkel.geschosse[0].id) < aufwand(treppe, treppe.geschosse[0].id));
});
test("Abwasser: Kreuzungen mit Druckleitungen zählen als Umstand", () => {
  const quer = mit(["sw", [2, -1], [2, 1]], ["twk", [0, 0], [4, 0]]), daneben = mit(["sw", [5, -1], [5, 1]], ["twk", [0, 0], [4, 0]]), g = guete(quer);
  assert.equal(g.abwasser, 1); assert.equal(g.kreuzungen.length, 0, "zählt getrennt von den Kreuzungen untereinander"); assert.equal(guete(daneben).abwasser, 0);
  assert.ok(aufwand(quer, quer.geschosse[0].id) > aufwand(daneben, daneben.geschosse[0].id));
});
test("Vorahnung: grobe Wege für Wasser und Heizung, ohne das Projekt zu ändern, und das Abwasser kreuzt damit seltener", () => {
  const p = GRUNDRISSE.wohnung(), geschosse = p.geschosse.map((x) => x.id); p.elemente = p.elemente.filter((e) => e.typ !== "leitung");
  const leer = JSON.stringify(p), geist = vorahnung(p, { geschosse }); assert.equal(JSON.stringify(p), leer);
  assert.ok(geist.length && geist.every((e) => e.typ === "leitung" && !["sw", "mw"].includes(e.medium)));
  const zahl = (g) => { const e = verlegen3d(p, { geschosse, medien: ["sw"], geist: g }); return geschosse.reduce((s, id) => s + verlegeGuete({ elemente: [...e.neu, ...geist] }, id).abwasser, 0); }, mitIhr = zahl(geist), ohne = zahl([]);
  assert.ok(mitIhr < ohne, `${mitIhr} statt ${ohne}`);
  assert.deepEqual(vorahnung(p, { geschosse, nur: ["x"] }), [], "einzelne Leitung: keine Vorahnung nötig");
});
test("Kreuzungen, doppelte Kreuzungen und Abstände werden gemessen", () => {
  const p = mit(["tww", [0, 0], [4, 0]], ["twk", [1, -1], [1, 1], [3, 1], [3, -1]]); assert.equal(guete(p).kreuzungen.length, 2); assert.equal(guete(p).doppelt, 1);
  const n = guete(mit(["tww", [0, 0], [4, 0]], ["twz", [0, 0.1], [2, 0.1], [2, 1], [4, 1]], ["twk", [0, -0.1], [4, -0.1]]));
  assert.ok(Math.abs(n.zirkulation.davon - 2) < 0.1 && n.zirkulation.laenge > 4.8); assert.ok(n.kaltEng > 3.9, "Kaltwasser liegt dicht am Warmwasser");
  assert.ok(guete(mit(["tww", [0, 0], [4, 0]], ["twk", [0, -0.2], [4, -0.2]])).kaltEng < 0.01);
});

const haus = () => { const p = beispielProjekt(); anwenden3d(p, verlegen3d(p, { geschosse: p.geschosse.map((g) => g.id) })); return p; };
test("KI-Prüfung: ein Aufruf, kurzer Text ohne Projektname, Befunde zeigen auf die Teile", async () => {
  const p = haus(); p.name = "Geheimer Name"; p.projekt = { ...(p.projekt || {}), bauherr: "Frau Beispiel" }; let rufe = 0, gesehen = "";
  const r = await kiPruefung(p, {}, async (text, art) => { rufe++; gesehen = text; assert.equal(art, "pruefung"); return { antwort: { befunde: [{ text: "Hier fehlt ein Puffer (G1, L2).", teile: ["G1", "L2", "X9"] }, { text: " " }, ...Array(9).fill({ text: "Noch etwas.", teile: [] })] }, kosten: 0.01 }; });
  assert.equal(rufe, 1); assert.ok(gesehen.length < 20000); assert.doesNotMatch(gesehen, /Geheimer|Frau Beispiel/);
  assert.equal(r.befunde.length, HOECHSTENS); assert.equal(r.befunde[0].text, "Hier fehlt ein Puffer."); assert.equal(r.befunde[0].els.length, 2); assert.ok(r.befunde[0].els.every((i) => p.elemente.some((e) => e.id === i))); assert.equal(r.kosten, 0.01);
});
test("KI-Prüfung: gleiche Geschosse stehen nur einmal im Text, ihre Teile werden trotzdem alle gezeigt", () => {
  const p = mit(["hvl", [0, 0], [3, 0]]), g = p.geschosse[0], id = "og2"; p.geschosse.push({ ...g, id, name: "Oben", kurz: "OG2", z: 3 }); p.elemente.push({ ...structuredClone(p.elemente.at(-1)), id: "kopie", geschoss: id });
  const a = pruefText(p); assert.match(a.text, /genau wie/); assert.equal(a.ids.get("L1").length, 2);
});
test("KI-Prüfung: ohne Schlüssel, bei Unsinn und ohne Leitungen geht alles weiter", async () => {
  const p = haus(), ohne = await kiPruefung(p, {}, async () => { throw new Error("Noch kein Claude-Schlüssel hinterlegt."); }); assert.deepEqual(ohne.befunde, []); assert.match(ohne.fehler, /Schlüssel/);
  assert.match((await kiPruefung(p, {}, async () => ({ antwort: "?" }))).fehler, /nicht brauchbar/);
  let rufe = 0; assert.match((await kiPruefung(neuesProjekt("leer"), {}, async () => { rufe++; })).fehler, /keine Leitungen/); assert.equal(rufe, 0);
  assert.equal((await kiPruefung(p, {}, async () => ({ antwort: { befunde: [] } }))).fehler, undefined);
});
test("„Ganzes Haus“: mit KI kommt ihr Hinweis auf die Prüfliste, ohne Haken wird nicht gefragt", async () => {
  const p = haus(), arten = [], frage = async (t, art) => { arten.push(art); return { antwort: { befunde: [{ text: "Es fehlt etwas.", teile: ["L1"] }] } }; };
  const text = (r) => JSON.stringify(r);
  assert.match(text(await schritt(structuredClone(p), "berechnung", { ki: true }, { frage })), /Hinweis der KI, bitte selbst prüfen: Es fehlt etwas/); assert.deepEqual(arten, ["pruefung"]);
  assert.doesNotMatch(text(await schritt(structuredClone(p), "berechnung", { ki: false }, { frage })), /Hinweis der KI/); assert.equal(arten.length, 1);
});
test("KI-Server: Prüfung nutzt eigene Anweisung und Antwortform und bleibt sparsam", async () => {
  let an; const c = (a) => ({ beta: { messages: { stream: (x) => { an = x; return { finalMessage: async () => a }; } } } }), ok = { stop_reason: "end_turn", model: "claude-opus-5-6", usage: { input_tokens: 5000, output_tokens: 500 }, content: [{ type: "text", text: '{"befunde":[]}' }] };
  assert.deepEqual((await routingKi({}, { text: "GESCHOSS", art: "pruefung" }, c(ok))).antwort, { befunde: [] });
  assert.equal(an.output_config.format.schema, PRUEF_SCHEMA); assert.equal(an.output_config.effort, "low"); assert.match(an.system, /Anlagenmechaniker/);
  await assert.rejects(routingKi({}, { text: "x", art: "pruefung" }), /Noch kein Claude-Schlüssel/);
});
