// Erfundenes Beispiel (kleines Einfamilienhaus, Baujahr 1965) in der Form, die die KI liefert.
// Dient zum Ausprobieren der Prüfansicht ohne Claude-Schlüssel und für die Tests.
const fe = (breite, hoehe, beschriftung, anzahl = 1) => ({ breite, hoehe, anzahl, beschriftung, quelle: "bemassung", unsicher: null });
const wand = (richtung, laenge, fenster = [], tueren = []) => ({ richtung, laenge, laenge_quelle: "bemassung", fenster, tueren });
const nb = (art, raum_name, wandlaenge) => ({ art, raum_name, wandlaenge });
const raum = (x) => ({ nummer: null, beheizt: true, hoehe: null, rechteckig: true, dachschraege: false, unsicher: null, nachbarn: [], aussenwaende: [], ...x });

export const BEISPIEL_ERFASSUNG = {
  massstab: "1:100",
  nordpfeil_vorhanden: true,
  plan_hinweise: "Beispielplan (erfunden): EG und OG eines Einfamilienhauses, Keller unbeheizt, Dachboden unbeheizt.",
  geschosse: [
    {
      name: "EG", lage: "erdgeschoss", raumhoehe: 2.5,
      raeume: [
        raum({ name: "Wohnen/Essen", nutzung: "wohnen", flaeche_plan: 28.5, laenge: 6.0, breite: 4.75,
          aussenwaende: [wand("S", 6.0, [fe(2.01, 2.135, "2,01/2,135"), fe(1.26, 1.385, "1,26/1,385")]), wand("W", 4.75, [fe(1.01, 1.385, "1,01/1,385")]), wand("O", 4.75)],
          nachbarn: [nb("raum", "Küche", 3.0), nb("raum", "Flur", 4.0)] }),
        raum({ name: "Küche", nutzung: "kueche", flaeche_plan: 10.2, laenge: 3.4, breite: 3.0,
          aussenwaende: [wand("O", 3.0, [fe(1.01, 1.135, "1,01/1,135")]), wand("N", 3.4)], nachbarn: [nb("raum", "Flur", 3.4)] }),
        raum({ name: "Flur", nutzung: "flur", flaeche_plan: 8.4, laenge: 4.2, breite: 2.0,
          aussenwaende: [wand("N", 2.0, [], [fe(1.01, 2.135, "Haustür")]), wand("W", 1.2)], nachbarn: [nb("raum", "WC", 1.6)] }),
        raum({ name: "WC", nutzung: "wc", flaeche_plan: 2.6, laenge: 1.6, breite: 1.625,
          aussenwaende: [wand("N", 1.6, [fe(0.51, 0.76, "0,51/0,76")]), wand("W", 1.625)], nachbarn: [] }),
      ],
    },
    {
      name: "OG", lage: "obergeschoss", raumhoehe: 2.45,
      raeume: [
        raum({ name: "Schlafen", nutzung: "schlafen", flaeche_plan: 15.0, laenge: 5.0, breite: 3.0,
          aussenwaende: [wand("S", 3.0, [fe(1.26, 1.385, "1,26/1,385")]), wand("W", 5.0)], nachbarn: [nb("raum", "Bad", 3.0)] }),
        raum({ name: "Kind", nutzung: "kind", flaeche_plan: 12.0, laenge: 4.0, breite: 3.0,
          aussenwaende: [wand("S", 3.0, [fe(1.26, 1.385, "1,26/1,385")]), wand("O", 4.0)], nachbarn: [nb("raum", "Bad", 2.7)] }),
        raum({ name: "Bad", nutzung: "bad", flaeche_plan: 8.1, laenge: 3.0, breite: 2.7,
          aussenwaende: [wand("N", 3.0, [fe(0.76, 1.01, "0,76/1,01")]), wand("O", 2.7)], nachbarn: [nb("raum", "Schlafen", 3.0), nb("raum", "Kind", 2.7), nb("raum", "Flur", 2.7)] }),
        raum({ name: "Flur", nutzung: "flur", flaeche_plan: 5.0, laenge: 2.5, breite: 2.0,
          aussenwaende: [wand("N", 2.0), wand("W", 2.5)], nachbarn: [nb("raum", "Bad", 2.7)] }),
      ],
    },
  ],
  unklarheiten: ["Kein Schnitt vorhanden: Raumhöhen aus den Raumstempeln übernommen.", "Wanddicken nicht vollständig lesbar."],
};

// Passende Gebäudedaten für das Beispiel (U-Werte pauschal nach Baualter 1958–1968)
export const BEISPIEL_GEBAEUDE = {
  baujahr: 1965, theta_e: -12, theta_m_e: 9.5, n50_art: "bestand",
  unten: "unbeheizt", oben: "unbeheizt",
  katalog: {
    AW: { bezeichnung: "Außenwand Hochlochziegel 30 cm", u: 1.4 },
    FE: { bezeichnung: "Kunststofffenster Isolierglas (getauscht 1998)", u: 1.9 },
    TU: { bezeichnung: "Haustür Holz", u: 2.9 },
    DE_OBEN: { bezeichnung: "Oberste Geschossdecke Holzbalken", u: 0.7 },
    FB_UNTEN: { bezeichnung: "Kellerdecke Stahlbeton", u: 1.0 },
    IW: { bezeichnung: "Innenwand 11,5 cm verputzt", u: 2.2 },
    IW_TH: { bezeichnung: "Wand zum Treppenhaus", u: 1.6 },
    IW_NB: { bezeichnung: "Wohnungstrennwand", u: 1.6 },
  },
};
