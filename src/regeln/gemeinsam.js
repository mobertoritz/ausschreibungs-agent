// =====================================================================
//  GEMEINSAME REGELN – gelten für ALLE Fachgebiete.
//  Die Fach-Stichwörter stehen in den Dateien daneben
//  (bim.js, heizlast.js, entwaesserung.js).
//  Keine KI: Jede Bekanntmachung bekommt Punkte für gefundene Wörter.
//  Groß-/Kleinschreibung ist egal. \\b davor/dahinter = nur ganzes Wort.
// =====================================================================

// Großprojekt-Wörter (Fachgebiete können sie als Bonus nutzen)
export const GROSSPROJEKT = [
  "neubau", "mehrfamilienhaus", "mehrfamilienhäuser", "wohnanlage",
  "wohnungen", "wohnungsbau", "quartier", "\\bschule\\b", "schulzentrum",
  "gesamtschule", "gymnasium", "\\bkita\\b", "kindertages", "sporthalle",
  "turnhalle", "verwaltungsgebäude", "rathaus", "feuerwehr", "krankenhaus",
  "pflegeheim", "studierendenwohnheim", "wohnheim", "baugebiet",
  "gewerbegebiet", "parkplatz", "betriebshof"
];

export const GEMEINSAM = {
  // Welche Arten von Treffern in die Mail kommen:
  //   "Zuschlag"       = vergebene Aufträge, Gewinner (Büro/GU) ansprechen
  //   "Stellenanzeige" = Büros/Firmen, die gerade Leute suchen (Kontakt erwünscht)
  //   "Ausschreibung", "Vorinformation" = offene Vergaben (Angebot über Portal)
  // Offene Ausschreibungen sind vorerst aus (Mo, 09.12.2026).
  arten: ["Zuschlag", "Stellenanzeige"],

  // Stellenanzeigen (Jobbörse der Bundesagentur für Arbeit)
  jobs: {
    wo: "Köln",          // Mittelpunkt der Suche
    umkreis: 100,        // km
    tageZurueck: 14,     // nur Anzeigen der letzten X Tage (Doppelte filtert der Speicher)
    // Personalvermittler/Zeitarbeit raus (sie vergeben keine Aufträge)
    arbeitgeberMinus: [
      "personal", "zeitarbeit", "arbeitnehmerüberlassung", "recruit", "consult gmbh",
      "\\bhays\\b", "brunel", "ferchau", "randstad", "adecco", "manpower", "dis ag",
      "gulp", "orizon", "jobactive", "headhunt", "akkurat", "talent", "hrxperts",
      "\\bhr\\b", "jobs gmbh", "engineering people", "solcom",
      // Behörden stellen Personal ein, vergeben aber keine freien Unteraufträge
      "^stadt\\b", "stadtverwaltung", "^land\\b", "landtag", "^kreis\\b", "kreisverwaltung",
      "gemeinde", "bezirksregierung", "landesbetrieb", "bundesamt", "bundesanstalt",
      "städtisches", "landschaftsverband", "ministerium", "universität", "hochschule",
    ],
  },

  // Zuschläge, bei denen als „Gewinner“ eine Behörde, ein Netzbetreiber oder Stadtwerk steht
  // (oft Auftraggeber statt Büro eingetragen): dort gibt es keine Unteraufträge zu holen -> raus.
  // Auch raus, wenn der Gewinner gleich dem Auftraggeber ist.
  gewinnerMinus: [
    "^stadt\\b", "stadtverwaltung", "^land\\b", "^kreis\\b", "kreisverwaltung", "gemeinde",
    "bezirksregierung", "landesbetrieb", "bundesanstalt", "bundesamt", "ministerium",
    "gebäudemanagementbetrieb", "stadtwerke", "wärmegesellschaft", "wärmeplus", "energieversorgung",
    "\\bdb netz\\b", "db infrago", "db station", "\\bdeges\\b", "autobahn gmbh", "studierendenwerk",
  ],

  // Bonus-Punkte für Auftraggeber und Region (gilt für alle Fachgebiete)
  bonus: [
    { grund: "Wunsch-Auftraggeber", punkte: 3, woerter: [
        "bau- und liegenschaftsbetrieb", "\\bblb\\b",
        "bundesanstalt für immobilienaufgaben", "\\bbima\\b", "liegenschaft",
        "gebäudemanagement", "immobilienmanagement", "hochbauamt",
        "landesbetrieb", "wohnungsbaugesellschaft", "wohnungsgesellschaft",
        "wohnungsgenossenschaft", "bauverein", "stadtentwässerung",
        "entwässerungsbetrieb", "abwasserbetrieb"
      ] },
    { grund: "NRW", punkte: 2, woerter: [
        "\\bnordrhein-westfalen\\b", "\\bnrw\\b", "\\bdüsseldorf\\b",
        "\\bköln\\b", "\\bdortmund\\b", "\\bessen\\b", "\\bduisburg\\b",
        "\\bbochum\\b", "\\bwuppertal\\b", "\\bbielefeld\\b", "\\bbonn\\b",
        "\\bmünster\\b", "\\baachen\\b", "\\bgelsenkirchen\\b",
        "\\bmönchengladbach\\b", "\\bkrefeld\\b", "\\boberhausen\\b",
        "\\bhagen\\b", "\\bhamm\\b", "\\bpaderborn\\b", "\\bsiegen\\b",
        "\\bdetmold\\b", "\\barnsberg\\b"
      ] },
  ],

  // Abzug für Bau-, Liefer- und Betriebsleistungen (dort wird gebaut, nicht geplant)
  minusPunkte: -4,
  minus: [
    "lieferung", "wartung", "montage", "bauarbeiten", "bauleistung", "rohbau",
    "abbruch", "reinigung", "winterdienst", "catering", "fahrzeug", "möbel",
    "gerüst", "dachdecker", "malerarbeiten", "estrich", "\\bfenster",
    "installationsarbeiten", "\\bgewerk\\b"
  ],

  // CPV-Codes für Bauarbeiten und Waren geben Abzug (45… = Bauarbeiten,
  // 3…/4… = Waren, 90… = Reinigung/Abwasserbetrieb)
  cpvMinus: ["03", "09", "1", "3", "4", "90"],
  cpvMinusPunkte: -6,

  // Wie viele Tage zurück bei TED gesucht wird (Doppelte filtert der Speicher)
  tedTageZurueck: 3,

  // Knopf "Anfrage-Entwurf öffnen" in der Morgen-Mail.
  // Aus: Werbe-Mails an Firmen ohne vorherige Einwilligung sind nach
  // UWG § 7 unzulässig (auch zwischen Firmen). Briefe/Anrufe über die App.
  mailEntwuerfe: false,

  // Deine Signatur unter den Anfrage-Entwürfen
  // (Name und Telefon erst eintragen, wenn das Repository privat ist)
  absender: {
    name: "DEIN NAME",
    firma: "BIM und CAD",
    web: "https://bimundcad.de",
    telefon: "DEINE TELEFONNUMMER",
  },
};
