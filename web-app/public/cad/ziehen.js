// =====================================================================
//  TGA-CAD – Direkt mit der Maus ziehen: Gegenstand umsetzen, Vorschau rechnen, Warnungen (ohne Oberfläche, testbar)
//  Die Bewegungen selbst stehen in bearbeiten.js, die Bedienung in freecad-tga/tga/direkt.py.
// =====================================================================
import * as bearbeiten from "./bearbeiten.js";
import { einbauFuer, setzeEinbau, wandHinter } from "./einbau.js";
import { KATALOG } from "./katalog.js";
import { MEDIEN, TOLERANZ, abstand, anschluesse, durchGeraete, hindernis, imUmriss, lot, passt, rund } from "./modell.js";
import { wandUmriss } from "./szene.js";

// Gegenstand an die Stelle q setzen und dabei auf „drehung“ drehen (andere Wand). Angeschlossene Leitungen kommen mit, außer mit opt.loesen.
export function umsetzen(p, id, q, drehung = null, opt = {}) {
  const e = p.elemente.find((x) => x.id === id); if (!e || e.typ !== "gegenstand") return p;
  const c = [...e.p], dreh = drehung == null ? 0 : ((((drehung - (e.drehung || 0)) % 360) + 540) % 360) - 180, w = (dreh * Math.PI) / 180, C = Math.cos(w), S = Math.sin(w), vorher = wandHinter(p, e);
  bearbeiten.transformieren(p, [id], (k) => { const x = k[0] - c[0], y = k[1] - c[1]; return [q[0] + x * C - y * S, q[1] + x * S + y * C]; }, { dreh, loesen: opt.loesen });
  const neu = p.elemente.find((x) => x.id === id), jetzt = wandHinter(p, neu);
  // Andere Wand: Schlitz oder Vorwand neu entscheiden. An derselben Wand bleibt es, wie es war.
  if ((KATALOG[neu.art] || {}).anDerWand && jetzt !== vorher) setzeEinbau(p, id, einbauFuer(p, neu));
  if (Math.abs(dreh) > 0.5 && !opt.loesen) for (const a of anschluesse(p.elemente.find((x) => x.id === id), p.massstab)) neuAnschliessen(p, p.elemente.find((x) => x.id === id), a);
  return p;
}
const kreuzt = (a, b, c, d) => { const o = (p, q, r) => Math.sign(rund((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), 6)); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
// Das Gerät steht jetzt anders herum: Läuft seine Leitung dadurch durch ein Gerät oder schräg, bekommt sie ein neues letztes Stück, das von vorn an den Anschluss kommt
function neuAnschliessen(p, geraet, a) {
  const e = p.elemente.find((x) => x.typ === "leitung" && x.geschoss === geraet.geschoss && passt(x.medium, a.medium) && enden(x).some((q) => abstand(q, a.p) <= TOLERANZ * 1.5)); if (!e) return;
  const hinten = abstand(enden(e)[1], a.p) <= TOLERANZ * 1.5, alt = hinten ? e.punkte : [...e.punkte].reverse(), n = alt.length; // alt läuft jetzt zum Gerät hin
  const hier = p.elemente.filter((x) => x.geschoss === e.geschoss && x !== e), rohre = hier.filter((x) => x.typ === "leitung"), dicht = (l) => durchGeraete(p, e.geschoss, [{ ...e, punkte: l }]).length;
  if (!dicht(alt) && !alt.some((q, i) => i && bearbeiten.istSchraeg(alt[i - 1], q))) return;
  if (alt.some((q) => q[2] != null)) return; // echte Höhen: das gehört in „Leitungen verlegen“, dort werden auch die Höhen neu geordnet
  const w = ((geraet.drehung || 0) * Math.PI) / 180, raus = [-Math.sin(w), Math.cos(w)], tief = (a.p[0] - geraet.p[0]) * raus[0] + (a.p[1] - geraet.p[1]) * raus[1], k = KATALOG[geraet.art] || {}, vorn = (geraet.tiefe || k.tiefe || 0.2) + (geraet.vorwand || 0) - tief;
  const belegt = (i) => rohre.some((x) => passt(x.medium, e.medium) && enden(x).some((q) => alt.some((_, j) => j > i && lot(alt[j - 1], alt[j], q).d <= TOLERANZ * 1.5 && abstand(q, alt[i]) > 0.01)));
  const preis = (l) => {
    let s = dicht(l) * 100;
    for (let i = 1; i < l.length; i++) {
      s += abstand(l[i - 1], l[i]) + 0.4;
      if (i > 1) { const u = [l[i - 1][0] - l[i - 2][0], l[i - 1][1] - l[i - 2][1]], v = [l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]]; if (u[0] * v[0] + u[1] * v[1] < -1e-6) s += 50; } // kehrt nicht um
      for (const x of rohre) for (let j = 1; j < x.punkte.length; j++) { const c = x.punkte[j - 1], d = x.punkte[j]; if (kreuzt(l[i - 1], l[i], c, d)) s += 1.5; else if ([0.25, 0.5, 0.75].filter((t) => lot(c, d, [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]).d < 0.05).length > 1) s += 10; }
    }
    return s;
  };
  let best = { l: alt, s: preis(alt) + (alt.some((q, i) => i && bearbeiten.istSchraeg(alt[i - 1], q)) ? 20 : 0) };
  for (let i = n - 2; i >= 0 && !belegt(i); i--) for (const d of [0.1, 0.2, 0.3]) for (const v of [2, 3]) {
    const davor = [a.p[0] + raus[0] * (vorn + d), a.p[1] + raus[1] * (vorn + d)], l = bearbeiten.bereinigen([...alt.slice(0, i + 1), ...bearbeiten.knick(alt[i], davor, v).slice(1), alt[n - 1]]), s = preis(l);
    if (s < best.s - 1e-6) best = { l, s };
  }
  if (best.l !== alt) { e.punkte = hinten ? best.l : [...best.l].reverse(); delete e.abschnitte; }
}

