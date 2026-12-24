// Tests für den Autopiloten (src/autopilot.js): Mo gibt nur frei.
// Ein kompletter Auftrag: Anfrage → Angebots-Entwurf (automatisch) → eine Mail mit Antwort + Angebot →
// Zusage aus der Kundenmail erkannt → Heizlast geliefert → Rechnungs-Entwurf (automatisch) →
// festschreiben und senden → bezahlt → alles abgeschlossen. Dazu: Heizlast ohne Angebot, Absage, Später.
// Datenbank: SQLite im Speicher, Post: nachgebauter SMTP-Server (nichts verlässt den Test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN, agentApi } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { DRIVE_SCHEMA } from "../src/drive.js";
import { VORGANG_SCHEMA } from "../src/vorgaenge.js";
import { KUNDENLINK_SCHEMA } from "../src/kundenlink.js";
import { ABLAUF_SPALTEN, ablaufApi } from "../src/ablauf.js";
import { antwortDeuten, neuerTeil, vorGruss, autopilotLauf, NR_PLATZHALTER, tagDE } from "../src/autopilot.js";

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
  `CREATE TABLE IF NOT EXISTS treffer (id TEXT PRIMARY KEY, daten TEXT NOT NULL, gefunden TEXT, eigen INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS bearbeitung (id TEXT PRIMARY KEY, status TEXT DEFAULT 'Neu', notiz TEXT DEFAULT '', grund TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '',
     gelesen INTEGER DEFAULT 0, auftragswert TEXT DEFAULT '', verlauf TEXT DEFAULT '[]', geaendert TEXT)`,
  `CREATE TABLE IF NOT EXISTS aufgaben (id TEXT PRIMARY KEY, titel TEXT DEFAULT '', notiz TEXT DEFAULT '', projekt TEXT DEFAULT '', faellig TEXT DEFAULT '',
     prioritaet INTEGER DEFAULT 4, wiederholung TEXT DEFAULT '', erledigt INTEGER DEFAULT 0, erledigt_am TEXT DEFAULT '', bezug TEXT DEFAULT '',
     reihenfolge REAL DEFAULT 0, angelegt TEXT, geaendert TEXT)`,
  `CREATE TABLE IF NOT EXISTS buchungen (id TEXT PRIMARY KEY, art TEXT DEFAULT 'einnahme', bereich TEXT DEFAULT 'planung', datum TEXT DEFAULT '',
     bezahlt_am TEXT DEFAULT '', nummer TEXT DEFAULT '', partner TEXT DEFAULT '', beschreibung TEXT DEFAULT '', kategorie TEXT DEFAULT '',
     betrag REAL DEFAULT 0, ust REAL DEFAULT 0, status TEXT DEFAULT 'offen', notiz TEXT DEFAULT '', beleg TEXT DEFAULT '', angelegt TEXT, geaendert TEXT, aufteilung TEXT DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS zeiten (id TEXT PRIMARY KEY, beginn TEXT DEFAULT '', ende TEXT DEFAULT '', minuten REAL DEFAULT 0, projekt TEXT DEFAULT '',
     beschreibung TEXT DEFAULT '', bezug TEXT DEFAULT '', bereich TEXT DEFAULT 'planung', stundensatz REAL DEFAULT 0, abgerechnet TEXT DEFAULT '', angelegt TEXT, geaendert TEXT)`,
  ANFRAGE_SCHEMA, VORGANG_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA, KUNDENLINK_SCHEMA,
];

