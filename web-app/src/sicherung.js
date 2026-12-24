// =====================================================================
//  Datensicherung: alle Tabellen als eine JSON-Datei (ohne die großen Datei-Stücke der Pläne).
//  Einspielen nur mit ausdrücklicher Bestätigung; vorhandene Einträge mit gleicher ID werden
//  überschrieben, nichts wird gelöscht.
// =====================================================================
import { NutzerFehler } from "./fehler.js";

// Nicht in der Sicherung: Datei-Stücke (groß, liegen zusätzlich im Google-Drive-Ordner), Anmeldeversuche Claude-Verbindungen
// und KI-Zugänge der Büros (ein alter Stand würde gesperrte Zugänge wieder öffnen)
export const OHNE = ["heizlast_teile", "anmeldeversuche", "claude_codes", "claude_zugaenge", "cad_zugaenge", "cad_verbrauch"];
// Werden beim Einspielen übersprungen, weil die zugehörigen Datei-Stücke nicht in der Sicherung sind
export const NICHT_EINSPIELEN = ["heizlast_dateien", "ablage_dateien"];
export const SICHERUNG_VERSION = 1;

async function tabellen(env) {
  const r = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name").all();
  return r.results.map((x) => x.name).filter((n) => /^[a-z0-9_]+$/i.test(n));
}

export async function sicherungErstellen(env) {
  const daten = {};
  const anzahl = {};
  for (const t of await tabellen(env)) {
    if (OHNE.includes(t)) continue;
    const rows = (await env.DB.prepare(`SELECT * FROM "${t}"`).all()).results;
    daten[t] = rows;
    anzahl[t] = rows.length;
  }
  return {
    art: "auftragsmanager-sicherung", version: SICHERUNG_VERSION, erstellt: new Date().toISOString(), anzahl,
    hinweis: "Enthält alle Daten der App außer den Plan-Dateien selbst (Grundrisse und Anhänge bitte im Google-Drive-Ordner bzw. beim Kunden aufbewahren). "
      + "Die Datei enthält auch Zugangsschlüssel aus den Einstellungen: sicher aufbewahren und nicht weitergeben.",
    tabellen: daten,
  };
}

export async function sicherungEinspielen(env, body) {
  if (!body || body.bestaetigt !== true) throw new NutzerFehler("Bitte das Einspielen ausdrücklich bestätigen.");
  const s = body.sicherung;
  if (!s || s.art !== "auftragsmanager-sicherung" || typeof s.tabellen !== "object") throw new NutzerFehler("Das ist keine Sicherungsdatei des Auftragsmanagers.");
  if (Number(s.version) > SICHERUNG_VERSION) throw new NutzerFehler("Die Sicherung stammt aus einer neueren Fassung der App.");
  const vorhanden = new Set(await tabellen(env));
  const ergebnis = {}, uebersprungen = [];
  for (const [t, rows] of Object.entries(s.tabellen)) {
    if (!vorhanden.has(t) || OHNE.includes(t) || NICHT_EINSPIELEN.includes(t) || !Array.isArray(rows)) { uebersprungen.push(t); continue; }
    const spalten = (await env.DB.prepare(`PRAGMA table_info("${t}")`).all()).results.map((c) => c.name);
    const stmts = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const k = Object.keys(row).filter((x) => spalten.includes(x));
      if (!k.length) continue;
      stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO "${t}" (${k.map((x) => `"${x}"`).join(", ")}) VALUES (${k.map(() => "?").join(", ")})`)
        .bind(...k.map((x) => (row[x] === undefined ? null : row[x] !== null && typeof row[x] === "object" ? JSON.stringify(row[x]) : row[x]))));
    }
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
    ergebnis[t] = stmts.length;
  }
  return { ok: true, eingespielt: ergebnis, uebersprungen };
}
