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

// ---------------------------------------------------------------------
//  Hauptfunktion
// ---------------------------------------------------------------------
export function berechne(projekt, eigeneParameter) {
  const P = parameterMischen(eigeneParameter);
  const g = projekt.gebaeude || {};
  const hinweise = [];
  const hinweis = (stufe, text, raum) => hinweise.push({ stufe, text, raum: raum || "" });

  const thetaE = zahl(g.theta_e);
  if (thetaE == null) hinweis("fehler", "Norm-Außentemperatur θ_e fehlt (Gebäudedaten).");
  const te = thetaE ?? -12;
  const thetaME = zahl(g.theta_m_e);

  const dUwb = zahl(g.delta_u_wb) ?? P.waermebruecke[g.waermebruecke || "standard"] ?? P.waermebruecke.standard;
  const n50 = zahl(g.n50) ?? P.luft.n50[g.n50_art || "bestand"];
  const eZ = zahl(g.e_z) ?? P.luft.e_z;
  const gW = g.grundwasser_hoch ? P.erdreich.g_w_grundwasser : P.erdreich.g_w_normal;
  const fG1 = P.erdreich.f_g1;
  const lam = P.erdreich.lambda_boden;
  const bp = g.bodenplatte || {};
  const Bstrich = zahl(g.b_strich) ?? (zahl(bp.flaeche) && zahl(bp.umfang) ? bp.flaeche / (0.5 * bp.umfang) : null);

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
    if (!A) hinweis("fehler", "Raumfläche fehlt.", r.name);
    const posten = [];

    for (const b0 of r.bauteile || []) {
      const b = { ...b0, u: uVon(b0), bezeichnung: b0.bezeichnung || katalog[b0.katalog]?.bezeichnung };
      const anz = zahl(b.anzahl) ?? 1;
      const brutto = (zahl(b.flaeche) ?? (b.flaeche_wie_raum ? A : (zahl(b.laenge) ?? 0) * (zahl(b.hoehe) ?? h))) * anz;
      const oeff = (b.oeffnungen || []).map((o) => ({ ...o, u: uVon(o), A: (zahl(o.breite) ?? 0) * (zahl(o.hoehe) ?? 0) * (zahl(o.anzahl) ?? 1) }));
      if (!brutto) { hinweis("fehler", `${b.bezeichnung || b.typ}: Länge oder Fläche fehlt.`, r.name); continue; }
      const netto = brutto - oeff.reduce((s, o) => s + o.A, 0);
      if (netto < -0.01) hinweis("fehler", `${b.bezeichnung || b.typ}: Öffnungen größer als die Wand.`, r.name);

      const teile = [{ ...b, A: Math.max(0, netto), istOeffnung: false }, ...oeff.map((o) => ({
        ...b, ...o, u: o.u, u_aequiv: undefined, A: o.A, istOeffnung: true, gegen: b.gegen, oeffnungen: undefined,
      }))];
      for (const t of teile) {
        if (t.A <= 0 && !t.istOeffnung) continue;
        const p = postenRechnen(t, { r, ti, te, thetaME, dUwb, fG1, gW, lam, Bstrich, P, nachId, thetaInt, hinweis, bp });
        if (p) posten.push(p);
      }
    }

    const phiT = posten.reduce((s, p) => s + p.phi, 0);
    const Aenv = posten.filter((p) => p.gegen === "aussen").reduce((s, p) => s + p.A, 0);
    return { id: r.id, name: r.name, geschoss: r.geschoss || "", nutzung: r.nutzung, theta_int: ti, flaeche: A, hoehe: h, volumen: V,
      n_min: zahl(r.n_min) ?? P.luft.n_min_raum, posten, phi_T: phiT, A_env: Aenv };
  });

  // --- Lüftung ---
  const Vges = erg.reduce((s, r) => s + r.volumen, 0);
  const AenvGes = erg.reduce((s, r) => s + r.A_env, 0);
  const qInfGes = n50 * Vges * eZ;
  for (const r of erg) {
    r.q_inf = AenvGes > 0 ? (qInfGes * r.A_env) / AenvGes : 0;
    r.q_min = r.n_min * r.volumen;
    r.q_v = Math.max(r.q_inf, r.q_min);
    r.phi_V = P.luft.rho_cp * r.q_v * (r.theta_int - te);
    const fhu = zahl(projekt.gebaeude?.aufheiz_w_m2) ?? P.aufheiz_w_m2;
    r.phi_hu = fhu * r.flaeche;
    r.phi_HL = r.phi_T + r.phi_V + r.phi_hu;
    r.w_m2 = r.flaeche ? r.phi_HL / r.flaeche : 0;
    if (r.flaeche && (r.w_m2 < P.plausibel.w_m2_min || r.w_m2 > P.plausibel.w_m2_max))
      hinweis("warnung", `Ungewöhnliche spezifische Heizlast ${Math.round(r.w_m2)} W/m², bitte prüfen.`, r.name);
  }

  // --- Gebäudeheizlast: ohne Wärmeströme zwischen eigenen beheizten Räumen ---
  const thetaM = Vges ? erg.reduce((s, r) => s + r.volumen * r.theta_int, 0) / Vges : 20;
  const phiTGeb = erg.reduce((s, r) => s + r.posten.filter((p) => p.gegen !== "beheizt").reduce((a, p) => a + p.phi, 0), 0);
  const qVGeb = Math.max(qInfGes, P.luft.n_min_gebaeude * Vges);
  const phiVGeb = P.luft.rho_cp * qVGeb * (thetaM - te);
  const phiHuGeb = erg.reduce((s, r) => s + r.phi_hu, 0);
  const flaecheGes = erg.reduce((s, r) => s + r.flaeche, 0);

  return {
    raeume: erg,
    gebaeude: {
      theta_e: te, theta_m_e: thetaME, delta_u_wb: dUwb, n50, e_z: eZ, b_strich: Bstrich,
      volumen: Vges, flaeche: flaecheGes, A_env: AenvGes, q_inf: qInfGes, q_v: qVGeb, theta_mittel: thetaM,
      phi_T: phiTGeb, phi_V: phiVGeb, phi_hu: phiHuGeb, phi_HL: phiTGeb + phiVGeb + phiHuGeb,
      summe_raeume: erg.reduce((s, r) => s + r.phi_HL, 0),
      w_m2: flaecheGes ? (phiTGeb + phiVGeb + phiHuGeb) / flaecheGes : 0,
    },
    parameter: P,
    hinweise,
  };
}

