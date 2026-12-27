// KI-Zugänge für andere Büros (src/cad-zugang.js), geprüft am echten Worker. Claude ist nachgestellt, alle Namen sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { umgebung, ORIGIN } from "./hilfe/worker.mjs";
import { BUERO_WEGE, SCHAETZUNG, cadBueroApi } from "../src/cad-zugang.js";
import { OHNE, sicherungErstellen } from "../src/sicherung.js";

const geheimVon = (code) => code.split(".")[2];
const ROUTING = { medien: [], hinweise: ["Schacht prüfen"] };
const LESEN = { massstab: "1:100", raeume: [{ name: "Bad", x: 5, y: 9, flaeche_m2: 7.6, hoehe_m: 2.5 }], masse: [], oeffnungen: [], fehlende_waende: [], hinweise: [] };
const antwort = (x, usage = { input_tokens: 5000, output_tokens: 1000 }, mehr = {}) => ({ stop_reason: "end_turn", model: "claude-opus-5-6", usage, content: [{ type: "text", text: JSON.stringify(x) }], ...mehr }); // 0,04 $
const claude = (fn) => ({ beta: { messages: { stream: (p) => ({ finalMessage: async () => { const a = fn(p); if (a instanceof Error) throw a; return a; } }) } } });
const BILD = { bild: "QUJD", typ: "image/png", breite: 1300, hoehe: 1220 };

async function mitBuero(mehr = {}, felder = {}) {
  const env = umgebung({ ANTHROPIC_API_KEY: "sk-test-geheim", ...mehr }), mo = await env.anmelden();
  const r = await env.ruf("/api/cad-zugang", "POST", { name: "Büro Nord", grenze: 10, ...felder }, mo);
  assert.equal(r.status, 200, r.text);
  const z = { env, mo, id: r.j.neu.id, code: r.j.neu.code, g: geheimVon(r.j.neu.code) };
  // Aufruf mit nachgestelltem Claude
  z.ki = (weg, body, fn, g = z.g) => cadBueroApi(new Request(ORIGIN + "/api" + weg, { method: "POST", headers: { Authorization: "Bearer " + g }, body: JSON.stringify(body) }), env, weg, "POST", claude(fn));
  z.stand = async (g = z.g) => (await env.ruf("/api/cad-buero/stand", "GET", undefined, g)).j;
  z.eintrag = async (id = z.id) => (await env.ruf("/api/cad-zugang", "GET", undefined, mo)).j.zugaenge.find((x) => x.id === id);
  return z;
}

test("Mo legt an: Code enthält die Adresse, kommt nur einmal und steht nicht in der Datenbank", async () => {
  const z = await mitBuero();
  const [v, adr] = z.code.split("."); assert.equal(v, "tga1"); assert.equal(Buffer.from(adr, "base64url").toString(), ORIGIN);
  const l = await z.env.ruf("/api/cad-zugang", "GET", undefined, z.mo);
  assert.deepEqual([l.j.zugaenge[0].name, l.j.zugaenge[0].grenze, l.j.zugaenge[0].prozent, l.j.ki], ["Büro Nord", 10, 0, true]);
  assert.ok(!l.text.includes(z.g) && !/pruefsumme/.test(l.text));
  assert.ok(!JSON.stringify(z.env.roh.prepare("SELECT * FROM cad_zugaenge").all()).includes(z.g));
  assert.deepEqual(await z.stand(), { name: "Büro Nord", bereit: true, prozent: 0, bis: "" });
});

test("Verwalten geht nur mit Mos Anmeldung", async () => {
  const z = await mitBuero();
  for (const [p, m, b] of [["", "GET"], ["", "POST", { name: "X", grenze: 5 }], ["/" + z.id, "PUT", { grenze: 999 }], ["/" + z.id, "DELETE"], ["/" + z.id + "/code", "POST", {}]])
    for (const t of [undefined, z.g, z.code]) assert.equal((await z.env.ruf("/api/cad-zugang" + p, m, b, t)).status, 401, `${m} ${p}`);
  assert.equal((await z.eintrag()).grenze, 10);
});

