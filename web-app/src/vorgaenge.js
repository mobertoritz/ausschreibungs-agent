// =====================================================================
//  Projekte: von der Anfrage über Angebot und Zusage bis zur Rechnung
//  1. Angebot: aus einer Anfrage (oder von Hand) mit Paketpreis, fortlaufende Nummer AN-JJJJ-NNN, PDF
//  2. Zusage: Projektnummer JJJJ-NNN, To-do mit Frist, Karte in der Pipeline,
//     optional Drive-Ordner + Zeile in der Projektliste (Google Apps Script, siehe google/projektablage.gs)
//  3. Rechnung: aus Paket oder Stunden, fortlaufende Nummer RE-JJJJ-NNN, PDF, offene Einnahme im Reiter Geld
//  Nichts verlässt das Haus ohne Mos Klick: Mails nur über /senden (Knopf in der App, mit Rückfrage).
//  Kleinunternehmer nach § 19 UStG: keine Umsatzsteuer, Hinweis steht auf jedem Beleg.
// =====================================================================
import { belegPdf, MARKEN, summe, euro, datumDE } from "./beleg-pdf.js";
import { postfachSenden, postfachEingerichtet, regelnLaden, signaturText } from "./anfragen.js";
import { NutzerFehler } from "./fehler.js";
import { firmaLaden, firmaSpeichern } from "./firma.js";
import { heizlastFuerVorgang, heizlastZuVorgang, bezahlteHeizlastAbschliessen } from "./verknuepfung.js";
import { kundenAngaben } from "./kundendaten.js";
import { linkFuer } from "./kundenlink.js";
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
    { text: "Raumweise Heizlastberechnung nach DIN EN 12831 für ein Zwei- oder Mehrfamilienhaus, mit Bericht als PDF", einheit: "psch.", preis: 0 },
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
  const l = gespeichert && Array.isArray(gespeichert.bim) ? gespeichert.bim : null;
  if (!l || !l.some((p) => ALTE_STANDARD_PAKETE.includes(p.text))) return gespeichert;
  const neu = STANDARD_PAKETE.bim.filter((p) => /^(Entwässerungsgesuch|Überflutungsnachweis|Lüftungskonzept)/.test(p.text) && !l.some((x) => x.text === p.text));
  const i = l.findIndex((p) => ALTE_STANDARD_PAKETE.includes(p.text));
  const rest = l.filter((p) => !ALTE_STANDARD_PAKETE.includes(p.text));
  rest.splice(Math.min(i, rest.length), 0, ...neu);
  return { ...gespeichert, bim: rest };
}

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
  const firma = await firmaLaden(env);
  const nichtLeer = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null && String(v).trim() !== ""));
  return {
    absender: { ...STANDARD_ABSENDER, ...nichtLeer(js(abs, {})), ...nichtLeer(firma) },
    pakete: { ...STANDARD_PAKETE, ...paketeAuffrischen(js(pak, {})) },
    texte: { ...STANDARD_TEXTE, ...js(tx, {}) },
    zahlungsziel: Number(ziel) || 14, gueltig: Number(gueltig) || 30, stundensatz: Number(sts) || 0,
    google: { url: hookUrl ? "(hinterlegt)" : "", token: hookToken ? "(hinterlegt)" : "", eingerichtet: !!(hookUrl && hookToken) },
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
    // Sicherheitsnetz: Rechnungsnummer darf nie doppelt vorkommen (auch nicht unter alten Einnahmen)
    if (art === "rechnung") {
      const da = await env.DB.prepare("SELECT 1 FROM buchungen WHERE art='einnahme' AND nummer=? UNION SELECT 1 FROM vorgaenge WHERE json_extract(rechnung,'$.nummer')=?").bind(nr, nr).first();
      if (da) continue;
    }
    return nr;
  }
  throw new NutzerFehler("Keine freie Nummer gefunden. Bitte unter Projekte → Einstellungen die nächste Nummer prüfen.", 409);
}