const enden = (e) => [e.punkte[0], e.punkte[e.punkte.length - 1]];
function haengt(p, e, q) {
  return p.elemente.some((x) => x !== e && x.geschoss === e.geschoss && (x.typ === "leitung"
    ? passt(x.medium, e.medium) && x.punkte.some((b, i) => i && lot(x.punkte[i - 1], b, q).d <= TOLERANZ * 1.5)
    : anschluesse(x, p.massstab).some((a) => passt(a.medium, e.medium) && abstand(a.p, q) <= TOLERANZ * 1.5)));
}
const name = (e) => (e.typ === "leitung" ? MEDIEN[e.medium].name : e.name || (KATALOG[e.art] || {}).name || "Gegenstand");
// Was an diesen Teilen so nicht gebaut werden kann: Map Schlüssel → Text. „nur“ sind die Ids, die geprüft werden.
export function maengel(p, nur) {
  const r = new Map(), teile = p.elemente.filter((e) => nur.has(e.id)), mauern = new Map();
  const waende = (gid) => { if (!mauern.has(gid)) { const l = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid); mauern.set(gid, l.map((w) => wandUmriss(w, l))); } return mauern.get(gid); };
  const raeume = (gid) => p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid), drin = (gid, q) => raeume(gid).some((e) => imUmriss(e.umriss, q)) || waende(gid).some((u) => imUmriss(u, q));
  for (const gid of new Set(teile.map((e) => e.geschoss))) {
    const geraet = teile.some((e) => e.typ === "gegenstand" && e.geschoss === gid);
    for (const { el, geraet: g } of durchGeraete(p, gid, geraet ? p.elemente : teile)) if (nur.has(el.id) || nur.has(g.id)) r.set(`durch ${el.id} ${g.id}`, `${name(el)} läuft durch: ${name(g)}`);
  }
  for (const e of teile) {
    if (e.typ === "leitung") {
      enden(e).forEach((q, i) => { if (!haengt(p, e, q)) r.set(`lose ${e.id} ${i}`, `${name(e)}: Ende ist nicht mehr angeschlossen`); });
      e.punkte.forEach((b, i) => { // längs in der Mauer: geht nur mit Schlitz, quer hindurch ist in Ordnung
        const a = e.punkte[i - 1], l = i ? abstand(a, b) : 0; if (l < 0.4) return;
        if (waende(e.geschoss).some((u) => { let n = 0; for (let k = 0; k <= 20; k++) if (imUmriss(u, [a[0] + ((b[0] - a[0]) * k) / 20, a[1] + ((b[1] - a[1]) * k) / 20])) n++; return n * l / 21 > 0.6 && n > 6; })) r.set(`mauer ${e.id}`, `${name(e)} liegt längs in der Wand`);
      });
      if (raeume(e.geschoss).length && MEDIEN[e.medium].gewerk !== "abwasser" && e.punkte.some((q) => !drin(e.geschoss, q))) r.set(`draussen ${e.id}`, `${name(e)} liegt außerhalb des Hauses`);
    } else if (e.typ === "gegenstand" && !(KATALOG[e.art] || {}).inLeitung) {
      const h = hindernis(e, -0.02), k = KATALOG[e.art] || {}; if (!h && k.papier) continue;
      const b = (e.breite || k.breite || 0.3) / 2 - 0.02, t = (e.tiefe || k.tiefe || 0.3), w = ((e.drehung || 0) * Math.PI) / 180, v = e.vorwand || 0;
      const ort = (x, y) => [e.p[0] + x * Math.cos(w) - (y + v) * Math.sin(w), e.p[1] + x * Math.sin(w) + (y + v) * Math.cos(w)], punkte = [[-b, 0.02], [b, 0.02], [-b, t - 0.02], [b, t - 0.02], [0, t / 2]].map(([x, y]) => ort(x, k.mittig ? y - t / 2 : y));
      if (punkte.some((q) => waende(e.geschoss).some((u) => imUmriss(u, q)))) r.set(`wand ${e.id}`, `${name(e)} steht in der Wand`);
      else if (e.art !== "waermepumpe" && raeume(e.geschoss).length && !drin(e.geschoss, punkte[4])) r.set(`draussen ${e.id}`, `${name(e)} steht außerhalb des Hauses`);
      for (const x of h ? p.elemente : []) if (x.id !== e.id && x.geschoss === e.geschoss) { const f = hindernis(x, -0.02); if (f && (h.some((q) => imUmriss(f, q)) || f.some((q) => imUmriss(h, q)))) r.set(`auf ${e.id} ${x.id}`, `${name(e)} überschneidet: ${name(x)}`); }
    }
  }
  return r;
}

