// =====================================================================
//  TGA-CAD – Vom gezeichneten Projekt zur Berechnung und zurück
//
//  Nimmt netz(projekt) aus modell.js, sucht Anfang und Verbraucher, ruft die
//  Rechenkerne auf und ordnet Ergebnisse und Meldungen den gezeichneten
//  Elementen zu. Keine Oberfläche, läuft auch in Tests.
//    berechne(projekt, { werte, hf })  → { abwasser, trinkwasser, heizung, fbh }
//    eintragen(projekt, ergebnis)      → schreibt Dimensionen in die Zeichnung
//  hf = Modul heizlast/heizflaechen.js (Leistung der Heizkörper), optional.
// =====================================================================
import { KATALOG } from "../katalog.js";
import { HEIZKOERPER, eintrag, groesserVorschlag, hoeheVon, leistungBei, normleistung } from "../bauteile.js";
import { netz, abschnitteSetzen, leitungLaenge, lot, anschluesse, raumVon, flaeche, mitte, geschoss, geschosseSortiert, imUmriss, punktZ, abstand } from "../modell.js";
import { WERTE_STANDARD } from "./werte.js";
import { rohrMass, rohrPruefen, rohrVorgabe, rohrartVon } from "../rohre.js";
import { komma as kz, meldung, zahl, baum } from "./netz.js";
import { abwasserRechnen } from "./abwasser.js";
import { trinkwasserRechnen } from "./trinkwasser.js";
import { zirkulationRechnen } from "./zirkulation.js";
import { heizungRechnen, literProStunde } from "./heizung.js";
import { pufferGroesse } from "./puffer.js";
import { imRuecklauf, kettePruefen } from "../heizkette.js";
import { fbhRechnen } from "./fussboden.js";
import { gefaessHeizung, gefaessTrinkwasser } from "./ausdehnung.js";
import { dehnung, geradeStrecken, schenkel } from "./waermedehnung.js";
import { speicherGroesse, wohnungenAusZeichnung } from "./speicher.js";

export const EINSTELLUNG_STANDARD = { nutzung: "wohnen", versorgungsdruck: null, rohr_aw: "", rohr_tw: "", rohr_hz: "", vorlauf: null, spreizung: null, fbh_vorlauf: null, fbh_rohr: "", regen_r: null, regen_r_not: null, gefaess_temp: null, gefaess_ventil: null, tw_ruhedruck: null, tw_ventil: null, tw_temp: null, dehn_einbau: null, dehn_grenze: null, wohnungen: null };
export const einstellung = (p) => ({ ...EINSTELLUNG_STANDARD, ...((p.einstellungen || {}).berechnung || {}) });

// Wert am Gegenstand: von Hand geändert > eigene Werte-Datei > Katalog
export function wertVon(e, feld, W) {
  const kat = (KATALOG[e.art] || {}).werte || {}, tab = W.gegenstaende[e.art] || {}, name = { vr_k: "kalt", vr_w: "warm" }[feld] || feld;
  const eigen = e.werte && e.werte[feld];
  if (eigen === "" || eigen == null) return zahl(tab[name]) ?? zahl(kat[feld]) ?? 0;
  if (zahl(eigen) !== zahl(kat[feld])) return zahl(eigen) ?? 0;
  return zahl(tab[name]) ?? zahl(eigen) ?? 0;
}
export const istBad = (r) => /bad|dusch/i.test(`${r.nutzung || ""} ${r.name || ""}`);
export const raumTemperatur = (r) => zahl(r.temperatur) ?? (istBad(r) ? 24 : 20);
const fuerAnzeige = (e) => (e ? e.name || (KATALOG[e.art] || {}).name || e.strang || "Gegenstand" : "Gegenstand");

// Gemeinsames Gerüst: Netz der Medien, nach zusammenhängenden Teilen, Knoten mit ihren Gegenständen
function aufbereiten(p, medien, nurMedien = medien) {
  const n = netz(p, { medien }), el = new Map(p.elemente.map((e) => [e.id, e])), kn = new Map(n.knoten.map((k) => [k.id, k]));
  const kanten = n.kanten.filter((k) => nurMedien.includes(k.medium)), kante = new Map(n.kanten.map((k) => [k.id, k]));
  const an = (k) => k.an.map((a) => ({ ...a, e: el.get(a.el), m: (anschluesse(el.get(a.el), p.massstab).find((x) => x.id === a.anschluss) || {}).medium })).filter((a) => a.e && a.e.typ === "gegenstand");
  // Teile neu bilden (ohne die weggelassenen Medien)
  const teil = new Map(), teile = [], nb = new Map();
  for (const k of kanten) for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) { if (!nb.has(a)) nb.set(a, []); nb.get(a).push({ k, b }); }
  for (const start of nb.keys()) {
    if (teil.has(start)) continue;
    const t = { knoten: [], kanten: new Set() }, st = [start]; teil.set(start, t); teile.push(t);
    while (st.length) { const x = st.pop(); t.knoten.push(x); for (const { k, b } of nb.get(x)) { t.kanten.add(k.id); if (!teil.has(b)) { teil.set(b, t); st.push(b); } } }
  }
  const einzeln = n.knoten.filter((k) => !nb.has(k.id)).flatMap(an); // Gegenstände ganz ohne Leitung
  const laenge = (k) => { // Steig- und Fallstück am Gegenstand dazu
    let l = k.laenge; const e = el.get(k.el);
    if (!k.strang && e && e.typ === "leitung") for (const [id, s] of [[k.von, k.s0], [k.nach, k.s1]]) if (an(kn.get(id)).length) l += Math.abs(kn.get(id).p[2] - zAuf(p, e, s));
    return l;
  };
  return { n, el, kn, kante, teile, an, einzeln, laenge };
}
function zAuf(p, e, s) { // Höhe der Leitung an Station s
  let l = 0; const g = (geschoss(p, e.geschoss) || {}).z || 0;
  for (let i = 1; i < e.punkte.length; i++) {
    const a = e.punkte[i - 1], b = e.punkte[i], za = punktZ(e, a), zb = punktZ(e, b), d = Math.hypot(abstand(a, b), zb - za);
    if (s <= l + d + 1e-9) return g + za + (d ? (zb - za) * (s - l) / d : 0);
    l += d;
  }
  return g + punktZ(e, e.punkte[e.punkte.length - 1]);
}
function boegen(e, k) { // Richtungswechsel zwischen s0 und s1, in 90°-Schritten
  if (!e || e.typ !== "leitung") return 0;
  let s = 0, w = 0;
  for (let i = 1; i < e.punkte.length - 1; i++) {
    const a = e.punkte[i - 1], b = e.punkte[i], c = e.punkte[i + 1]; s += Math.hypot(abstand(a, b), punktZ(e, b) - punktZ(e, a));
    if (s <= k.s0 + 1e-6 || s >= k.s1 - 1e-6) continue;
    let d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])) * 180 / Math.PI; if (d > 180) d = 360 - d;
    w += d;
  }
  return Math.ceil(w / 90 - 0.05);
}
// Anfang eines Teils: passender Gegenstand, sonst das einzige offene Ende (mit Hinweis)
function anfang(A, t, istQuelle, was, meldungen) {
  let q = t.knoten.filter((id) => A.an(A.kn.get(id)).some(istQuelle));
  // Schächte liegen meist mitten im Netz: Sie zählen nur, wenn kein richtiges Ziel da ist
  const echte = q.filter((id) => A.an(A.kn.get(id)).some((a) => istQuelle(a) && !(KATALOG[a.e.art] || {}).schacht)); if (echte.length) q = echte;
  if (q.length) { if (q.length > 1) meldungen.push(meldung("warnung", `Mehrfach vorhanden: ${was}. Gerechnet wird ab dem ersten.`, { el: ersterEl(A, q[1]) })); return q[0]; }
  const offen = t.knoten.filter((id) => A.n.offen.includes(id));
  const erstes = [...t.kanten].map((k) => A.kante.get(k).el)[0];
  if (offen.length === 1) { meldungen.push(meldung("warnung", `Es fehlt: ${was}. Das offene Leitungsende wurde dafür angenommen.`, { el: erstes })); return offen[0]; }
  meldungen.push(meldung("fehler", `Es fehlt: ${was}. Bitte aus dem Katalog setzen und mit der Leitung verbinden.`, { el: erstes }));
  return null;
}
const ersterEl = (A, kid) => { const k = A.kn.get(kid); return k && k.an[0] ? k.an[0].el : ([...A.kante.values()].find((x) => x.von === kid || x.nach === kid) || {}).el; };
const zuEl = (A, l) => l.map((m) => ({ ...m, el: m.el || (m.strecke || m.teil ? (A.kante.get(m.strecke || m.teil) || {}).el : m.knoten ? ersterEl(A, m.knoten) : undefined) }));
const festVon = (A, k, reihe) => { const e = A.el.get(k.el); if (!e || !e.dnFest) return null; const dn = e.dnFest === true ? zahl(e.dn) : zahl(e.dnFest); if (!dn) return null; const r = reihe && reihe.find((x) => x[0] === dn); return { dn, name: r ? r[1] : "DN " + dn, di: r ? r[2] : dn }; };

// Rohrart der gezeichneten Leitung und ihre Reihe
const artVon = (p, A, k, W) => rohrartVon(p, A.el.get(k.el), W), reiheZu = (p, A, k, W) => (W.rohre[artVon(p, A, k, W)] || {}).reihe;

