// =====================================================================
//  Heizlast-Anfrage an einen neuen Kunden: Grundinfos per Mail abfragen
//
//  Ablauf:
//  1. Mo legt im Reiter „Kontakte“ einen Kunden mit E-Mail an (gibt es schon, kontakte.js).
//  2. Knopf „Heizlast-Anfrage: Grundinfos abfragen“ → hier entsteht ein Heizlast-Projekt
//     (Kunde + kunde_mail) und ein fertiger Mail-Entwurf im Reiter „Anfragen“ (quelle 'agent').
//     Mo prüft ihn dort und sendet selbst („Freigeben und senden“ oder „Im Mailprogramm öffnen“).
//  3. Die Antwort des Kunden landet wie jede Mail im Postfach-Abruf (src/anfragen.js). Der
//     Heizlast-Agent ordnet sie über den Mailverlauf oder die Absenderadresse dem Projekt zu
//     (src/agent.js, mailZuordnen). Zur Sicherheit zählt hier auch jede Mail mit derselben
//     Absenderadresse seit der Abfrage.
//  4. grundinfosPruefen liest (fester Code, ohne KI) aus allen Antworten und Dateien, was da ist
//     und was fehlt. Für Fehlendes gibt es einen zweiten Entwurf „Fehlendes nachfragen“.
//  Gesendet wird NIE automatisch.
// =====================================================================
import { regelnLaden, signaturText, jetzt, zeitDE, postfachEingerichtet, angabenErgaenzen, GERAET } from "./anfragen.js";
import { uploadAbsatz } from "./kundenlink.js";
import { KATALOG_STANDARD } from "./heizlast/erfassen.js";
import { NutzerFehler } from "./fehler.js";
import { standAnwenden } from "./agent.js";
import { infolisteEinstellungen } from "./infoliste.js";
import { kundenAngaben } from "./kundendaten.js";
import { anliegenText, sagtZu } from "./anliegen.js";
import { zuordnungVorschlaege, mailUmhaengen } from "./zuordnung.js";

// Die Fragen. Reihenfolge = Nummer in der Mail (der Kunde kann einfach „3. 1965“ antworten).
// pflicht: ohne diese Angabe kann nicht sinnvoll gerechnet werden. wort: woran die Antwort im Text erkannt wird.
export const GRUNDINFOS = [
  { id: "adresse", name: "Adresse des Hauses", pflicht: true,
    frage: "Adresse des Hauses (Straße, Postleitzahl, Ort)" },
  { id: "gebaeude", name: "Art des Hauses", pflicht: true,
    frage: "Art des Hauses: Einfamilienhaus, Doppelhaushälfte, Reihenhaus oder Mehrfamilienhaus (wie viele Wohnungen?)",
    wort: /einfamilienhaus|zweifamilienhaus|mehrfamilienhaus|doppelhaus|reihen(?:end|mittel|eck)?haus|bungalow|\b(?:efh|zfh|mfh|dhh|rmh|reh)\b|wohnungen|stadtvilla|fachwerkhaus/i },
  { id: "baujahr", name: "Baujahr", pflicht: true, frage: "Baujahr des Hauses" },
  { id: "flaeche", name: "Wohnfläche", pflicht: true, frage: "Beheizte Wohnfläche in m² (ungefähr reicht)" },
  { id: "geschosse", name: "Geschosse und Raumhöhe", pflicht: true,
    frage: "Welche Geschosse gibt es (Keller, Erdgeschoss, Obergeschoss, Dachgeschoss) und welche davon sind beheizt? Wie hoch sind die Räume ungefähr?",
    wort: /keller(?!decke)|erdgeschoss|obergeschoss|dachgeschoss|\b(?:eg|og|dg|ug|kg)\b|geschoss|etage|stockwerk|raumh(?:ö|oe)he|deckenh(?:ö|oe)he|\b2[,.]\d{1,2}\s?m\b/i },
  { id: "plaene", name: "Grundrisse", pflicht: true, anhang: true,
    frage: "Grundrisse aller Geschosse mit Maßen (PDF, Scan oder Handyfoto genügt)",
    wort: /grundriss|grundriß|bauplan|\b(?:bau)?pl(?:ä|ae)ne\b|zeichnung/i },
  { id: "fenster", name: "Fenster", pflicht: true,
    frage: "Fenster: wann eingebaut oder getauscht, Zweifach- oder Dreifachverglasung, Rahmen aus Holz, Kunststoff oder Alu",
    wort: /fenster|verglas|isolierglas/i },
  { id: "waende", name: "Außenwände", pflicht: true,
    frage: "Außenwände: Material (z. B. Ziegel, Kalksandstein, Bims, Beton) und ob bzw. wie dick sie gedämmt sind",
    wort: /au(?:ß|ss)enw(?:a|ä)nd|\bw(?:a|ä)nde?\b|mauerwerk|ziegel|kalksand|bims|klinker|wdvs|porenbeton|ytong|fassade(?:ndämmung)?\s+(?:ist\s+)?gedämmt|hohlschicht/i },
  { id: "dach", name: "Dach oder oberste Decke", pflicht: true,
    frage: "Dach oder oberste Geschossdecke: gedämmt? Wenn ja, ungefähr wann und wie dick?",
    wort: /\bdach(?!geschoss)|dachdämm|oberste\s+(?:geschoss)?decke|geschossdecke|spitzboden|dachboden|speicher/i },
  { id: "keller", name: "Keller oder Bodenplatte", pflicht: true,
    frage: "Kellerdecke oder Bodenplatte: gedämmt? Ist der Keller beheizt oder gibt es keinen Keller?",
    wort: /kellerdecke|bodenplatte|keller\b.{0,40}(?:gedämmt|gedaemmt|dämmung|daemmung)|nicht\s+unterkellert|ohne\s+keller|kein(?:en)?\s+keller/i },
  { id: "heizung", name: "Heizung heute und geplant", pflicht: true,
    frage: "Heizung: Was ist heute eingebaut (z. B. Gaskessel, Baujahr) und was ist geplant (z. B. Wärmepumpe)?",
    wort: /(?<!fu(?:ß|ss)boden|flächen|wand)heizung|kessel|therme|\bgas|(?:^|[\s,(/])(?:öl|oel)|w(?:ä|ae)rmepumpe|fernw(?:ä|ae)rme|pellet|nachtspeicher|brennwert|\bwp\b/i },
  { id: "heizflaechen", name: "Heizkörper oder Fußbodenheizung", pflicht: true,
    frage: "Heizkörper oder Fußbodenheizung? Wenn gemischt: in welchen Räumen was?",
    wort: /heizk(?:ö|oe)rper|fu(?:ß|ss)bodenheizung|fl(?:ä|ae)chenheizung|radiator|\bfbh\b|wandheizung/i },
  { id: "energieausweis", name: "Energieausweis oder Sanierungen", pflicht: false,
    frage: "Falls vorhanden: Energieausweis oder Rechnungen bzw. Unterlagen zu Sanierungen",
    wort: /energieausweis|energiepass|saniert|sanierung|u-wert|geg-nachweis|wärmeschutznachweis|waermeschutznachweis/i },
  { id: "fotos", name: "Fotos der Hausseiten", pflicht: false, anhang: true,
    frage: "Wenn möglich: ein Foto von jeder Hausseite",
    wort: /fotos?\b|bilder\b/i },
];

// Antworten wie „weiß ich nicht“, „unbekannt“, „habe ich nicht“: Punkt ist erledigt, Mo rechnet mit Annahmen
const UNBEKANNT = /wei(?:ß|ss)\s+(?:ich|wir)\s+(?:(?:leider|auch|aber)\s+)*nicht|wissen\s+wir\s+(?:leider\s+)?nicht|unbekannt|keine\s+ahnung|nicht\s+bekannt|habe?\s+(?:ich\s+|wir\s+)?(?:(?:leider|auch|aber)\s+)*(?:keine|nicht)|haben\s+wir\s+(?:(?:leider|auch|aber)\s+)*(?:keine|nicht)|liegt\s+(?:mir\s+|uns\s+)?(?:leider\s+)?nicht\s+vor|nicht\s+vorhanden|^\s*[-?–]+\s*$/i;
// Ein Wort wie „nicht gedämmt“ ist eine echte Antwort, keine Unkenntnis
const KEINE_UNKENNTNIS = /nicht\s+gedämmt|nicht\s+gedaemmt|ungedämmt|keine\s+dämmung|keine\s+daemmung|nicht\s+beheizt|nicht\s+unterkellert|kein(?:en)?\s+keller|keine\s+fu(?:ß|ss)bodenheizung|nicht\s+saniert/i;
// „weiß ich nicht genau, ca. 1965“ ist trotzdem eine brauchbare Angabe
const UNGEFAEHR = /\b(?:ca|circa|etwa|ungef(?:ä|ae)hr|sch(?:ä|ae)tz\w*|vermutlich|wahrscheinlich|m(?:ü|ue)sste)\b/i;
// „kommt noch“, „reiche ich nach“, „muss ich nachmessen“: angekündigt, aber noch nicht da
const SPAETER = /\b(?:kommt|kommen|folgt|folgen)\s+(?:noch|sp(?:ä|ae)ter|separat|morgen|nach|n(?:ä|ae)chste|in\s+(?:den|einer)|per\s+post|bald)|^\W*(?:folgt|kommt|folgen|kommen)\W*$|\b(?:reiche|schicke|sende|liefere|messe|frage|schaue|suche|maile|bekommen|erhalten)\s+(?:ich|wir|sie)?\b.{0,40}\b(?:nach|noch|morgen|sp(?:ä|ae)ter|raus|n(?:ä|ae)chste\w*|heraus)\b|\bmuss\s+(?:ich|noch)\b.{0,30}\b(?:messen|nachmessen|nachschauen|nachsehen|fragen|nachfragen|suchen|heraussuchen|kl(?:ä|ae)ren)\b|nachreichen|nachliefern/i;

const PLAN_DATEI = /grundriss|grundriß|geschoss|\b(eg|og|dg|kg|ug)\b|erdgeschoss|obergeschoss|keller|dachgeschoss|zeichnung|bauplan|\bplan|plaene|pläne|schnitt|\.(dwg|dxf|ifc)$/i;
const DOK_DATEI = /\.(pdf|jpe?g|png|heic|webp|dwg|dxf|tiff?)$/i;
const BILD_DATEI = /\.(jpe?g|png|heic|webp)$/i;
const FOTO_NAME = /foto|ansicht|fassade|seite|haus|img[_-]?\d|dsc|pxl|whatsapp|^image\d?\.|^\d{8}[_-]\d{6}/i;
// Bilder aus Mail-Signaturen (Outlook nennt sie image001.png), Firmenlogos und Kontakt-Symbole
const KEIN_INHALT = /^image0\d\d\.(?:png|gif|jpe?g)$|^(?:outlook-|logo|signatur|signature|facebook|instagram|linkedin|icon)[^/]*\.(?:png|gif|jpe?g)$/i;

const kurz = (t, n = 140) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

// ---------------------------------------------------------------------
//  Unsere eigenen Fragen im Text wiedererkennen
//  Viele Mailprogramme hängen die alte Mail ohne „>“ an. Früher zählten dann unsere eigenen
//  Fragen („Fenster: wann eingebaut …“) als Antwort des Kunden. Deshalb wird jede Zeile mit
//  den Fragen und den festen Sätzen aus unseren Mails verglichen.
// ---------------------------------------------------------------------
const norm = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
const ohneNummer = (t) => String(t || "").replace(/^\s*(?:[-–•*]\s*)?(?:\d{1,2}\s*[.)]\s+)?/, "");
let fragenMuster = null;
function fragen() {
  if (!fragenMuster) fragenMuster = GRUNDINFOS.map((g, i) => {
    const n = norm(g.frage);
    return { nr: i + 1, n, re: new RegExp("^[^\\p{L}\\d]*" + n.split(" ").join("[^\\p{L}\\d]+") + "[^\\p{L}\\d]*", "iu") };
  });
  return fragenMuster;
}
// Feste Sätze aus unseren Mails (Abfrage, Nachfrage, Angebot): danach gehört nichts mehr zur letzten Frage
const VORLAGE = [
  "am einfachsten antworten sie direkt", "am einfachsten schicken sie alles", "wenn sie etwas nicht wissen schreiben sie",
  "was sie nicht wissen ist kein problem", "pläne und fotos können sie auch direkt", "in ihrer mail habe ich keine grundrisse gefunden",
  "damit ich ihnen ein verbindliches angebot", "damit ich nach ihrer beauftragung", "damit ich mit der berechnung starten kann",
  "vielen dank für ihr interesse an einer heizlastberechnung", "vielen dank für ihre angaben damit ich", "im anhang finden sie mein angebot",
];
const istVorlage = (z) => { const n = norm(z); return n.length > 12 && VORLAGE.some((v) => n.startsWith(v) || (n.length > 25 && v.startsWith(n))); };
const KOPFZEILE = /^\s*(?:Am|On)\s.{5,160}(?:schrieb|wrote)\b/;
const KOPF_OUTLOOK = /^\s*\*?(?:-{2,}\s*(?:Original|Ursprüngliche|Weitergeleitete)|(?:Von|From):\*?\s.+)/i;

