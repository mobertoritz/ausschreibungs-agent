// =====================================================================
//  Heizlast – Rechenkern (raumweise Norm-Heizlast, Standardverfahren)
//
//  Fester Code, keine KI: gleiche Eingaben ergeben immer dasselbe Ergebnis.
//  Aufbau nach DIN EN 12831-1 mit nationalem Anhang DIN/TS 12831-1:
//    Φ_HL,i = Φ_T,i + Φ_V,i (+ Φ_hu,i, nur wenn vereinbart)
//    Φ_T,i  = Σ A·U_korr·(θ_int,i − θ_a)        je Bauteil, θ_a je nach Nachbarschaft
//    U_korr = U + ΔU_WB                          nach außen, zu unbeheizt, zum Erdreich
//    Erdreich: Φ = A·(U_äq + ΔU_WB)·f_g1·G_w·(θ_int − θ_m,e), U_äq nach EN ISO 13370
//    Φ_V,i  = ρc_p · max(q_inf,i ; q_min,i) · (θ_int,i − θ_e)
//  Alle Zahlenwerte (Temperaturen, Faktoren) kommen aus den Parametern
//  (parameter.js + Mos geprüfte Werte aus der Datenbank), nicht aus diesem Code.
//
//  Datenmodell (gekürzt):
//  projekt = { gebaeude: { theta_e, theta_m_e, n50, waermebruecke, grundwasser_hoch,
//                          bodenplatte: { flaeche, umfang, wanddicke } },
//              raeume: [{ id, name, geschoss, nutzung, theta_int?, flaeche, hoehe, volumen?,
//                         n_min?, bauteile: [{ id, typ, bezeichnung, u, gegen, flaeche? | laenge+hoehe,
//                         anzahl?, oeffnungen: [{ typ, bezeichnung, u, breite, hoehe, anzahl }],
//                         b_u?, b_u_art?, theta_a?, raum?, tiefe_z?, u_aequiv? }] }] }
//  gegen: aussen | erdreich | unbeheizt | beheizt | nachbar_wohnung | nachbar_gebaeude
//  typ:   AW Außenwand, IW Innenwand, FE Fenster, TU Tür, DA Dach, DE Decke, FB Fußboden,
//         RK Rollladenkasten, KW Kellerwand gegen Erdreich
// =====================================================================

import { parameterMischen } from "./parameter.js";

export const BAUTEIL_TYPEN = {
  AW: "Außenwand", IW: "Innenwand", FE: "Fenster", TU: "Tür", DA: "Dach", DE: "Decke",
  FB: "Fußboden", RK: "Rollladenkasten", KW: "Wand gegen Erdreich",
};
export const GEGEN = {
  aussen: "Außenluft", erdreich: "Erdreich", unbeheizt: "unbeheizter Raum", beheizt: "beheizter Raum",
  nachbar_wohnung: "Nachbarwohnung", nachbar_gebaeude: "Nachbargebäude",
};
export const NUTZUNGEN = {
  wohnen: "Wohnen", schlafen: "Schlafen", kind: "Kinderzimmer", kueche: "Küche", essen: "Essen",
  arbeiten: "Arbeiten", flur: "Flur/Diele", bad: "Bad", dusche: "Dusche", wc: "WC",
  hauswirtschaft: "Hauswirtschaft", treppenhaus: "Treppenhaus", nebenraum: "Nebenraum", sonstiges: "Sonstiges",
};

const zahl = (x) => (x === "" || x == null || isNaN(Number(x)) ? null : Number(x));
const r2 = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------------
//  Erdreich: äquivalenter U-Wert nach EN ISO 13370 (vereinfacht)
// ---------------------------------------------------------------------
export function uAequivBoden({ u, B, z = 0, w = 0.3, lambda = 2.0 }) {
  // d_t = w + λ·(R_si + R_f + R_se); bei gegebenem U der Konstruktion gilt R_si+R_f+R_se ≈ 1/U
  const dt = w + lambda / u;
  const d = dt + 0.5 * z;
  if (d < B) return (2 * lambda) / (Math.PI * B + d) * Math.log((Math.PI * B) / d + 1);
  return lambda / (0.457 * B + d);
}
export function uAequivKellerwand({ u, z, uBoden, w = 0.3, lambda = 2.0 }) {
  if (!(z > 0)) return u;
  const dw = lambda / u;
  const dt = w + lambda / (uBoden || u);
  return (2 * lambda) / (Math.PI * z) * (1 + (0.5 * dt) / (dt + z)) * Math.log(z / dw + 1);
}

