// =====================================================================
//  Anfragen aus den Postfächern info@heizlast-profi.de und info@bimundcad.de vorprüfen
//  1. Alle 10 Minuten neue Mails per IMAP holen (nur lesen, nichts markieren)
//  2. Werbung/Newsletter aussortieren
//  3. Llama (Cloudflare Workers AI) prüft: passt die Anfrage? fehlen Unterlagen?
//     und schreibt einen Antwortentwurf. Dazu eine grobe Heizlast-Schätzung.
//  4. Mo prüft den Entwurf in der App. Gesendet wird NUR auf Knopfdruck (SMTP).
//  Die Regeln stehen in der App (Anfragen → Regeln) und lassen sich dort ändern,
//  getrennt je Postfach (heizlast-profi.de und BIM und CAD).
// =====================================================================
import { Imap, smtpSenden, baueMail } from "./post.js";
import { zerlegeMail } from "./mime.js";

export const KI_MODELL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const ABHOLEN_PRO_LAUF = 3;      // Mails pro Durchlauf (kostenloser Tarif: wenig Rechenzeit)
const MAIL_BYTES = 60000;        // nur den Anfang jeder Mail laden, Anhänge kommen über ihren Namen

export const ANFRAGE_SCHEMA =
  `CREATE TABLE IF NOT EXISTS anfragen (id TEXT PRIMARY KEY, quelle TEXT DEFAULT 'mail', uid TEXT DEFAULT '',
     message_id TEXT DEFAULT '', eingang TEXT DEFAULT '', von_mail TEXT DEFAULT '', von_name TEXT DEFAULT '',
     betreff TEXT DEFAULT '', text TEXT DEFAULT '', anhaenge TEXT DEFAULT '[]', status TEXT DEFAULT 'Neu',
     pruefung TEXT DEFAULT '', entwurf_betreff TEXT DEFAULT '', entwurf_text TEXT DEFAULT '', gesendet_am TEXT DEFAULT '',
     notiz TEXT DEFAULT '', fehler TEXT DEFAULT '', verlauf TEXT DEFAULT '[]', angelegt TEXT, geaendert TEXT,
     freigabe_code TEXT DEFAULT '', postfach TEXT DEFAULT 'heizlast')`;

// ---------------------------------------------------------------------
//  Postfächer. Zugangsdaten als Cloudflare-Secrets:
//  heizlast: POST_BENUTZER / POST_PASSWORT, bim: BIM_POST_BENUTZER / BIM_POST_PASSWORT.
//  Gespeicherte Einstellungen (Lesestand, Regeln, Absendername) tragen je Postfach eine Endung.
// ---------------------------------------------------------------------
export const POSTFAECHER = {
  heizlast: { name: "heizlast-profi.de", secret: "POST", endung: "", idPraefix: "m", fach: "heizlast", titel: "Heizlast" },
  bim: { name: "BIM und CAD", secret: "BIM_POST", endung: "_bim", idPraefix: "mb", fach: "bim", titel: "Anfrage" },
};
export const pfKey = (k) => (POSTFAECHER[k] ? k : "heizlast");
const ek = (name, k) => name + POSTFAECHER[pfKey(k)].endung;

// ---------------------------------------------------------------------
//  Standard-Regeln. Mo ändert sie in der App; gespeichert als Einstellung "anfrage_regeln".
// ---------------------------------------------------------------------
export const STANDARD_REGELN = {
  leistung: "Heizlastberechnung raumweise nach DIN EN 12831-1 (heizlast-profi.de), für Wärmepumpen und Heizungen im Bestand und im Neubau, auch größere Projekte.",
  pflicht: [
    "Grundrisse aller Geschosse inkl. Keller und Dachgeschoss, bemaßt oder mit Maßstab (PDF, DWG oder gut lesbares Foto)",
    "Gebäudeschnitt oder die Raumhöhen je Geschoss",
    "Baujahr des Gebäudes",
    "Adresse oder Postleitzahl des Gebäudes",
    "Angaben zu Außenwänden, Dach bzw. oberster Geschossdecke, Fenstern und Kellerdecke/Bodenplatte (Aufbau oder Dämmung, ggf. Sanierungsjahr)",
  ],
  wuensch: [
    "Ansichten oder Fotos aller Fassaden (Lage und Größe von Fenstern und Türen)",
    "Energieausweis, Baubeschreibung oder Wärmeschutznachweis (GEG) mit U-Werten",
    "Welche Räume beheizt werden und gewünschte Raumtemperaturen, falls abweichend von der Norm",
    "Geplante Heizflächen (Fußbodenheizung oder Heizkörper) und Art der Lüftung",
  ],
  ausschluss: [
    "Werbung, Newsletter, Spam, Stellengesuche, Rechnungen oder Angebote von Lieferanten",
    "Gebäude liegt nicht in Deutschland",
    "Gewünscht ist nur Verkauf oder Einbau einer Wärmepumpe, keine Berechnung",
  ],
  rueckfrage: [
    "Nichtwohngebäude oder Gebäude über 1.000 m² Wohnfläche: individuelles Angebot, Mo entscheidet",
    "Kunde wünscht einen Vor-Ort-Termin",
    "Kunde verlangt einen festen Termin unter 48 Stunden",
  ],
  hinweise: [
    "Für ein Einfamilienhaus gilt ein Festpreis ab 199 €. Größere oder komplexere Objekte kalkuliere ich individuell. Sie erhalten immer zuerst ein verbindliches Angebot.",
    "Die Berechnung liegt etwa 48 Stunden nach Eingang der vollständigen Unterlagen vor.",
    "Die Berechnung erfolgt nach DIN EN 12831-1 und wird von BAFA und KfW als Nachweis für Förderanträge anerkannt.",
    "Unterlagen können Sie einfach als Antwort auf diese Mail schicken (PDF, DWG, DXF, JPG oder Handyfoto).",
    "Fehlen einzelne Angaben, helfe ich trotzdem weiter und treffe begründete Annahmen.",
  ],
  ton: "Ich-Form (ein Planer), Kunde in Sie-Form, freundlich, sachlich, kurz (höchstens 150 Wörter). Nur Preise und Fristen aus den Hinweisen nennen, nichts versprechen, nichts erfinden. Keine Heizlast-Werte schätzen oder nennen.",
  signatur: "Viele Grüße\nMoritz Eisbach\nheizlast-profi.de · Tel. 01525 2190276",
  ki_max_tag: 15,
};

