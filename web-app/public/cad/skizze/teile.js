// =====================================================================
//  TGA-CAD – Handskizze: von der Antwort der KI zu Teilen im Plan (reines JS, ohne Oberfläche)
//
//  Ein Teil: { id, art: "leitung" | "gegenstand" | "strang" | "text", punkte: [[x, y] …] in Metern, an, offen, frage, auswahl: [Vorschläge], … }
//   leitung     medien: ["twk"] oder ein Paar wie ["hvl", "hrl"], dn (0 = nicht angegeben)
//   gegenstand  was: Schlüssel im Katalog, box: [Breite, Tiefe] wie gezeichnet, breite (m, 0 = nicht angegeben)
//   strang      medien: ["sw"], alle: auch in den anderen Geschossen
//   text        text
//  offen = die KI war unsicher. Solange niemand geantwortet hat, kommt das Teil nicht ins Modell.
//
//  anwenden() macht daraus richtige Elemente: Striche gerade, Gegenstände an die Wand, Enden an die Anschlüsse.
//  Die Vorschau ruft dieselbe Funktion auf einer Kopie auf. Zu sehen ist also genau das, was übernommen wird.
// =====================================================================
import { KATALOG } from "../katalog.js";
import { PLATTEN_LAENGEN } from "../bauteile.js";
import { MEDIEN, PFEILE, abstand, anschluesse, freieSeite, geschosseSortiert, imUmriss, lot, mitte, neuesElement, passt, raumBei, rund } from "../modell.js";
import { autoBeschriften, bereinigen, knick, naechsterStrang, strangUebernehmen, strangVorschlaege, versetzt } from "../bearbeiten.js";
import { einbauFuer } from "../einbau.js";
import { dnPassend, rohrVorgabe } from "../rohre.js";
import { flaecheVon, stoesstAn } from "../chat-platz.js";
import { wandkanten } from "./lage.js";
import { vereinfachen } from "../einlesen/geometrie.js";
import { szene, wandUmriss } from "../szene.js";

export const PAARE = [["twk", "tww"], ["hvl", "hrl"]];
export const medienText = (l) => (l.length > 1 ? (l[0] === "hvl" ? "Heizung Vor- und Rücklauf" : "Trinkwasser kalt und warm") : l.length ? MEDIEN[l[0]].name : "Leitung");
/** Alles, was sich in einer Skizze setzen lässt */
export const GEGENSTAENDE = Object.keys(KATALOG).filter((k) => k !== "eigenes");
const ist = (was) => Object.hasOwn(KATALOG, was || "") && was !== "eigenes", klon = (x) => JSON.parse(JSON.stringify(x));

