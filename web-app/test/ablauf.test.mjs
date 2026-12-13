// Tests für Release Teil B: Fehlerstatus, Heizlast-Verknüpfung (Zusage/Anfrage), Ersatz-Entwurf ohne KI,
// Firmendaten an einer Stelle, Nachfassen, Kennzahlen, Datensicherung, GiroCode (QR dekodierbar).
// Datenbank: SQLite im Speicher statt D1. Start: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import jsQR from "jsqr";
import { ANFRAGE_SCHEMA, regelEntwurf, unterlagenErkennen, STANDARD_REGELN, STANDARD_REGELN_BIM, bimPflichtFiltern } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { DRIVE_SCHEMA } from "../src/drive.js";
import { VORGANG_SCHEMA, vorgaengeApi, anrede } from "../src/vorgaenge.js";
import { ablaufApi, ABLAUF_SPALTEN } from "../src/ablauf.js";
import { fehlerStatus, NutzerFehler } from "../src/fehler.js";
import { firmaLaden, ibanGueltig } from "../src/firma.js";
import { mahnstufe, nachfassenListe } from "../src/nachfassen.js";
import { kennzahlen, leistungVon, monatsTeile } from "../src/kennzahlen.js";
import { qrCode, epcText } from "../src/qr.js";
import { belegPdf } from "../src/beleg-pdf.js";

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
  ANFRAGE_SCHEMA, VORGANG_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA,
];
async function umgebung() {
  const DB = d1();
  for (const s of BASIS) await DB.prepare(s).run();
  for (const s of [...AGENT_SPALTEN, ...ABLAUF_SPALTEN]) { try { await DB.prepare(s).run(); } catch (e) { /* da */ } }
  return { DB };
}
const vApi = (env, pfad, m, body) => vorgaengeApi(env, null, pfad, m, body, new URL("https://x" + pfad));
async function anfrage(env, f) {
  const id = f.id || "a:" + Math.random().toString(36).slice(2);
  await env.DB.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, pruefung, postfach, verlauf, angelegt, geaendert)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, f.quelle || "manuell", f.eingang || new Date().toISOString(), f.von_mail || "max@example.org",
    f.von_name || "Max Probe", f.betreff || "Heizlast", f.text || "", JSON.stringify(f.anhaenge || []), f.status || "Entwurf bereit",
    JSON.stringify(f.pruefung || { art: "anfrage", angaben: { baujahr: 1972, plz: "12345", ort: "Probestadt" }, fehlt: [] }), f.postfach || "heizlast", "[]", "x", "x").run();
  return id;
}

test("Fehlerstatus: Eingabefehler 400/404/409, Programmfehler 500", () => {
  assert.equal(fehlerStatus(new Error("Bitte zuerst die Steuernummer eintragen.")), 400);
  assert.equal(fehlerStatus(new Error("Projekt nicht gefunden")), 404);
  assert.equal(fehlerStatus(new Error("Diese Rechnung ist schon festgeschrieben.")), 409);
  assert.equal(fehlerStatus(new NutzerFehler("x", 422)), 422);
  assert.equal(fehlerStatus(new TypeError("a is undefined")), 500);
  assert.equal(fehlerStatus(new Error("D1_ERROR: no such table")), 500);
  assert.equal(fehlerStatus(new Error("SMTP: 535 auth failed")), 502);
});

test("Festschreiben ohne Steuernummer → NutzerFehler (HTTP 400)", async () => {
  const env = await umgebung();
  const { vorgang } = await vApi(env, "/vorgaenge", "POST", { marke: "heizlast", titel: "Test", kunde: { name: "Max Probe" } });
  await vApi(env, `/vorgang/${encodeURIComponent(vorgang.id)}`, "PUT", { rechnung: { positionen: [{ text: "x", menge: 1, preis: 199 }] } });
  await assert.rejects(vApi(env, `/vorgang/${encodeURIComponent(vorgang.id)}/festschreiben`, "POST", {}), (e) => fehlerStatus(e) === 400 && /Steuernummer/.test(e.message));
});

