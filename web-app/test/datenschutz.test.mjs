// Datenschutz (src/datenschutz.js): Suche, Auskunft, Löschen/Sperren, Speicherfrist, Protokoll; GoBD-Vorlage (src/gobd.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { d1, BUCHUNGEN, EINSTELLUNGEN } from "./hilfe/d1.mjs";
import { DSGVO_SPALTEN, datenschutzApi, fristAbgelaufen } from "../src/datenschutz.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { VERKNUEPFUNG_SPALTEN } from "../src/verknuepfung.js";
import { VORGANG_SCHEMA } from "../src/vorgaenge.js";
import { gobdDaten, gobdHtml } from "../src/gobd.js";
import { BELEG_SCHEMA } from "../src/belege.js";
import { E_RECHNUNG_SCHEMA } from "../src/e-rechnung.js";

const SCHEMA = [EINSTELLUNGEN, BUCHUNGEN, VORGANG_SCHEMA, BELEG_SCHEMA, E_RECHNUNG_SCHEMA,
  `CREATE TABLE anfragen (id TEXT PRIMARY KEY, von_mail TEXT DEFAULT '', von_name TEXT DEFAULT '', betreff TEXT DEFAULT '', text TEXT DEFAULT '',
    eingang TEXT DEFAULT '', angelegt TEXT, notiz TEXT DEFAULT '')`,
  `CREATE TABLE agent_anhaenge (id TEXT PRIMARY KEY, anfrage_id TEXT DEFAULT '', projekt_id TEXT DEFAULT '')`,
  // echter Aufbau wie in der App, damit fehlende Spalten hier auffallen
  ...HEIZLAST_SCHEMA, ...VERKNUEPFUNG_SPALTEN, ...DSGVO_SPALTEN,
  `CREATE TABLE drive_ordner (projekt_id TEXT PRIMARY KEY, url TEXT DEFAULT '')`,
  `CREATE TABLE kunden_links (schluessel TEXT PRIMARY KEY, art TEXT, ziel_id TEXT)`,
  `CREATE TABLE bueros (id TEXT PRIMARY KEY, name TEXT, ansprechpartner TEXT DEFAULT '', mail TEXT DEFAULT '', notiz TEXT DEFAULT '', angelegt TEXT)`];

async function aufbau() {
  const env = d1(SCHEMA);
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a).run();
  await q("INSERT INTO anfragen (id, von_mail, von_name, betreff, eingang) VALUES ('a1','anna@beispiel.de','Anna Muster','Heizlast EFH','2026-11-01T10:00:00Z')");
  await q("INSERT INTO anfragen (id, von_mail, von_name, betreff, eingang) VALUES ('a2','anna@beispiel.de','Anna Muster','Alte Anfrage','2022-01-01T10:00:00Z')");
  await q("INSERT INTO anfragen (id, von_mail, von_name, betreff, eingang) VALUES ('a3','bert@beispiel.de','Bert','Mit Auftrag','2021-05-01T10:00:00Z')");
  await q("INSERT INTO agent_anhaenge (id, anfrage_id) VALUES ('x1','a1')");
  await q("INSERT INTO heizlast_projekte (id, name, kunde, anfrage_id) VALUES ('h1','EFH Muster','Anna Muster','a1')");
  await q("INSERT INTO heizlast_dateien (id, projekt_id, name) VALUES ('d1','h1','grundriss.pdf')");
  await q("INSERT INTO heizlast_teile (datei_id, nr, daten) VALUES ('d1',0,'xx')");
  await q("INSERT INTO drive_ordner (projekt_id, url) VALUES ('h1','https://drive.example/ordner')");
  await q("INSERT INTO kunden_links (schluessel, art, ziel_id) VALUES ('k1','heizlast','h1')");
  await q(`INSERT INTO vorgaenge (id, titel, kunde, projekt_nr, anfrage_id, rechnung, angelegt) VALUES ('v1','Heizlast Muster', ?, '2026-001', '', ?, '2026-11-02')`,
    JSON.stringify({ name: "Anna Muster", mail: "anna@beispiel.de" }), JSON.stringify({ nummer: "RE-2026-001", festgeschrieben: "2026-11-10" }));
  await q(`INSERT INTO vorgaenge (id, titel, kunde, projekt_nr, anfrage_id, rechnung, angelegt) VALUES ('v2','Auftrag Bert', ?, '2021-001', 'a3', '{}', '2021-05-02')`, JSON.stringify({ name: "Bert" }));
  await q("INSERT INTO buchungen (id, art, nummer, partner, betrag) VALUES ('b1','einnahme','RE-2026-001','Anna Muster',199)");
  await q("INSERT INTO bueros (id, name, ansprechpartner, mail) VALUES ('o1','Büro X','Anna Muster','anna@beispiel.de')");
  const api = (p, m, body) => datenschutzApi(env, p.split("?")[0], m, body, new URL("https://x" + p));
  return { env, api };
}

