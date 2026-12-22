// Baut ERFUNDENE Musterpläne (keine Kundenpläne) mit bekannter Lösung, um zu messen,
// wie gut ein Bildmodell deutsche Grundrisse abliest. Jede Startzahl ergibt einen anderen Plan.
//   node test/vision/muster-bauen.mjs <zielordner> <startzahl> <art>
//   art: sauber | luecken | blatt
//     sauber  = Raumstempel, Maßketten mit hochgestellten Millimetern, Fenster "B/H" mit BRH
//     luecken = keine lichten Höhen, einzelne Flächen/Fenstermaße fehlen, Nachbarhaus im Osten,
//               unbeheiztes Treppenhaus, ein Raumstempel widerspricht den Maßen
//     blatt   = zwei Geschosse klein auf einem großen Blatt (A1), kleine Schrift
// Ergebnis: <art>-<startzahl>.png und <art>-<startzahl>.json (Lösung). Braucht Playwright, nur lokal.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const [ziel, startzahl, art = "sauber"] = process.argv.slice(2);
if (!ziel || !startzahl) { console.log("Aufruf: node muster-bauen.mjs <zielordner> <startzahl> [sauber|luecken|blatt]"); process.exit(1); }

let z = Number(startzahl) * 7919 + 13;
const zufall = () => { z = (z * 1103515245 + 12345) % 2147483648; return z / 2147483648; };
const wahl = (l) => l[Math.floor(zufall() * l.length)];
const zwischen = (a, b, schritt = 0.005) => Math.round((a + zufall() * (b - a)) / schritt) * schritt;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;

const AW = 0.365, IW = 0.115, S = 150;
const FENSTER = [[0.635, 0.76], [0.76, 1.01], [0.885, 1.01], [1.01, 1.26], [1.135, 1.385], [1.26, 1.385], [1.51, 1.385], [1.76, 1.26], [2.01, 2.135]];

// Maß als Text: 3,765 → "3,76" + hochgestellte 5
const mass = (m) => { const mm = Math.round(m * 1000), rest = mm % 10; return `${Math.floor(mm / 1000)},${String(Math.floor((mm % 1000) / 10)).padStart(2, "0")}${rest ? `<tspan dy="-0.35em" font-size="70%">${rest}</tspan>` : ""}`; };

function geschoss(name, lage, namen) {
  const spalten = [zwischen(3.1, 4.6), zwischen(1.5, 2.3), zwischen(3.0, 4.4)];
  const tiefe = zwischen(8.0, 9.4);
  const raeume = [];
  let x = AW;
  spalten.forEach((l, s) => {
    const n = s === 1 ? 2 : wahl([2, 3]);
    let rest = tiefe - (n - 1) * IW, y = AW;
    for (let i = 0; i < n; i++) {
      const b = i === n - 1 ? r3(rest) : zwischen(rest / (n - i) * 0.8, rest / (n - i) * 1.2);
      rest -= b;
      raeume.push({ ...namen[s].splice(Math.floor(zufall() * namen[s].length), 1)[0], x, y, l: r3(l), b: r3(b), s, oben: i === 0, unten: i === n - 1 });
      y += b + IW;
    }
    x += l + IW;
  });
  const breite = AW * 2 + spalten.reduce((a, b) => a + b, 0) + 2 * IW, hoehe = tiefe + 2 * AW;
  for (const r of raeume) {
    r.aussen = [r.oben && "N", r.unten && "S", r.s === 0 && "W", r.s === 2 && "O"].filter(Boolean);
    r.nachbarhaus = false;
    if (art === "luecken" && r.s === 2) { r.aussen = r.aussen.filter((a) => a !== "O"); r.nachbarhaus = true; }
    if (r.nutzung === "treppenhaus") r.beheizt = false;
    r.flaeche = r2(r.l * r.b);
    r.oeff = [];
    for (const w of r.aussen) {
      const lang = w === "N" || w === "S" ? r.l : r.b;
      const tuer = r.nutzung === "flur" && !r.oeff.length;
      if (!tuer && zufall() < 0.2 && r.aussen.length > 1) continue;
      const passt = FENSTER.filter(([fb]) => fb < lang - 0.5);
      const [fb, fh] = tuer ? [1.01, 2.135] : wahl(passt);
      r.oeff.push({ wand: w, pos: zwischen(0.2, lang - fb - 0.2), breite: fb, hoehe: fh, art: tuer ? "TU" : "FE", brh: tuer || fh > 2 ? 0 : wahl([0.75, 0.9, 1.0]) });
    }
  }
  return { name, lage, raumhoehe: wahl([2.4, 2.5, 2.55, 2.62]), breite, hoehe, raeume };
}

