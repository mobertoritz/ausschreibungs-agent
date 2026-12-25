import fs from "node:fs";
// Alles hier ist frei erfunden: Kunden, Firmen, Adressen, Telefonnummern, Ausschreibungen. Nur die Ortsnamen gibt es wirklich.
import { unterlagenErkennen } from "../../src/anfragen.js";

const T = (id, art, fachgebiet, titel, auftraggeber, ort, punkte, gefunden, mehr = {}) => ({
  id: `${fachgebiet}|demo:${id}`, bereich: fachgebiet === "heizlast" ? "heizlast" : "bim", fachgebiet, art, titel, auftraggeber, ort, punkte, top: punkte >= 8, gefunden,
  frist: "", gewinner: "", cpv: [], quelle: art === "Stellenanzeige" ? "Jobbörse" : "oeffentlichevergabe.de", link: "https://beispiel.example/bekanntmachung/" + id,
  gruende: [], beschreibung: "", entwurf: null, ...mehr });
const zuschlag = (gewinner, gewinnerStrasse, gewinnerOrt, gewinnerTel, mehr = {}) => ({ gewinner, gewinnerStrasse, gewinnerOrt, gewinnerTel, gewinnerLand: "DEU", ...mehr });

export const TREFFER = [
  T("1", "Zuschlag", "bim", "Neubau Gesamtschule Nord: Fachplanung Technische Ausrüstung mit BIM", "Stadt Düsseldorf", "40210 Düsseldorf", 11, "2026-12-09",
    { ...zuschlag("TGA-Planung Morgenrot GmbH", "Beispielallee 12", "40210 Düsseldorf", "0211 000 100"), gruende: ["bim", "technische ausrüstung", "NRW (düsseldorf)"],
      beschreibung: "Fachplanung Heizung, Lüftung, Sanitär für den Neubau einer fünfzügigen Gesamtschule. Die Planung erfolgt modellbasiert nach den Auftraggeber-Informationsanforderungen (AIA). Bauteile sind mit Attributen und Ortskennzeichnung zu übergeben." }),
  T("2", "Zuschlag", "entwaesserung", "Erweiterung Feuerwache Süd: Grundstücksentwässerung", "Stadt Wuppertal", "42103 Wuppertal", 9, "2026-12-09",
    { ...zuschlag("Ingenieurbüro Quellgrund", "Musterstraße 4", "42103 Wuppertal", "0202 000 200"), gruende: ["entwässerung", "1986-100", "NRW (wuppertal)"],
      beschreibung: "Planung der Grundstücksentwässerung einschließlich Rückhaltung und Überflutungsnachweis." }),
  T("3", "Zuschlag", "heizlast", "Sanierung Wohnanlage Lindenhof: Heizungsplanung und hydraulischer Abgleich", "Wohnbau Beispiel eG", "51373 Leverkusen", 8, "2026-12-08",
    { ...zuschlag("Haustechnik Sonnenfeld GmbH", "Am Beispielpark 7", "51373 Leverkusen", "0214 000 300"), gruende: ["heizlast", "hydraulischer abgleich"],
      beschreibung: "Austausch der Wärmeerzeuger in sechs Mehrfamilienhäusern, raumweise Heizlast und hydraulischer Abgleich." }),
  T("4", "Stellenanzeige", "bim", "Technischer Systemplaner TGA (m/w/d) mit Revit", "Planwerk Rheinland GmbH", "50667 Köln", 9, "2026-12-09",
    { kontaktTel: "0221 000 400", mail: "bewerbung@planwerk.example", veroeffentlicht: "2026-12-04", gruende: ["revit", "systemplaner", "NRW (köln)"],
      beschreibung: "Zur Verstärkung unseres Teams suchen wir ab sofort Unterstützung beim Zeichnen von TGA-Plänen und bei der Pflege von Bauteildaten im Modell." }),
  T("5", "Stellenanzeige", "entwaesserung", "Bauzeichner Tiefbau / Entwässerung (m/w/d)", "Ingenieurgesellschaft Talblick mbH", "58095 Hagen", 7, "2026-12-07",
    { kontaktTel: "02331 000 500", veroeffentlicht: "2026-12-01", gruende: ["entwässerung", "bauzeichner"], beschreibung: "Erstellung von Entwässerungsplänen und Lageplänen in CAD." }),
  T("6", "Zuschlag", "bim", "Umbau Finanzamt: Pflege der Bauteildaten im BIM-Modell", "Bau- und Liegenschaftsbetrieb Beispiel", "44135 Dortmund", 10, "2026-12-07",
    { ...zuschlag("Büro Modellraum PartG mbB", "Werkhof 3", "44135 Dortmund", "0231 000 600"), gruende: ["bim", "attribute", "NRW (dortmund)"], beschreibung: "Übernahme der Ortskennzeichnung und Positionsnummern in das Fachmodell." }),
  T("7", "Zuschlag", "heizlast", "Lieferung und Montage von Heizkörpern, Grundschule West", "Gemeinde Musterdorf", "48143 Münster", 4, "2026-12-04",
    { ...zuschlag("Wärme Meier Montage GmbH", "Industrieweg 9", "48143 Münster", "0251 000 700"), gruende: ["heizkörper"], beschreibung: "Reine Bauleistung: Demontage alter und Montage neuer Heizkörper." }),
  T("8", "Zuschlag", "entwaesserung", "Neubau Kindertagesstätte Regenbogen: Entwässerungsgesuch und Regenrückhaltung", "Kita-Träger Beispiel e. V.", "45127 Essen", 8, "2026-12-03",
    { ...zuschlag("Architekturbüro Weitblick", "Kanalstraße 21", "45127 Essen", "0201 000 800"), gruende: ["entwässerungsgesuch"], beschreibung: "Objektplanung einschließlich Entwässerungsgesuch." }),
  T("9", "Stellenanzeige", "heizlast", "Projektleiter Versorgungstechnik (m/w/d)", "Energieplanung Hafen GmbH", "20095 Hamburg", 6, "2026-12-02",
    { kontaktTel: "040 000 900", veroeffentlicht: "2026-11-28", gruende: ["versorgungstechnik"], beschreibung: "Leitung von Projekten der Versorgungstechnik, Heizlast- und Kühllastberechnungen." }),
];

