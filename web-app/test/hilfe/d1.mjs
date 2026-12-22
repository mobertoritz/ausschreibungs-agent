// D1-Datenbank im Kleinen: SQLite im Speicher (node:sqlite) mit der Schnittstelle von Cloudflare D1
import { DatabaseSync } from "node:sqlite";

export const BUCHUNGEN = `CREATE TABLE buchungen (id TEXT PRIMARY KEY, art TEXT DEFAULT 'einnahme', bereich TEXT DEFAULT 'planung', datum TEXT DEFAULT '',
  bezahlt_am TEXT DEFAULT '', nummer TEXT DEFAULT '', partner TEXT DEFAULT '', beschreibung TEXT DEFAULT '', kategorie TEXT DEFAULT '',
  betrag REAL DEFAULT 0, ust REAL DEFAULT 0, status TEXT DEFAULT 'offen', notiz TEXT DEFAULT '', beleg TEXT DEFAULT '', angelegt TEXT, geaendert TEXT, aufteilung TEXT DEFAULT '')`;
export const EINSTELLUNGEN = `CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)`;

export function d1(schema = []) {
  const db = new DatabaseSync(":memory:");
  const wert = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v);
  const stmt = (sql) => {
    const s = { sql, args: [],
      bind(...a) { s.args = a.map(wert); return s; },
      async first() { return db.prepare(sql).get(...s.args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...s.args) }; },
      async run() { const r = db.prepare(sql).run(...s.args); return { success: true, meta: { changes: Number(r.changes) } }; } };
    return s;
  };
  const env = { DB: { prepare: stmt, async batch(l) { const r = []; for (const x of l) r.push(/^\s*select/i.test(x.sql) ? await x.all() : await x.run()); return r; } }, roh: db };
  for (const sql of schema) db.exec(sql);
  return env;
}
