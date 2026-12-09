// =====================================================================
//  REGELN BIM/CAD – diese Datei darfst du frei anpassen.
//  Hier steht, WONACH gesucht wird und WIE Treffer bewertet werden.
//  Keine KI: Ein Treffer bekommt Punkte für jedes gefundene Stichwort.
//  Groß-/Kleinschreibung ist egal.
// =====================================================================

// Name dieses Suchprofils (steht im Betreff der Mail)
export const PROFIL = "BIM/CAD";

// Stichwort-Gruppen. Jede Gruppe = eine Kategorie in der Mail.
// "punkte" gilt pro gefundenem Stichwort (max. 3 Stichwörter je Gruppe zählen).
// Stichwörter mit \b davor/dahinter werden nur als ganzes Wort gefunden
// (wichtig für kurze Abkürzungen wie BIM, IFC, OKS).
export const GRUPPEN = [
  {
    name: "BIM-Datenarbeit (Attribute, OKS, Positionen)",
    punkte: 4,
    woerter: [
      "ortskennzeichnung", "\\boks\\b", "positionsnummer", "anlagenkennzeichnung",
      "\\baks\\b", "attribuierung", "attributierung", "attribute",
      "datenpflege", "datenaufbereitung",
      "raumbuch", "bestandsdaten", "\\bcafm\\b", "\\bifc\\b", "modellprüfung",
      "modellpruefung", "gebäudedaten", "anlagendaten",
    ],
  },
  {
    name: "BIM-Management (AIA, BAP, Koordination)",
    punkte: 3,
    woerter: [
      "bim-abwicklungsplan", "abwicklungsplan", "\\bbap\\b", "\\baia\\b",
      "informationsanforderungen", "bim-management", "bim-manager",
      "bim-koordination", "bim-gesamtkoordination", "bim-beratung",
      "bim-gesamtkoordinator", "bim-koordinator",
    ],
  },
  {
    name: "BIM allgemein",
    punkte: 3,
    woerter: [
      "\\bbim\\b", "building information model", "digitaler zwilling",
      "digital twin", "openbim", "\\brevit\\b",
    ],
  },
  {
    name: "CAD / Bestandsdokumentation",
    punkte: 2,
    woerter: [
      "\\bcad\\b", "bestandspläne", "bestandsplaene", "bestandsdokumentation",
      "bestandserfassung", "planaktualisierung", "revisionspläne",
      "revisionsunterlagen", "as-built", "digitalisierung von plänen",
      "aufmaß", "aufmass", "gebäudeaufnahme", "laserscan",
    ],
  },
];

// Bonus-Punkte, wenn Auftraggeber oder Ort passen (Text von Auftraggeber + Ort).
export const BONUS = [
  { grund: "Wunsch-Auftraggeber", punkte: 3, woerter: [
      "bau- und liegenschaftsbetrieb", "\\bblb\\b", "bundesanstalt für immobilienaufgaben",
      "\\bbima\\b", "liegenschaft", "gebäudemanagement", "immobilienmanagement",
      "hochbauamt", "landesbetrieb" ] },
  { grund: "NRW", punkte: 2, woerter: [
      "\\bnordrhein-westfalen\\b", "\\bnrw\\b", "\\bdüsseldorf\\b", "\\bköln\\b",
      "\\bdortmund\\b", "\\bessen\\b", "\\bduisburg\\b", "\\bbochum\\b",
      "\\bwuppertal\\b", "\\bbielefeld\\b", "\\bbonn\\b", "\\bmünster\\b",
      "\\baachen\\b", "\\bgelsenkirchen\\b", "\\bmönchengladbach\\b",
      "\\bkrefeld\\b", "\\boberhausen\\b", "\\bhagen\\b", "\\bhamm\\b",
      "\\bpaderborn\\b", "\\bsiegen\\b", "\\bdetmold\\b", "\\barnsberg\\b" ] },
];

// Minus-Punkte für Dinge, die nach Bauleistung/Lieferung klingen.
export const MINUS = {
  punkte: -3,
  woerter: [
    "rohbau", "bauleistung", "tiefbau", "abbruch", "reinigung", "winterdienst",
    "catering", "lieferung von", "fahrzeug", "möbel", "gerüst", "dachdecker",
    "malerarbeiten", "elektroinstallation", "heizungsinstallation",
  ],
};

