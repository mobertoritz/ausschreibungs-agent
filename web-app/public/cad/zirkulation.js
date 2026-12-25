// =====================================================================
//  TGA-CAD – Zirkulation anlegen (Rechenkern, ohne Oberfläche)
//  zirkulationNoetig(p)        lohnt sich eine Zirkulation, und warum?
//  zirkulationsEnden(p, …)     wo sie auf einem Geschoss in die Warmwasserleitung mündet
//  Die Stränge setzt platzieren.js neben jeden Warmwasserstrang, den Weg sucht routing.js, bemessen wird in rechnen/zirkulation.js.
// =====================================================================
import { PFEILE, anschluesse, abstand, imUmriss, insWelt, lot, netz, geschoss as geschossVon } from "./modell.js";
import { anschlussListe, regelnAus, wohnungen } from "./routing.js";

export const LITER = 3, JE_METER = 0.31; // Liter im Rohr bis zur Zapfstelle, ab dann vorschlagen; Inhalt einer Leitung mit rund 20 mm innen
const zapf = (p, gid) => anschlussListe(p, gid, "tww").enden.filter((x) => x.el.typ === "gegenstand");
const weg = (e) => e.punkte.slice(1).map((q, i) => [e.punkte[i], q]);

// Speicher mit Zirkulationsanschluss: { el, p, warm: Punkt, an dem das Warmwasser hinausgeht } oder null
export function speicherVon(p) {
  for (const e of p.elemente) if (e.typ === "gegenstand" && e.art === "speicher") { const a = anschluesse(e, p.massstab).find((x) => x.medium === "twz"); const w = anschluesse(e, p.massstab).find((x) => x.medium === "tww") || a; if (a) return { el: e, p: [a.p[0], a.p[1]], warm: [w.p[0], w.p[1]] }; }
  return null;
}
// { noetig, grund }. Regel „Zirkulation“ in den Einstellungen: auto | immer | nie
export function zirkulationNoetig(p, regeln) {
  const R = (regeln || regelnAus(p.einstellungen && p.einstellungen.routing)).trinkwasser, sp = speicherVon(p);
  if (!sp || R.zirkulation === "nie") return { noetig: false, grund: "" };
  const da = new Set(); let laengste = 0;
  for (const g of p.geschosse) {
    const w = wohnungen(p, g.id), h = Math.abs(g.z - (geschossVon(p, sp.el.geschoss) || g).z);
    for (const x of zapf(p, g.id)) {
      const vorn = insWelt(x.el, [0, 0.15]), n = w && w(vorn), r = n && p.elemente.find((e) => e.typ === "raum" && e.geschoss === g.id && imUmriss(e.umriss, vorn));
      if (r && /bad|dusch|k(ü|ue)che|koch/i.test(r.name || "") && !/wasch/i.test(r.name)) da.add(g.id + "|" + n); // die Waschküche im Keller ist keine Wohnung
      laengste = Math.max(laengste, Math.abs(x.p[0] - sp.warm[0]) + Math.abs(x.p[1] - sp.warm[1]) + h);
    }
  }
  if (!laengste) return { noetig: false, grund: "" };
  if (R.zirkulation === "immer") return { noetig: true, grund: "in den Einstellungen eingeschaltet" };
  if (da.size > 1) return { noetig: true, grund: `${da.size} Wohnungen hängen am selben Speicher` };
  if (laengste * JE_METER > LITER) return { noetig: true, grund: `bis zur entferntesten Zapfstelle stehen mehr als ${LITER} Liter in der Leitung` };
  return { noetig: false, grund: "" };
}

// Stellen auf der Warmwasserleitung, an die die Zirkulation auf diesem Geschoss anschließt: [{ el, a, p, dn }]
//  – wo ein Zirkulationsstrang endet: gleich neben dem Strang
//  – im Geschoss mit dem Speicher, wenn kein Warmwasser nach oben oder unten geht: am letzten Abzweig vor der entferntesten Zapfstelle
export function zirkulationsEnden(p, gid, leitungen, noetig = null) {
  const hier = (e) => e.geschoss === gid && e.typ === "leitung", warm = leitungen.filter((e) => hier(e) && e.medium === "tww"), aus = [];
  const straenge = p.elemente.filter((e) => e.typ === "strang" && e.medium === "twz" && e.geschoss === gid), sp = speicherVon(p), imHaus = sp && sp.el.geschoss === gid;
  if (!warm.length) return aus;
  const vorhanden = leitungen.filter((e) => hier(e) && e.medium === "twz").flatMap((e) => [e.punkte[0], e.punkte[e.punkte.length - 1]]).filter((q) => warm.some((w) => weg(w).some(([a, b]) => lot(a, b, q).d < 0.02)));
  const dazu = (q) => { const el = warm.find((w) => weg(w).some(([a, b]) => lot(a, b, q).d < 0.005)) || warm[0]; aus.push({ el, a: { id: "" }, p: [q[0], q[1]], dn: 12 }); };
  if (!imHaus) for (const s of straenge) {
    const pf = PFEILE[s.pfeil]; if ((pf.oben === "leitung") === (pf.unten === "leitung")) continue; // geht durch
    let best = null; // nächste Stelle, aber nicht genau auf dem Warmwasserstrang selbst
    for (const w of warm) for (const [a, b] of weg(w)) { const l = lot(a, b, s.p), q = [a[0] + (b[0] - a[0]) * l.t, a[1] + (b[1] - a[1]) * l.t]; if (!best || l.d < best.d) best = { d: l.d, q }; }
    if (best.d < 3 && !vorhanden.some((q) => abstand(q, best.q) < 3)) dazu(best.q);
  }
  const steigt = p.elemente.some((e) => e.typ === "strang" && e.medium === "tww" && e.geschoss === gid); // dann gehört die Zirkulation neben diesen Strang, nicht ans Ende dieses Geschosses
  if (imHaus && !straenge.length && !steigt && !vorhanden.length && (noetig == null ? zirkulationNoetig(p).noetig : noetig)) { const q = letzterAbzweig(p, gid, warm); if (q) dazu(q); }
  return aus;
}
function letzterAbzweig(p, gid, warm) {
  const ids = new Set(warm.map((e) => e.id)), n = netz({ ...p, elemente: [...p.elemente.filter((e) => e.typ !== "leitung"), ...warm] }, { medien: ["tww"] }), nb = new Map(), kn = new Map(n.knoten.map((k) => [k.id, k]));
  for (const k of n.kanten) if (ids.has(k.el)) for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) nb.set(a, [...(nb.get(a) || []), [b, k.laenge]]);
  const quelle = [...nb.keys()].find((id) => kn.get(id).an.some((a) => (p.elemente.find((e) => e.id === a.el) || {}).art === "speicher")); if (quelle == null) return null;
  const D = new Map([[quelle, 0]]), V = new Map(), l = [quelle];
  for (let i = 0; i < l.length; i++) for (const [b, d] of nb.get(l[i])) if (!D.has(b)) { D.set(b, D.get(l[i]) + d); V.set(b, l[i]); l.push(b); }
  const ende = l.reduce((a, b) => (D.get(b) > D.get(a) ? b : a)); if (ende === quelle) return null;
  let k = V.get(ende); while (k !== quelle && nb.get(k).length < 3) k = V.get(k);
  return kn.get(k !== quelle && D.get(k) > D.get(ende) / 2 ? k : ende).p; // kein Abzweig auf der hinteren Hälfte: bis zur Zapfstelle
}