// Liegt die Leitung außerhalb des Hauses? true = ganz, "teilweise" = mehr als 1 m, sonst false.
// Haus = alle Räume aller Geschosse plus 0,6 m für die Außenwand. Ohne Räume weiß es niemand: false.
export function liegtAussen(raeume, e, k) {
  if (!raeume.length || !e || e.typ !== "leitung") return false;
  const drin = (q) => raeume.some((r) => imUmriss(r.umriss, q) || r.umriss.some((a, i) => lot(a, r.umriss[(i + 1) % r.umriss.length], q).d < 0.6));
  let s = 0, da = 0, ges = 0;
  for (let i = 1; i < e.punkte.length; i++) {
    const a = e.punkte[i - 1], b = e.punkte[i], l = Math.hypot(abstand(a, b), punktZ(e, b) - punktZ(e, a)), n = Math.max(1, Math.ceil(l / 0.25));
    for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, x = s + t * l; if (x < k.s0 || x > k.s1) continue; ges += l / n; if (!drin([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) da += l / n; }
    s += l;
  }
  return ges > 0 && da > ges - 0.01 ? true : da > 1 ? "teilweise" : false;
}

// --- Abwasser ----------------------------------------------------------------
// Abwasserleitung, auf der ein Einbauteil sitzt
function leitungBei(p, e) {
  let best = null;
  for (const l of p.elemente) if (l.typ === "leitung" && l.geschoss === e.geschoss && ["sw", "mw", "rw"].includes(l.medium)) for (let i = 1; i < l.punkte.length; i++) { const d = lot(l.punkte[i - 1], l.punkte[i], e.p).d; if (d < 0.1 && (!best || d < best.d)) best = { d, l }; }
  return best && best.l;
}
/** Baum für abwasserRechnen aus der Zeichnung: { teile, meldungen, A } */
export function abwasserAusNetz(p, W = WERTE_STANDARD) {
  const A = aufbereiten(p, ["sw", "mw", "rw", "lu"], ["sw", "mw", "rw"]), teile = [], meldungen = [], E = einstellung(p), r = zahl(E.regen_r) ?? W.regen.r, rNot = zahl(E.regen_r_not) ?? W.regen.r_not, dach = { flaeche: 0, q: 0, not: rNot ? 0 : null, r, r_not: rNot };
  const kat = (e) => KATALOG[e.art] || {}, luftig = new Set(p.elemente.filter((e) => e.typ === "gegenstand" && kat(e).belueftet).map((e) => (leitungBei(p, e) || {}).id));
  const ziel = (a) => !!(kat(a.e).ende || kat(a.e).schacht || (kat(a.e).pumpe && a.anschluss === "sw"));
  const regnet = (a) => !!kat(a.e).regen, regen = (e) => (zahl((e.werte || {}).r) || r) * wertVon(e, "c", W) * (zahl((e.werte || {}).flaeche) || 0) / 10000;
  const raeume = p.elemente.filter((e) => e.typ === "raum" && e.umriss && e.umriss.length > 2);
  const sanitaer = (a) => regnet(a) || (!ziel(a) && a.m === "sw" && wertVon(a.e, "du", W) > 0);
  for (const e of p.elemente) if (e.typ === "gegenstand" && kat(e).regen) {
    const f = zahl((e.werte || {}).flaeche) || 0, q = regen(e);
    if (!(f > 0)) meldungen.push(meldung("fehler", `${fuerAnzeige(e)}: Bitte die angeschlossene Fläche in m² eintragen.`, { el: e.id }));
    else { dach.flaeche += f; dach.q += q; if (rNot && kat(e).dach) dach.not += Math.max(0, rNot * f / 10000 - q); }
  }
  for (const a of A.einzeln) if (sanitaer(a)) meldungen.push(meldung("fehler", `${fuerAnzeige(a.e)} ist nicht an eine Abwasserleitung angeschlossen.`, { el: a.el }));
  for (const t of A.teile) {
    if (t.knoten.some((id) => A.an(A.kn.get(id)).some((a) => kat(a.e).pumpe && a.anschluss === "druck"))) meldungen.push(meldung("warnung", "Die Druckleitung hinter der Pumpe wird nicht bemessen, ihr Zulauf zum Kanal ist nicht mitgerechnet.", { el: [...t.kanten].map((k) => A.kante.get(k).el)[0] }));
    if (!t.knoten.some((id) => A.an(A.kn.get(id)).some(sanitaer))) continue;
    const start = anfang(A, t, ziel, "Kanalanschluss", meldungen); if (!start) continue;
    const kn = t.knoten.map((id) => ({ id, g: A.an(A.kn.get(id)).filter(sanitaer) }));
    const b = baum({ knoten: kn, strecken: [...t.kanten].map((id) => { const k = A.kante.get(id); return { id, a: k.von, b: k.nach, laenge: A.laenge(k) }; }) }, start, (k) => k.g.length > 0);
    meldungen.push(...zuEl(A, b.meldungen));
    for (const id of b.ordnung) {
      const s = b.s.get(id), k = A.kante.get(id), e = A.el.get(k.el), g = b.knoten.get(s.unten).g;
      if (!s.verbraucher.length) continue;
      teile.push({ id, rohr: artVon(p, A, k, W), nach: s.eltern, senkrecht: !!k.strang, laenge: s.laenge, boegen: boegen(e, k), gefaelle: e.typ === "leitung" ? zahl(e.gefaelle) : null, belueftet: !!e.belueftet || luftig.has(e.id), aussen: e.aussen ? true : liegtAussen(raeume, e, k), name: k.strang ? "Strang " + k.strang : undefined,
        hoehe: g.length && !k.strang ? Math.max(0, A.kn.get(s.unten).p[2] - Math.min(...e.punkte.map((q) => ((geschoss(p, e.geschoss) || {}).z || 0) + punktZ(e, q)))) : 0, dnFest: (festVon(A, k) || {}).dn,
        gegenstaende: g.map((a) => { const T = W.gegenstaende[a.e.art] || {}; return { name: fuerAnzeige(a.e), du: regnet(a) ? 0 : wertVon(a.e, "du", W), regen: regnet(a) ? regen(a.e) : 0, dn: T.dn || (anschluesse(a.e, p.massstab).find((x) => x.id === a.anschluss) || {}).dn, wc: !!T.wc, kueche: !!T.kueche }; }) });
    }
  }
  const ang = [...new Set(p.elemente.filter((e) => e.typ === "gegenstand" && (W.gegenstaende[e.art] || {}).annahme && zahl((e.werte || {}).du) === zahl(kat(e).werte.du)).map((e) => `${kat(e).name} (${W.gegenstaende[e.art].annahme})`))];
  if (ang.length) meldungen.push(meldung("info", `Anschlusswert angenommen, in den Tabellen gibt es keinen eigenen: ${ang.join(", ")}.`));
  if (dach.flaeche && zahl(E.regen_r) == null) meldungen.push(meldung("info", `Regenspende ${kz(r, 0)} l/(s·ha) ist angenommen. Bitte den örtlichen Wert (KOSTRA-DWD) eintragen.`));
  if (dach.flaeche && !rNot) meldungen.push(meldung("info", "Der Notüberlauf ist noch nicht gerechnet, dafür fehlt der örtliche Jahrhundertregen."));
  return { teile, meldungen, A, regen: dach.flaeche ? dach : null };
}
function abwasser(p, W, E) {
  const { teile, meldungen, A, regen } = abwasserAusNetz(p, W);
  const r = abwasserRechnen(teile, { werte: W, k: W.abwasser.k[E.nutzung] ?? W.abwasser.k.wohnen }), erg = { ...r.teile };
  // Fehlt nur die Fläche am Ablauf, steht das schon in der Meldung am Ablauf
  if (meldungen.some((m) => /angeschlossene Fläche/.test(m.text))) r.meldungen = r.meldungen.filter((m) => !(/kein Abwasser angeschlossen/.test(m.text) && (A.kante.get(m.teil ?? m.strecke) || {}).medium === "rw"));
  // Entlüftung über Dach: so groß wie die Fallleitung; mehrere Stränge zusammen: halbe Summe der Querschnitte
  const fl = (dn) => (W.abwasser.di[dn] || dn) ** 2, lu = A.n.kanten.filter((k) => k.medium === "lu"), offen = new Set(lu);
  for (const start of lu) {
    if (!offen.has(start)) continue;
    const teil = [], st = [start]; offen.delete(start); const kn = new Set();
    while (st.length) { const k = st.pop(); teil.push(k); kn.add(k.von).add(k.nach); for (const x of offen) if (kn.has(x.von) || kn.has(x.nach)) { offen.delete(x); st.push(x); } }
    const dns = A.n.kanten.filter((k) => k.strang && k.medium !== "lu" && k.medium !== "rw" && erg[k.id] && (kn.has(k.von) || kn.has(k.nach))).map((k) => erg[k.id].dn);
    if (!dns.length) { for (const k of A.n.kanten) if (k.medium !== "lu" && k.medium !== "rw" && erg[k.id] && (kn.has(k.von) || kn.has(k.nach))) dns.push(erg[k.id].dn); }
    if (!dns.length) continue;
    const max = Math.max(...dns), soll = Math.max(fl(max), dns.length > 1 ? dns.reduce((s, d) => s + fl(d), 0) / 2 : 0), dn = [...W.abwasser.dn_auswahl].sort((a, b) => a - b).find((d) => fl(d) >= soll - 1e-9) || max;
    for (const k of teil) { const f = festVon(A, k), R = reiheZu(p, A, k, W) || [], d = f ? f.dn : (R.find((r) => r[0] >= dn) || [dn])[0]; erg[k.id] = { dn: d, text: `DN ${d}`, rohr: (R.find((r) => r[0] === d) || [])[1] || "", art: "lueftung", rechenweg: [dns.length > 1 ? `Gemeinsame Entlüftung für ${dns.length} Stränge: mindestens die halbe Summe ihrer Querschnitte` : `Entlüftung so groß wie die Fallleitung: DN ${max}`], warnung: f && f.dn < dn ? `Festgelegt ist DN ${f.dn}, nötig wäre DN ${dn}.` : "" }; }
  }
  const alle = [...meldungen, ...zuEl(A, r.meldungen)];
  if (!teile.length && !alle.some((m) => m.stufe === "fehler")) alle.push(meldung("info", "Noch kein Abwassernetz gezeichnet."));
  return { n: A.n, ergebnis: erg, meldungen: alle, k: r.k, regen };
}

// Zirkulation: Rücklaufnetz und die Stellen, an denen es die Warmwasserleitung berührt
function zirkulationsnetz(p, W, H, meldungen) {
  const A = aufbereiten(p, ["twz"]); if (!A.n.kanten.length) return null;
  const sp = (a) => a.e.art === "speicher", t = A.teile.find((x) => x.knoten.some((id) => A.an(A.kn.get(id)).some(sp)));
  const erstes = A.n.kanten[0].el;
  if (!t) { meldungen.push(meldung("fehler", "Die Zirkulation ist nicht an den Warmwasserspeicher angeschlossen.", { el: erstes })); return null; }
  if (A.teile.length > 1) meldungen.push(meldung("warnung", "Ein Teil der Zirkulation hängt nicht am Warmwasserspeicher und wird nicht gerechnet.", { el: A.kante.get([...A.teile.find((x) => x !== t).kanten][0]).el }));
  const start = t.knoten.find((id) => A.an(A.kn.get(id)).some(sp)), speicher = A.an(A.kn.get(start)).find(sp).el;
  const wt = H.teile.find((x) => x.knoten.some((id) => H.an(H.kn.get(id)).some((a) => a.el === speicher))), wStart = wt && wt.knoten.find((id) => H.an(H.kn.get(id)).some((a) => a.el === speicher));
  if (!wt) { meldungen.push(meldung("fehler", "Zur Zirkulation fehlt die Warmwasserleitung am Speicher.", { el: speicher })); return null; }
  const knoten = wt.knoten.map((id) => ({ id })), strecken = [...wt.kanten].map((id) => { const k = H.kante.get(id); return { id, kante: id, a: k.von, b: k.nach, laenge: H.laenge(k), rohr: artVon(p, H, k, W), senkrecht: !!k.strang, s0: k.s0, s1: k.s1, el: k.el }; }), verbindungen = [];
  // Freie Enden der Zirkulation auf der Warmwasserleitung suchen und diese dort teilen
  for (const id of t.knoten) {
    const q = A.kn.get(id); if (id === start || q.art === "strang") continue;
    const hk = H.n.knoten.find((x) => x.geschoss === q.geschoss && wt.knoten.includes(x.id) && abstand(x.p, q.p) <= 0.02); if (hk) { verbindungen.push({ warm: hk.id, zirkulation: id }); continue; }
    for (const s of strecken) {
      const e = H.el.get(s.el); if (s.senkrecht || !e || e.typ !== "leitung" || e.geschoss !== q.geschoss) continue;
      let l = 0, treffer = null;
      for (let i = 1; i < e.punkte.length && treffer == null; i++) { const a = e.punkte[i - 1], b = e.punkte[i], d = Math.hypot(abstand(a, b), punktZ(e, b) - punktZ(e, a)), f = lot(a, b, q.p); if (f.d <= 0.02 && l + f.t * d > s.s0 && l + f.t * d < s.s1) treffer = l + f.t * d; l += d; }
      if (treffer == null) continue;
      const neu = "z|" + id, vorn = treffer - s.s0; knoten.push({ id: neu });
      strecken.push({ ...s, id: s.id + "~" + id, a: neu, laenge: Math.max(0, s.laenge - vorn), s0: treffer }); s.b = neu; s.laenge = vorn; s.s1 = treffer;
      verbindungen.push({ warm: neu, zirkulation: id }); break;
    }
  }
  const N = { warm: { knoten, strecken, wurzel: wStart }, verbindungen,
    zirkulation: { wurzel: start, knoten: t.knoten.map((id) => ({ id })), strecken: [...t.kanten].map((id) => { const k = A.kante.get(id); return { id, a: k.von, b: k.nach, laenge: A.laenge(k), senkrecht: !!k.strang, rohr: artVon(p, A, k, W), fest: festVon(A, k, reiheZu(p, A, k, W)) }; }) } };
  const umlauf = new Map(), nachId = new Map(strecken.map((s) => [s.id, s.kante]));
  for (const x of zirkulationRechnen(N, { werte: W }).zirkuliert) { const k = nachId.get(x.id); umlauf.set(k, (umlauf.get(k) || 0) + x.laenge); }
  return { netz: N, A, umlauf };
}

// --- Trinkwasser ---------------------------------------------------------------
/**
 * Netze für trinkwasserLoesen aus der Zeichnung: { kalt:[Netz], warm:[Netz + speicher, dp_geraet], zirk, meldungen, K, H, Z }.
 * alles = true: auch Teile ohne Quelle, mit ohneQuelle gekennzeichnet (fürs Schema, das sie trotzdem zeigt)
 */
export function trinkwasserAusNetz(p, W = WERTE_STANDARD, alles = false) {
  const K = aufbereiten(p, ["twk"]), H = aufbereiten(p, ["tww"]), meldungen = [];
  const zapf = (feld) => (a) => (KATALOG[a.e.art] || {}).quelle == null && wertVon(a.e, feld, W) > 0;
  const erw = (a) => ["speicher", "durchlauferhitzer"].includes(a.e.art);
  const bauen = (A, t, feld, start) => ({ wurzel: start,
    knoten: t.knoten.map((id) => {
      const k = A.kn.get(id), l = A.an(k), z = l.filter(zapf(feld)), e = z[0] && z[0].e, T = (e && W.gegenstaende[e.art]) || {}, r = e && raumVon(p, e), sp = feld === "vr_k" && l.find(erw);
      return { id, gefaess: l.some((a) => a.e.art === "tw_mag"), z: k.p[2], name: e && fuerAnzeige(e) + (r ? ` (${r.name})` : ""), vr: z.reduce((s, a) => s + wertVon(a.e, feld, W), 0) || undefined, p: T.p, dauer: !!T.dauer, gruppe: T.gruppe, einheit: e ? e.werte.einheit || (r && r.id) || undefined : undefined, speicher: sp ? sp.el : undefined };
    }),
    strecken: [...t.kanten].map((id) => { const k = A.kante.get(id); return { id, a: k.von, b: k.nach, laenge: A.laenge(k), rohr: artVon(p, A, k, W), fest: festVon(A, k, reiheZu(p, A, k, W)) }; }) });
  for (const [A, feld, was] of [[K, "vr_k", "Kaltwasser"], [H, "vr_w", "Warmwasser"]]) for (const a of A.einzeln) if (zapf(feld)(a)) meldungen.push(meldung("fehler", `${fuerAnzeige(a.e)} hat keinen Anschluss an ${was}.`, { el: a.el }));
  const Z = zirkulationsnetz(p, W, H, meldungen), warm = [], kalt = [];
  const ohne = (A, t, feld) => { if (alles) (feld === "vr_k" ? kalt : warm).push({ ...bauen(A, t, feld, null), ohneQuelle: true }); };
  for (const t of H.teile) {
    if (!t.knoten.some((id) => H.an(H.kn.get(id)).some(zapf("vr_w")))) continue;
    const start = anfang(H, t, erw, "Warmwasserspeicher oder Durchlauferhitzer", meldungen); if (!start) { ohne(H, t, "vr_w"); continue; }
    const g = H.an(H.kn.get(start)).find(erw);
    const nz = bauen(H, t, "vr_w", start); for (const x of nz.strecken) x.umlauf = Z ? Z.umlauf.get(x.id) || 0 : 0;
    warm.push({ ...nz, speicher: g ? g.el : null, dp_geraet: g && g.e.art === "durchlauferhitzer" ? W.trinkwasser.dp_durchlauferhitzer : undefined });
  }
  for (const t of K.teile) {
    if (!t.knoten.some((id) => K.an(K.kn.get(id)).some((a) => zapf("vr_k")(a) || erw(a)))) continue;
    const start = anfang(K, t, (a) => a.e.art === "hausanschluss", "Hausanschluss", meldungen); if (!start) { ohne(K, t, "vr_k"); continue; }
    kalt.push(bauen(K, t, "vr_k", start));
  }
  return { kalt, warm, zirk: Z && Z.netz, meldungen, K, H, Z };
}
/**
 * Bemisst alle Trinkwassernetze zusammen, für die Zeichnung und für das Schema.
 * opt = { werte, nutzung, rohr, versorgungsdruck }. Ergebnis: { twk, tww, twz (Strecken-id → Ergebnis), stellen, kritisch, basis, zirkulation, meldungen:[{ …, m: Medium }] }
 */
export function trinkwasserLoesen({ kalt, warm, zirk }, opt) {
  const twk = {}, tww = {}, twz = {}, stellen = [], meldungen = []; let kritisch = null, basis = null, zirkulation = null;
  const rein = (r) => {
    basis = r;
    for (const [id, x] of Object.entries(r.strecken)) (id.startsWith("w|") ? tww : twk)[id.slice(2)] = x;
    stellen.push(...r.stellen.map((s) => ({ ...s, knoten: s.knoten.slice(2) })));
    if (r.kritisch && (!kritisch || r.kritisch.reserve < kritisch.reserve)) kritisch = r.kritisch;
    for (const m of r.meldungen) { const o = { ...m, m: (m.strecke || m.knoten || "").startsWith("w|") ? "tww" : "twk" }; if (o.strecke) o.strecke = o.strecke.slice(2); if (o.knoten) o.knoten = o.knoten.slice(2); meldungen.push(o); }
  };
  const mark = (x, v) => ({ ...x, wurzel: v + x.wurzel, knoten: x.knoten.map((k) => ({ ...k, id: v + k.id })), strecken: x.strecken.map((s) => ({ ...s, id: v + s.id, a: v + s.a, b: v + s.b })) });
  const mitQuelle = (l) => l.filter((x) => !x.ohneQuelle), benutzt = new Set();
  for (const k of mitQuelle(kalt)) {
    const w = mitQuelle(warm).filter((x) => x.speicher && k.knoten.some((q) => q.speicher === x.speicher));
    w.forEach((x) => benutzt.add(x)); rein(trinkwasserRechnen({ kalt: mark(k, "k|"), warm: w.map((x) => mark(x, "w|")) }, opt));
  }
  const rest = mitQuelle(warm).filter((x) => !benutzt.has(x));
  if (rest.length) { meldungen.push(meldung("warnung", "Das Warmwassernetz hängt nicht am Kaltwasser. Der Druckverlust bis zum Erwärmer fehlt in der Rechnung.", { el: rest[0].speicher || undefined })); rein(trinkwasserRechnen({ warm: rest.map((x) => mark(x, "w|")) }, opt)); }
  if (zirk) {
    for (const s of zirk.warm.strecken) s.di = (tww[s.kante] || {}).di;
    zirkulation = zirkulationRechnen(zirk, opt); Object.assign(twz, zirkulation.strecken); meldungen.push(...zirkulation.meldungen.map((m) => ({ ...m, m: "twz" })));
  }
  return { twk, tww, twz, stellen, kritisch, basis, zirkulation, meldungen };
}
export const trinkwasserVorgaben = (p, W = WERTE_STANDARD, E = einstellung(p)) => ({ werte: W, nutzung: E.nutzung, rohr: rohrVorgabe(p, "trinkwasser", W), versorgungsdruck: E.versorgungsdruck });
function trinkwasser(p, W, E) {
  const N = trinkwasserAusNetz(p, W), { K, H, Z, meldungen } = N, r = trinkwasserLoesen(N, trinkwasserVorgaben(p, W, E)), { basis, kritisch, zirkulation } = r, wo = { twk: K, tww: H, twz: Z && Z.A };
  meldungen.push(...r.meldungen.flatMap(({ m, ...x }) => (m ? zuEl(wo[m], [x]) : [x])));
  const stellen = r.stellen.map((s) => ({ ...s, el: ersterEl(s.art === "warm" ? H : K, s.knoten) }));
  if (!basis && !meldungen.some((m) => m.stufe === "fehler")) meldungen.push(meldung("info", "Noch kein Trinkwassernetz gezeichnet."));
  const warm = zahl(E.tw_temp) ?? W.trinkwasser.temp_warm, dehn = waermedehnung(p, W, E, [[H, r.tww, warm], ...(Z ? [[Z.A, r.twz, warm]] : [])]); if (dehn) meldungen.push(...dehn.meldungen);
  return { dehnung: dehn, speicher: speicher(p, W, E), netze: [[K.n, r.twk], [H.n, r.tww], ...(Z ? [[Z.A.n, r.twz]] : [])], zirkulation, n: K.n, ergebnis: r.twk, meldungen, stellen, kritisch, gefaess: trinkwasserGefaess(p, W, E), versorgungsdruck: basis && basis.versorgungsdruck, dp_fest: basis && basis.dp_fest, rohr: basis && basis.rohr };
}

// --- Fußbodenheizung -------------------------------------------------------------
const verteilerVon = (p, r) => {
  const l = p.elemente.filter((e) => e.typ === "gegenstand" && e.art === "fbh_verteiler"), hf = r.heizflaeche || {};
  const fest = l.find((e) => e.id === hf.verteiler); if (fest) return fest;
  const m = mitte(r.umriss); return l.filter((e) => e.geschoss === r.geschoss).sort((a, b) => abstand(a.p, m) - abstand(b.p, m))[0] || null;
};
// Was liegt unter dem Raum? Gewählt am Raum, sonst aus den Geschossen: unterstes = Erdreich, sonst der Raum darunter.
const KALT = /keller|garage|carport|lager|dachboden|spitzboden/i;
export function lageUnten(p, r) {
  const wahl = (r.heizflaeche || {}).unten; if (wahl) return { unten: wahl };
  const l = geschosseSortiert(p), i = l.findIndex((g) => g.id === r.geschoss); if (i <= 0) return { unten: "erdreich", auto: true };
  const g = l[i - 1], da = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === g.id);
  if (!da.length) return { unten: "beheizt", auto: true, offen: g }; // Geschoss noch nicht gezeichnet
  const u = da.find((e) => imUmriss(e.umriss, mitte(r.umriss))); if (!u) return { unten: "erdreich", auto: true, neben: g };
  const t = zahl(u.temperatur), kalt = t != null ? t <= 15 : !zahl(u.heizlast) && KALT.test(`${u.nutzung || ""} ${u.name || ""}`);
  return { unten: kalt ? "unbeheizt" : "beheizt", auto: true, temp: t ?? undefined, raum: u };
}
// Meter Zuleitung fremder Heizkreise in diesem Raum: Sie liegen dicht an dicht und heizen ihn mit, je Meter rund 0,1 m² Boden
function zuleitungen(p, r) {
  let m = 0;
  for (const e of p.elemente) if (e.typ === "heizkreis" && e.geschoss === r.geschoss && e.raum !== r.id) {
    const eigen = p.elemente.find((x) => x.id === e.raum); if (!eigen) continue;
    for (const l of [e.punkte, [...e.punkte].reverse()]) for (let i = 1; i < l.length && !imUmriss(eigen.umriss, l[i - 1]); i++) {
      const L = abstand(l[i - 1], l[i]), n = Math.max(1, Math.round(L / 0.1)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; if (imUmriss(r.umriss, [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t])) m += L / n; }
    }
  }
  return m;
}
function fussboden(p, W, E) {
  const raeume = p.elemente.filter((e) => e.typ === "raum" && e.heizflaeche && e.heizflaeche.art === "fbh"), l = [], meldungen = [], zuVerteiler = new Map();
  for (const r of raeume) {
    const h = r.heizflaeche, v = verteilerVon(p, r), m = mitte(r.umriss);
    const anb = zahl(h.anbindung) ?? (v ? Math.round((Math.abs(v.p[0] - m[0]) + Math.abs(v.p[1] - m[1])) * 10) / 10 : null);
    if (v) zuVerteiler.set(r.id, v.id);
    const lage = lageUnten(p, r);
    if (lage.neben) meldungen.push(meldung("info", `${r.name || "Raum"}: Im Geschoss darunter liegt hier kein Raum. Gerechnet wird über Erdreich. Liegt er über Außenluft, bitte am Raum wählen.`, { el: r.id }));
    if (lage.offen) meldungen.push(meldung("info", `${r.name || "Raum"}: Im Geschoss darunter sind noch keine Räume. Gerechnet wird über einem beheizten Raum.`, { el: r.id }));
    // Gezeichnete Rohrschlangen gehen vor: Abstand, belegte Fläche und Rohrlängen kommen dann aus der Zeichnung
    const S = p.elemente.filter((e) => e.typ === "heizkreis" && e.raum === r.id), soll = zahl(h.flaeche) ?? Math.round(flaeche(r.umriss) * W.fbh.belegt * 10) / 10, gz = S.length ? { flaeche: Math.min(soll, S.reduce((s, e) => s + (e.flaeche || 0), 0) + zuleitungen(p, r) * 0.1 || soll), abstand: Math.round((S[0].abstand || 0.15) * 1000), laengen: S.map(leitungLaenge) } : null;
    if (gz && zahl(h.abstand) && Math.abs(zahl(h.abstand) - gz.abstand) > 15) meldungen.push(meldung("warnung", `${r.name || "Raum"}: Eingestellt sind ${kz(zahl(h.abstand) / 10, 0)} cm Verlegeabstand, gezeichnet sind ${kz(gz.abstand / 10, 0)} cm. Gerechnet wird die Zeichnung. Schreib im Chat „Zeichne die Rohrschlangen neu“.`, { el: r.id }));
    l.push({ id: r.id, name: r.name || "Raum", vorlauf: zahl(h.vorlauf), flaeche: gz ? gz.flaeche : soll, laengen: gz && gz.laengen, heizlast: zahl(r.heizlast), temperatur: raumTemperatur(r), bad: istBad(r), belag: zahl(h.belag), abstand: gz ? gz.abstand : zahl(h.abstand), daemmung: zahl(h.daemmung), temp_unten: zahl(h.temp_unten) ?? lage.temp, unten: lage.unten, anbindung: anb });
  }
  const erg = l.map((r) => fbhRechnen([r], { werte: W, vorlauf: r.vorlauf ?? E.fbh_vorlauf, rohr: E.fbh_rohr || undefined }).raeume[0]);
  const mitV = p.elemente.some((e) => e.art === "fbh_verteiler");
  if (mitV) for (const r of raeume) if (!zuVerteiler.has(r.id)) meldungen.push(meldung("warnung", `${r.name || "Raum"}: In diesem Geschoss fehlt ein Verteiler. Der Raum fehlt deshalb im Heizungsnetz, für die Anbindung sind ${kz(W.fbh.anbindung, 0)} m je Weg angenommen.`, { el: r.id }));
  if (raeume.length && !mitV) meldungen.push(meldung("warnung", `Es ist kein Verteiler gesetzt. Für die Anbindung sind ${kz(W.fbh.anbindung, 0)} m je Weg angenommen.`));
  if (!raeume.length) meldungen.push(meldung("info", "Noch kein Raum mit Fußbodenheizung. Am Raum die Heizfläche „Fußbodenheizung“ wählen."));
  return { raeume: erg, zuVerteiler, meldungen: [...meldungen, ...erg.flatMap((r) => r.meldungen).map((m) => ({ ...m, el: m.raum }))], kreise: erg.reduce((s, r) => s + (r.kreise || 0), 0), rohr_m: erg.reduce((s, r) => s + (r.rohr_m || 0), 0), lh: erg.reduce((s, r) => s + (r.lh || 0), 0) };
}

