// =====================================================================
//  TGA-CAD – Einbau an der Wand: Wo sitzen Wandscheiben und Rohre? (Rechenkern, ohne Oberfläche)
//
//  So wird es auf der Baustelle gemacht:
//    wand     Rohr und Wandscheibe liegen im Schlitz, das Rohr kommt senkrecht aus dem Fußboden, das Gewinde endet an der Wandfläche.
//    vorwand  Vor der Wand steht ein Ständerwerk mit Platten davor, die Scheibe sitzt darin auf einer Schiene. Der Gegenstand rückt um die Tiefe vor.
//    putz     Keller: Rohr und Scheibe sitzen sichtbar auf der Wand.
//  Am Gegenstand: einbau (was gilt), vorwand (Tiefe in m, nur bei "vorwand"), einbauWahl (von Hand festgelegt, sonst entscheidet das Programm).
//  Ohne einbau (ältere Projekte vor dem nächsten Verlegen) sitzen die Anschlüsse wie früher genau auf der Wandfläche.
//
//  Alle Maße sind übliche Baustellenwerte und NICHT mit der Norm abgeglichen. Ob ein Schlitz zulässig ist, entscheidet der Statiker.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { eintrag } from "./bauteile.js";
import { MEDIEN, abstand, anschluesse, geschoss as geschossVon, imUmriss, insWelt, lot, passt, punktZ, raumBei, rund } from "./modell.js";
import { bauAus, radius } from "./hoehen.js";
import { ausHaus, spurVon } from "./ganzes-haus-spur.js";
import { einstellung } from "./durchbrueche.js";
import { nameVon, spur, vonHandGeaendert } from "./routing.js";
import { restwand } from "./praxisregeln.js";

export const EINBAU = { wand: "in der Wand (Schlitz)", vorwand: "in der Vorwand", putz: "vor der Wand (sichtbar)" };
export const istKeller = (p, gid) => { const g = geschossVon(p, gid) || {}; return /keller|untergescho|souterrain|^ug$|^kg$/i.test(`${g.name || ""} `.trim()) || /^(kg|ug)$/i.test(g.kurz || ""); };
const KUECHE = new Set(["spuele", "spuele_gs", "gewerbespuele", "geschirrspueler"]);
const cm = (x) => String(rund(x * 100, 1)).replace(".", ",");
const raus = (e) => { const w = ((e.drehung || 0) * Math.PI) / 180; return [-Math.sin(w), Math.cos(w)]; };

