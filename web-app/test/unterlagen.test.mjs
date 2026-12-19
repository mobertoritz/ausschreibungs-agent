// Fehlende Unterlagen nachfordern (src/unterlagen.js) und Checklisten Lüftungskonzept/Entwässerung (src/anfragen.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { AGENT_SPALTEN } from "../src/agent.js";
import { VORGANG_SCHEMA } from "../src/vorgaenge.js";
import { unterlagenOffen, erinnerungEntwurf, erinnerungMerken, fehltAus, MAX_ERINNERUNGEN } from "../src/unterlagen.js";
import { bimPflichtFiltern, STANDARD_REGELN_BIM, regelnLaden, unterlagenErkennen } from "../src/anfragen.js";

function d1() {
  const db = new DatabaseSync(":memory:");
  const wert = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v);
  const stmt = (sql) => {
    const s = { sql, args: [], bind(...a) { s.args = a.map(wert); return s; },
      async first() { return db.prepare(sql).get(...s.args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...s.args) }; },
      async run() { db.prepare(sql).run(...s.args); return { success: true }; } };
    return s;
  };
  db.exec(`CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)`);
  db.exec(`CREATE TABLE heizlast_projekte (id TEXT PRIMARY KEY, daten TEXT DEFAULT '{}')`);
  db.exec(ANFRAGE_SCHEMA); db.exec(VORGANG_SCHEMA);
  for (const sql of AGENT_SPALTEN.filter((x) => /anfragen/.test(x))) db.exec(sql);
  db.exec(`INSERT INTO einstellungen VALUES ('sig_name','Max Muster'),('sig_tel','0123')`);
  return { DB: { prepare: stmt, async batch(l) { for (const x of l) await x.run(); return []; } }, db };
}
const vor = (t) => new Date(Date.now() - t * 864e5).toISOString();

