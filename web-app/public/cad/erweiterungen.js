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
ERWEITERUNGEN.push({ id: "berechnen", name: "Berechnen", titel: "Rohre, Heizung und Fußbodenheizung berechnen und Dimensionen eintragen", datei: "/cad/berechnen.js", groesse: [900, 860] });


// --- Leitungen automatisch führen ---
ERWEITERUNGEN.push({ id: "routing", name: "Leitungen verlegen", titel: "Leitungen automatisch verlegen und Gegenstände setzen", datei: "/cad/verlegen.js", groesse: [520, 900] });


// --- Schema erzeugen ---
ERWEITERUNGEN.push({ id: "schema", name: "Schema", titel: "Strangschema Abwasser erzeugen oder zeichnen", datei: "/cad/schema.js", groesse: [1500, 900] });


// --- Pläne und Beschriftungsstile ---
ERWEITERUNGEN.push({ id: "plaene", name: "Pläne", titel: "Pläne mit Blatt und Maßstab anlegen, Beschriftungsstile je Maßstab, PDF und DXF", datei: "/cad/plaene.js", groesse: [1320, 880] });
