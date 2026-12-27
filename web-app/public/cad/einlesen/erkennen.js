// =====================================================================
//  Grundriss einlesen – aus Linien ein Gebäude machen (fester Code, ohne KI)
//
//  Eingabe: Plan in METERN, y nach oben:
//    { linien:[{a,b,layer,farbe,staerke}], boegen:[{m,r,w1,w2}], texte:[{x,y,h,text}],
//      flaechen:[{poly, dunkel}], dunkelAn?(x,y) }
//  Ausgabe: { waende, oeffnungen, raeume, warnungen }
//    waende      [{id, a, b, dicke, hoehe, art, unsicher}]          (a–b = Mittellinie)
//    oeffnungen  [{id, wand, art, abstand, breite, hoehe, bruestung, unsicher}]  (Mitte ab a)
//    raeume      [{id, name, nutzung, polygon, flaeche, flaeche_plan, hoehe, beheizt, unsicher}]
//
//  Vorgehen: 1. gleich laufende Linienpaare suchen = Wände, 2. Lücken und
//  Querstriche in Wänden = Türen und Fenster, 3. Flächen zwischen den Wänden
//  = Räume, 4. Texte zuordnen (Raumname, m², lichte Höhe, Fenstermaße).
// =====================================================================
import { rasterTests } from "./scan.js";
import { abstand, runden, median, flaeche, punktInPoly, abstandStrecke, schnitt, grenzen, vereinfachen } from "./geometrie.js";

export const LAYER_WAND = /wand|w(ä|ae)nd|wall|mauer|tragend|(^|[^a-zäöü])(aw|iw)([^a-zäöü]|$)/i;
export const LAYER_OEFFNUNG = /fenst|window|t(ü|ue)r|door|(ö|oe)ffn|glaz|glas/i;
export const LAYER_NIE = /ma(ß|ss)|dim|bema|text|beschrift|m(ö|oe)b|furn|einricht|sanit|achs|axis|grid|raster|treppe|stair|gel(ä|ae)nd|plankopf|rahmen|defpoints|elektro|heiz|wasser|abwasser|dach|decke|schnittf|viewport/i;

const DICKE_MIN = 0.07, DICKE_MAX = 0.62, OEFF_MIN = 0.35, OEFF_MAX = 4.5;
export const STANDARD = { raumhoehe: 2.5, fensterhoehe: 1.385, bruestung: 0.9, tuerhoehe: 2.01 };

const NUTZUNGEN = [
  [/bad|dusch|wellness|sauna/i, "bad"], [/(^|\W)wc|toilette|g(ä|ae)ste-?wc/i, "wc"], [/k(ü|ue)che|koch|kochen/i, "kueche"],
  [/treppe|stiege/i, "treppenhaus"], [/schlaf|eltern/i, "schlafen"], [/kind/i, "kind"], [/wohn|stube|salon/i, "wohnen"], [/ess/i, "essen"],
  [/arbeit|b(ü|ue)ro/i, "arbeiten"], [/flur|diele|gang|garderobe|windfang|eingang|galerie/i, "flur"],
  [/hwr|hauswirt|hausan|waschk|wasch/i, "hauswirtschaft"], [/abstell|keller|garage|lager|heizung|heizraum|trockenraum|fahrrad|müll|technik|speicher|dachboden|vorrat|carport|(^|\W)hobby/i, "nebenraum"],
];
export const nutzungAusName = (name) => (NUTZUNGEN.find(([r]) => r.test(name || "")) || [0, "sonstiges"])[1];
const UNBEHEIZT = /garage|carport|treppenhaus|keller|heizung|heizraum|trockenraum|fahrrad|müll|technik|abstell|lager|dachboden|speicher|vorrat|terrasse|balkon|loggia/i;
export const beheiztAusName = (name) => !UNBEHEIZT.test(name || "");
const AUSSENRAUM = /terrasse|balkon|loggia|carport/i;

export const zahl = (t) => { const z = parseFloat(String(t).replace(/\s/g, "").replace(",", ".")); return isFinite(z) ? z : null; };

// ---------------------------------------------------------------------
//  1. Wände
// ---------------------------------------------------------------------
// Linien nach Richtung ordnen und je Richtung in ein gedrehtes System legen (u längs, v quer)
function richtungsgruppen(linien) {
  const faecher = [];
  for (const l of linien) {
    const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], len = Math.hypot(dx, dy);
    if (len < 0.02) continue;
    let w = Math.atan2(dy, dx); if (w < -1e-9) w += Math.PI; if (w > Math.PI - 0.0087) w -= Math.PI;
    let f = faecher.find((x) => Math.abs(x.w - w) < 0.0131); // 0,75°
    if (!f) faecher.push((f = { w, len: 0, sw: 0, linien: [] }));
    f.linien.push(l); f.len += len; f.sw += w * len; f.w = f.sw / f.len;
  }
  return faecher.map((f) => {
    // gerade Winkel genau nehmen
    const viertel = Math.round(f.w / (Math.PI / 2)) * (Math.PI / 2);
    const w = Math.abs(f.w - viertel) < 0.0035 ? viertel : f.w;
    return { w, len: f.len, linien: f.linien, c: Math.cos(w), s: Math.sin(w) };
  });
}
const inUV = (g, p) => [p[0] * g.c + p[1] * g.s, -p[0] * g.s + p[1] * g.c];
const ausUV = (g, u, v) => [u * g.c - v * g.s, u * g.s + v * g.c];
const stil = (l) => `${l.layer || ""}|${l.farbe || ""}|${l.staerke ? Math.round(l.staerke * 100) : ""}`;

// Striche auf derselben Geraden zusammenfassen
function zusammenfassen(g, linien, tol = 0.006, luecke = 0.012) {
  const s = linien.map((l) => {
    const [u1, v1] = inUV(g, l.a), [u2, v2] = inUV(g, l.b);
    return { v: (v1 + v2) / 2, u1: Math.min(u1, u2), u2: Math.max(u1, u2), stil: stil(l), wand: !!l.wand };
  }).sort((a, b) => a.v - b.v);
  const reihen = [];
  for (const x of s) {
    const r = reihen[reihen.length - 1];
    if (r && x.v - r.v < tol) r.teile.push(x); else reihen.push({ v: x.v, teile: [x] });
  }
  const aus = [];
  for (const r of reihen) {
    r.teile.sort((a, b) => a.u1 - b.u1);
    let akt = null;
    for (const t of r.teile) {
      const len = t.u2 - t.u1;
      if (akt && t.u1 <= akt.u2 + luecke) {
        if (len > akt.max) { akt.max = len; akt.stil = t.stil; }
        akt.u2 = Math.max(akt.u2, t.u2); akt.wand = akt.wand || t.wand; akt.sv += t.v * len; akt.sl += len;
      } else { akt = { u1: t.u1, u2: t.u2, stil: t.stil, wand: t.wand, max: len, sv: t.v * len, sl: len }; aus.push(akt); }
    }
  }
  for (const x of aus) x.v = x.sv / x.sl;
  // Rückhalt: wie viel Strich liegt insgesamt auf dieser Geraden? Wandlinien laufen durchs Haus, Möbelkanten nicht.
  for (const x of aus) x.lang = aus.reduce((z, y) => z + (Math.abs(y.v - x.v) < tol + 0.004 ? y.u2 - y.u1 : 0), 0);
  return aus;
}

// Treppenstufen und Schraffuren: viele Striche in gleichem Abstand. Gehören nicht zu Wänden.
function reihenEntfernen(striche) {
  const s = striche.filter((x) => x.u2 - x.u1 < 3.2).sort((a, b) => a.v - b.v), weg = new Set();
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length && s[j].v - s[i].v < 0.4; j++) {
      const d = s[j].v - s[i].v;
      if (d < 0.015 || !gleichLang(s[i], s[j])) continue;
      const kette = [s[i], s[j]];
      for (let k = j + 1; k < s.length && s[k].v - kette[kette.length - 1].v < d * 1.08; k++)
        if (Math.abs(s[k].v - kette[kette.length - 1].v - d) < 0.06 * d + 0.002 && gleichLang(kette[kette.length - 1], s[k])) kette.push(s[k]);
      if (kette.length >= 5) kette.forEach((x) => weg.add(x));
    }
  }
  return striche.filter((x) => !weg.has(x));
}
const gleichLang = (a, b) => Math.abs(a.u1 - b.u1) < 0.08 && Math.abs(a.u2 - b.u2) < 0.08;

