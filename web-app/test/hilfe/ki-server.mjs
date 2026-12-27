// Auftragsmanager zum Durchklicken auf dem eigenen Rechner: echter Worker, Datenbank im Speicher, Claude nachgestellt.
//   node test/hilfe/ki-server.mjs [Port]      Anmelden mit dem Passwort „test-passwort“
// Zum Testen: POST /_test { schluessel: false } = ohne Claude-Schlüssel, { claude: "kaputt" | "ueberlastet" | "guthaben" | "leer" | "gut" }
import http from "node:http";
import fs from "node:fs";
import { antwort as skizze } from "./skizze-beispiel.mjs";

const PORT = Number(process.argv[2] || 8799), hier = new URL("../../public/", import.meta.url);
let claude = "gut";
const ROUTING = { medien: [{ medium: "twk", verlegeart: "einzel", reihenfolge: [], wege: [], lage: "wie_regel", grund: "Jeder Anschluss einzeln, damit das Wasser nirgends steht." }], hinweise: ["Bitte die Schachtgröße prüfen."] };
const BLICK = { befunde: [{ text: "Im Technikraum fehlt eine Absperrung vor dem Speicher, bitte ergänzen.", teile: ["G1"] }] };
const LESEN = (b, h) => ({ massstab: "1:100", raeume: [["Wohnen", 0.3, 0.35], ["Küche", 0.7, 0.35], ["Bad", 0.7, 0.7]].map(([name, x, y]) => ({ name, x: b * x, y: h * y, flaeche_m2: null, hoehe_m: 2.5 })), masse: [], oeffnungen: [], fehlende_waende: [], hinweise: ["Nachgestellte Antwort zum Testen."] });

// Sätze aus dem Chat im CAD: ein paar feste Antworten, wie sie die KI geben würde
const CHAT = (t) => {
  const satz = t.split("SATZ DES ANWENDERS:\n").pop(), a = (x) => ({ befehle: [], frage: "", antwort: "", ...x });
  if (/stolper/.test(satz)) return a({ befehle: [{ tun: "rand", raum: "Flur", cm: 5 }] });
  if (/wetter/i.test(satz)) return a({ antwort: "Das weiß ich nicht. Ich helfe dir beim Zeichnen." });
  if (/unsinn/i.test(satz)) return a({ befehle: [{ tun: "rand", raum: "Ballsaal" }] });
  return a({ frage: "Welchen Raum meinst du?" });
};
// Nachgestellte Schnittstelle von Anthropic. Das echte SDK im Worker spricht damit (ANTHROPIC_BASE_URL).
const falsch = http.createServer(async (q, r) => {
  let t = ""; for await (const c of q) t += c;
  const fehler = (st, type, message) => { r.writeHead(st, { "content-type": "application/json" }); r.end(JSON.stringify({ type: "error", error: { type, message } })); };
  if (claude === "ueberlastet") return fehler(529, "overloaded_error", "Overloaded");
  if (claude === "guthaben") return fehler(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.");
  const b = JSON.parse(t), bild = JSON.stringify(b.messages).match(/ist (\d+) Bildpunkte breit und (\d+)/);
  const text = claude === "kaputt" ? "{ kaputt" : JSON.stringify(/Übertrage die Handzeichnung/.test(t) ? (claude === "leer" ? { leitungen: [], gegenstaende: [], straenge: [], notizen: [], hinweise: [], unlesbar: false } : skizze(+bild[1], +bild[2])) : /SATZ DES ANWENDERS/.test(t) ? CHAT(b.messages[0].content) : /GESCHOSS/.test(t) && /"befunde"/.test(t) ? BLICK : bild ? LESEN(+bild[1], +bild[2]) : ROUTING);
  r.writeHead(200, { "content-type": "text/event-stream" });
  const s = (type, x) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`);
  s("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 6000, output_tokens: 1 } } });
  s("content_block_start", { index: 0, content_block: { type: "text", text: "" } }); s("content_block_delta", { index: 0, delta: { type: "text_delta", text } }); s("content_block_stop", { index: 0 });
  s("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 3000 } }); s("message_stop", {}); r.end();
});
await new Promise((ok) => falsch.listen(0, "127.0.0.1", ok));
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${falsch.address().port}`;

const { worker, umgebung } = await import("./worker.mjs");
const TYP = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", png: "image/png", json: "application/json", webmanifest: "application/manifest+json" };
const env = umgebung({ ANTHROPIC_API_KEY: "sk-nur-ein-test", ASSETS: { fetch: async (q) => {
  const p = new URL(q.url).pathname, d = new URL("." + (p === "/" ? "/index.html" : p), hier);
  return d.href.startsWith(hier.href) && fs.existsSync(d) && fs.statSync(d).isFile() ? new Response(fs.readFileSync(d), { headers: { "content-type": (TYP[d.pathname.split(".").pop()] || "application/octet-stream") + "; charset=utf-8" } }) : new Response("Nicht gefunden", { status: 404 });
} } });
http.createServer(async (q, r) => {
  const teile = []; for await (const c of q) teile.push(c); const inhalt = Buffer.concat(teile);
  if (q.url === "/_test") { const x = JSON.parse(inhalt); if ("schluessel" in x) env.ANTHROPIC_API_KEY = x.schluessel ? "sk-nur-ein-test" : ""; if (x.claude) claude = x.claude; if (x.sql) env.roh.exec(x.sql); return r.end("{}"); }
  const a = await worker.fetch(new Request(`http://127.0.0.1:${PORT}${q.url}`, { method: q.method, headers: q.headers, body: inhalt.length ? inhalt : undefined }), env, { waitUntil: (p) => p.catch?.(() => {}) });
  const kopf = Object.fromEntries(a.headers); if (kopf["set-cookie"]) kopf["set-cookie"] = kopf["set-cookie"].replace(" Secure;", ""); // hier ohne https
  r.writeHead(a.status, kopf); r.end(Buffer.from(await a.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}  Passwort: ${env.APP_PASSWORT}`));
