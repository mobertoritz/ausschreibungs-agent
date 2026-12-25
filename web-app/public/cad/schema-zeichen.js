// =====================================================================
//  TGA-CAD – Strangschemata: gemeinsame Zeichenteile
//  Seitenansichten, Einbauteile, Geschossdecken, Tabelle und Legende für Abwasser (schema-bild.js) und Trinkwasser (schema-tw-bild.js).
//  Maße in mm auf dem Blatt, Aufbau der Zeichenteile siehe schema-bild.js.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { zeichenFormen } from "./szene.js";
import { breite as schriftBreite } from "./schrift.js";

export const GROSS = 1.35; // Vergrößerung der Seitenansichten
export const textBreite = (t, h, fett) => schriftBreite(t, h / 0.72, fett);
const zahl = (v, n = 1) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });

// Seitenansicht der Gegenstände: Mitte unten = Abfluss, mm
const SYMBOL = Object.fromEntries(Object.values(KATALOG).filter((k) => k.seite).map((k) => [k.art, k.seite]));
// Höhe jeder Seitenansicht. „flur“ = so tief steckt der Gegenstand im Boden (Bodenablauf, Rinne, Hofablauf)
const HOCH = Object.fromEntries(Object.entries(SYMBOL).map(([a, f]) => [a, Math.max(...f.map((q) => (q[0] === "k" ? q[2] + q[3] : Math.max(...q[1].filter((_, i) => i % 2)))))]));
const flur = (art) => (KATALOG[art] || {}).flur || 0;
// Oberkante der Seitenansicht über dem Fußboden
export const symbolHoehe = (art) => ((HOCH[art] ?? HOCH.bodenablauf) - flur(art)) * GROSS;
// Einbauteile in mm, Mitte auf der Leitung: [{ p:[[x,y]…], zu, voll } | { t, x, y, h }]
const istEinbau = (k) => k && (k.einbau || k.schacht || k.pumpe || k.inLeitung);
const EINBAUBILD = Object.fromEntries(Object.values(KATALOG).filter(istEinbau).map((k) => [k.art, zeichenFormen(k.einbauZeichen || k.zeichen)]));
export const zeichenDa = (art) => !!EINBAUBILD[art];
export const halbeBreite = (art) => Math.max(...EINBAUBILD[art].flatMap((f) => (f.p ? f.p.map((q) => Math.abs(q[0])) : [0])));
export const einbauBreite = (st) => (st.einbau || []).filter((e) => EINBAUBILD[e]).reduce((s, e, i) => s + 2 * halbeBreite(e) + (i ? 0.8 : 0), 0);
export function einbauSvg(art) {
  const d = EINBAUBILD[art].map((f) => (f.t ? `<text x="${f.x}" y="${-f.y + f.h * 0.36}" font-size="${f.h * 1.15}" text-anchor="middle" fill="currentColor" stroke="none">${f.t}</text>` : `<path d="M${f.p.map((q) => `${q[0]} ${-q[1]}`).join("L")}${f.zu ? "Z" : ""}"${f.voll ? ' fill="currentColor"' : ""}/>`)).join("");
  return `<svg viewBox="-4 -4 8 7" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".35" stroke-linejoin="round">${d}</g></svg>`;
}
export function symbolSvg(art) {
  const f = SYMBOL[art] || SYMBOL.bodenablauf;
  const d = f.map((q) => (q[0] === "k" ? `<circle cx="${q[1]}" cy="${-q[2]}" r="${q[3]}"/>` : `<path d="M${q[1].map((v, i) => (i % 2 ? -v : v)).join(" ")}${q[0] === "z" ? "Z" : ""}"/>`)).join("");
  return `<svg viewBox="-6 -9 12 10" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".55" stroke-linejoin="round">${d}</g></svg>`;
}

