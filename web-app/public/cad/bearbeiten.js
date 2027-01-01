// =====================================================================
//  TGA-CAD – Bearbeiten: reine Rechenfunktionen auf dem Projekt (ohne Oberfläche, testbar)
//  Alle Funktionen ändern das übergebene Projekt direkt.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { eintrag } from "./bauteile.js";
import { MEDIEN, TOLERANZ, abstand, anschluesse, geschosseSortiert, geschoss, imUmriss, inWand, insWelt, lot, neueId, neuesElement, passt, pfeilVorschlag, rund, strangVerlauf } from "./modell.js";
import { mitgezogen, vorDemZiehen } from "./ganzes-haus-spur.js";
import { breite } from "./schrift.js";
import { stilVon } from "./stile.js";
import { grenzen, leseWinkel, massLage, oeffnungLage, szene, textInhalt, wandUmriss } from "./szene.js";

const P = (q) => [rund(q[0]), rund(q[1]), ...(q.length > 2 ? [q[2]] : [])];
const nahe = (a, b) => abstand(a, b) <= TOLERANZ * 1.5;

// --- Leitungsweg mit Knick -------------------------------------------------------
// Weg von a nach b nur in 45°-Schritten. variante 0: erst gerade, dann 45° · 1: erst 45°, dann gerade · 2/3: rechtwinklig
export function knick(a, b, variante = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], ax = Math.abs(dx), ay = Math.abs(dy), e = 0.003;
  if (ax < e || ay < e || Math.abs(ax - ay) < e) return [a, b];
  if (variante === 2) return [a, [b[0], a[1]], b];
  if (variante === 3) return [a, [a[0], b[1]], b];
  const d = Math.min(ax, ay), sx = Math.sign(dx), sy = Math.sign(dy);
  const m = variante === 1 ? [a[0] + sx * d, a[1] + sy * d] : [b[0] - sx * d, b[1] - sy * d];
  return [a, m, b];
}
// Überflüssige Punkte (doppelt oder auf gerader Linie) entfernen
export function bereinigen(punkte) {
  const l = punkte.filter((q, i) => !i || abstand(q, punkte[i - 1]) > 0.001 || (q[2] ?? null) !== (punkte[i - 1][2] ?? null));
  return l.filter((q, i) => {
    if (!i || i === l.length - 1 || q.length > 2) return true;
    const a = l[i - 1], b = l[i + 1], k = (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]), s = (q[0] - a[0]) * (b[0] - q[0]) + (q[1] - a[1]) * (b[1] - q[1]);
    return Math.abs(k) > 1e-6 || s < 0;
  }).map(P);
}
// Parallele im Abstand d (links positiv), Ecken auf Gehrung
export function versetzt(pk, d) {
  if (!d) return pk.map((q) => [...q]);
  const r = []; for (let i = 1; i < pk.length; i++) { const l = abstand(pk[i], pk[i - 1]) || 1; r.push([(pk[i][0] - pk[i - 1][0]) / l, (pk[i][1] - pk[i - 1][1]) / l]); }
  return pk.map((q, i) => {
    const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i)], na = [-a[1], a[0]], nb = [-b[1], b[0]], m = [na[0] + nb[0], na[1] + nb[1]], l2 = (m[0] * m[0] + m[1] * m[1]) / 2;
    const f = l2 < 0.1 ? 0 : d / l2;
    return P(f ? [q[0] + m[0] * f, q[1] + m[1] * f] : [q[0] + nb[0] * d, q[1] + nb[1] * d]);
  });
}

