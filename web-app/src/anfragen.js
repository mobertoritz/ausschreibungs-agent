// =====================================================================
//  Anfragen aus den Postfächern info@heizlast-profi.de und info@bimundcad.de vorprüfen
//  1. Alle 10 Minuten neue Mails per IMAP holen (nur lesen, nichts markieren)
//  2. Werbung/Newsletter aussortieren
//  3. Llama (Cloudflare Workers AI) prüft: passt die Anfrage? fehlen Unterlagen?
//     und schreibt einen Antwortentwurf. Dazu eine grobe Heizlast-Schätzung.
//  4. Mo prüft den Entwurf in der App. Gesendet wird NUR auf Knopfdruck (SMTP).
//  Die Regeln stehen in der App (Anfragen → Regeln) und lassen sich dort ändern.
// =====================================================================
import { istWerbung } from "./anliegen.js";
import { Imap, smtpSenden, baueMail } from "./post.js";
import { zerlegeMail, textStueck } from "./mime.js";
import { formularFelder, ohneEigeneAnschrift } from "./kundendaten.js";
import { sigWerte } from "./firma.js";
import { ruecklaeufer, mailZuordnung } from "./zuordnung.js";
import { agentAktiv, anhaengeVormerken, linksVormerken, agentNachEingang, mailIdMerken, anhaengeLaden, anfrageDateien, anfrageDateienLoeschen } from "./agent.js";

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
  signatur: "Viele Grüße\n{sig_name}\n{sig_strasse}, {sig_ort}\nTel. {sig_tel}\nheizlast-profi.de",
  ki_max_tag: 15,
};

// Regeln für info@bimundcad.de: TGA-Planung, BIM-Datenarbeit, Entwässerungsgesuche.
// Fakten stammen von der Website (Preise, Fristen, Formate). Mo passt sie in der App an.
export const STANDARD_REGELN_BIM = {
  leistung: "BIM und CAD (bimundcad.de), Moritz Eisbach, Wermelskirchen: 1) TGA-Planung Heizung, Lüftung, Sanitär, Entwässerung, LPH 1–9 nach HOAI, ganz oder in Teilen, als Fachplaner oder Subplaner. Lüftungskonzept nach DIN 1946-6 für Neubau und Sanierung. 2) BIM-Datenarbeit als Zuarbeit: Attribute befüllen und auslesen, Positionsnummern, Ortskennzeichnung (OKS), Modellprüfung nach AIA/Merkmalliste. 3) Entwässerungsgesuche nach DIN 1986-100 (Bemessung, Pläne, Überflutungsnachweis, Formulare der Kommune). Kunden: Planungsbüros, Generalunternehmer, TGA-Firmen, Architekten, Bauträger, Bauherren.",
  pflicht: [
    "TGA: Pläne (Grundrisse, Schnitte) als PDF, DWG, RVT oder IFC",
    "TGA: gewünschte Leistungsphasen und Gewerke",
    "TGA: Terminrahmen",
    "BIM: Modell oder Modellausschnitt (RVT oder IFC)",
    "BIM: AIA, Merkmalliste oder Vorgaben des Auftraggebers",
    "BIM: ungefähre Bauteilanzahl oder betroffene Gewerke",
    "Entwässerung: Grundrisse und Schnitte",
    "Entwässerung: Lageplan",
    "Entwässerung: Ort des Grundstücks (Gemeinde)",
    "Entwässerung: Dachflächen und befestigte Flächen (Größe und Belag, z. B. aus dem Lageplan)",
    "Lüftung: Grundrisse mit Raumnutzung und Fenstern (PDF oder DWG)",
    "Lüftung: Neubau oder Sanierung, bei Sanierung: welche Fenster getauscht bzw. wie viel Dachfläche neu abgedichtet",
    "Lüftung: Baujahr und Dämmstandard (Energieausweis, GEG-Nachweis oder kurze Beschreibung)",
    "Lüftung: Adresse oder Postleitzahl des Gebäudes",
  ],
  wuensch: [
    "TGA: Baubeschreibung, Raumbuch oder Nutzerwünsche",
    "BIM: Nummernkreis bzw. OKS-Schlüssel des Bauherrn",
    "BIM: Software und Version (z. B. Revit 2024)",
    "Entwässerung: Bodengutachten oder Versickerungsfähigkeit",
    "Entwässerung: Auskunft zum Kanalanschluss (Lage, Tiefe, Misch- oder Trennsystem)",
    "Entwässerung: Wunschtermin",
    "Entwässerung: Vorgaben der Gemeinde (Entwässerungssatzung, Einleitbeschränkung), falls bekannt",
    "Lüftung: gewünschte Lüftungsart (Fensterlüftung, Abluftanlage, Lüftung mit Wärmerückgewinnung zentral oder dezentral)",
    "Lüftung: Anzahl der Bewohner, innenliegende Bäder oder WCs, Kamin oder Feuerstätte",
  ],
  ausschluss: [
    "Werbung, Newsletter, Spam, Stellengesuche, Rechnungen oder Angebote von Lieferanten",
    "Projekt liegt nicht in Deutschland",
    "Gesucht wird eine Festanstellung oder Arbeitnehmerüberlassung",
    "Gewünscht ist reine Bauausführung oder Montage, keine Planung",
  ],
  rueckfrage: [
    "Rolle als BIM-Manager, BIM-Gesamtkoordinator oder Gesamtverantwortung für das Modell gewünscht",
    "Großprojekt, Ausschreibung oder Rahmenvertrag",
    "Vor-Ort-Termin oder Objektüberwachung (LPH 8) gewünscht",
    "Abgabe in weniger als 5 Werktagen",
  ],
  hinweise: [
    "Entwässerungsgesuch: Festpreis Einfamilienhaus ab 750 €, Mehrfamilienhaus ab 1.000 €, Gewerbe und größere Anlagen nach Angebot. Prüffähig in 5 Werktagen nach vollständigen Unterlagen. Express mit 50 % Zuschlag. Auf Wunsch reiche ich bei der Kommune ein.",
    "TGA-Planung: Honorar nach HOAI oder pauschal je Leistungsphase, immer vorher schriftlich.",
    "BIM-Datenarbeit: pauschal je Paket oder nach Aufwand, vorher schriftlich. Übergabe: bearbeitetes Modell, Bauteilliste (XLSX) und Änderungsprotokoll.",
    "Ich arbeite mit Ihren Vorlagen, Layern, Familien und Benennungen. Formate RVT, IFC, DWG, PDF, XLSX. Software Revit, AutoCAD, Linear.",
    "Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer.",
    "Unterlagen gern als Antwort auf diese Mail oder als Download-Link.",
  ],
  ton: "Ich-Form (ein Planer), Kunde in Sie-Form. Fachmann zu Fachmann: knapp, sachlich, ohne Floskeln, keine Fachbegriffe erklären (höchstens 150 Wörter). Nur Preise und Fristen aus den Fakten nennen, nichts versprechen, nichts erfinden. Nie als BIM-Manager oder Gesamtkoordinator anbieten.",
  signatur: "Viele Grüße\n{sig_name}\n{sig_strasse}, {sig_ort}\nTel. {sig_tel}\nBIM und CAD · bimundcad.de",
  ki_max_tag: 15,
};