// Schneidet die Leitung unter einem Kasten aus. Im DXF gibt es keine weiße Füllung, dort liefe sie sonst quer durch das Zeichen.
function ausschneiden(aus, key, x, y, senkrecht, von, bis) {
  const a = senkrecht ? 1 : 0, quer = senkrecht ? x : y;
  for (const f of [...aus]) if (f.t === "l" && f.id === key && f.layer !== "sanitaer" && f.layer !== "lu") for (let i = 0; i + 3 < f.p.length; i += 2) {
    const p = f.p[i + a], q = f.p[i + 2 + a]; if (Math.abs(f.p[i + 1 - a] - quer) > 1e-6 || Math.abs(f.p[i + 3 - a] - quer) > 1e-6 || Math.min(p, q) > von || Math.max(p, q) < bis) continue;
    const punkt = (v) => (senkrecht ? [x, v] : [v, y]), [nah, fern] = p < q ? [von, bis] : [bis, von];
    aus.splice(aus.indexOf(f), 1, { ...f, p: [...f.p.slice(0, i + 2), ...punkt(nah)] }, { ...f, p: [...punkt(fern), ...f.p.slice(i + 2)] }); return;
  }
}
export function einbauZeichnen(aus, st, x, y, key, senkrecht, rueck) {
  // In Fließrichtung: liegend mittig um x (rueck = fließt nach links), senkrecht von y nach unten
  const l = { layer: "sanitaer", id: key, b: 0.25 }; let d = senkrecht ? 0 : -einbauBreite(st) / 2;
  const folge = (st.einbau || []).filter((e) => EINBAUBILD[e]); if (rueck) folge.reverse();
  folge.forEach((e, i) => {
    const w = halbeBreite(e); if (i || !senkrecht) d += w; if (i) d += 0.8;
    const X = senkrecht ? x : x + d, Y = senkrecht ? y - d : y, ort = (q) => (senkrecht ? [X - q[1], Y + q[0]] : [X + q[0], Y + q[1]]);
    for (const f of EINBAUBILD[e]) {
      if (f.zu && !f.voll) { // wo schneidet die Leitung den Rand des Kastens?
        const s = f.p.flatMap((q, n) => { const p = f.p[(n + 1) % f.p.length]; return q[1] * p[1] > 0 || q[1] === p[1] ? [] : [q[0] + ((p[0] - q[0]) * q[1]) / (q[1] - p[1])]; });
        if (s.length > 1) { const m = senkrecht ? Y : X; ausschneiden(aus, key, x, y, senkrecht, m + Math.min(...s), m + Math.max(...s)); }
      }
      if (f.t) aus.push({ t: "t", x: X + (senkrecht ? 0 : f.x), y: Y + (senkrecht ? f.x : f.y) - f.h * 0.36, text: f.t, h: f.h, anker: "m", fett: true, ...l });
      else aus.push({ t: "l", p: f.p.flatMap(ort), s: "voll", ...l, zu: f.zu, voll: f.voll || (f.zu ? "weiss" : undefined) });
    }
    d += w;
  });
}
export const kuerzel = (t) => (KATALOG[t.art] || {}).kurz || (t.name || (KATALOG[t.art] || {}).name || "Gegenstand").slice(0, 4);
export function kuerzen(n, h, platz) { while (n.length > 3 && textBreite(n, h) > platz) n = n.replace(/.…?$/, "") + "…"; return n; }
// Gegenstand auf dem Fußboden mit Kürzel darüber: { teile, y: Unterkante }. platz = Breite für den eigenen Namen, ohne: nur die Ansicht
export function symbolTeile(t, x, yBoden, platz) {
  const aus = [], g = GROSS, y = yBoden - flur(t.art) * g, l = { b: 0.35, id: t.id };
  for (const q of SYMBOL[t.art] || SYMBOL.bodenablauf) {
    if (q[0] === "k") aus.push({ t: "k", x: x + q[1] * g, y: y + q[2] * g, r: q[3] * g, layer: "sanitaer", ...l });
    else aus.push({ t: "l", p: q[1].map((v, i) => (i % 2 ? y : x) + v * g), layer: "sanitaer", s: "voll", ...l, zu: q[0] === "z", voll: q[0] === "z" ? "weiss" : undefined });
  }
  if (!platz) return { teile: aus, y };
  const text = (X, Y, txt, h, mehr) => aus.push({ t: "t", x: X, y: Y, text: txt, h, anker: "m", layer: "text", ...mehr });
  const oben = y + (flur(t.art) ? HOCH[t.art] : 8) * g + 1.3; // Kürzel stehen in einer Reihe
  text(x, oben, kuerzel(t), 2.4, { id: t.id, fett: true });
  if (t.name) text(x, oben + 3.4, kuerzen(t.name, 1.7, platz), 1.7, { id: t.id });
  return { teile: aus, y };
}
// Decken im Schnitt, links daneben Name und Höhe jedes Geschosses. Das Haus reicht von h1 bis h2, die Spalte links beginnt bei x1.
export function geschosseTeile({ geschosse, yVon, yDach, x1, h1, h2, breite, decke: dDecke, sohle: dSohle }) {
  const bau = [];
  const decke = (y, dicke, p) => bau.push({ t: "l", p: [h1, y, h2, y, h2, y - dicke, h1, y - dicke], zu: true, voll: "#d9dde3", wand: true, b: 0.35, s: "voll", layer: "wand", ...p });
  const hoehe = (y, p) => { bau.push({ t: "l", p: [x1, y, h1, y], b: 0.18, s: "voll", layer: "wand", ...p }); };
  const kote = (y, z, p) => { bau.push({ t: "l", p: [x1 + 2.6, y, x1 + 1, y + 2, x1 + 4.2, y + 2], zu: true, b: 0.18, s: "voll", layer: "wand", ...p }); bau.push({ t: "t", x: x1 + 5.4, y: y + 0.9, text: (z > 0 ? "+" : z < 0 ? "−" : "±") + zahl(Math.abs(z), 2), h: 2, anker: "l", layer: "text", ...p }); };
  geschosse.forEach((g, i) => {
    const y = yVon(i), p = { geschoss: g.id }; hoehe(y, p); decke(y, i ? dDecke : dSohle, p); kote(y, g.z, p);
    let h = 3; while (h > 2 && textBreite(g.name, h, true) > breite - 4) h -= 0.2;
    bau.push({ t: "t", x: x1 + 1, y: y + 9, text: g.name, h, anker: "l", layer: "text", fett: true, geschoss: g.id });
  });
  hoehe(yDach); decke(yDach, dDecke); bau.push({ t: "t", x: x1 + 1, y: yDach + 1.4, text: "Dach", h: 2, anker: "l", layer: "text" });
  return bau;
}
export function tabelleTeile(x, y, spalten, kopf, zeilen, breite) {
  const l = [], hoch = 4.4, T = (dx, Y, text, m) => l.push({ t: "t", x: x + dx + 1, y: Y, text, h: 2, anker: "l", layer: "text", ...m });
  kopf.forEach((k, i) => T(spalten[i], y - 3.2, k, { fett: true }));
  zeilen.forEach((z, n) => z.felder.forEach((v, i) => T(spalten[i], y - 3.2 - (n + 1) * hoch, v, { id: z.id })));
  for (let n = 0; n <= zeilen.length + 1; n++) l.push({ t: "l", p: [x, y - n * hoch, x + breite, y - n * hoch], b: n < 2 || n > zeilen.length ? 0.25 : 0.13, s: "voll", layer: "text" });
  return l;
}
// Einträge für vorhandene Einbauteile und Kürzel
export function legendeEintraege(einbau, gegenstaende) {
  const e = [...einbau].filter(zeichenDa).map((a) => ({ n: KATALOG[a].name, einbau: a })), kurz = new Map();
  for (const t of gegenstaende) { const k = KATALOG[t.art]; if (k.kurz && k.name !== k.kurz) kurz.set(t.art, k); }
  return [...e, ...[...kurz.values()].sort((a, b) => a.kurz.localeCompare(b.kurz, "de")).map((k) => ({ n: k.name, kurz: k.kurz }))];
}
// Eintrag: { n: Text, linie: Layer, s: Strichart } | { n, einbau: Art } | { n, kurz } | { n, zeichen: (x, y) => Zeichenteile }
// Steht bei xNeben/yNeben, wenn es bis rechts passt, sonst bei xUnten/yUnten in so vielen Spalten wie nötig. Liefert { teile, y: Unterkante }
export function legendeTeile(e, { xNeben, yNeben, hNeben, xUnten, yUnten, rechts }) {
  const alle = [], reihe = 4.4;
  const spalten = (zeilen) => { const l = []; for (let i = 0; i < e.length; i += zeilen) l.push(e.slice(i, i + zeilen)); return l; };
  const breit = (l) => l.reduce((s, sp) => s + 11 + Math.max(...sp.map((x) => textBreite(x.n, 2))) + 5, 0);
  let l = spalten(Math.max(4, Math.floor(hNeben / reihe))), x = xNeben, y = yNeben, unten = yUnten;
  if (x + breit(l) - 5 > rechts) { x = xUnten; y = yUnten; let n = 4; while (n < e.length && x + breit(spalten(n)) - 5 > rechts) n++; l = spalten(n); unten = y - Math.max(...l.map((sp) => sp.length)) * reihe - 4; }
  for (const sp of l) {
    sp.forEach((z, i) => {
      const Y = y - 3.2 - i * reihe, m = Y + 1;
      if (z.linie) alle.push({ t: "l", p: [x, m, x + 8, m], b: 0.6, s: z.s, layer: z.linie });
      else if (z.einbau) { for (const f of EINBAUBILD[z.einbau]) alle.push(f.t ? { t: "t", x: x + 4 + f.x, y: m + f.y - f.h * 0.36, text: f.t, h: f.h, anker: "m", fett: true, layer: "sanitaer" } : { t: "l", p: f.p.flatMap((q) => [x + 4 + q[0], m + q[1]]), zu: f.zu, voll: f.voll || undefined, b: 0.25, s: "voll", layer: "sanitaer" }); }
      else if (z.zeichen) alle.push(...z.zeichen(x + 4, m));
      else alle.push({ t: "t", x, y: Y, text: z.kurz, h: 2, anker: "l", fett: true, layer: "text" });
      alle.push({ t: "t", x: x + 11, y: Y, text: z.n, h: 2, anker: "l", layer: "text" });
    });
    x += 16 + Math.max(...sp.map((q) => textBreite(q.n, 2)));
  }
  return { teile: alle, y: unten };
}
export function schieben(teile, dx, dy) {
  for (const f of teile) { if (f.t === "l") f.p = f.p.map((v, i) => v + (i % 2 ? dy : dx)); else { f.x += dx; f.y += dy; } }
}
