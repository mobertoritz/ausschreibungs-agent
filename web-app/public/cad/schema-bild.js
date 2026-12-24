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
import { breite as schriftBreite } from "./schrift.js";
import { EINBAU, finden, hatStrecke, durchlaufen, straenge, hatStrang, nameVon, regenStrang, fuehrt, hauptkette } from "./schema-modell.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";

// Papiermaße in mm
// decke, sohle = Dicke der Decken und der Bodenplatte · text = Platz für „DN 100“ neben einer senkrechten Leitung · gross = Vergrößerung der Seitenansichten
const M = { platz: 16, neben: 14, ebene: 6, dach: 20, links: 36, rand: 6, strangLuecke: 6, schraeg: 2.5, decke: 2.4, sohle: 3.4, text: 10, gross: 1.35 };
const STRICHDICKE = { strang: 0.8, sammel: 0.6, einzel: 0.5 };
export const KURZ = Object.fromEntries(Object.values(KATALOG).filter((k) => k.kurz).map((k) => [k.art, k.kurz]));
const zahl = (v, n = 1) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });

// Seitenansicht der Gegenstände: Mitte unten = Abfluss, mm
const B = (x, y, b, h) => [x, y, x + b, y, x + b, y + h, x, y + h];
const SYMBOL = Object.fromEntries(Object.values(KATALOG).filter((k) => k.seite).map((k) => [k.art, k.seite]));
// Höhe jeder Seitenansicht. „flur“ = so tief steckt der Gegenstand im Boden (Bodenablauf, Rinne, Hofablauf)
const HOCH = Object.fromEntries(Object.entries(SYMBOL).map(([a, f]) => [a, Math.max(...f.map((q) => (q[0] === "k" ? q[2] + q[3] : Math.max(...q[1].filter((_, i) => i % 2)))))]));
const flur = (art) => (KATALOG[art] || {}).flur || 0;
export const textBreite = (t, h, fett) => schriftBreite(t, h / 0.72, fett);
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
const breite = (kette) => kette.reduce((s, t) => s + (t.typ === "zweig" ? breite(t.teile) + 5 : t.typ === "strang" ? 0 : M.platz) + mehrPlatz(t.strecke), 0);
const tiefe = (kette) => Math.max(0, ...kette.map((t) => (t.typ === "zweig" ? 1 + tiefe(t.teile) : 0)));
const nurEtage = (t) => { let g = null, ok = !hatStrang(t.teile); durchlaufen(t.teile, (x) => { if (x.typ === "gegenstand") { if (g && g !== x.geschoss) ok = false; g = x.geschoss; } }); return ok ? g : null; };

