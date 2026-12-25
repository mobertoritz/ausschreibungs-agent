// =====================================================================
//  Projekte: von der Anfrage über Angebot und Zusage bis zur Rechnung
//  1. Angebot: aus einer Anfrage (oder von Hand) mit Paketpreis, fortlaufende Nummer AN-JJJJ-NNN, PDF
//  2. Zusage: Projektnummer JJJJ-NNN, To-do mit Frist, Karte in der Pipeline,
//     optional Drive-Ordner + Zeile in der Projektliste (Google Apps Script, siehe google/projektablage.gs)
//  3. Rechnung: aus Paket oder Stunden, fortlaufende Nummer RE-JJJJ-NNN, PDF, offene Einnahme im Reiter Geld
//  Nichts verlässt das Haus ohne Mos Klick: Mails nur über /senden (Knopf in der App, mit Rückfrage).
//  Kleinunternehmer nach § 19 UStG: keine Umsatzsteuer, Hinweis steht auf jedem Beleg.
// =====================================================================
import { belegPdf, MARKEN, summe, euro, datumDE, cent } from "./beleg-pdf.js";
import { mailIdMerken } from "./agent.js";
import { postfachSenden, postfachEingerichtet, regelnLaden, signaturText } from "./anfragen.js";
import { NutzerFehler } from "./fehler.js";
import { firmaLaden, firmaSpeichern } from "./firma.js";
import { heizlastFuerVorgang, heizlastZuVorgang, bezahlteHeizlastAbschliessen, heizlastArchivieren, heizlastZurueckholen } from "./verknuepfung.js";
import { kundenAngaben } from "./kundendaten.js";
import { linkFuer, linkOeffnungen } from "./kundenlink.js";
import { rechtEinstellungen, rechtSpeichern, rechtFuerKunden } from "./rechtliches.js";
import { xrechnungXml, xrechnungFehlt } from "./e-rechnung.js";
import { infolisteFuer, infolisteMailAbsatz, infolistePdf, infolisteEinstellungen, infolisteSpeichern, angebotInfolisteSauber } from "./infoliste.js";

export const VORGANG_SCHEMA =
  `CREATE TABLE IF NOT EXISTS vorgaenge (id TEXT PRIMARY KEY, marke TEXT DEFAULT 'heizlast', status TEXT DEFAULT 'Angebot in Arbeit',
     titel TEXT DEFAULT '', anfrage_id TEXT DEFAULT '', kunde TEXT DEFAULT '{}', projekt_nr TEXT DEFAULT '',
     angebot TEXT DEFAULT '{}', rechnung TEXT DEFAULT '{}', frist TEXT DEFAULT '', drive TEXT DEFAULT '{}',
     aufgabe_id TEXT DEFAULT '', treffer_id TEXT DEFAULT '', buchung_id TEXT DEFAULT '', notiz TEXT DEFAULT '',
     verlauf TEXT DEFAULT '[]', angelegt TEXT, geaendert TEXT)`;

export const STATUS = ["Angebot in Arbeit", "Angebot gesendet", "Beauftragt", "Rechnung gestellt", "Bezahlt", "Abgelehnt"];

// Paketpreise (Mo ändert sie in der App unter Projekte → Einstellungen)
export const STANDARD_PAKETE = {
  heizlast: [
    { text: "Raumweise Heizlastberechnung nach DIN EN 12831 für ein Einfamilienhaus, mit Bericht als PDF (Nachweis für BAFA/KfW)", einheit: "psch.", preis: 199 },
    { text: "Raumweise Heizlastberechnung nach DIN EN 12831 für ein Zwei- oder Mehrfamilienhaus, mit Bericht als PDF", einheit: "psch.", preis: 349 },
    { text: "Leistungen nach Aufwand", einheit: "Std.", preis: 0, stunden: true },
  ],
  // Festpreise wie auf bimundcad.de (von Mo freigegeben 19.12.2026)
  bim: [
    { text: "Entwässerungsgesuch Ein- oder Zweifamilienhaus nach DIN 1986-100, Anschluss an den Kanal: Bemessung Schmutz- und Regenwasser, Lageplan, Grundriss und Schnitt der Entwässerung, Rückstauebene und Hebeanlage falls nötig, Formulare der Kommune", einheit: "psch.", preis: 750 },
    { text: "Entwässerungsgesuch Ein- oder Zweifamilienhaus mit Versickerung nach DIN 1986-100: wie Einfamilienhaus, dazu Mulde, Rigole oder Schacht nach DWA-A 138-1, Rückhaltung und Drosselabfluss, Nachweis mit Bodenkennwert aus dem Gutachten", einheit: "psch.", preis: 950 },
    { text: "Entwässerungsgesuch Mehrfamilienhaus bis 6 Wohneinheiten nach DIN 1986-100: Kanal oder Versickerung, Strangschema Schmutzwasser, Bemessung Fall- und Grundleitungen, Formulare der Kommune", einheit: "psch.", preis: 1250 },
    { text: "Überflutungsnachweis nach DIN 1986-100 (zusätzlich zum Entwässerungsgesuch)", einheit: "psch.", preis: 250 },
    { text: "Lüftungskonzept nach DIN 1946-6 für Wohnung oder Einfamilienhaus bis 10 Räume: Nachweis Lüftung zum Feuchteschutz, Entscheidung über lüftungstechnische Maßnahmen, Lüftungsstufen FL, RL, NL, IL, Bericht als PDF", einheit: "psch.", preis: 390 },
    { text: "Lüftungskonzept und Auslegung nach DIN 1946-6 für Wohnung oder Einfamilienhaus bis 10 Räume: wie Konzept, dazu Volumenströme je Raum, Überströmöffnungen, Außenluftdurchlässe, Ventilatoren oder zentrales Gerät, Eintrag in die Grundrisse, Geräte- und Stückliste", einheit: "psch.", preis: 590 },
    { text: "Lüftungskonzept und Auslegung nach DIN 1946-6 für ein Mehrfamilienhaus bis 6 Wohneinheiten: je Wohnung, gleiche Wohnungstypen zusammengefasst, Schacht- und Leitungsführung im Schema, Zusammenstellung für die Ausschreibung", einheit: "psch.", preis: 990 },
    { text: "Lüftungskonzept: Zuschlag je weiterer Raum über 10", einheit: "Raum", preis: 25 },
    { text: "TGA-Planung (Gewerke und Leistungsphasen nach HOAI laut Anfrage), pauschal", einheit: "psch.", preis: 0 },
    { text: "BIM-Datenarbeit: Attribute befüllen und prüfen, Positionsnummern, Ortskennzeichnung, nach Aufwand", einheit: "Std.", preis: 0, stunden: true },
  ],
};

// Preisrechner im Angebot (public/preisrechner.js): Eilzuschlag, Aufpreis je Wohneinheit, Partnerrabatt
export const PREISREGELN_STANDARD = { eil_prozent: 50, eil_stunden: 24, eil_werktage_bim: 2, we_ab: 3, we_aufpreis: 40, partner_rabatt: 0 };
function preisregelnSauber(p) {
  const n = (v, max) => Math.min(max, Math.max(0, Math.round((Number(v) || 0) * 100) / 100));
  return { eil_prozent: n(p.eil_prozent, 200), eil_stunden: n(p.eil_stunden, 240) || 24, eil_werktage_bim: Math.round(n(p.eil_werktage_bim, 30)) || 2, we_ab: Math.max(2, Math.round(n(p.we_ab, 50))) || 3,
    we_aufpreis: n(p.we_aufpreis, 10000), partner_rabatt: n(p.partner_rabatt, 50) };
}

// Frühere Standardpakete: stehen sie unverändert in den gespeicherten Paketen, kommen die neuen Festpreise an ihre Stelle
const ALTE_STANDARD_PAKETE = ["Entwässerungsgesuch Einfamilienhaus nach DIN 1986-100: Lageplan und Grundrisse der Grundstücksentwässerung, Schnitte, Bemessung, Formulare der Kommune", "Entwässerungsgesuch Mehrfamilienhaus nach DIN 1986-100: Lageplan und Grundrisse der Grundstücksentwässerung, Schnitte, Bemessung, Überflutungsnachweis, Formulare der Kommune", "Lüftungskonzept nach DIN 1946-6 für ein Ein- oder Zweifamilienhaus: Feststellung der Notwendigkeit lüftungstechnischer Maßnahmen, Nachweis Lüftung zum Feuchteschutz, Empfehlung Lüftungssystem, Bericht als PDF"];
export function paketeAuffrischen(gespeichert) {
  // Mehrfamilienhaus stand früher ohne Preis in der Liste: Ab-Preis von Mo (22.12.2026) einsetzen
  const mfh = STANDARD_PAKETE.heizlast[1];
  if (gespeichert && Array.isArray(gespeichert.heizlast)) gespeichert = { ...gespeichert, heizlast: gespeichert.heizlast.map((p) => p.text === mfh.text && !Number(p.preis) ? { ...p, preis: mfh.preis } : p) };
  const l = gespeichert && Array.isArray(gespeichert.bim) ? gespeichert.bim : null;
  if (!l || !l.some((p) => ALTE_STANDARD_PAKETE.includes(p.text))) return gespeichert;
  const neu = STANDARD_PAKETE.bim.filter((p) => /^(Entwässerungsgesuch|Überflutungsnachweis|Lüftungskonzept)/.test(p.text) && !l.some((x) => x.text === p.text));
  const i = l.findIndex((p) => ALTE_STANDARD_PAKETE.includes(p.text));
  const rest = l.filter((p) => !ALTE_STANDARD_PAKETE.includes(p.text));
  rest.splice(Math.min(i, rest.length), 0, ...neu);
  return { ...gespeichert, bim: rest };
}

// Beauftragt wird nie von selbst: Der Kunde sagt Bescheid, Mo prüft und bestätigt
const AUFTRAG_ALT = "Zur Beauftragung genügt eine kurze Antwort per E-Mail.";
const AUFTRAG_SATZ = "Wenn Sie beauftragen möchten, genügt eine kurze Antwort per E-Mail. Ich prüfe dann alles; der Auftrag kommt mit meiner Auftragsbestätigung zustande.";
export const STANDARD_TEXTE = {
  angebot_einleitung: "vielen Dank für Ihre Anfrage. Gern biete ich Ihnen folgende Leistung an:",
  angebot_schluss_heizlast: "Die Berechnung liegt etwa 48 Stunden nach Eingang der vollständigen Unterlagen vor. Sie erhalten einen Bericht als PDF.\nZur Beauftragung genügt eine kurze Antwort per E-Mail. Die Rechnung erhalten Sie nach Lieferung.",
  angebot_schluss_bim: "Grundlage sind die von Ihnen übergebenen Unterlagen. Mehraufwand durch spätere Planänderungen rechne ich nach Absprache nach Aufwand ab.\nZur Beauftragung genügt eine kurze Antwort per E-Mail. Die Rechnung erhalten Sie nach Lieferung.",
  rechnung_einleitung: "vielen Dank für Ihren Auftrag. Für die erbrachten Leistungen berechne ich Ihnen:",
  rechnung_schluss: "Bitte überweisen Sie den Rechnungsbetrag bis zum {faellig} ohne Abzug unter Angabe der Rechnungsnummer {nummer} auf das unten genannte Konto.",
};

const STANDARD_ABSENDER = { name: "Moritz Eisbach", strasse: "Hasenpfad 63", ort: "42929 Wermelskirchen", tel: "01525 2190276",
  steuernummer: "", iban: "", bic: "", bank: "" };