// Erfahrungsformel mit Koeffizienten aus den Rechenwerten (kommen aus Mos privater Normwerte-Datei):
//  Boden: U_äq = C1·B'^C2 − C3 ; Wand: U_äq = C1·e^C2·U
//  C1 = a1·e^(a2·z)·U^(a3·e^(a4·z)) (Boden) bzw. a1·e^(a2·z) (Wand)
export function uAequivEmpirisch(k, { u, B, z = 0 }) {
  const [a1, a2, a3 = 0, a4 = 0] = k.c1;
  if (k.art === "wand") {
    const C1 = a1 * Math.exp(a2 * z);
    const [b1, b2, b3] = k.c2; // C2 = U·(b1·e^(b2·z) + b3)
    return C1 * Math.exp(u * (b1 * Math.exp(b2 * z) + b3)) * u;
  }
  const C1 = a1 * Math.exp(a2 * z) * Math.pow(u, a3 * Math.exp(a4 * z));
  const [b1, b2, b3, b4] = k.c2; // C2 = (b1·z + b2)·ln U + (b3·z + b4)
  const C2 = (b1 * z + b2) * Math.log(u) + (b3 * z + b4);
  return C1 * Math.pow(B, C2) - (k.c3 ?? 0);
}

// ---------------------------------------------------------------------
//  Hauptfunktion
// ---------------------------------------------------------------------
// Wandmaße "aussen" (je Projekt wählbar, Standard ist Innenmaß): Mo trägt weiter Innenmaße ein, der Code
// rechnet sie um. Je Wandende kommt an einer Gebäudeecke die Außenwanddicke dazu, sonst die halbe Innenwand.
// Höhe = Raumhöhe + Decke. Das Raumvolumen (Lüftung) bleibt innen. Annahmen in m, wenn nichts eingetragen ist:
export const WANDMASSE = { dicke_aussen: 0.365, dicke_innen: 0.115, dicke_decke: 0.25 };
const RICHTUNGEN = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"];
export function aussenmasse(r, dicke) {
  const aw = (r.bauteile || []).filter((b) => ["AW", "KW"].includes(b.typ));
  const n = aw.length, nr = (b) => RICHTUNGEN.indexOf(b.orientierung);
  const bekannt = aw.every((b) => nr(b) >= 0);
  // Wie viele Enden dieser Außenwand liegen an einer Gebäudeecke? (0 bis 2)
  const ecken = (b) => {
    if (!bekannt) return n > 3 ? 2 : n ? (2 * (n - 1)) / n : 0; // ohne Himmelsrichtung: Wände hängen zusammen
    const quer = new Set(aw.map(nr).filter((x) => x !== nr(b) && Math.abs(x - nr(b)) !== 4));
    return Math.min(2, quer.size) / aw.filter((x) => nr(x) === nr(b)).length;
  };
  const da = dicke.aussen, di = dicke.innen / 2;
  const laenge = (b, l) => { const e = aw.includes(b) ? ecken(b) : 0; return l + e * da + (2 - e) * di; };
  // Boden und Decke: Raumfläche + Streifen unter den Wänden + die vier Ecken
  const flaeche = (A) => {
    const l = zahl(r.laenge), b = zahl(r.breite);
    const umfang = l && b ? 2 * (l + b) : 4 * Math.sqrt(A);
    const lAussen = Math.min(umfang, aw.reduce((s, w) => s + (zahl(w.laenge) ?? 0) * (zahl(w.anzahl) ?? 1), 0));
    const seiten = bekannt ? new Set(aw.map(nr)).size : Math.min(4, n);
    const eckig = Math.min(4, aw.reduce((s, w) => s + ecken(w), 0) / 2);
    const gemischt = Math.max(0, Math.min(4 - eckig, 2 * seiten - 2 * eckig));
    return A + lAussen * da + (umfang - lAussen) * di + eckig * da * da + gemischt * da * di + (4 - eckig - gemischt) * di * di;
  };
  return { laenge, flaeche };
}

