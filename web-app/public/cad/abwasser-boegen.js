// =====================================================================
//  TGA-CAD – Abwasser mit 45°: aus der gezeichneten Leitung wird die gebaute (Rechenkern, ohne Oberfläche)
//
//  Gespeichert bleibt der einfache Weg mit seinen Ecken, so wie ihn Verlegen, Hand, Maus oder Chat anlegen. Hier wird
//  daraus das Rohr, wie es gebaut wird: jede Ecke mit zwei Bögen zu 45°, jeder rechtwinklige Zulauf mit einem Bogen und
//  einem Abzweig zu 45° in Fließrichtung, der Fuß der Fallleitung mit zwei Bögen (ab 10 m Fallhöhe 25 cm Rohr dazwischen).
//  Plan, 3D, Schnitt, Prüfung, Mengen, Durchbrüche und IFC nehmen alle diesen Weg. Dadurch gilt die Regel überall und
//  auch für ältere Projekte. Abzweige am Fallrohr selbst bleiben bei 87 bis 88,5°, so ist es vorgeschrieben.
//
//    gebaut(p) → { wege: Map Leitung-Id → [Weg, …], Weg = [[x, y, z, s]…], s = Station auf der gezeichneten Leitung. Mehrere
//                        Wege, wenn die Leitung von zwei Seiten in einen Abzweig läuft und dort in zwei Zuläufe zerfällt
//                  strang: Map Strang-Id → Höhe, bis zu der die Fallleitung gerade herunterkommt
//                  fuss: Map Strang-Id → { gerade: m Rohr zwischen den Bögen, p: Ende der Bögen }
//                  eng: [{ el, els, geschoss, medium, p, grund }] } Stellen, an denen es nicht passt. Dort bleibt die Ecke stehen.
//    gebauteLeitungen(p, e) → [Leitung, …] mit den gebauten Punkten und den Nennweiten an der richtigen Stelle, für alle Medien
//
//  Regeln: Geberit, Kompetenzbroschüre Abwasserhydraulik (05/2022), S. 25, 33, 35, 46 und 48; Werte nicht mit der Norm abgeglichen.
// =====================================================================
import { PFEILE, TOLERANZ, abstand, anschluesse, geschoss as geschossVon, lot, netz, passt, punktZ, strangVerlauf } from "./modell.js";
import { WERTE } from "./praxisregeln.js";
import { ROHRARTEN, rohrAussen, rohrartVon } from "./rohre.js";
import { anschlussListe } from "./routing.js";

