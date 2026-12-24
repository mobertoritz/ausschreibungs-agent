// =====================================================================
//  TGA-CAD – Zirkulation bemessen (vereinfachtes Verfahren, Temperaturabfall)
//
//  netz = { warm: { knoten, strecken, wurzel }, zirkulation: { knoten, strecken, wurzel },
//           verbindungen: [{ warm: Knoten, zirkulation: Knoten }] }
//    strecken: { id, a, b, laenge, senkrecht?, di? (nur warm, mm), rohr? (eigene Rohrart), fest? }
//  Rechenweg:
//    1. Wärmeverlust der Warmwasserleitungen bis zu den Anschlusspunkten der
//       Zirkulation: Länge · W/m (Strang im Schacht, sonst wie Keller).
//    2. Gesamtmenge V̇ = Q̇ / (1,163 · Δθ).
//    3. An jedem Abzweig teilt sich die Menge nach dem Wärmeverlust der Äste.
//    4. Kleinstes Rohr mit erlaubter Geschwindigkeit, Pumpe für den
//       ungünstigsten Umlauf, Rest als Drosselung am Strangregulierventil.
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { rohr, dichte, G } from "./hydraulik.js";
import { baum, weg, komma as kz, meldung, mindestens, reiheVon, zahl } from "./netz.js";

// Teilt den Zufluss an einem Abzweig nach den Wärmeverlusten dahinter
export const teilen = (zu, verluste) => { const s = verluste.reduce((a, b) => a + b, 0); return verluste.map((q) => (s > 0 ? zu * q / s : zu / verluste.length)); };