const jetzt = () => new Date().toISOString();
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
// Feste Feiertage und die beweglichen um Ostern (NRW)
function feiertag(iso) {
  if (["01-01", "05-01", "10-03", "11-01", "12-25", "12-26"].includes(iso.slice(5))) return true;
  const j = +iso.slice(0, 4), a = j % 19, b = Math.floor(j / 100), c = j % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7, f = Math.floor((a + 11 * d + 22 * e) / 451), n = d + e - 7 * f + 114;
  const ostern = `${j}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
  return [-2, 1, 39, 50, 60].some((t) => plusTage(ostern, t) === iso);
}
// Vorgabe für „Lieferung bis“: nie auf ein Wochenende oder einen Feiertag
export function lieferfrist(marke, ab = heuteISO()) {
  let t = plusTage(ab, marke === "bim" ? 7 : 3);
  while ([0, 6].includes(new Date(t + "T12:00:00Z").getUTCDay()) || feiertag(t)) t = plusTage(t, 1);
  return t;
}
const plusTage = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });
const js = (t, ersatz) => { try { const v = JSON.parse(t || ""); return v == null ? ersatz : v; } catch (e) { return ersatz; } };

async function einst(env, k) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(k).first();
  return r ? r.wert : "";
}
const setzeEinst = (env, k, v) => env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(v)).run();

export async function belegEinstellungen(env) {
  const [abs, pak, tx, ziel, gueltig, hookUrl, hookToken, sts, preis] = await Promise.all(["beleg_absender", "beleg_pakete", "beleg_texte",
    "beleg_zahlungsziel", "beleg_gueltig", "google_hook_url", "google_hook_token", "stundensatz", "preisregeln"].map((k) => einst(env, k)));
  const jahr = heuteISO().slice(0, 4);
  const nr = {};
  for (const art of ["angebot", "projekt", "rechnung"]) nr[art] = (Number(await einst(env, `nr_${art}_${jahr}`)) || 0) + 1;
  // Als Buchung schon vergebene Rechnungsnummern überspringen, so wie beim Festschreiben
  const reVor = `RE-${jahr}-`;
  const vergeben = new Set((await env.DB.prepare("SELECT nummer FROM buchungen WHERE art='einnahme' AND nummer LIKE ?").bind(reVor + "%").all()).results.map((x) => x.nummer));
  while (vergeben.has(reVor + String(nr.rechnung).padStart(3, "0"))) nr.rechnung++;
  const firma = await firmaLaden(env);
  const nichtLeer = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null && String(v).trim() !== ""));
  return {
    absender: { ...STANDARD_ABSENDER, ...nichtLeer(js(abs, {})), ...nichtLeer(firma) },
    pakete: { ...STANDARD_PAKETE, ...paketeAuffrischen(js(pak, {})) },
    texte: Object.fromEntries(Object.entries({ ...STANDARD_TEXTE, ...js(tx, {}) }).map(([k, t]) => [k, String(t ?? "").replace(AUFTRAG_ALT, AUFTRAG_SATZ)])),
    recht: await rechtEinstellungen(env),
    zahlungsziel: Number(ziel) || 14, gueltig: Number(gueltig) || 30, stundensatz: Number(sts) || 0,
    google: { url: hookUrl ? "(hinterlegt)" : "", token: hookToken ? "(hinterlegt)" : "", eingerichtet: !!(hookUrl && hookToken) },
    frist: { heizlast: lieferfrist("heizlast"), bim: lieferfrist("bim") },
    naechste: nr, jahr, preisregeln: { ...PREISREGELN_STANDARD, ...js(preis, {}) },
    infoliste: await infolisteEinstellungen(env),
  };
}

// Fortlaufende Nummer je Art und Jahr (Zähler in der Datenbank, atomar hochgezählt)
async function naechsteNummer(env, art) {
  const jahr = heuteISO().slice(0, 4);
  const vor = { angebot: "AN-", rechnung: "RE-", projekt: "" }[art];
  for (let i = 0; i < 50; i++) {
    const r = await env.DB.prepare(`INSERT INTO einstellungen (schluessel, wert) VALUES (?, '1')
      ON CONFLICT(schluessel) DO UPDATE SET wert = CAST(wert AS INTEGER) + 1 RETURNING wert`).bind(`nr_${art}_${jahr}`).first();
    const nr = `${vor}${jahr}-${String(Number(r.wert)).padStart(3, "0")}`;
    // Sicherheitsnetz: keine Nummer doppelt, auch wenn der Zähler zurückgestellt wurde. Rechnungen: auch alte Einnahmen,
    // Abschläge, stornierte Rechnungen und Stornorechnungen. Angebote: auch geänderte Fassungen („AN-2026-001-V2“).
    const da = art === "rechnung"
      ? await env.DB.prepare("SELECT 1 FROM buchungen WHERE art='einnahme' AND nummer=? UNION SELECT 1 FROM vorgaenge WHERE instr(rechnung, ?) > 0").bind(nr, `"nummer":"${nr}"`).first()
      : art === "angebot"
        ? await env.DB.prepare("SELECT 1 FROM vorgaenge WHERE json_extract(angebot,'$.nummer')=? OR json_extract(angebot,'$.nummer') LIKE ?").bind(nr, nr + "-V%").first()
        : await env.DB.prepare("SELECT 1 FROM vorgaenge WHERE projekt_nr=?").bind(nr).first();
    if (da) continue;
    return nr;
  }
  throw new NutzerFehler("Keine freie Nummer gefunden. Bitte unter Projekte → Einstellungen die nächste Nummer prüfen.", 409);
}

const SPERRE_MS = 60000; // so lange darf Festschreiben/Stornieren höchstens dauern
function zeile(r) {
  const v = { ...r, kunde: js(r.kunde, {}), angebot: js(r.angebot, {}), rechnung: js(r.rechnung, {}), drive: js(r.drive, {}), verlauf: js(r.verlauf, []) };
  if (v.rechnung.sperre) { if (Date.now() - Date.parse(v.rechnung.sperre) < SPERRE_MS) v.gesperrt = true; delete v.rechnung.sperre; }
  return v;
}
export async function laden(env, id) {
  const r = await env.DB.prepare("SELECT * FROM vorgaenge WHERE id=?").bind(id).first();
  if (!r) throw new NutzerFehler("Projekt nicht gefunden.", 404);
  return zeile(r);
}
const KONFLIKT = "konflikt";
// Schreibt nur, wenn das Projekt seit dem Laden nicht geändert wurde. Sonst könnte z. B. ein älterer Stand
// aus einem zweiten Fenster eine gerade festgeschriebene Rechnung überschreiben.
export async function speichern(env, v, eintrag) {
  if (v.gesperrt) throw Object.assign(new NutzerFehler("Zu diesem Projekt wird gerade eine Rechnung geschrieben. Bitte einen Moment warten.", 409), { art: KONFLIKT });
  if (eintrag) v.verlauf = [...(v.verlauf || []), [zeitDE(), eintrag]];
  const vorher = v.geaendert || null;
  let t = jetzt();
  if (vorher && t <= vorher) t = new Date(Date.parse(vorher) + 1).toISOString();
  const x = await env.DB.prepare(`UPDATE vorgaenge SET marke=?, status=?, titel=?, anfrage_id=?, kunde=?, projekt_nr=?, angebot=?, rechnung=?, frist=?,
      drive=?, aufgabe_id=?, treffer_id=?, buchung_id=?, notiz=?, verlauf=?, geaendert=? WHERE id=? AND geaendert IS ?`)
    .bind(v.marke, v.status, v.titel, v.anfrage_id || "", JSON.stringify(v.kunde || {}), v.projekt_nr || "", JSON.stringify(v.angebot || {}),
      JSON.stringify(v.rechnung || {}), v.frist || "", JSON.stringify(v.drive || {}), v.aufgabe_id || "", v.treffer_id || "", v.buchung_id || "",
      v.notiz || "", JSON.stringify(v.verlauf || []), t, v.id, vorher).run();
  if (x && x.meta && x.meta.changes === 0) throw Object.assign(new NutzerFehler("Das Projekt wurde gerade an anderer Stelle geändert. Bitte neu laden und nochmal versuchen.", 409), { art: KONFLIKT });
  v.geaendert = t;
  return v;
}
// Laden, ändern, speichern; kam etwas dazwischen, mit dem frischen Stand wiederholen
export async function aendernSicher(env, id, tun) {
  for (let i = 0; ; i++) {
    const v = await laden(env, id);
    const eintrag = await tun(v);
    try { return await speichern(env, v, eintrag || ""); }
    catch (e) { if (e.art !== KONFLIKT || i >= 5) throw e; await new Promise((ok) => setTimeout(ok, 60 * (i + 1))); }
  }
}
// Schritte, die Nummern vergeben und buchen, laufen je Projekt nur einmal gleichzeitig (Doppelklick, zwei Fenster)
async function mitSperre(env, id, tun) {
  let da = null;
  for (let i = 0; i < 2 && !da; i++) {
    const v = await laden(env, id);
    if (v.gesperrt) throw new NutzerFehler("Dieser Schritt läuft gerade schon. Bitte einen Moment warten.", 409);
    let t = jetzt();
    if (v.geaendert && t <= v.geaendert) t = new Date(Date.parse(v.geaendert) + 1).toISOString();
    const x = await env.DB.prepare("UPDATE vorgaenge SET rechnung=json_set(COALESCE(NULLIF(rechnung,''),'{}'),'$.sperre',?), geaendert=? WHERE id=? AND geaendert IS ?")
      .bind(jetzt(), t, id, v.geaendert || null).run();
    if (!x || !x.meta || x.meta.changes !== 0) da = t;
  }
  if (!da) throw new NutzerFehler("Das Projekt wurde gerade an anderer Stelle geändert. Bitte nochmal versuchen.", 409);
  try {
    const v = await laden(env, id);
    delete v.gesperrt;
    return await tun(v); // speichern() schreibt ohne Sperre zurück
  } finally {
    await env.DB.prepare("UPDATE vorgaenge SET rechnung=json_remove(rechnung,'$.sperre') WHERE id=? AND json_extract(rechnung,'$.sperre') IS NOT NULL").bind(id).run().catch(() => {});
  }
}

// ---------------------------------------------------------------------
//  Fassungen des Angebots: Was der Kunde bekommen hat, bleibt gespeichert (angebot.gesendet_stand).
//  Eine Änderung danach ist eine neue Fassung mit eigener Nummer (AN-2026-001-V2). Bis sie gesendet ist,
//  gilt für den Kunden (Kunden-Link, Zusage, Nachfrage) weiter die zuletzt gesendete.
// ---------------------------------------------------------------------
const FASSUNG_FELDER = ["nummer", "datum", "gueltig_bis", "betreff", "einleitung", "positionen", "schluss", "zusatz"];
const fassungText = (a) => { const t = (x) => String(x ?? "").replace(/\r/g, "").trim();
  const pos = (l) => (l || []).map((p) => [t(p.text), Number(p.menge) || 0, t(p.einheit), Number(p.preis) || 0]);
  return JSON.stringify([t(a.datum), t(a.gueltig_bis), t(a.betreff), t(a.einleitung), t(a.schluss), pos(a.positionen), pos(a.zusatz)]); };
const fassungVon = (a) => structuredClone(Object.fromEntries(FASSUNG_FELDER.map((k) => [k, a[k] ?? (k === "positionen" || k === "zusatz" ? [] : "")])));
export const angebotGeaendert = (a) => !!(a && a.gesendet_stand && fassungText(a) !== fassungText(a.gesendet_stand));
// auftrag_stand = was bei der Zusage vereinbart wurde (mit gewählten Zusatzleistungen)
export const angebotFuerKunden = (a) => (a && (a.auftrag_stand || a.gesendet_stand) ? { ...a, ...(a.auftrag_stand || a.gesendet_stand) } : a || {});
export const wunschOffen = (v) => (["Angebot in Arbeit", "Angebot gesendet"].includes(v.status) && v.angebot && v.angebot.wunsch) || null;
function fassungNummerieren(a) {
  if (!a.gesendet_stand) return;
  const [, basis, n] = String(a.gesendet_stand.nummer || "").match(/^(.*?)(?:-V(\d+))?$/);
  a.nummer = angebotGeaendert(a) ? `${basis}-V${(Number(n) || 1) + 1}` : a.gesendet_stand.nummer;
}
function angebotAlsGesendet(a, an, wie = "") {
  if (a.gesendet_stand && angebotGeaendert(a)) a.fruehere = [...(a.fruehere || []), { ...a.gesendet_stand, gesendet_am: a.gesendet_am, gesendet_an: a.gesendet_an }].slice(-10);
  a.gesendet_am = jetzt(); a.gesendet_an = an;
  delete a.auftrag_stand; delete a.wunsch; // der Wunsch galt für die vorige Fassung
  if (wie) a.gesendet_wie = wie; else delete a.gesendet_wie;
  a.gesendet_stand = fassungVon(a);
}

// Kunde und Absender zum Zeitpunkt der Rechnung festhalten: das PDF sieht auch später genauso aus
const standVon = (v, absender) => structuredClone({ marke: v.marke, projekt_nr: v.projekt_nr || "", kunde: v.kunde || {}, absender });

// Status und Zahlung so, wie sie im Reiter Geld stehen (nur für die Anzeige, wird nicht gespeichert)
function mitZahlung(v, b, teile = []) {
  v.zahlung = (b && b.status) || ""; v.bezahlt_am = (b && b.bezahlt_am) || "";
  if (v.status === "Rechnung gestellt" && v.zahlung === "bezahlt") v.status = "Bezahlt";
  else if (v.status === "Bezahlt" && v.zahlung === "offen") v.status = "Rechnung gestellt";
  v.zahlungen = teile;
  v.offen = v.zahlung === "offen" ? Number(b.betrag) || 0 : 0;
  v.angebot_geaendert = angebotGeaendert(v.angebot);
  return v;
}
const buchungIds = (v) => [v.buchung_id, ...((v.rechnung && v.rechnung.abschlaege) || []).map((a) => a.buchung_id), ...((v.rechnung && v.rechnung.teilzahlungen) || [])].filter(Boolean);
async function zahlungenLaden(env, liste) {
  const ids = [...new Set(liste.flatMap(buchungIds))], m = new Map();
  for (let i = 0; i < ids.length; i += 80) {
    const t = ids.slice(i, i + 80);
    for (const b of (await env.DB.prepare(`SELECT id, status, bezahlt_am, betrag FROM buchungen WHERE id IN (${t.map(() => "?").join(",")})`).bind(...t).all()).results) m.set(b.id, b);
  }
  for (const v of liste) {
    const teile = ((v.rechnung && v.rechnung.teilzahlungen) || []).map((x) => m.get(x)).filter((b) => b && b.status === "bezahlt").map((b) => ({ id: b.id, betrag: b.betrag, datum: b.bezahlt_am }));
    mitZahlung(v, m.get(v.buchung_id), teile);
    for (const a of (v.rechnung && v.rechnung.abschlaege) || []) { const b = m.get(a.buchung_id); a.zahlung = (b && b.status) || ""; a.bezahlt_am = (b && b.bezahlt_am) || ""; }
  }
  // Hat der Kunde das gesendete Angebot über seinen Link geöffnet? (nur zur Anzeige)
  const wartet = liste.filter((v) => v.status === "Angebot gesendet");
  if (wartet.length) {
    const auf = await linkOeffnungen(env, wartet.map((v) => v.id)).catch(() => ({}));
    for (const v of wartet) v.angebot_geoeffnet = (auf[v.id] || "") > (v.angebot.gesendet_am || "") ? auf[v.id] : "";
  }
  return liste;
}

// Anrede für die erste Zeile: "Guten Tag Frau Müller," / "Guten Tag,"
export function anrede(k) {
  const n = String((k && k.name) || "").trim();
  const firma = /gmbh|ag\b|kg\b|büro|ingenieur|planung/i.test(n);
  // Mit Anrede „Herr“/„Frau“: „Guten Tag Frau Müller,“ (Nachname), sonst der ganze Name
  if (n && !firma && /^(Herr|Frau)$/.test(String(k.anrede || ""))) return `Guten Tag ${k.anrede} ${n.split(/\s+/).pop()},`;
  return n && !firma ? `Guten Tag ${n},` : "Guten Tag,";
}

// Passendes Paket für bimundcad.de nach dem Text wählen (nicht nach der Stelle in der Liste, die ändert Mo)
export function bimPaketWahl(l, ang) {
  const mfh = /mehrfam|mfh|wohneinheiten/i.test(`${ang.gebaeudetyp || ""} ${ang.projekt || ""}`);
  const such = { entwaesserung: mfh ? /^Entwässerungsgesuch.*Mehrfamilienhaus/i : /versicker|rigole|mulde/i.test(`${ang.projekt || ""}`) ? /^Entwässerungsgesuch.*Versickerung/i : /^Entwässerungsgesuch/i,
    lueftung: mfh ? /^Lüftungskonzept.*Mehrfamilienhaus/i : /^Lüftungskonzept/i, tga: /^TGA-Planung/i, bim: /^BIM-Datenarbeit/i }[ang.leistungsart] || /^Entwässerungsgesuch/i;
  const i = l.findIndex((p) => such.test(p.text || ""));
  return i >= 0 ? i : 0;
}

// Neues Projekt, auf Wunsch aus einer Anfrage (Kunde, Website, Titel und passendes Paket werden übernommen)
async function anlegen(env, body) {
  const e = await belegEinstellungen(env);
  let marke = MARKEN[body.marke] ? body.marke : "heizlast";
  let kunde = { name: "", firma: "", strasse: "", ort: "", mail: "", ...(body.kunde || {}) };
  let titel = String(body.titel || "").trim();
  let paket = 0;
  let anfrage = null;
  if (body.anfrage_id) {
    anfrage = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(body.anfrage_id).first();
    if (anfrage) {
      marke = anfrage.postfach === "bim" ? "bim" : "heizlast";
      const pr = js(anfrage.pruefung, {}) || {};
      const ang = pr.angaben || {};
      // Anschrift aus der Mail (fester Code) und aus dem Heizlast-Projekt derselben Anfrage vorbelegen
      const aus = kundenAngaben(anfrage.text || "");
      const hp = await env.DB.prepare("SELECT kunde, adresse, daten FROM heizlast_projekte WHERE anfrage_id=? ORDER BY angelegt LIMIT 1")
        .bind(anfrage.id).first().catch(() => null);
      const hpAng = (hp && js(hp.daten, {}).agent && js(hp.daten, {}).agent.angaben) || {};
      kunde = { ...kunde, name: kunde.name || aus.name || (hp && !/@/.test(hp.kunde || "") ? hp.kunde : "") || anfrage.von_name || "",
        mail: kunde.mail || anfrage.von_mail || "",
        strasse: kunde.strasse || aus.strasse || hpAng.strasse || "",
        ort: kunde.ort || [aus.plz || ang.plz || hpAng.plz, aus.ort || ang.ort || hpAng.ort].filter(Boolean).join(" "),
        telefon: kunde.telefon || aus.telefon || hpAng.telefon || "" };
      const art = { tga: "TGA-Planung", bim: "BIM-Datenarbeit", entwaesserung: "Entwässerungsgesuch" }[ang.leistungsart];
      if (marke === "bim") paket = bimPaketWahl(e.pakete.bim || [], ang);
      else paket = /mehrfam|zweifam|mfh|zfh/i.test(String(ang.gebaeudetyp || "")) ? 1 : 0;
      titel = titel || [marke === "bim" ? (art || "Planung") : "Heizlastberechnung", ang.gebaeudetyp, ang.ort].filter(Boolean).join(", ");
    }
  }
  const p = (e.pakete[marke] || [])[paket] || { text: "", einheit: "psch.", preis: 0 };
  const pos = { text: p.text, menge: 1, einheit: p.einheit || "psch.", preis: p.stunden ? e.stundensatz : Number(p.preis) || 0 };
  const datum = heuteISO();
  const angebot = {
    nummer: await naechsteNummer(env, "angebot"), datum, gueltig_bis: plusTage(datum, e.gueltig),
    betreff: titel, einleitung: `${anrede(kunde)}\n${e.texte.angebot_einleitung}`, positionen: [pos],
    schluss: e.texte["angebot_schluss_" + marke] || "",
  };
  const id = "v|" + crypto.randomUUID().slice(0, 13);
  const v = { id, marke, status: "Angebot in Arbeit", titel: titel || "Neues Projekt", anfrage_id: anfrage ? anfrage.id : "", kunde, angebot,
    rechnung: {}, verlauf: [[zeitDE(), `Angebot ${angebot.nummer} angelegt${anfrage ? " aus Anfrage von " + (anfrage.von_name || anfrage.von_mail) : ""}`]] };
  await env.DB.prepare("INSERT INTO vorgaenge (id, angelegt) VALUES (?, ?)").bind(id, jetzt()).run();
  await speichern(env, v);
  if (anfrage) {
    await env.DB.prepare(`UPDATE anfragen SET verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
      .bind(JSON.stringify([zeitDE(), `Angebot ${angebot.nummer} angelegt`]), jetzt(), anfrage.id).run();
  }
  return { ok: true, vorgang: v };
}