// Eine Zeile „1. Lindenweg 4 2. EFH 3. 1965“ (am Handy ohne Umbruch getippt) in einzelne Antworten teilen
function nummernTrennen(z) {
  const m = z.match(/^(\d{1,2})[.)]\s+\S/);
  if (!m) return [z];
  const teile = [];
  let rest = z, n = +m[1];
  for (;;) {
    const naechste = rest.search(new RegExp(`[\\s,;]${n + 1}[.)]\\s+\\S`));
    if (naechste < 1) break;
    teile.push(rest.slice(0, naechste).trim());
    rest = rest.slice(naechste + 1).trim();
    n++;
  }
  return [...teile, rest];
}

// Kundenmail in Zeilen zerlegen: eigene Zeilen des Kunden und Antworten unter unseren Fragen.
// Die Fragen erkennt der Code am Text, egal ob mit „>“, mit Nummer, als Liste oder ohne jedes Zeichen zitiert.
export function antwortZeilen(text) {
  const zeilen = String(text || "").replace(/\r\n/g, "\n").replace(/\u00a0/g, " ").split("\n");
  const eigene = [];
  const nummern = {};
  const dazu = (nr, t) => { t = String(t || "").trim(); if (t && !istVorlage(t)) (nummern[nr] = nummern[nr] || []).push(t); };
  let frage = 0, puffer = "", alt = false; // alt: ab hier steht die alte Mail (ohne „>“ angehängt)
  for (const [i, roh] of zeilen.entries()) {
    const zitat = /^\s*>/.test(roh);
    const ganz = roh.replace(/^\s*(?:>\s*)+/, "").trim();
    if (!ganz) continue;
    if (!zitat && (KOPFZEILE.test(roh) || (KOPF_OUTLOOK.test(roh) && (/^\s*-/.test(roh) || zeilen.slice(i + 1, i + 4).some((z) => /^\s*\*?(?:Gesendet|Datum|Sent|Date|An|To):/i.test(z)))))) {
      frage = 0; puffer = "";
      // Folgt ein Zitat mit „>“, sind Zeilen ohne „>“ weiter vom Kunden. Sonst ist alles ab hier die alte Mail.
      alt = !zeilen.slice(i + 1).some((z) => /^\s*>/.test(z));
      continue;
    }
    // Umbrochene Frage geht in der nächsten Zeile weiter?
    if (puffer) {
      const kombi = puffer + " " + ohneNummer(ganz);
      const f = fragen()[frage - 1];
      if (f && f.n.startsWith(norm(kombi)) && !/^\s*\d{1,2}[.)]\s/.test(ganz)) { puffer = f.n === norm(kombi) ? "" : kombi; continue; }
      if (f && f.re.test(kombi)) { puffer = ""; const rest = kombi.replace(f.re, ""); if (!zitat) { dazu(frage, rest); if (!alt && rest) eigene.push(rest); } continue; }
      puffer = "";
    }
    const kern = ohneNummer(ganz), n = norm(kern);
    const f = n.length >= 12 && fragen().find((x) => x.n.startsWith(n) || x.re.test(kern));
    if (f) {
      frage = f.nr;
      const rest = f.re.test(kern) ? kern.replace(f.re, "") : "";
      puffer = f.n.startsWith(n) && f.n !== n ? kern : "";
      if (rest && !zitat) { dazu(frage, rest); if (!istVorlage(rest)) eigene.push(rest); }
      continue;
    }
    if (istVorlage(kern)) { frage = 0; continue; }
    if (zitat) { const q = ganz.match(/^(\d{1,2})\s*[.)]\s+\S/); if (q) frage = +q[1]; continue; }
    if (/^p\.?\s?s\.?\s*[:.]?\s+\S/i.test(ganz) && frage === -1) frage = 0; // „PS: Die Pläne …“ nach dem Gruß gehört zur Nachricht
    if (/^(?:viele|beste|freundliche|liebe|herzliche)?\s*gr(?:ü|ue)(?:ß|ss)e\b|^(?:viele\s+)?gru(?:ß|ss)\b|^mit freundlichen/i.test(ganz)) { frage = -1; continue; } // Gruß: ab hier Signatur
    if (frage === -1 || (alt && frage <= 0)) continue;
    if (/^(?:Gesendet mit|Gesendet von|Von meinem .* gesendet|Diese Nachricht wurde von meinem|Sent from my|--\s*$)/i.test(ganz)) { frage = -1; continue; }
    for (const z of alt ? [ganz] : nummernTrennen(ganz)) {
      eigene.push(z);
      // „3. 1965“, „3) 1965“, „Zu 3: 1965“, „Nr. 3: 1965“ (aber nicht „14.12.“, „10:30 Uhr“, „2.50 m“ oder „14. Dezember“)
      const nr = z.match(/^(?:zu\s+|nr\.?\s*|punkt\s+|frage\s+)?(\d{1,2})\s*[.):](?:\s+|(?=\D))(.+)$/i);
      if (nr && +nr[1] >= 1 && +nr[1] <= GRUNDINFOS.length && !/^(?:jan|feb|mär|apr|mai|jun|jul|aug|sep|okt|nov|dez|og\b|obergeschoss|stock|etage)/i.test(nr[2])) { dazu(+nr[1], nr[2]); continue; }
      if (frage > 0) dazu(frage, z);
    }
  }
  return { eigene, nummern };
}