// ergebnis = Rückgabe von schemaRechnen(). Liefert { teile, breite, hoehe, ziele, y: Höhen, … }
export function schemaZeichnen(schema, ergebnis = { teile: {} }, opt = {}) {
  const R = ergebnis.teile, aus = [], stellen = [];
  const G = [...schema.geschosse].sort((a, b) => a.z - b.z), nr = new Map(G.map((g, i) => [g.id, i]));
  const imGrund = new Set(); durchlaufen(schema.teile, (t, k) => { if (!k.strang) imGrund.add(t); });
  const alleG = []; durchlaufen(schema.teile, (t) => { if (t.typ === "gegenstand") alleG.push(t); });
  // Aufbau eines Geschosses von unten nach oben: Decke, Gegenstände auf dem Fußboden, Kürzel, dann unter der nächsten Decke deren Leitungen.
  const luft = (liste) => Math.max(0, ...liste.map((t) => einbauBreite(t.leitung))), mitLuft = (v) => (v ? v + 1.5 : 0);
  const D = M.decke + M.text + M.schraeg; // Sammelleitung unter der Decke, gemessen ab Fußboden
  const tief = (k) => { const l = []; durchlaufen(k, (t, q) => { if (t.typ === "gegenstand" && !q.strang) l.push(t); }); return D + mitLuft(luft(l)) + tiefe(k) * M.ebene; };
  let tiefst = D, unten = 0; // unten = tiefste Sammelleitung unter der Bodenplatte
  durchlaufen(schema.teile, (t, k) => { if (t.typ === "strang") for (const a of t.anschluesse) { tiefst = Math.max(tiefst, tief(a.teile)); if (nr.get(a.geschoss) === 0) unten = Math.max(unten, tief(a.teile) + 15); } if (t.typ === "zweig" && !k.strang && nurEtage(t)) { tiefst = Math.max(tiefst, tief(t.teile)); if (nurEtage(t) === G[0].id) unten = Math.max(unten, tief(t.teile) + 10); } });
  const band = tiefst + 5.5 + (alleG.some((t) => t.name) ? 18.5 : 15.5);
  const grundEbenen = tiefe(schema.teile);
  const yGrund = 0, y0 = Math.max(M.sohle + mitLuft(luft([...imGrund].filter((t) => t.typ === "gegenstand"))) + M.text + M.schraeg + 1 + grundEbenen * M.ebene, unten), yG = (g) => y0 + nr.get(g) * band, yDach = y0 + (G.length - 1) * band + (alleG.some((t) => KATALOG[t.art].dachlinie) ? band : Math.min(band, 23));
  // Dachabläufe im obersten Geschoss sitzen in der Dachfläche, alles andere steht auf dem Fußboden
  const aufDach = (t) => !!KATALOG[t.art].dachlinie && nr.get(t.geschoss) === G.length - 1, boden = (t) => (aufDach(t) ? yDach : yG(t.geschoss));
  const nurDach = (k) => { let ok = k.length > 0; durchlaufen(k, (t) => { if (t.typ === "strang" || (t.typ === "gegenstand" && !aufDach(t))) ok = false; }); return ok; };
  const yAnschluss = (a) => (nurDach(a.teile) ? yDach : yG(a.geschoss)) - tief(a.teile) - (nr.get(a.geschoss) ? 0 : 1);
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
  const dick = new Map(); durchlaufen(schema.teile, (t, k) => { dick.set(t.id + ":f", STRICHDICKE.strang); dick.set(t.id + ":a", STRICHDICKE.einzel); dick.set(t.id + ":s", k.strang ? STRICHDICKE.sammel : STRICHDICKE.strang); });
  const leitung = (p, key) => linie(p, art.get(key) || "sw", { id: key, warnung: warnt(key), b: dick.get(key) || STRICHDICKE.sammel });
  const dn = (x, y, key, mehr = {}) => { const d = dnText(key); if (d) text(x, y, d, 2, { id: key, warnung: warnt(key), ...mehr }); };
  // Schneidet die Leitung unter einem Kasten aus. Im DXF gibt es keine weiße Füllung, dort liefe sie sonst quer durch das Zeichen.
  function ausschneiden(key, x, y, senkrecht, von, bis) {
    const a = senkrecht ? 1 : 0, quer = senkrecht ? x : y;
    for (const f of [...aus]) if (f.t === "l" && f.id === key && f.layer !== "sanitaer" && f.layer !== "lu") for (let i = 0; i + 3 < f.p.length; i += 2) {
      const p = f.p[i + a], q = f.p[i + 2 + a]; if (Math.abs(f.p[i + 1 - a] - quer) > 1e-6 || Math.abs(f.p[i + 3 - a] - quer) > 1e-6 || Math.min(p, q) > von || Math.max(p, q) < bis) continue;
      const punkt = (v) => (senkrecht ? [x, v] : [v, y]), [nah, fern] = p < q ? [von, bis] : [bis, von];
      aus.splice(aus.indexOf(f), 1, { ...f, p: [...f.p.slice(0, i + 2), ...punkt(nah)] }, { ...f, p: [...punkt(fern), ...f.p.slice(i + 2)] }); return;
    }
  }
  function einbau(st, x, y, key, senkrecht, rueck) {
    // In Fließrichtung: liegend mittig um x (rueck = fließt nach links), senkrecht von y nach unten
    const l = { layer: "sanitaer", id: key, b: 0.25 }; let d = senkrecht ? 0 : -einbauBreite(st) / 2;
    const folge = (st.einbau || []).filter((e) => EINBAUBILD[e]); if (rueck) folge.reverse();
    folge.forEach((e, i) => {
      const w = halbeBreite(e); if (i || !senkrecht) d += w; if (i) d += 0.8;
      const X = senkrecht ? x : x + d, Y = senkrecht ? y - d : y, ort = (q) => (senkrecht ? [X - q[1], Y + q[0]] : [X + q[0], Y + q[1]]);
      for (const f of EINBAUBILD[e]) {
        if (f.zu && !f.voll) { // wo schneidet die Leitung den Rand des Kastens?
          const s = f.p.flatMap((q, n) => { const p = f.p[(n + 1) % f.p.length]; return q[1] * p[1] > 0 || q[1] === p[1] ? [] : [q[0] + ((p[0] - q[0]) * q[1]) / (q[1] - p[1])]; });
          if (s.length > 1) { const m = senkrecht ? Y : X; ausschneiden(key, x, y, senkrecht, m + Math.min(...s), m + Math.max(...s)); }
        }
        if (f.t) aus.push({ t: "t", x: X + (senkrecht ? 0 : f.x), y: Y + (senkrecht ? f.x : f.y) - f.h * 0.36, text: f.t, h: f.h, anker: "m", fett: true, ...l });
        else linie(f.p.flatMap(ort), l.layer, { ...l, zu: f.zu, voll: f.voll || (f.zu ? "weiss" : undefined) });
      }
      d += w;
    });
  }
  function symbol(t, x, yBoden) {
    const g = M.gross, y = yBoden - flur(t.art) * g, l = { b: 0.35, id: t.id };
    for (const q of SYMBOL[t.art] || SYMBOL.bodenablauf) {
      if (q[0] === "k") aus.push({ t: "k", x: x + q[1] * g, y: y + q[2] * g, r: q[3] * g, layer: "sanitaer", ...l });
      else linie(q[1].map((v, i) => (i % 2 ? y : x) + v * g), "sanitaer", { ...l, zu: q[0] === "z", voll: q[0] === "z" ? "weiss" : undefined });
    }
    const oben = y + (flur(t.art) ? HOCH[t.art] : 8) * g + 1.3; // Kürzel stehen in einer Reihe
    text(x, oben, KURZ[t.art] || nameVon(t).slice(0, 4), 2.4, { id: t.id, fett: true });
    if (t.name) { let n = t.name; while (n.length > 3 && textBreite(n, 1.7) > M.platz - 1) n = n.replace(/.…?$/, "") + "…"; text(x, oben + 3.4, n, 1.7, { id: t.id }); }
    return y;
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
        const X = x + dir * M.platz / 2, yB = boden(t), key = t.id + ":a", yS = symbol(t, X, yB), ein = einbauBreite(t.leitung);
        einlauf(X, yS, y, dir, key);
        // Unter der Decke: erst die Einbauteile, darunter die Weite
        const unterDecke = yB - (!aufDach(t) && nr.get(t.geschoss) === 0 ? M.sohle : M.decke);
        if (ein) einbau(t.leitung, X, unterDecke - 1 - halbeBreite(t.leitung.einbau.find((e) => EINBAUBILD[e])), key, true);
        dn(X - 1, unterDecke - (ein ? ein + 1.5 : 0) - M.text / 2, key, { dreh: 90, ab: 1 });
        stoss.push({ i, t, x: X - dir * M.schraeg, key: hatStrecke(teile, i) ? t.id + ":s" : t.id + ":a", st: erstes ? null : t.strecke });
        stellen.push({ kette: teile, i, x: X, ...ctx.ort, geschoss: t.geschoss, dir });
        x += dir * M.platz;
      } else if (t.typ === "zweig") {
        const etage = ctx.grund ? nurEtage(t) : null, jx = x + dir * 1.5;
        const yZ = etage ? yG(etage) - tief(t.teile) : y + M.ebene;
        const ende = kette(t.teile, jx, x + dir * 5, dir, yZ, etage ? { ort: { zweig: t.id, geschoss: etage } } : { ...ctx, muendung: false });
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
      const platz = n === 0 ? m + dir * (ctx.muendung ? 1.1 : ctx.grund ? 0 : 0.8) : m;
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
    const yOben = a.length ? Math.max(...a.map(yAnschluss)) : y0 + oberst * band - D, boeden = G.map((g) => yG(g.id)), darueber = [...boeden, yDach].find((v) => v > yOben);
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
      yKopf = darueber + 8;
      if (s.lueftung === "ventil") { linie([X, yOben, X, yKopf], "lu", lu); linie([X - 1.5, yKopf, X + 1.5, yKopf, X + 1.5, yKopf + 2.4, X - 1.5, yKopf + 2.4], "lu", { ...lu, s: "voll", zu: true }); linie([X - 1.5, yKopf, X + 1.5, yKopf + 2.4], "lu", { ...lu, s: "voll" }); }
      else { yKopf = yOben; linie([X - 1.4, yKopf, X + 1.4, yKopf], regen ? "rw" : "sw", { id: key }); }
      text(X, (s.lueftung === "ventil" ? yKopf : darueber) + 4, s.name, 3, { id: key, fett: true });
    }
    const kopfFrei = s.lueftung === "dach"; let beschriftet = false;
    for (const yB of boeden) if (yB > yUnten + 2 && yB + 13 < yOben + (kopfFrei ? 0.01 : 0)) { dn(X - 1.1, yB + 8, key, { dreh: 90, ab: 1.1 }); beschriftet = true; }
    if (!beschriftet) dn(X - 1.1, Math.max(yUnten + M.schraeg + 5, Math.min((yUnten + yOben) / 2, y0 - M.sohle - 5)), key, { dreh: 90, ab: 1.1 });
    // Anschlüsse: erst die einfachen, dann die mit weiteren Strängen, damit deren Rohre frei nach oben können
    for (const seite of ["l", "r"]) {
      const d = seite === "l" ? -1 : 1, liste = a.filter((q) => seiteVon(q) === seite).sort((p, q) => hatStrang(p.teile) - hatStrang(q.teile));
      let weit = X + d * 7;
      const belegt = () => weit;
      for (const q of liste) {
        const start = X + d * (M.neben - 7), y = yAnschluss(q);
        for (const p of liste) if (!hatStrang(p.teile)) weit = d > 0 ? Math.max(weit, start + d * breite(p.teile)) : Math.min(weit, start + d * breite(p.teile));
        const e = kette(q.teile, X, start, d, y, { ort: { strang: s.id, anschluss: q.id, geschoss: q.geschoss }, muendung: true, belegt });
        weit = d > 0 ? Math.max(weit, e) : Math.min(weit, e);
      }
    }
    stellen.push({ strangAchse: s.id, x: X });
  }

  // --- Grundleitung mit allem, was daran hängt ---
  const haupt = schema.teile.filter((t) => !t.ende), regenKette = schema.misch ? haupt : hauptkette(schema, true, false), lose = schema.teile.filter((t) => t.ende);
  const letzteStrecke = (haupt.length && haupt[haupt.length - 1].strecke) || {};
  let ende = 0;
  const abschluss = (x, art, kanal, key) => {
    if (art === "regen") {
      aus.push({ t: "k", x: x + 3.5, y: yGrund, r: 3.5, b: 0.35, layer: "rw", id: key }); const z = KATALOG[kanal] || KATALOG.kanal_rw; text(x + 3.5, yGrund - 1.1, z.kurz, 3, { id: key, fett: true });
      text(x + 3.5, yGrund - 7.2, z.art === "kanal_rw" ? "Regenwasser" : z.name.split(" ")[0], 2, { id: key });
    } else if (art === "kanal") {
      const id = kanal ? kanal.id : key;
      aus.push({ t: "k", x: x + 3.5, y: yGrund, r: 3.5, b: 0.35, layer: "sw", id }); const z = KATALOG[kanal && kanal.art] || KATALOG.kanal; text(x + 3.5, yGrund - 1.1, z.kurz, z.kurz.length > 2 ? 2 : z.kurz.length > 1 ? 2.5 : 3, { id, fett: true });
      text(x + 3.5, yGrund - (letzteStrecke.gefaelle != null || letzteStrecke.laenge ? 9.6 : 7.2), (z.art === "kanal" ? "Kanal" : z.name.split(" ").pop()) + (kanal && kanal.dn ? " DN " + kanal.dn : ""), 2, { id });
    } else {
      linie([x, yGrund - 1.5, x + 3, yGrund + 1.5], "sw", { fehler: true, id: "kanal?" }); linie([x, yGrund + 1.5, x + 3, yGrund - 1.5], "sw", { fehler: true, id: "kanal?" });
      text(x + 1.5, yGrund - 9.6, opt.offenText || "Kanal fehlt", 2, { fehler: true, id: "kanal?" });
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
      if (f.ab) f.x -= 2 * f.ab; // Beschriftung bleibt links der senkrechten Leitung
    }
    for (const s of stellen) { s.x = -s.x; if (s.dir) s.dir = -s.dir; }
    [minX, maxX] = [-maxX, -minX];
  }

  // --- Geschosse, Dach, Rückstauebene ---
  const x1 = minX - M.links, x2 = maxX + M.rand, bau = [];
  // Das Haus endet vor dem Kanal, links steht die Spalte mit Geschossnamen und Höhen
  const kanalSeite = ende > 0, h1 = kanalSeite && spiegel < 0 ? 3 : x1 + M.links - 2, h2 = kanalSeite && spiegel > 0 ? -3 : x2 - 2;
  const decke = (y, dicke, p) => bau.push({ t: "l", p: [h1, y, h2, y, h2, y - dicke, h1, y - dicke], zu: true, voll: "#d9dde3", wand: true, b: 0.35, s: "voll", layer: "wand", ...p });
  const hoehe = (y, p) => { bau.push({ t: "l", p: [x1, y, h1, y], b: 0.18, s: "voll", layer: "wand", ...p }); };
  const kote = (y, z, p) => { bau.push({ t: "l", p: [x1 + 2.6, y, x1 + 1, y + 2, x1 + 4.2, y + 2], zu: true, b: 0.18, s: "voll", layer: "wand", ...p }); bau.push({ t: "t", x: x1 + 5.4, y: y + 0.9, text: (z > 0 ? "+" : z < 0 ? "−" : "±") + zahl(Math.abs(z), 2), h: 2, anker: "l", layer: "text", ...p }); };
  G.forEach((g, i) => {
    const y = y0 + i * band, p = { geschoss: g.id }; hoehe(y, p); decke(y, i ? M.decke : M.sohle, p); kote(y, g.z, p);
    let h = 3; while (h > 2 && textBreite(g.name, h, true) > M.links - 4) h -= 0.2;
    bau.push({ t: "t", x: x1 + 1, y: y + 9, text: g.name, h, anker: "l", layer: "text", fett: true, geschoss: g.id });
  });
  hoehe(yDach); decke(yDach, M.decke); bau.push({ t: "t", x: x1 + 1, y: yDach + 1.4, text: "Dach", h: 2, anker: "l", layer: "text" });
  if (haupt.length) bau.push({ t: "t", x: x1 + 1, y: yGrund - 1, text: "Grundleitung", h: 2, anker: "l", layer: "text" });
  const zr = schema.rueckstauebene;
  if (G[0].z < zr - 0.01) {
    let i = G.findIndex((g) => zr < g.z + g.hoehe - 1e-6); if (i < 0) i = G.length - 1;
    const y = y0 + (i + Math.max(0, Math.min(1, (zr - G[i].z) / G[i].hoehe))) * band;
    bau.push({ t: "l", p: [x1, y, x2, y], b: 0.35, s: "strichpunkt", layer: "rw", rse: true });
    bau.push({ t: "t", x: x1 + 1, y: y - 3.2, text: "Rückstauebene", h: 2, anker: "l", layer: "rw", rse: true });
  }
  const alle = [...bau, ...aus];

  // --- Tabelle der Stränge und Kopf ---
  const xt = x1, titelY = yDach + M.dach + 6;
  let yu = yGrund - 14;
  const yOben = yu;
  // Erklärt Linien, Einbauteile und Kürzel, die vorkommen. Neben der Tabelle, wenn dort Platz ist, sonst darunter.
  function legende(xNeben, yNeben, hNeben) {
    const da = new Set(aus.filter((f) => f.t === "l").map((f) => f.layer)), e = [], reihe = 4.4;
    for (const [id, n] of [["sw", "Schmutzwasser"], ["rw", "Regenwasser"], ["mw", "Mischwasser"], ["lu", "Entlüftung"]]) if (da.has(id)) e.push({ n, linie: id });
    const teile = new Set(); durchlaufen(schema.teile, (t) => { for (const st of [t.leitung, t.strecke]) for (const a of (st && st.einbau) || []) if (EINBAUBILD[a]) teile.add(a); });
    for (const a of teile) e.push({ n: EINBAU[a], einbau: a });
    const kurz = new Map(); for (const t of alleG) { const k = KATALOG[t.art]; if (k.kurz && k.name !== k.kurz) kurz.set(t.art, k); }
    for (const k of [...kurz.values()].sort((a, b) => a.kurz.localeCompare(b.kurz, "de"))) e.push({ n: k.name, kurz: k.kurz });
    const spalten = (zeilen) => { const l = []; for (let i = 0; i < e.length; i += zeilen) l.push(e.slice(i, i + zeilen)); return l; };
    const breit = (l) => l.reduce((s, sp) => s + 11 + Math.max(...sp.map((x) => textBreite(x.n, 2))) + 5, 0), rechts = Math.max(x2, maxX + M.rand);
    let l = spalten(Math.max(4, Math.floor(hNeben / reihe))), x = xNeben, y = yNeben;
    if (x + breit(l) - 5 > rechts) { x = xt + 1; y = yu; let n = 4; while (n < e.length && x + breit(spalten(n)) - 5 > rechts) n++; l = spalten(n); yu = y - Math.max(...l.map((sp) => sp.length)) * reihe - 4; }
    for (const sp of l) {
      sp.forEach((z, i) => {
        const Y = y - 3.2 - i * reihe, m = Y + 1;
        if (z.linie) alle.push({ t: "l", p: [x, m, x + 8, m], b: 0.6, s: z.linie === "lu" ? "strich" : "voll", layer: z.linie });
        else if (z.einbau) { for (const f of EINBAUBILD[z.einbau]) alle.push(f.t ? { t: "t", x: x + 4 + f.x, y: m + f.y - f.h * 0.36, text: f.t, h: f.h, anker: "m", fett: true, layer: "sanitaer" } : { t: "l", p: f.p.flatMap((q) => [x + 4 + q[0], m + q[1]]), zu: f.zu, voll: f.voll || undefined, b: 0.25, s: "voll", layer: "sanitaer" }); }
        else alle.push({ t: "t", x, y: Y, text: z.kurz, h: 2, anker: "l", fett: true, layer: "text" });
        alle.push({ t: "t", x: x + 11, y: Y, text: z.n, h: 2, anker: "l", layer: "text" });
      });
      x += 16 + Math.max(...sp.map((q) => textBreite(q.n, 2)));
    }
  }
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
      T(0, unten - 4, "Dimensionen: noch nicht mit der Norm geprüft." + (mitRegen ? ` Regenspende ${zahl(schema.regen_r || WERTE_STANDARD.regen.r, 0)} l/(s·ha)${schema.regen_r ? "" : " angenommen"}.` : ""), { fett: true, h: 2.2 });
      yu = unten - 8; maxX = Math.max(maxX, xt + 112 - M.rand);
      legende(xt + (mitRegen ? 120 : 102), yOben, yOben - unten);
    } else if (alleG.length) legende(Infinity, 0, 0);
  }
  alle.push({ t: "t", x: xt + 1, y: titelY + 6, text: schema.titel || "Strangschema Abwasser", h: 5, anker: "l", layer: "text", fett: true });
  if (opt.untertitel) alle.push({ t: "t", x: xt + 1, y: titelY + 1, text: opt.untertitel, h: 2.5, anker: "l", layer: "text" });
  // in den positiven Bereich schieben
  const RAND = 5, dx = RAND - x1, dy = RAND - yu;
  for (const f of alle) { if (f.t === "l") f.p = f.p.map((v, i) => v + (i % 2 ? dy : dx)); else { f.x += dx; f.y += dy; } }
  for (const s of stellen) s.x += dx;
  return { teile: alle, haupt, regenKette, breite: Math.max(x2, maxX + M.rand) + dx + RAND, hoehe: titelY + 11 + RAND + dy, stellen, band, y0: y0 + dy, yGrund: yGrund + dy, yDach: yDach + dy, geschosse: G.map((g) => g.id), spiegel, xNull: dx, tief: D };
}

// Wo landet ein Gegenstand oder Strang, wenn man an diese Stelle (mm) klickt?
// Liefert { art:"gegenstand", ziel, x, y } bzw. { art:"strang", ziel:{ i } } oder { fehler: Text }
export function zielBei(schema, bild, x, y, was, opt = {}) {
  const stufe = bild.geschosse[Math.max(0, Math.min(bild.geschosse.length - 1, Math.floor((y - bild.y0 + 5) / bild.band)))];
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
    const fuell = f.voll === "weiss" ? "#fff" : typeof f.voll === "string" ? f.voll : f.voll ? c : "none";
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
