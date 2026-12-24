// =====================================================================
//  TGA-CAD – Strangschema Abwasser: Zeichnung
//  Macht aus Schema und Rechenergebnis einfache Zeichenteile in mm auf dem Blatt (x nach rechts, y nach oben).
//  Bildschirm, DXF und PDF nutzen dieselben Teile, damit alle drei gleich aussehen.
//    { t:"l", p:[x,y,…], zu?, voll?, b, s:"voll"|"strich"|"strichpunkt", layer, id? }   Linienzug
//    { t:"k", x, y, r, voll?, b, layer, id? }                                          Kreis
//    { t:"t", x, y, text, h, anker:"l"|"m"|"r", dreh?, fett?, warnung?, layer, id? }   Text, y = Grundlinie
// =====================================================================
import { KATALOG } from "./katalog.js";
import { zeichenFormen } from "./szene.js";
import { EINBAU, finden, hatStrecke, durchlaufen, straenge, hatStrang, nameVon, regenStrang, fuehrt, hauptkette } from "./schema-modell.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";

// Papiermaße in mm
const M = { platz: 14, neben: 13, symbol: 13, ebene: 6, kopf: 15, dach: 20, grund: 19, links: 34, rand: 6, strangLuecke: 6, schraeg: 2.5 };
export const KURZ = Object.fromEntries(Object.values(KATALOG).filter((k) => k.kurz).map((k) => [k.art, k.kurz]));
const zahl = (v, n = 1) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });

// Seitenansicht der Gegenstände: Mitte unten = Abfluss, mm
const B = (x, y, b, h) => [x, y, x + b, y, x + b, y + h, x, y + h];
const SYMBOL = Object.fromEntries(Object.values(KATALOG).filter((k) => k.seite).map((k) => [k.art, k.seite]));
// Einbauteile in mm, Mitte auf der Leitung: [{ p:[[x,y]…], zu, voll } | { t, x, y, h }]
const EINBAUBILD = Object.fromEntries(Object.keys(EINBAU).map((a) => [a, zeichenFormen(KATALOG[a].einbauZeichen || KATALOG[a].zeichen)]));
const halbeBreite = (art) => Math.max(...EINBAUBILD[art].flatMap((f) => (f.p ? f.p.map((q) => Math.abs(q[0])) : [0])));
const einbauBreite = (st) => (st.einbau || []).filter((e) => EINBAUBILD[e]).reduce((s, e, i) => s + 2 * halbeBreite(e) + (i ? 0.8 : 0), 0);
// Mehr als ein, zwei Einbauteile brauchen ein längeres Leitungsstück
const mehrPlatz = (st) => Math.max(0, einbauBreite(st || {}) - 8);
export function einbauSvg(art) {
  const d = EINBAUBILD[art].map((f) => (f.t ? `<text x="${f.x}" y="${-f.y + f.h * 0.36}" font-size="${f.h * 1.15}" text-anchor="middle" fill="currentColor" stroke="none">${f.t}</text>` : `<path d="M${f.p.map((q) => `${q[0]} ${-q[1]}`).join("L")}${f.zu ? "Z" : ""}"${f.voll ? ' fill="currentColor"' : ""}/>`)).join("");
  return `<svg viewBox="-4 -4 8 7" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".35" stroke-linejoin="round">${d}</g></svg>`;
}
export function symbolSvg(art) {
  const f = SYMBOL[art] || SYMBOL.bodenablauf;
  const d = f.map((q) => (q[0] === "k" ? `<circle cx="${q[1]}" cy="${-q[2]}" r="${q[3]}"/>` : `<path d="M${q[1].map((v, i) => (i % 2 ? -v : v)).join(" ")}${q[0] === "z" ? "Z" : ""}"/>`)).join("");
  return `<svg viewBox="-6 -9 12 10" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".55" stroke-linejoin="round">${d}</g></svg>`;
}

// Breite einer Kette ohne Stränge darin
const breite = (kette) => kette.reduce((s, t) => s + (t.typ === "zweig" ? breite(t.teile) + 3 : t.typ === "strang" ? 0 : M.platz) + mehrPlatz(t.strecke), 0);
const tiefe = (kette) => Math.max(0, ...kette.map((t) => (t.typ === "zweig" ? 1 + tiefe(t.teile) : 0)));
const nurEtage = (t) => { let g = null, ok = !hatStrang(t.teile); durchlaufen(t.teile, (x) => { if (x.typ === "gegenstand") { if (g && g !== x.geschoss) ok = false; g = x.geschoss; } }); return ok ? g : null; };

