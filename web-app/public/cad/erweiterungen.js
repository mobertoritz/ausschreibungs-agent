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


// --- Handskizze übernehmen ---
ERWEITERUNGEN.push({ id: "skizze", name: "Handskizze übernehmen", titel: "Foto von einem ausgedruckten Grundriss laden und das von Hand Eingezeichnete ins Modell übernehmen", datei: "/cad/skizze.js", groesse: [1320, 880] });


// --- IFC-Gebäude laden ---
ERWEITERUNGEN.push({ id: "ifc_einlesen", name: "IFC-Gebäude laden", titel: "IFC- oder Revit-Datei vom Architekten öffnen: Geschosse, Wände, Fenster, Türen und Räume übernehmen", datei: "/cad/ifc-fenster.js", groesse: [1320, 880] });


// --- Ganzes Haus ---
ERWEITERUNGEN.push({ id: "ganzes_haus", name: "Ganzes Haus", titel: "Aus dem Gebäude die ganze Haustechnik vorschlagen: Gegenstände, Schächte, Leitungen, Berechnung, Schema und Pläne", datei: "/cad/ganzes-haus-fenster.js", groesse: [640, 940] });


// --- Heizlast ---
ERWEITERUNGEN.push({ id: "heizlast", name: "Heizlast", titel: "Gebäude an den Auftragsmanager senden, Wärmebedarf je Raum holen, Räume einfärben und Heizkörper auslegen", datei: "/cad/heizlast-fenster.js", groesse: [980, 900] });


// --- Berechnen ---
ERWEITERUNGEN.push({ id: "berechnen", name: "Berechnen", titel: "Rohre, Heizung und Fußbodenheizung berechnen und Dimensionen eintragen", datei: "/cad/berechnen.js", groesse: [900, 860] });


// --- Heizkreisliste ---
ERWEITERUNGEN.push({ id: "heizkreise", name: "Heizkreise", titel: "Heizkreisliste je Verteiler der Fußbodenheizung: Länge, Abstand und Durchfluss, als PDF oder Excel", datei: "/cad/heizkreis-fenster.js", groesse: [900, 860] });


// --- Leitungen automatisch führen ---
ERWEITERUNGEN.push({ id: "routing", name: "Leitungen verlegen", titel: "Leitungen automatisch verlegen und Gegenstände setzen", datei: "/cad/verlegen.js", groesse: [520, 900] });


// --- Schema erzeugen ---
ERWEITERUNGEN.push({ id: "schema", name: "Schema Abwasser", titel: "Strangschema Abwasser erzeugen oder zeichnen", datei: "/cad/schema.js", groesse: [1500, 900] });
ERWEITERUNGEN.push({ id: "schema_tw", name: "Schema Trinkwasser", titel: "Strangschema Trinkwasser aus dem Grundriss: kalt, warm, Zirkulation, Nennweiten und Wandscheiben", datei: "/cad/schema-tw.js", groesse: [1500, 900] });


// --- Durchbrüche ---
ERWEITERUNGEN.push({ id: "durchbrueche", name: "Durchbrüche", titel: "Durchbrüche in Wänden und Decken und Wandschlitze finden, Stand führen und als Liste ausgeben", datei: "/cad/durchbrueche-fenster.js", groesse: [980, 860] });


// --- Mengen für Ausschreibungen ---
ERWEITERUNGEN.push({ id: "mengen", name: "Mengen", titel: "Leistungsverzeichnis aus der Zeichnung: Positionen mit Menge und Text, als GAEB-Datei oder Excel", datei: "/cad/mengen-fenster.js", groesse: [1080, 880] });


// --- Wandansichten ---
ERWEITERUNGEN.push({ id: "wandansicht", name: "Wandansichten", titel: "Wände eines Bads oder einer Küche von vorn, mit Achsmaßen und Anschlusshöhen, als PDF oder DXF", datei: "/cad/wandansicht-fenster.js", groesse: [1320, 900] });


// --- Schnitt ---
ERWEITERUNGEN.push({ id: "schnitt", name: "Schnitt", titel: "Schnitt durchs Haus mit Leitungen auf ihrer echten Höhe, als PDF oder DXF", datei: "/cad/schnitt-fenster.js", groesse: [1320, 900] });


// --- Pläne und Beschriftungsstile ---
ERWEITERUNGEN.push({ id: "plaene", name: "Pläne", titel: "Pläne mit Blatt und Maßstab anlegen, Beschriftungsstile je Maßstab, PDF und DXF", datei: "/cad/plaene.js", groesse: [1320, 880] });
