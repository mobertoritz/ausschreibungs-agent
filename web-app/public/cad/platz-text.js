// TGA-CAD – was nach „Enge Stellen lösen“ (platzSchaffen in routing-3d.js) im Fenster steht, ohne Oberfläche
import { MEDIEN, geschoss as geschossVon } from "./modell.js";

// vorher = Mängel vor dem Lösen, erg aus platzSchaffen, neuBerechnet = Nennweiten sind neu gerechnet
export function platzText(p, vorher, erg, neuBerechnet = false) {
  const offen = erg.pruefung.meldungen.filter((m) => m.stufe === "fehler"), rest = offen.length, name = (gid) => (geschossVon(p, gid) || {}).name || "";
  const wo = erg.umwege.map((u) => `${name(u.geschoss)}: ${u.medien.map((m) => MEDIEN[m].name).join(", ")}`);
  const neu = wo.length && rest < vorher ? ` Neuer Weg in ${wo.join("; ")}.${neuBerechnet ? " Die Nennweiten sind dafür neu berechnet." : ""}` : "";
  if (!rest) return "Alle engen Stellen sind gelöst." + neu;
  const orte = [...new Set(offen.map((m) => m.geschoss))].map(name).filter(Boolean), zeit = erg.zeitUm ? "Die Suche hat nach knapp einer Minute aufgehört. " : "";
  const stand = rest < vorher ? `Von ${vorher} engen Stellen ${rest === 1 ? "bleibt eine" : `bleiben ${rest}`} übrig` : rest === 1 ? "Für die enge Stelle wurde kein besserer Weg gefunden" : `Für die ${rest} engen Stellen wurde kein besserer Weg gefunden`;
  return `${zeit}${stand}${orte.length ? ` (${orte.join(", ")})` : ""}.${neu} Das kannst du tun: Verschiebe einen Gegenstand oder Steigstrang in der Nähe um 10 bis 20 cm und verlege neu, zeichne die Leitung dort von Hand außen herum, oder plane in den Einstellungen einen höheren Fußbodenaufbau. Die Stellen stehen unten unter „Prüfung“, mit „In der Zeichnung zeigen“ springst du hin.`;
}