function dunkelTest(plan) {
  if (plan.dunkelAn) return plan.dunkelAn;
  const f = (plan.flaechen || []).map((x) => ({ ...x, g: grenzen(x.poly) }));
  if (!f.length) return null;
  return (x, y) => { // die zuletzt gemalte Fläche liegt oben
    for (let i = f.length - 1; i >= 0; i--) { const { g, poly } = f[i]; if (x >= g.x1 && x <= g.x2 && y >= g.y1 && y <= g.y2 && punktInPoly(x, y, poly)) return f[i].dunkel; }
    return false;
  };
}

// Maßlinien erkennen: in der Nähe steht eine Zahl, die zur Länge der Linie passt
function istMasslinie(l, zahlen) {
  const len = abstand(l.a, l.b);
  if (len < 0.3) return false;
  const mx = (l.a[0] + l.b[0]) / 2, my = (l.a[1] + l.b[1]) / 2;
  const n = [-(l.b[1] - l.a[1]) / len, (l.b[0] - l.a[0]) / len];
  return zahlen.some((z) => {
    const dx = z.x - mx, dy = z.y - my, quer = Math.abs(dx * n[0] + dy * n[1]), laengs = Math.abs(dx * n[1] - dy * n[0]);
    return quer < 0.45 && laengs < 0.35 + 0.08 * len && Math.abs(z.wert - len) < 0.012 + 0.004 * len && z.quer < 0.45;
  });
}

function baender(g, striche, dunkel, tol, fuellWichtig) {
  const kand = [];
  const s = [...striche].sort((a, b) => a.v - b.v);
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length && s[j].v - s[i].v <= DICKE_MAX; j++) {
      const d = s[j].v - s[i].v;
      if (d < DICKE_MIN) continue;
      const u1 = Math.max(s[i].u1, s[j].u1), u2 = Math.min(s[i].u2, s[j].u2), len = u2 - u1;
      if (len < Math.max(0.12, d * 0.45)) continue;
      let q = 1, fuell = 0;
      if (s[i].stil !== s[j].stil) q *= 0.55;
      if (s[i].wand && s[j].wand) q *= 2.5;
      if (d > 0.52) q *= 0.35; else if (d < 0.09) q *= 0.6;
      q *= 0.5 + 0.5 * Math.min(1, Math.min(s[i].lang, s[j].lang) / 2.5);
      if (dunkel && d > (dunkel.ab || 0)) {
        const n = Math.max(3, Math.min(25, Math.round(len / 0.15)));
        for (let k = 0; k < n; k++) for (const t of dunkel.ab && d < dunkel.ab * 1.8 ? [0.5, 0.5] : [0.3, 0.7]) if (dunkel(...ausUV(g, u1 + ((k + 0.5) / n) * len, s[i].v + t * d))) fuell += 0.5 / n;
        if (fuellWichtig) q *= fuell > 0.35 ? 3 : 0.5;
      }
      if (d > 0.2 && len < 1 && Math.min(s[i].lang, s[j].lang) < 1.2 && fuell < 0.35 && !(s[i].wand && s[j].wand)) q *= 0.5; // kurze Kästchen sind meist Möbel
      kand.push({ u1, u2, v1: s[i].v, v2: s[j].v, i: s[i], j: s[j], q, fuell, wert: q * Math.min(len, 6) * (0.9 + Math.min(d, 0.4) * 0.4) });
    }
  }
  // Beste zuerst; was schon belegt ist, wird ausgelassen
  kand.sort((a, b) => b.wert - a.wert);
  const fertig = [];
  for (const k of kand) {
    let teile = [[k.u1, k.u2]];
    for (const f of fertig) {
      const drin = Math.min(k.v2, f.v2) - Math.max(k.v1, f.v1);
      const beruehrt = drin > -0.008 - tol; // Nachbar direkt daneben (Schrank, Maßlinie, Küchenzeile)
      if (!beruehrt) continue;
      if (drin <= 0.008 + tol && k.fuell > 0.6 && f.fuell > 0.6) continue; // mehrschichtige, gefüllte Wand
      teile = teile.flatMap(([a, b]) => (f.u2 <= a || f.u1 >= b ? [[a, b]] : [[a, f.u1], [f.u2, b]].filter(([x, y]) => y - x > 0.12)));
    }
    for (const [u1, u2] of teile) if (u2 - u1 >= Math.max(0.12, (k.v2 - k.v1) * 0.45)) fertig.push({ ...k, u1, u2 });
  }
  return fertig.filter((b) => b.q > 0.2);
}

