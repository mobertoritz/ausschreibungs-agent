// =====================================================================
//  Belege zu Buchungen: Foto (Handy-Kamera) oder PDF an eine Ausgabe oder Einnahme hängen.
//  Fotos werden schon im Browser verkleinert (JPEG, lange Seite 1800 px), hier nur geprüft und gespeichert.
//  GoBD: ein Beleg wird nicht überschrieben. Ein neuer Beleg kommt dazu, der alte bleibt erhalten.
// =====================================================================
import { NutzerFehler } from "./fehler.js";

export const BELEG_SCHEMA = `CREATE TABLE IF NOT EXISTS belege (id TEXT PRIMARY KEY, buchung_id TEXT DEFAULT '', name TEXT DEFAULT '',
  typ TEXT DEFAULT '', groesse INTEGER DEFAULT 0, daten TEXT DEFAULT '', angelegt TEXT)`;

export const BELEG_TYPEN = /^(image\/(jpeg|png|webp)|application\/pdf)$/;
export const MAX_BELEG = 1_400_000; // Bytes; D1 erlaubt bis 2 MB je Zeile (Base64 macht ein Drittel mehr)

// Dateikopf prüfen, damit nur echte Bilder/PDFs gespeichert werden
export function belegTyp(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return "image/webp";
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf";
  return "";
}
const ausB64 = (b) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

async function belegSpeichern(env, body) {
  const b64 = String(body.base64 || "").replace(/^data:[^,]*,/, "");
  if (!b64) throw new NutzerFehler("Die Datei ist leer.");
  let bytes;
  try { bytes = ausB64(b64); } catch (e) { throw new NutzerFehler("Die Datei ließ sich nicht lesen."); }
  if (bytes.length > MAX_BELEG) throw new NutzerFehler(`Die Datei ist zu groß (${(bytes.length / 1e6).toFixed(1)} MB, höchstens 1,4 MB). Ein PDF bitte vorher verkleinern.`, 413);
  const typ = belegTyp(bytes);
  if (!BELEG_TYPEN.test(typ)) throw new NutzerFehler("Als Beleg gehen Fotos (JPEG, PNG, WebP) oder PDF.");
  const buchung = String(body.buchung_id || "");
  if (buchung && !(await env.DB.prepare("SELECT 1 FROM buchungen WHERE id=?").bind(buchung).first())) throw new NutzerFehler("Die Buchung gibt es nicht mehr.", 404);
  const id = "bl|" + crypto.randomUUID().slice(0, 13);
  const name = String(body.name || "Beleg").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
  await env.DB.prepare("INSERT INTO belege (id, buchung_id, name, typ, groesse, daten, angelegt) VALUES (?,?,?,?,?,?,?)")
    .bind(id, buchung, name, typ, bytes.length, b64, new Date().toISOString()).run();
  const url = `/api/beleg/${encodeURIComponent(id)}`;
  // Hat die Buchung noch keinen Beleg, wird dieser ihr Beleg
  if (buchung) await env.DB.prepare("UPDATE buchungen SET beleg=?, geaendert=? WHERE id=? AND (beleg='' OR beleg IS NULL OR beleg NOT LIKE '/api/%')")
    .bind(url, new Date().toISOString(), buchung).run();
  return { ok: true, id, url, name, typ, groesse: bytes.length };
}

export async function belegeApi(env, pfad, m, body) {
  if (pfad === "/belege" && m === "POST") return belegSpeichern(env, body || {});
  let r;
  if ((r = pfad.match(/^\/belege\/buchung\/(.+)$/)) && m === "GET") {
    const l = (await env.DB.prepare("SELECT id, name, typ, groesse, angelegt FROM belege WHERE buchung_id=? ORDER BY angelegt").bind(decodeURIComponent(r[1])).all()).results;
    return { belege: l.map((x) => ({ ...x, url: `/api/beleg/${encodeURIComponent(x.id)}` })) };
  }
  // Ein Beleg ohne Buchung (gerade hochgeladen, Dialog abgebrochen) wird beim Speichern der Buchung zugeordnet
  if ((r = pfad.match(/^\/beleg\/([^/]+)\/zuordnen$/)) && m === "POST") {
    await env.DB.prepare("UPDATE belege SET buchung_id=? WHERE id=? AND (buchung_id='' OR buchung_id IS NULL)").bind(String((body || {}).buchung_id || ""), decodeURIComponent(r[1])).run();
    return { ok: true };
  }
  if ((r = pfad.match(/^\/beleg\/([^/]+)$/)) && m === "GET") {
    const x = await env.DB.prepare("SELECT name, typ, daten FROM belege WHERE id=?").bind(decodeURIComponent(r[1])).first();
    if (!x) throw new NutzerFehler("Beleg nicht gefunden.", 404);
    return new Response(ausB64(x.daten), { headers: { "content-type": x.typ, "cache-control": "private, max-age=86400",
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(x.name)}`, "x-content-type-options": "nosniff" } });
  }
  return null;
}