// Ändern (nur Entwürfe; eine festgeschriebene Rechnung bleibt unverändert)
async function aendern(env, id, body) {
  const v = await aendernSicher(env, id, (x) => aenderungAnwenden(x, { ...body }));
  if (body.als_gesendet === "angebot") await anfrageBeantwortet(env, v);
  return { ok: true, vorgang: v };
}
function aenderungAnwenden(v, body) {
  for (const k of ["titel", "frist", "notiz"]) if (k in body) v[k] = String(body[k] ?? "").slice(0, 5000);
  if ("marke" in body && MARKEN[body.marke] && !v.rechnung.festgeschrieben) v.marke = body.marke;
  if ("status" in body && STATUS.includes(body.status)) v.status = body.status;
  if (body.kunde && v.rechnung.festgeschrieben) {
    for (const k of ["leitweg", "bestellnummer", "mail"]) if (k in body.kunde) v.kunde[k] = String(body.kunde[k] ?? "").trim().slice(0, 200);
  }
  if (body.kunde && !v.rechnung.festgeschrieben) {
    const vorher = anrede(v.kunde);
    v.kunde = { ...v.kunde, ...body.kunde };
    // Anrede oder Name geändert: erste Zeile der Einleitung mitziehen (nur solange das Angebot nicht gesendet ist)
    const nachher = anrede(v.kunde);
    if (nachher !== vorher && !v.angebot.gesendet_am && String(v.angebot.einleitung || "").startsWith(vorher)) {
      v.angebot.einleitung = nachher + String(v.angebot.einleitung).slice(vorher.length);
    }
  }
  // „Im Mailprogramm gesendet“: Angebot/Rechnung von Hand als gesendet markieren (ohne Postfach in der App)
  if (body.als_gesendet === "angebot" || body.als_gesendet === "rechnung") {
    const b = body.als_gesendet === "rechnung" ? v.rechnung : v.angebot;
    if (body.als_gesendet === "rechnung" && !b.festgeschrieben) throw new NutzerFehler("Bitte die Rechnung zuerst festschreiben.");
    const an = String(body.an || v.kunde.mail || "").slice(0, 200);
    if (body.als_gesendet === "angebot") angebotAlsGesendet(b, an, "Mailprogramm");
    else { b.gesendet_am = jetzt(); b.gesendet_an = an; b.gesendet_wie = "Mailprogramm"; }
    if (body.als_gesendet === "angebot" && v.status === "Angebot in Arbeit") v.status = "Angebot gesendet";
    body.verlauf_eintrag = body.verlauf_eintrag || `${body.als_gesendet === "rechnung" ? "Rechnung" : "Angebot"} ${b.nummer || ""} im Mailprogramm gesendet`;
  }
  if (body.angebot) {
    // Schon gesendet, aber noch ohne gemerkte Fassung (Angebote von früher): jetzt festhalten, bevor sich etwas ändert
    if (v.angebot.gesendet_am && !v.angebot.gesendet_stand) v.angebot.gesendet_stand = fassungVon(v.angebot);
    v.angebot = { ...v.angebot, ...sauberBeleg(body.angebot), nummer: v.angebot.nummer };
    fassungNummerieren(v.angebot);
  }
  // „Änderungen verwerfen“: zurück zu dem, was der Kunde bekommen hat
  if (body.angebot_zurueck && v.angebot.gesendet_stand) v.angebot = { ...v.angebot, ...structuredClone(v.angebot.gesendet_stand) };
  if (body.rechnung_verwerfen) {
    if (v.rechnung.festgeschrieben) throw new NutzerFehler("Die Rechnung ist festgeschrieben und kann nur storniert werden.", 409);
    const { frueher, abschlaege, abschlag_stand } = v.rechnung;
    v.rechnung = JSON.parse(JSON.stringify({ frueher, abschlaege, abschlag_stand }));
  }
  if (body.rechnung) {
    if (v.rechnung.festgeschrieben) throw new NutzerFehler("Die Rechnung ist festgeschrieben und kann nicht mehr geändert werden.", 409);
    v.rechnung = { ...v.rechnung, ...sauberBeleg(body.rechnung) };
  }
  return body.verlauf_eintrag || "";
}
const positionenSauber = (l, max) => l.slice(0, max).map((p) => ({
  text: String(p.text || "").slice(0, 1000), menge: Number(p.menge) || 0, einheit: String(p.einheit || "").slice(0, 20), preis: Math.round((Number(p.preis) || 0) * 100) / 100,
  ...(p.abzug ? { abzug: String(p.abzug).slice(0, 30) } : {}) }));
function sauberBeleg(b) {
  const f = {};
  for (const k of ["datum", "gueltig_bis", "betreff", "einleitung", "schluss", "leistung_von", "leistung_bis", "faellig"]) if (k in b) f[k] = String(b[k] ?? "").slice(0, 4000);
  if (Array.isArray(b.positionen)) f.positionen = positionenSauber(b.positionen, 40);
  // Zusatzleistungen (nur Angebot): kann der Kunde dazunehmen, zählen nicht zum Gesamtbetrag
  if (Array.isArray(b.zusatz)) f.zusatz = positionenSauber(b.zusatz, 12).filter((p) => p.text.trim());
  if (Array.isArray(b.zeiten)) f.zeiten = b.zeiten.map(String).slice(0, 500);
  // Eingaben des HOAI-Rechners (nur Angebot), damit er beim nächsten Öffnen wieder so dasteht
  if (b.hoai && typeof b.hoai === "object") { const t = JSON.stringify(b.hoai); if (t.length < 8000) f.hoai = JSON.parse(t); }
  // Infoliste nur für dieses Angebot (src/infoliste.js); null = wieder die Standardliste
  if ("infoliste" in b) f.infoliste = angebotInfolisteSauber(b.infoliste);
  return f;
}