export function berechne(projekt, eigeneParameter) {
  const P = parameterMischen(eigeneParameter);
  const g = projekt.gebaeude || {};
  const hinweise = [];
  // extra: { fehlt, katalog } sagt der Oberfläche, welche Angabe fehlt (dort gesammelt abgefragt)
  const hinweis = (stufe, text, raum, extra) => hinweise.push({ stufe, text, raum: (raum && raum.name) || "", rid: (raum && raum.id) || "", ...extra });

  const thetaE = zahl(g.theta_e);
  if (thetaE == null) hinweis("fehler", "Norm-Außentemperatur θ_e fehlt (Gebäudedaten).", null, { fehlt: "theta_e" });
  else if (thetaE > 0 || thetaE < -24) hinweis("fehler", `Norm-Außentemperatur θ_e = ${thetaE} °C ist unplausibel (in Deutschland etwa −5 bis −20 °C).`);
  const te = thetaE ?? -12;
  const thetaME = zahl(g.theta_m_e);

  const dUwb = zahl(g.delta_u_wb) ?? P.waermebruecke[g.waermebruecke || P.waermebruecke_vorgabe || "standard"] ?? P.waermebruecke.standard;
  const n50 = zahl(g.n50) ?? P.luft.n50[g.n50_art || "bestand"];
  const eZ = zahl(g.e_z) ?? P.luft.e_z;
  const lueftung = g.lueftung_verfahren || P.luft.verfahren || "raum";
  const eKonst = zahl(g.e) ?? P.luft.e;
  const eFassaden = Array.isArray(P.luft.e_fassaden?.[g.abschirmung || "moderat"]) ? P.luft.e_fassaden[g.abschirmung || "moderat"] : null;
  const eps = zahl(g.epsilon) ?? P.luft.epsilon ?? 1;
  const gW = g.grundwasser_hoch ? P.erdreich.g_w_grundwasser : P.erdreich.g_w_normal;
  const fG1 = P.erdreich.f_g1;
  const lam = P.erdreich.lambda_boden;
  const bp = g.bodenplatte || {};
  const Bstrich = zahl(g.b_strich) ?? (zahl(bp.flaeche) && zahl(bp.umfang) ? bp.flaeche / (0.5 * bp.umfang) : null);
  let erdVerf = g.erdreich_verfahren || P.erdreich.verfahren || "b_faktor";
  if (erdVerf === "jahresmittel" && thetaME == null) erdVerf = "b_faktor_ersatz";
  const nachbarModus = g.nachbar_modus || P.nachbar.modus || "fest";
  const waende_h = zahl(g.wandhoehe);
  const aussen = g.wandmasse === "aussen";
  const dicke = { aussen: zahl(g.dicke_aussen) ?? WANDMASSE.dicke_aussen, innen: zahl(g.dicke_innen) ?? WANDMASSE.dicke_innen, decke: zahl(g.dicke_decke) ?? WANDMASSE.dicke_decke };
  if (aussen) {
    const fehlt = [["dicke_aussen", "Außenwand"], ["dicke_innen", "Innenwand"], ...(waende_h == null ? [["dicke_decke", "Decke"]] : [])].filter(([k]) => zahl(g[k]) == null);
    if (fehlt.length) hinweis("warnung", `Außenmaße: Dicke fehlt, angenommen ${fehlt.map(([k, t]) => `${t} ${String(r2(WANDMASSE[k] * 100)).replace(".", ",")} cm`).join(", ")}. Bitte unter „Gebäude und Bauteile“ eintragen.`);
    if (Math.max(dicke.aussen, dicke.innen, dicke.decke) > 1.2) hinweis("fehler", "Außenmaße: Wand- und Deckendicken bitte in Metern eintragen (z. B. 0,365).");
  }

  const raeume = (projekt.raeume || []).filter((r) => r.beheizt !== false);
  const thetaInt = (r) => zahl(r.theta_int) ?? P.innentemperatur[r.nutzung] ?? P.innentemperatur.sonstiges;
  const nachId = Object.fromEntries((projekt.raeume || []).map((r) => [r.id, r]));
  // U-Wert: am Bauteil eingetragen, sonst aus dem Bauteilkatalog des Projekts
  const katalog = g.katalog || {};
  const uVon = (x) => zahl(x.u) ?? zahl(katalog[x.katalog]?.u);

  // --- Transmission je Raum ---
  const erg = raeume.map((r) => {
    const ti = thetaInt(r);
    const A = zahl(r.flaeche) ?? 0;
    const h = zahl(r.hoehe) ?? zahl(g.raumhoehe) ?? 2.5;
    const V = zahl(r.volumen) ?? A * h;
    if (!A) hinweis("fehler", "Raumfläche fehlt.", r);
    else if (A < 0) hinweis("fehler", "Raumfläche ist negativ.", r);
    if (zahl(r.hoehe) == null && zahl(g.raumhoehe) == null && zahl(r.volumen) == null)
      hinweis("warnung", "Raumhöhe fehlt, mit 2,50 m gerechnet.", r, { fehlt: "raumhoehe" });
    const posten = [];
    const am = aussen ? aussenmasse(r, dicke) : null;

    for (const b0 of r.bauteile || []) {
      const b = { ...b0, u: uVon(b0), bezeichnung: b0.bezeichnung || katalog[b0.katalog]?.bezeichnung };
      const anz = zahl(b.anzahl) ?? 1;
      const hw = zahl(b.hoehe) ?? zahl(r.wandhoehe) ?? waende_h ?? (am ? h + dicke.decke : h);
      const laenge = am && zahl(b.laenge) ? am.laenge(b0, zahl(b.laenge)) : zahl(b.laenge);
      const brutto = (zahl(b.flaeche) ?? (b.flaeche_wie_raum ? (am && A > 0 ? am.flaeche(A) : A) : (laenge ?? 0) * hw)) * anz;
      const oeff = (b.oeffnungen || []).map((o) => ({ ...o, u: uVon(o), A: (zahl(o.breite) ?? 0) * (zahl(o.hoehe) ?? 0) * (zahl(o.anzahl) ?? 1) }));
      if (!brutto) { hinweis("fehler", `${b.bezeichnung || b.typ}: Länge oder Fläche fehlt.`, r); continue; }
      for (const o of oeff) if (!(o.A > 0)) hinweis("fehler", `${o.bezeichnung || BAUTEIL_TYPEN[o.typ] || "Öffnung"}: Breite oder Höhe fehlt.`, r);
      const netto = brutto - oeff.reduce((s, o) => s + o.A, 0);
      if (netto < -0.01) hinweis("fehler", `${b.bezeichnung || b.typ}: Öffnungen größer als die Wand.`, r);

      // geo: nur für die Anzeige im Formblatt (Anzahl, Breite, Länge/Höhe, Brutto, Abzug), ändert nichts an der Rechnung
      const mitFlaeche = zahl(b.flaeche) != null || b.flaeche_wie_raum;
      const geoWand = { n: anz, b: mitFlaeche ? null : laenge, l: mitFlaeche ? null : hw, brutto, abzug: brutto - Math.max(0, netto) };
      const teile = [{ ...b, A: Math.max(0, netto), istOeffnung: false, geo: geoWand }, ...oeff.map((o) => ({
        ...b, ...o, u: o.u, u_aequiv: undefined, b_u: b.gegen === "erdreich" ? undefined : b.b_u, A: o.A, istOeffnung: true,
        geo: { n: zahl(o.anzahl) ?? 1, b: zahl(o.breite), l: zahl(o.hoehe), brutto: o.A, abzug: 0 },
        // Fenster/Türen in einer Wand am Erdreich (Lichtschacht, Kellerfenster) grenzen an Außenluft
        gegen: b.gegen === "erdreich" ? "aussen" : b.gegen, oeffnungen: undefined,
      }))];
      for (const t of teile) {
        if (!(t.A > 0)) continue;
        const p = postenRechnen(t, { r, ti, te, thetaME, dUwb, fG1, gW, lam, Bstrich, P, nachId, thetaInt, hinweis, bp, erdVerf, nachbarModus });
        if (p) posten.push(p);
      }
    }

    const phiT = posten.reduce((s, p) => s + p.phi, 0);
    const aussenPosten = posten.filter((p) => p.gegen === "aussen");
    const Aenv = aussenPosten.reduce((s, p) => s + p.A, 0);
    // exponierte Fassaden = verschiedene Himmelsrichtungen mit Außenwand/Fenster/Tür
    const fassaden = new Set(aussenPosten.filter((p) => ["AW", "FE", "TU"].includes(p.typ)).map((p) => p.orientierung || "?")).size;
    const kuecheKlein = r.nutzung === "kueche" && zahl(P.luft.n_min_kueche_klein) != null && V <= (zahl(P.luft.kueche_klein_bis_m3) ?? 20);
    const nMin = zahl(r.n_min) ?? (kuecheKlein ? zahl(P.luft.n_min_kueche_klein) : null) ?? zahl(P.luft.n_min_nutzung?.[r.nutzung]) ?? P.luft.n_min_raum;
    const eI = zahl(r.e) ?? (eFassaden ? eFassaden[Math.min(fassaden, eFassaden.length - 1)] : eKonst);
    return { id: r.id, name: r.name, geschoss: r.geschoss || "", nutzung: r.nutzung, theta_int: ti, flaeche: A, hoehe: h, volumen: V,
      n_min: nMin, e: eI, fassaden, posten, phi_T: phiT, A_env: Aenv };
  });

  // --- Lüftung ---
  // "raum": V_inf,i = 2·V_i·n50·e_i·ε_i je Raum (Standardverfahren der Norm)
  // "huelle": Undichtheit des ganzen Gebäudes nach Hüllfläche auf die Räume verteilt (älterer Ansatz)
  const Vges = erg.reduce((s, r) => s + r.volumen, 0);
  const AenvGes = erg.reduce((s, r) => s + r.A_env, 0);
  const qInfHuelle = n50 * Vges * eZ;
  const fhu = zahl(g.aufheiz_w_m2) ?? P.aufheiz_w_m2;
  for (const r of erg) {
    r.q_inf = lueftung === "huelle"
      ? (AenvGes > 0 ? (qInfHuelle * r.A_env) / AenvGes : 0)
      : 2 * r.volumen * n50 * r.e * eps;
    r.q_min = r.n_min * r.volumen;
    r.q_v = Math.max(r.q_inf, r.q_min);
    r.phi_V = P.luft.rho_cp * r.q_v * (r.theta_int - te);
    r.phi_HL = r.phi_T + r.phi_V;
    // Aufheizleistung getrennt: nicht Teil der Norm-Heizlast, nur in der Auslegungsheizlast
    r.phi_RH = fhu * r.flaeche;
    r.phi_auslegung = r.phi_HL + r.phi_RH;
    r.phi_hu = r.phi_RH;
    r.w_m2 = r.flaeche ? r.phi_HL / r.flaeche : 0;
    if (r.flaeche && !hinweise.some((h) => h.rid === r.id && h.stufe === "fehler") && (r.w_m2 < P.plausibel.w_m2_min || r.w_m2 > P.plausibel.w_m2_max))
      hinweis("warnung", `Ungewöhnliche spezifische Heizlast ${Math.round(r.w_m2)} W/m², bitte prüfen.`, r);
  }
  if (erdVerf === "b_faktor_ersatz" && erg.some((r) => r.posten.some((p) => p.gegen === "erdreich")))
    hinweis("warnung", "θ_m,e fehlt: Bauteile am Erdreich ersatzweise mit Temperaturfaktor b gerechnet.");

  // --- Gebäudeheizlast: ohne Wärmeströme innerhalb des Gebäudes und zwischen Gebäudeeinheiten ---
  const thetaM = Vges ? erg.reduce((s, r) => s + r.volumen * r.theta_int, 0) / Vges : 20;
  const phiTGeb = erg.reduce((s, r) => s + r.posten.filter((p) => p.gegen !== "beheizt" && p.gegen !== "nachbar_wohnung").reduce((a, p) => a + p.phi, 0), 0);
  let qVGeb, phiVGeb;
  if (lueftung === "huelle") {
    qVGeb = Math.max(qInfHuelle, P.luft.n_min_gebaeude * Vges);
    phiVGeb = P.luft.rho_cp * qVGeb * (thetaM - te);
  } else {
    const fi = zahl(P.luft.geb_faktor_inf) ?? 0.5, fm = zahl(P.luft.geb_faktor_min) ?? 0.5;
    const pInf = erg.reduce((s, r) => s + P.luft.rho_cp * r.q_inf * (r.theta_int - te), 0);
    const pMin = erg.reduce((s, r) => s + P.luft.rho_cp * r.q_min * (r.theta_int - te), 0);
    phiVGeb = Math.max(fi * pInf, fm * pMin);
    qVGeb = Math.max(fi * erg.reduce((s, r) => s + r.q_inf, 0), fm * erg.reduce((s, r) => s + r.q_min, 0));
  }
  const phiRHGeb = erg.reduce((s, r) => s + r.phi_RH, 0);
  const flaecheGes = erg.reduce((s, r) => s + r.flaeche, 0);
  const qInfGes = erg.reduce((s, r) => s + r.q_inf, 0);

  return {
    raeume: erg,
    gebaeude: {
      theta_e: te, theta_m_e: thetaME, delta_u_wb: dUwb, n50, e_z: eZ, epsilon: eps, b_strich: Bstrich,
      lueftung_verfahren: lueftung, erdreich_verfahren: erdVerf, nachbar_modus: nachbarModus,
      wandmasse: aussen ? "aussen" : "innen", dicken: aussen ? dicke : null,
      volumen: Vges, flaeche: flaecheGes, A_env: AenvGes, q_inf: qInfGes, q_v: qVGeb, theta_mittel: thetaM,
      phi_T: phiTGeb, phi_V: phiVGeb, phi_HL: phiTGeb + phiVGeb, phi_RH: phiRHGeb, phi_hu: phiRHGeb,
      phi_auslegung: phiTGeb + phiVGeb + phiRHGeb,
      summe_raeume: erg.reduce((s, r) => s + r.phi_HL, 0),
      w_m2: flaecheGes ? (phiTGeb + phiVGeb) / flaecheGes : 0,
    },
    parameter: P,
    hinweise,
  };
}