// --- Ausdehnungsgefäße ----------------------------------------------------------------
// Gezeichnete Gefäße einer Art: von Hand eingetragene Größe, Element zum Eintragen
function gezeichnet(p, art) {
  const l = p.elemente.filter((e) => e.typ === "gegenstand" && e.art === art), hand = l.map((e) => zahl((e.werte || {}).liter) || 0);
  const alle = l.length > 0 && hand.every((x) => x > 0), meldungen = [];
  if (l.length > 1 && !alle) meldungen.push(meldung("warnung", "Mehrere Ausdehnungsgefäße gezeichnet. Die Größe gilt für alle zusammen. Bitte an jedem Gefäß die Liter eintragen.", { el: l[1].id }));
  return { l, gewaehlt: alle ? hand.reduce((a, b) => a + b, 0) : null, meldungen };
}
const mitGefaess = (r, g, mehr = {}) => ({ ...r, ...mehr, el: g.l.length === 1 ? g.l[0].id : null, gezeichnet: g.l.length, meldungen: [...g.meldungen, ...(mehr.meldungen || []), ...r.meldungen] });
const KEINS = "In der Zeichnung ist noch keins gesetzt. Es steht im Katalog unter ";
/** Ausdehnungsgefäß der Heizung: Wasserinhalt aus Rohren, Heizkörpern, Fußbodenheizung und Geräten. null = kein Heizungsnetz */
function heizungGefaess(p, W, E, F, V, R, ev, er, koerper, vl, sp) {
  if (!V.n.kanten.length) return null;
  const H = W.ausdehnung.heizung, g = gezeichnet(p, "hz_mag"), meldungen = [], posten = [], ding = (...a) => p.elemente.filter((e) => e.typ === "gegenstand" && a.includes(e.art));
  const inhalt = (di, l) => Math.PI * (di / 2000) ** 2 * l * 1000; let rohr = 0;
  for (const [A, erg] of [[V, ev], [R, er]]) for (const k of A.n.kanten) { const x = erg[k.id] || {}, dn = x.dn || k.dn, di = rohrMass(artVon(p, A, k, W), dn, x.rohr).di || dn; rohr += inhalt(di, A.laenge(k)); }
  posten.push(["Rohre", rohr]);
  if (!R.n.kanten.length) meldungen.push(meldung("warnung", "Der Rücklauf ist noch nicht gezeichnet. Sein Wasser fehlt in der Rechnung."));
  const kw = koerper.reduce((s, k) => s + (k.norm || k.phi || 0), 0) / 1000; if (kw) posten.push([`Heizkörper (${kz(kw, 1)} kW × ${kz(H.liter_je_kw, 0)} l)`, kw * H.liter_je_kw]);
  const ohne = koerper.filter((k) => !(k.norm || k.phi)); if (ohne.length) meldungen.push(meldung("warnung", `${ohne.length === 1 ? "Bei einem Heizkörper" : `Bei ${ohne.length} Heizkörpern`} ist keine Leistung bekannt. Das Wasser darin fehlt in der Rechnung.`, { el: ohne[0].el }));
  const fr = W.rohre[E.fbh_rohr] || W.rohre[W.fbh.rohr]; if (F.rohr_m) posten.push(["Fußbodenheizung", inhalt(fr.di, F.rohr_m)]);
  const fehlt = [];
  for (const e of ding("pufferspeicher", "waermeerzeuger", "waermepumpe")) {
    const l = zahl((e.werte || {}).inhalt); if (l > 0) posten.push([fuerAnzeige(e), l]); else if (e.art === "pufferspeicher") fehlt.push(e); else meldungen.push(meldung("info", `${fuerAnzeige(e)}: Wasserinhalt nicht eingetragen, er fehlt in der Rechnung.`, { el: e.id }));
  }
  if (fehlt.length) return mitGefaess({ liter: null, noetig: null, reicht: false, rechenweg: [], meldungen: [meldung("fehler", "Pufferspeicher: Bitte unten den Inhalt in Litern eintragen oder den Vorschlag für die Puffergröße übernehmen. Ohne ihn wäre das Gefäß viel zu klein.", { el: fehlt[0].id })] }, g, { posten });
  // Höhe: vom Gefäß (sonst Wärmeerzeuger, sonst tiefster Punkt) bis zur höchsten Stelle der Anlage
  const gz = (e) => (geschoss(p, e.geschoss) || {}).z || 0, kn = [...V.n.knoten, ...R.n.knoten].map((k) => k.p[2]), HOCH = [...HEIZKOERPER, "fbh_verteiler"];
  const oben = Math.max(...kn, ...ding(...HOCH).map((e) => gz(e) + hoeheVon(e)[1] + (e.art === "fbh_verteiler" ? 0 : 0.03)));
  const bezug = g.l[0] || ding("waermeerzeuger", "waermepumpe")[0], unten = bezug ? gz(bezug) + (g.l[0] ? 0.8 : 0.3) : Math.min(...kn);
  const temp = zahl(E.gefaess_temp) ?? Math.max(vl, H.temp_min), summe = posten.reduce((s, x) => s + x[1], 0);
  if (Math.max(vl, temp) - sp > H.temp_gefaess) meldungen.push(meldung("warnung", `Der Rücklauf kann wärmer als ${kz(H.temp_gefaess, 0)} °C werden. Dann gehört ein Vorschaltgefäß vor das Ausdehnungsgefäß.`));
  const r = gefaessHeizung({ inhalt: summe, hoehe: Math.max(0, oben - unten), temp, ventil: zahl(E.gefaess_ventil), gewaehlt: g.gewaehlt }, { werte: W });
  if (!g.l.length) meldungen.push(meldung("info", KEINS + "Heizung."));
  return mitGefaess({ ...r, rechenweg: [...posten.map(([t, l]) => `${t}: ${kz(l, 1)} l`), ...r.rechenweg] }, g, { posten, temp, meldungen });
}
/** Ausdehnungsgefäß im Trinkwasser, für alle Warmwasserspeicher zusammen. null = kein Speicher */
function trinkwasserGefaess(p, W, E) {
  const sp = p.elemente.filter((e) => e.typ === "gegenstand" && e.art === "speicher"), g = gezeichnet(p, "tw_mag"); if (!sp.length && !g.l.length) return null;
  if (!sp.length) return mitGefaess({ liter: null, reicht: false, rechenweg: [], meldungen: [meldung("info", "Ohne Warmwasserspeicher ist kein Ausdehnungsgefäß im Trinkwasser nötig.", { el: g.l[0].id })] }, g);
  const ohne = sp.find((e) => !(zahl((e.werte || {}).inhalt) > 0));
  if (ohne) return mitGefaess({ liter: null, reicht: false, rechenweg: [], meldungen: [meldung("fehler", "Warmwasserspeicher: Bitte unten den Inhalt in Litern eintragen oder den Vorschlag für die Speichergröße übernehmen.", { el: ohne.id })] }, g);
  const r = gefaessTrinkwasser({ speicher: sp.reduce((s, e) => s + zahl(e.werte.inhalt), 0), ruhedruck: zahl(E.tw_ruhedruck), temp: zahl(E.tw_temp), ventil: zahl(E.tw_ventil), gewaehlt: g.gewaehlt }, { werte: W }), meldungen = [];
  if (zahl(E.tw_ruhedruck) == null) meldungen.push(meldung("info", `Der Ruhedruck von ${kz(W.ausdehnung.trinkwasser.ruhedruck, 1)} bar ist angenommen. Bitte den Druck hinter dem Druckminderer eintragen.`));
  if (sp.length > 1) meldungen.push(meldung("info", `${sp.length} Speicher zusammen gerechnet.`));
  if (!g.l.length) meldungen.push(meldung("info", KEINS + "Trinkwasser."));
  return mitGefaess(r, g, { meldungen });
}