function zeile(r) {
  return { ...r, kunde: js(r.kunde, {}), angebot: js(r.angebot, {}), rechnung: js(r.rechnung, {}), drive: js(r.drive, {}), verlauf: js(r.verlauf, []) };
}
export async function laden(env, id) {
  const r = await env.DB.prepare("SELECT * FROM vorgaenge WHERE id=?").bind(id).first();
  if (!r) throw new NutzerFehler("Projekt nicht gefunden.", 404);
  return zeile(r);
}
export async function speichern(env, v, eintrag) {
  if (eintrag) v.verlauf = [...(v.verlauf || []), [zeitDE(), eintrag]];
  v.geaendert = jetzt();
  await env.DB.prepare(`UPDATE vorgaenge SET marke=?, status=?, titel=?, anfrage_id=?, kunde=?, projekt_nr=?, angebot=?, rechnung=?, frist=?,
      drive=?, aufgabe_id=?, treffer_id=?, buchung_id=?, notiz=?, verlauf=?, geaendert=? WHERE id=?`)
    .bind(v.marke, v.status, v.titel, v.anfrage_id || "", JSON.stringify(v.kunde || {}), v.projekt_nr || "", JSON.stringify(v.angebot || {}),
      JSON.stringify(v.rechnung || {}), v.frist || "", JSON.stringify(v.drive || {}), v.aufgabe_id || "", v.treffer_id || "", v.buchung_id || "",
      v.notiz || "", JSON.stringify(v.verlauf || []), v.geaendert, v.id).run();
  return v;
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
  const v = await laden(env, id);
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
    b.gesendet_am = jetzt(); b.gesendet_an = String(body.an || v.kunde.mail || "").slice(0, 200); b.gesendet_wie = "Mailprogramm";
    if (body.als_gesendet === "angebot" && v.status === "Angebot in Arbeit") v.status = "Angebot gesendet";
    body.verlauf_eintrag = body.verlauf_eintrag || `${body.als_gesendet === "rechnung" ? "Rechnung" : "Angebot"} ${b.nummer || ""} im Mailprogramm gesendet`;
  }
  if (body.angebot) {
    v.angebot = { ...v.angebot, ...sauberBeleg(body.angebot), nummer: v.angebot.nummer };
  }
  if (body.rechnung) {
    if (v.rechnung.festgeschrieben) throw new NutzerFehler("Die Rechnung ist festgeschrieben und kann nicht mehr geändert werden.", 409);
    v.rechnung = { ...v.rechnung, ...sauberBeleg(body.rechnung) };
  }
  await speichern(env, v, body.verlauf_eintrag || "");
  return { ok: true, vorgang: v };
}
function sauberBeleg(b) {
  const f = {};
  for (const k of ["datum", "gueltig_bis", "betreff", "einleitung", "schluss", "leistung_von", "leistung_bis", "faellig"]) if (k in b) f[k] = String(b[k] ?? "").slice(0, 4000);
  if (Array.isArray(b.positionen)) f.positionen = b.positionen.slice(0, 40).map((p) => ({
    text: String(p.text || "").slice(0, 1000), menge: Number(p.menge) || 0, einheit: String(p.einheit || "").slice(0, 20), preis: Math.round((Number(p.preis) || 0) * 100) / 100,
    ...(p.abzug ? { abzug: String(p.abzug).slice(0, 30) } : {}) }));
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
export async function pdfVon(env, v, art, nummer) {
  const e = await belegEinstellungen(env);
  if (nummer) {
    const f = frueherBeleg(v, nummer);
    if (!f) throw new NutzerFehler("Diese Rechnung gibt es in dem Projekt nicht.", 404);
    return belegPdf({ art: "rechnung", titel: f.storno_von ? `Stornorechnung ${f.nummer}` : f.abschlag ? `${f.abschlag}. Abschlagsrechnung ${f.nummer}` : "", marke: v.marke, absender: e.absender, kunde: v.kunde,
      nummer: f.nummer, datum: f.datum, projekt_nr: v.projekt_nr, leistung_von: f.leistung_von, leistung_bis: f.leistung_bis,
      faellig: f.storno_von ? "" : f.faellig, betreff: f.betreff, einleitung: f.einleitung, positionen: f.positionen,
      schluss: String(f.schluss || "").replace(/\{faellig\}/g, datumDE(f.faellig)).replace(/\{nummer\}/g, f.nummer || ""), entwurf: false,
      vermerk: f.storno ? `STORNIERT durch ${f.storno.nummer}` : "" });
  }
  let b = art === "rechnung" ? v.rechnung : v.angebot;
  if (!b || !(b.positionen || []).length) throw new NutzerFehler(art === "rechnung" ? "Noch keine Rechnung angelegt." : "Noch kein Angebot angelegt.");
  // Entwurf der Schlussrechnung: Abzüge der Abschläge schon in der Vorschau zeigen
  if (art === "rechnung" && !b.festgeschrieben && abschlaegeGueltig(b).length) b = abschlaegeAbziehen(structuredClone(b));
  const schluss = String(b.schluss || "").replace(/\{faellig\}/g, datumDE(b.faellig)).replace(/\{nummer\}/g, b.nummer || "");
  const infoliste = art === "angebot" ? infolistePdf(await infolisteFuer(env, v).catch(() => null)) : null;
  return belegPdf({ infoliste, art, marke: v.marke, absender: e.absender, kunde: v.kunde, nummer: b.nummer, datum: b.datum, projekt_nr: v.projekt_nr,
    leistung_von: b.leistung_von, leistung_bis: b.leistung_bis, faellig: b.faellig, gueltig_bis: b.gueltig_bis, betreff: b.betreff,
    einleitung: b.einleitung, positionen: b.positionen, schluss, entwurf: art === "rechnung" && !b.festgeschrieben,
    girocode: art === "rechnung" && e.absender.iban && b.nummer ? { name: e.absender.kontoinhaber || e.absender.name, iban: e.absender.iban,
      bic: e.absender.bic, betrag: summe(b.positionen), zweck: `${b.nummer}${v.kunde && (v.kunde.firma || v.kunde.name) ? " " + (v.kunde.firma || v.kunde.name) : ""}`.slice(0, 140) } : null });
}
export const dateiName = (v, art) => {
  const b = art === "rechnung" ? v.rechnung : v.angebot;
  const k = String((v.kunde && (v.kunde.firma || v.kunde.name)) || "").replace(/[äöüÄÖÜß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss" }[c]))
    .replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30);
  return `${art === "rechnung" ? "Rechnung" : "Angebot"}_${b.nummer || "Entwurf"}${k ? "_" + k : ""}.pdf`;
};

// Beauftragung: per Antwortmail oder mit einem Klick über den Kunden-Link (src/kundenlink.js)
async function annahmeZeile(env, v) {
  try {
    const l = await linkFuer(env, "vorgang", v.id);
    if (l.aktiv) return `Zur Beauftragung genügt eine kurze Antwort auf diese Mail oder ein Klick auf diesen Link:\n${l.url}${v.marke !== "bim" ? "\nÜber denselben Link können Sie danach auch gleich Ihre Pläne hochladen." : ""}`;
  } catch (e) { /* ohne Link weiter */ }
  return "Zur Beauftragung genügt eine kurze Antwort auf diese Mail.";
}

// Liste der benötigten Infos (src/infoliste.js) als Absatz mit Leerzeile danach, sonst leer
async function infolisteAbsatz(env, v) {
  const t = infolisteMailAbsatz(await infolisteFuer(env, v).catch(() => null));
  return t ? t + "\n\n" : "";
}

// Vorschlag für die Begleitmail (Mo kann alles ändern, bevor er sendet)
async function mailVorschlag(env, v, art) {
  const b = art === "rechnung" ? v.rechnung : v.angebot;
  const regeln = await regelnLaden(env, v.marke === "bim" ? "bim" : "heizlast");
  const sig = await signaturText(env, regeln); // Platzhalter {sig_name}, {sig_tel} aus „Firma und Absender“
  const betrag = euro(summe(b.positionen));
  const text = art === "rechnung"
    ? `${anrede(v.kunde)}\n\nvielen Dank für Ihren Auftrag. Im Anhang finden Sie meine Rechnung ${b.nummer} über ${betrag}${b.faellig ? ", zahlbar bis " + datumDE(b.faellig) : ""}.\n\n${sig}`
    : `${anrede(v.kunde)}\n\nvielen Dank für Ihre Anfrage. Im Anhang finden Sie mein Angebot ${b.nummer} über ${betrag}.\n${await annahmeZeile(env, v)}\n\n${await infolisteAbsatz(env, v)}${sig}`;
  let antwortAuf = "";
  if (v.anfrage_id) { const a = await env.DB.prepare("SELECT message_id, betreff FROM anfragen WHERE id=?").bind(v.anfrage_id).first(); antwortAuf = (a && a.message_id) || ""; }
  return { an: (v.kunde && v.kunde.mail) || "", betreff: `${art === "rechnung" ? "Rechnung" : "Angebot"} ${b.nummer}: ${b.betreff || v.titel}`.slice(0, 180),
    text, datei: dateiName(v, art), postfach_ok: postfachEingerichtet(env, v.marke === "bim" ? "bim" : "heizlast"), antwortAuf };
}

// body.zweck: "" (Angebot/Rechnung), "nachfassen" (Erinnerung zum Angebot), "erinnerung" (Zahlungserinnerung,
// body.stufe 1–3), "bewertung" (Bitte um Bewertung, ohne Anhang). Immer nur auf Mos Klick.
async function senden(env, verbinde, id, body) {
  const v = await laden(env, id);
  const art = body.art === "rechnung" ? "rechnung" : "angebot";
  const b = art === "rechnung" ? v.rechnung : v.angebot;
  const zweck = ["nachfassen", "erinnerung", "bewertung"].includes(body.zweck) ? body.zweck : "";
  if (art === "rechnung" && !b.festgeschrieben) throw new NutzerFehler("Bitte die Rechnung zuerst festschreiben (Nummer vergeben).");
  if (zweck && !String(body.text || "").trim()) throw new NutzerFehler("Der Text ist leer.");
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(body.an || "").trim())) throw new NutzerFehler("Bitte eine gültige Empfängeradresse eintragen.");
  const pdf = zweck === "bewertung" ? null : await pdfVon(env, v, art);
  const vorschlag = await mailVorschlag(env, v, art);
  const r = await postfachSenden(env, verbinde, v.marke === "bim" ? "bim" : "heizlast", {
    an: String(body.an || "").trim(), betreff: String(body.betreff || vorschlag.betreff), text: String(body.text || vorschlag.text),
    anhaenge: pdf ? [{ name: dateiName(v, art), typ: "application/pdf", base64: b64(pdf) }] : [], antwortAuf: art === "angebot" ? vorschlag.antwortAuf : "" });
  if (zweck) {
    const an = String(body.an || "").trim();
    const was = zweck === "bewertung" ? "Bitte um Bewertung" : zweck === "nachfassen" ? `Nachfrage zum Angebot ${b.nummer}`
      : `Zahlungserinnerung Stufe ${Math.min(3, Math.max(1, Number(body.stufe) || 1))} zur Rechnung ${b.nummer}`;
    if (zweck === "bewertung") v.rechnung.bewertung_angefragt = jetzt();
    else (b.erinnerungen = b.erinnerungen || []).push({ zeit: jetzt(), stufe: zweck === "erinnerung" ? Math.min(3, Math.max(1, Number(body.stufe) || 1)) : 0, an });
    await speichern(env, v, `${was} gesendet an ${an}${r.kopie ? " (Kopie in " + r.kopie + ")" : ""}`);
    return { ok: true, kopie: r.kopie, message_id: r.message_id, vorgang: v };
  }
  b.gesendet_am = jetzt(); b.gesendet_an = String(body.an || "").trim();
  if (art === "angebot" && v.status === "Angebot in Arbeit") v.status = "Angebot gesendet";
  if (!v.kunde.mail) v.kunde.mail = b.gesendet_an;
  await speichern(env, v, `${art === "rechnung" ? "Rechnung" : "Angebot"} ${b.nummer} gesendet an ${b.gesendet_an}${r.kopie ? " (Kopie in " + r.kopie + ")" : ""}`);
  return { ok: true, kopie: r.kopie, message_id: r.message_id, vorgang: v };
}

