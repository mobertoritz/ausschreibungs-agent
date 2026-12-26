// =====================================================================
//  TGA-CAD – Heizungsnetz bemessen (Zweirohr, Vorlauf und Rücklauf)
//
//  netz = { vorlauf: { knoten, strecken, wurzel }, ruecklauf?: { … } }
//    knoten: { id, name?, abnehmer?, lh?, dp? }   abnehmer = gemeinsame Kennung in Vor- und Rücklauf,
//            lh Wassermenge in l/h, dp eigener Druckverlust in mbar (z. B. Fußbodenheizkreis), haupt: Speicher
//    strecken: { id, a, b, laenge, senkrecht?, rohr? (eigene Rohrart), fest? }
//  Kleinstes Rohr mit R ≤ Grenzwert und v ≤ Grenze (Anbindung, Verteilung, Strang und
//  Hauptleitung zum Speicher). Vor- und Rücklauf bekommen dieselbe Dimension.
//  Danach Druckverlust bis zu jedem Abnehmer, Förderhöhe der Pumpe und der
//  Druck, den das Ventil am Abnehmer für den Abgleich wegnehmen muss.
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { rohr, dichte } from "./hydraulik.js";
import { baum, weg, komma as kz, meldung, mindestens, reiheVon, zahl } from "./netz.js";

export const literProStunde = (watt, spreizung) => watt / (1.163 * spreizung);
const kvWert = (lh, mbar) => (lh > 0 && mbar > 0 ? lh / 1000 / Math.sqrt(mbar / 1000) : null);

