// =====================================================================
//  Projekt-Agent für Heizlast-Anfragen (info@heizlast-profi.de)
//
//  Ablauf je Kunde:
//  1. Neue Anfrage → Llama prüft (wie bisher) → bei passender Anfrage legt der Agent
//     ein Heizlast-Projekt an und merkt sich die Mail-Anhänge (Grundrisse, Fotos).
//  2. Die Anhänge werden in kleinen Stücken aus dem Postfach geladen (nur lesen) und im
//     Projekt gespeichert (D1, wie hochgeladene Pläne).
//  3. Fehlt etwas, liegt eine Rückfrage als Entwurf in „Anfragen“. Gesendet wird nur auf
//     Mos Knopfdruck, außer er schaltet „Rückfragen automatisch senden“ ein.
//  4. Antworten des Kunden (gleicher Mailverlauf oder gleiche Adresse) landen im Projekt,
//     der Agent prüft den ganzen Verlauf neu.
//  5. Ist alles da, liest die KI die Pläne aus (Claude oder kostenloses Modell, Tageslimit) und das
//     Programm rechnet. Das Ergebnis prüft Mo, erst dann geht es an den Kunden.
// =====================================================================
import { nachLieferung, rechnungFuerErgebnis, rechnungAlsGesendet } from "./autopilot.js";
import {
  einst, setzeEinst, jetzt, zeitDE, tag, postfach, regelnLaden, kiAuswerten, pruefungSpeichern,
  anfrageSenden, freigabeMailSenden, mailAnMo, signaturText, anfragePruefen, postfachEingerichtet, eingerichtetePostfaecher,
} from "./anfragen.js";
import { linkInRueckfrage, linkFuer } from "./kundenlink.js";
import { Imap, smtpSenden, baueMail, binAus } from "./post.js";
import { KATALOG_STANDARD } from "./heizlast/erfassen.js";
import { heizlastUebernehmen, heizlastRechnen, excelDatei, berichtDatei, austauschDatei, kiEinst, planAuslesen } from "./heizlast/api.js";
import { ordnerVormerken, vorschauZuPdfs } from "./drive.js";
import { standFuer, folgeEntwurf, besondererEntwurf, entwurfAuffrischen, antwortLesbar, kundenFragen, listeErsetzen, idsAusZeile } from "./grundinfos.js";
import { mailZuordnung } from "./zuordnung.js";
import { anliegenErkennen } from "./anliegen.js";
import { heizlastZurueckholen } from "./verknuepfung.js";
import { kundenAngaben, dateiLinks, fremdeLinks, eigenerText } from "./kundendaten.js";

export const AGENT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS agent_anhaenge (id TEXT PRIMARY KEY, projekt_id TEXT DEFAULT '', anfrage_id TEXT DEFAULT '',
     postfach TEXT DEFAULT 'heizlast', uidvalidity TEXT DEFAULT '', uid INTEGER, teil TEXT, name TEXT, typ TEXT,
     kodierung TEXT, groesse INTEGER DEFAULT 0, pos INTEGER DEFAULT 0, nr INTEGER DEFAULT 0, datei_id TEXT DEFAULT '',
     status TEXT DEFAULT 'offen', fehler TEXT DEFAULT '', angelegt TEXT)`,
  `CREATE TABLE IF NOT EXISTS agent_mailids (message_id TEXT PRIMARY KEY, projekt_id TEXT DEFAULT '', angelegt TEXT)`,
];
export const AGENT_SPALTEN = [
  "ALTER TABLE anfragen ADD COLUMN projekt_id TEXT DEFAULT ''",
  "ALTER TABLE anfragen ADD COLUMN antwort_id TEXT DEFAULT ''",
  "ALTER TABLE anfragen ADD COLUMN bezug TEXT DEFAULT ''",
  "ALTER TABLE heizlast_projekte ADD COLUMN kunde_mail TEXT DEFAULT ''",
];

// Standard: Agent an, Projekte automatisch, Rückfragen NUR als Entwurf, Ergebnis immer erst zu Mo
export const AGENT_STANDARD = {
  aktiv: true,
  projekt_anlegen: true,
  auto_senden: { rueckfrage: false },
  ki_auslesen: true,          // die KI liest die Pläne automatisch aus, sobald alles da ist
  claude_max_tag: 5,          // höchstens so viele automatische Auslesungen pro Tag
  mo_benachrichtigen: true,   // Mail an Mo, wenn ein Ergebnis zur Prüfung bereitliegt (nur wenn Freigabe-Adresse eingetragen)
};

export const PHASEN = {
  unterlagen_fehlen: "Unterlagen fehlen",
  dateien_laden: "Anhänge werden geladen",
  bereit: "Bereit zum Auslesen",
  ergebnis_pruefen: "Ergebnis prüfen",
  abgeschlossen: "Ergebnis gesendet",
};

const PLAN_TYPEN = /^(application\/pdf|image\/(png|jpeg|jpg|webp|gif))$/;
const PLAN_SQL = "typ IN ('application/pdf','image/png','image/jpeg','image/webp','image/gif')";
// Diese Anhänge braucht niemand (Signaturen, Kalendereinträge, Visitenkarten, Outlook-Hülle)
const UNNOETIG = /(pkcs7|signature|calendar|vcard|ms-tnef|x-vcard)/i;
const UNNOETIG_NAME = /\.(p7s|ics|vcf|dat)$/i;
const MAX_ANHANG = 15 * 1024 * 1024;   // dekodiert
const MIN_BILD = 25 * 1024;            // kleinere Bilder sind meist Logos oder Signaturen
const STUECK = 300_000;                // Base64-Zeichen je Abruf (klein, damit die Rechenzeit im Gratis-Tarif reicht)
const STUECKE_PRO_LAUF = 2;

const neueId = (v = "x") => v + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const json = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } };

export async function agentEinst(env) {
  const e = json(await einst(env, "agent"), {});
  return { ...AGENT_STANDARD, ...e, auto_senden: { ...AGENT_STANDARD.auto_senden, ...(e.auto_senden || {}) } };
}
export async function agentAktiv(env) {
  try { return (await agentEinst(env)).aktiv; } catch (e) { return false; }
}

// Projekt laden/speichern (nur die Felder, die der Agent braucht)
async function projekt(env, id) {
  const p = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(id).first();
  if (!p) return null;
  p.daten = json(p.daten, {});
  p.daten.agent = p.daten.agent || { phase: "unterlagen_fehlen", fehlt: [], log: [] };
  return p;
}
async function projektSchreiben(env, p, felder = {}) {
  await env.DB.prepare("UPDATE heizlast_projekte SET daten=?, status=COALESCE(?, status), geaendert=? WHERE id=?")
    .bind(JSON.stringify(p.daten), felder.status || null, jetzt(), p.id).run();
}
function log(p, text) {
  const l = (p.daten.agent.log = p.daten.agent.log || []);
  l.push([zeitDE(), text]);
  if (l.length > 60) l.splice(0, l.length - 60);
}

// ---------------------------------------------------------------------
//  Mails dem Projekt zuordnen
// ---------------------------------------------------------------------
export async function mailIdMerken(env, messageId, projektId) {
  if (!messageId) return;
  await env.DB.prepare("INSERT INTO agent_mailids VALUES (?,?,?) ON CONFLICT(message_id) DO UPDATE SET projekt_id=excluded.projekt_id WHERE excluded.projekt_id<>''")
    .bind(messageId, projektId || "", jetzt()).run(); // eine bekannte Zuordnung nie durch „unbekannt“ ersetzen
}

export const mailZuordnen = async (env, mail, vonMail) => (await mailZuordnung(env, mail, vonMail)).pid; // src/zuordnung.js

// Anhänge merken, geladen werden sie später in Stücken
export async function anhaengeVormerken(env, { anfrage_id, projekt_id, postfach: k, uidvalidity, uid, teile }) {
  for (const t of teile || []) {
    let typ = t.typ === "image/jpg" ? "image/jpeg" : t.typ;
    // Manche Mailprogramme schicken Pläne als application/octet-stream: Typ aus der Dateiendung
    if (!PLAN_TYPEN.test(typ)) {
      const end = (String(t.name).toLowerCase().match(/\.(pdf|jpe?g|png|webp)$/) || [])[1];
      if (end) typ = end === "pdf" ? "application/pdf" : end === "png" ? "image/png" : end === "webp" ? "image/webp" : "image/jpeg";
    }
    let status = "offen", fehler = "";
    const dekodiert = t.kodierung === "base64" ? Math.floor(t.groesse * 0.74) : t.groesse;
    // Andere Dateien (Word, Excel, HEIC-Fotos, DWG …) werden auch geladen, aber nur für die Ablage
    // im Google-Drive-Ordner des Projekts, nicht zum Auslesen.
    if (UNNOETIG.test(typ) || UNNOETIG_NAME.test(String(t.name))) { status = "übersprungen"; fehler = "Signatur/Kalender/Visitenkarte"; }
    else if (t.kodierung !== "base64") { status = "übersprungen"; fehler = "Kodierung " + t.kodierung; }
    else if (dekodiert > MAX_ANHANG) { status = "übersprungen"; fehler = "größer als 15 MB"; }
    else if (typ.startsWith("image/") && dekodiert < MIN_BILD) { status = "übersprungen"; fehler = "kleines Bild (Logo/Signatur)"; }
    await env.DB.prepare(`INSERT OR IGNORE INTO agent_anhaenge (id, projekt_id, anfrage_id, postfach, uidvalidity, uid, teil, name, typ,
        kodierung, groesse, status, fehler, angelegt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(`${anfrage_id}:${t.teil}`, projekt_id || "", anfrage_id, k, String(uidvalidity), Number(uid), t.teil,
        String(t.name).slice(0, 200), typ, t.kodierung, t.groesse, status, fehler, jetzt()).run();
  }
}

