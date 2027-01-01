// =====================================================================
//  TGA-CAD – Höhen vergeben (Rechenkern für das Verlegen in 3D, ohne Oberfläche)
//
//  Eingang: Leitungen, deren Weg im Grundriss schon feststeht (routing.js). Hier bekommt jeder Punkt eine Höhe.
//  Der Grundriss bleibt dabei gleich, dazu kommen nur senkrechte Stücke: zwei Punkte mit gleichem x, y.
//
//  Verfahren: Jedes Netz wird alle paar Zentimeter abgetastet und ist ein Baum mit dem Ziel (Strang, Quelle, Kanal)
//  als Wurzel. Für jede Stelle hat jede mögliche Höhe einen Preis: außerhalb der erlaubten Lage, Zusammenstoß mit
//  anderen Leitungen, Weg bis zum Anschluss, jeder Höhensprung. Von den Enden zur Wurzel gerechnet ergibt das die
//  günstigste Lösung (dynamische Programmierung). Abwasser rechnet in Höhen „ohne Gefälle“: Das Gefälle ist damit
//  immer eingehalten, Sprünge gibt es nur in Fließrichtung nach unten.
//
//  Alle Zahlen sind Erfahrungs- und Internetwerte und nicht mit der Norm abgeglichen.
// =====================================================================
import { bauElemente, gebaut } from "./abwasser-boegen.js";
import { fremderKreis, kreisAn } from "./heizkette.js";
import { MEDIEN, PFEILE, TOLERANZ, abstand, anschluesse, dnBei, geschoss as geschossVon, geschosseSortiert, imUmriss, leitungLaenge, lot, neueId, passt, punktZ, rund } from "./modell.js";
import { daemmungEng, daemmungVon } from "./daemmung.js";
import { istKeller } from "./einbau.js";
import { KATALOG } from "./katalog.js";
import { rohrAussen } from "./rohre.js";
import { anschlussListe, spur } from "./routing.js";
import { stationBei } from "./szene.js";

// Maße des Gebäudes für die Höhen, gelten für alle Gewerke (einstellungen.routing.bau)
export const BAUREGELN = [
  { id: "aufbau", name: "Fußbodenaufbau", min: 0, max: 60, standard: 0.16, hilfe: "Von der Rohdecke bis Oberkante fertiger Fußboden." },
  { id: "estrich", name: "davon Estrich und Belag", min: 0, max: 30, standard: 0.05, hilfe: "Bleibt frei von Leitungen, sie liegen darunter in der Dämmung." },
  { id: "decke", name: "Dicke der Rohdecke", min: 5, max: 80, standard: 0.2, hilfe: "Auch für die Bodenplatte. Waagerecht laufen Leitungen nie in der Decke." },
  { id: "abhang", name: "Platz unter der Decke", min: 5, max: 150, standard: 0.3, hilfe: "So tief dürfen Leitungen unter der Rohdecke hängen, zum Beispiel über einer abgehängten Decke." },
  { id: "vorwandtiefe", name: "Tiefe der Vorwand", min: 5, max: 60, standard: 0.25, hilfe: "So weit vor der Wand dürfen Leitungen über dem Fußboden laufen." },
  { id: "vorwand", name: "Vorwand hinter Waschtisch, Dusche, WC", min: 12, max: 40, standard: 0.13, hilfe: "Wird gesetzt, wo die Wand zu dünn für einen Schlitz ist. Der Gegenstand rückt um diese Tiefe vor." },
  { id: "luft", name: "Mindestabstand an Kreuzungen", min: 0, max: 20, standard: 0.01, hilfe: "Freier Raum zwischen zwei Leitungen, mit Dämmung gemessen." },
  { id: "kanal", name: "Kanalanschluss unter dem Fußboden", min: 0, max: 500, standard: 0.8, hilfe: "Gilt, solange am Kanalanschluss selbst keine Höhe eingetragen ist." },
  { id: "ecke", name: "Durchbruch: Abstand zu Ecken und Öffnungen", min: 0, max: 100, standard: 0.1, hilfe: "Näher an Wandecken, Türen und Fenstern wird ein Wanddurchbruch gemeldet." },
];
export function bauAus(gespeichert) {
  const s = (gespeichert && gespeichert.bau) || {};
  return Object.fromEntries(BAUREGELN.map((r) => [r.id, Number.isFinite(s[r.id]) ? Math.min(r.max / 100, Math.max(r.min / 100, s[r.id])) : r.standard]));
}