// Kundenantwort für die KI: eigene Sätze plus „Frage: Antwort“ statt loser Zeilen wie „1965“
export function antwortLesbar(text) {
  const { eigene, nummern } = antwortZeilen(text);
  const paare = Object.entries(nummern).map(([k, l]) => `${GRUNDINFOS[k - 1] ? GRUNDINFOS[k - 1].name : "Punkt " + k}: ${l.join(" ")}`);
  const schon = new Set(Object.values(nummern).flat());
  return [...eigene.filter((z) => !schon.has(z) && !/^\d{1,2}\s*[.):]/.test(z)), ...paare].join("\n").slice(0, 6000);
}

// Sätze trennen (nicht bei „ca. 1965“, „z. B.“, „2. Stock“)
const saetze = (z) => String(z).split(/(?<=(?:[a-zäöüß]{3,}|\d{4}|\))[.!?;])\s+(?=[A-ZÄÖÜ\d])/).map((x) => x.trim()).filter(Boolean);

// Fragen des Kunden an Mo („Was kostet das?“), damit keine unbeantwortet bleibt
export function kundenFragen(text) {
  return antwortZeilen(text).eigene.flatMap(saetze).filter((x) => /\?\s*$/.test(x) && x.length > 8 && !/^\d{1,2}\s*[.)]/.test(x)).map((x) => kurz(x, 220)).slice(0, 5);
}

// Eine einzelne Antwort bewerten: da | unbekannt | fehlt (angekündigt) | unklar (unverständlich)
function bewerten(g, antwort) {
  const zahl = /\d/.test(antwort);
  const unwissend = UNBEKANNT.test(antwort) && !KEINE_UNKENNTNIS.test(antwort);
  if (SPAETER.test(antwort) && !(zahl && !/^\D*\d{1,2}\.?(?:\d{1,2}\.)?\D*$/.test(antwort))) return ["fehlt", "angekündigt: " + antwort];
  if (g.id === "baujahr") {
    if (/\b(?:1[6-9]|20)\d{2}\b|\b\d{2}er\b|jahrhundert/i.test(antwort)) return ["da", antwort];
    return unwissend ? ["unbekannt", antwort] : ["unklar", antwort];
  }
  if (g.id === "flaeche") return /\d{2,}/.test(antwort) ? ["da", antwort] : unwissend ? ["unbekannt", antwort] : ["unklar", antwort];
  if (unwissend && !(UNGEFAEHR.test(antwort) && antwort.length > 25)) return ["unbekannt", antwort];
  if (norm(antwort).length < 2) return ["unklar", antwort];
  return ["da", antwort];
}