// ---------- Anfrage an die KI ----------
/** Was die KI über den gedruckten Plan wissen muss, mit Bildpunkten des gesendeten Bildes. Ohne Projektname, Bauherr und Adresse */
export function anfrage(p, gid, rahmen, px, hinweis = "") {
  const ort = (q) => `${Math.round((q[0] - rahmen.x0) * px)}/${Math.round((rahmen.y1 - q[1]) * px)}`, hier = p.elemente.filter((e) => e.geschoss === gid), z = [`MASSSTAB DES BILDES: 1 Meter = ${Math.round(px)} Bildpunkte`, "RÄUME (Name, Mitte x/y):"];
  for (const r of hier.filter((e) => e.typ === "raum").slice(0, 80)) z.push(`- ${String(r.name || "Raum").slice(0, 40)} ${ort(mitte(r.umriss))}`);
  const g = hier.filter((e) => e.typ === "gegenstand").slice(0, 200); z.push("SCHON IM PLAN, kann gedruckt sein: " + (g.length ? g.map((e) => `${e.art} ${ort(e.p)}`).join(", ") : "keine Gegenstände"));
  const s = hier.filter((e) => e.typ === "strang").slice(0, 60); if (s.length) z.push("STEIGSTRÄNGE IM PLAN: " + s.map((e) => `${e.medium} ${ort(e.p)}`).join(", "));
  const l = hier.filter((e) => e.typ === "leitung"); if (l.length) z.push("LEITUNGEN IM PLAN (Bildpunkte): " + l.slice(0, 120).map((e) => `${e.medium} ${e.punkte.slice(0, 12).map(ort).join(" ")}`).join("; "));
  if (hinweis.trim()) z.push("HINWEIS DES ANWENDERS ZU SEINER SKIZZE:", hinweis.trim().slice(0, 500));
  return z.join("\n").slice(0, 19000);
}
/** Antwort der KI streng prüfen: nur Orte im Bild, nur Bekanntes. null = unbrauchbar. Läuft auf dem Server (src/cad/skizze-ki.js) */
export function antwortPruefen(roh, breite, hoehe) {
  if (!roh || typeof roh !== "object" || Array.isArray(roh)) return null;
  const felder = ["leitungen", "gegenstaende", "straenge", "notizen"]; if (!felder.some((k) => Array.isArray(roh[k]))) return null;
  let verworfen = 0; const text = (t, n) => (typeof t === "string" ? t.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : ""), zahl = (x, von, bis) => (typeof x === "number" && x >= von && x <= bis ? x : 0);
  const punkt = (q) => (q && Number.isFinite(q.x) && Number.isFinite(q.y) && q.x >= 0 && q.y >= 0 && q.x <= breite && q.y <= hoehe ? [q.x, q.y] : null), medien = (l) => [...new Set((Array.isArray(l) ? l : []).filter((m) => Object.hasOwn(MEDIEN, m)))];
  const nimm = (k, max, fn) => { const l = Array.isArray(roh[k]) ? roh[k] : [], aus = []; for (const e of l.slice(0, max)) { const x = e && typeof e === "object" ? fn(e) : null; if (x) aus.push(x); else verworfen++; } verworfen += Math.max(0, l.length - max); return aus; };
  const frage = (e, sicher) => ({ sicher: e.sicher === true && sicher, frage: text(e.frage, 200) });
  const paar = (l) => { const m = medien(l); return m.length < 2 ? m : PAARE.find((q) => m.length === 2 && q.every((x) => m.includes(x))) || []; };
  const d = {
    leitungen: nimm("leitungen", 150, (e) => { const q = (Array.isArray(e.punkte) ? e.punkte.slice(0, 60) : []).map(punkt); if (q.some((x) => !x)) return null; const l = q.reduce((s, x, i) => s + (i ? abstand(x, q[i - 1]) : 0), 0), m = paar(e.medien); return q.length > 1 && l > 6 ? { medien: m, punkte: q, dn: zahl(e.dn, 8, 300), auswahl: medien(e.auswahl), ...frage(e, m.length > 0) } : null; }),
    gegenstaende: nimm("gegenstaende", 150, (e) => { const a = punkt({ x: e.x1, y: e.y1 }), b = punkt({ x: e.x2, y: e.y2 }); if (!a || !b) return null; const was = ist(e.art) ? e.art : "", auswahl = [...new Set((Array.isArray(e.auswahl) ? e.auswahl : []).filter(ist))].slice(0, 6); return was || auswahl.length || text(e.frage, 200) ? { was, x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]), breite_cm: zahl(e.breite_cm, 20, 400), auswahl, ...frage(e, !!was) } : null; }),
    straenge: nimm("straenge", 40, (e) => { const q = punkt(e), m = medien([e.medium]); return q ? { medien: m, x: q[0], y: q[1], auswahl: medien(e.auswahl), ...frage(e, m.length > 0) } : null; }),
    notizen: nimm("notizen", 60, (e) => { const q = punkt(e), t = text(e.text, 200); return q && t ? { text: t, x: q[0], y: q[1] } : null; }),
    hinweise: (Array.isArray(roh.hinweise) ? roh.hinweise : []).map((t) => text(t, 300)).filter(Boolean).slice(0, 12), unlesbar: roh.unlesbar === true, verworfen,
  };
  return felder.some((k) => d[k].length) || !verworfen ? d : null;
}

