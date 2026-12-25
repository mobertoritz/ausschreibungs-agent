// =====================================================================
//  TGA-CAD – Dicke der Rohrdämmung je nach Rohr und Lage (Rechenkern, ohne Oberfläche)
//
//  Warme Leitungen (Heizung, Warmwasser, Zirkulation) nach Anlage 8 des Gebäudegesetzes, kaltes Trinkwasser nach DIN 1988-200.
//  Die Zahlen stammen aus frei zugänglichen Internetseiten und sind NICHT mit der Norm abgeglichen:
//    http://www.bosy-online.de/Waermedaemmung.htm
//    http://www.bosy-online.de/Daemmung_von_Trinkwasserleitungen.htm
//
//  Lagen: "boden"     im Fußboden zwischen beheizten Geschossen
//         "bodenkalt" im Fußboden über Keller oder Erdreich
//         "wand"      in der Vorwand oder vor der Wand im beheizten Raum
//         "decke"     unter der Decke
//         "schacht"   Steigstrang
//         "keller"    irgendwo im Keller
// =====================================================================
import { MEDIEN } from "./modell.js";

// Alle Maße in m
export const DAEMMUNG = {
  warm: [[0.022, 0.02], [0.035, 0.03]], // bis zu diesem Innendurchmesser → Dicke, darüber so dick wie das Rohr innen weit ist
  warmMax: 0.1,
  beheizt: 0.009, // warme Leitung im beheizten Bereich: vorgeschrieben sind im Fußboden 6 mm, 9 mm ist die nächste übliche Dicke
  kalt: 0.009,
  kaltEng: 0.013, // neben warmen Leitungen: Schacht, unter der Decke
};
const VOLL = new Set(["bodenkalt", "decke", "schacht", "keller"]);

/** Dicke in m für ein Rohr. Nennweite und Innendurchmesser sind fast gleich, es zählt die Nennweite. */
export function daemmungNach(medium, dn, lage) {
  const gewerk = MEDIEN[medium].gewerk;
  if (gewerk === "trinkwasser" && medium === "twk") return lage === "schacht" || lage === "decke" ? DAEMMUNG.kaltEng : DAEMMUNG.kalt;
  if (gewerk !== "trinkwasser" && gewerk !== "heizung") return 0;
  if (!VOLL.has(lage) && medium !== "twz") return DAEMMUNG.beheizt; // Zirkulation ist immer warm und braucht überall die volle Dicke
  const innen = (dn || 15) / 1000, stufe = DAEMMUNG.warm.find(([bis]) => innen <= bis);
  return stufe ? stufe[1] : Math.min(innen, DAEMMUNG.warmMax);
}

/** Dicke nach den Einstellungen des Projekts: von selbst nach Rohr und Lage oder überall gleich */
export function daemmungVon(regeln, medium, dn, lage) {
  const r = regeln && regeln[MEDIEN[medium].gewerk]; if (!r) return 0;
  return r.daemmart === "auto" ? daemmungNach(medium, dn, lage) : r.daemmung || 0;
}

/** Wo sich Leitungen kreuzen und in Durchbrüchen reicht die halbe Dicke, dünner als im beheizten Raum wird es dabei nicht */
export const daemmungEng = (d) => Math.max(d / 2, Math.min(d, DAEMMUNG.beheizt));