// Mauer direkt hinter dem Gegenstand, sonst null
export function wandHinter(p, e) {
  const n = raus(e); let best = null;
  for (const w of p.elemente) if (w.typ === "wand" && w.geschoss === e.geschoss) {
    const l = abstand(w.a, w.b); if (l < 0.05) continue;
    const q = lot(w.a, w.b, e.p), v = [-(w.b[1] - w.a[1]) / l, (w.b[0] - w.a[0]) / l], c = v[0] * n[0] + v[1] * n[1], s = ((e.p[0] - w.a[0]) * v[0] + (e.p[1] - w.a[1]) * v[1]) * Math.sign(c), d = Math.abs(s - w.dicke / 2);
    if (Math.abs(c) < 0.99 || s < 0 || q.t <= 0 || q.t >= 1 || d > 0.03) continue;
    if (!best || d < best.d - 1e-4 || (d < best.d + 1e-4 && w.dicke > best.w.dicke)) best = { w, d };
  }
  return best && best.w;
}
// So tief muss der Schlitz für diesen Gegenstand werden (wie in durchbrueche.js: Rohrmitte + Rohr + Luft)
export function schlitzTiefeFuer(p, e) {
  const luft = einstellung(p).luft, flach = { ...e, einbau: "wand", vorwand: 0 }, n = raus(e), daemm = (m) => (MEDIEN[m].gewerk === "trinkwasser" ? 0.009 : 0);
  return Math.max(0, ...anschluesse(flach, p.massstab).filter((a) => a.inWand).map((a) => Math.ceil((-((a.p[0] - e.p[0]) * n[0] + (a.p[1] - e.p[1]) * n[1]) + radius(a.medium, a.dn, daemm(a.medium)) + luft) * 100 - 1e-6) / 100));
}
// Sitzt auf der anderen Seite derselben Mauer schon etwas im Schlitz? Dann bliebe zu wenig Wand stehen.
function gegenueber(p, e, w) {
  const n = raus(e), breit = (x) => (x.breite || eintrag(x).breite || 0.3) / 2;
  return p.elemente.some((x) => { if (x === e || x.id === e.id || x.typ !== "gegenstand" || x.einbau !== "wand" || x.geschoss !== e.geschoss) return false; const m = raus(x); return m[0] * n[0] + m[1] * n[1] < -0.99 && wandHinter(p, x) === w && Math.abs((x.p[0] - e.p[0]) * n[1] - (x.p[1] - e.p[1]) * n[0]) < breit(x) + breit(e); });
}
const restVon = (p, e, w) => w.dicke - schlitzTiefeFuer(p, e) - (gegenueber(p, e, w) ? schlitzTiefeFuer(p, e) : 0);
// Wie gehört der Gegenstand eingebaut? Ändert nichts, liefert { einbau, vorwand } (leer = keine Mauer dahinter oder nichts anzuschließen)
export function einbauFuer(p, e) {
  if (e.typ !== "gegenstand" || !(KATALOG[e.art] || {}).anDerWand) return {};
  const w = wandHinter(p, e); if (!w) return {};
  const vor = () => ({ einbau: "vorwand", vorwand: bauAus((p.einstellungen || {}).routing).vorwand });
  if (e.einbauWahl) return e.einbauWahl === "vorwand" ? vor() : { einbau: e.einbauWahl };
  if (istKeller(p, e.geschoss)) return { einbau: "putz" };
  if (anschluesse(e, p.massstab).some((a) => a.medium === "sw" && a.dn >= 80)) return vor(); // WC: Das dicke Rohr und der Spülkasten brauchen immer eine Vorwand
  // Keine Wasserrohre in Außenwänden (Frost, Wärmedämmung). In der Küche laufen sie dann hinter den Schränken vor der Wand.
  if (w.art === "aussen") return KUECHE.has(e.art) ? { einbau: "putz" } : vor();
  return restVon(p, e, w) >= Math.max(einstellung(p).rest, restwand(w.dicke)) - 1e-6 ? { einbau: "wand" } : vor();
}

