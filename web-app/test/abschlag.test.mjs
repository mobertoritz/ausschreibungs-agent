// Abschlagsrechnungen (src/vorgaenge.js + public/projekte.js): eigene Nummer, Buchung, Abzug in der Schlussrechnung, Storno
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { d1, BUCHUNGEN, EINSTELLUNGEN } from "./hilfe/d1.mjs";
import { VORGANG_SCHEMA, vorgaengeApi, abschlaegeAbziehen } from "../src/vorgaenge.js";

const ABSENDER = { name: "Max Muster", strasse: "Musterweg 1", ort: "42929 Wermelskirchen", steuernummer: "123/456/78901", iban: "DE02120300000000202051" };
const ZEITEN = `CREATE TABLE zeiten (id TEXT PRIMARY KEY, abgerechnet TEXT DEFAULT '', geaendert TEXT)`;
const HL = `CREATE TABLE heizlast_projekte (id TEXT PRIMARY KEY, anfrage_id TEXT DEFAULT '', vorgang_id TEXT DEFAULT '', status TEXT DEFAULT '', angelegt TEXT)`;

async function aufbau() {
  const env = d1([EINSTELLUNGEN, BUCHUNGEN, ZEITEN, HL, VORGANG_SCHEMA]);
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('firma', ?)").bind(JSON.stringify(ABSENDER)).run();
  const t = "2026-12-01T10:00:00Z";
  await env.DB.prepare(`INSERT INTO vorgaenge (id, marke, status, titel, kunde, projekt_nr, angebot, rechnung, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind("v1", "bim", "Beauftragt", "TGA Kita", JSON.stringify({ name: "Stadt X", strasse: "Platz 1", ort: "12345 X" }), "2026-010",
      JSON.stringify({ positionen: [{ text: "TGA LPH 1–3", menge: 1, einheit: "psch.", preis: 10000 }] }), "{}", t, t).run();
  const url = (p) => new URL("https://x" + p);
  const api = (p, m, body) => vorgaengeApi(env, null, p.split("?")[0], m, body, url(p));
  return { env, api };
}

test("Abschlag: Nummer, Buchung, PDF; Fehler ohne Betrag", async () => {
  const { env, api } = await aufbau();
  await assert.rejects(api("/vorgang/v1/abschlag", "POST", { positionen: [] }), /Betrag/);
  const a = await api("/vorgang/v1/abschlag", "POST", { positionen: [{ text: "1. Abschlag", menge: 1, einheit: "psch.", preis: 3000 }], stand: { gesamt: 30 } });
  assert.match(a.nummer, /^RE-\d{4}-001$/);
  assert.equal(a.vorgang.rechnung.abschlaege[0].abschlag, 1);
  assert.deepEqual(a.vorgang.rechnung.abschlag_stand, { gesamt: 30 });
  const b = await env.DB.prepare("SELECT * FROM buchungen WHERE nummer=?").bind(a.nummer).first();
  assert.equal(b.betrag, 3000); assert.equal(b.status, "offen"); assert.match(b.beleg, /pdf\?nr=RE-/);
  const pdf = await api(`/vorgang/v1/pdf?nr=${a.nummer}`, "GET");
  assert.ok(Buffer.from(await pdf.arrayBuffer()).toString("latin1").startsWith("%PDF"));
  // Projekt mit Abschlag lässt sich nicht löschen
  await assert.rejects(api("/vorgang/v1", "DELETE"), /nicht gelöscht/);
});

test("Schlussrechnung zieht Abschläge ab, stornierte nicht", async () => {
  const { env, api } = await aufbau();
  const a1 = await api("/vorgang/v1/abschlag", "POST", { positionen: [{ text: "1. Abschlag", menge: 1, preis: 3000 }] });
  const a2 = await api("/vorgang/v1/abschlag", "POST", { positionen: [{ text: "2. Abschlag", menge: 1, preis: 2000 }] });
  await assert.rejects(api(`/vorgang/v1/abschlag/${a2.nummer}/storno`, "POST", {}), /Grund/);
  const s = await api(`/vorgang/v1/abschlag/${a2.nummer}/storno`, "POST", { grund: "falscher Betrag" });
  assert.equal((await env.DB.prepare("SELECT status FROM buchungen WHERE nummer=?").bind(a2.nummer).first()).status, "storniert");
  const sp = await api(`/vorgang/v1/pdf?nr=${s.storno}`, "GET");
  assert.ok(Buffer.from(await sp.arrayBuffer()).toString("latin1").startsWith("%PDF"));
  const f = await api("/vorgang/v1/festschreiben", "POST", { rechnung: { positionen: [{ text: "TGA LPH 1–3", menge: 1, einheit: "psch.", preis: 10000 }] } });
  const r = f.vorgang.rechnung;
  assert.match(r.betreff, /^Schlussrechnung/);
  const abz = r.positionen.filter((p) => p.abzug);
  assert.equal(abz.length, 1); assert.equal(abz[0].abzug, a1.nummer); assert.equal(abz[0].preis, -3000);
  const b = await env.DB.prepare("SELECT betrag FROM buchungen WHERE nummer=?").bind(r.nummer).first();
  assert.equal(b.betrag, 7000);
  await assert.rejects(api("/vorgang/v1/abschlag", "POST", { positionen: [{ text: "x", menge: 1, preis: 1 }] }), /schon festgeschrieben/);
  // Storno der Schlussrechnung: Abschläge bleiben, Abzugszeilen fliegen aus dem neuen Entwurf
  const st = await api("/vorgang/v1/storno", "POST", { grund: "Test" });
  assert.equal(st.vorgang.rechnung.abschlaege.length, 2);
  assert.equal(st.vorgang.rechnung.positionen.filter((p) => p.abzug).length, 0);
  const f2 = await api("/vorgang/v1/festschreiben", "POST", {});
  assert.equal(f2.vorgang.rechnung.positionen.filter((p) => p.abzug).length, 1);
});

test("Abzug: nicht doppelt, und Fehler, wenn nichts übrig bleibt", async () => {
  const r = { positionen: [{ text: "x", menge: 1, preis: 100 }], abschlaege: [{ abschlag: 1, nummer: "RE-1", datum: "2026-12-01", positionen: [{ menge: 1, preis: 40 }] }] };
  abschlaegeAbziehen(r); abschlaegeAbziehen(r);
  assert.equal(r.positionen.length, 2);
  const { api } = await aufbau();
  await api("/vorgang/v1/abschlag", "POST", { positionen: [{ text: "alles", menge: 1, preis: 10000 }] });
  await assert.rejects(api("/vorgang/v1/festschreiben", "POST", { rechnung: { positionen: [{ text: "TGA", menge: 1, preis: 10000 }] } }), /kein Betrag übrig/);
});

test("Oberfläche: Betrag aus dem Leistungsstand je LPH minus bisher abgerechnet", () => {
  const ctx = { Math, Number, String, JSON, Object, Array, Set };
  vm.createContext(ctx);
  const quelle = fs.readFileSync(new URL("../public/projekte.js", import.meta.url), "utf8");
  const f = quelle.slice(quelle.indexOf("function pjAbschlagBetrag"), quelle.indexOf("function pjAbschlagDialog"));
  vm.runInContext(f + "\nglobalThis.B = pjAbschlagBetrag;", ctx);
  const phasen = [{ nr: 1, betrag: 1000 }, { nr: 2, betrag: 4000 }];
  const x = ctx.B(phasen, 0, { 1: 100, 2: 50 }, 1500);
  assert.equal(x.gesamt, 3000); assert.equal(x.rest, 1500);
  assert.equal(x.teile.join(", "), "LPH 1 100 %, LPH 2 50 %");
  const y = ctx.B(null, 10000, { gesamt: 40 }, 0);
  assert.equal(y.rest, 4000);
  assert.equal(ctx.B(null, 0, {}, 0).rest, 0);
});