// ---------- Antwort → Teile ----------
const FAMILIE = [["wanne", "wanne_frei", "wanne_eck"], ["dusche", "dusche_rinne", "dusche_stoepsel"], ["waschtisch", "doppelwaschtisch", "handwaschbecken", "waschtisch_barrierefrei"], ["heizkoerper", "badheizkoerper", "roehrenheizkoerper"], ["spuele", "spuele_gs", "gewerbespuele"], ["wc", "wc_stand", "wc9", "wc45", "wc_barrierefrei"]];
const verwandt = (a, b) => a === b || FAMILIE.some((f) => f.includes(a) && f.includes(b));
/** ort(x, y): Bildpunkt des gesendeten Bildes → Plan in Metern. deckung(punkte) → 0…1, wie viel vom Weg im Foto wirklich ein Strich ist, null = unbekannt */
export function teileAus(p, gid, antwort, ort, deckung = () => null) {
  const aus = [], hier = p.elemente.filter((e) => e.geschoss === gid); let nr = 0; const neu = (x) => { x.id = "t" + ++nr; x.offen = !!x.frage; x.an ??= true; aus.push(x); };
  for (const s of antwort.straenge) {
    const q = ort(s.x, s.y), da = s.medien[0] && hier.some((e) => e.typ === "strang" && passt(e.medium, s.medien[0]) && abstand(e.p, q) < 0.35);
    neu({ art: "strang", medien: s.medien, punkte: [q], auswahl: s.auswahl, alle: false, ...(da ? { an: false, grund: "Steht dort schon im Plan." } : { frage: s.sicher ? "" : s.frage || (s.medien.length ? "Stimmt das?" : "Was für ein Steigstrang ist das?") }) });
  }
  for (const g of antwort.gegenstaende) {
    const a = ort(g.x1, g.y1), b = ort(g.x2, g.y2), q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], da = g.was && hier.some((e) => e.typ === "gegenstand" && verwandt(e.art, g.was) && abstand(mitte(flaecheVon(e)), q) < 0.45);
    neu({ art: "gegenstand", was: g.was, punkte: [q], box: [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])], breite: g.breite_cm / 100, auswahl: g.auswahl, ...(da ? { an: false, grund: "Steht dort schon im Plan." } : { frage: g.sicher ? "" : g.frage || (g.was ? "Stimmt das?" : "Was ist das?") }) });
  }
  for (const l of antwort.leitungen) {
    const punkte = l.punkte.map((q) => ort(q[0], q[1])), k = deckung(punkte), gedruckt = l.medien.length > 0 && l.medien.every((m) => punkte.every((q) => hier.some((e) => e.typ === "leitung" && e.medium === m && e.punkte.some((r, i) => i && lot(e.punkte[i - 1], r, q).d < 0.12))));
    neu({ art: "leitung", medien: l.medien, punkte, dn: l.dn, auswahl: l.auswahl, ...(gedruckt ? { an: false, grund: "Liegt dort schon im Plan." } : { frage: !l.sicher ? l.frage || (l.medien.length ? "Stimmt das?" : "Was für eine Leitung ist das?") : k != null && k < 0.4 ? "Im Foto ist hier kaum ein Strich zu sehen. Stimmt die Leitung?" : "" }) });
  }
  for (const n of antwort.notizen) neu({ art: "text", text: n.text, punkte: [ort(n.x, n.y)], an: false, grund: "Notiz. Nur auf Wunsch als Beschriftung." });
  return aus;
}
export const teilName = (t) => (t.art === "leitung" ? medienText(t.medien) + (t.dn ? ` DN ${t.dn}` : "") : t.art === "strang" ? `Steigstrang ${t.medien.length ? MEDIEN[t.medien[0]].name : ""}`.trim() : t.art === "text" ? `„${t.text}“` : t.was ? KATALOG[t.was].name : "Gegenstand");
/** Kommt so ins Modell: angehakt, keine offene Frage, Art bekannt */
export const bereit = (t) => t.an && !t.offen && (t.art === "text" || (t.art === "gegenstand" ? !!t.was : t.medien.length > 0));