// ---------------------------------------------------------------------
//  Neue Mail im Heizlast-Postfach (aus postAbholen)
// ---------------------------------------------------------------------
export async function agentNachEingang(env, verbinde, anfrageId) {
  const E = await agentEinst(env);
  let a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(anfrageId).first();
  if (!a) return;
  let pid = a.projekt_id;
  if (!pid) {
    await anfragePruefen(env, a.id);
    a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(anfrageId).first();
    const pr = json(a.pruefung, {});
    if (E.projekt_anlegen && a.status === "Entwurf bereit" && pr.art === "anfrage") {
      pid = await projektAusAnfrage(env, a, pr);
      await phaseSetzen(env, pid, pr, "Anfrage eingegangen, Projekt angelegt");
      if (kundeHatNichtsMehr(a.text)) { await restAlsAnnahme(env, pid); await standAnwenden(env, pid, "Kunde weiß nichts Weiteres"); }
      await listeAngleichen(env, pid, a.id);
    }
  } else {
    await env.DB.prepare(`UPDATE anfragen SET verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)) WHERE id=?`)
      .bind(JSON.stringify([zeitDE(), "Dem Heizlast-Projekt zugeordnet"]), a.id).run();
    await agentPruefen(env, pid, a.id, { grund: "Neue Mail vom Kunden" });
  }
  // Fehlen Unterlagen: persönlichen Upload-Link in den Rückfrage-Entwurf (src/kundenlink.js)
  if (pid) await linkInRueckfrage(env, pid, a.id).catch((e) => console.log("Kunden-Link:", e.message));
  await autoSenden(env, verbinde, a.id, E);
  await freigabeMailSenden(env, verbinde, a.id).catch(() => {});
}

