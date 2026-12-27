// =====================================================================
//  KI-Zugänge für andere Büros: Das Büro hat nur FreeCAD mit der TGA-Erweiterung und trägt dort einen Zugangscode ein.
//   - Der Code öffnet genau die KI-Aufrufe in BUERO_WEGE und sonst nichts. Er gilt nicht für /api/… des Auftragsmanagers
//     (dort zählt nur das App-Passwort), es gibt also keinen Weg von hier zu Kunden, Projekten oder Geld.
//   - Der Claude-Schlüssel bleibt im Worker. Das Büro sieht weder ihn noch die Kosten, nur seinen Verbrauch in Prozent.
//   - Von einem Aufruf wird nur Zeit, Art und Preis gespeichert, nie der Plan, die Frage oder die Antwort.
//   - In der Datenbank steht nur die Prüfsumme des Codes. Er wird einmal angezeigt, danach gibt es nur noch einen neuen.
//   - Grenze je Kalendermonat in US-Dollar (so rechnet Anthropic ab). Jeder Aufruf wird vorher mit einem Schätzpreis gebucht
//     und danach berichtigt. So halten auch gleichzeitige Aufrufe die Grenze ein, überzogen wird höchstens um den letzten Aufruf.
//
//  Büro:  /api/cad-buero/…  mit Kopf „Authorization: Bearer <Code>“
//  Mo:    /api/cad-zugang…  (angemeldet), Oberfläche public/cad-zugang.js
// =====================================================================
import Anthropic from "@anthropic-ai/sdk";
import { NutzerFehler, nichtGefunden } from "./fehler.js";
import { planBildLesen } from "./cad-ki.js";
import { routingKi } from "./cad/routing-ki.js";
import { chatKi } from "./cad/chat-ki.js";
import { skizzeKi } from "./cad/skizze-ki.js";