// Was ist da, was fehlt? mails: [{ text, eingang }], dateien: Dateinamen (Mail-Anhänge, Uploads über den Kunden-Link)
// opt.hand: { id: "da" | "egal" | "fehlt" } von Mo gesetzt · opt.ki: ids, die die KI im Text gefunden hat
// opt.pflicht: ids, die bei diesem Kunden Pflicht sind (sonst die Pflicht-Fragen) · opt.nummern: false = Kunde bekam keine Nummern
export function grundinfosPruefen(mails = [], dateien = [], opt = {}) {
  const zeilen = [], nummern = {};
  for (const m of mails) {
    const a = antwortZeilen(m.text);
    zeilen.push(...a.eigene);
    const ohneNr = opt.nummern === false;
    for (const [k, l] of Object.entries(a.nummern)) {
      // Kunde hat selbst durchnummeriert („1. Grundriss EG, 2. Baujahr 1965“): nur Antworten unter unseren Fragen zählen
      const gut = ohneNr ? l.filter((x) => !a.eigene.some((z) => z !== x && /^\d{1,2}\s*[.):]/.test(z) && z.endsWith(x))) : l;
      if (gut.length) (nummern[k] = nummern[k] || []).push(gut.join(" "));
    }
  }
  const text = zeilen.join("\n");
  const namen = [...new Set((dateien || []).map((d) => String((d && d.name) || d || "")).filter((n) => n && !KEIN_INHALT.test(n)))];
  const lesbar = (n) => n.replace(/[_.-]/g, " ").replace(/ (dwg|dxf|ifc|pdf|jpe?g|png)$/i, ".$1");
  const angaben = angabenErgaenzen({}, text);
  const alleSaetze = zeilen.flatMap(saetze).filter((x) => !/\?\s*$/.test(x)); // Fragen des Kunden sind keine Angaben
  const punkte = GRUNDINFOS.map((g, i) => {
    const p = { id: g.id, name: g.name, pflicht: opt.pflicht ? opt.pflicht.includes(g.id) : g.pflicht, status: "fehlt", wert: "" };
    const setze = (status, wert) => { p.status = status; p.wert = kurz(wert); };
    // 1. Direkte Antwort auf die Frage. Spätere Mails gehen vor, eine brauchbare Angabe verliert aber nie gegen „weiß ich nicht“.
    const antworten = (nummern[i + 1] || []).map((x) => bewerten(g, x.trim()));
    const direkt = [...antworten].reverse().find(([s]) => s === "da") || antworten[antworten.length - 1];
    if (direkt && !g.anhang) setze(...direkt);
    // 2. Dateien
    if (g.id === "plaene") {
      const plan = namen.filter((n) => PLAN_DATEI.test(lesbar(n)));
      const bilder = namen.filter((n) => BILD_DATEI.test(n) && FOTO_NAME.test(n) && !PLAN_DATEI.test(lesbar(n)));
      const dok = namen.filter((n) => DOK_DATEI.test(n) && !bilder.includes(n) && !/energieausweis|energiepass|rechnung|angebot|auftrag/i.test(n));
      // Handyfotos heißen IMG_2041.jpg: Das kann der abfotografierte Grundriss sein. Mo schaut kurz, der Kunde wird nicht gleich noch einmal gefragt.
      const namenlos = /\b(?:anbei|anhang|angehängt|beigef(?:ü|ue)gt|fotos?|bilder)\b/i.test(text) && bilder.some((n) => !/foto|ansicht|fassade|seite|haus/i.test(n)) && !/(?:fotos?|bilder)\s+(?:von\s+|vom\s+|der\s+|des\s+)?(?:au(?:ß|ss)en|haus|hauses|fassade|unserem\s+haus|allen\s+seiten)/i.test(text);
      const erwaehnt = namenlos || (direkt && direkt[0] === "da") || alleSaetze.some((z) => g.wort.test(z) && !UNBEKANNT.test(z) && !SPAETER.test(z));
      if (plan.length) setze("da", plan.join(", "));
      else if (dok.length || (bilder.length && erwaehnt)) { setze("unklar", (dok.length ? dok : bilder).join(", ") + " (bitte ansehen, ob es Grundrisse sind)"); p.ansehen = true; }
    }
    if (g.id === "fotos") {
      const fotos = namen.filter((n) => BILD_DATEI.test(n) && !PLAN_DATEI.test(lesbar(n)));
      if (fotos.length) setze("da", `${fotos.length} Foto${fotos.length > 1 ? "s" : ""}`);
    }
    if (g.id === "energieausweis" && p.status !== "da") {
      const d = namen.filter((n) => /energieausweis|energiepass|sanier|rechnung|geg|wärmeschutz|waermeschutz/i.test(n));
      if (d.length) setze("da", d.join(", "));
    }
    // 3. Aus dem freien Text
    if (p.status === "fehlt" && !p.wert) {
      if (g.id === "baujahr" && angaben.baujahr) setze("da", String(angaben.baujahr));
      else if (g.id === "baujahr") {
        const z = alleSaetze.find((x) => /\b(?:19|20)?\d0er[- ]?(?:jahre)?/i.test(x) && !GERAET.test(x)) || alleSaetze.find((x) => /baujahr/i.test(x) && UNBEKANNT.test(x) && !GERAET.test(x));
        if (z) setze(UNBEKANNT.test(z) && !/\d0er/.test(z) ? "unbekannt" : "da", z);
      } else if (g.id === "flaeche" && angaben.flaeche_m2) setze("da", String(angaben.flaeche_m2).replace(".", ",") + " m²");
      else if (g.id === "adresse") {
        const z = zeilen.find((x) => /\b\d{5}\s+[A-ZÄÖÜ][a-zäöüß]/.test(x) && !/tel|fon|mobil|fax/i.test(x));
        // Nur die Anschrift zeigen, nicht den ganzen Satz drumherum
        const k = z && kundenAngaben(z);
        if (z) setze("da", (k && k.plz && k.adresse) || z); else if (angaben.plz) setze("da", "PLZ " + angaben.plz);
      } else if (g.wort) {
        // Beste Fundstelle: eine echte Angabe schlägt „weiß ich nicht“, das schlägt „kommt noch“
        const treffer = alleSaetze.filter((z) => g.wort.test(z)).map((z) => [satzteil(g, z), z]);
        const art = ([t]) => (SPAETER.test(t) ? "fehlt" : UNBEKANNT.test(t) && !KEINE_UNKENNTNIS.test(t) ? "unbekannt" : "da");
        const x = treffer.find((t) => art(t) === "da") || treffer.find((t) => art(t) === "unbekannt") || treffer[0];
        if (x) {
          const a = art(x);
          if (g.anhang && a === "unbekannt") { setze("fehlt", x[1]); p.keine = true; }
          else if (g.anhang && a === "da") setze("unklar", x[1] + " (im Text erwähnt, Datei fehlt)");
          else setze(a, (a === "fehlt" ? "angekündigt: " : "") + x[1]);
        }
      }
      // Direkte Antwort auf die Datei-Frage („6. siehe Anhang“, „6. habe ich keine“), aber keine Datei dabei
      if (g.anhang && direkt && p.status === "fehlt" && !p.wert) {
        if (direkt[0] === "unbekannt") { p.keine = true; setze("fehlt", direkt[1]); }
        else if (direkt[0] === "da") setze("unklar", direkt[1] + " (im Text erwähnt, Datei fehlt)");
        else setze(...direkt);
      }
    }
    // 4. Die KI hat im Text etwas gefunden, das der feste Code nicht versteht (Pläne zählen nur als Datei)
    if (p.status !== "da" && p.status !== "unbekannt" && !g.anhang && !/^angekündigt/.test(p.wert) && (opt.ki || []).includes(g.id)) { setze("da", "laut KI in der Mail, bitte kurz prüfen"); p.ki = true; }
    // 5. Mo hat es selbst entschieden
    const hand = (opt.hand || {})[g.id];
    if (hand === "da" && p.status !== "da") { setze("da", p.wert ? p.wert : "von dir bestätigt"); p.hand = "da"; }
    else if (hand === "egal" && p.status !== "da") { setze("unbekannt", "Rechnung mit Annahme"); p.hand = "egal"; }
    else if (hand === "fehlt") { setze("fehlt", "von dir auf „fehlt“ gesetzt"); p.hand = "fehlt"; }
    if (p.status !== "unklar") delete p.ansehen;
    return p;
  });
  const pflicht = punkte.filter((p) => p.pflicht);
  const offen = pflicht.filter((p) => p.status === "fehlt" || p.status === "unklar");
  return {
    punkte,
    da: punkte.filter((p) => p.status === "da").length,
    pflicht_gesamt: pflicht.length,
    pflicht_da: pflicht.filter((p) => p.status === "da" || p.status === "unbekannt").length,
    fehlt: offen.map((p) => p.name),
    ansehen: offen.filter((p) => p.ansehen).map((p) => p.name),       // Datei ist da, Mo muss kurz schauen (Kunde wird nicht gefragt)
    unbekannt: punkte.filter((p) => p.status === "unbekannt").map((p) => p.name),
    vollstaendig: offen.length === 0,
  };
}

// Der Teil des Satzes, in dem das gesuchte Wort steht („Fenster 2010, Baujahr weiß ich nicht“ → „Fenster 2010“)
function satzteil(g, satz) {
  const teile = satz.split(/,\s*|\s+(?:und|aber|sowie)\s+/);
  const i = teile.findIndex((t) => g.wort.test(t));
  if (i < 0) return satz;
  // „Fenster, weiß ich nicht“: das Wort steht allein, die Aussage folgt danach
  return teile[i].trim().split(/\s+/).length <= 3 && teile[i + 1] ? teile[i] + ", " + teile[i + 1] : teile[i];
}

// ---------------------------------------------------------------------
//  Mail-Texte
// ---------------------------------------------------------------------
const istPerson = (n) => n && !/@/.test(n) && !/gmbh|\bag\b|\bkg\b|büro|buero|ingenieur|planung|architekt|\bgbr\b|\bug\b|haustechnik|sanitär|heizungsbau/i.test(n);

export function anrede(name) {
  return `Guten Tag${istPerson(name) ? " " + String(name).trim() : ""},`;
}

// Erste Mail: alle Fragen, nummeriert. upload = Absatz mit dem persönlichen Upload-Link (oder leer).
export function abfrageText({ name = "", signatur = "", upload = "" }) {
  const fragen = GRUNDINFOS.map((g, i) => `${i + 1}. ${g.frage}`).join("\n");
  return `${anrede(name)}

vielen Dank für Ihr Interesse an einer Heizlastberechnung. Damit ich Ihnen ein verbindliches Angebot machen und die Berechnung zügig erstellen kann, brauche ich ein paar Angaben zu Ihrem Haus:

${fragen}

Am einfachsten antworten Sie direkt auf diese Mail und schreiben die Antworten unter die Fragen, gern auch nur mit der Nummer (z. B. „3. 1965“). Pläne und Fotos können Sie einfach anhängen.${upload ? "\n\n" + upload : ""}

Wenn Sie etwas nicht wissen, schreiben Sie einfach „weiß ich nicht“. Dann treffe ich begründete Annahmen.

${signatur}`.replace(/\n{3,}/g, "\n\n").trim();
}

// Was dem Kunden als „fehlt noch“ geschrieben wird. Dateien, die Mo erst ansehen muss, gehören nicht dazu.
function fehlZeilen(stand) {
  const nummern = stand.nummern !== false;
  return GRUNDINFOS.map((g, i) => ({ g, i, p: stand.punkte.find((x) => x.id === g.id) }))
    .filter(({ p }) => p && p.pflicht && !p.ansehen && (p.status === "fehlt" || p.status === "unklar"))
    .map(({ g, i, p }) => {
      let t = g.frage;
      if (g.id === "plaene" && p.keine) t = "Grundrisse: Sie schreiben, dass Sie keine haben. Dann genügt eine einfache Skizze je Geschoss mit den Raummaßen (Handyfoto reicht). Oft liegen Pläne auch in der Bauakte beim Bauamt.";
      else if (g.id === "plaene" && p.status === "unklar") t += " (in Ihrer Mail habe ich keine Grundrisse gefunden)";
      return `${nummern ? i + 1 + "." : "-"} ${t}`;
    });
}

