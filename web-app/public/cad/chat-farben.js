// =====================================================================
//  TGA-CAD – Chat: Räume und Leitungen nach Werten einfärben, Heizlast holen, Heizkreisliste zeigen
//    „Färbe die Räume nach Heizlast“ · „Färb die Leitungen nach Nennweite“ · „Farben wieder aus“ · „Hol die Heizlast aus dem Auftragsmanager“
// =====================================================================
import { NACH } from "./faerbung.js";

const WOERTER = [["raum_heizung", /reicht|reichen|ausreich|zu klein/], ["raum_stand", /stand der heizlast|aktuell|veraltet|herkunft/], ["raum_heizlast", /heizlast|wärmebedarf|watt/], ["raum_temperatur", /temperatur|warm|grad(?= |$)/],
  ["dn", /nennweite|durchmesser|(?:^| )dn(?= |$)|dimension|größe/], ["v", /geschwindigkeit/], ["r", /druckverlust/], ["gefaelle", /gefälle/], ["hoehe", /höhe/], ["stand", /berechnet/]];
/** „nach Heizlast“ → Schlüssel aus NACH, "" = aus, null = nicht verstanden */
export function faerbungNach(t) {
  const treffer = WOERTER.find(([, x]) => x.test(t)); if (treffer) return treffer[0];
  return /(?:^| )(?:aus|weg|normal|ausschalten|entfernen|zurück|keine)(?= |$)/.test(t) ? "" : null;
}
/** Satz (geglättet) → Befehl oder null */
export function farbenAus(t) {
  if (/(?:^| )(?:ein)?färb\S*|(?:^| )(?:einfärbung|farbig|farben)(?= |$)/.test(t)) { const nach = faerbungNach(t); return nach == null ? null : { tun: "einfaerben", nach }; }
  if (/heizkreisliste|liste (?:der |aller |mit den |für die )?heizkreise/.test(t)) return { tun: "fenster", id: "heizkreise" };
  if (/(?:^| )(?:hol|hole|holen|übernimm|übernehmen|aktualisier\S*|abgleich\S*|gleich) .*(?:heizlast|wärmebedarf)|heizlast\S* (?:aus dem auftragsmanager |vom auftragsmanager )?(?:holen|übernehmen|aktualisieren|abgleichen)|(?:schick|send|übertrag|gib)\S* .*(?:an|zur|in) (?:die |den )?(?:heizlast|auftragsmanager)/.test(t)) return { tun: "fenster", id: "heizlast" };
  return null;
}
export const faerbungText = (nach) => (nach ? `Eingefärbt: ${NACH[nach].replace(/^Räume: /, "Räume nach ")}. Die Legende steht rechts im Reiter „Layer“.`.replace("nach Reicht die Heizung?", "danach, ob die Heizung reicht") : "Die Farben sind wieder normal.");
