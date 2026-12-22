// =====================================================================
//  FACHGEBIET ENTWÄSSERUNG – Stichwörter und Vorlagen.
//  Gemeinsame Regeln (NRW, Auftraggeber, Abzüge, Absender): gemeinsam.js
// =====================================================================
import { GROSSPROJEKT } from "./gemeinsam.js";

export default {
  id: "entwaesserung",
  name: "Entwässerung",
  bereich: "bim", // läuft über bimundcad.de
  // Das Entwässerungsgesuch steckt meist in TGA-, Freianlagen- oder
  // Objektplanung. Die Zuschläge sind wertvoll für Unteraufträge.

  // Stichwort-Gruppen = Kategorien in der Mail (Reihenfolge = Vorrang).
  // "punkte" gilt pro gefundenem Wort, höchstens 3 Wörter je Gruppe zählen.
  stichwoerter: [
    {
      name: "Entwässerungsgesuch / Grundstücksentwässerung",
      punkte: 5,
      woerter: [
        "entwässerungsgesuch", "entwässerungsantrag",
        "entwässerungsgenehmigung", "grundstücksentwässerung",
        "entwässerungsplanung", "entwässerungsplan", "entwässerungskonzept",
        "entwässerungsnachweis", "din 1986", "\\b1986-100\\b",
        "überflutungsnachweis", "überflutungsprüfung", "\\bdin en 12056\\b",
        "\\bdin en 752\\b", "regenwasserbewirtschaftung",
        "niederschlagswasserbeseitigung", "versickerungsnachweis",
        "\\bdwa-a 138\\b", "\\ba 138\\b", "\\bdwa-a 117\\b",
        "regenrückhaltung", "rückhaltevolumen", "starkregen"
      ],
    },
    {
      name: "Abwasser in der TGA-Planung",
      punkte: 3,
      woerter: [
        "abwasser", "abwasseranlagen", "\\bkg 410\\b", "\\bkg 411\\b",
        "kostengruppe 410", "kostengruppe 411", "sanitärplanung",
        "planung sanitär", "schmutzwasser", "niederschlagswasser",
        "regenwasser"
      ],
    },
    {
      name: "Kanal / Siedlungswasserwirtschaft (Planung)",
      punkte: 3,
      woerter: [
        "kanalplanung", "kanalnetzplanung", "generalentwässerungsplan",
        "\\bgep\\b", "kanalsanierungsplanung", "kanalnetzberechnung",
        "hydrodynamische", "kanalnetz", "schmutzwasserkanal",
        "regenwasserkanal", "mischwasser", "regenrückhaltebecken",
        "regenklärbecken", "siedlungswasserwirtschaft", "erschließungsplanung",
        "versickerungsanlage"
      ],
    },
    {
      name: "Bauantrag / Freianlagen",
      punkte: 2,
      woerter: [
        "bauantrag", "genehmigungsplanung", "freianlagenplanung",
        "entwässerung"
      ],
    },
  ],

  // Extra-Bonus für große Projekte
  bonus: [{ grund: "Großprojekt", punkte: 2, woerter: GROSSPROJEKT }],

  // Zusätzliche Abzüge nur für dieses Fachgebiet
  minus: [
    "kanalbau", "tiefbauarbeiten", "kanalbauarbeiten", "kanalsanierung",
    "inlinersanierung", "kanalreinigung", "tv-inspektion", "kanalinspektion",
    "dichtheitsprüfung", "erdarbeiten", "pflasterarbeiten", "straßenbau",
    "sanitärinstallation", "klärschlamm", "kläranlage", "selbstüberwachung",
    "dacharbeiten", "\\blos \\d+\\b", "\\blos-nr"
  ],

  // PFLICHT: mindestens eines dieser Wörter (oder CPV 71… = Planung),
  // sonst wird die Bekanntmachung verworfen
  pflicht: [
    "planung", "planer", "ingenieur", "gesuch", "antrag", "nachweis",
    "berechnung", "bemessung", "\\bhoai\\b", "leistungsphase", "\\blph\\b",
    "anlagengruppe", "technische ausrüstung", "technischen ausrüstung",
    "konzept", "gutachten"
  ],

  // Passende CPV-Codes (Anfang reicht) geben Bonus
  cpv: ["71322","71311","718","71321","71320","71240"],
  cpvPunkte: 2,

  // Ab wie vielen Punkten: "Zum Prüfen" bzw. "Top-Treffer"
  schwelleMail: 5,
  schwelleTop: 9,

  // Suchbegriffe für Stellenanzeigen (Büros mit Personalbedarf)
  jobSuche: ["Bauzeichner", "Tiefbau Planer", "Entwässerung", "Siedlungswasserwirtschaft", "Technischer Systemplaner"],

  // Diese Begriffe gehen als Suchfilter an TED (EU-Amtsblatt)
  tedSuche: [
    "Entwässerung", "Grundstücksentwässerung", "Entwässerungsantrag",
    "Entwässerungsgesuch", "Entwässerungsplanung", "\"DIN 1986-100\"",
    "Überflutungsnachweis", "Regenwasserbewirtschaftung",
    "Generalentwässerungsplan", "Niederschlagswasser", "Kanalplanung"
  ],

  // Anfrage-Entwürfe (Knopf in der Mail). Du sendest selbst.
  // Platzhalter: {titel} {auftraggeber} {gewinner} {link} {frist}
  vorlagen: {
    Zuschlag: {
      betreff: "Entwässerungsgesuch / Grundstücksentwässerung für: {titel}",
      text: `Sehr geehrte Damen und Herren,

herzlichen Glückwunsch zum Zuschlag für „{titel}“ ({auftraggeber}).

Ich erstelle Entwässerungsgesuche und Grundstücksentwässerungsplanungen: Entwässerungspläne, Berechnungen nach DIN 1986-100 inklusive Überflutungsnachweis sowie die Antragsunterlagen für die Stadtentwässerung. Für Projekte dieser Größe übernehme ich diesen Teil gern als Subunternehmer, termintreu und in Ihrem CAD-/BIM-Standard.

Falls das für dieses Projekt interessant ist, freue ich mich über eine kurze Rückmeldung.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
    },
    Vorinformation: {
      betreff: "Interesse an: {titel}",
      text: `Sehr geehrte Damen und Herren,

mit Interesse habe ich Ihre Vorinformation „{titel}“ gelesen.

Ich bin spezialisiert auf Entwässerungsgesuche und Grundstücksentwässerung (Entwässerungspläne, Berechnung nach DIN 1986-100, Überflutungsnachweis, Antragsunterlagen).

Gern nehme ich an der späteren Vergabe teil. Bitte berücksichtigen Sie mich, falls Sie Unternehmen zur Angebotsabgabe auffordern.

Bekanntmachung: {link}

Mit freundlichen Grüßen`,
    },
  },
};
