// =====================================================================
//  TGA-CAD – Baustellen-Prüfung: Lässt sich das so bauen? (Rechenkern, ohne Oberfläche)
//  Prüft fertige Leitungen gegen die Praxisregeln aus praxisregeln.js, egal ob sie automatisch, von der KI oder von Hand entstanden sind.
//  Geht mit und ohne echte Höhen (2D und 3D).
//    praxisPruefen(projekt, { geschosse?, nur?: Set von Leitungs-Ids })
//      → [{ art: "praxis", regel: Id aus PRAXISREGELN, stufe: "hinweis", geschoss, text, els, p, stellen: [[x, y]…] }]
//  Neue Regel: Eintrag in praxisregeln.js, hier eine Funktion in PRUEFUNGEN, dazu ein Test in cad-praxisregeln.test.mjs.
//  Je Regel, Geschoss und Medium entsteht höchstens eine Meldung, die alle Stellen nennt.
// =====================================================================
import { FUSS_GERADE, gebaut } from "./abwasser-boegen.js";
import { MEDIEN, PFEILE, abstand, anschluesse, dnBei, geschoss as geschossVon, geschosseSortiert, imUmriss, lot, netz, passt, punktZ, raumBei, rund, strangVerlauf } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { einstellung } from "./durchbrueche.js";
import { EINBAU, istKeller, schlitzTiefeFuer, wandHinter } from "./einbau.js";
import { daemmungVon } from "./daemmung.js";
import { bauAus, daemmLage, lagenVon, radius } from "./hoehen.js";
import { WERTE, restwand, vorwandZonen } from "./praxisregeln.js";
import { anschlussListe, laengeOhneLuft, nameVon, regelnAus } from "./routing.js";

const cm = (x) => String(rund(x * 100, 0)), komma = (x) => String(rund(x, 1)).replace(".", ","), liste = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " und " + l[l.length - 1] : l[0]);
const RUHIG = /schlaf|kind|wohn|arbeit|büro|gäste|gast(?!wc|-wc)|esszimmer/i;
const WARM = new Set(["tww", "twz", "hvl", "hrl"]);
const grad = (u, v) => (Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) * 180) / Math.PI;
const richt = (a, b) => { const l = abstand(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

// Alles, was die Prüfungen über ein Geschoss wissen müssen
function lageplan(p, gid, regeln, bau) {
  const L = lagenVon(p, gid, bau), hier = p.elemente.filter((e) => e.geschoss === gid), g = geschossVon(p, gid), sort = geschosseSortiert(p), unter = sort[sort.findIndex((x) => x.id === gid) - 1];
  const waende = hier.filter((e) => e.typ === "wand" && abstand(e.a, e.b) > 0.01).map((e) => ({ e, l: abstand(e.a, e.b), u: richt(e.a, e.b), oeff: hier.filter((o) => o.typ === "oeffnung" && o.wand === e.id) }));
  const strecken = [];
  for (const e of hier) if (e.typ === "leitung" && e.punkte.length > 1) {
    let s = 0;
    for (let i = 1; i < e.punkte.length; i++) {
      const a = e.punkte[i - 1], b = e.punkte[i], za = punktZ(e, a), zb = punktZ(e, b), l = abstand(a, b), ganz = Math.hypot(l, zb - za), dn = dnBei(e, s + ganz / 2); s += ganz;
      if (l < 0.002) continue;
      const z = (za + zb) / 2, r = radius(e.medium, dn, daemmungVon(regeln, e.medium, dn, daemmLage(L, z, bau))), imBoden = z < 0 && z > L.unterkante;
      strecken.push({ e, i, a, b, za, zb, z, l, dn, r, u: richt(a, b), lage: imBoden ? "boden" : z < 0 ? "darunter" : z > L.raumOben - bau.abhang - 0.05 ? "decke" : "wand" });
    }
  }
  return { p, gid, g, unter, L, hier, waende, strecken, regeln, bau, keller: istKeller(p, gid), schaechte: hier.filter((e) => e.typ === "bereich" && e.art === "schacht").map((e) => e.umriss), straenge: hier.filter((e) => e.typ === "strang"), zonen: vorwandZonen(p, gid),
    technik: hier.filter((e) => e.typ === "gegenstand" && ((KATALOG[e.art] || {}).quelle || e.art === "fbh_verteiler")),
    anschluss: hier.filter((e) => e.typ === "gegenstand" || e.typ === "strang").flatMap((e) => anschluesse(e, p.massstab).map((a) => ({ e, a, p: a.p }))) };
}
const amSchacht = (P, q, d = WERTE.nahAmStrang) => P.schaechte.some((s) => imUmriss(s, q)) || P.straenge.some((s) => abstand(s.p, q) < d) || P.technik.some((s) => abstand(s.p, q) < d + 0.5);
const wandBei = (P, q, zu = 0) => P.waende.find((w) => { const dx = q[0] - w.e.a[0], dy = q[1] - w.e.a[1], t = dx * w.u[0] + dy * w.u[1]; return t > -zu && t < w.l + zu && Math.abs(dy * w.u[0] - dx * w.u[1]) < w.e.dicke / 2 + zu; });
// Punkte alle 10 cm auf einer Strecke, mit dem Weg, für den sie stehen
const proben = (s) => { const n = Math.max(1, Math.round(s.l / 0.1)); return Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / n; return { q: [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t], z: s.za + (s.zb - s.za) * t, w: s.l / n }; }); };
// Sammelt Verstöße gegen eine Regel, getrennt nach Medium, und lässt zu kurze Stücke weg
class Fund {
  constructor() { this.m = new Map(); }
  rein(k, els, q, weg = Infinity, mehr = {}) { const s = k + "|" + els[0]; if (!this.m.has(s)) this.m.set(s, { k, els: new Set(), stellen: [], weg: 0, mehr }); const x = this.m.get(s); els.forEach((i) => x.els.add(i)); x.weg += weg; if (!x.stellen.some((y) => abstand(y, q) < 0.5)) x.stellen.push(q); if ((mehr.mass || 0) > (x.mehr.mass || 0)) x.mehr = mehr; }
  gruppen(min = 0) { const g = new Map(); for (const x of this.m.values()) { if (x.weg < min) continue; if (!g.has(x.k)) g.set(x.k, { medium: x.k, els: new Set(), stellen: [], mehr: x.mehr }); const y = g.get(x.k); x.els.forEach((i) => y.els.add(i)); y.stellen.push(...x.stellen); if ((x.mehr.mass || 0) > (y.mehr.mass || 0)) y.mehr = x.mehr; } return [...g.values()].map((x) => ({ ...x, els: [...x.els] })); }
}