export function gebaeudeErkennen(plan, opt = {}) {
  if (plan.raster && !plan.dunkelAn) plan = { ...plan, ...rasterTests(plan.raster) };
  const warnungen = [];
  const hoehe = opt.raumhoehe || STANDARD.raumhoehe;
  const layerWahl = opt.wandLayer && opt.wandLayer.length ? new Set(opt.wandLayer) : null;
  const zahlen = plan.texte.map((t) => ({ x: t.x, y: t.y, quer: t.h || 0.2, wert: /^[\d.,\s]+$/.test(t.text) ? zahl(t.text) : null })).filter((z) => z.wert > 0.3);
  const alle = plan.linien.filter((l) => abstand(l.a, l.b) > 0.02 && abstand(l.a, l.b) < 200);
  let wandLinien = alle.filter((l) => (layerWahl ? layerWahl.has(l.layer) : !LAYER_NIE.test(l.layer || "") && !LAYER_OEFFNUNG.test(l.layer || "")))
    .map((l) => ({ ...l, wand: !!layerWahl || LAYER_WAND.test(l.layer || "") }));
  const nurWand = wandLinien.filter((l) => l.wand);
  if (!layerWahl && nurWand.reduce((s, l) => s + abstand(l.a, l.b), 0) > 15) wandLinien = nurWand;
  else wandLinien = wandLinien.filter((l) => !istMasslinie(l, zahlen));
  wandLinien = wandLinien.filter((l) => !l.strich);
  const detail = alle.filter((l) => !/ma(ß|ss)|dim|bema|text|beschrift|m(ö|oe)b|defpoints/i.test(l.layer || ""));
  const dunkel = dunkelTest(plan);

  const gruppen = richtungsgruppen(wandLinien).filter((g) => g.len > 0.8);
  const gesamt = gruppen.reduce((s, g) => s + g.len, 0);
  let waende = [];
  const tolV = plan.unschaerfe ? Math.max(0.006, plan.unschaerfe) : 0.006;
  for (const g of gruppen) {
    g.striche = reihenEntfernen(zusammenfassen(g, g.linien, tolV, plan.unschaerfe ? 0.06 : 0.012)).filter((x) => x.u2 - x.u1 >= 0.1);
    // Schraffuren: schräge Richtung, nur kurze Striche
    if (g.len < gesamt * 0.25 && g.striche.every((x) => x.u2 - x.u1 < 0.8)) g.striche = [];
  }
  // Sind die Wände in diesem Plan gefüllt? Nur dann zählt die Füllung als Hinweis.
  const suche = (voll) => gruppen.flatMap((g) => baenderVerbinden(baender(g, g.striche, dunkel, plan.unschaerfe || 0, voll), tolV).map((b) => ({ ...b, g })));
  waende = suche(false);
  const lang = (f) => waende.reduce((z, b) => z + (b.u2 - b.u1 > 0.8 && b.q > 0.8 && b.v2 - b.v1 >= ((dunkel && dunkel.ab) || 0) * 1.8 && f(b) ? b.u2 - b.u1 : 0), 0);
  // Nur einzelne dunkle Flächen (Kamin, Fliesen) machen aus hohlen Wänden noch keine gefüllten
  const voll = lang((b) => b.fuell > 0.35), gefuellt = opt.gefuellt ?? (!!dunkel && voll > 8 && voll > 0.42 * lang(() => true));
  if (gefuellt) waende = suche(true);
  if (!waende.length) return { waende: [], oeffnungen: [], raeume: [], warnungen: [{ text: "Keine Wände gefunden. Prüfe den Maßstab oder wähle die Wand-Ebene aus.", stufe: "fehler" }] };

  endenAnschliessen(waende);
  // Doppelt gefundene Stücke derselben Wand (leicht versetzte Linien) weglassen
  waende = ohneDoppelte(waende);
  waende = zusammenhaengend(waende); const teile = waende.teile;
  const oeff = oeffnungenFinden(waende, detail, plan, gefuellt ? dunkel : null);
  waende = oeff.waende;
  endenAnschliessen(waende);
  eckenSchliessen(waende);
  waende = ohneDoppelte(waende);

  let nr = 0;
  const w = waende.map((x) => ({
    id: "w" + ++nr, a: ausUV(x.g, x.u1, (x.v1 + x.v2) / 2).map((z) => runden(z)), b: ausUV(x.g, x.u2, (x.v1 + x.v2) / 2).map((z) => runden(z)),
    dicke: runden(x.v2 - x.v1), hoehe, art: "innen", unsicher: x.q < 0.6 ? "Wand unsicher erkannt" : null, _x: x,
  }));
  nr = 0;
  const oeffnungen = [];
  for (const wand of w) for (const o of wand._x.oeffnungen || []) {
    oeffnungen.push({ id: "o" + ++nr, wand: wand.id, art: o.art, abstand: runden((o.u1 + o.u2) / 2 - wand._x.u1), breite: runden(o.u2 - o.u1),
      hoehe: o.art === "fenster" ? STANDARD.fensterhoehe : STANDARD.tuerhoehe, bruestung: o.art === "fenster" ? STANDARD.bruestung : 0, unsicher: o.unsicher || null, hoehe_angenommen: true, ...(o.art === "tuer" ? tuerAnschlag(plan, wand, o.u1 - wand._x.u1, o.u2 - wand._x.u1) : {}) });
  }
  // Kurze, schwach belegte Stücke, die keine Räume trennen (Stufen, Möbelkanten), wieder entfernen
  const r = rasterAnlegen(w); fuellen(r, 0, -2);
  for (let k = 0, n = 0; k < r.feld.length; k++) if (r.feld[k] === 0) fuellen(r, k, ++n);
  const bleibt = w.filter((x) => {
    const len = abstand(x.a, x.b), [c, s] = wandRichtung(x), h = x.dicke / 2 + 0.08; let gleich = 0, n = 0;
    if (len < Math.max(0.3, x.dicke * (x._x.fuell > 0.8 ? 1.2 : 2)) && !(x._x.oeffnungen || []).length) return [x.a, x.b].every((p) => w.some((y) => y !== x && y._x.g !== x._x.g && abstandStrecke(p, y.a, y.b) < 0.05)); // Stummel mit freiem Ende
    if (x._x.fuell > 0.5 || len > 1.8 || (x._x.q >= 0.95 && len > 0.5) || (x._x.oeffnungen || []).length) return true;
    for (let u = 0.1; u < len; u += 0.1) { const p = [x.a[0] + c * u, x.a[1] + s * u], l = r.an(p[0] - s * h, p[1] + c * h), q = r.an(p[0] + s * h, p[1] - c * h); if (l === -1 && q === -1) continue; n++; if (l === q || l === -1 || q === -1) gleich++; }
    return n > 0 && gleich < n * 0.7;
  });
  for (const wand of w) delete wand._x;
  return raeumeErgaenzen({ waende: bleibt, oeffnungen, raeume: [], warnungen, teile }, plan, opt);
}

// Wandstücke auf gleicher Achse (z. B. links und rechts einer einmündenden Wand) verbinden
function baenderVerbinden(b, tol) {
  const s = [...b].sort((x, y) => x.v1 - y.v1 || x.u1 - y.u1), aus = [];
  for (const x of s) {
    const p = aus.find((y) => Math.abs(y.v1 - x.v1) < tol + 0.004 && Math.abs(y.v2 - x.v2) < tol + 0.004 && x.u1 - y.u2 < 0.02 && y.u1 - x.u2 < 0.02);
    if (p) { p.u1 = Math.min(p.u1, x.u1); p.u2 = Math.max(p.u2, x.u2); p.q = Math.max(p.q, x.q); p.fuell = Math.max(p.fuell, x.fuell); } else aus.push({ ...x });
  }
  return aus;
}

const ohneDoppelte = (waende) => waende.filter((w) => !waende.some((x) => x !== w && x.g === w.g && x.u2 - x.u1 > w.u2 - w.u1 && w.u1 > x.u1 - 0.1 && w.u2 < x.u2 + 0.1
  && Math.min(w.v2, x.v2) - Math.max(w.v1, x.v1) > 0.7 * (w.v2 - w.v1)));
