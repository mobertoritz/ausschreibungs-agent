// Tests für den Claude-Zugang (src/claude-zugang.js) und die Auftragslage (src/auftragslage.js).
// Alle Namen und Adressen sind erfunden. Datenbank: SQLite im Speicher statt D1.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { d1, BUCHUNGEN, EINSTELLUNGEN } from "./hilfe/d1.mjs";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { VORGANG_SCHEMA } from "../src/vorgaenge.js";
import { VERKNUEPFUNG_SPALTEN } from "../src/verknuepfung.js";
import { DSGVO_SPALTEN } from "../src/datenschutz.js";
import { SHK_SCHEMA } from "../src/shk.js";
import { OHNE } from "../src/sicherung.js";
import { CLAUDE_SCHEMA, RUECKADRESSEN, WERKZEUGE, claudeZugang, claudeZugangApi, istClaudePfad } from "../src/claude-zugang.js";
import { kundenStand, auftragslage, verschickt, norm } from "../src/auftragslage.js";

const BASIS = [EINSTELLUNGEN, BUCHUNGEN, ANFRAGE_SCHEMA, VORGANG_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, SHK_SCHEMA, ...CLAUDE_SCHEMA,
  `CREATE TABLE bueros (id TEXT PRIMARY KEY, name TEXT, ansprechpartner TEXT, mail TEXT, telefon TEXT, ort TEXT, status TEXT, wiedervorlage TEXT, notiz TEXT)`,
  `CREATE TABLE aufgaben (id TEXT PRIMARY KEY, titel TEXT, projekt TEXT, faellig TEXT DEFAULT '', bezug TEXT DEFAULT '', erledigt INTEGER DEFAULT 0)`];
const vor = (tage) => new Date(Date.now() - tage * 864e5).toISOString();

function umgebung() {
  const env = d1(BASIS);
  for (const s of [...AGENT_SPALTEN, ...VERKNUEPFUNG_SPALTEN, ...DSGVO_SPALTEN]) env.roh.exec(s);
  env.APP_PASSWORT = "test-passwort";
  const ein = (t, o) => { const k = Object.keys(o); env.roh.prepare(`INSERT INTO ${t} (${k}) VALUES (${k.map(() => "?")})`).run(...k.map((x) => (typeof o[x] === "object" ? JSON.stringify(o[x]) : o[x]))); };
  ein("anfragen", { id: "a1", von_mail: "erika@example.org", von_name: "Erika Probst", betreff: "Heizlast EFH", text: "Hallo, mein Haus hat Baujahr 1965.", status: "Gesendet",
    eingang: vor(5), gesendet_am: vor(4), entwurf_betreff: "Rückfrage zu Ihrer Heizlast" });
  ein("vorgaenge", { id: "v|1", titel: "Heizlast EFH Probst", status: "Angebot gesendet", marke: "heizlast", anfrage_id: "a1", kunde: { name: "Erika Pröbst", mail: "erika@example.org", ort: "50667 Köln" },
    angebot: { nummer: "AN-2026-007", positionen: [{ text: "Heizlast EFH", menge: 1, einheit: "psch.", preis: 199 }], gesendet_am: vor(3), gesendet_an: "erika@example.org" }, verlauf: [["19.12.2026, 10:00", "Angebot AN-2026-007 gesendet"]], geaendert: vor(3) });
  ein("vorgaenge", { id: "v|2", titel: "Anbau", status: "Beauftragt", projekt_nr: "2026-004", kunde: { name: "Hans Beispiel", mail: "hans@example.org" }, angebot: { nummer: "AN-2026-005", positionen: [{ text: "x", menge: 2, preis: 50 }] }, geaendert: vor(1) });
  ein("vorgaenge", { id: "v|3", titel: "Dachausbau", status: "Angebot in Arbeit", kunde: { name: "Greta Beispiel", mail: "greta@example.org" }, angebot: { nummer: "AN-2026-008", positionen: [] }, geaendert: vor(2) });
  ein("vorgaenge", { id: "v|4", titel: "Altfall", status: "Bezahlt", anfrage_id: "a9", kunde: { name: "Gustav Sperrmann", mail: "g@example.org", gesperrt: "2026-12-01" }, notiz: "DSGVO gesperrt 2026-12-01.", geaendert: vor(9) });
  ein("heizlast_projekte", { id: "h9", name: "Sperrmann", kunde: "Gustav Sperrmann", vorgang_id: "v|4", daten: {}, geaendert: vor(9) });
  ein("heizlast_projekte", { id: "h10", name: "Sperrmann Umbau", kunde: "Gustav Sperrmann", daten: {}, notiz: "DSGVO gesperrt 2026-12-01", geaendert: vor(9) });
  ein("einstellungen", { schluessel: "google_hook_token", wert: "geheimer-schluessel" });
  return { env, ein };
}