// Standard für info@bimundcad.de (TGA-Planung, BIM-Datenarbeit, Entwässerungsgesuche).
// Fakten nur aus der Website bimundcad.de.
export const STANDARD_REGELN_BIM = {
  leistung: "TGA-Fachplanung nach HOAI (LPH 1–9: Heizung, Lüftung, Sanitär, Entwässerung), BIM-Datenarbeit als Zuarbeit für Planungsbüros (Attribute ein- und auslesen, Positionsnummern, Ortskennzeichnung, Modellprüfung) und Entwässerungsgesuche nach DIN 1986-100. Kunden: Planungsbüros, Generalunternehmer, TGA-Firmen, auch Bauherren.",
  pflicht: [
    "Projektort (Adresse oder Postleitzahl)",
    "Gewünschte Leistung und Umfang (z. B. Gewerke, Leistungsphasen, Art der BIM-Daten)",
    "Pläne oder Modell (PDF, DWG, IFC oder RVT) oder ein Download-Link",
    "Gewünschter Termin oder Abgabefrist",
  ],
  wuensch: [
    "Projektgröße (BGF, Geschosse oder Wohneinheiten)",
    "Ansprechpartner mit Telefonnummer",
    "Bei BIM-Datenarbeit: Vorgaben des Auftraggebers (AIA/BAP, Attributliste, Kennzeichnungssystem)",
    "Bei Entwässerungsgesuch: Lageplan, Grundrisse, Schnitt, Angaben zum Kanalanschluss und Formulare der Kommune",
  ],
  ausschluss: [
    "Werbung, Newsletter, Spam, Stellengesuche, Rechnungen oder Angebote von Lieferanten",
    "Projekt liegt nicht in Deutschland",
  ],
  rueckfrage: [
    "Gewünscht ist die Gesamtverantwortung als BIM-Manager oder BIM-Gesamtkoordinator (in der Antwort nicht erwähnen, nur passt = unklar)",
    "Nur reine Zeichenarbeit ohne Planungsbezug",
    "Kunde verlangt einen festen Termin unter 5 Werktagen",
    "Rahmenvertrag oder Daueraufträge",
  ],
  hinweise: [
    "Abrechnung pauschal je Paket oder nach Aufwand, immer vorher schriftlich. Sie erhalten zuerst ein verbindliches Angebot.",
    "Entwässerungsgesuche: prüffähig in 5 Werktagen, ab 750 €.",
    "TGA-Planung: den genauen Umfang legen wir im Angebot je Leistungsphase fest.",
    "Für wiederkehrende Aufgaben ist eine Rahmenvereinbarung möglich.",
    "Ich arbeite mit Ihren Vorlagen, Layern, Familien und Benennungen. Formate: RVT, IFC, DWG, PDF, XLSX.",
    "Unterlagen können Sie als Antwort auf diese Mail schicken, gern auch als Download-Link.",
  ],
  ton: "Ich-Form (ein Planer), Kunde in Sie-Form, von Fachmann zu Fachmann: sachlich, knapp (höchstens 150 Wörter), nichts erklären, was ein Planungsbüro kennt. Nur Preise und Fristen aus den Hinweisen nennen, nichts versprechen, nichts erfinden. Keine Berufsjahre nennen.",
  signatur: "Viele Grüße\nMoritz Eisbach\nBIM und CAD · bimundcad.de · Tel. 01525 2190276",
  ki_max_tag: 15,
};
const standardRegeln = (k) => (pfKey(k) === "bim" ? STANDARD_REGELN_BIM : STANDARD_REGELN);

export async function regelnLaden(env, k = "heizlast") {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(ek("anfrage_regeln", k)).first();
  let eigen = {};
  try { eigen = JSON.parse((r && r.wert) || "{}"); } catch (e) { /* kaputt: Standard */ }
  return { ...standardRegeln(k), ...eigen };
}

// ---------------------------------------------------------------------
//  Postfach abholen
// ---------------------------------------------------------------------
const tag = () => new Date().toISOString().slice(0, 10);
const jetzt = () => new Date().toISOString();
const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });

async function einst(env, k) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(k).first();
  return r ? r.wert : "";
}
const setzeEinst = (env, k, v) => env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(v)).run();

function postfach(env, k = "heizlast") {
  const s = POSTFAECHER[pfKey(k)].secret;
  return {
    benutzer: env[s + "_BENUTZER"] || "", passwort: env[s + "_PASSWORT"] || "",
    imap: env[s + "_IMAP_HOST"] || env.POST_IMAP_HOST || "imap.strato.de", smtp: env[s + "_SMTP_HOST"] || env.POST_SMTP_HOST || "smtp.strato.de",
  };
}
const eingerichtet = (env, k) => { const p = postfach(env, k); return !!(p.benutzer && p.passwort); };
// Mindestens ein Postfach eingerichtet?
export const postfachEingerichtet = (env) => Object.keys(POSTFAECHER).some((k) => eingerichtet(env, k));

