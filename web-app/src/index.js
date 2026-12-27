// =====================================================================
//  Auftragsmanager (Web-App) – Cloudflare Worker
//  - liefert die App-Oberfläche aus public/ aus
//  - /api/... : Daten in der D1-Datenbank (nur nach Login)
//  - holt die Treffer des Ausschreibungs-Agenten aus daten/treffer.json
//  Geheimnis APP_PASSWORT (im Cloudflare-Dashboard eintragen) = Login-Passwort
// =====================================================================

import { kiNachholen, kiNotenBisher } from "./ki-treffer.js";
import { buerosUebernehmen } from "./shk-osm.js";
import { trefferAufdecken, mailsBehalten } from "./treffer-geheim.js";
import { SHK_SCHEMA, shkApi } from "./shk.js";
import { connect } from "cloudflare:sockets";
import { ANFRAGE_SCHEMA, anfragenApi, postAbholen, eingerichtetePostfaecher } from "./anfragen.js";
import { VORGANG_SCHEMA, vorgaengeApi } from "./vorgaenge.js";
import { AGENT_SCHEMA, AGENT_SPALTEN, agentApi, agentSchritt, planEingegangen } from "./agent.js";
import { DRIVE_SCHEMA, scriptAngemeldet, driveScriptApi, driveAppApi } from "./drive.js";
import { HEIZLAST_SCHEMA, heizlastApi } from "./heizlast/api.js";
import { cadKiApi } from "./cad-ki.js";
import { routingKi } from "./cad/routing-ki.js";
import { chatKi } from "./cad/chat-ki.js";
import { skizzeKi } from "./cad/skizze-ki.js";
import { CAD_ZUGANG_SCHEMA, cadBueroApi, cadZugangApi } from "./cad-zugang.js";
import { fehlerStatus } from "./fehler.js";
import { ABLAUF_SPALTEN, ablaufApi, ablaufCron, ablaufMorgen } from "./ablauf.js";
import { KUNDENLINK_SCHEMA, kundenApi, kundenSeite, linkFuer, einstellungen as kundenlinkEinst, appUrlMerken } from "./kundenlink.js";
import { wochenberichtSenden, wochenberichtFaellig } from "./wochenbericht.js";
import { bezahlteHeizlastAbschliessen } from "./verknuepfung.js";
import { E_RECHNUNG_SCHEMA, eRechnungApi } from "./e-rechnung.js";
import { BELEG_SCHEMA, belegeApi } from "./belege.js";
import { DSGVO_SPALTEN, datenschutzApi } from "./datenschutz.js";
import { gobdApi } from "./gobd.js";
import { IFC_SCHEMA, ifcApi } from "./ifc.js";
import { grundinfosApi } from "./grundinfos.js";
import { CLAUDE_SCHEMA, istClaudePfad, claudeZugang, claudeZugangApi } from "./claude-zugang.js";