// ---------- Striche im Foto ----------
/** Wo ist im geraden Foto (bild: 1 m = px Bildpunkte) etwas gezeichnet, das nicht zum gedruckten Gebäude gehört? → deckung(punkte) für teileAus */
export function strichbild(p, gid, bild, rahmen, px) {
  const K = 40, b = Math.ceil((rahmen.x1 - rahmen.x0) * K), h = Math.ceil((rahmen.y1 - rahmen.y0) * K), f = px / K, d = bild.data, hell = new Float32Array(b * h), bunt = new Float32Array(b * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) { // dunkelster und buntester Bildpunkt je 2,5 cm
    let m = 255, c = 0; for (let j = Math.floor(y * f); j < (y + 1) * f && j < bild.height; j++) for (let i = Math.floor(x * f); i < (x + 1) * f && i < bild.width; i++) { const k = (j * bild.width + i) * 4, r = d[k], g = d[k + 1], e = d[k + 2]; m = Math.min(m, 0.3 * r + 0.59 * g + 0.11 * e); c = Math.max(c, Math.max(r, g, e) - Math.min(r, g, e)); }
    hell[y * b + x] = m; bunt[y * b + x] = c;
  }
  const F = K, bb = Math.ceil(b / F), papier = [], farbe = []; for (let j = 0; j < Math.ceil(h / F); j++) for (let i = 0; i < bb; i++) { const l = [], c = []; for (let y = j * F; y < Math.min(h, (j + 1) * F); y += 2) for (let x = i * F; x < Math.min(b, (i + 1) * F); x += 2) { l.push(hell[y * b + x]); c.push(bunt[y * b + x]); } l.sort((u, v) => u - v); c.sort((u, v) => u - v); papier.push(l[(l.length * 0.8) | 0]); farbe.push(c[(c.length * 0.3) | 0]); }
  const tinte = new Uint8Array(b * h), wand = new Uint8Array(b * h); for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) { const q = ((y / F) | 0) * bb + ((x / F) | 0), k = y * b + x; if (hell[k] < 0.75 * papier[q] || bunt[k] > farbe[q] + 38) tinte[k] = 1; }
  const S = [...wandkanten(p, gid)]; for (const [u, v] of S) { const n = Math.ceil(abstand(u, v) * K); for (let i = 0; i <= n; i++) { const x = Math.floor((u[0] + ((v[0] - u[0]) * i) / n - rahmen.x0) * K), y = Math.floor((rahmen.y1 - u[1] - ((v[1] - u[1]) * i) / n) * K); for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) if (x + k >= 0 && x + k < b && y + j >= 0 && y + j < h) wand[(y + j) * b + x + k] = 1; } }
  return (punkte) => {
    let n = 0, gut = 0; for (let i = 1; i < punkte.length; i++) { const [u, v] = [punkte[i - 1], punkte[i]], m = Math.max(1, Math.ceil(abstand(u, v) / 0.05)); for (let k = 0; k < m; k++) {
      const x = Math.floor((u[0] + ((v[0] - u[0]) * k) / m - rahmen.x0) * K), y = Math.floor((rahmen.y1 - u[1] - ((v[1] - u[1]) * k) / m) * K); let an = 0, frei = 0; for (let j = -4; j <= 4; j++) for (let e = -4; e <= 4; e++) { const X = x + e, Y = y + j; if (X < 0 || Y < 0 || X >= b || Y >= h || wand[Y * b + X]) continue; frei++; an ||= tinte[Y * b + X]; } if (frei > 20) { n++; gut += an ? 1 : 0; } } }
    return n < 4 ? null : gut / n;
  };
}