export function heizungRechnen(netz, opt = {}) {
  const alle = opt.werte || WERTE_STANDARD, H = alle.heizung, R = alle.rohre[opt.rohr || H.rohr] || alle.rohre.kupfer;
  const vl = zahl(opt.vorlauf) ?? H.vorlauf, sp = zahl(opt.spreizung) ?? H.spreizung, dpVentil = zahl(opt.dp_ventil) ?? H.dp_ventil, dpErz = zahl(opt.dp_erzeuger) ?? H.dp_erzeuger;
  const rohrV = (s) => (s.rohr && alle.rohre[s.rohr]) || R, reiheV = (s) => reiheVon(rohrV(s)), meldungen = [], strecken = {}, istV = (k) => k.abnehmer != null;
  if (!(sp > 0)) return { strecken, abnehmer: [], meldungen: [meldung("fehler", "Die Spreizung muss größer als 0 sein.")], pumpe: null };
  const teile = [["vorlauf", vl], ["ruecklauf", vl - sp]].filter(([a]) => netz[a]).map(([art, temp]) => ({ art, temp, b: baum(netz[art], netz[art].wurzel, istV) }));
  // Mit Umschaltventil laufen Warmwasser und Heizung nacheinander: Auf dem gemeinsamen Stück zählt die größere Menge
  const teilMenge = (l) => l.reduce((x, k) => x + (zahl(k.lh) || 0), 0), menge = (l) => (opt.wechsel ? Math.max(teilMenge(l.filter((k) => k.laden)), teilMenge(l.filter((k) => !k.laden))) : teilMenge(l));
  for (const t of teile) {
    meldungen.push(...t.b.meldungen);
    for (const id of t.b.ordnung) {
      const s = t.b.s.get(id);
      s.lh = menge(s.verbraucher.map((k) => t.b.knoten.get(k)));
      s.ls = s.lh / 3600;
      // Wassermenge gilt bei der Temperatur des Netzes; 1,163 Wh/(l·K) enthält bereits die übliche Rundung
      s.haupt = s.verbraucher.some((k) => t.b.knoten.get(k).haupt); // führt zum Speicher, keine Leitung in der Wohnung
      s.vGrenze = s.senkrecht || s.haupt ? H.v_strang : s.verbraucher.length <= 1 ? H.v_anbindung : H.v_verteilung;
      s.grund = s.senkrecht ? "Strang" : s.haupt ? "Hauptleitung" : s.verbraucher.length <= 1 ? "Anbindung" : "Verteilung";
      const reihe = reiheV(s); s.i = reihe.findIndex((r) => { const x = rohr(s.ls, r[2], rohrV(s).k, t.temp); return x.r <= H.r_max + 1e-9 && x.v <= s.vGrenze + 1e-9; });
      if (s.i < 0) { s.i = reihe.length - 1; meldungen.push(meldung("fehler", `${kz(s.lh, 0)} l/h sind für die größte Dimension (${reihe[s.i][1]}) zu viel. Bitte ein anderes Rohr wählen oder das Netz teilen.`, { strecke: id })); }
    }
  }
  // Vor- und Rücklauf zu denselben Heizflächen bekommen dieselbe Dimension (die größere), auch wenn das kühlere Wasser im Rücklauf etwas mehr Reibung hat
  const satz = (t, s) => (s.senkrecht ? "|" : "-") + s.verbraucher.map((k) => t.b.knoten.get(k).abnehmer).sort().join(), groesste = new Map();
  for (const t of teile) for (const s of t.b.s.values()) { const k = satz(t, s), g = groesste.get(k), r = reiheV(s); if (!g || mindestens(g.r, g.i, r, s.i) > g.i || r[s.i][0] > g.r[g.i][0]) groesste.set(k, { r, i: s.i }); }
  for (const t of teile) {
    for (const s of t.b.s.values()) if (s.verbraucher.length) { const g = groesste.get(satz(t, s)); s.i = mindestens(reiheV(s), s.i, g.r, g.i); }
    for (const id of [...t.b.ordnung].reverse()) { const s = t.b.s.get(id), e = s.eltern && t.b.s.get(s.eltern); if (e) e.i = mindestens(reiheV(e), e.i, reiheV(s), s.i); }
    for (const id of t.b.ordnung) {
      const s = t.b.s.get(id); if (!s.verbraucher.length) continue;
      const r = reiheV(s)[s.i], f = s.fest, di = (f && f.di) || r[2], name = f ? f.name || "DN " + f.dn : r[1], x = rohr(s.ls, di, rohrV(s).k, t.temp), w = [], warn = [];
      s.dp = x.r * s.laenge * (1 + H.einzel_zuschlag) / 100; // mbar
      w.push(`${kz(s.lh, 0)} l/h für ${s.verbraucher.length} ${s.verbraucher.length === 1 ? "Heizfläche" : "Heizflächen"} (${kz(s.lh * 1.163 * sp, 0)} W bei ${kz(sp, 0)} K)`);
      if (opt.wechsel && new Set(s.verbraucher.map((k) => !!t.b.knoten.get(k).laden)).size > 1) w.push("Warmwasser und Heizung laufen abwechselnd (Umschaltventil), es zählt die größere Menge");
      if (rohrV(s) !== R) w.push(`Eigene Rohrart: ${rohrV(s).name}`);
      w.push(`${name} (innen ${kz(di, 1)} mm): ${kz(x.r, 0)} Pa/m, ${kz(x.v)} m/s`);
      w.push(`Grenzen: ${H.r_max} Pa/m und ${kz(s.vGrenze, 1)} m/s (${s.grund})`);
      w.push(`Druckverlust ${kz(s.laenge, 1)} m mit ${kz(H.einzel_zuschlag * 100, 0)} % für Bögen und Abzweige: ${kz(s.dp, 1)} mbar`);
      if (f) { w.push("Dimension von Hand festgelegt"); if (x.r > H.r_max || x.v > s.vGrenze) warn.push(`${name} ist festgelegt, aber knapp: ${kz(x.r, 0)} Pa/m und ${kz(x.v)} m/s.`); }
      for (const z of warn) meldungen.push(meldung("warnung", z, { strecke: id }));
      strecken[id] = { dn: f ? f.dn : r[0], rohr: name, durchfluss: s.lh, geschwindigkeit: x.v, r: x.r, druck: s.dp, text: name, rechenweg: w, warnung: warn.join(" ") };
    }
  }
  const vt = teile.find((t) => t.art === "vorlauf"), rt = teile.find((t) => t.art === "ruecklauf"), abnehmer = [];
  if (vt) for (const k of vt.b.knoten.values()) {
    if (!istV(k) || !vt.b.besucht.has(k.id)) continue;
    const dpV = weg(vt.b, k.id).reduce((x, s) => x + (s.dp || 0), 0), kr = rt && [...rt.b.knoten.values()].find((x) => x.abnehmer === k.abnehmer && rt.b.besucht.has(x.id));
    const dpR = kr ? weg(rt.b, kr.id).reduce((x, s) => x + (s.dp || 0), 0) : dpV;
    abnehmer.push({ id: k.abnehmer, knoten: k.id, name: k.name, lh: zahl(k.lh) || 0, dp_netz: dpV + dpR, dp_eigen: zahl(k.dp) || 0, dp: dpV + dpR + (zahl(k.dp) || 0) + dpVentil, gespiegelt: !kr });
  }
  if (abnehmer.some((a) => a.gespiegelt)) meldungen.push(meldung("warnung", rt ? "Bei einem Teil der Heizflächen fehlt der Rücklauf, dafür wurde der Druckverlust des Vorlaufs angesetzt." : "Es ist kein Rücklauf gezeichnet. Für den Druckverlust wurde er wie der Vorlauf angesetzt."));
  for (const a of abnehmer) if (!(a.lh > 0)) meldungen.push(meldung("fehler", `${a.name || "Eine Heizfläche"} hat keine Leistung. Bitte am Raum die Heizlast oder am Heizkörper die Leistung eintragen.`, { knoten: a.knoten }));
  if (!abnehmer.length && !meldungen.some((m) => m.stufe === "fehler")) meldungen.push(meldung("fehler", "Es ist keine Heizfläche an den Vorlauf angeschlossen."));
  const kritisch = abnehmer.reduce((a, b) => (!a || b.dp > a.dp ? b : a), null);
  for (const a of abnehmer) { a.dp_ventil = dpVentil + kritisch.dp - a.dp; a.kv = kvWert(a.lh, a.dp_ventil); }
  const lh = vt ? menge([...vt.b.knoten.values()].filter((k) => istV(k) && vt.b.besucht.has(k.id))) : 0, mbar = kritisch ? kritisch.dp + dpErz : 0;
  return { strecken, abnehmer, meldungen, kritisch, vorlauf: vl, spreizung: sp, rohr: R.name, pumpe: kritisch ? { lh, mbar, meter: mbar * 100 / (dichte(vl) * 9.81) } : null };
}