// Nachgebauter SMTP-Server: merkt sich jede Mail. IMAP (Kopie in „Gesendet“) schlägt still fehl.
function postMock() {
  const gesendet = [];
  const verbinde = ({ port }) => {
    if (port !== 465) throw new Error("kein IMAP im Test");
    const enc = new TextEncoder();
    let ctl, puffer = "", daten = false, mail = "";
    const readable = new ReadableStream({ start(c) { ctl = c; c.enqueue(enc.encode("220 test\r\n")); } });
    const sende = (s) => ctl.enqueue(enc.encode(s));
    const writable = new WritableStream({ write(chunk) {
      puffer += String.fromCharCode(...chunk);
      let i;
      while ((i = puffer.indexOf("\r\n")) >= 0) {
        const z = puffer.slice(0, i); puffer = puffer.slice(i + 2);
        if (daten) { if (z === ".") { daten = false; gesendet.push(mail); sende("250 ok\r\n"); } else mail += z + "\n"; continue; }
        if (/^EHLO/.test(z)) sende("250 ok\r\n");
        else if (/^AUTH/.test(z)) sende("235 ok\r\n");
        else if (/^DATA/.test(z)) { daten = true; mail = ""; sende("354 go\r\n"); }
        else if (/^QUIT/.test(z)) sende("221 bye\r\n");
        else sende("250 ok\r\n");
      }
    } });
    return { readable, writable, close() {} };
  };
  return { gesendet, verbinde };
}
const qp = (m) => m.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const utf8 = (s) => Buffer.from(s, "latin1").toString("utf8");

async function umgebung() {
  const DB = d1();
  for (const s of BASIS) await DB.prepare(s).run();
  for (const s of [...AGENT_SPALTEN, ...ABLAUF_SPALTEN]) { try { await DB.prepare(s).run(); } catch (e) { /* da */ } }
  try { await DB.prepare("ALTER TABLE anfragen ADD COLUMN antwort_id TEXT DEFAULT ''").run(); } catch (e) { /* da */ }
  const post = postMock();
  const env = { DB, POST_BENUTZER: "info@heizlast-profi.de", POST_PASSWORT: "x" };
  // Firma: Steuernummer + IBAN (Testwerte), sonst darf keine Rechnung festgeschrieben werden
  await ablaufApi(env, "/firma", "PUT", { name: "Moritz Eisbach", steuernummer: "123/456/78901", iban: "DE02120300000000202051" });
  return { env, post, api: (pfad, m = "GET", body) => ablaufApi(env, pfad, m, body, post.verbinde) };
}
async function anfrage(env, f = {}) {
  const id = f.id || "a:" + Math.random().toString(36).slice(2);
  await env.DB.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, pruefung, postfach, verlauf,
      entwurf_betreff, entwurf_text, message_id, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, f.quelle || "mail", f.eingang || new Date().toISOString(), f.von_mail || "erika@example.org", f.von_name || "Erika Muster",
      f.betreff || "Heizlast für unser Haus", f.text || "Hallo, wir brauchen eine Heizlast. Hauptstr. 5, 42929 Wermelskirchen. Baujahr 1972.", "[]",
      f.status || "Entwurf bereit", JSON.stringify(f.pruefung || { art: "anfrage", passt: "ja", angaben: { gebaeudetyp: "Einfamilienhaus", plz: "42929", ort: "Wermelskirchen" }, fehlt: [] }),
      f.postfach || "heizlast", "[]", "Re: Heizlast", f.entwurf || "Guten Tag Frau Muster,\n\nvielen Dank für Ihre Anfrage. Die Unterlagen sind vollständig.\n\nViele Grüße\nMoritz Eisbach",
      f.message_id || "<m1@example.org>", "x", "x").run();
  return id;
}

