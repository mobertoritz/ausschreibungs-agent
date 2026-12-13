// Abgleich Google Drive ↔ App: das echte Apps Script (google/projektablage.gs) läuft hier gegen
// nachgebaute Google-Dienste und die echte Schnittstelle src/drive.js (SQLite statt D1). Start: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { DatabaseSync } from "node:sqlite";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { AGENT_SCHEMA, AGENT_SPALTEN, planEingegangen } from "../src/agent.js";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { VORGANG_SCHEMA } from "../src/vorgaenge.js";
import { DRIVE_SCHEMA, scriptAngemeldet, driveScriptApi, driveAppApi, vorschauZuPdfs, ordnerName } from "../src/drive.js";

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

// Apps Script in eigenem Thread (test/hilfe/apps-script-worker.mjs). Dessen Aufrufe an die App
// beantwortet hier die echte Schnittstelle src/drive.js.
async function aufbau() {
  const DB = d1();
  for (const s of [ANFRAGE_SCHEMA, VORGANG_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA]) await DB.prepare(s).run();
  await DB.prepare("CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)").run();
  for (const s of AGENT_SPALTEN) await DB.prepare(s).run().catch(() => {});
  const TOKEN = "abcdef0123456789abcdef";
  await DB.prepare("INSERT INTO einstellungen VALUES ('google_hook_token', ?), ('google_hook_url', 'https://script')").bind(TOKEN).run();
  const env = { DB };
  const sab = new SharedArrayBuffer(8 + 16 * 1024 * 1024);
  const sig = new Int32Array(sab, 0, 2), puffer = new Uint8Array(sab, 8);
  const w = new Worker(new URL("./hilfe/apps-script-worker.mjs", import.meta.url), { workerData: { sab, props: { TOKEN } } });
  let warte = null;
  w.on("message", async (m) => {
    if (m.art === "fertig") { const f = warte; warte = null; return m.fehler ? f.nein(new Error(m.fehler)) : f.ja(m.aus); }
    // Aufruf des Scripts an die App
    const { url, methode, kopf, body } = m.anfrage;
    const u = new URL(url);
    const req = { headers: { get: (k) => kopf[Object.keys(kopf).find((x) => x.toLowerCase() === k)] ?? null } };
    let code = 200, j;
    if (u.origin !== "https://app.example") { code = 404; j = { fehler: "falsche Adresse " + u.origin }; }
    else if (!(await scriptAngemeldet(req, env))) { code = 401; j = { fehler: "Schlüssel falsch" }; }
    else {
      try {
        j = await driveScriptApi(env, u.pathname.replace(/^\/api/, ""), methode, body ? JSON.parse(body) : {}, { neuerPlan: (pid) => planEingegangen(env, pid) });
        if (!j) { code = 404; j = { fehler: "unbekannt" }; }
      } catch (e) { code = 500; j = { fehler: e.message }; }
    }
    const b = new TextEncoder().encode(JSON.stringify({ code, text: JSON.stringify(j) }));
    puffer.set(b); Atomics.store(sig, 1, b.length); Atomics.store(sig, 0, 1); Atomics.notify(sig, 0);
  });
  const sende = (nachricht) => new Promise((ja, nein) => { warte = { ja, nein }; w.postMessage(nachricht); });
  return { DB, env, TOKEN, sende, ende: () => w.terminate() };
}