// Zweite Mail: nur das, was noch fehlt (Nummern wie in der ersten Mail, damit der Kunde sich zurechtfindet).
// Nennt auch, was schon da ist: Dann sieht der Kunde, dass seine Mail gelesen wurde.
export function nachfrageText({ name = "", signatur = "", upload = "", stand, frage = false }) {
  const da = stand.punkte.filter((p) => p.pflicht && p.status === "da").map((p) => p.name);
  return `${anrede(name)}

vielen Dank für Ihre Angaben.${da.length ? ` Angekommen ist schon: ${da.join(", ")}.` : ""}${frage ? "\n\n" + FRAGE_PLATZHALTER : ""}

Damit ich mit der Berechnung starten kann, fehlt mir noch:

${fehlZeilen(stand).join("\n")}

Was Sie nicht wissen, ist kein Problem: Schreiben Sie kurz „weiß ich nicht“, dann treffe ich begründete Annahmen.${upload ? "\n\n" + upload : ""}

${signatur}`.replace(/\n{3,}/g, "\n\n").trim();
}

// Steht im Entwurf, wenn der Kunde etwas gefragt hat. Solange der Platzhalter drinsteht, sendet die App nicht.
export const FRAGE_PLATZHALTER = "Zu Ihrer Frage: [hier antworten]";

// Antwort-Entwurf auf eine Nachlieferung (fester Text, keine erfundenen Angaben).
// auftrag: "beauftragt" | "angebot" (Angebot ist raus, Zusage fehlt) | "" (noch kein Angebot)
export function folgeText({ name = "", signatur = "", upload = "", stand, auftrag = "", frage = false }) {
  if (fehlZeilen(stand).length) return nachfrageText({ name, signatur, upload, stand, frage });
  const f = frage ? FRAGE_PLATZHALTER + "\n\n" : "";
  let text;
  if (stand.ansehen.length) text = "vielen Dank, Ihre Unterlagen sind angekommen. Ich sehe sie mir an und melde mich, falls noch etwas fehlt.";
  else {
    const annahmen = stand.punkte.filter((p) => p.pflicht && p.status === "unbekannt").map((p) => p.name);
    text = `vielen Dank, Ihre Unterlagen sind angekommen und vollständig.${annahmen.length ? ` Für diese Punkte treffe ich begründete Annahmen: ${annahmen.join(", ")}.` : ""}\n\n`
      + (auftrag === "beauftragt" ? "Ich beginne jetzt mit der Berechnung und melde mich, sobald das Ergebnis vorliegt."
        : auftrag === "angebot" ? "Sobald Sie mir den Auftrag kurz bestätigen, beginne ich mit der Berechnung. Eine kurze Antwort auf diese Mail genügt."
          : "Ich prüfe alles und schicke Ihnen kurzfristig ein verbindliches Angebot.");
  }
  return `${anrede(name)}\n\n${text}\n\n${f}${signatur}`.replace(/\n{3,}/g, "\n\n").trim();
}

// Den Upload-Link setzt die App nachträglich ein (kundenlink.js), das ist keine Änderung von Mo
const ohneLink = (t) => String(t || "").replace(/Pläne und Fotos können Sie auch direkt über diesen persönlichen Link[^\n]*\n\S+/g, "").replace(/\s+/g, " ").trim();

// Liste („- …“) in einem KI-Entwurf durch das ersetzen, was laut Prüfung wirklich fehlt
export function listeErsetzen(text, punkte) {
  const z = String(text || "").split("\n");
  const a = z.findIndex((x) => /^\s*[-•*]\s+\S/.test(x));
  if (a < 0) return String(text || "");
  let b = a;
  while (b < z.length && (/^\s*[-•*]\s+\S/.test(z[b]) || (!z[b].trim() && /^\s*[-•*]\s+\S/.test(z[b + 1] || "")))) b++;
  if (punkte.length) return [...z.slice(0, a), ...punkte.map((p) => "- " + p), ...z.slice(b)].join("\n");
  // Nichts fehlt mehr: Liste samt Einleitungssatz („… fehlt mir noch:“) entfernen
  let v = a;
  while (v > 0 && !z[v - 1].trim()) v--;
  if (v > 0 && /:\s*$/.test(z[v - 1])) v--;
  return [...z.slice(0, v), ...z.slice(b)].join("\n").replace(/\n{3,}/g, "\n\n");
}

// ---------------------------------------------------------------------
//  Datenbank
// ---------------------------------------------------------------------
const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const MAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const neueId = () => "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function entwurfAnlegen(env, { pid, an, name, betreff, text, unterlagen, antwortAuf = "", bezug = "", zusammenfassung }) {
  const id = "g:" + crypto.randomUUID();
  const z = jetzt();
  const pruefung = { art: "anfrage", passt: "ja", grund: "Von dir angelegt", zusammenfassung, grundinfos: true,
    angaben: {}, unterlagen, fehlt: unterlagen.filter((u) => u.status !== "vorhanden").map((u) => u.name), zeit: z };
  await env.DB.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, pruefung,
      entwurf_betreff, entwurf_text, verlauf, angelegt, geaendert, postfach, projekt_id, message_id, bezug)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, "agent", z, an, name, betreff, "", "[]", "Entwurf bereit", JSON.stringify(pruefung), betreff, text,
      JSON.stringify([[zeitDE(), zusammenfassung + " – Entwurf wartet auf deine Prüfung"]]), z, z, "heizlast", pid, antwortAuf, bezug).run();
  return id;
}

async function projektLaden(env, pid) {
  const p = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(pid).first();
  if (!p) throw new NutzerFehler("Heizlast-Projekt nicht gefunden.", 404);
  p.daten = js(p.daten, {});
  return p;
}