// Außendurchmesser in m, übliche Rohre
const AUSSEN = { abwasser: { 40: 40, 50: 50, 56: 56, 70: 75, 90: 90, 100: 110, 125: 125, 150: 160, 200: 200 }, druck: { 10: 12, 12: 15, 15: 18, 20: 22, 25: 28, 32: 35, 40: 42, 50: 54, 65: 76, 80: 89 } };
export const radius = (medium, dn, daemmung = 0) => (AUSSEN[MEDIEN[medium].gewerk === "abwasser" ? "abwasser" : "druck"][dn] || dn || 15) / 2000 + daemmung;

// Lagen eines Geschosses: Bereich für die Unter- und Oberkante der Leitung über dem Fußboden
export const LAGEN = { auto: "von selbst wählen", boden: "im Fußboden", vorwand: "in der Vorwand", decke: "unter der Decke", darunter: "unter dem Geschoss" };
export function lagenVon(p, gid, bau) {
  const g = geschossVon(p, gid), sort = geschosseSortiert(p), unten = sort[0].id === gid, roh = -bau.aufbau, unterkante = roh - bau.decke;
  const raumOben = g.hoehe - bau.aufbau - bau.decke;
  const keller = istKeller(p, gid), drunter = sort[sort.findIndex((x) => x.id === gid) - 1], kalt = !keller && (unten || istKeller(p, drunter.id));
  return { keller, kalt, unten, roh, unterkante, raumOben, boden: [roh, -bau.estrich], vorwand: [0.01, 1.2], decke: [raumOben - bau.abhang, raumOben], darunter: unten ? [-6, unterkante] : [unterkante - bau.abhang, unterkante] };
}

