// TGA-CAD – Woher die Heizlast eines Raums kommt. Eigene kleine Datei, damit der Raumstempel (szene.js) sie ohne den Rest der Verbindung lesen kann.
// Aufbau von raum.heizlastQuelle und einstellungen.heizlast: siehe heizlast-verbindung.js
export const verbindung = (p) => ({ projekt: "", name: "", nord: ((p.einstellungen || {}).ifc || {}).nord ?? null, gesendet: null, ...((p.einstellungen || {}).heizlast || {}) });
/** Herkunft, solange sie zu diesem Raum und zum verbundenen Heizlast-Projekt gehört, sonst null */
export const quelle = (p, r) => { const q = r.heizlastQuelle; return q && q.el === r.id && q.projekt === verbindung(p).projekt ? q : null; };
/** Text für den Raumstempel: „850 W“, nach einer Änderung im Auftragsmanager „850 W (neu 920 W)“ */
export function heizlastText(p, r) {
  if (!r.heizlast) return ""; const q = quelle(p, r), n = q && q.neu && q.wert === r.heizlast ? q.neu : null;
  return Math.round(r.heizlast) + " W" + (n ? (n.wert !== q.wert ? ` (neu ${Math.round(n.wert)} W)` : ` (neu ${String(n.temperatur).replace(".", ",")} °C)`) : "");
}
