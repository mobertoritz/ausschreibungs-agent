// =====================================================================
//  TGA-CAD – Alle übrigen Felder aus dem Fenster „Eigenschaften“ auch im Chat (reines JS)
//    „Hersteller Grundfos“ · „Schutzabstand 3 m“ · „Raumnummer 1.04“ · „Innenwände 12 cm dick“ · „Einbau in der Vorwand“ · „Der Strang heißt SW 2“
//  Die häufigen Felder (Größe, Leistung, Nennweite …) haben eigene Sätze in chat-saetze.js. Hier steht der Rest:
//  FELDER: Schlüssel aus eigenschaften.js → Wörter im Satz. Der Wert kommt je nach Art des Feldes als Zahl, Auswahl oder Text aus dem Satz.
//  test/cad-chat-felder.test.mjs meldet jedes neue Feld, das weder hier noch in EIGENEN steht.
// =====================================================================
const L = (w) => new RegExp(`(?:^| )(?:${w})(?= |$)`);
export const FELDER = {
  "werte.norm": L("normleistung"), "werte.exponent": L("(?:heizkörper)?exponent"), "werte.saeulen": L("säulen?|\\d ?säulig\\S*|säuler"), glieder: L("glieder[n]?"), "werte.dn": L("anschlussweite|anschlussgröße|anschluss dn"),
  "werte.bodenabstand": L("bodenabstand|abstand zum (?:fuß)?boden"), "werte.wandabstand": L("wandabstand"), "werte.form": L("form"), "werte.kurz": L("kurzzeichen"),
  "werte.du": L("anschlusswert\\S*|du-wert"), "werte.vr_k": L("kaltwasserbedarf|kaltwassermenge|durchfluss kalt"), "werte.vr_w": L("warmwasserbedarf|warmwassermenge|durchfluss warm"), "werte.kreise": L("(?:anzahl )?heizkreise"), "werte.flaeche": L("angeschlossene\\S* fläche|dachfläche|regenfläche"), "werte.schutzabstand": L("schutzabstand"),
  einbauWahl: L("einbau|einbauen|eingebaut|vorwand|wandschlitz|schlitz"), ohneScheiben: L("wandscheiben?"), strang: L("strangname|\\S*strang (?:.* )?(?:heißt|heißen|umbenennen)|(?:be|um)?nenn\\S* .*strang"), pfeil: L("strang\\S* (?:beginnt|endet|durchgehend|geht)|strangverlauf|pfeil"), von: L("unterkante .*strang\\S*|\\S*strang\\S* .*unterkante"), bis: L("oberkante .*strang\\S*|\\S*strang\\S* .*oberkante"),
  nr: L("raumnummer|raum-nr|zimmernummer"), dicke: L("wandstärke|wanddicke|dick|dicke"), art: L("außenwand|außenwände|innenwand|innenwände|bauart|röhrenheizkörper|plattenheizkörper"), text: L("textinhalt|text|beschriftung (?:ändern|soll)"),
};
/** Diese Felder haben einen eigenen Befehl oder eigene Sätze */
export const EIGENEN = ["breite", "tiefe", "hoehe", "bruestung", "werte.hoehe", "werte.typ", "werte.leistung", "werte.inhalt", "werte.liter", "werte.anschlussart", "spiegel", "z", "drehung", "rohrart", "dn", "gefaelle", "fest", "temperatur", "heizlast", "name"];
// Freie Angaben: hier zählt der Satz, wie er geschrieben wurde
const ANGABEN = ["Hersteller", "Bezeichnung", "Artikelnummer", "Bemerkung", "System", "Druckstufe", "Dämmung", "Aufbau", "Brandschutz"];
const SETZEN = /(?:^| )(?:mach\S*|setz\S*|stell\S*|trag\S*|trage|änder\S*|ist|sind|soll|sollen|heißt|hat|haben|auf|gib|nenn\S*|benenn\S*|eintragen|schreib\S*|=)(?= |$)/;
const sauber = (x) => x.replace(/^[\s:=„“"]+|[\s.!„“"]+$/g, "").replace(/^(?:auf|ist|soll|heißt|heißen|in|um in|mit|sei|sein|bitte)\s+/i, "").replace(/\s+(?:ein|eintragen|heißen|sein|um|setzen)$/i, "").replace(/^[„“"]+|[„“"]+$/g, "").trim().slice(0, 200);