// PDF bauen (Entwurf einer Rechnung ohne Nummer wird deutlich markiert)
// Frühere (stornierte) Rechnung oder ihre Stornorechnung zu einer Nummer finden
export function frueherBeleg(v, nummer) {
  const r = v.rechnung || {};
  for (const f of [...(r.frueher || []), ...(r.abschlaege || [])]) {
    if (f.nummer === nummer) return f;
    if (f.storno && f.storno.nummer === nummer) return f.storno;
  }
  // Abschläge einer stornierten Schlussrechnung hängen an deren altem Stand
  for (const f of r.frueher || []) for (const a of f.abschlaege || []) {
    if (a.nummer === nummer) return a;
    if (a.storno && a.storno.nummer === nummer) return a.storno;
  }
  return null;
}
export async function pdfVon(env, v, art, nummer, { gesendet = false } = {}) {
  const e = await belegEinstellungen(env);
  // Früher gesendete Fassung eines Angebots, oder „so, wie es der Kunde bekommen hat“
  let fassung = gesendet && art !== "rechnung" ? angebotFuerKunden(v.angebot) : null;
  if (nummer && !fassung) fassung = [v.angebot.gesendet_stand, ...(v.angebot.fruehere || [])].find((f) => f && f.nummer === nummer) || null;
  if (nummer && !fassung) {
    const f = frueherBeleg(v, nummer);
    if (!f) throw new NutzerFehler("Diese Rechnung gibt es in dem Projekt nicht.", 404);
    const st = f.stand || standVon(v, e.absender);
    return belegPdf({ art: "rechnung", titel: f.storno_von ? `Stornorechnung ${f.nummer}` : f.abschlag ? `${f.abschlag}. Abschlagsrechnung ${f.nummer}` : "", marke: st.marke, absender: st.absender, kunde: st.kunde,
      nummer: f.nummer, datum: f.datum, projekt_nr: st.projekt_nr, leistung_von: f.leistung_von, leistung_bis: f.leistung_bis,
      faellig: f.storno_von ? "" : f.faellig, betreff: f.betreff, einleitung: f.einleitung, positionen: f.positionen,
      schluss: String(f.schluss || "").replace(/\{faellig\}/g, datumDE(f.faellig)).replace(/\{nummer\}/g, f.nummer || ""), entwurf: false,
      girocode: f.storno_von || f.storno ? null : girocodeFuer(f, st),
      vermerk: f.storno ? `STORNIERT durch ${f.storno.nummer}` : "" });
  }
  let b = fassung || (art === "rechnung" ? v.rechnung : v.angebot);
  if (!b || !(b.positionen || []).length) throw new NutzerFehler(art === "rechnung" ? "Noch keine Rechnung angelegt." : "Noch kein Angebot angelegt.");
  // Entwurf der Schlussrechnung: Abzüge der Abschläge schon in der Vorschau zeigen
  if (art === "rechnung" && !b.festgeschrieben && abschlaegeGueltig(b).length) b = abschlaegeAbziehen(structuredClone(b));
  const schluss = String(b.schluss || "").replace(/\{faellig\}/g, datumDE(b.faellig)).replace(/\{nummer\}/g, b.nummer || "");
  const st = (art === "rechnung" && b.festgeschrieben && b.stand) || standVon(v, e.absender);
  const infoliste = art === "angebot" ? infolistePdf(await infolisteFuer(env, v).catch(() => null)) : null;
  // Widerruf und AGB gehen erst mit, wenn Mo die Texte freigegeben hat (src/rechtliches.js)
  const recht = art === "angebot" ? await rechtFuerKunden(env, st.absender, (MARKEN[st.marke] || MARKEN.bim).mail) : null;
  return belegPdf({ infoliste, recht, zusatz: art === "angebot" ? b.zusatz : [], art, marke: st.marke, absender: st.absender, kunde: st.kunde, nummer: b.nummer, datum: b.datum || (art === "rechnung" ? heuteISO() : ""), projekt_nr: st.projekt_nr,
    leistung_von: b.leistung_von, leistung_bis: b.leistung_bis, faellig: b.faellig, gueltig_bis: b.gueltig_bis, betreff: b.betreff,
    einleitung: b.einleitung, positionen: b.positionen, schluss, entwurf: art === "rechnung" && !b.festgeschrieben,
    girocode: art === "rechnung" && b.nummer ? girocodeFuer(b, st) : null });
}
const girocodeFuer = (b, st) => (st.absender.iban ? { name: st.absender.kontoinhaber || st.absender.name, iban: st.absender.iban, bic: st.absender.bic,
  betrag: summe(b.positionen), zweck: `${b.nummer}${st.kunde.firma || st.kunde.name ? " " + (st.kunde.firma || st.kunde.name) : ""}`.slice(0, 140) } : null);
export const dateiName = (v, art, beleg) => {
  const b = beleg || (art === "rechnung" ? v.rechnung : v.angebot);
  const kd = (art === "rechnung" && b.stand && b.stand.kunde) || v.kunde;
  const k = String((kd && (kd.firma || kd.name)) || "").replace(/[äöüÄÖÜß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss" }[c]))
    .replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30);
  return `${b.storno_von ? "Stornorechnung" : b.abschlag ? "Abschlagsrechnung" : art === "rechnung" ? "Rechnung" : "Angebot"}_${b.nummer || "Entwurf"}${k ? "_" + k : ""}.pdf`;
};

// Was der Kunde tun soll, wenn er beauftragen möchte. Der Link steht nur dabei, wenn Mo ihn eingeschaltet hat.
export const annahmeText = (v, link = "") => `Wenn Sie beauftragen möchten, genügt eine kurze Antwort auf diese Mail.${(v.angebot.zusatz || []).length ? " Schreiben Sie gern dazu, welche Zusatzleistungen aus dem Angebot Sie möchten." : ""} Ich prüfe dann alles und bestätige Ihnen den Auftrag per E-Mail.${link ? `\nSie können das Angebot auch hier ansehen und mir Ihren Wunsch schicken:\n${link}` : ""}`;
async function annahmeZeile(env, v) {
  try {
    const l = await linkFuer(env, "vorgang", v.id);
    if (l.aktiv) return annahmeText(v, l.url);
  } catch (e) { /* ohne Link weiter */ }
  return annahmeText(v);
}

// Liste der benötigten Infos (src/infoliste.js) als Absatz mit Leerzeile danach, sonst leer
async function infolisteAbsatz(env, v) {
  const t = infolisteMailAbsatz(await infolisteFuer(env, v).catch(() => null));
  return t ? t + "\n\n" : "";
}

// Vorschlag für die Begleitmail (Mo kann alles ändern, bevor er sendet)
async function mailVorschlag(env, v, art, nr = "") {
  const extra = nr ? frueherBeleg(v, nr) : null; // Abschlags- oder Stornorechnung
  if (nr && !extra) throw new NutzerFehler("Diese Rechnung gibt es in dem Projekt nicht.", 404);
  const b = extra || (art === "rechnung" ? v.rechnung : v.angebot);
  const regeln = await regelnLaden(env, v.marke === "bim" ? "bim" : "heizlast");
  const sig = await signaturText(env, regeln); // Platzhalter {sig_name}, {sig_tel} aus „Firma und Absender“
  const betrag = euro(summe(b.positionen));
  const neueFassung = art !== "rechnung" && b.gesendet_stand && angebotGeaendert(b);
  const was = !extra ? "" : extra.storno_von ? `Stornorechnung ${b.nummer}` : `${b.abschlag}. Abschlagsrechnung ${b.nummer}`;
  const text = extra
    ? `${anrede(v.kunde)}\n\n${extra.storno_von ? `im Anhang finden Sie die Stornorechnung ${b.nummer} zu meiner Rechnung ${extra.storno_von}. Die Rechnung ${extra.storno_von} ist damit aufgehoben.`
      : `im Anhang finden Sie meine ${was} über ${betrag}${b.faellig ? ", zahlbar bis " + datumDE(b.faellig) : ""}. Der Betrag wird mit der Schlussrechnung verrechnet.`}\n\n${sig}`
    : neueFassung ? `${anrede(v.kunde)}\n\nim Anhang finden Sie mein geändertes Angebot ${b.nummer} über ${betrag}. Es ersetzt das Angebot ${b.gesendet_stand.nummer}.\n${await annahmeZeile(env, v)}\n\n${sig}`
    : art === "rechnung"
    ? `${anrede(v.kunde)}\n\nvielen Dank für Ihren Auftrag. Im Anhang finden Sie meine Rechnung ${b.nummer} über ${betrag}${b.faellig ? ", zahlbar bis " + datumDE(b.faellig) : ""}.\n\n${sig}`
    : `${anrede(v.kunde)}\n\nvielen Dank für Ihre Anfrage. Im Anhang finden Sie mein Angebot ${b.nummer} über ${betrag}.\n${await annahmeZeile(env, v)}\n\n${await infolisteAbsatz(env, v)}${sig}`;
  let antwortAuf = "";
  if (v.anfrage_id) { const a = await env.DB.prepare("SELECT message_id, betreff FROM anfragen WHERE id=?").bind(v.anfrage_id).first(); antwortAuf = (a && a.message_id) || ""; }
  return { an: (v.kunde && v.kunde.mail) || "", betreff: `${was || (art === "rechnung" ? "Rechnung " : neueFassung ? "Geändertes Angebot " : "Angebot ") + b.nummer}: ${extra ? v.titel : b.betreff || v.titel}`.slice(0, 180),
    text, datei: dateiName(v, art, extra), postfach_ok: postfachEingerichtet(env, v.marke === "bim" ? "bim" : "heizlast"), antwortAuf };
}

// body.zweck: "" (Angebot/Rechnung), "nachfassen" (Erinnerung zum Angebot), "erinnerung" (Zahlungserinnerung,
// body.stufe 1–3), "bewertung" (Bitte um Bewertung, ohne Anhang). Immer nur auf Mos Klick.
async function senden(env, verbinde, id, body) {
  let v = await laden(env, id);
  const art = body.art === "rechnung" ? "rechnung" : "angebot";
  const nr = String(body.nr || "");
  const extra = nr ? frueherBeleg(v, nr) : null;
  if (nr && !extra) throw new NutzerFehler("Diese Rechnung gibt es in dem Projekt nicht.", 404);
  const b = extra || (art === "rechnung" ? v.rechnung : v.angebot);
  const zweck = !extra && ["nachfassen", "erinnerung", "bewertung"].includes(body.zweck) ? body.zweck : "";
  if (art === "rechnung" && !b.festgeschrieben) throw new NutzerFehler("Bitte die Rechnung zuerst festschreiben (Nummer vergeben).");
  if (art === "angebot" && !zweck && !summe(b.positionen)) throw new NutzerFehler("Im Angebot fehlt noch der Preis.");
  if (zweck && !String(body.text || "").trim()) throw new NutzerFehler("Der Text ist leer.");
  const an = String(body.an || "").trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(an)) throw new NutzerFehler("Bitte eine gültige Empfängeradresse eintragen.");
  // Nachfrage: immer die Fassung anhängen, die der Kunde schon hat
  const pdf = zweck === "bewertung" ? null : await pdfVon(env, v, art, nr, { gesendet: zweck === "nachfassen" });
  const vorschlag = await mailVorschlag(env, v, art, nr);
  const r = await postfachSenden(env, verbinde, v.marke === "bim" ? "bim" : "heizlast", {
    an, betreff: String(body.betreff || vorschlag.betreff), text: String(body.text || vorschlag.text),
    anhaenge: pdf ? [{ name: dateiName(v, art, extra || (zweck === "nachfassen" ? angebotFuerKunden(b) : null)), typ: "application/pdf", base64: b64(pdf) }] : [], antwortAuf: art === "angebot" ? vorschlag.antwortAuf : "" });
  // Die Mail ist raus: auf dem frischen Stand vermerken, damit eine Änderung während des Sendens nichts verschluckt
  const kopie = r.kopie ? " (Kopie in " + r.kopie + ")" : "";
  const gesendeteFassung = art === "angebot" ? fassungVon(b) : null;
  v = await aendernSicher(env, id, (x) => {
    const ziel = extra ? frueherBeleg(x, nr) : art === "rechnung" ? x.rechnung : x.angebot;
    if (zweck) {
      const stufe = Math.min(3, Math.max(1, Number(body.stufe) || 1));
      if (zweck === "bewertung") x.rechnung.bewertung_angefragt = jetzt();
      else (ziel.erinnerungen = ziel.erinnerungen || []).push({ zeit: jetzt(), stufe: zweck === "erinnerung" ? stufe : 0, an });
      return `${zweck === "bewertung" ? "Bitte um Bewertung" : zweck === "nachfassen" ? `Nachfrage zum Angebot ${angebotFuerKunden(ziel).nummer}`
        : `Zahlungserinnerung Stufe ${stufe} zur Rechnung ${ziel.nummer}`} gesendet an ${an}${kopie}`;
    }
    if (art === "angebot") {
      const aktuell = fassungVon(x.angebot);
      Object.assign(x.angebot, gesendeteFassung);
      angebotAlsGesendet(x.angebot, an);
      Object.assign(x.angebot, aktuell); fassungNummerieren(x.angebot);
      if (x.status === "Angebot in Arbeit") x.status = "Angebot gesendet";
    } else { ziel.gesendet_am = jetzt(); ziel.gesendet_an = an; }
    if (!x.kunde.mail) x.kunde.mail = an;
    return `${extra ? (extra.storno_von ? "Stornorechnung" : "Abschlagsrechnung") : art === "rechnung" ? "Rechnung" : "Angebot"} ${b.nummer} gesendet an ${an}${kopie}`;
  });
  if (art === "angebot" && !zweck && !body.anfrage_selbst) await anfrageBeantwortet(env, v, r.message_id);
  return { ok: true, kopie: r.kopie, message_id: r.message_id, vorgang: v };
}