// ---------- Leitungen gerade ziehen ----------
// Hauptrichtung des Gebäudes in Grad (0 bis 90)
export function hauptwinkel(p, gid) { let c = 0, s = 0; for (const w of p.elemente) if (w.typ === "wand" && w.geschoss === gid) { const l = abstand(w.a, w.b), a = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 4; c += l * Math.cos(a); s += l * Math.sin(a); } return c || s ? Math.atan2(s, c) / 4 : 0; }
const schnitt = (a, b) => { const n = a.u[0] * b.u[1] - a.u[1] * b.u[0]; if (Math.abs(n) < 0.05) return null; const t = ((b.q[0] - a.q[0]) * b.u[1] - (b.q[1] - a.q[1]) * b.u[0]) / n; return [a.q[0] + a.u[0] * t, a.q[1] + a.u[1] * t]; };
const fuss = (g, q) => { const t = (q[0] - g.q[0]) * g.u[0] + (q[1] - g.q[1]) * g.u[1]; return [g.q[0] + g.u[0] * t, g.q[1] + g.u[1] * t]; };
// Zittriger Strich → gerade Stücke { u: Richtung, q: Punkt darauf } samt Anfang und Ende
function stuecke(roh, w0) {
  let pk = vereinfachen(roh.map((q) => [q[0], q[1]]), 0.09).filter((q, i, l) => !i || abstand(q, l[i - 1]) > 0.02);
  for (let weg = true; weg && pk.length > 2;) { weg = false; for (let i = 1; i < pk.length; i++) if (abstand(pk[i], pk[i - 1]) < 0.13) { if (i === 1) pk.splice(1, 1); else if (i === pk.length - 1) pk.splice(i - 1, 1); else pk.splice(i - 1, 2, [(pk[i][0] + pk[i - 1][0]) / 2, (pk[i][1] + pk[i - 1][1]) / 2]); weg = true; break; } }
  if (pk.length < 2) return null; const G = [];
  for (let i = 1; i < pk.length; i++) {
    const a = pk[i - 1], b = pk[i], l = abstand(a, b), w = Math.atan2(b[1] - a[1], b[0] - a[0]) - w0, V = Math.PI / 4, k = Math.round(w / V), gerade = Math.round(w / (2 * V)) * 2, r = Math.abs(w - gerade * V) < 0.31 ? gerade * V : Math.abs(w - k * V) < 0.24 ? k * V : w;
    const g = { u: [Math.cos(r + w0), Math.sin(r + w0)], q: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l }, v = G[G.length - 1];
    if (v && v.u[0] * g.u[0] + v.u[1] * g.u[1] > 0.995) { if (abstand(fuss(v, g.q), g.q) < 0.2) { const s = v.l + g.l; v.q = [(v.q[0] * v.l + g.q[0] * g.l) / s, (v.q[1] * v.l + g.q[1] * g.l) / s]; v.l = s; continue; } G.push({ u: [-g.u[1], g.u[0]], q: a, l: 0 }); } // Versatz: rechtwinklig verbinden
    else if (v && v.u[0] * g.u[0] + v.u[1] * g.u[1] < -0.995) G.push({ u: [-g.u[1], g.u[0]], q: a, l: 0 });
    G.push(g);
  }
  return { G, a: fuss(G[0], pk[0]), e: fuss(G[G.length - 1], pk[pk.length - 1]) };
}
const zug = (s) => { const r = [s.a]; for (let i = 1; i < s.G.length; i++) { const x = schnitt(s.G[i - 1], s.G[i]); if (x) r.push(x); } r.push(s.e); return r; };
/** Freihandstrich → gerade Leitung in 45°-Schritten zum Gebäude, höchstens so viel verschoben, wie die Hand gezittert hat */
export function begradigen(roh, w0 = 0) { const s = stuecke(roh, w0); return s ? bereinigen(zug(s)) : null; }
// Ein Ende genau auf das Ziel legen: das letzte Stück rückt zur Seite, wenn es geht, sonst kommt ein Knick dazu
function endeAuf(pk, ziel, w0, frei) {
  const n = pk.length, e = pk[n - 1], d = pk[n - 2], l = abstand(d, e) || 1, u = [(e[0] - d[0]) / l, (e[1] - d[1]) / l], quer = (ziel[0] - d[0]) * -u[1] + (ziel[1] - d[1]) * u[0], vor = (ziel[0] - d[0]) * u[0] + (ziel[1] - d[1]) * u[1];
  if (Math.abs(quer) < 0.002 && vor > 0) return [...pk.slice(0, -1), ziel];
  if (n === 2 && frei && vor > 0.15 && Math.abs(quer) < 0.35) return [[d[0] - u[1] * quer, d[1] + u[0] * quer], ziel]; // das andere Ende hängt noch nirgends: ganz verschieben
  if (n > 2 && vor > 0.03) { // Stück davor verlängern oder kürzen
    const c = pk[n - 3], s = schnitt({ u: [d[0] - c[0], d[1] - c[1]].map((x) => x / (abstand(c, d) || 1)), q: c }, { u, q: ziel });
    if (s && abstand(s, d) < 0.7 && (s[0] - c[0]) * (d[0] - c[0]) + (s[1] - c[1]) * (d[1] - c[1]) > 0.0025) return [...pk.slice(0, -2), s, ziel];
  }
  const D = (q, w) => [q[0] * Math.cos(w) - q[1] * Math.sin(w), q[0] * Math.sin(w) + q[1] * Math.cos(w)], weg = (von) => knick(D(von, -w0), D(ziel, -w0), 0).map((q) => D(q, w0));
  return [...pk.slice(0, -1), ...weg(vor > 0.15 ? d : e).slice(vor > 0.15 ? 1 : 0)];
}