const mitte = (w) => (w.v1 + w.v2) / 2;
const punktA = (w) => ausUV(w.g, w.u1, mitte(w)), punktB = (w) => ausUV(w.g, w.u2, mitte(w));
// Wo trifft die Achse von w die Achse von x? → u auf w, u auf x
function achsenschnitt(w, x) {
  const p = schnitt(punktA(w), [w.g.c, w.g.s], punktA(x), [x.g.c, x.g.s]);
  return p ? { u: inUV(w.g, p)[0], ux: inUV(x.g, p)[0] } : null;
}
// Wandenden bis zur Achse der Wand verlängern, auf die sie stoßen
function endenAnschliessen(waende) {
  for (let runde = 0; runde < 2; runde++) for (const w of waende) for (const ende of ["u1", "u2"]) {
    let best = null;
    for (const x of waende) {
      if (x === w || x.g === w.g) continue;
      const s = achsenschnitt(w, x); if (!s) continue;
      const dx = x.v2 - x.v1, dw = w.v2 - w.v1;
      const frei = dx / 2 + 0.06, sinus = Math.abs(w.g.c * x.g.s - w.g.s * x.g.c);
      if (sinus < 0.3) continue;
      if (Math.abs(s.u - w[ende]) > frei / sinus) continue;
      if (s.ux < x.u1 - dw / 2 / sinus - 0.1 || s.ux > x.u2 + dw / 2 / sinus + 0.1) continue;
      if ((x.u2 - x.u1 < 0.8 || (x.q < 0.95 && x.u2 - x.u1 < 2)) && (ende === "u2" ? s.u < w.u2 - 0.02 : s.u > w.u1 + 0.02)) continue; // ein kurzes, schwach belegtes Stück kürzt keine Wand
      if (!best || Math.abs(s.u - w[ende]) < Math.abs(best - w[ende])) best = s.u;
    }
    if (best != null && (ende === "u1" ? best < w.u2 - 0.05 : best > w.u1 + 0.05)) w[ende] = best;
  }
}
// Hausecken, an denen beide Wände zu kurz erkannt wurden: zwei freie Enden bis zum gemeinsamen Eckpunkt verlängern
function eckenSchliessen(waende) {
  const enden = [];
  for (const w of waende) for (const ende of ["u1", "u2"]) {
    const p = ausUV(w.g, w[ende], mitte(w));
    const fest = waende.some((x) => { if (x === w || x.g === w.g) return false; const [u, v] = inUV(x.g, p); return Math.abs(v - mitte(x)) < 0.05 && u > x.u1 - 0.1 && u < x.u2 + 0.1; });
    if (!fest) enden.push({ w, ende });
  }
  // Wand hört auf, ihre Linie läuft aber bis zur nächsten Querwand weiter
  for (const e of enden) {
    const { w, ende } = e, vor = ende === "u2" ? 1 : -1; let best = null;
    for (const x of waende) {
      if (x.g === w.g) continue;
      const s = achsenschnitt(w, x); if (!s || s.ux < x.u1 - 0.1 || s.ux > x.u2 + 0.1) continue;
      const weit = (s.u - w[ende]) * vor - (x.v2 - x.v1) / 2;
      if (weit > 0.05 && weit < 2.5 && (!best || weit < best.weit)) best = { weit, u: s.u };
    }
    const bis = best && w[ende] + best.weit * vor;
    if (best && wandlinieDurch(w.g.striche, w.v1, w.v2, Math.min(w[ende], bis), Math.max(w[ende], bis))) { w[ende] = best.u; e.zu = true; }
  }
  for (const e of enden) for (const f of enden) {
    if (e.w === f.w || e.w.g === f.w.g || e.zu || f.zu) continue;
    const s = achsenschnitt(e.w, f.w); if (!s || Math.abs(e.w.g.c * f.w.g.s - e.w.g.s * f.w.g.c) < 0.7) continue;
    const de = e.ende === "u2" ? s.u - e.w.u2 : e.w.u1 - s.u, df = f.ende === "u2" ? s.ux - f.w.u2 : f.w.u1 - s.ux;
    if (Math.min(de, df) < -0.05 || de > (f.w.v2 - f.w.v1) / 2 + 0.35 || df > (e.w.v2 - e.w.v1) / 2 + 0.35) continue;
    e.w[e.ende] = s.u; f.w[f.ende] = s.ux; e.zu = f.zu = true;
  }
  // Hausecke, an der die andere Wand schon an einer dünnen Innenwand hängt: trotzdem bis zur Ecke führen
  for (const e of enden) {
    if (e.zu) continue;
    for (const f of waende) {
      if (f.g === e.w.g || Math.abs(e.w.g.c * f.g.s - e.w.g.s * f.g.c) < 0.7) continue;
      const s = achsenschnitt(e.w, f); if (!s) continue;
      const ende = Math.abs(s.ux - f.u1) < Math.abs(s.ux - f.u2) ? "u1" : "u2", df = ende === "u2" ? s.ux - f.u2 : f.u1 - s.ux, de = e.ende === "u2" ? s.u - e.w.u2 : e.w.u1 - s.u;
      if (df < -0.05 || de < -0.05 || de > (f.v2 - f.v1) / 2 + 0.05 || df > (e.w.v2 - e.w.v1) / 2 + 0.1) continue;
      e.w[e.ende] = s.u; f[ende] = s.ux; e.zu = true; break;
    }
  }
}
function zulaufend(w, x) {
  if (w.g === x.g) return Math.abs(mitte(w) - mitte(x)) < 0.05 && Math.abs(w.v2 - w.v1 - x.v2 + x.v1) < 0.06 && Math.max(w.u1, x.u1) - Math.min(w.u2, x.u2) < 4;
  const s = achsenschnitt(w, x); if (!s) return false;
  const weg = (u, a) => Math.max(a.u1 - u, u - a.u2, 0);
  return weg(s.u, w) < 1.2 && weg(s.ux, x) < 1.2;
}
function beruehren(w, x) {
  if (w.g === x.g) { // gleiche Achse, Lücke = Tür/Fenster
    return Math.abs(mitte(w) - mitte(x)) < 0.03 && Math.max(w.u1, x.u1) - Math.min(w.u2, x.u2) < 3;
  }
  const s = achsenschnitt(w, x); if (!s) return false;
  const t = 0.08, tx = (x.v2 - x.v1) / 2 + t, tw = (w.v2 - w.v1) / 2 + t;
  return s.u > w.u1 - tx && s.u < w.u2 + tx && s.ux > x.u1 - tw && s.ux < x.u2 + tw;
}
// Nur das zusammenhängende Haus behalten: freistehende Möbel, Legenden und Schnitte fallen weg
function zusammenhaengend(waende) {
  const gruppe = new Array(waende.length).fill(-1); let n = 0;
  for (let i = 0; i < waende.length; i++) {
    if (gruppe[i] >= 0) continue;
    const stapel = [i]; gruppe[i] = n;
    while (stapel.length) { const k = stapel.pop(); for (let j = 0; j < waende.length; j++) if (gruppe[j] < 0 && beruehren(waende[k], waende[j])) { gruppe[j] = n; stapel.push(j); } }
    n++;
  }
  const len = new Array(n).fill(0);
  waende.forEach((w, i) => (len[gruppe[i]] += (w.u2 - w.u1) * w.q));
  const max = Math.max(...len), dabei = new Set(len.map((l, i) => (l > max * 0.3 ? i : -1)).filter((i) => i >= 0));
  // In alten Scans reißen Wände auseinander: gut belegte Stücke gehören dazu, wenn sie auf eine Wand des Hauses zulaufen
  const gut = (w) => w.q > 0.8 && w.u2 - w.u1 > 0.8;
  for (let neu = true; neu; ) {
    neu = false;
    for (let i = 0; i < waende.length; i++) {
      if (dabei.has(gruppe[i]) || !gut(waende[i]) || len[gruppe[i]] < 1) continue;
      if (waende.some((x, j) => dabei.has(gruppe[j]) && gut(x) && zulaufend(waende[i], x))) { dabei.add(gruppe[i]); neu = true; }
    }
  }
  const aus = waende.filter((_, i) => dabei.has(gruppe[i])); aus.teile = len.filter((l) => l > max * 0.3 && l > 8).length; // mehrere Zeichnungen auf einem Blatt?
  return aus;
}

