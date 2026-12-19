// =====================================================================
//  IFC-Modelle zu einem Projekt (Reiter Projekte → „Gebäudemodell (IFC)“)
//  Gelesen wird die Datei im Browser (public/ifc/ifc-lesen.js). Hier wird nur abgelegt,
//  was dabei herauskam: Räume, Bauteile, Eigenschaften und (wenn klein genug) die 3D-Form.
//  Die IFC-Datei selbst wird nicht gespeichert (oft viele MB, liegt beim Kunden/in Drive).
//  D1 erlaubt höchstens 2 MB je Zeile, daher Daten und 3D-Form in zwei Tabellen.
// =====================================================================
import { NutzerFehler, nichtGefunden } from "./fehler.js";

export const IFC_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ifc_modelle (id TEXT PRIMARY KEY, vorgang_id TEXT NOT NULL, name TEXT DEFAULT '', groesse INTEGER DEFAULT 0,
     schema_ TEXT DEFAULT '', software TEXT DEFAULT '', kurz TEXT DEFAULT '{}', daten TEXT DEFAULT '{}', hat_geometrie INTEGER DEFAULT 0, angelegt TEXT)`,
  `CREATE INDEX IF NOT EXISTS ifc_modelle_vorgang ON ifc_modelle (vorgang_id)`,
  `CREATE TABLE IF NOT EXISTS ifc_geometrie (id TEXT PRIMARY KEY, daten TEXT NOT NULL)`,
];
export const IFC_MAX_DATEN = 1_900_000; // Zeichen je Spalte (D1: 2 MB je Zeile)
const MAX_JE_PROJEKT = 10;

const js = (t, e) => { try { return JSON.parse(t || ""); } catch (x) { return e; } };
const meta = (r) => ({ id: r.id, vorgang_id: r.vorgang_id, name: r.name, groesse: r.groesse, schema: r.schema_, software: r.software,
  kurz: js(r.kurz, {}), hat_geometrie: !!r.hat_geometrie, angelegt: r.angelegt });
const zahl = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Kurzfassung für die Liste (aus den gelesenen Daten berechnet, nicht vom Browser übernommen)
export function kurzfassung(d) {
  const raeume = Array.isArray(d.raeume) ? d.raeume : [];
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    raeume: raeume.length,
    flaeche: r2(raeume.reduce((s, r) => s + zahl(r && r.flaeche), 0)),
    volumen: r2(raeume.reduce((s, r) => s + zahl(r && r.volumen), 0)),
    geschosse: Array.isArray(d.geschosse) ? d.geschosse.length : 0,
    bauteile: Array.isArray(d.bauteile) ? d.bauteile.filter((b) => b && b.teilVon == null).length : 0,
    projekt: String((d.projekt && (d.projekt.langname || d.projekt.name)) || "").slice(0, 200),
  };
}

export async function ifcApi(env, pfad, m, body) {
  let r;
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/ifc$/))) {
    const vid = decodeURIComponent(r[1]);
    if (m === "GET") {
      const l = (await env.DB.prepare("SELECT id, vorgang_id, name, groesse, schema_, software, kurz, hat_geometrie, angelegt FROM ifc_modelle WHERE vorgang_id=? ORDER BY angelegt DESC").bind(vid).all()).results;
      return { modelle: l.map(meta) };
    }
    if (m === "POST") return speichern(env, vid, body || {});
  }
  if ((r = pfad.match(/^\/ifc\/([^/]+)\/geometrie$/)) && m === "GET") {
    const g = await env.DB.prepare("SELECT daten FROM ifc_geometrie WHERE id=?").bind(decodeURIComponent(r[1])).first();
    if (!g) throw new NutzerFehler("Zu diesem Modell ist keine 3D-Ansicht gespeichert.", 404);
    return { geometrie: g.daten };
  }
  if ((r = pfad.match(/^\/ifc\/([^/]+)$/))) {
    const id = decodeURIComponent(r[1]);
    if (m === "GET") {
      const z = await env.DB.prepare("SELECT * FROM ifc_modelle WHERE id=?").bind(id).first();
      if (!z) throw nichtGefunden("IFC-Modell");
      return { modell: { ...meta(z), daten: js(z.daten, {}) } };
    }
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM ifc_geometrie WHERE id=?").bind(id).run();
      await env.DB.prepare("DELETE FROM ifc_modelle WHERE id=?").bind(id).run();
      return { ok: true };
    }
  }
  return null;
}

async function speichern(env, vid, b) {
  const v = await env.DB.prepare("SELECT id FROM vorgaenge WHERE id=?").bind(vid).first();
  if (!v) throw nichtGefunden("Projekt");
  const d = b.daten;
  if (!d || typeof d !== "object" || !Array.isArray(d.raeume) || !Array.isArray(d.bauteile))
    throw new NutzerFehler("Es fehlen die gelesenen Modelldaten. Bitte die IFC-Datei erneut wählen.");
  const datenText = JSON.stringify(d);
  if (datenText.length > IFC_MAX_DATEN) throw new NutzerFehler("Das Modell hat zu viele Bauteile zum Speichern. Die Ansicht funktioniert trotzdem, solange die Seite offen ist.", 413);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM ifc_modelle WHERE vorgang_id=?").bind(vid).first();
  if (n && n.n >= MAX_JE_PROJEKT) throw new NutzerFehler(`Pro Projekt sind höchstens ${MAX_JE_PROJEKT} Modelle möglich. Bitte ein altes entfernen.`, 409);
  const geo = typeof b.geometrie === "string" && b.geometrie.length > 0 && b.geometrie.length <= IFC_MAX_DATEN && /^[A-Za-z0-9+/=]+$/.test(b.geometrie.slice(0, 2000)) ? b.geometrie : "";
  const id = "ifc|" + crypto.randomUUID().slice(0, 13);
  const zeile = { id, vorgang_id: vid, name: String(b.name || "Modell.ifc").slice(0, 200), groesse: Math.max(0, Math.round(zahl(b.groesse))),
    schema_: String(d.schema || "").slice(0, 40), software: String(d.software || "").slice(0, 300), kurz: JSON.stringify(kurzfassung(d)),
    hat_geometrie: geo ? 1 : 0, angelegt: new Date().toISOString() };
  await env.DB.prepare(`INSERT INTO ifc_modelle (id, vorgang_id, name, groesse, schema_, software, kurz, daten, hat_geometrie, angelegt) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(zeile.id, zeile.vorgang_id, zeile.name, zeile.groesse, zeile.schema_, zeile.software, zeile.kurz, datenText, zeile.hat_geometrie, zeile.angelegt).run();
  if (geo) await env.DB.prepare("INSERT OR REPLACE INTO ifc_geometrie (id, daten) VALUES (?,?)").bind(id, geo).run();
  return { ok: true, modell: meta(zeile), geometrie_gespeichert: !!geo };
}