const A = (name, nutzung) => ({ name, nutzung, beheizt: true });
const eg = () => geschoss("Erdgeschoss", "erdgeschoss", [
  [A("Wohnen", "wohnen"), A("Essen", "essen"), A("Küche", "kueche")],
  art === "luecken" ? [A("Treppenhaus", "treppenhaus"), A("Diele", "flur")] : [A("Diele", "flur"), A("WC", "wc")],
  [A("Arbeiten", "arbeiten"), A("Gast", "schlafen"), A("Dusche", "dusche")]]);
const og = () => geschoss("Obergeschoss", "obergeschoss", [
  [A("Schlafen", "schlafen"), A("Kind 1", "kind"), A("Kind 2", "kind")],
  [A("Flur", "flur"), A("Ankleide", "sonstiges")],
  [A("Bad", "bad"), A("Büro", "arbeiten"), A("Hobby", "sonstiges")]]);
const geschosse = art === "blatt" ? [eg(), og()] : [eg()];

if (art === "luecken") {
  const g = geschosse[0], alle = g.raeume.filter((r) => r.beheizt);
  g.raumhoehe = null;
  const ohne = wahl(alle); ohne.ohneFlaeche = true;
  const falsch = wahl(alle.filter((r) => r !== ohne)); falsch.flaecheGedruckt = r2(falsch.flaeche * 1.18); falsch.widerspruch = true;
  const f = alle.flatMap((r) => r.oeff).filter((o) => o.art === "FE");
  wahl(f).ohneMass = true;
}

function zeichnen(g, ox, oy, gr = 1) {
  let s = "";
  const X = (m) => ox + m * S, Y = (m) => oy + m * S;
  const t = (x, y, txt, h, extra = "") => (s += `<text x="${x}" y="${y}" font-size="${h * gr}" font-family="Arial" text-anchor="middle" ${extra}>${txt}</text>`);
  s += `<rect x="${X(0)}" y="${Y(0)}" width="${g.breite * S}" height="${g.hoehe * S}" fill="#bbb" stroke="#000" stroke-width="3"/>`;
  for (const r of g.raeume) s += `<rect x="${X(r.x)}" y="${Y(r.y)}" width="${r.l * S}" height="${r.b * S}" fill="#fff" stroke="#000" stroke-width="2"/>`;
  for (const r of g.raeume) for (const o of r.oeff) {
    const waag = o.wand === "N" || o.wand === "S", d = AW * S;
    const cx = waag ? X(r.x + o.pos + o.breite / 2) : o.wand === "W" ? X(AW / 2) : X(g.breite - AW / 2);
    const cy = waag ? (o.wand === "N" ? Y(AW / 2) : Y(g.hoehe - AW / 2)) : Y(r.y + o.pos + o.breite / 2);
    const w = waag ? o.breite * S : d, h = waag ? d : o.breite * S;
    s += `<rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width="1.5"/>`;
    s += waag ? `<line x1="${cx - w / 2}" y1="${cy}" x2="${cx + w / 2}" y2="${cy}" stroke="#000"/>` : `<line x1="${cx}" y1="${cy - h / 2}" x2="${cx}" y2="${cy + h / 2}" stroke="#000"/>`;
    if (o.ohneMass) continue;
    const aus = d / 2 + 16;
    const lx = waag ? cx : o.wand === "W" ? cx - aus : cx + aus + 10, ly = waag ? (o.wand === "N" ? cy - aus : cy + aus + 12) : cy;
    const dreh = waag ? "" : `transform="rotate(-90 ${lx} ${ly})"`;
    t(lx, ly, `${mass(o.breite)}/${mass(o.hoehe)}${o.brh ? ` BRH ${mass(o.brh)}` : ""}`, 17, dreh);
  }
  for (const r of g.raeume) {
    const cx = X(r.x + r.l / 2), cy = Y(r.y + r.b / 2);
    t(cx, cy - 14, r.name, 23, 'font-weight="bold"');
    if (!r.ohneFlaeche) t(cx, cy + 12, `${(r.flaecheGedruckt ?? r.flaeche).toFixed(2).replace(".", ",")} m²`, 20);
    if (g.raumhoehe) t(cx, cy + 36, `LH ${mass(g.raumhoehe)}`, 17);
    t(cx, Y(r.y) + 24, mass(r.l), 17);
    t(X(r.x) + 22, cy, mass(r.b), 17, `transform="rotate(-90 ${X(r.x) + 22} ${cy})"`);
  }
  if (g.raeume.some((r) => r.nachbarhaus)) { const lx = X(g.breite) + 60, ly = Y(g.hoehe / 2); t(lx, ly, "Nachbarhaus Nr. 14 (angebaut)", 21, `transform="rotate(-90 ${lx} ${ly})"`); }
  t(X(g.breite / 2), Y(-0.75), mass(g.breite), 20);
  s += `<line x1="${X(0)}" y1="${Y(-0.68)}" x2="${X(g.breite)}" y2="${Y(-0.68)}" stroke="#000" stroke-width="2"/>`;
  const nx = X(g.breite) + 70, ny = Y(-0.6);
  s += `<polygon points="${nx},${ny - 40} ${nx - 14},${ny + 10} ${nx + 14},${ny + 10}"/>`; t(nx, ny + 34, "N", 22);
  t(X(g.breite / 2), Y(g.hoehe) + 90, `Grundriss ${g.name}  M 1:100`, 24);
  return s;
}

