// Handskizze: Foto auf den Plan legen, Antwort der KI prüfen, Teile übernehmen, Aufruf auf dem Server
import { test } from "node:test";
import assert from "node:assert/strict";
import { abbilden, ausPunkten, einrasten, fotoMangel, fotoVorbereiten, griffpunkte, lageFinden, entzerren, planRahmen, umkehren } from "../public/cad/skizze/lage.js";
import { anfrage, antwortPruefen, anwenden, begradigen, bereit, strichbild, teileAus, vorschau } from "../public/cad/skizze/teile.js";
import { SKIZZE_SCHEMA, skizzeKi } from "../src/cad/skizze-ki.js";
import { ladeWunsch } from "../public/cad/chat.js";
import { netz } from "../public/cad/modell.js";
import { fotoMalen } from "./hilfe/skizze-foto.mjs";
import { GEGENSTAENDE, GESCHOSS as OG, LEITUNGEN, antwort, haus } from "./hilfe/skizze-beispiel.mjs";

const ECKEN = [[60, 1120], [1560, 1060], [1330, 150], [260, 90]], rgb = (f) => [1, 3, 5].map((i) => parseInt(f.slice(i, i + 2), 16));
const abweichung = (H, wahr) => Math.max(...[[0, 0], [10, 0], [10, 8], [0, 8], [5, 4]].map((q) => { const a = abbilden(umkehren(wahr), abbilden(H, q)); return Math.hypot(a[0] - q[0], a[1] - q[1]); }));
const B = 2400, r = planRahmen(haus(), OG, 1.2), H0 = Math.round((B * (r.y1 - r.y0)) / (r.x1 - r.x0)), px = B / (r.x1 - r.x0), ort = (x, y) => [r.x0 + x / px, r.y1 - y / px];
const teileVon = (p, deckung) => teileAus(p, OG, antwortPruefen(antwort(B, H0), B, H0), ort, deckung);

