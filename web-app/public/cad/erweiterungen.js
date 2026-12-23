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
ERWEITERUNGEN.push({ id: "berechnen", name: "Berechnen", titel: "Rohre, Heizung und Fußbodenheizung berechnen und Dimensionen eintragen", datei: "/cad/berechnen.js", groesse: [900, 860] });


// --- Leitungen automatisch führen ---


// --- Schema erzeugen ---
ERWEITERUNGEN.push({ id: "schema", name: "Schema", titel: "Strangschema Abwasser erzeugen oder zeichnen", datei: "/cad/schema.js", groesse: [1500, 900] });