test("Antwort auf ein Angebot lesen: Zusage, Absage, Frage, Zitat wird ignoriert", () => {
  assert.equal(antwortDeuten("Hallo, wir beauftragen Sie hiermit. Viele Grüße"), "zusage");
  assert.equal(antwortDeuten("Passt für uns, legen Sie gerne los!"), "zusage");
  assert.equal(antwortDeuten("Ich nehme das Angebot an."), "zusage");
  assert.equal(antwortDeuten("Danke, wir haben uns leider anders entschieden."), "absage");
  assert.equal(antwortDeuten("Ist mir zu teuer, wir verzichten."), "absage");
  assert.equal(antwortDeuten("Wie lange dauert das denn?"), "frage");
  // „beauftragen“ steht nur im zitierten Angebot → keine Zusage
  assert.equal(antwortDeuten("Haben Sie auch Samstag Zeit?\n\nAm 10.12.2026 schrieb Moritz:\n> Zur Beauftragung genügt eine Antwort"), "frage");
  // Fälle aus der Prüfung: im Zweifel nie „Zusage“
  const faelle = [
    ["Ich muss das noch mit meiner Frau abstimmen, ob wir Sie beauftragen.", "frage"],
    ["Bevor wir beauftragen: Ist die Heizkörperauslegung enthalten?", "frage"],
    ["Ich bin einverstanden, wenn Sie den Preis auf 600 € senken können.", "unklar"],
    ["Wir beauftragen Sie nicht, haben uns anders entschieden.", "absage"],
    ["Der Termin passt für mich, aber was kostet die Lüftung zusätzlich?", "unklar"],
    ["Wir haben keine Zusage vom Bauherrn bisher.", "frage"],
    ["Wir haben einen anderen Planer beauftragt.", "absage"],
    ["Kein Problem, wir beauftragen Sie hiermit.", "zusage"],
    ["Vielen Dank für das Angebot. Wir sind einverstanden und erteilen Ihnen den Auftrag.", "zusage"],
    ["Wir beauftragen Sie gerne. Können Sie auch nächste Woche schon kommen?", "unklar"],
    ["Danke, das hat sich erledigt.", "absage"],
    ["Können Sie mir noch die Unterlagen schicken?", "frage"],
  ];
  for (const [satz, soll] of faelle) assert.equal(antwortDeuten(satz), soll, satz);
  assert.equal(neuerTeil("Ja gerne\n> alt\nVon: x"), "Ja gerne");
  assert.match(vorGruss("Hallo,\n\nText.\n\nViele Grüße\nMo", "ANGEBOT"), /Text\.\n\nANGEBOT\n\nViele Grüße/);
});

