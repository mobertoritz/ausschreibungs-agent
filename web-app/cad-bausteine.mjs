// Fremde Bausteine fürs CAD aus node_modules in einen Ordner legen, samt Lizenztexten.
//   acad-ts (MIT): DWG und DXF lesen und schreiben.  pdf.js (Apache-2.0): PDF lesen.
// Wird von bauen.mjs aufgerufen (public/cad-bausteine/). Einzeln: node cad-bausteine.mjs [zielordner]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DATEIEN = {
  "acad-ts.js": "@node-projects/acad-ts/dist/index-min.js", "acad-ts.LICENSE.txt": "@node-projects/acad-ts/LICENSE",
  "pdf.min.mjs": "pdfjs-dist/build/pdf.min.mjs", "pdf.worker.min.mjs": "pdfjs-dist/build/pdf.worker.min.mjs", "pdf.LICENSE.txt": "pdfjs-dist/LICENSE",
};
export function cadBausteineKopieren(ziel = new URL("./public/cad-bausteine/", import.meta.url)) {
  fs.mkdirSync(ziel, { recursive: true });
  for (const [neu, quelle] of Object.entries(DATEIEN)) fs.copyFileSync(new URL("./node_modules/" + quelle, import.meta.url), new URL(neu, ziel));
  return Object.keys(DATEIEN).length;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const z = process.argv[2] ? pathToFileURL(path.resolve(process.argv[2]) + path.sep) : undefined;
  console.log("cad-bausteine:", cadBausteineKopieren(z), "Dateien kopiert");
}
