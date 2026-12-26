// =====================================================================
//  TGA-CAD – Leitungswege begradigen (Rechenkern, ohne Oberfläche)
//
//  Die Wegsuche in routing.js läuft auf Rasterlinien. Liegen zwei Linien nur wenige Zentimeter auseinander, entstehen kleine
//  Versätze und Treppen: rechts, runter, rechts, runter. Auf der Baustelle ist das je Versatz zwei Bögen für nichts.
//  Hier werden gerade Stücke als Ganzes verschoben, bis sie mit dem nächsten in einer Flucht liegen. Abzweige wandern mit.
//  Übernommen wird nur, was nach denselben Preisen wie bei der Wegsuche günstiger ist (Wände, Türen, Geräte, Kreuzungen).
// =====================================================================
const E = 1e-4, KURZ = 0.15; // kürzere Stücke zwischen zwei Bögen sind mit üblichen Verbindern kaum zu bauen
const KURZ_PREIS = 0.5;
const key = (q) => Math.round(q[0] * 1e4) + "," + Math.round(q[1] * 1e4);

// Netz aus Strecken [a, b] parallel zu den Achsen: Überlappungen zusammenfassen, an jedem Endpunkt und Anschluss teilen
function netzAus(strecken, fest) {
  const linien = new Map(), punkte = new Map(), merk = (q) => { const k = key(q); if (!punkte.has(k)) punkte.set(k, q); };
  for (const q of fest) merk(q);
  for (const [a, b] of strecken) {
    const achse = Math.abs(a[1] - b[1]) < E ? 0 : 1, v = a[1 - achse], lo = Math.min(a[achse], b[achse]), hi = Math.max(a[achse], b[achse]); if (hi - lo < E) continue;
    const k = achse + "|" + Math.round(v * 1e4); if (!linien.has(k)) linien.set(k, { achse, v, l: [] });
    linien.get(k).l.push([lo, hi]); merk(a); merk(b);
  }
  const nb = new Map(), P = [...punkte.values()], an = (a, b) => { const k = key(a); if (!nb.has(k)) nb.set(k, { q: a, n: new Set() }); nb.get(k).n.add(key(b)); };
  let kanten = 0;
  for (const { achse, v, l } of linien.values()) {
    const auf = P.filter((q) => Math.abs(q[1 - achse] - v) < E).sort((a, b) => a[achse] - b[achse]);
    for (let i = 1; i < auf.length; i++) { const m = (auf[i - 1][achse] + auf[i][achse]) / 2; if (l.some(([lo, hi]) => m > lo && m < hi)) { an(auf[i - 1], auf[i]); an(auf[i], auf[i - 1]); kanten++; } }
  }
  return { nb, kanten };
}
// Lose Enden abschneiden
function stutzen({ nb, kanten }, bleibt) {
  const l = [...nb.keys()].filter((k) => nb.get(k).n.size === 1 && !bleibt.has(k));
  while (l.length) { const k = l.pop(), x = nb.get(k); if (!x || x.n.size !== 1) continue; const [m] = x.n; nb.delete(k); kanten--; const y = nb.get(m); y.n.delete(k); if (y.n.size === 1 && !bleibt.has(m)) l.push(m); }
  return { nb, kanten };
}
const achseVon = (a, b) => (Math.abs(a[1] - b[1]) < E ? 0 : 1);