// Alle eingerichteten Postfächer nacheinander abholen (Cron und Knopf in der App)
export async function alleAbholen(env, verbinde, opt) {
  const erg = { ok: true, neu: 0, freigaben: [], fehler: "" };
  for (const k of Object.keys(POSTFAECHER)) {
    if (!eingerichtet(env, k)) continue;
    const r = await postAbholen(env, verbinde, { ...opt, k });
    if (r.ok) { erg.neu += r.neu || 0; erg.freigaben.push(...(r.freigaben || [])); }
    else { erg.ok = false; erg.fehler += (erg.fehler ? " · " : "") + POSTFAECHER[k].name + ": " + r.fehler; }
  }
  if (!erg.ok && erg.neu) erg.ok = true; // ein Postfach ging, das andere nicht: Fehler steht trotzdem in der App
  return erg;
}

const imapDatum = (d) => `${d.getUTCDate()}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}-${d.getUTCFullYear()}`;

export async function postAbholen(env, verbinde, { ki = true, k = "heizlast" } = {}) {
  k = pfKey(k);
  const P = POSTFAECHER[k];
  const p = postfach(env, k);
  if (!p.benutzer || !p.passwort) return { ok: false, fehler: `Postfach nicht eingerichtet (Secrets ${P.secret}_BENUTZER und ${P.secret}_PASSWORT fehlen).` };
  const imap = new Imap(verbinde, { host: p.imap, benutzer: p.benutzer, passwort: p.passwort });
  const neu = [], antworten = [];
  const freigabeAn = (await einst(env, "freigabe_an")).trim().toLowerCase();
  try {
    await imap.oeffnen();
    const { uidvalidity } = await imap.ordnerWaehlen("INBOX");
    const [altValid, altUid] = (await einst(env, ek("post_stand", k))).split(":");
    let uids;
    if (altValid && altValid === uidvalidity && altUid) {
      uids = (await imap.suche(`UID ${+altUid + 1}:*`)).filter((u) => u > +altUid);
    } else { // erster Lauf: nur die letzten 7 Tage
      const d = new Date(Date.now() - 7 * 864e5);
      uids = await imap.suche(`SINCE ${imapDatum(d)}`);
    }
    let letzte = altValid === uidvalidity ? +altUid || 0 : 0;
    for (const uid of uids.slice(0, ABHOLEN_PRO_LAUF)) {
      const m = await imap.holen(uid, MAIL_BYTES);
      letzte = Math.max(letzte, uid);
      if (!m) continue;
      const id = `${P.idPraefix}:${uidvalidity}:${uid}`;
      if (await env.DB.prepare("SELECT 1 FROM anfragen WHERE id=?").bind(id).first()) continue;
      const mail = zerlegeMail(m.roh);
      if (freigabeAn && mail.von.mail === freigabeAn) { // Mails von Mo selbst: nur Freigabe-Antworten auswerten
        if (/Freigabe \[[A-Z0-9]{6}\]/.test(mail.betreff)) antworten.push(mail);
        continue;
      }
      const anhaenge = [...new Set([...m.anhaenge, ...mail.anhaenge.map((a) => a.name)])];
      const a = await anfrageAnlegen(env, {
        id, quelle: "mail", postfach: k, uid: String(uid), message_id: mail.messageId, eingang: mail.datum || jetzt(),
        von_mail: mail.antwort.mail || mail.von.mail, von_name: mail.antwort.name || mail.von.name,
        betreff: mail.betreff, text: mail.text, anhaenge,
        _vonEchter: mail.von.mail, _liste: mail.listenmail, _auto: mail.automatisch,
      });
      if (a) neu.push(a);
    }
    // Merken, bis wohin gelesen wurde (nie "0", sonst käme beim nächsten Mal das ganze Postfach)
    if (uidvalidity && letzte > 0) await setzeEinst(env, ek("post_stand", k), `${uidvalidity}:${letzte}`);
    await setzeEinst(env, ek("post_letzter_abruf", k), zeitDE());
    await setzeEinst(env, ek("post_fehler", k), "");
  } catch (e) {
    await setzeEinst(env, ek("post_fehler", k), `${zeitDE()}: ${e.message || e}`);
    return { ok: false, fehler: String(e.message || e) };
  } finally {
    await imap.schliessen().catch(() => {});
  }
  if (ki) for (const a of neu) if (a.status === "Neu") {
    await anfragePruefen(env, a.id).catch(() => {});
    await freigabeMailSenden(env, verbinde, a.id).catch(() => {});
  }
  const erledigt = [];
  for (const mail of antworten) erledigt.push(await freigabeAntwort(env, verbinde, mail).catch((e) => "Fehler: " + (e.message || e)));
  return { ok: true, neu: neu.length, freigaben: erledigt };
}

// Eigene Absender, Systemmails und Newsletter gar nicht erst prüfen
function vorsortieren(a, eigeneAdresse) {
  const von = String(a._vonEchter || a.von_mail || "").toLowerCase();
  const domain = (eigeneAdresse.split("@")[1] || "").toLowerCase();
  if (domain && von.endsWith("@" + domain) && !/formspree|noreply|no-reply/.test(von)) return "Eigene Mail";
  if (/mailer-daemon|postmaster@/.test(von)) return "Systemmail";
  const formular = /formspree/.test(von);
  if (a._auto && !formular) return "Automatisch versendet (Werbung oder Abwesenheitsnotiz)";
  if (a._liste && !formular) return "Newsletter / Werbung";
  return "";
}

