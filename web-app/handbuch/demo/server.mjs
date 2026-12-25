// Auftragsmanager mit erfundenen Beispieldaten für die Bilder im Handbuch.
//   node handbuch/demo/server.mjs [Port]      Passwort: beispiel
// Der Code der App ist der echte. Nachgebaut sind nur Datenbank (im Speicher), Uhr, Postfach und die KI-Antworten.
// Es geht nichts ins Internet: jede Mail landet in einer Liste, jeder fremde Aufruf wird hier beantwortet.
import http from "node:http";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { d1 } from "../../test/hilfe/d1.mjs";
import { postfachServer } from "../../test/hilfe/postfach.mjs";

// Uhr: beginnt am 20. November 2026, das Beispiel endet am Donnerstag, 10. Dezember 2026, morgens. Läuft normal weiter und lässt sich vorstellen.
const Echt = Date, START = Echt.parse("2026-11-20T07:40:00Z");
let versatz = START - Echt.now();
globalThis.Date = class extends Echt {
  constructor(...a) { if (a.length) super(...a); else super(Echt.now() + versatz); }
  static now() { return Echt.now() + versatz; }
};
const { TREFFER, OSM, KI_ANTWORT, HAUS_ERFASSUNG } = await import("./daten.mjs");

// Zwei Postfächer: heizlast-profi.de und bimundcad.de
const post = postfachServer(), postBim = postfachServer();
globalThis.__verbinde = (z, o) => (/bim/.test(z.hostname) ? postBim : post).verbinde(z, o);
registerHooks({
  resolve: (s, k, weiter) => (s === "cloudflare:sockets" ? { url: "cf:sockets", shortCircuit: true } : weiter(s, k)),
  load: (u, k, weiter) => (u === "cf:sockets" ? { format: "module", shortCircuit: true, source: "export const connect = (...a) => globalThis.__verbinde(...a);" } : weiter(u, k)),
});

// Nachgestellte Schnittstelle von Claude: liest immer das erfundene Beispielhaus
const ereignisse = (daten) => [["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, usage: { input_tokens: 6000, output_tokens: 1 } } }],
  ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }], ["content_block_delta", { index: 0, delta: { type: "text_delta", text: JSON.stringify(daten) } }],
  ["content_block_stop", { index: 0 }], ["message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 7000 } }], ["message_stop", {}]]
  .map(([t, d]) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`).join("");
const echtesFetch = globalThis.fetch, js = (x) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
globalThis.fetch = async (u, o) => {
  const a = String(u && u.url ? u.url : u);
  if (/api\.anthropic\.com/.test(a)) { await new Promise((r) => setTimeout(r, 400)); return new Response(ereignisse(HAUS_ERFASSUNG), { headers: { "content-type": "text/event-stream" } }); }
  if (/treffer\.json/.test(a)) return js({ stand: "10.12.2026", treffer: TREFFER });
  if (/overpass/.test(a)) return js(OSM(String((o && o.body) || "")));
  if (/127\.0\.0\.1|localhost/.test(a)) return echtesFetch(u, o);
  throw new Error("kein Netz im Handbuch-Beispiel: " + a);
};

const worker = (await import("../../src/index.js")).default;
const hier = new URL("../../public/", import.meta.url), PORT = Number(process.argv[2] || 8801);
const TYP = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", png: "image/png", json: "application/json", webmanifest: "application/manifest+json", pdf: "application/pdf" };
const env = Object.assign(d1(), {
  APP_PASSWORT: "beispiel", ANTHROPIC_API_KEY: "sk-nur-ein-beispiel",
  POST_BENUTZER: "info@heizlast-profi.de", POST_PASSWORT: "x", BIM_POST_BENUTZER: "info@bimundcad.de", BIM_POST_PASSWORT: "x", BIM_POST_IMAP_HOST: "imap.bim.example", BIM_POST_SMTP_HOST: "smtp.bim.example",
  AI: { run: async (modell, e) => KI_ANTWORT(modell, e) },
  ASSETS: { fetch: async (q) => {
    const p = new URL(q.url).pathname;
    const d = new URL("." + (p === "/" ? "/index.html" : p), hier);
    return d.href.startsWith(hier.href) && fs.existsSync(d) && fs.statSync(d).isFile()
      ? new Response(fs.readFileSync(d), { headers: { "content-type": (TYP[d.pathname.split(".").pop()] || "application/octet-stream") + (/png|pdf/.test(d.pathname) ? "" : "; charset=utf-8") } }) : new Response("nicht da", { status: 404 });
  } },
});
let planPdf = null;   // Musterplan als PDF, ersetzt die Platzhalter-Anhänge des nachgebauten Postfachs
const warten = []; const ctx = { waitUntil: (p) => { warten.push(Promise.resolve(p).catch((e) => console.log("Hintergrund:", e.message))); } };
const cron = async (c) => { await worker.scheduled({ cron: c, scheduledTime: Date.now() }, env, ctx); await Promise.all(warten.splice(0)); };

http.createServer(async (q, r) => {
  try {
    const teile = []; for await (const c of q) teile.push(c); const inhalt = Buffer.concat(teile);
    // Steuerung für das Bilder-Skript: Kundenmail kommt an, Uhr vorstellen, Hintergrundlauf, Datenbank
    if (q.url === "/_demo") {
      const x = JSON.parse(inhalt), aus = {};
      if (x.stunden) versatz += x.stunden * 36e5;
      if (x.mail) aus.id = (x.bim ? postBim : post).kommt(x.mail).id;
      if (x.laeufe) for (let i = 0; i < x.laeufe; i++) { await cron("*/10 * * * *"); versatz += 6e5; }
      if (x.morgens) await cron("30 6 * * MON-FRI");
      if ("schluessel" in x) env.ANTHROPIC_API_KEY = x.schluessel ? "sk-nur-ein-beispiel" : "";
      if ("ki" in x) env.AI = x.ki ? { run: async (m, e) => KI_ANTWORT(m, e) } : undefined;
      if (x.sql) aus.zeilen = env.roh.prepare(x.sql).all?.(...(x.werte || []));
      if (x.plan) planPdf = Buffer.from(x.plan, "base64");
      if (x.gesendet) aus.gesendet = [...post.gesendet, ...postBim.gesendet];
      aus.jetzt = Date.now(); r.writeHead(200, { "content-type": "application/json" }); return r.end(JSON.stringify(aus));
    }
    const a = await worker.fetch(new Request(`http://127.0.0.1:${PORT}${q.url}`, { method: q.method, headers: q.headers, body: inhalt.length ? inhalt : undefined }), env, ctx);
    const kopf = Object.fromEntries(a.headers); if (kopf["set-cookie"]) kopf["set-cookie"] = kopf["set-cookie"].replace(" Secure;", "");
    let koerper = Buffer.from(await a.arrayBuffer());
    if (planPdf && koerper.subarray(0, 12).toString() === "%PDF-1.4 xxx") koerper = planPdf;
    if (planPdf && koerper.subarray(0, 26).toString() === '{"daten":"JVBERi0xLjQgeHh4') koerper = Buffer.from(JSON.stringify({ daten: planPdf.toString("base64") }));
    delete kopf["content-length"];
    r.writeHead(a.status, kopf); r.end(koerper);
  } catch (e) { console.log(q.url, e.stack); r.writeHead(500); r.end(JSON.stringify({ fehler: e.message })); }
}).listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}  Passwort: ${env.APP_PASSWORT}`));
