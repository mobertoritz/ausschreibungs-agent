// Startet den Agenten auf GitHub Actions (oder auf jedem PC mit Node.js 22).
//   node scripts/run.mjs            -> echter Lauf: Mail + Liste "gesehen" speichern
//   node scripts/run.mjs vorschau   -> nur vorschau.html schreiben, keine Mail
import fs from "node:fs";
import path from "node:path";
import { lauf } from "../src/worker.js";

const DATEI = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "daten", "gesehen.json");

// Ersatz für den Cloudflare-KV-Speicher: eine JSON-Datei im Repository
const SEEN = {
  async get() {
    try { return JSON.parse(fs.readFileSync(DATEI, "utf8")); } catch { return null; }
  },
  async put(_k, wert) {
    fs.mkdirSync(path.dirname(DATEI), { recursive: true });
    fs.writeFileSync(DATEI, JSON.stringify(JSON.parse(wert), null, 0) + "\n");
  },
};

const vorschau = process.argv[2] === "vorschau";
const env = { ...process.env, SEEN };
if (!vorschau && (!env.RESEND_API_KEY || !env.MAIL_AN)) {
  console.error("Es fehlen die Geheimnisse RESEND_API_KEY und/oder MAIL_AN (siehe README).");
  process.exit(1);
}

const r = await lauf(env, { senden: !vorschau, speichern: !vorschau });
fs.writeFileSync("vorschau.html", `<!doctype html><meta charset="utf-8">${r.html}`);
console.log("\n" + r.protokoll.join("\n"));
// Trefferliste ins Protokoll schreiben (zum Nachsehen auf GitHub unter "Agent starten")
for (const [profil, liste] of Object.entries(r.treffer)) {
  console.log(`\n--- Treffer ${profil} (${liste.length}) ---`);
  for (const t of liste) console.log(`${String(t.punkte).padStart(3)} | ${t.art} | ${t.titel.slice(0, 100)} | ${(t.auftraggeber || "").slice(0, 50)} | ${t.gruende.join(", ").slice(0, 140)}`);
}
console.log(`\nNeue Treffer: ${r.anzahl}. ${r.mailStatus}`);
if (/FEHLER/.test(r.mailStatus)) process.exit(1);
