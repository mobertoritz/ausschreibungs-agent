// =====================================================================
//  FACHGEBIET BIM/CAD – Stichwörter und Vorlagen.
//  Gemeinsame Regeln (NRW, Auftraggeber, Abzüge, Absender): gemeinsam.js
// =====================================================================

export default {
  id: "bim",
  name: "BIM/CAD",
  bereich: "bim", // läuft über bimundcad.de

  // Stichwort-Gruppen = Kategorien in der Mail (Reihenfolge = Vorrang).
  // "punkte" gilt pro gefundenem Wort, höchstens 3 Wörter je Gruppe zählen.
  stichwoerter: [
    {
      name: "BIM-Datenarbeit (Attribute, OKS, Positionen)",
      punkte: 4,
      woerter: [
        "ortskennzeichnung", "\\boks\\b", "positionsnummer",
        "anlagenkennzeichnung", "\\baks\\b", "attribuierung", "attributierung",
        "attribute", "datenpflege", "datenaufbereitung", "raumbuch",
        "bestandsdaten", "\\bcafm\\b", "\\bifc\\b", "modellprüfung",
        "modellpruefung", "gebäudedaten", "anlagendaten"
      ],
    },
    {
      name: "BIM-Dokumente (AIA, BAP)",
      punkte: 3,
      woerter: [
        "bim-abwicklungsplan", "abwicklungsplan", "\\bbap\\b", "\\baia\\b",
        "informationsanforderungen"
      ],
    },
    {
      name: "BIM allgemein",
      punkte: 3,
      woerter: [
        "\\bbim\\b", "building information model", "digitaler zwilling",
        "digital twin", "openbim", "\\brevit\\b"
      ],
    },
    {
      name: "CAD / Bestandsdokumentation",
      punkte: 2,
      woerter: [
        "\\bcad\\b", "bestandspläne", "bestandsplaene",
        "bestandsdokumentation", "bestandserfassung", "planaktualisierung",
        "revisionspläne", "revisionsunterlagen", "as-built",
        "digitalisierung von plänen", "aufmaß", "aufmass", "gebäudeaufnahme",
        "laserscan"
      ],
    },
  ],

  // Rollen, die du NICHT übernehmen willst (BIM-Manager, Gesamtkoordination).
  // Abzug nur bei Ausschreibungen/Vorinformationen. Bei Zuschlägen bleibt der
  // Treffer drin: Wer so einen Auftrag gewonnen hat, braucht oft Hilfe bei der
  // Datenarbeit (Attribute, OKS, Positionsnummern).
  rollenMinus: {
    punkte: -10,
    woerter: [
      "bim-management", "bim-manager", "bim-gesamtkoordination",
      "bim-gesamtkoordinator", "bim-koordination", "bim-koordinator",
      "informationsmanagement", "bim-beratung", "bim manager", "bim-projektleiter",
      "bim projektleiter", "bim-koordinator", "bim koordinator", "bim-management",
    ],
  },

  // Zusätzliche Abzüge nur für dieses Fachgebiet
  minus: [
    "tiefbau", "elektroinstallation", "heizungsinstallation",
    // Schulungen/Weiterbildung sind keine Datenarbeit
    "schulung", "weiterbildung", "seminar"
  ],

  // Passende CPV-Codes (Anfang reicht) geben Bonus
  cpv: ["71240","71250","7132","71321","71330","71356","71541","723","7224","79999100"],
  cpvPunkte: 2,

  // Ab wie vielen Punkten: "Zum Prüfen" bzw. "Top-Treffer"
  schwelleMail: 5,
  schwelleTop: 8,

  // Zweitweg: Generalunternehmer, die ein ganzes Gebäude planen und bauen. Dort fallen
  // Modelle, Pläne und Bestandsunterlagen an, die sie oft an Zuarbeiter geben.
  gewerk: {
    name: "Generalunternehmer mit neuem Auftrag",
    punkte: 6,
    maxGewinner: 2,
    maxProLauf: 10,
    cpv: [],
    // Nur Bau (45) und Planung (71): sonst rutschen Fahrzeuge oder Software mit „Generalunternehmer“ im Text durch
    nurCpv: ["45", "71"],
    auchBeschreibung: true,
    woerter: ["generalunternehm", "generalübernehm", "totalunternehm", "totalübernehm", "schlüsselfertig", "design (&|and) build"],
    nicht: [
      "straße", "tiefbau", "kanal", "brücke", "gleis", "tunnel", "wasser", "abbruch", "wartung", "reinigung",
      "lieferung", "photovoltaik", "pv-anlage", "spielplatz", "sportplatz", "projektsteuerung", "rohbau", "software",
      "elektro", "leitstelle", "fassade", "dach", "glasfaser", "breitband", "kläranlage", "windenergie",
      "\\blos \\d", "gewerk",
      "sigeko", "cluster", "erschließung", "beratung", "projektleitung", "leistungsbeschreibung", "fachplanung", "gutacht", "prüfstatik", "verkehrstechn",
    ],
    ted: 'FT ~ ("Generalunternehmer") OR FT ~ ("Generalübernehmer") OR FT ~ ("Totalunternehmer") OR FT ~ ("schlüsselfertig") OR FT ~ ("schlüsselfertige")',
  },

  // Suchbegriffe für Stellenanzeigen (Büros mit Personalbedarf)
  jobSuche: ["BIM", "Bauzeichner", "Technischer Systemplaner", "CAD Konstrukteur Bau", "Revit"],

  // Diese Begriffe gehen als Suchfilter an TED (EU-Amtsblatt)
  tedSuche: [
    "BIM", "\"Building Information Modeling\"", "Ortskennzeichnung",
    "Anlagenkennzeichnung", "Bestandsdokumentation", "CAFM", "IFC",
    "Datenaufbereitung", "Bestandspläne", "\"BIM-Management\""
  ],

  // Anfrage-Entwürfe (Knopf in der Mail). Du sendest selbst.
  // Platzhalter: {titel} {auftraggeber} {gewinner} {link} {frist}
  vorlagen: {
    Zuschlag: {
      betreff: "Unterstützung bei BIM-Datenarbeit: {titel}",
      text: `Sehr geehrte Damen und Herren,

herzlichen Glückwunsch zum Zuschlag für „{titel}“ ({auftraggeber}).

Bei Projekten dieser Art fällt oft viel strukturierte Datenarbeit an: Attribute in BIM-Modellen pflegen und auslesen, Positionsnummern vergeben, Ortskennzeichnung (OKS) und Anlagenkennzeichnung, Bestandsdaten aufbereiten. Genau darauf bin ich spezialisiert, zuletzt u. a. für den BLB NRW (Leuchten mit Positionsnummern und OKS).

Falls Sie für diesen Auftrag Unterstützung als Subunternehmer suchen, freue ich mich über eine kurze Rückmeldung. Ein kurzes Telefonat genügt, um zu klären, ob es passt.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
    },
    Vorinformation: {
      betreff: "Interesse an: {titel}",
      text: `Sehr geehrte Damen und Herren,

mit Interesse habe ich Ihre Vorinformation „{titel}“ gelesen.

Ich bin spezialisiert auf BIM- und CAD-Datenarbeit: Attribute in BIM-Modellen, Positionsnummern, Ortskennzeichnung (OKS), Bestandsdaten. Referenz u. a. BLB NRW.

Gern nehme ich an der späteren Vergabe teil. Bitte berücksichtigen Sie mich, falls Sie Unternehmen zur Angebotsabgabe auffordern.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
    },
  },
};
