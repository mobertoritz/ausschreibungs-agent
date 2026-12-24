// Materialliste aus dem Plan: Rohrmeter je Medium und Nennweite, Formstücke, Gegenstände. Je Geschoss und als Summe.
import { MEDIEN, netz, geschosseSortiert, rund } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { WERTE_STANDARD as STARTWERTE } from "./rechnen/werte.js";

const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] ?? 0) - (b[2] ?? 0));
// Knick zwischen zwei Strecken in Grad (0 = geradeaus)
function knick(a, b, c) {
  const u = [0, 1, 2].map((i) => (b[i] ?? 0) - (a[i] ?? 0)), v = [0, 1, 2].map((i) => (c[i] ?? 0) - (b[i] ?? 0)), l = Math.hypot(...u) * Math.hypot(...v);
  return l ? (Math.acos(Math.max(-1, Math.min(1, u.reduce((s, x, i) => s + x * v[i], 0) / l))) * 180) / Math.PI : 0;
}
const abschnittAn = (e, s) => (e.dnFest ? null : (e.abschnitte || []).find((x) => s >= x.von - 1e-6 && s <= x.bis + 1e-6));
const dnAn = (e, s) => abschnittAn(e, s)?.dn || e.dn;

export function materialliste(p) {
  const gs = geschosseSortiert(p), nr = new Map(gs.map((g, i) => [g.id, i])), topf = () => new Map();
  const rohre = topf(), form = topf(), gegen = topf();
  // Rohrart: am Rohr selbst eingetragen, sonst die in „Berechnen“ gewählte
  const E = (p.einstellungen || {}).berechnung || {}, art = { trinkwasser: E.rohr_tw || STARTWERTE.trinkwasser.rohr, heizung: E.rohr_hz || STARTWERTE.heizung.rohr };
  const stoff = (medium, e) => e.material || ((e.abschnitte || e.berechnet) && (STARTWERTE.rohre[art[MEDIEN[medium].gewerk]] || {}).name) || "";
  const dazu = (m, felder, gid, wert) => { const k = JSON.stringify(felder); if (!m.has(k)) m.set(k, { ...felder, je: gs.map(() => 0), gesamt: 0 }); const z = m.get(k); z.je[nr.get(gid)] += wert; z.gesamt += wert; };
  for (const e of p.elemente) {
    if (!nr.has(e.geschoss)) continue;
    if (e.typ === "leitung" && e.punkte.length > 1) {
      let s = 0; const material = stoff(e.medium, e);
      for (let i = 1; i < e.punkte.length; i++) {
        const l = abst(e.punkte[i - 1], e.punkte[i]), grenzen = [s, ...(e.dnFest ? [] : (e.abschnitte || []).map((a) => a.bis)).filter((b) => b > s + 1e-6 && b < s + l - 1e-6), s + l];
        for (let k = 1; k < grenzen.length; k++) dazu(rohre, { medium: e.medium, dn: dnAn(e, (grenzen[k - 1] + grenzen[k]) / 2), rohr: abschnittAn(e, (grenzen[k - 1] + grenzen[k]) / 2)?.rohr || "", material }, e.geschoss, grenzen[k] - grenzen[k - 1]);
        s += l;
        if (i < e.punkte.length - 1) { const w = knick(e.punkte[i - 1], e.punkte[i], e.punkte[i + 1]); if (w > 5) dazu(form, { medium: e.medium, dn: dnAn(e, s), art: `Bogen ${[15, 30, 45, 67, 90].reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a))}°` }, e.geschoss, 1); }
      }
    }
    if (e.typ === "gegenstand") { const k = KATALOG[e.art] || {}; dazu(gegen, { name: k.name || e.name || e.art, gruppe: k.gruppe || "" }, e.geschoss, 1); }
  }
  const n = netz(p), kante = new Map(n.knoten.map((k) => [k.id, []])); for (const k of n.kanten) { kante.get(k.von)?.push(k); kante.get(k.nach)?.push(k); }
  // Stränge: Rohr von Geschoss zu Geschoss, gezählt im unteren
  const kn = new Map(n.knoten.map((k) => [k.id, k])), el = new Map(p.elemente.map((e) => [e.id, e]));
  for (const k of n.kanten) if (k.strang) { const [a, b] = [kn.get(k.von), kn.get(k.nach)], u = a.p[2] < b.p[2] ? a : b, e = el.get(k.el) || {}; dazu(rohre, { medium: k.medium, dn: k.dn, rohr: (!e.dnFest && (e.berechnet || {}).rohr) || "", material: stoff(k.medium, e) }, u.geschoss, k.laenge); }
  for (const k of n.knoten) if (k.grad >= 3 && nr.has(k.geschoss)) { const dn = kante.get(k.id).map((x) => x.dn).sort((a, b) => b - a), medium = kante.get(k.id)[0]?.medium || k.medium; if (dn.length) for (let i = 2; i < k.grad; i++) dazu(form, { medium, dn: dn[0], art: MEDIEN[medium].gewerk === "abwasser" ? "Abzweig" : "T-Stück" }, k.geschoss, 1); }
  const reihe = Object.keys(MEDIEN), nach = (a, b) => reihe.indexOf(a.medium) - reihe.indexOf(b.medium) || String(a.art || "").localeCompare(String(b.art || ""), "de", { numeric: true }) || a.dn - b.dn;
  const aus = (m) => [...m.values()].map((z) => ({ ...z, ...(z.medium ? { name: MEDIEN[z.medium].name } : {}), je: z.je.map((x) => rund(x, 2)), gesamt: rund(z.gesamt, 2) }));
  return { projekt: p.name, geschosse: gs.map((g) => g.name), rohre: aus(rohre).sort(nach), formstuecke: aus(form).sort(nach), gegenstaende: aus(gegen).sort((a, b) => a.gruppe.localeCompare(b.gruppe) || a.name.localeCompare(b.name, "de")) };
}
