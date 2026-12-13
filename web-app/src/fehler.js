// =====================================================================
//  Fehler mit HTTP-Status: Eingabe- und Prüffehler sind Sache des Nutzers (400/404/409),
//  nicht des Servers (500). So bleibt die Browser-Konsole bei normalen Hinweisen
//  ("Bitte zuerst die Steuernummer eintragen") sauber und echte Fehler fallen auf.
// =====================================================================

export class NutzerFehler extends Error {
  constructor(text, status = 400) { super(text); this.name = "NutzerFehler"; this.status = status; }
}
export const nichtGefunden = (was = "Eintrag") => new NutzerFehler(`${was} nicht gefunden.`, 404);

// Status für einen beliebigen Fehler. Fehler mit .status behalten ihn.
// Ein schlichtes `new Error("…")` aus unserem eigenen Code ist fast immer eine deutsche Meldung an Mo
// (fehlende Angabe, falscher Zustand) → 400. Programmfehler (TypeError, ReferenceError …),
// Datenbank- und Verbindungsfehler bleiben 500 bzw. 502.
export function fehlerStatus(e) {
  if (e && Number.isInteger(e.status) && e.status >= 400 && e.status < 600) return e.status;
  if (!e || e.constructor !== Error) return 500;
  const t = String(e.message || "");
  if (/D1_|SQLITE|no such (table|column)|internal error|Network connection lost/i.test(t)) return 500;
  if (/SMTP|IMAP|Verbindung (zum|zur)|timed? ?out|ECONN|HTTP 5\d\d/i.test(t)) return 502;
  if (/nicht gefunden/i.test(t)) return 404;
  if (/schon (festgeschrieben|gesendet)|bereits/i.test(t)) return 409;
  return 400;
}