function postenRechnen(t, c) {
  const { r, ti, te, dUwb, P, hinweis } = c;
  const u = zahl(t.u);
  const name = t.bezeichnung || BAUTEIL_TYPEN[t.typ] || t.typ;
  if (u == null) { hinweis("fehler", `${name}: U-Wert fehlt.`, r.name); return null; }
  const gegen = t.gegen || "aussen";
  let thetaA, uK = u, faktor = 1, info = "";

  if (gegen === "aussen") { thetaA = te; uK = u + dUwb; }
  else if (gegen === "unbeheizt") {
    const bu = zahl(t.b_u) ?? P.b_u[t.b_u_art] ?? null;
    if (zahl(t.theta_a) != null) thetaA = Number(t.theta_a);
    else if (bu != null) { thetaA = ti - bu * (ti - te); info = `b_u = ${bu}`; }
    else { hinweis("fehler", `${name}: Temperatur oder b_u des unbeheizten Raums fehlt.`, r.name); return null; }
    uK = u + dUwb;
  } else if (gegen === "erdreich") {
    if (c.thetaME == null) { hinweis("fehler", "Jahresmittel der Außentemperatur θ_m,e fehlt (Gebäudedaten), nötig für Bauteile am Erdreich.", r.name); return null; }
    let uAeq = zahl(t.u_aequiv);
    if (uAeq == null) {
      if (c.Bstrich == null) {
        hinweis("warnung", `${name}: Bodenplatte (Fläche, Umfang) fehlt, U-Wert ohne Erdreich-Anteil verwendet.`, r.name);
        uAeq = u;
      } else if (t.typ === "KW") {
        uAeq = uAequivKellerwand({ u, z: zahl(t.tiefe_z) ?? 0, uBoden: zahl(c.bp.u_boden), w: zahl(c.bp.wanddicke) ?? 0.3, lambda: c.lam });
      } else {
        uAeq = uAequivBoden({ u, B: c.Bstrich, z: zahl(t.tiefe_z) ?? 0, w: zahl(c.bp.wanddicke) ?? 0.3, lambda: c.lam });
      }
      info = `U_äq = ${r2(uAeq)} (B' = ${r2(c.Bstrich ?? 0)} m)`;
    }
    thetaA = c.thetaME;
    uK = uAeq + dUwb;
    faktor = c.fG1 * c.gW;
  } else if (gegen === "beheizt") {
    const nb = t.raum && c.nachId[t.raum];
    thetaA = zahl(t.theta_a) ?? (nb ? c.thetaInt(nb) : null);
    if (thetaA == null) { hinweis("fehler", `${name}: angrenzender Raum oder Temperatur fehlt.`, r.name); return null; }
    if (thetaA === ti) return null; // gleiche Temperatur: kein Wärmestrom
  } else if (gegen === "nachbar_wohnung" || gegen === "nachbar_gebaeude") {
    thetaA = zahl(t.theta_a) ?? P.nachbar[gegen === "nachbar_wohnung" ? "wohnung" : "gebaeude"];
  } else { hinweis("fehler", `${name}: unbekannte Angabe „${gegen}“.`, r.name); return null; }

  const H = t.A * uK * faktor;
  return {
    typ: t.typ, bezeichnung: name, gegen, orientierung: t.orientierung || "", A: t.A, u, u_korr: uK,
    faktor, theta_a: thetaA, dT: ti - thetaA, H, phi: H * (ti - thetaA), info,
  };
}

