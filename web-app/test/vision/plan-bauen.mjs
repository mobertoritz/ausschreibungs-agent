// Baut einen ERFUNDENEN Test-Grundriss (kein Kundenplan) als PNG und die
// zugehörige Wahrheit (wahrheit.json). Damit wird geprüft, wie gut ein
// kostenloses Bildmodell deutsche Bauzeichnungen abliest.
//   node test/vision/plan-bauen.mjs   (braucht Playwright, nur lokal)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const DIR = path.dirname(new URL(import.meta.url).pathname);
const S = 150, R = 140;              // 1 m = 150 px, Rand
const X = (m) => R + m * S, Y = (m) => R + m * S;
const de = (z, n = 2) => z.toFixed(n).replace(".", ",");

// Räume (lichte Maße), Norden = oben
const RAEUME = [
  { name: "Küche", nutzung: "kueche", x: 0.365, y: 0.365, l: 3.50, b: 3.20, aussen: ["N", "W"] },
  { name: "Wohnen/Essen", nutzung: "wohnen", x: 0.365, y: 3.68, l: 3.50, b: 4.455, aussen: ["W", "S"] },
  { name: "Flur", nutzung: "flur", x: 3.98, y: 0.365, l: 1.60, b: 5.70, aussen: ["N"] },
  { name: "WC", nutzung: "wc", x: 3.98, y: 6.18, l: 1.60, b: 1.955, aussen: ["S"] },
  { name: "Schlafen", nutzung: "schlafen", x: 5.695, y: 0.365, l: 3.94, b: 3.90, aussen: ["N", "O"] },
  { name: "Bad", nutzung: "bad", x: 5.695, y: 4.38, l: 2.20, b: 3.755, aussen: ["S"] },
  { name: "HWR", nutzung: "hauswirtschaft", x: 8.01, y: 4.38, l: 1.625, b: 3.755, aussen: ["S", "O"] },
];
// Öffnungen: Raum, Wand, Lage entlang der Wand (m ab Raumecke), Breite, Höhe, Art
const OEFF = [
  ["Küche", "N", 1.0, 1.26, 1.385, "FE"], ["Küche", "W", 1.0, 1.01, 1.385, "FE"],
  ["Wohnen/Essen", "W", 1.2, 2.01, 2.135, "FE"], ["Wohnen/Essen", "S", 0.9, 1.76, 1.385, "FE"],
  ["Flur", "N", 0.3, 1.01, 2.135, "TU"],
  ["WC", "S", 0.5, 0.635, 0.76, "FE"],
  ["Schlafen", "N", 1.2, 1.51, 1.385, "FE"], ["Schlafen", "O", 1.4, 1.01, 1.385, "FE"],
  ["Bad", "S", 0.7, 0.885, 1.01, "FE"],
  ["HWR", "O", 1.5, 0.76, 1.01, "FE"],
];