// ---------- Übernehmen ----------
const Z = { abwasser: 0.05, trinkwasser: 0.1, heizung: 0.08 }; // Höhe wie beim Zeichnen von Hand (werkzeuge.py)
const grad = (n) => rund(((Math.atan2(-n[0], n[1]) * 180) / Math.PI + 360) % 360, 2);
// Nächste Wandfläche: { p, drehung, frei }, längs so, dass das Gerät auf die Fläche passt
function anDieWand(p, gid, q, breite, tiefe, box) {
  const raum = raumBei(p, gid, q), kanten = [], W = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid);
  if (raum) { const U = raum.umriss; U.forEach((a, i) => kanten.push([a, U[(i + 1) % U.length]])); }
  else for (const w of W) { const u = wandUmriss(w, W), l = [(w.b[0] - w.a[0]), (w.b[1] - w.a[1])], L = Math.hypot(...l) || 1; u.forEach((a, i) => { const b = u[(i + 1) % u.length], d = abstand(a, b); if (d > 0.2 && Math.abs((b[0] - a[0]) * l[1] - (b[1] - a[1]) * l[0]) / (d * L) < 0.05) kanten.push([a, b]); }); }
  let best = null;
  for (const [a, b] of kanten) {
    const l = abstand(a, b); if (l < 0.25) continue; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], f = lot(a, b, q), s = Math.sign((q[0] - a[0]) * -u[1] + (q[1] - a[1]) * u[0]) || 1, n = [-u[1] * s, u[0] * s];
    if (f.d > Math.max(tiefe, 0.35) + 0.45) continue;
    // Ein langes schmales Symbol steht mit seiner langen Seite an der Wand, ein WC mit der kurzen
    const laengs = box ? Math.abs(box[0] * u[0]) + Math.abs(box[1] * u[1]) : 0, quer = box ? Math.abs(box[0] * u[1]) + Math.abs(box[1] * u[0]) : 0, falsch = box && Math.max(laengs, quer) > 1.3 * Math.min(laengs, quer) && breite !== tiefe && laengs > quer !== breite > tiefe;
    const c = Math.max(0, f.d - quer / 2) + (falsch ? 0.4 : 0) + (l < breite ? 0.5 : 0); if (best && c >= best.c - 1e-6) continue;
    const t = l > breite + 0.02 ? Math.min(l - breite / 2 - 0.005, Math.max(breite / 2 + 0.005, f.t * l)) : l / 2; best = { c, p: [rund(a[0] + u[0] * t, 3), rund(a[1] + u[1] * t, 3)], drehung: grad(n), a, b, u, n };
  }
  return best;
}
function gegenstandSetzen(p, gid, t) {
  const k = KATALOG[t.was], q = t.punkte[0], f = { geschoss: gid, art: t.was, p: [rund(q[0], 2), rund(q[1], 2)] }; let hinweis = "";
  if (k.streckbar) { const lang = t.breite || (t.was === "heizkoerper" && t.box ? Math.max(...t.box) : 0); if (lang) f.breite = t.was === "heizkoerper" ? PLATTEN_LAENGEN.reduce((a, b) => (Math.abs(b - lang) < Math.abs(a - lang) ? b : a)) : rund(lang, 2); }
  if (!k.mittig && !k.papier) {
    const w = anDieWand(p, gid, q, f.breite || k.breite, k.tiefe, t.box);
    if (w) {
      f.p = w.p; f.drehung = w.drehung;
      if (/heizkoerper$/.test(t.was)) for (const o of p.elemente) if (o.typ === "oeffnung" && o.art === "fenster") { // mittig unters Fenster
        const v = p.elemente.find((x) => x.id === o.wand); if (!v || v.geschoss !== gid) continue; const l = abstand(v.a, v.b) || 1, m = [v.a[0] + ((v.b[0] - v.a[0]) * o.abstand) / l, v.a[1] + ((v.b[1] - v.a[1]) * o.abstand) / l], z = lot(w.a, w.b, m); if (z.d < v.dicke / 2 + 0.05 && abstand(z.p, w.p) < 0.35) f.p = z.p.map((x) => rund(x, 3));
      }
    } else hinweis = "Keine Wand in der Nähe, steht frei im Raum.";
  }
  const e = neuesElement("gegenstand", f); if (k.hindernis) e.spiegel = freieSeite(p, e); if (k.anDerWand) Object.assign(e, einbauFuer(p, e)); p.elemente.push(e);
  const auf = stoesstAn(p, e); if (auf.length) hinweis = `Steht auf ${KATALOG[auf[0].art].name}. Bitte verschieben.`;
  return { id: e.id, hinweis };
}
function strangSetzen(p, gid, t) {
  const m = t.medien[0], q = t.punkte[0].map((x) => rund(x, 3)), l = geschosseSortiert(p), i = l.findIndex((g) => g.id === gid), ab = MEDIEN[m].gewerk === "abwasser", unten = i === 0, oben = i === l.length - 1;
  // Steht er in einem anderen Geschoss schon an dieser Stelle, ist es derselbe Strang
  const da = p.elemente.find((e) => e.typ === "strang" && e.medium === m && e.geschoss !== gid && abstand(e.p, q) < 0.35 && !p.elemente.some((x) => x.typ === "strang" && x.strang === e.strang && x.geschoss === gid));
  let pfeil = m === "lu" ? "durch_lueftung" : ab ? (oben ? "ab_lueftung" : unten ? "ende_von_oben" : "durch_ab") : unten ? "start_auf" : oben ? "ende_von_unten" : "durch_auf"; if (!PFEILE[pfeil]) pfeil = "durch_ab";
  const e = neuesElement("strang", { geschoss: gid, medium: m, p: da ? [da.p[0], da.p[1]] : q, pfeil, strang: da ? da.strang : naechsterStrang(p, m), dn: da ? da.dn : dnPassend(rohrVorgabe(p, MEDIEN[m].gewerk), MEDIEN[m].dn) }); p.elemente.push(e);
  const ids = [e.id]; if (t.alle && l.length > 1) ids.push(...strangUebernehmen(p, e.id, strangVorschlaege(p, e).filter((x) => !x.da).map(({ geschoss, pfeil: x }) => ({ geschoss, pfeil: x }))));
  return { id: e.id, ids, hinweis: da ? `Gehört zu ${da.strang}.` : "" };
}
// Wo darf dieses Leitungsende hin? { p, art, dn, el } oder null
function zielFuer(p, gid, medium, q, eigene, belegt) {
  let best = null; const rein = (d, x) => { if (!best || d < best.d) best = { d, ...x }; };
  for (const e of p.elemente) {
    if (e.geschoss !== gid || (e.typ !== "gegenstand" && e.typ !== "strang")) continue; const an = anschluesse(e, p.massstab).filter((a) => passt(a.medium, medium) && !belegt.has(e.id + "|" + a.id)); if (!an.length) continue;
    const k = KATALOG[e.art], drin = e.typ === "gegenstand" && !k.papier && (() => { const F = flaecheVon(e); return imUmriss(F, q) || F.some((a, i) => lot(a, F[(i + 1) % 4], q).d < 0.2); })();
    for (const a of an) { const d = abstand(a.p, q); if (drin || d < 0.45) rein(drin ? d * 0.3 : d, { p: [a.p[0], a.p[1]], art: e.typ, dn: a.dn, el: e.id, an: a.id }); }
  }
  if (!best) for (const e of p.elemente) if (e.typ === "leitung" && e.geschoss === gid && !eigene.has(e.id) && passt(e.medium, medium)) {
    for (const x of [e.punkte[0], e.punkte[e.punkte.length - 1]]) { const d = abstand(x, q); if (d < 0.3) rein(d * 0.5, { p: [x[0], x[1]], art: "ende", el: e.id }); }
    for (let i = 1; i < e.punkte.length; i++) { const f = lot(e.punkte[i - 1], e.punkte[i], q); if (f.d < 0.3) rein(f.d, { p: f.p, art: "leitung", el: e.id }); }
  }
  return best;
}
/**
 * Teile ins Projekt übernehmen (ändert p). → { ids: { Teil-Id: [Element-Ids] }, hinweise: { Teil-Id: Text }, alle: [Element-Ids] }
 * opt.texte = false: ohne Beschriftung (für die Vorschau)
 */
