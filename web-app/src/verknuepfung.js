// =====================================================================
//  Verbindung zwischen Anfrage, Projekt (Angebot/Rechnung, Tabelle vorgaenge)
//  und Heizlast-Projekt (Tabelle heizlast_projekte).
//
//  Gespeichert wird die Verknüpfung so:
//   - heizlast_projekte.vorgang_id  (Spalte, Quelle der Wahrheit; wird von PUT /api/heizlast/{id}
//                                    nie überschrieben, weil dort nur name/kunde/adresse/anfrage_id/
//                                    status/daten geschrieben werden)
//   - heizlast_projekte.daten.vorgang = { id, angebot_nr, projekt_nr }  (nur zur Anzeige im Heizlast-Kopf)
//   - heizlast_projekte.anfrage_id  und  anfragen.projekt_id  (wie beim Mail-Agenten)
//  Ein Vorgang findet „sein“ Heizlast-Projekt über vorgang_id, sonst über dieselbe anfrage_id.
// =====================================================================
import { KATALOG_STANDARD } from "./heizlast/erfassen.js";
import { mailIdMerken, kundendatenUebernehmen } from "./agent.js";
import { ordnerVormerken } from "./drive.js";
import { regelnLaden } from "./anfragen.js";
import { NutzerFehler } from "./fehler.js";

export const VERKNUEPFUNG_SPALTEN = ["ALTER TABLE heizlast_projekte ADD COLUMN vorgang_id TEXT DEFAULT ''"];

const jetzt = () => new Date().toISOString();
const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });
const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const neueId = () => "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const PLAN_SQL = "typ IN ('application/pdf','image/png','image/jpeg','image/webp','image/gif')";

// Spalte vorgang_id sicherstellen (bei alter Datenbank, auch in Tests ohne index.js)
let spalteDa = false;
async function spalte(env) {
  if (spalteDa) return;
  for (const s of VERKNUEPFUNG_SPALTEN) { try { await env.DB.prepare(s).run(); } catch (e) { /* schon da */ } }
  spalteDa = true;
}

// Heizlast-Projekt zu einem Vorgang finden (zuerst direkte Verknüpfung, dann gleiche Anfrage)
export async function heizlastZuVorgang(env, v) {
  await spalte(env);
  let p = await env.DB.prepare("SELECT id, name, daten, anfrage_id, vorgang_id FROM heizlast_projekte WHERE vorgang_id=? ORDER BY angelegt LIMIT 1").bind(v.id).first();
  if (!p && v.anfrage_id) {
    p = await env.DB.prepare(`SELECT id, name, daten, anfrage_id, vorgang_id FROM heizlast_projekte WHERE anfrage_id=?
        AND (vorgang_id IS NULL OR vorgang_id='' OR vorgang_id=?) ORDER BY angelegt LIMIT 1`).bind(v.anfrage_id, v.id).first();
  }
  return p || null;
}

// Verknüpfung schreiben (Spalte + Anzeige-Infos in daten.vorgang + Eintrag im Agent-Log, falls vorhanden)
async function verknuepfen(env, pid, v) {
  const r = await env.DB.prepare("SELECT daten FROM heizlast_projekte WHERE id=?").bind(pid).first();
  const d = js(r && r.daten, {});
  d.vorgang = { id: v.id, angebot_nr: (v.angebot && v.angebot.nummer) || "", projekt_nr: v.projekt_nr || "", titel: v.titel || "" };
  d.vorgang_id = v.id;
  if (d.agent) {
    const l = (d.agent.log = d.agent.log || []);
    l.push([zeitDE(), `Mit Projekt ${v.projekt_nr || v.angebot.nummer || ""} verknüpft (Angebot ${(v.angebot && v.angebot.nummer) || "–"})`]);
    if (l.length > 60) l.splice(0, l.length - 60);
  }
  await env.DB.prepare("UPDATE heizlast_projekte SET vorgang_id=?, daten=?, anfrage_id=COALESCE(NULLIF(anfrage_id,''), ?), geaendert=? WHERE id=?")
    .bind(v.id, JSON.stringify(d), v.anfrage_id || "", jetzt(), pid).run();
}

// Bei Zusage (oder per Knopf im Projekt): Heizlast-Projekt suchen und verknüpfen, sonst anlegen.
// Gibt { id, neu } zurück.
export async function heizlastFuerVorgang(env, v) {
  if (v.marke !== "heizlast") throw new NutzerFehler("Nur Projekte von heizlast-profi.de bekommen ein Heizlast-Projekt.");
  const da = await heizlastZuVorgang(env, v);
  if (da) { await verknuepfen(env, da.id, v); return { id: da.id, neu: false }; }
  let pid;
  if (v.anfrage_id) {
    const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(v.anfrage_id).first();
    if (a && a.projekt_id && (await env.DB.prepare("SELECT id FROM heizlast_projekte WHERE id=?").bind(a.projekt_id).first())) pid = a.projekt_id;
    else if (a) pid = await projektAusAnfrageAnlegen(env, a);
  }
  if (!pid) pid = await leeresProjekt(env, v);
  await verknuepfen(env, pid, v);
  return { id: pid, neu: true };
}

