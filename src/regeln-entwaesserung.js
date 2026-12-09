// =====================================================================
//  REGELN ENTWÄSSERUNG – diese Datei darfst du frei anpassen.
//  Aufbau wie regeln-bim.js. Keine KI, nur Punkte für Stichwörter.
//
//  Gut zu wissen: Das Entwässerungsgesuch wird selten einzeln
//  ausgeschrieben. Es steckt meist in der TGA-Planung (Anlagengruppe 1:
//  Abwasser-, Wasser-, Gasanlagen), in der Freianlagenplanung oder in
//  der Objektplanung. Darum sucht dieses Profil auch danach, und die
//  Zuschläge (wer hat die Planung gewonnen?) sind wertvoll für Unteraufträge.
// =====================================================================

export const PROFIL = "Entwässerung";

export const GRUPPEN = [
  {
    name: "Entwässerungsgesuch / Grundstücksentwässerung",
    punkte: 5,
    woerter: [
      "entwässerungsgesuch", "entwässerungsantrag", "entwässerungsgenehmigung",
      "grundstücksentwässerung", "entwässerungsplanung", "entwässerungsplan",
      "entwässerungskonzept", "entwässerungsnachweis", "din 1986", "\\b1986-100\\b",
      "überflutungsnachweis", "überflutungsprüfung", "\\bdin en 12056\\b",
      "\\bdin en 752\\b", "regenwasserbewirtschaftung", "niederschlagswasserbeseitigung",
      "versickerungsnachweis", "\\bdwa-a 138\\b", "\\ba 138\\b", "\\bdwa-a 117\\b",
      "regenrückhaltung", "rückhaltevolumen", "starkregen",
    ],
  },
  {
    name: "Abwasser in der TGA-Planung",
    punkte: 3,
    woerter: [
      "abwasser", "abwasseranlagen", "\\bkg 410\\b", "\\bkg 411\\b",
      "kostengruppe 410", "kostengruppe 411", "sanitärplanung", "planung sanitär",
      "schmutzwasser", "niederschlagswasser", "regenwasser",
    ],
  },
  {
    name: "Kanal / Siedlungswasserwirtschaft (Planung)",
    punkte: 3,
    woerter: [
      "kanalplanung", "kanalnetzplanung", "generalentwässerungsplan", "\\bgep\\b",
      "kanalsanierungsplanung", "kanalnetzberechnung", "hydrodynamische",
      "kanalnetz", "schmutzwasserkanal", "regenwasserkanal", "mischwasser",
      "regenrückhaltebecken", "regenklärbecken", "siedlungswasserwirtschaft",
      "erschließungsplanung", "versickerungsanlage",
    ],
  },
  {
    name: "Bauantrag / Freianlagen",
    punkte: 2,
    woerter: [
      "bauantrag", "genehmigungsplanung", "freianlagenplanung", "entwässerung",
    ],
  },
];

export const BONUS = [
  { grund: "Großprojekt", punkte: 2, woerter: [
      "neubau", "mehrfamilienhaus", "mehrfamilienhäuser", "wohnanlage",
      "wohnungen", "wohnungsbau", "quartier", "baugebiet", "gewerbegebiet",
      "\\bschule\\b", "schulzentrum", "gesamtschule", "gymnasium", "\\bkita\\b",
      "kindertages", "sporthalle", "verwaltungsgebäude", "feuerwehr",
      "krankenhaus", "pflegeheim", "parkplatz", "betriebshof" ] },
  { grund: "Wunsch-Auftraggeber", punkte: 2, woerter: [
      "wohnungsbaugesellschaft", "wohnungsgesellschaft", "wohnungsgenossenschaft",
      "bauverein", "gebäudemanagement", "immobilienmanagement", "hochbauamt",
      "bau- und liegenschaftsbetrieb", "\\bblb\\b", "\\bbima\\b",
      "bundesanstalt für immobilienaufgaben", "stadtentwässerung",
      "entwässerungsbetrieb", "abwasserbetrieb" ] },
  { grund: "NRW", punkte: 2, woerter: [
      "\\bnordrhein-westfalen\\b", "\\bnrw\\b", "\\bdüsseldorf\\b", "\\bköln\\b",
      "\\bdortmund\\b", "\\bessen\\b", "\\bduisburg\\b", "\\bbochum\\b",
      "\\bwuppertal\\b", "\\bbielefeld\\b", "\\bbonn\\b", "\\bmünster\\b",
      "\\baachen\\b", "\\bgelsenkirchen\\b", "\\bmönchengladbach\\b",
      "\\bkrefeld\\b", "\\boberhausen\\b", "\\bhagen\\b", "\\bhamm\\b",
      "\\bpaderborn\\b", "\\bsiegen\\b", "\\bdetmold\\b", "\\barnsberg\\b" ] },
];