export function anwenden(p, gid, teile, opt = {}) {
  const ids = {}, hinweise = {}, w0 = hauptwinkel(p, gid), L = teile.filter(bereit), merke = (t, r) => { ids[t.id] = r.ids || [r.id]; if (r.hinweis) hinweise[t.id] = r.hinweis; }, inLeitung = (t) => t.art === "gegenstand" && KATALOG[t.was].inLeitung;
  for (const t of L) if (t.art === "strang") merke(t, strangSetzen(p, gid, t));
  for (const t of L) if (t.art === "gegenstand" && !inLeitung(t)) merke(t, gegenstandSetzen(p, gid, t));
  const belegt = new Set(), auftraege = [];
  for (const t of L) if (t.art === "leitung") {
    const pk = begradigen(t.punkte, w0); if (!pk || pk.length < 2) { hinweise[t.id] = "Der Strich ist zu kurz."; continue; }
    let wege = [pk]; // Paar: zwei Leitungen nebeneinander, so herum, dass sie besser zu den Anschlüssen passen
    if (t.medien.length === 2) { const s = [versetzt(pk, 0.05), versetzt(pk, -0.05)], teuer = ([a, b]) => [a, b].reduce((x, y, i) => x + [y[0], y[y.length - 1]].reduce((u, q) => { const z = zielFuer(p, gid, t.medien[i], q, new Set(), belegt); return u + (z ? abstand(z.p, q) : 0.3); }, 0), 0); wege = teuer(s) <= teuer([s[1], s[0]]) ? s : [s[1], s[0]]; }
    const neu = t.medien.map((m, i) => neuesElement("leitung", { geschoss: gid, medium: m, z: Z[MEDIEN[m].gewerk], punkte: wege[i], ...(MEDIEN[m].gewerk === "abwasser" && m !== "lu" ? { gefaelle: MEDIEN[m].gefaelle || 1 } : {}) }));
    p.elemente.push(...neu); ids[t.id] = neu.map((e) => e.id); for (const e of neu) auftraege.push([t, e]);
  }
  // Erst alle Enden an Gegenständen und Strängen, dann die übrigen an anderen Leitungen: So liegt fest, woran abgezweigt wird
  const offen = []; for (const [t, e] of auftraege) for (const vorn of [true, false]) offen.push({ t, e, vorn });
  const lose = {}; for (const runde of [0, 1]) for (const o of offen) {
    if (o.ok) continue; const { t, e, vorn } = o, q = e.punkte[vorn ? 0 : e.punkte.length - 1], z = zielFuer(p, gid, e.medium, q, new Set([e.id]), belegt); if (!z) { if (runde) lose[t.id] = (lose[t.id] || 0) + 1; continue; }
    if (!runde && (z.art === "ende" || z.art === "leitung")) continue;
    const pk = vorn ? [...e.punkte].reverse() : e.punkte, n = endeAuf(pk, z.p, w0, !offen.some((x) => x.e === e && x !== o && x.ok)); e.punkte = bereinigen(vorn ? n.reverse() : n); o.ok = z; if (z.an && z.art === "gegenstand") belegt.add(z.el + "|" + z.an);
  }
  for (const [t, e] of auftraege) {
    const [a, b] = offen.filter((o) => o.e === e).map((o) => o.ok), g = MEDIEN[e.medium].gewerk, dn = t.dn || Math.max(0, ...[a, b].filter((x) => x && x.art === "gegenstand").map((x) => x.dn || 0)) || MEDIEN[e.medium].dn;
    e.dn = dnPassend(rohrVorgabe(p, g), dn); if (t.dn) e.dnFest = true;
    if (g === "abwasser" && ((b && b.art === "gegenstand" && !KATALOG[(p.elemente.find((x) => x.id === b.el) || {}).art].ende && !(a && a.art === "gegenstand")) || (a && a.art === "strang" && !(b && b.art === "strang")))) e.punkte = [...e.punkte].reverse(); // Abwasser fließt vom Gegenstand weg
    if (e.punkte.length < 2 || e.punkte.reduce((s, q, i) => s + (i ? abstand(q, e.punkte[i - 1]) : 0), 0) < 0.03) { p.elemente = p.elemente.filter((x) => x !== e); ids[t.id] = ids[t.id].filter((i) => i !== e.id); hinweise[t.id] = "Der Strich ist zu kurz."; }
    else if (lose[t.id]) hinweise[t.id] = lose[t.id] > (t.medien.length > 1 ? 2 : 1) ? "Beide Enden sind noch nicht angeschlossen." : "Ein Ende ist noch nicht angeschlossen.";
  }
  for (const t of L) if (inLeitung(t)) {
    let best = null; for (const e of p.elemente) if (e.typ === "leitung" && e.geschoss === gid) e.punkte.forEach((b, i) => { if (!i) return; const f = lot(e.punkte[i - 1], b, t.punkte[0]); if (f.d < 0.5 && (!best || f.d < best.d)) best = { d: f.d, p: f.p, w: (Math.atan2(b[1] - e.punkte[i - 1][1], b[0] - e.punkte[i - 1][0]) * 180) / Math.PI }; });
    const e = neuesElement("gegenstand", { geschoss: gid, art: t.was, p: (best ? best.p : t.punkte[0]).map((x) => rund(x, 3)), drehung: best ? rund((best.w + 360) % 360, 2) : 0 }); p.elemente.push(e); merke(t, { id: e.id, hinweis: best ? "" : "Liegt auf keiner Leitung." });
  }
  for (const t of L) if (t.art === "text") { const e = neuesElement("text", { geschoss: gid, p: t.punkte[0].map((x) => rund(x, 3)), text: t.text }); p.elemente.push(e); merke(t, { id: e.id }); }
  const alle = Object.values(ids).flat();
  if (opt.texte !== false) autoBeschriften(p, gid, { ids: alle.filter((i) => { const e = p.elemente.find((x) => x.id === i); return e && (e.typ === "leitung" || e.typ === "strang") && e.geschoss === gid; }), min: 1.2 });
  return { ids, hinweise, alle };
}
/** Vorschau: genau das Ergebnis von anwenden(), das Projekt bleibt unverändert. → { …, bild: { Teil-Id: [Teile aus szene.js] } } */
export function vorschau(p, gid, teile) {
  const q = klon({ ...p, hintergrund: [], elemente: p.elemente.filter((e) => e.geschoss === gid || e.typ === "strang") }), r = anwenden(q, gid, teile, { texte: false }), von = new Map(Object.entries(r.ids).flatMap(([t, l]) => l.map((i) => [i, t]))), bild = {};
  for (const x of szene(q, gid, { alleLayer: true })) if (von.has(x.e)) (bild[von.get(x.e)] ||= []).push({ ...x, farbe: x.farbe || ((q.layer.find((y) => y.id === x.l) || {}).farbe) });
  return { ...r, bild };
}
