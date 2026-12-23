// =====================================================================
//  TGA-CAD – Strömung in Rohren (reine Physik, keine Normtabellen)
//
//  Wasserstoffwerte: Dichte nach Kell (gekürzt), Zähigkeit nach Vogel.
//  Rohrreibung: laminar 64/Re, sonst Colebrook-White.
//  Teilgefüllte Entwässerungsleitung: Prandtl-Colebrook mit hydraulischem
//  Durchmesser. Alles SI: m, m/s, m³/s, Pa. Ausnahmen stehen im Namen.
// =====================================================================

export const G = 9.81;

export function dichte(t) { // kg/m³, 0…100 °C
  return 1000 * (1 - ((t + 288.9414) / (508929.2 * (t + 68.12963))) * (t - 3.9863) ** 2);
}
export function zaehigkeit(t) { // kinematisch, m²/s
  return 2.414e-5 * 10 ** (247.8 / (t + 273.15 - 140)) / dichte(t);
}

// Rohrreibungszahl λ; k und d in m
export function lambda(re, k, d) {
  if (!(re > 0)) return 0;
  if (re < 2320) return 64 / re;
  let x = 7; // 1/√λ
  for (let i = 0; i < 40; i++) {
    const neu = -2 * Math.log10(2.51 * x / re + k / (3.71 * d));
    if (Math.abs(neu - x) < 1e-10) { x = neu; break; }
    x = neu;
  }
  return 1 / (x * x);
}

// Volles Rohr: Durchfluss in l/s, Innendurchmesser und Rauheit in mm → v in m/s, R in Pa/m
export function rohr(ls, diMm, kMm, temp) {
  const d = diMm / 1000, q = ls / 1000;
  const v = q / (Math.PI * d * d / 4);
  const re = v * d / zaehigkeit(temp);
  const rho = dichte(temp);
  const l = lambda(re, kMm / 1000, d);
  return { v, re, lambda: l, r: l / d * rho / 2 * v * v };
}

// Teilgefülltes Rohr: Gefälle in cm/m, Füllungsgrad h/di (0…1) → v in m/s, q in l/s
export function teilgefuellt(diMm, gefaelleCmM, fuellung, kbMm = 1.0, nue = 1.31e-6) {
  const d = diMm / 1000, j = gefaelleCmM / 100;
  const phi = 2 * Math.acos(1 - 2 * Math.min(1, Math.max(0, fuellung)));
  const a = d * d / 8 * (phi - Math.sin(phi)), u = d * phi / 2;
  if (!(j > 0) || !(a > 0)) return { v: 0, q: 0 };
  const dh = 4 * a / u, w = Math.sqrt(2 * G * dh * j);
  const v = -2 * Math.log10(2.51 * nue / (dh * w) + (kbMm / 1000) / (3.71 * dh)) * w;
  return { v, q: v * a * 1000 };
}

// Regenfallleitung, Ringströmung (Wyly-Eaton): größter Abfluss in l/s bei Füllungsgrad f
export const regenFall = (diMm, f = 0.33, kbMm = 0.25) => 2.5e-4 * kbMm ** -0.167 * diMm ** 2.667 * f ** 1.667;
