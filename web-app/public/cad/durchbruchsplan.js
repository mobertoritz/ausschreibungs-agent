// =====================================================================
//  TGA-CAD – Durchbruchsplan: Grundriss nur mit Wänden, Öffnungen und den Durchbrüchen, dazu Größe, Lage, Leitungen
//  und Maße bis zur nächsten Wand. Ohne eingelesenes Gebäude werden die Durchbrüche untereinander vermaßt.
//  Alles entsteht auf einer Kopie, die Zeichnung bleibt, wie sie ist. Aufgerufen über nurGewerke(p, ["durchbruch"]).
// =====================================================================
import { autoBeschriften } from "./bearbeiten.js";
import { MEDIEN, abstand, dnBei, inWand, neuesElement, rund } from "./modell.js";
import { stationBei, wandUmriss } from "./szene.js";
import { stilVon } from "./stile.js";

export const istPlan = (gewerke) => !!gewerke && gewerke[0] === "durchbruch";
/** Welche Leitungen gehen hindurch? Kurze Texte wie „SW 1 DN 100“ */
export const leitungenIn = (p, e, nachId = new Map(p.elemente.map((x) => [x.id, x]))) => (e.els || []).map((i) => nachId.get(i)).filter(Boolean)
  .map((x) => (x.typ === "strang" ? `${x.strang} DN ${x.dnFest ? x.dn : x.dnBerechnet || x.dn}` : `${MEDIEN[x.medium].kurz} DN ${dnBei(x, stationBei(x, e.p))}`));

export function nurDurchbrueche(p) {
  const nachId = new Map(p.elemente.map((e) => [e.id, e])), db = p.elemente.filter((e) => e.typ === "durchbruch" && !e.entfallen), da = new Set(db.map((e) => e.id));
  // Eigene Maßketten bleiben, wenn sie einen Durchbruch vermaßen
  const amDurchbruch = (m) => m.punkte.some((q) => db.some((d) => d.geschoss === m.geschoss && Math.abs(q[0] - d.p[0]) <= Math.max(d.breite, d.tiefe) / 2 + 0.01 && Math.abs(q[1] - d.p[1]) <= Math.max(d.hoehe, d.tiefe, d.breite) / 2 + 0.01));
  const bleibt = (e) => ["wand", "oeffnung", "raum"].includes(e.typ) || da.has(e.id) || (e.typ === "mass" && (e.auto || amDurchbruch(e)));
  // Texte am Durchbruch neu setzen, außer sie wurden von Hand verschoben: hier ist mehr Platz, und die Leitungen stehen mit drin
  const text = (e) => e.typ === "text" && e.bezug && ((nachId.get(e.bezug) || {}).typ === "raum" || (da.has(e.bezug) && !(e.auto && abstand(e.auto.p, e.p) < 0.002)));
  return { ...p, durchbruchsplan: true, layer: p.layer.map((l) => (l.id === "durchbruch" ? { ...l, sichtbar: true, drucken: true } : l)),
    elemente: p.elemente.filter((e) => bleibt(e) || text(e)).map((e) => { if (e.typ !== "durchbruch") return e; const l = leitungenIn(p, e, nachId); return { ...e, leitungen: l.reduce((z, t, i) => z + (i ? (i % 2 ? ", " : "\n") : "") + t, "") }; }) };
}

