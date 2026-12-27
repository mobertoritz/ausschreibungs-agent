// =====================================================================
//  Heizlast – Gebäude aus dem CAD (Fenster „Heizlast“ im TGA-CAD, public/cad/heizlast-verbindung.js)
//
//  Das CAD schickt nach jeder Änderung das ganze Gebäude. Was im Auftragsmanager schon geprüft oder
//  nachgetragen wurde, soll dabei nicht verloren gehen: Neu aufgebaut werden nur Räume, die sich im CAD
//  wirklich geändert haben. Verglichen wird das neue Gebäude mit dem, was das CAD beim letzten Mal
//  geschickt hat, nicht mit dem bearbeiteten Stand. Jeder Raum trägt dafür die Kennung aus dem CAD (cad_id).
// =====================================================================
import { entwurfAusErfassung } from "./erfassen.js";

const BLEIBT = ["theta_int", "n_min"]; // Vorgaben zur Rechnung, hängen nicht an Wänden und Fenstern

// Was den Raum ausmacht, als Text. Kennungen und Namen zählen nicht: Wer einen Raum umbenennt, ändert seine Heizlast nicht
function gestalt(raeume) {
  const cad = new Map(raeume.map((r) => [r.id, r.cad_id || r.id]));
  return new Map(raeume.map(({ id, name, geschoss, theta_int, bauteile, ...r }) => [r.cad_id, JSON.stringify([r, bauteile.map(({ id: _, bezeichnung, raum, ...b }) => ({ ...b, ...(raum ? { raum: cad.get(raum) } : {}) }))])]));
}
const hatKennung = (roh) => !!roh && (roh.geschosse || []).some((g) => (g.raeume || []).some((r) => r.cad_id));

// neu = Räume aus dem Entwurf, bereits mit den alten Kennungen (kennungenBehalten). vorher = Räume im Projekt, altRoh = zuletzt geschickte Erfassung.
// → { raeume, geaendert (etwas für die Rechnung), cad: { neu, geaendert, gleich, entfallen } mit Raumnamen }
export function cadZusammenfuehren(neu, vorher, altRoh, gebaeude) {
  const alt = hatKennung(altRoh) ? gestalt(entwurfAusErfassung(altRoh, gebaeude).raeume) : new Map(), jetzt = gestalt(neu), da = new Map(vorher.map((r) => [r.id, r]));
  const cad = { neu: [], geaendert: [], gleich: [], entfallen: [] };
  const raeume = neu.map((r) => {
    const v = da.get(r.id);
    if (!v) { cad.neu.push(r.name); return r; }
    const temperatur = r.theta_int != null && r.theta_int !== v.theta_int;
    if (r.cad_id && alt.has(r.cad_id) && alt.get(r.cad_id) === jetzt.get(r.cad_id)) {
      cad[temperatur ? "geaendert" : "gleich"].push(r.name);
      return { ...v, name: r.name, geschoss: r.geschoss, cad_id: r.cad_id, ...(temperatur ? { theta_int: r.theta_int } : {}) };
    }
    cad.geaendert.push(r.name);
    return { ...Object.fromEntries(BLEIBT.filter((k) => v[k] != null).map((k) => [k, v[k]])), ...r };
  });
  // Räume, die es nur im Auftragsmanager gibt: von Hand ergänzte bleiben, im CAD gelöschte fallen weg
  const drin = new Set(raeume.map((r) => r.id));
  for (const v of vorher) if (!drin.has(v.id)) { if (alt.size && !v.cad_id) raeume.push(v); else cad.entfallen.push(v.name); }
  return { raeume, geaendert: !!(cad.neu.length || cad.geaendert.length || cad.entfallen.length), cad };
}
