// Startet den Agenten auf GitHub Actions (oder auf jedem PC mit Node.js 22).
//   node scripts/run.mjs            -> echter Lauf: Mail + Liste "gesehen" speichern
//   node scripts/run.mjs vorschau   -> nur vorschau.html schreiben, keine Mail
//   node scripts/run.mjs nachladen  -> keine Mail; alle aktuellen Treffer (auch schon
//                                      gemeldete) in daten/treffer.json für die Desktop-App
import fs from "node:fs";
import path from "node:path";
import { lauf, trefferFuerApp } from "../src/worker.js";
import { GEMEINSAM } from "../src/regeln/gemeinsam.js";
import { kiRest, kiSchluessel, kiBewerteListe } from "../src/ki.js";
import { KI } from "../src/regeln/ki.js";
// Kontakt-Mails nur verschlüsselt ins öffentliche Repo (Schlüssel: Secret TREFFER_SCHLUESSEL, siehe Datei)
import { trefferVerbergen } from "../web-app/src/treffer-geheim.js";

const DATEN = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "daten");
const DATEI = path.join(DATEN, "gesehen.json");
const TREFFER = path.join(DATEN, "treffer.json");
const TREFFER_TAGE = 45; // so lange bleiben Treffer in treffer.json (die App speichert sie dauerhaft)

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

const modus = process.argv[2] || "senden";
const vorschau = modus === "vorschau";
const nachladen = modus === "nachladen";
const env = { ...process.env, SEEN };

// KI-Vorsortierung: nur wenn die Cloudflare-Geheimnisse eingetragen sind (README, Abschnitt KI)
let altTreffer = [];
try { altTreffer = JSON.parse(fs.readFileSync(TREFFER, "utf8")).treffer || []; } catch {}
if (env.CF_ACCOUNT_ID && env.CF_AI_TOKEN && env.KI !== "aus") {
  env.KI = kiRest(env.CF_ACCOUNT_ID.trim(), env.CF_AI_TOKEN.trim());
  // schon bewertete Treffer nicht nochmal fragen (spart Kontingent)
  env.KI_CACHE = new Map(altTreffer.filter((t) => t.ki && t.ki.note).map((t) => [kiSchluessel(t), t.ki]));
} else {
  delete env.KI;
}
if (modus === "senden" && (!env.RESEND_API_KEY || !env.MAIL_AN)) {
  console.error("Es fehlen die Geheimnisse RESEND_API_KEY und/oder MAIL_AN (siehe README).");
  process.exit(1);
}

const r = nachladen
  ? await lauf(env, { senden: false, speichern: false, alleNeu: true })
  : await lauf(env, { senden: !vorschau, speichern: !vorschau });

// Treffer für die Desktop-App in daten/treffer.json ergänzen (nur öffentliche Angaben)
if (!vorschau && (nachladen || !/FEHLER/.test(r.mailStatus))) {
  const heute = new Date().toISOString().slice(0, 10);
  const grenze = new Date(Date.now() - TREFFER_TAGE * 864e5).toISOString().slice(0, 10);
  const alt = altTreffer;
  // nur Arten, die gerade gewünscht sind (gemeinsam.js → arten)
  const arten = GEMEINSAM.arten || [];
  const map = new Map(alt.filter((t) => t.gefunden >= grenze && (!arten.length || arten.includes(t.art))).map((t) => [t.id, t]));
  for (const t of trefferFuerApp(r, heute)) {
    const vorher = map.get(t.id);
    map.set(t.id, vorher ? { ...t, gefunden: vorher.gefunden, ...(!t.ki && vorher.ki ? { ki: vorher.ki } : {}) } : t);
  }
  // ältere Treffer ohne KI-Note nachträglich bewerten (begrenzt, Rest beim nächsten Lauf)
  if (env.KI) {
    const ohne = [...map.values()].filter((t) => !(t.ki && t.ki.note));
    const rest = KI.maxProLauf - ((r.kiStat && r.kiStat.bewertet) || 0);
    if (ohne.length && rest > 0) {
      const s = await kiBewerteListe(ohne, env.KI, { cache: env.KI_CACHE, heute, max: rest });
      console.log(`KI: ${s.bewertet} ältere Treffer nachbewertet${s.uebersprungen ? `, ${s.uebersprungen} beim nächsten Lauf` : ""}${s.fehler ? `, Fehler: ${s.letzterFehler}` : ""}`);
    }
  }
  const sortiert = [...map.values()].sort((a, b) => (b.gefunden + String(b.punkte).padStart(4, "0")).localeCompare(a.gefunden + String(a.punkte).padStart(4, "0")));
  const liste = [];
  for (const t of sortiert) liste.push(await trefferVerbergen(t, env.TREFFER_SCHLUESSEL));
  fs.writeFileSync(TREFFER, JSON.stringify({ stand: new Date().toISOString(), treffer: liste }, null, 1) + "\n");
  console.log(`treffer.json: ${liste.length} Treffer gespeichert.`);
}
fs.writeFileSync("vorschau.html", `<!doctype html><meta charset="utf-8">${r.html}`);
console.log("\n" + r.protokoll.join("\n"));
// Trefferliste ins Protokoll schreiben (zum Nachsehen auf GitHub unter "Agent starten")
for (const [profil, liste] of Object.entries(r.treffer)) {
  console.log(`\n--- Treffer ${profil} (${liste.length}) ---`);
  for (const t of liste) console.log(`${String(t.punkte).padStart(3)} | KI ${t.ki ? t.ki.note + " " + t.ki.fachgebiet : "-"} | ${t.art} | ${t.quelle} | ${t.kategorie} | ${t.titel.slice(0, 100)} | ${(t.gewinner || t.auftraggeber || "").slice(0, 50)} | ${t.gruende.join(", ").slice(0, 140)}`);
}
console.log(`\nNeue Treffer: ${r.anzahl}. ${r.mailStatus}`);
if (/FEHLER/.test(r.mailStatus)) process.exit(1);