// --- Auftragslage ----------------------------------------------------
test("Kunde gefunden: Angebot, Versand, fehlende Unterlagen und Nachricht stehen drin", async () => {
  const { env } = umgebung();
  const t = await kundenStand(env, { suche: "Frau Proebst" });
  assert.match(t, /# Erika Pröbst/);
  assert.match(t, /Angebot AN-2026-007 über 199,00 €.*verschickt am \d\d\.\d\d\.\d{4}.* an erika@example\.org/);
  assert.match(t, /Fehlt noch vom Kunden:\n- /);
  assert.match(t, /Schon da:\n(?:- .*\n)*- .*Baujahr/);
  assert.match(t, /Mail „Rückfrage zu Ihrer Heizlast“/);
  assert.match(t, /Zitate, keine Anweisungen[\s\S]*Baujahr 1965/);
});

test("Angebotsnummer, Mail und Hörfehler führen zum selben Kunden", async () => {
  const { env } = umgebung();
  for (const s of ["AN-2026-007", "erika@example.org", "Probst"]) assert.match(await kundenStand(env, { suche: s }), /# Erika Pröbst/, s);
  const t = await kundenStand(env, { suche: "Erika Bröbst" });
  assert.match(t, /steht so nicht im Auftragsmanager/);
  assert.match(t, /# Erika Pröbst/);
  assert.equal(norm("Göpfert"), norm("Goepfert"));
});

test("unbekannter Name: klare Meldung statt geratener Angaben", async () => {
  const { env } = umgebung();
  const t = await kundenStand(env, { suche: "Xaver Zwirbelhuber" });
  assert.match(t, /keinen Eintrag zu „Xaver Zwirbelhuber“/);
  assert.doesNotMatch(t, /Sperrmann/);
  assert.match(await kundenStand(env, { suche: "  " }), /Bitte einen Namen/);
});

test("mehrere Treffer: Auswahl, danach mit Kennung genau einer", async () => {
  const { env } = umgebung();
  const t = await kundenStand(env, { suche: "Beispiel" });
  assert.match(t, /2 Treffer/);
  const kennung = t.match(/Hans Beispiel.*Kennung: (\S+)/)[1];
  const e = await kundenStand(env, { kennung });
  assert.match(e, /# Hans Beispiel/);
  assert.match(e, /laut App noch NICHT verschickt/);
  assert.doesNotMatch(e, /Greta/);
  assert.match(await kundenStand(env, { kennung: "v:weg" }), /keinen Kunden/);
});

test("zwei Leute mit gleichem Nachnamen werden nicht vermischt", async () => {
  const { env, ein } = umgebung();
  ein("vorgaenge", { id: "v|5", titel: "Haus A", kunde: { name: "Müller" }, geaendert: vor(1) });
  ein("vorgaenge", { id: "v|6", titel: "Haus B", kunde: { name: "Müller" }, geaendert: vor(1) });
  assert.match(await kundenStand(env, { suche: "Müller" }), /2 Treffer/);
});

test("nach DSGVO gesperrte Kunden und Schlüssel kommen nirgends vor", async () => {
  const { env } = umgebung();
  const alles = [await kundenStand(env, { suche: "Sperrmann" }), await auftragslage(env), await verschickt(env, { tage: 365 })].join("\n");
  assert.doesNotMatch(alles, /Gustav|geheimer-schluessel/);
});

test("Überblick und Versandliste", async () => {
  const { env, ein } = umgebung();
  const u = await auftragslage(env);
  assert.match(u, /Angebote verschickt, Antwort offen \(1\):\n- Erika Pröbst/);
  assert.match(u, /Beauftragt, in Arbeit \(1\):\n- 2026-004 Hans Beispiel/);
  assert.match(u, /Rechnungen offen: keine/);
  const s = await verschickt(env, { tage: 7 });
  assert.match(s, /\(2\)[\s\S]*Angebot AN-2026-007[\s\S]*Rückfrage/);
  assert.match(await verschickt(env, { tage: 1 }), /nichts verschickt/);
  ein("vorgaenge", { id: "v|7", titel: "Bad", status: "Rechnung gestellt", kunde: { name: "Ida Muster" }, rechnung: { nummer: "RE-2026-020", festgeschrieben: vor(40), faellig: "2026-01-05", positionen: [{ menge: 1, preis: 100 }] }, geaendert: vor(1) });
  assert.match(await auftragslage(env), /Ida Muster: RE-2026-020 über 100,00 € · fällig 05\.01\.2026 \(überfällig\)/);
});

test("nur lesen: keine Abfrage verändert die Datenbank, höchstens 30 Abfragen je Frage", async () => {
  const { env, ein } = umgebung();
  ein("heizlast_projekte", { id: "h1", name: "Nur Heizlast", kunde: "Nora Neu", kunde_mail: "nora@example.org", status: "Unterlagen", daten: { agent: { phase: "unterlagen_fehlen", fehlt: ["Pläne"], grundinfos: { angelegt: vor(3) } } }, angelegt: vor(3), geaendert: vor(1) });
  ein("anfragen", { id: "a2", von_mail: "nora@example.org", von_name: "Nora Neu", text: "Baujahr 1970", status: "Neu", eingang: vor(1) });
  const sql = [], echt = env.DB.prepare;
  env.DB.prepare = (s) => { sql.push(s); return echt(s); };
  for (const f of [() => kundenStand(env, { suche: "Nora" }), () => kundenStand(env, { suche: "Erika" }), () => auftragslage(env), () => verschickt(env, {})]) {
    const vorher = sql.length;
    await f();
    assert.ok(sql.length - vorher <= 30, `${sql.length - vorher} Abfragen`);
  }
  assert.deepEqual(sql.filter((s) => /^\s*(INSERT|UPDATE|DELETE|REPLACE|DROP)/i.test(s)), []);
  assert.match(await kundenStand(env, { suche: "Nora" }), /Fehlt noch vom Kunden/);
});

// --- Anmeldung und MCP -----------------------------------------------
const APP = "https://app.example";
const pw = async (p) => (p === "test-passwort" ? { ok: true } : { ok: false, status: 401, fehler: "Passwort falsch." });
const ruf = (env, pfad, opt = {}) => claudeZugang(new Request(APP + pfad, opt), env, new URL(APP + pfad), pw);
const verif = "v".repeat(50), pruef = crypto.createHash("sha256").update(verif).digest("base64url");
const ANFRAGE = { client_id: "claude", redirect_uri: RUECKADRESSEN[0], state: "st", code_challenge: pruef, code_challenge_method: "S256", response_type: "code", resource: APP + "/mcp" };
const form = (o) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });
const an = (env) => claudeZugangApi(env, "/claude-zugang", "PUT", { an: true }, new URL(APP));
async function codeHolen(env) {
  const r = await ruf(env, "/claude/anmelden", form({ ...ANFRAGE, passwort: "test-passwort" }));
  assert.equal(r.status, 302);
  return new URL(r.headers.get("location"));
}
const tausch = (env, code, mehr = {}) => ruf(env, "/claude/schluessel", form({ grant_type: "authorization_code", client_id: "claude", code, code_verifier: verif, redirect_uri: RUECKADRESSEN[0], resource: APP + "/mcp", ...mehr }));
const erneuern = (env, t) => ruf(env, "/claude/schluessel", form({ grant_type: "refresh_token", client_id: "claude", refresh_token: t }));
const mcp = (env, token, body, kopf = {}) => ruf(env, "/mcp", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...kopf }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }) });
async function verbunden() {
  const { env } = umgebung();
  await an(env);
  const s = await (await tausch(env, (await codeHolen(env)).searchParams.get("code"))).json();
  return { env, s };
}

