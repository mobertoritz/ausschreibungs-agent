// =====================================================================
//  TGA-CAD – Maßstab wechseln, ohne die Beschriftung von Hand nachzuziehen
//  - Automatische Texte und Maßketten werden für den neuen Maßstab neu gesetzt (Stil siehe stile.js).
//  - Von Hand verschobene Texte merken sich ihre Lage je Maßstab: automatische am Bauteil (textLagen), eigene am Text (lagen).
//  - Eigene Texte und Maße ohne gemerkte Lage behalten ihren Abstand auf dem Papier.
// =====================================================================
import { abstand, lot, neuesElement } from "./modell.js";
import { STANDARDVORLAGEN, autoBeschriften, autoMasse, nurLage, raumtexteSetzen } from "./bearbeiten.js";
import { stilVon } from "./stile.js";
import { massLage, wandUmriss } from "./szene.js";

const nahe = (a, b, t = 0.002) => !!a && !!b && abstand(a, b) <= t;
// Nächster Punkt eines Bauteils zu q
function fusspunkt(b, q) {
  if (b.punkte) { let best = null; b.punkte.forEach((x, i) => { if (i) { const l = lot(b.punkte[i - 1], x, q); if (!best || l.d < best.d) best = l; } }); return best && best.p; }
  return b.p || null;
}
const automatisch = (e) => e.typ === "text" && !!e.bezug && (e.auto ? e.vorlage === e.auto.vorlage : STANDARDVORLAGEN.includes(e.vorlage));
const hoeheNeu = (h, alt, neu) => (h === alt || h === 2.5 ? neu : h);