test("Nachhaken erst nach 4 Tagen ohne Antwort, nie nach Kundenantwort, höchstens zweimal", async () => {
  const env = d1();
  const ins = (id, mail, gesendet, pruefung, extra = {}) => env.db.prepare(`INSERT INTO anfragen (id, von_mail, von_name, betreff, status, gesendet_am, eingang, pruefung, postfach, message_id)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, mail, extra.name || "Erika Muster", extra.betreff || "Lüftungskonzept EFH", extra.status || "Gesendet", gesendet, extra.eingang || vor(10), JSON.stringify(pruefung), extra.postfach || "bim", "<m-" + id + ">");
  ins("a1", "erika@example.org", vor(5), { unterlagen: [{ name: "Lüftung: Grundrisse mit Raumnutzung und Fenstern (PDF oder DWG)", status: "fehlt" }, { name: "Lüftung: Adresse oder Postleitzahl des Gebäudes", status: "vorhanden" }] });
  ins("a2", "frisch@example.org", vor(2), { fehlt: ["Lageplan"] });                         // zu frisch
  ins("a3", "antwort@example.org", vor(6), { fehlt: ["Lageplan"] });                        // Kunde hat geantwortet
  ins("a3b", "antwort@example.org", "", {}, { status: "Neu", eingang: vor(1) });
  ins("a4", "komplett@example.org", vor(6), { unterlagen: [{ name: "Grundrisse", status: "vorhanden" }] }); // nichts fehlt
  let l = await unterlagenOffen(env);
  assert.deepEqual(l.map((x) => x.anfrage_id), ["a1"]);
  assert.deepEqual(l[0].fehlt, ["Grundrisse mit Raumnutzung und Fenstern (PDF oder DWG)"]);
  const m = await erinnerungEntwurf(env, l[0]);
  assert.equal(m.an, "erika@example.org");
  assert.match(m.betreff, /^Re: Lüftungskonzept EFH/);
  assert.match(m.text, /Guten Tag Erika Muster/);
  assert.match(m.text, /- Grundrisse mit Raumnutzung/);
  assert.match(m.text, /Max Muster/);
  assert.match(m.text, /Angebot mit Preis und Termin/);
  // Nach dem Senden: Pause, dann zweite Erinnerung mit anderem Text, dann Schluss
  await erinnerungMerken(env, "a1");
  assert.equal((await unterlagenOffen(env)).length, 0);
  const g = JSON.parse((await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='unterlagen_erinnert'").first()).wert);
  g.a1.zuletzt = vor(6);
  await env.DB.prepare("UPDATE einstellungen SET wert=? WHERE schluessel='unterlagen_erinnert'").bind(JSON.stringify(g)).run();
  l = await unterlagenOffen(env);
  assert.equal(l[0].schon, 1);
  assert.match((await erinnerungEntwurf(env, l[0])).text, /noch einmal/);
  for (let i = 1; i < MAX_ERINNERUNGEN; i++) await erinnerungMerken(env, "a1");
  const g2 = JSON.parse((await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='unterlagen_erinnert'").first()).wert);
  g2.a1.zuletzt = vor(30);
  await env.DB.prepare("UPDATE einstellungen SET wert=? WHERE schluessel='unterlagen_erinnert'").bind(JSON.stringify(g2)).run();
  assert.equal((await unterlagenOffen(env)).length, 0);
  // „Nicht mehr erinnern“
  ins("a5", "still@example.org", vor(5), { fehlt: ["Lageplan"] });
  assert.equal((await unterlagenOffen(env)).length, 1);
  await erinnerungMerken(env, "a5", { aus: true });
  assert.equal((await unterlagenOffen(env)).length, 0);
  // Abgelehntes Projekt zur Anfrage: kein Nachhaken
  ins("a6", "nein@example.org", vor(5), { fehlt: ["Lageplan"] });
  env.db.prepare("INSERT INTO vorgaenge (id, anfrage_id, status) VALUES ('v6','a6','Abgelehnt')").run();
  assert.equal((await unterlagenOffen(env)).length, 0);
});

test("Heizlast-Agent: fehlt kommt aus dem Projekt, nur solange Unterlagen fehlen", () => {
  assert.deepEqual(fehltAus({ projekt_id: "p" }, { agent: { phase: "unterlagen_fehlen", fehlt: ["Baujahr"] } }), ["Baujahr"]);
  assert.deepEqual(fehltAus({ projekt_id: "p" }, { agent: { phase: "bereit", fehlt: ["Baujahr"] } }), []);
});

test("Checkliste Lüftungskonzept: nur Lüftungs-Punkte, keine TGA-Punkte; Entwässerung getrennt", () => {
  const p = bimPflichtFiltern(STANDARD_REGELN_BIM.pflicht, { betreff: "Anfrage Lüftungskonzept", text: "Wir brauchen ein Lüftungskonzept nach DIN 1946-6 für unser Einfamilienhaus (Sanierung, Fenster getauscht)." });
  assert.ok(p.length >= 4 && p.every((x) => /^Lüftung:/.test(x)), p.join(" | "));
  const e = bimPflichtFiltern(STANDARD_REGELN_BIM.pflicht, { betreff: "Entwässerungsgesuch", text: "Wir brauchen einen Entwässerungsantrag." });
  assert.ok(e.every((x) => /^Entwässerung:/.test(x)) && e.length === 4);
  const u = unterlagenErkennen({ text: "Sanierung, Fenster getauscht. PLZ 42929", anhaenge: "[]" }, p, { plz: "42929" });
  assert.equal(u.find((x) => /Neubau oder Sanierung/.test(x.name)).status, "vorhanden");
  assert.equal(u.find((x) => /Postleitzahl/.test(x.name)).status, "vorhanden");
  assert.equal(u.find((x) => /Grundrisse/.test(x.name)).status, "fehlt");
});

test("Gespeicherte eigene Regeln bekommen den neuen Bereich Lüftung dazu", async () => {
  const env = d1();
  const eigen = { pflicht: ["TGA: Pläne", "Entwässerung: Lageplan"], wuensch: ["BIM: Version"] };
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('anfrage_regeln_bim', ?)").bind(JSON.stringify(eigen)).run();
  const r = await regelnLaden(env, "bim");
  assert.ok(r.pflicht.includes("TGA: Pläne"));
  assert.ok(r.pflicht.some((x) => /^Lüftung:/.test(x)));
  assert.ok(!r.pflicht.includes("TGA: Terminrahmen"), "Mos eigene TGA-Liste bleibt, wie sie ist");
  assert.ok(r.wuensch.some((x) => /^Lüftung:/.test(x)));
});