// Kunde hat zugesagt: Projektnummer, To-do mit Frist, Pipeline-Karte, Drive-Ordner + Projektliste
export async function zusage(env, id, body) {
  const v = await laden(env, id);
  const hinweise = [];
  if (!v.projekt_nr) v.projekt_nr = await naechsteNummer(env, "projekt");
  v.status = "Beauftragt";
  if (body.frist) v.frist = String(body.frist).slice(0, 10);
  const name = projektName(v);
  const t = jetzt();
  if (body.todo !== false && !v.aufgabe_id) {
    v.aufgabe_id = "a|" + crypto.randomUUID().slice(0, 13);
    await env.DB.prepare(`INSERT INTO aufgaben (id, titel, notiz, projekt, faellig, prioritaet, bezug, reihenfolge, angelegt, geaendert)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(v.aufgabe_id, `${v.titel} liefern`, `Kunde: ${v.kunde.name || ""} ${v.kunde.mail || ""}`.trim(),
      name, v.frist || "", 2, "v:" + v.id, Date.now(), t, t).run();
  }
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
  }
  if (body.drive !== false) {
    try {
      // Gibt es schon einen Drive-Ordner vom Heizlast-Projekt derselben Anfrage? Dann wird der umbenannt und weiter genutzt.
      const hp = v.anfrage_id ? await env.DB.prepare(`SELECT p.id, o.ordner_id FROM heizlast_projekte p LEFT JOIN drive_ordner o ON o.projekt_id=p.id
          WHERE p.anfrage_id=? ORDER BY p.angelegt DESC LIMIT 1`).bind(v.anfrage_id).first().catch(() => null) : null;
      const g = await google(env, { aktion: "projekt", projekt_nr: v.projekt_nr, titel: v.titel, kunde: v.kunde.firma || v.kunde.name || "",
        ordner_id: (v.drive && v.drive.ordner_id) || (hp && hp.ordner_id) || "",
        bereich: v.marke === "bim" ? "BIM und CAD" : "Heizlast", status: "beauftragt", betrag: summe(v.angebot.positionen || []),
        hinweis: `Angebot ${v.angebot.nummer || ""}${v.frist ? ", Frist " + datumDE(v.frist) : ""}` });
      if (g) {
        v.drive = { ordner_id: g.ordner_id, url: g.ordner_url };
        if (hp && !hp.ordner_id) {
          await env.DB.prepare(`INSERT INTO drive_ordner (projekt_id, ordner_id, url, name, angelegt) VALUES (?,?,?,?,?)
              ON CONFLICT(projekt_id) DO UPDATE SET ordner_id=excluded.ordner_id, url=excluded.url`)
            .bind(hp.id, g.ordner_id, g.ordner_url || "", "", jetzt()).run().catch(() => {});
        }
        if (v.angebot.positionen && v.angebot.positionen.length) {
          await google(env, { aktion: "datei", ordner_id: g.ordner_id, name: dateiName(v, "angebot"), base64: b64(await pdfVon(env, v, "angebot")) }).catch(() => {});
        }
      } else hinweise.push("Google Drive ist noch nicht verbunden (Projekte → Einstellungen).");
    } catch (e) { hinweise.push("Drive: " + e.message); }
  }
  // Heizlast: Projekt im Reiter Heizlast anlegen bzw. das vorhandene (gleiche Anfrage) verknüpfen
  let heizlast = null;
  if (v.marke === "heizlast" && body.heizlast !== false) {
    try { heizlast = await heizlastFuerVorgang(env, v); }
    catch (e) { hinweise.push("Heizlast-Projekt: " + e.message); }
  }
  await speichern(env, v, `Zusage: Projekt ${v.projekt_nr}${v.frist ? ", Frist " + datumDE(v.frist) : ""}${v.drive.url ? ", Drive-Ordner angelegt" : ""}${heizlast ? (heizlast.neu ? ", Heizlast-Projekt angelegt" : ", mit Heizlast-Projekt verknüpft") : ""}`);
  v.heizlast_id = heizlast ? heizlast.id : "";
  return { ok: true, vorgang: v, hinweise, heizlast_id: v.heizlast_id };
}
export const projektName = (v) => `${v.projekt_nr || ""} ${v.titel || ""}`.trim();

// Rechnung festschreiben: Nummer vergeben, im Reiter Geld als offene Einnahme buchen, Zeiten abrechnen
async function festschreiben(env, id, body) {
  const v = await laden(env, id);
  if (v.rechnung.festgeschrieben) throw new NutzerFehler("Diese Rechnung ist schon festgeschrieben.");
  if (body && body.rechnung) v.rechnung = { ...v.rechnung, ...sauberBeleg(body.rechnung) };
  const r = v.rechnung;
  if (!(r.positionen || []).length || !summe(r.positionen)) throw new NutzerFehler("Die Rechnung hat noch keinen Betrag.");
  abschlaegeAbziehen(r);
  if (summe(r.positionen) <= 0) throw new NutzerFehler("Nach Abzug der Abschlagsrechnungen bleibt kein Betrag übrig. Bitte die Positionen der Schlussrechnung prüfen.");
  const e = await belegPflicht(env, v);
  r.datum = r.datum || heuteISO();
  r.faellig = r.faellig || plusTage(r.datum, e.zahlungsziel);
  if (!r.leistung_bis) r.leistung_bis = r.datum;
  r.nummer = await naechsteNummer(env, "rechnung");
  r.festgeschrieben = jetzt();
  if (!v.projekt_nr) v.projekt_nr = await naechsteNummer(env, "projekt");
  const betrag = summe(r.positionen);
  const t = jetzt();
  v.buchung_id = v.buchung_id || "b|" + crypto.randomUUID().slice(0, 13);
  await env.DB.prepare(`INSERT INTO buchungen (id, art, bereich, datum, nummer, partner, beschreibung, kategorie, betrag, ust, status, notiz, beleg, angelegt, geaendert)
      VALUES (?, 'einnahme', 'planung', ?, ?, ?, ?, 'Honorar', ?, 0, 'offen', ?, ?, ?, ?)`)
    .bind(v.buchung_id, r.datum, r.nummer, v.kunde.firma || v.kunde.name, `${r.betreff || v.titel}`.slice(0, 300), betrag,
      `Projekt ${v.projekt_nr} · ${MARKEN[v.marke].name}`, `/api/vorgang/${encodeURIComponent(v.id)}/pdf?art=rechnung`, t, t).run();
  for (const zid of r.zeiten || []) await env.DB.prepare("UPDATE zeiten SET abgerechnet=?, geaendert=? WHERE id=? AND (abgerechnet='' OR abgerechnet IS NULL)").bind(v.buchung_id, t, zid).run();
  v.status = "Rechnung gestellt";
  if (v.treffer_id) await env.DB.prepare("UPDATE bearbeitung SET status='Abgeschlossen', auftragswert=?, geaendert=? WHERE id=?").bind(String(betrag), t, v.treffer_id).run();
  if (v.aufgabe_id) await env.DB.prepare("UPDATE aufgaben SET erledigt=1, erledigt_am=?, geaendert=? WHERE id=? AND erledigt=0").bind(t.slice(0, 10), t, v.aufgabe_id).run();
  const hinweise = [];
  try {
    const g = await google(env, { aktion: "rechnung", projekt_nr: v.projekt_nr, titel: v.titel, ordner_id: v.drive.ordner_id || "",
      nummer: r.nummer, datum: datumDE(r.datum), kunde: v.kunde.firma || v.kunde.name || "", anschrift: [v.kunde.strasse, v.kunde.ort].filter(Boolean).join(", "),
      leistung: r.betreff || v.titel, betrag, bereich: v.marke === "bim" ? "BIM und CAD" : "Heizlast",
      name: dateiName(v, "rechnung"), base64: b64(await pdfVon(env, v, "rechnung")) });
    if (g && g.ordner_url && !v.drive.url) v.drive = { ordner_id: g.ordner_id, url: g.ordner_url };
    if (!g) hinweise.push("Google Drive ist noch nicht verbunden, die Rechnung liegt nur in der App.");
  } catch (e) { hinweise.push("Drive: " + e.message); }
  await speichern(env, v, `Rechnung ${r.nummer} über ${euro(betrag)} festgeschrieben und im Reiter Geld gebucht`);
  return { ok: true, vorgang: v, hinweise };
}

// Stornorechnung (GoBD: festgeschriebene Rechnungen werden nie geändert oder gelöscht, sondern storniert).
// Neue Nummer mit negativen Beträgen, die alte Buchung im Reiter Geld wird „storniert“, danach liegt
// ein neuer Rechnungsentwurf mit denselben Positionen bereit, der korrigiert und neu festgeschrieben wird.
async function stornieren(env, id, body) {
  const v = await laden(env, id);
  const r = v.rechnung;
  if (!r.festgeschrieben || !r.nummer) throw new NutzerFehler("Nur festgeschriebene Rechnungen können storniert werden. Einen Entwurf kannst du einfach ändern.");
  const grund = String(body.grund || "").trim().slice(0, 500);
  if (!grund) throw new NutzerFehler("Bitte kurz den Grund für die Stornierung angeben (steht auf der Stornorechnung).");
  const nummer = await naechsteNummer(env, "rechnung");
  const heute = heuteISO();
  const storno = {
    nummer, datum: heute, storno_von: r.nummer, festgeschrieben: jetzt(),
    leistung_von: r.leistung_von || "", leistung_bis: r.leistung_bis || "",
    betreff: `Stornorechnung zu Rechnung ${r.nummer} vom ${datumDE(r.datum)}`,
    einleitung: `${anrede(v.kunde)}\nhiermit storniere ich meine Rechnung ${r.nummer} vom ${datumDE(r.datum)} vollständig.\nGrund: ${grund}`,
    positionen: (r.positionen || []).map((p) => ({ ...p, preis: -(Number(p.preis) || 0) })),
    schluss: body.bezahlt ? "Den bereits gezahlten Betrag erstatte ich Ihnen oder verrechne ihn mit der neuen Rechnung." : "Die stornierte Rechnung ist damit nicht mehr zu bezahlen.",
  };
  const alt = { ...r, frueher: undefined, storniert: jetzt(), storno_grund: grund, storno };
  delete alt.frueher; delete alt.abschlaege;
  const t = jetzt();
  if (v.buchung_id) {
    await env.DB.prepare("UPDATE buchungen SET status='storniert', notiz=TRIM(COALESCE(notiz,'') || ' · storniert durch ' || ?), geaendert=? WHERE id=?").bind(nummer, t, v.buchung_id).run();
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
  const v = await laden(env, id);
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
    abschlag: n, nummer, datum: heute, faellig: plusTage(heute, e.zahlungsziel), festgeschrieben: t,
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
  // Leistungsstand merken, damit der nächste Abschlag dort weitermacht (steht nicht auf dem Beleg)
  if (body.stand && typeof body.stand === "object") { const t2 = JSON.stringify(body.stand); if (t2.length < 1000) r.abschlag_stand = JSON.parse(t2); }
  await speichern(env, v, `${n}. Abschlagsrechnung ${nummer} über ${euro(betrag)} gestellt und im Reiter Geld gebucht`);
  return { ok: true, vorgang: v, nummer };
}
async function abschlagStornieren(env, id, nummer, body) {
  const v = await laden(env, id);
  const a = (v.rechnung.abschlaege || []).find((x) => x.nummer === nummer);
  if (!a) throw new NutzerFehler("Diese Abschlagsrechnung gibt es in dem Projekt nicht.", 404);
  if (a.storno) throw new NutzerFehler("Diese Abschlagsrechnung ist schon storniert.");
  if (v.rechnung.festgeschrieben) throw new NutzerFehler("Die Schlussrechnung ist schon festgeschrieben. Bitte zuerst die Schlussrechnung stornieren.");
  const grund = String(body.grund || "").trim().slice(0, 500);
  if (!grund) throw new NutzerFehler("Bitte kurz den Grund für die Stornierung angeben (steht auf der Stornorechnung).");
  const sn = await naechsteNummer(env, "rechnung");
  a.storniert = jetzt(); a.storno_grund = grund;
  a.storno = { nummer: sn, datum: heuteISO(), storno_von: a.nummer, festgeschrieben: jetzt(), leistung_von: a.leistung_von, leistung_bis: a.leistung_bis,
    betreff: `Stornorechnung zur ${a.abschlag}. Abschlagsrechnung ${a.nummer} vom ${datumDE(a.datum)}`,
    einleitung: `${anrede(v.kunde)}\nhiermit storniere ich meine ${a.abschlag}. Abschlagsrechnung ${a.nummer} vom ${datumDE(a.datum)} vollständig.\nGrund: ${grund}`,
    positionen: a.positionen.map((p) => ({ ...p, preis: -(Number(p.preis) || 0) })), schluss: "Die stornierte Abschlagsrechnung ist damit nicht mehr zu bezahlen." };
  await env.DB.prepare("UPDATE buchungen SET status='storniert', notiz=TRIM(COALESCE(notiz,'') || ' · storniert durch ' || ?), geaendert=? WHERE id=?").bind(sn, jetzt(), a.buchung_id).run();
  await speichern(env, v, `${a.abschlag}. Abschlagsrechnung ${a.nummer} storniert durch ${sn} (${grund})`);
  return { ok: true, vorgang: v, storno: sn };
}

// Google Apps Script (Projektliste + Drive). Ohne Einrichtung: null.
async function google(env, daten) {
  const url = await einst(env, "google_hook_url"), token = await einst(env, "google_hook_token");
  if (!url || !token) return null;
  const r = await fetch(url, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...daten, token }), redirect: "follow" });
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
  if (pfad === "/vorgaenge" && m === "GET") {
    await heizlastZuVorgang(env, { id: "", anfrage_id: "" }).catch(() => {}); // Spalte vorgang_id sicherstellen
    await bezahlteHeizlastAbschliessen(env);
    const l = (await env.DB.prepare(`SELECT v.*, b.status AS zahlung, b.bezahlt_am,
        (SELECT h.id FROM heizlast_projekte h WHERE h.vorgang_id = v.id
           OR (v.anfrage_id <> '' AND h.anfrage_id = v.anfrage_id AND (h.vorgang_id IS NULL OR h.vorgang_id = '')) ORDER BY h.angelegt LIMIT 1) AS heizlast_id
        FROM vorgaenge v LEFT JOIN buchungen b ON b.id = v.buchung_id
        ORDER BY v.geaendert DESC LIMIT 1000`).all()).results.map((r) => {
      const v = zeile(r);
      if (v.status === "Rechnung gestellt" && r.zahlung === "bezahlt") v.status = "Bezahlt";
      return v;
    });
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
      const name = `${f && f.storno_von ? "Stornorechnung" : "Rechnung"}_${nr}.pdf`;
      return new Response(await pdfVon(env, v, "rechnung", nr), { headers: { "content-type": "application/pdf", "cache-control": "no-store",
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}` } });
    }
    return new Response(await pdfVon(env, v, art), { headers: { "content-type": "application/pdf", "cache-control": "no-store",
      "content-disposition": `${url.searchParams.get("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(dateiName(v, art))}` } });
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/mail$/)) && m === "GET") {
    const v = await laden(env, decodeURIComponent(r[1]));
    return mailVorschlag(env, v, url.searchParams.get("art") === "rechnung" ? "rechnung" : "angebot");
  }
  // Infoliste zum Angebot: was mitgeht und was der Kunde schon geliefert hat
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/infoliste$/)) && m === "GET") {
    const v = await laden(env, decodeURIComponent(r[1]));
    return { ok: true, ...(await infolisteFuer(env, v)) };
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)\/senden$/)) && m === "POST") return senden(env, verbinde, decodeURIComponent(r[1]), body || {});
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
    const e = await belegEinstellungen(env);
    if (url.searchParams.get("pruefen")) return { ok: true, fehlt: xrechnungFehlt(v, e.absender) };
    return new Response(xrechnungXml(v, e.absender), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store",
      "content-disposition": `attachment; filename="XRechnung_${String(v.rechnung.nummer).replace(/[^\w-]/g, "_")}.xml"` } });
  }
  if ((r = pfad.match(/^\/vorgang\/([^/]+)$/))) {
    const id = decodeURIComponent(r[1]);
    if (m === "PUT") return aendern(env, id, body || {});
    if (m === "DELETE") {
      const v = await laden(env, id);
      if (v.rechnung.festgeschrieben || (v.rechnung.frueher || []).length || (v.rechnung.abschlaege || []).length) throw new NutzerFehler("Projekte mit festgeschriebener Rechnung werden nicht gelöscht (Aufbewahrungspflicht).", 409);
      await env.DB.prepare("DELETE FROM vorgaenge WHERE id=?").bind(id).run();
      // zugehörige IFC-Modelle (src/ifc.js) mit entfernen
      await env.DB.prepare("DELETE FROM ifc_geometrie WHERE id IN (SELECT id FROM ifc_modelle WHERE vorgang_id=?)").bind(id).run().catch(() => {});
      await env.DB.prepare("DELETE FROM ifc_modelle WHERE vorgang_id=?").bind(id).run().catch(() => {});
      return { ok: true };
    }
  }
  return null;
}