// Angebot ist raus: Damit ist auch die Anfrage beantwortet, sonst schlägt der Reiter Freigaben eine zweite Antwort vor
async function anfrageBeantwortet(env, v, messageId = "") {
  if (!v.anfrage_id) return;
  try {
    const a = await env.DB.prepare("SELECT projekt_id FROM anfragen WHERE id=?").bind(v.anfrage_id).first();
    if (!a) return;
    if (messageId) await mailIdMerken(env, messageId, a.projekt_id || "").catch(() => {});
    await env.DB.prepare(`UPDATE anfragen SET status='Gesendet', gesendet_am=?, antwort_id=COALESCE(NULLIF(?,''), antwort_id),
        verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=? AND status IN ('Neu','Entwurf bereit')`)
      .bind(jetzt(), messageId || "", JSON.stringify([zeitDE(), `Mit Angebot ${v.angebot.gesendet_stand ? v.angebot.gesendet_stand.nummer : v.angebot.nummer} beantwortet`]), jetzt(), v.anfrage_id).run();
  } catch (e) { console.log("Anfrage zum Angebot:", e.message); }
}

// Kunde hat zugesagt: Projektnummer, To-do mit Frist, Pipeline-Karte, Drive-Ordner + Projektliste
// body.fassung: "aktuell" = geänderte, noch nicht gesendete Fassung gilt; sonst gilt, was der Kunde bekommen hat.
// body.zusatz = gewählte Zusatzleistungen (Positionen); ohne Angabe gilt, was der Kunde angekreuzt hat.
// Der Kunde möchte beauftragen (Kunden-Link). Nur ein Wunsch: Mo prüft und bestätigt, erst dann gilt die Zusage.
export async function wunschMerken(env, id, { name, nummer, zusatz = [], nachricht = "", sofort = false }) {
  let schon = false;
  const v = await aendernSicher(env, id, (x) => {
    const a = angebotFuerKunden(x.angebot);
    schon = !["Angebot in Arbeit", "Angebot gesendet"].includes(x.status) || !!wunschOffen(x);
    if (schon) return "";
    if (nummer !== a.nummer) throw new NutzerFehler("Das Angebot wurde inzwischen geändert. Bitte laden Sie die Seite neu und prüfen Sie die neue Fassung.", 409);
    const dazu = (a.zusatz || []).filter((_, i) => zusatz.includes(i));
    x.angebot.wunsch = { zeit: jetzt(), name, nummer: a.nummer, zusatz: structuredClone(dazu), nachricht, sofort, summe: summe([...a.positionen, ...dazu]) };
    return `Kunde möchte beauftragen: „${name}“, Angebot ${a.nummer}${dazu.length ? ` mit ${dazu.length} Zusatzleistung${dazu.length > 1 ? "en" : ""}` : ""}, ${euro(x.angebot.wunsch.summe)}. Noch nicht bestätigt.`;
  });
  return { schon, vorgang: v };
}
export async function zusage(env, id, body) {
  const hinweise = [];
  let heizlast = null;
  let v = await mitSperre(env, id, async (v) => {
    const offen = ["Angebot in Arbeit", "Angebot gesendet", "Abgelehnt"].includes(v.status);
    const neu = !v.projekt_nr;
    if (offen && angebotGeaendert(v.angebot) && body.fassung !== "aktuell") {
      v.verlauf = [...(v.verlauf || []), [zeitDE(), `Nicht gesendete Änderungen am Angebot verworfen, es gilt ${v.angebot.gesendet_stand.nummer}`]];
      v.angebot = { ...v.angebot, ...structuredClone(v.angebot.gesendet_stand) };
    }
    if (offen) {
      const w = wunschOffen(v), dazu = Array.isArray(body.zusatz) ? sauberBeleg({ zusatz: body.zusatz }).zusatz : (w && w.zusatz) || [];
      if (dazu.length) {
        v.angebot.positionen = [...v.angebot.positionen, ...dazu]; v.angebot.zusatz = [];
        fassungNummerieren(v.angebot);
        v.verlauf = [...(v.verlauf || []), [zeitDE(), `Zusatzleistungen aufgenommen: ${dazu.map((p) => p.text).join(", ").slice(0, 300)}`]];
      }
      v.angebot.auftrag_stand = fassungVon(v.angebot);
    }
    if (neu) v.projekt_nr = await naechsteNummer(env, "projekt");
    if (offen) v.status = "Beauftragt"; // nie zurückstellen, wenn schon abgerechnet ist
    if (body.frist) v.frist = String(body.frist).slice(0, 10);
    if (offen && !v.frist) v.frist = lieferfrist(v.marke); // wie die Vorgabe in der App
    const name = projektName(v);
    const t = jetzt();
    if (body.todo !== false && !v.aufgabe_id) {
      v.aufgabe_id = "a|" + crypto.randomUUID().slice(0, 13);
      await env.DB.prepare(`INSERT INTO aufgaben (id, titel, notiz, projekt, faellig, prioritaet, bezug, reihenfolge, angelegt, geaendert)
          VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(v.aufgabe_id, `${v.titel} liefern`, `Kunde: ${v.kunde.name || ""} ${v.kunde.mail || ""}`.trim(),
        name, v.frist || "", 2, "v:" + v.id, Date.now(), t, t).run();
    } else if (offen && v.aufgabe_id) await env.DB.prepare("UPDATE aufgaben SET erledigt=0, erledigt_am='', geaendert=? WHERE id=?").bind(t, v.aufgabe_id).run();
    if (!v.treffer_id) {
      v.treffer_id = "eigen|" + crypto.randomUUID().slice(0, 12);
      const daten = { id: v.treffer_id, titel: `${v.projekt_nr} ${v.titel}`, auftraggeber: v.kunde.firma || v.kunde.name || "", ort: v.kunde.ort || "",
        fachgebiet: v.marke === "bim" ? "bim" : "heizlast", art: "Eigener Auftrag", quelle: "Projekt " + v.projekt_nr, frist: v.frist || "",
        beschreibung: `Angebot ${v.angebot.nummer || ""}`, gefunden: t.slice(0, 10), link: "" };
      await env.DB.batch([
        env.DB.prepare("INSERT INTO treffer (id, daten, gefunden, eigen) VALUES (?,?,?,1)").bind(v.treffer_id, JSON.stringify(daten), daten.gefunden),
        env.DB.prepare("INSERT INTO bearbeitung (id, status, gelesen, auftragswert, geaendert) VALUES (?, 'In Arbeit', 1, ?, ?)")
          .bind(v.treffer_id, String(summe(v.angebot.positionen || [])), t),
      ]);
    } else if (offen) await env.DB.prepare("UPDATE bearbeitung SET status='In Arbeit', geaendert=? WHERE id=?").bind(t, v.treffer_id).run();
    // Heizlast: Projekt im Reiter Heizlast anlegen bzw. das vorhandene (gleiche Anfrage) verknüpfen
    if (v.marke === "heizlast" && body.heizlast !== false) {
      try { heizlast = await heizlastFuerVorgang(env, v); }
      catch (e) { hinweise.push("Heizlast-Projekt: " + e.message); }
    }
    await speichern(env, v, offen ? `Zusage: Projekt ${v.projekt_nr}${v.frist ? ", Frist " + datumDE(v.frist) : ""}${heizlast ? (heizlast.neu ? ", Heizlast-Projekt angelegt" : ", mit Heizlast-Projekt verknüpft") : ""}` : "");
    return v;
  });
  if (body.drive !== false) {
    const d = await driveAblegen(env, v);
    v = d.vorgang; hinweise.push(...d.hinweise);
  }
  v.heizlast_id = heizlast ? heizlast.id : "";
  return { ok: true, vorgang: v, hinweise, heizlast_id: v.heizlast_id };
}

// Google Drive: Projektordner und Zeile in der Projektliste anlegen, dann alle Belege ablegen, die dort noch fehlen.
// Läuft erst, wenn in der App alles gespeichert ist. Klappt Google nicht, steht es im Projekt und lässt sich nachholen.
async function driveAblegen(env, v) {
  const hinweise = [], abgelegt = new Set(v.drive.abgelegt || []);
  const url = await einst(env, "google_hook_url"), token = await einst(env, "google_hook_token");
  if (!url || !token) return { vorgang: v, hinweise: ["Google Drive ist noch nicht verbunden (Projekte → Einstellungen)."] };
  const drive = { ordner_id: v.drive.ordner_id || "", url: v.drive.url || "" };
  let fehler = "";
  const r = v.rechnung || {};
  const bereich = v.marke === "bim" ? "BIM und CAD" : "Heizlast", kunde = v.kunde.firma || v.kunde.name || "";
  try {
    if (!drive.url) {
      // Gibt es schon einen Drive-Ordner vom Heizlast-Projekt derselben Anfrage? Dann wird der umbenannt und weiter genutzt.
      const hp = v.anfrage_id ? await env.DB.prepare(`SELECT p.id, o.ordner_id FROM heizlast_projekte p LEFT JOIN drive_ordner o ON o.projekt_id=p.id
          WHERE p.anfrage_id=? ORDER BY p.angelegt DESC LIMIT 1`).bind(v.anfrage_id).first().catch(() => null) : null;
      const g = await google(env, { aktion: "projekt", projekt_nr: v.projekt_nr, titel: v.titel, kunde, ordner_id: drive.ordner_id || (hp && hp.ordner_id) || "",
        bereich, status: r.festgeschrieben ? "abgerechnet" : "beauftragt", betrag: summe(v.angebot.positionen || []),
        hinweis: `Angebot ${v.angebot.nummer || ""}${v.frist ? ", Frist " + datumDE(v.frist) : ""}` });
      drive.ordner_id = g.ordner_id; drive.url = g.ordner_url;
      if (hp && !hp.ordner_id) {
        await env.DB.prepare(`INSERT INTO drive_ordner (projekt_id, ordner_id, url, name, angelegt) VALUES (?,?,?,?,?)
            ON CONFLICT(projekt_id) DO UPDATE SET ordner_id=excluded.ordner_id, url=excluded.url`)
          .bind(hp.id, g.ordner_id, g.ordner_url || "", "", jetzt()).run().catch(() => {});
      }
    }
    const belege = [];
    if ((v.angebot.positionen || []).length && summe(v.angebot.positionen)) belege.push([v.angebot, "angebot"]);
    for (const a of [...(r.abschlaege || []), ...(r.frueher || [])]) { belege.push([a, "extra"]); if (a.storno) belege.push([a.storno, "extra"]); }
    if (r.festgeschrieben) belege.push([r, "rechnung"]);
    for (const [b, art] of belege) {
      if (!b.nummer || abgelegt.has(b.nummer)) continue;
      const basis = { ordner_id: drive.ordner_id, name: dateiName(v, art === "angebot" ? "angebot" : "rechnung", b),
        base64: b64(await pdfVon(env, v, art === "angebot" ? "angebot" : "rechnung", art === "extra" ? b.nummer : "")) };
      if (art === "angebot") await google(env, { aktion: "datei", ...basis });
      else {
        const zeile = { ...basis, projekt_nr: v.projekt_nr, titel: v.titel, nummer: b.nummer, datum: datumDE(b.datum), kunde, bereich,
          anschrift: [v.kunde.strasse, v.kunde.ort].filter(Boolean).join(", "), leistung: b.betreff || v.titel, betrag: summe(b.positionen) };
        if (art === "rechnung") await google(env, { aktion: "rechnung", ...zeile });
        else {
          // „beleg“ kennt erst die neue Fassung des Skripts; mit der alten landet wenigstens das PDF im Ordner
          try { await google(env, { aktion: "beleg", storno: !!b.storno_von, ...zeile }); }
          catch (e) { if (!/unbekannte Aktion/.test(e.message)) throw e; await google(env, { aktion: "datei", ...basis }); }
        }
      }
      abgelegt.add(b.nummer);
    }
  } catch (e) { fehler = String(e.message || e); hinweise.push("Google Drive: " + fehler + ". Im Projekt mit „Nochmal in Drive ablegen“ nachholen."); }
  const neu = await aendernSicher(env, v.id, (x) => {
    x.drive = { ...x.drive, ...drive, abgelegt: [...new Set([...(x.drive.abgelegt || []), ...abgelegt])], fehler };
    return !v.drive.url && drive.url ? "Drive-Ordner angelegt" : "";
  });
  return { vorgang: neu, hinweise };
}

// Auftrag zurückgezogen oder Angebot abgelehnt
async function absage(env, id, body) {
  const grund = String(body.grund || "").trim().slice(0, 300);
  const v = await aendernSicher(env, id, (x) => {
    if (x.rechnung.festgeschrieben) throw new NutzerFehler("Es gibt schon eine Rechnung. Bitte zuerst die Rechnung stornieren.", 409);
    if (abschlaegeGueltig(x.rechnung).length) throw new NutzerFehler("Es gibt schon Abschlagsrechnungen. Bitte zuerst stornieren oder die geleistete Arbeit mit einer Schlussrechnung abrechnen.", 409);
    const auftrag = !!x.projekt_nr && x.status !== "Angebot in Arbeit" && x.status !== "Angebot gesendet";
    x.status = "Abgelehnt";
    return `${auftrag ? "Auftrag abgebrochen" : "Kunde hat abgelehnt"}${grund ? ": " + grund : ""}`;
  });
  const t = jetzt();
  if (v.aufgabe_id) await env.DB.prepare("UPDATE aufgaben SET erledigt=1, erledigt_am=?, geaendert=? WHERE id=? AND erledigt=0").bind(heuteISO(), t, v.aufgabe_id).run();
  if (v.treffer_id) await env.DB.prepare("UPDATE bearbeitung SET status='Verloren', geaendert=? WHERE id=?").bind(t, v.treffer_id).run();
  const h = v.marke === "heizlast" ? await heizlastZuVorgang(env, v).catch(() => null) : null;
  if (h) await heizlastArchivieren(env, h.id, v.projekt_nr ? "Auftrag abgebrochen" : "Kunde hat abgesagt");
  return { ok: true, vorgang: v };
}
async function wiederOeffnen(env, id) {
  const v = await aendernSicher(env, id, (x) => {
    if (x.status !== "Abgelehnt") throw new NutzerFehler("Das Projekt ist schon offen.", 409);
    x.status = x.projekt_nr ? "Beauftragt" : x.angebot.gesendet_am ? "Angebot gesendet" : "Angebot in Arbeit";
    return "Wieder geöffnet";
  });
  const t = jetzt();
  if (v.projekt_nr && v.aufgabe_id) await env.DB.prepare("UPDATE aufgaben SET erledigt=0, erledigt_am='', geaendert=? WHERE id=?").bind(t, v.aufgabe_id).run();
  if (v.projekt_nr && v.treffer_id) await env.DB.prepare("UPDATE bearbeitung SET status='In Arbeit', geaendert=? WHERE id=?").bind(t, v.treffer_id).run();
  const h = v.marke === "heizlast" ? await heizlastZuVorgang(env, v).catch(() => null) : null;
  if (h) await heizlastZurueckholen(env, h.id, "Projekt");
  return { ok: true, vorgang: v };
}

export const projektName = (v) => `${v.projekt_nr || ""} ${v.titel || ""}`.trim();

// Rechnung festschreiben: Nummer vergeben, im Reiter Geld als offene Einnahme buchen, Zeiten abrechnen
async function festschreiben(env, id, body) {
  let v = await mitSperre(env, id, async (v) => {
    if (v.rechnung.festgeschrieben) throw new NutzerFehler("Diese Rechnung ist schon festgeschrieben.", 409);
    if (body && body.rechnung) v.rechnung = { ...v.rechnung, ...sauberBeleg(body.rechnung) };
    const r = v.rechnung;
    if (!(r.positionen || []).length || !summe(r.positionen)) throw new NutzerFehler("Die Rechnung hat noch keinen Betrag.");
    abschlaegeAbziehen(r);
    if (summe(r.positionen) <= 0) throw new NutzerFehler("Nach Abzug der Abschlagsrechnungen bleibt kein Betrag übrig. Bitte die Positionen der Schlussrechnung prüfen.");
    const e = await belegPflicht(env, v);
    r.datum = r.datum || heuteISO();
    r.faellig = r.faellig || plusTage(r.datum, e.zahlungsziel);
    if (!r.leistung_bis) r.leistung_bis = r.datum;
    if (r.leistung_von && r.leistung_von > r.leistung_bis) throw new NutzerFehler("Der Leistungszeitraum stimmt nicht: „von“ liegt nach „bis“.");
    if (!v.projekt_nr) v.projekt_nr = await naechsteNummer(env, "projekt");
    r.nummer = await naechsteNummer(env, "rechnung"); // erst wenn alles geprüft ist, damit keine Nummer verloren geht
    r.festgeschrieben = jetzt();
    r.stand = standVon(v, e.absender);
    delete r.teilzahlungen;
    const betrag = summe(r.positionen);
    const t = jetzt();
    v.buchung_id = "b|" + crypto.randomUUID().slice(0, 13);
    v.status = "Rechnung gestellt";
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO buchungen (id, art, bereich, datum, nummer, partner, beschreibung, kategorie, betrag, ust, status, notiz, beleg, angelegt, geaendert)
        VALUES (?, 'einnahme', 'planung', ?, ?, ?, ?, 'Honorar', ?, 0, 'offen', ?, ?, ?, ?)`)
        .bind(v.buchung_id, r.datum, r.nummer, v.kunde.firma || v.kunde.name, `${r.betreff || v.titel}`.slice(0, 300), betrag,
          `Projekt ${v.projekt_nr} · ${MARKEN[v.marke].name}`, `/api/vorgang/${encodeURIComponent(v.id)}/pdf?art=rechnung`, t, t),
      ...(r.zeiten || []).map((zid) => env.DB.prepare("UPDATE zeiten SET abgerechnet=?, geaendert=? WHERE id=? AND (abgerechnet='' OR abgerechnet IS NULL)").bind(v.buchung_id, t, zid)),
      ...(v.treffer_id ? [env.DB.prepare("UPDATE bearbeitung SET status='Abgeschlossen', auftragswert=?, geaendert=? WHERE id=?").bind(String(betrag), t, v.treffer_id)] : []),
      ...(v.aufgabe_id ? [env.DB.prepare("UPDATE aufgaben SET erledigt=1, erledigt_am=?, geaendert=? WHERE id=? AND erledigt=0").bind(heuteISO(), t, v.aufgabe_id)] : []),
    ]);
    return speichern(env, v, `Rechnung ${r.nummer} über ${euro(betrag)} festgeschrieben und im Reiter Geld gebucht`);
  });
  const d = await driveAblegen(env, v);
  return { ok: true, vorgang: d.vorgang, hinweise: d.hinweise };
}

