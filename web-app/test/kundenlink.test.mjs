// Tests Kunden-Link (Upload + Angebot online beauftragen) und Wochenbericht. Datenbank: SQLite im Speicher.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { DRIVE_SCHEMA } from "../src/drive.js";
import { VORGANG_SCHEMA, vorgaengeApi } from "../src/vorgaenge.js";
import { ABLAUF_SPALTEN } from "../src/ablauf.js";
import { KUNDENLINK_SCHEMA, kundenApi, kundenSeite, linkFuer, linkEinfuegen, linkInRueckfrage } from "../src/kundenlink.js";
import { wochenberichtDaten, wochenberichtText, istMontag } from "../src/wochenbericht.js";

function d1() {
  const db = new DatabaseSync(":memory:");
  const wert = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v);
  const stmt = (sql) => {
    const s = { sql, args: [],
      bind(...a) { s.args = a.map(wert); return s; },
      async first() { return db.prepare(sql).get(...s.args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...s.args) }; },
      async run() { db.prepare(sql).run(...s.args); return { success: true }; } };
    return s;
  };
  return { prepare: stmt, async batch(l) { for (const x of l) await x.run(); return []; } };
}

const BASIS = [
  `CREATE TABLE IF NOT EXISTS einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)`,
  `CREATE TABLE IF NOT EXISTS anmeldeversuche (ip TEXT, zeit INTEGER)`,
  `CREATE TABLE IF NOT EXISTS treffer (id TEXT PRIMARY KEY, daten TEXT NOT NULL, gefunden TEXT, eigen INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS bearbeitung (id TEXT PRIMARY KEY, status TEXT DEFAULT 'Neu', notiz TEXT DEFAULT '', grund TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '',
     gelesen INTEGER DEFAULT 0, auftragswert TEXT DEFAULT '', verlauf TEXT DEFAULT '[]', geaendert TEXT)`,
  `CREATE TABLE IF NOT EXISTS aufgaben (id TEXT PRIMARY KEY, titel TEXT DEFAULT '', notiz TEXT DEFAULT '', projekt TEXT DEFAULT '', faellig TEXT DEFAULT '',
     prioritaet INTEGER DEFAULT 4, wiederholung TEXT DEFAULT '', erledigt INTEGER DEFAULT 0, erledigt_am TEXT DEFAULT '', bezug TEXT DEFAULT '',
     reihenfolge REAL DEFAULT 0, angelegt TEXT, geaendert TEXT)`,
  `CREATE TABLE IF NOT EXISTS buchungen (id TEXT PRIMARY KEY, art TEXT DEFAULT 'einnahme', bereich TEXT DEFAULT 'planung', datum TEXT DEFAULT '',
     bezahlt_am TEXT DEFAULT '', nummer TEXT DEFAULT '', partner TEXT DEFAULT '', beschreibung TEXT DEFAULT '', kategorie TEXT DEFAULT '',
     betrag REAL DEFAULT 0, ust REAL DEFAULT 0, status TEXT DEFAULT 'offen', notiz TEXT DEFAULT '', beleg TEXT DEFAULT '', angelegt TEXT, geaendert TEXT, aufteilung TEXT DEFAULT '')`,
  ANFRAGE_SCHEMA, VORGANG_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA, KUNDENLINK_SCHEMA,
];
async function umgebung() {
  const DB = d1();
  for (const s of BASIS) await DB.prepare(s).run();
  for (const s of [...AGENT_SPALTEN, ...ABLAUF_SPALTEN]) { try { await DB.prepare(s).run(); } catch (e) { /* da */ } }
  return { DB };
}
const vApi = (env, pfad, m, body) => vorgaengeApi(env, null, pfad, m, body, new URL("https://x" + pfad));

const schl = (url) => url.split("/k/")[1];

