// =====================================================================
//  Was will der Kunde mit dieser Mail? (fester Code, ohne KI)
//
//  Nach dem Angebot und nach der Lieferung schreiben Kunden nicht nur Unterlagen: Sie sagen zu oder ab, wollen den
//  Preis verhandeln, stornieren, melden einen Fehler, haben schon überwiesen oder ändern ihr Vorhaben.
//  Hier wird das erkannt. Daraus entstehen
//   - Hinweise für Mo (Freigaben und Anfragen), z. B. „Kunde will den Auftrag zurückziehen“
//   - ein passender Antwort-Entwurf statt „Ihre Unterlagen sind vollständig“
//  Ein Hinweis ändert nichts von selbst. Preis, Storno und Reklamation entscheidet Mo.
// =====================================================================
import { antwortDeuten, klareAbsage, neuerTeil } from "./autopilot.js";

const FEHLER_WORT = /falsch|fehlerhaft|\bfehler\b|stimm(?:t|en)\s+(?:\S+\s+){0,3}nicht|nicht\s+(?:stimmen|korrekt|richtig)|kann\s+nicht\s+sein|viel\s+zu\s+(?:hoch|niedrig|klein|gro(?:ß|ss))/i;
const REGELN = {
  storno: (s) => (/\bwiderruf(?!s(?:belehrung|recht|formular|frist))\w*|\bwiderrufe\b|\bstorn(?!orechnung)\w*/i.test(s) && !/rechnung|\bwird\s+nicht\b/i.test(s))
    || /\bauftrag\b.{0,50}(?:zur(?:ü|ue)ckzieh|zur(?:ü|ue)cknehm|k(?:ü|ue)ndig|abbrech)|(?:ziehe|nehme|k(?:ü|ue)ndige|breche)\w*\b.{0,40}\bauftrag\b/i.test(s),
  loeschen: (s) => /\bdaten\b.{0,60}\b(?:ge)?l(?:ö|oe)sch|\bl(?:ö|oe)sch\w*.{0,50}\bdaten\b|\bdsgvo\b|\bauskunft\b.{0,40}\bdaten\b/i.test(s),
  rechnung: (s) => /rechnung/i.test(s) && /falsch|korrigier|umschreib|ändern|aendern|geändert|auf\s+(?:die|den|meine[nr]?|unsere[nr]?)\s+(?:firma|namen|frau|mann|gmbh)|andere\s+(?:anschrift|adresse)|rechnungs(?:adresse|anschrift)|neu\s+ausstell|storn/i.test(s),
  beschwerde: (s) => /beschwer|unzufrieden|entt(?:ä|ae)usch|reklam|geld\s+zur(?:ü|ue)ck|nachbesser|rechtsanwalt|\banwalt\b/i.test(s)
    || (FEHLER_WORT.test(s) && /ergebnis|berechnung|bericht|heizlast|fl(?:ä|ae)che|\bwerte?\b|raum|zimmer|\bkw\b|watt|u-wert/i.test(s)),
  bezahlt: (s) => /(?:überwiesen|ueberwiesen|bezahlt|beglichen|(?:überweisung|zahlung)\b.{0,30}(?:raus|veranlasst|angewiesen|unterwegs))/i.test(s)
    && !/\b(?:noch\s+nicht|nicht|kann|wann|werde[nt]?|wird|sobald|wenn)\b/i.test(s),
  aenderung: (s) => /\b(?:hat|haben|ist|sind)\b.{0,60}\bge(?:ä|ae)ndert|(?:ä|ae)nder(?:t|n)\s+sich|\b(?:ä|ae)nderung(?:en)?\b|umgeplant|\bneue[rns]?\s+(?:plan|pl(?:ä|ae)ne|grundriss)|(?:aktuelle|korrigierte|(?:ü|ue)berarbeitete)[rns]?\s+(?:plan|pl(?:ä|ae)ne|grundriss)|(?:haben|wollen|möchten|werden)\s+(?:uns\s+)?(?:nun|jetzt|doch|inzwischen)\b.{0,60}(?:fenster|d(?:ä|ae)mm|heizung|fu(?:ß|ss)boden|anbau|ausbau|dach|raum)|\bdoch\s+(?:noch\s+)?(?:gedämmt|ausgebaut|beheizt|dreifach|neue\s+fenster)/i.test(s),
  preis: (s) => /\brabatt|nachlass|skonto|\bg(?:ü|ue)nstiger|entgegenkommen|(?:am|beim|zum)\s+preis\b.{0,40}(?:machen|möglich|drin|etwas|was)|preislich/i.test(s),
  rueckruf: (s) => /\br(?:ü|ue)ckruf|zur(?:ü|ue)ckrufen|rufen\s+sie\s+(?:mich|uns|bitte|gerne?|doch|kurz)|(?:mich|uns)\s+(?:bitte\s+|kurz\s+|mal\s+)*an(?:zu)?rufen|(?:telefonieren|telefonat|telefonisch\s+(?:sprechen|kl(?:ä|ae)ren|besprechen|erreich))/i.test(s),
  eilig: (s) => /\beil(?:ig|t)\b|\bdringend\b|schnellstm(?:ö|oe)glich|so\s+schnell\s+wie\s+m(?:ö|oe)glich|\basap\b|\bexpress\b/i.test(s)
    || (/\bbis\s+(?:sp(?:ä|ae)testens\s+)?(?:heute|morgen|(?:ü|ue)bermorgen|(?:n(?:ä|ae)chsten?\s+|kommenden?\s+)?(?:montag|dienstag|mittwoch|donnerstag|freitag|woche)|ende\s+(?:der|n(?:ä|ae)chster)\s+woche|(?:zum\s+)?\d{1,2}\.\s?(?:\d{1,2}\.|januar|februar|m(?:ä|ae)rz|april|mai|juni|juli|august|september|oktober|november|dezember))/i.test(s)
      && /brauch|ben(?:ö|oe)tig|m(?:ö|oe)glich|fertig|vorliegen|frist|haben/i.test(s) && !/schick|reiche|sende|liefere/i.test(s)),
  mehrere: (s) => /\b(?:zwei|beide[nr]?|drei|vier|f(?:ü|ue)nf|sechs|mehrere[nr]?|[2-9]|\d{2})\s+(?:\S+\s+)?(?:h(?:ä|ae)user[n]?|geb(?:ä|ae)ude[n]?|objekte[n]?|einfamilienh(?:ä|ae)user[n]?|heizlast(?:en|berechnungen)|bauvorhaben)\b/i.test(s),
  anbau: (s) => /\banbau\b|\bangebaut\b|aufgestockt|aufstockung/i.test(s) && !/kein(?:en)?\s+anbau/i.test(s),
  ausland: (s) => /(?:ö|oe)sterreich\b|\bschweiz\b|\bwien\b|\bz(?:ü|ue)rich\b|\binnsbruck\b|\bsalzburg\b|\bliechtenstein\b|\bluxemburg\b|\bs(?:ü|ue)dtirol\b|\b(?:A|CH)-\d{4}\b/i.test(s),
};