// Lage für die Dicke der Dämmung (daemmung.js), z = Höhe über dem Fußboden, L aus lagenVon
export const daemmLage = (L, z, bau) => (L.keller ? "keller" : z < L.unterkante ? "decke" : z < 0 ? (L.kalt ? "bodenkalt" : "boden") : z > L.raumOben - bau.abhang - 0.05 ? "decke" : "wand");
// Kreuzen sich zwei Leitungen? u, v = Richtungen im Raum mit Länge 1; ab 30° gilt es als Kreuzung und nicht als nebeneinander
export const kreuzend = (u, v) => Math.abs(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) < 0.866;
// Richtung eines Körpers und sein Halbmesser: an Kreuzungen mit dünnerer Dämmung
export const richtung = (k) => { const v = [k.b[0] - k.a[0], k.b[1] - k.a[1], k.b[2] - k.a[2]], l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

// Rund um Wärmeerzeuger und Speicher laufen die Rohre offen über dem Fußboden, dort geht es im Fußboden zu eng zu
const NAH_AM_GERAET = 0.6;
export function amWaermegeraet(p, gid, spiel = 0) {
  const l = p.elemente.filter((e) => e.typ === "gegenstand" && e.geschoss === gid && ((KATALOG[e.art] || {}).quelle || e.art === "pufferspeicher")).flatMap((e) => anschluesse(e, p.massstab).filter((a) => MEDIEN[a.medium]).map((a) => a.p));
  return (q) => l.some((x) => abstand(x, q) <= NAH_AM_GERAET + spiel + 1e-6);
}

// Senkrechter Bereich eines Strangs in seinem Geschoss (über dem Fußboden). von/bis: nur wenn er nicht von Boden bis Decke geht, zum Beispiel aus einer IFC-Datei
const zahlOder = (z, sonst) => (Number.isFinite(z) ? z : sonst);
export function strangBereich(p, e) {
  const pf = PFEILE[e.pfeil], g = geschossVon(p, e.geschoss);
  return [zahlOder(e.von, 0), zahlOder(e.bis, pf.oben ? g.hoehe : 0.3), !!pf.unten];
}

// Alles, dem eine Leitung ausweichen muss, als Strecken in Höhen über ±0: { a, b, r (mit Dämmung), eng (r an Kreuzungen), el, medium, geschoss, senkrecht }
export function koerper(p, regeln, bau = bauAus((p.einstellungen || {}).routing)) {
  const aus = [], lagen = new Map(), L = (gid) => { if (!lagen.has(gid)) lagen.set(gid, lagenVon(p, gid, bau)); return lagen.get(gid); };
  for (const e of bauElemente(p)) {
    const g = geschossVon(p, e.geschoss);
    if (e.typ === "strang") {
      const [v, o] = strangBereich(p, e), u = gebaut(p).strang.get(e.id) ?? v, dn = e.dnFest ? e.dn : e.dnBerechnet || e.dn, r = rohrAussen(p, e) / 2, d = daemmungVon(regeln, e.medium, dn, "schacht");
      aus.push({ a: [e.p[0], e.p[1], g.z + u], b: [e.p[0], e.p[1], g.z + o], r: r + d, eng: r + daemmungEng(d), dn, el: e.id, medium: e.medium, geschoss: e.geschoss, senkrecht: true, strang: e.strang || e.id, kreis: kreisAn(p, e) });
    } else if (e.typ === "leitung") {
      let s = 0;
      for (let i = 1; i < e.punkte.length; i++) {
        const u = e.punkte[i - 1], v = e.punkte[i], a = [u[0], u[1], g.z + punktZ(e, u)], b = [v[0], v[1], g.z + punktZ(e, v)], l = Math.hypot(abstand(a, b), b[2] - a[2]);
        if (l > 1e-6) { const dn = dnBei(e, s + l / 2), r = rohrAussen(p, e, s + l / 2) / 2, d = daemmungVon(regeln, e.medium, dn, daemmLage(L(e.geschoss), (a[2] + b[2]) / 2 - g.z, bau)); aus.push({ a, b, r: r + d, eng: r + daemmungEng(d), dn, el: e.id, medium: e.medium, geschoss: e.geschoss, senkrecht: abstand(a, b) < 1e-4, kreis: kreisAn(p, e) }); }
        s += l;
      }
    }
  }
  return aus;
}

// Senkrechte Stücke weglassen: zurück zum reinen Grundriss
export function flach(punkte) {
  const r = [];
  for (const q of punkte) {
    if (r.length && abstand(r[r.length - 1], q) < 1e-4) continue;
    if (r.length > 1) { const a = r[r.length - 2], b = r[r.length - 1], l = lot(a, q, b); if (l.d < 1e-4 && l.t > 0 && l.t < 1) r.pop(); }
    r.push([q[0], q[1]]);
  }
  return r;
}

const SCHRITT = 0.03, STUFE = 0.01;
const P = { ausserhalb: 40, stoss: 150, vorwand: 0.5, sprung: 0.3, absturz: 1.5, stich: 0.02, unmoeglich: 60 };

// Höhen für die Leitungen `ids` eines Mediums auf einem Geschoss.
// opt: { geschoss, medium, ids, lage: "auto"|"boden"|"vorwand"|"decke"|"darunter", regeln, bau, vorn? }
// Ändert p nicht. Liefert die neuen Leitungen (gleiche Ids, wo nötig geteilt).
export function hoehenVergeben(p, opt) {
  const { geschoss: gid, medium, regeln, bau } = opt, set = new Set(opt.ids), R = regeln[MEDIEN[medium].gewerk], g = geschossVon(p, gid);
  const rohre = p.elemente.filter((e) => set.has(e.id) && e.typ === "leitung" && e.punkte.length > 1);
  if (!rohre.length) return [];
  // Zwei Heizkreise (vor und hinter dem Pufferspeicher) nacheinander: Der zweite weicht dem ersten aus
  const kreise = [...new Set(rohre.map((e) => kreisAn(p, e)))].sort(), eigener = kreise[0];
  if (kreise.length > 1) {
    let q = { ...p, elemente: p.elemente.filter((e) => !set.has(e.id)) }; const aus = [];
    for (const k of kreise) { const l = rohre.filter((e) => kreisAn(p, e) === k), neu = hoehenVergeben({ ...q, elemente: [...q.elemente, ...l] }, { ...opt, ids: l.map((e) => e.id) }); aus.push(...neu); q = { ...q, elemente: [...q.elemente, ...neu] }; }
    return aus;
  }
  const freispiegel = MEDIEN[medium].gewerk === "abwasser" && medium !== "lu", gef = freispiegel ? R.gefaelle / 100 : 0;
  const L = lagenVon(p, gid, bau);
  // Halbmesser eines Rohrs mit Dämmung: u = unterhalb vom Fußboden, o = darüber, jeweils voll und an Kreuzungen
  const lageU = L.keller ? "keller" : opt.lage === "darunter" ? "decke" : L.kalt ? "bodenkalt" : "boden", lageO = L.keller ? "keller" : opt.lage === "decke" ? "decke" : "wand";
  const dick = (dn) => { const r = radius(medium, dn), u = daemmungVon(regeln, medium, dn, lageU), o = daemmungVon(regeln, medium, dn, lageO); return { u: r + u, o: r + o, ue: r + daemmungEng(u), oe: r + daemmungEng(o) }; };

  // 1) Knoten: Leitungsenden und Anschlüsse
  const l0 = anschlussListe(p, gid, medium), [ziele, enden] = [l0.ziele, l0.enden].map((l) => l.filter((x) => !fremderKreis(x.kreis, eigener))), knoten = [];
  const finde = (q) => knoten.find((k) => k.fest && abstand(k.p, q) <= TOLERANZ);
  const fest = (q) => { let k = finde(q); if (!k) knoten.push(k = { p: [q[0], q[1]], fest: true, an: [], nb: [], r: 0 }); return k; };
  const wege = rohre.map((e) => ({ e, pts: flach(e.punkte) })).filter((w) => w.pts.length > 1);
  for (const w of wege) { fest(w.pts[0]); fest(w.pts[w.pts.length - 1]); }
  const auf = (q) => wege.some((w) => w.pts.some((_, i) => i && lot(w.pts[i - 1], w.pts[i], q).d <= TOLERANZ));
  const anschluss = (x, ziel) => {
    if (!auf(x.p)) return;
    const k = fest(x.p); let z0 = x.a.p ? x.a.p[2] || 0 : 0, z1 = z0;
    if (x.el.typ === "strang") { const [u, o, weiter] = strangBereich(p, x.el); z0 = weiter ? -99 : u; z1 = PFEILE[x.el.pfeil].oben ? o : 0; }
    k.an.push({ z0, z1, ziel, strang: x.el.typ === "strang", dn: x.dn }); if (ziel) k.wurzel = true;
  };
  for (const x of ziele) anschluss(x, true);
  for (const x of enden) anschluss(x, false);
  // Von Hand gezeichnete Leitungen desselben Mediums behalten ihre Höhe, angeschlossen wird auf dieser Höhe
  for (const e of p.elemente) if (e.typ === "leitung" && e.geschoss === gid && !set.has(e.id) && passt(e.medium, medium) && !fremderKreis(kreisAn(p, e), eigener)) {
    for (const k of knoten) for (let i = 1; i < e.punkte.length; i++) {
      const l = lot(e.punkte[i - 1], e.punkte[i], k.p); if (l.d > TOLERANZ) continue;
      const a = punktZ(e, e.punkte[i - 1]), z = a + (punktZ(e, e.punkte[i]) - a) * l.t; k.an.push({ z0: z, z1: z, ziel: !k.wurzel, hand: true }); break;
    }
  }
  // Die Zirkulation mündet mit ihrem freien Ende in die Warmwasserleitung, also auf deren Höhe
  const muendung = [];
  if (medium === "twz") for (const k of knoten) for (const e of k.an.length ? [] : p.elemente) if (e.typ === "leitung" && e.geschoss === gid && e.medium === "tww" && !k.an.length) for (let i = 1; i < e.punkte.length; i++) {
    const l = lot(e.punkte[i - 1], e.punkte[i], k.p); if (l.d > 0.02 || abstand(e.punkte[i - 1], e.punkte[i]) < 1e-4) continue;
    const a = punktZ(e, e.punkte[i - 1]), z = a + (punktZ(e, e.punkte[i]) - a) * l.t; k.an.push({ z0: z, z1: z, ziel: false }); muendung.push(k.p); break;
  }

  // 2) Abtasten
  for (const w of wege) {
    const st = []; let s = 0;
    w.kette = [];
    w.pts.forEach((q, i) => {
      if (i) {
        const a = w.pts[i - 1], l = abstand(a, q);
        for (const k of knoten) if (k.fest) { const t = lot(a, q, k.p); if (t.d <= TOLERANZ && !st.some((x) => x.k === k)) st.push({ s: s + t.t * l, k, p: t.p }); }
        s += l;
      }
      st.push({ s, p: q });
    });
    st.sort((a, b) => a.s - b.s || (a.k ? -1 : 1));
    const ecken = [];
    for (const x of st) { const v = ecken[ecken.length - 1]; if (v && x.s - v.s < 1e-4) { v.k = v.k || x.k; continue; } ecken.push(x); }
    ecken.forEach((x, i) => {
      if (i) { const v = ecken[i - 1], n = Math.floor((x.s - v.s) / SCHRITT); for (let j = 1; j < n; j++) { const t = j / n, q = [v.p[0] + (x.p[0] - v.p[0]) * t, v.p[1] + (x.p[1] - v.p[1]) * t]; const k = { p: q, an: [], nb: [], r: 0 }; knoten.push(k); w.kette.push({ k, p: q }); } }
      if (!x.k) knoten.push(x.k = { p: x.p, an: [], nb: [], r: 0 });
      w.kette.push({ k: x.k, p: x.p, ecke: true });
    });
    for (let i = 1; i < w.kette.length; i++) {
      const a = w.kette[i - 1], b = w.kette[i], l = abstand(a.p, b.p), m = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2], dn = dnBei(w.e, stationBei(w.e, m)), ri = [(b.p[0] - a.p[0]) / (l || 1), (b.p[1] - a.p[1]) / (l || 1), 0];
      a.k.nb.push({ k: b.k, l }); b.k.nb.push({ k: a.k, l }); for (const k of [a.k, b.k]) { if (!(dn <= k.dn)) { k.dn = dn; k.r = dick(dn); } (k.ri || (k.ri = [])).push(ri); }
    }
  }
  // 3) Baum vom Ziel aus (kürzeste Wege)
  const reihe = [], gesehen = new Set();
  const lauf = (start) => {
    start.d = 0; start.eltern = null; const offen = [start], da = new Set([start]);
    while (offen.length) {
      let m = 0; for (let i = 1; i < offen.length; i++) if (offen[i].d < offen[m].d) m = i;
      const k = offen[m]; offen[m] = offen[offen.length - 1]; offen.pop(); gesehen.add(k); reihe.push(k);
      for (const { k: n, l } of k.nb) { if (gesehen.has(n)) continue; const d = k.d + l; if (!da.has(n)) { da.add(n); offen.push(n); } else if (d >= n.d) continue; n.d = d; n.eltern = k; n.l = l; }
    }
  };
  for (const k of knoten) if (k.wurzel && k.nb.length && !gesehen.has(k)) { k.start = true; lauf(k); }
  for (const hand of [true, false]) for (const k of knoten) if (k.nb.length && !gesehen.has(k) && (!hand || k.an.some((a) => a.hand))) { k.start = true; lauf(k); }

  // 4) Hindernisse und erlaubte Lagen
  const hindernisse = koerper(p, regeln, bau).filter((h) => !set.has(h.el) && !(passt(h.medium, medium) && (h.geschoss === gid || h.strang) && !fremderKreis(h.kreis, eigener))).map((h) => ({ ...h, ri: richtung(h), a: [h.a[0], h.a[1], h.a[2] - g.z], b: [h.b[0], h.b[1], h.b[2] - g.z] }));
  const waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid), oeff = p.elemente.filter((e) => e.typ === "oeffnung" && e.geschoss === gid);
  const oeffnungen = oeff.map((o) => { const w = waende.find((x) => x.id === o.wand); if (!w) return null; const l = abstand(w.a, w.b) || 1; return { w, u: [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], s0: o.abstand - o.breite / 2, s1: o.abstand + o.breite / 2, z0: o.art === "tuer" ? 0 : o.bruestung || 0, z1: (o.art === "tuer" ? 0 : o.bruestung || 0) + o.hoehe }; }).filter(Boolean);
  const schaechte = p.elemente.filter((e) => e.typ === "bereich" && e.art === "schacht" && e.geschoss === gid);
  const lage = opt.lage || "auto", zonen = lage === "auto" ? [{ z: L.boden, preis: 0 }, { z: L.vorwand, preis: P.vorwand, wand: true }] : [{ z: L[lage], preis: 0, wand: lage === "vorwand" }];
  const amGeraet = amWaermegeraet(p, gid); // an Verteilern und Anschlüssen reicht wie an Kreuzungen die halbe Dämmung
  const sperrenBei = (k, voll, eng) => {
    const l = [];
    const nah = amGeraet(k.p), amWarm = muendung.some((q) => abstand(q, k.p) < 0.12);
    for (const h of hindernisse) {
      if (amWarm && h.medium === "tww") continue;
      const Dv = Math.max(voll + h.r, eng + h.eng) + bau.luft; // weit weg: gar nicht erst genau rechnen
      if (Math.abs(h.a[0] - k.p[0]) - Math.abs(h.a[0] - h.b[0]) > Dv || Math.abs(h.a[1] - k.p[1]) - Math.abs(h.a[1] - h.b[1]) > Dv) continue;
      const quer = nah || k.ri.every((r) => kreuzend(r, h.ri)), D = (quer ? eng + h.eng : voll + h.r) + bau.luft, d0 = Math.abs(h.a[0] - k.p[0]) - Math.abs(h.a[0] - h.b[0]) - D, d1 = Math.abs(h.a[1] - k.p[1]) - Math.abs(h.a[1] - h.b[1]) - D;
      if (d0 > 0 || d1 > 0) continue;
      if (h.senkrecht) { if (abstand(h.a, k.p) < D - 1e-4) l.push([Math.min(h.a[2], h.b[2]) - D, Math.max(h.a[2], h.b[2]) + D]); continue; }
      const q = lot(h.a, h.b, k.p); if (q.d >= D - 1e-4) continue;
      const z = h.a[2] + (h.b[2] - h.a[2]) * q.t, w = Math.sqrt(D * D - q.d * q.d); l.push([z - w, z + w]);
    }
    return l;
  };
  // 5) Höhenstufen. Freispiegel: Höhe = Stufe + Gefälle · Weg bis zum Ziel
  const dMax = Math.max(...reihe.map((k) => k.d)), rMax = Math.max(...reihe.map((k) => Math.max(k.r.u, k.r.o)));
  const wurzelZ = reihe.filter((k) => k.start).flatMap((k) => k.an.filter((a) => a.ziel && a.z0 === a.z1).map((a) => a.z0));
  const oben = Math.max(...zonen.map((z) => z.z[1])), tief = Math.min(...zonen.map((z) => z.z[0]));
  const start = freispiegel && lage === "darunter" && L.unten ? Math.min(L.unterkante - 0.5, ...wurzelZ) - gef * dMax - 0.2 : tief - gef * dMax;
  const anker = wurzelZ.length ? wurzelZ[0] : tief + rMax, n0 = Math.floor((start - anker) / STUFE), N = Math.ceil((oben - anker) / STUFE) - n0 + 1;
  const hoehe = (k, i) => anker + (n0 + i) * STUFE + gef * k.d;
  const sprung = freispiegel ? P.absturz : P.sprung;
  const nurWand = zonen.some((z) => z.wand), wandNah = (q) => (freispiegel ? false : amGeraet(q)) || waende.some((w) => lot(w.a, w.b, q).d - w.dicke / 2 <= bau.vorwandtiefe + 1e-6) || schaechte.some((s) => imUmriss(s.umriss, q));
  const zaehle = (l, a, b) => { let n = 0; const u = Math.min(a, b), o = Math.max(a, b); for (const x of l) if (x[0] < o && x[1] > u) n++; return n; };
  for (let j = reihe.length - 1; j >= 0; j--) {
    const k = reihe[j], D = (k.D = new Float64Array(N)), belegt = (k.belegt = new Uint8Array(N)), sperrenO = sperrenBei(k, k.r.o, k.r.oe), sperrenU = k.r.u === k.r.o ? sperrenO : sperrenBei(k, k.r.u, k.r.ue), w = Math.max(0.005, k.l || SCHRITT), nah = nurWand && wandNah(k.p) && (!k.eltern || wandNah(k.eltern.p)) /* gilt für die ganze Strecke bis zum Nachbarn */, imSchacht = schaechte.some((s) => imUmriss(s.umriss, k.p));
    const zu = nah ? oeffnungen.filter((o) => { const dx = k.p[0] - o.w.a[0], dy = k.p[1] - o.w.a[1], t = dx * o.u[0] + dy * o.u[1]; return t > o.s0 - k.r.o && t < o.s1 + k.r.o && Math.abs(dy * o.u[0] - dx * o.u[1]) < o.w.dicke / 2 + bau.vorwandtiefe; }) : [];
    for (let i = 0; i < N; i++) {
      const z = hoehe(k, i), r = z < 0 ? k.r.u : k.r.o, sperren = z < 0 ? sperrenU : sperrenO; let c = Infinity;
      if (imSchacht && z - r > L.roh - 5e-4 && z + r < L.raumOben) c = 0; // im Schacht gibt es weder Estrich noch abgehängte Decke
      else for (const y of zonen) {
        let v = Math.max(0, y.z[0] - (z - r), z + r - y.z[1]);
        if (v < 5e-4) v = 0;
        const knapp = v && v < 0.0045 && !y.wand; // wenige Millimeter duldet auch die Prüfung, besser als ein Umweg über dem Fußboden
        if (y.wand && (!nah || zu.some((o) => z + r > o.z0 && z - r < o.z1))) v = Math.max(v, 1);
        c = Math.min(c, y.preis * w + (knapp ? 2 * w : v ? (P.ausserhalb + 100 * v) * w : 0));
      }
      for (const s of sperren) if (z > s[0] && z < s[1]) { belegt[i] = 1; c += P.stoss * w; break; }
      c += 0.03 * w * (lage === "decke" || lage === "darunter" ? (L.unten && lage === "darunter" ? z - start : Math.abs(oben - z - r)) : Math.abs(z - r - tief)); // dicht an die Decke bzw. unten auf die Rohdecke
      for (const a of k.an) {
        const t = Math.min(a.z1, Math.max(a.z0, z)), d = z - t;
        if (freispiegel && (k.start && a.ziel ? d < -0.002 : d > 0.002)) c += P.unmoeglich + 300 * Math.abs(d);
        else if (freispiegel && !a.strang && !a.ziel && !a.hand && -d > 0.95) c += 8 * (-d - 0.95); // tiefer als 1 m unter dem Anschluss wäre eine Belüftung nötig
        if (Math.abs(d) > 0.002 && !(freispiegel && (k.start && a.ziel ? d < -0.002 : d > 0.002))) c += P.stich * Math.abs(d) + (k.start && a.ziel ? sprung : 0) + 3 * zaehle(sperren, z, t);
      }
      D[i] = c;
    }
  }
  // 6) Von den Enden zum Ziel, dann zurück
  for (let j = reihe.length - 1; j >= 0; j--) {
    const c = reihe[j], k = c.eltern; if (!k) continue;
    const W = (c.W = new Int32Array(N)), D = c.D, frei = (i) => !k.belegt[i];
    const M = new Float64Array(N); for (let i = 0; i < N; i++) { M[i] = D[i]; W[i] = i; }
    const nimm = (i, v, w) => { if (v < M[i] - 1e-9) { M[i] = v; W[i] = w; } };
    if (freispiegel) {
      let b = N - 1, bf = -1;
      for (let i = N - 1; i >= 0; i--) { if (D[i] < D[b]) b = i; if (!frei(i)) bf = -1; else { if (bf < 0 || D[i] < D[bf]) bf = i; nimm(i, D[bf] + sprung, bf); } nimm(i, D[b] + sprung + 15, b); }
    } else {
      let b = 0; for (let i = 1; i < N; i++) if (D[i] < D[b]) b = i;
      for (let i = 0; i < N; ) {
        if (!frei(i)) { nimm(i, D[b] + sprung + 15, b); i++; continue; }
        let e = i, m = i; while (e < N && frei(e)) { if (D[e] < D[m]) m = e; e++; }
        for (; i < e; i++) { nimm(i, D[m] + sprung, m); nimm(i, D[b] + sprung + 15, b); }
      }
    }
    for (let i = 0; i < N; i++) k.D[i] += M[i];
  }
  for (const k of reihe) {
    if (!k.eltern) { let m = 0; for (let i = 1; i < N; i++) if (k.D[i] < k.D[m] - 1e-9) m = i; k.i = m; } else k.i = k.W[k.eltern.i];
    k.z = hoehe(k, k.i);
    k.D = k.W = k.belegt = null;
  }

  // 7) Leitungen mit Höhen schreiben. Am Anschluss unterwegs wird geteilt, damit das senkrechte Stück an einem Ende sitzt.
  const versorgt = new Set(), aus = [];
  const stich = (k) => { for (const a of k.an) { const t = Math.min(a.z1, Math.max(a.z0, k.z)); if (Math.abs(t - k.z) > 0.002) return t; } return null; };
  const endet = (k) => wege.some((w) => w.kette[0].k === k || w.kette[w.kette.length - 1].k === k);
  for (const w of wege) {
    const teile = [[]]; let akt = teile[0];
    const rein = (q, z) => akt.push([rund(q[0]), rund(q[1]), rund(z)]);
    w.kette.forEach((x, i) => {
      const { k, p: q } = x, vor = i ? w.kette[i - 1].k : null, nach = i + 1 < w.kette.length ? w.kette[i + 1].k : null;
      // Höhe der Strecke zwischen zwei Nachbarn: die Stufe des vom Ziel weiter entfernten
      const zAn = (m) => (m.eltern === k ? hoehe(k, m.i) : k.z), zv = vor && zAn(vor), zn = nach && zAn(nach), folge = [];
      if (vor) folge.push(zv); else if (Math.abs(k.z - zn) > 1e-6) folge.push(k.z);
      if (vor && nach && Math.abs(zv - k.z) > 1e-6 && Math.abs(zn - k.z) > 1e-6) folge.push(k.z);
      if (nach) folge.push(zn); else if (Math.abs(k.z - zv) > 1e-6) folge.push(k.z);
      const t = k.an.length && !versorgt.has(k) ? stich(k) : null;
      if (t != null && (!vor || !nach || !endet(k))) {
        versorgt.add(k);
        const dnAn = Math.max(0, ...k.an.map((a) => (a.strang || a.ziel || a.hand ? Infinity : a.dn || Infinity)));
        if (vor && nach && freispiegel && dnAn < dnBei(w.e, stationBei(w.e, q))) { // die Sammelleitung läuft weiter, hinauf geht nur ein Rohr in der Weite des Anschlusses
          folge.forEach((z) => rein(q, z)); aus.push(schreiben({ ...w.e, dn: dnAn, abschnitte: undefined }, [[rund(q[0]), rund(q[1]), rund(k.z)], [rund(q[0]), rund(q[1]), rund(t)]], 1)); return;
        }
        if (!vor) folge.unshift(t);
        else if (!nach) folge.push(t);
        else { rein(q, zv); if (Math.abs(zv - k.z) > 1e-6) rein(q, k.z); rein(q, t); teile.push(akt = []); if (Math.abs(zn - k.z) > 1e-6) rein(q, k.z); rein(q, zn); return; }
      }
      if (x.ecke || folge.some((z) => Math.abs(z - folge[0]) > 1e-6) || !vor || !nach) folge.forEach((z) => rein(q, z));
    });
    teile.forEach((pts, i) => aus.push(schreiben(w.e, saeubern(pts), i)));
  }
  return aus.filter((e) => e.punkte.length > 1);
}
// Doppelte Punkte und Punkte mitten auf geraden Strecken (auch senkrechten) weglassen
export function saeubern(pts) {
  const r = [];
  for (const q of pts) {
    const b = r[r.length - 1];
    if (b && abstand(b, q) < 1e-4 && Math.abs(b[2] - q[2]) < 1.5e-3) continue;
    if (r.length > 1) {
      const a = r[r.length - 2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [q[0] - b[0], q[1] - b[1], q[2] - b[2]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      const x = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / (lu * lv), punkt = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv);
      if (x < 2e-3 && punkt > 0) r.pop();
    }
    r.push(q);
  }
  return r;
}
// Neue Punkte eintragen; berechnete Abschnitte wandern an die gleiche Stelle im Grundriss mit
function schreiben(e, punkte, teil) {
  const n = { ...e, punkte, auto: { ...(e.auto || {}), dreid: true } };
  if (teil) n.id = neueId();
  let lang = 0, z = punkte[0][2]; for (let i = 1; i < punkte.length; i++) { const l = abstand(punkte[i - 1], punkte[i]); if (l > lang) { lang = l; z = punkte[i][2]; } }
  n.z = rund(z);
  n.auto.spur = spur(punkte);
  if (e.abschnitte && e.abschnitte.length) {
    const ges = leitungLaenge(n), mitte = (a) => { const s = (a.von + a.bis) / 2; let l = 0; for (let i = 1; i < e.punkte.length; i++) { const u = e.punkte[i - 1], v = e.punkte[i], d = Math.hypot(abstand(u, v), punktZ(e, v) - punktZ(e, u)); if (s <= l + d + 1e-9) { const t = d ? (s - l) / d : 0; return [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]; } l += d; } return e.punkte[e.punkte.length - 1]; };
    const ort = (s) => mitte({ von: s, bis: s }), hier = (q) => punkte.some((x, i) => i && lot(punkte[i - 1], x, q).d < 0.002);
    const l = e.abschnitte.filter((a) => hier(mitte(a))).map((a) => ({ ...a, von: rund(stationBei(n, ort(a.von))), bis: rund(stationBei(n, ort(a.bis))) }));
    if (l.length) { l[0].von = 0; l[l.length - 1].bis = rund(ges); n.abschnitte = l; } else delete n.abschnitte;
  }
  return n;
}