test("Suche findet alle Stellen, Rechnungen nur sperren", async () => {
  const { api } = await aufbau();
  await assert.rejects(api("/dsgvo/suche?q=an", "GET"), /3 Zeichen/);
  const s = await api("/dsgvo/suche?q=Anna%20Muster", "GET");
  const art = (t) => s.treffer.filter((x) => x.tabelle === t);
  assert.equal(art("anfragen").length, 2);
  assert.equal(art("heizlast_projekte").length, 1);
  assert.equal(art("vorgaenge")[0].aktion, "sperren");
  assert.equal(art("buchungen")[0].aktion, "sperren");
  assert.equal(art("bueros")[0].aktion, "loeschen");
  assert.equal((await api("/dsgvo/suche?q=niemand@x.de", "GET")).treffer.length, 0);
});

test("Auskunft als Datei mit allen Einträgen und Hinweisen", async () => {
  const { api } = await aufbau();
  const r = await api("/dsgvo/auskunft?q=anna@beispiel.de", "GET");
  assert.match(r.headers.get("content-disposition"), /Auskunft_DSGVO/);
  const j = JSON.parse(await r.text());
  assert.equal(j.daten.Anfrage.length, 2);
  assert.equal(j.daten.Projekt[0].kunde.mail, "anna@beispiel.de");
  assert.ok(j.hinweise.some((h) => /Speicherdauer/.test(h)));
});

test("Löschen: Anfrage, Heizlast mit Dateien und Links weg, Rechnung gesperrt, Protokoll ohne Namen", async () => {
  const { env, api } = await aufbau();
  const s = await api("/dsgvo/suche?q=Anna%20Muster", "GET");
  const auswahl = s.treffer.map((x) => ({ tabelle: x.tabelle, id: x.id }));
  await assert.rejects(api("/dsgvo/loeschen", "POST", { auswahl }), /bestätigen/);
  await assert.rejects(api("/dsgvo/loeschen", "POST", { auswahl: [], bestaetigt: true }), /auswählen/);
  const r = await api("/dsgvo/loeschen", "POST", { auswahl: [...auswahl, { tabelle: "einstellungen", id: "x" }], bestaetigt: true });
  assert.equal(r.geloescht, 4); assert.equal(r.gesperrt, 2);
  assert.ok(r.hinweise.some((h) => /drive\.example/.test(h)));
  const n = async (sql) => Object.values(await env.DB.prepare(sql).first())[0];
  assert.equal(await n("SELECT COUNT(*) FROM anfragen WHERE von_mail='anna@beispiel.de'"), 0);
  assert.equal(await n("SELECT COUNT(*) FROM agent_anhaenge"), 0);
  assert.equal(await n("SELECT COUNT(*) FROM heizlast_teile"), 0);
  assert.equal(await n("SELECT COUNT(*) FROM kunden_links"), 0);
  assert.equal(await n("SELECT COUNT(*) FROM bueros"), 0);
  assert.match(await n("SELECT notiz FROM buchungen WHERE id='b1'"), /DSGVO gesperrt/);
  const v = await env.DB.prepare("SELECT kunde, notiz FROM vorgaenge WHERE id='v1'").first();
  assert.ok(JSON.parse(v.kunde).gesperrt); assert.match(v.notiz, /DSGVO gesperrt/);
  const p = await api("/dsgvo/protokoll", "GET");
  assert.equal(p.protokoll[0].geloescht, 4);
  assert.doesNotMatch(JSON.stringify(p), /Anna|anna@/);
  // Zweimal sperren hängt den Vermerk nicht doppelt an
  await api("/dsgvo/loeschen", "POST", { auswahl: [{ tabelle: "buchungen", id: "b1" }], bestaetigt: true });
  assert.equal((await n("SELECT notiz FROM buchungen WHERE id='b1'")).match(/DSGVO gesperrt/g).length, 1);
});

