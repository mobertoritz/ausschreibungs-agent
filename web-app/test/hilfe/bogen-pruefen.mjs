// Sucht unabhängig vom Rechenkern nach steilen Ecken in den gebauten Abwasserleitungen: in jedem Weg und an jeder Stelle, an der ein
// Weg an einem anderen endet. Rückgabe: Liste mit Ort und Winkel. Am Gegenstand und direkt am Fallrohr zählt nichts.
import { gebaut, gebauteLeitungen } from "../../public/cad/abwasser-boegen.js";
import { anschluesse } from "../../public/cad/modell.js";
const ab = (a, b) => b.map((x, i) => x - a[i]), len = (v) => Math.hypot(...v), grad = (u, v) => (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / len(u) / len(v)))) * 180) / Math.PI;
export function steileEcken(p, grenze = 50) {
  const g = gebaut(p), wege = p.elemente.filter((e) => e.typ === "leitung" && ["sw", "mw", "rw"].includes(e.medium)).flatMap((e) => gebauteLeitungen(p, e, g).map((t) => ({ e, q: t.punkte.map((x) => (x.length > 2 ? x : [...x, e.z || 0])) }))), aus = [];
  const melde = (e, q, w) => aus.push({ geschoss: e.geschoss, el: e.id, dn: e.dn, p: q.map((x) => Math.round(x * 1000) / 1000), grad: Math.round(w) });
  for (const w of wege) {
    for (let i = 1; i < w.q.length - 1; i++) { const x = grad(ab(w.q[i - 1], w.q[i]), ab(w.q[i], w.q[i + 1])); if (!(x <= grenze)) melde(w.e, w.q[i], x); }
    for (const [ende, davor] of [[w.q[0], w.q[1]], [w.q[w.q.length - 1], w.q[w.q.length - 2]]]) {
      const im = (e) => e.geschoss === w.e.geschoss; if (p.elemente.some((e) => im(e) && (e.typ === "strang" ? Math.hypot(e.p[0] - ende[0], e.p[1] - ende[1]) < 0.02 : e.typ === "gegenstand" && anschluesse(e, p.massstab).some((a) => Math.hypot(a.p[0] - ende[0], a.p[1] - ende[1]) < 0.02 && Math.abs(davor[2] - ende[2]) > 0)))) continue;
      let best = Infinity, da = false;
      for (const x of wege) if (x !== w && im(x.e)) for (let i = 1; i < x.q.length; i++) {
        const a = x.q[i - 1], b = x.q[i], d = ab(a, b), t = Math.max(0, Math.min(1, ab(a, ende).reduce((s, v, k) => s + v * d[k], 0) / (len(d) ** 2))); if (len(ab(ende, a.map((v, k) => v + d[k] * t))) > 0.012) continue; da = true;
        const ein = ab(davor, ende); // Es zählt nur, wohin das Wasser weiterläuft, also bergab
        if (t < 0.999 && d[2] < 1e-5) best = Math.min(best, grad(ein, d)); if (t > 0.001 && d[2] > -1e-5) best = Math.min(best, grad(ein, d.map((v) => -v)));
      }
      if (!da) { if (p.elemente.some((e) => im(e) && e.typ === "leitung" && e !== w.e && e.medium === w.e.medium && e.punkte.some((x) => Math.hypot(x[0] - ende[0], x[1] - ende[1]) < 0.02))) melde(w.e, ende, 999); } else if (best > grenze && davor[2] > ende[2]) melde(w.e, ende, best);
    }
  }
  return aus;
}