// ergebnis = Rückgabe von schemaRechnen(). Liefert { teile, breite, hoehe, ziele, y: Höhen, … }
export function schemaZeichnen(schema, ergebnis = { teile: {} }, opt = {}) {
  const R = ergebnis.teile, aus = [], stellen = [];
  const G = [...schema.geschosse].sort((a, b) => a.z - b.z), nr = new Map(G.map((g, i) => [g.id, i]));
  let eb = 0; durchlaufen(schema.teile, (t) => { if (t.typ === "strang") for (const a of t.anschluesse) eb = Math.max(eb, tiefe(a.teile)); if (t.typ === "zweig" && !hatStrang(t.teile)) eb = Math.max(eb, tiefe(t.teile)); });
  const grundEbenen = tiefe(schema.teile);
  const symbolY = 7 + eb * M.ebene + M.symbol, band = symbolY + M.kopf;
  const yGrund = 0, y0 = M.grund + grundEbenen * M.ebene, yG = (g) => y0 + nr.get(g) * band, yDach = y0 + G.length * band;
  const spiegel = schema.kanal && schema.kanal.seite === "l" ? -1 : 1; // gezeichnet wird mit dem Kanal rechts, am Ende gespiegelt
  const seiteVon = (a) => (spiegel > 0 ? a.seite : a.seite === "l" ? "r" : "l"); // a.seite meint die Seite auf dem fertigen Blatt

  const linie = (p, layer, mehr = {}) => aus.push({ t: "l", p, layer, b: 0.5, s: "voll", ...mehr });
  const text = (x, y, txt, h, mehr = {}) => aus.push({ t: "t", x, y, text: txt, h, anker: "m", layer: "text", ...mehr });
  const lr = (st) => (st && st.medium) || "sw";
  // Beschriftung eines Leitungsstücks. Klein festgelegte Dimensionen werden rot.
  // Ohne Gegenstände gibt es nichts zu bemessen, dann steht dort auch nichts
  const dnText = (key) => { const r = R[key]; return r && (r.summeDu > 0 || r.regen > 0) ? `DN ${r.dn}` : ""; };
  const warnt = (key) => !!(R[key] && R[key].warnung);
  // Farbe nach dem, was in der Leitung fließt: Schmutz-, Regen- oder Mischwasser
  const art = new Map(), merke = (key, kette) => { const f = fuehrt(kette); art.set(key, f.regen ? (f.schmutz ? "mw" : "rw") : "sw"); };
  durchlaufen(schema.teile, (t, k) => { merke(t.id + ":s", k.kette.slice(0, k.i + 1)); merke(t.id + ":a", [t]); if (t.typ === "strang") merke(t.id + ":f", [t]); });
  const leitung = (p, key) => linie(p, art.get(key) || "sw", { id: key, warnung: warnt(key) });
  const dn = (x, y, key, mehr = {}) => { const d = dnText(key); if (d) text(x, y, d, 2, { id: key, warnung: warnt(key), ...mehr }); };
  function einbau(st, x, y, key, senkrecht, rueck) {
    // In Fließrichtung: liegend mittig um x (rueck = fließt nach links), senkrecht von y nach unten
    const l = { layer: "sanitaer", id: key, b: 0.25 }; let d = senkrecht ? 0 : -einbauBreite(st) / 2;
    const folge = (st.einbau || []).filter((e) => EINBAUBILD[e]); if (rueck) folge.reverse();
    folge.forEach((e, i) => {
      const w = halbeBreite(e); if (i || !senkrecht) d += w; if (i) d += 0.8;
      const X = senkrecht ? x : x + d, Y = senkrecht ? y - d : y, ort = (q) => (senkrecht ? [X - q[1], Y + q[0]] : [X + q[0], Y + q[1]]);
      for (const f of EINBAUBILD[e]) {
        if (f.t) aus.push({ t: "t", x: X + (senkrecht ? 0 : f.x), y: Y + (senkrecht ? f.x : f.y) - f.h * 0.36, text: f.t, h: f.h, anker: "m", fett: true, ...l });
        else linie(f.p.flatMap(ort), l.layer, { ...l, zu: f.zu, voll: f.voll || (f.zu ? "weiss" : undefined) });
      }
      d += w;
    });
  }
  function symbol(t, x, y) {
    for (const q of SYMBOL[t.art] || SYMBOL.bodenablauf) {
      if (q[0] === "k") aus.push({ t: "k", x: x + q[1], y: y + q[2], r: q[3], b: 0.25, layer: "sanitaer", id: t.id });
      else linie(q[1].map((v, i) => (i % 2 ? y + v : x + v)), "sanitaer", { b: 0.25, zu: q[0] === "z", id: t.id });
    }
    text(x, y + 9.6, KURZ[t.art] || nameVon(t).slice(0, 4), 2.2, { id: t.id, fett: true });
    if (t.name) text(x, y + 12.4, t.name.length > 11 ? t.name.slice(0, 10) + "…" : t.name, 1.5, { id: t.id });
  }
  // Fallleitung vom Gegenstand auf die Kette: erst senkrecht, dann schräg in Fließrichtung
  const einlauf = (x, yOben, yUnten, dir, key) => leitung([x, yOben, x, yUnten + M.schraeg, x - dir * M.schraeg, yUnten], key);

  // Zeichnet eine Kette. xZiel = Mündung, xAb = ab hier ist Platz, dir = Richtung vom Ziel weg (+1 rechts, −1 links).
  // art: { grund } = Grundleitung (Teile stehen auf ihrem Geschoss), sonst liegt sie im Geschoss. frei() liefert die belegte Breite darüber.
  function kette(teile, xZiel, xAb, dir, y, ctx) {
    let x = xAb; const stoss = [];
    for (let i = teile.length - 1; i >= 0; i--) {
      const t = teile[i], erstes = i === 0;
      x += dir * mehrPlatz(t.strecke);
      if (t.typ === "gegenstand") {
        // Dachabläufe im obersten Geschoss sitzen auf der Dachlinie
        const X = x + dir * M.platz / 2, yS = KATALOG[t.art].dachlinie && nr.get(t.geschoss) === G.length - 1 ? yDach - 1.8 : ctx.grund ? yG(t.geschoss) + symbolY : ctx.yS;
        symbol(t, X, yS);
        einlauf(X, yS, y, dir, t.id + ":a");
        const mitte = ctx.grund ? yS - 6.5 : yS - (t.leitung.einbau || []).length * 1.8 - 6.5;
        dn(X - 0.8, mitte, t.id + ":a", { dreh: 90 });
        einbau(t.leitung, X, ctx.grund ? yG(t.geschoss) - 5 : yS - 2, t.id + ":a", true);
        stoss.push({ i, t, x: X - dir * M.schraeg, key: hatStrecke(teile, i) ? t.id + ":s" : t.id + ":a", st: erstes ? null : t.strecke });
        stellen.push({ kette: teile, i, x: X, ...ctx.ort, geschoss: t.geschoss, dir });
        x += dir * M.platz;
      } else if (t.typ === "zweig") {
        const etage = ctx.grund ? nurEtage(t) : null, jx = x + dir * 1.5;
        const yZ = etage ? yG(etage) + 7 : y + M.ebene;
        const ende = kette(t.teile, jx, x + dir * 3, dir, yZ, etage ? { ort: { zweig: t.id, geschoss: etage }, yS: yG(etage) + symbolY } : { ...ctx, muendung: false });
        const letzt = t.teile[t.teile.length - 1].id + ":s";
        leitung([jx, yZ, jx, y + M.schraeg, jx - dir * M.schraeg, y], letzt);
        stoss.push({ i, t, x: jx - dir * M.schraeg, key: t.id + ":s", st: t.strecke });
        if (ctx.grund) stellen.push({ kette: teile, i, x: (x + ende) / 2, dir });
        x = ende;
      } else {
        // Strang: Platz auf beiden Seiten, erst jenseits von allem, was darüber schon belegt ist
        const w = weite(t), nah = dir > 0 ? w.l : w.r, fern = dir > 0 ? w.r : w.l;
        if (ctx.belegt) x = dir > 0 ? Math.max(x, ctx.belegt()) : Math.min(x, ctx.belegt());
        const X = x + dir * (nah + M.strangLuecke / 2);
        strang(t, X, y, dir, erstes);
        stoss.push({ i, t, x: X - dir * M.schraeg, key: t.id + ":s", st: t.strecke });
        if (ctx.grund) stellen.push({ kette: teile, i, x: X, strang: t.id, dir });
        x = X + dir * (fern + M.strangLuecke / 2);
      }
    }
    // liegende Stücke zwischen den Stößen
    stoss.forEach((s, n) => {
      const bis = n === 0 ? xZiel : stoss[n - 1].x;
      if (Math.abs(bis - s.x) < 0.01) return;
      leitung(n === 0 && ctx.muendung ? [s.x, y, bis + dir * M.schraeg, y, bis, y - M.schraeg] : [s.x, y, bis, y], s.key);
      const m = (s.x + bis) / 2, lang = Math.abs(bis - s.x);
      const platz = n === 0 && ctx.muendung ? m + dir * 0.6 : m;
      if (s.st && lang > 6) {
        const tiefer = (s.st.einbau || []).length ? 1.9 : 0;
        dn(platz, y - 2.8 - tiefer, s.key);
        if (ctx.grund && lang > 9) { const z = [s.st.gefaelle != null && zahl(s.st.gefaelle, s.st.gefaelle % 1 ? 1 : 0) + " %", s.st.laenge ? zahl(s.st.laenge) + " m" : ""].filter(Boolean).join(" · "); if (z) text(m, y - 5.4 - tiefer, z, 1.6, { id: s.key }); }
      }
      if (s.st) einbau(s.st, m, y, s.key, false, dir > 0);
      else if (s.t.typ === "gegenstand" && (s.t.strecke.einbau || []).length) einbau(s.t.strecke, m, y, s.key, false, dir > 0);
    });
    return x;
  }
  // Platzbedarf eines Strangs nach links und rechts
  function weite(s) {
    const w = { l: 7, r: 7 };
    for (const seite of ["l", "r"]) {
      let fest = 0;
      for (const a of s.anschluesse) if (seiteVon(a) === seite) fest = Math.max(fest, M.neben - 4 + breite(a.teile));
      let x = fest;
      for (const a of s.anschluesse) if (seiteVon(a) === seite) durchlaufenEbene(a.teile, (t) => { const k = weite(t); x += k.l + k.r + M.strangLuecke; });
      w[seite] = Math.max(w[seite], x);
    }
    return w;
  }
  function durchlaufenEbene(k, fn) { for (const t of k) { if (t.typ === "strang") fn(t); if (t.typ === "zweig") durchlaufenEbene(t.teile, fn); } }

  function strang(s, X, yUnten, dir, erstes) {
    const key = s.id + ":f", a = [...s.anschluesse].sort((p, q) => nr.get(p.geschoss) - nr.get(q.geschoss));
    const regen = regenStrang(s), oberst = a.length ? Math.max(...a.map((q) => nr.get(q.geschoss))) : G.length - 1;
    const yOben = y0 + oberst * band + 7;
    // Fußpunkt läuft schräg in die Kette ein
    if (erstes) leitung([X, yOben, X, yUnten + M.schraeg], key), leitung([X, yUnten + M.schraeg, X - dir * M.schraeg, yUnten], key);
    else leitung([X, yOben, X, yUnten + M.schraeg, X - dir * M.schraeg, yUnten], key);
    // Entlüftung
    const lu = { id: key, s: "strich", b: 0.35 };
    let yKopf = yOben;
    if (s.lueftung === "dach") {
      yKopf = yDach + 9;
      linie([X, yOben, X, yKopf], "lu", lu); linie([X - 1.6, yKopf, X + 1.6, yKopf], "lu", { ...lu, s: "voll" }); linie([X - 1.6, yKopf + 1.5, X, yKopf + 2.6, X + 1.6, yKopf + 1.5], "lu", { ...lu, s: "voll" });
      text(X, yKopf + 7.4, s.name, 3, { id: key, fett: true });
      const d = dnText(key); if (d) text(X, yKopf + 4, "LÜ " + d, 1.8, { id: key });
    } else {
      yKopf = Math.min(yOben + 12, y0 + (oberst + 1) * band - 9);
      if (s.lueftung === "ventil") { linie([X, yOben, X, yKopf], "lu", lu); linie([X - 1.5, yKopf, X + 1.5, yKopf, X + 1.5, yKopf + 2.4, X - 1.5, yKopf + 2.4], "lu", { ...lu, s: "voll", zu: true }); linie([X - 1.5, yKopf, X + 1.5, yKopf + 2.4], "lu", { ...lu, s: "voll" }); }
      else { yKopf = yOben; linie([X - 1.4, yKopf, X + 1.4, yKopf], regen ? "rw" : "sw", { id: key }); }
      text(X, yKopf + 4, s.name, 3, { id: key, fett: true });
    }
const kopfFrei = s.lueftung === "dach"; let beschriftet = false;
    for (let i = 0; i <= oberst; i++) if (y0 + i * band + symbolY > yUnten + 6 && (kopfFrei || i < oberst)) { dn(X - 0.9, y0 + i * band + symbolY - 2, key, { dreh: 90 }); beschriftet = true; }
    if (!beschriftet) dn(X - 0.9, (yUnten + yOben) / 2, key, { dreh: 90 });
    // Anschlüsse: erst die einfachen, dann die mit weiteren Strängen, damit deren Rohre frei nach oben können
    for (const seite of ["l", "r"]) {
      const d = seite === "l" ? -1 : 1, liste = a.filter((q) => seiteVon(q) === seite).sort((p, q) => hatStrang(p.teile) - hatStrang(q.teile));
      let weit = X + d * 7;
      const belegt = () => weit;
      for (const q of liste) {
        const start = X + d * (M.neben - 7), y = yG(q.geschoss) + 7;
        for (const p of liste) if (!hatStrang(p.teile)) weit = d > 0 ? Math.max(weit, start + d * breite(p.teile)) : Math.min(weit, start + d * breite(p.teile));
        const e = kette(q.teile, X, start, d, y, { ort: { strang: s.id, anschluss: q.id, geschoss: q.geschoss }, yS: yG(q.geschoss) + symbolY, muendung: true, belegt });
        weit = d > 0 ? Math.max(weit, e) : Math.min(weit, e);
      }
    }
    stellen.push({ strangAchse: s.id, x: X });
  }

  // --- Grundleitung mit allem, was daran hängt ---
  const haupt = schema.teile.filter((t) => !t.ende), regenKette = schema.misch ? haupt : hauptkette(schema, true, false), lose = schema.teile.filter((t) => t.ende);
  let ende = 0;
  const abschluss = (x, art, kanal, key) => {
    if (art === "regen") {
      aus.push({ t: "k", x: x + 3.5, y: yGrund, r: 3.5, b: 0.35, layer: "rw", id: key }); const z = KATALOG[kanal] || KATALOG.kanal_rw; text(x + 3.5, yGrund - 1.1, z.kurz, 3, { id: key, fett: true });
      text(x + 3.5, yGrund - 7.2, z.art === "kanal_rw" ? "Regenwasser" : z.name.split(" ")[0], 2, { id: key });
    } else if (art === "kanal") {
      const id = kanal ? kanal.id : key;
      aus.push({ t: "k", x: x + 3.5, y: yGrund, r: 3.5, b: 0.35, layer: "sw", id }); const z = KATALOG[kanal && kanal.art] || KATALOG.kanal; text(x + 3.5, yGrund - 1.1, z.kurz, z.kurz.length > 2 ? 2 : z.kurz.length > 1 ? 2.5 : 3, { id, fett: true });
      text(x + 3.5, yGrund - 7.2, (z.art === "kanal" ? "Kanal" : z.name.split(" ").pop()) + (kanal && kanal.dn ? " DN " + kanal.dn : ""), 2, { id });
    } else {
      linie([x, yGrund - 1.5, x + 3, yGrund + 1.5], "sw", { fehler: true, id: "kanal?" }); linie([x, yGrund + 1.5, x + 3, yGrund - 1.5], "sw", { fehler: true, id: "kanal?" });
      text(x + 1.5, yGrund - 7.2, opt.offenText || "Kanal fehlt", 2, { fehler: true, id: "kanal?" });
    }
  };
  let xL = 0;
  if (haupt.length) xL = kette(haupt, 0, -10, -1, yGrund, { grund: true, ort: { grund: true } });
  if (haupt.length || schema.kanal) abschluss(0, schema.kanal ? "kanal" : "offen", schema.kanal);
  ende = haupt.length || schema.kanal ? (schema.kanal && schema.kanal.art ? 18 : 12) : 0; // Platz für lange Namen wie „Kleinkläranlage“
  // Nicht verbundene Teile stehen links daneben, jedes mit eigenem Ende
  for (const t of lose) { const x = haupt.length || xL ? xL - 16 : 0; xL = kette(t.typ === "zweig" ? t.teile : [t], x, x - 6, -1, yGrund, { grund: true, ort: {} }); abschluss(x, t.ende, t.ende === "regen" ? t.ziel : t.ziel ? { id: t.id, art: t.ziel } : null, t.id); }

  // --- spiegeln, wenn der Kanal links liegt ---
  let minX = Math.min(xL, -60), maxX = ende;
  if (spiegel < 0) {
    for (const f of aus) {
      if (f.t === "l") f.p = f.p.map((v, i) => (i % 2 ? v : -v)); else f.x = -f.x;
      if (f.t === "t" && f.dreh) f.x -= 1.7; // Beschriftung bleibt links der senkrechten Leitung
    }
    for (const s of stellen) { s.x = -s.x; if (s.dir) s.dir = -s.dir; }
    [minX, maxX] = [-maxX, -minX];
  }

  // --- Geschosse, Dach, Rückstauebene ---
  const x1 = minX - M.links, x2 = maxX + M.rand, bau = [];
  const hz = (y, p) => bau.push({ t: "l", p: [x1, y, x2, y], b: 0.35, s: "voll", layer: "wand", ...p });
  G.forEach((g, i) => {
    const y = y0 + i * band; hz(y, { geschoss: g.id });
    bau.push({ t: "t", x: x1 + 1, y: y + band / 2 + 1, text: g.name, h: 3, anker: "l", layer: "text", fett: true, geschoss: g.id });
    bau.push({ t: "t", x: x1 + 1, y: y + 1.6, text: (g.z > 0 ? "+" : g.z < 0 ? "−" : "±") + zahl(Math.abs(g.z), 2), h: 2, anker: "l", layer: "text", geschoss: g.id });
  });
  hz(yDach, { b: 0.5 }); bau.push({ t: "t", x: x1 + 1, y: yDach + 1.6, text: "Dach", h: 2, anker: "l", layer: "text" });
  const zr = schema.rueckstauebene;
  if (G[0].z < zr - 0.01) {
    let i = G.findIndex((g) => zr < g.z + g.hoehe - 1e-6); if (i < 0) i = G.length - 1;
    const y = y0 + (i + Math.max(0, Math.min(1, (zr - G[i].z) / G[i].hoehe))) * band - (Math.abs(zr - G[i].z) < 1e-6 ? 1.2 : 0);
    bau.push({ t: "l", p: [x1, y, x2, y], b: 0.25, s: "strichpunkt", layer: "rw", rse: true });
    bau.push({ t: "t", x: x1 + 1, y: y - 3, text: "Rückstauebene", h: 2, anker: "l", layer: "rw", rse: true });
  }
  const alle = [...bau, ...aus];

  // --- Tabelle der Stränge und Kopf ---
  const xt = x1, titelY = yDach + M.dach + 6;
  let yu = yGrund - 14;
  if (opt.tabelle !== false) {
    const mitRegen = Object.values(R).some((r) => r.regen > 0), regenText = (r) => (r.regen > 0 ? zahl(r.regen, 2) : "");
    const zeilen = straenge(schema).filter((s) => dnText(s.id + ":f")).sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true })).map((s) => { const r = R[s.id + ":f"]; return [s.name, regenStrang(s) ? "" : zahl(r.summeDu), zahl(r.durchfluss, 2), "DN " + r.dn, regenStrang(s) ? "" : { dach: "über Dach", ventil: "Ventil", keine: "keine" }[s.lueftung], regenText(r), s.id + ":f"]; });
    for (const t of lose) { const l = t.typ === "zweig" ? t.teile[t.teile.length - 1] : t, key = l.id + (l.typ === "gegenstand" && (t.teile || []).length < 2 ? ":a" : ":s"), r = R[key]; if (t.ende === "regen" && r && dnText(key)) zeilen.push(["Zur Einleitung", "", zahl(r.durchfluss, 2), "DN " + r.dn, "", regenText(r), key]); }
    const letzt = haupt.length && R[haupt[haupt.length - 1].id + (hatStrecke(haupt, haupt.length - 1) ? ":s" : ":a")];
    if (letzt && (letzt.summeDu > 0 || letzt.regen > 0)) zeilen.push(["Zum Kanal", zahl(letzt.summeDu), zahl(letzt.durchfluss, 2), "DN " + letzt.dn, "", regenText(letzt), haupt[haupt.length - 1].id + ":s"]);
    if (zeilen.length) {
      const sp = [0, 24, 45, 63, 76, 95], kopf = ["Leitung", "Summe DU l/s", "Abfluss l/s", "Weite", "Entlüftung", ...(mitRegen ? ["Regen l/s"] : [])], hoch = 4.4;
      const T = (x, y, t, m = {}) => alle.push({ t: "t", x: xt + x + 1, y, text: t, h: 2, anker: "l", layer: "text", ...m });
      kopf.forEach((k, i) => T(sp[i], yu - 3.2, k, { fett: true }));
      zeilen.forEach((z, n) => z.slice(0, mitRegen ? 6 : 5).forEach((v, i) => T(sp[i], yu - 3.2 - (n + 1) * hoch, v, { id: z[6] })));
      const unten = yu - (zeilen.length + 1) * hoch;
      for (let n = 0; n <= zeilen.length + 1; n++) alle.push({ t: "l", p: [xt, yu - n * hoch, xt + (mitRegen ? 112 : 94), yu - n * hoch], b: n < 2 || n > zeilen.length ? 0.25 : 0.13, s: "voll", layer: "text" });
      T(-1, unten - 4, "Dimensionen: noch nicht mit der Norm geprüft." + (mitRegen ? ` Regenspende ${zahl(schema.regen_r || WERTE_STANDARD.regen.r, 0)} l/(s·ha)${schema.regen_r ? "" : " angenommen"}.` : ""), { fett: true, h: 2.2 });
      yu = unten - 6; maxX = Math.max(maxX, xt + 112 - M.rand);
    }
  }
  alle.push({ t: "t", x: xt + 1, y: titelY + 6, text: schema.titel || "Strangschema Abwasser", h: 5, anker: "l", layer: "text", fett: true });
  if (opt.untertitel) alle.push({ t: "t", x: xt + 1, y: titelY + 1, text: opt.untertitel, h: 2.5, anker: "l", layer: "text" });
  // in den positiven Bereich schieben
  const dx = -x1, dy = -yu + 2;
  for (const f of alle) { if (f.t === "l") f.p = f.p.map((v, i) => v + (i % 2 ? dy : dx)); else { f.x += dx; f.y += dy; } }
  for (const s of stellen) s.x += dx;
  return { teile: alle, haupt, regenKette, breite: Math.max(x2, maxX + M.rand) + dx, hoehe: titelY + 14 + dy, stellen, band, y0: y0 + dy, yGrund: yGrund + dy, yDach: yDach + dy, geschosse: G.map((g) => g.id), spiegel, xNull: dx };
}

