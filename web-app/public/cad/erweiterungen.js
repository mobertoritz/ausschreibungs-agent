// =====================================================================
//  TGA-CAD – Knöpfe weiterer Bereiche in der Werkzeugleiste
//  Eintrag = { id, name, titel, datei }. Beim Klick wird das Modul geladen und dessen
//  Funktion oeffnen(cad) aufgerufen. Was cad kann, steht in web-app/CAD.md („Erweiterungen“).
//  Jeder Bereich trägt sich NUR unter seiner eigenen Überschrift ein (keine Konflikte beim Zusammenführen).
//  Erst eintragen, wenn der Bereich fertig ist: Es gibt keine Knöpfe ohne Funktion.
// =====================================================================
export const ERWEITERUNGEN = [];

// --- Grundriss einlesen ---
ERWEITERUNGEN.push({ id: "einlesen", name: "Grundriss einlesen", titel: "DWG, PDF oder Scan öffnen und daraus das Gebäude erzeugen", datei: "/cad/einlesen.js", groesse: [1280, 860] });


// --- Berechnen ---


// --- Leitungen automatisch führen ---


// --- Schema erzeugen ---