// Heizlast-Projekt ohne Anfrage (z. B. Angebot von Hand angelegt)
async function leeresProjekt(env, v) {
  await spalte(env);
  const k = v.kunde || {};
  const id = neueId();
  const daten = { gebaeude: { katalog: structuredClone(KATALOG_STANDARD), n50_art: "bestand", unten: "unbeheizt", oben: "unbeheizt" }, raeume: [] };
  const adresse = [k.strasse, k.ort].filter(Boolean).join(", ");
  const name = `${k.firma || k.name || v.titel || "Neues Projekt"}${k.ort ? " – " + k.ort : ""}`.slice(0, 120);
  await env.DB.prepare(`INSERT INTO heizlast_projekte (id, name, kunde, adresse, anfrage_id, status, daten, angelegt, geaendert, kunde_mail, vorgang_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, name, k.firma || k.name || "", adresse, v.anfrage_id || "", "Erfassung", JSON.stringify(daten), jetzt(), jetzt(),
      String(k.mail || "").toLowerCase(), v.id).run();
  await ordnerVormerken(env, id).catch(() => {});
  return id;
}

// Wie der Mail-Agent (projektAusAnfrage in agent.js), aber per Knopf und auch für von Hand eingefügte
// Anfragen. Ohne neue KI-Prüfung: der Antwort-Entwurf der Anfrage bleibt, wie er ist.
export async function projektAusAnfrageAnlegen(env, a) {
  await spalte(env);
  const pr = js(a.pruefung, {});
  const g = pr.angaben || {};
  const id = neueId();
  const ort = [g.plz, g.ort].filter(Boolean).join(" ");
  const kunde = a.von_name || a.von_mail || "Kunde";
  const name = `${kunde}${ort ? " – " + ort : ""}`.slice(0, 120);
  // Was fehlt? Aus der Vorprüfung; ohne Plan-Anhang fehlt immer der Grundriss (erste Pflicht-Unterlage)
  const regeln = await regelnLaden(env, "heizlast");
  const fehlt = [...(pr.fehlt || [])];
  const plaene = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM agent_anhaenge WHERE anfrage_id=? AND status IN ('offen','fertig') AND ${PLAN_SQL}`)
    .bind(a.id).first().catch(() => ({ n: 0 }))) || { n: 0 };
  // Nur echte Dateien im System zählen (bei von Hand eingefügten Anfragen sind Anhänge nur Namen)
  if (!plaene.n && regeln.pflicht && regeln.pflicht[0] && !fehlt.includes(regeln.pflicht[0])) fehlt.unshift(regeln.pflicht[0]);
  const offen = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM agent_anhaenge WHERE anfrage_id=? AND status='offen' AND ${PLAN_SQL}`)
    .bind(a.id).first().catch(() => ({ n: 0 }))) || { n: 0 };
  const phase = fehlt.length ? "unterlagen_fehlen" : offen.n ? "dateien_laden" : "bereit";
  const daten = {
    gebaeude: { katalog: structuredClone(KATALOG_STANDARD), n50_art: "bestand", unten: "unbeheizt", oben: "unbeheizt",
      ...(Number(g.baujahr) ? { baujahr: Number(g.baujahr) } : {}) },
    raeume: [],
    agent: { phase, fehlt, log: [[zeitDE(), `Heizlast-Projekt per Knopf aus der Anfrage angelegt${fehlt.length ? " – fehlt: " + fehlt.join("; ") : ""}`]],
      angaben: g, zusammenfassung: pr.zusammenfassung || "" },
  };
  await env.DB.prepare(`INSERT INTO heizlast_projekte (id, name, kunde, adresse, anfrage_id, status, daten, angelegt, geaendert, kunde_mail)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, name, kunde, ort, a.id, phase === "unterlagen_fehlen" ? "Unterlagen" : "Erfassung", JSON.stringify(daten), jetzt(), jetzt(),
      String(a.von_mail || "").toLowerCase()).run();
  await env.DB.batch([
    env.DB.prepare("UPDATE anfragen SET projekt_id=?, verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?")
      .bind(id, JSON.stringify([zeitDE(), "Heizlast-Projekt angelegt"]), jetzt(), a.id),
    env.DB.prepare("UPDATE agent_anhaenge SET projekt_id=? WHERE anfrage_id=? AND (projekt_id='' OR projekt_id IS NULL)").bind(id, a.id),
  ]);
  if (a.message_id) await mailIdMerken(env, a.message_id, id).catch(() => {});
  await ordnerVormerken(env, id).catch(() => {});
  await kundendatenUebernehmen(env, id).catch(() => {});
  return id;
}