// CPV-Codes (Leistungskategorien). Treffer gibt +2 Punkte.
// Es reicht der Anfang: "7231" trifft alle Codes, die mit 7231 beginnen.
export const CPV = [
  "71240", // Architektur-, Ingenieur- und Planungsleistungen
  "71250", // Architektur-, Ingenieur- und Vermessungsleistungen
  "7132",  // Planungsleistungen im Bauwesen
  "71321", // Techn. Planung für maschinen-/elektrotechn. Gebäudeanlagen
  "71330", // Verschiedene Ingenieurdienstleistungen
  "71356", // Technische Dienstleistungen
  "71541", // Bauprojektmanagement
  "723",   // Datendienste (Datenerfassung, -aufbereitung, -analyse)
  "7224",  // Systemanalyse und Programmierung
  "79999100", // Scandienste
];
export const CPV_PUNKTE = 2;

// CPV-Codes für Bauarbeiten und Lieferungen geben Abzug (außer ein
// passender CPV oben trifft auch). 45… = Bauarbeiten, 3…/4… = Waren.
export const CPV_MINUS = ["03", "09", "1", "3", "4"];
export const CPV_MINUS_PUNKTE = -6;

// Ab wie vielen Punkten kommt etwas in die Mail?
export const SCHWELLE_TOP = 8;    // "Top-Treffer"
export const SCHWELLE_MAIL = 5;   // "Zum Prüfen"
// Ohne mindestens ein Stichwort aus GRUPPEN kommt nichts in die Mail,
// auch wenn CPV und Bonus allein die Schwelle erreichen.

// ---------------------------------------------------------------------
// Suche bei TED (EU-Amtsblatt). Nur deutsche Auftraggeber.
// Diese Begriffe gehen als Volltext-Filter an TED, damit nur passende
// Bekanntmachungen geladen werden. Das genaue Bewerten passiert danach
// mit den Regeln oben.
export const TED_SUCHBEGRIFFE = [
  "BIM", "\"Building Information Modeling\"", "Ortskennzeichnung",
  "Anlagenkennzeichnung", "Bestandsdokumentation", "CAFM", "IFC",
  "Datenaufbereitung", "Bestandspläne", "\"BIM-Management\"",
];
export const TED_TAGE_ZURUECK = 3; // überlappend; doppelte filtert der Speicher

// ---------------------------------------------------------------------
// ANFRAGE-VORLAGEN (für den Knopf „Anfrage-Entwurf öffnen“ in der Mail)
// Der Agent verschickt nichts selbst: Ein Klick öffnet dein Mailprogramm
// mit diesem Text, du prüfst und sendest selbst.
// Platzhalter: {titel} {auftraggeber} {gewinner} {link} {frist}
// Echte Ausschreibungen bekommen KEINEN Entwurf: Angebote und Fragen
// laufen dort über die Vergabeplattform (Link in der Mail).
// ---------------------------------------------------------------------
export const ABSENDER = {
  name: "DEIN NAME",
  firma: "BIM und CUT",
  web: "https://bimundcut.de",
  telefon: "DEINE TELEFONNUMMER",
};

export const VORLAGEN = {
  // An das Büro, das einen BIM-Auftrag gewonnen hat
  Zuschlag: {
    betreff: "Unterstützung bei BIM-Datenarbeit: {titel}",
    text: `Sehr geehrte Damen und Herren,

herzlichen Glückwunsch zum Zuschlag für „{titel}“ ({auftraggeber}).

Bei Projekten dieser Art fällt oft viel strukturierte Datenarbeit an: Attribute in BIM-Modellen pflegen und auslesen, Positionsnummern vergeben, Ortskennzeichnung (OKS) und Anlagenkennzeichnung, Bestandsdaten aufbereiten. Genau darauf bin ich spezialisiert, zuletzt u. a. für den BLB NRW (Leuchten mit Positionsnummern und OKS).

Falls Sie für diesen Auftrag Unterstützung als Subunternehmer suchen, freue ich mich über eine kurze Rückmeldung. Ein kurzes Telefonat genügt, um zu klären, ob es passt.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
  },
  // An den Auftraggeber bei einer Vorinformation (Auftrag ist erst geplant)
  Vorinformation: {
    betreff: "Interesse an: {titel}",
    text: `Sehr geehrte Damen und Herren,

mit Interesse habe ich Ihre Vorinformation „{titel}“ gelesen.

Ich bin spezialisiert auf BIM- und CAD-Datenarbeit: Attribute in BIM-Modellen, Positionsnummern, Ortskennzeichnung (OKS), Bestandsdaten. Referenz u. a. BLB NRW.

Gern nehme ich an der späteren Vergabe teil. Bitte berücksichtigen Sie mich, falls Sie Unternehmen zur Angebotsabgabe auffordern.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
  },
};
