// =====================================================================
//  TGA-CAD – „Leitungen an den Rand“: vorhandene Leitungen in einem Raum an die Wand schieben (reines JS, ohne Oberfläche)
//  Verschoben werden nur gerade Strecken, die längs einer Wand laufen. Stiche zu Gegenständen bleiben und werden länger oder kürzer.
//  Mehrere Leitungen liegen danach nebeneinander, in der Reihenfolge, in der sie vorher lagen.
//  Jede Verschiebung wird geprüft: nichts darf abreißen, kein Heizkörper im Weg, kein unsinniger Umweg. Sonst bleibt die Strecke, wie sie ist.
// =====================================================================
import { MEDIEN, abstand, durchGeraete, imUmriss, leitungLaenge, lot, netz, rund } from "./modell.js";
import { streckeSchieben } from "./bearbeiten.js";
import { regelnAus } from "./routing.js";

const klon = (x) => JSON.parse(JSON.stringify(x));
const KLEIN = 0.1; // was höchstens so weit weg ist, gilt als „liegt schon am Rand“: für wenige Zentimeter lohnen sich keine Bögen
export const SEITEN = { links: [1, 0], rechts: [-1, 0], unten: [0, 1], oben: [0, -1] }; // Richtung von der Wand in den Raum

// Raumkanten mit Richtung u und Normale n (zeigt in den Raum)
function kanten(umriss) {
  const dreh = umriss.reduce((s, q, i) => { const n = umriss[(i + 1) % umriss.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) > 0, r = dreh ? umriss : [...umriss].reverse();
  return r.map((a, i) => { const b = r[(i + 1) % r.length], l = abstand(a, b) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { a, l, u, n: [-u[1], u[0]] }; }).filter((k) => k.l > 0.3);
}
// Das längste Stück von a–b, das im Raum liegt: [t0, t1] in Metern ab a
export function imRaum(umriss, a, b) {
  const l = abstand(a, b), n = Math.max(2, Math.ceil(l / 0.05)); let best = null, von = null;
  for (let i = 0; i <= n; i++) {
    const t = (l * i) / n, da = imUmriss(umriss, [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    if (da && von == null) von = t;
    if (von != null && (!da || i === n)) { const bis = da ? t : (l * (i - 1)) / n; if (!best || bis - von > best[1] - best[0]) best = [von, bis]; von = null; }
  }
  return best;
}
// Strecken eines Raums, die längs einer Wand laufen
function strecken(p, raum, seite) {
  const K = kanten(raum.umriss), aus = [];
  for (const e of p.elemente) {
    if (e.typ !== "leitung" || e.geschoss !== raum.geschoss) continue;
    for (let i = 0; i + 1 < e.punkte.length; i++) {
      const a = e.punkte[i], b = e.punkte[i + 1], l = abstand(a, b); if (l < 0.3) continue;
      const t = imRaum(raum.umriss, a, b); if (!t || t[1] - t[0] < 0.3) continue;
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], q = [t[0], t[1]].map((x) => [a[0] + u[0] * x, a[1] + u[1] * x]);
      let wahl = null;
      for (const [nr, k] of K.entries()) {
        if (Math.abs(u[0] * k.u[1] - u[1] * k.u[0]) > 0.03 || (seite && k.n[0] * SEITEN[seite][0] + k.n[1] * SEITEN[seite][1] < 0.9)) continue;
        const s = q.map((x) => (x[0] - k.a[0]) * k.u[0] + (x[1] - k.a[1]) * k.u[1]).sort((x, y) => x - y), d = (a[0] - k.a[0]) * k.n[0] + (a[1] - k.a[1]) * k.n[1];
        if (d < -0.02 || Math.min(s[1], k.l) - Math.max(s[0], 0) < 0.8 * (s[1] - s[0])) continue;
        if (!wahl || d < wahl.d) wahl = { nr, k, s, d };
      }
      if (wahl) aus.push({ e, i, t, l, ...wahl, key: `${e.id}|${rund(a[0], 2)},${rund(a[1], 2)}|${rund(b[0], 2)},${rund(b[1], 2)}` });
    }
  }
  return aus;
}
const laenge = (p, gid) => p.elemente.reduce((s, e) => s + (e.typ === "leitung" && e.geschoss === gid ? leitungLaenge(e) : 0), 0);
const offen = (p, gid, medium) => netz({ ...p, geschosse: p.geschosse, elemente: p.elemente.filter((e) => e.geschoss === gid && (e.typ === "leitung" || e.typ === "strang" || e.typ === "gegenstand")) }, { medien: MEDIEN[medium].gewerk === "abwasser" ? ["sw", "mw", "rw", "lu"] : [medium] }).offen.length;

/**
 * Leitungen an den Rand der Räume schieben. Ändert p.
 * opt: { raeume: [Raum-Elemente], medien?: [...], ids?: nur diese Leitungen, abstand?: Meter ab Wandoberfläche, seite?: "links" | "rechts" | "oben" | "unten", regeln? }
 * → { verschoben: [Leitung-Ids], anzahl: Strecken, schon: Strecken, die bereits am Rand liegen, quer: Strecken, die den Raum nur queren (an der Wand wären sie viel länger), nicht: Strecken, bei denen es nicht ging }
 */
export function anDenRand(p, opt) {
  const R = opt.regeln || regelnAus((p.einstellungen || {}).routing), ids = opt.ids && new Set(opt.ids), erg = { verschoben: [], anzahl: 0, schon: 0, quer: 0, nicht: 0 }, ganz = new Set();
  const gemeint = (e) => (ids ? ids.has(e.id) : true) && (!opt.medien || !opt.medien.length || opt.medien.includes(e.medium));
  for (const raum of opt.raeume) {
    const regel = (e) => { const r = R[MEDIEN[e.medium].gewerk], x = (r.raeume || []).find((y) => String(raum.name || "").toLowerCase().includes(y.raum)); return { abstand: opt.abstand ?? (x && x.wandabstand) ?? r.wandabstand, luft: r.abstand }; };
    const fertig = new Set(), gid = raum.geschoss;
    for (let runde = 0; runde < 200; runde++) {
      const alle = strecken(p, raum, opt.seite), lang = (x) => x.t[1] - x.t[0] >= 0.6;
      const kandidaten = alle.filter((x) => gemeint(x.e) && lang(x) && !fertig.has(x.key)).sort((a, b) => a.d - b.d);
      const x = kandidaten[0]; if (!x) break;
      const { abstand: soll, luft } = regel(x.e);
      // Was an dieser Wand schon liegt, behält seinen Platz. Leitungen, die selbst noch an die Reihe kommen, zählen nicht.
      const andere = alle.filter((y) => y.key !== x.key && y.nr === x.nr && Math.min(y.s[1], x.s[1]) - Math.max(y.s[0], x.s[0]) > 0.05 && (!kandidaten.includes(y) || y.d < soll + 0.02)).map((y) => y.d);
      let ziel = soll; while (andere.some((d) => Math.abs(d - ziel) < luft * 0.9)) ziel = rund(ziel + luft / 4, 4);
      fertig.add(x.key);
      if (opt.abstand == null ? x.d <= ziel + KLEIN : Math.abs(x.d - ziel) < 0.01) { if (!ganz.has(x.key)) erg.schon++; continue; }
      const vorher = klon(p.elemente), len = laenge(p, gid), auf = offen(p, gid, x.e.medium), stoss = durchGeraete(p, gid).length;
      // Läuft die Strecke in den nächsten Raum weiter, bleibt sie dort: kurz vor der Wand entsteht ein Bogen
      let i = x.i; const e = x.e, a = [...e.punkte[i]], b = [...e.punkte[i + 1]], u = [(b[0] - a[0]) / x.l, (b[1] - a[1]) / x.l], q = (t) => [rund(a[0] + u[0] * t), rund(a[1] + u[1] * t), ...(a[2] != null && b[2] != null ? [rund(a[2] + ((b[2] - a[2]) * t) / x.l)] : [])]; // Gefälle läuft durch
      if (x.t[1] < x.l - 0.15) e.punkte.splice(i + 1, 0, q(x.t[1] - 0.1));
      if (x.t[0] > 0.15) { e.punkte.splice(i + 1, 0, q(x.t[0] + 0.1)); i++; }
      const weg = ziel - x.d, anfang = new Map(p.elemente.filter((y) => y.typ === "leitung").map((y) => [y.id, JSON.stringify(y.punkte)]));
      streckeSchieben(p, e.id, i, x.k.n[0] * weg, x.k.n[1] * weg);
      const mehr = laenge(p, gid) - len, umweg = !opt.seite && mehr > Math.max(0.3, x.t[1] - x.t[0]), geht = !umweg && offen(p, gid, e.medium) <= auf && durchGeraete(p, gid).length <= stoss;
      if (!geht) { p.elemente = vorher; if (umweg) erg.quer++; else erg.nicht++; continue; }
      erg.anzahl++;
      for (const y of p.elemente) if (y.typ === "leitung" && anfang.get(y.id) !== JSON.stringify(y.punkte) && !erg.verschoben.includes(y.id)) erg.verschoben.push(y.id);
      for (const y of strecken(p, raum, opt.seite)) if (y.e.id === e.id && Math.abs(y.d - ziel) < 0.02) { fertig.add(y.key); ganz.add(y.key); }
    }
  }
  return erg;
}