// Bewegung ausprobieren, ohne das echte Projekt anzufassen (p ist eine Kopie): { leitungen: [geänderte], gegenstand, warnung: [neu entstandene Mängel] }
export function probe(p, fn, argumente, ids) {
  const alt = new Map(p.elemente.map((e) => [e.id, JSON.stringify([e.punkte, e.p, e.drehung, e.einbau])])), vor = JSON.parse(JSON.stringify(p));
  (fn === "umsetzen" ? umsetzen : bearbeiten[fn])(p, ...argumente);
  const anders = p.elemente.filter((e) => alt.get(e.id) !== JSON.stringify([e.punkte, e.p, e.drehung, e.einbau])), nur = new Set([...ids, ...anders.map((e) => e.id)]);
  // Bleibt eine Leitung liegen, obwohl ihr Anschluss wegwandert (gelöst), gehört sie auch geprüft
  const weg = vor.elemente.filter((e) => nur.has(e.id)).flatMap((e) => (e.typ === "leitung" ? enden(e) : anschluesse(e, p.massstab).map((a) => a.p)).map((q) => ({ g: e.geschoss, q })));
  for (const e of vor.elemente) if (e.typ === "leitung" && weg.some((x) => x.g === e.geschoss && enden(e).some((q) => abstand(q, x.q) <= TOLERANZ * 1.5))) nur.add(e.id);
  const vorher = maengel(vor, nur), warnung = [...new Set([...maengel(p, nur)].filter(([k]) => !vorher.has(k)).map(([, t]) => t))];
  return { leitungen: anders.filter((e) => e.typ === "leitung"), gegenstaende: anders.filter((e) => e.typ === "gegenstand"), straenge: anders.filter((e) => e.typ === "strang"), warnung };
}