// --- Größe des Warmwasserspeichers ---------------------------------------------------
/** Vorschlag aus den gezeichneten Wohnungen, eigene Angaben je Wohnung in E.wohnungen[id] = { personen, bad }. null = kein Speicher */
function speicher(p, W, E) {
  const sp = p.elemente.filter((e) => e.typ === "gegenstand" && e.art === "speicher"); if (!sp.length) return null;
  const nichts = (stufe, text) => ({ liter: null, wohnungen: [], rechenweg: [], meldungen: [meldung(stufe, text, { el: sp[0].id })], ids: sp.map((e) => e.id) }), HAND = " Der Inhalt lässt sich von Hand eintragen.";
  if (E.nutzung !== "wohnen") return nichts("info", "Einen Vorschlag gibt es nur für Wohnhäuser, das Verfahren gilt nicht für andere Gebäude." + HAND);
  const l = wohnungenAusZeichnung(p); if (!l.length) return nichts("warnung", "Für einen Vorschlag fehlen die Räume mit ihren Namen, zum Beispiel Küche, Bad, Wohnen, Schlafen." + HAND);
  const r = speicherGroesse({ wohnungen: l.map((w) => { const e = (E.wohnungen || {})[w.id] || {}; return { ...w, gezeichnet: w.bad, personen: zahl(e.personen) ?? undefined, bad: W.speicher.bedarf[e.bad] ? e.bad : w.bad }; }), temp: zahl(E.tw_temp), anzahl: sp.length }, { werte: W });
  r.meldungen = r.meldungen.map((m) => ({ ...m, el: sp[0].id })); r.ids = sp.map((e) => e.id);
  const leer = r.wohnungen.filter((w) => !w.raeume && !((E.wohnungen || {})[w.id] || {}).personen); if (leer.length) r.meldungen.push(meldung("warnung", `${leer.map((w) => w.name).join(", ")}: Kein Wohn- oder Schlafraum am Namen erkannt. Bitte die Personen eintragen.`, { el: leer[0].id }));
  if (r.liter) for (const e of sp) {
    const i = zahl((e.werte || {}).inhalt), kw = (zahl((e.werte || {}).leistung) || 0) / 1000;
    if (i > 0 && i < r.liter) r.meldungen.push(meldung("warnung", `Der eingetragene Speicher mit ${kz(i, 0)} l ist kleiner als der Vorschlag von ${kz(r.liter, 0)} l. Es zählt die Leistungskennzahl im Datenblatt: Nötig ist ${kz(r.noetig, 1)}.`, { el: e.id }));
    if (kw > 0 && kw < r.kw) r.meldungen.push(meldung("info", `Der Vorschlag gilt mit mindestens ${kz(r.kw, 0)} kW Heizleistung, eingetragen sind ${kz(kw, 0)} kW. Dann lädt der Speicher langsamer nach. Die Größe bitte mit dem Datenblatt prüfen.`, { el: e.id }));
  }
  return r;
}