const HINWEIS = {
  storno: "Kunde will den Auftrag zurückziehen oder widerrufen. Erst klären, dann weiterarbeiten.",
  loeschen: "Kunde will, dass seine Daten gelöscht werden, oder fragt danach (Frist: ein Monat). Geht unter ⋮ → Datenschutz.",
  rechnung: "Kunde möchte die Rechnung geändert haben. Eine festgeschriebene Rechnung erst stornieren, dann neu schreiben.",
  beschwerde: "Kunde bemängelt das Ergebnis. Bitte zuerst selbst ansehen.",
  bezahlt: "Kunde schreibt, dass er schon bezahlt hat. Bitte Konto prüfen.",
  aenderung: "Am Gebäude oder an den Plänen hat sich etwas geändert. Bitte prüfen, ob neu gerechnet werden muss.",
  preis: "Kunde möchte über den Preis sprechen. Den Preis entscheidest du.",
  rueckruf: "Kunde bittet um einen Anruf.",
  eilig: "Kunde hat es eilig oder nennt einen Termin. Bitte prüfen, ob das zu schaffen ist.",
  mehrere: "Kunde schreibt von mehreren Häusern. Bitte Anzahl und Preis im Angebot prüfen.",
  ausland: "Das Haus steht vermutlich nicht in Deutschland. Die Berechnung gilt nur für deutsche Klimadaten.",
  anbau: "Das Haus hat einen Anbau oder eine Aufstockung. Baujahr und Dämmung können je Teil verschieden sein.",
  absage: "Klingt nach einer Absage.",
};