test("Heizlast-Projekt mit Rechnung: wird gesperrt statt gelöscht, Dateien bleiben, Vermerk nur einmal", async () => {
  const { env, api } = await aufbau();
  await env.DB.prepare("UPDATE heizlast_projekte SET vorgang_id='v1' WHERE id='h1'").run();
  const heizlast = async () => (await api("/dsgvo/suche?q=Anna%20Muster", "GET")).treffer.find((x) => x.tabelle === "heizlast_projekte");
  const vorher = await heizlast();
  assert.equal(vorher.aktion, "sperren"); assert.equal(vorher.gesperrt, false);
  for (let i = 0; i < 2; i++) {
    const r = await api("/dsgvo/loeschen", "POST", { auswahl: [{ tabelle: "heizlast_projekte", id: "h1" }], bestaetigt: true });
    assert.equal(r.gesperrt, 1); assert.equal(r.geloescht, 0);
  }
  assert.equal((await heizlast()).gesperrt, true);
  const h = await env.DB.prepare("SELECT kunde, notiz FROM heizlast_projekte WHERE id='h1'").first();
  assert.equal(h.kunde, "Anna Muster");
  assert.equal(h.notiz.match(/DSGVO gesperrt/g).length, 1);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM heizlast_dateien").first()).n, 1);
  assert.equal((await api("/dsgvo/protokoll", "GET")).protokoll[0].gesperrt, 1);
});

