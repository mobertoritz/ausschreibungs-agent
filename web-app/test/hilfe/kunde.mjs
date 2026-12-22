// Ein ganzer Heizlast-Auftrag im Kleinen: Datenbank, Postfach, Uhr und KI sind nachgebaut, der Code dazwischen ist der echte.
// Damit lassen sich erfundene Kunden von der ersten Mail bis zur Zahlung durchspielen (test/heizlast-szenarien.test.mjs).
import { mock } from "node:test";
import { d1, EINSTELLUNGEN, BUCHUNGEN } from "./d1.mjs";
import { postfachServer } from "./postfach.mjs";
import { ANFRAGE_SCHEMA, anfragenApi, postAbholen, unterlagenErkennen, STANDARD_REGELN } from "../../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN, agentApi, agentSchritt } from "../../src/agent.js";
import { HEIZLAST_SCHEMA, heizlastApi } from "../../src/heizlast/api.js";
import { DRIVE_SCHEMA } from "../../src/drive.js";
import { KUNDENLINK_SCHEMA, kundenApi } from "../../src/kundenlink.js";
import { VORGANG_SCHEMA, vorgaengeApi } from "../../src/vorgaenge.js";
import { ABLAUF_SPALTEN, ablaufApi } from "../../src/ablauf.js";
import { grundinfosApi } from "../../src/grundinfos.js";
import { autopilotLauf } from "../../src/autopilot.js";
import { BEISPIEL_ERFASSUNG } from "../../src/heizlast/beispiel.js";

const TABELLEN = [EINSTELLUNGEN, BUCHUNGEN,
  `CREATE TABLE treffer (id TEXT PRIMARY KEY, daten TEXT NOT NULL, gefunden TEXT, eigen INTEGER DEFAULT 0)`,
  `CREATE TABLE bearbeitung (id TEXT PRIMARY KEY, status TEXT DEFAULT 'Neu', notiz TEXT DEFAULT '', grund TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', gelesen INTEGER DEFAULT 0, auftragswert TEXT DEFAULT '', verlauf TEXT DEFAULT '[]', geaendert TEXT)`,
  `CREATE TABLE aufgaben (id TEXT PRIMARY KEY, titel TEXT DEFAULT '', notiz TEXT DEFAULT '', projekt TEXT DEFAULT '', faellig TEXT DEFAULT '', prioritaet INTEGER DEFAULT 4, wiederholung TEXT DEFAULT '', erledigt INTEGER DEFAULT 0, erledigt_am TEXT DEFAULT '', bezug TEXT DEFAULT '', reihenfolge REAL DEFAULT 0, angelegt TEXT, geaendert TEXT)`,
  `CREATE TABLE zeiten (id TEXT PRIMARY KEY, beginn TEXT DEFAULT '', ende TEXT DEFAULT '', minuten REAL DEFAULT 0, projekt TEXT DEFAULT '', beschreibung TEXT DEFAULT '', bezug TEXT DEFAULT '', bereich TEXT DEFAULT 'planung', stundensatz REAL DEFAULT 0, abgerechnet TEXT DEFAULT '', angelegt TEXT, geaendert TEXT)`,
  ANFRAGE_SCHEMA, VORGANG_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA, KUNDENLINK_SCHEMA, ...AGENT_SPALTEN];

const TAG = 864e5, MINUTE = 6e4;
export const js = (t) => JSON.parse(t || "{}");
// Text einer gesendeten Mail lesbar machen (Kopf und erster Teil)
export const mailText = (roh) => {
  const t = String(roh).replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return Buffer.from(t, "latin1").toString("utf8");
};

