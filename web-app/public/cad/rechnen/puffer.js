// =====================================================================
//  TGA-CAD – Größe des Pufferspeichers an der Wärmepumpe
//  pufferGroesse({ kw, spreizung, sperrzeit, liter_kw, anzahl })  → { liter (je Speicher), noetig, mindest, rechenweg, meldungen }
//  Der größere Wert zählt: Faustwert in Litern je kW (Laufzeit, Abtauen) oder das Wasser, das eine Sperrzeit des Stromnetzes überbrückt.
//  Ungeprüft. Die Angabe des Herstellers geht immer vor.
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { komma as kz, meldung } from "./netz.js";

export function pufferGroesse({ kw, spreizung, sperrzeit, liter_kw, anzahl = 1 }, { werte = WERTE_STANDARD } = {}) {
  const P = werte.puffer, meldungen = [], rechenweg = [], l = liter_kw ?? P.liter_kw, h = sperrzeit ?? P.sperrzeit, r = { liter: null, noetig: null, mindest: null, kw, liter_kw: l, sperrzeit: h, rechenweg, meldungen };
  if (!(kw > 0)) { meldungen.push(meldung("fehler", "Für die Größe fehlt die Leistung. Bitte die Heizlasten der Räume oder die Leistung der Wärmepumpe eintragen.")); return r; }
  if (!(spreizung > 0)) { meldungen.push(meldung("fehler", "Die Spreizung muss größer als 0 sein.")); return r; }
  const lauf = kw * l, sperr = h > 0 ? kw * h * 1000 / (1.163 * spreizung) : 0; r.mindest = kw * P.mindest_kw / anzahl; r.noetig = Math.max(lauf, sperr, r.mindest * anzahl) / anzahl;
  rechenweg.push(`Laufzeit und Abtauen: ${kz(kw, 1)} kW × ${kz(l, 1)} l = ${kz(lauf, 0)} l`);
  if (h > 0) rechenweg.push(`Sperrzeit ${kz(h, 1)} h: ${kz(kw, 1)} kW × ${kz(h, 1)} h / (1,163 × ${kz(spreizung, 0)} K) = ${kz(sperr, 0)} l`);
  if (anzahl > 1) rechenweg.push(`Verteilt auf ${anzahl} Speicher: je ${kz(r.noetig, 0)} l`);
  const reihe = [...P.reihe].sort((a, b) => a - b); r.liter = reihe.find((x) => x >= r.noetig - 1e-6) || null;
  if (!r.liter) meldungen.push(meldung("fehler", `Nötig sind ${kz(r.noetig, 0)} l, der größte Speicher der Liste hat ${kz(reihe[reihe.length - 1], 0)} l. Bitte mehrere Speicher setzen oder den Inhalt von Hand eintragen.`));
  else rechenweg.push(`Gewählt: ${kz(r.liter, 0)} l, nächste handelsübliche Größe`);
  return r;
}