// Nächste Wandkante von q aus in Richtung u: Abstand oder Infinity
function strahl(kanten, q, u) {
  let best = Infinity;
  for (const [a, b] of kanten) {
    const dx = b[0] - a[0], dy = b[1] - a[1], n = u[0] * dy - u[1] * dx; if (Math.abs(n) < 1e-9) continue;
    const t = ((a[0] - q[0]) * dy - (a[1] - q[1]) * dx) / n, s = ((a[0] - q[0]) * u[1] - (a[1] - q[1]) * u[0]) / n;
    if (t > 1e-6 && s >= -1e-6 && s <= 1 + 1e-6 && t < best) best = t;
  }
  return best;
}
/** Maße und Beschriftung für den Durchbruchsplan. p ist die Kopie aus nurDurchbrueche(), schon im Maßstab des Plans */
export function durchbruchTexte(p, gid) {
  const hier = p.elemente.filter((e) => e.geschoss === gid), waende = hier.filter((e) => e.typ === "wand"), db = hier.filter((e) => e.typ === "durchbruch"), mm = p.massstab / 1000, hoehe = stilVon(p).mass.hoehe, neu = [];
  const umriss = new Map(waende.map((w) => [w.id, wandUmriss(w, waende)])), kantenVon = (l) => l.flatMap((w) => { const u = umriss.get(w.id); return u.map((q, i) => [q, u[(i + 1) % u.length]]); }), alle = kantenVon(waende);
  const belegt = []; // Flächen der gesetzten Maßketten; raus: Richtung weg vom Durchbruch, dorthin weicht die nächste Kette aus
  const kette = (punkte, lage, winkel, raus) => {
    if (punkte.length < 2) return; const w = (winkel * Math.PI) / 180, u = [Math.cos(w), Math.sin(w)], S = punkte.map((q) => q[0] * u[0] + q[1] * u[1]), s0 = Math.min(...S) - 3 * mm, s1 = Math.max(...S) + 3 * mm;
    const box = (l) => { const N = l[1] * u[0] - l[0] * u[1], e = [[s0, N - 1.5 * mm], [s1, N + 4 * mm]].map(([s, n]) => [s * u[0] - n * u[1], s * u[1] + n * u[0]]); return [Math.min(e[0][0], e[1][0]), Math.min(e[0][1], e[1][1]), Math.max(e[0][0], e[1][0]), Math.max(e[0][1], e[1][1])]; };
    const stelle = (i) => [lage[0] + raus[0] * i * 5.5 * mm, lage[1] + raus[1] * i * 5.5 * mm], stoert = (k) => belegt.reduce((n, c) => n + Math.max(0, Math.min(k[2], c[2]) - Math.max(k[0], c[0])) * Math.max(0, Math.min(k[3], c[3]) - Math.max(k[1], c[1])), 0);
    let best = [Infinity, 0]; for (let i = 0; i < 5; i++) { const n = stoert(box(stelle(i))); if (n < best[0] - 1e-6) best = [n, i]; if (n < 1e-6) break; }
    const ort = stelle(best[1]); belegt.push(box(ort)); neu.push(neuesElement("mass", { geschoss: gid, auto: "durchbruch", hoehe, winkel, punkte: punkte.map((q) => q.map((x) => rund(x))), lage: ort.map((x) => rund(x)) }));
  };
  const frei = [];
  const halb = (e, i) => (i ? (e.form === "rund" ? e.breite : e.hoehe) : e.breite) / 2;
  // Decke: waagerecht und senkrecht bis zur nächsten Wandkante, die Größe steht im Text. Dicht beieinander liegende teilen sich eine Maßkette.
  const getrennt = (a, b) => { const l = abstand(a, b); return l > 1e-6 && strahl(alle, a, [(b[0] - a[0]) / l, (b[1] - a[1]) / l]) < l; };
  const gruppen = []; for (const e of db.filter((x) => !inWand(x))) {
    const nah = gruppen.filter((g) => g.some((o) => [0, 1].every((i) => Math.abs(o.p[i] - e.p[i]) - halb(o, i) - halb(e, i) < 14 * mm) && !getrennt(o.p, e.p)));
    for (const g of nah) gruppen.splice(gruppen.indexOf(g), 1); gruppen.push([...nah.flat(), e]);
  }
  for (const g of gruppen) {
    const rand = (i, v) => v * Math.max(...g.map((e) => v * e.p[i] + halb(e, i))), aussen = (i, v) => g.reduce((x, e) => (v * e.p[i] > v * x.p[i] ? e : x)); let ohne = true;
    for (const a of [0, 1]) {
      const q = 1 - a, u = (i, v) => (i ? [0, v] : [v, 0]), d = [-1, 1].map((v) => strahl(alle, aussen(a, v).p, u(a, v))), v = d[0] <= d[1] ? -1 : 1, weit = Math.min(...d); if (!Number.isFinite(weit)) continue;
      ohne = false;
      // Maßlinie neben die Gruppe, auf die Seite mit mehr Platz. So kreuzen sich die beiden Ketten nicht.
      const seite = strahl(alle, aussen(q, -1).p, u(q, -1)) <= strahl(alle, aussen(q, 1).p, u(q, 1)) ? 1 : -1, linie = rand(q, seite) + seite * 6 * mm;
      const pk = [[aussen(a, v).p[a] + v * weit, rand(q, seite)], ...g.map((e) => [e.form === "rund" ? e.p[a] : e.p[a] + v * halb(e, a), e.form === "rund" ? e.p[q] : e.p[q] + seite * halb(e, q)])].sort((x, y) => x[0] - y[0]).filter((x, i, l) => !i || x[0] - l[i - 1][0] > 0.004);
      kette(pk.map(([s, r]) => (a ? [r, s] : [s, r])), a ? [linie, pk[0][0]] : [pk[0][0], linie], a ? 90 : 0, u(q, seite));
    }
    if (ohne) frei.push(...g);
  }
  if (frei.length) for (const a of [0, 1]) { // kein Gebäude: alle Kanten in einer Kette
    const q = 1 - a, rand = Math.min(...frei.map((e) => e.p[q] - halb(e, q)));
    const pk = frei.flatMap((e) => [-1, 1].map((v) => { const x = e.p[a] + v * halb(e, a), y = e.p[q] - halb(e, q); return a ? [y, x] : [x, y]; }));
    kette(pk, a ? [rand - 12 * mm, pk[0][1]] : [pk[0][0], rand - 12 * mm], a ? 90 : 0, a ? [-1, 0] : [0, -1]);
  }
  for (const w of waende) { // Wand: entlang der Wand bis zur nächsten Ecke oder Querwand
    const l = db.filter((e) => inWand(e) && e.wand === w.id); if (!l.length) continue;
    const wl = abstand(w.a, w.b) || 1, u = [(w.b[0] - w.a[0]) / wl, (w.b[1] - w.a[1]) / wl], n = [-u[1], u[0]], S = (q) => (q[0] - w.a[0]) * u[0] + (q[1] - w.a[1]) * u[1], andere = kantenVon(waende.filter((x) => x !== w));
    const ort = (s, v, d) => [w.a[0] + u[0] * s + n[0] * v * d, w.a[1] + u[1] * s + n[1] * v * d], mitte = l.reduce((s, e) => s + S(e.p), 0) / l.length, tief = [1, -1].map((v) => strahl(andere, ort(mitte, v, w.dicke / 2 + 0.01), [n[0] * v, n[1] * v])), innen = tief.filter(Number.isFinite);
    const seite = innen.length === 1 ? (Number.isFinite(tief[0]) ? 1 : -1) : tief[0] >= tief[1] ? 1 : -1, d = w.dicke / 2, ecken = umriss.get(w.id).filter((q) => (((q[0] - w.a[0]) * n[0] + (q[1] - w.a[1]) * n[1]) * seite) > 0).map(S);
    const s = l.flatMap((e) => (e.form === "rund" ? [S(e.p)] : [S(e.p) - e.breite / 2, S(e.p) + e.breite / 2])).sort((a, b) => a - b), erst = s[0], letzt = s[s.length - 1];
    const links = Math.min(strahl(andere, ort(erst, seite, d + 0.01), [-u[0], -u[1]]), erst - Math.min(...ecken)), rechts = Math.min(strahl(andere, ort(letzt, seite, d + 0.01), u), Math.max(...ecken) - letzt);
    const alleS = [...s, ...(Math.min(links, rechts) > 0.004 ? [links <= rechts ? erst - links : letzt + rechts] : [])].sort((a, b) => a - b).filter((x, i, y) => !i || x - y[i - 1] > 0.004);
    kette(alleS.map((x) => ort(x, seite, d)), ort(erst, seite, d + 6 * mm), rund((Math.atan2(u[1], u[0]) * 180) / Math.PI, 2), [n[0] * seite, n[1] * seite]);
  }
  p.elemente = [...p.elemente, ...neu];
  autoBeschriften(p, gid, { ids: db.map((e) => e.id), immer: true, weit: 63, vorlagen: { durchbruch: "{nr}\n{masse}\n{lage}\n{leitungen}" } });
}
const ZEICHEN = { decke: "Deckendurchbruch (DD)", boden: "Bodendurchbruch (BD)", wand: "Wanddurchbruch (WD)", schlitz: "Wandschlitz (SL)" };
export function durchbruchLegende(p, gid) {
  const farbe = (p.layer.find((l) => l.id === "durchbruch") || {}).farbe || "#c2410c", arten = new Set(p.elemente.filter((e) => e.typ === "durchbruch" && e.geschoss === gid).map((e) => ({ senkrecht: "schlitz", waagerecht: "schlitz" }[e.art] || e.art)));
  const strich = (p1) => ({ p: p1, staerke: 0.18, farbe, linie: "voll" }), kasten = (h, fuell) => ({ p: [[3, -h], [11, -h], [11, h], [3, h]], zu: true, staerke: 0.35, farbe, fuell, linie: "voll" });
  return Object.keys(ZEICHEN).filter((k) => arten.has(k)).map((k) => ({ text: ZEICHEN[k], bild: k === "schlitz" ? [kasten(0.8, "#fed7aa")] : k === "wand" ? [kasten(1.1, "papier"), strich([[3, -1.1], [11, 1.1]])] : [kasten(1.5, "papier"), strich([[3, -1.5], [11, 1.5]]), strich([[3, 1.5], [11, -1.5]])] }));
}