// --- Wärmedehnung ----------------------------------------------------------------------
const WARM = { tww: "Warmwasser", twz: "Zirkulation", hvl: "Vorlauf", hrl: "Rücklauf" };
/** Längste gerade Strecke je Medium und Rohrart, Meldung für jede zu lange. netze = [[A, Ergebnis je Teilstrecke, °C]] */
function waermedehnung(p, W, E, netze) {
  const zeilen = [], meldungen = [], opt = { einbau: zahl(E.dehn_einbau), grenze: zahl(E.dehn_grenze) };
  for (const [A, erg, temp] of netze) {
    const jeArt = new Map(), dazu = (k, a, b) => {
      const x = erg[k.id] || {}, art = artVon(p, A, k, W), dn = x.dn || k.dn; if (!jeArt.has(art)) jeArt.set(art, []);
      jeArt.get(art).push({ a, b, el: k.el, medium: k.medium, strang: k.strang, da: rohrMass(art, dn, x.rohr).da, rohr: x.rohr || `DN ${dn}` });
    };
    for (const k of A.n.kanten) {
      const e = A.el.get(k.el); if (k.strang) { dazu(k, A.kn.get(k.von).p, A.kn.get(k.nach).p); continue; } if (!e || e.typ !== "leitung") continue;
      const gz = (geschoss(p, e.geschoss) || {}).z || 0; let s = 0;
      for (let i = 1; i < e.punkte.length; i++) {
        const [a, b] = [e.punkte[i - 1], e.punkte[i]].map((q) => [q[0], q[1], gz + punktZ(e, q)]), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), von = Math.max(k.s0, s), bis = Math.min(k.s1, s + l), q = (t) => a.map((v, j) => v + (b[j] - v) * (t - s) / l);
        if (l > 1e-6 && bis - von > 1e-6) dazu(k, q(von), q(bis)); s += l;
      }
    }
    for (const [art, teile] of jeArt) {
      const R = W.rohre[art] || {}, medium = teile[0].medium, dick = (l) => l.reduce((x, t) => (t.da > x.da ? t : x));
      const rechne = (l, laenge) => dehnung({ laenge, rohr: art, da: dick(l).da, temp, ...opt }, { werte: W });
      if (!rechne(teile, 1)) { meldungen.push(meldung("info", `${R.name || art}: In den Rechenwerten fehlt, wie stark sich das Rohr bei Wärme dehnt.`, { el: teile[0].el })); continue; }
      const g = geradeStrecken(teile, (l, laenge) => schenkel(R.bogen || 0, dick(l).da, rechne(l, laenge).mm)).map((x) => ({ ...x, r: rechne(x.teile, x.laenge) })); if (!g.length) continue;
      zeilen.push({ medium, name: WARM[medium], rohr: R.name || art, temp, laenge: g[0].laenge, mm: g[0].r.mm, el: g[0].teile[0].el, zuLang: g.filter((x) => x.r.zuLang).length, rechenweg: g[0].r.rechenweg });
      for (const { teile: l, laenge, r } of g) if (r.zuLang) {
        const t = dick(l), n = r.boegen === 1 ? "einen Dehnungsbogen" : `${r.boegen} Dehnungsbögen`;
        meldungen.push(meldung("warnung", `${WARM[medium]}${l[0].strang ? `, Strang ${l[0].strang}` : ""}: ${kz(laenge, 1)} m gerade ohne Ausgleich. Das Rohr (${R.name || art} ${t.rohr}) wird warm ${kz(r.mm, 0)} mm länger. Bitte ${n}${r.schenkel ? ` mit ${kz(Math.ceil(r.schenkel * 20) / 20, 2)} m langen Schenkeln` : ""} einplanen oder ${r.boegen === 1 ? "einen Kompensator" : "Kompensatoren"}, dazwischen Festpunkte.`, { el: l[0].el }));
      }
    }
  }
  return zeilen.length || meldungen.length ? { zeilen: zeilen.sort((a, b) => b.mm - a.mm), meldungen } : null;
}

