// Materialliste aus dem Plan: Rohrmeter je Medium und Nennweite, Formstücke, Gegenstände. Je Geschoss und als Summe.
import { MEDIEN, anschluesse, leitungLaenge, netz, geschosseSortiert, punktZ, rund } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { bauteilZusatz } from "./bauteile.js";
import { rohrMass, rohrName, rohrartVon } from "./rohre.js";
import { schellenZahl } from "./schellen.js";

const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] ?? 0) - (b[2] ?? 0));
// Knick zwischen zwei Strecken in Grad (0 = geradeaus)
function knick(a, b, c) {
  const u = [0, 1, 2].map((i) => (b[i] ?? 0) - (a[i] ?? 0)), v = [0, 1, 2].map((i) => (c[i] ?? 0) - (b[i] ?? 0)), l = Math.hypot(...u) * Math.hypot(...v);
  return l ? (Math.acos(Math.max(-1, Math.min(1, u.reduce((s, x, i) => s + x * v[i], 0) / l))) * 180) / Math.PI : 0;
}
const abschnittAn = (e, s) => (e.dnFest ? null : (e.abschnitte || []).find((x) => s >= x.von - 1e-6 && s <= x.bis + 1e-6));
const dnAn = (e, s) => abschnittAn(e, s)?.dn || e.dn;

/** „, 25 l“ hinter dem Ausdehnungsgefäß: von Hand eingetragen, sonst berechnet */
export const gefaessText = (e) => { const l = (KATALOG[e.art] || {}).gefaess && ((e.werte || {}).liter || (e.berechnet || {}).liter); return l ? `, ${l} l` : ""; };