test("Link: ein gültiger Link je Ziel, Adresse aus der Einstellung", async () => {
  const env = await umgebung();
  const a = await linkFuer(env, "heizlast", "p1");
  const b = await linkFuer(env, "heizlast", "p1");
  assert.equal(a.url, b.url);
  assert.match(a.url, /^https:\/\/auftragsmanager\.eisbach-moritz\.workers\.dev\/k\/[\w-]{24}$/);
  await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('app_url','https://app.example.org/')").run();
  const c = await linkFuer(env, "vorgang", "v1");
  assert.match(c.url, /^https:\/\/app\.example\.org\/k\//);
  await assert.rejects(kundenApi(env, "/kunde/falsch-falsch-falsch-falsch", "GET", {}), /ungültig/);
});

test("Datenschutz: Seite verlinkt Impressum und Datenschutz, alte abgelaufene Links werden gelöscht", async () => {
  const env = await umgebung();
  const a = await linkFuer(env, "heizlast", "p1");
  const seite = await (await kundenSeite(env, a.schluessel)).text();
  assert.match(seite, /href="https:\/\/www\.heizlast-profi\.de\/index\.html#impressum">Impressum</);
  assert.match(seite, /datenschutz\.html">Datenschutz</);
  const alt = (tage) => new Date(Date.now() - tage * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO kunden_links (schluessel, art, ziel_id, angelegt, ablauf) VALUES (?,?,?,?,?)").bind("alt-alt-alt-alt-alt-alt-1", "heizlast", "p2", alt(200), alt(40)).run();
  await env.DB.prepare("INSERT INTO kunden_links (schluessel, art, ziel_id, angelegt, ablauf) VALUES (?,?,?,?,?)").bind("frisch-abgelaufen-0000001", "heizlast", "p3", alt(100), alt(5)).run();
  await linkFuer(env, "vorgang", "v9");
  const rest = (await env.DB.prepare("SELECT schluessel FROM kunden_links").all()).results.map((r) => r.schluessel);
  assert.ok(!rest.includes("alt-alt-alt-alt-alt-alt-1"), "seit über 30 Tagen abgelaufen: gelöscht");
  assert.ok(rest.includes("frisch-abgelaufen-0000001"), "gerade abgelaufen: bleibt (Seite sagt noch „abgelaufen“)");
  await assert.rejects(kundenApi(env, "/kunde/frisch-abgelaufen-0000001", "GET", {}), /abgelaufen/);
});

test("Link vor den Gruß einfügen, nicht doppelt", () => {
  const t = "Guten Tag,\n\nbitte schicken Sie die Grundrisse.\n\nViele Grüße\nMo";
  const n = linkEinfuegen(t, "LINK https://x/k/abc");
  assert.match(n, /Grundrisse\.\n\nLINK https:\/\/x\/k\/abc\n\nViele Grüße/);
  assert.equal(linkEinfuegen(n, "LINK https://x/k/abc"), n);
});

test("Upload über den Link: Datei landet im Projekt, Agent geht auf bereit, To-do für Mo", async () => {
  const env = await umgebung();
  const daten = { gebaeude: {}, raeume: [], agent: { phase: "unterlagen_fehlen", fehlt: ["Grundrisse aller Geschosse"], log: [] } };
  await env.DB.prepare("INSERT INTO heizlast_projekte (id, name, kunde, adresse, anfrage_id, daten, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?)")
    .bind("p1", "EFH Probe", "Erika Beispiel", "", "a1", JSON.stringify(daten), "x", "x").run();
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('anfrage_regeln', ?)").bind(JSON.stringify({ pflicht: ["Grundrisse aller Geschosse"] })).run();
  // Rückfrage-Entwurf bekommt den Link, wenn Mo ihn eingeschaltet hat
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('kundenlink_an','1')").run();
  await env.DB.prepare("INSERT INTO anfragen (id, quelle, eingang, von_mail, betreff, text, status, entwurf_text, postfach, projekt_id, verlauf, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind("a1", "mail", new Date().toISOString(), "erika@example.org", "Heizlast", "Hallo", "Entwurf bereit", "Guten Tag,\n\nbitte Grundrisse schicken.\n\nViele Grüße\nMo", "heizlast", "p1", "[]", "x", "x").run();
  assert.equal(await linkInRueckfrage(env, "p1", "a1"), true);
  const a = await env.DB.prepare("SELECT entwurf_text FROM anfragen WHERE id='a1'").first();
  const url = a.entwurf_text.match(/https:\/\/\S+\/k\/[\w-]+/)[0];
  const s = schl(url);

  const v = await kundenApi(env, `/kunde/${s}`, "GET", {});
  assert.deepEqual(v.upload.fehlt, ["Grundrisse aller Geschosse"]);
  assert.equal(v.kunde, "Erika Beispiel");
  await assert.rejects(kundenApi(env, `/kunde/${s}/datei`, "POST", { name: "x.exe", typ: "application/x-msdownload", groesse: 10 }), /PDF, JPG/);
  const d = await kundenApi(env, `/kunde/${s}/datei`, "POST", { name: "EG.pdf", typ: "application/pdf", groesse: 100, teile: 1 });
  await assert.rejects(kundenApi(env, `/kunde/${s}/datei/fremd123/0`, "PUT", { daten: "QUJD" }), /gehört nicht/);
  await kundenApi(env, `/kunde/${s}/datei/${d.id}/0`, "PUT", { daten: "JVBERi0xLjQK" });
  await kundenApi(env, `/kunde/${s}/fertig`, "POST", { notiz: "Baujahr 1968, Keller unbeheizt" });

  const h = await env.DB.prepare("SELECT daten FROM heizlast_projekte WHERE id='p1'").first();
  const ag = JSON.parse(h.daten).agent;
  assert.deepEqual(ag.fehlt, []);
  assert.equal(ag.phase, "bereit");
  assert.equal(ag.kunden_nachrichten[0].text, "Baujahr 1968, Keller unbeheizt");
  const f = await env.DB.prepare("SELECT name FROM heizlast_dateien WHERE projekt_id='p1'").first();
  assert.equal(f.name, "Kunde – EG.pdf");
  const t = await env.DB.prepare("SELECT titel, bezug FROM aufgaben").first();
  assert.match(t.titel, /Unterlagen geschickt/);
  assert.equal(t.bezug, "h:p1");
  // Seite selbst
  const r = await kundenSeite(env, s);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /noindex/);
  assert.equal((await kundenSeite(env, "abcdefghijklmnopqrstuvwx")).status, 404);
});

test("Kunden-Link: der Kunde schickt nur einen Wunsch, erst Mos Bestätigung ist die Zusage", async () => {
  const env = await umgebung();
  const { vorgang } = await vApi(env, "/vorgaenge", "POST", { marke: "heizlast", titel: "EFH Probe", kunde: { name: "Erika Beispiel", mail: "erika@example.org" } });
  const u = `/vorgang/${encodeURIComponent(vorgang.id)}`;
  await vApi(env, u, "PUT", { angebot: { positionen: [{ text: "Heizlast EFH", menge: 1, einheit: "psch.", preis: 390 }], zusatz: [{ text: "Extra A", menge: 1, preis: 50 }, { text: "Extra B", menge: 1, preis: 70 }] } });
  const s = schl((await linkFuer(env, "vorgang", vorgang.id)).url), k = `/kunde/${s}`;
  const v = await kundenApi(env, k, "GET", {}), nummer = v.angebot.nummer;
  assert.equal(v.angebot.summe, 390, "Zusatz zählt nicht zum Gesamtbetrag");
  assert.equal(v.recht, null, "Rechtstexte erst nach Freigabe");
  const roh = async () => { const r = await env.DB.prepare("SELECT status, projekt_nr, angebot FROM vorgaenge WHERE id=?").bind(vorgang.id).first(); return { ...r, angebot: JSON.parse(r.angebot) }; };
  await assert.rejects(kundenApi(env, k + "/beauftragen", "POST", { name: "Erika Beispiel", bestaetigt: true }), /nichts beauftragt/);
  await assert.rejects(kundenApi(env, k + "/wunsch", "POST", { name: "Erika Beispiel", nummer: "AN-alt" }), /geändert/);
  await kundenApi(env, k + "/wunsch", "POST", { name: "Erika Beispiel", nummer, zusatz: [1, 99], nachricht: "Bitte bald" });
  let r = await roh();
  assert.equal(r.status, "Angebot in Arbeit"); assert.ok(!r.projekt_nr, "kein Auftrag ohne Mo");
  assert.equal(r.angebot.wunsch.summe, 460);
  let v2 = await kundenApi(env, k, "GET", {});
  assert.equal(v2.beauftragt, false); assert.deepEqual(v2.wunsch.zusatz, ["Extra B"]);
  assert.equal((await kundenApi(env, k + "/wunsch", "POST", { name: "Erika Beispiel", nummer })).schon, true);
  const z = await vApi(env, u + "/zusage", "POST", {});
  assert.ok(z.vorgang.projekt_nr);
  assert.deepEqual(z.vorgang.angebot.positionen.map((p) => p.text), ["Heizlast EFH", "Extra B"]);
  v2 = await kundenApi(env, k, "GET", {});
  assert.equal(v2.beauftragt, true); assert.equal(v2.angebot.summe, 460);
  assert.ok(v2.upload, "nach Zusage: Upload für das neue Heizlast-Projekt");
  // Mailvorschlag zum Angebot nennt den Link (neuer Vorgang)
  const { vorgang: v3 } = await vApi(env, "/vorgaenge", "POST", { marke: "heizlast", titel: "Zweites", kunde: { name: "Max" } });
  await vApi(env, `/vorgang/${encodeURIComponent(v3.id)}`, "PUT", { angebot: { nummer: "AN-2026-002", positionen: [{ text: "x", menge: 1, preis: 1 }] } });
  const mv = await vorgaengeApi(env, null, `/vorgang/${encodeURIComponent(v3.id)}/mail`, "GET", null, new URL("https://x/?art=angebot"));
  assert.doesNotMatch(mv.text, /\/k\//, "ohne Einschalten läuft alles per E-Mail");
  assert.match(mv.text, /bestätige Ihnen den Auftrag per E-Mail/);
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('kundenlink_an','1')").run();
  assert.match((await vorgaengeApi(env, null, `/vorgang/${encodeURIComponent(v3.id)}/mail`, "GET", null, new URL("https://x/?art=angebot"))).text, /\/k\/[\w-]+/);
});

test("Wochenbericht: Text mit Abschnitten, Montag erkannt", async () => {
  const env = await umgebung();
  await env.DB.prepare("INSERT INTO aufgaben (id, titel, faellig, erledigt) VALUES ('t1','Bericht Müller','2026-12-15',0)").run();
  const d = await wochenberichtDaten(env, "2026-12-14");
  const t = wochenberichtText(d);
  assert.match(t, /WARTET AUF DICH/);
  assert.match(t, /15\.12\. Bericht Müller/);
  assert.equal(istMontag(new Date("2026-12-14T07:00:00Z")), true);
  assert.equal(istMontag(new Date("2026-12-15T07:00:00Z")), false);
});

test("Bezahlt schließt das verknüpfte Heizlast-Projekt (nur wenn geliefert)", async () => {
  const { bezahlteHeizlastAbschliessen } = await import("../src/verknuepfung.js");
  const env = await umgebung();
  await bezahlteHeizlastAbschliessen(env); // legt Spalte vorgang_id an
  await env.DB.prepare("INSERT INTO buchungen (id, status) VALUES ('b1','bezahlt'), ('b2','offen'), ('b3','bezahlt')").run();
  for (const [v, b] of [["v1", "b1"], ["v2", "b2"], ["v3", "b3"]]) await env.DB.prepare("INSERT INTO vorgaenge (id, buchung_id) VALUES (?, ?)").bind(v, b).run();
  for (const [h, v, st] of [["h1", "v1", "Geliefert"], ["h2", "v2", "Geliefert"], ["h3", "v3", "Berechnet"]])
    await env.DB.prepare("INSERT INTO heizlast_projekte (id, vorgang_id, status) VALUES (?, ?, ?)").bind(h, v, st).run();
  assert.equal(await bezahlteHeizlastAbschliessen(env), 1);
  const st = Object.fromEntries((await env.DB.prepare("SELECT id, status FROM heizlast_projekte").all()).results.map((r) => [r.id, r.status]));
  assert.deepEqual(st, { h1: "Abgeschlossen", h2: "Geliefert", h3: "Berechnet" });
  const d1 = JSON.parse((await env.DB.prepare("SELECT daten FROM heizlast_projekte WHERE id='h1'").first()).daten);
  assert.match(d1.agent.log.at(-1)[1], /Rechnung bezahlt/);
  assert.equal(await bezahlteHeizlastAbschliessen(env), 0);
});