// Note, Begründung und Einstieg, wie sie die KI zu einem Treffer schreibt
const NOTEN = {
  "Neubau Gesamtschule Nord": ["bim", 5, "Modellbasierte TGA-Planung mit Attributen und Ortskennzeichnung, genau die Zuarbeit, die angeboten wird.", "Bei modellbasierten Schulprojekten fallen viele Stunden für Attribute und Ortskennzeichnung an. Genau diese Datenpflege übernehme ich als Zuarbeit für Planungsbüros."],
  "Erweiterung Feuerwache": ["entwaesserung", 5, "Grundstücksentwässerung mit Überflutungsnachweis passt direkt zum Fachgebiet.", "Für Grundstücksentwässerungen erstelle ich Pläne, Bemessung und Überflutungsnachweis als Zuarbeit."],
  "Sanierung Wohnanlage": ["heizlast", 4, "Für sechs Mehrfamilienhäuser wird eine raumweise Heizlast gebraucht.", "Bei sechs Häusern mit raumweiser Heizlast kann ich Ihnen die Berechnung komplett abnehmen."],
  "Technischer Systemplaner": ["bim", 4, "Gesucht wird Hilfe beim Zeichnen von TGA-Plänen, das geht auch als freie Mitarbeit.", "Sie suchen Unterstützung beim Zeichnen von TGA-Plänen in Revit. Das übernehme ich gern als freier Mitarbeiter, bis die Stelle besetzt ist."],
  "Bauzeichner Tiefbau": ["entwaesserung", 4, "Entwässerungspläne in CAD passen gut, die Stelle könnte durch Zuarbeit überbrückt werden.", "Entwässerungs- und Lagepläne zeichne ich als Zuarbeit für Planungsbüros."],
  "Umbau Finanzamt": ["bim", 5, "Ortskennzeichnung und Positionsnummern sind die Kernleistung.", "Positionsnummern und Ortskennzeichnung im Fachmodell übernehme ich als Zuarbeit."],
  "Lieferung und Montage": ["keins", 1, "Reine Bauleistung ohne Planung.", ""],
  "Neubau Kindertagesstätte": ["entwaesserung", 4, "Das Architekturbüro braucht ein Entwässerungsgesuch, das meist vergeben wird.", "Für Architekturbüros erstelle ich das Entwässerungsgesuch komplett, von den Plänen bis zum Nachweis."],
  "Projektleiter Versorgungstechnik": ["heizlast", 2, "Gesucht wird eine Führungskraft, keine Zuarbeit.", ""],
};

const kiZuTreffer = (text) => {
  const t = Object.entries(NOTEN).find(([k]) => text.includes(k));
  const [fachgebiet, note, begruendung, einstieg] = t ? t[1] : ["keins", 2, "Passt nur am Rand.", ""];
  return { fachgebiet, note, begruendung, einstieg };
};