// Einbau eintragen. Was schon angeschlossen ist, bekommt ein gerades Stück bis zum neuen Anschluss. Ändert p, aber keine alten Objekte.
export function setzeEinbau(p, id, neu) {
  const i = p.elemente.findIndex((e) => e.id === id), e = p.elemente[i]; if (!e) return;
  const n = { ...e }; delete n.einbau; delete n.vorwand; if (neu.einbau) n.einbau = neu.einbau; if (neu.vorwand) n.vorwand = neu.vorwand;
  ersetzen(p, n);
}
// Einen Gegenstand gegen seine geänderte Fassung (gleiche Id) tauschen. Rohre an seinen Anschlüssen kommen mit. → Zahl der mitgezogenen Rohre
export function ersetzen(p, n) {
  const i = p.elemente.findIndex((e) => e.id === n.id), e = p.elemente[i]; if (!e) return 0;
  const an = anschluesse(n, p.massstab), versatz = anschluesse(e, p.massstab).map((a) => ({ m: a.medium, alt: a.p, neu: (an.find((x) => x.id === a.id) || an.find((x) => x.medium === a.medium) || a).p })).filter((x) => abstand(x.alt, x.neu) > 1e-4 || Math.abs((x.alt[2] || 0) - (x.neu[2] || 0)) > 1e-4);
  if (!versatz.length) { p.elemente = p.elemente.map((x, j) => (j === i ? n : x)); return 0; }
  let mit = 0;
  p.elemente = p.elemente.map((l, j) => {
    if (j === i) return n;
    if (l.typ !== "leitung" || l.geschoss !== e.geschoss) return l;
    let r = l;
    for (const vorn of [true, false]) {
      const q = r.punkte[vorn ? 0 : r.punkte.length - 1], v = versatz.find((x) => passt(x.m, l.medium) && abstand(x.alt, q) < 0.01); if (!v) continue;
      r = hoeheMit(abstand(v.alt, v.neu) > 1e-4 ? verlaengern(r, vorn, v.neu) : r, vorn, v);
    }
    if (r !== l) { mit++; if (ausHaus(l)) r.haus = { ...l.haus, spur: spurVon(r) }; }
    return r;
  });
  return mit;
}
// Endet ein senkrechtes Stück genau am Anschluss, endet es auch auf dessen neuer Höhe
function hoeheMit(l, vorn, v) {
  const n = l.punkte.length, j = vorn ? 0 : n - 1, q = l.punkte[j], davor = l.punkte[vorn ? 1 : n - 2]; if (q[2] == null || Math.abs(v.alt[2] - v.neu[2]) < 1e-4 || Math.abs(q[2] - v.alt[2]) > 0.02 || !davor || abstand(q, davor) > 1e-3) return l;
  return { ...l, punkte: l.punkte.map((x, k) => (k === j ? [x[0], x[1], v.neu[2]] : x)) };
}
function verlaengern(l, vorn, ziel) {
  const alt = vorn ? [...l.punkte].reverse() : l.punkte, q = alt[alt.length - 1]; let k = alt.length - 1;
  while (k > 0 && abstand(alt[k - 1], q) < 1e-3) k--; // k = Fuß des senkrechten Stücks
  const zu = (x) => [ziel[0], ziel[1], ...x.slice(2)], davor = alt[k - 1], zurueck = davor && lot(davor, alt[k], ziel).d < 1e-3 && abstand(davor, ziel) > 0.01 && lot(davor, alt[k], ziel).t < 1 - 1e-6, weiter = davor && !zurueck && lot(davor, ziel, alt[k]).d < 1e-3;
  const punkte = [...alt.slice(0, k), ...(zurueck || weiter ? [] : [alt[k]]), ...alt.slice(k).map(zu)], stand = l.auto && !vonHandGeaendert(l);
  const lang = (m) => m.reduce((s, x, i) => s + (i ? Math.hypot(abstand(m[i - 1], x), punktZ(l, x) - punktZ(l, m[i - 1])) : 0), 0), d = lang(punkte) - lang(alt);
  const n = { ...l, punkte: vorn ? punkte.reverse() : punkte };
  if (stand) n.auto = { ...l.auto, spur: spur(n.punkte) };
  if (l.abschnitte && l.abschnitte.length) { n.abschnitte = l.abschnitte.map((a, i) => ({ ...a, von: rund(vorn && i ? a.von + d : a.von), bis: rund(vorn || i === l.abschnitte.length - 1 ? a.bis + d : a.bis) })); if (n.abschnitte.some((a) => a.bis <= a.von)) delete n.abschnitte; }
  return n;
}
// Alle Gegenstände eines Geschosses richtig einbauen. Ändert die Elemente in p, liefert [{ id, einbau, vorwand }] für anwenden()
export function einbauen(p, gid) {
  const r = [];
  for (const { id } of p.elemente.filter((e) => e.geschoss === gid && e.typ === "gegenstand" && (KATALOG[e.art] || {}).anDerWand)) {
    const e = p.elemente.find((x) => x.id === id), neu = einbauFuer(p, e); if ((neu.einbau || "") === (e.einbau || "") && (neu.vorwand || 0) === (e.vorwand || 0)) continue;
    setzeEinbau(p, id, neu); r.push({ id, einbau: neu.einbau || null, vorwand: neu.vorwand || null });
  }
  return r;
}
// Von Hand festlegen (Eigenschaft „Einbau“), wahl "" = das Programm entscheidet
export function einbauWaehlen(p, ids, wahl) {
  for (const id of ids) { const e = p.elemente.find((x) => x.id === id); if (!e) continue; if (EINBAU[wahl]) e.einbauWahl = wahl; else delete e.einbauWahl; setzeEinbau(p, id, einbauFuer(p, e)); }
}