// --- Größe des Pufferspeichers ---------------------------------------------------------
/** Vorschlag aus der Leistung der Wärmepumpe, sonst aus der Heizlast. null = kein Pufferspeicher */
function puffer_(p, W, E, F, koerper, sp) {
  const l = p.elemente.filter((e) => e.typ === "gegenstand" && e.art === "pufferspeicher"); if (!l.length) return null;
  const wp = p.elemente.filter((e) => e.typ === "gegenstand" && e.art === "waermepumpe"), geraet = wp.reduce((s, e) => s + (zahl((e.werte || {}).leistung) || 0), 0) / 1000;
  const last = (koerper.reduce((s, k) => s + (k.phi || 0), 0) + F.raeume.reduce((s, r) => s + (r.leistung || 0), 0)) / 1000, kw = geraet || last;
  const r = pufferGroesse({ kw, spreizung: sp, sperrzeit: zahl(E.puffer_sperrzeit), liter_kw: zahl(E.puffer_liter_kw), anzahl: l.length }, { werte: W });
  r.rechenweg.unshift(geraet ? `Leistung der Wärmepumpe: ${kz(geraet, 1)} kW` : `Heizlast aller Heizflächen: ${kz(last, 1)} kW, die Leistung der Wärmepumpe ist nicht eingetragen`);
  r.meldungen = r.meldungen.map((m) => ({ ...m, el: l[0].id })); r.ids = l.map((e) => e.id);
  if (!wp.length) r.meldungen.push(meldung("info", "Der Vorschlag gilt für eine Wärmepumpe. Holzkessel und Solaranlagen brauchen deutlich größere Speicher.", { el: l[0].id }));
  for (const e of l) { const i = zahl((e.werte || {}).inhalt); if (i > 0 && r.mindest && i < r.mindest) r.meldungen.push(meldung("warnung", `Der eingetragene Pufferspeicher mit ${kz(i, 0)} l ist zu klein. Mindestens ${kz(r.mindest, 0)} l müssen immer durchströmt sein.`, { el: e.id })); else if (i > 0 && r.noetig && i < r.noetig * 0.95) r.meldungen.push(meldung("info", `Der eingetragene Pufferspeicher mit ${kz(i, 0)} l ist kleiner als gerechnet, nötig sind ${kz(r.noetig, 0)} l. Bitte mit den Unterlagen der Wärmepumpe prüfen.`, { el: e.id })); }
  return r;
}

