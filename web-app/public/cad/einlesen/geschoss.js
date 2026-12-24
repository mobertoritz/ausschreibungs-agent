// Welches Geschoss zeigt der Plan? Aus Dateiname und Texten („2. Obergeschoss“, „OG2“, „KG“), abgestimmt auf die Geschosse im Projekt.
import { runden } from "./geometrie.js";
const DECKE = 0.3, HOEHE = 2.5, DACH = 100; // DACH: Rang des Dachgeschosses, liegt immer über allen Obergeschossen

// Rang im Haus: -1 Keller, 0 Erdgeschoss, 1 … Obergeschosse. genau: Nummer stand dabei
export function rangAusText(t) {
  const s = ` ${String(t || "").replace(/\.\w{3,4}$/, "").replace(/_/g, " ")} `, nr = (wort) => { const m = s.match(new RegExp(`(?:^|\\D)(\\d)\\s*\\.?\\s*${wort}(?![a-zäöü])`, "i")) || s.match(new RegExp(`(?<![a-zäöü])${wort}\\s*[-.]?\\s*(\\d)(?!\\d)`, "i")); return m ? +m[1] : 0; };
  const hat = (wort) => new RegExp(`(?<![a-zäöü])(${wort})(?![a-zäöü])`, "i").test(s);
  const og = nr("(?:obergeschoss|og)"), ug = nr("(?:untergeschoss|kellergeschoss|ug)");
  if (og) return { rang: og, genau: true };
  if (ug) return { rang: -ug, genau: true };
  if (hat("kellergeschoss|untergeschoss|ug") || /(?<![a-zäöü\d]\s?)kg(?![a-zäöü]|\s*\d)/i.test(s)) return { rang: -1 };
  if (hat("dachgeschoss|dg")) return { rang: DACH };
  if (hat("obergeschoss|og")) return { rang: 1 };
  if (hat("erdgeschoss|eg")) return { rang: 0 };
  return null;
}
const benannt = (r, einzeln) => r === DACH ? ["Dachgeschoss", "DG"] : r === 0 ? ["Erdgeschoss", "EG"] : r > 0 ? (r === 1 && einzeln ? ["Obergeschoss", "OG"] : [`${r}. Obergeschoss`, `${r}. OG`]) : r === -1 ? ["Kellergeschoss", "KG"] : [`${-r}. Untergeschoss`, `${-r}. UG`];
const rangVon = (g) => (rangAusText(g.name) || rangAusText(g.kurz) || { rang: g.z < -0.5 ? -1 : g.z < 1 ? 0 : 1 }).rang;
const belegt = (p, g) => p.elemente.some((e) => e.typ === "wand" && e.geschoss === g.id);
const ersetzen = (g) => ({ name: g.name, kurz: g.kurz, z: g.z, hoehe: null, ziel: g.id });

function neu(l, rang, einzeln) {
  const [name, kurz] = benannt(rang, einzeln), unter = l.filter((g) => rangVon(g) < rang).sort((a, b) => b.z - a.z)[0], ueber = l.filter((g) => rangVon(g) > rang).sort((a, b) => a.z - b.z)[0];
  // direkt über dem Geschoss darunter; Keller hängt unter dem Geschoss darüber; fehlt der Nachbar, normale Geschosshöhe annehmen
  const z = rang === 0 ? 0 : rang < 0 ? (ueber ? ueber.z : 0) - 2.6 : unter ? unter.z + (unter.hoehe || HOEHE) + DECKE + (rang === DACH ? 0 : (rang - rangVon(unter) - 1) * (HOEHE + DECKE)) : Math.min(rang, 9) * (HOEHE + DECKE);
  return { name, kurz, z: runden(z, 2), hoehe: null };
}

// name = Dateiname, texte = [{ text, h }] aus dem Plan. Liefert { name, kurz, z, hoehe, ziel? }, ziel = vorhandenes Geschoss ersetzen
export function geschossWahl(projekt, name = "", texte = []) {
  const p = projekt || { geschosse: [], elemente: [] }, l = p.geschosse || [];
  const f = rangAusText(name.replace(/keller(?!g)/i, "KG")) || [...texte].sort((a, b) => (b.h || 0) - (a.h || 0)).map((t) => rangAusText(t.text)).find(Boolean);
  const gelesen = (p.hintergrund || []).find((h) => name && h.name === name && l.some((g) => g.id === h.geschoss)); // dieselbe Datei noch einmal
  if (gelesen) return ersetzen(l.find((g) => g.id === gelesen.geschoss));
  if (f) {
    const da = l.find((g) => rangVon(g) === f.rang);
    if (!da) return neu(l, f.rang, !f.genau);
    if (f.genau || f.rang < 1 || f.rang === DACH || !belegt(p, da)) return ersetzen(da);
  } else {
    const leer = l.find((g) => !belegt(p, g));
    if (leer) return ersetzen(leer);
    if (!l.length) return neu(l, 0);
  }
  // Nur „Obergeschoss“ ohne Nummer oder gar kein Hinweis: das nächste darüber, nie ein schon eingelesenes überschreiben
  return neu(l, Math.max(0, ...l.map(rangVon).filter((r) => r !== DACH)) + 1);
}
// „neues Geschoss“ von Hand gewählt: immer das nächste oben drauf
export const neuesGeschoss = (projekt) => { const l = (projekt && projekt.geschosse) || []; return l.length ? neu(l, Math.max(0, ...l.map(rangVon).filter((r) => r !== DACH)) + 1) : neu(l, 0); };