async function projektAusAnfrage(env, a, pr) {
  const g = pr.angaben || {};
  const id = "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ort = [g.plz, g.ort].filter(Boolean).join(" ");
  const name = `${a.von_name || a.von_mail}${ort ? " – " + ort : ""}`.slice(0, 120);
  const daten = {
    gebaeude: { katalog: structuredClone(KATALOG_STANDARD), n50_art: "bestand", unten: "unbeheizt", oben: "unbeheizt",
      ...(Number(g.baujahr) ? { baujahr: Number(g.baujahr) } : {}) },
    raeume: [],
    agent: { phase: "unterlagen_fehlen", fehlt: [], log: [], angaben: g, zusammenfassung: pr.zusammenfassung || "" },
  };
  await env.DB.prepare(`INSERT INTO heizlast_projekte (id, name, kunde, adresse, anfrage_id, status, daten, angelegt, geaendert, kunde_mail)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, name, a.von_name || a.von_mail, ort, a.id, "Unterlagen", JSON.stringify(daten), jetzt(), jetzt(), String(a.von_mail || "").toLowerCase()).run();
  await env.DB.batch([
    env.DB.prepare("UPDATE anfragen SET projekt_id=? WHERE id=?").bind(id, a.id),
    env.DB.prepare("UPDATE agent_anhaenge SET projekt_id=? WHERE anfrage_id=?").bind(id, a.id),
  ]);
  await mailIdMerken(env, a.message_id, id);
  await ordnerVormerken(env, id).catch(() => {});
  await kundendatenUebernehmen(env, id).catch((e) => console.log("Kundendaten:", e.message));
  return id;
}

// Name, Anschrift, Telefon, Gebäudetyp und fremde Download-Links aus allen Kundenmails des Projekts
// (fester Code). Füllt nur leere Felder, was Mo eingetragen hat, bleibt.
export async function kundendatenUebernehmen(env, pid) {
  const p = await projekt(env, pid);
  if (!p) return;
  const mails = (await env.DB.prepare("SELECT text, von_mail, von_name FROM anfragen WHERE projekt_id=? AND quelle<>'agent' ORDER BY eingang").bind(pid).all()).results;
  const sig = await signaturText(env, await regelnLaden(env, "heizlast")).catch(() => "");
  const eigeneTelefone = [...String(sig).matchAll(/(?:\+49|0)[\d\s\/-]{7,}/g)].map((m) => m[0]);
  const g = {};
  const links = new Set(p.daten.agent.links || []);
  for (const m of mails) {
    for (const [k, v] of Object.entries(kundenAngaben(m.text, { eigeneTelefone }))) if (v && !g[k]) g[k] = v;
    for (const l of fremdeLinks(eigenerText(m.text))) links.add(l);
  }
  const ag = p.daten.agent;
  ag.angaben = ag.angaben || {};
  for (const k of ["telefon", "strasse", "gebaeudetyp", "anfrage_als", "plz", "ort"]) if (g[k] && !ag.angaben[k]) ag.angaben[k] = g[k];
  const neuLinks = [...links].filter((l) => !(ag.links || []).includes(l));
  if (neuLinks.length) { ag.links = [...links]; log(p, `Kunde hat Download-Links geschickt (bitte selbst laden und in den Drive-Ordner legen): ${neuLinks.join(" ")}`); }
  const felder = {};
  const kundeLeer = !p.kunde || /@|formspree/i.test(p.kunde);
  if (g.name && kundeLeer) felder.kunde = g.name;
  const adr = g.adresse || [ag.angaben.plz, ag.angaben.ort].filter(Boolean).join(" ");
  if (adr && (!p.adresse || (g.strasse && !/\d+\s*[a-z]?,/i.test(p.adresse) && adr.length > p.adresse.length))) felder.adresse = adr;
  if (felder.kunde && /@|formspree/i.test(p.name || "")) felder.name = `${felder.kunde}${(felder.adresse || p.adresse) ? " – " + (felder.adresse || p.adresse).split(", ").pop() : ""}`;
  await env.DB.prepare("UPDATE heizlast_projekte SET daten=?, kunde=COALESCE(?, kunde), adresse=COALESCE(?, adresse), name=COALESCE(?, name), geaendert=? WHERE id=?")
    .bind(JSON.stringify(p.daten), felder.kunde || null, felder.adresse || null, felder.name || null, jetzt(), pid).run();
  return g;
}

// Erste Anfrage: Die KI schreibt die Antwort, aber die Liste „fehlt noch“ kommt aus der festen Prüfung
async function listeAngleichen(env, pid, anfrageId) {
  const a = await env.DB.prepare("SELECT entwurf_text, pruefung FROM anfragen WHERE id=?").bind(anfrageId).first();
  const p = await projekt(env, pid);
  if (!a || !p || !String(a.entwurf_text || "").trim()) return;
  const neu = listeErsetzen(a.entwurf_text, p.daten.agent.fehlt || []);
  // liste_text: Solange Mo den Text nicht ändert, darf die Liste darin später nachgezogen werden (entwurfAuffrischen)
  const pr = { ...json(a.pruefung, {}), fehlt: p.daten.agent.fehlt || [], liste_text: neu };
  await env.DB.prepare("UPDATE anfragen SET entwurf_text=?, pruefung=? WHERE id=?").bind(neu, JSON.stringify(pr), anfrageId).run();
}

// Ganzen Mailverlauf des Projekts neu prüfen, Entwurf an die neueste Kundenmail hängen.
// Ob etwas fehlt, entscheidet der feste Code (standFuer in grundinfos.js). Die KI hilft beim Verstehen freier Texte
// und beim Beantworten von Fragen.
export async function agentPruefen(env, pid, antwortAufId, { erzwingen = false, grund = "" } = {}) {
  if (antwortAufId) await heizlastZurueckholen(env, pid, "Kunde hatte abgesagt und meldet sich wieder");
  let p = await projekt(env, pid);
  if (!p) throw new Error("Projekt nicht gefunden");
  const mails = (await env.DB.prepare("SELECT * FROM anfragen WHERE projekt_id=? ORDER BY eingang").bind(pid).all()).results;
  const vomKunden = mails.filter((m) => m.quelle !== "agent" && m.status !== "Aussortiert");
  const ziel = mails.find((m) => m.id === antwortAufId) || [...vomKunden].reverse().find((m) => m.status !== "Gesendet") || vomKunden[vomKunden.length - 1];
  if (!ziel) throw new Error("Zu diesem Projekt gibt es noch keine Mail vom Kunden.");
  const namen = await dateiNamen(env, pid);
  const gesamt = {
    ...ziel,
    betreff: ziel.betreff,
    anhaenge: JSON.stringify(namen),
    text: vomKunden.map((m) => `--- Mail vom ${String(m.eingang).slice(0, 10)} ---\n${antwortLesbar(m.text)}`).join("\n\n").slice(-9000),
  };
  const frueher = p.daten.agent.fehlt && p.daten.agent.fehlt.length
    ? `Laufendes Projekt. Bereits beim Kunden angefragt: ${p.daten.agent.fehlt.join("; ")}. Alle bisher erhaltenen Anhänge stehen oben unter „Anhänge“. Schreibt der Kunde, dass er etwas nicht hat oder nicht weiß, ist der Punkt erledigt: NICHT erneut danach fragen, fehlt bleibt dafür leer.`
    : "Laufendes Projekt, Kunde schickt Unterlagen nach.";
  const { erg, fehler } = await kiAuswerten(env, gesamt, "heizlast", { erzwingen, frueher });
  if (erg.art === "werbung" || erg.art === "sonstiges") erg.art = "nachtrag";
  erg.passt = erg.passt === "nein" ? "unklar" : erg.passt; // laufendes Projekt: nie still als „passt nicht“ ablegen
  // Kunde hat nichts weiter: für alles Offene Annahmen treffen. Ohne Grundrisse geht es aber nicht, danach wird weiter gefragt.
  if (kundeHatNichtsMehr(ziel.text)) await restAlsAnnahme(env, pid);
  // Ergebnis liegt schon da, geht aber noch nicht raus: neue Pläne oder Änderungen deutlich anzeigen
  if (p.daten.agent.phase === "ergebnis_pruefen" && antwortAufId && (json(ziel.anhaenge, []).length || anliegenErkennen(ziel.text).includes("aenderung"))) {
    p = await projekt(env, pid);
    p.daten.agent.neu = { zeit: jetzt(), text: `Nach dem Auslesen hat der Kunde am ${new Date(ziel.eingang).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })} noch etwas geschickt oder geändert. Bitte vor dem Senden prüfen, ob neu ausgelesen werden muss.` };
    await projektSchreiben(env, p);
  }
  await phaseSetzen(env, pid, erg, grund || "Verlauf neu geprüft");
  p = await projekt(env, pid);
  erg.fehlt = p.daten.agent.fehlt || [];
  erg.fragen = kundenFragen(ziel.text);
  // Hat der Kunde etwas gefragt und die KI geantwortet, bleibt ihr Text (mit richtiger Liste). Sonst der feste Text.
  // Zusage, Absage, Preis, Reklamation und alles nach der Lieferung: immer der feste Text, die KI verspricht sonst etwas.
  const kiText = erg.fragen.length && !fehler && !(await besondererEntwurf(env, pid, { name: ziel.von_name, text: ziel.text })) && String(erg.antwort_text || "").trim();
  if (kiText) erg.antwort_text = listeErsetzen(erg.antwort_text, erg.fehlt);
  else { erg.antwort_text = await folgeEntwurf(env, pid, { name: ziel.von_name, text: ziel.text }); erg.auto_text = erg.antwort_text; }
  if (!erg.antwort_betreff || !kiText) erg.antwort_betreff = /^(re|aw):/i.test(ziel.betreff || "") ? ziel.betreff : "Re: " + (ziel.betreff || "Ihre Heizlastberechnung");
  await pruefungSpeichern(env, ziel.id, ziel, erg, fehler);
  // Ältere, noch offene Entwürfe desselben Projekts sind überholt: sonst fragt Mo zweimal nach demselben
  for (const m of vomKunden) if (m.id !== ziel.id && ["Entwurf bereit", "Neu"].includes(m.status) && m.eingang <= ziel.eingang) {
    await env.DB.prepare(`UPDATE anfragen SET status='Erledigt', verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
      .bind(JSON.stringify([zeitDE(), "Entwurf überholt: Kunde hat inzwischen noch einmal geschrieben"]), jetzt(), m.id).run();
  }
  await kundendatenUebernehmen(env, pid).catch(() => {});
  return { ok: true, fehler };
}

// Kunde hat nichts weiter: für alles, was offen ist, gelten Annahmen (außer den Grundrissen)
async function restAlsAnnahme(env, pid) {
  const { stand } = await standFuer(env, await projekt(env, pid));
  const p = await projekt(env, pid);
  const offen = stand.punkte.filter((x) => x.pflicht && !["plaene", "adresse"].includes(x.id) && ["fehlt", "unklar"].includes(x.status));
  p.daten.agent.hand = { ...(p.daten.agent.hand || {}), ...Object.fromEntries(offen.map((x) => [x.id, "egal"])) };
  log(p, `Kunde hat keine weiteren Unterlagen${offen.length ? ` (mit Annahmen rechnen: ${offen.map((x) => x.name).join("; ")})` : ""}`);
  await projektSchreiben(env, p);
}