const saetze = (t) => String(t).split(/(?<=[.!?;])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

// Alle erkannten Anliegen einer Mail, z. B. ["bezahlt", "rueckruf"]
export function anliegenErkennen(text) {
  const t = neuerTeil(text), l = saetze(t);
  const aus = Object.entries(REGELN).filter(([, pruefe]) => l.some(pruefe)).map(([id]) => id);
  if (!aus.includes("storno") && klareAbsage(text)) aus.push("absage");
  if (!aus.length && t.length < 300 && !t.includes("?") && /\bdank|\bperfekt\b|\bsuper\b|\bprima\b|\btop\b|\bklasse\b|hat\s+(?:alles\s+)?geklappt/i.test(t)) aus.push("danke");
  return aus;
}

// Hinweise für Mo. geliefert/beauftragt: Vor dem Ergebnis ist „alte Fenster wurden geändert“ keine Änderung, sondern eine Angabe
export function hinweiseFuer(text, { beauftragt = false, geliefert = false } = {}) {
  return anliegenErkennen(text)
    .filter((id) => HINWEIS[id] && (geliefert || !["beschwerde", "bezahlt", "rechnung"].includes(id)) && (beauftragt || geliefert || !["aenderung", "storno"].includes(id)) && !(id === "anbau" && geliefert))
    .map((id) => ({ id, text: HINWEIS[id] }));
}

export const PLATZHALTER = "[hier antworten]";

// Absätze für den Antwort-Entwurf ("" = normale Antwort über Unterlagen). lage: "" | "angebot" | "beauftragt" | "geliefert"
// Der Entwurf sagt nie etwas zu, was Mo entscheiden muss. Dort steht der Platzhalter, und die App sendet nicht, solange er drinsteht.
export function anliegenText(text, { lage = "", fragt = false } = {}) {
  const an = new Set(anliegenErkennen(text));
  const fertig = lage === "geliefert", auftrag = fertig || lage === "beauftragt";
  const frage = fragt ? `\n\nZu Ihrer Frage: ${PLATZHALTER}` : "";
  if (an.has("loeschen")) return "ich habe Ihre Nachricht zu Ihren Daten erhalten und kümmere mich darum. Sie bekommen eine Bestätigung, sobald es erledigt ist. Unterlagen, die ich gesetzlich aufbewahren muss (zum Beispiel Rechnungen), bleiben bis zum Ende der Frist gespeichert.";
  if (auftrag && an.has("storno")) return `Ihre Nachricht, dass Sie den Auftrag zurückziehen möchten, habe ich erhalten.\n\n${PLATZHALTER}`;
  if (!auftrag && an.has("absage")) return "vielen Dank für die kurze Rückmeldung. Ich schließe Ihre Anfrage damit ab. Falls Sie später doch eine Heizlastberechnung brauchen, melden Sie sich gern.";
  if (fertig && an.has("rechnung")) return `vielen Dank für den Hinweis zur Rechnung. Ich prüfe das und schicke Ihnen bei Bedarf eine korrigierte Rechnung.${frage}`;
  if (fertig && an.has("beschwerde")) return "vielen Dank für Ihre offene Rückmeldung. Ich sehe mir die genannten Punkte in der Berechnung genau an und melde mich dann bei Ihnen.";
  if (fertig && an.has("bezahlt")) return `vielen Dank für die Info. Ich prüfe den Zahlungseingang. Ist der Betrag da, müssen Sie nichts weiter tun.${frage}`;
  if (fertig && an.has("aenderung")) return `vielen Dank für die Information. Ich prüfe, was sich dadurch an der Berechnung ändert, und melde mich dann bei Ihnen.${frage}`;
  if (!auftrag && an.has("preis")) return `vielen Dank für Ihre Rückmeldung.\n\nZum Preis: ${PLATZHALTER}`;
  if (fertig && an.has("danke")) return "vielen Dank für Ihre Rückmeldung, das freut mich. Bei Fragen melden Sie sich gern.";
  if (fertig) return fragt ? `vielen Dank für Ihre Nachricht.${frage}` : "vielen Dank für Ihre Nachricht. Ich sehe sie mir an und melde mich.";
  return "";
}

// Hat der Kunde in dieser Mail zugesagt? (nur nach dem Angebot gefragt)
export const sagtZu = (text) => antwortDeuten(text) === "zusage";

// Ersatz-Prüfung ohne KI: eindeutige Werbung nicht als Anfrage anlegen (mindestens zwei Werbe-Merkmale, nichts vom Bau)
const WERBUNG = [/\bseo\b|suchmaschinen/i, /platz\s*1|seite\s*1\s+bei\s+google|top-?ranking/i, /newsletter|abmelden|abbestellen|unsubscribe/i, /\bleads?\b|neukunden|mehr\s+kunden|reichweite/i,
  /ihre\s+(?:website|webseite|homepage)/i, /backlink|gastbeitrag/i, /jetzt\s+(?:buchen|sichern|testen)|kostenlose[ns]?\s+(?:demo|erstgespräch|testphase)/i];
export function istWerbung(betreff, text) {
  const t = `${betreff || ""}\n${text || ""}`.replace(/heizlast-?profi(?:\.de)?/gi, "");
  if (/heizlast|grundriss|baujahr|wohnfl|w(?:ä|ae)rmepumpe|einfamilienhaus|sanier/i.test(t)) return false;
  return WERBUNG.filter((re) => re.test(t)).length >= 2;
}