// Stornorechnung (GoBD: festgeschriebene Rechnungen werden nie geändert oder gelöscht, sondern storniert).
// Neue Nummer mit negativen Beträgen, die alte Buchung im Reiter Geld wird „storniert“, danach liegt
// ein neuer Rechnungsentwurf mit denselben Positionen bereit, der korrigiert und neu festgeschrieben wird.
async function stornieren(env, id, body) {
  const grund = String(body.grund || "").trim().slice(0, 500);
  const r = await mitSperre(env, id, (v) => stornoSchreiben(env, v, grund));
  const d = await driveAblegen(env, r.vorgang);
  return { ...r, vorgang: d.vorgang, hinweise: d.vorgang.drive.url ? d.hinweise : [] };
}
async function stornoSchreiben(env, v, grund) {
  const r = v.rechnung;
  if (!r.festgeschrieben || !r.nummer) throw new NutzerFehler("Nur festgeschriebene Rechnungen können storniert werden. Einen Entwurf kannst du einfach ändern.");
  if (!grund) throw new NutzerFehler("Bitte kurz den Grund für die Stornierung angeben (steht auf der Stornorechnung).");
  // Rechnungen von früher haben Kunde und Absender noch nicht festgehalten: jetzt nachholen, bevor die Anschrift geändert wird
  const stand = r.stand || standVon(v, (await belegEinstellungen(env)).absender);
  const haupt = v.buchung_id ? await env.DB.prepare("SELECT status FROM buchungen WHERE id=?").bind(v.buchung_id).first() : null;
  const bezahlt = (haupt && haupt.status === "bezahlt") || (r.teilzahlungen || []).length > 0;
  const nummer = await naechsteNummer(env, "rechnung");
  const heute = heuteISO();
  const storno = {
    nummer, datum: heute, storno_von: r.nummer, festgeschrieben: jetzt(), stand,
    leistung_von: r.leistung_von || "", leistung_bis: r.leistung_bis || "",
    betreff: `Stornorechnung zu Rechnung ${r.nummer} vom ${datumDE(r.datum)}`,
    einleitung: `${anrede(v.kunde)}\nhiermit storniere ich meine Rechnung ${r.nummer} vom ${datumDE(r.datum)} vollständig.\nGrund: ${grund}`,
    positionen: (r.positionen || []).map((p) => ({ ...p, preis: -(Number(p.preis) || 0) })),
    schluss: bezahlt ? "Den bereits gezahlten Betrag erstatte ich Ihnen oder verrechne ihn mit der neuen Rechnung." : "Die stornierte Rechnung ist damit nicht mehr zu bezahlen.",
  };
  const alt = { ...r, stand, buchung_id: v.buchung_id, frueher: undefined, storniert: jetzt(), storno_grund: grund, storno };
  delete alt.frueher; delete alt.abschlaege;
  const t = jetzt();
  if (v.buchung_id) {
    await env.DB.prepare("UPDATE buchungen SET status='storniert', notiz=TRIM(COALESCE(notiz,'') || ' · storniert durch ' || ?), geaendert=? WHERE id=?").bind(nummer, t, v.buchung_id).run();
    for (const tid of r.teilzahlungen || []) await env.DB.prepare("UPDATE buchungen SET status='storniert', notiz=TRIM(COALESCE(notiz,'') || ' · storniert durch ' || ?), geaendert=? WHERE id=?").bind(nummer, t, tid).run();
    // Der Beleg der alten Buchung bleibt die alte Rechnung (nicht die neue)
    await env.DB.prepare("UPDATE buchungen SET beleg=? WHERE id=? AND beleg LIKE '/api/vorgang/%'").bind(`/api/vorgang/${encodeURIComponent(v.id)}/pdf?nr=${encodeURIComponent(r.nummer)}`, v.buchung_id).run();
    // Abgerechnete Zeiten wieder frei machen, damit die neue Rechnung sie übernehmen kann
    await env.DB.prepare("UPDATE zeiten SET abgerechnet='', geaendert=? WHERE abgerechnet=?").bind(t, v.buchung_id).run();
  }
  v.rechnung = {
    betreff: r.betreff, einleitung: r.einleitung, schluss: r.schluss, positionen: r.positionen, zeiten: r.zeiten,
    leistung_von: r.leistung_von, leistung_bis: r.leistung_bis, frueher: [...(r.frueher || []), alt],
    ...(r.abschlaege ? { abschlaege: r.abschlaege } : {}),
  };
  // Die Abzugszeilen der Abschläge kommen beim nächsten Festschreiben neu dazu
  v.rechnung.positionen = (v.rechnung.positionen || []).filter((p) => !p.abzug);
  v.buchung_id = "";
  v.status = "Beauftragt";
  if (v.treffer_id) await env.DB.prepare("UPDATE bearbeitung SET status='In Arbeit', geaendert=? WHERE id=?").bind(t, v.treffer_id).run();
  await speichern(env, v, `Rechnung ${r.nummer} storniert durch ${nummer} (${grund}). Neuer Rechnungsentwurf angelegt.`);
  return { ok: true, vorgang: v, storno: nummer };
}

