// Lässt die Szenen laufen (Aufruf über bilder.sh). Jede Szene klickt Anleitungen nach, prüft das Ergebnis und macht die Bilder.
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ende, stand } from "./helfer.mjs";

const ORT = join(dirname(fileURLToPath(import.meta.url)), "szenen"), wahl = process.argv.slice(2), schlecht = [];
for (const d of readdirSync(ORT).filter((x) => x.endsWith(".mjs") && (!wahl.length || wahl.some((w) => x.includes(w)))).sort()) {
  console.log(d); try { await (await import(join(ORT, d))).default(); } catch (e) { schlecht.push(d); console.log("  FEHLER " + e.message); }
}
await ende();
console.log(`${stand()} Schritte geprüft, ${schlecht.length ? "Fehler in: " + schlecht.join(", ") : "alles in Ordnung"}`); process.exit(schlecht.length ? 1 : 0);