// --- Verschieben, Drehen, Spiegeln: angeschlossene Leitungen kommen mit --------------------------
const PUNKTFELDER = { wand: ["a", "b"], gegenstand: ["p"], strang: ["p"], durchbruch: ["p"], schnitt: ["a", "b"], text: ["p", "ziel"], mass: ["lage"], raum: ["textLage"] };
const LISTENFELDER = { leitung: "punkte", heizkreis: "punkte", linie: "punkte", mass: "punkte", raum: "umriss", bereich: "umriss" };
function anwenden(e, fn, dreh, spiegel) {
  for (const f of PUNKTFELDER[e.typ] || []) if (e[f]) e[f] = P(fn(e[f]));
  const l = LISTENFELDER[e.typ]; if (l) e[l] = e[l].map((q) => P([...fn(q), ...q.slice(2)]));
  if (spiegel && (e.typ === "gegenstand")) { e.spiegel = !e.spiegel; e.drehung = (((-(e.drehung || 0)) % 360) + 360) % 360; }
  if (dreh && (e.typ === "gegenstand" || e.typ === "text")) e.drehung = ((((e.drehung || 0) + dreh) % 360) + 360) % 360;
  if (dreh && e.typ === "text") e.drehung = leseWinkel(e.drehung);
  if (dreh && e.typ === "mass") e.winkel = ((e.winkel || 0) + dreh) % 180;
}
// Wandert ein Text nur mit seinem Bauteil mit, gilt er weiter als automatisch gesetzt (siehe massstab.js)
const mitAuto = (e, fn) => { if (e.auto && e.auto.p) e.auto = { ...e.auto, p: P(fn(e.auto.p)) }; };
export const nurLage = (e) => Object.fromEntries((e.typ === "mass" ? ["lage"] : ["p", "ziel", "drehung"]).filter((k) => e[k] != null).map((k) => [k, e[k]]));
// opt: { dreh: Grad, spiegel: true, loesen: true (Anschlüsse nicht mitnehmen), halten: true (verschobene Leitungen bleiben an dem hängen, was stehen bleibt) }
export function transformieren(p, ids, fn, opt = {}) {
  const set = new Set(ids), M = p.massstab, gezogen = vorDemZiehen(p), senkrecht = buendeln(p);
  // Steigstränge stehen senkrecht: gleicher Strang wandert in allen Geschossen mit
  if (!opt.loesen) for (const e of p.elemente) if (set.has(e.id) && e.typ === "strang" && e.strang) for (const s of strangVerlauf(p, e.strang)) if (s.medium === e.medium && nahe(s.p, e.p)) set.add(s.id);
  const bewegt = p.elemente.filter((e) => set.has(e.id)), halt = []; // Punkte, an denen andere Leitungen hängen können
  for (const e of bewegt) for (const a of anschluesse(e, M)) halt.push({ g: e.geschoss, m: a.medium, p: a.p });
  const rohre = bewegt.filter((e) => e.typ === "leitung").map((e) => ({ ...e, punkte: e.punkte.map((q) => [...q]) }));
  const steht = feste(p, set), haengt = (e, q) => halt.some((h) => h.g === e.geschoss && passt(h.m, e.medium) && nahe(h.p, q))
    || !(opt.halten && steht(e, q)) && rohre.some((r) => r.geschoss === e.geschoss && passt(r.medium, e.medium) && r.punkte.some((_, i) => i && lot(r.punkte[i - 1], r.punkte[i], q).d <= TOLERANZ * 1.5));
  const vorher = opt.loesen ? [] : p.elemente.filter((e) => e.typ === "leitung").map((e) => ({ e, alt: e.punkte.map((q) => [...q]) }));
  if (!opt.loesen) for (const e of p.elemente) {
    if (set.has(e.id)) continue;
    if (e.typ === "leitung") {
      const n = e.punkte.length, enden = [[0, 1, 2], [n - 1, n - 2, n - 3]].filter(([i]) => haengt(e, e.punkte[i]));
      if (enden.length === 2 && n === 2) { e.punkte = e.punkte.map((q) => P([...fn(q), ...q.slice(2)])); delete e.abschnitte; continue; }
      for (const [i] of enden) endeSetzen(e, i, fn(e.punkte[i]), enden.length === 2 && n === 3);
    } else if (e.typ === "gegenstand" && (KATALOG[e.art] || {}).inLeitung && rohre.some((r) => r.geschoss === e.geschoss && r.punkte.some((_, i) => i && lot(r.punkte[i - 1], r.punkte[i], e.p).d <= TOLERANZ))) anwenden(e, fn, opt.dreh, false);
    else if (e.typ === "text" && set.has(e.bezug)) { anwenden(e, fn, 0, false); mitAuto(e, fn); }
  }
  // Ein Gerät aus einer eingelesenen Datei kann ohne Leitung direkt auf einem Steigstrang sitzen. Rückt es weg, verbindet eine neue Leitung die beiden
  const amStrang = opt.loesen ? [] : bewegt.filter((e) => e.typ === "gegenstand" && e.anschluesse).flatMap((e) => anschluesse(e, M).flatMap((a, i) => { const s = p.elemente.find((x) => x.typ === "strang" && !set.has(x.id) && x.geschoss === e.geschoss && passt(x.medium, a.medium) && nahe(x.p, a.p)); return s && !vorher.some((x) => x.e.geschoss === e.geschoss && passt(x.e.medium, a.medium) && [x.alt[0], x.alt[x.alt.length - 1]].some((q) => nahe(q, a.p))) ? [{ e, i, s }] : []; }));
  nachziehen(p, vorher, set);
  for (const e of bewegt) { anwenden(e, fn, opt.dreh, opt.spiegel); if (e.typ === "text" && set.has(e.bezug)) mitAuto(e, fn); delete e.abschnitte; }
  if (opt.halten && !opt.loesen) for (const alt of rohre) endenHalten(p, p.elemente.find((e) => e.id === alt.id), alt.punkte, set, steht, senkrecht);
  aufstellen(senkrecht); if (!opt.loesen) { begradigen(p, vorher, set); ohneKehre(p, vorher, set); } mitgezogen(gezogen, set);
  for (const { e, i, s } of amStrang) { const a = anschluesse(e, M)[i]; if (!nahe(a.p, s.p)) p.elemente.push(neuesElement("leitung", { geschoss: e.geschoss, medium: a.medium, dn: a.dn, dnFest: true, z: a.p[2], punkte: knick(s.p, a.p, 2).map((q) => P([q[0], q[1], a.p[2]])) })); }
  return p;
}
export const istSchraeg = (a, b) => { const l = abstand(a, b); if (l < 0.02) return false; const w = Math.abs(((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) % 45); return Math.min(w, 45 - w) > 0.5; };
// Mitgezogene Leitungen, die dabei schräg geworden sind, wieder rechtwinklig legen: Der Abzweig rutscht auf der Hauptleitung mit, sonst kommt ein Bogen dazu
function begradigen(p, vorher, set) {
  for (const { e, alt } of vorher) {
    if (set.has(e.id) || alt.some((q, i) => i && istSchraeg(alt[i - 1], q)) || !e.punkte.some((q, i) => i && istSchraeg(e.punkte[i - 1], q))) continue;
    const haengt = (a, b) => p.elemente.some((x) => x !== e && x.geschoss === e.geschoss && (x.typ === "leitung" ? passt(x.medium, e.medium) && [x.punkte[0], x.punkte[x.punkte.length - 1]].some((q) => { const l = lot(a, b, q); return l.d <= TOLERANZ * 1.5 && !nahe(a, q) && !nahe(b, q); }) : x.typ === "gegenstand" && (KATALOG[x.art] || {}).inLeitung && lot(a, b, x.p).d <= TOLERANZ));
    for (const vorn of [true, false]) { // Ende auf einer Hauptleitung: dort entlangrutschen
      const l = vorn ? e.punkte : [...e.punkte].reverse(), q = l[0], j = l.findIndex((x) => abstand(x, q) > 1e-4), nb = l[j]; if (!nb || !istSchraeg(q, nb) || haengt(q, nb)) continue;
      const s = haupt(p, e, q, new Set()); if (!s) continue;
      const a = vorn ? alt : [...alt].reverse(), i = a.findIndex((x) => abstand(x, a[0]) > 1e-4), ziel = geraden(nb, richtung(a[0], a[i]), s.a, richtung(s.a, s.b));
      if (drauf(s, ziel) && abstand(ziel, nb) > 0.02) for (const x of l.slice(0, j)) { x[0] = rund(ziel[0]); x[1] = rund(ziel[1]); }
    }
    const neu = [e.punkte[0]];
    for (let i = 1; i < e.punkte.length; i++) {
      const a = e.punkte[i - 1], b = e.punkte[i];
      if (istSchraeg(a, b) && !haengt(a, b)) { // rechtwinklig, wo es geht in Verlängerung des Stücks davor
        const c = neu.length > 1 ? neu[neu.length - 2] : null, u = c && abstand(c, a) > 1e-4 ? richtung(c, a) : null, weg = knick(a, b, u ? (Math.abs(u[0]) > Math.abs(u[1]) ? 2 : 3) : 3);
        for (const m of weg.slice(1, -1)) neu.push(P([m[0], m[1], ...a.slice(2)]));
      }
      neu.push(b);
    }
    e.punkte = neu; delete e.abschnitte;
  }
}
// Abwasser läuft nie zurück: Macht eine mitgezogene Leitung dabei eine Spitzkehre, führt sie auf dem kürzesten Stück neu mit 45° weiter
function ohneKehre(p, vorher, set) {
  const steil = (l) => { let w = 0, u = null; for (let i = 1; i < l.length; i++) { if (abstand(l[i - 1], l[i]) < 1e-3) { if (Math.abs((l[i][2] ?? 0) - (l[i - 1][2] ?? 0)) > 0.03) u = null; continue; } const v = richtung(l[i - 1], l[i]); if (u) w = Math.max(w, (Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) * 180) / Math.PI); u = v; } return w; };
  for (const { e, alt } of vorher) {
    if (set.has(e.id) || MEDIEN[e.medium].gewerk !== "abwasser" || steil(e.punkte) < 100 || steil(alt) >= 100) continue;
    const l = e.punkte, fest = l.map((q, i) => i && i < l.length - 1 && p.elemente.some((x) => x !== e && x.geschoss === e.geschoss && (x.typ === "leitung" ? passt(x.medium, e.medium) && (nahe(x.punkte[0], q) || nahe(x.punkte[x.punkte.length - 1], q)) : x.typ === "gegenstand" && (KATALOG[x.art] || {}).inLeitung && nahe(x.p, q)))); let best = null;
    for (let n = 2; n < l.length && !best; n++) for (let i = 0; i + n < l.length; i++) {
      const j = i + n, innen = l.slice(i, j + 1); if (fest.slice(i + 1, j).some(Boolean) || innen.some((q, k) => k && abstand(innen[k - 1], q) < 1e-3)) continue;
      for (const v of [0, 1]) {
        const m = knick(l[i], l[j], v), ganz = m.reduce((s, q, k) => s + (k ? abstand(m[k - 1], q) : 0), 0), mitte = m.slice(1, -1).map((q) => P([q[0], q[1], ...(l[i].length > 2 && l[j].length > 2 ? [l[i][2] + ((l[j][2] - l[i][2]) * abstand(l[i], q)) / ganz] : [])])), neu = [...l.slice(0, i + 1), ...mitte, ...l.slice(j)], w = steil(neu);
        if (w < 100 && (!best || w < best.w - 1)) best = { neu, w };
      }
    }
    if (best) { e.punkte = best.neu; delete e.abschnitte; }
  }
}
const aufstellen = (senkrecht) => { for (const [e, z] of senkrecht) e.punkte = e.punkte.flatMap((q, i) => z[i].map((h) => (h == null ? [q[0], q[1]] : [q[0], q[1], h]))); };
// Liegt an q ein Anschluss oder Steigstrang, der nicht zur Auswahl gehört?
function feste(p, set) {
  const l = p.elemente.filter((e) => !set.has(e.id) && (e.typ === "strang" || e.typ === "gegenstand")).flatMap((e) => anschluesse(e, p.massstab).map((a) => ({ g: e.geschoss, m: a.medium, p: a.p })));
  return (e, q) => l.some((h) => h.g === e.geschoss && passt(h.m, e.medium) && nahe(h.p, q));
}
const richtung = (a, b) => { const l = abstand(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, kreuzMal = (u, v) => u[0] * v[1] - u[1] * v[0];
// Schnittpunkt der Geraden a + u·s und b + v·t, null bei (fast) gleicher Richtung
function geraden(a, u, b, v) { const n = kreuzMal(u, v); if (Math.abs(n) < 0.2) return null; const s = kreuzMal([b[0] - a[0], b[1] - a[1]], v) / n; return [a[0] + u[0] * s, a[1] + u[1] * s]; }
// Leitung, in deren Verlauf q liegt (nicht an deren Ende): { a, b } = die Strecke dort
function haupt(p, e, q, set) {
  for (const x of p.elemente) if (x !== e && x.typ === "leitung" && !set.has(x.id) && x.geschoss === e.geschoss && passt(x.medium, e.medium)) {
    const n = x.punkte.length; if (nahe(x.punkte[0], q) || nahe(x.punkte[n - 1], q)) continue;
    for (let i = 1; i < n; i++) if (abstand(x.punkte[i - 1], x.punkte[i]) > 1e-4 && lot(x.punkte[i - 1], x.punkte[i], q).d <= TOLERANZ * 1.5) return { a: x.punkte[i - 1], b: x.punkte[i] };
  }
  return null;
}
const drauf = (s, q) => q && lot(s.a, s.b, q).d < 1e-3;
// Verschobene Leitung: Enden, die an etwas Stehendem hingen, bleiben dort. Am Abzweig rutscht das Ende entlang, am Anschluss kommt ein Bogen dazu.
function endenHalten(p, e, alt, set, steht, senkrecht) {
  for (const i of [0, alt.length - 1]) {
    const q = alt[i], n = e.punkte.length, k = i ? n - 1 : 0, neu = e.punkte[k], fest = steht(e, q), s = !fest && haupt(p, e, q, set);
    if ((!fest && !s) || nahe(q, neu)) continue;
    const u = richtung(alt[i], alt[i ? i - 1 : 1]), rutscht = s && geraden(neu, u, s.a, richtung(s.a, s.b));
    if (drauf(s, rutscht)) { e.punkte[k] = P([...rutscht, ...neu.slice(2)]); continue; }
    const quer = kreuzMal(u, [neu[0] - q[0], neu[1] - q[1]]), z = senkrecht.get(e);
    if (Math.abs(quer) < 1e-6) { e.punkte[k] = P([q[0], q[1], ...neu.slice(2)]); continue; }
    e.punkte[k] = P([q[0] - u[1] * quer, q[1] + u[0] * quer, ...neu.slice(2)]); // seitlich versetzt weiter, dazwischen das neue Stück
    e.punkte.splice(i ? n : 0, 0, P([q[0], q[1], ...neu.slice(2)]));
    if (z) i ? z.splice(k, 0, [z[k][0]]) : z.splice(1, 0, [z[0][z[0].length - 1]]);
  }
  e.punkte = senkrecht.has(e) || e.punkte.length < 3 ? e.punkte : bereinigen(e.punkte);
}
// Eine gerade Strecke (Punkt i bis i + 1) quer verschieben: Die Nachbarstrecken werden länger oder kürzer, Abzweige, Einbauteile und
// Beschriftung kommen mit. An Anschlüssen und Strängen bleibt das Ende stehen, dort entsteht ein Bogen.
export function streckeSchieben(p, id, i, dx, dy) {
  const e = p.elemente.find((x) => x.id === id); if (!e || e.typ !== "leitung" || !e.punkte[i + 1] || abstand(e.punkte[i], e.punkte[i + 1]) < 1e-4) return p;
  const gezogen = vorDemZiehen(p), senkrecht = buendeln(p), z = senkrecht.get(e), set = new Set([id]), steht = feste(p, set); i = imBuendel(z, i);
  const pk = e.punkte, a = pk[i], b = pk[i + 1], u = richtung(a, b), n = [-u[1], u[0]], vorher = stand(p), halten = [];
  let t = dx * n[0] + dy * n[1]; if (Math.abs(t) < 5e-4) { aufstellen(senkrecht); return p; }
  // Wie bewegt sich der Punkt j? Weg je Meter Verschiebung, null = bleibt stehen und bekommt einen Bogen
  const weg = (j, nb) => {
    const q = pk[j], laengs = (v) => { const s = v[0] * n[0] + v[1] * n[1]; return Math.abs(s) < 0.2 ? null : [v[0] / s, v[1] / s]; };
    if (pk[nb]) return laengs(richtung(pk[nb], q));
    if (steht(e, q)) { halten.push(q); return null; }
    const s = haupt(p, e, q, set);
    if (s) { halten.push(q); const w = laengs(richtung(s.a, s.b)); return w && drauf(s, [q[0] + w[0] * t, q[1] + w[1] * t]) ? w : null; }
    const andere = p.elemente.filter((x) => x !== e && x.typ === "leitung" && x.geschoss === e.geschoss && passt(x.medium, e.medium)).flatMap((x) => { const m = x.punkte.length - 1; return [[0, 1], [m, m - 1]].filter(([k]) => nahe(x.punkte[k], q)).map(([, k]) => x.punkte[k]); });
    if (!andere.length) return n;
    for (const x of andere) { const w = laengs(richtung(x, q)); if (w && (w[0] * t + q[0] - x[0]) * (q[0] - x[0]) + (w[1] * t + q[1] - x[1]) * (q[1] - x[1]) > 0) return w; }
    return null;
  };
  const wa = weg(i, i - 1), wb = weg(i + 1, i + 2), l = abstand(a, b), va = wa || n, vb = wb || n, dl = (vb[0] - va[0]) * u[0] + (vb[1] - va[1]) * u[1];
  if (l + dl * t < 0.02) t = (0.02 - l) / dl; // sonst würde sich die Strecke umdrehen
  const A = P([a[0] + va[0] * t, a[1] + va[1] * t, ...a.slice(2)]), B = P([b[0] + vb[0] * t, b[1] + vb[1] * t, ...b.slice(2)]);
  e.punkte = [...pk.slice(0, i), ...(wa ? [A] : [a, A]), ...(wb ? [B] : [B, b]), ...pk.slice(i + 2)];
  vorher.find((x) => x.e === e).alt = [...pk.slice(0, i), ...(wa ? [a] : [a, a]), ...(wb ? [b] : [b, b]), ...pk.slice(i + 2)].map((q) => [...q]);
  if (z) { if (!wb) z.splice(i + 1, 0, [z[i + 1][0]]); if (!wa) z.splice(i + 1, 0, [z[i][z[i].length - 1]]); }
  nachziehen(p, vorher, new Set(), halten); aufstellen(senkrecht); mitgezogen(gezogen, set);
  if (e.punkte.length > 2) e.punkte = bereinigen(e.punkte);
  delete e.abschnitte; return p;
}
const stand = (p) => p.elemente.filter((e) => e.typ === "leitung").map((e) => ({ e, alt: e.punkte.map((q) => [...q]) }));
const imBuendel = (z, i) => { if (!z) return i; let k = 0, n = 0; while (k < z.length - 1 && n + z[k].length <= i) n += z[k++].length; return k; };
// Verformte Leitungen: Abzweige, Einbauteile (Ventile …) und Beschriftungen folgen
function nachziehen(p, vorher, fest, halten = []) {
  abzweigeNachziehen(vorher, fest, halten);
  for (const { e, alt } of vorher) {
    if (fest.has(e.id) || e.punkte.length !== alt.length || e.punkte.every((q, i) => abstand(q, alt[i]) < 1e-4)) continue;
    const neu = e.punkte, wo = (q) => { let best = null; for (let s = 1; s < alt.length; s++) { if (abstand(alt[s - 1], alt[s]) < 1e-4) continue; const l = lot(alt[s - 1], alt[s], q); if (!best || l.d < best.d) best = { ...l, s }; } return best; };
    for (const x of p.elemente) {
      if (x.geschoss !== e.geschoss || fest.has(x.id)) continue;
      if (x.typ === "gegenstand" && (KATALOG[x.art] || {}).inLeitung) {
        const w = wo(x.p); if (!w || w.d > TOLERANZ) continue;
        const g = (a, b) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
        x.p = P([...lot(neu[w.s - 1], neu[w.s], x.p).p, ...x.p.slice(2)]); x.drehung = rund((((x.drehung || 0) + g(neu[w.s - 1], neu[w.s]) - g(alt[w.s - 1], alt[w.s])) % 360 + 360) % 360, 2);
      } else if (x.typ === "text" && x.bezug === e.id && x.p) {
        const w = wo(x.ziel || x.p); if (!w) continue;
        const f = lot(neu[w.s - 1], neu[w.s], w.p).p, d = [f[0] - w.p[0], f[1] - w.p[1]], fn = (q) => [q[0] + d[0], q[1] + d[1]];
        if (Math.hypot(...d) > 1e-4) { anwenden(x, fn, 0, false); mitAuto(x, fn); }
      }
    }
  }
}
// Senkrechte Stücke (gleiches x, y, andere Höhe) zählen beim Bewegen als ein Punkt. Liefert je Leitung die Höhen der Punkte.
function buendeln(p) {
  const aus = new Map();
  for (const e of p.elemente) {
    if (e.typ !== "leitung" || !e.punkte.some((q, i) => i && abstand(q, e.punkte[i - 1]) < 1e-4)) continue;
    const pts = [], z = [];
    for (const q of e.punkte) { const n = pts.length - 1; if (n >= 0 && abstand(pts[n], q) < 1e-4) z[n].push(q[2]); else { pts.push([...q]); z.push([q[2]]); } }
    if (pts.length < 2) continue; // rein senkrecht: beide Punkte gehen als Enden mit
    e.punkte = pts; aus.set(e, z);
  }
  return aus;
}
// Setzt ein Leitungsende um und nimmt den Nachbarpunkt quer mit, damit die Leitung gerade bleibt
function endeSetzen(e, i, z, nurEnde = false) {
  const n = e.punkte.length, vor = i ? -1 : 1, j = i + vor, k = j + vor, q = e.punkte[i], nb = e.punkte[j];
  if (n > 2 && !nurEnde) {
    const l = abstand(q, nb) || 1, u = [(nb[0] - q[0]) / l, (nb[1] - q[1]) / l], d = [z[0] - q[0], z[1] - q[1]], w = d[0] * u[0] + d[1] * u[1], quer = [d[0] - u[0] * w, d[1] - u[1] * w];
    const r = e.punkte[k], v = [r[0] - nb[0], r[1] - nb[1]], vl = Math.hypot(...v) || 1, sin = Math.abs(u[0] * v[1] - u[1] * v[0]) / vl;
    if (sin > 0.3 && Math.hypot(...quer) > 1e-6) { // entlang der nächsten Strecke schieben
      const nq = [-u[1], u[0]], t = (quer[0] * nq[0] + quer[1] * nq[1]) / ((v[0] * nq[0] + v[1] * nq[1]) / vl);
      e.punkte[j] = P([nb[0] + (v[0] / vl) * t, nb[1] + (v[1] / vl) * t, ...nb.slice(2)]);
    }
  }
  e.punkte[i] = P([...z, ...q.slice(2)]); delete e.abschnitte;
}
// Hat sich eine Leitung mitgezogen verformt, bleiben ihre Abzweige daran hängen (auch über mehrere Leitungen hinweg)
function abzweigeNachziehen(vorher, fest, halten = []) {
  const anders = ({ e, alt }) => e.punkte.some((q, i) => !nahe(q, alt[i])), reihe = vorher.filter((x) => !fest.has(x.e.id) && anders(x)), fertig = new Set(reihe);
  while (reihe.length) {
    const h = reihe.shift(), neu = h.e.punkte;
    for (const x of vorher) {
      if (x === h || fertig.has(x) || fest.has(x.e.id) || x.e.geschoss !== h.e.geschoss || !passt(x.e.medium, h.e.medium)) continue;
      for (const i of [0, x.alt.length - 1]) {
        const q = x.alt[i], ecken = h.alt.flatMap((a, k) => (nahe(a, q) ? [k] : [])), ecke = ecken.find((k) => nahe(neu[k], h.alt[k])) ?? ecken[0] ?? -1;
        if (halten.some((f) => nahe(f, q))) continue;
        let ziel = ecke >= 0 ? neu[ecke] : null;
        if (!ziel) for (let s = 1; s < h.alt.length && !ziel; s++) if (lot(h.alt[s - 1], h.alt[s], q).d <= TOLERANZ * 1.5) {
          if (abstand(h.alt[s - 1], h.alt[s]) < 1e-4) continue;
          const l = lot(neu[s - 1], neu[s], q), g = geraden(q, richtung(q, x.alt[i ? i - 1 : 1]), neu[s - 1], richtung(neu[s - 1], neu[s])); // am liebsten in seiner eigenen Richtung länger oder kürzer
          ziel = drauf({ a: neu[s - 1], b: neu[s] }, g) ? g : [neu[s - 1][0] + (neu[s][0] - neu[s - 1][0]) * l.t, neu[s - 1][1] + (neu[s][1] - neu[s - 1][1]) * l.t];
        }
        if (ziel && !nahe(ziel, q)) { endeSetzen(x.e, i, ziel.slice(0, 2)); if (!fertig.has(x)) { fertig.add(x); reihe.push(x); } }
      }
    }
  }
}
export const verschieben = (p, ids, dx, dy, opt) => transformieren(p, ids, (q) => [q[0] + dx, q[1] + dy], { halten: true, ...opt });
export function drehen(p, ids, grad, um) {
  const c = um || schwerpunkt(p, ids), w = (grad * Math.PI) / 180, C = Math.cos(w), S = Math.sin(w);
  return transformieren(p, ids, (q) => { const x = q[0] - c[0], y = q[1] - c[1]; return [c[0] + x * C - y * S, c[1] + x * S + y * C]; }, { dreh: grad });
}
export function spiegeln(p, ids) { const c = schwerpunkt(p, ids); return transformieren(p, ids, (q) => [2 * c[0] - q[0], q[1]], { spiegel: true }); }
export function schwerpunkt(p, ids) {
  const l = p.elemente.filter((e) => ids.has ? ids.has(e.id) : ids.includes(e.id));
  if (l.length === 1 && l[0].p) return l[0].p;
  const q = l.flatMap((e) => (e.p ? [e.p] : e.punkte || e.umriss || (e.a ? [e.a, e.b] : [])));
  if (!q.length) return [0, 0];
  const x = q.map((a) => a[0]), y = q.map((a) => a[1]);
  return [rund((Math.min(...x) + Math.max(...x)) / 2), rund((Math.min(...y) + Math.max(...y)) / 2)];
}
// Leitung mit Höhen anheben oder absenken. Senkrechte Stücke an den Enden behalten ihren Anschluss.
export function hoeheAendern(p, id, dz) {
  const e = p.elemente.find((x) => x.id === id); if (!e || e.typ !== "leitung") return p;
  const l = e.punkte, n = l.length, fest = (i, j) => n > 2 && abstand(l[i], l[j]) < 1e-4;
  const a = fest(0, 1), b = fest(n - 1, n - 2);
  e.punkte = l.map((q, i) => (q[2] == null || (i === 0 && a) || (i === n - 1 && b) ? q : [q[0], q[1], rund(q[2] + dz)]));
  delete e.abschnitte; return p;
}
// Einen einzelnen Punkt (Griff) versetzen. Bei Leitungen kommen Abzweige und angehängte Leitungen mit, außer mit opt.loesen.
export function punktSetzen(p, id, feld, i, q, opt = {}) {
  const e = p.elemente.find((x) => x.id === id); if (!e) return p;
  if (e.typ !== "leitung") { if (i == null) e[feld] = P(q); else e[feld][i] = P([q[0], q[1], ...e[feld][i].slice(2)]); return p; }
  const gezogen = vorDemZiehen(p), senkrecht = buendeln(p), z = senkrecht.get(e), n = e.punkte.length, lotrecht = !z && n > 1 && e.punkte.every((k) => abstand(k, e.punkte[0]) < 1e-4), k = imBuendel(z, i), alt = [...e.punkte[k]], vorher = opt.loesen ? null : stand(p), set = new Set([id]);
  const halten = (k === 0 || k === n - 1) && (feste(p, set)(e, alt) || haupt(p, e, alt, set)) ? [alt] : []; // was am Anschluss oder an der Hauptleitung hängt, bleibt dort
  for (const j of lotrecht ? e.punkte.keys() : [k]) e.punkte[j] = P([q[0], q[1], ...e.punkte[j].slice(2)]); // senkrechtes Stück bleibt senkrecht
  if (vorher) nachziehen(p, vorher, new Set(), halten);
  aufstellen(senkrecht); mitgezogen(gezogen, set);
  if (e.punkte.length > 2) e.punkte = bereinigen(e.punkte);
  delete e.abschnitte; return p;
}
export function loeschen(p, ids) {
  const set = new Set(ids), weg = new Set();
  for (const e of p.elemente) if (set.has(e.id) || (e.bezug && set.has(e.bezug)) || (e.wand && set.has(e.wand)) || (e.typ === "heizkreis" && (set.has(e.raum) || set.has(e.verteiler)))) weg.add(e.id);
  p.elemente = p.elemente.filter((e) => !weg.has(e.id));
  return weg.size;
}
// Kopie der Auswahl (auch in ein anderes Geschoss). Liefert die neuen Ids. Stränge bekommen eine neue Nummer, außer beim Geschosswechsel.
export function kopieren(p, elemente, dx = 0, dy = 0, gid = null) {
  const karte = new Map(), neu = [], nummern = new Map();
  if (!gid) elemente = mitStrang(p, elemente);
  for (const e of elemente) {
    const k = JSON.parse(JSON.stringify(e)); k.id = neueId(); karte.set(e.id, k.id); for (const x of ["abschnitte", "dnBerechnet", "berechnet", "lagen", "textLagen"]) delete k[x];
    if (gid) k.geschoss = gid;
    if (k.typ === "strang" && (!gid || gid === e.geschoss)) { if (!nummern.has(e.strang)) nummern.set(e.strang, naechsterStrang(p, e.medium, [...nummern.values()])); k.strang = nummern.get(e.strang); }
    const fn = (q) => [q[0] + dx, q[1] + dy]; anwenden(k, fn); if (k.typ === "text") mitAuto(k, fn); if (k.spur) k.spur = P(fn(k.spur)); neu.push(k);
  }
  for (const k of neu) { if (k.bezug) { if (karte.has(k.bezug)) k.bezug = karte.get(k.bezug); else if (gid) { k.text = textInhalt(p, k); k.vorlage = ""; k.bezug = null; } } if (k.wand) { if (!karte.has(k.wand)) k.weg = true; else k.wand = karte.get(k.wand); } }
  const ok = neu.filter((k) => !k.weg); p.elemente.push(...ok);
  return ok.map((k) => k.id);
}

// Ein Steigstrang ist ein Rohr durchs ganze Haus: Teile in den anderen Geschossen an derselben Stelle kommen mit (samt Beschriftung)
function mitStrang(p, elemente) {
  const da = new Set(elemente.map((e) => e.id)), mehr = [];
  for (const e of elemente) if (e.typ === "strang") for (const x of p.elemente) if (x.typ === "strang" && x.strang === e.strang && !da.has(x.id) && nahe(x.p, e.p)) { da.add(x.id); mehr.push(x, ...p.elemente.filter((t) => t.bezug === x.id && !da.has(t.id) && da.add(t.id))); }
  return [...elemente, ...mehr];
}

// --- Geschoss übertragen --------------------------------------------------------------
// Gleiche Geschosse nur einmal planen: Inhalt von „von“ in die Geschosse „nach“. was: Teilmenge von UEBERTRAGEN, ersetzen: dort vorher leeren.
// Steigstränge, die es dort schon gibt, bleiben. → { neu: Anzahl, doppelt: Anzahl schon vorhandener, ausgelassener Teile }
export const UEBERTRAGEN = { gegenstand: "Gegenstände", leitung: "Leitungen", strang: "Steigstränge", text: "Beschriftungen", mass: "Maßketten", bereich: "Schächte und Bereiche", linie: "Linien" };
export function geschossUebertragen(p, von, nach, was = Object.keys(UEBERTRAGEN), opt = {}) {
  const typen = new Set(was.filter((t) => UEBERTRAGEN[t])), erg = { neu: 0, doppelt: 0 }, quelle = p.elemente.filter((e) => e.geschoss === von && typen.has(e.typ));
  const ort = (e) => JSON.stringify([e.typ, e.art, e.medium, e.p, e.punkte, e.umriss, e.bezug ? null : e.text]);
  for (const gid of nach) {
    if (gid === von || !geschoss(p, gid)) continue;
    if (opt.ersetzen) loeschen(p, p.elemente.filter((e) => e.geschoss === gid && typen.has(e.typ) && e.typ !== "strang").map((e) => e.id));
    const dort = p.elemente.filter((e) => e.geschoss === gid), da = new Set(dort.map(ort)), straenge = new Set(dort.filter((e) => e.typ === "strang").map((e) => e.strang)), weg = new Set();
    for (const e of quelle) if (e.typ === "strang" ? straenge.has(e.strang) : da.has(ort(e)) && !e.bezug) weg.add(e.id);
    const nimm = quelle.filter((e) => !weg.has(e.id) && !(e.bezug && (weg.has(e.bezug) || !quelle.some((x) => x.id === e.bezug))));
    erg.doppelt += weg.size; erg.neu += kopieren(p, nimm, 0, 0, gid).length;
  }
  return erg;
}

// --- Steigstränge ------------------------------------------------------------------
export function naechsterStrang(p, medium, mehr = []) {
  const kurz = medium === "lu" ? "LÜ" : MEDIEN[medium].kurz, da = new Set([...p.elemente.filter((e) => e.typ === "strang").map((e) => e.strang), ...mehr]);
  for (let i = 1; ; i++) if (!da.has(kurz + " " + i)) return kurz + " " + i;
}
// Strang in weitere Geschosse übernehmen: ziele = [{ geschoss, pfeil }]
export function strangUebernehmen(p, id, ziele) {
  const e = p.elemente.find((x) => x.id === id), neu = [];
  for (const z of ziele) {
    const da = p.elemente.find((x) => x.typ === "strang" && x.strang === e.strang && x.geschoss === z.geschoss);
    if (da) { da.pfeil = z.pfeil; continue; }
    const k = neuesElement("strang", { geschoss: z.geschoss, medium: e.medium, layer: e.layer, strang: e.strang, p: [e.p[0], e.p[1]], dn: e.dn, pfeil: z.pfeil, ...(e.rohrart ? { rohrart: e.rohrart } : {}) });
    p.elemente.push(k); neu.push(k.id);
    autoBeschriften(p, k.geschoss, { ids: [k.id] });
  }
  return neu;
}
// Vorschlag je Geschoss: zwischen den Enden „geht durch“, oben und unten passend
export function strangVorschlaege(p, e) {
  const l = geschosseSortiert(p), i = l.findIndex((g) => g.id === e.geschoss), aus = [];
  let pf = e.pfeil;
  for (let k = i + 1; k < l.length; k++) { pf = pfeilVorschlag(pf, "oben"); const da = strangVerlauf(p, e.strang).find((x) => x.geschoss === l[k].id); aus.push({ geschoss: l[k].id, pfeil: da ? da.pfeil : pf, da: !!da }); }
  pf = e.pfeil;
  for (let k = i - 1; k >= 0; k--) { pf = pfeilVorschlag(pf, "unten"); const da = strangVerlauf(p, e.strang).find((x) => x.geschoss === l[k].id); aus.unshift({ geschoss: l[k].id, pfeil: da ? da.pfeil : pf, da: !!da }); }
  return aus;
}

// --- Automatisch beschriften --------------------------------------------------------
// Jede Leitung (längste gerade Strecke), jeder Strang, die noch keine Beschriftung haben. Weicht vorhandenen Texten aus.
// Was, wie groß und mit welchem Text: Beschriftungsstil (stile.js). opt: { ids: nur diese, alle: auch dort, wo der Text von Hand gelöscht wurde, alteIds: Map Bauteil → Id des Textes,
// immer: auch wenn der Stil das abschaltet, vorlagen: { typ: eigene Vorlage }, weit: so viele mm darf der Text wegrücken (weicht dann auch Maßketten aus) }
export const STANDARDVORLAGEN = ["{kurz} DN {dn}  {gefaelle}", "{kurz} DN {dn}", "{strang}  DN {dn}"];
export function autoBeschriften(p, gid, opt = {}) {
  const nur = opt.ids ? new Set(opt.ids) : null, mm = p.massstab / 1000, stil = stilVon(p), hat = new Set(p.elemente.filter((e) => e.typ === "text" && e.bezug).map((e) => e.bezug));
  const sicht = new Set(p.layer.filter((l) => l.sichtbar).map((l) => l.id)), kasten = [], texte = [], neu = []; // texte zählen beim Ausweichen doppelt
  const box = (x, y, w, len, hh) => { const c = Math.abs(Math.cos((w * Math.PI) / 180)), s = Math.abs(Math.sin((w * Math.PI) / 180)); const bx = (len * c + hh * s) / 2, by = (len * s + hh * c) / 2; return [x - bx, y - by, x + bx, y + by]; };
  for (const t of szene(p, gid)) if (t.t) texte.push(box(t.x, t.y, t.w, breite(t.t, t.h / 0.72) + 0.8 * mm, t.h * 1.2));
  for (const e of p.elemente) if (e.geschoss === gid && e.typ === "gegenstand") { // nicht über Gegenstände schreiben
    const q = gegenstandEcken(e), x = q.map((r) => r[0]), y = q.map((r) => r[1]);
    kasten.push([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]);
  }
  for (const e of p.elemente) if (e.geschoss === gid && e.typ === "strang") { const r = 1.8 * mm * stil.symbol; kasten.push([e.p[0] - r, e.p[1] - r, e.p[0] + r, e.p[1] + r]); }
  const waende = p.elemente.filter((e) => e.geschoss === gid && e.typ === "wand");
  const strecken = [...p.elemente.filter((e) => e.geschoss === gid && e.typ === "leitung").flatMap((e) => e.punkte.slice(1).map((q, i) => [e.punkte[i], q])),
    ...waende.flatMap((w) => { const u = wandUmriss(w, waende); return u.map((q, i) => [q, u[(i + 1) % 4]]); }),
    ...(opt.weit ? p.elemente.filter((e) => e.geschoss === gid && e.typ === "mass").flatMap((e) => { const k = massLage(e).punkte; return [[k[0].p, k[k.length - 1].p], ...k.map((x) => [x.q, x.p])]; }) : [])];
  const beruehrt = (k, c) => k[0] < c[2] && k[2] > c[0] && k[1] < c[3] && k[3] > c[1];
  // Zählt, was ein Text an dieser Stelle verdeckt. Hört auf, sobald es nicht mehr besser als „grenze“ werden kann (läuft in FreeCAD tausendfach).
  const stoert = (c, n, grenze) => {
    for (const k of texte) if (beruehrt(k, c) && (n += 6) >= grenze) return n;
    for (const k of kasten) if (beruehrt(k, c) && (n += 2) >= grenze) return n;
    for (const s of strecken) { const u = s[0], v = s[1]; if ((u[0] > c[0] || v[0] > c[0]) && (u[0] < c[2] || v[0] < c[2]) && (u[1] > c[1] || v[1] > c[1]) && (u[1] < c[3] || v[1] < c[3]) && schneidetBox(u, v, c) && (n += 1) >= grenze) return n; }
    return n;
  };
  const linieStoert = (q, z, n, grenze) => {
    const x0 = Math.min(q[0], z[0]), x1 = Math.max(q[0], z[0]), y0 = Math.min(q[1], z[1]), y1 = Math.max(q[1], z[1]);
    for (const k of texte) if (k[0] < x1 && k[2] > x0 && k[1] < y1 && k[3] > y0 && !(q[0] >= k[0] && q[0] <= k[2] && q[1] >= k[1] && q[1] <= k[3]) && schneidetBox(q, z, k) && (n += 1.5) >= grenze) return n;
    for (const s of strecken) { const u = s[0], v = s[1]; if ((u[0] > x0 || v[0] > x0) && (u[0] < x1 || v[0] < x1) && (u[1] > y0 || v[1] > y0) && (u[1] < y1 || v[1] < y1) && kreuzen(q, z, u, v) && (n += 0.3) >= grenze) return n; }
    return n;
  };
  const nachId = new Map(p.elemente.map((e) => [e.id, e]));
  // stellen: direkt an der Leitung. punkte: von dort aus geht eine Hinweislinie ins Freie, wenn es an der Leitung zu eng ist
  const rein = (e, stellen, punkte) => {
    const vorlage = (opt.vorlagen || {})[e.typ] || stil[e.typ].vorlage, h = opt.hoehe || stil[e.typ].hoehe;
    const probe = neuesElement("text", { geschoss: gid, bezug: e.id, vorlage, hoehe: h, p: [0, 0] });
    let best = null;
    const nimm = (s, n, c) => { if (!best || n < best.n) best = { ...s, b: c, n }; };
    let hoch = h * mm * 1.2; // bei mehreren Zeilen entsprechend höher
    const laenge = (q) => { probe.p = q; probe.ziel = null; const z = textInhalt(p, probe, nachId).split("\n"); hoch = h * mm * (1.2 + (z.length - 1) * 1.45); return Math.max(...z.map((t) => breite(t, (h * mm) / 0.72))) + 0.8 * mm; };
    for (const s of stellen) { const len = laenge(s.p), c = box(s.p[0], s.p[1], s.w, len, hoch), n = stoert(c, (s.malus || 0) + (s.l && len > s.l ? 1.5 : 0), best ? best.n : Infinity); nimm(s, n, c); if (n <= (s.malus || 0)) break; }
    const len = new Map(); // die Hinweislinie zeigt auf q, davon hängt der Text ab (Nennweite an dieser Stelle)
    for (let r = 7; best && r <= (opt.weit || 31) && best.n > 0.8 + r * 0.05; r += 4) for (const q of punkte) for (let g = 0; g < 12; g++) {
      const w = (g * Math.PI) / 6 + 0.26, s = { p: [q[0] + Math.cos(w) * r * 1.5 * mm, q[1] + Math.sin(w) * r * mm], w: 0, ziel: q }, grund = 0.8 + r * 0.05;
      if (grund >= best.n) break;
      if (!len.has(q)) len.set(q, laenge(q));
      const c = box(s.p[0], s.p[1], 0, len.get(q), hoch);
      if (q[0] > c[0] && q[0] < c[2] && q[1] > c[1] && q[1] < c[3]) continue;
      const n = stoert(c, grund, best.n); if (n < best.n) nimm(s, linieStoert(q, s.p, n, best.n), c);
    }
    if (!best) return;
    const t = neuesElement("text", { geschoss: gid, bezug: e.id, vorlage, hoehe: h, p: P(best.p), drehung: best.w, auto: { p: P(best.p), vorlage }, ...(opt.alteIds && opt.alteIds.has(e.id) ? { id: opt.alteIds.get(e.id) } : {}), ...(best.ziel ? { ziel: P(best.ziel) } : {}) });
    p.elemente.push(t); texte.push(best.b); neu.push(t.id);
    if (best.ziel) strecken.push([best.ziel, best.p]);
  };
  // Stränge am Schacht stehen dicht beieinander: Ihre Texte kommen als Liste daneben, sonst drängen sie sich rundherum und liegen auf den Hinweislinien
  const schachtliste = (l) => {
    const h = opt.hoehe || stil.strang.hoehe, vorlage = (opt.vorlagen || {}).strang || stil.strang.vorlage, probe = neuesElement("text", { geschoss: gid, vorlage, hoehe: h, p: [0, 0] });
    const lang = l.map((e) => breite(textInhalt(p, { ...probe, bezug: e.id }, nachId), (h * mm) / 0.72) + 0.8 * mm), bx = Math.max(...lang), zeile = h * mm * 1.7, by = zeile * l.length;
    const xs = l.map((e) => e.p[0]), ys = l.map((e) => e.p[1]), rand = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const folgen = [[0, 1], [0, -1], [1, -1]].map(([i, v]) => l.map((e, n) => ({ e, len: lang[n] })).sort((a, b) => v * (a.e.p[i] - b.e.p[i])));
    let best = null;
    for (let r = 6; r <= (opt.weit || 31); r += 4) for (const s of [1, -1]) for (let k = -4; k <= 4; k++) {
      const m = [s > 0 ? rand[2] + r * mm + bx / 2 : rand[0] - r * mm - bx / 2, (rand[1] + rand[3]) / 2 + (k * by) / 4], grund = r * 0.05 + Math.abs(k) * 0.1, platz = 4; // so viel darf die Liste selbst verdecken
      const n = stoert([m[0] - bx / 2, m[1] - by / 2, m[0] + bx / 2, m[1] + by / 2], grund, platz); if (n >= platz) continue;
      const grenze = best ? best.n : platz + 2 * l.length; // die Hinweislinien kreuzen am Schacht immer ein paar Rohre
      for (const folge of folgen) {
        // linksbündig zum Schacht hin, so sind die Hinweislinien kurz
        const x = folge.map((z, i) => ({ ...z, p: [m[0] - (s * (bx - z.len)) / 2, m[1] + by / 2 - (i + 0.5) * zeile] })); let q = n;
        x.forEach((u, i) => x.forEach((v, j) => { if (i === j) return; if (i < j && kreuzen(u.e.p, u.p, v.e.p, v.p)) q += 4; if (schneidetBox(u.e.p, [u.p[0] - (s * u.len) / 2, u.p[1]], box(v.p[0], v.p[1], 0, v.len, h * mm * 1.2))) q += 4; }));
        for (const u of x) if (q < grenze) q = linieStoert(u.e.p, [u.p[0] - (s * u.len) / 2, u.p[1]], q, Infinity);
        if (q < (best ? best.n : grenze)) best = { n: q, x };
      }
    }
    if (!best) return false;
    for (const u of best.x) {
      const t = neuesElement("text", { geschoss: gid, bezug: u.e.id, vorlage, hoehe: h, p: P(u.p), drehung: 0, auto: { p: P(u.p), vorlage }, ziel: P(u.e.p), ...(opt.alteIds && opt.alteIds.has(u.e.id) ? { id: opt.alteIds.get(u.e.id) } : {}) });
      p.elemente.push(t); neu.push(t.id); hat.add(u.e.id); texte.push(box(u.p[0], u.p[1], 0, u.len, h * mm * 1.2)); strecken.push([u.e.p, u.p]); if (opt.alle) delete u.e.ohneText;
    }
    return true;
  };
  if (opt.immer || stil.strang.an) {
    let offen = p.elemente.filter((e) => e.typ === "strang" && e.geschoss === gid && sicht.has(e.layer) && !hat.has(e.id) && (nur ? nur.has(e.id) : !e.ohneText || opt.alle));
    while (offen.length) { const l = [offen.shift()]; for (const e of l) { const nah = offen.filter((x) => abstand(x.p, e.p) < 0.35); l.push(...nah); offen = offen.filter((x) => !nah.includes(x)); } if (l.length > 3) schachtliste(l); }
  }
  // Erst die mit wenig Ausweichplatz: Stränge, dann kurze Leitungen
  const laengste = (e) => (e.typ === "leitung" ? Math.max(...e.punkte.slice(1).map((q, i) => abstand(e.punkte[i], q))) : 0);
  for (const e of p.elemente.filter((x) => ["strang", "leitung", "gegenstand", "durchbruch"].includes(x.typ) && (opt.immer || stil[x.typ].an)).sort((x, y) => laengste(x) - laengste(y))) {
    if (e.geschoss !== gid || !sicht.has(e.layer) || hat.has(e.id) || (nur ? !nur.has(e.id) : e.ohneText && !opt.alle)) continue;
    if (opt.alle) delete e.ohneText;
    const h = opt.hoehe || stil[e.typ].hoehe;
    if (e.typ === "leitung") {
      const st = e.punkte.slice(1).map((b, i) => ({ a: e.punkte[i], b, l: abstand(e.punkte[i], b) })).sort((x, y) => y.l - x.l);
      if (!st.length || st[0].l < (opt.min ?? stil.leitung.min * mm)) continue;
      const stellen = st.slice(0, 3).flatMap((s, r) => [0.5, 0.3, 0.7, 0.15, 0.85].flatMap((f, fi) => [1, -1].map((v, vi) => {
        const w = leseWinkel((Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) * 180) / Math.PI), n = [-Math.sin((w * Math.PI) / 180), Math.cos((w * Math.PI) / 180)], d = v * h * mm * 0.95;
        return { p: [s.a[0] + (s.b[0] - s.a[0]) * f + n[0] * d, s.a[1] + (s.b[1] - s.a[1]) * f + n[1] * d], w: rund(w, 1), l: s.l, malus: r * 0.6 + fi * 0.1 + vi * 0.05 }; })));
      rein(e, stellen, st.slice(0, 2).flatMap((s) => [0.5, 0.25, 0.75].map((f) => [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f])));
    } else if (e.typ === "strang") {
      const k = (mm * h) / 2.5; rein(e, [[11, -3.2], [-11, 3.2], [11, 0.5], [-12, -8], [12, 9.5]].map(([x, y], i) => ({ p: [e.p[0] + x * k, e.p[1] + y * k], w: 0, malus: i * 0.1 })), [e.p]);
    } else if (e.typ === "durchbruch") {
      const q = inWand(e) ? e.p : [e.p[0] + e.breite / 2, e.p[1] + e.hoehe / 2], k = (mm * h) / 2.5; rein(e, [[13, 9], [-13, 9], [13, -9], [-13, -9]].map(([x, y], i) => ({ p: [q[0] + x * k, q[1] + y * k], w: 0, ziel: q, malus: i * 0.1 })), [q]);
    } else if (!(KATALOG[e.art] || {}).papier) { // Gegenstand: davor in den Raum, sonst mit Hinweislinie
      const k = eintrag(e), t = k.tiefe || 0.3, m = insWelt(e, [0, t / 2]), q = insWelt(e, [0, t]), l = abstand(q, m) || 1;
      rein(e, [1.8, 3.2, 5].map((d, i) => ({ p: [q[0] + ((q[0] - m[0]) / l) * d * h * mm, q[1] + ((q[1] - m[1]) / l) * d * h * mm], w: 0, malus: i * 0.1 })), [m]);
    }
  }
  return neu;
}
// Raumtexte (Name, Fläche …) dorthin rücken, wo keine Leitung, Tür oder Einrichtung darunter liegt. Setzt raum.textLage, von Hand gesetzte bleiben.
export function raumtexteSetzen(p, gid) {
  const mm = p.massstab / 1000, alle = szene(p, gid), raeume = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid && !e.textLage), typ = new Map(p.elemente.map((e) => [e.id, e.typ]));
  const kasten = (t) => { const b = breite(t.t, t.h / 0.72) / 2 + 0.6 * mm, h = t.h * 0.7, s = Math.abs(Math.sin(((t.w || 0) * Math.PI) / 180)) > 0.7; return s ? [t.x - h, t.y - b, t.x + h, t.y + b] : [t.x - b, t.y - h, t.x + b, t.y + h]; };
  const strecken = alle.filter((t) => t.p && t.p.length > 1 && !["raum", "bereich", "mass"].includes(typ.get(t.e))).flatMap((t) => { const g = ["leitung", "strang"].includes(typ.get(t.e)) ? 3 : 1; return t.p.map((q, i) => [q, t.p[i + 1] || (t.zu ? t.p[0] : q), g]); });
  const andere = alle.filter((t) => t.t && typ.get(t.e) !== "raum").map(kasten);
  for (const r of raeume) {
    const eigene = alle.filter((t) => t.t && t.e === r.id).map(kasten); if (!eigene.length) continue;
    const k = [0, 1].map((i) => Math.min(...eigene.map((c) => c[i]))).concat([2, 3].map((i) => Math.max(...eigene.map((c) => c[i])))), m = [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2], b = (k[2] - k[0]) / 2, h = (k[3] - k[1]) / 2;
    const X = r.umriss.map((q) => q[0]), Y = r.umriss.map((q) => q[1]), x0 = Math.min(...X) + b, x1 = Math.max(...X) - b, y0 = Math.min(...Y) + h, y1 = Math.max(...Y) - h;
    const nah = strecken.filter(([u, v]) => Math.max(u[0], v[0]) > x0 - 2 * b && Math.min(u[0], v[0]) < x1 + 2 * b && Math.max(u[1], v[1]) > y0 - 2 * h && Math.min(u[1], v[1]) < y1 + 2 * h);
    const preis = (q) => { const c = [q[0] - b, q[1] - h, q[0] + b, q[1] + h], ecken = [[c[0], c[1]], [c[2], c[1]], [c[2], c[3]], [c[0], c[3]]];
      return nah.reduce((s, [u, v, g]) => s + (schneidetBox(u, v, c) ? g : 0), 0) + andere.filter((a) => a[0] < c[2] && a[2] > c[0] && a[1] < c[3] && a[3] > c[1]).length * 4 + ecken.filter((e) => !imUmriss(r.umriss, e)).length * 5 + abstand(q, m) / (40 * mm); };
    let best = { q: m, n: preis(m) };
    if (best.n > 0.9 && x1 > x0 && y1 > y0) for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const q = [x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * j) / 8], n = preis(q); if (n < best.n - 0.5 || (n < best.n && best.q !== m)) best = { q, n }; }
    if (best.q !== m) r.textLage = P(best.q);
  }
}
function kreuzen(a, b, c, d) { // ohne Berührung an den Enden
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9;
}
function schneidetBox(a, b, k) {
  let t0 = 0, t1 = 1; const d = [b[0] - a[0], b[1] - a[1]];
  for (const [q, r] of [[-d[0], a[0] - k[0]], [d[0], k[2] - a[0]], [-d[1], a[1] - k[1]], [d[1], k[3] - a[1]]]) { if (Math.abs(q) < 1e-12) { if (r < 0) return false; } else { const t = r / q; if (q < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); if (t0 > t1) return false; } }
  return true;
}