// ---------------------------------------------------------------------
//  Abschlagsrechnungen (§ 632a BGB, § 15 Abs. 2 HOAI): eigene Rechnungsnummer, sofort festgeschrieben
//  und im Reiter Geld gebucht. Die Schlussrechnung zieht alle nicht stornierten Abschläge ab.
// ---------------------------------------------------------------------
export const abschlaegeGueltig = (r) => ((r && r.abschlaege) || []).filter((a) => !a.storno);
export function abschlaegeAbziehen(r) {
  const da = new Set((r.positionen || []).map((p) => p.abzug).filter(Boolean));
  const abzug = abschlaegeGueltig(r).filter((a) => !da.has(a.nummer)).map((a) => ({
    text: `abzüglich ${a.abschlag}. Abschlagsrechnung ${a.nummer} vom ${datumDE(a.datum)}`, menge: 1, einheit: "psch.",
    preis: -summe(a.positionen), abzug: a.nummer }));
  if (abzug.length) r.positionen = [...(r.positionen || []), ...abzug];
  if (abschlaegeGueltig(r).length && !/schlussrechnung/i.test(r.betreff || "")) r.betreff = `Schlussrechnung${r.betreff ? ": " + r.betreff : ""}`;
  return r;
}
async function belegPflicht(env, v) {
  const e = await belegEinstellungen(env);
  if (!e.absender.steuernummer) throw new NutzerFehler("Bitte zuerst die Steuernummer eintragen (⋮ → Einstellungen → Firma und Absender). Sie gehört auf jede Rechnung.");
  if (!e.absender.iban) throw new NutzerFehler("Bitte zuerst die IBAN eintragen (⋮ → Einstellungen → Firma und Absender).");
  if (!v.kunde.name && !v.kunde.firma) throw new NutzerFehler("Bitte den Kunden eintragen.");
  if (!v.kunde.strasse || !v.kunde.ort) throw new NutzerFehler("Bitte die vollständige Anschrift des Kunden eintragen (Pflicht auf der Rechnung).");
  return e;
}
async function abschlagStellen(env, id, body) {
  const r = await mitSperre(env, id, (v) => abschlagSchreiben(env, v, body));
  const d = await driveAblegen(env, r.vorgang);
  return { ...r, vorgang: d.vorgang };
}
async function abschlagSchreiben(env, v, body) {
  const r = v.rechnung;
  if (r.festgeschrieben) throw new NutzerFehler("Die Schlussrechnung ist schon festgeschrieben. Weitere Abschläge sind nicht möglich.");
  if (!v.projekt_nr) throw new NutzerFehler("Abschlagsrechnungen gibt es erst nach der Zusage des Kunden.");
  const positionen = sauberBeleg({ positionen: body.positionen || [] }).positionen || [];
  const betrag = summe(positionen);
  if (!positionen.length || betrag <= 0) throw new NutzerFehler("Bitte einen Betrag für den Abschlag eintragen.");
  const e = await belegPflicht(env, v);
  const n = (r.abschlaege || []).length + 1;
  const heute = heuteISO();
  const nummer = await naechsteNummer(env, "rechnung");
  const t = jetzt();
  const a = {
    abschlag: n, nummer, stand: standVon(v, e.absender), datum: heute, faellig: plusTage(heute, e.zahlungsziel), festgeschrieben: t,
    leistung_von: String(body.leistung_von || "").slice(0, 10), leistung_bis: String(body.leistung_bis || heute).slice(0, 10),
    betreff: String(body.betreff || `${n}. Abschlagsrechnung ${v.titel || ""}`).trim().slice(0, 300),
    einleitung: `${anrede(v.kunde)}\nfür die bis zum ${datumDE(String(body.leistung_bis || heute).slice(0, 10))} erbrachten Leistungen berechne ich Ihnen einen Abschlag (§ 632a BGB). Er wird mit der Schlussrechnung verrechnet.`,
    positionen, schluss: e.texte.rechnung_schluss, buchung_id: "b|" + crypto.randomUUID().slice(0, 13),
  };
  await env.DB.prepare(`INSERT INTO buchungen (id, art, bereich, datum, nummer, partner, beschreibung, kategorie, betrag, ust, status, notiz, beleg, angelegt, geaendert)
      VALUES (?, 'einnahme', 'planung', ?, ?, ?, ?, 'Honorar', ?, 0, 'offen', ?, ?, ?, ?)`)
    .bind(a.buchung_id, heute, nummer, v.kunde.firma || v.kunde.name, a.betreff, betrag,
      `${n}. Abschlag · Projekt ${v.projekt_nr} · ${MARKEN[v.marke].name}`, `/api/vorgang/${encodeURIComponent(v.id)}/pdf?nr=${encodeURIComponent(nummer)}`, t, t).run();
  r.abschlaege = [...(r.abschlaege || []), a];
  // Leistungsstand merken, damit der nächste Abschlag dort weitermacht (steht nicht auf dem Beleg)
  if (body.stand && typeof body.stand === "object") { const t2 = JSON.stringify(body.stand); if (t2.length < 1000) r.abschlag_stand = JSON.parse(t2); }
  await speichern(env, v, `${n}. Abschlagsrechnung ${nummer} über ${euro(betrag)} gestellt und im Reiter Geld gebucht`);
  return { ok: true, vorgang: v, nummer };
}
async function abschlagStornieren(env, id, nummer, body) {
  const r = await mitSperre(env, id, (v) => abschlagStornoSchreiben(env, v, nummer, body));
  const d = await driveAblegen(env, r.vorgang);
  return { ...r, vorgang: d.vorgang };
}
async function abschlagStornoSchreiben(env, v, nummer, body) {
  const a = (v.rechnung.abschlaege || []).find((x) => x.nummer === nummer);
  if (!a) throw new NutzerFehler("Diese Abschlagsrechnung gibt es in dem Projekt nicht.", 404);
  if (a.storno) throw new NutzerFehler("Diese Abschlagsrechnung ist schon storniert.");
  if (v.rechnung.festgeschrieben) throw new NutzerFehler("Die Schlussrechnung ist schon festgeschrieben. Bitte zuerst die Schlussrechnung stornieren.");
  const grund = String(body.grund || "").trim().slice(0, 500);
  if (!grund) throw new NutzerFehler("Bitte kurz den Grund für die Stornierung angeben (steht auf der Stornorechnung).");
  a.stand = a.stand || standVon(v, (await belegEinstellungen(env)).absender);
  const sn = await naechsteNummer(env, "rechnung");
  a.storniert = jetzt(); a.storno_grund = grund;
  a.storno = { nummer: sn, datum: heuteISO(), storno_von: a.nummer, festgeschrieben: jetzt(), stand: a.stand, leistung_von: a.leistung_von, leistung_bis: a.leistung_bis,
    betreff: `Stornorechnung zur ${a.abschlag}. Abschlagsrechnung ${a.nummer} vom ${datumDE(a.datum)}`,
    einleitung: `${anrede(v.kunde)}\nhiermit storniere ich meine ${a.abschlag}. Abschlagsrechnung ${a.nummer} vom ${datumDE(a.datum)} vollständig.\nGrund: ${grund}`,
    positionen: a.positionen.map((p) => ({ ...p, preis: -(Number(p.preis) || 0) })), schluss: "Die stornierte Abschlagsrechnung ist damit nicht mehr zu bezahlen." };
  await env.DB.prepare("UPDATE buchungen SET status='storniert', notiz=TRIM(COALESCE(notiz,'') || ' · storniert durch ' || ?), geaendert=? WHERE id=?").bind(sn, jetzt(), a.buchung_id).run();
  await speichern(env, v, `${a.abschlag}. Abschlagsrechnung ${a.nummer} storniert durch ${sn} (${grund})`);
  return { ok: true, vorgang: v, storno: sn };
}