// „Mehr habe ich nicht“, „keine weiteren Unterlagen“, „das ist alles“: gilt für alles, was noch offen ist.
// Einzelne Punkte („Das Baujahr weiß ich nicht“) erkennt grundinfosPruefen, sie sagen nichts über den Rest.
export function kundeHatNichtsMehr(text) {
  const t = eigenerText(text).toLowerCase().split(/(?<=[.!?])\s+|\n+/).filter((z) => !/\?\s*$/.test(z)).join("\n");
  return /\bkeine\s+(?:weiteren|anderen|sonstigen)\s+(?:unterlagen|infos?|informationen|angaben|daten|pläne|plaene|dokumente)/.test(t)
    || /\bkeine\s+(?:unterlagen|infos?|informationen|dokumente)\s+(?:mehr|vorhanden)/.test(t)
    || /\bnicht\s+mehr\s+(?:unterlagen|infos?|informationen|angaben|daten)/.test(t)
    || /(?:habe|hab|haben)\s+(?:ich\s+|wir\s+)?(?:leider\s+)?(?:nichts\s+(?:mehr|weiter(?:es)?|anderes)|sonst\s+nichts)/.test(t)
    || /\bwei(?:ß|ss)\s+(?:ich\s+)?(?:leider\s+)?(?:gar\s+|überhaupt\s+|sonst\s+)?nichts\s+(?:darüber|dazu|davon|über\s+das\s+haus|weiter)/.test(t)
    || /\bmehr\s+(?:habe|hab|haben|weiß|weiss|wissen)\s+(?:ich|wir)\s+(?:leider\s+)?nicht/.test(t)
    || /\b(?:das|dies)\s+ist\s+(?:leider\s+)?alles(?:,?\s+was\s+(?:ich|wir)\s+hab|\s*[.!]?\s*$)/m.test(t);
}

async function dateiNamen(env, pid) {
  const fertig = (await env.DB.prepare("SELECT name FROM heizlast_dateien WHERE projekt_id=?").bind(pid).all()).results.map((d) => d.name);
  const offen = (await env.DB.prepare("SELECT name FROM agent_anhaenge WHERE projekt_id=? AND status='offen'").bind(pid).all()).results.map((d) => d.name);
  return [...new Set([...fertig, ...offen])];
}

// Ergebnis der KI-Prüfung ins Projekt übernehmen, danach Stand und Phase neu bestimmen
async function phaseSetzen(env, pid, erg, anlass) {
  const p = await projekt(env, pid);
  if (!p) return;
  const ag = p.daten.agent;
  ag.angaben = { ...(ag.angaben || {}), ...Object.fromEntries(Object.entries(erg.angaben || {}).filter(([, v]) => v !== "" && v != null && v !== 0)) };
  if (erg.zusammenfassung) ag.zusammenfassung = erg.zusammenfassung;
  if (Number(ag.angaben.baujahr) && !p.daten.gebaeude?.baujahr) (p.daten.gebaeude = p.daten.gebaeude || {}).baujahr = Number(ag.angaben.baujahr);
  // Was hat die KI im Text gefunden? Zählt als Hinweis, wenn der feste Code nichts findet (nicht bei der Ersatz-Prüfung ohne KI)
  if (erg.modell) ag.ki_da = [...new Set((erg.unterlagen || []).filter((u) => u.status === "vorhanden").flatMap((u) => idsAusZeile(u.name)))];
  else if (!ag.ki_da && !(ag.fehlt || []).length) ag.ki_da = [];
  await projektSchreiben(env, p);
  await standAnwenden(env, pid, anlass);
}

// Was fehlt noch, und in welcher Phase ist das Projekt? Nach jeder neuen Mail, jedem Upload und jeder Entscheidung von Mo.
export async function standAnwenden(env, pid, anlass = "") {
  const vorher = await projekt(env, pid);
  if (!vorher) return null;
  const { stand, ki_da } = await standFuer(env, vorher);
  const p = await projekt(env, pid);
  const ag = p.daten.agent;
  if (ki_da) ag.ki_da = ki_da;
  ag.fehlt = stand.fehlt_kunde;
  ag.ansehen = stand.ansehen;
  ag.annahmen = stand.punkte.filter((x) => x.pflicht && x.status === "unbekannt").map((x) => x.name);
  const fertig = ["ergebnis_pruefen", "abgeschlossen"].includes(ag.phase);
  if (!fertig) { delete ag.fehlversuche; delete ag.lesefehler; } // es hat sich etwas getan: Auslesen darf es neu versuchen
  if (!fertig) ag.phase = stand.fehlt_kunde.length || stand.ansehen.length ? "unterlagen_fehlen" : (await offeneAnhaenge(env, pid)) ? "dateien_laden" : "bereit";
  log(p, `${anlass || "Neu geprüft"}${fertig ? " (Ergebnis liegt schon vor, bitte prüfen, ob es sich ändert)" : ""}: `
    + (ag.fehlt.length ? `es fehlt noch: ${ag.fehlt.join("; ")}` : ag.ansehen.length ? `bitte Dateien ansehen (${ag.ansehen.join(", ")})` : "alles da")
    + (fertig ? "" : ` – ${ag.phase === "unterlagen_fehlen" && !ag.fehlt.length ? "wartet auf dich" : PHASEN[ag.phase]}`));
  await projektSchreiben(env, p, { status: fertig ? undefined : ag.phase === "unterlagen_fehlen" ? "Unterlagen" : p.status === "Unterlagen" ? "Erfassung" : undefined });
  return stand;
}

const offeneAnhaenge = async (env, pid) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM agent_anhaenge WHERE projekt_id=? AND status='offen' AND ${PLAN_SQL}`).bind(pid).first()).n;

// Mo hat einen Plan in den Drive-Ordner gelegt oder in der App hochgeladen: Der zählt als Grundriss, egal wie die Datei heißt.
// Kommt die Datei vom Kunden (Kunden-Link), wird normal geprüft: Ein Foto der Fassade ist noch kein Grundriss.
export async function planEingegangen(env, pid, { vomKunden = false } = {}) {
  const p = await projekt(env, pid);
  if (!p) return;
  if (!vomKunden) {
    if (!["unterlagen_fehlen", "bereit"].includes(p.daten.agent.phase)) return;
    p.daten.agent.hand = { ...(p.daten.agent.hand || {}), plaene: "da" };
    await projektSchreiben(env, p);
  }
  await standAnwenden(env, pid, vomKunden ? "Kunde hat über den Link etwas geschickt" : "Plan ist da");
  await entwurfAuffrischen(env, pid);
}

// Rückfrage automatisch senden, wenn Mo es eingeschaltet hat (Standard: aus)
async function autoSenden(env, verbinde, id, E) {
  if (!E.auto_senden.rueckfrage) return;
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(id).first();
  const pr = json(a && a.pruefung, {});
  if (!a || a.status !== "Entwurf bereit" || !a.projekt_id || pr.passt !== "ja" || !["anfrage", "nachtrag"].includes(pr.art)) return;
  if (!String(a.entwurf_text || "").trim() || pr.modell === "" || /\[hier antworten\]/.test(a.entwurf_text)) return; // ohne KI-Prüfung nie automatisch
  if (anliegenErkennen(a.text).length) return; // Zusage, Absage, Storno, Preis, Reklamation …: das liest immer Mo
  await anfrageSenden(env, verbinde, id, {});
  await env.DB.prepare(`UPDATE anfragen SET verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)) WHERE id=?`)
    .bind(JSON.stringify([zeitDE(), "Automatisch gesendet (Einstellung „Rückfragen automatisch senden“)"]), id).run();
}

// ---------------------------------------------------------------------
//  Regelmäßiger Schritt (Cron): Anhänge laden, fertige Projekte auslesen und rechnen
// ---------------------------------------------------------------------
export async function agentSchritt(env, verbinde) {
  const E = await agentEinst(env);
  // Agent aus: nur die Anhänge aus dem Postfach bimundcad.de laden, damit hat der Heizlast-Agent nichts zu tun
  if (!E.aktiv) return { ok: true, aus: true, geladen: await anhaengeLaden(env, verbinde, STUECKE_PRO_LAUF, { nurBim: true }).catch((e) => ({ fehler: e.message || String(e) })) };
  const geladen = await anhaengeLaden(env, verbinde).catch((e) => ({ fehler: e.message || String(e) }));
  const ausgelesen = await naechstesAuslesen(env, verbinde, E).catch((e) => ({ fehler: e.message || String(e) }));
  return { ok: true, geladen, ausgelesen };
}

// ---------------------------------------------------------------------
//  Download-Links in Kundenmails (Formular-Uploads, Dropbox, direkte PDF-Links)
// ---------------------------------------------------------------------
const LINK_STUECK = 225_000; // Bytes je Abruf (= 300.000 Base64-Zeichen)

export async function linksVormerken(env, { anfrage_id, projekt_id, text }) {
  const links = dateiLinks(eigenerText(text));
  for (const [i, l] of links.entries()) {
    await env.DB.prepare(`INSERT OR IGNORE INTO agent_anhaenge (id, projekt_id, anfrage_id, postfach, uidvalidity, uid, teil, name, typ,
        kodierung, groesse, status, fehler, angelegt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(`${anfrage_id}:link${i + 1}`, projekt_id || "", anfrage_id, "heizlast", "", 0, l.url, l.name, l.typ, "url", 0, "offen", "", jetzt()).run();
  }
  return links.length;
}

