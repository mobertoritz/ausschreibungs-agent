// =====================================================================
//  TGA-CAD – Trinkwasser bemessen (kalt und warm)
//
//  netz = { kalt: { knoten, strecken, wurzel }, warm?: [{ knoten, strecken, wurzel, speicher, dp_geraet? (bar) }] }
//    knoten:   { id, name?, einheit?, vr?, dauer?, p?, gruppe?, z?, speicher? }
//              vr l/s, p Mindestfließdruck in bar, z Höhe in m, einheit = Nutzungseinheit (Bad, Küche …),
//              speicher: Kennung des Erwärmers, an dem ein Warmwassernetz hängt
//    strecken: { id, a, b, laenge, rohr? (eigene Rohrart), fest? { dn, name, di }, zeta_dp? (Pa zusätzlich, z. B. Filter), umlauf? (m, die durch Zirkulation warm bleiben) }
//  Rechenweg:
//    1. Summendurchfluss je Teilstrecke, Spitzendurchfluss V̇_S = a·(ΣV̇_R)^b − c.
//       Eine Nutzungseinheit bringt höchstens ihre zwei größten Entnahmestellen.
//       Kleinerer Wert aus Formel und Summe der Einheiten gilt. Dauerverbraucher kommen dazu.
//    2. Kleinstes Rohr, das die Geschwindigkeitsgrenze einhält.
//    3. Druck bis zu jeder Entnahmestelle. Reicht er nicht, wird auf dem
//       schlechtesten Weg das Rohr mit dem größten Druckgefälle vergrößert.
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { rohr, dichte, G } from "./hydraulik.js";
import { baum, weg, komma as kz, meldung, mindestens, reiheVon, zahl } from "./netz.js";

export function spitzendurchfluss(summe, [a, b, c], von = 0.2) {
  if (!(summe > 0)) return 0;
  return summe < von ? summe : Math.min(summe, a * summe ** b - c);
}

// Spitze einer Nutzungseinheit: gleichartige zählen einmal, dann die zwei größten
export function einheitSpitze(liste) {
  const gruppen = new Map(); let i = 0;
  for (const e of liste) { const g = e.gruppe || "_" + i++; gruppen.set(g, Math.max(gruppen.get(g) || 0, e.vr)); }
  return [...gruppen.values()].sort((x, y) => y - x).slice(0, 2).reduce((s, x) => s + x, 0);
}

export function maassgebend(entnahmen, W, nutzung) {
  const dauer = entnahmen.filter((e) => e.dauer), normal = entnahmen.filter((e) => !e.dauer);
  const einheiten = new Map(); let i = 0;
  for (const e of normal) { const k = e.einheit ?? "_" + i++; if (!einheiten.has(k)) einheiten.set(k, []); einheiten.get(k).push(e); }
  const summeEinheiten = [...einheiten.values()].reduce((s, l) => s + einheitSpitze(l), 0);
  const roh = normal.reduce((s, e) => s + e.vr, 0), basis = W.summe_je_einheit_begrenzt ? summeEinheiten : roh;
  const formel = spitzendurchfluss(basis, W.spitze[nutzung] || W.spitze.wohnen, W.spitze_von);
  const vD = dauer.reduce((s, e) => s + e.vr, 0);
  return { summe: roh + vD, basis, formel, einheiten: summeEinheiten, anzahlEinheiten: einheiten.size, dauer: vD, q: Math.min(formel, summeEinheiten) + vD };
}