// Ändert p. opt: { stil: Id ("" = nach Maßstab), geschosse: Ids, ergaenzen: fehlende Beschriftungen setzen, raumtexte: Raumtexte ins Freie rücken, alt: vorheriger Stil }
export function massstabWechseln(p, M, opt = {}) {
  if (!(M > 0)) throw new Error("Bitte einen gültigen Maßstab wählen.");
  const M0 = p.massstab, alt = opt.alt || stilVon(p), f = M / M0, gids = opt.geschosse || p.geschosse.map((g) => g.id);
  p.massstab = M; if (opt.stil != null || f !== 1) p.stil = opt.stil || "";
  const neu = stilVon(p), gleich = f === 1 && JSON.stringify(alt) === JSON.stringify(neu), nachId = new Map(p.elemente.map((e) => [e.id, e]));
  for (const gid of gids) {
    const hier = p.elemente.filter((e) => e.geschoss === gid);
    if (gleich) { if (opt.raumtexte) raumtexteSetzen(p, gid); if (opt.ergaenzen) autoBeschriften(p, gid); continue; }
    const weg = new Set(), alteIds = new Map(), seiten = new Set(), fest = new Set(), waende = hier.filter((e) => e.typ === "wand");
    const ecken = waende.flatMap((w) => wandUmriss(w, waende)), xs = ecken.map((q) => q[0]), ys = ecken.map((q) => q[1]);
    const drin = (q) => ecken.length && q[0] > Math.min(...xs) && q[0] < Math.max(...xs) && q[1] > Math.min(...ys) && q[1] < Math.max(...ys);
    for (const e of hier) {
      if (e.typ === "text") {
        const b = nachId.get(e.bezug);
        if (automatisch(e) && b) {
          const standard = [alt.leitung.hoehe, alt.strang.hoehe, alt.gegenstand.hoehe, 2.5].includes(e.hoehe);
          if (e.auto && !nahe(e.p, e.auto.p)) { const an = fusspunkt(b, e.ziel || e.p); (b.textLagen || (b.textLagen = {}))[M0] = { ...nurLage(e), an }; }
          else if (b.textLagen) delete b.textLagen[M0];
          if (standard) { weg.add(e.id); alteIds.set(b.id, e.id); continue; }
        }
        const anker = e.ziel || (b && fusspunkt(b, e.p));
        umsetzen(e, M0, M, () => ({ p: anker ? [anker[0] + (e.p[0] - anker[0]) * f, anker[1] + (e.p[1] - anker[1]) * f] : e.p }));
        e.hoehe = hoeheNeu(e.hoehe, alt.text.hoehe, neu.text.hoehe);
      } else if (e.typ === "mass") {
        if (e.auto && (!e.spur || nahe(e.lage, e.spur))) { weg.add(e.id); seiten.add(e.auto); continue; }
        if (e.auto) fest.add(e.auto);
        const m = massLage(e), c = e.lage[0] * m.n[0] + e.lage[1] * m.n[1], d = e.punkte.map((q) => c - (q[0] * m.n[0] + q[1] * m.n[1])).sort((a, b) => Math.abs(a) - Math.abs(b))[0] || 0;
        umsetzen(e, M0, M, () => ({ lage: drin(e.lage) ? e.lage : [e.lage[0] + m.n[0] * d * (f - 1), e.lage[1] + m.n[1] * d * (f - 1)] }));
        e.hoehe = hoeheNeu(e.hoehe, alt.mass.hoehe, neu.mass.hoehe);
      }
    }
    p.elemente = p.elemente.filter((e) => !weg.has(e.id));
    if (seiten.size) autoMasse(p, gid, [...seiten].filter((s) => !fest.has(s)));
    if (opt.raumtexte) raumtexteSetzen(p, gid);
    if (!alteIds.size && !opt.ergaenzen) continue;
    const hat = new Set(p.elemente.filter((e) => e.typ === "text" && e.bezug).map((e) => e.bezug));
    // Erst die Texte, die für diesen Maßstab schon von Hand gesetzt wurden, dann der Rest darum herum
    for (const b of hier) {
      const l = b.textLagen && b.textLagen[M], art = neu[b.typ];
      if (!l || hat.has(b.id) || !art || !art.an || !nahe(fusspunkt(b, l.ziel || l.p), l.an, 0.01)) continue;
      const { an, ...lage } = l;
      p.elemente.push(neuesElement("text", { ...(alteIds.has(b.id) ? { id: alteIds.get(b.id) } : {}), geschoss: gid, bezug: b.id, vorlage: art.vorlage, hoehe: art.hoehe, ...lage, auto: { p: null, vorlage: art.vorlage } }));
    }
    autoBeschriften(p, gid, { alteIds });
  }
  return p;
}
// Lage für den alten Maßstab merken und die für den neuen holen oder rechnen. „bei“ hält fest, wo das Element danach stand:
// Zeigt der Text noch auf dieselbe Stelle oder wurde er seitdem nur zurechtgerückt (bis 25 mm auf dem Papier), gilt die gemerkte Lage weiter.
// Wurde das Element in einem anderen Maßstab ganz woandershin gesetzt, gilt sie nicht mehr.
function umsetzen(e, M0, M, rechnen) {
  if (M0 === M) return;
  const feld = e.typ === "mass" ? "lage" : "p", alt = nurLage(e), l = e.lagen || {}, gilt = (k, n = 0) => { const x = l[k]; if (!x || n > 9) return false; const da = x.bei.M === M0 ? e : l[x.bei.M] || {}; return (x.ziel && da.ziel ? nahe(x.ziel, da.ziel) : nahe(x.bei.p, da[feld], (25 * x.bei.M) / 1000)) && (x.bei.M === M0 || gilt(x.bei.M, n + 1)); };
  let neu;
  if (gilt(M)) { neu = { ...l[M] }; delete neu.bei; } else neu = rechnen();
  Object.assign(e, neu); delete l[M]; l[M0] = { ...alt, bei: { M, p: [...e[feld]] } }; e.lagen = l;
}
// Stil geändert: vorhandene Beschriftungen übernehmen die neuen Angaben
export function stilAnwenden(p, alt) { return massstabWechseln(p, p.massstab, { alt, stil: p.stil || "" }); }