test("Kompletter Auftrag: Mo klickt nur noch „Freigeben“", async () => {
  const { env, post, api } = await umgebung();
  const aid = await anfrage(env);
  // 1. Liste lädt → Hintergrund-Schritt legt den Angebots-Entwurf an → ein Eintrag „Anfrage beantworten + Angebot“
  let l = await api("/autopilot");
  const s1 = l.schritte.find((s) => s.art === "anfrage_angebot");
  assert.ok(s1, "Antwort mit Angebot liegt bereit");
  assert.equal(l.schritte.filter((s) => s.anfrage_id === aid).length, 1, "nicht doppelt (Anfrage und Angebot als eine Freigabe)");
  assert.equal(s1.betrag, 199);
  assert.match(s1.mail.text, /Mein Angebot AN-\d{4}-001 über 199,00 €/);
  assert.doesNotMatch(s1.mail.text, /\/k\//, "Kunden-Link nur, wenn Mo ihn einschaltet");
  assert.match(s1.mail.text, /bestätige Ihnen den Auftrag per E-Mail/);
  assert.ok(s1.mail.text.indexOf("Angebot AN-") < s1.mail.text.indexOf("Viele Grüße"), "Angebots-Absatz steht vor dem Gruß");
  // Zweiter Lauf legt kein zweites Angebot an
  await autopilotLauf(env);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM vorgaenge").first()).n, 1);

  // 2. Freigeben: EINE Mail an die Kundin, mit Angebots-PDF, als Antwort im Verlauf
  let r2;
  let r = await api("/autopilot/ausfuehren", "POST", { id: s1.id, aktion: "senden", anfrage_id: aid, vorgang_id: s1.vorgang_id, ...s1.mail });
  assert.equal(r.ok, true);
  assert.equal(post.gesendet.length, 1);
  assert.match(post.gesendet[0], /To: <erika@example\.org>/);
  assert.match(post.gesendet[0], /In-Reply-To: <m1@example\.org>/);
  assert.match(post.gesendet[0], /application\/pdf/);
  assert.equal((await env.DB.prepare("SELECT status FROM anfragen WHERE id=?").bind(aid).first()).status, "Gesendet");
  const v1 = await env.DB.prepare("SELECT status FROM vorgaenge WHERE id=?").bind(s1.vorgang_id).first();
  assert.equal(v1.status, "Angebot gesendet");
  l = await api("/autopilot");
  assert.equal(l.schritte.length, 0, "nichts mehr offen");

  // 3. Kundin antwortet „Wir beauftragen Sie“ → Zusage erkannt, keine zweite Anfrage-Antwort
  await new Promise((ok) => setTimeout(ok, 5));
  const a2 = await anfrage(env, { betreff: "Re: Angebot", text: "Hallo Herr Eisbach, prima, wir beauftragen Sie. Grüße Erika\n\nAm 14.12. schrieb Moritz:\n> Angebot", pruefung: { art: "nachtrag", passt: "ja" } });
  l = await api("/autopilot");
  assert.equal(l.schritte.length, 1);
  assert.equal(l.schritte[0].art, "zusage");
  assert.equal(l.schritte[0].deutung, "zusage");
  r = await api("/autopilot/ausfuehren", "POST", { id: l.schritte[0].id, aktion: "zusage", vorgang_id: s1.vorgang_id, anfrage_id: a2 });
  assert.match(r.meldung, /Projekt \d{4}-001/);
  assert.ok(r.heizlast_id, "Heizlast-Projekt angelegt");
  assert.equal(post.gesendet.length, 1, "Zusage bestätigen schickt keine Mail");
  assert.equal((await env.DB.prepare("SELECT status FROM anfragen WHERE id=?").bind(a2).first()).status, "Erledigt");

  // 3b. Auftragsbestätigung liegt als Entwurf bereit (mit Projektnummer), Senden nur per Klick
  l = await api("/autopilot");
  const sb = l.schritte.find((s) => s.art === "bestaetigung");
  assert.ok(sb, "Auftragsbestätigung vorgeschlagen");
  assert.match(sb.mail.text, /Projektnummer ist \d{4}-001/);
  r2 = await api("/autopilot/ausfuehren", "POST", { id: sb.id, aktion: "senden", vorgang_id: sb.vorgang_id, ...sb.mail });
  assert.equal(post.gesendet.length, 2);
  assert.ok(!(await api("/autopilot")).schritte.some((s) => s.art === "bestaetigung"), "nur einmal");

  // 4. Heizlast geliefert (ohne App-Mail) → Rechnungs-Entwurf sofort da
  const g = await agentApi(env, post.verbinde, `/agent/projekt/${r.heizlast_id}/geliefert`, "POST", { an: "erika@example.org" });
  assert.equal(g.rechnung_entwurf, true);
  l = await api("/autopilot");
  const s4 = l.schritte.find((s) => s.art === "rechnung");
  assert.ok(s4, "Rechnung liegt zur Freigabe bereit");
  assert.equal(s4.titel, "Rechnung stellen");
  assert.deepEqual(s4.fehlt, [], "Anschrift kam aus der Anfrage, Steuernummer/IBAN aus der Firma");
  assert.ok(s4.mail.betreff.includes(NR_PLATZHALTER));

  // 5. Freigeben: Nummer vergeben, gebucht, als PDF gesendet, Platzhalter ersetzt
  r = await api("/autopilot/ausfuehren", "POST", { id: s4.id, aktion: "senden", vorgang_id: s4.vorgang_id, ...s4.mail });
  assert.match(r.meldung, /Rechnung RE-\d{4}-001/);
  assert.equal(post.gesendet.length, 3);
  const m2 = utf8(qp(post.gesendet[2]));
  assert.ok(!m2.includes(NR_PLATZHALTER), "Platzhalter ersetzt");
  assert.match(m2, /RE-\d{4}-001/);
  const b = await env.DB.prepare("SELECT * FROM buchungen").first();
  assert.equal(b.betrag, 199); assert.equal(b.status, "offen");
  l = await api("/autopilot");
  assert.equal(l.schritte.length, 0);

  // 6. Bezahlt (Reiter Geld) → Projekt Bezahlt, Heizlast-Projekt abgeschlossen, To-do erledigt
  await env.DB.prepare("UPDATE buchungen SET status='bezahlt', bezahlt_am='2026-12-20'").run();
  const lauf = await autopilotLauf(env);
  assert.equal(lauf.abgeschlossen, 1);
  assert.equal((await env.DB.prepare("SELECT status FROM vorgaenge").first()).status, "Bezahlt");
  assert.equal((await env.DB.prepare("SELECT status FROM heizlast_projekte").first()).status, "Abgeschlossen");
  assert.equal((await env.DB.prepare("SELECT erledigt FROM aufgaben").first()).erledigt, 1);
});

test("Heizlast ohne Angebot geliefert (z. B. SHK-Partner): Projekt + Rechnung werden vorbereitet", async () => {
  const { env, post, api } = await umgebung();
  await env.DB.prepare(`INSERT INTO heizlast_projekte (id, name, kunde, adresse, status, daten, angelegt, geaendert, kunde_mail)
      VALUES ('h1','Türkis Haustechnik – Remscheid','SHK Türkis','Remscheid','Erfassung','{"agent":{"phase":"ergebnis_pruefen"}}','x','x','shk@example.org')`).run();
  let l = await api("/autopilot");
  assert.equal(l.schritte[0].art, "heizlast", "Ergebnis prüfen steht in den Freigaben");
  await agentApi(env, post.verbinde, "/agent/projekt/h1/geliefert", "POST", {});
  l = await api("/autopilot");
  const s = l.schritte.find((x) => x.art === "rechnung");
  assert.ok(s);
  assert.equal(s.betrag, 199);
  assert.ok(s.fehlt.includes("Anschrift des Kunden"), "fehlende Anschrift wird genannt statt still zu scheitern");
  await assert.rejects(api("/autopilot/ausfuehren", "POST", { id: s.id, aktion: "senden", vorgang_id: s.vorgang_id, ...s.mail }), /Anschrift/);
  assert.equal(post.gesendet.length, 0);
});

test("Absage, Später, Ist bezahlt", async () => {
  const { env, api } = await umgebung();
  const aid = await anfrage(env, { von_mail: "b@example.org" });
  let l = await api("/autopilot");
  const s = l.schritte[0];
  // Später: drei Tage ausgeblendet
  await api("/autopilot/ausfuehren", "POST", { id: s.id, aktion: "spaeter" });
  l = await api("/autopilot");
  assert.equal(l.schritte.length, 0); assert.equal(l.pausiert, 1);
  // Angebot als gesendet markieren, Kunde sagt ab
  await env.DB.prepare(`UPDATE vorgaenge SET status='Angebot gesendet', angebot=json_set(angebot,'$.gesendet_am','2026-01-01T00:00:00Z')`).run();
  await env.DB.prepare("UPDATE anfragen SET status='Gesendet' WHERE id=?").bind(aid).run();
  const a2 = await anfrage(env, { von_mail: "b@example.org", text: "Danke, wir haben uns leider anders entschieden." });
  l = await api("/autopilot");
  const z = l.schritte.find((x) => x.art === "zusage");
  assert.equal(z.deutung, "absage"); assert.equal(z.titel, "Absage erkannt");
  await api("/autopilot/ausfuehren", "POST", { id: z.id, aktion: "absage", vorgang_id: z.vorgang_id, anfrage_id: a2 });
  assert.equal((await env.DB.prepare("SELECT status FROM vorgaenge").first()).status, "Abgelehnt");
});

test("Einstellungen: Automatik abschaltbar", async () => {
  const { env, api } = await umgebung();
  await api("/autopilot", "PUT", { angebot_auto: false });
  await anfrage(env);
  const l = await api("/autopilot");
  assert.equal(l.einstellungen.angebot_auto, false);
  assert.equal(l.schritte[0].art, "anfrage", "ohne Automatik nur die Antwort, kein Angebot");
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM vorgaenge").first()).n, 0);
});

test("Kurz nach Mitternacht zählt der deutsche Tag als Liefertag", () => {
  assert.equal(tagDE("2026-12-24T23:30:00.000Z"), "2026-12-25");
  assert.equal(tagDE("2026-07-01T21:59:00Z"), "2026-07-01");
  assert.equal(tagDE("2026-12-24"), "2026-12-24");
});