// Die Postfächer. Zugangsdaten als Secrets im Worker: POST_BENUTZER/POST_PASSWORT (heizlast-profi.de)
// und BIM_POST_BENUTZER/BIM_POST_PASSWORT (bimundcad.de). Einstellungen je Postfach mit eigenem Präfix.
export const POSTFAECHER = {
  heizlast: { name: "heizlast-profi.de", env: "POST_", einst: "post_", regeln: "anfrage_regeln", id: "m", standard: STANDARD_REGELN },
  bim: { name: "bimundcad.de", env: "BIM_POST_", einst: "bim_post_", regeln: "anfrage_regeln_bim", id: "mb", standard: STANDARD_REGELN_BIM },
};
export const pf = (k) => POSTFAECHER[k] || POSTFAECHER.heizlast;
export const pfSchluessel = (k) => (POSTFAECHER[k] ? k : "heizlast");

const ALTE_SIGNATUREN = [
  "Viele Grüße\nMoritz Eisbach\nheizlast-profi.de · Tel. 01525 2190276",
  "Viele Grüße\nMoritz Eisbach\nBIM und CAD · bimundcad.de · Tel. 01525 2190276",
  "Viele Grüße\n{sig_name}\nheizlast-profi.de",
  "Viele Grüße\n{sig_name}\nheizlast-profi.de · Tel. {sig_tel}",
  "Viele Grüße\n{sig_name}\nBIM und CAD · bimundcad.de · Tel. {sig_tel}",
];
export async function regelnLaden(env, k = "heizlast") {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(pf(k).regeln).first();
  let eigen = {};
  try { eigen = JSON.parse((r && r.wert) || "{}"); } catch (e) { /* kaputt: Standard */ }
  // Früher gespeicherte Standard-Signaturen (fester Name/Telefon) durch die aktuelle mit Platzhaltern ersetzen,
  // damit Änderungen unter „Firma und Absender“ auch in Antworten ankommen. Selbst geschriebene bleiben.
  if (eigen && ALTE_SIGNATUREN.includes(eigen.signatur)) delete eigen.signatur;
  // Neue Leistungsbereiche (z. B. „Lüftung:“) aus dem Standard ergänzen, wenn Mos gespeicherte Liste sie noch nicht kennt
  for (const feld of ["pflicht", "wuensch"]) {
    if (!Array.isArray(eigen[feld])) continue;
    const praefix = (x) => (String(x).match(/^(TGA|BIM|Entwässerung|Lüftung)\s*:/i) || [])[1];
    const da = new Set(eigen[feld].map(praefix).filter(Boolean).map((x) => x.toLowerCase()));
    const neu = (pf(k).standard[feld] || []).filter((x) => praefix(x) && !da.has(praefix(x).toLowerCase()));
    if (neu.length && da.size) eigen[feld] = [...eigen[feld], ...neu];
  }
  return { ...pf(k).standard, ...eigen };
}

// ---------------------------------------------------------------------
//  Postfach abholen
// ---------------------------------------------------------------------
export const tag = () => new Date().toISOString().slice(0, 10);
export const jetzt = () => new Date().toISOString();
export const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });

export async function einst(env, k) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(k).first();
  return r ? r.wert : "";
}
export const setzeEinst = (env, k, v) => env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(v)).run();

export function postfach(env, k = "heizlast") {
  const v = pf(k).env;
  return {
    benutzer: env[v + "BENUTZER"] || "", passwort: env[v + "PASSWORT"] || "",
    imap: env[v + "IMAP_HOST"] || "imap.strato.de", smtp: env[v + "SMTP_HOST"] || "smtp.strato.de",
  };
}
export const postfachEingerichtet = (env, k = "heizlast") => { const p = postfach(env, k); return !!(p.benutzer && p.passwort); };
export const eingerichtetePostfaecher = (env) => Object.keys(POSTFAECHER).filter((k) => postfachEingerichtet(env, k));

const imapDatum = (d) => `${d.getUTCDate()}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}-${d.getUTCFullYear()}`;

// Alle eingerichteten Postfächer nacheinander abholen (Knopf „Postfach jetzt prüfen“)
export async function alleAbholen(env, verbinde, opt = {}) {
  const ks = eingerichtetePostfaecher(env);
  if (!ks.length) return { ok: false, fehler: "Kein Postfach eingerichtet." };
  let neu = 0; const fehler = [];
  for (const k of ks) {
    const r = await postAbholen(env, verbinde, { ...opt, postfach: k });
    if (r.ok) neu += r.neu || 0; else fehler.push(`${pf(k).name}: ${r.fehler}`);
  }
  return { ok: !fehler.length || neu > 0 || fehler.length < ks.length, neu, fehler: fehler.join(" · ") };
}

