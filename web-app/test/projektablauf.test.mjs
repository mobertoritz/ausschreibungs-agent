// Ein Projekt von Angebot bis bezahlt: Fassungen, Rechnung, Teilzahlung, Storno, Absage (src/vorgaenge.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { d1, EINSTELLUNGEN, BUCHUNGEN } from "./hilfe/d1.mjs";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { KUNDENLINK_SCHEMA, kundenApi, linkFuer } from "../src/kundenlink.js";
import { VERKNUEPFUNG_SPALTEN } from "../src/verknuepfung.js";
import { VORGANG_SCHEMA, vorgaengeApi, lieferfrist, paketeAuffrischen, STANDARD_PAKETE } from "../src/vorgaenge.js";
import { summe, posSumme } from "../src/beleg-pdf.js";
import { kennzahlen } from "../src/kennzahlen.js";
import { nachfassenListe } from "../src/nachfassen.js";
import { xrechnungXml } from "../src/e-rechnung.js";

const AUFGABEN = `CREATE TABLE aufgaben (id TEXT PRIMARY KEY, titel TEXT DEFAULT '', notiz TEXT DEFAULT '', projekt TEXT DEFAULT '', faellig TEXT DEFAULT '',
  prioritaet INTEGER DEFAULT 4, wiederholung TEXT DEFAULT '', erledigt INTEGER DEFAULT 0, erledigt_am TEXT DEFAULT '', bezug TEXT DEFAULT '', reihenfolge REAL DEFAULT 0, angelegt TEXT, geaendert TEXT)`;
const TREFFER = ["CREATE TABLE treffer (id TEXT PRIMARY KEY, daten TEXT NOT NULL, gefunden TEXT, eigen INTEGER DEFAULT 0)",
  `CREATE TABLE bearbeitung (id TEXT PRIMARY KEY, status TEXT DEFAULT 'Neu', notiz TEXT DEFAULT '', grund TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', gelesen INTEGER DEFAULT 0, auftragswert TEXT DEFAULT '', verlauf TEXT DEFAULT '[]', geaendert TEXT)`];
const ZEITEN = `CREATE TABLE zeiten (id TEXT PRIMARY KEY, projekt TEXT DEFAULT '', taetigkeit TEXT DEFAULT '', beginn TEXT, ende TEXT DEFAULT '', pause INTEGER DEFAULT 0,
  notiz TEXT DEFAULT '', bereich TEXT DEFAULT 'planung', stundensatz REAL DEFAULT 0, abgerechnet TEXT DEFAULT '', angelegt TEXT, geaendert TEXT)`;

// Mailserver-Ersatz: nimmt alles an, außer an Adressen mit „kaputt“
function post() {
  const mails = [], enc = new TextEncoder(), dec = new TextDecoder("latin1");
  const verbinde = ({ port }) => {
    let c, daten = false, buf = "", an = "";
    const raus = (t) => c.enqueue(enc.encode(t + "\r\n"));
    return { close() {}, readable: new ReadableStream({ start(x) { c = x; raus(port === 993 ? "* BYE" : "220 da"); } }),
      writable: new WritableStream({ write(ch) {
        buf += dec.decode(ch);
        if (daten) { if (buf.endsWith("\r\n.\r\n")) { mails.push({ an, roh: buf }); daten = false; buf = ""; raus("250 ok"); } return; }
        for (let i; (i = buf.indexOf("\r\n")) >= 0;) {
          const z = buf.slice(0, i); buf = buf.slice(i + 2);
          if (/^AUTH/.test(z)) raus("235 ok");
          else if (/^RCPT/.test(z)) { an = z.slice(9, -1); raus(/kaputt/.test(an) ? "550 nein" : "250 ok"); }
          else if (/^DATA/.test(z)) { daten = true; raus("354 los"); }
          else if (!/^QUIT/.test(z)) raus("250 ok");
        }
      } }) };
  };
  return { mails, verbinde };
}