// ---------------------------------------------------------------------
//  2. Fenster und Türen
// ---------------------------------------------------------------------
function neben(waende, g, p, w, erledigt) {
  const x = waende.filter((x) => x.g !== g && x.u2 - x.u1 > 0.8 && !erledigt.has(x)).map((x) => { const s = achsenschnitt(p, x); return s && s.u > p.u2 - 0.05 && s.u < w.u1 + 0.05 && s.ux > x.u1 - 0.3 && s.ux < x.u2 + 0.3 ? { a: s.u - (x.v2 - x.v1) / 2, b: s.u + (x.v2 - x.v1) / 2 } : null; }).filter(Boolean);
  if (x.length !== 1) return null;
  const links = { u1: p.u2, u2: x[0].a }, rechts = { u1: x[0].b, u2: w.u1 }, b = (o) => o.u2 - o.u1, o = b(links) > b(rechts) ? links : rechts;
  return b(o) > 0.6 && b(o) < 1.4 && Math.min(b(links), b(rechts)) < 0.15 ? o : null;
}
function oeffnungenFinden(waende, detail, plan, dunkel) {
  const erledigt = new Set(), aus = [];
  const reihen = [], spiel = Math.max(0.025, 1.7 * (plan.unschaerfe || 0)); // Fotos: links und rechts einer Tür leicht versetzt
  for (const w of [...waende].sort((a, b) => b.u2 - b.u1 - a.u2 + a.u1)) {
    const r = reihen.find((x) => x.g === w.g && Math.abs(x.v1 - w.v1) < spiel && Math.abs(x.v2 - w.v2) < spiel);
    if (r) r.w.push(w); else reihen.push({ g: w.g, v1: w.v1, v2: w.v2, w: [w] });
  }
  const jeRichtung = new Map();
  for (const r of reihen) {
    const { g, v1, v2 } = r, d = v2 - v1;
    if (!jeRichtung.has(g)) {
      const laengs = [], quer = [];
      for (const l of detail) {
        const [ua, va] = inUV(g, l.a), [ub, vb] = inUV(g, l.b), du = Math.abs(ub - ua), dv = Math.abs(vb - va);
        if (dv < 0.02 * du + 0.004) laengs.push({ v: (va + vb) / 2, u1: Math.min(ua, ub), u2: Math.max(ua, ub) });
        else if (du < 0.02 * dv + 0.004) quer.push({ u: (ua + ub) / 2, v1: Math.min(va, vb), v2: Math.max(va, vb) });
      }
      jeRichtung.set(g, { laengs, quer });
    }
    const { laengs, quer } = jeRichtung.get(g);
    const rand = Math.max(0.02, d * 0.12);
    const drin = laengs.filter((l) => l.v > v1 + rand && l.v < v2 - rand && l.u2 - l.u1 > OEFF_MIN * 0.45);
    const laibung = quer.filter((q) => q.v1 < v1 + 0.2 * d && q.v2 > v2 - 0.2 * d && q.v2 - q.v1 < d + 0.3).map((q) => q.u).sort((a, b) => a - b);
    const nahLaibung = (u, tol) => { let b = null; for (const l of laibung) if (Math.abs(l - u) < tol && (b == null || Math.abs(l - u) < Math.abs(b - u))) b = l; return b; };
    r.w.sort((a, b) => a.u1 - b.u1);

    // Lücken zwischen zwei Wandstücken derselben Achse
    const kette = [];
    for (const w of r.w) {
      const p = kette[kette.length - 1];
      if (!p) { kette.push({ ...w, oeffnungen: [] }); continue; }
      const l = w.u1 - p.u2;
      const querwand = waende.some((x) => x.g !== g && x.u2 - x.u1 > 0.8 && !erledigt.has(x) && (() => { const s = achsenschnitt(p, x); return s && s.u > p.u2 - 0.05 && s.u < w.u1 + 0.05 && s.ux > x.u1 - d && s.ux < x.u2 + d; })());
      if (l <= 0.05 || (querwand && (l < 0.62 || (l < 2 && wandlinieDurch(laengs, v1, v2, p.u2, w.u1))))) { p.u2 = Math.max(p.u2, w.u2); p.q = Math.max(p.q, w.q); continue; }
      // Tür direkt neben einer Querwand: Öffnung geht nur bis zu deren Kante
      const tuer = querwand && l > 0.62 && l < 2.2 ? neben(waende, g, p, w, erledigt) : null;
      if (tuer) {
        const a = lueckeDeuten(g, v1, v2, tuer.u1, tuer.u2, drin, plan);
        p.oeffnungen.push({ ...tuer, art: (a && a.art) || "tuer", unsicher: a && a.sicher ? null : "Öffnung neben einer Querwand, bitte prüfen" });
        p.u2 = w.u2; p.q = Math.max(p.q, w.q); continue;
      }
      const art = l <= OEFF_MAX && !querwand ? lueckeDeuten(g, v1, v2, p.u2, w.u1, drin, plan) : null;
      if (art && !art.sicher && wandlinieDurch(laengs, v1, v2, p.u2, w.u1) === 2) { p.u2 = Math.max(p.u2, w.u2); p.q = Math.max(p.q, w.q); continue; }
      const beidseitig = nahLaibung(p.u2, 0.06) != null && nahLaibung(w.u1, 0.06) != null;
      if (art && (art.sicher || (beidseitig && l < 3) || l < 1.4)) {
        if (l >= OEFF_MIN && (art.sicher || l > 0.6)) p.oeffnungen.push({ u1: p.u2, u2: w.u1, art: art.art, unsicher: art.sicher ? null : art.unsicher });
        p.u2 = w.u2; p.q = Math.max(p.q, w.q);
      } else kette.push({ ...w, oeffnungen: [] });
    }

    // Fenster und Türen innerhalb durchgezogener Wandlinien
    for (const w of kette) {
      const inWand = drin.filter((l) => l.u1 > w.u1 - 0.05 && l.u2 < w.u2 + 0.05 && l.u2 - l.u1 < OEFF_MAX && l.u2 - l.u1 < (w.u2 - w.u1) * 0.92);
      const stuecke = [];
      for (const l of inWand.sort((a, b) => a.u1 - b.u1)) { const p = stuecke[stuecke.length - 1]; if (p && l.u1 < p.u2 + 0.06) p.u2 = Math.max(p.u2, l.u2); else stuecke.push({ u1: l.u1, u2: l.u2 }); }
      const neu = [];
      for (const s of stuecke) {
        const a = nahLaibung(s.u1, 0.16), b = nahLaibung(s.u2, 0.16);
        const u1 = a ?? s.u1, u2 = b ?? s.u2;
        if (u2 - u1 < OEFF_MIN || u2 - u1 > OEFF_MAX) continue;
        if (a == null && b == null) continue; // Strich in der Wand ohne Laibung: Dämmung oder Beschriftung
        neu.push({ u1, u2, art: "fenster", unsicher: a == null || b == null ? "Breite unsicher (Laibung fehlt)" : null });
      }
      // ungefüllte Felder zwischen zwei Laibungen in sonst gefüllter Wand
      for (let i = 0; i + 1 < laibung.length; i++) {
        const u1 = laibung[i], u2 = laibung[i + 1], l = u2 - u1;
        if (l < OEFF_MIN || l > OEFF_MAX || u1 < w.u1 - 0.02 || u2 > w.u2 + 0.02) continue;
        if ([...neu, ...w.oeffnungen].some((o) => o.u1 < u2 - 0.05 && o.u2 > u1 + 0.05)) continue;
        const bogen = tuerbogen(plan, g, v1, v2, u1, u2);
        const leer = dunkel && w.fuell > 0.5 && ![0.25, 0.5, 0.75].some((t) => dunkel(...ausUV(g, u1 + t * l, (v1 + v2) / 2)));
        if (bogen || leer) neu.push({ u1, u2, art: "tuer", unsicher: bogen ? null : "Öffnung ohne Türsymbol, bitte prüfen" });
      }
      w.oeffnungen.push(...neu.filter((n) => !w.oeffnungen.some((o) => o.u1 < n.u2 - 0.05 && o.u2 > n.u1 + 0.05)));
      w.oeffnungen.sort((a, b) => a.u1 - b.u1);
      aus.push(w);
    }
  }
  return { waende: aus };
}
// Läuft wenigstens eine der beiden Wandlinien durch die Lücke? Dann ist es dieselbe Wand.
function wandlinieDurch(laengs, v1, v2, u1, u2) {
  return [v1, v2].filter((v) => laengs.reduce((z, l) => z + (Math.abs(l.v - v) < 0.03 ? Math.max(0, Math.min(l.u2, u2) - Math.max(l.u1, u1)) : 0), 0) > 0.7 * (u2 - u1)).length;
}
function lueckeDeuten(g, v1, v2, u1, u2, drin, plan) {
  const l = u2 - u1;
  const strich = drin.filter((x) => x.u1 < u1 + 0.2 * l && x.u2 > u2 - 0.2 * l).length;
  if (tuerbogen(plan, g, v1, v2, u1, u2)) return { art: "tuer", sicher: true };
  if (strich) return { art: "fenster", sicher: true };
  if (l < OEFF_MIN) return { art: "tuer", sicher: false, unsicher: "" };
  return { art: l > 1.35 ? "durchgang" : "tuer", sicher: false, unsicher: l > 1.35 ? "Offener Durchgang angenommen" : "Tür ohne Türbogen angenommen" };
}
// Türbogen: Viertelkreis, Mittelpunkt an einer Laibung, Radius ungefähr Öffnungsbreite
function tuerbogen(plan, g, v1, v2, u1, u2) {
  const l = u2 - u1;
  if (l < 0.45) return false;
  if (plan.bogenAn) {
    for (const [u, r] of [[u1, 1], [u2, -1]]) for (const [v, q] of [[v1, -1], [v2, 1], [(v1 + v2) / 2, 1], [(v1 + v2) / 2, -1]])
      if (plan.bogenAn((t) => ausUV(g, u + r * l * Math.cos(t), v + q * l * Math.sin(t)))) return true;
  }
  const halb = [0, 0];
  for (const b of plan.boegen || []) {
    const doppelt = Math.abs(b.r - l / 2) < 0.1 * l;
    if (Math.abs(b.r - l) > 0.2 * l && !doppelt) continue;
    const spanne = Math.abs(b.w2 - b.w1); if (spanne < 0.5 || spanne > 3.5) continue;
    const [u, v] = inUV(g, b.m);
    const links = Math.abs(u - u1) < 0.15, rechts = Math.abs(u - u2) < 0.15;
    if (!(links || rechts) || v < v1 - 0.15 || v > v2 + 0.15) continue;
    // Der Bogen muss über die Öffnung schlagen, nicht über das Wandstück daneben
    const richtung = Math.atan2(g.s, g.c) + (links ? 0 : Math.PI), start = Math.min(b.w1, b.w2);
    const dreh = (((richtung - start) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (dreh > spanne + 0.3 && dreh < 2 * Math.PI - 0.3) continue;
    if (!doppelt) return true;
    halb[links ? 0 : 1] = 1; // zweiflügelige Tür: Bogen an beiden Seiten
  }
  return halb[0] + halb[1] === 2;
}
// Auf welcher Seite hängt die Tür und wohin geht sie auf? Gemessen von wand.a nach wand.b, s0 und s1 sind die Laibungen.
// Ohne Türbogen bleibt es offen. Sonst stünde die Tür in der Zeichnung andersherum als im Plan darunter, also doppelt.
function tuerAnschlag(plan, wand, s0, s1) {
  const [c, s] = wandRichtung(wand), l = s1 - s0, h = wand.dicke / 2, ort = (u, v) => [wand.a[0] + u * c - v * s, wand.a[1] + u * s + v * c];
  const lage = (links, oben) => ({ anschlag: links ? "links" : "rechts", seite: oben ? "oben" : "unten" });
  let best = null;
  for (const b of plan.boegen || []) {
    const fehler = Math.abs(b.r - l), spanne = Math.abs(b.w2 - b.w1); if (fehler > 0.2 * l || spanne < 0.5 || spanne > 3.5) continue;
    const x = b.m[0] - wand.a[0], y = b.m[1] - wand.a[1], u = x * c + y * s, v = -x * s + y * c, w = (b.w1 + b.w2) / 2;
    const links = Math.abs(u - s0) < 0.15, rechts = Math.abs(u - s1) < 0.15, auf = b.r * (-Math.cos(w) * s + Math.sin(w) * c), quer = b.r * (Math.cos(w) * c + Math.sin(w) * s);
    if (!(links || rechts) || Math.abs(v) > h + 0.15 || (links ? quer < 0 : quer > 0)) continue;
    if (!best || fehler < best.fehler) best = { fehler, ...lage(links, auf > 0) };
  }
  if (best) return { anschlag: best.anschlag, seite: best.seite };
  if (plan.bogenAn) for (const links of [true, false]) for (const oben of [true, false]) for (const v of [oben ? h : -h, 0]) {
    if (plan.bogenAn((t) => ort((links ? s0 : s1) + (links ? 1 : -1) * l * Math.cos(t), v + (oben ? 1 : -1) * l * Math.sin(t)))) return lage(links, oben);
  }
  return {};
}

// ---------------------------------------------------------------------
//  3. Räume: Fläche zwischen den Wänden füllen, Ränder auf die Wandflächen legen
// ---------------------------------------------------------------------
const FREI = "Wand grenzt an keinen Raum";
export const wandRichtung = (w) => { const l = abstand(w.a, w.b) || 1; return [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l]; };
export function wandUmriss(w) {
  const [c, s] = wandRichtung(w), h = w.dicke / 2;
  return [[w.a[0] + s * h, w.a[1] - c * h], [w.b[0] + s * h, w.b[1] - c * h], [w.b[0] - s * h, w.b[1] + c * h], [w.a[0] - s * h, w.a[1] + c * h]];
}
function rasterAnlegen(waende) {
  const g = grenzen(waende.flatMap(wandUmriss));
  let z = 0.025;
  while (((g.x2 - g.x1 + 2) / z) * ((g.y2 - g.y1 + 2) / z) > 4e6) z *= 1.4;
  const x0 = g.x1 - 1, y0 = g.y1 - 1, b = Math.ceil((g.x2 - g.x1 + 2) / z), h = Math.ceil((g.y2 - g.y1 + 2) / z);
  const feld = new Int32Array(b * h); // 0 frei, -1 Wand, -2 außen, ab 1 Raum
  for (const w of waende) {
    const [c, s] = wandRichtung(w), len = abstand(w.a, w.b), hd = w.dicke / 2 + z * 0.3, u = grenzen(wandUmriss({ ...w, dicke: w.dicke + 0.2 }));
    const verl = z * 1.2;
    for (let j = Math.max(0, Math.floor((u.y1 - 0.1 - y0) / z)); j < Math.min(h, (u.y2 + 0.1 - y0) / z); j++) for (let i = Math.max(0, Math.floor((u.x1 - 0.1 - x0) / z)); i < Math.min(b, (u.x2 + 0.1 - x0) / z); i++) {
      const dx = x0 + (i + 0.5) * z - w.a[0], dy = y0 + (j + 0.5) * z - w.a[1], l = dx * c + dy * s;
      if (l > -verl && l < len + verl && Math.abs(-dx * s + dy * c) < hd) feld[j * b + i] = -1;
    }
  }
  return { feld, b, h, z, x0, y0, an(x, y) { const i = Math.floor((x - x0) / z), j = Math.floor((y - y0) / z); return i < 0 || j < 0 || i >= b || j >= h ? -2 : feld[j * b + i]; } };
}
function fuellen(r, start, wert) {
  const { feld, b, h } = r, stapel = [start]; let n = 0; feld[start] = wert;
  while (stapel.length) {
    const k = stapel.pop(), i = k % b; n++;
    if (i > 0 && feld[k - 1] === 0) { feld[k - 1] = wert; stapel.push(k - 1); }
    if (i < b - 1 && feld[k + 1] === 0) { feld[k + 1] = wert; stapel.push(k + 1); }
    if (k >= b && feld[k - b] === 0) { feld[k - b] = wert; stapel.push(k - b); }
    if (k < b * (h - 1) && feld[k + b] === 0) { feld[k + b] = wert; stapel.push(k + b); }
  }
  return n;
}
// Äußeren Rand eines Raums ablaufen (Raum liegt links)
function rand(r, wert, start) {
  const { feld, b, h, z, x0, y0 } = r, ist = (i, j) => i >= 0 && j >= 0 && i < b && j < h && feld[j * b + i] === wert;
  let i = start % b, j = Math.floor(start / b), d = 0; // Start: unterste Zeile, linke Zelle; Laufrichtung +x auf der Unterkante
  const p = [], si = i, sj = j; let n = 0;
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  do {
    p.push([x0 + i * z, y0 + j * z]);
    const [dx, dy] = D[d]; i += dx; j += dy;
    const links = [[i, j], [i - 1, j], [i - 1, j - 1], [i, j - 1]], rechts = [[i, j - 1], [i, j], [i - 1, j], [i - 1, j - 1]]; // Zellen vor uns links/rechts
    if (ist(...rechts[d])) d = (d + 3) % 4; else if (!ist(...links[d])) d = (d + 1) % 4;
  } while ((i !== si || j !== sj || d !== 0) && ++n < 4 * (b + h) * 20);
  return p;
}
function aufWaendeLegen(poly, waende, z) {
  let kanten = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], len = abstand(a, b);
    if (len < 1e-6) continue;
    const r = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let best = null;
    for (const w of waende) {
      const wr = wandRichtung(w), wl = abstand(w.a, w.b);
      const flucht = Math.abs(r[0] * wr[1] - r[1] * wr[0]);
      const kurz = len < 0.7;
      const dx = m[0] - w.a[0], dy = m[1] - w.a[1], u = dx * wr[0] + dy * wr[1], v = -dx * wr[1] + dy * wr[0];
      if (u < -0.3 || u > wl + 0.3) continue;
      // Stirnseite eines Wandendes
      if (Math.abs(r[0] * wr[0] + r[1] * wr[1]) < 0.12 && len < w.dicke + 0.12) for (const e of [0, wl]) if (Math.abs(u - e) < 0.07 && Math.abs(v) < 0.1) best = { d: 0, w, p: e ? w.b : w.a, r: [-wr[1], wr[0]], stirn: true };
      if (best && best.stirn) break;
      if (flucht > (kurz ? 0.13 : 0.05)) continue;
      const d = Math.abs(Math.abs(v) - w.dicke / 2);
      if (d < z * 2.6 && (!best || d < best.d)) { const s = Math.sign(v) * w.dicke / 2; best = { d, w, p: [w.a[0] - wr[1] * s, w.a[1] + wr[0] * s], r: wr }; }
    }
    kanten.push(best ? { p: best.p, r: best.r, w: best.w.id, len } : { p: a, r, w: null, len });
  }
  // sehr kurze Kanten ohne Wand sind Rasterrauschen
  const gut = kanten.filter((k) => k.w || k.len > 0.09);
  if (gut.length >= 3) kanten = gut;
  const zus = [];
  for (const k of kanten) {
    const v = zus[zus.length - 1];
    if (v && gleicheGerade(v, k)) { v.w = v.w || k.w; v.len += k.len; } else zus.push({ ...k });
  }
  while (zus.length > 3 && gleicheGerade(zus[0], zus[zus.length - 1])) zus.pop();
  const punkte = [], wand = [];
  for (let i = 0; i < zus.length; i++) {
    const k = zus[i], n = zus[(i + 1) % zus.length];
    const s = schnitt(k.p, k.r, n.p, n.r);
    if (s) { punkte.push(s); wand.push(n.w); }
  }
  return { punkte, wand };
}
const gleicheGerade = (a, b) => Math.abs(a.r[0] * b.r[1] - a.r[1] * b.r[0]) < 0.02 && Math.abs((b.p[0] - a.p[0]) * a.r[1] - (b.p[1] - a.p[1]) * a.r[0]) < 0.02;