/** Satz → [{ feld, satz, von? }] oder null. t = geglättet, roh = wie geschrieben */
export function feldAus(t, roh, { auswahl, w }) {
  const text = String(roh || t).trim();
  for (const n of ANGABEN) { const m = text.match(new RegExp(`(?:^|\\s)${n}\\b(.*)$`, "i")); if (!m) continue; const wert = sauber(m[1].replace(/^\s+(?:von|vom|der|des|am|im|beim|für)\s+.*?\s+(?=auf\s|ist\s|soll\s|:)/i, " ")); if (wert && !/^(?:am|im|der|die|das|zeigen)$/i.test(wert) && !/\?$/.test(text)) return { feld: "merkmal:" + n, wert }; }
  const da = Object.entries(FELDER).filter(([, x]) => x.test(t)).map(([k]) => k); if (!da.length) return null;
  for (const k of da) {
    if (k === "dicke") { const wand = /wand|wände/.test(t); if (!wand && !auswahl) continue; if (/abstand|leitung|rohr/.test(t) || !/\d/.test(t)) continue; return { feld: k, satz: t, ...(wand ? { von: "wand", ...(/innen/.test(t) ? { wandart: "innen" } : /außen/.test(t) ? { wandart: "aussen" } : {}) } : {}) }; }
    if (k === "art") { if (/dick|abstand|leitung|rohr(?!en)/.test(t) || !(auswahl || w.art) || !/(?:^| )(?:mach\S*|als|zu|zur|zum|soll|sollen|ist|sind|bauart)(?= |$)/.test(t)) continue; return { feld: k, satz: t }; }
    if (k === "einbauWahl" && (!(w.art || auswahl) || /leitung|rohr/.test(t) || !/vorwand|schlitz|sichtbar|automatisch|(?:in|auf|vor) der wand|aufputz/.test(t)) || k === "text" && (!auswahl || !SETZEN.test(t))) continue;
    if (k === "nr") { const m = text.match(/(?:nummer|raum-nr\.?)\s*(.*)$/i), wert = m && sauber(m[1].replace(/^.*?\s(?=\S*\d\S*$)/, "")); if (!wert || !(w.raum || auswahl)) continue; return { feld: k, wert, von: "raum" }; }
    if (k === "strang") { const m = text.match(/(?:heißt|heißen|in|name)\s+(?!den|dem|der|das|die)(.+?)$/i) || text.match(/strang\s+(.+?)$/i), wert = m && sauber(m[1]); if (!wert) continue; return { feld: k, wert, wasStrang: true }; }
    if (k === "text" || k === "werte.kurz") { const m = text.match(/(?:text|kurzzeichen|soll)\S*\s+(.+)$/i), wert = m && sauber(m[1]); if (!wert) continue; return { feld: k, wert }; }
    if (k === "pfeil" || ((k === "von" || k === "bis") && /\d/.test(t))) return { feld: k, satz: t, wasStrang: true };
    if (["werte.form", "ohneScheiben", "einbauWahl"].includes(k) || /\d/.test(t)) return { feld: k, satz: t };
  }
  return null;
}
const SINN = { // Auswahlfelder, deren Beschriftung anders heißt, als man es sagt
  ohneScheiben: (t) => /(?:^| )(?:ohne|weg|keine|weglassen|entfern\S*|nicht)(?= |$)/.test(t), einbauWahl: (t) => (/vorwand/.test(t) ? "vorwand" : /schlitz|in der wand/.test(t) ? "wand" : /sichtbar|vor der wand|auf der wand|aufputz/.test(t) ? "putz" : /automatisch/.test(t) ? "" : undefined),
  pfeil: (t) => (/durch/.test(t) ? (/von unten|nach oben/.test(t) ? "durch_auf" : "durch_ab") : /entlüftung/.test(t) ? "ab_lueftung" : /beginnt/.test(t) ? (/unten/.test(t) ? "start_ab" : "start_auf") : /endet/.test(t) ? (/von oben/.test(t) ? "ende_von_oben" : "ende_von_unten") : undefined),
  art: (t) => (/außenw/.test(t) ? "aussen" : /innenw/.test(t) ? "innen" : /röhren/.test(t) ? "roehrenheizkoerper" : /platten/.test(t) ? "heizkoerper" : /bad/.test(t) ? "badheizkoerper" : undefined), "werte.form": (t) => (/rund/.test(t) ? "rund" : /eckig/.test(t) ? "eckig" : undefined),
};
/** Wert für das Feld f aus dem geglätteten Satz, undefined = nicht erkannt */
export function wertAus(f, t) {
  if (f.optionen) {
    const x = SINN[f.key] && SINN[f.key](t), passt = f.optionen.find(([v]) => v === x) || (typeof x === "string" && x && f.optionen.find(([v]) => typeof v === "string" && v.startsWith(x))); if (passt) return passt[0];
    const n = t.match(/\d+(?:\.\d+)?/), o = f.optionen.find(([v, name]) => (n ? Number(v) === Number(n[0]) : String(name).length > 2 && t.includes(String(name).toLowerCase()))); return o ? o[0] : undefined;
  }
  const hinten = f.key in FELDER ? t.replace(/^.*?(?=\d)/, "") : t, m = hinten.match(/(\d+(?:\.\d+)?) ?(mm|cm|m|kw|l\/s|l\/min)?(?= |$)/); if (!m) return undefined; const z = Number(m[1]);
  if (f.einheit === "mm" || f.einheit === "m") return m[2] === "mm" ? z / 1000 : m[2] === "cm" ? z / 100 : m[2] === "m" ? z : f.einheit === "m" ? z : z >= 300 ? z / 1000 : z >= 2 ? z / 100 : z;
  return m[2] === "kw" ? z * 1000 : m[2] === "l/min" ? z / 60 : z;
}
