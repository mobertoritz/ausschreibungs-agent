// Wird beim Deploy ausgeführt (Build command: node bauen.mjs).
// Kopiert den Heizlast-Rechenkern nach public/heizlast-kern/.
// Legt die Bausteine fürs CAD (DWG, PDF) nach public/cad-bausteine/.
// Lädt die Postleitzahlen von GeoNames (CC BY 4.0) und schreibt public/plz.json
// für Umkreis-Filter und Entfernungen. Schlägt das fehl, läuft die App ohne.
import fs from "node:fs";
import zlib from "node:zlib";
import { cadBausteineKopieren } from "./cad-bausteine.mjs";

// Heizlast-Rechenkern auch für den Browser bereitstellen (gleicher Code wie im Worker, Live-Rechnung)
fs.mkdirSync(new URL("./public/heizlast-kern/", import.meta.url), { recursive: true });
for (const d of ["rechnen.js", "parameter.js", "heizflaechen.js"])
  fs.copyFileSync(new URL("./src/heizlast/" + d, import.meta.url), new URL("./public/heizlast-kern/" + d, import.meta.url));
console.log("heizlast-kern: Rechenkern kopiert");

// Fehlen sie, soll trotzdem der Rest der App online gehen
try { console.log("cad-bausteine:", cadBausteineKopieren(), "Dateien kopiert"); }
catch (e) { console.warn("cad-bausteine: nicht kopiert,", e.message); }

const ZIEL = new URL("./public/plz.json", import.meta.url);
try {
  const r = await fetch("https://download.geonames.org/export/zip/DE.zip");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  const text = entpacke(buf, "DE.txt").toString("utf8");
  const plz = {};
  for (const z of text.split("\n")) {
    const f = z.split("\t");
    if (f.length < 11 || !/^\d{5}$/.test(f[1]) || plz[f[1]]) continue;
    plz[f[1]] = [Math.round(+f[9] * 1e4) / 1e4, Math.round(+f[10] * 1e4) / 1e4, f[2], f[3]];
  }
  fs.writeFileSync(ZIEL, JSON.stringify(plz));
  console.log("plz.json:", Object.keys(plz).length, "Postleitzahlen");
} catch (e) {
  console.log("Postleitzahlen nicht geladen (App läuft trotzdem):", e.message);
  if (!fs.existsSync(ZIEL)) fs.writeFileSync(ZIEL, "{}");
}

function entpacke(buf, name) {
  // Zentrales Verzeichnis lesen und die gesuchte Datei entpacken
  const ende = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(ende + 16);
  const n = buf.readUInt16LE(ende + 10);
  for (let i = 0; i < n; i++) {
    const methode = buf.readUInt16LE(p + 10), groesse = buf.readUInt32LE(p + 20);
    const lName = buf.readUInt16LE(p + 28), lExtra = buf.readUInt16LE(p + 30), lKomm = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const dateiname = buf.toString("utf8", p + 46, p + 46 + lName);
    if (dateiname === name) {
      const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
      const daten = buf.subarray(start, start + groesse);
      return methode === 0 ? daten : zlib.inflateRawSync(daten);
    }
    p += 46 + lName + lExtra + lKomm;
  }
  throw new Error(name + " nicht im ZIP");
}