function typAusInhalt(u8, kopfTyp, alt) {
  if (u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) return "application/pdf";
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return "image/png";
  if (u8[0] === 0xff && u8[1] === 0xd8) return "image/jpeg";
  const k = String(kopfTyp || "").split(";")[0].trim().toLowerCase();
  if (k && k !== "application/octet-stream" && k !== "binary/octet-stream") return k;
  return alt;
}

async function linkStueck(env, a) {
  const did = a.datei_id || neueId("h");
  const fehler = async (t, endgueltig = true) => {
    await env.DB.prepare(`UPDATE agent_anhaenge SET status=?, fehler=? WHERE id=?`).bind(endgueltig ? "fehler" : "offen", t, a.id).run();
    return { fertig: false };
  };
  let r;
  try {
    r = await fetch(a.teil, { headers: { Range: `bytes=${a.pos}-${a.pos + LINK_STUECK - 1}`, "User-Agent": "Mozilla/5.0 (Auftragsmanager)" }, redirect: "follow" });
  } catch (e) { return fehler("Link nicht erreichbar: " + (e.message || e), false); }
  if (r.status === 416) return { fertig: true, did, pos: a.pos, nr: a.nr, neu: {} };
  if (!r.ok) return fehler(`Link antwortet mit HTTP ${r.status} (abgelaufen oder nur mit Anmeldung)`);
  const ganz = r.status === 200; // Server kann keine Teilstücke: immer ganze Datei, wir nehmen den passenden Teil
  const gesamt = ganz ? Number(r.headers.get("content-length")) || 0 : Number(String(r.headers.get("content-range") || "").split("/")[1]) || 0;
  if (gesamt > MAX_ANHANG) return fehler("größer als 15 MB");
  let u8 = new Uint8Array(await r.arrayBuffer());
  if (ganz) { if (u8.length > MAX_ANHANG) return fehler("größer als 15 MB"); u8 = u8.subarray(a.pos, a.pos + LINK_STUECK); }
  const neu = {};
  if (a.pos === 0) {
    const typ = typAusInhalt(u8, r.headers.get("content-type"), a.typ);
    if (/^text\/html/.test(typ)) return fehler("Link führt zu einer Webseite, nicht zu einer Datei: bitte selbst laden und in den Drive-Ordner legen");
    const cd = String(r.headers.get("content-disposition") || "").match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
    const name = cd ? decodeURIComponent(cd[1]).slice(0, 200) : a.name;
    if (typ !== a.typ || name !== a.name) {
      neu.typ = typ; neu.name = name;
      await env.DB.prepare("UPDATE agent_anhaenge SET typ=?, name=? WHERE id=?").bind(typ, name, a.id).run();
    }
  }
  let nr = a.nr;
  if (u8.length) await env.DB.prepare("INSERT OR REPLACE INTO heizlast_teile VALUES (?,?,?)").bind(did, nr++, btoa(binAus(u8))).run();
  const pos = a.pos + u8.length;
  const fertig = u8.length < LINK_STUECK || (gesamt && pos >= gesamt);
  if (!fertig) await env.DB.prepare("UPDATE agent_anhaenge SET datei_id=?, pos=?, nr=?, groesse=? WHERE id=?").bind(did, pos, nr, gesamt, a.id).run();
  return { fertig, did, pos, nr, neu };
}

// Anhänge aus dem Postfach bimundcad.de gehören zu keinem Heizlast-Projekt, sondern zur Anfrage selbst
export const anfrageAblage = (anfrageId) => "anfrage:" + anfrageId;

// Was geladen wird: Anhänge von Heizlast-Projekten und von echten Anfragen an bimundcad.de (keine Werbung).
// Ist ein Postfach nicht eingerichtet, bleiben seine Anhänge einfach liegen, ohne Fehler.
export async function anhaengeLaden(env, verbinde, max = STUECKE_PRO_LAUF, { projekt: nurProjekt = "", anfrage = "", nurBim = false } = {}) {
  const da = eingerichtetePostfaecher(env);
  const BIM = "(postfach='bim' AND EXISTS (SELECT 1 FROM anfragen a WHERE a.id=anfrage_id AND a.status NOT IN ('Neu','Aussortiert')))";
  const [wo, ...werte] = nurProjekt ? ["projekt_id=?", nurProjekt] : anfrage ? ["anfrage_id=? AND (projekt_id<>'' OR postfach='bim')", anfrage] : [nurBim ? BIM : `(projekt_id<>'' OR ${BIM})`];
  const offen = (await env.DB.prepare(`SELECT * FROM agent_anhaenge WHERE status='offen' AND ${wo} AND (kodierung='url' OR postfach IN (${da.map((k) => `'${k}'`).join(",") || "''"}))
      ORDER BY (${PLAN_SQL}) DESC, angelegt LIMIT 5`).bind(...werte).all()).results;
  if (!offen.length) return { stuecke: 0 };
  let stuecke = 0;
  const fertigProjekte = new Set();
  let imap = null, uidvalidity = "", offenesPostfach = "", stoerung = null;
  const speichernFertig = async (a, did, pos, nr) => {
    const laenge = (await env.DB.prepare("SELECT COALESCE(SUM(LENGTH(daten)),0) AS l FROM heizlast_teile WHERE datei_id=?").bind(did).first()).l;
    const tabelle = a.projekt_id && PLAN_TYPEN.test(a.typ) ? "heizlast_dateien" : "ablage_dateien";
    await env.DB.batch([
      env.DB.prepare(`INSERT OR REPLACE INTO ${tabelle} (id, projekt_id, name, typ, groesse, teile, angelegt) VALUES (?,?,?,?,?,?,?)`)
        .bind(did, a.projekt_id || anfrageAblage(a.anfrage_id), a.name, a.typ, Math.floor((laenge * 3) / 4), nr, jetzt()),
      env.DB.prepare("UPDATE agent_anhaenge SET status='fertig', datei_id=?, pos=?, nr=?, fehler='' WHERE id=?").bind(did, pos, nr, a.id),
    ]);
    if (a.projekt_id) fertigProjekte.add(a.projekt_id);
  };
  try {
    for (const a of offen) {
      if (stuecke >= max) break;
      // Download-Link aus der Mail (Formular-Upload, Dropbox, direkter PDF-Link)
      if (a.kodierung === "url") {
        const r = await linkStueck(env, a);
        stuecke++;
        if (r.fertig) await speichernFertig({ ...a, ...r.neu }, r.did, r.pos, r.nr);
        continue;
      }
      if (stoerung && stoerung.k === a.postfach) continue;
      if (offenesPostfach !== a.postfach) {
        if (imap) await imap.schliessen().catch(() => {});
        offenesPostfach = ""; imap = null;
        const p = postfach(env, a.postfach);
        const neu = new Imap(verbinde, { host: p.imap, benutzer: p.benutzer, passwort: p.passwort });
        // Klappt die Anmeldung bei einem Postfach nicht, laden die Anhänge des anderen trotzdem
        try { await neu.oeffnen(); uidvalidity = (await neu.ordnerWaehlen("INBOX")).uidvalidity; }
        catch (e) { await neu.schliessen().catch(() => {}); stoerung = { k: a.postfach, text: e.message || String(e) }; continue; }
        imap = neu; offenesPostfach = a.postfach;
      }
      if (String(a.uidvalidity) !== String(uidvalidity)) {
        await env.DB.prepare("UPDATE agent_anhaenge SET status='fehler', fehler=? WHERE id=?").bind("Mail nicht mehr im Postfach", a.id).run();
        continue;
      }
      const did = a.datei_id || neueId("h");
      let pos = a.pos, nr = a.nr, fertig = false;
      while (stuecke < max && !fertig) {
        let roh;
        try { roh = await imap.teilHolen(a.uid, a.teil, pos, STUECK); }
        catch (e) {
          await env.DB.prepare("UPDATE agent_anhaenge SET fehler=? WHERE id=?").bind("Laden: " + (e.message || e), a.id).run();
          throw e;
        }
        stuecke++;
        if (roh == null) { fertig = true; break; }
        const teil = roh.replace(/[^A-Za-z0-9+/=]/g, "");
        if (teil) await env.DB.prepare("INSERT OR REPLACE INTO heizlast_teile VALUES (?,?,?)").bind(did, nr++, teil).run();
        pos += STUECK;
        if (roh.length < STUECK) fertig = true;
      }
      if (fertig) await speichernFertig(a, did, pos, nr);
      else await env.DB.prepare("UPDATE agent_anhaenge SET datei_id=?, pos=?, nr=? WHERE id=?").bind(did, pos, nr, a.id).run();
    }
  } finally {
    if (imap) await imap.schliessen().catch(() => {});
  }
  // Alle Anhänge da? Dann ist das Projekt bereit zum Auslesen
  for (const pid of fertigProjekte) {
    if (await offeneAnhaenge(env, pid)) continue;
    const pr = await projekt(env, pid);
    if (pr && pr.daten.agent.phase === "dateien_laden") {
      pr.daten.agent.phase = "bereit";
      log(pr, "Alle Anhänge gespeichert: " + PHASEN.bereit);
      await projektSchreiben(env, pr);
    }
  }
  return { stuecke, ...(stoerung ? { fehler: stoerung.text } : {}) };
}

