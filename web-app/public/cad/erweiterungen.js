// =====================================================================
//  TGA-CAD – Knöpfe weiterer Bereiche in der Werkzeugleiste
//  Eintrag = { id, name, titel, datei }. Beim Klick wird das Modul geladen und dessen
//  Funktion oeffnen(cad) aufgerufen. Was cad kann, steht in web-app/CAD.md („Erweiterungen“).
//  Jeder Bereich trägt sich NUR unter seiner eigenen Überschrift ein (keine Konflikte beim Zusammenführen).
//  Erst eintragen, wenn der Bereich fertig ist: Es gibt keine Knöpfe ohne Funktion.
// =====================================================================
export const ERWEITERUNGEN = [];

// --- Grundriss einlesen ---


// --- Berechnen ---


// --- Leitungen automatisch führen ---
ERWEITERUNGEN.push({ id: "routing", name: "Leitungen verlegen", titel: "Leitungen automatisch verlegen und Gegenstände setzen", datei: "/cad/verlegen.js", groesse: [520, 900] });


// --- Schema erzeugen ---

