// =====================================================================
//  Kundendaten aus Mails und Formularen sicher herauslesen (fester Code, keine KI)
//  - Formularfelder („vorname: Max“, „Telefon: …“) aus Formspree-Mails
//  - Anschrift (Straße Hausnummer, PLZ Ort), Telefonnummer, Gebäudetyp
//  - Download-Links zu Plänen (Formular-Uploads, Dropbox, direkte PDF-/Bild-Links)
//  Die KI-Prüfung (Llama) ergänzt das, überschreibt es aber nicht.
// =====================================================================

import { FIRMA_STANDARD } from "./firma.js";

// Unsere Anschrift steht unter jeder Mail. Zitiert ein Kunde sie ohne „>“, darf sie nicht als seine gelten.
const EIGENE = new RegExp(FIRMA_STANDARD.strasse.replace(/\s+/g, "\\s+") + "[\\s,·]*" + FIRMA_STANDARD.ort.replace(/\s+/g, "\\s+"), "gi");
export const ohneEigeneAnschrift = (t) => String(t || "").replace(EIGENE, "");

// Zitierte frühere Mails und Signaturen abschneiden, damit nicht unsere eigene Anschrift gefunden wird
export function eigenerText(text) {
  return ohneEigeneAnschrift(text).replace(/\r\n/g, "\n")
    .split(/\n\s*(?:Am .{5,120}schrieb.{0,80}:|-{2,}\s*(?:Original|Ursprüngliche)|Von:\s.+\n(?:Gesendet|Datum):|On .{5,120}wrote:)/)[0]
    .split("\n").filter((z) => !/^\s*>/.test(z)).join("\n");
}

const FELDER = {
  vorname: /^(vorname|first[ _-]?name)$/i,
  nachname: /^(nachname|name|last[ _-]?name|familienname)$/i,
  telefon: /^(telefon|tel|telefonnummer|phone|handy|mobil)$/i,
  mail: /^(e-?mail|mail)$/i,
  gebaeudetyp: /^(gebäudetyp|gebaeudetyp|gebäudeart|objektart)$/i,
  anfrage_als: /^(anfrage[ _]als|sie fragen an als)$/i,
  strasse: /^(straße|strasse|str|adresse|anschrift)$/i,
  ort: /^(ort|plz\s*\/?\s*ort|wohnort|stadt)$/i,
  nachricht: /^(nachricht|message|text|bemerkung)$/i,
};

// „feld: wert“-Zeilen (Formspree schreibt sie so in die Mail)
export function formularFelder(text) {
  const aus = {};
  for (const z of String(text || "").split("\n")) {
    const m = z.match(/^\s*([A-Za-zÄÖÜäöüß_ -]{2,30}?)\s*:\s*(.+?)\s*$/);
    if (!m) continue;
    for (const [k, re] of Object.entries(FELDER)) if (re.test(m[1].trim()) && !aus[k]) aus[k] = m[2].slice(0, 300);
  }
  return aus;
}

const WORT = "[A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ]?[a-zäöüß]+)*";
const STRASSE = new RegExp(`((?:(?:Am|An der|An den|Auf dem|Auf der|Im|In der|In den|Zum|Zur|Alte|Alter|Neue|Neuer|Kleine|Große|Obere|Untere|Hinter der|Unter den|Vor dem)\\s)?` +
  `(?:${WORT}[- ])?(?:[A-ZÄÖÜ][a-zäöüß]*(?:straße|strasse|str\\.|weg|allee|platz|ring|gasse|damm|pfad|steig|ufer|chaussee|hof|berg|feld|markt|graben|kamp|wall)|Straße|Strasse|Str\\.|Weg|Allee|Platz|Ring|Gasse|Damm)|` +
  `(?:Am|An der|Auf dem|Auf der|Im|In der|Zum|Zur)\\s${WORT})\\s+(\\d{1,4}\\s?[a-zA-Z]?(?:\\s?[-–]\\s?\\d{1,4}[a-zA-Z]?)?)\\b`);
