// =====================================================================
//  Heizlast – Standardwerte (Startwerte) für die Rechnung
//
//  WICHTIG: Hier steht KEIN Normtext und keine abgeschriebene Normtabelle.
//  Die Werte stammen aus frei zugänglichen Quellen (Quelle steht jeweils dabei),
//  aus Mos eigenen früheren Berechnungen oder sind Annahmen. Die normgenauen
//  Werte (DIN EN 12831 mit Beiblatt 1) liest Mo einmal aus seiner privaten
//  Normwerte-Datei in die App ein (Rechenwerte → Datei laden). Seine Werte
//  speichert die App in der Datenbank (Einstellung "heizlast_parameter"),
//  nicht im öffentlichen Repository. Diese Datei liefert nur die Startwerte.
// =====================================================================

export const PARAMETER_STANDARD = {
  // Norm-Innentemperaturen je Nutzung in °C
  // Quelle: Fachvortrag REHAU/ITG zur DIN/TS 12831-1:2020 (öffentlich)
  innentemperatur: {
    wohnen: 20, schlafen: 20, kind: 20, kueche: 20, essen: 20, arbeiten: 20, flur: 20,
    bad: 24, dusche: 24, wc: 20, hauswirtschaft: 20,
    treppenhaus: 15, nebenraum: 15, // beheizte Nebenräume außerhalb der Wohnung
    sonstiges: 20,
  },

  // Wärmebrückenzuschlag ΔU_WB in W/(m²K), gilt für Bauteile nach außen, zum Erdreich und zu unbeheizt
  // Quelle: Fachvortrag REHAU/ITG zur DIN/TS 12831-1:2020
  waermebruecke: {
    ohne: 0,               // Mos Standard: kein pauschaler Zuschlag (wie in seinen bisherigen Berechnungen)
    standard: 0.10,        // alle übrigen Fälle (typisch Bestand)
    kategorie_a: 0.05,     // Details nach DIN 4108 Beiblatt 2, Kategorie A
    kategorie_b: 0.03,     // Kategorie B
    innendaemmung: 0.15,   // überwiegend Innendämmung, durchstoßen von Massivdecken
  },

  waermebruecke_vorgabe: "ohne", // Mos Entscheidung 11.12.: Standard wie seine alten Berechnungen

  // Lüftung
  luft: {
    rho_cp: 0.34,          // Wh/(m³K), Wärmekapazität der Luft je m³
    n_min_raum: 0.5,       // 1/h, Mindestluftwechsel je Raum (REHAU/ITG zu DIN/TS)
    n_min_gebaeude: 0.25,  // 1/h, Mindestluftwechsel für das Gebäude (REHAU/ITG zu DIN/TS) – pruefen
    verfahren: "raum",     // "raum": Undichtheit je Raum 2·V·n50·e·ε ; "huelle": Gebäudewert nach Hüllfläche verteilt
    e: 0.03,               // Abschirmungskoeffizient je Raum (Mos frühere Berechnungen: Reihenhaus, mäßig abgeschirmt)
    e_fassaden: null,      // optional je Abschirmklasse [keine, eine, mehrere exponierte Fassaden], aus der Normwerte-Datei
    epsilon: 1.0,          // Höhenkorrektur ε (niedrige Wohngebäude)
    n_min_nutzung: {},     // optional Mindestluftwechsel je Nutzung, aus der Normwerte-Datei
    n_min_kueche_klein: null, kueche_klein_bis_m3: null,
    geb_faktor_inf: 0.5, geb_faktor_min: 0.5, // Gebäudeheizlast: Anteil der Raum-Lüftungsverluste (Gleichzeitigkeit)
    e_z: 0.07,             // nur Verfahren "huelle": Windanteil, Annahme
    // n50 nach Gebäudeart, wenn kein Blower-Door-Test vorliegt (DIN 1946-6:2019 Auslegungswerte, Lesebeispiel VDE)
    n50: { neubau_anlage: 1.0, neubau: 1.5, bestand_modernisiert: 2.0, bestand: 4.5 },
  },

  // Erdreich (Rechenweg mit Jahresmittel der Außentemperatur)
  erdreich: {
    verfahren: "b_faktor",     // Mos Standard. "jahresmittel" (θ_m,e, f_g1, G_w, U_äq) oder "b_faktor" (vereinfacht wie unbeheizt)
    b_boden: 0.3, b_wand: 0.45, // nur "b_faktor": Werte aus Mos früheren Berechnungen
    empirisch_boden: null, empirisch_wand: null, u_aequiv_min: null, // Koeffizienten aus der Normwerte-Datei
    f_g1: 1.45,            // Faktor für die Jahresschwankung der Außentemperatur – pruefen
    g_w_normal: 1.0,       // Grundwasser tiefer als 1 m
    g_w_grundwasser: 1.15, // Grundwasser höher als 1 m unter Bodenplatte – pruefen
    lambda_boden: 2.0,     // W/(mK), Erdreich Ton/Schluff (EN ISO 13370 Standardwert)
  },

  // Temperaturfaktor b_u für unbeheizte Nachbarräume: θ_u = θ_int − b_u · (θ_int − θ_e)
  // Annahmen nach üblichen Tabellenwerten – pruefen
  b_u: {
    keller_ohne_fenster: 0.5, keller_mit_fenster: 0.8,
    dach_belueftet: 1.0, dach_ungedaemmt: 0.9, dach_gedaemmt: 0.7,
    raum_1_aussenwand: 0.4, raum_2_aussenwaende: 0.5, raum_2_aussenwaende_tuer: 0.6, raum_3_aussenwaende: 0.8,
    treppenhaus_unbeheizt: 0.5, garage: 0.8,
  },

  // Angenommene Temperaturen fremder Nachbarbereiche in °C – pruefen
  // modus: "fest" (Werte unten), "jahresmittel" (Wohnung (θ_int+θ_m,e)/2, Gebäude θ_m,e), "gleich" (ΔT = 0)
  nachbar: { modus: "gleich", wohnung: 15, gebaeude: 15 }, // Mos Standard: beheizte Nachbarn ΔT = 0

  // Aufheizleistung in W/m² (0 = keine). Nur wenn mit dem Kunden vereinbart.
  // Wird getrennt ausgewiesen (Auslegungsheizlast = Norm-Heizlast + Aufheizleistung).
  aufheiz_w_m2: 0,

  // Gerechnete Nachbartemperaturen (b-Faktor, Jahresmittel) auf ganze °C runden, wie in der Norm üblich
  runden_temperatur: true,

  // Plausibilitätsgrenzen für die Prüfung (eigene Erfahrungswerte, keine Norm)
  plausibel: {
    flaeche_abweichung: 0.05,   // gedruckte Fläche vs. Länge × Breite
    w_m2_min: 15, w_m2_max: 250,
    fensteranteil_max: 0.7,     // Fensterfläche / Wandfläche brutto
  },
};