test("Eingaben werden geprüft", async () => {
  const { env, mo } = await mitBuero();
  for (const [f, was] of [[{ name: " " }, /Namen/], [{ grenze: "" }, /Grenze/], [{ grenze: 0 }, /Grenze/], [{ grenze: 5000 }, /Grenze/], [{ grenze: null }, /Grenze/], [{ bis: "2027-13-45" }, /Datum/]]) {
    const r = await env.ruf("/api/cad-zugang", "POST", { name: "Büro", grenze: 5, ...f }, mo); assert.equal(r.status, 400); assert.match(r.j.fehler, was);
  }
  assert.equal((await env.ruf("/api/cad-zugang", "POST", { name: "Komma", grenze: "7,50" }, mo)).j.zugaenge.find((x) => x.name === "Komma").grenze, 7.5);
  assert.equal((await env.ruf("/api/cad-zugang/gibtsnicht", "PUT", { grenze: 5 }, mo)).status, 404);
});

test("Der Büro-Code öffnet keinen einzigen Weg des Auftragsmanagers", async () => {
  const z = await mitBuero();
  const kunde = "Erika Geheimkundin"; // etwas, das nie herauskommen darf
  z.env.roh.prepare("INSERT INTO aufgaben (id, titel) VALUES ('a1', ?)").run(kunde);
  z.env.roh.prepare("INSERT INTO bueros (id, name) VALUES ('b1', ?)").run(kunde);
  { const a = await z.env.ruf("/api/alles", "GET", undefined, z.mo); assert.ok(a.text.includes(kunde), "Gegenprobe: Mo sieht es. " + a.text.slice(0, 200)); }
  // Alle Wege, die im Code des Workers und seiner Teile vorkommen
  const ordner = [new URL("../src/", import.meta.url), new URL("../src/heizlast/", import.meta.url)], wege = new Set(["/alles", "/heizlast", "/heizlast/x", "/heizlast/x/cad", "/cad-ki", "/cad-ki/lesen", "/cad/routing-ki", "/cad-zugang"]);
  for (const o of ordner) for (const d of fs.readdirSync(o).filter((x) => x.endsWith(".js"))) for (const [, w] of fs.readFileSync(new URL(d, o), "utf8").matchAll(/["'`/^](\/[a-z][\w-]*(?:\/[\w-]+)*)/g)) wege.add(w);
  assert.ok(wege.size > 80, wege.size);
  let geprueft = 0;
  for (const w of wege) {
    if (/^\/(login|logout|sitzung|cad-buero)/.test(w)) continue; // öffentlich bzw. der eigene Bereich
    for (const m of ["GET", "POST", "PUT", "DELETE"]) for (const vorn of ["/api", "/api/cad-buero"]) {
      if (Object.hasOwn(BUERO_WEGE, `${m} ${vorn.slice(4)}${w}`)) continue;
      const r = await z.env.ruf(vorn + w, m, m === "GET" || m === "DELETE" ? undefined : {}, z.g);
      assert.ok([401, 404].includes(r.status), `${m} ${vorn}${w} → ${r.status}`); assert.ok(!r.text.includes(kunde)); geprueft++;
    }
  }
  assert.ok(geprueft > 600, geprueft);
  for (const w of ["/api/cad-buero/../alles", "/api/cad-buero/%2e%2e/alles", "/api/cad-buero//alles", "/api/cad-buero/constructor", "/mcp"]) { const r = await z.env.ruf(w, "GET", undefined, z.g); assert.ok([401, 404].includes(r.status), w + r.status); assert.ok(!r.text.includes(kunde)); }
  assert.deepEqual((await z.env.ruf("/api/sitzung", "GET", undefined, z.g)).j, { angemeldet: false });
  assert.deepEqual(Object.keys(BUERO_WEGE), ["GET /cad-buero/stand", "GET /cad-buero/cad-ki", "POST /cad-buero/cad-ki/lesen", "POST /cad-buero/cad/routing-ki", "POST /cad-buero/cad/chat-ki", "POST /cad-buero/cad/skizze-ki"], "Neuer Weg fürs Büro? Hier bewusst eintragen und auf fremde Daten prüfen.");
});

test("Umgekehrt gilt Mos Anmeldung nicht als Büro-Code", async () => {
  const z = await mitBuero();
  for (const t of [undefined, "", z.mo, z.code, "x".repeat(43)]) assert.equal((await z.env.ruf("/api/cad-buero/stand", "GET", undefined, t)).status, 401);
});

test("KI-Aufruf: Antwort ohne Kosten, gebucht wird der echte Preis, der Inhalt wird nirgends gespeichert", async () => {
  const z = await mitBuero(), text = "RÄUME\nBad Musterkunde: 0,0 100,0";
  const r = await z.ki("/cad-buero/cad/routing-ki", { text }, () => antwort(ROUTING)); assert.deepEqual(r, { antwort: ROUTING });
  const l = await z.ki("/cad-buero/cad-ki/lesen", BILD, () => antwort(LESEN)); assert.equal(l.raeume[0].name, "Bad"); assert.ok(!("kosten" in l) && !("modell" in l) && !("verbrauch" in l));
  const e = await z.eintrag(); assert.ok(Math.abs(e.kosten - 0.08) < 1e-9, e.kosten); assert.equal(e.aufrufe, 2); assert.ok(e.zuletzt); assert.equal(e.prozent, 1);
  const v = z.env.roh.prepare("SELECT * FROM cad_verbrauch").all(); assert.deepEqual(Object.keys(v[0]).sort(), ["art", "id", "kosten", "monat", "zeit", "zugang"]);
  for (const { name } of z.env.roh.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) assert.ok(!JSON.stringify(z.env.roh.prepare(`SELECT * FROM "${name}"`).all()).includes("Musterkunde"), name);
});

test("Zwei Büros: getrennter Verbrauch, keins sieht das andere", async () => {
  const z = await mitBuero(), s = (await z.env.ruf("/api/cad-zugang", "POST", { name: "Büro Süd", grenze: 1 }, z.mo)).j.neu, g2 = geheimVon(s.code);
  await z.ki("/cad-buero/cad/routing-ki", { text: "a" }, () => antwort(ROUTING, { input_tokens: 0, output_tokens: 50000 }), g2); // 1 $
  assert.deepEqual(await z.stand(g2), { name: "Büro Süd", bereit: true, prozent: 100, bis: "" });
  assert.deepEqual(await z.stand(), { name: "Büro Nord", bereit: true, prozent: 0, bis: "" });
  await assert.rejects(z.ki("/cad-buero/cad/routing-ki", { text: "a" }, () => antwort(ROUTING), g2), (e) => e.status === 429);
  await z.ki("/cad-buero/cad/routing-ki", { text: "a" }, () => antwort(ROUTING));
  assert.equal((await z.eintrag(s.id)).aufrufe, 1);
});

test("Grenze: danach wird Claude nicht mehr gerufen, höhere Grenze und neuer Monat öffnen wieder", async () => {
  const z = await mitBuero({}, { grenze: 1 }); let n = 0; const teuer = () => { n++; return antwort(ROUTING, { input_tokens: 0, output_tokens: 30000 }); }; // 0,60 $
  await z.ki("/cad-buero/cad/routing-ki", { text: "a" }, teuer); await z.ki("/cad-buero/cad/routing-ki", { text: "a" }, teuer);
  await assert.rejects(z.ki("/cad-buero/cad/routing-ki", { text: "a" }, teuer), /Grenze für diesen Monat ist aufgebraucht.*Zeichnen und Rechnen gehen ohne KI weiter/); assert.equal(n, 2);
  assert.match((await z.env.ruf("/api/cad-buero/cad-ki", "GET", undefined, z.g)).j.grund, /aufgebraucht/);
  await z.env.ruf("/api/cad-zugang/" + z.id, "PUT", { grenze: 2 }, z.mo); await z.ki("/cad-buero/cad/routing-ki", { text: "a" }, teuer); assert.equal(n, 3);
  await z.env.ruf("/api/cad-zugang/" + z.id, "PUT", { grenze: 1 }, z.mo); await assert.rejects(z.ki("/cad-buero/cad/routing-ki", { text: "a" }, teuer), /aufgebraucht/);
  z.env.roh.exec("UPDATE cad_verbrauch SET monat='2020-01'"); await z.ki("/cad-buero/cad/routing-ki", { text: "a" }, teuer); assert.equal(n, 4);
});

test("Grenze hält auch bei gleichzeitigen Aufrufen", async () => {
  const z = await mitBuero({}, { grenze: 1 }); let n = 0;
  const l = await Promise.allSettled(Array.from({ length: 40 }, () => z.ki("/cad-buero/cad/routing-ki", { text: "a" }, () => { n++; return antwort(ROUTING, { input_tokens: 0, output_tokens: 5000 }); })));
  assert.ok(n <= Math.ceil(1 / SCHAETZUNG.routing) + 1, n); assert.equal(l.filter((x) => x.status === "fulfilled").length, n); assert.ok((await z.eintrag()).kosten <= 1.0001 + SCHAETZUNG.routing);
});

test("Fehlgeschlagene Aufrufe: ohne Verbrauch kostenlos, mit Verbrauch gezählt, unbekannter Preis zählt als Schätzung", async () => {
  const z = await mitBuero(), kosten = async () => Math.round((await z.eintrag()).kosten * 1e4) / 1e4;
  await assert.rejects(z.ki("/cad-buero/cad/routing-ki", { text: "" }, () => antwort(ROUTING)), /kein Grundriss/);
  await assert.rejects(z.ki("/cad-buero/cad-ki/lesen", { ...BILD, typ: "application/pdf" }, () => antwort(LESEN)), /PNG oder JPG/);
  await assert.rejects(z.ki("/cad-buero/cad/routing-ki", { text: "a" }, () => new Anthropic.APIConnectionError({ message: "weg" })), /überlastet oder nicht erreichbar/); assert.equal(await kosten(), 0);
  await assert.rejects(z.ki("/cad-buero/cad/routing-ki", { text: "a" }, () => antwort(ROUTING, undefined, { stop_reason: "max_tokens" })), /zu lang/); assert.equal(await kosten(), 0.04);
  await assert.rejects(z.ki("/cad-buero/cad-ki/lesen", BILD, () => antwort("Quatsch")), /zweimal keine brauchbare/); assert.equal(await kosten(), 0.12);
  await z.ki("/cad-buero/cad/routing-ki", { text: "a" }, () => antwort(ROUTING, undefined, { model: "claude-neu" })); assert.equal(await kosten(), 0.12 + SCHAETZUNG.routing);
});

test("Probleme mit Mos Schlüssel oder Guthaben: das Büro erfährt keine Einzelheiten", async () => {
  const z = await mitBuero(), f = (K, status, text) => () => new K(status, { error: { message: text } }, text, new Headers());
  for (const fn of [f(Anthropic.AuthenticationError, 401, "invalid x-api-key sk-test-geheim"), f(Anthropic.BadRequestError, 400, "Your credit balance is too low"), () => new Error("intern sk-test-geheim")])
    for (const [w, b] of [["/cad-buero/cad/routing-ki", { text: "a" }], ["/cad-buero/cad-ki/lesen", BILD]])
      await assert.rejects(z.ki(w, b, fn), (e) => /steht gerade nicht zur Verfügung.*BIM und CAD.*ohne KI weiter/.test(e.message) && !/sk-|Cloudflare|Guthaben|Schlüssel|credit/.test(e.message));
  await assert.rejects(z.ki("/cad-buero/cad-ki/lesen", BILD, f(Anthropic.BadRequestError, 400, "image exceeds limit")), /zu groß oder beschädigt/);
});

test("Ohne hinterlegten Claude-Schlüssel: verbinden geht, KI meldet sich verständlich", async () => {
  const z = await mitBuero({ ANTHROPIC_API_KEY: "" });
  assert.equal((await z.stand()).bereit, false);
  const r = await z.env.ruf("/api/cad-buero/cad/routing-ki", "POST", { text: "a" }, z.g); assert.equal(r.status, 503); assert.match(r.j.fehler, /noch nicht eingeschaltet/);
  assert.equal((await z.eintrag()).aufrufe, 0);
});

test("Sperren, Ablauf, neuer Code und Löschen wirken sofort", async () => {
  const z = await mitBuero(), put = (b) => z.env.ruf("/api/cad-zugang/" + z.id, "PUT", b, z.mo), st = (g = z.g) => z.env.ruf("/api/cad-buero/stand", "GET", undefined, g);
  await put({ gesperrt: true }); let r = await st(); assert.equal(r.status, 403); assert.match(r.j.fehler, /„Büro Nord“ ist gesperrt/); assert.equal((await z.eintrag()).grenze, 10);
  await put({ gesperrt: false }); assert.equal((await st()).status, 200);
  await put({ bis: "2020-01-31" }); r = await st(); assert.equal(r.status, 403); assert.match(r.j.fehler, /am 31\.01\.2020 abgelaufen/); assert.equal((await z.eintrag()).abgelaufen, true);
  await put({ bis: "" });
  const neu = (await z.env.ruf(`/api/cad-zugang/${z.id}/code`, "POST", {}, z.mo)).j.neu; assert.equal((await st()).status, 401); assert.equal((await st(geheimVon(neu.code))).status, 200);
  await z.env.ruf("/api/cad-zugang/" + z.id, "DELETE", undefined, z.mo); assert.equal((await st(geheimVon(neu.code))).status, 401);
});

test("Zugänge stehen nicht in der Datensicherung", async () => {
  const z = await mitBuero(); assert.ok(OHNE.includes("cad_zugaenge") && OHNE.includes("cad_verbrauch"));
  assert.ok(!JSON.stringify(await sicherungErstellen(z.env)).includes("Büro Nord"));
});