export const NAME_NEIN = /^(ok|uk|brh?|lh|rh|h|u|f|bt|nr|wfl|nf|m²|m2|ff|rf|rfb|okff|okrf|n|a|b)\b\.?|\d+\s*[:x\/]\s*\d+|^[\d\W_]+$/i;
// Texte in einem Raum lesen: Name, Fläche, lichte Höhe
export function raumTexte(texte) {
  const s = [...texte].sort((a, b) => b.y - a.y || a.x - b.x);
  let fl = null, ho = null; const namen = [];
  for (const t of s) {
    const x = t.text.replace(/\s+/g, " ").trim();
    const f = x.match(/(\d{1,4}(?:[.,]\d{1,3})?)\s*(?:m²|m2|qm)/i);
    if (f && fl == null) fl = zahl(f[1]);
    const h = x.match(/(?:^|\s)(?:LH|RH|LRH|H)\s*[=:.]?\s*(\d[.,]\d{1,3})/i);
    if (h && ho == null) ho = zahl(h[1]);
    const n = x.replace(/(?:wfl|f|a|nf|fl|fläche)?\.?\s*[=:]?\s*\d{1,4}(?:[.,]\d{1,3})?\s*(?:m²|m2|qm).*/i, "").trim();
    if (n.length >= 2 && /[a-zäöü]{2}/i.test(n) && !NAME_NEIN.test(n)) namen.push({ n, h: t.h || 0, bekannt: nutzungAusName(n) !== "sonstiges" });
  }
  const g = namen.sort((a, b) => (b.bekannt - a.bekannt) || b.h - a.h)[0];
  return { name: g ? g.n.replace(/[:;,]$/, "").slice(0, 60) : null, flaeche: fl, hoehe: ho && ho > 1.8 && ho < 6 ? ho : null };
}