// --- Heizkörper und Heizungsnetz -----------------------------------------------------
function heizung(p, W, E, F, hf) {
  const V = aufbereiten(p, ["hvl"]), R = aufbereiten(p, ["hrl"]), meldungen = [], netze = [], vl = zahl(E.vorlauf) ?? W.heizung.vorlauf, sp = zahl(E.spreizung) ?? W.heizung.spreizung;
  const HK = HEIZKOERPER, koerper = p.elemente.filter((e) => e.typ === "gegenstand" && HK.includes(e.art)), last = new Map(), pruef = [];
  // Raumheizlast auf die Heizkörper verteilen (nach Normleistung, sonst nach Länge)
  const jeRaum = new Map();
  for (const e of koerper) { const r = raumVon(p, e), k = r ? r.id : "_" + e.id; if (!jeRaum.has(k)) jeRaum.set(k, { r, l: [] }); jeRaum.get(k).l.push(e); }
  for (const { r, l } of jeRaum.values()) {
    const ti = r ? raumTemperatur(r) : 20, fb = r && F.raeume.find((x) => x.id === r.id);
    let rest = r ? Math.max(0, (zahl(r.heizlast) || 0) - (fb ? fb.leistung || 0 : 0)) : 0;
    const x = l.map((e) => {
      const w = e.werte || {}, br = eintrag(e).breite || 1, q = normleistung(e);
      return { e, norm: q && q.watt, q, br, w, hand: zahl(w.leistung) };
    });
    for (const y of x) if (y.hand > 0) rest = Math.max(0, rest - y.hand);
    const offen = x.filter((y) => !(y.hand > 0)), ges = offen.reduce((s, y) => s + (y.norm || y.br * 1000), 0);
    for (const y of x) {
      const phi = y.hand > 0 ? y.hand : rest * (y.norm || y.br * 1000) / (ges || 1), name = fuerAnzeige(y.e) + (r ? ` (${r.name})` : "");
      last.set(y.e.id, { phi, name });
      const kann = y.q ? leistungBei(y.q, vl, vl - sp, ti) : null;
      const z = { el: y.e.id, name, raum: r ? r.name : "", phi, hand: y.hand > 0, norm: y.norm, kann, quelle: y.q ? y.q.quelle : "", geprueft: !!(y.q && y.q.geprueft), ok: kann == null ? null : kann >= phi * 0.99 };
      if (z.ok === false) {
        const v = groesserVorschlag(y.e, phi, vl, vl - sp, ti);
        z.vorschlag = v ? v.text : ""; meldungen.push(meldung("warnung", `${name} schafft bei ${kz(vl, 0)}/${kz(vl - sp, 0)} °C nur ${kz(kann, 0)} W, gebraucht werden ${kz(phi, 0)} W.${v ? ` Passen würde ${v.text}.` : kann > 0 ? " Auch der größte reicht nicht, bitte einen zweiten Heizkörper setzen." : ""}`, { el: y.e.id }));
      }
      if (!r && !(y.hand > 0)) meldungen.push(meldung("fehler", `${name} liegt in keinem Raum. Bitte in einen Raum setzen oder die Leistung am Heizkörper eintragen.`, { el: y.e.id }));
      else if (!(phi > 0) && !(fb && fb.ok)) meldungen.push(meldung("fehler", `${name}: Die Heizlast des Raums fehlt. Bitte eintragen oder aus dem Heizlast-Projekt übernehmen.`, { el: y.e.id }));
      pruef.push(z);
    }
  }
  // Verteiler: Räume mit Fußbodenheizung
  const verteiler = new Map(), regelung = new Map(); // regelung: Verteiler → { mischer, vorlauf, ruecklauf, lh, dp, kreise }
  for (const r of F.raeume) { const v = F.zuVerteiler.get(r.id); if (!v || !r.lh) continue; if (!verteiler.has(v)) verteiler.set(v, []); verteiler.get(v).push(r); }
  const abnehmer = (a, seite) => {
    const e = a.e;
    if (HK.includes(e.art)) { const l = last.get(e.id); return { abnehmer: e.id, name: l.name, lh: literProStunde(l.phi, sp), schon: !(l.phi > 0) }; }
    if (e.art === "fbh_verteiler") {
      const l = verteiler.get(e.id) || [], fvl = Math.max(0, ...l.map((r) => r.vorlauf)), lhF = l.reduce((s, r) => s + r.lh, 0), rl = l.reduce((s, r) => s + r.lh * r.ruecklauf, 0) / (lhF || 1);
      if (!l.length) { if (seite === "v") meldungen.push(meldung("fehler", "Am Verteiler hängt kein Raum mit Fußbodenheizung.", { el: e.id })); return { abnehmer: e.id, name: "Verteiler", lh: 0, schon: true }; }
      if (seite === "v" && vl < fvl - 0.5) meldungen.push(meldung("fehler", `Das Heiznetz läuft mit ${kz(vl, 0)} °C, die Fußbodenheizung ist mit ${kz(fvl, 0)} °C ausgelegt. Bitte die Vorlauftemperatur anpassen.`, { el: e.id }));
      const misch = vl > fvl + 0.5; // wärmeres Netz: Mischer am Verteiler mit eigener Pumpe
      if (misch && seite === "v") meldungen.push(meldung("info", `Verteiler: Netz ${kz(vl, 0)} °C, Fußbodenheizung ${kz(fvl, 0)} °C. Gerechnet mit Mischer und eigener Pumpe am Verteiler.`, { el: e.id }));
      regelung.set(e.id, { mischer: misch, vorlauf: fvl, ruecklauf: Math.round(rl * 10) / 10, lh: Math.round(lhF), dp: Math.round(Math.max(...l.map((r) => r.dp))), kreise: l.reduce((s, r) => s + r.kreise, 0) });
      return { abnehmer: e.id, name: "Verteiler Fußbodenheizung", lh: misch ? lhF * (fvl - rl) / (vl - rl) : lhF, dp: misch ? 0 : Math.max(...l.map((r) => r.dp)) };
    }
    if (e.art === "speicher") { const phi = zahl(e.werte.leistung) || 0; if (!phi && seite === "v") meldungen.push(meldung("fehler", "Warmwasserspeicher: Bitte die Ladeleistung in W eintragen.", { el: e.id })); return { abnehmer: e.id, name: "Warmwasserspeicher", haupt: true, laden: true, lh: literProStunde(phi, sp), schon: !phi }; }
    return null;
  };
  const puffer = new Map();
  const quelle = (a) => (KATALOG[a.e.art] || {}).quelle === "hvl" || (a.e.art === "pufferspeicher" && /_v$/.test(a.anschluss));
  const bauen = (A, t, start, seite) => {
    const schon = new Set();
    const o = { wurzel: start, knoten: t.knoten.map((id) => {
      const l = A.an(A.kn.get(id)), pu = l.find((a) => a.e.art === "pufferspeicher" && /_e$/.test(a.anschluss) && !imRuecklauf(a.e)), g = l.map((a) => abnehmer(a, seite)).find(Boolean);
      if (g && g.schon) schon.add(g.name);
      return pu ? { id, abnehmer: pu.el, name: "Pufferspeicher", haupt: true, lh: puffer.get(pu.el) || 0 } : { id, ...(g || {}), gefaess: l.some((a) => a.e.art === "hz_mag") };
    }), strecken: [...t.kanten].map((id) => { const k = A.kante.get(id); return { id, a: k.von, b: k.nach, laenge: A.laenge(k), senkrecht: !!k.strang, rohr: artVon(p, A, k, W), fest: festVon(A, k, reiheZu(p, A, k, W)) }; }) };
    return { o, schon };
  };
  // Reihenspeicher: Er sitzt nur im Rücklauf. Für die Rechnung sind seine beiden Seiten ein durchgehender Weg
  const verlaengern = (o, t) => {
    const drin = new Set([t]);
    for (const e of p.elemente.filter(imRuecklauf)) {
      const seite = (s) => { for (const x of R.teile) { const id = x.knoten.find((i) => R.an(R.kn.get(i)).some((a) => a.el === e.id && a.anschluss === "hrl_" + s)); if (id) return { x, id }; } return null; }, a = seite("e"), b = seite("v");
      if (!a || !b || !drin.has(a.x) || drin.has(b.x)) continue;
      drin.add(b.x); const m = bauen(R, b.x, b.id, "r").o; o.knoten.push(...m.knoten); o.strecken.push(...m.strecken, { id: "puffer|" + e.id, a: a.id, b: b.id, laenge: 0 });
    }
  };
  for (const e of [...koerper, ...p.elemente.filter((x) => x.art === "fbh_verteiler")]) if (V.einzeln.some((a) => a.el === e.id)) meldungen.push(meldung("fehler", `${last.has(e.id) ? last.get(e.id).name : "Verteiler Fußbodenheizung"} hat keinen Vorlauf.`, { el: e.id }));
  const starts = V.teile.map((t) => ({ t, start: null })), ev = {}, er = {}; let kritisch = null, pumpen = [];
  for (const s of starts) s.start = s.t.knoten.some((id) => V.an(V.kn.get(id)).some((a) => !quelle(a))) ? anfang(V, s.t, quelle, "Wärmeerzeuger", meldungen) : null;
  // Netze hinter einem Puffer zuerst, damit der Erzeugerkreis die Menge kennt
  const vonPuffer = (s) => s.start && V.an(V.kn.get(s.start)).find((a) => a.e.art === "pufferspeicher" && /_v$/.test(a.anschluss));
  for (const s of starts.filter((x) => x.start).sort((a, b) => (vonPuffer(b) ? 1 : 0) - (vonPuffer(a) ? 1 : 0))) {
    const v = bauen(V, s.t, s.start, "v"), qv = V.an(V.kn.get(s.start)).find(quelle), pv = vonPuffer(s);
    let r = null;
    if (qv) for (const t of R.teile) { const st = t.knoten.find((id) => R.an(R.kn.get(id)).some((a) => a.el === qv.el && (!pv || /_v$/.test(a.anschluss)))); if (st) r = { t, st }; }
    const rn = r && bauen(R, r.t, r.st, "r"), wechsel = !!qv && qv.e.art === "waermepumpe"; if (rn) verlaengern(rn.o, r.t);
    const mark = (x, m) => ({ ...x, wurzel: m + x.wurzel, knoten: x.knoten.map((k) => ({ ...k, id: m + k.id })), strecken: x.strecken.map((k) => ({ ...k, id: m + k.id, a: m + k.a, b: m + k.b })) });
    const e = heizungRechnen({ vorlauf: mark(v.o, "v|"), ruecklauf: rn ? mark(rn.o, "r|") : undefined }, { werte: W, rohr: rohrVorgabe(p, "heizung", W), vorlauf: vl, spreizung: sp, wechsel });
    if (wechsel && !p.elemente.some((x) => x.art === "hz_umschalt") && v.o.knoten.some((k) => k.laden)) meldungen.push(meldung("info", "Gerechnet ist mit einem Umschaltventil: Die Wärmepumpe lädt entweder den Warmwasserspeicher oder heizt. Das Ventil ist noch nicht gezeichnet, es steht im Katalog unter Heizung.", { el: qv.el }));
    for (const [id, x] of Object.entries(e.strecken)) (id[0] === "v" ? ev : er)[id.slice(2)] = x;
    for (const m of e.meldungen) {
      if (/hat keine Leistung/.test(m.text) && [...v.schon].some((nm) => m.text.startsWith(nm))) continue; // schon genauer gemeldet
      const i = m.strecke || m.knoten || "", o = { ...m }; if (o.strecke) o.strecke = o.strecke.slice(2); if (o.knoten) o.knoten = o.knoten.slice(2);
      meldungen.push(...zuEl(i[0] === "r" ? R : V, [o]));
    }
    if (pv && e.pumpe) puffer.set(pv.el, e.pumpe.lh);
    if (e.pumpe) pumpen.push({ ...e.pumpe, ab: pv ? "Pufferspeicher" : qv ? fuerAnzeige(qv.e) : "Anfang", kritisch: e.kritisch.name });
    netze.push(e); if (e.kritisch && (!kritisch || e.kritisch.dp > kritisch.dp)) kritisch = e.kritisch;
  }
  // Leitung zum Ausdehnungsgefäß: Dort fließt fast nichts, die Größe richtet sich nach der Leistung
  const kw = Math.max(0, ...pumpen.map((x) => x.lh)) * 1.163 * sp / 1000, soll = W.ausdehnung.heizung.leitung.find(([bis]) => kw <= bis);
  if (kw && soll) for (const [A, erg] of [[V, ev], [R, er]]) for (const t of A.teile) for (const id of t.knoten.filter((i) => A.an(A.kn.get(i)).some((a) => a.e.art === "hz_mag"))) {
    for (let von = id, schritt = 0; schritt < 200; schritt++) { // vom Gefäß bis zur ersten berechneten Leitung
      const l = [...t.kanten].map((i) => A.kante.get(i)).filter((k) => !erg[k.id] && (k.von === von || k.nach === von)); if (l.length !== 1) break;
      const k = l[0], f = festVon(A, k, reiheZu(p, A, k, W)), r = f ? [f.dn, f.name, f.di] : (reiheZu(p, A, k, W) || []).find((x) => x[2] >= soll[1]); if (!r) break;
      erg[k.id] = { dn: r[0], rohr: r[1], text: r[1], durchfluss: null, geschwindigkeit: null, rechenweg: [`Leitung zum Ausdehnungsgefäß, Anlage bis ${kz(soll[0], 0)} kW: innen mindestens ${soll[1]} mm`], warnung: r[2] < soll[1] ? "Diese Leitung ist zu klein." : "" };
      von = k.von === von ? k.nach : k.von;
    }
  }
  if (!netze.length && !koerper.length && !meldungen.some((m) => m.stufe === "fehler")) meldungen.push(meldung("info", "Noch kein Heizungsnetz gezeichnet."));
  const dehn = waermedehnung(p, W, E, [[V, ev, vl], [R, er, vl - sp]]); if (dehn) meldungen.push(...dehn.meldungen);
  meldungen.unshift(...kettePruefen(p).map((m) => ({ ...meldung("fehler", m.text, { el: m.el }), kette: true }))); // Grundsätzliches zuerst
  return { regelung, puffer: puffer_(p, W, E, F, pruef, sp), dehnung: dehn, netze: [[V.n, ev], [R.n, er]], gefaess: heizungGefaess(p, W, E, F, V, R, ev, er, pruef, vl, sp), ergebnis: ev, meldungen, koerper: pruef, abnehmer: netze.flatMap((x) => x.abnehmer), pumpen, vorlauf: vl, spreizung: sp, rohr: (W.rohre[rohrVorgabe(p, "heizung", W)] || {}).name };
}