export const CAD_ZUGANG_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS cad_zugaenge (id TEXT PRIMARY KEY, name TEXT NOT NULL, pruefsumme TEXT NOT NULL, grenze REAL NOT NULL,
     gesperrt INTEGER DEFAULT 0, bis TEXT DEFAULT '', angelegt TEXT, zuletzt TEXT DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS cad_verbrauch (id TEXT PRIMARY KEY, zugang TEXT NOT NULL, monat TEXT NOT NULL, zeit TEXT, art TEXT, kosten REAL NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS cad_verbrauch_monat ON cad_verbrauch (zugang, monat)`,
];

// Schätzpreis in US-Dollar: wird vorab gebucht und gilt weiter, wenn der echte Preis unbekannt bleibt
export const SCHAETZUNG = { lesen: 0.25, routing: 0.1, chat: 0.03, skizze: 0.2 };
const GRENZE_MAX = 1000;
const WEITER = "Zeichnen und Rechnen gehen ohne KI weiter.";

const tagDE = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }); // 2026-12-24
const monatDE = () => tagDE().slice(0, 7);
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const summeVon = async (geheim) => b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("cad-zugang|" + geheim)));
const GEHEIM = /^[\w-]{43}$/;

// Ein einziger Text zum Einfügen: enthält auch die Adresse des Servers (gelesen in freecad-tga/tga/verbindung.py)
async function neuerCode(origin) {
  const geheim = b64url(crypto.getRandomValues(new Uint8Array(32)));
  return { code: `tga1.${b64url(new TextEncoder().encode(origin))}.${geheim}`, pruefsumme: await summeVon(geheim) };
}

// ---------------------------------------------------------------------
//  Büro
// ---------------------------------------------------------------------
async function verbrauchVon(env, id) {
  const r = await env.DB.prepare("SELECT COALESCE(SUM(kosten),0) AS k FROM cad_verbrauch WHERE zugang=? AND monat=?").bind(id, monatDE()).first();
  return r.k;
}
const prozent = (k, grenze) => Math.min(100, Math.round((k / grenze) * 100));

async function zugangVon(request, env) {
  const geheim = ((request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i) || [])[1] || "";
  const z = GEHEIM.test(geheim) ? await env.DB.prepare("SELECT * FROM cad_zugaenge WHERE pruefsumme=?").bind(await summeVon(geheim)).first() : null;
  if (!z) throw new NutzerFehler(`Dieser Zugangscode gilt nicht oder wurde ersetzt. Bitte den aktuellen Code eintragen. ${WEITER}`, 401);
  if (z.gesperrt) throw new NutzerFehler(`Der KI-Zugang für „${z.name}“ ist gesperrt. Bitte bei BIM und CAD melden. ${WEITER}`, 403);
  if (z.bis && z.bis < tagDE()) throw new NutzerFehler(`Der KI-Zugang für „${z.name}“ ist am ${z.bis.split("-").reverse().join(".")} abgelaufen. Bitte bei BIM und CAD melden. ${WEITER}`, 403);
  return z;
}

// Fehler von Claude, die nur Mo beheben kann (Schlüssel, Guthaben) oder die Rohtext enthalten, nicht ans Büro geben
function fuersBuero(e) {
  const c = e.cause;
  if (!c) return e.status ? e : new NutzerFehler(`Bei der KI ist etwas schiefgegangen. Bitte noch einmal versuchen. ${WEITER}`, 502);
  const voruebergehend = c instanceof Anthropic.RateLimitError || c instanceof Anthropic.APIConnectionError || c.status >= 500;
  if (c instanceof Anthropic.BadRequestError && !/credit|billing/i.test(c.message)) return new NutzerFehler(`Die KI konnte damit nichts anfangen, vielleicht ist der Plan zu groß oder beschädigt. Bitte nur ein Geschoss versuchen. ${WEITER}`, 422);
  return new NutzerFehler(voruebergehend ? `Die KI ist gerade überlastet oder nicht erreichbar. Bitte in ein paar Minuten noch einmal versuchen. ${WEITER}`
    : `Die KI steht gerade nicht zur Verfügung. Bitte bei BIM und CAD melden. ${WEITER}`, 502);
}

async function mitGrenze(env, z, art, fn) {
  if (!env.ANTHROPIC_API_KEY) throw new NutzerFehler(`Die KI ist noch nicht eingeschaltet. ${WEITER}`, 503);
  const id = crypto.randomUUID(), monat = monatDE();
  const b = await env.DB.prepare(`INSERT INTO cad_verbrauch (id, zugang, monat, zeit, art, kosten) SELECT ?,?,?,?,?,?
    WHERE (SELECT COALESCE(SUM(kosten),0) FROM cad_verbrauch WHERE zugang=? AND monat=?) < (SELECT grenze FROM cad_zugaenge WHERE id=? AND gesperrt=0)`)
    .bind(id, z.id, monat, new Date().toISOString(), art, SCHAETZUNG[art], z.id, monat, z.id).run();
  if (!b.meta.changes) throw new NutzerFehler(`Die KI-Grenze für diesen Monat ist aufgebraucht. Ab dem 1. geht es wieder, eine höhere Grenze gibt es bei BIM und CAD. ${WEITER}`, 429);
  // kosten: Zahl = echter Preis, null = unbekannt (Schätzung bleibt stehen), nichts = es ist nichts angefallen
  const buchen = (k) => (k === null ? null : k > 0 ? env.DB.prepare("UPDATE cad_verbrauch SET kosten=? WHERE id=?").bind(k, id).run() : env.DB.prepare("DELETE FROM cad_verbrauch WHERE id=?").bind(id).run());
  let r;
  try { r = await fn(); } catch (e) { await buchen(e.kosten === undefined ? 0 : e.kosten); throw fuersBuero(e); }
  await buchen(r.kosten ?? null);
  await env.DB.prepare("UPDATE cad_zugaenge SET zuletzt=? WHERE id=?").bind(new Date().toISOString(), z.id).run();
  const { kosten, verbrauch, modell, ...antwort } = r; // Einkaufspreis und Modell gehen das Büro nichts an
  return antwort;
}

// Die vollständige Liste dessen, was ein Büro darf. claude: Ersatz für Tests
export const BUERO_WEGE = {
  "GET /cad-buero/stand": async (env, z) => ({ name: z.name, bereit: !!env.ANTHROPIC_API_KEY, prozent: prozent(await verbrauchVon(env, z.id), z.grenze), bis: z.bis }),
  "GET /cad-buero/cad-ki": async (env, z) => {
    const voll = (await verbrauchVon(env, z.id)) >= z.grenze;
    return { bereit: !!env.ANTHROPIC_API_KEY && !voll, grund: !env.ANTHROPIC_API_KEY ? "Die KI ist noch nicht eingeschaltet." : voll ? "Die KI-Grenze für diesen Monat ist aufgebraucht." : "" };
  },
  "POST /cad-buero/cad-ki/lesen": (env, z, body, claude) => mitGrenze(env, z, "lesen", () => planBildLesen(env, body, claude)),
  "POST /cad-buero/cad/routing-ki": (env, z, body, claude) => mitGrenze(env, z, "routing", () => routingKi(env, body, claude)),
  "POST /cad-buero/cad/chat-ki": (env, z, body, claude) => mitGrenze(env, z, "chat", () => chatKi(env, body, claude)),
  "POST /cad-buero/cad/skizze-ki": (env, z, body, claude) => mitGrenze(env, z, "skizze", () => skizzeKi(env, body, claude)),
};

export async function cadBueroApi(request, env, pfad, m, claude) {
  const z = await zugangVon(request, env); // erst der Code, dann alles andere: ohne Code erfährt man nichts
  const weg = Object.hasOwn(BUERO_WEGE, `${m} ${pfad}`) && BUERO_WEGE[`${m} ${pfad}`];
  if (!weg) throw new NutzerFehler("Das gehört nicht zum KI-Zugang.", 404);
  return weg(env, z, m === "GET" ? null : (await request.json().catch(() => null)) || {}, claude);
}

// ---------------------------------------------------------------------
//  Mo: anlegen, begrenzen, sperren, neuer Code, löschen
// ---------------------------------------------------------------------
function felder(b, alt = {}) {
  const f = { name: alt.name, grenze: alt.grenze, bis: alt.bis || "", gesperrt: alt.gesperrt || 0 };
  if ("name" in b) f.name = String(b.name || "").trim().slice(0, 100);
  if ("grenze" in b) f.grenze = typeof b.grenze === "number" ? b.grenze : Number(String(b.grenze ?? "").trim().replace(",", ".") || NaN);
  if ("bis" in b) f.bis = String(b.bis || "");
  if ("gesperrt" in b) f.gesperrt = b.gesperrt ? 1 : 0;
  if (!f.name) throw new NutzerFehler("Bitte den Namen des Büros eintragen.");
  if (!(f.grenze >= 1 && f.grenze <= GRENZE_MAX)) throw new NutzerFehler(`Bitte eine Grenze zwischen 1 und ${GRENZE_MAX} US-Dollar im Monat eintragen.`);
  if (f.bis && !(/^\d{4}-\d{2}-\d{2}$/.test(f.bis) && !Number.isNaN(Date.parse(f.bis)))) throw new NutzerFehler("Das Datum bei „Gültig bis“ stimmt nicht.");
  return f;
}

async function liste(env) {
  const l = (await env.DB.prepare(`SELECT z.id, z.name, z.grenze, z.gesperrt, z.bis, z.angelegt, z.zuletzt, COALESCE(SUM(v.kosten),0) AS kosten, COUNT(v.id) AS aufrufe
    FROM cad_zugaenge z LEFT JOIN cad_verbrauch v ON v.zugang=z.id AND v.monat=? GROUP BY z.id ORDER BY z.name COLLATE NOCASE`).bind(monatDE()).all()).results;
  const heute = tagDE();
  return { ki: !!env.ANTHROPIC_API_KEY, monat: monatDE(), zugaenge: l.map((z) => ({ ...z, gesperrt: !!z.gesperrt, abgelaufen: !!z.bis && z.bis < heute, prozent: prozent(z.kosten, z.grenze) })) };
}

export async function cadZugangApi(env, pfad, m, body, url) {
  const r = pfad.match(/^\/cad-zugang(?:\/([\w-]+)(\/code)?)?$/);
  if (!r) return null;
  const [, id, code] = r, b = body || {};
  if (!id) {
    if (m === "GET") return liste(env);
    if (m !== "POST") return null;
    const f = felder(b), n = await neuerCode(url.origin), neu = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO cad_zugaenge (id, name, pruefsumme, grenze, gesperrt, bis, angelegt) VALUES (?,?,?,?,?,?,?)")
      .bind(neu, f.name, n.pruefsumme, f.grenze, f.gesperrt, f.bis, new Date().toISOString()).run();
    return { ...(await liste(env)), neu: { id: neu, name: f.name, code: n.code } };
  }
  const z = await env.DB.prepare("SELECT * FROM cad_zugaenge WHERE id=?").bind(id).first();
  if (!z) throw nichtGefunden("Zugang");
  if (code && m === "POST") { // der alte Code gilt ab sofort nicht mehr
    const n = await neuerCode(url.origin);
    await env.DB.prepare("UPDATE cad_zugaenge SET pruefsumme=? WHERE id=?").bind(n.pruefsumme, id).run();
    return { ...(await liste(env)), neu: { id, name: z.name, code: n.code } };
  }
  if (code) return null;
  if (m === "PUT") {
    const f = felder(b, z);
    await env.DB.prepare("UPDATE cad_zugaenge SET name=?, grenze=?, gesperrt=?, bis=? WHERE id=?").bind(f.name, f.grenze, f.gesperrt, f.bis, id).run();
    return liste(env);
  }
  if (m === "DELETE") {
    await env.DB.batch([env.DB.prepare("DELETE FROM cad_zugaenge WHERE id=?").bind(id), env.DB.prepare("DELETE FROM cad_verbrauch WHERE zugang=?").bind(id)]);
    return liste(env);
  }
  return null;
}