let svg = "";
const linie = (x1, y1, x2, y2, w = 2) => (svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="${w}"/>`);
const text = (x, y, t, gr = 22, extra = "") => (svg += `<text x="${x}" y="${y}" font-size="${gr}" font-family="Arial" text-anchor="middle" ${extra}>${t}</text>`);
// Außenwand (Doppel-Linie mit Füllung)
svg += `<rect x="${X(0)}" y="${Y(0)}" width="${10 * S}" height="${8.5 * S}" fill="#bbb" stroke="#000" stroke-width="3"/>`;
for (const r of RAEUME) svg += `<rect x="${X(r.x)}" y="${Y(r.y)}" width="${r.l * S}" height="${r.b * S}" fill="#fff" stroke="#000" stroke-width="2"/>`;
// Öffnungen
for (const [rn, w, pos, br, h, art] of OEFF) {
  const r = RAEUME.find((q) => q.name === rn);
  let x1, y1, x2, y2, lx, ly, rot = 0;
  if (w === "N") { x1 = X(r.x + pos); x2 = X(r.x + pos + br); y1 = y2 = Y(0) + 0.18 * S; lx = (x1 + x2) / 2; ly = Y(0) - 12; }
  if (w === "S") { x1 = X(r.x + pos); x2 = X(r.x + pos + br); y1 = y2 = Y(8.5) - 0.18 * S; lx = (x1 + x2) / 2; ly = Y(8.5) + 30; }
  if (w === "W") { y1 = Y(r.y + pos); y2 = Y(r.y + pos + br); x1 = x2 = X(0) + 0.18 * S; lx = X(0) - 18; ly = (y1 + y2) / 2; rot = -90; }
  if (w === "O") { y1 = Y(r.y + pos); y2 = Y(r.y + pos + br); x1 = x2 = X(10) - 0.18 * S; lx = X(10) + 30; ly = (y1 + y2) / 2; rot = -90; }
  const dick = 0.365 * S;
  if (w === "N" || w === "S") svg += `<rect x="${x1}" y="${y1 - dick / 2}" width="${x2 - x1}" height="${dick}" fill="#fff" stroke="#000" stroke-width="1.5"/>` + `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="1.5"/>`;
  else svg += `<rect x="${x1 - dick / 2}" y="${y1}" width="${dick}" height="${y2 - y1}" fill="#fff" stroke="#000" stroke-width="1.5"/>` + `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="1.5"/>`;
  text(lx, ly, `${de(br, br * 100 % 1 ? 3 : 2).replace(/0$/, "")}/${de(h, 3).replace(/0$/, "")}`, 19, rot ? `transform="rotate(${rot} ${lx} ${ly})"` : "");
}
// Raumstempel und Innenmaße
for (const r of RAEUME) {
  const cx = X(r.x + r.l / 2), cy = Y(r.y + r.b / 2);
  text(cx, cy - 18, r.name, 24, 'font-weight="bold"');
  text(cx, cy + 10, `${de(r.l * r.b)} m²`, 21);
  text(cx, cy + 36, "LH 2,50", 18);
  text(cx, Y(r.y) + 26, de(r.l, r.l * 1000 % 10 ? 3 : 2), 17);
  text(X(r.x) + 22, cy, de(r.b, r.b * 1000 % 10 ? 3 : 2), 17, `transform="rotate(-90 ${X(r.x) + 22} ${cy})"`);
}
// Außenmaßketten
linie(X(0), Y(-0.55), X(10), Y(-0.55)); text(X(5), Y(-0.62), "10,00", 22);
linie(X(-0.55), Y(0), X(-0.55), Y(8.5)); text(X(-0.62), Y(4.25), "8,50", 22, `transform="rotate(-90 ${X(-0.62)} ${Y(4.25)})"`);
// Nordpfeil + Schriftfeld
const nx = X(10) + 70, ny = Y(-0.6);
svg += `<polygon points="${nx},${ny - 40} ${nx - 14},${ny + 10} ${nx + 14},${ny + 10}" fill="#000"/>`; text(nx, ny + 36, "N", 24, 'font-weight="bold"');
text(X(5), Y(8.5) + 90, "Grundriss Erdgeschoss  M 1:100  –  Musterhaus (Testplan)", 24);
text(X(5), Y(8.5) + 120, "Außenwände 36,5 cm Mauerwerk, Innenwände 11,5 cm. Keller unbeheizt.", 18);

const B = X(10) + 160, H = Y(8.5) + 150;
const html = `<html><body style="margin:0;background:#fff"><svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${H}" style="background:#fff">${svg}</svg></body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: B, height: H } });
await page.setContent(html);
await page.screenshot({ path: path.join(DIR, "../../public/heizlast-test/testplan-eg.png") });
await browser.close();

const wahrheit = {
  hinweis: "Erfundener Testplan, keine Kundendaten",
  raumhoehe: 2.5,
  raeume: RAEUME.map((r) => ({
    name: r.name, nutzung: r.nutzung, flaeche: Math.round(r.l * r.b * 100) / 100, laenge: r.l, breite: r.b,
    aussen: r.aussen,
    fenster: OEFF.filter((o) => o[0] === r.name && o[5] === "FE").map((o) => ({ richtung: o[1], breite: o[3], hoehe: o[4] })),
    tueren: OEFF.filter((o) => o[0] === r.name && o[5] === "TU").map((o) => ({ richtung: o[1], breite: o[3], hoehe: o[4] })),
  })),
};
fs.writeFileSync(path.join(DIR, "../../public/heizlast-test/wahrheit.json"), JSON.stringify(wahrheit, null, 1));
console.log("ok", B, H);