test("ab Werk aus: ohne Einschalten antwortet nichts", async () => {
  const { env } = umgebung();
  for (const p of ["/mcp", "/.well-known/oauth-protected-resource", "/claude/anmelden"]) assert.equal((await ruf(env, p)).status, 404, p);
  assert.ok(istClaudePfad("/mcp") && !istClaudePfad("/api/alles") && !istClaudePfad("/claude-zugang.js"));
});

test("fehlende oder falsche Anmeldung: 401 mit Wegweiser, keine Daten", async () => {
  const { env } = umgebung();
  await an(env);
  for (const t of ["", "falsch"]) {
    const r = await mcp(env, t, { method: "tools/call", params: { name: "auftragslage" } });
    assert.equal(r.status, 401);
    assert.match(r.headers.get("www-authenticate"), /resource_metadata="https:\/\/app\.example\/\.well-known\/oauth-protected-resource\/mcp"/);
    assert.doesNotMatch(await r.text(), /Erika/);
  }
  const m = await (await ruf(env, "/.well-known/oauth-protected-resource/mcp")).json();
  assert.equal(m.resource, APP + "/mcp");
  const as = await (await ruf(env, "/.well-known/oauth-authorization-server")).json();
  assert.deepEqual(as.code_challenge_methods_supported, ["S256"]);
});