// Räume, Außen-/Innenwände, Texte. Auch nach Korrekturen von Hand erneut aufrufbar;
// Namen und Angaben bestehender Räume bleiben erhalten (geb.raeume).
export function raeumeErgaenzen(geb, plan, opt = {}) {
  const warnungen = (geb.warnungen || []).filter((w) => w.stufe === "fehler" && w.fest);
  const waende = geb.waende.filter((w) => abstand(w.a, w.b) > 0.05);
  if (!waende.length) return { ...geb, raeume: [], warnungen: [{ text: "Noch keine Wände vorhanden.", stufe: "fehler" }] };
  const r = rasterAnlegen(waende);
  const texte = (plan && plan.texte) || [];
  fuellen(r, 0, -2);
  const raeume = []; let nr = 0;
  for (let k = 0; k < r.feld.length; k++) {
    if (r.feld[k] !== 0) continue;
    const n = fuellen(r, k, ++nr), fl = n * r.z * r.z;
    if (fl < 0.35) continue; // Schacht oder Zwischenraum
    const roh = rand(r, nr, k);
    // Startpunkt an eine echte Ecke legen: Rand liegt geschlossen vor, zweiteilig vereinfachen
    const halb = weitester(roh);
    const poly = [...vereinfachen(roh.slice(0, halb + 1), r.z * 1.6), ...vereinfachen([...roh.slice(halb), roh[0]], r.z * 1.6).slice(1, -1)];
    let { punkte, wand } = aufWaendeLegen(poly, waende, r.z);
    let a = Math.abs(flaeche(punkte));
    if (punkte.length < 3 || Math.abs(a - fl) > 0.12 * fl + 0.2) { punkte = poly; wand = poly.map(() => null); a = Math.abs(flaeche(poly)); }
    const p = punkte.map((q) => q.map((z) => runden(z)));
    raeume.push({ _nr: nr, polygon: p, kanten: wand, flaeche: runden(a, 2) });
  }
  // Außen/innen
  for (const w of waende) {
    const [c, s] = wandRichtung(w), len = abstand(w.a, w.b), h = w.dicke / 2 + 0.08; let aussen = 0, n = 0, frei = 0;
    for (let u = 0.15; u < len; u += 0.2) {
      const x = w.a[0] + c * u, y = w.a[1] + s * u, l = r.an(x - s * h, y + c * h), q = r.an(x + s * h, y - c * h);
      if (l === -1 && q === -1) continue;
      n++; if (l === -2 && q === -2) frei++; else if (l === -2 || q === -2) aussen++;
    }
    w.art = n && aussen > n / 2 ? "aussen" : "innen"; w._frei = n && frei > n * 0.9;
  }
  for (const w of waende) { if (w._frei && !w.unsicher) w.unsicher = FREI; else if (!w._frei && w.unsicher === FREI) w.unsicher = null; delete w._frei; }
  geb.waende = waende;
  const wandIds = new Set(geb.waende.map((w) => w.id));
  geb.oeffnungen = geb.oeffnungen.filter((o) => wandIds.has(o.wand));

  // Texte je Raum
  const alt = geb.raeume || [];
  let laufend = 0;
  const fertig = raeume.map((x) => {
    const drin = texte.filter((t) => r.an(t.x, t.y) === x._nr);
    const v = alt.find((q) => { const m = innenpunkt(q.polygon); return r.an(...m) === x._nr; });
    const t = raumTexte(drin);
    const raum = {
      id: v ? v.id : null, name: (v && v.name) || t.name || null, nutzung: null, polygon: x.polygon, kanten: x.kanten, flaeche: x.flaeche,
      flaeche_plan: (v && v.flaeche_plan) ?? t.flaeche, hoehe: (v && v.hoehe) ?? t.hoehe ?? null, beheizt: true, unsicher: null, _nr: x._nr,
    };
    raum.name_fehlt = !raum.name || (v && v.name_fehlt && !t.name) || false;
    raum.nutzung = v && v.nutzung && !raum.name_fehlt ? v.nutzung : nutzungAusName(raum.name);
    raum.beheizt = v && v.beheizt != null ? v.beheizt : beheiztAusName(raum.name);
    return raum;
  });
  const vergeben = new Set(fertig.map((x) => x.id).filter(Boolean)), doppelt = new Set();
  for (const x of fertig) {
    if (x.id && doppelt.has(x.id)) x.id = null; else if (x.id) doppelt.add(x.id);
    if (!x.id) { do x.id = "r" + ++laufend; while (vergeben.has(x.id)); vergeben.add(x.id); }
    if (!x.name || (x.name_fehlt && /^Raum \d+$/.test(x.name))) x.name = "Raum " + x.id.replace(/\D/g, "");
    delete x._nr;
    x.unsicher = raumUnsicher(x);
  }
  geb.raeume = fertig.filter((x) => !AUSSENRAUM.test(x.name) || x.kanten.some(Boolean));

  // Raumstempel, die in keinem Raum liegen: dort ist eine Wand nicht geschlossen
  for (const t of texte) {
    if (!/\d\s*(m²|m2|qm)/i.test(t.text) || r.an(t.x, t.y) > 0 || r.an(t.x, t.y) === -1) continue;
    const u = grenzen(geb.waende.flatMap((w) => [w.a, w.b]));
    if (t.x < u.x1 || t.x > u.x2 || t.y < u.y1 || t.y > u.y2) continue;
    const nah = texte.filter((q) => q !== t && Math.hypot(q.x - t.x, q.y - t.y) < 1.2 && /[a-zäöü]{3}/i.test(q.text) && !NAME_NEIN.test(q.text))[0];
    if (nah && AUSSENRAUM.test(nah.text)) continue;
    warnungen.push({ stufe: "warnung", x: t.x, y: t.y, text: `Raum „${(nah && nah.text) || t.text}“ ist nicht geschlossen. Hier fehlt ein Stück Wand.` });
  }
  if (!geb.raeume.length) warnungen.push({ stufe: "fehler", text: "Es wurde kein geschlossener Raum gefunden. Prüfe den Maßstab, wähle die Wand-Ebene oder ergänze fehlende Wände." });
  if (plan) fensterMasse(geb, texte);
  geb.warnungen = warnungen;
  return geb;
}
export function raumUnsicher(x) {
  if (x.flaeche_plan && Math.abs(x.flaeche - x.flaeche_plan) > 0.05 * x.flaeche_plan + 0.15) return `Im Plan stehen ${de(x.flaeche_plan)} m², gemessen sind ${de(x.flaeche)} m²`;
  if (x.name_fehlt) return "Raumname fehlt";
  if (x.flaeche < 0.8) return "Sehr kleine Fläche, vielleicht ein Schacht";
  return null;
}
export const de = (z, n = 2) => (z == null ? "" : Number(z).toFixed(n).replace(".", ","));
function weitester(p) { let b = 0, k = 1; for (let i = 1; i < p.length; i++) { const d = abstand(p[0], p[i]); if (d > b) { b = d; k = i; } } return k; }
// Ein Punkt sicher im Inneren (für Namen und Zuordnung)
export function innenpunkt(poly) {
  const g = grenzen(poly); let best = null, bd = -1;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p = [g.x1 + ((g.x2 - g.x1) * i) / 12, g.y1 + ((g.y2 - g.y1) * j) / 12];
    if (!punktInPoly(p[0], p[1], poly)) continue;
    let d = Infinity; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)); d = Math.min(d, Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]))); }
    if (d > bd + 1e-6) { bd = d; best = p; }
  }
  return best || poly[0];
}