// Fließwege des Abwassers: je Gegenstand die Kette der Teilstücke bis zum Fallstrang oder Kanal
function wegeAbwasser(P, medium) {
  const { p, gid } = P, n = (P.netz = P.netz || netz(p, { medien: ["sw", "mw", "rw"] })), { ziele, enden } = anschlussListe(p, gid, medium), finde = (x) => n.knoten.find((k) => k.an.some((a) => a.el === x.el.id && a.anschluss === x.a.id));
  const ende = [...ziele, ...enden.filter((x) => x.el.typ === "strang")].map(finde).filter(Boolean), nb = new Map(), weit = new Map(ende.map((k) => [k.id, 0])), eltern = new Map(), offen = ende.map((k) => k.id), nach = new Map(n.knoten.map((k) => [k.id, k])), el = new Map(P.hier.map((e) => [e.id, e]));
  for (const k of n.kanten) if (!k.strang && el.has(k.el)) for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) nb.set(a, [...(nb.get(a) || []), [b, k]]);
  while (offen.length) { offen.sort((a, b) => weit.get(b) - weit.get(a)); const k = offen.pop(); for (const [b, t] of nb.get(k) || []) if (!weit.has(b) || weit.get(k) + t.laenge < weit.get(b) - 1e-9) { weit.set(b, weit.get(k) + t.laenge); eltern.set(b, [k, t]); offen.push(b); } }
  // Punkte eines Teilstücks in Fließrichtung
  const punkte = (t, von) => { const e = el.get(t.el), r = []; let s = 0; const bei = (x) => { let l = 0; for (let i = 1; i < e.punkte.length; i++) { const a = e.punkte[i - 1], b = e.punkte[i], za = punktZ(e, a), zb = punktZ(e, b), d = Math.hypot(abstand(a, b), zb - za); if (x <= l + d + 1e-6) { const f = d ? Math.max(0, x - l) / d : 0; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, za + (zb - za) * f]; } l += d; } const z = e.punkte[e.punkte.length - 1]; return [z[0], z[1], punktZ(e, z)]; };
    r.push(bei(t.s0)); for (let i = 0; i < e.punkte.length; i++) { if (i) s += Math.hypot(abstand(e.punkte[i - 1], e.punkte[i]), punktZ(e, e.punkte[i]) - punktZ(e, e.punkte[i - 1])); if (s > t.s0 + 1e-4 && s < t.s1 - 1e-4) r.push([e.punkte[i][0], e.punkte[i][1], punktZ(e, e.punkte[i])]); } r.push(bei(t.s1));
    return t.von === von ? r : r.reverse(); };
  const wege = [];
  for (const x of enden) if (x.el.typ === "gegenstand" && !x.schacht) { const k = finde(x); if (!k || !eltern.has(k.id)) continue; const teile = []; let y = k.id; while (eltern.has(y)) { const [z, t] = eltern.get(y); teile.push({ t, von: y, nach: z, punkte: punkte(t, y) }); y = z; } wege.push({ x, teile, laenge: weit.get(k.id) }); }
  return { wege, eltern, nach, punkte, el };
}
// Stellen, an denen die Bögen mit 45° nicht hinpassen (abwasser-boegen.js)
const nichtGebaut = (P, medium) => gebaut(P.p).eng.filter((x) => x.geschoss === P.gid && x.medium === medium);
const flachRicht = (pts, vorn) => { const l = vorn ? pts : [...pts].reverse(); for (let i = 1; i < l.length; i++) if (abstand(l[0], l[i]) > 0.004) return vorn ? richt(l[0], l[i]) : richt(l[i], l[0]); return null; };
const senkrechtAm = (pts, vorn) => { const [a, b] = vorn ? [pts[0], pts[1]] : [pts[pts.length - 1], pts[pts.length - 2]]; return b && abstand(a, b) < 0.004 && Math.abs(a[2] - b[2]) > 0.02; };