export async function anfrageAnlegen(env, a) {
  const k = pfKey(a.postfach);
  const grund = a.quelle === "mail" ? vorsortieren(a, postfach(env, k).benutzer) : "";
  if (grund === "Eigene Mail") return null;
  const z = jetzt();
  const datensatz = {
    id: a.id || "a:" + crypto.randomUUID(), quelle: a.quelle || "manuell", postfach: k, uid: a.uid || "", message_id: a.message_id || "",
    eingang: a.eingang || z, von_mail: a.von_mail || "", von_name: a.von_name || "", betreff: a.betreff || "",
    text: String(a.text || "").slice(0, 20000), anhaenge: JSON.stringify(a.anhaenge || []),
    status: grund ? "Aussortiert" : "Neu", pruefung: grund ? JSON.stringify({ art: "sonstiges", grund }) : "",
  };
  await env.DB.prepare(`INSERT OR IGNORE INTO anfragen (id, quelle, postfach, uid, message_id, eingang, von_mail, von_name, betreff, text,
      anhaenge, status, pruefung, verlauf, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(datensatz.id, datensatz.quelle, datensatz.postfach, datensatz.uid, datensatz.message_id, datensatz.eingang, datensatz.von_mail,
      datensatz.von_name, datensatz.betreff, datensatz.text, datensatz.anhaenge, datensatz.status, datensatz.pruefung,
      JSON.stringify([[zeitDE(), grund ? "Aussortiert: " + grund : "Eingegangen"]]), z, z).run();
  return datensatz;
}

// ---------------------------------------------------------------------
//  Vorprüfung mit Llama
// ---------------------------------------------------------------------
const KI_SCHEMA = {
  type: "object",
  properties: {
    art: { type: "string", enum: ["anfrage", "nachtrag", "werbung", "sonstiges"] },
    passt: { type: "string", enum: ["ja", "unklar", "nein"] },
    grund: { type: "string" },
    zusammenfassung: { type: "string" },
    angaben: {
      type: "object",
      properties: {
        gebaeudetyp: { type: "string" }, baujahr: { type: "number" }, flaeche_m2: { type: "number" },
        plz: { type: "string" }, ort: { type: "string" }, geschosse: { type: "number" },
        daemmung: { type: "string", enum: ["unsaniert", "teilsaniert", "saniert", "neubau", "unbekannt"] },
        anlass: { type: "string" },
      },
    },
    unterlagen: { type: "array", items: { type: "object", properties: { name: { type: "string" }, status: { type: "string", enum: ["vorhanden", "fehlt", "unklar"] } } } },
    rueckfragen: { type: "array", items: { type: "string" } },
    antwort_betreff: { type: "string" },
    antwort_text: { type: "string" },
  },
  required: ["art", "passt", "grund", "zusammenfassung", "angaben", "unterlagen", "antwort_betreff", "antwort_text"],
};

const liste = (l) => (l || []).filter((x) => String(x).trim()).map((x) => "- " + String(x).trim()).join("\n") || "- (keine)";

export function kiNachrichten(a, regeln, signatur, frueher) {
  const system = `Du bist der Assistent eines Ingenieurbüros und prüfst eingehende E-Mails an info@ vor.
Leistung des Büros: ${regeln.leistung}

PFLICHT-UNTERLAGEN (ohne sie kann das Büro nicht anfangen):
${liste(regeln.pflicht)}

WÜNSCHENSWERTE UNTERLAGEN:
${liste(regeln.wuensch)}

AUSSCHLUSS (dann passt = "nein"):
${liste(regeln.ausschluss)}

RÜCKFRAGE AN DEN INHABER (dann passt = "unklar"):
${liste(regeln.rueckfrage)}

FAKTEN FÜR DIE ANTWORT (nur diese verwenden):
${liste(regeln.hinweise)}

TON DER ANTWORT: ${regeln.ton}
SIGNATUR (genau so ans Ende der Antwort):
${signatur}

AUFGABE:
1. art: "anfrage" = jemand möchte eine Leistung; "nachtrag" = Kunde schickt zu einer früheren Anfrage Unterlagen oder Antworten; "werbung" = Werbung/Spam/Newsletter; "sonstiges" = alles andere.
2. passt: "ja", "unklar" oder "nein" nach den Regeln oben. grund: ein kurzer Satz auf Deutsch.
3. zusammenfassung: 1–2 Sätze, was der Kunde will.
4. angaben: aus Text und Anhangnamen herauslesen, was da ist (sonst leer/null). Wohnfläche in m².
5. unterlagen: für JEDE Pflicht- und Wunsch-Unterlage einen Eintrag (name = Text aus der Liste) mit status vorhanden/fehlt/unklar. Anhangnamen wie "Grundriss_EG.pdf" zählen als vorhanden. Ein Foto oder PDF mit unklarem Namen = "unklar".
6. rueckfragen: was das Büro noch wissen muss (kurz).
7. antwort_betreff und antwort_text: Antwortentwurf an den Kunden auf Deutsch. Bei "ja"/"unklar": bedanken, kurz bestätigen, ALLE Fragen des Kunden (z. B. Preis, Dauer, Förderung) mit den FAKTEN beantworten, fehlende Pflicht-Unterlagen als Liste erfragen, nächsten Schritt nennen. Bei "nein": höflich absagen. Bei "werbung": antwort_text leer lassen.
   Form: Anrede in eigener Zeile, dann Leerzeile. Absätze durch eine Leerzeile (\n\n) trennen. Jeder Listenpunkt in eigener Zeile mit "- ". Am Ende genau die SIGNATUR. Beispiel:
   "Guten Tag Frau Muster,\n\nvielen Dank für Ihre Anfrage …\n\nDamit ich starten kann, fehlt mir noch:\n- …\n- …\n\nZum Preis: …\n\n<SIGNATUR>"
Antworte nur mit JSON.`;
  const user = `Betreff: ${a.betreff}
Von: ${a.von_name || ""} <${a.von_mail}>
Anhänge: ${(JSON.parse(a.anhaenge || "[]")).join(", ") || "keine"}
${frueher ? `Frühere Anfrage desselben Absenders: ${frueher}\n` : ""}
Text:
${kuerzen(a.text)}`;
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

function kuerzen(t) {
  // Zitierte alte Mails und lange Signaturen abschneiden
  const zeilen = String(t || "").split("\n");
  const aus = [];
  for (const z of zeilen) {
    if (/^(Am .* schrieb .*:|-----\s*Original|Von: .*|From: .*)$/i.test(z.trim()) && aus.length > 3) break;
    if (z.startsWith(">")) continue;
    aus.push(z);
  }
  return aus.join("\n").slice(0, 6000);
}

function kiAntwortLesen(r) {
  let x = r && (r.response !== undefined ? r.response : r);
  if (typeof x === "string") {
    const m = x.match(/\{[\s\S]*\}/);
    x = m ? JSON.parse(m[0]) : null;
  }
  if (!x || typeof x !== "object") throw new Error("KI-Antwort unlesbar");
  return x;
}

async function kiZaehler(env, max) {
  const [d, n] = (await einst(env, "anfrage_ki_zaehler")).split(":");
  const anzahl = d === tag() ? +n || 0 : 0;
  if (anzahl >= max) return false;
  await setzeEinst(env, "anfrage_ki_zaehler", `${tag()}:${anzahl + 1}`);
  return true;
}

async function signaturText(env, regeln) {
  const e = Object.fromEntries((await env.DB.prepare("SELECT * FROM einstellungen WHERE schluessel LIKE 'sig_%'").all()).results.map((r) => [r.schluessel, r.wert]));
  return String(regeln.signatur || "").replace(/\{(sig_\w+)\}/g, (_, k) => e[k] || "").replace(/\n{2,}$/, "").trim();
}

// Ersatz, wenn die KI nicht erreichbar ist: Entwurf nur aus den Regeln
function regelEntwurf(a, regeln, signatur) {
  return {
    art: "anfrage", passt: "unklar", grund: "KI nicht verfügbar, bitte selbst prüfen.", zusammenfassung: "",
    angaben: {}, unterlagen: (regeln.pflicht || []).map((name) => ({ name, status: "unklar" })), rueckfragen: [],
    antwort_betreff: "Re: " + (a.betreff || "Ihre Anfrage"),
    antwort_text: `Guten Tag${a.von_name ? " " + a.von_name : ""},\n\nvielen Dank für Ihre Anfrage. Damit ich starten kann, brauche ich folgende Unterlagen, soweit noch nicht geschickt:\n${(regeln.pflicht || []).map((p) => "- " + p).join("\n")}\n\n${(regeln.hinweise || []).slice(0, 2).join(" ")}\n\n${signatur}`,
  };
}

// Was die KI übersieht, aus dem Text holen (Fläche, Baujahr, PLZ)
export function angabenErgaenzen(g, text) {
  const t = String(text || "");
  const zahl = (v) => Number(String(v ?? "").replace(/\./g, "").replace(",", ".")) || 0;
  if (!zahl(g.flaeche_m2)) {
    const m = t.match(/(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d{2,5}(?:,\d+)?)\s*(?:m²|m2|qm|quadratmeter)/i);
    if (m) g.flaeche_m2 = zahl(m[1]);
  } else g.flaeche_m2 = zahl(g.flaeche_m2);
  if (!zahl(g.baujahr)) {
    const m = t.match(/(?:baujahr|gebaut|errichtet|von|aus dem jahr)\D{0,12}((?:18|19|20)\d{2})/i);
    if (m) g.baujahr = +m[1];
  } else g.baujahr = zahl(g.baujahr);
  if (!g.plz) { const m = t.match(/\b(\d{5})\s+[A-ZÄÖÜ][a-zäöüß]/); if (m) g.plz = m[1]; }
  return g;
}

// Absätze retten, falls die KI alles in eine Zeile schreibt
export function textFormen(t) {
  t = String(t).replace(/\r\n/g, "\n").trim();
  if (t.includes("\n\n")) return t;
  return t
    .replace(/^((?:Sehr geehrte|Guten Tag|Hallo)[^,\n]*,)\s*/i, "$1\n\n")
    .replace(/\s+-\s+(?=[A-ZÄÖÜ])/g, "\n- ")
    .replace(/(- [^\n]*?[.!?])\s+(?=[A-ZÄÖÜ])/g, "$1\n\n")
    .replace(/\s*(Viele Grüße|Mit freundlichen Grüßen|Beste Grüße)/, "\n\n$1");
}

export async function anfragePruefen(env, id, { erzwingen = false } = {}) {
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(id).first();
  if (!a) throw new Error("Anfrage nicht gefunden");
  const regeln = await regelnLaden(env, a.postfach);
  const signatur = await signaturText(env, regeln);
  const frueherRow = a.von_mail ? await env.DB.prepare(
    "SELECT betreff, pruefung FROM anfragen WHERE von_mail=? AND id<>? AND status NOT IN ('Aussortiert') ORDER BY eingang DESC LIMIT 1")
    .bind(a.von_mail, id).first() : null;
  let frueher = "";
  if (frueherRow) { try { frueher = `${frueherRow.betreff}: ${JSON.parse(frueherRow.pruefung || "{}").zusammenfassung || ""}`; } catch (e) { /* egal */ } }

  let erg, fehler = "";
  const max = Number(regeln.ki_max_tag) || 15;
  if (!env.AI) fehler = "Workers AI ist nicht verbunden.";
  else if (!erzwingen && !(await kiZaehler(env, max))) fehler = `Tageslimit von ${max} KI-Prüfungen erreicht. Mit „Neu prüfen“ geht es trotzdem.`;
  else {
    if (erzwingen) await kiZaehler(env, 1e9);
    const messages = kiNachrichten(a, regeln, signatur, frueher);
    try {
      erg = kiAntwortLesen(await env.AI.run(KI_MODELL, { messages, response_format: { type: "json_schema", json_schema: KI_SCHEMA }, max_tokens: 1500, temperature: 0.2 }));
    } catch (e) {
      try { erg = kiAntwortLesen(await env.AI.run(KI_MODELL, { messages, max_tokens: 1500, temperature: 0.2 })); }
      catch (e2) { fehler = "KI-Fehler: " + (e2.message || e2); }
    }
  }
  if (!erg) erg = regelEntwurf(a, regeln, signatur);
  erg.angaben = angabenErgaenzen(erg.angaben || {}, a.text);
  if (erg.antwort_text) erg.antwort_text = textFormen(erg.antwort_text);
  erg.fehlt = (erg.unterlagen || []).filter((u) => u.status === "fehlt").map((u) => u.name);
  erg.modell = fehler ? "" : KI_MODELL;
  erg.zeit = jetzt();

  let status = "Entwurf bereit";
  if (erg.art === "werbung") status = "Aussortiert";
  else if (erg.passt === "nein") status = "Passt nicht";
  const text = erg.art === "werbung" ? "" : String(erg.antwort_text || "");
  const verlaufNeu = [zeitDE(), fehler ? "Vorprüfung ohne KI: " + fehler : `KI-Vorprüfung: ${erg.art}, passt ${erg.passt}`];
  await env.DB.prepare(`UPDATE anfragen SET pruefung=?, entwurf_betreff=?, entwurf_text=?, fehler=?,
      status=CASE WHEN status IN ('Neu','Entwurf bereit','Passt nicht','Aussortiert') THEN ? ELSE status END,
      verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
    .bind(JSON.stringify(erg), String(erg.antwort_betreff || "Re: " + a.betreff), text, fehler, status,
      JSON.stringify(verlaufNeu), jetzt(), id).run();
  return { ok: true, status, fehler };
}

// ---------------------------------------------------------------------
//  Freigeben und senden (nur auf Knopfdruck in der App)
// ---------------------------------------------------------------------
export async function anfrageSenden(env, verbinde, id, body) {
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(id).first();
  if (!a) throw new Error("Anfrage nicht gefunden");
  if (a.status === "Gesendet" && !body.nochmal) throw new Error("Diese Antwort wurde schon gesendet.");
  const an = String(body.an || a.von_mail || "").trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(an)) throw new Error("Empfängeradresse ungültig.");
  const betreff = String(body.betreff ?? a.entwurf_betreff ?? "").trim() || "Ihre Anfrage";
  const text = String(body.text ?? a.entwurf_text ?? "");
  if (!text.trim()) throw new Error("Der Antworttext ist leer.");
  const p = postfach(env, a.postfach);
  if (!p.benutzer || !p.passwort) throw new Error(`Postfach ${POSTFAECHER[pfKey(a.postfach)].name} nicht eingerichtet.`);
  const vonName = (await einst(env, ek("post_absender_name", a.postfach))) || "";
  const { id: neueId, nachricht } = baueMail({ vonName, von: p.benutzer, an, betreff, text, antwortAuf: a.message_id || "" });
  await smtpSenden(verbinde, { host: p.smtp, benutzer: p.benutzer, passwort: p.passwort }, { von: p.benutzer, an, nachricht });

  // Kopie in "Gesendet" ablegen, damit sie in Thunderbird auftaucht (Fehler hier sind nicht schlimm)
  let kopie = "";
  try {
    const imap = new Imap(verbinde, { host: p.imap, benutzer: p.benutzer, passwort: p.passwort });
    await imap.oeffnen();
    const ordner = await imap.gesendetOrdner();
    if (ordner && (await imap.ablegen(ordner, nachricht))) kopie = ordner;
    await imap.schliessen();
  } catch (e) { /* egal */ }

  await env.DB.prepare(`UPDATE anfragen SET status='Gesendet', gesendet_am=?, entwurf_betreff=?, entwurf_text=?,
      verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
    .bind(jetzt(), betreff, text, JSON.stringify([zeitDE(), `Gesendet an ${an}${kopie ? " (Kopie in " + kopie + ")" : ""}`]), jetzt(), id).run();
  return { ok: true, message_id: neueId, kopie };
}

// ---------------------------------------------------------------------
//  Freigabe per Mail: Mo bekommt den Entwurf, antwortet mit SENDEN (ggf. mit
//  geändertem Text) oder NEIN. Erkannt wird die Antwort am Code im Betreff
//  und an Mos Absenderadresse (Einstellung "freigabe_an").
// ---------------------------------------------------------------------
const TRENNER_ANFANG = "===== ANTWORT AN";
const TRENNER_ENDE = "===== ENDE =====";
const neuerCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

async function mailAnMo(env, verbinde, betreff, text) {
  const p = postfach(env, eingerichtet(env, "heizlast") ? "heizlast" : "bim");
  const an = (await einst(env, "freigabe_an")).trim();
  if (!an) throw new Error("Keine Adresse für Freigaben eingetragen.");
  const { nachricht } = baueMail({ vonName: "Anfragen-Assistent", von: p.benutzer, an, betreff, text });
  await smtpSenden(verbinde, { host: p.smtp, benutzer: p.benutzer, passwort: p.passwort }, { von: p.benutzer, an, nachricht });
}

export async function freigabeMailSenden(env, verbinde, id) {
  if (!postfachEingerichtet(env) || !(await einst(env, "freigabe_an")).trim()) return { ok: false, grund: "nicht eingerichtet" };
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(id).first();
  if (!a || !["Entwurf bereit", "Passt nicht"].includes(a.status) || !String(a.entwurf_text || "").trim()) return { ok: false, grund: "kein Entwurf" };
  const pr = a.pruefung ? JSON.parse(a.pruefung) : {};
  const code = a.freigabe_code || neuerCode();
  const ampel = { ja: "✔ passt", unklar: "? bitte prüfen", nein: "✖ passt nicht" }[pr.passt] || "?";
  const fehlt = (pr.fehlt || []).map((f) => "  - " + f).join("\n");
  const text = `Neue Anfrage von ${a.von_name || ""} <${a.von_mail}>
Prüfung: ${ampel}${pr.grund ? " – " + pr.grund : ""}
${pr.zusammenfassung ? "Kurz: " + pr.zusammenfassung + "\n" : ""}${fehlt ? "Fehlende Unterlagen:\n" + fehlt + "\n" : ""}Anhänge: ${JSON.parse(a.anhaenge || "[]").join(", ") || "keine"}

SO GEHT'S
- Unverändert senden: auf diese Mail antworten und nur SENDEN schreiben.
- Geändert senden: auf diese Mail antworten, in die erste Zeile SENDEN schreiben und darunter den kompletten neuen Text.
- Nicht senden: mit NEIN antworten.

${TRENNER_ANFANG} ${a.von_mail} =====
Betreff: ${a.entwurf_betreff}

${a.entwurf_text}
${TRENNER_ENDE}

--- Original-Anfrage (${a.betreff}) ---
${String(a.text || "").slice(0, 3000)}`;
  await mailAnMo(env, verbinde, `Freigabe [${code}]: ${a.von_name || a.von_mail} – ${a.betreff}`.slice(0, 180), text);
  await env.DB.prepare(`UPDATE anfragen SET freigabe_code=?, verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
    .bind(code, JSON.stringify([zeitDE(), "Entwurf zur Freigabe gemailt"]), jetzt(), id).run();
  return { ok: true, code };
}

// Liest Mos Antwort: Befehl (senden/nein), ggf. neuer Text und Betreff
export function freigabeLesen(text) {
  const zeilen = String(text || "").replace(/\r\n/g, "\n").split("\n");
  const oben = [];
  for (const z of zeilen) {
    if (/^\s*>/.test(z) || /^(Am .+ schrieb|On .+ wrote|-{2,}\s*(Original|Ursprüngliche)|Von: |From: )/i.test(z.trim())) break;
    oben.push(z);
  }
  const ohneFuss = oben.join("\n").replace(/\n--\s*\n[\s\S]*$/, "").replace(/\n(Von meinem \S+ gesendet|Gesendet von \S+|Sent from my \S+).*$/s, "").trim();
  const erste = (ohneFuss.split("\n")[0] || "").trim();
  let befehl = "";
  if (/^senden\b/i.test(erste)) befehl = "senden";
  else if (/^(nein|nicht senden|verwerfen)\b/i.test(erste)) befehl = "nein";
  let neuerText = befehl === "senden" ? ohneFuss.split("\n").slice(1).join("\n").trim() : "";
  let betreff = "";
  if (befehl === "senden" && neuerText.length < 20) {
    neuerText = "";
    // geänderter Text im Zitat zwischen den Linien?
    const ent = zeilen.map((z) => z.replace(/^\s*(>\s?)+/, ""));
    const i = ent.findIndex((z) => z.startsWith(TRENNER_ANFANG));
    const j = ent.findIndex((z, k) => k > i && z.startsWith(TRENNER_ENDE));
    if (i >= 0 && j > i) {
      let teil = ent.slice(i + 1, j);
      if (/^Betreff:/i.test(teil[0] || "")) { betreff = teil[0].replace(/^Betreff:\s*/i, "").trim(); teil = teil.slice(1); }
      neuerText = teil.join("\n").trim();
    }
  } else if (befehl === "senden" && /^Betreff:/i.test(neuerText)) {
    const t = neuerText.split("\n"); betreff = t[0].replace(/^Betreff:\s*/i, "").trim(); neuerText = t.slice(1).join("\n").trim();
  }
  return { befehl, neuerText, betreff };
}

export async function freigabeAntwort(env, verbinde, mail) {
  const code = (mail.betreff.match(/Freigabe \[([A-Z0-9]{6})\]/) || [])[1];
  const a = code && await env.DB.prepare("SELECT * FROM anfragen WHERE freigabe_code=?").bind(code).first();
  if (!a) return `Code ${code} unbekannt`;
  const { befehl, neuerText, betreff } = freigabeLesen(mail.text);
  const titel = a.von_name || a.von_mail;
  if (!befehl) {
    await mailAnMo(env, verbinde, `Nicht verstanden: ${titel}`, `Ich habe in der ersten Zeile weder SENDEN noch NEIN gefunden. Es wurde nichts gesendet.\nBitte antworte nochmal auf die Freigabe-Mail [${code}].`);
    return "nicht verstanden";
  }
  if (a.status === "Gesendet") {
    await mailAnMo(env, verbinde, `Schon gesendet: ${titel}`, `Diese Antwort ging bereits am ${a.gesendet_am} raus. Es wurde nichts doppelt gesendet.`);
    return "schon gesendet";
  }
  if (befehl === "nein") {
    await env.DB.prepare(`UPDATE anfragen SET status='Erledigt', verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
      .bind(JSON.stringify([zeitDE(), "Per Mail verworfen (NEIN)"]), jetzt(), a.id).run();
    return "verworfen";
  }
  const r = await anfrageSenden(env, verbinde, a.id, { betreff: betreff || a.entwurf_betreff, text: neuerText || a.entwurf_text });
  await env.DB.prepare(`UPDATE anfragen SET verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)) WHERE id=?`)
    .bind(JSON.stringify([zeitDE(), neuerText ? "Per Mail freigegeben (mit geändertem Text)" : "Per Mail freigegeben"]), a.id).run();
  await mailAnMo(env, verbinde, `✓ Gesendet: ${titel}`, `Die Antwort an ${a.von_mail} ist raus${r.kopie ? " (Kopie in „" + r.kopie + "“)" : ""}.\n\nBetreff: ${betreff || a.entwurf_betreff}\n\n${neuerText || a.entwurf_text}`);
  return "gesendet";
}

// ---------------------------------------------------------------------
//  API-Routen (nur nach Login, Aufruf aus index.js)
// ---------------------------------------------------------------------
const FELDER = ["status", "entwurf_betreff", "entwurf_text", "notiz", "von_mail", "von_name"];

export async function anfragenApi(env, verbinde, pfad, m, body) {
  if (pfad === "/anfragen" && m === "GET") {
    const postfaecher = [];
    for (const [k, P] of Object.entries(POSTFAECHER)) postfaecher.push({
      k, name: P.name, eingerichtet: eingerichtet(env, k), adresse: postfach(env, k).benutzer, secret: P.secret,
      letzter_abruf: await einst(env, ek("post_letzter_abruf", k)), fehler: await einst(env, ek("post_fehler", k)),
      absender_name: await einst(env, ek("post_absender_name", k)), fach: P.fach, titel: P.titel,
    });
    const regelnJe = {}, standardJe = {};
    for (const k of Object.keys(POSTFAECHER)) { regelnJe[k] = await regelnLaden(env, k); standardJe[k] = standardRegeln(k); }
    const l = (await env.DB.prepare("SELECT * FROM anfragen ORDER BY eingang DESC LIMIT 500").all()).results.map((r) => ({
      ...r, anhaenge: JSON.parse(r.anhaenge || "[]"), verlauf: JSON.parse(r.verlauf || "[]"),
      pruefung: r.pruefung ? JSON.parse(r.pruefung) : null,
    }));
    return {
      anfragen: l, regeln: regelnJe.heizlast, standard: STANDARD_REGELN, regeln_je: regelnJe, standard_je: standardJe, postfaecher,
      postfach: { eingerichtet: postfachEingerichtet(env), adresse: env.POST_BENUTZER || "", ki: !!env.AI,
        letzter_abruf: await einst(env, "post_letzter_abruf"), fehler: await einst(env, "post_fehler"),
        absender_name: await einst(env, "post_absender_name"), freigabe_an: await einst(env, "freigabe_an") },
    };
  }
  if (pfad === "/anfragen/abholen" && m === "POST") return await alleAbholen(env, verbinde);
  if (pfad === "/anfragen" && m === "POST") { // Anfrage von Hand einfügen (z. B. aus WhatsApp oder Telefonnotiz)
    const a = await anfrageAnlegen(env, { quelle: "manuell", postfach: pfKey(body.postfach), von_mail: body.von_mail, von_name: body.von_name,
      betreff: body.betreff || "Anfrage", text: body.text, anhaenge: body.anhaenge || [] });
    await anfragePruefen(env, a.id, { erzwingen: true });
    const f = await freigabeMailSenden(env, verbinde, a.id).catch((e) => ({ ok: false, grund: e.message }));
    return { ok: true, id: a.id, freigabe: f };
  }
  if (pfad === "/anfragen/regeln" && m === "PUT") {
    const pk = pfKey(body.postfach);
    const r = {};
    for (const k of Object.keys(standardRegeln(pk))) if (body.regeln && k in body.regeln) r[k] = body.regeln[k];
    await setzeEinst(env, ek("anfrage_regeln", pk), JSON.stringify(r));
    if (body.absender_name !== undefined) await setzeEinst(env, ek("post_absender_name", pk), body.absender_name);
    if (body.freigabe_an !== undefined) await setzeEinst(env, "freigabe_an", String(body.freigabe_an).trim());
    return { ok: true };
  }
  let r;
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/pruefen$/)) && m === "POST") return await anfragePruefen(env, decodeURIComponent(r[1]), { erzwingen: true });
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/freigabe$/)) && m === "POST") return await freigabeMailSenden(env, verbinde, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/senden$/)) && m === "POST") return await anfrageSenden(env, verbinde, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/anfrage\/([^/]+)$/))) {
    const id = decodeURIComponent(r[1]);
    if (m === "DELETE") { await env.DB.prepare("DELETE FROM anfragen WHERE id=?").bind(id).run(); return { ok: true }; }
    if (m === "PUT") {
      const f = FELDER.filter((k) => body && k in body);
      const sets = f.map((k) => `${k}=?`);
      const werte = f.map((k) => String(body[k] ?? ""));
      if (body.verlauf_eintrag) { sets.push("verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?))"); werte.push(JSON.stringify([zeitDE(), String(body.verlauf_eintrag)])); }
      if (!sets.length) return { ok: true };
      await env.DB.prepare(`UPDATE anfragen SET ${sets.join(", ")}, geaendert=? WHERE id=?`).bind(...werte, jetzt(), id).run();
      return { ok: true };
    }
  }
  return null;
}