// Antwort von Claude auf einen Plan (als Datenstrom, wie die echte Schnittstelle)
function claudeAntwort(daten) {
  const e = [["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }], ["content_block_delta", { index: 0, delta: { type: "text_delta", text: JSON.stringify(daten) } }],
    ["content_block_stop", { index: 0 }], ["message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 10 } }], ["message_stop", {}]];
  return new Response(e.map(([t, d]) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}

// ki: "ohne" = Workers AI aus (Entwurf aus festen Regeln), sonst eine Funktion (Mailtext) → Felder der KI-Antwort
export async function spielfeld({ ki = "ohne", start = "2027-01-11T09:00:00Z", link = false, plan = BEISPIEL_ERFASSUNG } = {}) {
  mock.timers.enable({ apis: ["Date"], now: new Date(start) });
  const env = d1(TABELLEN);
  for (const s of ABLAUF_SPALTEN) { try { env.roh.exec(s); } catch (e) { /* schon da */ } }
  env.roh.exec("INSERT INTO einstellungen VALUES ('sig_name','Moritz Eisbach'),('sig_tel','01525 0000000')");
  if (link) env.roh.exec("INSERT INTO einstellungen VALUES ('kundenlink_an','1')"); // Hauptweg ist nur E-Mail, der Link ist ab Werk aus
  Object.assign(env, { POST_BENUTZER: "info@heizlast-profi.de", POST_PASSWORT: "x", ANTHROPIC_API_KEY: "test" });
  const echtesFetch = globalThis.fetch;
  let planJetzt = plan;
  globalThis.fetch = async (u) => {
    if (!/api\.anthropic\.com/.test(String(u && u.url ? u.url : u))) throw new Error("kein Netz im Test");
    if (planJetzt instanceof Error) throw planJetzt;
    return claudeAntwort(planJetzt);
  };
  if (ki !== "ohne") env.AI = { run: async (modell, { messages }) => {
    const frage = messages[messages.length - 1].content, text = frage.split("\nText:\n")[1] || "";
    const anhaenge = ((frage.match(/^Anhänge: (.*)$/m) || [])[1] || "").split(", ").filter((x) => x && x !== "keine");
    const unterlagen = unterlagenErkennen({ text, anhaenge }, STANDARD_REGELN.pflicht, {}).map(({ name, status }) => ({ name, status }));
    const e = { art: "anfrage", passt: "ja", grund: "", zusammenfassung: "Kunde möchte eine Heizlastberechnung.", angaben: {}, unterlagen, antwort_betreff: "Re: Heizlast", ...ki(text, frage) };
    if (e.antwort_text === undefined) e.antwort_text = `Guten Tag,\n\nvielen Dank für Ihre Nachricht.\n\nDamit ich starten kann, fehlt mir noch:\n${e.unterlagen.filter((u) => u.status !== "vorhanden").map((u) => "- " + u.name).join("\n")}\n\nViele Grüße\nMoritz Eisbach`;
    return { response: e };
  } };
  const post = postfachServer();
  const V = post.verbinde;
  await ablaufApi(env, "/firma", "PUT", { name: "Moritz Eisbach", steuernummer: "123/456/78901", iban: "DE02120300000000202051" });
  const eine = (sql, ...a) => env.roh.prepare(sql).get(...a), alle = (sql, ...a) => env.roh.prepare(sql).all(...a);
  const uhr = (ms) => mock.timers.setTime(Date.now() + ms);
  const url = (p) => new URL("https://app/api" + p);
  const S = {
    env, post, eine, alle,
    ende() { mock.timers.reset(); globalThis.fetch = echtesFetch; },
    planWird(p) { planJetzt = p; },
    // Uhr vorstellen; der Hintergrund-Lauf der App läuft dabei mit
    async warten(tage) { uhr(tage * TAG); await autopilotLauf(env); },
    // Kunde schreibt eine Mail; gibt die gespeicherte Anfrage zurück
    async schreibt(von, text, o = {}) {
      uhr(20 * MINUTE);
      const m = post.kommt({ von, text, betreff: "Heizlast", ...o });
      const r = await postAbholen(env, V);
      if (!r.ok) throw new Error(r.fehler);
      for (let i = 0; i < 12; i++) await agentSchritt(env, V);
      await autopilotLauf(env);
      uhr(MINUTE);
      return eine("SELECT * FROM anfragen WHERE message_id=?", m.id);
    },
    freigaben: async () => (await ablaufApi(env, "/autopilot", "GET", null, V)).schritte,
    async frei(art) { return (await S.freigaben()).find((s) => s.art === art); },
    // Mo klickt in „Freigaben“; mail überschreibt den vorgeschlagenen Text
    async klick(art, aktion = "senden", mail = {}) {
      const s = await S.frei(art);
      if (!s) throw new Error(`Keine Freigabe „${art}“ da, nur: ${(await S.freigaben()).map((x) => x.art).join(", ") || "nichts"}`);
      uhr(5 * MINUTE);
      const r = await ablaufApi(env, "/autopilot/ausfuehren", "POST", { ...s, ...(s.mail || {}), ...mail, aktion }, V);
      uhr(MINUTE);
      return r;
    },
    projekt(pid) { const p = eine("SELECT * FROM heizlast_projekte WHERE id=?", pid); return p && { ...p, daten: js(p.daten), agent: js(p.daten).agent || {} }; },
    vorgang(id) { const v = id ? eine("SELECT * FROM vorgaenge WHERE id=?", id) : eine("SELECT * FROM vorgaenge ORDER BY angelegt DESC LIMIT 1"); return v && { ...v, kunde: js(v.kunde), angebot: js(v.angebot), rechnung: js(v.rechnung) }; },
    stand: (pid) => grundinfosApi(env, `/grundinfos/${pid}`, "GET"),
    punkt: (pid, punkt, wert) => grundinfosApi(env, `/grundinfos/${pid}/punkt`, "POST", { punkt, wert }),
    agent: (pfad, m = "GET", b = {}) => agentApi(env, V, `/agent/projekt/${pfad}`, m, b),
    heizlast: (pfad, m = "GET", b = {}) => heizlastApi(env, `/heizlast/${pfad}`, m, b),
    anfragen: (pfad, m, b) => anfragenApi(env, V, pfad, m, b),
    vorgaenge: (pfad, m = "GET", b = {}) => vorgaengeApi(env, V, pfad.split("?")[0], m, b, url(pfad)),
    kunde: (pfad, m = "GET", b = {}) => kundenApi(env, `/kunde/${pfad}`, m, b),
    grundinfos: (pfad, m = "GET", b = {}) => grundinfosApi(env, pfad, m, b, url(pfad)),
    entwurf: (id) => eine("SELECT entwurf_text FROM anfragen WHERE id=?", id).entwurf_text,
    // Ergebnis prüfen und senden, wie Mo es im Heizlast-Projekt tut
    async liefern(pid, b = {}) {
      uhr(30 * MINUTE);
      const { entwurf } = await S.agent(pid);
      const r = await S.agent(`${pid}/ergebnis`, "POST", { ...entwurf, bericht: true, ...b });
      uhr(MINUTE);
      return r;
    },
  };
  return S;
}
