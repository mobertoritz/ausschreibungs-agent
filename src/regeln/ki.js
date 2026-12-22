// =====================================================================
//  KI-VORSORTIERUNG – was die KI über dich wissen muss.
//  Die KI (Cloudflare Workers AI) liest jeden Treffer und gibt ihm
//  ein Fachgebiet, eine Note von 1 bis 5 und einen Satz Begründung.
//  Die festen Punkte-Regeln bleiben, die KI ist eine zweite Meinung.
//
//  Ändern: einfach Claude sagen, was die KI falsch einschätzt.
//  Oder hier die Sätze in "passt" / "passtNicht" ergänzen.
// =====================================================================

export const KI = {
  // Modell bei Cloudflare Workers AI (kostenlos bis 10.000 "Neuronen" am Tag,
  // ein Treffer braucht etwa 60, also rund 150 Treffer pro Tag gratis)
  modell: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",

  // Höchstens so viele Treffer pro Lauf bewerten (der Rest kommt am nächsten Tag dran)
  maxProLauf: 120,

  // Wer du bist und was du anbietest (das liest die KI vor jedem Treffer)
  wer: `Moritz („Mo“), freiberuflicher technischer Systemplaner aus Wermelskirchen (NRW), Marken „BIM und CAD“ (bimundcad.de) und heizlast-profi.de. Arbeitet als Einzelperson für Planungsbüros, Generalunternehmer, Wohnungsunternehmen und Privatleute, gern remote in ganz Deutschland, vor Ort am liebsten NRW (Bergisches Land, Köln, Düsseldorf, Ruhrgebiet).`,

  fachgebiete: {
    bim: "BIM-Datenarbeit als Zuarbeit: Attribute in BIM-Modellen ein- und auslesen (IFC, Revit), Positionsnummern, Ortskennzeichnung (OKS), Raumbücher, Datenprüfung nach AIA/BAP, Bestandsmodelle, Mengen und Listen aus Modellen. Referenz: Leuchten-Datenpflege für den BLB NRW.",
    heizlast: "Raumweise Heizlastberechnung nach DIN EN 12831 aus Grundrissen (Bestand und Neubau, Wärmepumpen), außerdem komplette TGA-Planung nach HOAI LPH 1–9 für Heizung, Lüftung, Sanitär.",
    entwaesserung: "Entwässerungsgesuche/Entwässerungsanträge für Gebäude und Grundstücke: Grundstücksentwässerung nach DIN 1986-100 und DIN EN 12056, Überflutungs- und Rückhaltenachweis, Versickerung (DWA-A 138), Entwässerungspläne für den Bauantrag. Sein lukrativstes Geschäft.",
  },

  // Das passt gut (hohe Note)
  passt: [
    "Planungsbüros (TGA, HLS, Architektur, Ingenieurbüro), die einen Auftrag gewonnen haben, in dem Heizlast, TGA, Entwässerung eines Gebäudes oder BIM-Modellierung/-Daten vorkommt: Sie brauchen oft einen Zuarbeiter.",
    "Heizungsbauer (SHK-Betriebe), die einen Heizungs- oder Wärmepumpen-Auftrag für ein Gebäude gewonnen haben: Sie brauchen oft Heizlastberechnung und hydraulischen Abgleich (fachgebiet heizlast).",
    "Generalunternehmer, die ein Gebäude schlüsselfertig planen und bauen: Sie geben TGA-Planung, Modelle und Bestandsunterlagen oft nach außen (fachgebiet bim).",
    "Hochbau-Projekte: Wohnungsbau, Schulen, Kitas, Verwaltung, Sanierung von Gebäuden.",
    "Stellenanzeigen von Planungsbüros oder Generalunternehmern, die technische Zeichner, TGA-Planer, BIM-Modellierer oder Systemplaner suchen: Wer Personal sucht, hat Arbeit für einen Freiberufler.",
    "Auftraggeber oder Büro in NRW ist ein Plus, aber kein Muss (Arbeit geht auch remote).",
  ],

  // Das passt nicht (niedrige Note)
  passtNicht: [
    "Reine Bau-, Liefer- oder Montageleistungen (andere Handwerke, Tiefbau, Material, Wartung, Reinigung), außer Heizungsbauer und Generalunternehmer wie oben beschrieben.",
    "Tiefbau und Siedlungswasserwirtschaft: Kanalnetz, Regenüberlaufbecken (RÜB), Kläranlage, Straßenentwässerung, Generalentwässerungsplan einer Gemeinde. Das ist keine Grundstücksentwässerung.",
    "BIM-Management, BIM-Gesamtkoordination oder Projektsteuerung als Hauptleistung (Mo will diese Rolle nicht übernehmen; Datenarbeit für so ein Projekt passt aber).",
    "Gutachten, Vermessung, Tragwerksplanung, Brandschutz, Elektro-/Fernmeldetechnik ohne Bezug zu Mos Leistungen.",
    "Stellenanzeigen von Personalvermittlern, Behörden, Hochschulen oder für Bauleiter, Monteure, Handwerker, Vertrieb.",
  ],

  // Noten-Skala, wie die KI sie verwenden soll
  noten: {
    5: "passt genau, sofort ansprechen",
    4: "passt gut, ansprechen lohnt sich",
    3: "vielleicht, kurz selbst prüfen",
    2: "eher nicht",
    1: "passt nicht",
  },
};