// Vorwörter wie „Adresse Teststraße 12“ nicht als Teil des Straßennamens übernehmen
export const VORWORT = /^(?:(?:zu[mr]?|für|das|unser|mein)\s+(?:das\s+)?(?:Haus|Gebäude|Objekt|Adresse)|Adresse|Anschrift|Objekt|Objektadresse|Gebäude|Haus|Standort|Lage|Bauvorhaben|Straße|Strasse)[\s:,-]+/i;
const PLZ_ORT = new RegExp(`\\b(\\d{5})\\s+((?:Bad|Sankt|St\\.|Bergisch|Königs|Hansestadt|Lutherstadt)\\s${WORT}|${WORT}(?:\\s(?:am|an der|im|in der|bei|ob der|vor der)\\s${WORT}|\\s\\(${WORT}\\))?)`);
const TELEFON = /(?:(?:tel(?:efon)?|mobil|handy|fon|phone)\.?\s*:?\s*)?((?:\+49|0049|0)[\s\-/()]*\d(?:[\s\-/()]*\d){6,13})/i;

export function kundenAngaben(text, { eigeneTelefone = [] } = {}) {
  const t = eigenerText(text);
  const f = formularFelder(t);
  const g = {};
  const name = [f.vorname, f.nachname].filter(Boolean).join(" ").trim();
  if (name && !/@/.test(name)) g.name = name;
  if (f.gebaeudetyp) g.gebaeudetyp = f.gebaeudetyp;
  if (f.anfrage_als) g.anfrage_als = f.anfrage_als; // Eigentümer, SHK-Fachbetrieb, Energieberater … (Formular heizlast-profi.de)
  const quelle = [f.strasse, f.ort, t].filter(Boolean).join("\n");
  const s = quelle.match(STRASSE);
  if (s) g.strasse = `${s[1].trim().replace(VORWORT, "")} ${s[2].replace(/\s+/g, "")}`;
  const o = quelle.match(PLZ_ORT);
  if (o && !/^0{5}$/.test(o[1])) { g.plz = o[1]; g.ort = o[2].replace(/[.,]$/, ""); }
  const eigene = eigeneTelefone.map((x) => String(x).replace(/\D/g, "").replace(/^49/, "0"));
  for (const kand of [f.telefon, ...[...t.matchAll(new RegExp(TELEFON, "gi"))].map((m) => m[1])]) {
    if (!kand) continue;
    const ziffern = String(kand).replace(/\D/g, "").replace(/^0049|^49/, "0");
    if (ziffern.length < 8 || ziffern.length > 15 || eigene.includes(ziffern)) continue;
    if (/^\d{5}$/.test(String(kand).trim())) continue; // PLZ
    g.telefon = String(kand).trim().replace(/\s{2,}/g, " ");
    break;
  }
  const adresse = [g.strasse, [g.plz, g.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  if (adresse) g.adresse = adresse;
  return g;
}

// Links zu Dateien, die der Agent selbst herunterladen kann
export function dateiLinks(text) {
  const aus = [];
  const gesehen = new Set();
  for (const m of String(text || "").matchAll(/https:\/\/[^\s<>"')\]]+/g)) {
    let url = m[0].replace(/[.,;:!?]+$/, "");
    let u;
    try { u = new URL(url); } catch (e) { continue; }
    const pfad = decodeURIComponent(u.pathname);
    const name = pfad.split("/").pop() || "Datei";
    const endung = (name.toLowerCase().match(/\.(pdf|png|jpe?g|webp|heic|dwg|dxf|zip|docx?|xlsx?)$/) || [])[1];
    const formular = /(^|\.)formspree\.io$/.test(u.hostname) || /formspree/.test(u.hostname);
    if (/(^|\.)dropbox\.com$/.test(u.hostname) && endung) { u.searchParams.set("dl", "1"); url = u.toString(); }
    else if (!endung && !formular) continue;
    if (gesehen.has(url)) continue;
    gesehen.add(url);
    aus.push({ url, name: name.slice(0, 200), typ: typVonEndung(endung) });
  }
  return aus.slice(0, 10);
}

export function typVonEndung(e) {
  return ({ pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", heic: "image/heic",
    dwg: "application/acad", dxf: "application/dxf", zip: "application/zip", doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })[e] || "application/octet-stream";
}

// Andere Hinweise auf Plan-Links, die der Agent nicht selbst laden kann (WeTransfer, Google Drive, OneDrive …)
export function fremdeLinks(text) {
  return [...new Set([...String(text || "").matchAll(/https:\/\/(?:[\w-]+\.)*(wetransfer\.com|we\.tl|drive\.google\.com|1drv\.ms|onedrive\.live\.com|magentacloud\.de|icloud\.com|filemail\.com)\/[^\s<>"')\]]*/gi)].map((m) => m[0].replace(/[.,;:!?]+$/, "")))].slice(0, 5);
}