// ---------------------------------------------------------------------
//  Plausibilitätsprüfung der Erfassung (vor dem Rechnen, für Mos Prüfansicht)
// ---------------------------------------------------------------------
export function pruefeErfassung(projekt, eigeneParameter) {
  const P = parameterMischen(eigeneParameter);
  const out = [];
  const add = (stufe, text, raum) => out.push({ stufe, text, raum: raum || "" });
  for (const r of projekt.raeume || []) {
    const A = zahl(r.flaeche);
    const l = zahl(r.laenge), b = zahl(r.breite), ag = zahl(r.flaeche_plan);
    if (l && b && ag) {
      const abw = Math.abs(l * b - ag) / ag;
      if (abw > P.plausibel.flaeche_abweichung)
        add("warnung", `Fläche laut Plan ${ag} m², Länge × Breite ergibt ${r2(l * b)} m² (${Math.round(abw * 100)} % Abweichung). Raum nicht rechteckig oder Maß falsch gelesen?`, r.name);
    }
    if (!A) add("fehler", "Raumfläche fehlt.", r.name);
    const aussen = (r.bauteile || []).filter((x) => x.gegen === "aussen" && ["AW", "DA"].includes(x.typ));
    const fenster = (r.bauteile || []).flatMap((x) => x.oeffnungen || []).filter((o) => o.typ === "FE");
    if (fenster.length && !aussen.length) add("warnung", "Fenster vorhanden, aber keine Außenwand erfasst.", r.name);
    for (const w of aussen) {
      const brutto = (zahl(w.flaeche) ?? (zahl(w.laenge) ?? 0) * (zahl(w.hoehe) ?? zahl(r.hoehe) ?? 2.5));
      const fe = (w.oeffnungen || []).reduce((s, o) => s + (zahl(o.breite) ?? 0) * (zahl(o.hoehe) ?? 0) * (zahl(o.anzahl) ?? 1), 0);
      if (brutto && fe / brutto > P.plausibel.fensteranteil_max) add("warnung", `${w.bezeichnung || "Außenwand"}: Fensteranteil ${Math.round((fe / brutto) * 100)} %, bitte Maße prüfen.`, r.name);
    }
    for (const x of r.bauteile || []) {
      if (x.unsicher) add("info", `${x.bezeichnung || BAUTEIL_TYPEN[x.typ]}: von der KI unsicher erkannt${x.unsicher === true ? "" : " (" + x.unsicher + ")"}.`, r.name);
      for (const o of x.oeffnungen || []) if (o.unsicher) add("info", `${o.bezeichnung || "Öffnung"}: Maß unsicher${o.unsicher === true ? "" : " (" + o.unsicher + ")"}.`, r.name);
    }
    if (r.unsicher) add("info", `Raum unsicher erkannt${r.unsicher === true ? "" : ": " + r.unsicher}.`, r.name);
  }
  return out;
}