// Wo landet ein Gegenstand oder Strang, wenn man an diese Stelle (mm) klickt?
// Liefert { art:"gegenstand", ziel, x, y } bzw. { art:"strang", ziel:{ i } } oder { fehler: Text }
export function zielBei(schema, bild, x, y, was, opt = {}) {
  const stufe = bild.geschosse[Math.max(0, Math.min(bild.geschosse.length - 1, Math.floor((y - bild.y0) / bild.band)))];
  const kette = opt.regen ? bild.regenKette : bild.haupt;
  // Grundleitung: Teil 0 liegt am weitesten vom Kanal weg; spiegel = −1, wenn der Kanal links liegt
  const iGrund = () => bild.stellen.reduce((i, s) => (s.kette === kette && (s.x - x) * bild.spiegel < 0 ? Math.max(i, s.i + 1) : i), 0);
  if (was === "strang") return { art: "strang", ziel: { i: iGrund() }, x };
  if (opt.grund) return { art: "gegenstand", ziel: { grund: true, geschoss: stufe, i: iGrund() }, x, geschoss: stufe };
  const achsen = bild.stellen.filter((s) => s.strangAchse && regenStrang(finden(schema, s.strangAchse).teil) === !!opt.regen);
  if (!achsen.length) return { fehler: opt.regen ? "Zuerst einen Regenfallstrang setzen. Oder „direkt an die Grundleitung“ einschalten." : "Zuerst einen Fallstrang setzen. Oder „direkt an die Grundleitung“ einschalten." };
  // Liegt der Klick im Bereich eines Anschlusses dieses Geschosses, gehört er zu dessen Strang, sonst zum nächsten Strang
  let best = null;
  for (const a of achsen) {
    const eigene = bild.stellen.filter((s) => s.anschluss && s.strang === a.strangAchse && s.geschoss === stufe);
    const d = Math.min(Math.abs(a.x - x), ...eigene.map((s) => Math.abs(s.x - x)));
    if (!best || d < best.d - 0.01) best = { d, a };
  }
  const st = best.a.strangAchse, rechts = x >= best.a.x, seite = rechts ? "r" : "l";
  const strang = finden(schema, st).teil, an = strang.anschluesse.find((q) => q.geschoss === stufe && q.seite === seite);
  let i = 0;
  if (an) for (const s of bild.stellen) if (s.anschluss === an.id && s.kette === an.teile && Math.abs(s.x - best.a.x) > Math.abs(x - best.a.x)) i = Math.max(i, s.i + 1);
  return { art: "gegenstand", ziel: { strang: st, geschoss: stufe, seite, i }, x, geschoss: stufe, achse: best.a.x };
}