// Welche Werte noch gegen die Norm geprüft werden müssen (Pfade in PARAMETER_STANDARD)
export const ZU_PRUEFEN = [
  "luft.e", "luft.n50", "erdreich.f_g1", "erdreich.g_w_grundwasser", "erdreich.b_boden", "erdreich.b_wand", "b_u", "nachbar",
];

// ---------------------------------------------------------------------
//  Pauschale U-Werte nach Baualter
//  Quelle: Bekanntmachung der Regeln zur Datenaufnahme und Datenverwendung im
//  Wohngebäudebestand, BAnz AT 04.12.2020 B1, Tabellen 2 und 3 (amtliches Werk,
//  frei verwendbar). Nur für Bauteile ohne nachträgliche Dämmung.
// ---------------------------------------------------------------------
export const BAUALTER = ["bis 1918", "1919–1948", "1949–1957", "1958–1968", "1969–1978", "1979–1983", "1984–1994", "1995–2001", "ab 2002"];

export function baualterKlasse(jahr) {
  const j = Number(jahr);
  if (!j) return null;
  const grenzen = [1918, 1948, 1957, 1968, 1978, 1983, 1994, 2001];
  const i = grenzen.findIndex((g) => j <= g);
  return i === -1 ? 8 : i;
}

// null = keine Angabe in der Quelle
export const U_PAUSCHAL = {
  dach_massiv:            { name: "Dach, massiv", art: "DA", u: [2.1, 2.1, 2.1, 1.3, 1.3, 0.60, 0.40, 0.30, 0.20] },
  dach_holz:              { name: "Dach, Holzkonstruktion", art: "DA", u: [2.6, 1.4, 1.4, 1.4, 0.80, 0.70, 0.50, 0.30, 0.20] },
  ogd_massiv:             { name: "Oberste Geschossdecke, massiv", art: "DE", u: [2.1, 2.1, 2.1, 2.1, 0.60, 0.60, 0.30, 0.30, 0.20] },
  ogd_holzbalken:         { name: "Oberste Geschossdecke, Holzbalken", art: "DE", u: [1.0, 1.0, 0.80, 0.70, 0.60, 0.40, 0.30, 0.30, 0.20] },
  aw_zweischalig:         { name: "Außenwand zweischalig ohne Dämmung", art: "AW", u: [1.3, 1.3, 1.3, 1.4, 1.0, 0.80, 0.60, 0.50, 0.40] },
  aw_zweischalig_daemm:   { name: "Außenwand zweischalig mit Dämmschicht", art: "AW", u: [null, null, 1.0, 0.90, 0.90, 0.70, 0.50, 0.50, 0.40] },
  aw_vollziegel_20:       { name: "Außenwand Vollziegel/KS/Naturstein bis 20 cm", art: "AW", u: [2.8, 2.8, 2.8, null, null, null, null, null, null] },
  aw_vollziegel_30:       { name: "Außenwand Vollziegel/KS/Naturstein 20–30 cm", art: "AW", u: [1.8, 1.8, 1.8, null, null, null, null, null, null] },
  aw_vollziegel_dick:     { name: "Außenwand Vollziegel/KS/Naturstein über 30 cm", art: "AW", u: [1.5, 1.5, 1.5, null, null, null, null, null, null] },
  aw_hochlochziegel:      { name: "Außenwand Hochlochziegel/Bims (porös)", art: "AW", u: [1.4, 1.4, 1.4, 1.4, 1.0, 0.80, 0.60, 0.50, 0.40] },
  aw_massiv_duenn:        { name: "Außenwand sonstige massiv bis 20 cm", art: "AW", u: [3.0, 3.0, 3.0, 1.4, 1.0, 0.80, 0.70, 0.70, 0.40] },
  aw_massiv_dick:         { name: "Außenwand sonstige über 20 cm", art: "AW", u: [2.2, 2.2, 2.2, 1.4, 1.0, 0.80, 0.60, 0.50, 0.40] },
  aw_holz_gedaemmt:       { name: "Außenwand Holz (Blockhaus/Holzrahmen gedämmt)", art: "AW", u: [0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.40, 0.40, 0.30] },
  aw_fachwerk_lehm:       { name: "Fachwerk mit Lehmausfachung", art: "AW", u: [1.5, 1.5, 1.5, null, null, null, null, null, null] },
  aw_fachwerk_ziegel:     { name: "Fachwerk mit Ziegel-/Natursteinausfachung", art: "AW", u: [2.0, 2.0, 2.0, null, null, null, null, null, null] },
  aw_holz_sonstige:       { name: "Außenwand Holz sonstige", art: "AW", u: [2.0, 2.0, 1.5, 1.4, 0.60, 0.50, 0.40, 0.40, 0.30] },
  kd_stahlbeton:          { name: "Kellerdecke Stahlbeton", art: "DE", u: [1.6, 1.6, 2.3, 1.0, 1.0, 0.80, 0.60, 0.60, 0.50] },
  kd_holzbalken:          { name: "Kellerdecke Holzbalken", art: "DE", u: [1.0, 1.0, 1.0, 0.80, 0.60, 0.60, 0.40, 0.40, 0.40] },
  kd_ziegel:              { name: "Kellerdecke Ziegel/Hohlstein", art: "DE", u: [1.2, 1.2, 1.5, 1.0, 1.0, 0.80, 0.60, 0.60, 0.50] },
  boden_erdreich_beton:   { name: "Boden gegen Erdreich, Stahlbeton", art: "FB", u: [1.6, 1.6, 2.3, 1.2, 1.2, 0.80, 0.60, 0.60, 0.50] },
  boden_erdreich_ziegel:  { name: "Boden gegen Erdreich, Ziegel/Holz", art: "FB", u: [1.2, 1.2, 1.5, 1.0, 1.0, 0.80, 0.60, 0.60, null] },
  boden_hohlraum_holz:    { name: "Boden gegen Erdreich/Hohlraum, Holz", art: "FB", u: [1.8, 1.8, 1.0, 0.80, 0.60, 0.60, 0.40, 0.40, null] },
  rolladen_ungedaemmt:    { name: "Rollladenkasten ungedämmt", art: "RK", u: [3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, null, null] },
  rolladen_gedaemmt:      { name: "Rollladenkasten gedämmt", art: "RK", u: [2.2, 2.2, 2.2, 1.8, 1.8, 1.8, 1.5, 1.4, 0.85] },
  // Fenster: Spalten bis 1978 gelten für alle älteren Klassen
  fe_holz_einfach:        { name: "Holzfenster einfach verglast", art: "FE", u: [5.0, 5.0, 5.0, 5.0, 5.0, null, null, null, null] },
  fe_holz_zweifach:       { name: "Holzfenster zweifach/Isolierglas/Kasten", art: "FE", u: [2.7, 2.7, 2.7, 2.7, 2.7, 2.7, 2.7, 1.6, 1.5] },
  fe_kunststoff:          { name: "Kunststofffenster Isolierglas", art: "FE", u: [3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 1.9, 1.5] },
  fe_metall:              { name: "Alu-/Stahlfenster Isolierglas", art: "FE", u: [4.3, 4.3, 4.3, 4.3, 4.3, 4.3, 3.2, 1.9, 1.5] },
  tuer_holz:              { name: "Tür Holz/Kunststoff", art: "TU", u: [2.9, 2.9, 2.9, 2.9, 2.9, 2.9, 2.9, 2.9, 2.9] },
  tuer_metall:            { name: "Tür Metall", art: "TU", u: [4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0] },
};

// U-Wert nach nachträglicher Dämmung: U = 1 / (1/U0 + Σ d/λ)
// λ unbekannt: 0,04 (Mineralfaser, Schaum) bzw. 0,05 (nachwachsend, Einblas) – Quelle wie oben
export function uNachDaemmung(u0, schichten = []) {
  let r = 1 / u0;
  for (const s of schichten) r += (Number(s.d) || 0) / (Number(s.lambda) || 0.04);
  return 1 / r;
}

export function uPauschal(schluessel, baujahr) {
  const e = U_PAUSCHAL[schluessel];
  const k = baualterKlasse(baujahr);
  if (!e || k == null) return null;
  return e.u[k];
}

// Benutzerwerte (aus der Datenbank) über die Standardwerte legen
export function parameterMischen(eigene) {
  const tief = (a, b) => {
    if (!b || typeof b !== "object" || Array.isArray(b)) return b === undefined ? a : b;
    const o = { ...a };
    for (const k of Object.keys(b)) o[k] = a && typeof a[k] === "object" && !Array.isArray(a[k]) ? tief(a[k], b[k]) : b[k];
    return o;
  };
  return tief(PARAMETER_STANDARD, eigene || {});
}
