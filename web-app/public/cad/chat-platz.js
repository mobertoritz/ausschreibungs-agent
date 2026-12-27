// =====================================================================
//  TGA-CAD – Gegenstände auf Zuruf an eine andere Stelle bringen (reines JS, ohne Oberfläche)
//  „20 cm nach rechts“, „ganz nach links“, „unter das Fenster“, „neben das WC“, „in die Ecke“, „an die linke Wand“, „in die Küche“
//  Angeschlossene Leitungen kommen mit (bearbeiten.js). Der Gegenstand bleibt im Raum und auf freiem Platz.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { abstand, insWelt, lot, neuesElement, raumVon, rund } from "./modell.js";
import { drehen, verschieben } from "./bearbeiten.js";
import { deckt, drin, oeffnungenAn, querwaende, raumAusstatten } from "./platzieren.js";
import { einbauFuer, setzeEinbau } from "./einbau.js";

export const RICHTUNG = { links: [-1, 0], rechts: [1, 0], oben: [0, 1], unten: [0, -1] };
const GEGEN = { links: "rechts", rechts: "links", oben: "unten", unten: "oben" };
const breiteVon = (e) => e.breite || (KATALOG[e.art] || {}).breite || 0.3, tiefeVon = (e) => e.tiefe || (KATALOG[e.art] || {}).tiefe || 0.3;
const amBoden = (e) => { const k = KATALOG[e.art]; return !!k && !k.papier && !k.inLeitung; };
/** Grundfläche des Gegenstands im Plan, vier Ecken */
export function flaecheVon(e, p = e.p, drehung = e.drehung || 0) {
  const b = breiteVon(e) / 2, t = tiefeVon(e), y = (KATALOG[e.art] || {}).mittig ? -t / 2 : 0;
  return [[-b, y], [b, y], [b, y + t], [-b, y + t]].map((q) => insWelt({ ...e, p, drehung }, q));
}
const andere = (p, e) => p.elemente.filter((x) => x.typ === "gegenstand" && x.id !== e.id && x.geschoss === e.geschoss && amBoden(x));
/** Worauf der Gegenstand steht: andere Gegenstände an derselben Stelle */
export const stoesstAn = (p, e) => (amBoden(e) ? andere(p, e).filter((x) => deckt(flaecheVon(e), flaecheVon(x))) : []);

/**
 * Wie weit lässt sich e in Richtung v schieben? weg = gewünschte Länge oder Infinity („ganz nach rechts“, hält auch vor dem Nachbarn an).
 * → { weg, grenze: "wand" | Nachbar | null }
 */