// Aufbau der Rechnung je Fall wie in src/vorgaenge.js (abschlagSchreiben, stornoSchreiben, abschlagStornieren)
const abschlag = { abschlag: 1, nummer: "RE-2026-001", festgeschrieben: "2026-11-10" };
const storno = { nummer: "RE-2026-002", storno_von: "RE-2026-001", festgeschrieben: "2026-11-12" };
const FAELLE = {
  "nur Abschlagsrechnung": [{ abschlaege: [abschlag] }, "sperren"],
  "Abschlagsrechnung storniert": [{ abschlaege: [{ ...abschlag, storno }] }, "sperren"],
  "Rechnung storniert, neuer Entwurf": [{ positionen: [{ text: "x", preis: 1 }], frueher: [{ nummer: "RE-2026-001", festgeschrieben: "2026-11-10", storno }] }, "sperren"],
  "Schlussrechnung nach Abschlag": [{ nummer: "RE-2026-003", festgeschrieben: "2026-11-20", abschlaege: [abschlag] }, "sperren"],
  "Schlussrechnung storniert, Abschlag bleibt": [{ abschlaege: [abschlag], frueher: [{ nummer: "RE-2026-003", festgeschrieben: "2026-11-20", storno }] }, "sperren"],
  "nur Entwurf ohne Nummer": [{ positionen: [{ text: "x", preis: 1 }], frueher: [], abschlaege: [] }, "loeschen"],
};
// Wie der Auftrag mit Anfrage und Heizlast-Projekt verbunden sein kann: [vorgaenge.anfrage_id, heizlast_projekte.vorgang_id]
const WEGE = { "direkt und über die Anfrage": ["a1", "v1"], "nur über dieselbe Anfrage": ["a1", ""], "nur über das Heizlast-Projekt": ["", "v1"] };
for (const [fall, [rechnung, aktion]] of Object.entries(FAELLE)) {
  test(`Aufbewahrung: ${fall} → ${aktion}`, async () => {
    for (const [weg, [anfrage, vorgang]] of Object.entries(WEGE)) {
      const { env, api } = await aufbau();
      await env.DB.prepare("UPDATE vorgaenge SET rechnung=?, anfrage_id=? WHERE id='v1'").bind(JSON.stringify(rechnung), anfrage).run();
      await env.DB.prepare("UPDATE heizlast_projekte SET vorgang_id=? WHERE id='h1'").bind(vorgang).run();
      // zweiter Auftrag ohne Rechnung zur selben Anfrage darf die Prüfung nicht verdecken
      await env.DB.prepare("INSERT INTO vorgaenge (id, titel, kunde, anfrage_id, rechnung) VALUES ('v0','Zweites Angebot','{}','a1','{}')").run();
      const drei = [["anfragen", "a1"], ["heizlast_projekte", "h1"], ["vorgaenge", "v1"]];
      const { treffer } = await api("/dsgvo/suche?q=Anna%20Muster", "GET");
      for (const [t, id] of drei) assert.equal(treffer.find((x) => x.tabelle === t && x.id === id).aktion, aktion, `${weg}: ${t}`);
      // Alle drei zusammen löschen wollen, wie nach „alle ausgewählt“
      const r = await api("/dsgvo/loeschen", "POST", { auswahl: drei.map(([tabelle, id]) => ({ tabelle, id })), bestaetigt: true });
      assert.equal(aktion === "sperren" ? r.gesperrt : r.geloescht, 3, weg);
      for (const [t, id] of drei) {
        const da = !!(await env.DB.prepare(`SELECT 1 FROM ${t} WHERE id=?`).bind(id).first());
        assert.equal(da, aktion === "sperren", `${weg}: ${t}`);
      }
    }
  });
}

test("Datenbank-Fehler beim Prüfen: es wird nichts gelöscht", async () => {
  const { env, api } = await aufbau();
  await env.DB.prepare("ALTER TABLE vorgaenge RENAME COLUMN rechnung TO rechnung_kaputt").run();
  await assert.rejects(api("/dsgvo/loeschen", "POST", { auswahl: [{ tabelle: "heizlast_projekte", id: "h1" }], bestaetigt: true }));
  assert.ok(await env.DB.prepare("SELECT 1 FROM heizlast_projekte WHERE id='h1'").first());
});

test("Speicherfrist: nur alte Anfragen ohne Auftrag", async () => {
  const { env, api } = await aufbau();
  const l = await fristAbgelaufen(env, new Date("2026-12-19T00:00:00Z"));
  assert.deepEqual(l.map((a) => a.id), ["a2"]);
  const f = await api("/dsgvo/fristen", "GET");
  assert.equal(f.frist_jahre, 3);
});

test("GoBD-Vorlage: Firmendaten, Nummernkreis, Lücken markiert", async () => {
  const { env } = await aufbau();
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('firma', ?), ('nr_rechnung_2026', '7')").bind(JSON.stringify({ name: "Max Muster", steuernummer: "123/456/78901" })).run();
  await env.DB.prepare("UPDATE buchungen SET datum='2026-11-10'").run();
  const d = await gobdDaten(env);
  const h = gobdHtml(d, new Date("2026-12-19T10:00:00Z"));
  assert.match(h, /Verfahrensdokumentation nach GoBD/);
  assert.match(h, /123\/456\/78901/);
  assert.match(h, /RE-2026-007/);
  assert.match(h, /\[bitte ergänzen\]/);
  assert.match(h, /<td>2026<\/td>\s*<td>1<\/td>/);
});
