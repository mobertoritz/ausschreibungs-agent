// =====================================================================
//  REGELN HEIZLAST / TGA – diese Datei darfst du frei anpassen.
//  Aufbau wie regeln-bim.js. Keine KI, nur Punkte für Stichwörter.
//
//  Gut zu wissen: Bei größeren Projekten wird die Heizlastberechnung
//  selten einzeln ausgeschrieben. Sie steckt meist in der
//  "TGA-Planung" bzw. "Fachplanung Heizung/HLS". Darum sucht dieses
//  Profil auch danach, und die Zuschläge (wer hat die TGA-Planung
//  gewonnen?) sind hier besonders wertvoll für Unteraufträge.
// =====================================================================

export const PROFIL = "Heizlast";

export const GRUPPEN = [
  {
    name: "Heizlast / Wärmebedarf",
    punkte: 4,
    woerter: [
      "heizlast", "din en 12831", "\\b12831\\b", "wärmebedarf", "waermebedarf",
      "hydraulischer abgleich", "hydraulischen abgleich", "raumweise",
      "kühllast", "wärmeerzeugerdimensionierung",
    ],
  },
  {
    name: "TGA-Planung Heizung / Wärmepumpe",
    punkte: 3,
    woerter: [
      "tga-planung", "tga-fachplanung", "technische gebäudeausrüstung",
      "technischen gebäudeausrüstung", "\\bhls\\b", "\\bhlsk\\b", "\\bhlse\\b",
      "heizungsplanung", "fachplanung heizung", "planung heizung",
      "wärmepumpe", "waermepumpe", "wärmeversorgung", "wärmeerzeugung",
      "anlagengruppe 1", "anlagengruppen 1", "\\bkg 420\\b", "kostengruppe 420",
      "versorgungstechnik", "gebäudetechnik", "heizungstechnik",
    ],
  },
  {
    name: "Energie / Bauphysik",
    punkte: 2,
    woerter: [
      "geg-nachweis", "\\bgeg\\b", "energieausweis", "energieberatung",
      "wärmeschutznachweis", "bauphysik", "energetische sanierung",
      "sanierungsfahrplan", "\\bisfp\\b", "energiekonzept", "\\bkfw\\b", "\\bbeg\\b",
    ],
  },
];

export const BONUS = [
  { grund: "Großprojekt", punkte: 2, woerter: [
      "neubau", "mehrfamilienhaus", "mehrfamilienhäuser", "wohnanlage",
      "wohnungen", "wohnungsbau", "quartier", "\\bschule\\b", "schulzentrum",
      "gesamtschule", "gymnasium", "\\bkita\\b", "kindertages", "sporthalle",
      "turnhalle", "verwaltungsgebäude", "rathaus", "feuerwehr", "krankenhaus",
      "pflegeheim", "studierendenwohnheim", "wohnheim" ] },
  { grund: "Wunsch-Auftraggeber", punkte: 2, woerter: [
      "wohnungsbaugesellschaft", "wohnungsgesellschaft", "wohnungsgenossenschaft",
      "bauverein", "gebäudemanagement", "immobilienmanagement", "hochbauamt",
      "bau- und liegenschaftsbetrieb", "\\bblb\\b", "\\bbima\\b",
      "bundesanstalt für immobilienaufgaben" ] },
  { grund: "NRW", punkte: 2, woerter: [
      "\\bnordrhein-westfalen\\b", "\\bnrw\\b", "\\bdüsseldorf\\b", "\\bköln\\b",
      "\\bdortmund\\b", "\\bessen\\b", "\\bduisburg\\b", "\\bbochum\\b",
      "\\bwuppertal\\b", "\\bbielefeld\\b", "\\bbonn\\b", "\\bmünster\\b",
      "\\baachen\\b", "\\bgelsenkirchen\\b", "\\bmönchengladbach\\b",
      "\\bkrefeld\\b", "\\boberhausen\\b", "\\bhagen\\b", "\\bhamm\\b",
      "\\bpaderborn\\b", "\\bsiegen\\b", "\\bdetmold\\b", "\\barnsberg\\b" ] },
];
export const NRW_NUTS = "DEA";

// Minus: Bau- und Lieferleistungen (dort wird gebaut, nicht geplant)
export const MINUS = {
  punkte: -4,
  woerter: [
    "lieferung", "wartung", "instandhaltung", "installationsarbeiten",
    "heizungsinstallation", "montage", "rohbau", "bauleistung", "reinigung",
    "austausch der", "erneuerung der heizung", "fernwärmeleitung",
    "kommunale wärmeplanung", "winterdienst",
  ],
};

export const CPV = [
  "71321200", // Planung von Heizungsanlagen
  "71321",    // Techn. Planung maschinen-/elektrotechn. Gebäudeanlagen
  "71314",    // Energie und zugehörige Dienstleistungen (Energieberatung)
  "71320",    // Planungsleistungen im Bauwesen
  "71240",    // Architektur-, Ingenieur- und Planungsleistungen
];
export const CPV_PUNKTE = 3;

export const SCHWELLE_TOP = 9;
export const SCHWELLE_MAIL = 5;

export const TED_SUCHBEGRIFFE = [
  "Heizlast", "Heizlastberechnung", "\"DIN EN 12831\"", "\"hydraulischer Abgleich\"",
  "\"Technische Gebäudeausrüstung\"", "TGA", "HLS", "Heizungsplanung",
  "\"Fachplanung Heizung\"", "Wärmepumpe",
];
export const TED_TAGE_ZURUECK = 3;

// ---------------------------------------------------------------------
// ANFRAGE-VORLAGEN (Knopf „Anfrage-Entwurf öffnen“). Du sendest selbst.
// Platzhalter: {titel} {auftraggeber} {gewinner} {link} {frist}
// ---------------------------------------------------------------------
export const ABSENDER = {
  name: "DEIN NAME",
  firma: "Heizlast-Profi",
  web: "https://heizlast-profi.de",
  telefon: "DEINE TELEFONNUMMER",
};

export const VORLAGEN = {
  // An das Planungsbüro, das die TGA-/Heizungsplanung gewonnen hat
  Zuschlag: {
    betreff: "Heizlastberechnung nach DIN EN 12831 für: {titel}",
    text: `Sehr geehrte Damen und Herren,

herzlichen Glückwunsch zum Zuschlag für „{titel}“ ({auftraggeber}).

Ich erstelle raumweise Heizlastberechnungen nach DIN EN 12831 auf Basis von Grundrissen, für Neubau und Bestand, inklusive der Daten für Wärmeerzeuger-Auslegung und hydraulischen Abgleich. Bei größeren Projekten mit vielen Räumen und Wohneinheiten übernehme ich diese Fleißarbeit gern als Subunternehmer, damit Ihr Team sich auf die eigentliche Planung konzentrieren kann.

Falls das für dieses Projekt interessant ist, freue ich mich über eine kurze Rückmeldung.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
  },
  // An den Auftraggeber bei einer Vorinformation
  Vorinformation: {
    betreff: "Interesse an: {titel}",
    text: `Sehr geehrte Damen und Herren,

mit Interesse habe ich Ihre Vorinformation „{titel}“ gelesen.

Ich bin spezialisiert auf Heizlastberechnungen nach DIN EN 12831 für Neubau und Bestand, auch für größere Gebäude und Wohnanlagen.

Gern nehme ich an der späteren Vergabe teil. Bitte berücksichtigen Sie mich, falls Sie Unternehmen zur Angebotsabgabe auffordern.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
  },
};