test("H2: Zusage eines Heizlast-Angebots legt Heizlast-Projekt an und verknüpft es (vorgang_id)", async () => {
  const env = await umgebung();
  const { vorgang } = await vApi(env, "/vorgaenge", "POST", { marke: "heizlast", titel: "EFH Probe", kunde: { name: "Erika Beispiel", strasse: "Testweg 5", ort: "12345 Probestadt", mail: "erika@example.org" } });
  const r = await vApi(env, `/vorgang/${encodeURIComponent(vorgang.id)}/zusage`, "POST", { drive: false, todo: false });
  assert.ok(r.heizlast_id, "Heizlast-Projekt angelegt");
  const h = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(r.heizlast_id).first();
  assert.equal(h.vorgang_id, vorgang.id);
  const d = JSON.parse(h.daten);
  assert.equal(d.vorgang.id, vorgang.id);
  assert.equal(d.vorgang.projekt_nr, r.vorgang.projekt_nr);
  assert.equal(h.adresse, "Testweg 5, 12345 Probestadt");
  // Liste kennt die Verknüpfung, zweite Zusage legt kein zweites Projekt an
  const l = await vApi(env, "/vorgaenge", "GET");
  assert.equal(l.vorgaenge[0].heizlast_id, r.heizlast_id);
  await vApi(env, `/vorgang/${encodeURIComponent(vorgang.id)}/zusage`, "POST", { drive: false });
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM heizlast_projekte").first()).n, 1);
  // BIM-Projekt bekommt keins
  const b = await vApi(env, "/vorgaenge", "POST", { marke: "bim", titel: "Entwässerung" });
  const rb = await vApi(env, `/vorgang/${encodeURIComponent(b.vorgang.id)}/zusage`, "POST", { drive: false });
  assert.equal(rb.heizlast_id, "");
});

test("H2: Zusage verknüpft das vorhandene Heizlast-Projekt derselben Anfrage", async () => {
  const env = await umgebung();
  const aid = await anfrage(env, { text: "Hallo, Baujahr 1972, 140 m², PLZ 12345. Max Probe, Testweg 5, 12345 Probestadt" });
  const h = await ablaufApi(env, `/anfragen/${encodeURIComponent(aid)}/heizlast-projekt`, "POST", {});
  assert.ok(h.neu);
  const { vorgang } = await vApi(env, "/vorgaenge", "POST", { anfrage_id: aid });
  assert.equal(vorgang.kunde.strasse, "Testweg 5", "Anschrift aus der Anfrage vorbelegt");
  assert.match(vorgang.kunde.ort, /12345 Probestadt/);
  const r = await vApi(env, `/vorgang/${encodeURIComponent(vorgang.id)}/zusage`, "POST", { drive: false });
  assert.equal(r.heizlast_id, h.id);
  assert.equal((await env.DB.prepare("SELECT vorgang_id FROM heizlast_projekte WHERE id=?").bind(h.id).first()).vorgang_id, vorgang.id);
});

test("H3: Heizlast-Projekt aus manueller Anfrage, Fehlendes und Angaben übernommen, zweiter Klick öffnet dasselbe", async () => {
  const env = await umgebung();
  const aid = await anfrage(env, { pruefung: { art: "anfrage", angaben: { baujahr: 1980, plz: "54321", ort: "Musterdorf" }, fehlt: ["Baujahr des Gebäudes"] } });
  const r = await ablaufApi(env, `/anfrage/${encodeURIComponent(aid)}/heizlast-projekt`, "POST", {});
  const p = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(r.id).first();
  const d = JSON.parse(p.daten);
  assert.equal(d.gebaeude.baujahr, 1980);
  assert.equal(d.agent.phase, "unterlagen_fehlen");
  assert.ok(d.agent.fehlt.some((f) => /Grundriss/.test(f)), "ohne Plan fehlt der Grundriss");
  assert.equal(p.anfrage_id, aid);
  assert.equal((await env.DB.prepare("SELECT projekt_id FROM anfragen WHERE id=?").bind(aid).first()).projekt_id, r.id);
  const r2 = await ablaufApi(env, `/anfrage/${encodeURIComponent(aid)}/heizlast-projekt`, "POST", {});
  assert.equal(r2.id, r.id); assert.equal(r2.neu, false);
  const bim = await anfrage(env, { postfach: "bim" });
  await assert.rejects(ablaufApi(env, `/anfrage/${encodeURIComponent(bim)}/heizlast-projekt`, "POST", {}), (e) => fehlerStatus(e) === 400);
});