const FREI = new Set(["sw", "mw", "rw"]), NAH = 0.02, EBEN = 0.002, SCHARF = 50, KEHRE = 100, BOGEN = 49 /* zwei Bögen mit 45° lassen sich etwas verdreht zusammenstecken */;
const ABSTAND = 1.5; // Länge des Schrägstücks von Ecke zu Ecke in Außendurchmessern, wo Platz ist
export const FUSS_GERADE = 0.25; // m gerades Rohr zwischen den Bögen am Fuß hoher Fallleitungen
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], laenge = (v) => Math.hypot(v[0], v[1], v[2]), auf = (a, u, t) => [a[0] + u[0] * t, a[1] + u[1] * t, a[2] + u[2] * t];
const richtung = (a, b) => { const d = minus(b, a), l = laenge(d) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
const grad = (u, v) => (Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * 180) / Math.PI;

const zuletzt = new Map(); // gleicher Stand = gleiches Ergebnis, das Verlegen fragt tausendfach
export function gebaut(p) {
  const l = p.elemente.filter((e) => (e.typ === "leitung" || e.typ === "strang") && FREI.has(e.medium)); if (!l.some((e) => e.typ === "leitung")) return LEER;
  const ziele = p.elemente.filter((e) => e.typ === "gegenstand" && anschluesse(e, p.massstab).some((a) => FREI.has(a.medium)));
  const key = JSON.stringify([p.massstab, p.geschosse.map((g) => [g.id, g.z, g.hoehe]), (p.einstellungen || {}).berechnung, l.map((e) => [e.id, e.geschoss, e.medium, e.punkte, e.p, e.z, e.pfeil, e.strang, e.von, e.bis, e.dn, e.dnFest, e.dnBerechnet, e.abschnitte, e.rohrart, e.material]), ziele.map((e) => [e.id, e.geschoss, e.art, e.p, e.drehung, e.spiegel, e.vorwand, e.einbau, e.z, e.breite, e.typId])]);
  let r = zuletzt.get(key); if (r) { zuletzt.delete(key); zuletzt.set(key, r); return r; }
  r = rechnen(p); zuletzt.set(key, r); if (zuletzt.size > 24) zuletzt.delete(zuletzt.keys().next().value);
  return r;
}
const LEER = { wege: new Map(), strang: new Map(), fuss: new Map(), eng: [] };
// Punkte der gezeichneten Leitung mit Höhe und Station
function gezeichnet(e) {
  let s = 0; return e.punkte.map((q, i) => { const z = punktZ(e, q); if (i) { const v = e.punkte[i - 1]; s += Math.hypot(abstand(v, q), z - punktZ(e, v)); } return [q[0], q[1], z, s]; });
}
export function gebauteLeitungen(p, e, g = gebaut(p)) {
  const wege = g.wege.get(e.id); if (!wege) return [e];
  return wege.map((w) => {
    let s = 0; const st = w.map((q, i) => (i ? (s += laenge(minus(q, w[i - 1]))) : 0)), neu = (x) => { for (let i = 1; i < w.length; i++) if (x <= w[i][3] + 1e-9) { const d = w[i][3] - w[i - 1][3]; return st[i - 1] + (st[i] - st[i - 1]) * (d > 1e-9 ? Math.max(0, x - w[i - 1][3]) / d : 1); } return s; };
    w.forEach((q) => { q[3] = Math.max(0, q[3]); }); const teil = { ...e, punkte: w.map((q) => q.slice(0, 3)) }; if (e.abschnitte) teil.abschnitte = e.abschnitte.map((a) => ({ ...a, von: neu(a.von), bis: neu(a.bis) })).filter((a) => a.bis - a.von > 1e-4); return teil;
  });
}

/** Alle Elemente, Abwasserleitungen so, wie sie gebaut werden. Eine Leitung kann dann mehrmals mit derselben Id vorkommen. */
export function bauElemente(p) { const g = gebaut(p); return g.wege.size ? p.elemente.flatMap((e) => (g.wege.has(e.id) ? gebauteLeitungen(p, e, g) : [e])) : p.elemente; }

// Fließt das Wasser an der Station s der Leitung in Zeichenrichtung (1), dagegen (-1) oder ist es unbekannt (0)?
function fluss(p) {
  const n = netz(p, { medien: ["sw", "mw", "rw"] }), weit = new Map(), nb = new Map(), offen = [], je = new Map();
  for (const g of p.geschosse) for (const m of FREI) if (n.knoten.some((k) => k.geschoss === g.id && k.medium === m)) for (const x of anschlussListe(p, g.id, m).ziele) { const k = n.knoten.find((y) => y.an.some((a) => a.el === x.el.id && a.anschluss === x.a.id)); if (k && k.grad) { weit.set(k.id, 0); offen.push(k.id); } }
  for (const k of n.kanten) if (!k.strang) { for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) { if (!nb.has(a)) nb.set(a, []); nb.get(a).push([b, k.laenge]); } if (!je.has(k.el)) je.set(k.el, []); je.get(k.el).push(k); }
  while (offen.length) { offen.sort((a, b) => weit.get(b) - weit.get(a)); const k = offen.pop(); for (const [b, l] of nb.get(k) || []) if (!weit.has(b) || weit.get(k) + l < weit.get(b) - 1e-9) { weit.set(b, weit.get(k) + l); offen.push(b); } }
  return (id, s) => { const k = (je.get(id) || []).find((x) => s >= x.s0 - 1e-6 && s <= x.s1 + 1e-6); return !k || !weit.has(k.von) || !weit.has(k.nach) ? 0 : Math.sign(weit.get(k.von) - weit.get(k.nach)); };
}