// Kunde hat abgesagt: Heizlast-Projekt ins Archiv. Der alte Stand bleibt gemerkt, falls er es sich anders überlegt.
export async function heizlastArchivieren(env, pid, grund) {
  const p = await env.DB.prepare("SELECT status, daten FROM heizlast_projekte WHERE id=?").bind(pid).first();
  if (!p || ["Archiv", "Geliefert", "Abgeschlossen"].includes(p.status)) return false;
  const d = js(p.daten, {});
  d.agent = d.agent || { phase: "unterlagen_fehlen", fehlt: [], log: [] };
  d.agent.vor_archiv = p.status;
  (d.agent.log = d.agent.log || []).push([zeitDE(), `${grund}: ins Archiv gelegt`]);
  await env.DB.prepare("UPDATE heizlast_projekte SET status='Archiv', daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(d), jetzt(), pid).run();
  return true;
}
// Nur Projekte zurückholen, die durch eine Absage im Archiv gelandet sind
export async function heizlastZurueckholen(env, pid, grund) {
  const p = await env.DB.prepare("SELECT status, daten FROM heizlast_projekte WHERE id=?").bind(pid).first();
  const d = js(p && p.daten, {});
  if (!p || p.status !== "Archiv" || !d.agent || !d.agent.vor_archiv) return false;
  const status = d.agent.vor_archiv;
  delete d.agent.vor_archiv;
  (d.agent.log = d.agent.log || []).push([zeitDE(), `${grund}: wieder geöffnet`]);
  await env.DB.prepare("UPDATE heizlast_projekte SET status=?, daten=?, geaendert=? WHERE id=?").bind(status, JSON.stringify(d), jetzt(), pid).run();
  return true;
}

// Knopf „Heizlast-Projekt anlegen“ in der Anfrage. Gibt es schon eins, wird es zurückgegeben.
// Gibt es zur Anfrage schon ein Angebot (Vorgang), wird das Heizlast-Projekt gleich damit verknüpft.
export async function heizlastAusAnfrage(env, anfrageId) {
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(anfrageId).first();
  if (!a) throw new NutzerFehler("Anfrage nicht gefunden.", 404);
  if (a.postfach === "bim") throw new NutzerFehler("Heizlast-Projekte gibt es nur für Anfragen an heizlast-profi.de.");
  if (a.projekt_id && (await env.DB.prepare("SELECT id FROM heizlast_projekte WHERE id=?").bind(a.projekt_id).first())) {
    return { ok: true, id: a.projekt_id, neu: false };
  }
  const id = await projektAusAnfrageAnlegen(env, a);
  const v = await env.DB.prepare("SELECT id, marke, anfrage_id, projekt_nr, titel, angebot FROM vorgaenge WHERE anfrage_id=? ORDER BY angelegt DESC LIMIT 1")
    .bind(a.id).first().catch(() => null);
  if (v && v.marke === "heizlast") await verknuepfen(env, id, { ...v, angebot: js(v.angebot, {}) });
  return { ok: true, id, neu: true };
}

// Bezahlt → Heizlast-Projekt abschließen: Ist die Rechnung des Vorgangs bezahlt, wird das verknüpfte
// Heizlast-Projekt von „Geliefert“ auf „Abgeschlossen“ gesetzt. Andere Status bleiben unverändert
// (ein noch nicht geliefertes Projekt wird nie automatisch geschlossen). Gibt die Anzahl zurück.
export async function bezahlteHeizlastAbschliessen(env) {
  try {
    await heizlastZuVorgang(env, { id: "", anfrage_id: "" }).catch(() => {}); // Spalte vorgang_id sicherstellen
    const zeilen = (await env.DB.prepare(`SELECT h.id, h.daten FROM heizlast_projekte h
        JOIN vorgaenge v ON v.id = h.vorgang_id JOIN buchungen b ON b.id = v.buchung_id
        WHERE h.status = 'Geliefert' AND b.status = 'bezahlt'`).all()).results;
    if (!zeilen.length) return 0;
    const t = new Date().toISOString();
    await env.DB.batch(zeilen.map((z) => {
      let d = {}; try { d = JSON.parse(z.daten || "{}") || {}; } catch { /* leer */ }
      d.agent = d.agent || { phase: "unterlagen_fehlen", fehlt: [], log: [] };
      (d.agent.log = d.agent.log || []).push([zeitDE(), "Rechnung bezahlt, Projekt abgeschlossen"]); // im Projektverlauf sichtbar
      return env.DB.prepare("UPDATE heizlast_projekte SET status='Abgeschlossen', daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(d), t, z.id);
    }));
    return zeilen.length;
  } catch { return 0; }
}
