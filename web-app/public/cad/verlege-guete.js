// =====================================================================
//  TGA-CAD – Wie gut sind Leitungen verlegt? (Rechenkern, ohne Oberfläche)
//
//  Zusammenstöße und Höhen prüft pruefen-3d.js. Hier geht es darum, was zwar passt, ein Monteur aber nicht so bauen würde:
//  Treppen (rechts, runter, rechts, runter), Kreuzungen, Vor- und Rücklauf auf verschiedenen Wegen, Zirkulation weit weg vom
//  Warmwasser, Kaltwasser dicht neben warmen Leitungen. Gezählt wird im Grundriss.
//  Beim Vergleichen von Lösungen (ganzes-haus.js), für die KI-Prüfung (ki-pruefung.js) und in den Tests.
// =====================================================================
import { REIHENFOLGE } from "./routing.js";
import { MEDIEN, abstand } from "./modell.js";

export const DRUCK = REIHENFOLGE.filter((m) => MEDIEN[m].gewerk !== "abwasser");
export const ABWASSER = ["sw", "mw"];
const NEBEN = 0.2, SCHRITT = 0.05; // bis 20 cm (dicke Dämmung) von Mitte zu Mitte gilt als „nebeneinander“
const key = (q) => q[0].toFixed(3) + "," + q[1].toFixed(3), kreuz = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// Leitungen eines Mediums als Züge zwischen Abzweigen und Enden, im Grundriss, ohne Punkte auf gerader Strecke
export function zuege(p, gid, medium) {
  const strecken = [], punkte = new Map(), nb = new Map();
  for (const e of p.elemente) if (e.typ === "leitung" && e.geschoss === gid && e.medium === medium) for (let i = 1; i < e.punkte.length; i++) {
    const a = e.punkte[i - 1], b = e.punkte[i]; if (abstand(a, b) < 1e-3) continue; // senkrechtes Stück
    strecken.push([a, b]); punkte.set(key(a), a); punkte.set(key(b), b);
  }
  const an = (a, b) => { const k = key(a); if (!nb.has(k)) nb.set(k, { p: a, n: new Set() }); nb.get(k).n.add(key(b)); };
  for (const [a, b] of strecken) {
    const l = abstand(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const auf = [...punkte.values()].map((q) => ({ q, t: (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1], d: Math.abs((q[0] - a[0]) * u[1] - (q[1] - a[1]) * u[0]) })).filter((x) => x.d < 2e-3 && x.t > -1e-3 && x.t < l + 1e-3).sort((x, y) => x.t - y.t);
    for (let i = 1; i < auf.length; i++) if (key(auf[i - 1].q) !== key(auf[i].q)) { an(auf[i - 1].q, auf[i].q); an(auf[i].q, auf[i - 1].q); }
  }
  const ende = (k) => nb.get(k).n.size !== 2, aus = [];
  for (const [k, x] of nb) if (ende(k)) for (const n of x.n) {
    const l = [k, n]; while (!ende(l[l.length - 1]) && l.length < 5000) l.push([...nb.get(l[l.length - 1]).n].find((y) => y !== l[l.length - 2]));
    if (l[0] <= l[l.length - 1]) aus.push(gerade(l.map((i) => nb.get(i).p)));
  }
  return aus;
}
function gerade(l) {
  const r = [];
  for (const q of l) { while (r.length > 1 && Math.abs(kreuz(r[r.length - 2], r[r.length - 1], q)) < 3e-3 * abstand(r[r.length - 1], q)) r.pop(); r.push(q); }
  return r;
}
function schnitt(a, b, c, d) {
  const e = 1e-6, v = (x) => (Math.abs(x) < e ? 0 : Math.sign(x)), A = kreuz(a, b, c), B = kreuz(a, b, d);
  return v(A) * v(B) < 0 && v(kreuz(c, d, a)) * v(kreuz(c, d, b)) < 0 ? [c[0] + ((d[0] - c[0]) * A) / (A - B), c[1] + ((d[1] - c[1]) * A) / (A - B)] : null;
}
const schnitte = (A, B) => { let n = 0; for (const a of A) for (let j = 1; j < a.length; j++) for (const b of B) for (let k = 1; k < b.length; k++) if (schnitt(a[j - 1], a[j], b[k - 1], b[k])) n++; return n; };
// Länge der Züge in m und wie viel davon parallel neben den anderen liegt, mit min bis max m Abstand
function neben(zuegeA, zuegeB, min, max) {
  const B = zuegeB.flatMap((z) => z.slice(1).map((q, i) => { const a = z[i], l = abstand(a, q); return { a, l, u: [(q[0] - a[0]) / l, (q[1] - a[1]) / l] }; })); let laenge = 0, davon = 0;
  for (const z of zuegeA) for (let i = 1; i < z.length; i++) {
    const a = z[i - 1], l = abstand(a, z[i]), n = Math.max(1, Math.round(l / SCHRITT)), u = [(z[i][0] - a[0]) / l, (z[i][1] - a[1]) / l], b = B.filter((x) => Math.abs(u[0] * x.u[0] + u[1] * x.u[1]) > 0.99);
    for (let k = 0; k < n; k++) {
      const s = ((k + 0.5) * l) / n, q = [a[0] + u[0] * s, a[1] + u[1] * s]; laenge += l / n;
      if (b.some((x) => { const dx = q[0] - x.a[0], dy = q[1] - x.a[1], t = dx * x.u[0] + dy * x.u[1], d = Math.abs(dx * x.u[1] - dy * x.u[0]); return t > -0.02 && t < x.l + 0.02 && d >= min && d <= max; })) davon += l / n;
    }
  }
  return { laenge, davon };
}

// { laenge, boegen, treppen:[{ medium, p }], kreuzungen:[{ medien, p }], abwasser (Kreuzungen mit Abwasser), doppelt, doppelte (deren Medien), paar, zirkulation: { laenge, davon }, kaltEng (m) }
// treppen = mindestens drei Bögen hintereinander abwechselnd nach links und rechts; doppelt = zwei Züge kreuzen sich mehr als einmal
export function verlegeGuete(p, gid, medien = DRUCK) {
  const Z = Object.fromEntries(DRUCK.map((m) => [m, zuege(p, gid, m)])), r = { laenge: 0, boegen: 0, treppen: [], kreuzungen: [], abwasser: 0, doppelt: 0, doppelte: [] };
  for (const m of medien) for (const z of Z[m] || []) {
    r.boegen += z.length - 2; for (let i = 1; i < z.length; i++) r.laenge += abstand(z[i - 1], z[i]);
    for (let i = 1, folge = 1; i < z.length - 1; i++) {
      folge = i > 1 && Math.sign(kreuz(z[i - 1], z[i], z[i + 1])) === -Math.sign(kreuz(z[i - 2], z[i - 1], z[i])) ? folge + 1 : 1;
      if (folge === 3) r.treppen.push({ medium: m, p: z[i - 1] });
    }
  }
  DRUCK.forEach((m, i) => { for (const n of DRUCK.slice(i + 1)) if (medien.includes(m) || medien.includes(n)) for (const a of Z[m]) for (const b of Z[n]) {
    let zahl = 0; for (let j = 1; j < a.length; j++) for (let k = 1; k < b.length; k++) { const q = schnitt(a[j - 1], a[j], b[k - 1], b[k]); if (q) { zahl++; r.kreuzungen.push({ medien: [m, n], p: q }); } }
    if (zahl > 1) { r.doppelt += zahl - 1; r.doppelte.push(m, n); }
  } });
  for (const m of medien) for (const n of ABWASSER) r.abwasser += schnitte(Z[m] || [], zuege(p, gid, n));
  r.paar = neben(Z.hrl || [], Z.hvl || [], 0.03, NEBEN); r.zirkulation = neben(Z.twz || [], Z.tww || [], 0.03, NEBEN);
  r.kaltEng = neben(Z.twk || [], ["tww", "twz", "hvl", "hrl"].flatMap((m) => Z[m] || []), 0, 0.145).davon;
  return r;
}
// Eine Zahl zum Vergleichen in Metern Umweg, kleiner ist besser. Länge und Bögen zählen die Aufrufer selbst.
export function umstand(p, gid, medien, g = verlegeGuete(p, gid, medien)) {
  const abseits = (x) => x.laenge - x.davon;
  return (g.kreuzungen.length + g.abwasser) * 0.8 + g.doppelt * 2 + g.treppen.length * 4 + (medien.includes("hrl") ? abseits(g.paar) * 0.6 : 0) + (medien.includes("twz") ? abseits(g.zirkulation) * 0.8 : 0) + (medien.includes("twk") ? g.kaltEng * 0.4 + Math.max(0, g.kaltEng - 1) * 0.8 : 0);
}
// Dasselbe samt Länge und Bögen: der ganze Aufwand, zum Vergleichen zweier Wege im selben Geschoss
export function aufwand(p, gid, medien = DRUCK) { const g = verlegeGuete(p, gid, medien); return g.laenge + g.boegen * 0.9 + umstand(p, gid, medien, g); }