const gegenstandEcken = (e) => { const k = eintrag(e), b = e.breite || k.breite || 0.3, t = k.tiefe || 0.3; return [[-b / 2, 0], [b / 2, 0], [b / 2, t], [-b / 2, t]].map((x) => insWelt(e, x)); };
// --- Automatische Maßketten ------------------------------------------------------------
// Außenmaße: je Seite eine Kette mit Öffnungen/Wandecken und davor das Gesamtmaß
export function autoMasse(p, gid, seiten = ["unten", "links"]) {
  const mm = p.massstab / 1000, st = stilVon(p).mass, waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid);
  if (!waende.length) return [];
  const ecken = waende.flatMap((w) => wandUmriss(w, waende)), xs = ecken.map((q) => q[0]), ys = ecken.map((q) => q[1]);
  const B = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], neu = [];
  p.elemente = p.elemente.filter((e) => !(e.typ === "mass" && e.geschoss === gid && e.auto && seiten.includes(e.auto)));
  const draussen = p.elemente.filter((e) => e.typ === "gegenstand" && e.geschoss === gid).map((e) => gegenstandEcken(e)).filter((q) => q.some((r) => r[0] < B[0] || r[1] < B[1] || r[0] > B[2] || r[1] > B[3]));
  for (const s of seiten) {
    const quer = s === "unten" || s === "oben" ? 1 : 0, laengs = 1 - quer, kante = { unten: B[1], oben: B[3], links: B[0], rechts: B[2] }[s], raus = s === "unten" || s === "links" ? -1 : 1;
    const pk = [];
    for (const w of waende) {
      const u = wandUmriss(w, waende), k = u.map((q) => q[quer]), nah = raus < 0 ? Math.min(...k) - kante : kante - Math.max(...k);
      if (nah > 0.05) continue; // nur Wände an dieser Außenseite
      const parallel = Math.abs(w.a[quer] - w.b[quer]) < 0.05;
      if (!parallel) { for (const q of u) if (Math.abs(q[quer] - kante) < 0.05) pk.push([q[0], q[1]]); continue; } // Querwand: beide Kanten
      const m = u.map((q) => q[laengs]); pk.push(quer ? [Math.min(...m), kante] : [kante, Math.min(...m)], quer ? [Math.max(...m), kante] : [kante, Math.max(...m)]);
      for (const o of p.elemente) if (o.typ === "oeffnung" && o.wand === w.id) { const g = oeffnungLage(o, w); for (const x of [g.s0, g.s1]) { const q = g.auf(x, 0); pk.push(quer ? [q[0], kante] : [kante, q[1]]); } }
    }
    const l = pk.map(P).sort((a, b) => a[laengs] - b[laengs]).filter((q, i, a) => !i || q[laengs] - a[i - 1][laengs] > 0.005);
    if (l.length < 2) continue;
    const detail = st.detail && l.length > 2, letzte = (st.abstand + (detail ? st.reihe : 0)) * mm;
    // Steht dort etwas vor dem Haus (Wärmepumpe, Hebeanlage), rückt die Kette dahinter, sonst liefe sie mittendurch
    let frei = 0;
    for (const [von, bis] of draussen.map((q) => { const k = q.map((r) => (r[quer] - kante) * raus); return [Math.min(...k), Math.max(...k)]; }).sort((x, y) => x[0] - y[0])) if (bis > frei && von < frei + letzte + st.hoehe * 2 * mm) frei = bis;
    const lage = (n) => { const v = kante + raus * (frei + n * mm); return quer ? [l[0][0], v] : [v, l[0][1]]; }, winkel = quer ? 0 : 90;
    const kette = (punkte, n) => neu.push(neuesElement("mass", { geschoss: gid, auto: s, winkel, hoehe: st.hoehe, punkte, lage: P(lage(n)), spur: P(lage(n)) }));
    if (detail) kette(l, st.abstand);
    kette([l[0], l[l.length - 1]], st.abstand + (detail ? st.reihe : 0));
  }
  p.elemente.push(...neu);
  return neu.map((e) => e.id);
}
// Lage der gewählten Gegenstände/Stränge zu den nächsten Wänden, waagerecht und senkrecht
export function masseZuWand(p, ids, gid) {
  const mm = p.massstab / 1000, set = new Set(ids), waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid);
  const el = p.elemente.filter((e) => set.has(e.id) && e.p && ["gegenstand", "strang", "durchbruch"].includes(e.typ) && e.geschoss === gid);
  if (!el.length) return [];
  const c = schwerpunkt(p, el.map((e) => e.id)), neu = [];
  for (const a of [0, 1]) {
    const q = 1 - a, werte = [...new Set(el.map((e) => rund(e.p[a], 3)))].sort((x, y) => x - y);
    let li = -Infinity, re = Infinity;
    for (const w of waende) { const u = wandUmriss(w, waende); for (let i = 0; i < 4; i++) { const s = u[i], t = u[(i + 1) % 4]; if (Math.min(s[q], t[q]) > c[q] || Math.max(s[q], t[q]) < c[q] || Math.abs(s[q] - t[q]) < 1e-6) continue; const v = s[a] + ((t[a] - s[a]) * (c[q] - s[q])) / (t[q] - s[q]); if (v <= werte[0] + 0.001 && v > li) li = v; if (v >= werte[werte.length - 1] - 0.001 && v < re) re = v; } }
    const l = [...(Number.isFinite(li) ? [li] : []), ...werte, ...(Number.isFinite(re) ? [re] : [])].filter((v, i, x) => !i || v - x[i - 1] > 0.01);
    if (l.length < 2) continue;
    const grenze = Math.max(...el.map((e) => e.p[q])) + 14 * mm, basis = (v) => { const e = el.find((y) => Math.abs(y.p[a] - v) < 0.002); return e ? e.p[q] : c[q]; };
    neu.push(neuesElement("mass", { geschoss: gid, hoehe: stilVon(p).mass.hoehe, winkel: a ? 90 : 0, punkte: l.map((v) => P(a ? [basis(v), v] : [v, basis(v)])), lage: P(a ? [grenze, l[0]] : [l[0], grenze]) }));
  }
  p.elemente.push(...neu);
  return neu.map((e) => e.id);
}

// --- Geschosse ----------------------------------------------------------------------
export function geschossNeu(p, felder, kopieVon) {
  const g = { id: neueId("g"), name: "Geschoss", kurz: "G", z: 0, hoehe: 2.75, ...felder }; p.geschosse.push(g);
  if (kopieVon) kopieren(p, p.elemente.filter((e) => e.geschoss === kopieVon && ["wand", "oeffnung", "raum"].includes(e.typ)), 0, 0, g.id);
  return g.id;
}
export function geschossLoeschen(p, id) { if (p.geschosse.length < 2) return false; p.geschosse = p.geschosse.filter((g) => g.id !== id); p.elemente = p.elemente.filter((e) => e.geschoss !== id); p.hintergrund = p.hintergrund.filter((h) => h.geschoss !== id); return true; }
export const inhaltGrenzen = (p, gid) => grenzen(szene(p, gid, { alleLayer: true }), p.hintergrund.filter((h) => h.geschoss === gid && h.sichtbar !== false));