// Dateien einer Mail für die Oberfläche: Name, Stand und (wenn geladen) die Nummer zum Öffnen
export async function anfrageDateien(env, anfrageId) {
  const l = (await env.DB.prepare("SELECT name, typ, groesse, status, fehler, datei_id, nr, projekt_id, postfach, kodierung FROM agent_anhaenge WHERE anfrage_id=? ORDER BY angelegt, id").bind(anfrageId).all()).results;
  const da = eingerichtetePostfaecher(env);
  return l.map((d) => ({ name: d.name, typ: d.typ, status: d.status, fehler: d.fehler, groesse: d.kodierung === "base64" ? Math.floor(d.groesse * 0.74) : d.groesse,
    datei_id: d.status === "fertig" ? d.datei_id : "", teile: d.nr, ladbar: d.status === "offen" && !!(d.projekt_id || d.postfach === "bim") && (d.kodierung === "url" || da.includes(d.postfach)) }));
}

// Anfrage wird gelöscht: ihre eigenen Dateien mit löschen. Dateien eines Heizlast-Projekts bleiben beim Projekt.
export async function anfrageDateienLoeschen(env, anfrageId) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM heizlast_teile WHERE datei_id IN (SELECT datei_id FROM agent_anhaenge WHERE anfrage_id=? AND datei_id<>'' AND COALESCE(projekt_id,'')='')").bind(anfrageId),
    env.DB.prepare("DELETE FROM ablage_dateien WHERE projekt_id=?").bind(anfrageAblage(anfrageId)),
    env.DB.prepare("DELETE FROM agent_anhaenge WHERE anfrage_id=? AND COALESCE(projekt_id,'')=''").bind(anfrageId),
  ]);
}

async function claudeZaehler(env, max) {
  const [d, n] = String(await einst(env, "agent_claude_zaehler")).split(":");
  const anzahl = d === tag() ? +n || 0 : 0;
  if (anzahl >= max) return false;
  await setzeEinst(env, "agent_claude_zaehler", `${tag()}:${anzahl + 1}`);
  return true;
}

async function naechstesAuslesen(env, verbinde, E) {
  const k = await kiEinst(env);
  if (!E.ki_auslesen || !k.bereit) return { grund: k.bereit ? "aus" : "keine KI bereit" };
  const kand = (await env.DB.prepare("SELECT id FROM heizlast_projekte WHERE kunde_mail<>'' AND status NOT IN ('Abgeschlossen','Archiv') ORDER BY geaendert").all()).results;
  for (const { id } of kand) {
    const p = await projekt(env, id);
    const ag = (p && p.daten.agent) || {};
    // Zwei Versuche gleich, danach (z. B. KI war nicht erreichbar) höchstens dreimal im Abstand von 6 Stunden
    const pause = (ag.fehlversuche || 0) >= 5 || ((ag.fehlversuche || 0) >= 2 && !(ag.fehler_zeit && Date.now() - Date.parse(ag.fehler_zeit) > 6 * 36e5));
    if (!p || ag.phase !== "bereit" || pause || (p.daten.raeume || []).length) continue;
    if (!(await claudeZaehler(env, Number(E.claude_max_tag) || 5))) return { grund: "Tageslimit erreicht" };
    return await auslesenUndRechnen(env, verbinde, id, E);
  }
  return { grund: "nichts bereit" };
}