export async function postAbholen(env, verbinde, { ki = true, postfach: k = "heizlast" } = {}) {
  k = pfSchluessel(k);
  const P = pf(k);
  const p = postfach(env, k);
  if (!p.benutzer || !p.passwort) return { ok: false, fehler: `Postfach nicht eingerichtet (Secrets ${P.env}BENUTZER und ${P.env}PASSWORT fehlen).` };
  const imap = new Imap(verbinde, { host: p.imap, benutzer: p.benutzer, passwort: p.passwort });
  const neu = [], antworten = [];
  const freigabeAn = (await einst(env, "freigabe_an")).trim().toLowerCase();
  try {
    await imap.oeffnen();
    const { uidvalidity } = await imap.ordnerWaehlen("INBOX");
    const [altValid, altUid] = (await einst(env, P.einst + "stand")).split(":");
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
      const id = `${P.id}:${uidvalidity}:${uid}`;
      if (await env.DB.prepare("SELECT 1 FROM anfragen WHERE id=?").bind(id).first()) continue;
      const mail = zerlegeMail(m.roh);
      // Lange Mail (viele Fotos): Textstücke hinter den Fotos einzeln nachladen
      if (m.groesse > MAIL_BYTES && (m.texte || []).length && (m.texte.length > 1 || !mail.text)) {
        const st = [];
        for (const t of m.texte.slice(0, 6)) {
          const roh = await imap.teilHolen(uid, t.teil, 0, 30000).catch(() => null);
          if (roh) st.push(textStueck(roh, t));
        }
        const ganz = st.filter(Boolean).join("\n\n");
        if (ganz.length > mail.text.length) mail.text = ganz;
      }
      // Kontaktformular ohne Antwort-Adresse: Mail und Name stehen im Text. Nie an noreply@formspree.io antworten.
      if (/formspree|no-?reply/i.test(mail.antwort.mail || mail.von.mail)) {
        const f = formularFelder(mail.text);
        const adr = (String(f.mail || "").match(/[^\s<>]+@[^\s<>]+\.[a-z]{2,}/i) || [""])[0].toLowerCase();
        if (adr) mail.antwort = { mail: adr, name: [f.vorname, f.nachname].filter(Boolean).join(" ") };
      }
      if (freigabeAn && mail.von.mail === freigabeAn) { // Mails von Mo selbst: nur Freigabe-Antworten auswerten
        if (/Freigabe \[[A-Z0-9]{6}\]/.test(mail.betreff)) antworten.push(mail);
        continue;
      }
      const anhaenge = [...new Set([...m.anhaenge, ...mail.anhaenge.map((a) => a.name)])];
      const a = await anfrageAnlegen(env, {
        id, postfach: k, quelle: "mail", uid: String(uid), message_id: mail.messageId, eingang: mail.datum || jetzt(),
        von_mail: mail.antwort.mail || mail.von.mail, von_name: mail.antwort.name || mail.von.name,
        betreff: mail.betreff, text: mail.text, anhaenge,
        _vonEchter: mail.von.mail, _liste: mail.listenmail, _auto: mail.automatisch,
      });
      if (a) {
        // Heizlast: gehört die Mail zu einem laufenden Projekt (Antwort im Mailverlauf oder gleicher Absender)?
        if (k === "heizlast" && a.status === "Neu" && (await agentAktiv(env))) {
          const z = await mailZuordnung(env, { ...mail, anhaenge }, a.von_mail);
          const pid = z.pid;
          const bezug = [mail.inReplyTo, ...mail.referenzen].filter(Boolean).join(" ");
          if (pid) a.projekt_id = pid;
          await env.DB.prepare("UPDATE anfragen SET projekt_id=?, bezug=?, verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)) WHERE id=?")
            .bind(pid || "", bezug, JSON.stringify([zeitDE(), pid ? `Projekt erkannt (${z.wie})${z.unsicher ? ". " + z.unsicher + " Bitte prüfen, ob es das richtige ist." : ""}` : z.neu ? "Neue Anfrage eines bekannten Kunden" : "Kein laufendes Projekt gefunden"]), a.id).run();
          await mailIdMerken(env, mail.messageId, pid);
          await anhaengeVormerken(env, { anfrage_id: a.id, projekt_id: pid || "", postfach: k, uidvalidity, uid, teile: m.teile });
          await linksVormerken(env, { anfrage_id: a.id, projekt_id: pid || "", text: mail.text });
        }
        // bimundcad.de: kein Heizlast-Projekt, die Anhänge hängen an der Anfrage selbst
        if (k === "bim" && a.status === "Neu") await anhaengeVormerken(env, { anfrage_id: a.id, projekt_id: "", postfach: k, uidvalidity, uid, teile: m.teile });
        neu.push(a);
        if (a.status === "Aussortiert" && /mailer-daemon|postmaster@/i.test(mail.von.mail)) await ruecklaeufer(env, mail, p.benutzer).catch((e) => console.log("Rückläufer:", e.message));
      }
      // Nach jeder Mail merken, wie weit gelesen ist: Bricht die nächste ab, geht diese nicht verloren
      if (uidvalidity && letzte > 0) await setzeEinst(env, P.einst + "stand", `${uidvalidity}:${letzte}`);
    }
    // Merken, bis wohin gelesen wurde (nie "0", sonst käme beim nächsten Mal das ganze Postfach)
    if (uidvalidity && letzte > 0) await setzeEinst(env, P.einst + "stand", `${uidvalidity}:${letzte}`);
    await setzeEinst(env, P.einst + "letzter_abruf", zeitDE());
    await setzeEinst(env, P.einst + "fehler", "");
  } catch (e) {
    await setzeEinst(env, P.einst + "fehler", `${zeitDE()}: ${e.message || e}`);
    return { ok: false, fehler: String(e.message || e) };
  } finally {
    await imap.schliessen().catch(() => {});
  }
  const agentAn = k === "heizlast" && (await agentAktiv(env));
  // Mails, deren Prüfung beim letzten Lauf abgebrochen ist, blieben früher für immer auf „Neu“ stehen: nachholen
  const haenger = !ki ? [] : (await env.DB.prepare("SELECT id, status FROM anfragen WHERE status='Neu' AND quelle='mail' AND COALESCE(postfach,'heizlast')=? AND angelegt<? AND angelegt>? ORDER BY eingang LIMIT 2")
    .bind(k, new Date(Date.now() - 8 * 6e4).toISOString(), new Date(Date.now() - 14 * 864e5).toISOString()).all()).results;
  if (ki) for (const a of [...neu, ...haenger]) if (a.status === "Neu") {
    if (agentAn) { await agentNachEingang(env, verbinde, a.id).catch((e) => console.log("Agent:", e.message || e)); continue; }
    await anfragePruefen(env, a.id).catch(() => {});
    await freigabeMailSenden(env, verbinde, a.id).catch(() => {});
  }
  const erledigt = [];
  for (const mail of antworten) erledigt.push(await freigabeAntwort(env, verbinde, mail).catch((e) => "Fehler: " + (e.message || e)));
  return { ok: true, postfach: k, neu: neu.length, freigaben: erledigt };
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
  const k = pfSchluessel(a.postfach);
  const grund = a.quelle === "mail" ? vorsortieren(a, postfach(env, k).benutzer) : "";
  if (grund === "Eigene Mail") return null;
  const z = jetzt();
  const datensatz = {
    id: a.id || "a:" + crypto.randomUUID(), quelle: a.quelle || "manuell", uid: a.uid || "", message_id: a.message_id || "",
    eingang: a.eingang || z, von_mail: a.von_mail || "", von_name: a.von_name || "", betreff: a.betreff || "",
    text: String(a.text || "").slice(0, 20000), anhaenge: JSON.stringify(a.anhaenge || []),
    status: grund ? "Aussortiert" : "Neu", pruefung: grund ? JSON.stringify({ art: "sonstiges", grund }) : "", postfach: k,
  };
  await env.DB.prepare(`INSERT OR IGNORE INTO anfragen (id, quelle, uid, message_id, eingang, von_mail, von_name, betreff, text,
      anhaenge, status, pruefung, verlauf, angelegt, geaendert, postfach) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(datensatz.id, datensatz.quelle, datensatz.uid, datensatz.message_id, datensatz.eingang, datensatz.von_mail,
      datensatz.von_name, datensatz.betreff, datensatz.text, datensatz.anhaenge, datensatz.status, datensatz.pruefung,
      JSON.stringify([[zeitDE(), grund ? "Aussortiert: " + grund : "Eingegangen"]]), z, z, k).run();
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
        leistungsart: { type: "string", enum: ["tga", "bim", "entwaesserung", "heizlast", "sonstiges"] },
        projekt: { type: "string" }, umfang: { type: "string" }, termin: { type: "string" }, formate: { type: "string" },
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

// Was die KI je Postfach unter "angaben" und "unterlagen" herauslesen soll
const KI_ANGABEN = {
  heizlast: `4. angaben: aus Text und Anhangnamen herauslesen, was da ist (sonst leer/null). Wohnfläche in m². leistungsart = "heizlast".
5. unterlagen: für JEDE Pflicht- und Wunsch-Unterlage einen Eintrag (name = Text aus der Liste) mit status vorhanden/fehlt/unklar.`,
  bim: `4. angaben: leistungsart = "tga" (TGA-Planung Heizung/Lüftung/Sanitär), "bim" (Attribute, Positionsnummern, OKS, Modellprüfung), "entwaesserung" (Entwässerungsgesuch/-antrag), "lueftung" (Lüftungskonzept nach DIN 1946-6) oder "sonstiges". projekt = Objekt bzw. Bauvorhaben, ort und plz des Projekts, gebaeudetyp, umfang = gewünschte Leistungsphasen, Gewerke oder Bauteilanzahl, termin = Wunschtermin/Frist, formate = Software/Dateiformate. Was fehlt: leer lassen.
5. unterlagen: NUR für die Pflicht- und Wunsch-Unterlagen, deren Präfix zur leistungsart passt (z. B. nur "Entwässerung: …" bei einem Entwässerungsgesuch), je einen Eintrag (name = Text aus der Liste ohne Präfix) mit status vorhanden/fehlt/unklar. Bei leistungsart "sonstiges": keine Einträge.`,
};

export function kiNachrichten(a, regeln, signatur, frueher, k = "heizlast") {
  const system = `Du bist der Assistent eines Ingenieurbüros und prüfst eingehende E-Mails an info@${pf(k).name} vor.
Leistung des Büros: ${regeln.leistung}

PFLICHT-UNTERLAGEN (ohne sie kann nicht gerechnet werden):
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
${KI_ANGABEN[k] || KI_ANGABEN.heizlast} Anhangnamen wie "Grundriss_EG.pdf" zählen als vorhanden. Ein Foto oder PDF mit unklarem Namen = "unklar".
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

export function kuerzen(t) {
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

export async function signaturText(env, regeln) {
  // Platzhalter {sig_name}, {sig_tel} … kommen aus „Firma und Absender“ (Einstellungen); leere Zeilen fallen weg
  const e = await sigWerte(env);
  return String(regeln.signatur || "").replace(/\{(sig_\w+)\}/g, (_, k) => e[k] || "")
    .split("\n").map((z) => z.replace(/\s*·\s*Tel\.\s*$/, "").replace(/\s+$/, "")).filter((z, i, a) => z || (i > 0 && a[i - 1])).join("\n").replace(/\n{2,}$/, "").trim();
}

// Ersatz, wenn die KI nicht erreichbar ist: Entwurf nur aus den Regeln.
// Fester Code erkennt, was schon da ist (Baujahr, PLZ/Adresse, Fläche, Pläne als Anhang, Raumhöhen,
// Angaben zur Dämmung), und fragt nur nach dem Rest.
export function regelEntwurf(a, regeln, signatur, k = "heizlast") {
  const bim = k === "bim";
  const angaben = angabenErgaenzen({}, a.text);
  const unterlagen = unterlagenErkennen(a, bim ? bimPflichtFiltern(regeln.pflicht || [], a) : regeln.pflicht || [], angaben);
  const fehlt = unterlagen.filter((u) => u.status !== "vorhanden");
  const person = a.von_name && !/@/.test(a.von_name) && !/gmbh|\bag\b|\bkg\b|büro|buero|ingenieur|planung|architekt|\bgbr\b|\bug\b/i.test(a.von_name);
  const gruss = `Guten Tag${person ? " " + a.von_name : ""},`;
  const notiert = [angaben.baujahr ? "Baujahr " + angaben.baujahr : "", angaben.flaeche_m2 ? "ca. " + String(angaben.flaeche_m2).replace(".", ",") + " m²" : "",
    angaben.plz ? "PLZ " + angaben.plz : ""].filter(Boolean);
  const zeile = (u) => "- " + u.name + (u.status === "unklar" ? " (falls noch nicht dabei)" : "");
  const dank = `vielen Dank für Ihre Anfrage${notiert.length ? ` und die Angaben (${notiert.join(", ")})` : ""}.`;
  const anhangDa = unterlagen.some((u) => u.status === "vorhanden" && u.quelle === "anhang");
  let text;
  if (!fehlt.length) {
    text = `${gruss}\n\n${dank} ${anhangDa ? "Die Unterlagen sind angekommen und sehen vollständig aus." : "Die Angaben sehen vollständig aus."} Ich prüfe alles und melde mich kurzfristig${bim ? " mit einem Angebot." : " mit einem verbindlichen Angebot."}\n\n${bim ? "" : (regeln.hinweise || []).slice(1, 2).join(" ") + "\n\n"}${signatur}`;
  } else if (bim) {
    text = `${gruss}\n\n${dank} Für ein Angebot mit Preis und Termin brauche ich noch:\n${fehlt.map(zeile).join("\n")}\n\n${signatur}`;
  } else {
    text = `${gruss}\n\n${dank}${anhangDa ? " Ihre Anhänge sind angekommen." : ""} Damit ich die Heizlast berechnen kann, brauche ich noch:\n${fehlt.map(zeile).join("\n")}\n\n${(regeln.hinweise || []).slice(0, 2).join(" ")}\n\n${signatur}`;
  }
  return {
    art: "anfrage", passt: "unklar", grund: "KI nicht verfügbar, bitte selbst prüfen.", zusammenfassung: "",
    angaben, unterlagen: unterlagen.map(({ name, status }) => ({ name, status })), rueckfragen: [],
    antwort_betreff: "Re: " + (a.betreff || "Ihre Anfrage"),
    antwort_text: text.replace(/\n{3,}/g, "\n\n"),
  };
}

// bimundcad.de: nur die Pflichtpunkte der Leistung, um die es in der Mail geht (Präfix „TGA:“, „BIM:“, „Entwässerung:“)
export function bimPflichtFiltern(pflicht, a) {
  const t = `${a.betreff || ""} ${a.text || ""}`.toLowerCase();
  const bereiche = [
    ["entwässerung", /entwässer|entwaesser|kanal|regenwasser|schmutzwasser|1986|versicker/],
    ["lüftung", /lüftungskonzept|lueftungskonzept|1946|lüftungsanlage|lueftungsanlage|\bkwl\b|wohnraumlüftung|feuchteschutz|wärmerückgewinnung|waermerueckgewinnung/],
    ["bim", /\bbim\b|\bifc\b|revit|attribut|\baia\b|merkmal|modellpr|oks|ortskennz/],
    ["tga", /\btga\b|heizung|lüftung|lueftung|sanitär|sanitaer|hoai|\blph\b|leistungsphase/],
  ].filter(([, re]) => re.test(t)).map(([k]) => k);
  // „Lüftungskonzept“ enthält „Lüftung“: dann nicht zusätzlich alle TGA-Punkte abfragen
  if (bereiche.includes("lüftung") && bereiche.includes("tga") && !/\btga\b|heizung|sanitär|sanitaer|hoai|\blph\b|leistungsphase/.test(t)) bereiche.splice(bereiche.indexOf("tga"), 1);
  if (!bereiche.length) return pflicht;
  const l = pflicht.filter((p) => { const m = String(p).match(/^(TGA|BIM|Entwässerung|Lüftung)\s*:/i); return !m || bereiche.includes(m[1].toLowerCase()); });
  return l.length ? l : pflicht;
}

// Pflicht-Unterlagen gegen Mailtext und Anhang-Namen prüfen (ohne KI).
// status: vorhanden | fehlt | unklar (es gibt Anhänge, deren Inhalt der Code nicht kennt)
export function unterlagenErkennen(a, pflicht, angaben = {}) {
  const text = String(a.text || "");
  let anh = [];
  try { anh = Array.isArray(a.anhaenge) ? a.anhaenge : JSON.parse(a.anhaenge || "[]"); } catch (e) { anh = []; }
  anh = anh.map((x) => String((x && x.name) || x)).filter(Boolean);
  const anhPlan = anh.filter((n) => /grundriss|grundriß|geschoss|\b(eg|og|dg|kg|ug)\b|erdgeschoss|obergeschoss|keller|dachgeschoss|zeichnung|bauplan|\bplan|plaene|pläne|\.(dwg|dxf|ifc)$/i.test(n.replace(/[_.-]/g, " ").replace(/ (dwg|dxf|ifc)$/i, ".$1")));
  const anhDok = anh.filter((n) => /\.(pdf|jpe?g|png|heic|webp|dwg|dxf|tiff?)$/i.test(n));
  const erkenne = (name) => {
    const n = name.toLowerCase();
    if (/grundriss|plan|zeichnung/.test(n) && !/lageplan/.test(n)) {
      if (anhPlan.length) return ["vorhanden", "anhang"];
      return anhDok.length ? ["unklar", "anhang"] : ["fehlt", ""];
    }
    if (/schnitt|raumhöhe|raumhoehe/.test(n)) {
      if (anh.some((x) => /schnitt/i.test(x)) || /raumh(ö|oe)he|deckenh(ö|oe)he|lichte h(ö|oe)he|schnitt/i.test(text)) return ["vorhanden", "text"];
      return ["fehlt", ""];
    }
    if (/baujahr/.test(n)) return Number(angaben.baujahr) ? ["vorhanden", "text"] : ["fehlt", ""];
    if (/adresse|postleitzahl|plz|standort|ort des grundstücks|gemeinde/.test(n)) return angaben.plz || /\b\d{5}\b/.test(text) ? ["vorhanden", "text"] : ["fehlt", ""];
    if (/neubau oder sanierung/.test(n)) return /neubau|sanier|fenster(tausch| getauscht| erneuert)|bestand/i.test(text) ? ["vorhanden", "text"] : ["fehlt", ""];
    if (/dachflächen und|befestigte/.test(n)) return /dachfläche|dachflaeche|befestigt|pflaster|\bm²\b|\bqm\b/i.test(text) || anh.some((x) => /lageplan/i.test(x)) ? ["vorhanden", "text"] : ["fehlt", ""];
    if (/wohnfläche|fläche|flaeche/.test(n)) return Number(angaben.flaeche_m2) ? ["vorhanden", "text"] : ["fehlt", ""];
    if (/außenw|aussenw|dämm|daemm|fenster|dach/.test(n)) {
      const treffer = ["wand|wände|mauerwerk|klinker|wdvs", "dach|geschossdecke", "fenster|verglasung", "keller|bodenplatte", "dämm|daemm|saniert|sanierung|u-wert|energieausweis"]
        .filter((w) => new RegExp(w, "i").test(text)).length;
      if (treffer >= 3 || anh.some((x) => /energieausweis|baubeschreibung|wärmeschutz|waermeschutz|geg/i.test(x))) return ["vorhanden", "text"];
      return ["fehlt", ""];
    }
    if (/lageplan/.test(n)) return anh.some((x) => /lageplan/i.test(x)) ? ["vorhanden", "anhang"] : anhDok.length ? ["unklar", "anhang"] : ["fehlt", ""];
    return anhDok.length ? ["unklar", "anhang"] : ["fehlt", ""];
  };
  return pflicht.map((name) => { const [status, quelle] = erkenne(String(name)); return { name, status, quelle }; });
}

// Jahreszahlen zu diesen Wörtern gehören zum Bauteil, nicht zum Haus („Gasheizung von 2015“, „Fenster Baujahr 2010“)
export const GERAET = /heiz(?!last)|kessel|therme|brenner|fenster|verglas|dach(?!geschoss)|fassade|d(?:ä|ae)mm|sanier|renovier|modernisier|anbau|umbau|w(?:ä|ae)rmepumpe|solar|photovoltaik|energieausweis|t(?:ü|ue)r/i;
const HAUS = /haus(?!t)|geb(?:ä|ae)ude|\befh\b|\bdhh\b|\bmfh\b|objekt|immobilie|bungalow|villa/i;

export function baujahrFinden(text) {
  const J = "((?:1[6-9]|20)\\d{2})(?!\\d)";
  const muster = [
    [new RegExp(`\\b(?:baujahr|bauj\\.|bj\\.?)\\D{0,14}?${J}`, "gi"), 3],
    [new RegExp(`\\b(?:gebaut|erbaut|errichtet|fertiggestellt)\\D{0,14}?${J}`, "gi"), 3],
    [new RegExp(`${J}\\s+(?:gebaut|erbaut|errichtet|fertiggestellt)`, "gi"), 3],
    [new RegExp(`\\b(?:haus|gebäude|efh|dhh|mfh|bungalow)\\s*,?\\s*(?:ist\\s+)?(?:aus\\s+dem\\s+jahr(?:e)?|aus|von|etwa|ca\\.?)?\\s*${J}`, "gi"), 2],
    [new RegExp(`\\b(?:von|aus\\s+dem\\s+jahr(?:e)?)\\s+(?:ca\\.?\\s*|etwa\\s*)?${J}`, "gi"), 1],
  ];
  let best = 0, jahr = 0;
  for (const zeile of String(text || "").split("\n")) for (const [re, punkte] of muster) for (const m of zeile.matchAll(re)) {
    // Letztes Haupt-Stichwort vor der Jahreszahl entscheidet: Bauteil oder Haus?
    const davor = zeile.slice(0, m.index).split(/[.;!?]\s/).pop();
    const teil = davor.split(/,\s*/).pop();
    const bauteil = GERAET.test(teil) && !HAUS.test(teil.slice(teil.search(GERAET)).replace(GERAET, ""));
    const nurBauteil = !/^(?:ge|er)baut|^errichtet|^fertig/i.test(m[0]) && !teil.trim() && GERAET.test(davor) && !HAUS.test(davor);
    if (bauteil || nurBauteil) continue;
    if (punkte === 1 && !HAUS.test(davor)) continue; // „von 2015“ ohne Haus davor sagt nichts
    if (punkte > best) { best = punkte; jahr = +m[1]; }
  }
  return jahr;
}

// Wohnfläche: Zahl bei „Wohnfläche“/„beheizt“ geht vor, Grundstück und Dachfläche zählen nie
export function flaecheFinden(text) {
  const zahl = (v) => Number(String(v).replace(/\.(?=\d{3})/g, "").replace(",", ".")) || 0;
  const Z = "(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d{2,5}(?:[,.]\\d+)?)", E = "\\s*(?:m²|m2|qm|quadratmeter)";
  const t = String(text || "");
  // „140 m² Wohnfläche“ geht vor; hinter „Wohnfläche“ darf keine Postleitzahl als Fläche gelesen werden
  const direkt = t.match(new RegExp(`${Z}${E}\\s+(?:beheizte\\s+|reine\\s+)?wohnfl`, "i"))
    || t.match(new RegExp(`(?:wohnfl|wfl|beheizte\\s+fl|nutzfl|wohn-)[^\\d\\n]{0,40}(?!\\d{5}\\s+[A-ZÄÖÜa-zäöü]{3})${Z}(?!\\d)`, "i"));
  if (direkt) return zahl(direkt[1]);
  for (const m of t.matchAll(new RegExp(Z + E, "gi"))) {
    const davor = t.slice(Math.max(0, m.index - 40), m.index).split(/[,.;\n]/).pop(), danach = t.slice(m.index + m[0].length, m.index + m[0].length + 14);
    if (/grundst|dachfl|garten|garage|keller|fenster|zimmer|raum\b/i.test(davor) || /^\s*(?:grundst|garten|dachfl|keller)/i.test(danach)) continue;
    return zahl(m[1]);
  }
  return 0;
}

// Was die KI übersieht, aus dem Text holen (Fläche, Baujahr, PLZ)
export function angabenErgaenzen(g, text) {
  const t = ohneEigeneAnschrift(text);
  const zahl = (v) => Number(String(v ?? "").replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".")) || 0;
  g.flaeche_m2 = zahl(g.flaeche_m2) || flaecheFinden(t) || g.flaeche_m2;
  g.baujahr = zahl(g.baujahr) || baujahrFinden(t) || g.baujahr;
  for (const k of ["flaeche_m2", "baujahr"]) if (!g[k]) delete g[k];
  if (!g.plz) { const m = t.match(/\b(\d{5})\s+[A-ZÄÖÜ][a-zäöüß]/) || t.match(/\b(?:PLZ|Postleitzahl)\s*:?\s*(\d{5})\b/i); if (m) g.plz = m[1]; }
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
  const k = pfSchluessel(a.postfach);
  const frueherRow = a.von_mail ? await env.DB.prepare(
    "SELECT betreff, pruefung FROM anfragen WHERE von_mail=? AND id<>? AND status NOT IN ('Aussortiert') ORDER BY eingang DESC LIMIT 1")
    .bind(a.von_mail, id).first() : null;
  let frueher = "";
  if (frueherRow) { try { frueher = `${frueherRow.betreff}: ${JSON.parse(frueherRow.pruefung || "{}").zusammenfassung || ""}`; } catch (e) { /* egal */ } }
  const { erg, fehler } = await kiAuswerten(env, a, k, { erzwingen, frueher });
  return pruefungSpeichern(env, id, a, erg, fehler);
}

// KI-Prüfung (Llama) einer Anfrage oder eines ganzen Mailverlaufs; ohne KI ein Entwurf aus den Regeln
export async function kiAuswerten(env, a, k, { erzwingen = false, frueher = "" } = {}) {
  const regeln = await regelnLaden(env, k);
  const signatur = await signaturText(env, regeln);
  let erg, fehler = "";
  // Tageslimit gilt für beide Postfächer zusammen (ein Zähler, Wert aus den heizlast-Regeln)
  const max = Number((k === "heizlast" ? regeln : await regelnLaden(env, "heizlast")).ki_max_tag) || 15;
  if (!env.AI) fehler = "Workers AI ist nicht verbunden.";
  else if (!erzwingen && !(await kiZaehler(env, max))) fehler = `Tageslimit von ${max} KI-Prüfungen erreicht. Mit „Neu prüfen“ geht es trotzdem.`;
  else {
    if (erzwingen) await kiZaehler(env, 1e9);
    const messages = kiNachrichten(a, regeln, signatur, frueher, k);
    try {
      erg = kiAntwortLesen(await env.AI.run(KI_MODELL, { messages, response_format: { type: "json_schema", json_schema: KI_SCHEMA }, max_tokens: 1500, temperature: 0.2 }));
    } catch (e) {
      try { erg = kiAntwortLesen(await env.AI.run(KI_MODELL, { messages, max_tokens: 1500, temperature: 0.2 })); }
      catch (e2) { fehler = "KI-Fehler: " + (e2.message || e2); }
    }
  }
  if (!erg) erg = regelEntwurf(a, regeln, signatur, k);
  if (fehler && !frueher && istWerbung(a.betreff, a.text)) Object.assign(erg, { art: "werbung", passt: "nein", grund: "Werbung (ohne KI erkannt)", antwort_text: "" });
  erg.angaben = angabenErgaenzen(erg.angaben || {}, a.text);
  if (erg.antwort_text) erg.antwort_text = textFormen(erg.antwort_text);
  erg.fehlt = (erg.unterlagen || []).filter((u) => u.status === "fehlt").map((u) => u.name);
  erg.modell = fehler ? "" : KI_MODELL;
  erg.zeit = jetzt();
  return { erg, fehler };
}

export async function pruefungSpeichern(env, id, a, erg, fehler) {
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
// Letzte Sperre vor jedem Versand an Kunden
function textPruefen(an, text) {
  if (/\[hier antworten\]/.test(text)) throw new Error("Im Text steht noch „[hier antworten]“. Bitte die Frage des Kunden beantworten oder die Zeile löschen.");
  if (/@formspree\.io$|^no-?reply@/i.test(an)) throw new Error("Das ist die Adresse des Formulars, nicht die des Kunden. Bitte die richtige Adresse eintragen.");
}

export async function anfrageSenden(env, verbinde, id, body) {
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(id).first();
  if (!a) throw new Error("Anfrage nicht gefunden");
  if (a.status === "Gesendet" && !body.nochmal) throw new Error("Diese Antwort wurde schon gesendet.");
  const an = String(body.an || a.von_mail || "").trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(an)) throw new Error("Empfängeradresse ungültig.");
  const betreff = String(body.betreff ?? a.entwurf_betreff ?? "").trim() || "Ihre Anfrage";
  const text = String(body.text ?? a.entwurf_text ?? "");
  if (!text.trim()) throw new Error("Der Antworttext ist leer.");
  textPruefen(an, text);
  const k = pfSchluessel(a.postfach);
  const p = postfach(env, k);
  if (!p.benutzer || !p.passwort) throw new Error(`Postfach ${pf(k).name} nicht eingerichtet.`);
  const vonName = (await einst(env, pf(k).einst + "absender_name")) || (await sigWerte(env)).sig_name;
  const referenzen = [String(a.bezug || "").split(" ").slice(-8).join(" "), a.message_id].filter(Boolean).join(" ");
  const { id: neueId, nachricht } = baueMail({ vonName, von: p.benutzer, an, betreff, text, antwortAuf: a.message_id || "", referenzen });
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

  await mailIdMerken(env, neueId, a.projekt_id || "");
  await env.DB.prepare(`UPDATE anfragen SET antwort_id=?, fehler='', status='Gesendet', gesendet_am=?, entwurf_betreff=?, entwurf_text=?,
      verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
    .bind(neueId, jetzt(), betreff, text, JSON.stringify([zeitDE(), `Gesendet an ${an}${kopie ? " (Kopie in " + kopie + ")" : ""}`]), jetzt(), id).run();
  return { ok: true, message_id: neueId, kopie };
}

// Mail über das Postfach einer Website senden (mit Anhängen) und Kopie in "Gesendet" ablegen.
// Für Angebote und Rechnungen (src/vorgaenge.js). Nur auf Knopfdruck in der App.
export async function postfachSenden(env, verbinde, k, { an, betreff, text, anhaenge = [], antwortAuf = "" }) {
  k = pfSchluessel(k);
  const p = postfach(env, k);
  if (!p.benutzer || !p.passwort) throw new Error(`Postfach ${pf(k).name} nicht eingerichtet.`);
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(an || ""))) throw new Error("Empfängeradresse ungültig.");
  textPruefen(an, text);
  const vonName = (await einst(env, pf(k).einst + "absender_name")) || "";
  const { id, nachricht } = baueMail({ vonName, von: p.benutzer, an, betreff, text, anhaenge, antwortAuf });
  await smtpSenden(verbinde, { host: p.smtp, benutzer: p.benutzer, passwort: p.passwort }, { von: p.benutzer, an, nachricht });
  let kopie = "";
  try {
    const imap = new Imap(verbinde, { host: p.imap, benutzer: p.benutzer, passwort: p.passwort });
    await imap.oeffnen();
    const ordner = await imap.gesendetOrdner();
    if (ordner && (await imap.ablegen(ordner, nachricht))) kopie = ordner;
    await imap.schliessen();
  } catch (e) { /* egal */ }
  return { message_id: id, kopie, von: p.benutzer };
}

// ---------------------------------------------------------------------
//  Freigabe per Mail: Mo bekommt den Entwurf, antwortet mit SENDEN (ggf. mit
//  geändertem Text) oder NEIN. Erkannt wird die Antwort am Code im Betreff
//  und an Mos Absenderadresse (Einstellung "freigabe_an").
// ---------------------------------------------------------------------
const TRENNER_ANFANG = "===== ANTWORT AN";
const TRENNER_ENDE = "===== ENDE =====";
const neuerCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

export async function mailAnMo(env, verbinde, betreff, text, k = "heizlast") {
  const p = postfach(env, k);
  const an = (await einst(env, "freigabe_an")).trim();
  if (!an) throw new Error("Keine Adresse für Freigaben eingetragen.");
  const { nachricht } = baueMail({ vonName: "Anfragen-Assistent", von: p.benutzer, an, betreff, text });
  await smtpSenden(verbinde, { host: p.smtp, benutzer: p.benutzer, passwort: p.passwort }, { von: p.benutzer, an, nachricht });
}

export async function freigabeMailSenden(env, verbinde, id) {
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(id).first();
  const k = pfSchluessel(a && a.postfach);
  if (!postfachEingerichtet(env, k) || !(await einst(env, "freigabe_an")).trim()) return { ok: false, grund: "nicht eingerichtet" };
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
  await mailAnMo(env, verbinde, `Freigabe [${code}]: ${a.von_name || a.von_mail} – ${a.betreff}`.slice(0, 180), text, k);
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
  const k = pfSchluessel(a.postfach);
  if (!befehl) {
    await mailAnMo(env, verbinde, `Nicht verstanden: ${titel}`, `Ich habe in der ersten Zeile weder SENDEN noch NEIN gefunden. Es wurde nichts gesendet.\nBitte antworte nochmal auf die Freigabe-Mail [${code}].`, k);
    return "nicht verstanden";
  }
  if (a.status === "Gesendet") {
    await mailAnMo(env, verbinde, `Schon gesendet: ${titel}`, `Diese Antwort ging bereits am ${a.gesendet_am} raus. Es wurde nichts doppelt gesendet.`, k);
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
  await mailAnMo(env, verbinde, `✓ Gesendet: ${titel}`, `Die Antwort an ${a.von_mail} ist raus${r.kopie ? " (Kopie in „" + r.kopie + "“)" : ""}.\n\nBetreff: ${betreff || a.entwurf_betreff}\n\n${neuerText || a.entwurf_text}`, k);
  return "gesendet";
}

// ---------------------------------------------------------------------
//  API-Routen (nur nach Login, Aufruf aus index.js)
// ---------------------------------------------------------------------
const FELDER = ["status", "entwurf_betreff", "entwurf_text", "notiz", "von_mail", "von_name"];

export async function anfragenApi(env, verbinde, pfad, m, body) {
  if (pfad === "/anfragen" && m === "GET") {
    const l = (await env.DB.prepare("SELECT * FROM anfragen ORDER BY eingang DESC LIMIT 500").all()).results.map((r) => ({
      ...r, anhaenge: JSON.parse(r.anhaenge || "[]"), verlauf: JSON.parse(r.verlauf || "[]"),
      pruefung: r.pruefung ? JSON.parse(r.pruefung) : null,
    }));
    const postfaecher = {};
    for (const [k, P] of Object.entries(POSTFAECHER)) {
      postfaecher[k] = { name: P.name, env: P.env, eingerichtet: postfachEingerichtet(env, k), adresse: postfach(env, k).benutzer,
        letzter_abruf: await einst(env, P.einst + "letzter_abruf"), fehler: await einst(env, P.einst + "fehler"),
        absender_name: await einst(env, P.einst + "absender_name"), regeln: await regelnLaden(env, k), standard: P.standard };
    }
    const h = postfaecher.heizlast;
    return {
      anfragen: l, regeln: h.regeln, standard: STANDARD_REGELN, postfaecher,
      // "postfach" = Gesamtstatus (eingerichtet, sobald eines verbunden ist); Felder wie bisher für heizlast-profi.de
      postfach: { eingerichtet: eingerichtetePostfaecher(env).length > 0, adresse: h.adresse, ki: !!env.AI,
        letzter_abruf: h.letzter_abruf, fehler: h.fehler, absender_name: h.absender_name, freigabe_an: await einst(env, "freigabe_an") },
    };
  }
  if (pfad === "/anfragen/abholen" && m === "POST") {
    return body && POSTFAECHER[body.postfach] ? await postAbholen(env, verbinde, { postfach: body.postfach }) : await alleAbholen(env, verbinde);
  }
  if (pfad === "/anfragen" && m === "POST") { // Anfrage von Hand einfügen (z. B. aus WhatsApp oder Telefonnotiz)
    const a = await anfrageAnlegen(env, { quelle: "manuell", postfach: body.postfach, von_mail: body.von_mail, von_name: body.von_name,
      betreff: body.betreff || "Anfrage", text: body.text, anhaenge: body.anhaenge || [] });
    await anfragePruefen(env, a.id, { erzwingen: true });
    const f = await freigabeMailSenden(env, verbinde, a.id).catch((e) => ({ ok: false, grund: e.message }));
    return { ok: true, id: a.id, freigabe: f };
  }
  if (pfad === "/anfragen/regeln" && m === "PUT") {
    const P = pf(body.postfach);
    const r = {};
    for (const k of Object.keys(P.standard)) if (body.regeln && k in body.regeln) r[k] = body.regeln[k];
    await setzeEinst(env, P.regeln, JSON.stringify(r));
    if (body.absender_name !== undefined) await setzeEinst(env, P.einst + "absender_name", body.absender_name);
    if (body.freigabe_an !== undefined) await setzeEinst(env, "freigabe_an", String(body.freigabe_an).trim());
    return { ok: true };
  }
  let r;
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/pruefen$/)) && m === "POST") return await anfragePruefen(env, decodeURIComponent(r[1]), { erzwingen: true });
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/freigabe$/)) && m === "POST") return await freigabeMailSenden(env, verbinde, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/senden$/)) && m === "POST") return await anfrageSenden(env, verbinde, decodeURIComponent(r[1]), body || {});
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/dateien$/))) {
    // POST lädt ein Stück aus dem Postfach. Der Browser ruft so lange auf, bis alles da ist
    const id = decodeURIComponent(r[1]);
    const l = m === "POST" ? await anhaengeLaden(env, verbinde, 1, { anfrage: id }) : {};
    if (m === "GET" || m === "POST") return { dateien: await anfrageDateien(env, id), fehler: l.fehler || "", stuecke: l.stuecke || 0 };
  }
  if ((r = pfad.match(/^\/anfrage\/([^/]+)$/))) {
    const id = decodeURIComponent(r[1]);
    if (m === "DELETE") { await anfrageDateienLoeschen(env, id); await env.DB.prepare("DELETE FROM anfragen WHERE id=?").bind(id).run(); return { ok: true }; }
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