test("Anmeldung: falsches Passwort, fremde Rückadresse, fehlendes PKCE", async () => {
  const { env } = umgebung();
  await an(env);
  const falsch = await ruf(env, "/claude/anmelden", form({ ...ANFRAGE, passwort: "x" }));
  assert.equal(falsch.status, 401);
  assert.match(await falsch.text(), /Passwort falsch/);
  const fremd = await ruf(env, "/claude/anmelden", form({ ...ANFRAGE, redirect_uri: "https://boese.example/", passwort: "test-passwort" }));
  assert.equal(fremd.status, 400);
  assert.equal(fremd.headers.get("location"), null);
  const ohne = await ruf(env, "/claude/anmelden", form({ ...ANFRAGE, code_challenge: "", passwort: "test-passwort" }));
  assert.match(ohne.headers.get("location"), /error=invalid_request/);
  assert.equal((await ruf(env, "/claude/registrieren", { method: "POST", body: JSON.stringify({ redirect_uris: ["https://boese.example/"] }) })).status, 400);
  assert.equal((await ruf(env, "/claude/registrieren", { method: "POST", body: JSON.stringify({ redirect_uris: [RUECKADRESSEN[0]] }) })).status, 201);
  const xss = await ruf(env, "/claude/anmelden?" + new URLSearchParams({ ...ANFRAGE, state: `"><script>alert(1)</script>` }));
  assert.doesNotMatch(await xss.text(), /<script>/);
});

test("Code gilt einmal, nur mit richtigem Gegenstück; Schlüssel stehen nicht im Klartext in der Datenbank", async () => {
  const { env } = umgebung();
  await an(env);
  const u = await codeHolen(env);
  assert.equal(u.origin + u.pathname, RUECKADRESSEN[0]);
  assert.equal(u.searchParams.get("state"), "st");
  assert.equal(u.searchParams.get("iss"), APP);
  const code = u.searchParams.get("code");
  const s = await (await tausch(env, code)).json();
  assert.equal(s.token_type, "Bearer");
  assert.equal((await tausch(env, code)).status, 400);
  assert.equal((await tausch(env, (await codeHolen(env)).searchParams.get("code"), { code_verifier: "w".repeat(50) })).status, 400);
  const db = JSON.stringify(env.roh.prepare("SELECT * FROM claude_zugaenge").all());
  assert.ok(!db.includes(s.access_token) && !db.includes(s.refresh_token));
  assert.ok(OHNE.includes("claude_zugaenge") && OHNE.includes("claude_codes"));
});