test("A1: Ersatz-Entwurf ohne KI fragt nur nach dem, was fehlt", () => {
  const a = { von_name: "Max Probe", betreff: "Heizlast", text: "Guten Tag, unser Haus ist Baujahr 1972, 140 m², PLZ 42929. Grundrisse hänge ich an.",
    anhaenge: ["Grundriss_EG.pdf", "Grundriss_OG.pdf"] };
  const e = regelEntwurf(a, STANDARD_REGELN, "Viele Grüße\nTest", "heizlast");
  const st = Object.fromEntries(e.unterlagen.map((u) => [u.name.split(" ")[0], u.status]));
  assert.equal(st.Grundrisse, "vorhanden");
  assert.equal(st.Baujahr, "vorhanden");
  assert.equal(st.Adresse, "vorhanden");
  assert.equal(st.Gebäudeschnitt, "fehlt");
  assert.doesNotMatch(e.antwort_text, /- Baujahr/);
  assert.doesNotMatch(e.antwort_text, /- Grundrisse/);
  assert.doesNotMatch(e.antwort_text, /- Adresse/);
  assert.match(e.antwort_text, /- Gebäudeschnitt/);
  assert.match(e.antwort_text, /Baujahr 1972, ca\. 140 m², PLZ 42929/);
  assert.doesNotMatch(e.antwort_text, /\bkW\b/);
  assert.equal(e.angaben.baujahr, 1972);
  // nichts angegeben → alle Pflichtpunkte
  const leer = regelEntwurf({ text: "Was kostet das?" }, STANDARD_REGELN, "", "heizlast");
  assert.equal(leer.unterlagen.filter((u) => u.status === "fehlt").length, STANDARD_REGELN.pflicht.length);
  // Anhang ohne sprechenden Namen → unklar
  assert.equal(unterlagenErkennen({ text: "", anhaenge: ["scan001.pdf"] }, ["Grundrisse aller Geschosse"])[0].status, "unklar");
  // bimundcad: nur die Punkte der passenden Leistung
  const l = bimPflichtFiltern(STANDARD_REGELN_BIM.pflicht, { text: "Wir brauchen ein Entwässerungsgesuch für ein EFH" });
  assert.ok(l.length && l.every((p) => /^Entwässerung/.test(p)));
});

test("Anrede mit Herr/Frau nutzt den Nachnamen", () => {
  assert.equal(anrede({ name: "Max Probe", anrede: "Herr" }), "Guten Tag Herr Probe,");
  assert.equal(anrede({ name: "Max Probe" }), "Guten Tag Max Probe,");
  assert.equal(anrede({ name: "Probe GmbH", anrede: "Frau" }), "Guten Tag,");
});