export function berechne(p, { werte = WERTE_STANDARD, hf = null } = {}) {
  const E = einstellung(p), a = abwasser(p, werte, E), t = trinkwasser(p, werte, E), f = fussboden(p, werte, E), h = heizung(p, werte, E, f, hf);
  a.netze = [[a.n, a.ergebnis]];
  for (const m of rohrPruefen(p, werte)) ({ abwasser: a, trinkwasser: t, heizung: h })[m.gewerk].meldungen.push(meldung("warnung", m.text, { el: m.el }));
  // Doppelte Meldungen zum selben Element nur einmal
  for (const x of [a, t, f, h]) { const da = new Set(); x.meldungen = x.meldungen.filter((m) => { const k = m.text + "|" + (m.el || ""); return !da.has(k) && da.add(k); }); }
  return { abwasser: a, trinkwasser: t, heizung: h, fbh: f };
}

// Ergebnis in das (unveränderte) Projekt schreiben; nur: ["abwasser", …]
export function eintragen(p, e, nur = ["abwasser", "trinkwasser", "heizung", "fbh"]) {
  let zahlTeile = 0;
  for (const g of nur) {
    if (g === "fbh") { for (const r of e.fbh.raeume) { const el = p.elemente.find((x) => x.id === r.id); if (!el) continue; if (!r.lh) { delete el.heizflaeche.berechnet; continue; }
      el.heizflaeche.berechnet = { abstand: r.abstand, kreise: r.kreise, rohr_m: Math.round(r.rohr_m), lmin_kreis: Math.round(r.lmin_kreis * 10) / 10, vorlauf: r.vorlauf, ruecklauf: Math.round(r.ruecklauf * 10) / 10, rest: Math.round(r.rest), text: `FBH ${kz(r.abstand / 10, 0)} cm, ${r.kreise} HK` }; zahlTeile++; } continue; }
    // Mischer und Pumpe am Verteiler der Fußbodenheizung: ergibt sich aus Netz- und Fußbodentemperatur
    if (g === "heizung") for (const el of p.elemente) if (el.art === "fbh_verteiler") { const x = e.heizung.regelung.get(el.id); if (x) el.berechnet = { ...x, text: `${kz(x.vorlauf, 0)}/${kz(x.ruecklauf, 0)} °C, ${x.kreise} HK${x.mischer ? ", mit Mischer und Pumpe" : ""}` }; else delete el.berechnet; }
    // Größe ans gezeichnete Gefäß schreiben, veraltete entfernen
    const G = e[g].gefaess, art = { heizung: "hz_mag", trinkwasser: "tw_mag" }[g];
    if (art) for (const el of p.elemente) if (el.typ === "gegenstand" && el.art === art) { if (G && G.liter && G.el === el.id) el.berechnet = { liter: G.liter, vordruck: Math.round(G.vordruck * 10) / 10, text: `${kz(G.liter, 0)} l` }; else delete el.berechnet; }
    for (const [n, erg] of e[g].netze) {
      zahlTeile += Object.keys(erg).length; abschnitteSetzen(p, n, erg);
      // Strangsymbol am anderen Ende (oft das unterste): gleiche Dimension wie die Leitung, die dort ankommt
      const eigene = new Set(n.kanten.filter((k) => k.strang && erg[k.id]).map((k) => k.el)), kn = new Map(n.knoten.map((k) => [k.id, k]));
      for (const k of n.kanten) if (k.strang && erg[k.id]) for (const id of [k.von, k.nach]) for (const a of kn.get(id).an) {
        const el = p.elemente.find((x) => x.id === a.el);
        if (el && el.typ === "strang" && el.strang === k.strang && !eigene.has(el.id)) { el.dnBerechnet = erg[k.id].dn; el.berechnet = erg[k.id]; }
      }
    }
  }
  return zahlTeile;
}

// Räume eines Heizlast-Projekts den gezeichneten Räumen zuordnen: gleiche Kennung, sonst Name (mit Nummer bei gleichen Namen) und Geschoss, sonst eindeutiger Name.
// liste = [{ id, name, geschoss, heizlast, temperatur }] → { zu: [{ raum, quelle }], offen: [Raum], uebrig: [Quelle] }
export function raeumeZuordnen(p, liste) {
  const nrm = (t) => String(t || "").toLowerCase().replace(/[^a-zäöüß0-9]/g, ""), raeume = p.elemente.filter((e) => e.typ === "raum"), frei = new Set(liste), zu = [];
  const gn = (r) => { const g = geschoss(p, r.geschoss) || {}; return [nrm(g.name), nrm(g.kurz)]; };
  // Mehrere Wohnungen je Geschoss: Die Heizlast nummeriert gleiche Namen in derselben Reihenfolge durch („Bad“, „Bad (2)“)
  const zahl = new Map(), nr = new Map(raeume.map((r) => { const k = r.geschoss + "|" + nrm(r.name), n = (zahl.get(k) || 0) + 1; zahl.set(k, n); return [r, n > 1 ? nrm(r.name) + n : nrm(r.name)]; }));
  const passt = [(r, q) => q.id === r.id, (r, q) => nrm(q.name) === nr.get(r) && nrm(r.name) && gn(r).includes(nrm(q.geschoss)),
    (r, q) => nrm(r.name) && nrm(q.name) === nrm(r.name) && raeume.filter((x) => nrm(x.name) === nrm(r.name)).length === 1 && liste.filter((x) => nrm(x.name) === nrm(r.name)).length === 1];
  const offen = new Set(raeume);
  for (const f of passt) for (const r of [...offen]) { const q = [...frei].find((x) => f(r, x)); if (q) { zu.push({ raum: r, quelle: q }); frei.delete(q); offen.delete(r); } }
  return { zu, offen: [...offen], uebrig: [...frei] };
}

// Ergebnis eines Heizlast-Projekts lesen. Mit Lücken (fehlender U-Wert, Außentemperatur …) rechnet die Heizlast trotzdem weiter
// und liefert viel zu kleine Werte. Solche Räume bekommen gesperrt: true und dürfen nicht übernommen werden.
// → { raeume: [{ id, name, geschoss, heizlast, temperatur, gesperrt }], luecken: [Text] }
export function heizlastLesen(ergebnis) {
  const e = ergebnis || {}, fehler = (e.hinweise || []).filter((h) => h.stufe === "fehler");
  // Ganz ohne Wände, Fenster und Decken meldet die Heizlast nichts, rechnet aber nur die Lüftung
  for (const r of e.raeume || []) if (r.posten && !r.posten.length && !fehler.some((h) => h.rid === r.id)) fehler.push({ rid: r.id, raum: r.name, text: "Wände, Fenster und Decken fehlen" });
  const alle = fehler.some((h) => !h.rid), rid = new Set(fehler.map((h) => h.rid));
  const raeume = (e.raeume || []).map((x) => ({ id: x.id, name: x.name, geschoss: x.geschoss, heizlast: Math.round(x.phi_auslegung ?? x.phi_HL ?? 0), temperatur: x.theta_int, gesperrt: alle || rid.has(x.id) }));
  const kurz = (l, n) => { const u = [...new Set(l)]; return u.slice(0, n).join(", ") + (u.length > n ? ` und ${u.length - n} weitere` : ""); };
  const u = fehler.filter((h) => h.fehlt === "u").map((h) => h.text.replace(/: U-Wert fehlt\.?$/, "")), luecken = [];
  if (fehler.some((h) => h.fehlt === "theta_e")) luecken.push("Außentemperatur fehlt");
  if (u.length) luecken.push(`U-Werte fehlen für ${kurz(u, 6)}`);
  const rest = [...new Set(fehler.filter((h) => h.fehlt !== "u" && h.fehlt !== "theta_e").map((h) => (h.raum ? h.raum + ": " : "") + h.text.replace(/\.$/, "")))];
  luecken.push(...rest.slice(0, 5)); if (rest.length > 5) luecken.push(`${rest.length - 5} weitere Angaben fehlen oder stimmen nicht`);
  return { raeume, luecken };
}
export { fussboden }; // auch für Raumfarben und Heizkreisliste