// Fenster- und Türmaße „1,26/1,385“ der nächsten Öffnung zuordnen, „BRH 0,90“ als Brüstung
function fensterMasse(geb, texte) {
  const mitten = geb.oeffnungen.map((o) => { const w = geb.waende.find((x) => x.id === o.wand), [c, s] = wandRichtung(w); return { o, p: [w.a[0] + c * o.abstand, w.a[1] + s * o.abstand], d: w.dicke }; });
  const mass = [];
  for (const t of texte) {
    const m = t.text.match(/^\s*(?:B\s*\/\s*H\s*)?(\d{1,3}(?:[.,]\d{1,4})?)\s*[\/x]\s*(\d{1,3}(?:[.,]\d{1,4})?)\s*$/i);
    if (!m) continue;
    let b = zahl(m[1]), h = zahl(m[2]); if (b > 10) b /= 100; if (h > 10) h /= 100; // Angabe in cm
    if (b < 0.3 || b > 6 || h < 0.3 || h > 4) continue;
    for (const x of mitten) { const e = Math.hypot(t.x - x.p[0], t.y - x.p[1]); if (e < x.d / 2 + 0.95) mass.push({ e: e + Math.abs(b - x.o.breite) * 1.5, x, b, h, t }); }
  }
  const text = new Set(), hat = new Set();
  for (const m of mass.sort((a, b) => a.e - b.e)) {
    if (text.has(m.t) || hat.has(m.x.o)) continue;
    text.add(m.t); hat.add(m.x.o);
    if (m.x.o.hand) continue;
    m.x.o.hoehe = m.h; m.x.o.hoehe_angenommen = false; m.x.o.text = m.t.text.trim();
    if (Math.abs(m.b - m.x.o.breite) > 0.06) m.x.o.unsicher = `Im Plan steht Breite ${de(m.b)} m, gemessen ${de(m.x.o.breite)} m`; else m.x.o.breite = m.b;
    if (m.x.o.art === "fenster" && m.h > 1.95) m.x.o.bruestung = 0;
  }
  for (const t of texte) {
    const m = t.text.match(/BRH?\.?\s*[=:]?\s*(\d{1,3}(?:[.,]\d{1,3})?)/i); if (!m) continue;
    let h = zahl(m[1]); if (h > 3) h /= 100;
    const n = mitten.filter((x) => x.o.art === "fenster").map((x) => ({ x, e: Math.hypot(t.x - x.p[0], t.y - x.p[1]) })).sort((a, b) => a.e - b.e)[0];
    if (n && n.e < 1.4 && !n.x.o.hand) n.x.o.bruestung = h;
  }
}

// Wohin mit dem Gebäude? Erstes Geschoss: äußere Hausecke auf 0/0. Jedes weitere so verschieben, dass
// möglichst viele Wände über denen des vorhandenen Geschosses liegen. Liefert { dx, dy, sicher }.
export function ausrichtung(geb, vorhanden = null) {
  const u = grenzen(geb.waende.flatMap(wandUmriss));
  if (!vorhanden || !vorhanden.length) return { dx: -u.x1, dy: -u.y1, sicher: true };
  const achsen = (l, k) => l.filter((w) => Math.abs(w.a[k] - w.b[k]) < 0.02).map((w) => ({ v: (w.a[k] + w.b[k]) / 2, l: abstand(w.a, w.b), d: w.dicke }));
  const stimmen = (k) => { // k = 0: senkrechte Wände geben dx, k = 1: waagerechte geben dy
    const alt = achsen(vorhanden, k), neu = achsen(geb.waende, k), v = alt.flatMap((a) => neu.map((n) => ({ d: a.v - n.v, g: Math.min(a.l, n.l) * (Math.abs(a.d - n.d) < 0.03 ? 1 : 0.3) })));
    let best = null; for (const x of v) { const nah = v.filter((y) => Math.abs(y.d - x.d) < 0.03), g = nah.reduce((z, y) => z + y.g, 0); if (!best || g > best.g) best = { g, d: nah.reduce((z, y) => z + y.d * y.g, 0) / g }; }
    return best && { d: best.d, anteil: best.g / Math.min(alt.reduce((z, x) => z + x.l, 0), neu.reduce((z, x) => z + x.l, 0)) };
  };
  const x = stimmen(0), y = stimmen(1), a = grenzen(vorhanden.flatMap(wandUmriss));
  return { dx: x ? x.d : a.x1 - u.x1, dy: y ? y.d : a.y1 - u.y1, sicher: !!(x && y && x.anteil > 0.45 && y.anteil > 0.45) };
}