export function trinkwasserRechnen(netz, opt = {}) {
  const alle = opt.werte || WERTE_STANDARD, W = alle.trinkwasser, R = alle.rohre[opt.rohr || W.rohr] || alle.rohre.verbund, nutzung = opt.nutzung || "wohnen";
  const druck = zahl(opt.versorgungsdruck) ?? W.versorgungsdruck, meldungen = [], strecken = {}, stellen = [];
  const rohrV = (s) => (s.rohr && alle.rohre[s.rohr]) || R, reiheV = (s) => reiheVon(rohrV(s));
  const istV = (k) => (zahl(k.vr) || 0) > 0 || k.speicher != null;
  const teile = [];
  for (const w of netz.warm || []) teile.push({ art: "warm", temp: W.temp_warm, netz: w, b: baum(w, w.wurzel, istV) });
  if (netz.kalt) teile.push({ art: "kalt", temp: W.temp_kalt, netz: netz.kalt, b: baum(netz.kalt, netz.kalt.wurzel, istV) });
  for (const t of teile) meldungen.push(...t.b.meldungen);
  const warmVon = (sp) => teile.filter((t) => t.art === "warm" && t.netz.speicher === sp);

  // 1. Durchfluss
  const entnahmen = (t, ids) => ids.flatMap((id) => {
    const k = t.b.knoten.get(id), l = zahl(k.vr) > 0 ? [{ vr: Number(k.vr), dauer: k.dauer, gruppe: k.gruppe, einheit: k.einheit }] : [];
    // Kaltwasser zum Speicher trägt das Warmwasser mit; eigene Einheit, denn an der Armatur fließt beides
    if (k.speicher != null) for (const w of warmVon(k.speicher)) l.push(...entnahmen(w, [...w.b.knoten.values()].filter((x) => zahl(x.vr) > 0 && w.b.besucht.has(x.id)).map((x) => x.id)).map((x) => ({ ...x, einheit: x.einheit == null ? undefined : "warm|" + x.einheit })));
    return l;
  });
  const dim = new Map(); // Strecken-id → Index in der Reihe
  for (const t of teile) for (const id of t.b.ordnung) {
    const s = t.b.s.get(id), m = s.verbraucher.length ? maassgebend(entnahmen(t, s.verbraucher), W, nutzung) : null;
    s.m = m; s.q = m ? m.q : 0;
    if (m && m.basis > W.spitze_bis) meldungen.push(meldung("fehler", `Mehr als ${W.spitze_bis} l/s: dafür gilt die Formel nicht.`, { strecke: id }));
    const reihe = reiheV(s); let i = reihe.findIndex((r) => rohr(s.q, r[2], rohrV(s).k, t.temp).v <= W.v_max + 1e-9);
    if (i < 0) { i = reihe.length - 1; meldungen.push(meldung("fehler", `${kz(s.q)} l/s sind für die größte Dimension (${reihe[i][1]}) zu viel. Bitte ein anderes Rohr wählen.`, { strecke: id })); }
    dim.set(id, i);
  }
  const di = (s) => (s.fest && s.fest.di) || reiheV(s)[dim.get(s.id)][2];
  // Zur Quelle hin nie dünner werden
  const glaetten = () => { for (const t of teile) for (const id of [...t.b.ordnung].reverse()) { const s = t.b.s.get(id); if (s.eltern) dim.set(s.eltern, mindestens(reiheV(t.b.s.get(s.eltern)), dim.get(s.eltern), reiheV(s), dim.get(id))); } };
  glaetten();
  const verlust = (s, temp) => (s.verbraucher.length ? rohr(s.q, di(s), rohrV(s).k, temp).r * s.laenge / (1 - W.einzel_anteil) : 0) + (zahl(s.zeta_dp) || 0); // Pa

  // 2. Druck an jeder Entnahmestelle
  const kalt = teile.find((t) => t.art === "kalt");
  const zVon = (t, id) => zahl(t.b.knoten.get(id).z) || 0;
  const fest = W.dp_zaehler + W.dp_filter;
  function druecke() {
    const l = [];
    for (const t of teile) {
      let vorher = 0, vorWeg = [], z0 = kalt ? zVon(kalt, kalt.netz.wurzel) : zVon(t, t.netz.wurzel), geraet = 0;
      if (t.art === "warm" && kalt) {
        const sp = [...kalt.b.knoten.values()].find((k) => k.speicher === t.netz.speicher && kalt.b.besucht.has(k.id));
        if (sp) { vorWeg = weg(kalt.b, sp.id).map((s) => ({ s, temp: kalt.temp })); vorher = vorWeg.reduce((x, y) => x + verlust(y.s, y.temp), 0); }
        geraet = zahl(t.netz.dp_geraet) ?? W.dp_erwaermer;
      }
      for (const k of t.b.knoten.values()) {
        if (!(zahl(k.vr) > 0) || !t.b.besucht.has(k.id)) continue;
        const w = weg(t.b, k.id).map((s) => ({ s, temp: t.temp })), dpRohr = vorher + w.reduce((x, y) => x + verlust(y.s, y.temp), 0);
        const hoehe = (zVon(t, k.id) - z0) * dichte(10) * G / 1e5, noetig = zahl(k.p) ?? 1;
        const rest = druck - fest - geraet - hoehe - dpRohr / 1e5;
        l.push({ knoten: k.id, name: k.name, art: t.art, laenge: w.reduce((x, y) => x + y.s.laenge, 0), dp_rohr: dpRohr / 1e5, hoehe, geraet, druck: rest, noetig, reserve: rest - noetig, weg: [...w, ...vorWeg],
          liter: w.reduce((x, y) => x + Math.PI * (di(y.s) / 2000) ** 2 * Math.max(0, y.s.laenge - (y.s.umlauf || 0)) * 1000, 0) });
      }
    }
    return l;
  }
  let st = druecke();
  for (let n = 0; n < 2000; n++) {
    const s0 = st.reduce((a, b) => (!a || b.reserve < a.reserve ? b : a), null);
    if (!s0 || s0.reserve >= 0) break;
    const kand = s0.weg.filter((x) => !x.s.fest && dim.get(x.s.id) < reiheV(x.s).length - 1 && x.s.laenge > 0)
      .sort((a, b) => rohr(b.s.q, di(b.s), rohrV(b.s).k, b.temp).r - rohr(a.s.q, di(a.s), rohrV(a.s).k, a.temp).r)[0];
    if (!kand || rohr(kand.s.q, di(kand.s), rohrV(kand.s).k, kand.temp).r < 50) break; // größer bringt nichts mehr
    dim.set(kand.s.id, dim.get(kand.s.id) + 1); kand.s.wegenDruck = true;
    glaetten(); st = druecke();
  }
  const kritisch = st.reduce((a, b) => (!a || b.reserve < a.reserve ? b : a), null);
  if (kritisch && kritisch.reserve < 0) meldungen.push(meldung("fehler", `Der Druck reicht nicht bis ${kritisch.name || "zur letzten Entnahmestelle"}: ${kz(kritisch.druck, 1)} bar statt ${kz(kritisch.noetig, 1)} bar. Größere Rohre helfen nicht mehr, nötig ist mehr Versorgungsdruck oder eine Druckerhöhung.`, { knoten: kritisch.knoten }));

  // 3. Ausgabe
  for (const t of teile) for (const id of t.b.ordnung) {
    const s = t.b.s.get(id), m = s.m; if (!m) continue;
    const r = reiheV(s)[dim.get(id)], f = s.fest, name = f ? f.name || "DN " + f.dn : r[1], x = rohr(s.q, di(s), rohrV(s).k, t.temp), w = [], warn = [];
    w.push(`Summe der Litermengen ${kz(m.summe)} l/s aus ${s.verbraucher.length} Anschl${s.verbraucher.length === 1 ? "uss" : "üssen"}`);
    const [a, b, c] = W.spitze[nutzung] || W.spitze.wohnen;
    if (m.basis >= W.spitze_von) w.push(`Spitze nach Formel: ${kz(a)} · ${kz(m.basis)}^${kz(b)} − ${kz(c)} = ${kz(m.formel)} l/s`);
    if (m.anzahlEinheiten && m.einheiten < m.summe - m.dauer - 1e-9) w.push(`Je Nutzungseinheit laufen höchstens zwei Entnahmestellen zugleich: ${kz(m.einheiten)} l/s`);
    if (m.dauer) w.push(`Dauerverbraucher zusätzlich ${kz(m.dauer)} l/s`);
    w.push(`Maßgebend ${kz(s.q)} l/s`);
    if (rohrV(s) !== R) w.push(`Eigene Rohrart: ${rohrV(s).name}`);
    w.push(`${name} (innen ${kz(di(s), 1)} mm): ${kz(x.v)} m/s, ${kz(x.r / 100, 1)} mbar/m Rohrreibung`);
    if (s.wegenDruck && !f) w.push("Größer gewählt, damit der Druck an der ungünstigsten Stelle reicht");
    if (f) {
      w.push("Dimension von Hand festgelegt");
      if (x.v > W.v_max + 1e-9) warn.push(`${name} ist festgelegt, aber zu klein: ${kz(x.v)} m/s statt höchstens ${kz(W.v_max, 1)} m/s.`);
    }
    for (const z of warn) meldungen.push(meldung("warnung", z, { strecke: id }));
    strecken[id] = { dn: f ? f.dn : r[0], rohr: name, di: di(s), durchfluss: s.q, summe: m.summe, geschwindigkeit: x.v, r: x.r, druck: verlust(s, t.temp) / 100, text: `${name}`, rechenweg: w, warnung: warn.join(" ") };
  }
  for (const s of st) {
    if (s.art === "warm" && s.liter > W.liter_warm_max) meldungen.push(meldung("warnung", `${s.name || "Entnahmestelle"}: ${kz(s.liter, 1)} l Wasser in der Warmwasserleitung, über ${W.liter_warm_max} l ist eine Zirkulation nötig.`, { knoten: s.knoten }));
    const { weg: _, ...rest } = s; stellen.push(rest);
  }
  if (!st.length && !meldungen.some((m) => m.stufe === "fehler")) meldungen.push(meldung("fehler", "Es ist keine Entnahmestelle mit Litermenge angeschlossen."));
  const { weg: _w, ...krit } = kritisch || {};
  return { strecken, stellen, meldungen, versorgungsdruck: druck, dp_fest: fest, kritisch: kritisch ? krit : null, rohr: R.name };
}