const TREFFER_URL = "https://raw.githubusercontent.com/mobertoritz/ausschreibungs-agent/main/daten/treffer.json";
const SITZUNG_TAGE = 120;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS treffer (id TEXT PRIMARY KEY, daten TEXT NOT NULL, gefunden TEXT, eigen INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS bearbeitung (id TEXT PRIMARY KEY, status TEXT DEFAULT 'Neu', notiz TEXT DEFAULT '',
     grund TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', gelesen INTEGER DEFAULT 0, auftragswert TEXT DEFAULT '',
     verlauf TEXT DEFAULT '[]', geaendert TEXT)`,
  `CREATE TABLE IF NOT EXISTS bueros (id TEXT PRIMARY KEY, name TEXT, ansprechpartner TEXT DEFAULT '',
     mail TEXT DEFAULT '', telefon TEXT DEFAULT '', web TEXT DEFAULT '', strasse TEXT DEFAULT '', ort TEXT DEFAULT '',
     leistung TEXT DEFAULT '', bezug TEXT DEFAULT '', quelle TEXT DEFAULT '', quelle_url TEXT DEFAULT '',
     status TEXT DEFAULT 'Neu', angeschrieben TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', notiz TEXT DEFAULT '',
     herkunft TEXT DEFAULT '[]', verlauf TEXT DEFAULT '[]', angelegt TEXT)`,
  // SHK-Betriebe und Energieberater als Partner für Heizlast (src/shk.js)
  SHK_SCHEMA,
  `CREATE TABLE IF NOT EXISTS einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)`,
  `CREATE TABLE IF NOT EXISTS anmeldeversuche (ip TEXT, zeit INTEGER)`,
  // To-dos (wie Todoist): Projekt, Fälligkeit, Priorität 1 (hoch) bis 4, Wiederholung
  `CREATE TABLE IF NOT EXISTS aufgaben (id TEXT PRIMARY KEY, titel TEXT DEFAULT '', notiz TEXT DEFAULT '',
     projekt TEXT DEFAULT '', faellig TEXT DEFAULT '', prioritaet INTEGER DEFAULT 4, wiederholung TEXT DEFAULT '',
     erledigt INTEGER DEFAULT 0, erledigt_am TEXT DEFAULT '', bezug TEXT DEFAULT '', reihenfolge REAL DEFAULT 0,
     angelegt TEXT, geaendert TEXT)`,
  // Buchhaltung: Einnahmen (Rechnungen) und Ausgaben, getrennt nach Bereich
  `CREATE TABLE IF NOT EXISTS buchungen (id TEXT PRIMARY KEY, art TEXT DEFAULT 'einnahme', bereich TEXT DEFAULT 'planung',
     datum TEXT DEFAULT '', bezahlt_am TEXT DEFAULT '', nummer TEXT DEFAULT '', partner TEXT DEFAULT '',
     beschreibung TEXT DEFAULT '', kategorie TEXT DEFAULT '', betrag REAL DEFAULT 0, ust REAL DEFAULT 0,
     status TEXT DEFAULT 'offen', notiz TEXT DEFAULT '', beleg TEXT DEFAULT '', angelegt TEXT, geaendert TEXT)`,
  // Zeiterfassung: laufende Uhr = Eintrag ohne ende. bezug = Treffer-ID ("t:…") oder Büro-ID ("b:…")
  `CREATE TABLE IF NOT EXISTS zeiten (id TEXT PRIMARY KEY, beginn TEXT DEFAULT '', ende TEXT DEFAULT '',
     minuten REAL DEFAULT 0, projekt TEXT DEFAULT '', beschreibung TEXT DEFAULT '', bezug TEXT DEFAULT '',
     bereich TEXT DEFAULT 'planung', stundensatz REAL DEFAULT 0, abgerechnet TEXT DEFAULT '', angelegt TEXT, geaendert TEXT)`,
  // Anfragen aus den Postfächern info@heizlast-profi.de und info@bimundcad.de mit KI-Vorprüfung (src/anfragen.js)
  ANFRAGE_SCHEMA,
  // Projekte: Angebot → Zusage → Rechnung (src/vorgaenge.js)
  VORGANG_SCHEMA,
  // Heizlast-Projekte: Grundriss → KI-Erfassung → Prüfung → Rechnung (src/heizlast/)
  ...HEIZLAST_SCHEMA,
  ...AGENT_SCHEMA,
  // Google-Drive-Ablage der Heizlast-Projekte (src/drive.js, Gegenstück: google/projektablage.gs)
  ...DRIVE_SCHEMA,
  // Kunden-Links (Upload, Angebot online beauftragen; src/kundenlink.js)
  KUNDENLINK_SCHEMA,
  // E-Rechnungen (XRechnung/ZUGFeRD): Original + gelesene Daten (src/e-rechnung.js)
  E_RECHNUNG_SCHEMA,
  // Belegfotos und PDFs zu Buchungen (src/belege.js)
  BELEG_SCHEMA,
  // IFC-Modelle zu Projekten (src/ifc.js)
  ...IFC_SCHEMA,
  // Claude-Zugang (nur lesen): Prüfsummen der Schlüssel (src/claude-zugang.js)
  ...CLAUDE_SCHEMA,
  // KI-Zugänge für andere Büros: Prüfsumme des Codes, Grenze, Verbrauch (src/cad-zugang.js)
  ...CAD_ZUGANG_SCHEMA,
];
let schemaFertig = false;

const BUERO_FELDER = ["name", "ansprechpartner", "mail", "telefon", "web", "strasse", "ort", "leistung", "bezug",
  "quelle", "quelle_url", "status", "angeschrieben", "wiedervorlage", "notiz", "bereich"];
const AUFGABE_FELDER = ["titel", "notiz", "projekt", "faellig", "prioritaet", "wiederholung", "erledigt", "erledigt_am",
  "bezug", "reihenfolge"];
const BUCHUNG_FELDER = ["art", "bereich", "datum", "bezahlt_am", "nummer", "partner", "beschreibung", "kategorie",
  "betrag", "ust", "status", "notiz", "beleg", "aufteilung"];
const ZEIT_FELDER = ["beginn", "ende", "minuten", "projekt", "beschreibung", "bezug", "bereich", "stundensatz", "abgerechnet"];
const BEARB_FELDER = ["status", "notiz", "grund", "wiedervorlage", "gelesen", "auftragswert"];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Kunden-Link: öffentliche Seite ohne Login (nur mit geheimem Schlüssel)
    const k = url.pathname.match(/^\/k\/([\w-]{20,40})\/?$/);
    if (k) { try { await schema(env); return await kundenSeite(env, k[1]); } catch (e) { return new Response("Fehler", { status: 500 }); } }
    // Claude-Zugang: eigene Anmeldung, nur lesen (src/claude-zugang.js)
    if (istClaudePfad(url.pathname)) {
      try { await schema(env); return await claudeZugang(request, env, url, (pw) => passwortPruefen(request, env, pw)); }
      catch (e) { console.log("Fehler:", url.pathname, (e && e.stack) || e); return json({ fehler: "Fehler im Auftragsmanager" }, 500); }
    }
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      await schema(env);
      return await api(request, env, url);
    } catch (e) {
      const st = fehlerStatus(e);
      if (st >= 500) console.log("Fehler:", url.pathname, (e && e.stack) || e);
      return json({ fehler: String((e && e.message) || e) }, st);
    }
  },

  // Mo–Fr nach dem Agenten-Lauf automatisch die neuen Treffer übernehmen
  // Alle 10 Minuten: Postfach auf neue Anfragen prüfen
  async scheduled(event, env, ctx) {
    await schema(env);
    if (event.cron === "*/10 * * * *") {
      // Zwei Postfächer (heizlast-profi.de, bimundcad.de): abwechselnd je Lauf, damit ein Lauf im
      // kostenlosen Rahmen bleibt. Jedes Postfach kommt so alle 20 Minuten dran.
      const ks = eingerichtetePostfaecher(env);
      if (ks.length) {
        const k = ks[Math.floor(new Date(event.scheduledTime || Date.now()).getUTCMinutes() / 10) % ks.length];
        // Danach der Projekt-Agent: Anhänge laden, fertige Heizlast-Projekte auslesen und rechnen
        ctx.waitUntil(postAbholen(env, connect, { postfach: k }).catch((e) => console.log("Post:", e.message))
          .then(() => agentSchritt(env, connect)).catch((e) => console.log("Agent:", e.message))
          .then(() => ablaufCron(env)).catch((e) => console.log("Autopilot:", e.message)));
      } else ctx.waitUntil(ablaufCron(env).catch((e) => console.log("Autopilot:", e.message)));
      return;
    }
    // Morgen-Cron: Treffer übernehmen, danach fehlende KI-Noten nachholen (meist hat der Agent schon bewertet)
    ctx.waitUntil(trefferHolen(env).then(() => kiNachholen(env, 20)).catch((e) => console.log("Treffer/KI:", e.message)));
    // Montags: Wochenüberblick nur an Mo (src/wochenbericht.js)
    ctx.waitUntil(wochenberichtFaellig(env, connect).catch((e) => console.log("Wochenbericht:", e.message)));
    // Autopilot: Mo–Fr morgens eine Mail an Mo, wenn Freigaben warten (src/autopilot.js)
    ctx.waitUntil(ablaufMorgen(env, connect).catch((e) => console.log("Freigaben-Mail:", e.message)));
  },
};

async function schema(env) {
  if (schemaFertig) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  // Nachträglich ergänzte Spalten (bei bestehender Datenbank); Fehler = Spalte gibt es schon
  for (const sql of ["ALTER TABLE buchungen ADD COLUMN aufteilung TEXT DEFAULT ''",
    "ALTER TABLE anfragen ADD COLUMN freigabe_code TEXT DEFAULT ''",
    "ALTER TABLE bueros ADD COLUMN bereich TEXT DEFAULT ''",
    "ALTER TABLE anfragen ADD COLUMN postfach TEXT DEFAULT 'heizlast'", ...AGENT_SPALTEN, ...ABLAUF_SPALTEN, ...DSGVO_SPALTEN]) {
    try { await env.DB.prepare(sql).run(); } catch (e) { /* schon vorhanden */ }
  }
  schemaFertig = true;
}

// ---------------------------------------------------------------------
//  API
// ---------------------------------------------------------------------
async function api(request, env, url) {
  const pfad = url.pathname.replace(/^\/api/, "");
  const m = request.method;

  if (pfad === "/login" && m === "POST") return login(request, env);
  if (pfad === "/logout" && m === "POST") return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0) });

  // Google Apps Script (Drive-Abgleich) meldet sich mit eigenem Schlüssel an, nur für /api/drive/…
  if (pfad.startsWith("/drive/") && request.headers.get("x-ablage-token")) {
    if (!(await scriptAngemeldet(request, env))) return json({ fehler: "Schlüssel falsch" }, 401);
    const b = m === "GET" ? {} : await request.json().catch(() => ({}));
    const d = await driveScriptApi(env, pfad, m, b, { neuerPlan: (pid) => planEingegangen(env, pid) });
    return d ? json(d) : json({ fehler: "unbekannt" }, 404);
  }

  // Andere Büros im TGA-CAD: eigener Zugangscode, nur die KI-Aufrufe (src/cad-zugang.js)
  if (pfad.startsWith("/cad-buero/")) return json(await cadBueroApi(request, env, pfad, m));

  // Kunden-Link: Daten für die öffentliche Seite (nur mit Schlüssel, ohne Login)
  if (pfad.startsWith("/kunde/")) {
    const b = m === "GET" ? {} : await request.json().catch(() => ({}));
    const d = await kundenApi(env, pfad, m, b, await angemeldet(request, env));
    if (d instanceof Response) return d;
    return d ? json(d) : json({ fehler: "unbekannt" }, 404);
  }

  // Beim App-Start: angemeldet? (immer 200, damit die Konsole ohne Sitzung sauber bleibt)
  if (pfad === "/sitzung" && m === "GET") return json({ angemeldet: await angemeldet(request, env) });
  if (!(await angemeldet(request, env))) return json({ fehler: "nicht angemeldet" }, 401);
  const body = m === "GET" || m === "DELETE" ? null : await request.json().catch(() => ({}));

  appUrlMerken(env, url.origin).catch(() => {});
  { const c = await claudeZugangApi(env, pfad, m, body, url); if (c) return json(c); }
  if (pfad === "/alles" && m === "GET") return json(await alles(env));
  { const r = pfad.match(/^\/kundenlink\/(heizlast|vorgang)\/([^/]+)$/); if (r && m === "GET") return json(await linkFuer(env, r[1], decodeURIComponent(r[2]))); }
  if (pfad === "/kundenlink" && m === "GET") return json(await kundenlinkEinst(env));
  if (pfad === "/kundenlink" && m === "PUT") {
    if ("aktiv" in body) await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('kundenlink_an', ?)").bind(body.aktiv ? "1" : "0").run();
    if ("hinweis" in body) await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('kundenlink_hinweis', ?)").bind(String(body.hinweis || "").slice(0, 2000)).run();
    return json(await kundenlinkEinst(env));
  }
  if (pfad === "/wochenbericht" && m === "PUT") {
    await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('wochenbericht_aus', ?)").bind(body && body.aktiv === false ? "1" : "0").run();
    return json({ ok: true, aktiv: !(body && body.aktiv === false) });
  }
  if (pfad === "/wochenbericht" && m === "GET") {
    const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='wochenbericht_aus'").first();
    return json({ aktiv: !(r && r.wert === "1"), ...(await wochenberichtSenden(env, connect, { nurVorschau: true })) });
  }
  if (pfad === "/wochenbericht" && m === "POST") return json(await wochenberichtSenden(env, connect, { nurVorschau: !!(body && body.vorschau) }));
  { const z = await ablaufApi(env, pfad, m, body, connect); if (z instanceof Response) return z; if (z) return json(z); }
  if (pfad === "/treffer/holen" && m === "POST") return json(await trefferHolen(env));
  if (pfad === "/treffer/ki" && m === "POST") return json(await kiNachholen(env, 15));
  if (pfad === "/shk" || pfad.startsWith("/shk/")) {
    const x = await shkApi(env, pfad, m, body || {});
    if (x) return json(x);
  }

  if (pfad.startsWith("/agent")) {
    const a = await agentApi(env, connect, pfad, m, body || {});
    if (a) return json(a);
  }

  if (pfad.startsWith("/drive/")) {
    const d = await driveAppApi(env, pfad, m);
    if (d) return json(d);
  }

  if (pfad.startsWith("/cad-zugang")) { // KI-Zugänge für andere Büros verwalten (src/cad-zugang.js)
    const z = await cadZugangApi(env, pfad, m, body, url);
    if (z) return json(z);
  }
  if (pfad.startsWith("/cad-ki")) { // Grundriss-Bild fürs CAD ablesen (src/cad-ki.js)
    const c = await cadKiApi(env, pfad, m, body || {});
    if (c) return json(c);
  }
  if (pfad === "/cad/routing-ki" && m === "POST") return json(await routingKi(env, body || {})); // KI-Vorschlag für Leitungswege
  if (pfad === "/cad/chat-ki" && m === "POST") return json(await chatKi(env, body || {})); // Satz aus dem Chat im CAD
  if (pfad === "/cad/skizze-ki" && m === "POST") return json(await skizzeKi(env, body || {})); // Handzeichnung auf einem Grundriss

  if (pfad.startsWith("/heizlast")) {
    const h = await heizlastApi(env, pfad, m, body || {});
    if (h instanceof Response) return h;
    if (h) return json(h);
  }

  if (pfad === "/grundinfos" || pfad.startsWith("/grundinfos/")) { // Heizlast-Grundinfos beim neuen Kunden abfragen (src/grundinfos.js)
    const g = await grundinfosApi(env, pfad, m, body || {}, url);
    if (g) return json(g);
  }

  if (pfad.startsWith("/anfrage")) {
    const a = await anfragenApi(env, connect, pfad, m, body);
    if (a) return json(a);
  }

  if (pfad.startsWith("/e-rechnung/")) {
    const e = await eRechnungApi(env, pfad, m, body || {});
    if (e instanceof Response) return e;
    if (e) return json(e);
  }

  if (pfad.startsWith("/dsgvo/")) {
    const d = await datenschutzApi(env, pfad, m, body || {}, url);
    if (d instanceof Response) return d;
    if (d) return json(d);
  }
  if (pfad.startsWith("/gobd/")) {
    const g = await gobdApi(env, pfad, m, url);
    if (g instanceof Response) return g;
    if (g) return json(g);
  }
  if (pfad === "/belege" || pfad.startsWith("/belege/") || pfad.startsWith("/beleg/")) {
    const b = await belegeApi(env, pfad, m, body || {});
    if (b instanceof Response) return b;
    if (b) return json(b);
  }
  if (/^\/vorgang\/[^/]+\/ifc$|^\/ifc\//.test(pfad)) {
    const x = await ifcApi(env, pfad, m, body);
    if (x) return json(x);
  }

  if (pfad.startsWith("/vorgang") || pfad.startsWith("/vorgaenge")) {
    const v = await vorgaengeApi(env, connect, pfad, m, body, url);
    if (v instanceof Response) return v;
    if (v) return json(v);
  }

  let r;
  if ((r = pfad.match(/^\/bearbeitung\/(.+)$/)) && m === "PUT") return json(await bearbeite(env, dec(r[1]), body));
  if (pfad === "/eigen" && m === "POST") return json(await eigenerAuftrag(env, body));
  if ((r = pfad.match(/^\/eigen\/(.+)$/)) && m === "DELETE") {
    const id = dec(r[1]);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM treffer WHERE id=? AND eigen=1").bind(id),
      env.DB.prepare("DELETE FROM bearbeitung WHERE id=?").bind(id),
    ]);
    return json({ ok: true });
  }
  if (pfad === "/bueros/osm" && m === "POST") {
    try { return json(await buerosUebernehmen(env, body || {}, bueroListe, bueroId)); } catch (e) { return json({ ok: false, fehler: e.message }); }
  }
  if (pfad === "/bueros" && m === "POST") return json(await bueroListe(env, body.bueros || []));
  if ((r = pfad.match(/^\/buero\/(.+)$/))) {
    const id = dec(r[1]);
    if (m === "PUT") return json(await bueroAendern(env, id, body));
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM bueros WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }
  if (pfad === "/aufgaben" && m === "GET") {
    return json({ aufgaben: (await env.DB.prepare("SELECT * FROM aufgaben ORDER BY erledigt, faellig, prioritaet, reihenfolge").all()).results });
  }
  if (pfad === "/aufgaben" && m === "POST") return json(await aufgabeSpeichern(env, "", body));
  if ((r = pfad.match(/^\/aufgabe\/(.+)$/))) {
    const id = dec(r[1]);
    if (m === "PUT") return json(await aufgabeSpeichern(env, id, body));
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM aufgaben WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }
  if (pfad === "/buchungen" && m === "GET") {
    return json({ buchungen: (await env.DB.prepare("SELECT * FROM buchungen ORDER BY datum").all()).results });
  }
  if (pfad === "/buchungen" && m === "POST") return json(await buchungenSpeichern(env, body.buchungen || []));
  if ((r = pfad.match(/^\/buchung\/(.+)$/))) {
    const id = dec(r[1]);
    if (m === "PUT") return json(await buchungenSpeichern(env, [{ ...body, id }]));
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM buchungen WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }
  if (pfad === "/zeiten" && m === "GET") {
    return json({ zeiten: (await env.DB.prepare("SELECT * FROM zeiten ORDER BY beginn DESC").all()).results });
  }
  if (pfad === "/zeiten" && m === "POST") return json(await zeitSpeichern(env, "", body));
  if ((r = pfad.match(/^\/zeit\/(.+)$/))) {
    const id = dec(r[1]);
    if (m === "PUT") return json(await zeitSpeichern(env, id, body));
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM zeiten WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }
  if (pfad === "/gkalender" && m === "GET") return json(await googleKalender(env, url.searchParams.get("neu") === "1"));
  if (pfad === "/einstellungen" && m === "PUT") {
    if (body && String(body.gkal_url || "").startsWith("(hinterlegt")) delete body.gkal_url;
    if (body && body.gkal_dazu) { // weiteren Google-Kalender anhängen, ohne die alten Adressen neu einzugeben
      const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='gkal_url'").first();
      const alt = ((r && r.wert) || "").split(/\s+/).filter(Boolean);
      for (const u of String(body.gkal_dazu).split(/\s+/).filter(Boolean)) if (!alt.includes(u)) alt.push(u);
      body.gkal_url = alt.join("\n");
    }
    if (body) delete body.gkal_dazu;
    await env.DB.batch(Object.entries(body || {}).map(([k, v]) =>
      env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(v ?? ""))));
    return json({ ok: true });
  }
  return json({ fehler: "unbekannt" }, 404);
}

const dec = (s) => decodeURIComponent(s);
const jetzt = () => new Date().toISOString();
const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });

function json(daten, status = 200, kopf = {}) {
  return new Response(JSON.stringify(daten), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...kopf },
  });
}

async function alles(env) {
  const [t, b, e] = await env.DB.batch([
    env.DB.prepare(`SELECT t.id, t.daten, t.eigen, b.status, b.notiz, b.grund, b.wiedervorlage, b.gelesen,
                           b.auftragswert, b.verlauf
                    FROM treffer t LEFT JOIN bearbeitung b ON b.id = t.id`),
    env.DB.prepare("SELECT * FROM bueros"),
    env.DB.prepare("SELECT * FROM einstellungen"),
  ]);
  const treffer = t.results.map((r) => ({
    ...JSON.parse(r.daten), id: r.id, eigen: !!r.eigen, status: r.status || "Neu", notiz: r.notiz || "",
    grund: r.grund || "", wiedervorlage: r.wiedervorlage || "", gelesen: !!r.gelesen,
    auftragswert: r.auftragswert || "", verlauf: JSON.parse(r.verlauf || "[]"),
  }));
  const bueros = b.results.map((r) => ({ ...r, herkunft: JSON.parse(r.herkunft || "[]"), verlauf: JSON.parse(r.verlauf || "[]") }));
  const einstellungen = Object.fromEntries(e.results.map((r) => [r.schluessel, r.wert]));
  if (einstellungen.gkal_url) { // private Kalender-Adressen nicht ans Gerät geben, nur die Anzahl
    einstellungen.gkal_anzahl = String(einstellungen.gkal_url.split(/\s+/).filter(Boolean).length);
    einstellungen.gkal_url = "(hinterlegt)";
  }
  for (const k of ["google_hook_url", "google_hook_token"]) if (einstellungen[k]) einstellungen[k] = "(hinterlegt)";
  return { treffer, bueros, einstellungen };
}

async function bearbeite(env, id, body) {
  const felder = Object.fromEntries(Object.entries(body || {}).filter(([k]) => BEARB_FELDER.includes(k)));
  const alt = await env.DB.prepare("SELECT verlauf FROM bearbeitung WHERE id=?").bind(id).first();
  if (!alt) await env.DB.prepare("INSERT INTO bearbeitung (id) VALUES (?)").bind(id).run();
  if (body && body.verlauf_eintrag) {
    const v = JSON.parse((alt && alt.verlauf) || "[]");
    v.push([zeitDE(), String(body.verlauf_eintrag).slice(0, 300)]);
    felder.verlauf = JSON.stringify(v);
  }
  felder.geaendert = jetzt();
  const k = Object.keys(felder);
  await env.DB.prepare(`UPDATE bearbeitung SET ${k.map((x) => x + "=?").join(", ")} WHERE id=?`)
    .bind(...k.map((x) => felder[x]), id).run();
  return { ok: true, verlauf: felder.verlauf ? JSON.parse(felder.verlauf) : undefined };
}

async function eigenerAuftrag(env, t) {
  const id = "eigen|" + crypto.randomUUID().slice(0, 12);
  const daten = { ...t, id, fachgebiet: t.fachgebiet || "eigen", gefunden: new Date().toISOString().slice(0, 10),
    art: "Eigener Auftrag", quelle: String(t.quelle || "").trim().slice(0, 60) || "selbst eingetragen" };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO treffer (id, daten, gefunden, eigen) VALUES (?,?,?,1)").bind(id, JSON.stringify(daten), daten.gefunden),
    env.DB.prepare("INSERT INTO bearbeitung (id, status, gelesen) VALUES (?, 'Interessant', 1)").bind(id),
  ]);
  return { ok: true, id };
}

export function bueroId(name) {
  let t = String(name || "").toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ");
  t = t.replace(/\b(gmbh|mbh|co|kg|ag|ug|haftungsbeschränkt|partg|mbb|gbr|ohg|e k|ek|ingenieurgesellschaft)\b/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

// Büros anlegen/ergänzen (Import, Gewinner aus Zuschlägen, neues Büro). Leere Felder überschreiben nichts.
async function bueroListe(env, liste) {
  const vorhanden = new Map((await env.DB.prepare("SELECT id, herkunft FROM bueros").all()).results.map((r) => [r.id, r]));
  const stmts = [];
  let neu = 0;
  for (const b of liste) {
    const id = bueroId(b.name);
    if (!id) continue;
    const her = b.herkunft ? [b.herkunft] : [];
    const alt = vorhanden.get(id);
    if (!alt) {
      neu++;
      vorhanden.set(id, { id, herkunft: JSON.stringify(her) });
      const f = BUERO_FELDER.filter((k) => b[k]);
      stmts.push(env.DB.prepare(`INSERT INTO bueros (id, herkunft, angelegt${f.map((k) => ", " + k).join("")})
                                 VALUES (?, ?, ?${f.map(() => ", ?").join("")})`)
        .bind(id, JSON.stringify(her), jetzt().slice(0, 10), ...f.map((k) => String(b[k]))));
    } else {
      const h = JSON.parse(alt.herkunft || "[]");
      if (b.herkunft && !h.some((x) => x.id === b.herkunft.id)) h.push(b.herkunft);
      alt.herkunft = JSON.stringify(h);
      const f = BUERO_FELDER.filter((k) => b[k] && k !== "status");
      stmts.push(env.DB.prepare(`UPDATE bueros SET herkunft=?${f.map((k) => `, ${k}=COALESCE(NULLIF(${k},''), ?)`).join("")} WHERE id=?`)
        .bind(alt.herkunft, ...f.map((k) => String(b[k])), id));
    }
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { ok: true, neu, gesamt: liste.length };
}

async function bueroAendern(env, id, body) {
  const felder = Object.fromEntries(Object.entries(body || {}).filter(([k]) => BUERO_FELDER.includes(k)));
  if (body && body.verlauf_eintrag) {
    const alt = await env.DB.prepare("SELECT verlauf FROM bueros WHERE id=?").bind(id).first();
    const v = JSON.parse((alt && alt.verlauf) || "[]");
    v.push([zeitDE(), String(body.verlauf_eintrag).slice(0, 300)]);
    felder.verlauf = JSON.stringify(v);
  }
  const k = Object.keys(felder);
  if (k.length) await env.DB.prepare(`UPDATE bueros SET ${k.map((x) => x + "=?").join(", ")} WHERE id=?`)
    .bind(...k.map((x) => felder[x]), id).run();
  return { ok: true };
}

// Aufgabe anlegen (ohne id) oder ändern. Gibt die gespeicherte Aufgabe zurück.
async function aufgabeSpeichern(env, id, body) {
  const f = {};
  for (const k of AUFGABE_FELDER) {
    if (!(k in (body || {})) || body[k] == null) continue;
    f[k] = k === "prioritaet" ? Math.min(4, Math.max(1, parseInt(body[k], 10) || 4))
      : k === "erledigt" ? (body[k] ? 1 : 0)
      : k === "reihenfolge" ? Number(body[k]) || 0
      : String(body[k]).slice(0, k === "notiz" ? 5000 : 500);
  }
  f.geaendert = jetzt();
  const vorhanden = id && (await env.DB.prepare("SELECT id FROM aufgaben WHERE id=?").bind(id).first());
  if (vorhanden) {
    const k = Object.keys(f);
    await env.DB.prepare(`UPDATE aufgaben SET ${k.map((x) => x + "=?").join(", ")} WHERE id=?`).bind(...k.map((x) => f[x]), id).run();
  } else {
    id = id || "a|" + crypto.randomUUID().slice(0, 13);
    f.angelegt = f.geaendert;
    if (!("reihenfolge" in f)) f.reihenfolge = Date.now();
    const k = Object.keys(f);
    await env.DB.prepare(`INSERT INTO aufgaben (id, ${k.join(", ")}) VALUES (?${", ?".repeat(k.length)})`).bind(id, ...k.map((x) => f[x])).run();
  }
  return { ok: true, aufgabe: await env.DB.prepare("SELECT * FROM aufgaben WHERE id=?").bind(id).first() };
}

// Zeiteintrag anlegen (ohne id) oder ändern. Gibt den gespeicherten Eintrag zurück.
async function zeitSpeichern(env, id, body) {
  const f = {};
  for (const k of ZEIT_FELDER) {
    if (!(k in (body || {})) || body[k] == null) continue;
    // Stundensatz leer = nicht festgelegt (es gilt der Standardsatz), 0 = ohne Berechnung
    if (k === "stundensatz" && body[k] === "") f[k] = null;
    else f[k] = k === "minuten" || k === "stundensatz" ? Math.max(0, Number(body[k]) || 0) : String(body[k]).slice(0, 2000);
  }
  f.geaendert = jetzt();
  const vorhanden = id && (await env.DB.prepare("SELECT id FROM zeiten WHERE id=?").bind(id).first());
  if (vorhanden) {
    const k = Object.keys(f);
    await env.DB.prepare(`UPDATE zeiten SET ${k.map((x) => x + "=?").join(", ")} WHERE id=?`).bind(...k.map((x) => f[x]), id).run();
  } else {
    id = id || "z|" + crypto.randomUUID().slice(0, 13);
    f.angelegt = f.geaendert;
    if (!f.beginn) f.beginn = f.geaendert;
    if (!("stundensatz" in f)) f.stundensatz = null;
    const k = Object.keys(f);
    await env.DB.prepare(`INSERT INTO zeiten (id, ${k.join(", ")}) VALUES (?${", ?".repeat(k.length)})`).bind(id, ...k.map((x) => f[x])).run();
  }
  return { ok: true, zeit: await env.DB.prepare("SELECT * FROM zeiten WHERE id=?").bind(id).first() };
}

// Buchungen anlegen oder ändern (auch Sammel-Import). Ohne id: neue Buchung.
// Gleiche Rechnungsnummer im selben Bereich = dieselbe Rechnung (Import doppelt ausführen schadet nicht).
function buchungSauber(b) {
  const f = {};
  for (const k of BUCHUNG_FELDER) if (k in b && b[k] != null) f[k] = k === "betrag" || k === "ust" ? Number(b[k]) || 0 : String(b[k]).slice(0, 2000);
  if ("art" in f && !["einnahme", "ausgabe"].includes(f.art)) f.art = "einnahme";
  return f;
}
async function buchungenSpeichern(env, liste) {
  // Wiedererkennen: Rechnungsnummer je Art und Bereich, ohne Nummer an Datum + Partner + Betrag
  const schl = (x) => x.nummer ? `${x.art || "einnahme"}|${x.bereich || "planung"}|${x.nummer}`
    : `${x.art || "einnahme"}|${x.datum || ""}|${x.partner || ""}|${Number(x.betrag) || 0}`;
  const alle = (await env.DB.prepare("SELECT id, art, bereich, nummer, datum, partner, betrag FROM buchungen").all()).results;
  const ids = new Set(alle.map((x) => x.id));
  const nachNummer = new Map(alle.map((x) => [schl(x), x.id]));
  const stmts = [], ergebnis = [];
  let neu = 0, geaendert = 0;
  for (const b of liste) {
    const f = buchungSauber(b || {});
    let id = b && b.id ? String(b.id) : "";
    if (!id && (f.nummer || f.datum)) id = nachNummer.get(schl(f)) || "";
    f.geaendert = jetzt();
    if (id && ids.has(id)) {
      geaendert++;
      const k = Object.keys(f);
      stmts.push(env.DB.prepare(`UPDATE buchungen SET ${k.map((x) => x + "=?").join(", ")} WHERE id=?`).bind(...k.map((x) => f[x]), id));
    } else {
      neu++;
      id = id || "b|" + crypto.randomUUID().slice(0, 13);
      ids.add(id);
      nachNummer.set(schl(f), id);
      f.angelegt = f.geaendert;
      const k = Object.keys(f);
      stmts.push(env.DB.prepare(`INSERT INTO buchungen (id, ${k.join(", ")}) VALUES (?${", ?".repeat(k.length)})`).bind(id, ...k.map((x) => f[x])));
    }
    ergebnis.push(id);
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  if (liste.some((b) => b.status === "bezahlt")) await bezahlteHeizlastAbschliessen(env);
  return { ok: true, neu, geaendert, ids: ergebnis };
}

// Treffer des Agenten übernehmen, Gewinner aus Zuschlägen als Büros merken
async function trefferHolen(env) {
  const kopf = { "User-Agent": "Auftragsmanager" };
  let url = TREFFER_URL + "?t=" + Date.now();
  if (env.GITHUB_TOKEN) {
    url = "https://api.github.com/repos/mobertoritz/ausschreibungs-agent/contents/daten/treffer.json?ref=main";
    kopf.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
    kopf.Accept = "application/vnd.github.raw+json";
  }
  const r = await fetch(url, { headers: kopf });
  if (!r.ok) throw new Error(`Trefferdatei nicht erreichbar (HTTP ${r.status})`);
  // Kontakt-Mails stehen nicht mehr offen im (öffentlichen) Repo: entschlüsseln (src/treffer-geheim.js),
  // und wo keine mitkommen, die schon gespeicherten behalten
  const alt = new Map((await env.DB.prepare("SELECT id, daten FROM treffer").all()).results
    .map((x) => { try { return [x.id, JSON.parse(x.daten)]; } catch (e) { return [x.id, null]; } }));
  const liste = [];
  for (const t of (await r.json()).treffer || []) liste.push(mailsBehalten(await trefferAufdecken(t, env.TREFFER_SCHLUESSEL), alt.get(t.id)));
  const vorhanden = new Set(alt.keys());
  const kiBisher = await kiNotenBisher(env);
  const stmts = [];
  let neu = 0;
  for (const t of liste) {
    if (!t.id) continue;
    if (!vorhanden.has(t.id)) neu++;
    if (!t.ki && kiBisher.has(t.id)) t.ki = kiBisher.get(t.id); // in der App vergebene Note nicht überschreiben
    stmts.push(env.DB.prepare(`INSERT INTO treffer (id, daten, gefunden) VALUES (?,?,?)
                               ON CONFLICT(id) DO UPDATE SET daten=excluded.daten`).bind(t.id, JSON.stringify(t), t.gefunden || ""));
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  const fach = { bim: "BIM", heizlast: "Heizlast", entwaesserung: "Entwässerung" };
  const bueros = [];
  for (const t of liste) {
    if (t.art !== "Zuschlag" || !t.gewinner) continue;
    const namen = t.gewinner.split(";").map((n) => n.trim()).filter(Boolean);
    for (const name of namen) bueros.push({
      name, mail: namen.length === 1 ? t.mailGewinner || "" : "", leistung: fach[t.fachgebiet] || "",
      bereich: t.bereich || (t.fachgebiet === "heizlast" ? "heizlast" : "bim"),
      // Anschrift aus der Bekanntmachung (nur bei genau einem Gewinner), dann geht der Brief sofort
      ...(namen.length === 1 ? { strasse: t.gewinnerStrasse || "", ort: t.gewinnerOrt || "", telefon: t.gewinnerTel || "", web: t.gewinnerWeb || "" } : {}),
      // Kein Anlass-Satz zum gewonnenen Los: Mo ruft an und fragt allgemein (Los steht nur als Info in „herkunft“)
      quelle: `Zuschlagsbekanntmachung ${t.quelle || ""}`.trim(), quelle_url: t.link || "",
      herkunft: { id: t.id, titel: t.titel, fachgebiet: t.fachgebiet, auftraggeber: t.auftraggeber || "" },
    });
  }
  if (bueros.length) await bueroListe(env, bueros);
  await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('stand', ?)").bind(zeitDE()).run();
  return { ok: true, neu, gesamt: liste.length };
}

// ---------------------------------------------------------------------
//  Login: ein Passwort (Geheimnis APP_PASSWORT), signiertes Cookie
// ---------------------------------------------------------------------
async function schluessel(env) {
  const roh = new TextEncoder().encode("auftragsmanager|" + env.APP_PASSWORT);
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", roh), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function cookie(wert, sekunden) {
  return `sitzung=${wert}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${sekunden}`;
}

async function angemeldet(request, env) {
  if (!env.APP_PASSWORT) return false;
  // Browser: Cookie "sitzung"; Android-App: Header "Authorization: Bearer <token>"
  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
  const c = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)sitzung=([^;]+)/);
  const wert = bearer ? bearer[1] : c ? c[1] : "";
  if (!wert) return false;
  const [ablauf, sig] = wert.split(".");
  if (!ablauf || !sig || Number(ablauf) < Date.now()) return false;
  const erwartet = b64(await crypto.subtle.sign("HMAC", await schluessel(env), new TextEncoder().encode(ablauf)));
  return erwartet === sig;
}

// Passwort prüfen, mit Sperre nach 8 Fehlversuchen in 15 Minuten (für den Login und den Claude-Zugang)
async function passwortPruefen(request, env, passwort) {
  if (!env.APP_PASSWORT) return { ok: false, status: 503, fehler: "Es ist noch kein Passwort eingerichtet (Geheimnis APP_PASSWORT im Cloudflare-Dashboard)." };
  await schema(env);
  const ip = request.headers.get("CF-Connecting-IP") || "?";
  const seit = Date.now() - 15 * 60 * 1000;
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM anmeldeversuche WHERE ip=? AND zeit>?").bind(ip, seit).first();
  if (n && n.n >= 8) return { ok: false, status: 429, fehler: "Zu viele Versuche. Bitte 15 Minuten warten." };
  const a = new TextEncoder().encode(String(passwort || ""));
  const b = new TextEncoder().encode(env.APP_PASSWORT);
  let gleich = a.length === b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) gleich = gleich && a[i] === b[i];
  if (!gleich) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO anmeldeversuche VALUES (?,?)").bind(ip, Date.now()),
      env.DB.prepare("DELETE FROM anmeldeversuche WHERE zeit<?").bind(seit),
    ]);
    return { ok: false, status: 401, fehler: "Passwort falsch." };
  }
  return { ok: true };
}

async function login(request, env) {
  const { passwort } = await request.json().catch(() => ({}));
  const p = await passwortPruefen(request, env, passwort);
  if (!p.ok) return json({ fehler: p.fehler }, p.status);
  const ablauf = String(Date.now() + SITZUNG_TAGE * 864e5);
  const sig = b64(await crypto.subtle.sign("HMAC", await schluessel(env), new TextEncoder().encode(ablauf)));
  const token = `${ablauf}.${sig}`;
  return json({ ok: true, token, gueltig_bis: new Date(Number(ablauf)).toISOString() }, 200,
    { "Set-Cookie": cookie(token, SITZUNG_TAGE * 86400) });
}

// ---------------------------------------------------------------------
//  Google Kalender (nur lesen) über die private iCal-Adresse.
//  Adresse: Secret GKAL_URL in Cloudflare oder Einstellung "gkal_url" (mehrere durch Zeilenumbruch).
//  Liefert Termine von 60 Tagen zurück bis 400 Tage voraus, 15 Minuten zwischengespeichert.
// ---------------------------------------------------------------------
let gkCache = null;
async function googleKalender(env, neu) {
  let quelle = env.GKAL_URL || "";
  if (!quelle) { const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='gkal_url'").first(); quelle = (r && r.wert) || ""; }
  const urls = quelle.split(/\s+/).map((u) => u.trim().replace(/^webcal:/, "https:")).filter((u) => /^https:\/\//.test(u));
  if (!urls.length) return { eingerichtet: false, termine: [] };
  if (!neu && gkCache && gkCache.quelle === quelle && Date.now() - gkCache.zeit < 15 * 60e3) return gkCache.daten;
  const von = new Date(Date.now() - 60 * 864e5), bis = new Date(Date.now() + 400 * 864e5);
  const termine = [], fehler = [], kalender = [];
  for (const [k, u] of urls.entries()) {
    kalender.push({ name: "Kalender " + (k + 1) });
    try {
      const r = await fetch(u, { headers: { "User-Agent": "Auftragsmanager" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const text = await r.text();
      const n = /^X-WR-CALNAME:(.*)$/m.exec(text);
      if (n && n[1].trim()) kalender[k].name = icsText(n[1].trim());
      termine.push(...icsTermine(text, von, bis).map((t) => ({ ...t, k })));
    } catch (e) { kalender[k].fehler = true; fehler.push(kalender[k].name + ": " + String(e.message || e)); }
  }
  termine.sort((a, b) => a.beginn.localeCompare(b.beginn));
  const daten = { eingerichtet: true, termine, kalender, fehler, stand: jetzt() };
  if (!fehler.length) gkCache = { quelle, zeit: Date.now(), daten };
  return daten;
}

function icsTermine(text, von, bis) {
  const zeilen = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const ereignisse = [];
  let e = null;
  for (const z of zeilen) {
    if (z === "BEGIN:VEVENT") { e = { exdate: [] }; continue; }
    if (z === "END:VEVENT") { if (e) ereignisse.push(e); e = null; continue; }
    if (!e) continue;
    const i = z.indexOf(":"); if (i < 0) continue;
    const kopf = z.slice(0, i), wert = z.slice(i + 1);
    const [name, ...par] = kopf.split(";");
    const p = Object.fromEntries(par.map((x) => x.split("=")));
    if (name === "SUMMARY") e.titel = icsText(wert);
    else if (name === "LOCATION") e.ort = icsText(wert);
    else if (name === "DTSTART") e.start = icsZeit(wert, p);
    else if (name === "DTEND") e.ende = icsZeit(wert, p);
    else if (name === "RRULE") e.rrule = Object.fromEntries(wert.split(";").map((x) => x.split("=")));
    else if (name === "EXDATE") wert.split(",").forEach((w) => { const d = icsZeit(w, p); if (d) e.exdate.push(d.datum.getTime()); });
    else if (name === "RECURRENCE-ID") e.rid = icsZeit(wert, p);
    else if (name === "UID") e.uid = wert;
    else if (name === "STATUS") e.status = wert;
  }
  // Einzeln geänderte Termine einer Serie ersetzen den Serientermin an diesem Tag
  const ersetzt = new Set(ereignisse.filter((x) => x.rid).map((x) => x.uid + "|" + x.rid.datum.getTime()));
  const aus = [];
  for (const x of ereignisse) {
    if (!x.start || x.status === "CANCELLED") continue;
    const dauer = x.ende ? x.ende.datum - x.start.datum : (x.start.ganztag ? 864e5 : 0);
    const einzel = (d) => {
      if (x.exdate.includes(d.getTime()) || (!x.rid && ersetzt.has(x.uid + "|" + d.getTime()))) return;
      const ende = new Date(d.getTime() + dauer);
      if (ende < von || d > bis) return;
      aus.push({ titel: x.titel || "(ohne Titel)", ort: x.ort || "", ganztag: x.start.ganztag,
        beginn: x.start.ganztag ? tagIso(d) : d.toISOString(), ende: x.start.ganztag ? tagIso(new Date(ende.getTime() - 1)) : ende.toISOString() });
    };
    if (!x.rrule || x.rid) { einzel(x.start.datum); continue; }
    const r = x.rrule, frq = r.FREQ, iv = +(r.INTERVAL || 1), anzahl = r.COUNT ? +r.COUNT : Infinity;
    const bisSerie = r.UNTIL ? icsZeit(r.UNTIL, {}).datum : bis;
    const tage = r.BYDAY ? r.BYDAY.split(",").map((t) => ["SU", "MO", "TU", "WE", "TH", "FR", "SA"].indexOf(t.slice(-2))) : null;
    let n = 0;
    const s0 = x.start.datum;
    for (let k = 0; k < 3000 && n < anzahl; k++) {
      let kandidaten = [];
      const basis = new Date(s0);
      if (frq === "DAILY") basis.setUTCDate(s0.getUTCDate() + k * iv), kandidaten = [basis];
      else if (frq === "WEEKLY") {
        basis.setUTCDate(s0.getUTCDate() + k * 7 * iv);
        if (tage) { const mo = new Date(basis); mo.setUTCDate(basis.getUTCDate() - ((basis.getUTCDay() + 6) % 7));
          kandidaten = tage.map((t) => { const d = new Date(mo); d.setUTCDate(mo.getUTCDate() + ((t + 6) % 7)); return d; }).sort((a, b) => a - b); }
        else kandidaten = [basis];
      } else if (frq === "MONTHLY") { basis.setUTCMonth(s0.getUTCMonth() + k * iv); if (basis.getUTCDate() === s0.getUTCDate()) kandidaten = [basis]; }
      else if (frq === "YEARLY") { basis.setUTCFullYear(s0.getUTCFullYear() + k * iv); kandidaten = [basis]; }
      else { einzel(s0); break; }
      let ende = false;
      for (const d of kandidaten) {
        if (d < s0) continue;
        if (d > bisSerie || d > bis || n >= anzahl) { ende = true; break; }
        n++; einzel(d);
      }
      if (ende) break;
    }
  }
  return aus;
}
const icsText = (t) => t.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
const tagIso = (d) => d.toISOString().slice(0, 10);
// Zeit lesen. Ganztägig: Datum um 00:00 UTC. Mit TZID: als Europe/Berlin-Ortszeit gelesen (Mos Kalender).
function icsZeit(w, p) {
  const m = String(w).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return null;
  if (!m[4] || p.VALUE === "DATE") return { ganztag: true, datum: new Date(Date.UTC(+m[1], m[2] - 1, +m[3])) };
  const utc = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (m[7]) return { ganztag: false, datum: new Date(utc) };
  return { ganztag: false, datum: new Date(utc - berlinVersatz(utc)) };
}
function berlinVersatz(utc) {
  // Versatz Europe/Berlin zu UTC in ms (MEZ +1 h, MESZ +2 h)
  const t = new Date(utc), f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(t);
  const g = Object.fromEntries(f.map((x) => [x.type, x.value]));
  return Date.UTC(+g.year, g.month - 1, +g.day, +g.hour % 24, +g.minute, +g.second) - utc;
}
