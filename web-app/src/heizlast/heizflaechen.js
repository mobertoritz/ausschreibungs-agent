// =====================================================================
//  Heizkörper-Check und hydraulischer Abgleich (Verfahren B)
//
//  Getrennt vom Heizlast-Rechenkern (rechnen.js bleibt unverändert):
//  nimmt das Ergebnis der Heizlast je Raum und die erfassten Heizflächen.
//
//  1. Heizkörper-Check: Was leisten die vorhandenen Heizkörper bei der
//     gewünschten Vorlauftemperatur (z. B. 55/45 °C für die Wärmepumpe)?
//     Welche Vorlauftemperatur braucht jeder Raum? Welche müssen getauscht werden?
//  2. Abgleich: Volumenstrom je Heizkörper, nötiger kv-Wert am Ventil,
//     Voreinstellung (wenn die Stufen des Ventils hinterlegt sind),
//     Pumpe: Gesamtvolumenstrom und grobe Förderhöhe.
//
//  Physik (frei, aus Lehrbuch und EN 442, keine Normtabellen):
//    Φ = Φ_N · (Δθ_ln / Δθ_ln,N)^n         Δθ_ln,N = 49,83 K bei 75/65/20
//    Δθ_ln = (θ_V − θ_R) / ln((θ_V − θ_i) / (θ_R − θ_i))
//    V̇ [l/h] = Φ [W] / (1,163 · (θ_V − θ_R))
//    kv = V̇ [m³/h] / √(Δp [bar])
//    Fußbodenheizung: q ≈ 8,92 · (θ_F,m − θ_i)^1,1  (Basiskennlinie)
//  Leistungswerte der Plattenheizkörper sind gerundete Richtwerte aus
//  Herstellerkatalogen. Herstellerdatenblatt hat immer Vorrang.
// =====================================================================

export const DT_NORM = 49.83; // Δθ_ln bei 75/65/20 °C

export const HF_ARTEN = {
  platte: "Plattenheizkörper", glieder: "Gliederheizkörper", konvektor: "Konvektor",
  frei: "Leistung bekannt", fbh: "Fußbodenheizung",
};
export const HF_BEZUG = { "75/65/20": [75, 65, 20], "90/70/20": [90, 70, 20], "70/55/20": [70, 55, 20], "55/45/20": [55, 45, 20] };
export const PLATTEN_TYPEN = ["10", "11", "20", "21", "22", "33"];

export const HF_STANDARD = {
  // Wärmeleistung je Meter Baulänge bei Bauhöhe 600 mm, 75/65/20 °C (Richtwerte ±10 %)
  platte_w_m: { "10": 560, "11": 860, "20": 960, "21": 1220, "22": 1600, "33": 2300 },
  // Umrechnung auf andere Bauhöhen (600 mm = 1)
  hoehe_faktor: { 200: 0.4, 300: 0.55, 400: 0.71, 450: 0.79, 500: 0.86, 550: 0.93, 600: 1, 700: 1.13, 750: 1.19, 800: 1.25, 900: 1.37 },
  exponent: { platte: 1.3, glieder: 1.3, konvektor: 1.4, frei: 1.3 },
  fbh_q_max: 100,          // W/m² Grenze im Aufenthaltsbereich (Oberfläche ca. 9 K über Raumtemperatur)
  knapp_ab: 0.9,           // Deckung ab 90 % gilt als "knapp", darunter "zu klein"
  vorlauf_max: 75,         // höher wird nicht gesucht
  min_volumenstrom: 10,    // l/h, kleiner lässt sich kaum einstellen
  min_spreizung: 4,        // K; braucht ein Heizkörper weniger, gilt er als zu klein (sonst explodiert der Volumenstrom)
  rohr_r_pa_m: 100,        // Druckverlust je Meter Rohr (Faustwert)
  rohr_zuschlag: 0.3,      // Einzelwiderstände (Bögen, Armaturen)
  laengen_raster: 100,     // Tauschvorschlag: Länge auf 100 mm runden
  standard_laengen: [400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1400, 1600, 1800, 2000, 2300, 2600, 3000],
};
export const AUSLEGUNG_STANDARD = { vorlauf: 55, spreizung: 10, dp_ventil_mbar: 100, dp_erzeuger_mbar: 0, strang_m: null, ventil: "" };