test("Drive-Abgleich: Ordner, Anhänge ins Drive, eigene Dateien in die App, Seitenbild, keine Doppelten", async (t) => {
  const k = await aufbau();
  t.after(k.ende);
  const { DB, env, sende } = k;
  const jetzt = new Date().toISOString();
  // „Verbindung testen“ aus der App: Script merkt sich die App-Adresse und schaltet den Abgleich ein
  const test0 = await sende({ art: "doPost", daten: { token: k.TOKEN, aktion: "test", app_url: "https://app.example" } });
  assert.equal(test0.ok, true);
  assert.match(test0.abgleich, /eingeschaltet/);
  // Heizlast-Projekt vom Agenten: Grundriss fehlt noch, ein Mail-Anhang (PDF) und eine Word-Datei sind geladen
  const daten = { gebaeude: {}, raeume: [], agent: { phase: "unterlagen_fehlen", fehlt: ["Grundrisse aller Geschosse (PDF oder Foto)"], log: [] } };
  await DB.prepare("INSERT INTO heizlast_projekte (id, name, kunde, angelegt, geaendert, daten, kunde_mail) VALUES ('p1','Max Muster – 42929 Wermelskirchen','Max',?,?,?,'max@example.org')")
    .bind(jetzt, jetzt, JSON.stringify(daten)).run();
  const pdf = Buffer.from("%PDF-1.4 Anhang ".repeat(70000)).toString("base64");
  const teil = 400000;
  const stuecke = Math.ceil(pdf.length / teil);
  await DB.prepare("INSERT INTO heizlast_dateien VALUES ('d1','p1','Ansicht.pdf','application/pdf',?,?,?)").bind(Math.round(pdf.length * 0.75), stuecke, jetzt).run();
  for (let i = 0; i < stuecke; i++) await DB.prepare("INSERT INTO heizlast_teile VALUES ('d1',?,?)").bind(i, pdf.slice(i * teil, (i + 1) * teil)).run();
  const docx = Buffer.from("PK Word-Datei").toString("base64");
  await DB.prepare("INSERT INTO ablage_dateien VALUES ('a1','p1','Energieausweis.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',13,1,?)").bind(jetzt).run();
  await DB.prepare("INSERT INTO heizlast_teile VALUES ('a1',0,?)").bind(docx).run();

  // Lauf 1: Ordner anlegen (Dateien kommen im nächsten Lauf, wenn der Ordner bekannt ist)
  let r = await sende({ art: "abgleich" });
  assert.deepEqual(r.fehler, []);
  assert.equal(r.ordner, 1);
  const o = await DB.prepare("SELECT * FROM drive_ordner WHERE projekt_id='p1'").first();
  let st = await sende({ art: "stand" });
  const ordner = st.eintraege.find((x) => x.id === o.ordner_id);
  assert.match(ordner.pfad, /^Meine Ablage\/BIM und CAD\/01 Planung und Zeichnen\/Projekte\/\d{4}-\d\d-\d\d Heizlast Max Muster – 42929 Wermelskirchen$/);

  // Lauf 2: Anhänge ins Drive, dazu ein Seitenbild zum PDF
  r = await sende({ art: "abgleich" });
  assert.deepEqual(r.fehler, []);
  assert.equal(r.abgelegt, 2);
  assert.equal(r.vorschau, 1);
  st = await sende({ art: "stand" });
  const imOrdner = () => st.eintraege.filter((x) => !x.ordner && x.pfad.startsWith(ordner.pfad + "/"));
  assert.equal(imOrdner().find((f) => f.name === "Ansicht.pdf").base64, pdf, "PDF unverändert im Drive");
  assert.equal(imOrdner().find((f) => f.name === "Energieausweis.docx").base64, docx);

  // Mo legt selbst Dateien in den Ordner (auch in einen Unterordner)
  const eg = Buffer.from("%PDF-1.5 Grundriss EG ".repeat(50000)).toString("base64");
  await sende({ art: "datei", ordner_id: o.ordner_id, name: "Grundriss EG.pdf", typ: "application/pdf", base64: eg });
  await sende({ art: "datei", ordner_id: o.ordner_id, name: "Bestand.dwg", typ: "application/acad", base64: Buffer.alloc(5000).toString("base64") });
  await sende({ art: "datei", ordner_id: o.ordner_id, unterordner: "Fotos", name: "Heizung.jpg", typ: "image/jpeg", base64: Buffer.alloc(40000, 3).toString("base64") });

  r = await sende({ art: "abgleich" });
  assert.deepEqual(r.fehler, []);
  assert.equal(r.uebernommen, 2, "PDF und Foto übernommen");
  assert.equal(r.links, 1, "DWG nur als Link");
  assert.equal(r.vorschau, 1, "Seitenbild zum neuen PDF");
  const neu = await DB.prepare("SELECT * FROM heizlast_dateien WHERE name='Grundriss EG.pdf'").first();
  const inhalt = (await DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").bind(neu.id).all()).results.map((x) => x.daten).join("");
  assert.equal(inhalt, eg, "PDF aus dem Drive unverändert in der App");
  assert.equal(neu.teile, Math.ceil(eg.length / 500000));
  // Agent: Grundriss war das Einzige, was fehlte → bereit
  const p = JSON.parse((await DB.prepare("SELECT daten FROM heizlast_projekte WHERE id='p1'").first()).daten);
  assert.equal(p.agent.phase, "bereit");
  assert.ok(p.agent.log.some(([, x]) => /Aus Google Drive übernommen: Grundriss EG\.pdf/.test(x)));

  // Seitenbilder: je PDF eins, ersetzbar für die kostenlose Bilderkennung, aber kein eigener Plan
  const vs = await vorschauZuPdfs(env, "p1");
  assert.deepEqual(vs.map((v) => v.pdf_name).sort(), ["Ansicht.pdf", "Grundriss EG.pdf"]);
  assert.equal(vs[0].typ, "image/png");
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM heizlast_dateien WHERE projekt_id='p1'").first()).n, 3);

  // Noch ein Lauf: nichts Neues, nichts doppelt
  st = await sende({ art: "stand" });
  const vorher = imOrdner().length;
  assert.equal(vorher, 5, "Ansicht.pdf, Energieausweis.docx, Grundriss EG.pdf, Bestand.dwg, Fotos/Heizung.jpg");
  r = await sende({ art: "abgleich" });
  assert.deepEqual([r.ordner, r.abgelegt, r.uebernommen, r.links, r.vorschau, r.fehler.length], [0, 0, 0, 0, 0, 0]);
  st = await sende({ art: "stand" });
  assert.equal(imOrdner().length, vorher);

  // Ansicht für die App
  const app = await driveAppApi(env, "/drive/projekt/p1", "GET");
  assert.equal(app.eingerichtet, true);
  assert.equal(app.ordner.ordner_id, o.ordner_id);
  assert.equal(app.dateien.filter((d) => d.herkunft === "drive").length, 3);
  assert.equal(app.ablage.length, 1);

  // Zusage im Reiter Projekte: derselbe Ordner bekommt die Projektnummer vorn
  const z = await sende({ art: "doPost", daten: { token: k.TOKEN, aktion: "projekt", projekt_nr: "2026-004", titel: "Heizlast Max Muster", ordner_id: o.ordner_id } });
  assert.equal(z.ordner_id, o.ordner_id);
  st = await sende({ art: "stand" });
  assert.match(st.eintraege.find((x) => x.id === o.ordner_id).name, /^2026-004 Heizlast Max Muster$/);
  // Falscher Schlüssel: Script macht nichts
  assert.equal((await sende({ art: "doPost", daten: { token: "falsch", aktion: "test" } })).ok, false);
});

test("Drive-Schnittstelle nur mit richtigem Schlüssel", async (t) => {
  const k = await aufbau();
  t.after(k.ende);
  const req = (t) => ({ headers: { get: (x) => (x === "x-ablage-token" ? t : null) } });
  assert.equal(await scriptAngemeldet(req(k.TOKEN), k.env), true);
  assert.equal(await scriptAngemeldet(req("falsch"), k.env), false);
  assert.equal(await scriptAngemeldet(req(""), k.env), false);
  await k.DB.prepare("UPDATE einstellungen SET wert='kurz' WHERE schluessel='google_hook_token'").run();
  assert.equal(await scriptAngemeldet(req("kurz"), k.env), false, "zu kurzer Schlüssel gilt nicht");
});

test("Ordnername", () => {
  assert.equal(ordnerName({ name: 'Müller: "EFH" / Köln', angelegt: "2026-12-11T10:00:00Z" }), "2026-12-11 Heizlast Müller EFH Köln");
  assert.equal(ordnerName({ name: "Müller" }, "2026-004"), "2026-004 Heizlast Müller");
});