async function aufbau() {
  const env = d1([EINSTELLUNGEN, BUCHUNGEN, AUFGABEN, ZEITEN, ...TREFFER, ANFRAGE_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...AGENT_SPALTEN, KUNDENLINK_SCHEMA, ...VERKNUEPFUNG_SPALTEN, VORGANG_SCHEMA]);
  Object.assign(env, { POST_BENUTZER: "a@example.org", POST_PASSWORT: "x", BIM_POST_BENUTZER: "b@example.org", BIM_POST_PASSWORT: "x" });
  const { mails, verbinde } = post();
  const api = (p, m = "GET", body) => vorgaengeApi(env, verbinde, p.split("?")[0], m, body, new URL("https://x" + p));
  await api("/vorgaenge/einstellungen", "PUT", { absender: { name: "Max Muster", strasse: "Musterweg 1", ort: "12345 Musterstadt", tel: "0123 456", mail: "max@example.org", steuernummer: "000/000/00000", iban: "DE02120300000000202051" } });
  const { vorgang } = await api("/vorgaenge", "POST", { marke: "bim", titel: "Probe", kunde: { name: "Erika Beispiel", mail: "erika@example.org", strasse: "Weg 1", ort: "12345 Ort" } });
  const u = "/vorgang/" + encodeURIComponent(vorgang.id);
  const tu = async (was, body = {}) => (await api(u + was, was ? "POST" : "PUT", body)).vorgang;
  const pdf = async (q) => Buffer.from(await (await api(`${u}/pdf?${q}`)).arrayBuffer()).toString("latin1");
  return { env, mails, api, id: vorgang.id, u, tu, pdf, pos: (preis, menge = 1) => [{ text: "Leistung", menge, einheit: "psch.", preis }] };
}
const bis = async (a, preis = 300) => { await a.tu("", { angebot: { positionen: a.pos(preis) } }); await a.tu("/senden", { art: "angebot", an: "erika@example.org" }); };
const abgerechnet = async (a, preis = 300) => { await bis(a, preis); await a.tu("/zusage"); return a.tu("/festschreiben", { rechnung: { positionen: a.pos(preis) } }); };

test("Geändertes Angebot: Kunde sieht nur die gesendete Fassung, die neue bekommt V2", async () => {
  const a = await aufbau(); await bis(a);
  let v = await a.tu("", { angebot: { positionen: a.pos(999) } });
  assert.equal(v.angebot_geaendert, true);
  assert.match(v.angebot.nummer, /-V2$/);
  const key = (await linkFuer(a.env, "vorgang", a.id)).schluessel;
  assert.equal((await kundenApi(a.env, "/kunde/" + key, "GET")).angebot.summe, 300);
  v = await a.tu("", { angebot_zurueck: true });
  assert.equal(v.angebot_geaendert, false);
  assert.equal(summe(v.angebot.positionen), 300);
  await a.tu("", { angebot: { positionen: a.pos(350) } });
  v = await a.tu("/senden", { art: "angebot", an: "erika@example.org" });
  assert.equal(v.angebot.fruehere.length, 1);
  assert.equal((await kundenApi(a.env, "/kunde/" + key, "GET")).angebot.summe, 350);
});

test("Zusage nach nicht gesendeter Änderung: es gilt, was der Kunde hat, außer Mo wählt die neue", async () => {
  for (const [fassung, betrag] of [["", 300], ["aktuell", 400]]) {
    const a = await aufbau(); await bis(a); await a.tu("", { angebot: { positionen: a.pos(400) } });
    assert.equal(summe((await a.tu("/zusage", { fassung })).angebot.positionen), betrag);
  }
});

test("Fehler beim Senden: nichts gilt als gesendet; 0-€-Angebot geht nicht raus", async () => {
  const a = await aufbau();
  await assert.rejects(a.tu("/senden", { art: "angebot", an: "kaputt@example.org" }), /550/);
  let v = (await a.api("/vorgaenge")).vorgaenge[0];
  assert.equal(v.status, "Angebot in Arbeit"); assert.ok(!v.angebot.gesendet_am);
  await a.tu("", { angebot: { positionen: a.pos(0) } });
  await assert.rejects(a.tu("/senden", { art: "angebot", an: "erika@example.org" }));
  assert.equal(a.mails.length, 0);
});