export const PRUEFUNGEN = {
  "boden-trasse"(P, melde) {
    const S = P.strecken.filter((s) => s.lage === "boden"), f = new Fund(), vorgebaut = (q) => P.zonen.some((z) => imUmriss(z, q)); // unter einer Vorwand liegt kein Estrich, der tragen muss
    for (const s of S) for (const { q, w } of proben(s)) {
      if (amSchacht(P, q, 1) || wandBei(P, q) || vorgebaut(q)) continue;
      const nb = [{ d: 0, r: s.r, id: s.e.id }];
      for (const t of S) { if (t === s || Math.abs(t.u[0] * s.u[0] + t.u[1] * s.u[1]) < 0.985) continue; const x = lot(t.a, t.b, q); if (x.t <= 0 || x.t >= 1 || x.d > 1.2) continue; const v = [x.p[0] - q[0], x.p[1] - q[1]], m = [(q[0] + x.p[0]) / 2, (q[1] + x.p[1]) / 2]; if (wandBei(P, m) || vorgebaut(x.p)) continue; nb.push({ d: -v[0] * s.u[1] + v[1] * s.u[0], r: t.r, id: t.e.id }); }
      nb.sort((a, b) => a.d - b.d); let i = nb.findIndex((x) => x.id === s.e.id && !x.d), lo = i, hi = i;
      while (lo > 0 && nb[lo].d - nb[lo].r - nb[lo - 1].d - nb[lo - 1].r < WERTE.trasseAbstand - 0.01) lo--;
      while (hi < nb.length - 1 && nb[hi + 1].d - nb[hi + 1].r - nb[hi].d - nb[hi].r < WERTE.trasseAbstand - 0.01) hi++;
      const breit = nb[hi].d + nb[hi].r - nb[lo].d + nb[lo].r; if (breit > WERTE.trasseBreite + 0.01) f.rein("", [s.e.id, ...nb.slice(lo, hi + 1).map((x) => x.id)], q, w, { mass: breit });
    }
    for (const x of f.gruppen(0.5)) melde("", x.els, x.stellen, `Im Fußboden liegen Leitungen auf ${cm(x.mehr.mass)} cm Breite nebeneinander. Mehr als ${cm(WERTE.trasseBreite)} cm am Stück sollten es nicht sein, sonst trägt der Estrich dort schlecht. Enger zusammenlegen oder mit ${cm(WERTE.trasseAbstand)} cm Abstand auf zwei Streifen verteilen.`);
  },
  "boden-wand"(P, melde) {
    const f = new Fund();
    for (const s of P.strecken) if (s.lage === "boden") for (const { q, w } of proben(s)) {
      if (amSchacht(P, q) || P.zonen.some((z) => imUmriss(z, q)) || P.anschluss.some((x) => abstand(x.p, q) < WERTE.nahAmAnschluss)) continue;
      for (const m of P.waende) { const dx = q[0] - m.e.a[0], dy = q[1] - m.e.a[1], t = dx * m.u[0] + dy * m.u[1], d = Math.abs(dy * m.u[0] - dx * m.u[1]) - m.e.dicke / 2; if (t < 0 || t > m.l || d < 0 || d - s.r >= P.regeln[MEDIEN[s.e.medium].gewerk].bodenabstand - 0.015 || Math.abs(m.u[0] * s.u[0] + m.u[1] * s.u[1]) < 0.9) continue; f.rein(s.e.medium, [s.e.id], q, w); break; }
    }
    for (const x of f.gruppen(0.5)) melde(x.medium, x.els, x.stellen, `${MEDIEN[x.medium].name} liegt im Fußboden dicht an der Wand. Dort soll der Estrich voll aufliegen: ${cm(P.regeln[MEDIEN[x.medium].gewerk].bodenabstand)} cm Abstand halten oder eine Vorwand davor bauen.`);
  },
  "tuer-laibung"(P, melde) {
    const f = new Fund();
    for (const s of P.strecken) if (s.lage === "boden") for (const w of P.waende) for (const o of w.oeff) if (o.art === "tuer") {
      const d1 = (s.a[0] - w.e.a[0]) * -w.u[1] + (s.a[1] - w.e.a[1]) * w.u[0], d2 = (s.b[0] - w.e.a[0]) * -w.u[1] + (s.b[1] - w.e.a[1]) * w.u[0]; if (d1 * d2 >= 0) continue;
      const t = d1 / (d1 - d2), q = [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t], x = (q[0] - w.e.a[0]) * w.u[0] + (q[1] - w.e.a[1]) * w.u[1], rand = o.breite / 2 - Math.abs(x - o.abstand);
      if (rand > 0 && rand - s.r < WERTE.tuerLaibung - 0.01) f.rein(s.e.medium, [s.e.id], q);
    }
    for (const x of f.gruppen()) melde(x.medium, x.els, x.stellen, `${MEDIEN[x.medium].name} liegt in der Tür zu nah am Rand. ${cm(WERTE.tuerLaibung)} cm bis zur Laibung freihalten, dort werden Zargen und Schienen verschraubt.`);
  },
  "vorwand-noetig"(P, melde) {
    const f = new Fund(); if (P.keller) return;
    for (const s of P.strecken) if (s.lage === "wand" && s.e.punkte.some((x) => x.length > 2)) for (const { q, w } of proben(s)) { // ohne echte Höhen ist nicht bekannt, ob sie über dem Fußboden läuft
      if (amSchacht(P, q) || P.zonen.some((z) => imUmriss(z, q)) || wandBei(P, q) || P.anschluss.some((x) => abstand(x.p, q) < WERTE.nahAmAnschluss)) continue;
      f.rein(s.e.medium, [s.e.id], q, w);
    }
    for (const x of f.gruppen(0.3)) melde(x.medium, x.els, x.stellen, `${MEDIEN[x.medium].name} läuft über dem Fußboden an der Wand entlang, dort ist aber keine Vorwand vorgesehen. Vorwand verlängern oder die Leitung in den Fußboden legen.`);
  },
  "wand-gerade"(P, melde) {
    const f = new Fund();
    for (const s of P.strecken) if (s.lage !== "darunter" || !P.unter) for (const w of P.waende) {
      const d1 = (s.a[0] - w.e.a[0]) * -w.u[1] + (s.a[1] - w.e.a[1]) * w.u[0], d2 = (s.b[0] - w.e.a[0]) * -w.u[1] + (s.b[1] - w.e.a[1]) * w.u[0], h = w.e.dicke / 2 - 0.005; if (P.L.unten && s.z < P.L.unterkante) continue;
      const lo = Math.min(d1, d2), hi = Math.max(d1, d2); if (hi <= -h || lo >= h || hi - lo < 0.01) continue; // berührt die Wand nicht
      const k = (d1 - Math.max(-h, Math.min(h, d1))) / (d1 - d2 || 1), t = Math.abs(d1) < h ? 0.02 : k + 0.001, q = [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t], x = (q[0] - w.e.a[0]) * w.u[0] + (q[1] - w.e.a[1]) * w.u[1];
      if (x < 0 || x > w.l || P.anschluss.some((y) => abstand(y.p, q) < 0.3) || w.oeff.some((o) => o.art === "tuer" && s.z < 0 && Math.abs(x - o.abstand) < o.breite / 2)) continue;
      const schief = grad(s.u, [-w.u[1], w.u[0]]), g = Math.min(schief, 180 - schief); if (g > 10 && g < 80) f.rein(s.e.medium, [s.e.id], q);
    }
    for (const x of f.gruppen()) melde(x.medium, x.els, x.stellen, `${MEDIEN[x.medium].name} geht schräg durch eine Wand. Kernbohrungen werden gerade gebohrt: erst durch die Wand, dann abbiegen.`);
  },
  "aussenwand-frost"(P, melde) {
    const f = new Fund();
    for (const s of P.strecken) if (MEDIEN[s.e.medium].gewerk !== "abwasser" && s.lage !== "darunter") for (const { q, w } of proben(s)) { const m = wandBei(P, q, -0.005); if (m && m.e.art === "aussen" && Math.abs(m.u[0] * s.u[0] + m.u[1] * s.u[1]) > 0.9) f.rein(s.e.medium, [s.e.id], q, w); }
    for (const x of f.gruppen(0.3)) melde(x.medium, x.els, x.stellen, `${MEDIEN[x.medium].name} läuft in der Außenwand entlang. Dort kann das Wasser einfrieren, und es fehlt Dämmung. Leitung nach innen oder in eine Vorwand legen.`);
    const im = P.hier.filter((e) => e.typ === "gegenstand" && e.einbau === "wand" && (wandHinter(P.p, e) || {}).art === "aussen" && anschluesse(e, P.p.massstab).some((a) => a.inWand && MEDIEN[a.medium].gewerk !== "abwasser"));
    if (im.length) melde("", im.map((e) => e.id), im.map((e) => e.p), `${liste([...new Set(im.map((e) => nameVon(P.p, e)))])}: Wasserrohre liegen im Schlitz einer Außenwand. Dort kann das Wasser einfrieren. Besser: Eigenschaft „Einbau“ auf „automatisch“ oder „${EINBAU.vorwand}“.`);
  },
  "schlitz-rest"(P, melde) {
    const l = P.hier.filter((e) => e.typ === "gegenstand" && e.einbau === "wand").map((e) => ({ e, w: wandHinter(P.p, e), t: schlitzTiefeFuer(P.p, e) })).filter((x) => x.w && x.w.dicke - x.t < Math.max(einstellung(P.p).rest, restwand(x.w.dicke)) - 0.001);
    if (l.length) { const x = l.reduce((a, b) => (b.w.dicke - b.t < a.w.dicke - a.t ? b : a)); melde("", l.map((y) => y.e.id), l.map((y) => y.e.p), `${liste([...new Set(l.map((y) => nameVon(P.p, y.e)))])}: Hinter dem ${cm(x.t)} cm tiefen Schlitz bleiben von ${cm(x.w.dicke)} cm Wand nur ${cm(Math.max(0, x.w.dicke - x.t))} cm stehen, üblich sind mindestens ${komma(restwand(x.w.dicke) * 100)} cm. Vorwand nehmen oder den Statiker fragen.`); }
  },
  "gleiche-parallel"(P, melde) {
    const f = new Fund(), S = P.strecken.filter((s) => !(s.e.auto || {}).reihe); // bei einer Reihe gehören Hin- und Rückweg dazu
    for (const s of S) for (const { q, w, z } of proben(s)) {
      if (amSchacht(P, q, 0.4)) continue;
      for (const t of S) { if (t.e.medium !== s.e.medium || t === s || t.e.id < s.e.id || (t.e.id === s.e.id && t.i < s.i) || t.lage !== s.lage) continue; if (Math.abs(t.u[0] * s.u[0] + t.u[1] * s.u[1]) < 0.985) continue; const x = lot(t.a, t.b, q); if (x.t <= 0 || x.t >= 1 || x.d > WERTE.parallel || x.d < 0.012 || Math.abs(t.za + (t.zb - t.za) * x.t - z) > 0.4) continue; f.rein(s.e.medium, [s.e.id, t.e.id], q, w); break; }
    }
    const R = P.regeln;
    for (const x of f.gruppen(WERTE.parallelLaenge)) if (R[MEDIEN[x.medium].gewerk].verlegeart === "baum") melde(x.medium, x.els, x.stellen, `${MEDIEN[x.medium].name}: Mehrere Leitungen laufen dicht nebeneinander her. Eine gemeinsame Leitung mit Abzweigen spart Rohr und Platz.`);
  },
  "kalt-ueber-warm"(P, melde) {
    const f = new Fund();
    for (const s of P.strecken) if (s.e.medium === "twk") for (const { q, w, z } of proben(s)) for (const t of P.strecken) {
      if (!WARM.has(t.e.medium) || Math.abs(t.u[0] * s.u[0] + t.u[1] * s.u[1]) < 0.985) continue; const x = lot(t.a, t.b, q); if (x.t <= 0 || x.t >= 1 || x.d > s.r + t.r) continue; const zt = t.za + (t.zb - t.za) * x.t; if (z > zt + 0.01 && z < zt + 0.4) { f.rein("twk", [s.e.id, t.e.id], q, w); break; }
    }
    for (const x of f.gruppen(0.5)) melde(x.medium, x.els, x.stellen, "Kaltwasser liegt direkt über einer warmen Leitung und wird von ihr erwärmt. Die kalte Leitung gehört nach unten oder daneben.");
  },
  "schacht-kalt"(P, melde) {
    for (const k of P.straenge.filter((e) => e.medium === "twk")) {
      const nah = P.straenge.filter((e) => WARM.has(e.medium) && abstand(e.p, k.p) < 0.25), zw = nah.find((a) => nah.some((b) => b !== a && grad(richt(k.p, a.p), richt(k.p, b.p)) > 135));
      if (zw) melde("twk", [k.id, ...nah.map((e) => e.id)], [k.p], "Der Kaltwasserstrang steht im Schacht zwischen warmen Leitungen. Er gehört an den Rand neben das Abwasser, die warmen auf die andere Seite.");
    }
  },
  "abwasser-bogen"(P, melde) {
    for (const medium of ["sw", "mw", "rw"]) {
      const f = new Fund();
      if (!P.strecken.some((s) => s.e.medium === medium)) continue;
      for (const x of nichtGebaut(P, medium)) if (x.grund !== "abzweig") f.rein(x.grund, x.els, x.p);
      for (const w of wegeAbwasser(P, medium).wege) {
        let boegen = 0, letzte = null;
        for (const t of w.teile) for (let i = 0; i < t.punkte.length - 1; i++) {
          const [a, b] = [t.punkte[i], t.punkte[i + 1]]; if (abstand(a, b) < 0.004) { if (Math.abs(a[2] - b[2]) > 0.03) letzte = null; continue; }
          const u = richt(a, b); if (letzte && grad(letzte, u) >= 60) boegen++; letzte = u;
        }
        if (boegen > WERTE.boegenMax) f.rein("viele", [w.x.el.id, ...w.teile.map((t) => t.t.el)], w.x.p);
      }
      const TEXT = { platz: "Hier ist kein Platz für zwei Bögen mit 45°, es bleibt eine Ecke mit 90°. Bis zum nächsten Bogen oder Abzweig mehr Abstand lassen oder die Leitung anders führen.", fuss: "Am Fuß des Fallstrangs ist kein Platz für zwei Bögen mit 45° und 25 cm Rohr dazwischen. Die liegende Leitung tiefer legen oder länger gerade führen.", kehre: "Die Leitung kehrt fast in die Gegenrichtung um. Das geht mit Bögen von 45° nicht, die Leitung anders führen.", viele: `Auf dem Weg zum Fallstrang geht es öfter als ${WERTE.boegenMax} Mal scharf um die Ecke. Das staut sich und verstopft leichter.` };
      for (const x of f.gruppen()) melde(medium, x.els, x.stellen, `${MEDIEN[medium].name}: ${TEXT[x.medium]}`);
    }
  },
  "abwasser-abzweig"(P, melde) {
    for (const medium of ["sw", "mw", "rw"]) {
      if (!P.strecken.some((s) => s.e.medium === medium)) continue;
      const f = new Fund(), W = wegeAbwasser(P, medium), an = new Map(), sieht = new Set();
      for (const x of nichtGebaut(P, medium)) if (x.grund === "abzweig") f.rein("eng", x.els, x.p);
      for (const w of W.wege) for (const t of w.teile) if (!sieht.has(t.t.id)) { sieht.add(t.t.id); an.set(t.nach, [...(an.get(t.nach) || []), t]); }
      for (const [k, zu] of an) {
        const weiter = W.eltern.get(k); if (!weiter || zu.length < 2) continue;
        const ab = W.punkte(weiter[1], k), aus = !senkrechtAm(ab, true) && flachRicht(ab, true); if (!aus) continue;
        const q = W.nach.get(k).p; if (P.straenge.some((s) => abstand(s.p, q) < 0.02)) continue;
        const seiten = zu.filter((t) => !senkrechtAm(t.punkte, false)).map((t) => ({ t, u: flachRicht(t.punkte, false) })).filter((x) => x.u && grad(x.u, aus) > 20);
        if (seiten.some((x) => seiten.some((y) => x !== y && Math.sign(x.u[0] * aus[1] - x.u[1] * aus[0]) !== Math.sign(y.u[0] * aus[1] - y.u[1] * aus[0])))) f.rein("doppelt", seiten.map((x) => x.t.t.el), q);
      }
      for (const x of f.gruppen()) melde(medium, x.els, x.stellen, x.medium === "eng" ? `${MEDIEN[medium].name}: Hier ist kein Platz für einen Abzweig mit 45° in Fließrichtung, die Leitung trifft mit 90° auf. Mehr Abstand zum nächsten Bogen oder Abzweig lassen.` : `${MEDIEN[medium].name}: Zwei Leitungen münden an derselben Stelle von beiden Seiten ein. Doppelabzweige sind in liegenden Leitungen nicht üblich, die Abzweige hintereinander setzen.`);
    }
  },
  "abwasser-anschluss"(P, melde) {
    const R = P.regeln.abwasser;
    for (const medium of ["sw", "mw"]) {
      if (!P.strecken.some((s) => s.e.medium === medium)) continue;
      const lang = [], tief = [];
      for (const w of wegeAbwasser(P, medium).wege) {
        // Ab der Sammelleitung unter Decke oder Bodenplatte zählt der Anschluss nicht mehr dazu
        let l = 0, zEnde = null, quer = false; const z0 = w.x.p.length > 2 ? w.x.p[2] : (w.x.a.p || [])[2] || 0;
        for (const t of w.teile) { let unten = false; for (let i = 0; i < t.punkte.length; i++) { if (i && abstand(t.punkte[i - 1], t.punkte[i]) > 0.01 && t.punkte[i][2] < P.L.unterkante) { unten = true; break; } if (i) { const d = abstand(t.punkte[i - 1], t.punkte[i]); l += d; if (d > 0.01) quer = true; } zEnde = t.punkte[i][2]; } if (unten) break; }
        const hoehen = P.hier.some((e) => e.typ === "leitung" && e.medium === medium && e.punkte.some((q) => q.length > 2));
        if (l > laengeOhneLuft(R, w.x.dn || w.teile[0].t.dn) + 0.05) lang.push({ w, l }); else if (hoehen && quer && zEnde != null && z0 - zEnde > WERTE.anschlussHoehe + 0.02) tief.push({ w, l: z0 - zEnde });
      }
      const text = (l, f) => liste(l.sort((a, b) => b.l - a.l).map((x) => `${nameVon(P.p, x.w.x.el)} ${f(x.l)}`)), els = (l) => l.flatMap((x) => [x.w.x.el.id, ...x.w.teile.map((t) => t.t.el)]);
      if (lang.length) melde(medium, els(lang), lang.map((x) => x.w.x.p), `Weiter Weg zum Fallstrang: ${text(lang, (l) => komma(l) + " m")}. Ohne Belüftung sind bis ${komma(R.laengeMax)} m üblich, ab DN 80 bis ${WERTE.anschlussGross} m. Belüftung vorsehen, einen Fallstrang näher setzen oder die Leitung prüfen lassen.`);
      if (tief.length) melde(medium, els(tief), tief.map((x) => x.w.x.p), `Großer Höhenunterschied im Anschluss: ${text(tief, (l) => komma(l) + " m")}. Ohne Belüftung ist höchstens ${komma(WERTE.anschlussHoehe)} m üblich, sonst kann der Geruchverschluss leer gesaugt werden.`);
    }
  },
  "abwasser-enger"(P, melde) {
    for (const medium of ["sw", "mw", "rw"]) {
      if (!P.strecken.some((s) => s.e.medium === medium)) continue; const f = new Fund();
      for (const w of wegeAbwasser(P, medium).wege) for (let i = 1; i < w.teile.length; i++) if (w.teile[i].t.dn < w.teile[i - 1].t.dn) f.rein(medium, [w.teile[i].t.el, w.teile[i - 1].t.el], w.teile[i].punkte[0]);
      for (const x of f.gruppen()) melde(medium, x.els, x.stellen, `${MEDIEN[medium].name}: Die Leitung wird in Fließrichtung enger. Rohre dürfen nur gleich bleiben oder weiter werden, sonst verstopfen sie.`);
    }
  },
  "abwasser-ruhe"(P, melde) {
    const f = new Fund(), raeume = P.hier.filter((e) => e.typ === "raum" && RUHIG.test(`${e.name || ""} ${e.nutzung || ""}`)), unten = P.unter ? P.p.elemente.filter((e) => e.typ === "raum" && e.geschoss === P.unter.id && RUHIG.test(`${e.name || ""} ${e.nutzung || ""}`)) : [], namen = new Set();
    for (const s of P.strecken) if (MEDIEN[s.e.medium].gewerk === "abwasser" && s.e.medium !== "lu") for (const { q, w } of proben(s)) { if (s.lage === "darunter" && !P.unter) continue; const r = (s.lage === "darunter" ? unten : raeume).find((x) => imUmriss(x.umriss, q)); if (r) { namen.add(r.name || "Raum"); f.rein(s.e.medium, [s.e.id], q, w); } }
    for (const x of f.gruppen(0.3)) melde(x.medium, x.els, x.stellen, `${MEDIEN[x.medium].name} läuft durch ${liste([...namen])}. Das hört man dort. Weg ändern oder schallgedämmtes Rohr mit Verkleidung einplanen.`);
    const neben = P.straenge.filter((e) => MEDIEN[e.medium].gewerk === "abwasser" && e.pfeil !== "durch_lueftung" && raeume.some((r) => imUmriss(r.umriss, e.p)));
    if (neben.length) melde("sw", neben.map((e) => e.id), neben.map((e) => e.p), `Ein Fallstrang steht in ${liste([...new Set(neben.map((e) => (raumBei(P.p, P.gid, e.p) || {}).name || "einem ruhigen Raum"))])}. Besser an die Wand zu Bad, WC oder Küche setzen, sonst hört man das Wasser.`);
  },
  "abwasser-reinigung"(P, melde) {
    const unten = P.strecken.filter((s) => ["sw", "mw", "rw"].includes(s.e.medium) && s.lage === "darunter"); if (!unten.length) return;
    const rev = P.hier.filter((e) => e.typ === "gegenstand" && (e.art === "revision" || e.art === "schacht")), m = unten.reduce((s, x) => s + x.l, 0), noetig = Math.max(1, Math.ceil(m / WERTE.reinigung)); if (rev.length >= noetig) return;
    const kanal = P.hier.find((e) => /^kanal/.test(e.art || "")), q = kanal ? kanal.p : unten[0].a;
    melde(unten[0].e.medium, [...new Set(unten.map((s) => s.e.id))], [q], `${komma(m)} m liegende Leitung unter ${P.unter ? "der Decke" : "der Bodenplatte"}, aber ${rev.length ? `nur ${rev.length} Reinigungsöffnung${rev.length > 1 ? "en" : ""}` : "keine Reinigungsöffnung"}. Üblich ist mindestens alle ${WERTE.reinigung} m eine, dazu am Fuß der Fallleitung und vor dem Austritt aus dem Haus. Setze sie an eine zugängliche Stelle.`);
  },
  "fallstrang-fuss"(P, melde) {
    for (const e of P.straenge) if (["sw", "mw"].includes(e.medium) && PFEILE[e.pfeil].oben && !PFEILE[e.pfeil].unten !== !PFEILE[e.pfeil].oben) {
      const l = strangVerlauf(P.p, e.strang || e.id).filter((x) => x.pfeil !== "durch_lueftung"); if (!e.strang || l[0] !== e || l.length < 2) continue; const h = geschossVon(P.p, l[l.length - 1].geschoss).z - P.g.z;
      if (h <= WERTE.fallhoehe) continue; const fuss = gebaut(P.p).fuss.get(e.id);
      if (!fuss || fuss.gerade < FUSS_GERADE - 0.01) { melde(e.medium, [e.id], [e.p], `Der Fallstrang fällt ${komma(h)} m. Ab ${WERTE.fallhoehe} m unten zwei Bögen mit 45° und ein gerades Stück von 25 cm dazwischen einbauen, und in der Nähe des Fußes nichts anschließen.`); continue; }
      const nah = wegeAbwasser(P, e.medium).nach, zu = [...nah.values()].filter((k) => k.geschoss === P.gid && k.grad > 2 && !k.an.length && abstand(k.p, fuss.p) < WERTE.fussFrei);
      if (zu.length) melde(e.medium, [e.id], zu.map((k) => k.p), `Der Fallstrang fällt ${komma(h)} m. Im ersten Meter hinter seinem Fuß soll nichts angeschlossen werden, dort staut sich das Wasser.`);
    }
  },
};