// Schritt 2: Projekt + Mail-Entwurf. Gibt es zum Kunden schon eine offene Abfrage, wird kein zweites Projekt angelegt.
export async function abfrageAnlegen(env, body = {}) {
  const mail = String(body.mail || "").trim().toLowerCase();
  if (!MAIL.test(mail)) throw new NutzerFehler("Bitte zuerst eine gültige E-Mail-Adresse beim Kontakt eintragen.");
  const name = String(body.name || "").trim().slice(0, 120);
  const ort = String(body.ort || "").trim().slice(0, 120);
  const strasse = String(body.strasse || "").trim().slice(0, 120);
  const offen = (await env.DB.prepare(`SELECT id, daten FROM heizlast_projekte WHERE kunde_mail=? AND status NOT IN ('Abgeschlossen','Archiv','Geliefert') ORDER BY geaendert DESC`)
    .bind(mail).all()).results.find((p) => js(p.daten, {}).agent?.grundinfos);
  if (offen && !body.trotzdem) {
    const e = await env.DB.prepare("SELECT id, status FROM anfragen WHERE projekt_id=? AND quelle='agent' ORDER BY eingang DESC LIMIT 1").bind(offen.id).first();
    return { ok: true, schon: true, projekt_id: offen.id, anfrage_id: e ? e.id : "", status: e ? e.status : "" };
  }
  const pid = neueId();
  const fehlt = GRUNDINFOS.filter((g) => g.pflicht).map((g) => g.name);
  const daten = {
    gebaeude: { katalog: structuredClone(KATALOG_STANDARD), n50_art: "bestand", unten: "unbeheizt", oben: "unbeheizt" },
    raeume: [],
    agent: { phase: "unterlagen_fehlen", fehlt, log: [[zeitDE(), "Neuer Kunde: Grundinfos per Mail angefragt (Entwurf)"]], angaben: {},
      zusammenfassung: "Heizlast-Anfrage, Grundinfos beim Kunden angefragt", grundinfos: { angelegt: jetzt() } },
  };
  const adresse = [strasse, ort].filter(Boolean).join(", ");
  await env.DB.prepare(`INSERT INTO heizlast_projekte (id, name, kunde, adresse, anfrage_id, status, daten, angelegt, geaendert, kunde_mail)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(pid, `${name || mail}${ort ? " – " + ort : ""}`.slice(0, 120), name || mail, adresse, "", "Unterlagen", JSON.stringify(daten), jetzt(), jetzt(), mail).run();
  const signatur = await signaturText(env, await regelnLaden(env, "heizlast"));
  const upload = await uploadAbsatz(env, pid).catch(() => "");
  const id = await entwurfAnlegen(env, {
    pid, an: mail, name, betreff: "Ihre Heizlastberechnung: ein paar Angaben zu Ihrem Haus",
    text: abfrageText({ name, signatur, upload }),
    unterlagen: GRUNDINFOS.filter((g) => g.pflicht).map((g) => ({ name: g.name, status: "fehlt" })),
    zusammenfassung: "Grundinfo-Abfrage an einen neuen Kunden",
  });
  await env.DB.prepare("UPDATE heizlast_projekte SET anfrage_id=? WHERE id=?").bind(id, pid).run();
  return { ok: true, projekt_id: pid, anfrage_id: id, postfach_ok: postfachEingerichtet(env, "heizlast") };
}

// Alle Mails des Kunden zu dieser Abfrage: dem Projekt zugeordnet ODER gleiche Adresse seit der Abfrage
async function kundenMails(env, p) {
  const seit = (p.daten.agent?.grundinfos?.angelegt) || p.angelegt || "";
  const l = (await env.DB.prepare(`SELECT id, eingang, text, anhaenge, betreff, status, projekt_id FROM anfragen
      WHERE quelle<>'agent' AND status<>'Aussortiert' AND (projekt_id=? OR (COALESCE(projekt_id,'')='' AND COALESCE(postfach,'heizlast')<>'bim' AND lower(von_mail)=? AND eingang>=?)) ORDER BY eingang`)
    .bind(p.id, String(p.kunde_mail || "-").toLowerCase(), seit).all()).results;
  return l.map((m) => ({ ...m, anhaenge: js(m.anhaenge, []) }));
}
// Was der Kunde auf seiner Upload-Seite ins Textfeld geschrieben hat, zählt wie eine Mail
const linkNachrichten = (p) => ((p.daten.agent && p.daten.agent.kunden_nachrichten) || []).map((n) => ({ text: n.text, eingang: n.zeit || "" }));

async function dateien(env, pid, mails) {
  const f = await env.DB.prepare("SELECT name FROM heizlast_dateien WHERE projekt_id=?").bind(pid).all().catch(() => ({ results: [] }));
  const a = await env.DB.prepare("SELECT name, status, fehler FROM agent_anhaenge WHERE projekt_id=?").bind(pid).all().catch(() => ({ results: [] }));
  // Logos und Signaturen überspringt der Agent. Zu große Pläne auch, die zählen aber als „da“.
  const weg = new Set(a.results.filter((d) => d.status === "übersprungen" && !/größer/.test(d.fehler || "")).map((d) => d.name));
  const n = [];
  for (const m of mails) n.push(...(m.anhaenge || []).map((x) => String((x && x.name) || x)));
  n.push(...f.results.map((d) => d.name), ...a.results.map((d) => d.name));
  return [...new Set(n.filter((x) => x && !weg.has(x) && !KEIN_INHALT.test(x)))];
}

// Welche Punkte braucht eine Zeile aus Mos Unterlagen-Liste? („Angaben zu Außenwänden, Dach, Fenstern …“ → vier Punkte)
const ZEILE_IDS = [["plaene", /grundriss|grundriß|bauplan/i], ["geschosse", /raumh(?:ö|oe)he|geb(?:ä|ae)udeschnitt|welche\s+geschosse/i], ["baujahr", /baujahr/i], ["adresse", /adresse|anschrift|postleitzahl|\bplz\b/i],
  ["flaeche", /wohnfl(?:ä|ae)che/i], ["waende", /au(?:ß|ss)enw(?:a|ä)nd/i], ["dach", /\bdach(?!geschoss)|geschossdecke/i], ["fenster", /fenster/i], ["keller", /kellerdecke|bodenplatte/i],
  ["heizflaechen", /heizk(?:ö|oe)rper|fu(?:ß|ss)bodenheizung|heizfl(?:ä|ae)chen/i], ["heizung", /heizung\s*(?:heute|:)|w(?:ä|ae)rmeerzeuger/i], ["gebaeude", /art\s+des\s+hauses|geb(?:ä|ae)udetyp|geb(?:ä|ae)udeart/i],
  ["fotos", /fotos?\s+(?:der|aller|von)|ansichten/i], ["energieausweis", /energieausweis/i]];
export function idsAusZeile(zeile) {
  const z = String(zeile || "");
  const g = GRUNDINFOS.find((x) => x.frage === z.trim() || x.name === z.trim());
  if (g) return [g.id];
  const l = ZEILE_IDS.filter(([, re]) => re.test(z)).map(([id]) => id);
  return l[0] === "plaene" ? ["plaene"] : l; // „Grundrisse aller Geschosse inkl. Keller“ meint nur die Pläne
}

// Angebot bzw. Auftrag zum Heizlast-Projekt
async function vorgangZu(env, p) {
  const v = await env.DB.prepare(`SELECT id, status, angebot FROM vorgaenge WHERE marke='heizlast' AND status<>'Abgelehnt'
      AND (id=? OR (anfrage_id<>'' AND anfrage_id=?)) ORDER BY (id=?) DESC, angelegt DESC LIMIT 1`)
    .bind(p.vorgang_id || "-", p.anfrage_id || "-", p.vorgang_id || "-").first().catch(() => null);
  return v ? { ...v, angebot: js(v.angebot, {}) } : null;
}

// Welche Liste gilt für diesen Kunden? Genau die, nach der er gefragt wurde:
//  Grundinfo-Mail → alle Fragen · Angebot mit Infoliste → die Liste im Angebot · sonst die Pflicht-Unterlagen aus den Regeln
async function listeFuer(env, p) {
  const vorgang = await vorgangZu(env, p);
  const gesendet = vorgang && (vorgang.angebot.gesendet_am || !["Angebot in Arbeit", "Angebot gesendet"].includes(vorgang.status));
  const auftrag = vorgang ? (["Angebot in Arbeit", "Angebot gesendet"].includes(vorgang.status) ? (gesendet ? "angebot" : "") : "beauftragt") : "";
  if (p.daten.agent && p.daten.agent.grundinfos) return { art: "abfrage", nummern: true, auftrag, pflicht: null, zeilen: null };
  if (gesendet) {
    const e = await infolisteEinstellungen(env).catch(() => null);
    const eigen = vorgang.angebot.infoliste || {};
    if (e && !e.aus && !eigen.aus) {
      const zeilen = eigen.punkte || e.heizlast;
      const ids = zeilen.flatMap(idsAusZeile);
      return { art: "angebot", nummern: false, auftrag, pflicht: GRUNDINFOS.filter((g) => ids.includes(g.id) && (g.pflicht || eigen.punkte)).map((g) => g.id), zeilen: zeilen.filter((z) => !idsAusZeile(z).length) };
    }
  }
  const zeilen = (await regelnLaden(env, "heizlast")).pflicht || [];
  const ids = zeilen.flatMap(idsAusZeile);
  return { art: "regeln", nummern: false, auftrag, pflicht: GRUNDINFOS.filter((g) => ids.includes(g.id)).map((g) => g.id), zeilen };
}

// EINE Prüfung für alle Stellen (Karte, Antwort-Entwurf, Erinnerung, Kunden-Seite, Heizlast-Projekt).
// fehlt_kunde = Wortlaut für den Kunden, ohne Dateien, die Mo erst ansehen muss.
export async function standFuer(env, p, mails) {
  const ag = p.daten.agent || {};
  const liste = await listeFuer(env, p);
  mails = mails || await kundenMails(env, p);
  const files = await dateien(env, p.id, mails);
  // Projekte von vor dieser Prüfung: Was damals nicht als fehlend galt, hatte die KI schon gefunden
  if (!ag.ki_da && !ag.grundinfos && ((ag.fehlt || []).length || (ag.phase && ag.phase !== "unterlagen_fehlen"))) {
    const offenAlt = (ag.fehlt || []).flatMap(idsAusZeile);
    ag.ki_da = GRUNDINFOS.map((g) => g.id).filter((id) => !offenAlt.includes(id));
  }
  const stand = grundinfosPruefen([...mails, ...linkNachrichten(p)], files, { hand: ag.hand, ki: ag.ki_da, pflicht: liste.pflicht || undefined, nummern: liste.nummern });
  stand.nummern = liste.nummern;
  const status = Object.fromEntries(stand.punkte.map((x) => [x.id, x]));
  const offen = (id) => status[id] && !status[id].ansehen && ["fehlt", "unklar"].includes(status[id].status);
  if (liste.art === "regeln") {
    // Wortlaut aus Mos Regeln; bei Sammelpunkten nur nennen, was davon wirklich fehlt
    stand.fehlt_kunde = liste.zeilen.filter((z) => idsAusZeile(z).some(offen)).map((z) => {
      const ids = idsAusZeile(z), rest = ids.filter(offen);
      if (ids.includes("plaene") && status.plaene.keine) return "Grundrisse: Wenn Sie keine haben, genügt eine einfache Skizze je Geschoss mit den Raummaßen (Handyfoto reicht). Oft liegen Pläne auch beim Bauamt.";
      const ohne = ids.includes("plaene") && /Datei fehlt\)$/.test(status.plaene.wert || "") ? " (in Ihrer Mail war leider kein Anhang dabei)" : "";
      return rest.length === ids.length ? z + ohne : rest.map((id) => GRUNDINFOS.find((g) => g.id === id).frage).join("; ");
    });
  } else stand.fehlt_kunde = GRUNDINFOS.filter((g) => status[g.id].pflicht && offen(g.id)).map((g) => g.name);
  // Eigene Punkte von Mo, die kein fester Punkt sind: kann der Code nicht prüfen, wird angezeigt
  stand.selbst_pruefen = (liste.zeilen || []).filter((z) => !idsAusZeile(z).length);
  return { stand, liste, mails, files, ki_da: ag.ki_da };
}

// Stand einer Abfrage für die Oberfläche
// nurLesen: nichts zuordnen (Claude-Zugang, src/auftragslage.js)
export async function abfrageStand(env, pid, { nurLesen = false } = {}) {
  const p = await projektLaden(env, pid);
  const entwuerfe = (await env.DB.prepare(`SELECT id, status, gesendet_am, eingang, entwurf_betreff FROM anfragen WHERE projekt_id=? AND quelle='agent' ORDER BY eingang`)
    .bind(pid).all()).results;
  const mails = await kundenMails(env, p);
  // Antworten, die nur über die Adresse gefunden wurden, gleich dem Projekt zuordnen (dann sieht sie auch der Heizlast-Agent)
  if (!nurLesen) for (const m of mails) if (!m.projekt_id) await env.DB.prepare("UPDATE anfragen SET projekt_id=? WHERE id=? AND (projekt_id='' OR projekt_id IS NULL)").bind(pid, m.id).run();
  const { stand, liste, files } = await standFuer(env, p, mails);
  const nachrichten = linkNachrichten(p).length;
  const erste = entwuerfe[0] || null;
  const gesendet = entwuerfe.filter((e) => e.status === "Gesendet");
  // Offener Entwurf: eigene Abfrage/Nachfrage oder die Nachfrage, die an einer Kundenmail hängt
  const nfId = p.daten.agent?.nachfrage_id || p.daten.agent?.grundinfos?.nachfrage_id || "";
  const nf = nfId ? await env.DB.prepare("SELECT id, status FROM anfragen WHERE id=?").bind(nfId).first() : null;
  const offenerEntwurf = [...entwuerfe].reverse().find((e) => e.status === "Entwurf bereit") || (nf && nf.status === "Entwurf bereit" ? nf : null)
    || (await env.DB.prepare("SELECT id, status FROM anfragen WHERE projekt_id=? AND status='Entwurf bereit' AND entwurf_text<>'' ORDER BY eingang DESC LIMIT 1").bind(pid).first());
  let schritt = "entwurf";
  if (mails.length || nachrichten || (!entwuerfe.length && files.length)) schritt = stand.vollstaendig ? "vollstaendig" : "antwort";
  else if (gesendet.length) schritt = "warten";
  return {
    projekt_id: pid, projekt_name: p.name, vorgang_id: p.vorgang_id || "", kunde: p.kunde, kunde_mail: p.kunde_mail, projekt_status: p.status, schritt, liste: liste.art, auftrag: liste.auftrag, nachrichten,
    abfrage_id: erste ? erste.id : "", entwurf_id: offenerEntwurf ? offenerEntwurf.id : "",
    gesendet_am: gesendet.length ? gesendet[gesendet.length - 1].gesendet_am : "",
    antworten: mails.map((m) => ({ id: m.id, eingang: m.eingang, betreff: m.betreff, anhaenge: m.anhaenge.length })),
    dateien: files, ...stand,
  };
}

// Alle Abfragen (für Kontakte und Übersicht), optional nur zu einer Mail-Adresse
export async function abfragenListe(env, mail = "") {
  // Kontakt-Akte: Abfragen und alle Projekte mit gesendetem Angebot bzw. Kundenmails; ohne Adresse nur die Abfragen
  const l = (await env.DB.prepare(`SELECT id, daten, kunde_mail FROM heizlast_projekte WHERE (json_extract(daten,'$.agent.grundinfos') IS NOT NULL
      ${mail ? "OR EXISTS (SELECT 1 FROM anfragen a WHERE a.projekt_id=heizlast_projekte.id)" : ""})
      ${mail ? "AND kunde_mail=?" : ""} ORDER BY geaendert DESC LIMIT 100`).bind(...(mail ? [String(mail).toLowerCase()] : [])).all()).results;
  const aus = [];
  for (const p of l) aus.push(await abfrageStand(env, p.id));
  return aus;
}

// Zweiter Entwurf mit nur dem, was noch fehlt
export async function nachfrageAnlegen(env, pid) {
  const s = await abfrageStand(env, pid);
  if (s.vollstaendig) throw new NutzerFehler("Es fehlt nichts mehr. Eine Nachfrage ist nicht nötig.");
  if (s.ansehen.length === s.fehlt.length) throw new NutzerFehler("Es sind Dateien da, die du zuerst ansehen musst. Danach „Ist da“ oder „Fehlt“ antippen.");
  if (!MAIL.test(s.kunde_mail || "")) throw new NutzerFehler("Beim Heizlast-Projekt fehlt die Mail-Adresse des Kunden.");
  if (s.entwurf_id) return { ok: true, schon: true, anfrage_id: s.entwurf_id };
  const p = await projektLaden(env, pid);
  const letzte = s.antworten.length ? await env.DB.prepare("SELECT id, quelle, status, message_id, betreff, von_name, bezug FROM anfragen WHERE id=?").bind(s.antworten[s.antworten.length - 1].id).first() : null;
  const name = (letzte && letzte.von_name) || p.kunde || "";
  const signatur = await signaturText(env, await regelnLaden(env, "heizlast"));
  const upload = s.fehlt.length ? await uploadAbsatz(env, pid).catch(() => "") : "";
  const betreff = letzte && letzte.betreff ? (/^re:/i.test(letzte.betreff) ? letzte.betreff : "Re: " + letzte.betreff) : "Ihre Heizlastberechnung: es fehlen noch ein paar Angaben";
  const text = nachfrageText({ name: istPerson(name) ? name : "", signatur, upload, stand: s });
  let id;
  if (letzte && letzte.quelle === "mail" && letzte.status !== "Gesendet") {
    // Antwort kam per Mail: Entwurf direkt an diese Mail hängen (ersetzt den Rückfrage-Entwurf der KI, damit es nur einen gibt,
    // und die Antwort bleibt im selben Mailverlauf)
    id = letzte.id;
    await env.DB.prepare(`UPDATE anfragen SET entwurf_betreff=?, entwurf_text=?, status='Entwurf bereit',
        verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
      .bind(betreff.slice(0, 180), text, JSON.stringify([zeitDE(), "Nachfrage zu fehlenden Grundinfos als Entwurf"]), jetzt(), id).run();
  } else id = await entwurfAnlegen(env, {
    pid, an: p.kunde_mail, name: istPerson(name) ? name : p.kunde, betreff: betreff.slice(0, 180), text,
    unterlagen: s.punkte.filter((x) => x.pflicht).map((x) => ({ name: x.name, status: x.status === "da" || x.status === "unbekannt" ? "vorhanden" : "fehlt" })),
    antwortAuf: (letzte && letzte.message_id) || "", bezug: (letzte && letzte.bezug) || "",
    zusammenfassung: "Nachfrage zu fehlenden Grundinfos",
  });
  p.daten.agent = p.daten.agent || {};
  p.daten.agent.fehlt = s.fehlt_kunde;
  p.daten.agent.nachfrage_id = id;
  (p.daten.agent.log = p.daten.agent.log || []).push([zeitDE(), "Nachfrage zu fehlenden Grundinfos als Entwurf angelegt: " + s.fehlt.join("; ")]);
  await env.DB.prepare("UPDATE heizlast_projekte SET daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(p.daten), jetzt(), pid).run();
  return { ok: true, anfrage_id: id };
}

// Antwort von Hand eintragen (Kunde hat angerufen, per WhatsApp oder an eine andere Adresse geschrieben)
export async function antwortEintragen(env, pid, body = {}) {
  const p = await projektLaden(env, pid);
  const text = String(body.text || "").trim();
  const anhaenge = (Array.isArray(body.anhaenge) ? body.anhaenge : String(body.anhaenge || "").split(/[,\n]/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
  if (!text && !anhaenge.length) throw new NutzerFehler("Bitte die Antwort des Kunden eintragen.");
  const id = "a:" + crypto.randomUUID();
  const z = jetzt();
  await env.DB.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, verlauf, angelegt, geaendert, postfach, projekt_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, "manuell", z, p.kunde_mail, p.kunde, "Antwort mit Grundinfos (von Hand eingetragen)", text.slice(0, 20000), JSON.stringify(anhaenge),
      "Erledigt", JSON.stringify([[zeitDE(), "Antwort des Kunden von Hand eingetragen"]]), z, z, "heizlast", pid).run();
  const s = await abfrageStand(env, pid);
  await standAnwenden(env, pid, `Antwort von Hand eingetragen: ${s.pflicht_da} von ${s.pflicht_gesamt} Pflichtangaben da`);
  return { ok: true, id, stand: s };
}

// Mo entscheidet einen Punkt selbst: „da“, „egal“ (mit Annahme rechnen), „fehlt“ oder "" (wieder automatisch)
export async function punktSetzen(env, pid, body = {}) {
  const g = GRUNDINFOS.find((x) => x.id === body.punkt);
  if (!g || !["da", "egal", "fehlt", ""].includes(body.wert ?? "")) throw new NutzerFehler("Unbekannter Punkt.");
  const p = await projektLaden(env, pid);
  const ag = (p.daten.agent = p.daten.agent || { phase: "unterlagen_fehlen", fehlt: [], log: [] });
  ag.hand = { ...(ag.hand || {}) };
  if (body.wert) ag.hand[g.id] = body.wert; else delete ag.hand[g.id];
  await env.DB.prepare("UPDATE heizlast_projekte SET daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(p.daten), jetzt(), pid).run();
  const wort = { da: "ist da", egal: "mit Annahme rechnen", fehlt: "fehlt", "": "wieder automatisch prüfen" }[body.wert || ""];
  await standAnwenden(env, pid, `Von dir gesetzt: ${g.name} – ${wort}`);
  const entwurfNeu = await entwurfAuffrischen(env, pid);
  return { ok: true, entwurf_neu: entwurfNeu, stand: await abfrageStand(env, pid) };
}

// Text für die Antwort auf die neueste Kundenmail eines laufenden Projekts
export async function folgeEntwurf(env, pid, { name = "", text = "", mitFrage = true } = {}) {
  const p = await projektLaden(env, pid);
  const { stand, liste } = await standFuer(env, p);
  const signatur = await signaturText(env, await regelnLaden(env, "heizlast"));
  const upload = stand.fehlt_kunde.length ? await uploadAbsatz(env, pid).catch(() => "") : "";
  const n = istPerson(name) ? name : istPerson(p.kunde) ? p.kunde : "";
  const besonders = await besondererEntwurf(env, pid, { name: n, text, p, liste, signatur, mitFrage });
  if (besonders) return besonders;
  if (liste.auftrag === "angebot" && sagtZu(text)) return zusageText({ name: n, signatur, upload, stand });
  return folgeText({ name: n, signatur, upload, stand, auftrag: liste.auftrag, frage: mitFrage && kundenFragen(text).length > 0 });
}

// Absage, Preisfrage, Storno, Reklamation, „schon bezahlt“ und alles nach der Lieferung (src/anliegen.js); "" = normale Mail zu Unterlagen
export async function besondererEntwurf(env, pid, { name = "", text = "", p = null, liste = null, signatur = null, mitFrage = true } = {}) {
  p = p || (await projektLaden(env, pid));
  liste = liste || (await listeFuer(env, p));
  const lage = ["Geliefert", "Abgeschlossen"].includes(p.status) ? "geliefert" : liste.auftrag;
  const t = anliegenText(text, { lage, fragt: mitFrage && kundenFragen(text).length > 0 });
  if (!t) return "";
  if (signatur == null) signatur = await signaturText(env, await regelnLaden(env, "heizlast"));
  return `${anrede(istPerson(name) ? name : p.kunde)}\n\n${t}\n\n${signatur}`.replace(/\n{3,}/g, "\n\n").trim();
}

// Kunde hat gerade zugesagt: bedanken, nicht noch einmal um die Zusage bitten. Verbindlich wird es erst mit Mos Auftragsbestätigung.
function zusageText({ name, signatur, upload, stand }) {
  const fehlt = fehlZeilen(stand);
  return `${anrede(name)}

vielen Dank für Ihren Auftrag. Sie bekommen dazu gleich eine Auftragsbestätigung von mir.
${fehlt.length ? `\nDamit ich mit der Berechnung starten kann, fehlt mir noch:\n\n${fehlt.join("\n")}\n\nWas Sie nicht wissen, ist kein Problem: Dann treffe ich begründete Annahmen.${upload ? "\n\n" + upload : ""}\n` : ""}
${signatur}`.replace(/\n{3,}/g, "\n\n").trim();
}

// Offenen automatischen Entwurf nach einer Änderung neu schreiben. Von Mo geänderte Texte bleiben unangetastet.
export async function entwurfAuffrischen(env, pid) {
  const a = await env.DB.prepare(`SELECT id, text, von_name, entwurf_text, pruefung FROM anfragen WHERE projekt_id=? AND quelle<>'agent' AND status='Entwurf bereit' ORDER BY eingang DESC LIMIT 1`).bind(pid).first();
  if (!a) return false;
  const pr = js(a.pruefung, {});
  const p = await projektLaden(env, pid);
  // Erste Antwort der KI: nur die Liste „fehlt noch“ nachziehen, der übrige Text bleibt
  const nurListe = !!pr.liste_text && ohneLink(pr.liste_text) === ohneLink(a.entwurf_text);
  const eigen = !nurListe && (!pr.auto_text || ohneLink(pr.auto_text) !== ohneLink(a.entwurf_text));
  const neu = eigen ? a.entwurf_text : nurListe ? listeErsetzen(a.entwurf_text, (p.daten.agent && p.daten.agent.fehlt) || []) : await folgeEntwurf(env, pid, { name: a.von_name, text: a.text });
  if (nurListe) pr.liste_text = neu; else if (!eigen) pr.auto_text = neu;
  pr.fehlt = (p.daten.agent && p.daten.agent.fehlt) || [];
  await env.DB.prepare("UPDATE anfragen SET entwurf_text=?, pruefung=?, geaendert=? WHERE id=?").bind(neu, JSON.stringify(pr), jetzt(), a.id).run();
  return !eigen;
}

export async function grundinfosApi(env, pfad, m, body, url) {
  let r;
  if (pfad === "/grundinfos" && m === "GET") return { abfragen: await abfragenListe(env, url ? url.searchParams.get("mail") || "" : "") };
  if (pfad === "/grundinfos" && m === "POST") return await abfrageAnlegen(env, body || {});
  if ((r = pfad.match(/^\/grundinfos\/([^/]+)$/)) && m === "GET") return await abfrageStand(env, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/grundinfos\/([^/]+)\/nachfragen$/)) && m === "POST") return await nachfrageAnlegen(env, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/grundinfos\/([^/]+)\/antwort$/)) && m === "POST") return await antwortEintragen(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/grundinfos\/([^/]+)\/punkt$/)) && m === "POST") return await punktSetzen(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/grundinfos\/zuordnung\/([^/]+)$/)) && m === "GET") return await zuordnungVorschlaege(env, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/grundinfos\/zuordnung\/([^/]+)$/)) && m === "POST") return await mailUmhaengen(env, decodeURIComponent(r[1]), String((body && body.projekt_id) || ""));
  return null;
}