test("Kunde öffnet den Link: Zeit wird gemerkt, Mos eigener Blick zählt nicht", async () => {
  const a = await aufbau(); await bis(a);
  const key = (await linkFuer(a.env, "vorgang", a.id)).schluessel, stand = async () => (await a.api("/vorgaenge")).vorgaenge[0].angebot_geoeffnet;
  await kundenApi(a.env, "/kunde/" + key, "GET", null, true);
  assert.equal(await stand(), "");
  await new Promise((r) => setTimeout(r, 5));
  await kundenApi(a.env, "/kunde/" + key, "GET");
  assert.match(await stand(), /^\d{4}-/);
});

test("Doppelklick auf Festschreiben: nur eine Rechnungsnummer, eine Buchung", async () => {
  const a = await aufbau(); await bis(a); await a.tu("/zusage");
  const r = await Promise.allSettled([1, 2].map(() => a.tu("/festschreiben", { rechnung: { positionen: a.pos(300) } })));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(a.env.roh.prepare("SELECT COUNT(*) n FROM buchungen").get().n, 1);
});

test("Teilzahlung, Rest, zurücknehmen", async () => {
  const a = await aufbau(); let v = await abgerechnet(a);
  await assert.rejects(a.tu("/zahlung", { betrag: 301, datum: "2026-12-20" }));
  v = await a.tu("/zahlung", { betrag: 100.1, datum: "2026-12-20" });
  assert.equal(v.offen, 199.9); assert.equal(v.status, "Rechnung gestellt");
  v = await a.tu("/zahlung", { betrag: 199.9, datum: "2026-12-21" });
  assert.equal(v.status, "Bezahlt"); assert.equal(v.offen, 0); assert.equal(v.bezahlt_am, "2026-12-21");
  assert.equal(a.env.roh.prepare("SELECT ROUND(SUM(betrag),2) s FROM buchungen WHERE status='bezahlt'").get().s, 300);
  v = await a.tu("", { notiz: "x" });
  assert.equal(v.status, "Bezahlt", "eine Notiz ändert den Stand nicht");
  v = await a.tu("/zahlung-zurueck");
  assert.equal(v.offen, 199.9); assert.equal(v.status, "Rechnung gestellt");
});

test("Storno: alte Rechnung bleibt wie sie war, zählt nicht mehr als Umsatz oder offen", async () => {
  const a = await aufbau(); const nr = (await abgerechnet(a)).rechnung.nummer;
  let v = await a.tu("/storno", { grund: "falsche Anschrift" });
  await a.tu("", { kunde: { strasse: "Neue Allee 9" } });
  const alt = await a.pdf("nr=" + nr);
  assert.ok(alt.includes("Weg 1") && !alt.includes("Neue Allee"));
  assert.ok((await a.pdf("nr=" + v.rechnung.frueher[0].storno.nummer)).includes("Stornorechnung"));
  const k = await kennzahlen(a.env);
  assert.equal(k.ku.umsatz_jahr, 0); assert.equal(k.offen_forderungen, 0);
  assert.equal((await nachfassenListe(a.env)).ohne_vorgang.length, 0);
  v = await a.tu("/festschreiben", { rechnung: { positionen: a.pos(300) } });
  assert.equal(new Set([nr, v.rechnung.nummer, v.rechnung.frueher[0].storno.nummer]).size, 3);
  assert.ok((await a.pdf("art=rechnung")).includes("Neue Allee 9"));
  const m = await a.api(`${a.u}/mail?art=rechnung&nr=${v.rechnung.frueher[0].storno.nummer}`);
  assert.match(m.betreff, /^Stornorechnung/); assert.match(m.datei, /^Stornorechnung_/);
});

test("Absage und Auftragsabbruch lassen sich zurücknehmen; Rechnung sperrt den Abbruch", async () => {
  const a = await aufbau(); await bis(a);
  assert.equal((await a.tu("/absage", { grund: "zu teuer" })).status, "Abgelehnt");
  assert.equal((await a.tu("/wieder-oeffnen")).status, "Angebot gesendet");
  const nr = (await a.tu("/zusage")).projekt_nr;
  assert.equal((await a.tu("/absage")).status, "Abgelehnt");
  assert.equal(a.env.roh.prepare("SELECT erledigt FROM aufgaben").get().erledigt, 1);
  const v = await a.tu("/wieder-oeffnen");
  assert.equal(v.status, "Beauftragt"); assert.equal(v.projekt_nr, nr);
  await a.tu("/festschreiben", { rechnung: { positionen: a.pos(300) } });
  await assert.rejects(a.tu("/absage"));
  assert.equal((await a.tu("/zusage", { drive: true })).status, "Rechnung gestellt");
});

