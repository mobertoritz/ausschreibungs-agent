// =====================================================================
//  Anschreiben an Firmen, die der Agent über Vergabeportale findet (Mail-Entwurf „Anfrage-Entwurf“)
//  Wie eine Initiativbewerbung: allgemein fragen, ob grundsätzlich Interesse an Zuarbeit besteht.
//  Kein Glückwunsch, kein Bezug auf das Bauvorhaben oder den gewonnenen Auftrag, das ist nur Info für die App.
//  Einzige Stelle für diese Texte: Der Agent (src/regeln/*.js) und die App (/api/alles) nutzen beide diese Datei.
// =====================================================================
const brief = (wobei, was) => `Sehr geehrte Damen und Herren,

ich bin technischer Zeichner und Systemplaner und melde mich initiativ bei Ihnen: Haben Sie grundsätzlich Interesse an Zuarbeit bei ${wobei}?

${was}

Wenn das für Sie interessant ist, freue ich mich über eine kurze Rückmeldung, gern auch telefonisch. Ein konkretes Projekt muss es dafür noch nicht geben.

Mit freundlichen Grüßen`;

export const ANSCHREIBEN = {
  heizlast: {
    betreff: "Zuarbeit bei Heizlastberechnungen: Haben Sie Interesse?",
    text: brief("Heizlastberechnungen", "Ich erstelle raumweise Heizlastberechnungen nach DIN EN 12831 auf Basis von Grundrissen, für Neubau und Bestand, inklusive der Daten für Wärmeerzeuger-Auslegung und hydraulischen Abgleich. Auch größere Gebäude mit vielen Räumen und Wohneinheiten übernehme ich gern, damit Ihr Team sich auf die eigentliche Planung konzentrieren kann."),
  },
  bim: {
    betreff: "Zuarbeit bei BIM-Datenarbeit: Haben Sie Interesse?",
    text: brief("der Datenarbeit in BIM-Modellen", "Ich pflege Attribute in BIM-Modellen und lese sie aus, vergebe Positionsnummern, trage Ortskennzeichnung (OKS) und Anlagenkennzeichnung ein und bereite Bestandsdaten auf. Zuletzt habe ich das unter anderem für den BLB NRW gemacht (Leuchten mit Positionsnummern und OKS)."),
  },
  entwaesserung: {
    betreff: "Zuarbeit bei Entwässerungsgesuchen: Haben Sie Interesse?",
    text: brief("Entwässerungsgesuchen", "Ich erstelle Entwässerungsgesuche und Grundstücksentwässerungsplanungen: Entwässerungspläne, Berechnungen nach DIN 1986-100 inklusive Überflutungsnachweis sowie die Antragsunterlagen für die Stadtentwässerung, termintreu und in Ihrem CAD- oder BIM-Standard."),
  },
};

const WEB = { heizlast: "heizlast-profi.de", bim: "BIM und CAD · bimundcad.de", entwaesserung: "BIM und CAD · bimundcad.de" };

// Name, Anschrift und Telefon untereinander (f = Firmendaten aus firmaLaden)
export const absenderBlock = (f, web = "") => [f.name, [f.strasse, f.ort].filter(Boolean).join(", "), f.tel ? "Tel. " + f.tel : "", web].filter(Boolean).join("\n");

// Treffer für die Anzeige aufbereiten. Früher gespeicherte Entwürfe (mit Glückwunsch, ohne Absender)
// liegen noch in der Datenbank, deshalb passiert das beim Laden und nicht nur beim Agenten.
export function trefferAnschreiben(t, f) {
  const aus = { ...t };
  if (t.art === "Zuschlag") {
    const v = ANSCHREIBEN[t.fachgebiet];
    if (t.entwurf && v) aus.entwurf = { an: t.entwurf.an || "", betreff: v.betreff, text: `${v.text}\n${absenderBlock(f, WEB[t.fachgebiet])}` };
    // Der KI-Einstieg für Zuschläge bezog sich immer auf das gewonnene Projekt
    if (t.ki && t.ki.einstieg) aus.ki = { ...t.ki, einstieg: "" };
  } else if (t.entwurf) {
    const text = String(t.entwurf.text || "").replace("DEIN NAME", [f.name, [f.strasse, f.ort].filter(Boolean).join(", ")].filter(Boolean).join("\n"))
      .replace("DEINE TELEFONNUMMER", "Tel. " + f.tel);
    aus.entwurf = { ...t.entwurf, text };
  }
  return aus;
}