export function wieWeit(p, e, v, weg) {
  const raum = raumVon(p, e), ganz = !Number.isFinite(weg); if (!raum || !amBoden(e)) return { weg: ganz ? 0 : weg, grenze: null };
  // Nur die Seite nach vorn zählt: Der Rücken steckt oft ein Stück in der Wand
  const F = flaecheVon(e), vor = Math.max(...F.map((q) => q[0] * v[0] + q[1] * v[1])), rand = F.filter((q) => q[0] * v[0] + q[1] * v[1] > vor - 0.01), m = [F.reduce((s, q) => s + q[0], 0) / 4, F.reduce((s, q) => s + q[1], 0) / 4];
  const innen = rand.map((q) => { const l = abstand(q, m) || 1; return [q[0] + ((m[0] - q[0]) * 0.02) / l - v[0] * 0.02, q[1] + ((m[1] - q[1]) * 0.02) / l - v[1] * 0.02]; }), kern = rand.length > 1 ? innen : [...innen, m];
  // Punkt auf der Vorderkante auf Höhe der Gerätemitte: gilt auch, wenn der Rücken in der Wand steckt
  const s0 = vor - (m[0] * v[0] + m[1] * v[1]) - 0.02, mitteVorn = [m[0] + v[0] * s0, m[1] + v[1] * s0], imRaum = (q) => drinPunkt(raum.umriss, q);
  const proben = kern.filter(imRaum).length ? kern.filter(imRaum) : [mitteVorn].filter(imRaum); if (!proben.length) return { weg: ganz ? 0 : weg, grenze: null };
  const nachbarn = ganz ? andere(p, e).filter((x) => !deckt(F, flaecheVon(x))) : [], ende = ganz ? 40 : weg; let s = 0;
  while (s < ende - 1e-6) {
    const n = Math.min(ende, s + 0.01), geht = proben.every((q) => imRaum([q[0] + v[0] * n, q[1] + v[1] * n])); if (!geht) return { weg: rund(s), grenze: "wand" };
    const b = nachbarn.find((x) => deckt(flaecheVon(e, [e.p[0] + v[0] * n, e.p[1] + v[1] * n]), flaecheVon(x))); if (b) return { weg: rund(s), grenze: b };
    s = n;
  }
  return { weg: ganz ? rund(s) : weg, grenze: null };
}
const drinPunkt = (umriss, [x, y]) => { let d = false; for (let i = 0, j = umriss.length - 1; i < umriss.length; j = i++) { const [xi, yi] = umriss[i], [xj, yj] = umriss[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d; } return d; };

// Wände des Raums von innen: { a, u: Richtung, n: in den Raum, l }
function kanten(raum) {
  const f = raum.umriss, ccw = f.reduce((s, q, i) => { const n = f[(i + 1) % f.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) > 0, U = ccw ? f : [...f].reverse();
  return U.map((a, i) => { const b = U[(i + 1) % U.length], l = abstand(a, b) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { a, b, u, n: [-u[1], u[0]], l }; }).filter((k) => k.l > 0.2);
}
const grad = (n) => ((Math.round((Math.atan2(-n[0], n[1]) * 180) / Math.PI * 10) / 10) + 360) % 360;
/** Freier Platz an der Kante k, möglichst nah an der Stelle s (Meter ab Kantenanfang) → { p, drehung } oder null */
function freiAn(p, e, raum, k, s, opt = {}) {
  const b = breiteVon(e) / 2, hin = (KATALOG[e.art] || {}).mittig ? tiefeVon(e) / 2 + 0.05 : 0, heizt = /heizkoerper$/.test(e.art), hier = andere(p, e).map((x) => flaecheVon(x)), quer = querwaende(p, raum);
  const oeffnungen = oeffnungenAn(p, raum).filter((o) => Math.abs(o.u[0] * k.u[0] + o.u[1] * k.u[1]) > 0.98 && lot(k.a, k.b, o.m).d < o.dicke / 2 + 0.1).map((o) => ({ ...o, s: (o.m[0] - k.a[0]) * k.u[0] + (o.m[1] - k.a[1]) * k.u[1] })).filter((o) => o.art === "tuer" || (!heizt && !opt.fenster && o.bruestung < 0.8));
  const stellen = []; for (let x = b + 0.005; x <= k.l - b - 0.004; x += 0.02) stellen.push(rund(x)); stellen.push(rund(k.l - b - 0.005)); if (s >= b && s <= k.l - b) stellen.push(rund(s));
  for (const x of stellen.filter((y) => y >= b).sort((x, y) => Math.abs(x - s) - Math.abs(y - s))) {
    if (opt.hoechstens != null && Math.abs(x - s) > opt.hoechstens) return null;
    if (oeffnungen.some((o) => Math.abs(o.s - x) < o.breite / 2 + b - 0.01)) continue;
    const q = [rund(k.a[0] + k.u[0] * x + k.n[0] * hin), rund(k.a[1] + k.u[1] * x + k.n[1] * hin)], d = grad(k.n), R = flaecheVon({ ...e, vorwand: 0 }, q, d);
    if (drin(raum.umriss, R) && ![...hier, ...quer].some((h) => deckt(R, h))) return { p: q, drehung: d };
  }
  return null;
}
const stelleAuf = (k, q) => (q[0] - k.a[0]) * k.u[0] + (q[1] - k.a[1]) * k.u[1];
const eigeneKante = (raum, e) => kanten(raum).map((k) => [lot(k.a, k.b, e.p).d + (Math.abs(((grad(k.n) - (e.drehung || 0) + 540) % 360) - 180) > 20 ? 1 : 0), k]).sort((a, b) => a[0] - b[0])[0][1];
// Kante, die auf dieser Seite des Raums liegt, die längste zuerst
const kanteBei = (raum, seite) => { const v = RICHTUNG[seite]; return kanten(raum).filter((k) => -(k.n[0] * v[0] + k.n[1] * v[1]) > 0.7).sort((a, b) => b.l - a.l || 0); };

/**
 * Zielstelle suchen. zu: { fenster } | { tuer } | { wand: "links" … | "gegenueber" } | { ecke: Richtung | true } | { neben: Gegenstand-Id, seite? } | { mitte }
 * → { p, drehung, text } oder { fehler }
 */
export function zielstelle(p, e, zu) {
  const raum = raumVon(p, e); if (!raum) return { fehler: `${nameVon(e)} steht in keinem Raum. Schieb es bitte mit einer Richtung und einer Länge.` };
  const R = kanten(raum), eigen = eigeneKante(raum, e), ergebnis = (l, text, fehler) => { for (const [k, s, opt] of l) { const x = freiAn(p, e, raum, k, s, opt); if (x) return { ...x, text }; } return { fehler }; };
  if (zu.fenster || zu.tuer) {
    const wort = zu.fenster ? "Fenster" : "Tür", l = oeffnungenAn(p, raum).filter((o) => (o.art === "tuer") === !!zu.tuer).filter((o) => !zu.nur || o.id === zu.nur).sort((a, b) => abstand(a.m, e.p) - abstand(b.m, e.p)); if (!l.length) return { fehler: `In „${raum.name}“ gibt es ${zu.fenster ? "kein Fenster" : "keine Tür"}.` };
    if (zu.fenster === "anderes" && l.shift() && !l.length) return { fehler: `In „${raum.name}“ gibt es nur ein Fenster.` }; // das nächste ist das, unter dem es jetzt hängt
    const an = l.map((o) => { const k = R.filter((x) => Math.abs(x.u[0] * o.u[0] + x.u[1] * o.u[1]) > 0.98).sort((a, b) => lot(a.a, a.b, o.m).d - lot(b.a, b.b, o.m).d)[0]; return k && [k, stelleAuf(k, o.m), zu.fenster ? { fenster: true, hoechstens: o.breite / 2 } : {}]; }).filter(Boolean);
    return ergebnis(an, zu.fenster ? `unter das ${zu.fenster === "anderes" ? "andere " : ""}Fenster` : "neben die Tür", zu.fenster ? "Unter dem Fenster ist nicht genug Platz frei." : `Neben der ${wort} ist nicht genug Platz frei.`);
  }
  if (zu.wand) {
    const l = zu.wand === "gegenueber" ? R.filter((k) => k.n[0] * eigen.n[0] + k.n[1] * eigen.n[1] < -0.9).sort((a, b) => b.l - a.l) : kanteBei(raum, zu.wand);
    return ergebnis(l.map((k) => [k, stelleAuf(k, e.p)]), zu.wand === "gegenueber" ? "an die Wand gegenüber" : `an die ${{ links: "linke", rechts: "rechte", oben: "obere", unten: "untere" }[zu.wand]} Wand`, "An dieser Wand ist nicht genug Platz frei.");
  }
  if (zu.ecke) { // am Ende der eigenen Wand, oder an der Wand auf der genannten Seite
    const v = RICHTUNG[zu.ecke], k = eigen, enden = v ? (Math.abs(k.u[0] * v[0] + k.u[1] * v[1]) > 0.7 ? [k.u[0] * v[0] + k.u[1] * v[1] > 0 ? k.l : 0] : []) : stelleAuf(k, e.p) > k.l / 2 ? [k.l, 0] : [0, k.l];
    const l = enden.length ? enden.map((s) => [k, s]) : kanteBei(raum, zu.ecke).map((x) => [x, stelleAuf(x, e.p) > x.l / 2 ? x.l : 0]); return ergebnis(l, "in die Ecke", "In der Ecke ist nicht genug Platz frei.");
  }
  if (zu.mitte) return ergebnis([[eigen, eigen.l / 2]], "in die Mitte der Wand", "In der Mitte der Wand ist nicht genug Platz frei.");
  if (zu.neben) {
    const n = p.elemente.find((x) => x.id === zu.neben), k = eigeneKante(raum, n), s = stelleAuf(k, n.p), ab = (breiteVon(n) + breiteVon(e)) / 2 + (/^(?:wasch(?!tisch)|geschirr|spuele|trockner)/.test(e.art) ? 0.02 : 0.2), v = RICHTUNG[zu.seite], c = v ? k.u[0] * v[0] + k.u[1] * v[1] : 0;
    const l = (c > 0.7 ? [1] : c < -0.7 ? [-1] : stelleAuf(k, e.p) >= s ? [1, -1] : [-1, 1]).map((x) => [k, s + x * ab, { hoechstens: 0.35 }]);
    return ergebnis(l, `neben ${nameVon(n)}`, `Neben ${nameVon(n)} ist nicht genug Platz frei.`);
  }
  return { fehler: "Dorthin kann ich es nicht schieben." };
}
const nameVon = (e) => e.name || (KATALOG[e.art] || {}).name || "Der Gegenstand";

/** Gegenstand samt Leitungen an die neue Stelle bringen und dort richtig einbauen */
export function hinstellen(p, id, ziel) {
  const e = () => p.elemente.find((x) => x.id === id), d = ((ziel.drehung - (e().drehung || 0) + 540) % 360) - 180;
  if (Math.abs(d) > 0.05) drehen(p, [id], d, e().p);
  verschieben(p, [id], ziel.p[0] - e().p[0], ziel.p[1] - e().p[1]); e().p = [...ziel.p]; setzeEinbau(p, id, einbauFuer(p, e()));
}
/** Unter jedes Fenster dieser Räume eins setzen. → { neu: [Elemente], schon, eng: Fenster ohne Platz, fenster: Anzahl } */
export function unterFenster(p, raeume, art) {
  const r = { neu: [], schon: 0, eng: 0, fenster: 0 };
  for (const raum of raeume) for (const o of oeffnungenAn(p, raum).filter((x) => x.art !== "tuer")) {
    r.fenster++; const n = [-o.u[1], o.u[0]], s = [1, -1].find((x) => drinPunkt(raum.umriss, [o.m[0] + n[0] * x * (o.dicke / 2 + 0.05), o.m[1] + n[1] * x * (o.dicke / 2 + 0.05)])) || 1, innen = [o.m[0] + n[0] * s * (o.dicke / 2 + 0.05), o.m[1] + n[1] * s * (o.dicke / 2 + 0.05)];
    const da = p.elemente.some((x) => x.typ === "gegenstand" && x.geschoss === raum.geschoss && (x.art === art || (/heizkoerper$/.test(art) && /heizkoerper$/.test(x.art))) && Math.abs((x.p[0] - o.m[0]) * o.u[0] + (x.p[1] - o.m[1]) * o.u[1]) < o.breite / 2 && Math.abs((x.p[0] - innen[0]) * n[0] + (x.p[1] - innen[1]) * n[1]) < 0.4); if (da) { r.schon++; continue; }
    const e = neuesElement("gegenstand", { art, geschoss: raum.geschoss, p: innen }); p.elemente.push(e); let x = null;
    for (const b of [breiteVon(e), 1.2, 1, 0.8, 0.6]) { if (b > breiteVon(e)) continue; if (/^heizkoerper$/.test(art)) e.breite = b; x = zielstelle(p, e, { fenster: true, nur: o.id }); if (!x.fehler || art !== "heizkoerper") break; } // notfalls ein kürzerer
    if (x.fehler) { p.elemente.pop(); r.eng++; } else { hinstellen(p, e.id, x); r.neu.push(p.elemente.find((y) => y.id === e.id)); }
  }
  return r;
}
/** In einen anderen Raum bringen. Die Leitungen bleiben liegen, sie gehören neu verlegt. → true, wenn dort Platz war */
export function inRaum(p, id, raum) {
  const e = p.elemente.find((x) => x.id === id), q = { ...p, elemente: p.elemente.filter((x) => x.id !== id) }, x = raumAusstatten(q, raum, [e.art], { nochEins: true }).neu[0]; if (!x) return false;
  Object.assign(e, { geschoss: raum.geschoss, p: x.p, drehung: x.drehung || 0, spiegel: !!x.spiegel }); delete e.einbau; delete e.vorwand; Object.assign(e, einbauFuer(p, e)); return true;
}