// Pläne mit der eingestellten KI auslesen, Entwurf übernehmen, rechnen. Danach prüft Mo.
export async function auslesenUndRechnen(env, verbinde, pid, E, bilder = []) {
  const p = await projekt(env, pid);
  try {
    const ds = (await env.DB.prepare(`SELECT id FROM heizlast_dateien WHERE projekt_id=? AND ${PLAN_SQL} ORDER BY angelegt`).bind(pid).all()).results;
    if (!ds.length) throw Object.assign(new Error(await planFehlt(env, pid)), { endgueltig: true });
    const dateien = [];
    for (const d of ds.slice(0, 8)) dateien.push(await dateiLesen(env, d.id));
    // Kostenloses Modell ohne Browser: PDFs durch die Seitenbilder aus Google Drive ersetzen (falls vorhanden)
    if (!bilder.length && (await kiEinst(env)).art === "frei") {
      const vs = await vorschauZuPdfs(env, pid);
      if (vs.length) {
        const ersetzt = new Set(vs.map((v) => v.pdf_name));
        bilder = [...dateien.filter((d) => d.typ.startsWith("image/") || !ersetzt.has(d.name)), ...vs.map(({ name, typ, daten }) => ({ name, typ, daten }))];
      }
    }
    const g = p.daten.gebaeude || {};
    const an = p.daten.agent.angaben || {};
    const hinweis = [p.daten.agent.zusammenfassung, an.gebaeudetyp && "Gebäudetyp: " + an.gebaeudetyp,
      Number(an.flaeche_m2) && `Wohnfläche laut Kunde: ${an.flaeche_m2} m²`, Number(an.geschosse) && `Geschosse laut Kunde: ${an.geschosse}`,
      (p.daten.agent.annahmen || []).length && "Fehlende Angaben (mit Annahmen rechnen): " + p.daten.agent.annahmen.join("; ")].filter(Boolean).join(". ");
    const ki = await planAuslesen(env, dateien, { baujahr: g.baujahr, hinweis }, bilder);
    if (!((ki.daten && ki.daten.geschosse) || []).some((s) => (s.raeume || []).length)) throw Object.assign(new Error("Die KI hat auf den Dateien keine Räume erkannt. Vermutlich ist es kein Grundriss oder das Bild ist zu unscharf."), { endgueltig: true });
    await heizlastUebernehmen(env, pid, ki.daten, { modell: ki.modell, verbrauch: ki.verbrauch, dateien: dateien.map((d) => d.name) });
    await heizlastRechnen(env, pid);
    const q = await projekt(env, pid);
    q.daten.agent.phase = "ergebnis_pruefen";
    for (const k of ["neu", "fehlversuche", "lesefehler", "fehler_zeit"]) delete q.daten.agent[k];
    log(q, "Pläne ausgelesen und gerechnet: bitte Räume prüfen, dann Ergebnis senden");
    // Plausibilität: Summe der beheizten Raumflächen gegen die Wohnfläche aus der Anfrage
    const soll = Number(an.flaeche_m2) || 0;
    const ist = Math.round((q.daten.raeume || []).filter((r) => r.beheizt !== false).reduce((x, r) => x + (Number(r.flaeche) || 0), 0));
    if (soll && ist && Math.abs(ist - soll) / soll > 0.2) {
      const t = `Achtung: ausgelesene beheizte Fläche ${ist} m², laut Kunde ${soll} m². Fehlt ein Geschoss oder ist ein Raum doppelt?`;
      log(q, t);
      q.daten.agent.warnung = t;
    } else delete q.daten.agent.warnung;
    await projektSchreiben(env, q, { status: "Prüfen" });
    if (E.mo_benachrichtigen) {
      await mailAnMo(env, verbinde, `Heizlast zur Prüfung: ${q.name}`,
        `Für ${q.name} sind alle Unterlagen da. Die KI (${ki.modell}) hat die Pläne ausgelesen und das Programm hat gerechnet.\n\nBitte in der Web-App unter Heizlast prüfen und dann „Ergebnis an Kunden“ senden. Ohne deine Freigabe geht nichts raus.`).catch(() => {});
    }
    return { ok: true, projekt: pid };
  } catch (e) {
    const q = await projekt(env, pid);
    // Liegt es an der Datei, hilft ein zweiter Versuch nicht (und kostet nur)
    q.daten.agent.fehlversuche = e.endgueltig ? 5 : (q.daten.agent.fehlversuche || 0) + 1;
    q.daten.agent.fehler_zeit = jetzt();
    q.daten.agent.lesefehler = e.message || String(e);
    log(q, "Auslesen fehlgeschlagen: " + (e.message || e));
    await projektSchreiben(env, q);
    return { ok: false, fehler: e.message || String(e) };
  }
}

// Es gibt keinen lesbaren Plan: Woran liegt es?
async function planFehlt(env, pid) {
  const l = (await env.DB.prepare("SELECT name, fehler FROM agent_anhaenge WHERE projekt_id=? AND status<>'fertig' UNION SELECT name, '' FROM ablage_dateien WHERE projekt_id=?").bind(pid, pid).all().catch(() => ({ results: [] }))).results;
  const art = l.map((d) => String(d.name).match(/\.(dwg|dxf|ifc|heic|heif|tiff?|docx?|zip)$/i)).filter(Boolean).map((m) => m[1].toUpperCase());
  if (art.length) return `Der Plan liegt nur als ${[...new Set(art)].join(" und ")}-Datei vor, die kann die KI nicht lesen. Bitte als PDF oder JPG speichern und im Projekt hochladen.`;
  const gross = l.find((d) => /größer/.test(d.fehler || ""));
  if (gross) return `${gross.name} ist größer als 15 MB. Bitte verkleinern und im Projekt hochladen.`;
  return "Es liegt noch kein Plan im Projekt, der sich auslesen lässt. Bitte im Projekt hochladen.";
}

async function dateiLesen(env, did) {
  const d = await env.DB.prepare("SELECT * FROM heizlast_dateien WHERE id=?").bind(did).first();
  const t = (await env.DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").bind(did).all()).results;
  return { name: d.name, typ: d.typ, daten: t.map((x) => x.daten).join("") };
}

// ---------------------------------------------------------------------
//  Ergebnis an den Kunden (nur auf Mos Knopfdruck, nie automatisch)
// ---------------------------------------------------------------------
async function ergebnisEntwurf(env, p) {
  const regeln = await regelnLaden(env, "heizlast");
  const sig = await signaturText(env, regeln);
  const e = p.ergebnis ? json(p.ergebnis, null) : null;
  const kw = e ? (e.gebaeude.phi_HL / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 }) : "…";
  const an = await letzteKundenmail(env, p.id);
  return {
    an: p.kunde_mail || (an && an.von_mail) || "",
    betreff: `Ihre Heizlastberechnung${p.adresse ? " – " + p.adresse : ""}`,
    text: `Guten Tag,\n\nanbei erhalten Sie die raumweise Heizlastberechnung für Ihr Gebäude${p.adresse ? " in " + p.adresse : ""}.\n\nDie Norm-Heizlast des Gebäudes beträgt ${kw} kW. Die Werte für die einzelnen Räume finden Sie im beigefügten Bericht (PDF) und in der Excel-Tabelle.\n\nBei Fragen melden Sie sich gern.\n\n${sig}`,
  };
}

async function letzteKundenmail(env, pid) {
  return env.DB.prepare("SELECT * FROM anfragen WHERE projekt_id=? AND quelle<>'agent' ORDER BY eingang DESC LIMIT 1").bind(pid).first();
}