const zahl = (x) => (x === "" || x == null || isNaN(Number(x)) ? null : Number(x));
const r1 = (x) => Math.round(x * 10) / 10;

export function mischen(eigene) {
  const o = { ...HF_STANDARD };
  for (const [k, v] of Object.entries(eigene || {})) if (v != null && k in HF_STANDARD) o[k] = typeof v === "object" && !Array.isArray(v) ? { ...HF_STANDARD[k], ...v } : v;
  return o;
}

// Logarithmische Übertemperatur; null, wenn nicht wärmer als der Raum
export function dtLn(vl, rl, ti) {
  const a = vl - ti, b = rl - ti;
  if (!(a > 0) || !(b > 0)) return null;
  if (Math.abs(a - b) < 1e-6) return a;
  return (a - b) / Math.log(a / b);
}
export function leistungBei(phiN, n, vl, rl, ti) {
  const d = dtLn(vl, rl, ti);
  return d == null ? 0 : phiN * Math.pow(d / DT_NORM, n);
}

function hoehenFaktor(h, P) {
  const t = Object.entries(P.hoehe_faktor).map(([k, v]) => [Number(k), v]).sort((a, b) => a[0] - b[0]);
  if (h <= t[0][0]) return t[0][1] * h / t[0][0];
  for (let i = 1; i < t.length; i++) if (h <= t[i][0]) {
    const [h0, f0] = t[i - 1], [h1, f1] = t[i];
    return f0 + (f1 - f0) * (h - h0) / (h1 - h0);
  }
  const [h0, f0] = t[t.length - 1];
  return f0 * h / h0;
}
export function plattenLeistung(typ, hoeheMm, laengeMm, P = HF_STANDARD) {
  const w = P.platte_w_m[String(typ)];
  if (!w || !(hoeheMm > 0) || !(laengeMm > 0)) return null;
  return w * hoehenFaktor(hoeheMm, P) * laengeMm / 1000;
}

// Normleistung (75/65/20) eines Heizkörpers, mit Herkunft
export function normleistung(k, P = HF_STANDARD) {
  const art = HF_ARTEN[k.art] ? k.art : "platte";
  const n = zahl(k.exponent) ?? P.exponent[art] ?? 1.3;
  let phi = null, quelle = "";
  const eingabe = zahl(k.leistung);
  if (eingabe != null && eingabe > 0) { phi = eingabe; quelle = "Angabe"; }
  else if (art === "platte") { phi = plattenLeistung(k.typ, zahl(k.hoehe), zahl(k.laenge), P); quelle = "Richtwert Typ " + (k.typ || "?"); }
  else if (art === "glieder" && zahl(k.glieder) && zahl(k.w_glied)) { phi = k.glieder * k.w_glied; quelle = `${k.glieder} Glieder × ${k.w_glied} W`; }
  if (phi == null) return { phi_n: null, n, quelle: "Leistung fehlt" };
  const bez = HF_BEZUG[k.bezug] || HF_BEZUG["75/65/20"];
  if (k.bezug && k.bezug !== "75/65/20" && HF_BEZUG[k.bezug]) {
    phi = phi * Math.pow(DT_NORM / dtLn(bez[0], bez[1], bez[2]), n);
    quelle += ` (umgerechnet von ${k.bezug})`;
  }
  return { phi_n: phi, n, quelle };
}

// Kleinste Vorlauftemperatur, bei der ein Heizkörper bei fester Spreizung Φ schafft
export function noetigerVorlauf(phiBedarf, phiN, n, ti, spreizung, max = 90) {
  if (!(phiBedarf > 0)) return ti;
  if (!(phiN > 0)) return null;
  const s = Math.max(0.5, spreizung);
  if (leistungBei(phiN, n, max, max - s, ti) < phiBedarf) return null;
  let lo = ti + s + 0.01, hi = max;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (leistungBei(phiN, n, m, m - s, ti) >= phiBedarf) hi = m; else lo = m; }
  return hi;
}