test("Foto: Lage wird bei schrägem, gedrehtem und kopfstehendem Blatt gefunden", () => {
  const p = haus();
  for (const ecken of [ECKEN, [[1500, 1150], [1450, 60], [120, 130], [90, 1090]], [[1500, 80], [140, 60], [60, 1140], [1560, 1120]]]) {
    const { bild, H } = fotoMalen(p, OG, { ecken, striche: LEITUNGEN.filter((l) => l.farbe).map((l) => ({ p: l.punkte, farbe: rgb(l.farbe) })) }), l = lageFinden(fotoVorbereiten(bild), p, OG);
    assert.ok(l && l.sicher && abweichung(l.H, H) < 0.06, JSON.stringify([ecken, l && abweichung(l.H, H)]));
  }
});
test("Foto: verzogene Ecke rastet wieder ein, leeres Bild wird erklärt, sehr schräg gilt als unsicher", () => {
  const p = haus(), Q = griffpunkte(p, OG), { bild, H } = fotoMalen(p, OG, { ecken: [[20, 1180], [1580, 1000], [1250, 250], [380, 120]] }), F = fotoVorbereiten(bild), auto = lageFinden(F, p, OG);
  assert.ok(!auto || !auto.sicher || abweichung(auto.H, H) < 0.1, "falsche Lage darf nicht als sicher gelten");
  const f = Q.map((q) => abbilden(H, q)); f[0] = [f[0][0] + 25, f[0][1] + 20]; assert.ok(abweichung(einrasten(F, p, OG, ausPunkten(Q, f)).H, H) < 0.08);
  const leer = { width: 800, height: 600, data: new Uint8ClampedArray(800 * 600 * 4).fill(140) }; assert.match(fotoMangel(fotoVorbereiten(leer)), /keine klaren Linien/); assert.equal(fotoMangel(F), "");
});
test("Striche im Foto: gezeichnete Leitungen sind gedeckt, erfundene werden zur Frage", () => {
  const p = haus(), { bild, H } = fotoMalen(p, OG, { ecken: ECKEN, striche: LEITUNGEN.filter((l) => l.farbe).map((l) => ({ p: l.punkte, farbe: rgb(l.farbe) })) }), k = 100, gerade = entzerren(bild, H, r, k), d = strichbild(p, OG, gerade, r, k);
  for (const l of LEITUNGEN) assert.ok(l.farbe ? d(l.punkte) > 0.7 : d(l.punkte) < 0.2, `${l.medien} ${d(l.punkte)}`);
  const t = teileVon(p, d).filter((x) => x.art === "leitung"); assert.match(t[5].frage, /kaum ein Strich/); assert.equal(t[0].offen, false);
});
test("Antwort der KI: nur Bekanntes im Bild, Paare, Text ohne HTML", () => {
  const a = antwortPruefen({ leitungen: [{ medien: ["tww", "twk"], punkte: [{ x: 1, y: 1 }, { x: 99, y: 1 }], dn: 9999, sicher: true, auswahl: ["gibtsnicht", "sw"] }, { medien: ["sw"], punkte: [{ x: 1, y: 1 }, { x: 500, y: 1 }], sicher: true }, { medien: ["sw", "hvl"], punkte: [{ x: 1, y: 1 }, { x: 50, y: 1 }], sicher: true }],
    gegenstaende: [{ art: "constructor", x1: 1, y1: 1, x2: 9, y2: 9, sicher: true, frage: "", auswahl: [] }, { art: "wc", x1: 30, y1: 30, x2: 10, y2: 10, sicher: true, frage: "<b>hm</b>", auswahl: [] }], straenge: "x", notizen: [null], hinweise: [3, "ok"] }, 100, 100);
  assert.deepEqual(a.leitungen.map((l) => [l.medien, l.dn, l.auswahl, l.sicher]), [[["twk", "tww"], 0, ["sw"], true], [[], 0, [], false]]); assert.equal(a.gegenstaende.length, 1); assert.equal(a.gegenstaende[0].x1, 10); assert.ok(!/[<>]/.test(a.gegenstaende[0].frage)); assert.equal(a.verworfen, 3); assert.deepEqual(a.hinweise, ["ok"]);
  for (const x of [null, [], "a", {}]) assert.equal(antwortPruefen(x, 100, 100), null);
});
test("Unsicheres bleibt draußen, bis es beantwortet ist", () => {
  const p = haus(), t = teileVon(p), o = t.filter((x) => x.offen); assert.equal(o.length, 2); assert.ok(o.every((x) => !bereit(x)));
  const vorher = JSON.stringify(p), v = vorschau(p, OG, t); assert.equal(JSON.stringify(p), vorher, "Vorschau darf das Projekt nicht ändern"); assert.ok(!v.ids[o[0].id] && Object.keys(v.ids).length === t.filter(bereit).length); for (const x of t.filter(bereit)) assert.ok(v.bild[x.id].length, x.id);
  o.forEach((x) => { x.offen = false; if (x.art === "gegenstand") x.was = "dusche"; }); t.find((x) => x.was === "wanne").an = false; const e = anwenden(p, OG, t);
  assert.equal(p.elemente.filter((x) => x.art === "dusche").length, 1); assert.equal(p.elemente.filter((x) => x.art === "wanne").length, 0); assert.ok(e.alle.every((i) => p.elemente.some((x) => x.id === i)));
});
test("Übernehmen: Gegenstände an der Wand, Leitungen gerade und angeschlossen, Strang in allen Geschossen", () => {
  const p = haus(), t = teileVon(p); t.find((x) => x.art === "strang" && x.medien[0] === "sw").alle = true; t.filter((x) => x.art === "leitung").at(-1).an = false; anwenden(p, OG, t);
  const g = (a) => p.elemente.find((e) => e.art === a), wc = g("wc"), hk = g("heizkoerper"); assert.deepEqual([wc.p[1], wc.drehung], [7.82, 180]); assert.equal(g("wanne").p[0], 9.82); assert.deepEqual([hk.p, hk.drehung], [[2, 0.18], 0], "mittig unterm Fenster");
  for (const e of p.elemente.filter((x) => x.typ === "leitung")) for (let i = 1; i < e.punkte.length; i++) { const w = (Math.atan2(e.punkte[i][1] - e.punkte[i - 1][1], e.punkte[i][0] - e.punkte[i - 1][0]) * 180) / Math.PI, a = Math.abs(w / 45 - Math.round(w / 45)) * 45; assert.ok(a < 1, `${e.medium} ${w}`); }
  assert.equal(netz(p).offen.length, 2, "nur die zwei losen Enden der Heizung"); assert.deepEqual(p.elemente.filter((e) => e.typ === "strang" && e.medium === "sw").map((e) => e.geschoss).sort(), ["eg", "og"]);
  // Dasselbe Blatt noch einmal: nichts doppelt
  assert.equal(teileVon(p).filter((x) => x.an && !x.offen && x.art !== "leitung").length, 0); assert.ok(GEGENSTAENDE.length > 3);
});
test("Zittriger Strich wird gerade, echter Knick bleibt", () => {
  assert.deepEqual(begradigen([[0, 0], [1, 0.03], [2, -0.02], [3, 0.02]]).length, 2); const k = begradigen([[0, 0], [2, 0.03], [2.02, 2]]); assert.equal(k.length, 3); assert.ok(Math.abs(k[1][0] - 2) < 0.05);
  assert.equal(begradigen([[0, 0], [0.01, 0]]), null);
});
test("Text für die KI nennt Räume und Hinweis, aber nicht Projekt und Bauherr", () => {
  const p = haus(); p.name = "Haus Geheim"; p.plankopf = { ...p.plankopf, bauherr: "Familie Geheim" }; const t = anfrage(p, OG, r, px, "Blau ist Kaltwasser"); assert.match(t, /Bad \d+\/\d+/); assert.match(t, /Blau ist Kaltwasser/); assert.ok(!/Geheim/.test(t));
});
test("Server: Aufruf, Schema und Fehler", async () => {
  const stream = (a) => ({ beta: { messages: { stream: (x) => ({ finalMessage: async () => { stream.zuletzt = x; if (a instanceof Error) throw a; return a; } }) } } });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(200).fill(0)]).toString("base64"), body = { bild: jpg, typ: "image/jpeg", breite: 1400, hoehe: 1100, text: "RÄUME" }, gut = { model: "claude-opus-5-6", stop_reason: "end_turn", usage: { input_tokens: 9000, output_tokens: 3000 }, content: [{ type: "text", text: JSON.stringify(antwort(1400, 1100)) }] };
  const a = await skizzeKi({}, body, stream(gut)); assert.equal(a.leitungen.length, LEITUNGEN.length); assert.ok(a.kosten > 0.05 && a.kosten < 0.2, a.kosten); assert.equal(stream.zuletzt.messages[0].content[0].type, "image"); assert.match(stream.zuletzt.messages[0].content[1].text, /1400 Bildpunkte breit und 1100/);
  const alleFelder = (s) => { if (s.type === "object") { assert.deepEqual(s.required, Object.keys(s.properties)); assert.equal(s.additionalProperties, false); Object.values(s.properties).forEach(alleFelder); } if (s.items) alleFelder(s.items); }; alleFelder(SKIZZE_SCHEMA);
  await assert.rejects(skizzeKi({}, body), { code: "kein_schluessel" }); await assert.rejects(skizzeKi({}, { ...body, text: "x".repeat(20001) }, stream(gut)), /zu viele Teile/); await assert.rejects(skizzeKi({}, {}, stream(gut)));
  await assert.rejects(skizzeKi({}, body, stream({ ...gut, stop_reason: "max_tokens" })), (e) => /zu viel eingezeichnet/.test(e.message) && e.kosten > 0); await assert.rejects(skizzeKi({}, body, stream({ ...gut, stop_reason: "refusal" })), /nicht ausgewertet/); await assert.rejects(skizzeKi({}, body, stream({ ...gut, content: [{ type: "text", text: "{ kaputt" }] })), /nicht brauchbar/);
});
test("Chat: „Skizze laden“ öffnet das Fenster", () => {
  for (const t of ["Skizze laden", "lade meine Handskizze", "Lies die Handzeichnung ein", "Handskizze übernehmen", "öffne die Skizze vom Plan als PDF"]) assert.equal(ladeWunsch(t), "skizze", t);
  assert.equal(ladeWunsch("Grundriss laden"), "einlesen"); assert.equal(ladeWunsch("Plan übernehmen"), "");
});