const liste = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " und " + l[l.length - 1] : l[0]);
// Hinweise zu Schlitzen und Vorwänden eines Geschosses: [{ text, els, p }]
export function einbauHinweise(p, gid) {
  const aus = [], hier = p.elemente.filter((e) => e.geschoss === gid && e.typ === "gegenstand"), rest0 = einstellung(p).rest, schl = [], kante = (e, y0) => { const k = eintrag(e), b = (e.breite || k.breite) / 2 - 0.01; return [[-b, y0], [b, y0], [b, k.tiefe - 0.01], [-b, k.tiefe - 0.01]].map((q) => insWelt(e, q)); };
  for (const e of hier) {
    if (e.einbauWahl && !wandHinter(p, e)) { aus.push({ els: [e.id], p: e.p, text: `${nameVon(p, e)}: „${EINBAU[e.einbauWahl]}“ ist eingestellt, aber direkt dahinter steht keine Wand. Gegenstand mit dem Rücken an die Wand schieben, dann gilt die Einstellung.` }); continue; }
    const w = e.einbau && wandHinter(p, e); if (!w) continue;
    if (e.einbau === "wand") {
      const t = schlitzTiefeFuer(p, e), bleibt = restVon(p, e, w), rest = Math.max(rest0, restwand(w.dicke));
      if (bleibt < rest - 1e-6) aus.push({ els: [e.id, w.id], p: e.p, text: `${nameVon(p, e)}: Die Wand ist nur ${cm(w.dicke)} cm dick. Nach dem Schlitz (${cm(t)} cm tief${gegenueber(p, e, w) ? ", auf der Rückseite sitzt noch einer" : ""}) ${bleibt > 0.005 ? `blieben ${cm(bleibt)} cm stehen` : "bliebe nichts stehen"}. Besser in die Vorwand legen: Eigenschaft „Einbau“ auf „automatisch“ stellen.` });
      else schl.push({ e, w });
    } else if (e.einbau === "vorwand") {
      const u = kante(e, 0.01), r = raumBei(p, gid, insWelt(e, [0, 0.1])), stoss = hier.some((x) => { const k = x.id !== e.id && KATALOG[x.art]; if (!k || k.papier || k.mittig || k.inLeitung) return false; const v = kante(x, 0.01), mitte = (m) => [(m[0][0] + m[2][0]) / 2, (m[0][1] + m[2][1]) / 2]; return u.some((q) => imUmriss(v, q)) || v.some((q) => imUmriss(u, q)) || imUmriss(u, mitte(v)); });
      if (stoss || (r && u.some((q) => !imUmriss(r.umriss, q) && r.umriss.every((a, i) => lot(a, r.umriss[(i + 1) % r.umriss.length], q).d > 0.02)))) aus.push({ els: [e.id], p: e.p, text: `${nameVon(p, e)}: Mit der Vorwand (${cm(e.vorwand)} cm) wird es zu eng. Gegenstand versetzen oder an eine dickere Wand stellen.` });
    }
  }
  if (schl.length) {
    const aussen = schl.filter((x) => x.w.art === "aussen").length;
    aus.push({ els: schl.map((x) => x.e.id), p: schl[0].e.p, text: `${liste([...new Set(schl.map((x) => nameVon(p, x.e)))])}: Wandscheiben und Rohre liegen im Wandschlitz. Die Schlitztiefe ist nicht mit der Norm abgeglichen, bitte vom Statiker freigeben lassen.${aussen ? " In der Außenwand muss hinter dem Rohr genug Dämmung bleiben." : ""}` });
  }
  return aus;
}