// Rücklauftemperatur, bei der ein Heizkörper mit gegebenem Vorlauf genau Φ abgibt (Verfahren B je Heizkörper)
export function ruecklaufFuer(phiBedarf, phiN, n, ti, vl) {
  if (!(phiN > 0) || !(vl > ti)) return null;
  const dtNoetig = DT_NORM * Math.pow(phiBedarf / phiN, 1 / n);
  if (dtNoetig >= vl - ti) return null; // reicht auch bei sehr großem Volumenstrom nicht
  // Δθ_ln fällt mit sinkendem Rücklauf → Bisektion zwischen θ_i und θ_V
  let lo = ti + 1e-4, hi = vl - 1e-4;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (dtLn(vl, m, ti) > dtNoetig) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
export const volumenstrom = (phi, spreizung) => (spreizung > 0 ? phi / (1.163 * spreizung) : null);
export const kvWert = (lh, dpMbar) => (lh > 0 && dpMbar > 0 ? lh / 1000 / Math.sqrt(dpMbar / 1000) : null);

// Voreinstellung: kleinste Stufe, deren kv reicht; ventil = { name, art: "stufen"|"dynamisch", stufen: [[stufe, kv], …] }
export function voreinstellung(ventil, kv, lh) {
  if (!ventil) return { text: "", hinweis: "" };
  if (ventil.art === "dynamisch") {
    const raster = zahl(ventil.raster) || 10;
    return { text: `${Math.max(raster, Math.ceil(lh / raster) * raster)} l/h`, hinweis: "" };
  }
  const st = (ventil.stufen || []).map(([s, k]) => [String(s), Number(k)]).filter(([, k]) => k > 0).sort((a, b) => a[1] - b[1]);
  if (!st.length || kv == null) return { text: "", hinweis: "" };
  const t = st.find(([, k]) => k >= kv);
  if (!t) return { text: st[st.length - 1][0], hinweis: "Ventil voll offen reicht nicht, Differenzdruck erhöhen oder größeres Ventil" };
  return { text: t[0], hinweis: "" };
}

// Tauschvorschlag für einen Plattenheizkörper (gleiche Höhe, möglichst gleiche Länge)
export function tauschVorschlag(phiNNoetig, k, P = HF_STANDARD) {
  const h = zahl(k.hoehe) || 600, l = zahl(k.laenge) || null;
  if (l) for (const t of PLATTEN_TYPEN) {
    const w = plattenLeistung(t, h, l, P);
    if (w >= phiNNoetig) return { typ: t, hoehe: h, laenge: l, phi_n: w, text: `Typ ${t} ${h}×${l}` };
  }
  const proM = plattenLeistung("33", h, 1000, P);
  const noetig = phiNNoetig / proM * 1000;
  const laenge = P.standard_laengen.find((x) => x >= noetig) || Math.ceil(noetig / P.laengen_raster) * P.laengen_raster;
  const typ = PLATTEN_TYPEN.find((t) => plattenLeistung(t, h, laenge, P) >= phiNNoetig) || "33";
  return { typ, hoehe: h, laenge, phi_n: plattenLeistung(typ, h, laenge, P), text: `Typ ${typ} ${h}×${laenge}`, laenger: true };
}

// Grobe Schätzung der Rohrlänge des ungünstigsten Strangs (Hin + Rück), wenn nichts eingetragen ist
export function strangSchaetzen(flaeche, geschosse) {
  const g = Math.max(1, geschosse || 1);
  return Math.round(2 * (2 * Math.sqrt(Math.max(flaeche, 20) / g) + 2.8 * g));
}

/**
 * hf = p.daten.heizflaechen = { auslegung: {...}, koerper: [{ id, raum, art, typ, hoehe, laenge, glieder, w_glied,
 *        leistung, bezug, exponent, flaeche, ventil, bezeichnung }] }
 * e  = Ergebnis berechne() (Raumheizlasten), ventile = [{ name, art, stufen }]
 */
export function heizflaechenCheck(hf, e, { ventile = [], eigene } = {}) {
  const P = mischen(eigene);
  const a = { ...AUSLEGUNG_STANDARD, ...((hf && hf.auslegung) || {}) };
  const vl = zahl(a.vorlauf) ?? 55, sp = Math.max(1, zahl(a.spreizung) ?? 10), dp = zahl(a.dp_ventil_mbar) ?? 100;
  const koerper = (hf && hf.koerper) || [];
  const hinweise = [];
  const ventilVon = (name) => ventile.find((v) => v.name === name) || null;
  const raeume = [];
  let kritisch = null, vorlaufHaus = null, summeLh = 0, anzahl = 0, zuKlein = 0, ohne = 0, unerreichbar = false;
  const nichtErreicht = [];

  for (const r of (e && e.raeume) || []) {
    const bedarf = r.phi_auslegung ?? r.phi_HL ?? 0;
    const ti = r.theta_int;
    const ks = koerper.filter((k) => k.raum === r.id);
    const zeilen = [];
    // Fußbodenheizung zuerst (bis zur Grenzleistung), Heizkörper decken den Rest
    let rest = bedarf, fbhLeistung = 0;
    for (const k of ks.filter((k) => k.art === "fbh")) {
      const A = zahl(k.flaeche) ?? r.flaeche ?? 0;
      const qMax = zahl(k.q_max) ?? P.fbh_q_max;
      const anteil = Math.min(rest, A * qMax);
      rest -= anteil; fbhLeistung += A * qMax;
      const q = A > 0 ? anteil / A : null;
      const lh = volumenstrom(anteil, sp);
      zeilen.push({ ...k, art: "fbh", flaeche: A, phi_n: null, anteil, q, ueber_t: q ? Math.pow(q / 8.92, 1 / 1.1) : null,
        ruecklauf: vl - sp, spreizung: sp, lh, l_min: lh != null ? lh / 60 : null, kv: kvWert(lh, dp), einstellung: lh != null ? `${String(r1(lh / 60)).replace(".", ",")} l/min` : "", ok: true });
    }
    const hk = ks.filter((k) => k.art !== "fbh").map((k) => ({ k, ...normleistung(k, P) }));
    const phiNSumme = hk.reduce((s, x) => s + (x.phi_n || 0), 0);
    const nMittel = hk.length ? hk.reduce((s, x) => s + x.n * (x.phi_n || 0), 0) / (phiNSumme || 1) : 1.3;
    const phiAusl = fbhLeistung + hk.reduce((s, x) => s + leistungBei(x.phi_n || 0, x.n, vl, vl - sp, ti), 0);
    const deckung = bedarf > 0 ? Math.min(phiAusl / bedarf, 9.99) : 1;
    let vorlauf = null;
    if (rest > 0.5 && phiNSumme > 0) vorlauf = noetigerVorlauf(rest, phiNSumme, nMittel, ti, sp, P.vorlauf_max);
    const status = !ks.length ? (bedarf > 0 ? "keine" : "ok") : rest > 0.5 && !phiNSumme ? "zu_klein" : deckung >= 1 ? "ok" : deckung >= P.knapp_ab ? "knapp" : "zu_klein";
    if (status === "keine") ohne++;
    if (status === "zu_klein") zuKlein++;
    if (rest > 0.5 && phiNSumme > 0) {
      if (vorlauf == null) { unerreichbar = true; nichtErreicht.push(r.name); }
      else if (vorlaufHaus == null || vorlauf > vorlaufHaus) { vorlaufHaus = vorlauf; kritisch = r.name; }
    }
    // Abgleich je Heizkörper: Anteil an der Restlast nach Normleistung, Rücklauf so, dass genau der Anteil abgegeben wird
    const faktorNoetig = rest > 0.5 && phiNSumme > 0 ? rest / leistungBei(phiNSumme, nMittel, vl, vl - sp, ti) : 0;
    for (const x of hk) {
      const k = x.k;
      const anteil = phiNSumme > 0 ? rest * (x.phi_n || 0) / phiNSumme : 0;
      const z = { ...k, phi_n: x.phi_n, n: x.n, quelle: x.quelle, anteil, phi_ausl: leistungBei(x.phi_n || 0, x.n, vl, vl - sp, ti) };
      if (!x.phi_n) { z.ok = false; z.fehlt = true; hinweise.push({ stufe: "warnung", raum: r.name, text: `${k.bezeichnung || HF_ARTEN[k.art] || "Heizkörper"}: Leistung fehlt (Typ, Höhe, Länge oder Normleistung eintragen).` }); zeilen.push(z); continue; }
      let rl = anteil > 0 ? ruecklaufFuer(anteil, x.phi_n, x.n, ti, vl) : null;
      if (rl != null && vl - rl < Math.min(P.min_spreizung, sp)) rl = null;
      z.ok = anteil <= 0 || rl != null;
      if (rl == null && anteil > 0) rl = vl - sp; // reicht nicht: mit Auslegungsspreizung weiterrechnen, Vorlauf erhöhen oder tauschen
      let lh = anteil > 0 ? volumenstrom(anteil, vl - rl) : 0;
      if (lh > 0 && lh < P.min_volumenstrom) { lh = P.min_volumenstrom; z.min_gesetzt = true; }
      z.ruecklauf = anteil > 0 ? rl : null; z.spreizung = anteil > 0 ? vl - rl : null; z.lh = lh; z.kv = kvWert(lh, dp);
      const v = voreinstellung(ventilVon(k.ventil || a.ventil), z.kv, lh);
      z.einstellung = v.text; if (v.hinweis) hinweise.push({ stufe: "warnung", raum: r.name, text: `${k.bezeichnung || "Heizkörper"}: ${v.hinweis}.` });
      if (status === "zu_klein" && faktorNoetig > 0) {
        const noetigN = x.phi_n * faktorNoetig;
        z.noetig_n = noetigN;
        z.tausch = k.art === "platte" || zahl(k.laenge) ? tauschVorschlag(noetigN, k, P) : null;
      }
      zeilen.push(z);
      summeLh += lh; anzahl++;
    }
    for (const z of zeilen) if (z.art === "fbh" && z.lh) { summeLh += z.lh; anzahl++; }
    if (status === "keine") hinweise.push({ stufe: "warnung", raum: r.name, text: `Keine Heizfläche erfasst (Bedarf ${Math.round(bedarf)} W).` });
    raeume.push({ id: r.id, name: r.name, geschoss: r.geschoss, theta_int: ti, bedarf, phi_n_summe: phiNSumme, phi_ausl: phiAusl, deckung, vorlauf_noetig: vorlauf, status, koerper: zeilen });
  }

  // Pumpe: Förderhöhe = Rohrnetz (R · L · (1 + Z)) + Ventil + Wärmeerzeuger
  const flaeche = (e && e.gebaeude && e.gebaeude.flaeche) || 0;
  const geschosse = new Set(((e && e.raeume) || []).map((r) => r.geschoss || "")).size;
  const strangGeschaetzt = zahl(a.strang_m) == null;
  const strang = zahl(a.strang_m) ?? strangSchaetzen(flaeche, geschosse);
  const dpRohr = P.rohr_r_pa_m * strang * (1 + P.rohr_zuschlag) / 100; // mbar
  const dpGesamt = dpRohr + dp + (zahl(a.dp_erzeuger_mbar) ?? 0);
  if (unerreichbar) {
    hinweise.push({ stufe: "fehler", raum: "", text: `${nichtErreicht.join(", ")}: auch mit ${P.vorlauf_max} °C Vorlauf reicht die Heizfläche nicht. Heizkörper tauschen oder ergänzen.` });
    kritisch = nichtErreicht[0];
  }
  if (!unerreichbar && vorlaufHaus != null && vorlaufHaus > vl + 0.05) hinweise.push({ stufe: "warnung", raum: kritisch, text: `Gewählter Vorlauf ${vl} °C reicht nicht überall, nötig wären ${Math.ceil(vorlaufHaus)} °C (kritischer Raum: ${kritisch}).` });
  if (strangGeschaetzt && anzahl) hinweise.push({ stufe: "info", raum: "", text: `Rohrlänge des ungünstigsten Strangs geschätzt (${strang} m hin und zurück). Für eine genauere Förderhöhe eintragen.` });
  if (dp > 0 && dp < 50) hinweise.push({ stufe: "info", raum: "", text: "Differenzdruck am Ventil unter 50 mbar: Voreinstellungen werden sehr offen, Regelgüte prüfen." });
  return {
    auslegung: { ...a, vorlauf: vl, spreizung: sp, dp_ventil_mbar: dp, ruecklauf: vl - sp },
    raeume, hinweise,
    gebaeude: {
      vorlauf_noetig: vorlaufHaus, vorlauf_noetig_rund: vorlaufHaus != null ? Math.ceil(vorlaufHaus) : null, kritisch, unerreichbar, nicht_erreicht: nichtErreicht,
      volumenstrom: summeLh, anzahl, zu_klein: zuKlein, ohne, tausch: raeume.reduce((s, r) => s + r.koerper.filter((k) => k.tausch).length, 0),
      strang_m: strang, strang_geschaetzt: strangGeschaetzt, dp_rohr_mbar: dpRohr, dp_gesamt_mbar: dpGesamt, foerderhoehe_m: dpGesamt / 98.07,
    },
  };
}
