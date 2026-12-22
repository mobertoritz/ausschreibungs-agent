// =====================================================================
//  FACHGEBIET HEIZLAST – Stichwörter und Vorlagen.
//  Gemeinsame Regeln (NRW, Auftraggeber, Abzüge, Absender): gemeinsam.js
// =====================================================================
import { GROSSPROJEKT } from "./gemeinsam.js";

export default {
  id: "heizlast",
  name: "Heizlast",
  bereich: "heizlast", // läuft über heizlast-profi.de
  // Heizlast steckt bei großen Projekten meist in der TGA-/HLS-Planung.
  // Die Zuschläge (wer hat die TGA-Planung gewonnen?) sind dein Hebel.

  // Stichwort-Gruppen = Kategorien in der Mail (Reihenfolge = Vorrang).
  // "punkte" gilt pro gefundenem Wort, höchstens 3 Wörter je Gruppe zählen.
  stichwoerter: [
    {
      name: "Heizlast / Wärmebedarf",
      punkte: 4,
      woerter: [
        "heizlast", "din en 12831", "\\b12831\\b", "wärmebedarf",
        "waermebedarf", "hydraulischer abgleich", "hydraulischen abgleich",
        "raumweise", "kühllast", "wärmeerzeugerdimensionierung"
      ],
    },
    {
      name: "TGA-Planung Heizung / Wärmepumpe",
      punkte: 3,
      woerter: [
        "tga-planung", "tga-fachplanung", "technische gebäudeausrüstung",
        "technischen gebäudeausrüstung", "\\bhls\\b", "\\bhlsk\\b",
        "\\bhlse\\b", "heizungsplanung", "fachplanung heizung",
        "planung heizung", "wärmepumpe", "waermepumpe", "wärmeversorgung",
        "wärmeerzeugung", "anlagengruppe 1", "anlagengruppen 1",
        "\\bkg 420\\b", "kostengruppe 420", "versorgungstechnik",
        "gebäudetechnik", "heizungstechnik"
      ],
    },
    {
      name: "Energie / Bauphysik",
      punkte: 2,
      woerter: [
        "geg-nachweis", "\\bgeg\\b", "energieausweis", "energieberatung",
        "wärmeschutznachweis", "bauphysik", "energetische sanierung",
        "sanierungsfahrplan", "\\bisfp\\b", "energiekonzept", "\\bkfw\\b",
        "\\bbeg\\b"
      ],
    },
  ],

  // Extra-Bonus für große Projekte
  bonus: [{ grund: "Großprojekt", punkte: 2, woerter: GROSSPROJEKT }],

  // Zusätzliche Abzüge nur für dieses Fachgebiet
  minus: [
    "instandhaltung", "heizungsinstallation", "austausch der",
    "erneuerung der heizung", "fernwärmeleitung", "kommunale wärmeplanung",
    "installateurarbeiten", "dämmarbeiten", "tiefbau", "metallbau", "stahlbau",
    "elektrotechnikinstallation", "pv-anlage", "photovoltaik",
    // Elektro-Fachplanung ist nicht Heizlast/HLS
    "elt-planung", "elektrotechn", "\\belt\\b",
    "\\blos \\d+\\b", "\\blos-nr"
  ],

  // PFLICHT: mindestens eines dieser Wörter (oder CPV 71… = Planung),
  // sonst wird die Bekanntmachung verworfen
  pflicht: [
    "planung", "planer", "ingenieur", "heizlast", "12831", "\\bhoai\\b",
    "leistungsphase", "\\blph\\b", "anlagengruppe", "technische ausrüstung",
    "technischen ausrüstung", "berechnung", "nachweis", "energieberatung",
    "konzept", "gutachten"
  ],

  // Passende CPV-Codes (Anfang reicht) geben Bonus
  cpv: ["71321200","71321","71314","71320","71240"],
  cpvPunkte: 3,

  // Ab wie vielen Punkten: "Zum Prüfen" bzw. "Top-Treffer"
  schwelleMail: 5,
  schwelleTop: 9,

  // Zweitweg: Heizungsbauer, die gerade einen Auftrag gewonnen haben. Sie brauchen
  // für die Ausführung oft Heizlast und hydraulischen Abgleich und sind direkt ansprechbar.
  gewerk: {
    name: "Heizungsbauer mit neuem Auftrag",
    nameBuero: "TGA-Planungsbüro mit neuem Auftrag", // wenn der Titel nach Planung klingt
    punkte: 6,
    maxGewinner: 2,   // bei mehr Gewinnern ist unklar, wer die Heizung baut
    maxProLauf: 15,
    cpv: ["45331000", "4533110", "4533111"],
    woerter: ["heizung", "wärmepumpe", "wärmeversorgungsanlage", "\\bhlsk?\\b", "wärmeerzeug"],
    nicht: [
      "wartung", "instandhaltung", "reinigung", "elektro", "dach", "tiefbau", "fernwärme", "nahwärme",
      "lüftung", "raumluft", "kälte", "sprinkler", "feuerlösch", "estrich", "trockenbau", "rohbau", "lieferung",
      "gebäudeautomation", "msr", "rohrleitung", "kanal", "fenster", "maler", "fliesen", "tischler", "metallbau",
      "abbruch", "gerüst", "demontage", "freianlagen", "außenanlagen", "schwimmbad", "badewasser", "contracting",
    ],
    ted: "classification-cpv IN (45331000 45331100 45331110)",
  },

  // Suchbegriffe für Stellenanzeigen (Büros mit Personalbedarf)
  jobSuche: ["Technischer Systemplaner", "TGA Planer", "Versorgungstechnik", "Heizung Planer", "Energieberater"],

  // Diese Begriffe gehen als Suchfilter an TED (EU-Amtsblatt)
  tedSuche: [
    "Heizlast", "Heizlastberechnung", "\"DIN EN 12831\"",
    "\"hydraulischer Abgleich\"", "\"Technische Gebäudeausrüstung\"", "TGA",
    "HLS", "Heizungsplanung", "\"Fachplanung Heizung\"", "Wärmepumpe"
  ],

  // Andere Signatur für dieses Fachgebiet
  absender: { firma: "Heizlast-Profi", web: "https://heizlast-profi.de" },

  // Anfrage-Entwürfe (Knopf in der Mail). Du sendest selbst.
  // Platzhalter: {titel} {auftraggeber} {gewinner} {link} {frist}
  vorlagen: {
    Zuschlag: {
      betreff: "Heizlastberechnung nach DIN EN 12831 für: {titel}",
      text: `Sehr geehrte Damen und Herren,

herzlichen Glückwunsch zum Zuschlag für „{titel}“ ({auftraggeber}).

Ich erstelle raumweise Heizlastberechnungen nach DIN EN 12831 auf Basis von Grundrissen, für Neubau und Bestand, inklusive der Daten für Wärmeerzeuger-Auslegung und hydraulischen Abgleich. Bei größeren Projekten mit vielen Räumen und Wohneinheiten übernehme ich diese Fleißarbeit gern als Subunternehmer, damit Ihr Team sich auf die eigentliche Planung konzentrieren kann.

Falls das für dieses Projekt interessant ist, freue ich mich über eine kurze Rückmeldung.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
    },
    Vorinformation: {
      betreff: "Interesse an: {titel}",
      text: `Sehr geehrte Damen und Herren,

mit Interesse habe ich Ihre Vorinformation „{titel}“ gelesen.

Ich bin spezialisiert auf Heizlastberechnungen nach DIN EN 12831 für Neubau und Bestand, auch für größere Gebäude und Wohnanlagen.

Gern nehme ich an der späteren Vergabe teil. Bitte berücksichtigen Sie mich, falls Sie Unternehmen zur Angebotsabgabe auffordern.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
    },
  },
};