// ---------------------------------------------------------------------
//  Zahlung eingegangen, ganz oder teilweise. Eine Teilzahlung wird im Reiter Geld als eigene, bezahlte Buchung geführt,
//  die offene Buchung sinkt um denselben Betrag. So stimmen Einnahmen (Tag der Zahlung), Umsatz und offener Rest.
// ---------------------------------------------------------------------
function aufteilungTeilen(text, anteil) { // Verteilung auf Leistungsmonate (Reiter Geld) im selben Verhältnis teilen
  const a = js(text, null);
  if (!a || typeof a !== "object" || !Object.keys(a).length) return [text || "", ""];
  const teil = Object.fromEntries(Object.entries(a).map(([m, b]) => [m, cent(b * anteil)]));
  return [JSON.stringify(Object.fromEntries(Object.entries(a).map(([m, b]) => [m, cent(b - teil[m])]))), JSON.stringify(teil)];
}
async function zahlungBuchen(env, id, body) {
  const v = await mitSperre(env, id, async (v) => {
    const nr = String(body.nr || "");
    const abschlag = nr ? ((v.rechnung.abschlaege || []).find((a) => a.nummer === nr && !a.storno) || null) : null;
    if (nr && !abschlag) throw new NutzerFehler("Diese Abschlagsrechnung gibt es in dem Projekt nicht.", 404);
    const bid = abschlag ? abschlag.buchung_id : v.buchung_id, nummer = abschlag ? nr : v.rechnung.nummer;
    const b = bid ? await env.DB.prepare("SELECT * FROM buchungen WHERE id=?").bind(bid).first() : null;
    if (!b) throw new NutzerFehler("Zu dieser Rechnung gibt es keine Buchung im Reiter Geld.");
    if (b.status !== "offen") throw new NutzerFehler(b.status === "bezahlt" ? "Die Rechnung ist schon bezahlt." : "Die Rechnung ist storniert.", 409);
    const datum = String(body.datum || heuteISO()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || datum > heuteISO()) throw new NutzerFehler("Bitte ein Zahlungsdatum eintragen, das nicht in der Zukunft liegt.");
    const offen = cent(b.betrag), betrag = body.betrag == null ? offen : cent(body.betrag);
    if (betrag <= 0) throw new NutzerFehler("Bitte den Betrag eintragen, der eingegangen ist.");
    if (betrag > offen) throw new NutzerFehler(`Es sind nur noch ${euro(offen)} offen. Zu viel gezahltes Geld bitte zurücküberweisen und hier nur den offenen Betrag buchen.`);
    const t = jetzt();
    if (betrag === offen) {
      await env.DB.prepare("UPDATE buchungen SET status='bezahlt', bezahlt_am=?, geaendert=? WHERE id=?").bind(datum, t, bid).run();
      return speichern(env, v, `Zahlung eingegangen: ${euro(betrag)} am ${datumDE(datum)}, Rechnung ${nummer} ist bezahlt`);
    }
    if (abschlag) throw new NutzerFehler("Teilzahlungen gehen nur bei der Schlussrechnung. Bitte den Abschlag erst als bezahlt buchen, wenn er ganz da ist.");
    const tid = "b|" + crypto.randomUUID().slice(0, 13);
    const [rest, teil] = aufteilungTeilen(b.aufteilung, betrag / offen);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO buchungen (id, art, bereich, datum, bezahlt_am, nummer, partner, beschreibung, kategorie, betrag, ust, status, notiz, beleg, angelegt, geaendert, aufteilung)
        VALUES (?, 'einnahme', ?, ?, ?, ?, ?, ?, ?, ?, 0, 'bezahlt', ?, ?, ?, ?, ?)`)
        .bind(tid, b.bereich, b.datum, datum, b.nummer, b.partner, b.beschreibung, b.kategorie, betrag, `Teilzahlung · ${b.notiz || ""}`, b.beleg, t, t, teil),
      env.DB.prepare("UPDATE buchungen SET betrag=?, aufteilung=?, geaendert=? WHERE id=?").bind(cent(offen - betrag), rest, t, bid),
    ]);
    v.rechnung.teilzahlungen = [...(v.rechnung.teilzahlungen || []), tid];
    return speichern(env, v, `Teilzahlung eingegangen: ${euro(betrag)} am ${datumDE(datum)}, noch offen ${euro(offen - betrag)}`);
  });
  return { ok: true, vorgang: v };
}
// Verbucht? Letzte Zahlung zurücknehmen
async function zahlungZurueck(env, id) {
  const v = await mitSperre(env, id, async (v) => {
    const b = v.buchung_id ? await env.DB.prepare("SELECT * FROM buchungen WHERE id=?").bind(v.buchung_id).first() : null;
    if (!b || b.status === "storniert") throw new NutzerFehler("Es gibt keine Zahlung, die zurückgenommen werden kann.");
    const t = jetzt();
    if (b.status === "bezahlt") {
      await env.DB.prepare("UPDATE buchungen SET status='offen', bezahlt_am='', geaendert=? WHERE id=?").bind(t, b.id).run();
      if (v.status === "Bezahlt") v.status = "Rechnung gestellt";
      return speichern(env, v, `Zahlung zurückgenommen, wieder offen: ${euro(b.betrag)}`);
    }
    const l = v.rechnung.teilzahlungen || [], tid = l[l.length - 1];
    const teil = tid ? await env.DB.prepare("SELECT * FROM buchungen WHERE id=?").bind(tid).first() : null;
    if (!teil) throw new NutzerFehler("Es gibt keine Zahlung, die zurückgenommen werden kann.");
    const a = js(b.aufteilung, {}), c = js(teil.aufteilung, {});
    for (const [m, x] of Object.entries(c)) a[m] = cent((a[m] || 0) + x);
    await env.DB.batch([
      env.DB.prepare("UPDATE buchungen SET betrag=?, aufteilung=?, geaendert=? WHERE id=?").bind(cent(b.betrag + teil.betrag), Object.keys(a).length ? JSON.stringify(a) : "", t, b.id),
      env.DB.prepare("DELETE FROM buchungen WHERE id=?").bind(tid),
    ]);
    v.rechnung.teilzahlungen = l.slice(0, -1);
    return speichern(env, v, `Teilzahlung zurückgenommen: ${euro(teil.betrag)}`);
  });
  return { ok: true, vorgang: v };
}

// Google Apps Script (Projektliste + Drive). Ohne Einrichtung: null.
async function google(env, daten) {
  const url = await einst(env, "google_hook_url"), token = await einst(env, "google_hook_token");
  if (!url || !token) return null;
  const r = await fetch(url, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...daten, token }), redirect: "follow", signal: AbortSignal.timeout(25000) })
    .catch((e) => { throw new Error(e.name === "TimeoutError" ? "Google antwortet nicht" : "Google ist nicht erreichbar"); });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch (e) { throw new Error(`Google antwortet nicht wie erwartet (HTTP ${r.status})`); }
  if (!j.ok) throw new Error(j.fehler || "Google meldet einen Fehler");
  return j;
}
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };

async function einstellungenSpeichern(env, body) {
  if (body.absender) await firmaSpeichern(env, body.absender); // eine Stelle für alle Absenderdaten (src/firma.js)
  if (body.pakete) await setzeEinst(env, "beleg_pakete", JSON.stringify(body.pakete));
  if (body.texte) await setzeEinst(env, "beleg_texte", JSON.stringify(body.texte));
  if (body.infoliste && typeof body.infoliste === "object") await infolisteSpeichern(env, body.infoliste);
  if (body.recht && typeof body.recht === "object") await rechtSpeichern(env, body.recht);
  if (body.preisregeln && typeof body.preisregeln === "object") await setzeEinst(env, "preisregeln", JSON.stringify(preisregelnSauber(body.preisregeln)));
  if (body.zahlungsziel) await setzeEinst(env, "beleg_zahlungsziel", Number(body.zahlungsziel) || 14);
  if (body.gueltig) await setzeEinst(env, "beleg_gueltig", Number(body.gueltig) || 30);
  if (body.google_url !== undefined && !String(body.google_url).startsWith("(hinterlegt")) await setzeEinst(env, "google_hook_url", String(body.google_url).trim());
  if (body.google_token !== undefined && !String(body.google_token).startsWith("(hinterlegt")) await setzeEinst(env, "google_hook_token", String(body.google_token).trim());
  // Nächste Nummern (z. B. Rechnungen nach dem alten Stand weiterzählen). Nie rückwärts unter vergebene Nummern.
  const jahr = heuteISO().slice(0, 4);
  for (const art of ["angebot", "projekt", "rechnung"]) {
    const n = Number(body.naechste && body.naechste[art]);
    if (!n || n < 1) continue;
    const alt = Number(await einst(env, `nr_${art}_${jahr}`)) || 0;
    if (art === "rechnung" && n - 1 < alt) throw new NutzerFehler(`Die nächste Rechnungsnummer darf nicht kleiner sein als ${alt + 1}.`);
    await setzeEinst(env, `nr_${art}_${jahr}`, n - 1);
  }
  return { ok: true, einstellungen: await belegEinstellungen(env) };
}

// ---------------------------------------------------------------------
//  API (Aufruf aus index.js, nur nach Login)
// ---------------------------------------------------------------------
export async function vorgaengeApi(env, verbinde, pfad, m, body, url) {
  const r = await vorgaengeRouten(env, verbinde, pfad, m, body, url);
  if (r && r.vorgang) await zahlungenLaden(env, [r.vorgang]);
  return r;
}
async function vorgaengeRouten(env, verbinde, pfad, m, body, url) {
  // Nächste freie Rechnungsnummer, nur zur Ansicht (vergeben wird sie hier nicht)
  if (pfad === "/vorgaenge/rechnungsnummer" && m === "GET") {
    const e = await belegEinstellungen(env);
    return { nummer: `RE-${e.jahr}-${String(e.naechste.rechnung).padStart(3, "0")}` };
  }
  if (pfad === "/vorgaenge" && m === "GET") {
    await heizlastZuVorgang(env, { id: "", anfrage_id: "" }).catch(() => {}); // Spalte vorgang_id sicherstellen
    await bezahlteHeizlastAbschliessen(env);
    const l = (await env.DB.prepare(`SELECT v.*, h.id AS heizlast_id, h.status AS heizlast_status, json_extract(h.daten,'$.agent.ergebnis_gesendet.zeit') AS geliefert_am, json_extract(h.daten,'$.agent.ergebnis_gesendet.an') AS geliefert_an,
        a.erledigt AS todo_erledigt, a.erledigt_am AS todo_erledigt_am
        FROM vorgaenge v LEFT JOIN aufgaben a ON a.id = v.aufgabe_id AND v.aufgabe_id <> ''
        LEFT JOIN heizlast_projekte h ON h.id = (SELECT x.id FROM heizlast_projekte x WHERE x.vorgang_id = v.id
           OR (v.anfrage_id <> '' AND x.anfrage_id = v.anfrage_id AND (x.vorgang_id IS NULL OR x.vorgang_id = '')) ORDER BY x.angelegt LIMIT 1)
        ORDER BY v.geaendert DESC LIMIT 1000`).all()).results.map(zeile);
    await zahlungenLaden(env, l);
    return { vorgaenge: l, einstellungen: await belegEinstellungen(env), postfaecher: { heizlast: postfachEingerichtet(env, "heizlast"), bim: postfachEingerichtet(env, "bim") } };
  }
  if (pfad === "/vorgaenge" && m === "POST") return anlegen(env, body || {});
  if (pfad === "/vorgaenge/einstellungen" && m === "PUT") return einstellungenSpeichern(env, body || {});
  if (pfad === "/vorgaenge/google-test" && m === "POST") {
    // Das Script merkt sich dabei die Adresse der App und richtet den 10-Minuten-Abgleich mit Drive ein
    const g = await google(env, { aktion: "test", app_url: url ? url.origin : "" });
    return g ? { ok: true, antwort: g } : { ok: false, fehler: "Noch keine Adresse und kein Schlüssel eingetragen." };
  }
  // Drive-Abgleich sofort anstoßen (sonst alle 10 Minuten von selbst)
  if (pfad === "/vorgaenge/drive-abgleich" && m === "POST") {
    const g = await google(env, { aktion: "abgleich", app_url: url ? url.origin : "" });
    return g ? { ok: true, antwort: g } : { ok: false, fehler: "Google ist noch nicht verbunden (Projekte → Einstellungen → Google)." };
  }
  let r;
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/pdf$/)) && m === "GET") {
    const v = await laden(env, decodeURIComponent(r[1]));
    const art = url.searchParams.get("art") === "rechnung" ? "rechnung" : "angebot";
    const nr = url.searchParams.get("nr") || "";
    if (nr) {
      const f = frueherBeleg(v, nr);
      const name = f ? dateiName(v, "rechnung", f) : dateiName(v, "angebot", { nummer: nr });
      return new Response(await pdfVon(env, v, "rechnung", nr), { headers: { "content-type": "application/pdf", "cache-control": "no-store",
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}` } });
    }
    return new Response(await pdfVon(env, v, art), { headers: { "content-type": "application/pdf", "cache-control": "no-store",
      "content-disposition": `${url.searchParams.get("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(dateiName(v, art))}` } });
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/mail$/)) && m === "GET") {
    const v = await laden(env, decodeURIComponent(r[1]));
    return mailVorschlag(env, v, url.searchParams.get("art") === "rechnung" ? "rechnung" : "angebot", url.searchParams.get("nr") || "");
  }
  // Infoliste zum Angebot: was mitgeht und was der Kunde schon geliefert hat
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/infoliste$/)) && m === "GET") {
    const v = await laden(env, decodeURIComponent(r[1]));
    return { ok: true, ...(await infolisteFuer(env, v)) };
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/senden$/)) && m === "POST") return senden(env, verbinde, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/absage$/)) && m === "POST") return absage(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/wieder-oeffnen$/)) && m === "POST") return wiederOeffnen(env, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/zahlung$/)) && m === "POST") return zahlungBuchen(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/zahlung-zurueck$/)) && m === "POST") return zahlungZurueck(env, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/ablegen$/)) && m === "POST") {
    const v = await laden(env, decodeURIComponent(r[1]));
    if (!v.projekt_nr) throw new NutzerFehler("Einen Drive-Ordner gibt es erst nach der Zusage des Kunden.");
    return { ok: true, ...(await driveAblegen(env, v)) };
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/zusage$/)) && m === "POST") return zusage(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/heizlast-projekt$/)) && m === "POST") {
    const v = await laden(env, decodeURIComponent(r[1]));
    const h = await heizlastFuerVorgang(env, v);
    await speichern(env, v, h.neu ? "Heizlast-Projekt angelegt" : "Mit Heizlast-Projekt verknüpft");
    return { ok: true, heizlast_id: h.id, neu: h.neu, vorgang: { ...v, heizlast_id: h.id } };
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/festschreiben$/)) && m === "POST") return festschreiben(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/storno$/)) && m === "POST") return stornieren(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/abschlag$/)) && m === "POST") return abschlagStellen(env, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/abschlag\/([^/]+)\/storno$/)) && m === "POST") return abschlagStornieren(env, decodeURIComponent(r[1]), decodeURIComponent(r[2]), body || {});
  // E-Rechnung (XRechnung 3.0, CII) zur festgeschriebenen Rechnung; ?pruefen=1 sagt nur, was noch fehlt
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/xrechnung$/)) && m === "GET") {
    const v = await laden(env, decodeURIComponent(r[1]));
    // Anschrift und Bank wie auf der festgeschriebenen Rechnung; Mail, Leitweg-ID und Bestellnummer dürfen nachgetragen werden
    const jetztAbs = (await belegEinstellungen(env)).absender, st = v.rechnung.stand;
    const abs = st ? { ...jetztAbs, ...Object.fromEntries(Object.entries(st.absender).filter(([, x]) => x)) } : jetztAbs;
    const vv = st ? { ...v, kunde: { ...st.kunde, mail: v.kunde.mail, leitweg: v.kunde.leitweg, bestellnummer: v.kunde.bestellnummer } } : v;
    if (url.searchParams.get("pruefen")) return { ok: true, fehlt: xrechnungFehlt(vv, abs) };
    return new Response(xrechnungXml(vv, abs), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store",
      "content-disposition": `attachment; filename="XRechnung_${String(v.rechnung.nummer).replace(/[^\w-]/g, "_")}.xml"` } });
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)$/))) {
    const id = decodeURIComponent(r[1]);
    if (m === "PUT") return aendern(env, id, body || {});
    if (m === "DELETE") {
      const v = await laden(env, id);
      if (v.rechnung.festgeschrieben || (v.rechnung.frueher || []).length || (v.rechnung.abschlaege || []).length) throw new NutzerFehler("Projekte mit festgeschriebener Rechnung werden nicht gelöscht (Aufbewahrungspflicht).", 409);
      await env.DB.prepare("DELETE FROM vorgaenge WHERE id=?").bind(id).run();
      // Kunden-Link, offenes To-do und Pipeline-Karte des Projekts mit entfernen
      await env.DB.prepare("DELETE FROM kunden_links WHERE art='vorgang' AND ziel_id=?").bind(id).run().catch(() => {});
      if (v.aufgabe_id) await env.DB.prepare("DELETE FROM aufgaben WHERE id=? AND erledigt=0").bind(v.aufgabe_id).run().catch(() => {});
      if (v.treffer_id) { await env.DB.prepare("DELETE FROM treffer WHERE id=? AND eigen=1").bind(v.treffer_id).run().catch(() => {}); await env.DB.prepare("DELETE FROM bearbeitung WHERE id=?").bind(v.treffer_id).run().catch(() => {}); }
      // zugehörige IFC-Modelle (src/ifc.js) mit entfernen
      await env.DB.prepare("DELETE FROM ifc_geometrie WHERE id IN (SELECT id FROM ifc_modelle WHERE vorgang_id=?)").bind(id).run().catch(() => {});
      await env.DB.prepare("DELETE FROM ifc_modelle WHERE vorgang_id=?").bind(id).run().catch(() => {});
      return { ok: true };
    }
  }
  return null;
}
