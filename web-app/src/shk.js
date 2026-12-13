// =====================================================================
//  SHK-Partner: SHK-Betriebe und Energieberater als feste Partner für Heizlastberechnungen gewinnen
//  Eigene Tabelle shk_betriebe (getrennt von den Planungsbüros), Oberfläche in public/shk.js
//  Routen:  GET  /shk              → { betriebe, vorlagen, konditionen }
//           POST /shk              → { betriebe: [...] } anlegen/ergänzen (CSV-Import), gleiche Namen werden ergänzt
//           POST /shk/osm          → { lat, lon, km, max } Betriebe aus OpenStreetMap übernehmen (src/shk-osm.js)
//           PUT  /shk/<id>         → Felder ändern, optional verlauf_eintrag
//           DELETE /shk/<id>
//  Gesendet wird hier nichts: Briefe druckt Mo selbst, Mails öffnen sich als Entwurf.
// =====================================================================
import { SHK_STARTLISTE } from "./shk-startliste.js";
import { osmUebernehmen } from "./shk-osm.js";

export const SHK_SCHEMA =
  `CREATE TABLE IF NOT EXISTS shk_betriebe (id TEXT PRIMARY KEY, name TEXT DEFAULT '', art TEXT DEFAULT 'SHK-Betrieb',
     ansprechpartner TEXT DEFAULT '', strasse TEXT DEFAULT '', ort TEXT DEFAULT '', telefon TEXT DEFAULT '',
     mail TEXT DEFAULT '', web TEXT DEFAULT '', mitarbeiter TEXT DEFAULT '', schwerpunkt TEXT DEFAULT '',
     bezug TEXT DEFAULT '', quelle TEXT DEFAULT '', quelle_url TEXT DEFAULT '', status TEXT DEFAULT 'Neu',
     einwand TEXT DEFAULT '', angeschrieben TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', projekte INTEGER DEFAULT 0,
     notiz TEXT DEFAULT '', verlauf TEXT DEFAULT '[]', angelegt TEXT, geaendert TEXT)`;

export const SHK_FELDER = ["name", "art", "ansprechpartner", "strasse", "ort", "telefon", "mail", "web", "mitarbeiter",
  "schwerpunkt", "bezug", "quelle", "quelle_url", "status", "einwand", "angeschrieben", "wiedervorlage", "projekte", "notiz"];

const jetzt = () => new Date().toISOString();
const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });

// Gleiche Firma = gleiche ID, auch wenn Rechtsform oder Schreibweise leicht abweichen
export function shkId(name) {
  let t = String(name || "").toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ");
  t = t.replace(/\b(gmbh|mbh|co|kg|ag|ug|haftungsbeschränkt|e k|ek|inh|inhaber|gbr|ohg|meisterbetrieb)\b/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

export function shkSauber(b) {
  const r = {};
  for (const k of SHK_FELDER) {
    if (!(k in b)) continue;
    r[k] = k === "projekte" ? Math.max(0, parseInt(b[k], 10) || 0) : String(b[k] ?? "").trim().slice(0, 4000);
  }
  return r;
}

export async function shkApi(env, pfad, m, body) {
  if (pfad === "/shk" && m === "GET") {
    await startlisteEinmal(env);
    const [b, e] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM shk_betriebe"),
      env.DB.prepare("SELECT schluessel, wert FROM einstellungen WHERE schluessel IN ('shk_vorlagen','shk_konditionen')"),
    ]);
    const einst = Object.fromEntries(e.results.map((r) => [r.schluessel, r.wert]));
    return {
      betriebe: b.results.map((r) => ({ ...r, verlauf: JSON.parse(r.verlauf || "[]") })),
      vorlagen: einst.shk_vorlagen || "", konditionen: einst.shk_konditionen || "",
    };
  }
  if (pfad === "/shk" && m === "POST") return shkListe(env, (body && body.betriebe) || []);
  if (pfad === "/shk/osm" && m === "POST") {
    try { return await osmUebernehmen(env, body || {}, shkListe); } catch (e) { return { ok: false, fehler: e.message }; }
  }
  const r = pfad.match(/^\/shk\/(.+)$/);
  if (r) {
    const id = decodeURIComponent(r[1]);
    if (m === "PUT") return shkAendern(env, id, body || {});
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM shk_betriebe WHERE id=?").bind(id).run();
      return { ok: true };
    }
  }
  return null;
}

async function shkListe(env, liste) {
  const vorhanden = new Set((await env.DB.prepare("SELECT id FROM shk_betriebe").all()).results.map((r) => r.id));
  const stmts = []; let neu = 0, ergaenzt = 0;
  const gesehen = new Set();
  for (const roh of liste.slice(0, 2000)) {
    const b = shkSauber(roh);
    const id = shkId(b.name);
    if (!id || gesehen.has(id)) continue;
    gesehen.add(id);
    delete b.status; delete b.verlauf;
    const f = Object.keys(b).filter((k) => k !== "projekte");
    if (!vorhanden.has(id)) {
      neu++;
      stmts.push(env.DB.prepare(`INSERT INTO shk_betriebe (id, angelegt, geaendert, verlauf${f.map((k) => ", " + k).join("")})
        VALUES (?, ?, ?, ?${f.map(() => ", ?").join("")})`)
        .bind(id, jetzt(), jetzt(), JSON.stringify([[zeitDE(), "Angelegt" + (b.quelle ? " (Quelle: " + b.quelle + ")" : "")]]), ...f.map((k) => b[k])));
    } else if (f.length) {
      // Bestehende Einträge nur ergänzen, nie überschreiben
      ergaenzt++;
      stmts.push(env.DB.prepare(`UPDATE shk_betriebe SET geaendert=?${f.map((k) => `, ${k}=COALESCE(NULLIF(${k},''), ?)`).join("")} WHERE id=?`)
        .bind(jetzt(), ...f.map((k) => b[k]), id));
    }
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { ok: true, neu, ergaenzt };
}

async function shkAendern(env, id, body) {
  const b = shkSauber(body);
  const k = Object.keys(b);
  const sets = k.map((x) => x + "=?"), werte = k.map((x) => b[x]);
  if (body.verlauf_eintrag) {
    const alt = await env.DB.prepare("SELECT verlauf FROM shk_betriebe WHERE id=?").bind(id).first();
    const v = JSON.parse((alt && alt.verlauf) || "[]");
    v.push([zeitDE(), String(body.verlauf_eintrag).slice(0, 300)]);
    sets.push("verlauf=?"); werte.push(JSON.stringify(v.slice(-100)));
  }
  if (!sets.length) return { ok: true };
  sets.push("geaendert=?"); werte.push(jetzt());
  const r = await env.DB.prepare(`UPDATE shk_betriebe SET ${sets.join(", ")} WHERE id=?`).bind(...werte, id).run();
  return { ok: true, geaendert: (r.meta && r.meta.changes) || 0 };
}

// Startliste (Heizungsbauer rund um Wermelskirchen) genau einmal übernehmen; gelöschte Einträge kommen nicht wieder
export async function startlisteEinmal(env) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='shk_startliste'").first();
  if (r && r.wert) return null;
  await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('shk_startliste', ?)").bind(new Date().toISOString().slice(0, 10)).run();
  return shkListe(env, SHK_STARTLISTE);
}