let svg = "", B, H;
if (art === "blatt") {
  // Blatt A1 quer, Zeichnungen nur ein Teil davon, dazu Schriftfeld und leere Ansichtsfelder
  B = 7000; H = 4950;
  svg += `<rect x="60" y="60" width="${B - 120}" height="${H - 120}" fill="none" stroke="#000" stroke-width="6"/>`;
  svg += zeichnen(geschosse[0], 400, 500, 1) + zeichnen(geschosse[1], 2700, 500, 1);
  svg += `<rect x="5000" y="400" width="1700" height="1500" fill="none" stroke="#000" stroke-width="2"/><text x="5850" y="1980" font-size="34" font-family="Arial" text-anchor="middle">Ansicht Süd</text><polygon points="5200,1700 5200,1000 5850,600 6500,1000 6500,1700" fill="none" stroke="#000" stroke-width="3"/>`;
  svg += `<rect x="4800" y="4000" width="2130" height="880" fill="none" stroke="#000" stroke-width="4"/><text x="5865" y="4300" font-size="60" font-family="Arial" text-anchor="middle">Musterhaus (erfunden), Baujahr 1974</text><text x="5865" y="4450" font-size="40" font-family="Arial" text-anchor="middle">Außenwand 36,5 cm Hochlochziegel · Keller unbeheizt · M 1:100</text>`;
} else {
  B = Math.round(geschosse[0].breite * S + 340); H = Math.round(geschosse[0].hoehe * S + 320);
  svg += zeichnen(geschosse[0], 150, 170);
}
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const seite = await browser.newPage({ viewport: { width: B, height: H } });
await seite.setContent(`<body style="margin:0;background:#fff"><svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${H}">${svg}</svg></body>`);
fs.mkdirSync(ziel, { recursive: true });
const datei = path.join(ziel, `${art}-${startzahl}`);
await seite.screenshot({ path: datei + ".png" });
await browser.close();

// Lösung: nur was auf dem Plan steht. null = steht nicht drauf, muss also auch null bleiben.
fs.writeFileSync(datei + ".json", JSON.stringify({
  hinweis: "Erfundener Musterplan, keine Kundendaten", art, startzahl: Number(startzahl),
  raeume: geschosse.flatMap((g) => g.raeume.map((r) => ({
    geschoss: g.name, name: r.name, nutzung: r.nutzung, beheizt: r.beheizt, raumhoehe: g.raumhoehe,
    flaeche: r.ohneFlaeche ? null : r.flaecheGedruckt ?? r.flaeche, widerspruch: !!r.widerspruch, laenge: r.l, breite: r.b,
    aussen: r.aussen, nachbarhaus: r.nachbarhaus,
    fenster: r.oeff.filter((o) => o.art === "FE").map((o) => ({ richtung: o.wand, breite: o.ohneMass ? null : o.breite, hoehe: o.ohneMass ? null : o.hoehe })),
    tueren: r.oeff.filter((o) => o.art === "TU").map((o) => ({ richtung: o.wand, breite: o.breite, hoehe: o.hoehe })),
  }))),
}, null, 1));
console.log("fertig:", datei, B, "×", H);
