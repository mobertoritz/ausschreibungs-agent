// Der echte Worker (src/index.js) in Node: Datenbank im Speicher, cloudflare:sockets und statische Dateien nachgestellt
import { registerHooks } from "node:module";
import { d1 } from "./d1.mjs";

registerHooks({
  resolve: (s, k, weiter) => (s === "cloudflare:sockets" ? { url: "cf:sockets", shortCircuit: true } : weiter(s, k)),
  load: (u, k, weiter) => (u === "cf:sockets" ? { format: "module", shortCircuit: true, source: "export const connect = () => { throw new Error('kein Netz im Test'); };" } : weiter(u, k)),
});
export const worker = (await import("../../src/index.js")).default;

export const ORIGIN = "https://app.example";
// Der Worker legt seine Tabellen nur einmal je Start an. Deshalb hier einmal anlegen lassen und für jede Umgebung übernehmen.
const vorlage = d1(); await worker.fetch(new Request(ORIGIN + "/api/sitzung"), vorlage, {});
const TABELLEN = vorlage.roh.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type='index'").all().map((x) => x.sql);
export function umgebung(mehr = {}) {
  const env = Object.assign(d1(TABELLEN), { APP_PASSWORT: "test-passwort", ASSETS: { fetch: async () => new Response("Seite") } }, mehr);
  env.ruf = async (pfad, m = "GET", daten, token) => {
    const r = await worker.fetch(new Request(ORIGIN + pfad, { method: m, headers: { "content-type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: daten === undefined ? undefined : JSON.stringify(daten) }), env, { waitUntil() {} });
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* kein JSON */ }
    return { status: r.status, text, j };
  };
  env.anmelden = async () => (await env.ruf("/api/login", "POST", { passwort: env.APP_PASSWORT })).j.token;
  return env;
}