export function materialliste(p) {
  const gs = geschosseSortiert(p), nr = new Map(gs.map((g, i) => [g.id, i])), topf = () => new Map();
  const rohre = topf(), form = topf(), gegen = topf(), boden = topf(), schellen = topf(), eigen = ((p.einstellungen || {}).mengen || {}).schellen_abstand || {}, sohle = Math.min(...gs.map((g) => g.z || 0));
  // Rohrart: am Rohr selbst gewählt, sonst die Vorgabe des Gewerks. Maß „22x1“ passend zur Nennweite.
  const stoff = (e) => e.material || rohrName(p, e), mass = (e, dn, bez) => rohrMass(rohrartVon(p, e), dn, bez).bez;
  const dazu = (m, felder, gid, wert) => { const k = JSON.stringify(felder); if (!m.has(k)) m.set(k, { ...felder, je: gs.map(() => 0), gesamt: 0 }); const z = m.get(k); z.je[nr.get(gid)] += wert; z.gesamt += wert; };
  // Rohrschellen: im Erdreich (außen oder unter dem untersten Fußboden) keine
  const schelle = (e, medium, dn, bez, l, gid, opt) => { const art = rohrartVon(p, { ...e, medium }), n = schellenZahl(l, art, rohrMass(art, dn, bez).da, medium, { ...opt, eigen }); if (n) dazu(schellen, { medium, dn, da: rohrMass(art, dn, bez).da, material: stoff({ ...e, medium }) }, gid, n); };
  for (const e of p.elemente) {
    if (!nr.has(e.geschoss)) continue;
    if (e.typ === "leitung" && e.punkte.length > 1) {
      let s = 0; const material = stoff(e);
      for (let i = 1; i < e.punkte.length; i++) {
        const l = abst(e.punkte[i - 1], e.punkte[i]), grenzen = [s, ...(e.dnFest ? [] : (e.abschnitte || []).map((a) => a.bis)).filter((b) => b > s + 1e-6 && b < s + l - 1e-6), s + l];
        const [a, b] = [e.punkte[i - 1], e.punkte[i]], [za, zb] = [punktZ(e, a), punktZ(e, b)], senkrecht = Math.abs(zb - za) > 0.7 * l, erde = e.aussen || (gs[nr.get(e.geschoss)].z || 0) + Math.min(za, zb) < sohle - 0.05;
        for (let k = 1; k < grenzen.length; k++) { const m = (grenzen[k - 1] + grenzen[k]) / 2, dn = dnAn(e, m); dazu(rohre, { medium: e.medium, dn, rohr: mass(e, dn, abschnittAn(e, m)?.rohr), material }, e.geschoss, grenzen[k] - grenzen[k - 1]); if (!erde) schelle(e, e.medium, dn, abschnittAn(e, m)?.rohr, grenzen[k] - grenzen[k - 1], e.geschoss, { senkrecht }); }
        s += l;
        if (i < e.punkte.length - 1) { const w = knick(e.punkte[i - 1], e.punkte[i], e.punkte[i + 1]); if (w > 5) dazu(form, { medium: e.medium, dn: dnAn(e, s), material, art: `Bogen ${[15, 30, 45, 67, 90].reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a))}°` }, e.geschoss, 1); }
      }
    }
    if (e.typ === "heizkreis") { dazu(boden, { name: "Fußbodenheizungsrohr 16 × 2", einheit: "m" }, e.geschoss, leitungLaenge(e)); dazu(boden, { name: "Heizkreis am Verteiler anschließen", einheit: "St" }, e.geschoss, 1); }
    if (e.art === "fbh_verteiler" && (e.berechnet || {}).mischer) dazu(boden, { name: "Mischer mit Pumpe am Verteiler der Fußbodenheizung", einheit: "St" }, e.geschoss, 1);
    if (e.typ === "gegenstand") { const k = KATALOG[e.art] || {}; dazu(gegen, { name: (e.art === "eigenes" ? e.name || k.name : k.name || e.name || e.art) + bauteilZusatz(e) + gefaessText(e), gruppe: k.gruppe || "" }, e.geschoss, 1); }
  }
  const n = netz(p), kante = new Map(n.knoten.map((k) => [k.id, []])); for (const k of n.kanten) { kante.get(k.von)?.push(k); kante.get(k.nach)?.push(k); }
  // Stränge: Rohr von Geschoss zu Geschoss, gezählt im unteren
  const kn = new Map(n.knoten.map((k) => [k.id, k])), el = new Map(p.elemente.map((e) => [e.id, e]));
  for (const k of n.kanten) if (k.strang) { const [a, b] = [kn.get(k.von), kn.get(k.nach)], u = a.p[2] < b.p[2] ? a : b, e = el.get(k.el) || {}; dazu(rohre, { medium: k.medium, dn: k.dn, rohr: mass({ ...e, medium: e.medium || k.medium }, k.dn, !e.dnFest && (e.berechnet || {}).rohr), material: stoff(e) }, u.geschoss, k.laenge); if (nr.has(u.geschoss)) schelle(e, k.medium, k.dn, !e.dnFest && (e.berechnet || {}).rohr, k.laenge, u.geschoss, { strang: true, senkrecht: true }); }
  for (const k of n.knoten) if (k.grad >= 3 && nr.has(k.geschoss)) { const an = kante.get(k.id).slice().sort((a, b) => b.dn - a.dn), dn = an.map((x) => x.dn), medium = kante.get(k.id)[0]?.medium || k.medium; if (dn.length) for (let i = 2; i < k.grad; i++) dazu(form, { medium, dn: dn[0], material: stoff(el.get(an[0].el)), art: MEDIEN[medium].gewerk === "abwasser" ? "Abzweig" : "T-Stück" }, k.geschoss, 1); }
  // Wandscheiben: je Trinkwasseranschluss eine. Läuft die Leitung am Anschluss weiter, ist es eine doppelte zum Durchschleifen.
  for (const k of n.knoten) if (nr.has(k.geschoss)) for (const y of k.an) {
    const e = el.get(y.el), a = e.typ === "gegenstand" && anschluesse(e, p.massstab).find((x) => x.id === y.anschluss); if (!a || !a.scheibe) continue;
    const rohr = kante.get(k.id)[0], l = rohr && el.get(rohr.el); dazu(form, { medium: a.medium, dn: rohr ? rohr.dn : a.dn, material: l ? stoff(l) : rohrName(p, { medium: a.medium }), art: k.grad > 1 ? "Doppelwandscheibe" : "Wandscheibe" }, k.geschoss, 1);
  }
  const reihe = Object.keys(MEDIEN), nach = (a, b) => reihe.indexOf(a.medium) - reihe.indexOf(b.medium) || String(a.art || "").localeCompare(String(b.art || ""), "de", { numeric: true }) || a.dn - b.dn;
  const aus = (m) => [...m.values()].map((z) => ({ ...z, ...(z.medium ? { name: MEDIEN[z.medium].name } : {}), je: z.je.map((x) => rund(x, 2)), gesamt: rund(z.gesamt, 2) }));
  return { projekt: p.name, geschosse: gs.map((g) => g.name), rohre: aus(rohre).sort(nach), formstuecke: aus(form).sort(nach), schellen: aus(schellen).sort(nach), fussboden: aus(boden).sort((a, b) => a.einheit.localeCompare(b.einheit) || a.name.localeCompare(b.name, "de")), gegenstaende: aus(gegen).sort((a, b) => a.gruppe.localeCompare(b.gruppe) || a.name.localeCompare(b.name, "de")) };
}