// Vorprüfung einer Kundenmail: Was da ist, erkennt derselbe feste Code wie in der App. Zusammenfassung und Antworttext sind nachgestellt.
const pflichtAus = (system) => (system.split("PFLICHT-UNTERLAGEN")[1] || "").split("\n\n")[0].split("\n").slice(1).map((x) => x.replace(/^- /, "")).filter(Boolean);
function kiZuMail(system, frage) {
  const signatur = (system.split("SIGNATUR (genau so ans Ende der Antwort):\n")[1] || "").split("\n\nAUFGABE")[0];
  const betreff = (frage.match(/^Betreff: (.*)$/m) || [])[1] || "", name = ((frage.match(/^Von: (.*?) </m) || [])[1] || "").trim();
  const anhaenge = ((frage.match(/^Anhänge: (.*)$/m) || [])[1] || "").split(", ").filter((x) => x && x !== "keine"), text = frage.split("\nText:\n")[1] || "";
  const re = "Re: " + betreff.replace(/^(Re: ?)+/i, "");
  if (/Leads|Newsletter|Google Platz 1/i.test(text)) return { art: "werbung", passt: "nein", grund: "Werbung", zusammenfassung: "Eine Agentur bietet Werbeleistungen an.", angaben: {}, unterlagen: [], antwort_betreff: "", antwort_text: "" };
  if (/info@bimundcad/.test(system)) return {
    art: "anfrage", passt: "ja", grund: "Entwässerungsgesuch für ein Einfamilienhaus, passt zum Angebot.",
    zusammenfassung: "Ein Architekturbüro braucht ein Entwässerungsgesuch für ein Einfamilienhaus in Essen.",
    angaben: { leistungsart: "entwaesserung", projekt: "Neubau Einfamilienhaus", gebaeudetyp: "Einfamilienhaus", plz: "45127", ort: "Essen", umfang: "Entwässerungsgesuch", termin: "Mitte Januar" },
    unterlagen: [["Grundrisse und Schnitte", "vorhanden"], ["Lageplan", "vorhanden"], ["Ort des Grundstücks (Gemeinde)", "vorhanden"], ["Dachflächen und befestigte Flächen (Größe und Belag, z. B. aus dem Lageplan)", "fehlt"]].map(([n, status]) => ({ name: n, status })),
    rueckfragen: ["Gibt es eine Einleitbeschränkung der Stadt?"], antwort_betreff: re,
    antwort_text: `Guten Tag ${name},\n\nvielen Dank für Ihre Anfrage. Grundrisse, Schnitte und Lageplan sind angekommen.\n\nFür das Angebot brauche ich noch:\n- Größe und Belag der Dachflächen und der befestigten Flächen\n\nEin Entwässerungsgesuch für ein Einfamilienhaus kostet ab 750 € und ist 5 Werktage nach den vollständigen Unterlagen fertig.\n\n${signatur}` };
  const unterlagen = unterlagenErkennen({ text, anhaenge }, pflichtAus(system), {}).map(({ name: n, status }) => ({ name: n, status }));
  const fehlt = unterlagen.filter((u) => u.status !== "vorhanden").map((u) => "- " + u.name), haus = /Mehrfamilienhaus/i.test(text) ? "Mehrfamilienhaus" : "Einfamilienhaus";
  const preis = /was kostet|preis/i.test(text) ? "\n\nZum Preis: Für ein Einfamilienhaus gilt ein Festpreis ab 199 €. Sie erhalten immer zuerst ein verbindliches Angebot." : "";
  return {
    art: /^Re:/i.test(betreff) ? "nachtrag" : "anfrage", passt: "ja", grund: "Wohnhaus in Deutschland, raumweise Heizlast gewünscht.",
    zusammenfassung: `Möchte eine Heizlastberechnung für ein ${haus}${/Wärmepumpe/.test(text) ? ", geplant ist eine Wärmepumpe" : ""}.`,
    angaben: { gebaeudetyp: haus, daemmung: /gedämmt|saniert/.test(text) ? "teilsaniert" : "unbekannt", anlass: /Wärmepumpe/.test(text) ? "Wärmepumpe" : "Heizungstausch", leistungsart: "heizlast" },
    unterlagen, rueckfragen: [], antwort_betreff: re,
    antwort_text: `Guten Tag ${name},\n\nvielen Dank für Ihre Anfrage.${fehlt.length ? `\n\nDamit ich starten kann, fehlt mir noch:\n${fehlt.join("\n")}` : " Ihre Unterlagen sind angekommen und vollständig."}${preis}\n\n${signatur}` };
}

export function KI_ANTWORT(modell, e) {
  const m = e.messages, letzte = m[m.length - 1].content;
  if (Array.isArray(letzte)) return { response: { ...HAUS_ERFASSUNG, geschosse: [HAUS_ERFASSUNG.geschosse[0]] } }; // kostenlose Bilderkennung
  if (/sortierst Ausschreibungs-Treffer/.test(m[0].content)) return { response: kiZuTreffer(letzte) };
  return { response: kiZuMail(m[0].content, letzte) };
}