export async function ergebnisSenden(env, verbinde, pid, body) {
  const p0 = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(pid).first();
  if (!p0) throw new Error("Projekt nicht gefunden");
  if (!p0.ergebnis) throw new Error("Erst rechnen, dann senden.");
  const an = String(body.an || "").trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(an)) throw new Error("Empfängeradresse ungültig.");
  if (!String(body.text || "").trim()) throw new Error("Der Text ist leer.");
  const pz = postfach(env, "heizlast");
  if (!pz.benutzer || !pz.passwort) throw new Error("Postfach heizlast-profi.de nicht eingerichtet.");
  const anhaenge = [];
  if (body.excel !== false) {
    const x = await excelDatei(env, pid);
    anhaenge.push({ name: x.name, typ: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", base64: btoa(binAus(x.bytes)) });
  }
  // Bericht-PDF vom Server (mit eingezeichneten Grundrissen aus dem Browser)
  if (body.bericht) {
    const x = await berichtDatei(env, pid, body.plaene || []);
    anhaenge.push({ name: x.name, typ: "application/pdf", base64: btoa(binAus(x.bytes)) });
  }
  // Dateien für die Weiterplanung (CAD, Rohrnetz-Programme)
  for (const art of (Array.isArray(body.austausch) ? body.austausch : []).filter((a) => ["dxf", "ifc", "csv"].includes(a))) {
    const x = await austauschDatei(env, pid, art);
    anhaenge.push({ name: x.name, typ: x.typ.split(";")[0], base64: btoa(binAus(x.bytes)) });
  }
  // Rechnung gleich mitschicken (Autopilot): Entwurf vorbereiten, festschreiben, als PDF anhängen
  let rechnung = null;
  if (body.rechnung_mit) {
    rechnung = await rechnungFuerErgebnis(env, pid);
    anhaenge.push({ name: rechnung.name, typ: "application/pdf", base64: rechnung.base64 });
  }
  for (const d of body.dateien || []) {
    if (!d || !d.base64 || !d.name) continue;
    if (d.base64.length > 14_000_000) throw new Error(`${d.name} ist zu groß.`);
    anhaenge.push({ name: String(d.name).slice(0, 120), typ: d.typ || "application/pdf", base64: d.base64 });
  }
  const letzte = await letzteKundenmail(env, pid);
  const ref = [letzte && letzte.bezug, letzte && letzte.message_id].filter(Boolean).join(" ").split(" ").slice(-10).join(" ");
  const vonName = (await einst(env, "post_absender_name")) || "";
  const { id: mid, nachricht } = baueMail({ vonName, von: pz.benutzer, an, betreff: String(body.betreff || "Ihre Heizlastberechnung"),
    text: String(body.text), antwortAuf: (letzte && letzte.message_id) || "", referenzen: ref, anhaenge });
  await smtpSenden(verbinde, { host: pz.smtp, benutzer: pz.benutzer, passwort: pz.passwort }, { von: pz.benutzer, an, nachricht });
  let kopie = "";
  try {
    const imap = new Imap(verbinde, { host: pz.imap, benutzer: pz.benutzer, passwort: pz.passwort });
    await imap.oeffnen();
    const ordner = await imap.gesendetOrdner();
    if (ordner && (await imap.ablegen(ordner, nachricht))) kopie = ordner;
    await imap.schliessen();
  } catch (e) { /* egal */ }
  await mailIdMerken(env, mid, pid);
  const p = await projekt(env, pid);
  p.daten.agent.phase = "abgeschlossen";
  delete p.daten.agent.neu;
  p.daten.agent.ergebnis_gesendet = { zeit: jetzt(), an, anhaenge: anhaenge.map((a) => a.name) };
  log(p, `Ergebnis an ${an} gesendet (${anhaenge.map((a) => a.name).join(", ")})${kopie ? ", Kopie in " + kopie : ""}`);
  await projektSchreiben(env, p, { status: "Geliefert" });
  // Rechnung: mitgeschickt → als gesendet merken; sonst gleich den Entwurf vorbereiten (Freigaben)
  let naechster = null;
  if (rechnung) await rechnungAlsGesendet(env, rechnung.vorgang_id, an, mid).catch((e) => console.log("Rechnung gesendet:", e.message));
  else naechster = await nachLieferung(env, pid).catch((e) => { console.log("Autopilot:", e.message); return null; });
  if (letzte) {
    await env.DB.prepare(`UPDATE anfragen SET status=CASE WHEN status='Gesendet' THEN status ELSE 'Erledigt' END,
        verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
      .bind(JSON.stringify([zeitDE(), "Heizlast-Ergebnis gesendet"]), jetzt(), letzte.id).run();
  }
  return { ok: true, kopie, rechnung: rechnung ? rechnung.nummer : "", rechnung_entwurf: !!(naechster && naechster.rechnung), vorgang_id: (rechnung && rechnung.vorgang_id) || (naechster && naechster.vorgang_id) || "" };
}

// ---------------------------------------------------------------------
//  API (/api/agent/...)
// ---------------------------------------------------------------------
export async function agentApi(env, verbinde, pfad, m, body) {
  if (pfad === "/agent" && m === "GET") return { einstellungen: await agentEinst(env), standard: AGENT_STANDARD, phasen: PHASEN, ki_bereit: (await kiEinst(env)).bereit, ki: await kiEinst(env) };
  if (pfad === "/agent" && m === "PUT") {
    const e = await agentEinst(env);
    for (const k of Object.keys(AGENT_STANDARD)) if (body && k in body) e[k] = k === "auto_senden" ? { ...e.auto_senden, ...body[k] } : body[k];
    await setzeEinst(env, "agent", JSON.stringify(e));
    return { ok: true, einstellungen: e };
  }
  if (pfad === "/agent/schritt" && m === "POST") return agentSchritt(env, verbinde);
  let r;
  if (!(r = pfad.match(/^\/agent\/projekt\/([^/]+)(?:\/([a-z-]+))?$/))) return null;
  const pid = decodeURIComponent(r[1]), aktion = r[2] || "";
  if (!aktion && m === "GET") {
    const p = await projekt(env, pid);
    if (!p) throw new Error("Projekt nicht gefunden");
    const mails = (await env.DB.prepare(`SELECT id, eingang, von_mail, von_name, betreff, status, gesendet_am, entwurf_betreff
        FROM anfragen WHERE projekt_id=? ORDER BY eingang`).bind(pid).all()).results;
    const anhaenge = (await env.DB.prepare("SELECT name, typ, groesse, status, fehler FROM agent_anhaenge WHERE projekt_id=? ORDER BY angelegt").bind(pid).all()).results;
    return { agent: p.daten.agent, phase_text: PHASEN[p.daten.agent.phase] || "", kunde_mail: p.kunde_mail || "", status: p.status || "", mails, anhaenge,
      entwurf: await ergebnisEntwurf(env, p), postfach_ok: postfachEingerichtet(env, "heizlast") };
  }
  // Ohne Mail geliefert (z. B. aus dem eigenen Mailprogramm gesendet oder persönlich übergeben)
  if (aktion === "geliefert" && m === "POST") {
    const p = await projekt(env, pid);
    if (!p) throw new Error("Projekt nicht gefunden");
    p.daten.agent.phase = "abgeschlossen";
    p.daten.agent.ergebnis_gesendet = { zeit: jetzt(), an: String(body.an || ""), anhaenge: [], weg: "von Hand" };
    log(p, "Als geliefert markiert" + (body.an ? ` (an ${body.an})` : ""));
    await projektSchreiben(env, p, { status: "Geliefert" });
    const n = await nachLieferung(env, pid).catch(() => null);
    return { ok: true, rechnung_entwurf: !!(n && n.rechnung), vorgang_id: (n && n.vorgang_id) || "" };
  }
  if (aktion === "pruefen" && m === "POST") {
    const r = await agentPruefen(env, pid, "", { erzwingen: true, grund: "Von Hand neu geprüft" });
    const z = await env.DB.prepare("SELECT id FROM anfragen WHERE projekt_id=? AND status='Entwurf bereit' ORDER BY eingang DESC LIMIT 1").bind(pid).first();
    if (z) await linkInRueckfrage(env, pid, z.id).catch(() => {});
    return r;
  }
  if (aktion === "laden" && m === "POST") {
    // Aus der App: ein Stück je Aufruf, der Browser ruft so lange auf, bis alles da ist
    const r = await anhaengeLaden(env, verbinde, 1, { projekt: pid });
    const alle = (await env.DB.prepare("SELECT COUNT(*) AS n FROM agent_anhaenge WHERE projekt_id=? AND status='offen'").bind(pid).first()).n;
    return { ...r, offen: alle };
  }
  if (aktion === "auslesen" && m === "POST") return auslesenUndRechnen(env, verbinde, pid, await agentEinst(env),
    (Array.isArray(body && body.bilder) ? body.bilder : []).filter((b) => b && /^image\/(png|jpeg)$/.test(b.typ) && typeof b.daten === "string").slice(0, 8));
  if (aktion === "plan" && m === "POST") { await planEingegangen(env, pid); return { ok: true }; }
  if (aktion === "ergebnis" && m === "POST") return ergebnisSenden(env, verbinde, pid, body || {});
  if (aktion === "kunde" && m === "PUT") {
    await env.DB.prepare("UPDATE heizlast_projekte SET kunde_mail=? WHERE id=?").bind(String(body.kunde_mail || "").trim().toLowerCase(), pid).run();
    return { ok: true };
  }
  if (aktion === "phase" && m === "PUT") {
    const p = await projekt(env, pid);
    if (!PHASEN[body.phase]) throw new Error("Unbekannte Phase");
    p.daten.agent.phase = body.phase; p.daten.agent.fehlversuche = 0;
    log(p, "Von Hand gesetzt: " + PHASEN[body.phase]);
    await projektSchreiben(env, p);
    return { ok: true };
  }
  return null;
}