export function praxisPruefen(p, opt = {}) {
  const regeln = regelnAus((p.einstellungen || {}).routing), bau = bauAus((p.einstellungen || {}).routing), aus = [], nur = opt.nur && new Set(opt.nur);
  let n = null; // das Abwassernetz gilt für alle Geschosse
  for (const gid of opt.geschosse || geschosseSortiert(p).map((g) => g.id)) {
    const P = lageplan(p, gid, regeln, bau); P.netz = n;
    if (!P.strecken.length && !P.straenge.length) continue;
    for (const [regel, pruefe] of Object.entries(PRUEFUNGEN)) if (!opt.regeln || opt.regeln.includes(regel)) pruefe(P, (medium, els, stellen, text) => {
      const e = [...new Set(els)]; if (nur && !e.some((i) => nur.has(i))) return;
      const q = stellen.map((s) => [rund(s[0]), rund(s[1])]); aus.push({ art: "praxis", regel, stufe: "hinweis", geschoss: gid, ...(medium ? { medium } : {}), text: text + (q.length > 1 && !/^(Weiter Weg|Großer Höhen)/.test(text) ? ` (${q.length} Stellen)` : ""), els: e, p: q[0], stellen: q });
    });
    n = P.netz;
  }
  return aus;
}
// Wie viele Stellen verstoßen gegen die Praxisregeln? Zum Vergleichen zweier Lösungen.
export const praxisZahl = (l) => l.reduce((s, m) => s + m.stellen.length, 0);