// Ein Zug ist eine Folge von Leitungen ohne Abzweig dazwischen: v = [{ p, s (Weg im Zug), k (Knoten) }], teile = [{ e, s0, s1, um (andersherum gezeichnet) }]
function rechnen(p) {
  const erg = { wege: new Map(), strang: new Map(), fuss: new Map(), eng: [] }, fliesst = fluss(p);
  for (const g of p.geschosse) { // erst mit etwas Rohr zwischen den Bögen, und nur wenn dabei Stellen übrig bleiben, Bogen direkt an Bogen
    let e = bauen(p, g, fliesst, ABSTAND); if (e.eng.length) { const knapp = bauen(p, g, fliesst, 0); if (knapp.eng.length < e.eng.length) e = knapp; }
    for (const k of ["wege", "strang", "fuss"]) for (const [i, x] of e[k]) erg[k].set(i, x); erg.eng.push(...e.eng);
  }
  return erg;
}
function bauen(p, g, fliesst, abstandBoegen) {
  const erg = { wege: new Map(), strang: new Map(), fuss: new Map(), eng: [] };
  {
    // 1) Leitungen mit ihren Ecken und den Stellen, an denen andere münden
    const rohre = p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === g.id && FREI.has(e.medium) && e.punkte.length > 1).map((e) => {
      const q = gezeichnet(e); return { e, bogen: (ROHRARTEN[rohrartVon(p, e)] || { bogen: 0.8 }).bogen, v: q.filter((x, i) => !i || laenge(minus(x, q[i - 1])) > 1e-4).map((x) => ({ p: x.slice(0, 3), s: x[3] })) };
    }).filter((z) => z.v.length > 1);
    // Liegt ein Ende im Grundriss auf einem Anschluss oder einer Leitung, aber auf anderer Höhe, gehört das senkrechte Stück dazwischen dazu
    const an = p.elemente.filter((e) => e.typ === "gegenstand" && e.geschoss === g.id).flatMap((e) => anschluesse(e, p.massstab)), NEBEN = TOLERANZ * 1.5, stummel = [];
    for (const z of rohre) for (const vorn of [true, false]) {
      const [q, neben] = (vorn ? z.v : z.v.slice(-2).reverse()).map((v) => v.p), zurueck = abstand(q, neben) < 1e-3 ? Math.sign(neben[2] - q[2]) : 0, ziele = an.filter((a) => passt(a.medium, z.e.medium) && abstand(a.p, q) <= NEBEN).map((a) => a.p[2] || 0);
      if (p.elemente.some((e) => e.typ === "strang" && e.geschoss === g.id && passt(e.medium, z.e.medium) && abstand(e.p, q) <= NAH)) continue;
      for (const r of rohre) if (r !== z && passt(r.e.medium, z.e.medium)) for (let i = 1; i < r.v.length; i++) { const l = lot(r.v[i - 1].p, r.v[i].p, q); if (l.d <= NEBEN) ziele.push(r.v[i - 1].p[2] + (r.v[i].p[2] - r.v[i - 1].p[2]) * l.t); }
      if (ziele.length && ziele.every((x) => Math.abs(x - q[2]) > NAH && Math.sign(x - q[2]) !== zurueck)) stummel.push([z, vorn, ziele.sort((a, b) => Math.abs(a - q[2]) - Math.abs(b - q[2]))[0]]);
    }
    for (const [z, vorn, h] of stummel) { const v = vorn ? z.v[0] : z.v[z.v.length - 1], n = { p: [v.p[0], v.p[1], h], s: v.s + (vorn ? -1 : 1) * Math.abs(h - v.p[2]) }; if (vorn) z.v.unshift(n); else z.v.push(n); z.neu = true; }
    const straenge = p.elemente.filter((e) => e.typ === "strang" && e.geschoss === g.id && FREI.has(e.medium)), knoten = [];
    for (const z of rohre) for (const ende of [z.v[0], z.v[z.v.length - 1]]) {
      let k = knoten.find((x) => passt(x.medium, z.e.medium) && laenge(minus(x.p, ende.p)) < NAH); if (!k) knoten.push(k = { p: ende.p, medium: z.e.medium, strang: straenge.find((e) => passt(e.medium, z.e.medium) && abstand(e.p, ende.p) < NAH) }); ende.k = k;
    }
    for (const z of rohre) for (const k of knoten) if (passt(k.medium, z.e.medium) && !z.v.some((x) => x.k === k)) { // mündet unterwegs
      const da = z.v.filter((x) => !x.k && laenge(minus(x.p, k.p)) < NAH).sort((a, b) => laenge(minus(a.p, k.p)) - laenge(minus(b.p, k.p)))[0]; if (da) { da.k = k; continue; }
      for (let i = 1; i < z.v.length; i++) { const a = z.v[i - 1], b = z.v[i], d = minus(b.p, a.p), l = laenge(d), w = minus(k.p, a.p), t = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / l; if (t < 1e-4 || t > l - 1e-4) continue; const q = auf(a.p, d, t / l); if (laenge(minus(q, k.p)) < NAH) { z.v.splice(i, 0, { p: q, s: a.s + t, k }); break; } }
    }
    for (const k of knoten) { k.grad = 0; k.enden = []; for (const z of rohre) z.v.forEach((v, j) => { if (v.k !== k) return; const rand = j === 0 || j === z.v.length - 1; k.grad += rand ? 1 : 2; if (rand) k.enden.push(z); }); k.weiter = k.grad === 2 && k.enden.length === 2 && k.enden[0] !== k.enden[1] && !k.strang; }
    const stromBei = (z, v, vor) => { const u = richtung(v.p, z.v[z.v.indexOf(v) + vor].p)[2]; return Math.abs(u) > EBEN ? -Math.sign(u) * vor : fliesst(z.e.id, v.s + vor * 1e-3); }; // mit Gefälle läuft es bergab, sonst zum Ziel
    // 2) Läuft eine Leitung von beiden Seiten in einen Abzweig, sind das zwei Zuläufe
    for (const z of [...rohre]) {
      let rest = z; for (const v of z.v.slice(1, -1)) if (v.k && v.k.grad > 2 && stromBei(rest, v, -1) > 0 && stromBei(rest, v, 1) < 0) {
        const j = rest.v.indexOf(v), neu = { ...rest, v: rest.v.slice(j) }; rest.v = rest.v.slice(0, j + 1); rohre.splice(rohre.indexOf(rest) + 1, 0, neu); rest = neu; v.k.enden.push(z, neu);
      }
    }
    for (const k of knoten) {
      if (k.weiter) { k.paar = k.enden; continue; } if (k.strang || k.grad < 3 || k.enden.length !== k.grad) continue; // Geht am Abzweig keiner geradeaus weiter, wird aus zweien die Ecke und die anderen münden dahinter ein
      const arme = k.enden.map((z) => { const v = z.v[0].k === k ? z.v[0] : z.v[z.v.length - 1], vor = v === z.v[0] ? 1 : -1; return { z, u: richtung(k.p, z.v[z.v.indexOf(v) + vor].p), raus: stromBei(z, v, vor) === vor }; }), raus = arme.filter((a) => a.raus); if (raus.length !== 1) continue;
      const rein = arme.filter((a) => a !== raus[0]).map((a) => ({ z: a.z, w: 180 - grad(a.u, raus[0].u) })).sort((a, b) => a.w - b.w)[0]; if (rein.w >= SCHARF && rein.z !== raus[0].z) k.paar = [rein.z, raus[0].z];
    }
    const weiter = (k, z) => k && k.paar && k.paar.includes(z) && k.paar.find((x) => x !== z);
    const zuege = [], fertig = new Set(); // Züge
    for (const start of rohre) {
      if (fertig.has(start)) continue;
      let z = start, k = z.v[0].k; const gesehen = new Set([z]); for (let n; (n = weiter(k, z)); ) { if (gesehen.has(n)) break; gesehen.add(n); z = n; k = z.v[0].k === k ? z.v[z.v.length - 1].k : z.v[0].k; } // zum Anfang
      const zug = { v: [], teile: [], schnitte: [], zu: [] }; let s = 0, um = z.v[0].k !== k;
      for (;;) {
        fertig.add(z); const l = um ? [...z.v].reverse() : z.v, von = z.v[0].s, bis = z.v[z.v.length - 1].s, L = bis - von; zug.teile.push({ z, e: z.e, von, s0: s, s1: s + L, um }); if (z.neu) zug.neu = true;
        l.forEach((v, i) => { if (i || !zug.v.length) zug.v.push({ p: v.p, s: s + (um ? bis - v.s : v.s - von), k: v.k }); }); s += L;
        const e = l[l.length - 1].k, n = weiter(e, z); if (!n || fertig.has(n)) break; um = n.v[0].k !== e; z = n;
      }
      zuege.push(zug);
    }
    const teilBei = (Z, x) => Z.teile.find((t) => x <= t.s1 + 1e-6) || Z.teile[Z.teile.length - 1], eigen = (t, x) => t.von + Math.min(t.s1 - t.s0, Math.max(0, t.um ? t.s1 - x : x - t.s0));
    const da = (Z, x) => { const t = teilBei(Z, x); return rohrAussen(p, t.e, Math.max(0, eigen(t, x))); }, radius = (Z, x) => teilBei(Z, x).z.bogen * da(Z, x);
    const punkt = (Z, x) => { const v = Z.v; let i = 1; while (i < v.length - 1 && x > v[i].s) i++; const a = v[i - 1], b = v[i]; return auf(a.p, richtung(a.p, b.p), x - a.s); };
    // Richtung im Zug gleich hinter (vor = 1) oder vor (vor = -1) der Stelle x, immer in Zugrichtung
    const ri = (Z, x, vor) => { const v = Z.v; let i = 1; while (i < v.length - 1 && (vor > 0 ? x >= v[i].s - 1e-6 : x > v[i].s + 1e-6)) i++; return richtung(v[i - 1].p, v[i].p); };
    const strom = (Z, x) => { const t = teilBei(Z, x), u = ri(Z, x, 1)[2], f = Math.abs(u) > EBEN ? 0 : fliesst(t.e.id, eigen(t, x)); return Math.abs(u) > EBEN ? -Math.sign(u) : t.um ? -f : f; };
    const tan = (r, w) => r * Math.tan((w * Math.PI) / 360), knick = (Z, j) => (j > 0 && j < Z.v.length - 1 ? grad(richtung(Z.v[j - 1].p, Z.v[j].p), richtung(Z.v[j].p, Z.v[j + 1].p)) : 0);
    const melde = (Z, x, q, grund, auch = []) => { const t = teilBei(Z, x); erg.eng.push({ el: t.e.id, els: [...new Set([t.e.id, ...auch])], geschoss: g.id, medium: t.e.medium, p: q, grund }); };
    // Ist die Stelle x frei für einen Bogen mit der halben Baulänge t? Andere Bögen und Abzweige brauchen selbst Platz. ohne: Bereich, der gerade ersetzt wird
    const frei = (Z, x, t, von = x, bis = x) => x >= -1e-6 && x <= Z.v[Z.v.length - 1].s + 1e-6
      && Z.schnitte.every((c) => x <= c.a - t - c.ta + 1e-3 || x >= c.b + t + c.tb - 1e-3) && Z.zu.every((y) => Math.abs(x - y.x) >= t + y.t - 1e-3)
      && Z.v.every((v, j) => (v.s > von + 1e-6 && v.s < bis - 1e-6) || !j || j === Z.v.length - 1 || Math.abs(v.s - x) >= (knick(Z, j) > 5 && !Z.schnitte.some((c) => v.s > c.a && v.s < c.b) ? t + tan(radius(Z, x), Math.min(45, knick(Z, j))) - 5e-3 : v.k ? 0 : 0));

    // 3) Ecken: ein schräges Stück von a nach b ersetzt die Ecke und sitzt an beiden Seiten mit höchstens 45° an. Dicht hintereinander
    //    liegende Ecken und kurze Versätze löst dasselbe Stück mit.
    const loese = (Z, x, { gerade = 0, ab = 0, knotenDa = null } = {}) => {
      const r = radius(Z, x), ende = Z.v[Z.v.length - 1].s, weite = 0.45 + gerade, sperre = (von, bis) => Z.v.some((v) => v.k && v.k !== knotenDa && !v.k.weiter && v.s > von + 1e-6 && v.s < bis - 1e-6); let best = null;
      const stufen = []; for (let d = 0; d <= weite; d += d < 0.15 ? 0.005 : 0.015) stufen.push(d); const grund = tan(r, 45), genau = (2 * grund + gerade) * Math.SQRT1_2, D = [...stufen, genau, ab * Math.SQRT1_2].sort((a, b) => a - b);
      for (const i of D) { const a = x - i; if (a < -1e-6) break; if (!best || 2 * i < best.w) for (const j of D) {
        if (i + j < 0.01) continue; const b = x + j, w = 2 * Math.max(i, j) + 0.01 * Math.min(i, j); if (b > ende + 1e-6) break; if (best && w >= best.w - 1e-9) { if (j > i) break; continue; }
        const A = punkt(Z, a), B = punkt(Z, b), L = laenge(minus(B, A)); if (L < Math.max(0.01, gerade, ab) - 1e-6) continue;
        const u = richtung(A, B), wa = grad(ri(Z, a, -1), u), wb = grad(u, ri(Z, b, 1)); if (wa > BOGEN || wb > BOGEN) continue; const ta = tan(r, wa), tb = tan(r, wb);
        if (L < ta + tb + gerade - 1e-3 || sperre(a, b) || !frei(Z, a, ta, a, b) || !frei(Z, b, tb, a, b)) continue;
        if (a < 1e-6 && wa > 5 || b > ende - 1e-6 && wb > 5) continue; best = { a, b, A, B, ta, tb, w };
      } }
      if (best) { Z.schnitte = Z.schnitte.filter((c) => c.a < best.a || c.b > best.b); Z.schnitte.push(best); Z.schnitte.sort((c, d) => c.a - d.a); } return best;
    };
    for (const Z of zuege) { // Fuß der Fallleitung: Der Zug beginnt dann schon im Fallrohr
      for (const vorn of [true, false]) {
        const v = vorn ? Z.v : [...Z.v].reverse(), k = v[0].k, S = k.strang, pf = S && PFEILE[S.pfeil]; if (!pf || pf.unten || !pf.oben || pf.fluss !== "ab" || k.fuss || !(strom(Z, vorn ? 1e-3 : Z.v[Z.v.length - 1].s - 1e-3) === (vorn ? 1 : -1) || (k.grad === 1 && Math.abs(richtung(v[0].p, v[1].p)[2]) <= EBEN)) || richtung(v[0].p, v[1].p)[2] > 0.5) continue;
        k.fuss = true; if (!vorn) { const L = Z.v[Z.v.length - 1].s; Z.v = v.map((x) => ({ ...x, s: L - x.s })); Z.teile = Z.teile.map((t) => ({ ...t, s0: L - t.s1, s1: L - t.s0, um: !t.um })).reverse(); }
        const l = strangVerlauf(p, S.strang || S.id).filter((e) => e.pfeil !== "durch_lueftung"), hoch = l.length > 1 ? geschossVon(p, l[l.length - 1].geschoss).z - g.z : 0;
        Z.v.forEach((x) => { x.s += 1; }); Z.teile.forEach((t) => { t.s0 += 1; t.s1 += 1; }); Z.v.unshift({ p: auf(k.p, [0, 0, 1], 1), s: 0 }); Z.v[1].k = null; Z.fuss = { S, gerade: hoch > WERTE.fallhoehe ? FUSS_GERADE : 0 }; break;
      }
    }
    for (const Z of zuege) {
      for (const j of [1, Z.v.length - 2]) { // Der Anschluss eines Gegenstands liegt fast auf Höhe der Leitung: Das ist der Stutzen, keine Ecke
        const v = Z.v, i = j === 1 ? 0 : v.length - 1; if (v.length < 3 || !v[i].k || v[i].k.grad !== 1 || v[i].k.strang || Math.abs(v[i].s - v[j].s) > 0.03 || v[j].k || knick(Z, j) < SCHARF) continue; v.splice(j, 1); Z.neu = true;
      }
      // Ein Absturz direkt hinter einem Abzweig rückt in Fließrichtung weiter, damit der Abzweig davor Platz hat
      for (let j = 1; j < Z.v.length - 2; j++) {
        const v = Z.v, u = richtung(v[j - 1].p, v[j].p), n = richtung(v[j + 1].p, v[j + 2].p); if (v[j].k || v[j + 1].k || Math.abs(richtung(v[j].p, v[j + 1].p)[2]) < 0.99 || Math.abs(u[2]) > 0.2 || grad(u, n) > 10 || strom(Z, v[j].s) !== (v[j + 1].p[2] < v[j].p[2] ? 1 : -1)) continue;
        const runter = v[j + 1].p[2] < v[j].p[2] ? 1 : -1, davor = runter > 0 ? v[j - 1] : v[j + 2], da0 = runter > 0 ? v[j].s - davor.s : davor.s - v[j + 1].s; if (!davor.k || davor.k.grad < 3) continue;
        const D = da(Z, v[j].s), platz = runter > 0 ? v[j + 2].s - v[j + 1].s : v[j].s - v[j - 1].s, d = Math.min(2.8 * D - da0, platz - 1.2 * D) * runter; if (d * runter < 0.005) continue;
        v[j] = { ...v[j], p: auf(v[j].p, u, d), s: v[j].s + d }; v[j + 1] = { ...v[j + 1], p: auf(v[j + 1].p, n, d), s: v[j + 1].s + d }; Z.neu = true;
      }
    }
    const gerade = []; // Knoten, an denen der Zug selbst um die Ecke geht: Wer dort geradeaus hineinläuft, reicht bis hinter die Ecke
    for (const Z of zuege) {
      let erste = true;
      for (let j = 1; j < Z.v.length - 1; j++) {
        const v = Z.v[j], w = knick(Z, j); if (w < SCHARF) continue; if (Z.schnitte.some((c) => v.s > c.a - 1e-6 && v.s < c.b + 1e-6)) { erste = false; continue; }
        const k = v.k && !v.k.weiter ? v.k : null, L = Z.fuss && erste ? Z.fuss.gerade : 0, D = da(Z, v.s), t = tan(radius(Z, v.s), 45); erste = false;
        if (k && !strom(Z, v.s + (Z.v[j + 1].s - v.s) / 2)) continue; // ohne Ziel ist die Fließrichtung nicht bekannt
        if (w > KEHRE) { melde(Z, v.s, v.p, "kehre"); continue; }
        const vorher = Z.schnitte.find((c) => Math.abs(c.b - v.s) < 0.45 && c.b < v.s), alt = [...Z.schnitte];
        if (loese(Z, v.s, { gerade: L, ab: k ? D * 0.71 + D * 0.5 + t : D * abstandBoegen, knotenDa: k })) { if (k) gerade.push([k, Z, v.s]); continue; }
        if (vorher && !vorher.k) { Z.schnitte = alt.filter((c) => c !== vorher); if (loese(Z, v.s, { gerade: L, ab: k ? 0 : D * abstandBoegen, knotenDa: k })) { const c = Z.schnitte.find((x) => x.a < v.s && x.b > v.s); if (c && c.a < vorher.b) continue; } Z.schnitte = alt; }
        melde(Z, v.s, v.p, L ? "fuss" : k ? "abzweig" : "platz");
      }
    }
    // 4) Zuläufe: ein Bogen in der Zuleitung, dann der Abzweig mit 45° in Fließrichtung
    for (const Y of zuege) for (const v of Y.v) {
      const k = v.k; if (!k || k.weiter || k.strang || k.grad < 3) continue; const ende = Y.v[Y.v.length - 1].s;
      const raus = v.s < ende - 1e-6 && strom(Y, v.s + 1e-3) > 0 ? 1 : v.s > 1e-6 && strom(Y, v.s - 1e-3) < 0 ? -1 : 0; if (!raus) continue;
      const u = ri(Y, v.s, raus).map((x) => x * raus), ecke = gerade.find((x) => x[0] === k), D = da(Y, v.s + raus * 1e-3);
      for (const X of zuege) for (const vorn of [true, false]) {
        const e = vorn ? X.v[0] : X.v[X.v.length - 1]; if (e.k !== k || X === Y && Math.abs(e.s - v.s) < 1e-6) continue; const ein = ri(X, e.s, vorn ? 1 : -1).map((x) => (vorn ? -x : x)), w = grad(ein, u);
        const c = ecke && ecke[1].schnitte.find((q) => ecke[2] > q.a && ecke[2] < q.b), hinter = () => { X[vorn ? "anfang" : "schluss"] = { p: raus > 0 ? c.B : c.A }; };
        if (w < SCHARF && (!c || w < 10)) { if (c) hinter(); continue; }
        const d = da(X, e.s), r = radius(X, e.s), t = tan(r, 45), L = D * 0.71 + d * 0.5 + t, platz = D * 0.23, neben = Y.zu.filter((z) => Math.abs(z.x - v.s) < 1.5); let best = null;
        for (let i = 0; i <= 0.8; i += 0.005) { const x = v.s + raus * i; if (x < 0 || x > ende || Y.v.some((q) => q.k && !q.k.weiter && q.k !== k && (q.s - v.s) * raus > 1e-6 && (q.s - x) * raus < D * 0.5)) break; if (neben.some((z) => Math.abs(z.x - x) < (D + d) * 0.7) || !frei(Y, x, platz)) continue;
          const B = punkt(Y, x), uy = ri(Y, x, raus).map((q) => q * raus); for (let j = 0.01; j <= 0.8 && (!best || i + j < best.w); j += 0.005) { const a = e.s + (vorn ? j : -j); if (a < 0 || a > X.v[X.v.length - 1].s) break; const A = punkt(X, a), n = richtung(A, B); if (laenge(minus(B, A)) < L - 2e-3) continue; const ux = ri(X, a, vorn ? 1 : -1).map((q) => (vorn ? -q : q)), wa = grad(ux, n); if (wa > BOGEN || grad(n, uy) > BOGEN) continue; const ta = tan(r, wa); if (!frei(X, a, ta, Math.min(a, e.s), Math.max(a, e.s))) continue; best = { w: i + j, x, a, A, B, ta }; } }
        if (!best) { const l = vorn ? X.v : [...X.v].reverse(), ziel = c && (raus > 0 ? c.B : c.A), schief = w < SCHARF && l.length > 2 && !X.schnitte.some((q) => l[1].s > q.a - 1e-6 && l[1].s < q.b + 1e-6) && grad(richtung(l[2].p, l[1].p), richtung(l[1].p, ziel)) > SCHARF;
          if (w < SCHARF) hinter(); if (w >= SCHARF || schief) melde(X, e.s, k.p, "abzweig", [teilBei(Y, v.s + raus * 1e-3).e.id]); continue; }
        Y.zu.push({ x: best.x, t: platz }); X[vorn ? "anfang" : "schluss"] = { p: best.B }; X.schnitte = X.schnitte.filter((c) => (vorn ? c.a > best.a : c.b < best.a)); X.schnitte.push({ a: vorn ? e.s : best.a, b: vorn ? best.a : e.s, A: vorn ? best.B : best.A, B: vorn ? best.A : best.B, ta: vorn ? 0 : best.ta, tb: vorn ? best.ta : 0 });
      }
    }
    // 5) Zurück auf die einzelnen Leitungen
    for (const Z of zuege) {
      if (!Z.neu && !Z.schnitte.length && !Z.anfang && !Z.schluss && !Z.teile.some((t) => rohre.filter((z) => z.e === t.e).length > 1)) continue;
      let w = Z.v.filter((v) => !Z.schnitte.some((c) => v.s > c.a - 1e-6 && v.s < c.b + 1e-6)).map((v) => [...v.p, v.s]); for (const c of Z.schnitte) w.push([...c.A, c.a], [...c.B, c.b]); w.sort((a, b) => a[3] - b[3]);
      const n = Z.v[Z.v.length - 1].s; if (Z.anfang && w[0][3] < 1e-6) w[0] = [...Z.anfang.p, 0]; if (Z.schluss) { const i = w.length - 1; if (w[i][3] > n - 1e-6) w[i] = [...Z.schluss.p, n]; }
      const bei = (x) => { let i = 1; while (i < w.length - 1 && x > w[i][3]) i++; const a = w[i - 1], b = w[i], t = b[3] - a[3] > 1e-9 ? Math.max(0, Math.min(1, (x - a[3]) / (b[3] - a[3]))) : 1; return [0, 1, 2].map((q) => a[q] + (b[q] - a[q]) * t); };
      for (const t of Z.teile) {
        let von = t.s0; if (Z.fuss && t === Z.teile[0] && Z.schnitte.length) { const c = Z.schnitte[0]; if (c.a < 1) { von = Math.max(0, c.a - c.ta - 0.02); erg.strang.set(Z.fuss.S.id, Z.v[0].p[2] - von); } /* der obere Bogen gehört zur Leitung */ erg.fuss.set(Z.fuss.S.id, { gerade: laenge(minus(c.B, c.A)) - c.ta - c.tb, p: c.B }); }
        const l = [[...bei(von), t.s0], ...w.filter((q) => q[3] > von + 1e-6 && q[3] < t.s1 - 1e-6).map((q) => [q[0], q[1], q[2], Math.max(t.s0, q[3])]), [...bei(t.s1), t.s1]].map((q) => [q[0], q[1], q[2], t.von + (t.um ? t.s1 - q[3] : q[3] - t.s0)]); if (t.um) l.reverse(); erg.wege.set(t.e.id, [...(erg.wege.get(t.e.id) || []), l].sort((a, b) => a[0][3] - b[0][3]));
      }
    }
  }
  return erg;
}