// Minus: Bau-, Liefer- und Betriebsleistungen (dort wird gebaut, nicht geplant)
export const MINUS = {
  punkte: -4,
  woerter: [
    "kanalbau", "tiefbauarbeiten", "kanalbauarbeiten", "kanalsanierung",
    "inlinersanierung", "kanalreinigung", "tv-inspektion", "kanalinspektion",
    "dichtheitsprüfung", "lieferung", "wartung", "montage", "bauarbeiten",
    "bauleistung", "rohbau", "erdarbeiten", "pflasterarbeiten", "straßenbau",
    "installationsarbeiten", "sanitärinstallation", "klärschlamm", "kläranlage",
    "winterdienst", "reinigung", "selbstüberwachung", "dachdecker", "dacharbeiten", "\\blos \\d+\\b", "\\blos-nr", "gewerk",
  ],
};

// PFLICHT: Mindestens eines dieser Wörter muss vorkommen (oder ein CPV-Code
// 71… = Planungsleistung), sonst wird die Bekanntmachung verworfen.
export const PFLICHT = [
  "planung", "planer", "ingenieur", "gesuch", "antrag", "nachweis",
  "berechnung", "bemessung", "\\bhoai\\b", "leistungsphase", "\\blph\\b",
  "anlagengruppe", "technische ausrüstung", "technischen ausrüstung",
  "konzept", "gutachten",
];

export const CPV = [
  "71322",  // Technische Planung für Tief- und Ingenieurbau
  "71311",  // Beratung im Tiefbau
  "718",    // Beratung Wasserversorgung und Abwasser
  "71321",  // Techn. Planung Gebäudeanlagen (inkl. Abwasser)
  "71320",  // Planungsleistungen im Bauwesen
  "71240",  // Architektur-, Ingenieur- und Planungsleistungen
];
export const CPV_PUNKTE = 2;

// CPV-Codes für Bauarbeiten und Lieferungen geben Abzug (außer ein
// passender CPV oben trifft auch). 45… = Bauarbeiten, 3…/4… = Waren,
// 90… = Abwasserbetrieb/Reinigung.
export const CPV_MINUS = ["03", "09", "1", "3", "4", "90"];
export const CPV_MINUS_PUNKTE = -6;

export const SCHWELLE_TOP = 9;
export const SCHWELLE_MAIL = 5;

export const TED_SUCHBEGRIFFE = [
  "Entwässerung", "Grundstücksentwässerung", "Entwässerungsantrag",
  "Entwässerungsgesuch", "Entwässerungsplanung", "\"DIN 1986-100\"",
  "Überflutungsnachweis", "Regenwasserbewirtschaftung", "Generalentwässerungsplan",
  "Niederschlagswasser", "Kanalplanung",
];
export const TED_TAGE_ZURUECK = 3;

// ---------------------------------------------------------------------
// ANFRAGE-VORLAGEN (Knopf „Anfrage-Entwurf öffnen“). Du sendest selbst.
// Platzhalter: {titel} {auftraggeber} {gewinner} {link} {frist}
// ---------------------------------------------------------------------
export const ABSENDER = {
  name: "DEIN NAME",
  firma: "BIM und CUT",
  web: "https://bimundcut.de",
  telefon: "DEINE TELEFONNUMMER",
};

export const VORLAGEN = {
  // An das Planungsbüro, das den Auftrag gewonnen hat
  Zuschlag: {
    betreff: "Entwässerungsgesuch / Grundstücksentwässerung für: {titel}",
    text: `Sehr geehrte Damen und Herren,

herzlichen Glückwunsch zum Zuschlag für „{titel}“ ({auftraggeber}).

Ich erstelle Entwässerungsgesuche und Grundstücksentwässerungsplanungen: Entwässerungspläne, Berechnungen nach DIN 1986-100 inklusive Überflutungsnachweis sowie die Antragsunterlagen für die Stadtentwässerung. Für Projekte dieser Größe übernehme ich diesen Teil gern als Subunternehmer, termintreu und in Ihrem CAD-/BIM-Standard.

Falls das für dieses Projekt interessant ist, freue ich mich über eine kurze Rückmeldung.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
  },
  // An den Auftraggeber bei einer Vorinformation
  Vorinformation: {
    betreff: "Interesse an: {titel}",
    text: `Sehr geehrte Damen und Herren,

mit Interesse habe ich Ihre Vorinformation „{titel}“ gelesen.

Ich bin spezialisiert auf Entwässerungsgesuche und Grundstücksentwässerung (Entwässerungspläne, Berechnung nach DIN 1986-100, Überflutungsnachweis, Antragsunterlagen).

Gern nehme ich an der späteren Vergabe teil. Bitte berücksichtigen Sie mich, falls Sie Unternehmen zur Angebotsabgabe auffordern.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
  },
};