function postenRechnen(t, c) {
  const { r, ti, te, dUwb, P, hinweis } = c;
  const u = zahl(t.u);
  const name = t.bezeichnung || BAUTEIL_TYPEN[t.typ] || t.typ;
  if (u == null) { hinweis("fehler", `${name}: U-Wert fehlt.`, r, { fehlt: "u", katalog: t.katalog || "" }); return null; }
  const gegen = t.gegen || "aussen";
  let thetaA, uK = u, faktor = 1, info = "", gerechnet = false, kf = null;

  if (gegen === "aussen") { thetaA = te; uK = u + dUwb; }
  else if (gegen === "unbeheizt") {
    const bu = zahl(t.b_u) ?? P.b_u[t.b_u_art] ?? null;
    if (zahl(t.theta_a) != null) thetaA = Number(t.theta_a);
    else if (bu != null) { thetaA = ti - bu * (ti - te); info = `b_u = ${String(bu).replace(".", ",")}`; gerechnet = true; kf = bu; }
    else { hinweis("fehler", `${name}: Temperatur oder b_u des unbeheizten Raums fehlt.`, r); return null; }
    uK = u + dUwb;
  } else if (gegen === "erdreich" && c.erdVerf !== "jahresmittel") {
    // vereinfachter Weg: Temperaturfaktor b wie bei unbeheizten Räumen
    const bE = zahl(t.b_u) ?? (t.typ === "KW" ? P.erdreich.b_wand : P.erdreich.b_boden);
    if (bE == null) { hinweis("fehler", `${name}: Temperaturfaktor b für Erdreich fehlt.`, r); return null; }
    thetaA = ti - bE * (ti - te);
    info = `b = ${String(bE).replace(".", ",")}`; gerechnet = true; kf = bE;
    uK = u + dUwb;
  } else if (gegen === "erdreich") {
    let uAeq = zahl(t.u_aequiv);
    if (uAeq == null) {
      const k = t.typ === "KW" ? P.erdreich.empirisch_wand : P.erdreich.empirisch_boden;
      const z = zahl(t.tiefe_z) ?? 0;
      if (c.Bstrich == null && t.typ !== "KW") {
        hinweis("warnung", `${name}: Bodenplatte (Fläche, Umfang) fehlt, U-Wert ohne Erdreich-Anteil verwendet.`, r);
        uAeq = u;
      } else if (k && k.c1) {
        uAeq = uAequivEmpirisch(k, { u, B: c.Bstrich, z });
      } else if (t.typ === "KW") {
        uAeq = uAequivKellerwand({ u, z, uBoden: zahl(c.bp.u_boden), w: zahl(c.bp.wanddicke) ?? 0.3, lambda: c.lam });
      } else {
        uAeq = uAequivBoden({ u, B: c.Bstrich, z, w: zahl(c.bp.wanddicke) ?? 0.3, lambda: c.lam });
      }
      const minU = zahl(P.erdreich.u_aequiv_min);
      if (minU != null && uAeq < minU) uAeq = minU;
      info = `U_äq = ${r2(uAeq)}` + (c.Bstrich != null ? ` (B' = ${r2(c.Bstrich)} m)` : "");
    }
    thetaA = c.thetaME;
    uK = uAeq + dUwb;
    faktor = c.fG1 * c.gW; kf = faktor;
  } else if (gegen === "beheizt") {
    const nb = t.raum && c.nachId[t.raum];
    if (nb && nb.beheizt === false && zahl(t.theta_a) == null) {
      hinweis("fehler", `${name}: „${nb.name}“ ist als unbeheizt markiert. Bei „grenzt an“ bitte „unbeheizt“ wählen.`, r);
      return null;
    }
    thetaA = zahl(t.theta_a) ?? (nb ? c.thetaInt(nb) : null);
    if (thetaA == null) { hinweis("fehler", `${name}: angrenzender Raum oder Temperatur fehlt.`, r); return null; }
    if (thetaA === ti) return null; // gleiche Temperatur: kein Wärmestrom
  } else if (gegen === "nachbar_wohnung" || gegen === "nachbar_gebaeude") {
    const wohnung = gegen === "nachbar_wohnung";
    if (zahl(t.theta_a) != null) thetaA = Number(t.theta_a);
    else if (c.nachbarModus === "gleich") return null; // beheizter Nachbar mit gleicher Temperatur: ΔT = 0
    else if (c.nachbarModus === "jahresmittel" && c.thetaME != null) { thetaA = wohnung ? (ti + c.thetaME) / 2 : c.thetaME; gerechnet = true; }
    else thetaA = P.nachbar[wohnung ? "wohnung" : "gebaeude"];
    if (thetaA === ti) return null;
  } else { hinweis("fehler", `${name}: unbekannte Angabe „${gegen}“.`, r); return null; }

  // Norm: Temperaturen ganzzahlig angeben (gerechnete Nachbartemperaturen runden)
  if (P.runden_temperatur !== false && gerechnet) thetaA = Math.round(thetaA);
  if (thetaA === ti && gegen !== "aussen") return null;
  const H = t.A * uK * faktor;
  return {
    typ: t.typ, kuerzel: t.katalog || t.typ, bezeichnung: name, gegen, orientierung: t.orientierung || "", A: t.A, u, u_korr: uK,
    faktor, theta_a: thetaA, dT: ti - thetaA, H, phi: H * (ti - thetaA), info,
    geo: t.geo || null, kf, du_wb: uK - (gegen === "erdreich" && c.erdVerf === "jahresmittel" ? uK - dUwb : u), oeffnung: !!t.istOeffnung,
  };
}