// --- SVG ------------------------------------------------------------------------
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const STRICH = { strich: "2.4 1.2", strichpunkt: "4 1 .6 1" };
export function bildSvg(bild, layer, { auswahl = null, bedienbar = false } = {}) {
  const L = new Map(layer.map((l) => [l.id, l])), H = bild.hoehe, r = (v) => Math.round(v * 100) / 100;
  const farbe = (f) => (f.fehler || f.warnung ? "#dc2626" : (L.get(f.layer) || { farbe: "#111827" }).farbe);
  const sel = (f) => auswahl && f.id && (f.id === auswahl || (!auswahl.includes(":") && f.id.split(":")[0] === auswahl));
  const form = (f, c, b) => {
    const fuell = f.voll === "weiss" ? "#fff" : f.voll ? c : "none";
    if (f.t === "k") return `<circle cx="${r(f.x)}" cy="${r(H - f.y)}" r="${r(f.r)}" fill="${fuell}" stroke="${c}" stroke-width="${b}"/>`;
    return `<path d="M${f.p.map((v, i) => r(i % 2 ? H - v : v)).join(" ")}${f.zu ? "Z" : ""}" fill="${fuell}" stroke="${c}" stroke-width="${b}"${STRICH[f.s] ? ` stroke-dasharray="${STRICH[f.s]}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
  };
  let unten = "", mitte = "", oben = "";
  for (const f of bild.teile) {
    const c = farbe(f), da = f.id ? ` data-id="${esc(f.id)}"` : f.geschoss ? ` data-geschoss="${esc(f.geschoss)}"` : f.rse ? ` data-rse="1"` : "";
    if (sel(f) && f.t !== "t") unten += form({ ...f, s: "voll", voll: false }, "#93c5fd", (f.b || 0.3) + 1.8);
    if (f.t === "t") {
      const x = r(f.x), y = r(H - f.y);
      mitte += `<text x="${x}" y="${y}" font-size="${r(f.h * 1.38)}" text-anchor="${{ l: "start", m: "middle", r: "end" }[f.anker]}"${f.dreh ? ` transform="rotate(${-f.dreh} ${x} ${y})"` : ""}${f.fett ? ' font-weight="700"' : ""} fill="${sel(f) ? "#1d4ed8" : c}"${da}>${esc(f.text)}</text>`;
    } else {
      mitte += form(f, c, f.b);
      if (bedienbar && da) oben += form({ ...f, s: "voll", voll: f.zu || f.t === "k" }, "transparent", 3.4).replace(/^<(\w+)/, `<$1${da}`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r(bild.breite)} ${r(H)}" font-family="Arial, Helvetica, sans-serif">${unten}${mitte}${oben}</svg>`;
}
