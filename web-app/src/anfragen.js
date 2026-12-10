// =====================================================================
//  Anfragen aus dem Postfach (z. B. info@heizlast-profi.de) vorprüfen
//  1. Alle 10 Minuten neue Mails per IMAP holen (nur lesen, nichts markieren)
//  2. Werbung/Newsletter aussortieren
//  3. Llama (Cloudflare Workers AI) prüft: passt die Anfrage? fehlen Unterlagen?
//     und schreibt einen Antwortentwurf. Dazu eine grobe Heizlast-Schätzung.
//  4. Mo prüft den Entwurf in der App. Gesendet wird NUR auf Knopfdruck (SMTP).
//  Die Regeln stehen in der App (Anfragen → Regeln) und lassen sich dort ändern.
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
     notiz TEXT DEFAULT '', fehler TEXT DEFAULT '', verlauf TEXT DEFAULT '[]', angelegt TEXT, geaendert TEXT)`;

// ---------------------------------------------------------------------
//  Standard-Regeln. Mo ändert sie in der App; gespeichert als Einstellung "anfrage_regeln".
// ---------------------------------------------------------------------
export const STANDARD_REGELN = {
  leistung: "Heizlastberechnung raumweise nach DIN EN 12831-1 (heizlast-profi.de), für Wärmepumpen und Heizungen im Bestand und im Neubau, auch größere Projekte.",
  pflicht: [
    "Grundrisse aller beheizten Geschosse (mit Maßen oder Maßstab)",
    "Schnitt oder Angabe der Geschosshöhen",
    "Baujahr des Gebäudes",
    "Adresse oder Postleitzahl des Gebäudes",
  ],
  wuensch: [
    "Ansichten oder Fotos aller Fassaden (für Fenstergrößen)",
    "Angaben zu Dämmung und Sanierungen (Dach, Außenwände, Fenster, Kellerdecke, jeweils mit Jahr)",
    "Energieausweis, falls vorhanden",
    "Geplante Heizflächen (Fußbodenheizung oder Heizkörper)",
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
  ton: "Ich-Form (ein Planer), Kunde in Sie-Form, freundlich, sachlich, kurz (höchstens 150 Wörter). Nur Preise und Fristen aus den Hinweisen nennen, nichts versprechen, nichts erfinden. Die grobe Schätzung der Heizlast NICHT an den Kunden schreiben.",
  signatur: "Viele Grüße\n{sig_name}\nheizlast-profi.de",
  // Grobe Schätzwerte für die spezifische Heizlast in W/m² Wohnfläche (unsaniert)
  schaetzung: [
    "bis 1918: 130-180",
    "1919-1948: 120-160",
    "1949-1977: 110-150",
    "1978-1994: 80-110",
    "1995-2001: 60-80",
    "2002-2015: 40-60",
    "ab 2016: 25-45",
  ],
  daemmfaktor: ["unsaniert: 1", "teilsaniert: 0.8", "saniert: 0.6", "neubau: 1", "unbekannt: 1"],
  ki_max_tag: 15,
};

export async function regelnLaden(env) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='anfrage_regeln'").first();
  let eigen = {};
  try { eigen = JSON.parse((r && r.wert) || "{}"); } catch (e) { /* kaputt: Standard */ }
  return { ...STANDARD_REGELN, ...eigen };
}

// ---------------------------------------------------------------------
//  Grobe Heizlast-Schätzung (nur für Mo, nicht für den Kunden)
// ---------------------------------------------------------------------
export function schaetze(angaben, regeln) {
  const bj = Number(angaben && angaben.baujahr), fl = Number(angaben && angaben.flaeche_m2);
  if (!fl || fl < 20 || fl > 100000) return { text: "Keine Schätzung: Wohnfläche fehlt." };
  const zeilen = (regeln.schaetzung || []).map((z) => {
    const m = String(z).match(/^\s*(bis|ab)?\s*(\d{4})?\s*(?:-\s*(\d{4}))?\s*:\s*(\d+)\s*-\s*(\d+)/i);
    if (!m) return null;
    let von = 0, bis = 9999;
    if (m[1] && m[1].toLowerCase() === "bis") bis = +m[2];
    else if (m[1] && m[1].toLowerCase() === "ab") von = +m[2];
    else { von = +m[2]; bis = +(m[3] || m[2]); }
    return { von, bis, a: +m[4], b: +m[5] };
  }).filter(Boolean);
  const daemm = String((angaben && angaben.daemmung) || "unbekannt").toLowerCase();
  let zeile;
  if (daemm === "neubau") zeile = zeilen[zeilen.length - 1];
  else if (bj) zeile = zeilen.find((z) => bj >= z.von && bj <= z.bis);
  if (!zeile) return { text: "Keine Schätzung: Baujahr fehlt." };
  const fz = (regeln.daemmfaktor || []).map((z) => String(z).split(":")).find(([k]) => k.trim().toLowerCase() === daemm);
  const faktor = fz ? parseFloat(String(fz[1]).replace(",", ".")) || 1 : 1;
  const a = Math.round(zeile.a * faktor), b = Math.round(zeile.b * faktor);
  const kw = (w) => (Math.round(w * fl / 100) / 10).toLocaleString("de-DE");
  return {
    w_m2: [a, b], kw: [kw(a), kw(b)],
    text: `ca. ${kw(a)}–${kw(b)} kW (${a}–${b} W/m² × ${fl} m², Baujahr ${bj || "?"}, ${daemm})`,
  };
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

function postfach(env) {
  return {
    benutzer: env.POST_BENUTZER || "", passwort: env.POST_PASSWORT || "",
    imap: env.POST_IMAP_HOST || "imap.strato.de", smtp: env.POST_SMTP_HOST || "smtp.strato.de",
  };
}
export const postfachEingerichtet = (env) => !!(env.POST_BENUTZER && env.POST_PASSWORT);

const imapDatum = (d) => `${d.getUTCDate()}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}-${d.getUTCFullYear()}`;

export async function postAbholen(env, verbinde, { ki = true } = {}) {
  const p = postfach(env);
  if (!p.benutzer || !p.passwort) return { ok: false, fehler: "Postfach nicht eingerichtet (Secrets POST_BENUTZER und POST_PASSWORT fehlen)." };
  const imap = new Imap(verbinde, { host: p.imap, benutzer: p.benutzer, passwort: p.passwort });
  const neu = [];
  try {
    await imap.oeffnen();
    const { uidvalidity } = await imap.ordnerWaehlen("INBOX");
    const [altValid, altUid] = (await einst(env, "post_stand")).split(":");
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
      const id = `m:${uidvalidity}:${uid}`;
      if (await env.DB.prepare("SELECT 1 FROM anfragen WHERE id=?").bind(id).first()) continue;
      const mail = zerlegeMail(m.roh);
      const anhaenge = [...new Set([...m.anhaenge, ...mail.anhaenge.map((a) => a.name)])];
      const a = await anfrageAnlegen(env, {
        id, quelle: "mail", uid: String(uid), message_id: mail.messageId, eingang: mail.datum || jetzt(),
        von_mail: mail.antwort.mail || mail.von.mail, von_name: mail.antwort.name || mail.von.name,
        betreff: mail.betreff, text: mail.text, anhaenge,
        _vonEchter: mail.von.mail, _liste: mail.listenmail, _auto: mail.automatisch,
      });
      if (a) neu.push(a);
    }
    // Merken, bis wohin gelesen wurde (nie "0", sonst käme beim nächsten Mal das ganze Postfach)
    if (uidvalidity && letzte > 0) await setzeEinst(env, "post_stand", `${uidvalidity}:${letzte}`);
    await setzeEinst(env, "post_letzter_abruf", zeitDE());
    await setzeEinst(env, "post_fehler", "");
  } catch (e) {
    await setzeEinst(env, "post_fehler", `${zeitDE()}: ${e.message || e}`);
    return { ok: false, fehler: String(e.message || e) };
  } finally {
    await imap.schliessen().catch(() => {});
  }
  if (ki) for (const a of neu) if (a.status === "Neu") await anfragePruefen(env, a.id).catch(() => {});
  return { ok: true, neu: neu.length };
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
  const grund = a.quelle === "mail" ? vorsortieren(a, postfach(env).benutzer) : "";
  if (grund === "Eigene Mail") return null;
  const z = jetzt();
  const datensatz = {
    id: a.id || "a:" + crypto.randomUUID(), quelle: a.quelle || "manuell", uid: a.uid || "", message_id: a.message_id || "",
    eingang: a.eingang || z, von_mail: a.von_mail || "", von_name: a.von_name || "", betreff: a.betreff || "",
    text: String(a.text || "").slice(0, 20000), anhaenge: JSON.stringify(a.anhaenge || []),
    status: grund ? "Aussortiert" : "Neu", pruefung: grund ? JSON.stringify({ art: "sonstiges", grund }) : "",
  };
  await env.DB.prepare(`INSERT OR IGNORE INTO anfragen (id, quelle, uid, message_id, eingang, von_mail, von_name, betreff, text,
      anhaenge, status, pruefung, verlauf, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(datensatz.id, datensatz.quelle, datensatz.uid, datensatz.message_id, datensatz.eingang, datensatz.von_mail,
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
    antwort_text: `Guten Tag${a.von_name ? " " + a.von_name : ""},\n\nvielen Dank für Ihre Anfrage. Damit ich die Heizlast berechnen kann, brauche ich folgende Unterlagen, soweit noch nicht geschickt:\n${(regeln.pflicht || []).map((p) => "- " + p).join("\n")}\n\n${(regeln.hinweise || []).slice(0, 2).join(" ")}\n\n${signatur}`,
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
  const regeln = await regelnLaden(env);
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
  erg.schaetzung = schaetze(erg.angaben, regeln);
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
  const p = postfach(env);
  if (!p.benutzer || !p.passwort) throw new Error("Postfach nicht eingerichtet.");
  const vonName = (await einst(env, "post_absender_name")) || "";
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
//  API-Routen (nur nach Login, Aufruf aus index.js)
// ---------------------------------------------------------------------
const FELDER = ["status", "entwurf_betreff", "entwurf_text", "notiz", "von_mail", "von_name"];

export async function anfragenApi(env, verbinde, pfad, m, body) {
  if (pfad === "/anfragen" && m === "GET") {
    const l = (await env.DB.prepare("SELECT * FROM anfragen ORDER BY eingang DESC LIMIT 500").all()).results.map((r) => ({
      ...r, anhaenge: JSON.parse(r.anhaenge || "[]"), verlauf: JSON.parse(r.verlauf || "[]"),
      pruefung: r.pruefung ? JSON.parse(r.pruefung) : null,
    }));
    return {
      anfragen: l, regeln: await regelnLaden(env), standard: STANDARD_REGELN,
      postfach: { eingerichtet: postfachEingerichtet(env), adresse: env.POST_BENUTZER || "", ki: !!env.AI,
        letzter_abruf: await einst(env, "post_letzter_abruf"), fehler: await einst(env, "post_fehler"),
        absender_name: await einst(env, "post_absender_name") },
    };
  }
  if (pfad === "/anfragen/abholen" && m === "POST") return await postAbholen(env, verbinde);
  if (pfad === "/anfragen" && m === "POST") { // Anfrage von Hand einfügen (z. B. aus WhatsApp oder Telefonnotiz)
    const a = await anfrageAnlegen(env, { quelle: "manuell", von_mail: body.von_mail, von_name: body.von_name,
      betreff: body.betreff || "Anfrage", text: body.text, anhaenge: body.anhaenge || [] });
    await anfragePruefen(env, a.id, { erzwingen: true });
    return { ok: true, id: a.id };
  }
  if (pfad === "/anfragen/regeln" && m === "PUT") {
    const r = {};
    for (const k of Object.keys(STANDARD_REGELN)) if (body.regeln && k in body.regeln) r[k] = body.regeln[k];
    await setzeEinst(env, "anfrage_regeln", JSON.stringify(r));
    if (body.absender_name !== undefined) await setzeEinst(env, "post_absender_name", body.absender_name);
    return { ok: true };
  }
  let r;
  if ((r = pfad.match(/^\/anfrage\/([^/]+)\/pruefen$/)) && m === "POST") return await anfragePruefen(env, decodeURIComponent(r[1]), { erzwingen: true });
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
