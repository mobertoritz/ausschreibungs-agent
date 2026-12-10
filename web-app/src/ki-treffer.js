// KI-Noten für Treffer in der Web-App nachholen (Cloudflare Workers AI, Bindung "AI").
// Normalerweise bewertet schon der Agent auf GitHub. Hier werden nur Treffer
// bewertet, die noch keine Note haben (z. B. wenn dort die Geheimnisse fehlen).
// Die Logik und die Regeln liegen im Hauptordner: src/ki.js und src/regeln/ki.js
import { kiBewerteListe, kiBindung, kiSchluessel } from "../../src/ki.js";

export async function kiNachholen(env, max = 20) {
  if (!env.AI) return { ok: false, fehler: "KI ist nicht eingerichtet (Bindung AI fehlt in wrangler.jsonc)" };
  const zeilen = (await env.DB.prepare("SELECT id, daten FROM treffer WHERE eigen = 0").all()).results;
  const alle = zeilen.map((z) => ({ id: z.id, t: JSON.parse(z.daten) }));
  const cache = new Map(alle.filter((x) => x.t.ki && x.t.ki.note).map((x) => [kiSchluessel(x.t), x.t.ki]));
  // neueste zuerst
  const ohne = alle.filter((x) => !(x.t.ki && x.t.ki.note)).sort((a, b) => String(b.t.gefunden).localeCompare(String(a.t.gefunden)));
  const stat = await kiBewerteListe(ohne.map((x) => x.t), kiBindung(env.AI), { cache, max });
  const stmts = ohne.filter((x) => x.t.ki).map((x) => env.DB.prepare("UPDATE treffer SET daten = ? WHERE id = ?").bind(JSON.stringify(x.t), x.id));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { ok: true, bewertet: stmts.length, fehler: stat.fehler, letzterFehler: stat.letzterFehler, offen: ohne.length - stmts.length };
}

// Beim Übernehmen aus treffer.json eine schon vorhandene KI-Note behalten
export async function kiNotenBisher(env) {
  const r = await env.DB.prepare("SELECT id, json_extract(daten, '$.ki') AS ki FROM treffer WHERE json_extract(daten, '$.ki') IS NOT NULL").all();
  return new Map(r.results.map((z) => [z.id, JSON.parse(z.ki)]));
}