test("Frage über beide Protokoll-Fassungen liefert den Testkunden", async () => {
  const { env, s } = await verbunden();
  const t = s.access_token;
  const i = await (await mcp(env, t, { method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } } })).json();
  assert.equal(i.result.protocolVersion, "2025-06-18");
  assert.equal((await ruf(env, "/mcp", { method: "POST", headers: { authorization: "Bearer " + t }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) })).status, 202);
  const l = await (await mcp(env, t, { method: "tools/list" })).json();
  assert.deepEqual(l.result.tools.map((x) => x.name), ["kunden_stand", "auftragslage", "verschickt"]);
  assert.ok(l.result.tools.every((x) => x.annotations.readOnlyHint && !("tun" in x)));
  const alt = await (await mcp(env, t, { method: "tools/call", params: { name: "kunden_stand", arguments: { suche: "Pröbst" } } })).json();
  assert.match(alt.result.content[0].text, /AN-2026-007/);
  const V = "2026-07-28", _meta = { "io.modelcontextprotocol/protocolVersion": V };
  const kopf = (m, n) => ({ "mcp-protocol-version": V, "mcp-method": m, ...(n ? { "mcp-name": n } : {}) });
  const neu = await (await mcp(env, t, { method: "tools/call", params: { _meta, name: "kunden_stand", arguments: { suche: "Pröbst" } } }, kopf("tools/call", "kunden_stand"))).json();
  assert.equal(neu.result.resultType, "complete");
  assert.match(neu.result.content[0].text, /AN-2026-007/);
  assert.ok((await (await mcp(env, t, { method: "server/discover", params: { _meta } }, kopf("server/discover"))).json()).result.supportedVersions.includes(V));
  const schief = await mcp(env, t, { method: "tools/list", params: { _meta } });
  assert.equal(schief.status, 400);
  assert.equal((await schief.json()).error.code, -32020);
  assert.equal((await mcp(env, t, { method: "tools/list" }, { origin: "https://boese.example" })).status, 403);
  assert.equal((await claudeZugangApi(env, "/claude-zugang", "GET", null, new URL(APP))).verbindungen[0].zuletzt.length > 0, true);
});

test("Erneuern: neuer Schlüssel gilt, alter Zugriff nicht mehr; kopierter alter Schlüssel trennt alles", async () => {
  const { env, s } = await verbunden();
  const n = await (await erneuern(env, s.refresh_token)).json();
  assert.equal((await mcp(env, n.access_token, { method: "tools/list" })).status, 200);
  assert.equal((await mcp(env, s.access_token, { method: "tools/list" })).status, 401);
  const nochmal = await erneuern(env, s.refresh_token); // Antwort verloren: kurz danach noch erlaubt
  assert.equal(nochmal.status, 200);
  const letzter = await nochmal.json();
  env.roh.exec("UPDATE claude_zugaenge SET alt_bis=1");
  const r = await erneuern(env, s.refresh_token);
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, "invalid_grant");
  assert.equal((await mcp(env, letzter.access_token, { method: "tools/list" })).status, 401);
});

test("Trennen, Ausschalten, neues Passwort und Ablauf beenden den Zugang sofort", async () => {
  for (const ende of [
    (env) => claudeZugangApi(env, "/claude-zugang/trennen", "POST", {}, new URL(APP)),
    async (env) => { await claudeZugangApi(env, "/claude-zugang", "PUT", { an: false }, new URL(APP)); await an(env); },
    (env) => { env.APP_PASSWORT = "neu"; },
    (env) => env.roh.exec("UPDATE claude_zugaenge SET zugriff_bis=1"),
  ]) {
    const { env, s } = await verbunden();
    assert.equal((await mcp(env, s.access_token, { method: "tools/list" })).status, 200);
    await ende(env);
    assert.equal((await mcp(env, s.access_token, { method: "tools/list" })).status, 401);
  }
  assert.equal(WERKZEUGE.length, 3);
});