// ---------------------------------------------------------------------
//  Plausibilitätsprüfung der Erfassung (vor dem Rechnen, für Mos Prüfansicht)
// ---------------------------------------------------------------------
export function pruefeErfassung(projekt, eigeneParameter) {
  const P = parameterMischen(eigeneParameter);
  const out = [];
  const add = (stufe, text, raum) => out.push({ stufe, text, raum: (raum && raum.name) || "", rid: (raum && raum.id) || "" });
  const m = (x) => String(r2(x)).replace(".", ",");
  for (const r of projekt.raeume || []) {
    const A = zahl(r.flaeche);
    const l = zahl(r.laenge), b = zahl(r.breite), ag = zahl(r.flaeche_plan);
    if (l && b && ag) {
      const abw = Math.abs(l * b - ag) / ag;
      if (abw > P.plausibel.flaeche_abweichung)
        add("warnung", `Fläche laut Plan ${m(ag)} m², Länge × Breite ergibt ${m(l * b)} m² (${Math.round(abw * 100)} % Abweichung). Raum nicht rechteckig oder Maß falsch gelesen?`, r);
    }
    if (!A) add("fehler", "Raumfläche fehlt.", r);
    const aussen = (r.bauteile || []).filter((x) => x.gegen === "aussen" && ["AW", "DA"].includes(x.typ));
    const fenster = (r.bauteile || []).flatMap((x) => x.oeffnungen || []).filter((o) => o.typ === "FE");
    if (fenster.length && !aussen.length) add("warnung", "Fenster vorhanden, aber keine Außenwand erfasst.", r);
    for (const w of aussen) {
      const brutto = (zahl(w.flaeche) ?? (zahl(w.laenge) ?? 0) * (zahl(w.hoehe) ?? zahl(r.hoehe) ?? 2.5));
      const fe = (w.oeffnungen || []).reduce((s, o) => s + (zahl(o.breite) ?? 0) * (zahl(o.hoehe) ?? 0) * (zahl(o.anzahl) ?? 1), 0);
      if (brutto && fe / brutto > P.plausibel.fensteranteil_max) add("warnung", `${w.bezeichnung || "Außenwand"}: Fensteranteil ${Math.round((fe / brutto) * 100)} %, bitte Maße prüfen.`, r);
    }
    for (const w of (r.bauteile || []).filter((x) => x.typ === "AW" || x.typ === "KW")) {
      const wl = zahl(w.laenge), name = w.bezeichnung || BAUTEIL_TYPEN[w.typ];
      if (wl && l && b && wl > Math.max(l, b) * 1.15 + 0.5)
        add("warnung", `${name}: ${m(wl)} m lang, der Raum misst aber nur ${m(l)} × ${m(b)} m.`, r);
      const breiten = (w.oeffnungen || []).reduce((s, o) => s + (zahl(o.breite) ?? 0) * (zahl(o.anzahl) ?? 1), 0);
      if (wl && breiten > wl + 0.01) add("warnung", `${name}: Fenster und Türen sind zusammen ${m(breiten)} m breit, die Wand nur ${m(wl)} m.`, r);
      const rh = zahl(w.hoehe) ?? zahl(r.hoehe);
      for (const o of w.oeffnungen || []) if (rh && zahl(o.hoehe) > rh)
        add("warnung", `${o.bezeichnung || "Öffnung"}: ${m(o.hoehe)} m hoch, der Raum nur ${m(rh)} m. Maß falsch gelesen?`, r);
    }
    // Hat Mo den Raum als geprüft markiert, sind die KI-Unsicherheiten erledigt
    if (r.geprueft) continue;
    for (const x of r.bauteile || []) {
      if (x.unsicher) add("info", `${x.bezeichnung || BAUTEIL_TYPEN[x.typ]}: von der KI unsicher erkannt${x.unsicher === true ? "" : " (" + x.unsicher + ")"}.`, r);
      for (const o of x.oeffnungen || []) if (o.unsicher) add("info", `${o.bezeichnung || "Öffnung"}: Maß unsicher${o.unsicher === true ? "" : " (" + o.unsicher + ")"}.`, r);
    }
    if (r.unsicher) add("info", `Raum unsicher erkannt${r.unsicher === true ? "" : ": " + r.unsicher}.`, r);
  }
  // Je Geschoss: gegenüberliegende Außenwände müssen zusammen etwa gleich lang sein.
  // Ist eine Seite deutlich kürzer, fehlt meist eine Außenwand oder eine Länge ist falsch gelesen.
  const geschosse = new Map();
  for (const r of projekt.raeume || []) {
    const g = geschosse.get(r.geschoss || "") || { N: 0, S: 0, O: 0, W: 0, flaeche: 0, offen: false };
    geschosse.set(r.geschoss || "", g);
    g.flaeche += zahl(r.flaeche) ?? 0;
    for (const w of r.bauteile || []) {
      if (!["AW", "KW"].includes(w.typ)) continue;
      if (zahl(w.laenge) == null || !(w.orientierung in g) || w.orientierung.length !== 1) g.offen = true; // Länge fehlt oder schräge/unbekannte Richtung
      else g[w.orientierung] += zahl(w.laenge) * (zahl(w.anzahl) ?? 1);
    }
  }
  const HIMMEL = { N: "Norden", S: "Süden", O: "Osten", W: "Westen" };
  for (const [name, g] of geschosse) {
    if (g.offen) continue;
    for (const [a, b] of [["N", "S"], ["O", "W"]]) {
      if (!g[a] || !g[b]) continue; // angebaute Seite (Nachbarhaus): kein Vergleich möglich
      const kurz = g[a] < g[b] ? a : b, lang = kurz === a ? b : a;
      if (g[lang] - g[kurz] > 0.6 + 0.1 * g[lang])
        add("warnung", `${name || "Geschoss"}: Außenwände nach ${HIMMEL[lang]} zusammen ${m(g[lang])} m, nach ${HIMMEL[kurz]} nur ${m(g[kurz])} m. Fehlt dort eine Außenwand?`);
    }
  }
  return out;
}
