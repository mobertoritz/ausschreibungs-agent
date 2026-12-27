// =====================================================================
//  TGA-CAD – Jeder Knopf aus Leiste und Menü auch im Chat
//    „Erstelle ein PDF“ · „Speicher das als IFC“ · „Materialliste“ · „Zeichne eine Kaltwasserleitung“ · „Bemaß das zur Wand“
//  KNOEPFE: Name des FreeCAD-Befehls (freecad-tga/tga/befehle.py, ohne „TGA_“) → { name, muster, auswahl: es muss etwas angeklickt sein }
//  ANDERS:  Knöpfe, für die es einen eigenen Chat-Befehl gibt. test/cad-chat-knoepfe.test.mjs meldet jeden Knopf, der in beiden fehlt.
// =====================================================================
const AUSGABE = /(?:^| )(?:export\S*|speicher\S*|ausgeb\S*|ausgabe|gib|erstell\S*|mach\S*|schreib\S*|erzeug\S*|brauche?|will|als)(?= |$)/;
export const KNOEPFE = {
  PDF: { name: "PDF-Plan", muster: /(?:^| )(?:pdf\S*|(?:aus)?druck(?:e|en|t)?)(?= |$)/ },
  DXF: { name: "DXF für AutoCAD", muster: /(?:^| )(?:dxf|dwg|autocad)\S*(?= |$)/, dazu: AUSGABE },
  IFC: { name: "IFC für Revit und Co.", muster: /(?:^| )(?:ifc|revit)\S*(?= |$)/, dazu: AUSGABE },
  Material: { name: "Materialliste", muster: /materiallist|stücklist|materialauszug|bestelllist/ },
  Raumbuch: { name: "Raumbuch", muster: /raumb[uü]ch/ },
  Uebertragen: { name: "Geschoss übertragen", muster: /geschoss übertragen|übertrag\S* .*geschoss|planung übernehmen/ },
  Neu: { name: "Neues Projekt", muster: /(?:^| )(?:neues|leeres) projekt|projekt anlegen/ },
  Beispiel: { name: "Beispielhaus öffnen", muster: /beispiel(?:haus|projekt|gebäude)/ },
  Verbinden: { name: "Auftragsmanager", muster: /auftragsmanager/ },
  KiZugang: { name: "KI-Zugang", muster: /ki-? ?zugang|zugangscode/ },
  Werkzeuge: { name: "Werkzeuge als Fenster", muster: /werkzeugfenster|werkzeuge (?:als|im) fenster|werkzeugleiste|knöpfe (?:als|im) fenster/ },
  Tafel: { name: "Zeichentafel", muster: /(?:zeichen|seiten)tafel|(?:^| )tafel(?= |$)/ },
  Sprechen: { name: "Sprechen", muster: /mikrofon|mikro(?= |$)|(?:^| )(?:zuhören|sprechen|hör (?:mir )?zu)(?= |$)/ },
  Griffe: { name: "Punkte ziehen", muster: /punkte? (?:ziehen|verschieben|bearbeiten)|griffe?(?= |$)/, auswahl: true },
  Teilen: { name: "Leitung teilen", muster: /(?:^| )(?:teil|teile|teilen|trenn|trenne|auftrennen)(?= |$).*(?:leitung|rohr)|(?:leitung|rohr)\S* .*(?:teilen|auftrennen|trennen)(?= |$)/ },
  Umgehen: { name: "Leitung kreuzen", muster: /(?:leitung|rohr)\S* (?:kreuzen|umgehen)|(?:^| )(?:kreuz|kreuze|umgeh|umgehe) .*(?:leitung|rohr)|überbogen/ },
  Gleiche: { name: "Gleiche auswählen", muster: /(?:^| )gleichen?(?: \S+)? (?:auswählen|markieren|wählen)|(?:wähl|markier)\S* .*(?:^| )gleichen?(?= |$)/, auswahl: true },
  MassWand: { name: "Maß zur Wand", muster: /maß\S* (?:bis )?(?:zur|zu den|an die) w[aä]nd|(?:bemaß|vermaß)\S* .*w[aä]nd|w[aä]nd\S* (?:bemaßen|vermaßen)/, auswahl: true },
};
export const ANDERS = { Plan: "ansicht", DreiD: "ansicht", Hoeher: "ansicht", Tiefer: "ansicht", Beschriften: "beschriften", Massketten: "masse", Verschieben: "verschieben", Kopieren: "kopieren", Drehen: "drehen", Spiegeln: "spiegeln", AutoVerbinden: "verlegen", Chat: "" };

// Zeichenwerkzeuge aus der Tafel: Der Chat startet sie, geklickt wird im Plan
export const ZEICHNEN = {
  leitung: { name: "Leitung zeichnen", muster: /\S*(?:leitung|rohr)/, hilfe: "Klick die Punkte im Plan an, Eingabetaste oder Doppelklick beendet." },
  strang: { name: "Steigstrang setzen", muster: /\S*strang/, hilfe: "Klick im Plan auf die Stelle." },
  raum: { name: "Raum zeichnen", muster: /(?:raum|zimmer)/, hilfe: "Klick die Ecken des Raums an." },
  bereich: { name: "Schacht oder Bereich zeichnen", muster: /(?:\S*schacht|\S*bereich)/, hilfe: "Klick die Ecken an." },
  text: { name: "Text setzen", muster: /(?:text|notiz|beschriftung)/, hilfe: "Klick auf die Stelle für den Text." },
  mass: { name: "Maß setzen", muster: /(?:maß|maßlinie|maßkette)/, hilfe: "Klick die Punkte an, zwischen denen gemessen wird." },
};

/** Satz (geglättet) → { tun: "knopf" | "zeichnen", … } oder null */
export function knopfAus(t, { medien } = {}) {
  if (/(?:^| )(?:lösch\S*|entfern\S*|lade|lad|laden|einlesen|importier\S*|blend\S*)(?= |$)/.test(t)) return null;
  const m = t.match(/^(?:zeichne?|zeichnen|zieh|ziehe|setz|setze|schreib|schreibe) (?:mir )?(?:von hand )?(?:eine?n?|die|den|das) (?:neue[nrs]? )?(\S+)(?: von hand| selbst)?$/) || t.match(/^(\S+) (?:selbst |von hand )?zeichnen$/);
  if (m) for (const [id, z] of Object.entries(ZEICHNEN)) if (new RegExp(`^(?:${z.muster.source})$`).test(m[1])) return { tun: "zeichnen", werkzeug: id, ...(id === "leitung" && medien ? { medium: medien[0] } : {}) };
  for (const [id, k] of Object.entries(KNOEPFE)) if (k.muster.test(t) && (!k.dazu || k.dazu.test(t))) return { tun: "knopf", id };
  return null;
}
