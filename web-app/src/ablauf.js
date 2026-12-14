// =====================================================================
//  Zusätzliche API-Routen (Aufruf aus index.js, nur nach Login):
//   POST /api/anfragen/{id}/heizlast-projekt   Heizlast-Projekt aus einer Anfrage anlegen
//   GET|PUT /api/firma                         Firmen- und Absenderdaten (eine Stelle)
//   GET  /api/kennzahlen                       Kennzahlen (Umsatz, Abschlussquote, Durchlaufzeit …)
//   GET  /api/nachfassen                       Liste: Angebote ohne Antwort, überfällige Rechnungen, Bewertungen
//   POST /api/nachfassen/entwurf               Entwurf (nur Text, nichts wird gesendet)
//   GET  /api/vorgang/{id}/bewertung           Entwurf „Bitte um Bewertung“
//   GET  /api/sicherung                        Datensicherung als JSON herunterladen
//   POST /api/sicherung                        Sicherung einspielen (nur mit bestaetigt: true)
//   GET|PUT /api/autopilot, POST /api/autopilot/lauf|ausfuehren   Freigaben-Eingang (src/autopilot.js)
// =====================================================================
import { heizlastAusAnfrage, VERKNUEPFUNG_SPALTEN } from "./verknuepfung.js";
import { firmaLaden, firmaSpeichern, ibanGueltig } from "./firma.js";
import { kennzahlen } from "./kennzahlen.js";
import { nachfassenListe, nachfassenEntwurf } from "./nachfassen.js";
import { sicherungErstellen, sicherungEinspielen } from "./sicherung.js";
import { autopilotApi, autopilotLauf, autopilotMorgen } from "./autopilot.js";

// Cron alle 10 Minuten (nur Datenbank) und Mo–Fr morgens (Mail nur an Mo)
export const ablaufCron = (env) => autopilotLauf(env);
export const ablaufMorgen = (env, verbinde) => autopilotMorgen(env, verbinde);

export const ABLAUF_SPALTEN = [...VERKNUEPFUNG_SPALTEN];

export async function ablaufApi(env, pfad, m, body, verbinde = null) {
  let r;
  if (pfad === "/autopilot" || pfad.startsWith("/autopilot/")) return autopilotApi(env, verbinde, pfad, m, body || {});
  if ((r = pfad.match(/^\/anfragen?\/([^/]+)\/heizlast-projekt$/)) && m === "POST") return heizlastAusAnfrage(env, decodeURIComponent(r[1]));
  if (pfad === "/firma" && m === "GET") { const f = await firmaLaden(env); return { firma: f, iban_ok: !f.iban || ibanGueltig(f.iban) }; }
  if (pfad === "/firma" && m === "PUT") { const f = await firmaSpeichern(env, body || {}); return { ok: true, firma: f, iban_ok: !f.iban || ibanGueltig(f.iban) }; }
  if (pfad === "/kennzahlen" && m === "GET") return kennzahlen(env);
  if (pfad === "/nachfassen" && m === "GET") return nachfassenListe(env);
  if (pfad === "/nachfassen/entwurf" && m === "POST") return nachfassenEntwurf(env, body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/bewertung$/)) && m === "GET") return nachfassenEntwurf(env, { art: "bewertung", id: decodeURIComponent(r[1]) });
  if (pfad === "/sicherung" && m === "GET") {
    const s = await sicherungErstellen(env);
    const name = `auftragsmanager-sicherung-${s.erstellt.slice(0, 10)}.json`;
    return new Response(JSON.stringify(s), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
      "content-disposition": `attachment; filename="${name}"` } });
  }
  if (pfad === "/sicherung" && m === "POST") return sicherungEinspielen(env, body);
  return null;
}