test("Drive erst nach dem Speichern; Fehler wird gemerkt und lässt sich nachholen", async (t) => {
  const a = await aufbau(); await a.api("/vorgaenge/einstellungen", "PUT", { google_url: "https://script.example/x", google_token: "t" }); await bis(a);
  const echt = globalThis.fetch; t.after(() => { globalThis.fetch = echt; });
  let geht = false; const aktionen = [];
  globalThis.fetch = async (u, o) => {
    const d = JSON.parse(o.body); aktionen.push(d.aktion);
    assert.equal(a.env.roh.prepare("SELECT status FROM vorgaenge").get().status, "Beauftragt", "schon gespeichert");
    return new Response(JSON.stringify(geht ? { ok: true, url: "https://drive.example/1", ordner_id: "1", ordner: { id: "1", url: "https://drive.example/1" } } : { ok: false, fehler: "kaputt" }));
  };
  let v = await a.tu("/zusage", { drive: true });
  assert.equal(v.status, "Beauftragt"); assert.ok(v.drive.fehler);
  geht = true; v = await a.tu("/ablegen");
  assert.ok(!v.drive.fehler); assert.ok(aktionen.length > 1);
});

test("Runden je Zeile kaufmännisch, auch im Minus", () => {
  assert.equal(posSumme({ menge: 1.5, preis: 249.99 }), 374.99);
  assert.equal(posSumme({ menge: 1, preis: 1.005 }), 1.01);
  assert.equal(posSumme({ menge: 1, preis: -1.005 }), -1.01);
  assert.equal(summe([{ menge: 3, preis: 0.335 }, { menge: 3, preis: 0.335 }]), 2.02);
});

test("Schlussrechnung mit Abschlag: Abzug steht als negative Menge in der E-Rechnung", async () => {
  const a = await aufbau(); await bis(a, 450); await a.tu("/zusage");
  await a.tu("/abschlag", { positionen: a.pos(135) });
  const v = await a.tu("/festschreiben", { rechnung: { positionen: a.pos(450) } });
  assert.equal(summe(v.rechnung.positionen), 315);
  const r = await a.api(a.u + "/xrechnung"), xml = r.text ? await r.text() : String(r.xml || r);
  assert.match(xml, /<ram:BilledQuantity[^>]*>-1/);
  assert.doesNotMatch(xml, /<ram:ChargeAmount>-/);
  assert.match(xml, /DuePayableAmount>315\.00/);
});

test("Lieferfrist fällt nie auf Wochenende oder Feiertag", () => {
  assert.equal(lieferfrist("heizlast", "2026-12-22"), "2026-12-28"); // 25.12. (Fr) → Mo
  assert.equal(lieferfrist("heizlast", "2027-03-23"), "2027-03-30"); // Karfreitag bis Ostermontag → Di
  assert.equal(lieferfrist("bim", "2027-01-05"), "2027-01-12");
});

test("Widerruf und AGB: erst nach Freigabe im Angebots-PDF, Zusatzleistungen immer", async () => {
  const a = await aufbau();
  await a.tu("", { angebot: { positionen: a.pos(300), zusatz: [{ text: "Extra", menge: 1, preis: 50 }] } });
  let p = await a.pdf("art=angebot");
  assert.ok(p.includes("Auf Wunsch zus") && !p.includes("Widerrufsbelehrung"));
  await a.api("/vorgaenge/einstellungen", "PUT", { recht: { frei: true } });
  p = await a.pdf("art=angebot");
  assert.ok(p.includes("Widerrufsbelehrung") && !p.includes("{name}"));
});

test("Mehrfamilienhaus ab 349 €, auch wenn das Paket noch mit 0 € gespeichert ist; eigener Preis bleibt", () => {
  const text = STANDARD_PAKETE.heizlast[1].text, preis = (p) => paketeAuffrischen({ heizlast: [{ text, preis: p }], bim: [] }).heizlast[0].preis;
  assert.equal(STANDARD_PAKETE.heizlast[1].preis, 349);
  assert.equal(preis(0), 349); assert.equal(preis(420), 420);
});