export function zirkulationRechnen(netz, opt = {}) {
  const alle = opt.werte || WERTE_STANDARD, C = alle.zirkulation, R = alle.rohre[opt.rohr || alle.trinkwasser.rohr] || alle.rohre.verbund, temp = alle.trinkwasser.temp_warm;
  const rohrV = (s) => (s.rohr && alle.rohre[s.rohr]) || R, reiheV = (s) => reiheVon(rohrV(s)), meldungen = [], strecken = {}, V = netz.verbindungen || [];
  if (!V.length) return { strecken, meldungen: [meldung("fehler", "Die Zirkulation ist nicht mit der Warmwasserleitung verbunden.")], pumpe: null, anschluesse: [], verlust: 0, lh: 0, zirkuliert: [] };
  const w = baum(netz.warm, netz.warm.wurzel, (k) => V.some((v) => v.warm === k.id)), z = baum(netz.zirkulation, netz.zirkulation.wurzel, (k) => V.some((v) => v.zirkulation === k.id));
  // Lose Warmwasserenden sind hier normal (Stichleitungen zu den Zapfstellen)
  meldungen.push(...w.meldungen.filter((m) => m.stufe === "fehler" && !/nicht mit dem Netz/.test(m.text)), ...z.meldungen.filter((m) => !/nicht mit dem Netz/.test(m.text)));
  const gut = V.filter((v) => w.besucht.has(v.warm) && z.besucht.has(v.zirkulation));
  if (gut.length < V.length) meldungen.push(meldung("fehler", "Ein Anschluss der Zirkulation hat keine Verbindung zum Speicher."));
  const aktiv = w.ordnung.map((id) => w.s.get(id)).filter((s) => s.verbraucher.length);
  for (const s of aktiv) s.eigen = s.laenge * (s.senkrecht ? C.verlust_schacht : C.verlust_keller);
  for (const s of [...aktiv].reverse()) s.summe = s.eigen + s.kinder.map((k) => w.s.get(k)).filter((k) => k.verbraucher.length).reduce((x, k) => x + k.summe, 0);
  const oben = aktiv.filter((s) => !s.eltern), verlust = oben.reduce((x, s) => x + s.summe, 0), lh = verlust / (1.163 * C.abkuehlung);
  teilen(lh, oben.map((s) => s.summe)).forEach((q, i) => { oben[i].lh = q; });
  for (const s of aktiv) { const k = s.kinder.map((i) => w.s.get(i)).filter((x) => x.verbraucher.length); teilen(s.lh, k.map((x) => x.summe)).forEach((q, i) => { k[i].lh = q; }); }
  // Was an einem Anschlusspunkt in die Zirkulation übergeht
  const menge = new Map(), an = [];
  for (const v of gut) {
    const s = w.s.get(w.letzte.get(v.warm)), weiter = s && s.kinder.some((k) => w.s.get(k).verbraucher.length), n = gut.filter((x) => x.warm === v.warm).length;
    if (weiter) meldungen.push(meldung("info", "Ein Zirkulationsanschluss liegt mitten in einer Leitung, die dahinter weiter zirkuliert. Er bekommt keine eigene Wassermenge.", { knoten: v.zirkulation }));
    const q = s && !weiter ? s.lh / n : 0;
    menge.set(v.zirkulation, (menge.get(v.zirkulation) || 0) + q); an.push({ ...v, lh: q });
  }
  for (const id of [...z.ordnung].reverse()) {
    const s = z.s.get(id); if (!s.verbraucher.length) continue;
    s.lh = s.verbraucher.reduce((x, k) => x + (menge.get(k) || 0), 0);
    s.grenze = s.verbraucher.length > 1 || !s.eltern ? C.v_max : C.v_fern;
    const reihe = reiheV(s), k = rohrV(s).k; s.i = reihe.findIndex((r) => r[2] >= C.di_min && rohr(s.lh / 3600, r[2], k, temp).v <= s.grenze + 1e-9);
    if (s.i < 0) { s.i = reihe.length - 1; meldungen.push(meldung("fehler", `${kz(s.lh, 0)} l/h sind für die größte Dimension zu viel.`, { strecke: id })); }
    for (const c of s.kinder.map((i) => z.s.get(i))) if (c.i != null) s.i = mindestens(reihe, s.i, reiheV(c), c.i);
    const r = reihe[s.i], f = s.fest, di = (f && f.di) || r[2], x = rohr(s.lh / 3600, di, k, temp), name = f ? f.name || "DN " + f.dn : r[1], warn = f && x.v > s.grenze + 1e-9 ? `${name} ist festgelegt, aber zu klein: ${kz(x.v)} m/s statt höchstens ${kz(s.grenze, 1)} m/s.` : "";
    s.dp = x.r * s.laenge * (1 + C.zuschlag) / 100;
    if (warn) meldungen.push(meldung("warnung", warn, { strecke: id }));
    strecken[id] = { dn: f ? f.dn : r[0], rohr: name, di, durchfluss: s.lh, geschwindigkeit: x.v, r: x.r, druck: s.dp, text: name, warnung: warn,
      rechenweg: [`Alle Warmwasserleitungen im Umlauf verlieren ${kz(verlust, 0)} W, bei ${kz(C.abkuehlung, 0)} K Abkühlung sind das ${kz(lh, 0)} l/h`, `Anteil dieser Leitung ${kz(s.lh, 0)} l/h, aufgeteilt nach dem Wärmeverlust der Äste`,
        `${name} (innen ${kz(di, 1)} mm): ${kz(x.v)} m/s, erlaubt sind ${kz(s.grenze, 1)} m/s`, ...(f ? ["Dimension von Hand festgelegt"] : [])] };
  }
  // Umläufe: Warmwasser hin, Zirkulation zurück
  for (const a of an) {
    const hin = weg(w, a.warm).reduce((x, s) => x + (s.lh > 0 && s.di ? rohr(s.lh / 3600, s.di, rohrV(s).k, temp).r * s.laenge * (1 + C.zuschlag) / 100 : 0), 0);
    a.dp = hin + weg(z, a.zirkulation).reduce((x, s) => x + (s.dp || 0), 0);
  }
  const kritisch = an.reduce((a, b) => (!a || b.dp > a.dp ? b : a), null);
  for (const a of an) a.drosseln = kritisch.dp - a.dp;
  const mbar = kritisch ? kritisch.dp + C.dp_rueckfluss : 0;
  return { strecken, meldungen, verlust, lh, anschluesse: an, zirkuliert: aktiv.map((s) => ({ id: s.id, laenge: s.laenge, lh: s.lh })), pumpe: kritisch && lh > 0 ? { lh, mbar, meter: mbar * 100 / (dichte(temp) * G) } : null };
}
