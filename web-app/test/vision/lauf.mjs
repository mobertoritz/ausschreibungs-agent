// Testlauf gegen Cloudflare Workers AI (in GitHub Actions, Geheimnisse
// CF_ACCOUNT_ID + CF_AI_TOKEN). Nur der ERFUNDENE Testplan wird gesendet.
// Ergebnis als Hinweise (::notice) am Commit und in test/vision/ergebnis.json.
import fs from "node:fs";
import path from "node:path";
import { grundrissAuslesenFrei, FREIE_MODELLE } from "../../src/heizlast/erfassen-frei.js";
import { bewerten } from "../../src/heizlast/vision-test.js";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const { CF_ACCOUNT_ID, CF_AI_TOKEN } = process.env;
if (!CF_ACCOUNT_ID || !CF_AI_TOKEN) { console.log("::warning::CF_ACCOUNT_ID/CF_AI_TOKEN fehlen"); process.exit(0); }
const ai = async (modell, body) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID.trim()}/ai/run/${modell}`, {
    method: "POST", headers: { Authorization: `Bearer ${CF_AI_TOKEN.trim()}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.success === false) throw new Error(`HTTP ${res.status}: ${(d.errors || []).map((e) => e.message).join("; ")}`);
  return d.result;
};
const wahrheit = JSON.parse(fs.readFileSync(path.join(DIR, "../../public/heizlast-test/wahrheit.json"), "utf8"));
const bild = { name: "testplan-eg.png", typ: "image/png", daten: fs.readFileSync(path.join(DIR, "../../public/heizlast-test/testplan-eg.png")).toString("base64") };
const modelle = (process.env.MODELLE || Object.keys(FREIE_MODELLE).join(",")).split(",");
const ergebnis = {};
for (const m of modelle) {
  const t0 = Date.now();
  try {
    const r = await grundrissAuslesenFrei(ai, m, [bild], { hinweis: "Keller unbeheizt" });
    const z = bewerten(r.daten, wahrheit);
    ergebnis[m] = { sekunden: Math.round((Date.now() - t0) / 1000), verbrauch: r.verbrauch, gesamt: z.gesamt, kurz: z.kurz, details: z.details, roh: r.daten };
    console.log(`::notice title=${m}::${z.gesamt}% · ${z.kurz} · ${ergebnis[m].sekunden}s · Tokens ${JSON.stringify(r.verbrauch)}`);
    console.log(z.details.join("\n"));
  } catch (e) {
    ergebnis[m] = { fehler: String(e.message || e) };
    console.log(`::warning title=${m}::${String(e.message || e).slice(0, 300)}`);
  }
}
fs.writeFileSync(path.join(DIR, "ergebnis.json"), JSON.stringify(ergebnis, null, 1));