// OpenStreetMap: erfundene Betriebe rund um den Standort
const O = (id, lat, lon, tags) => ({ type: "node", id, lat, lon, tags });
export function OSM(abfrage) {
  const a = decodeURIComponent(abfrage);
  if (/engineer/.test(a)) return { elements: [
    O(1, 51.2, 7.05, { name: "Haustechnik-Büro Eichenhain", office: "engineer", description: "Haustechnik", "addr:street": "Eichenweg", "addr:housenumber": "2", "addr:postcode": "42697", "addr:city": "Solingen", phone: "0212 000 110" }),
    O(2, 51.25, 7.15, { name: "Architekten Blauhaus", office: "architect", "addr:street": "Talweg", "addr:housenumber": "18", "addr:postcode": "42103", "addr:city": "Wuppertal", phone: "0202 000 120" }),
    O(3, 51.03, 7.0, { name: "TGA-Studio Birkenau", office: "engineer", description: "TGA", "addr:street": "Birkenallee", "addr:housenumber": "5", "addr:postcode": "51373", "addr:city": "Leverkusen", phone: "0214 000 130" })] };
  return { elements: [
    O(11, 51.18, 7.09, { name: "Heizung Sanitär Ahorn GmbH", craft: "hvac", "addr:street": "Ahornstraße", "addr:housenumber": "11", "addr:postcode": "42651", "addr:city": "Solingen", phone: "0212 000 210", website: "https://ahorn.example" }),
    O(12, 51.22, 6.8, { name: "Wärmewerk Rhein", craft: "heating_engineer", "addr:street": "Uferweg", "addr:housenumber": "3", "addr:postcode": "40210", "addr:city": "Düsseldorf", phone: "0211 000 220" }),
    O(13, 51.26, 7.16, { name: "Bad und Heizung Tannenberg", craft: "plumber;hvac", "addr:street": "Tannenweg", "addr:housenumber": "40", "addr:postcode": "42103", "addr:city": "Wuppertal", phone: "0202 000 230" }),
    O(14, 50.94, 6.96, { name: "Energieberatung Domblick", office: "energy_supplier", "addr:street": "Beispielgasse", "addr:housenumber": "1", "addr:postcode": "50667", "addr:city": "Köln", phone: "0221 000 240" })] };
}

// Was die nachgestellte KI aus dem Musterplan abliest: das erfundene Haus aus public/heizlast-test (7 Räume, ein Geschoss)
const PLAN = JSON.parse(fs.readFileSync(new URL("../../public/heizlast-test/wahrheit.json", import.meta.url), "utf8"));
const zahl = (x) => String(x).replace(".", ",");
const oeffnung = (f) => ({ breite: f.breite, hoehe: f.hoehe, anzahl: 1, beschriftung: `${zahl(f.breite)}/${zahl(f.hoehe)}`, quelle: "bemassung", unsicher: null });
const INNEN = { Bad: [["Schlafen", 2.2], ["HWR", 3.755], ["WC", 1.955]], Schlafen: [["Flur", 3.9], ["Bad", 2.2]], Küche: [["Flur", 3.2], ["Wohnen/Essen", 3.5]] };
export const HAUS_ERFASSUNG = {
  massstab: "1:100", nordpfeil_vorhanden: true, plan_hinweise: "Außenwände 36,5 cm Mauerwerk, Innenwände 11,5 cm, Keller unbeheizt.",
  geschosse: [{ name: "EG", lage: "erdgeschoss", raumhoehe: PLAN.raumhoehe, raeume: PLAN.raeume.map((r) => ({
    name: r.name, nummer: null, nutzung: r.nutzung, beheizt: true, flaeche_plan: r.flaeche, laenge: r.laenge, breite: r.breite, hoehe: null, rechteckig: true, dachschraege: false,
    unsicher: r.name === "HWR" ? "Raumbreite schlecht lesbar (1,625 oder 1,825)" : null,
    aussenwaende: r.aussen.map((a) => ({ richtung: a, laenge: /[NS]/.test(a) ? r.laenge : r.breite, laenge_quelle: "bemassung", fenster: r.fenster.filter((f) => f.richtung === a).map(oeffnung), tueren: r.tueren.filter((f) => f.richtung === a).map(oeffnung) })),
    nachbarn: (INNEN[r.name] || []).map(([raum_name, wandlaenge]) => ({ art: "raum", raum_name, wandlaenge })),
  })) }],
  unklarheiten: ["Kein Schnitt vorhanden: Raumhöhe aus den Raumstempeln übernommen."],
};