// Preis vorhandener Linienzüge desselben Netzes, nach denselben Regeln. Infinity, wenn etwas schräg läuft oder nicht zusammenhängt.
export function preisVon(r, pfade, ziele, enden, nah) {
  const fest = [...ziele, ...enden], linien = [0, 1].map((i) => { const aus = fest.map((q) => q[i]); return (v) => { let b = aus.find((x) => Math.abs(x - v) < 2e-3); if (b == null) aus.push(b = v); return b; }; }); // gerundete Punkte wieder auf gemeinsame Linien
  const z = pfade.map((l) => l.map((q) => [linien[0](q[0]), linien[1](q[1])]));
  if (z.some((l) => l.some((q, i) => i && Math.abs(q[0] - l[i - 1][0]) > E && Math.abs(q[1] - l[i - 1][1]) > E))) return Infinity;
  return begradigen(r, z, ziele, enden, nah, true);
}
// r: Suchraster mit den Preisen, pfade: Linienzüge vom Gegenstand zum Ziel, ziele und enden: Punkte, die bleiben,
// nah: Preis je Meter Weg vom Ziel bis zu jedem Gegenstand. Liefert wieder Linienzüge, spätere enden auf früheren.
export function begradigen(r, pfade, ziele, enden, nah, nurPreis = false) {
  const zk = new Set(ziele.map(key)), ek = new Set(enden.map(key)), bleibt = new Set([...zk, ...ek]), fest = [...ziele, ...enden], R = r.R, merke = new Map();
  const strecke = (a, b) => {
    const achse = achseVon(a, b), [u, o] = a[achse] < b[achse] ? [a, b] : [b, a], k = key(u) + ";" + key(o); let s = merke.get(k);
    if (s == null) {
      s = r.strecke(u, o, achse);
      for (const x of r.o.fremdPunkte) { const d = Math.abs(x.p[1 - achse] - u[1 - achse]), t = x.p[achse]; if (d < x.r && t > u[achse] - x.r && t < o[achse] + x.r && !fest.some((q) => Math.hypot(q[0] - x.p[0], q[1] - x.p[1]) < 0.02)) s += x.kosten; }
      merke.set(k, s);
    }
    return s;
  };
  // Durchgehende gerade Stücke: { achse, v, knoten:[Schlüssel der Reihe nach] }
  const stuecke = (nb) => {
    const aus = [];
    for (const [k, x] of nb) for (const m of x.n) {
      const b = nb.get(m).q, achse = achseVon(x.q, b); if (b[achse] < x.q[achse]) continue;
      if ([...x.n].some((y) => { const c = nb.get(y).q; return achseVon(x.q, c) === achse && c[achse] < x.q[achse]; })) continue; // fängt weiter vorn an
      const l = [k]; for (let j = m; j; ) { l.push(j); const y = nb.get(j); j = [...y.n].find((z) => { const c = nb.get(z).q; return achseVon(y.q, c) === achse && c[achse] > y.q[achse] + E; }); }
      aus.push({ achse, v: x.q[1 - achse], knoten: l });
    }
    return aus;
  };
  // Preis des ganzen Netzes, Infinity = kein Baum mehr oder etwas hängt nicht mehr am Ziel
  const preis = ({ nb, kanten }, S) => {
    for (const k of bleibt) if (ek.has(k) && !nb.has(k) && !zk.has(k)) return Infinity;
    const da = new Map(), l = [...zk].filter((k) => nb.has(k)), wurzeln = l.length; l.forEach((k) => da.set(k, 0));
    for (let i = 0; i < l.length; i++) { const x = nb.get(l[i]); for (const m of x.n) if (!da.has(m)) { const q = nb.get(m).q; da.set(m, da.get(l[i]) + Math.hypot(q[0] - x.q[0], q[1] - x.q[1])); l.push(m); } }
    if (da.size !== nb.size || kanten !== nb.size - wurzeln) return Infinity;
    let s = 0; for (const k of ek) s += (da.get(k) || 0) * nah;
    for (const x of S) for (let i = 1; i < x.knoten.length; i++) { s += strecke(nb.get(x.knoten[i - 1]).q, nb.get(x.knoten[i]).q); if (s === Infinity) return s; }
    const bogen = (k) => { const n = [...nb.get(k).n]; return n.length === 2 && achseVon(nb.get(k).q, nb.get(n[0]).q) !== achseVon(nb.get(k).q, nb.get(n[1]).q); };
    for (const k of nb.keys()) if (bogen(k)) s += R.bogen;
    for (const x of S) { const a = x.knoten[0], b = x.knoten[x.knoten.length - 1]; if (bogen(a) && bogen(b)) { const d = Math.abs(nb.get(a).q[x.achse] - nb.get(b).q[x.achse]); if (d < KURZ) s += KURZ_PREIS; } }
    return s;
  };
  let N = stutzen(netzAus(pfade.flatMap((z) => z.slice(1).map((q, i) => [z[i], q])), fest), bleibt), S = stuecke(N.nb), P = preis(N, S);
  if (nurPreis) return P;
  if (P === Infinity) return pfade; // zum Beispiel eine Schleife: so lassen, wie es ist
  for (let runde = 0; runde < 40; runde++) {
    let best = null;
    for (const x of S) {
      if (x.knoten.some((k) => bleibt.has(k))) continue; // hängt an einem Anschluss
      const eigen = new Set(x.knoten), ziel = new Set(), q = 1 - x.achse;
      for (const k of x.knoten) for (const m of N.nb.get(k).n) if (!eigen.has(m)) { // über das Querstück zum nächsten parallelen Stück
        let vor = k, j = m; for (;;) { const y = N.nb.get(j); ziel.add(y.q[q]); const w = [...y.n].find((z) => z !== vor && achseVon(y.q, N.nb.get(z).q) === q); if (!w) break; vor = j; j = w; }
      }
      for (const v of ziel) {
        if (Math.abs(v - x.v) < E) continue;
        const neu = (k, p) => { if (!eigen.has(k)) return p; const y = [...p]; y[q] = v; return y; }, strecken = [];
        for (const [k, y] of N.nb) for (const m of y.n) if (k < m) strecken.push([neu(k, y.q), neu(m, N.nb.get(m).q)]);
        const n = stutzen(netzAus(strecken, fest), bleibt), s = stuecke(n.nb), c = preis(n, s);
        if (c < (best ? best.c : P) - 1e-6) best = { n, s, c };
      }
    }
    if (!best) break;
    N = best.n; S = best.s; P = best.c;
  }
  // Vom Ziel aus durch den Baum, die längsten Wege zuerst
  const eltern = new Map(), weit = new Map(), l = [...zk].filter((k) => N.nb.has(k)); l.forEach((k) => { eltern.set(k, null); weit.set(k, 0); });
  for (let i = 0; i < l.length; i++) { const x = N.nb.get(l[i]); for (const m of x.n) if (!eltern.has(m)) { const q = N.nb.get(m).q; eltern.set(m, l[i]); weit.set(m, weit.get(l[i]) + Math.hypot(q[0] - x.q[0], q[1] - x.q[1])); l.push(m); } }
  const da = new Set(), aus = [];
  for (const k of [...ek].filter((x) => eltern.has(x)).sort((a, b) => weit.get(b) - weit.get(a))) {
    if (da.has(k)) continue;
    const w = [k]; while (!da.has(w[w.length - 1]) && eltern.get(w[w.length - 1]) != null) w.push(eltern.get(w[w.length - 1]));
    w.forEach((x) => da.add(x)); const pts = w.map((x) => N.nb.get(x).q).filter((q, i, a) => !i || i === a.length - 1 || achseVon(a[i - 1], q) !== achseVon(q, a[i + 1]));
    if (pts.length > 1) aus.push(pts);
  }
  return aus;
}