test("E: Firmendaten an einer Stelle, alte Felder als Rückfall und gespiegelt", async () => {
  const env = await umgebung();
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('sig_name','Alt Name'),('sig_tel','0123'),('beleg_absender',?)").bind(JSON.stringify({ steuernummer: "111/222", iban: "" })).run();
  let f = await firmaLaden(env);
  assert.equal(f.name, "Alt Name"); assert.equal(f.steuernummer, "111/222");
  await ablaufApi(env, "/firma", "PUT", { name: "Neu Name", iban: "de02120300000000202051", bewertung_link: "https://example.org/bewerten" });
  f = await firmaLaden(env);
  assert.equal(f.name, "Neu Name"); assert.equal(f.tel, "0123"); assert.equal(f.iban, "DE02 1203 0000 0000 2020 51");
  assert.equal((await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='sig_name'").first()).wert, "Neu Name");
  assert.equal(JSON.parse((await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='beleg_absender'").first()).wert).iban, "DE02 1203 0000 0000 2020 51");
  const l = await vApi(env, "/vorgaenge", "GET");
  assert.equal(l.einstellungen.absender.name, "Neu Name");
  assert.ok(ibanGueltig("DE02 1203 0000 0000 2020 51")); assert.ok(!ibanGueltig("DE02 1203 0000 0000 2020 52"));
  await assert.rejects(ablaufApi(env, "/firma", "PUT", { bewertung_link: "javascript:alert(1)" }), (e) => fehlerStatus(e) === 400);
});

test("Nachfassen: Angebot > 5 Tage, Rechnung überfällig mit Mahnstufe, Bewertung nach Zahlung – nur Entwürfe", async () => {
  assert.equal(mahnstufe(3), 1); assert.equal(mahnstufe(15), 2); assert.equal(mahnstufe(40), 3); assert.equal(mahnstufe(3, 1), 2); assert.equal(mahnstufe(3, 3), 3);
  const env = await umgebung();
  const alt = new Date(Date.now() - 9 * 864e5).toISOString();
  const neu = new Date(Date.now() - 2 * 864e5).toISOString();
  const ins = (id, status, angebot, rechnung, buchung) => env.DB.prepare(`INSERT INTO vorgaenge (id, marke, status, titel, kunde, angebot, rechnung, buchung_id, angelegt, geaendert)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, "heizlast", status, "EFH", JSON.stringify({ name: "Max Probe", mail: "max@example.org" }), JSON.stringify(angebot), JSON.stringify(rechnung), buchung || "", alt, alt).run();
  await ins("v1", "Angebot gesendet", { nummer: "AN-1", gesendet_am: alt, positionen: [{ menge: 1, preis: 199 }] }, {});
  await ins("v2", "Angebot gesendet", { nummer: "AN-2", gesendet_am: neu, positionen: [{ menge: 1, preis: 199 }] }, {});
  await ins("v3", "Rechnung gestellt", { nummer: "AN-3" }, { nummer: "RE-3", festgeschrieben: alt, datum: alt.slice(0, 10), faellig: new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10), positionen: [{ menge: 1, preis: 300 }] }, "b3");
  await env.DB.prepare("INSERT INTO buchungen (id, art, datum, nummer, betrag, status) VALUES ('b3','einnahme',?,'RE-3',300,'offen')").bind(alt.slice(0, 10)).run();
  await ins("v4", "Rechnung gestellt", { nummer: "AN-4" }, { nummer: "RE-4", festgeschrieben: alt, datum: alt.slice(0, 10), positionen: [{ menge: 1, preis: 250 }] }, "b4");
  await env.DB.prepare("INSERT INTO buchungen (id, art, datum, nummer, betrag, status, bezahlt_am) VALUES ('b4','einnahme',?,'RE-4',250,'bezahlt',?)").bind(alt.slice(0, 10), neu.slice(0, 10)).run();
  const l = await nachfassenListe(env);
  assert.deepEqual(l.angebote.map((x) => x.nummer), ["AN-1"]);
  assert.equal(l.rechnungen.length, 1); assert.equal(l.rechnungen[0].stufe, 2);
  assert.deepEqual(l.bewertungen.map((x) => x.nummer), ["RE-4"]);
  const e1 = await ablaufApi(env, "/nachfassen/entwurf", "POST", { art: "angebot", id: "v1" });
  assert.match(e1.text, /AN-1/); assert.equal(e1.zweck, "nachfassen"); assert.doesNotMatch(e1.text, /\bkW\b/);
  const e2 = await ablaufApi(env, "/nachfassen/entwurf", "POST", { art: "rechnung", id: "v3" });
  assert.match(e2.betreff, /Zweite Zahlungserinnerung: Rechnung RE-3/);
  const e3 = await ablaufApi(env, "/nachfassen/entwurf", "POST", { art: "rechnung", id: "v3", stufe: 3 });
  assert.match(e3.betreff, /^Mahnung/);
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('bewertung_link','https://g.page/r/beispiel')").run();
  const e4 = await ablaufApi(env, "/vorgang/v4/bewertung", "GET", null);
  assert.match(e4.text, /https:\/\/g\.page\/r\/beispiel/); assert.equal(e4.link_fehlt, false);
  // Nichts wurde gesendet oder verändert
  assert.equal((await env.DB.prepare("SELECT verlauf FROM vorgaenge WHERE id='v1'").first()).verlauf, "[]");
});

test("Kennzahlen: Umsatz je Leistung, Abschlussquote, Durchlaufzeit, Auftragswert, KU-Grenze", async () => {
  const env = await umgebung();
  const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const monat = heute.slice(0, 7);
  const vor10 = new Date(Date.now() - 10 * 864e5).toISOString();
  const aid = await anfrage(env, { eingang: vor10 });
  await anfrage(env, { eingang: vor10, status: "Aussortiert" });
  await env.DB.prepare(`INSERT INTO vorgaenge (id, marke, status, titel, anfrage_id, angebot, rechnung, projekt_nr, buchung_id, angelegt) VALUES
      ('v1','heizlast','Rechnung gestellt','EFH',?, ?, ?, '2026-001','b1', ?),
      ('v2','bim','Abgelehnt','Entwässerungsgesuch','', '{"nummer":"AN-2"}', '{}', '', '', ?)`)
    .bind(aid, JSON.stringify({ nummer: "AN-1" }), JSON.stringify({ nummer: "RE-1", festgeschrieben: new Date(Date.now() - 4 * 864e5).toISOString(), positionen: [{ menge: 1, preis: 300 }] }), vor10, vor10).run();
  await env.DB.prepare(`INSERT INTO buchungen (id, art, bereich, datum, betrag, status, beschreibung) VALUES
      ('b1','einnahme','planung',?,300,'offen','EFH'), ('b2','einnahme','planung',?,750,'bezahlt','Entwässerungsgesuch Musterweg')`).bind(heute, heute).run();
  const k = await kennzahlen(env, heute);
  const m = k.umsatz.je_monat.find((x) => x.monat === monat);
  assert.equal(m.werte.Heizlast, 300); assert.equal(m.werte["Entwässerung"], 750);
  assert.equal(k.trichter.anfragen, 1); assert.equal(k.trichter.angebote, 2); assert.equal(k.trichter.zusagen, 1); assert.equal(k.trichter.quote_entschieden, 0.5);
  assert.ok(Math.abs(k.durchlauf.tage_mittel - 6) < 0.2, "10 Tage Eingang bis Rechnung vor 4 Tagen = 6 Tage");
  assert.equal(k.auftragswert.mittel, 300);
  assert.equal(k.ku.umsatz_jahr, 1050);
  assert.equal(k.monate.length, 12);
  assert.equal(leistungVon({ marke: "bim", text: "TGA-Planung Heizung LPH 3" }), "TGA");
});

test("Kennzahlen: Rechnung über mehrere Monate wird nach Leistungsmonat verteilt", async () => {
  const env = await umgebung();
  const heute = "2026-12-13";
  await env.DB.prepare(`INSERT INTO buchungen (id, art, bereich, datum, betrag, status, beschreibung, aufteilung) VALUES
      ('t1','einnahme','training','2026-03-23',2670.5,'bezahlt','Trainerstunden Januar bis März','{"2026-01":1067,"2026-02":827,"2026-03":776.5}'),
      ('t2','einnahme','training','2026-11-30',2364.83,'bezahlt','Trainerstunden Oktober bis November','{"2026-10":1325.15,"2026-11":1039.68}'),
      ('t3','einnahme','training','2025-12-31',1402.5,'bezahlt','Trainerstunden Juli bis Dezember 2025','{"2025-11":270,"2025-12":1132.5}'),
      ('p1','einnahme','planung','2026-06-19',250,'bezahlt','Heizlastberechnung',''),
      ('x1','einnahme','planung','2026-09-10',999,'storniert','Heizlastberechnung','')`).run();
  const k = await kennzahlen(env, heute);
  const w = (m, l) => (k.umsatz.je_monat.find((x) => x.monat === m).werte[l] || 0);
  assert.equal(w("2026-01", "Training"), 1067); assert.equal(w("2026-02", "Training"), 827); assert.equal(w("2026-03", "Training"), 776.5);
  assert.equal(w("2026-10", "Training"), 1325.15); assert.equal(w("2026-11", "Training"), 1039.68);
  assert.equal(w("2026-12", "Training"), 0, "Dezember-Anteil 2025 liegt außerhalb der letzten 12 Monate");
  assert.equal(w("2026-06", "Heizlast"), 250, "ohne Aufteilung zählt das Rechnungsdatum");
  assert.equal(w("2026-09", "Heizlast"), 0, "Stornierte Rechnungen zählen nicht");
  assert.equal(k.umsatz.gesamt.Training, 5035.33);
  // Aufteilung brutto erfasst, USt ausgewiesen → anteilig netto
  assert.deepEqual(monatsTeile({ betrag: 119, ust: 19, aufteilung: '{"2026-01":59.5,"2026-02":59.5}' }), [["2026-01", 50], ["2026-02", 50]]);
  assert.deepEqual(monatsTeile({ betrag: 100, ust: 0, datum: "2026-05-02", aufteilung: "kaputt" }), [["2026-05", 100]]);
});

test("Datensicherung: Export ohne Datei-Stücke, Einspielen nur mit Bestätigung", async () => {
  const env = await umgebung();
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('x','1')").run();
  await env.DB.prepare("INSERT INTO heizlast_teile VALUES ('d1', 0, 'AAAA')").run();
  await env.DB.prepare("INSERT INTO aufgaben (id, titel) VALUES ('a1','Test')").run();
  const r = await ablaufApi(env, "/sicherung", "GET", null);
  assert.ok(r instanceof Response);
  const s = JSON.parse(await r.text());
  assert.equal(s.art, "auftragsmanager-sicherung");
  assert.ok(!("heizlast_teile" in s.tabellen));
  assert.equal(s.tabellen.aufgaben.length, 1);
  await assert.rejects(ablaufApi(env, "/sicherung", "POST", { sicherung: s }), (e) => fehlerStatus(e) === 400);
  const env2 = await umgebung();
  const e = await ablaufApi(env2, "/sicherung", "POST", { sicherung: s, bestaetigt: true });
  assert.equal(e.eingespielt.aufgaben, 1);
  assert.equal((await env2.DB.prepare("SELECT titel FROM aufgaben WHERE id='a1'").first()).titel, "Test");
  assert.equal((await env2.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='x'").first()).wert, "1");
  await assert.rejects(ablaufApi(env2, "/sicherung", "POST", { sicherung: { art: "fremd" }, bestaetigt: true }), (e2) => fehlerStatus(e2) === 400);
});

// QR-Matrix als Bild rastern und mit jsQR (devDependency) zurücklesen
function lies(q, s = 4) {
  const rand = 4, w = (q.groesse + 2 * rand) * s;
  const px = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let y = 0; y < q.groesse; y++) for (let x = 0; x < q.groesse; x++) if (q.module[y][x]) {
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const i = (((y + rand) * s + dy) * w + (x + rand) * s + dx) * 4; px[i] = px[i + 1] = px[i + 2] = 0; }
  }
  const r = jsQR(px, w, w);
  return r && r.data;
}

test("GiroCode: EPC-Text nach Vorgabe und QR-Code dekodierbar (alle Stufen, kleine und große Versionen)", () => {
  const t = epcText({ name: "Max Muster", iban: "DE02 1203 0000 0000 2020 51", bic: "", betrag: 199, zweck: "RE-2026-001 Erika Beispiel" });
  assert.equal(t, "BCD\n002\n1\nSCT\n\nMax Muster\nDE02120300000000202051\nEUR199.00\n\n\nRE-2026-001 Erika Beispiel");
  assert.equal(lies(qrCode(t, { stufe: "M" })), t);
  for (const stufe of ["L", "M", "Q", "H"]) for (const n of [1, 40, 120, 331]) {
    const text = "Äpfel €-Probe ".repeat(30).slice(0, n);
    const q = qrCode(text, { stufe });
    assert.equal(lies(q), text, `Stufe ${stufe}, ${n} Zeichen, Version ${q.version}`);
  }
});

test("GiroCode erscheint auf der festgeschriebenen Rechnung, nicht auf dem Entwurf", () => {
  const d = { art: "rechnung", marke: "heizlast", absender: { name: "Max Muster", iban: "DE02120300000000202051" }, kunde: { name: "Erika" },
    nummer: "RE-2026-001", datum: "2026-12-01", positionen: [{ text: "Heizlast", menge: 1, preis: 199 }] };
  const gc = { name: "Max Muster", iban: "DE02120300000000202051", betrag: 199, zweck: "RE-2026-001" };
  const text = (u) => Buffer.from(u).toString("latin1");
  const mit = text(belegPdf({ ...d, girocode: gc }));
  const ohne = text(belegPdf({ ...d, girocode: gc, entwurf: true }));
  assert.match(mit, /GiroCode/);
  assert.doesNotMatch(ohne, /GiroCode/);
  assert.ok((mit.match(/ re f/g) || []).length > (ohne.match(/ re f/g) || []).length + 100, "QR-Module als Rechtecke gezeichnet");
});
