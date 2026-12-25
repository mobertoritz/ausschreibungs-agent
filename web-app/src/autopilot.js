// =====================================================================
//  Autopilot: Mo gibt nur noch frei.
//  Ein Eingang „Freigaben“ für alles, was als Nächstes rausgehen oder entschieden werden muss:
//   Anfrage beantworten (mit Angebot im Anhang) → Zusage/Absage aus der Kundenmail erkennen →
//   Heizlast prüfen → Rechnung (automatisch vorbereitet, nach Lieferung) festschreiben und senden →
//   Zahlungserinnerung / Nachfrage zum Angebot / Bitte um Bewertung.
//  Im Hintergrund (Cron, nur Datenbank, nichts geht nach außen):
//   - Angebots-Entwurf zu jeder passenden neuen Anfrage (Paketpreis aus Projekte → Einstellungen)
//   - Rechnungs-Entwurf, sobald geliefert ist (Heizlast-Ergebnis gesendet oder To-do „… liefern“ abgehakt)
//   - Zahlung eingegangen (Reiter Geld „bezahlt“): Projekt „Bezahlt“, Heizlast-Projekt „Abgeschlossen“
//  Gesendet wird NUR auf Mos Klick „Freigeben und senden“. Die einzige automatische Mail geht an Mo selbst
//  (Morgen-Übersicht, abschaltbar, nur wenn eine Freigabe-Adresse eingetragen ist).
//
//  API (nur nach Login, Aufruf aus ablauf.js):
//   GET  /api/autopilot                 Liste der Freigaben + Einstellungen
//   PUT  /api/autopilot                 Einstellungen speichern
//   POST /api/autopilot/lauf            Hintergrund-Schritt sofort ausführen
//   POST /api/autopilot/ausfuehren      { id, aktion, an, betreff, text }  (Freigabe)
// =====================================================================
import { euro, datumDE, summe, posSumme } from "./beleg-pdf.js";
import { anfrageSenden, postfachEingerichtet, postfachSenden, mailAnMo, regelnLaden, signaturText } from "./anfragen.js";
import { infolisteFuer, infolisteMailAbsatz, infolistePdf } from "./infoliste.js";
import { vorgaengeApi, laden as vorgangLaden, speichern as vorgangSpeichern, belegEinstellungen, zusage, anrede, pdfVon, dateiName, abschlaegeGueltig, angebotFuerKunden, angebotGeaendert, annahmeText, wunschOffen } from "./vorgaenge.js";
import { heizlastZuVorgang, heizlastFuerVorgang, heizlastArchivieren } from "./verknuepfung.js";
import { nachfassenListe, nachfassenEntwurf } from "./nachfassen.js";
import { linkFuer, uploadAbsatz } from "./kundenlink.js";
import { mailIdMerken } from "./agent.js";
import { NutzerFehler } from "./fehler.js";
import { unterlagenOffen, erinnerungEntwurf, erinnerungMerken } from "./unterlagen.js";
import { hinweiseFuer } from "./anliegen.js";
import { fristAbgelaufen, dsgvoLoeschen, FRIST_JAHRE } from "./datenschutz.js";

export const AUTOPILOT_STANDARD = {
  angebot_auto: true,     // zu neuen passenden Anfragen gleich einen Angebots-Entwurf anlegen
  rechnung_auto: true,    // nach der Lieferung gleich den Rechnungs-Entwurf vorbereiten
  zusage_erkennen: true,  // Antworten auf Angebote lesen (Zusage/Absage), Mo bestätigt mit einem Klick
  abschluss_auto: true,   // bezahlt → Projekt „Bezahlt“, Heizlast-Projekt „Abgeschlossen“, To-do erledigt
  morgen_mail: true,      // Mo–Fr morgens eine Mail an Mo: „So viele Freigaben warten“
};
const PAUSE_TAGE = 3;       // „Später“ blendet einen Eintrag so lange aus
const ANFRAGE_MAX_TAGE = 30; // ältere Anfragen bekommen kein automatisches Angebot mehr

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const jetzt = () => new Date().toISOString();
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
// Zeitstempel (Weltzeit) → Tag in Deutschland, sonst stünde kurz nach Mitternacht der Vortag auf der Rechnung
export const tagDE = (x) => (/T.*Z$/.test(String(x)) ? new Date(x).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }) : String(x).slice(0, 10));
const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });
const tageSeit = (iso) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : 0);
const mailOk = (m) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(m || "").trim());
const vApi = (env, verbinde, pfad, m, body) => vorgaengeApi(env, verbinde, pfad.split("?")[0], m, body, new URL("https://app/api" + pfad));
const kundeName = (k) => (k && (k.firma || k.name || k.mail)) || "Kunde";

async function einst(env, k) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(k).first();
  return r ? r.wert : "";
}
const setzeEinst = (env, k, v) => env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(v)).run();

export async function autopilotEinst(env) {
  return { ...AUTOPILOT_STANDARD, ...js(await einst(env, "autopilot"), {}) };
}
async function pausen(env) { return js(await einst(env, "autopilot_pause"), {}); }

// ---------------------------------------------------------------------
//  Antwort des Kunden auf ein Angebot lesen (fester Code, keine KI)
// ---------------------------------------------------------------------
// Nur der neue Teil der Mail (ohne zitierten Verlauf)
export function neuerTeil(text) {
  return String(text || "").replace(/\r\n/g, "\n")
    .split(/\n\s*(?:Am .{5,120}schrieb|On .{5,120}wrote|-{3,}\s*(?:Original|Ursprüngliche)|Von:\s|From:\s)/)[0]
    .split("\n").filter((z) => !/^\s*>/.test(z)).join("\n").trim().slice(0, 1500);
}
const ZUSAGE = /(beauftrag|auftrag\s+(erteil|geben|an\s+sie)|erteile[n]?\s+([a-zäöüß]+\s+){0,3}(den\s+)?auftrag|erteile[n]?\s+(ich|wir|ihnen)?\s*(hiermit\s+)?(den\s+)?auftrag|nehme[n]?\s+(ich|wir)?\s*(das|ihr)\s+angebot\s+an|angebot\s+(an(genommen)?|nehme)|einverstanden|zusage|legen\s+sie\s+(gerne?\s+)?los|können\s+(gerne?\s+)?(loslegen|starten|anfangen)|machen\s+wir\s+so|gerne?\s+so\s+machen|passt\s+(so|für\s+(mich|uns))|bitte\s+(gerne?\s+)?(beginnen|starten|anfangen|loslegen)|\bbitte\s+machen\s+sie\s+(das|es|die)\b|\bgehts?\s+klar\b|\bin\s+auftrag\b)/i;
const ABSAGE = /(kein(en)?\s+(bedarf|interesse|auftrag)|absage|absagen|anderweitig|anderen?\s+(anbieter|planer|büro)|zu\s+teuer|nicht\s+(mehr\s+)?(nötig|notwendig|benötigt|beauftragen|interessiert)|verzichten|hat\s+sich\s+erledigt|leider\s+(doch\s+nicht|anders\s+entschieden|(nicht|kein(e[nmrs]?)?)\s+(beauftrag|zusag|auftrag|bedarf|interesse|in\s+frage))|leider\s+nicht\s*[.!]?$|doch\s+nicht)/i;
// „Einen Energieausweis habe ich leider nicht“, „leider kein Schnitt vorhanden“: Auskunft zu Unterlagen, keine Absage
const UNTERLAGE_SATZ = /energieausweis|schnitt|grundriss|pläne?n?\b|zeichnung|unterlagen|baujahr|dämm|angaben|fotos?\b|fenster|raumh/i;
const KLARE_ABSAGE = /auftrag|absag|bedarf|interesse|teuer|anderweitig|anbieter|entschieden|erledigt|verzicht/i;
// Satz für Satz: ein Treffer zählt nur, wenn er nicht verneint, nicht bedingt und keine Frage ist.
const ABSAGE_SATZ = /(beauftragen\s+(sie|wir|euch|ihr\s+büro)?\s*(doch\s+)?nicht|ander(e[nm]?)?\s+([a-zäöüß-]+\s+){0,2}(beauftragt|genommen|entschieden)|anders\s+entschieden)/i;
const VERNEINT = /\b(nicht|nie|kein(e[nmrs]?)?)\b/i;
const OFFEN = /\b(ob|bevor|sobald|erst\s+wenn|noch\s+nicht)\b/i;          // Entscheidung steht noch aus
const BEDINGT = /\b(wenn|falls|sofern|vorausgesetzt|aber|allerdings|jedoch)\b/i; // Ja mit Haken
export function antwortDeuten(text) {
  const t = neuerTeil(text);
  const saetze = t.split(/(?<=[.!?;])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
  let ja = false, bedingt = false, nein = false;
  for (const satz of saetze) {
    const s = satz.replace(/kein\s+problem|keine\s+frage|nicht\s+nur|nichts\s+dagegen|(frage|rückfrage|thema|punkt|problem)n?\s+(hat|haben)\s+sich\s+(\S+\s+)?erledigt/gi, " ");
    const absage = (ABSAGE.test(s) || ABSAGE_SATZ.test(s)) && !(UNTERLAGE_SATZ.test(s) && !KLARE_ABSAGE.test(s));
    if (absage) { nein = true; continue; }
    if (!ZUSAGE.test(s)) continue;
    if (VERNEINT.test(s) || OFFEN.test(s)) continue;     // „keine Zusage“, „ob wir beauftragen“
    if (BEDINGT.test(s) || satz.includes("?")) { bedingt = true; continue; }
    ja = true;
  }
  if (ja && t.includes("?")) bedingt = true;           // Zusage plus offene Frage → Mo soll draufschauen
  // „Der andere Anbieter ist abgesprungen, können Sie doch noch rechnen?“ ist das Gegenteil einer Absage
  if (nein) return ja || bedingt || /abgesprungen|\bdoch\s+(noch|gerne?|wieder)\b/i.test(t) ? "unklar" : "absage";
  if (ja && !bedingt) return "zusage";
  // „Ja, gerne.“ allein: vermutlich eine Zusage, aber Mo soll es bestätigen
  return ja || bedingt || /^(ja|ok|okay|gerne?|passt|in ordnung)\b[^?\d]{0,25}$/i.test(t.split("\n")[0]) ? "unklar" : "frage";
}
// Absage auch ohne gesendetes Angebot („hat sich erledigt“): nur bei eindeutigen Worten
export function klareAbsage(text) {
  return antwortDeuten(text) === "absage" && neuerTeil(text).split(/(?<=[.!?;])\s+|\n+/).some((s) => KLARE_ABSAGE.test(s) && (ABSAGE.test(s) || ABSAGE_SATZ.test(s)));
}

// ---------------------------------------------------------------------
//  Rechnung vorbereiten (Entwurf aus dem Angebot, ohne Nummer)
// ---------------------------------------------------------------------
export async function rechnungsEntwurf(env, v, { geliefert = heuteISO(), grund = "" } = {}) {
  if (v.rechnung && (v.rechnung.festgeschrieben || (v.rechnung.positionen || []).length)) return false;
  const pos = (v.angebot && v.angebot.positionen) || [];
  if (!pos.length) return false;
  const e = await belegEinstellungen(env);
  const zusageTag = ((v.verlauf || []).find((x) => /^Zusage/.test(String(x[1]))) || [])[0] || "";
  const m = String(zusageTag).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  v.rechnung = {
    datum: "", betreff: v.angebot.betreff || v.titel,
    einleitung: `${anrede(v.kunde)}\n${e.texte.rechnung_einleitung}`,
    positionen: pos.map((p) => ({ ...p })), schluss: e.texte.rechnung_schluss,
    leistung_von: m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "", leistung_bis: tagDE(geliefert),
    vorbereitet: jetzt(),
  };
  await vorgangSpeichern(env, v, `Rechnungs-Entwurf automatisch vorbereitet${grund ? " (" + grund + ")" : ""} – wartet auf deine Freigabe`);
  return true;
}

// Vorgang (Angebot/Rechnung) zu einem Heizlast-Projekt finden, sonst mit Paketpreis anlegen
async function vorgangFuerHeizlast(env, pid) {
  const p = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(pid).first();
  if (!p) throw new NutzerFehler("Heizlast-Projekt nicht gefunden.", 404);
  let v = null;
  if (p.vorgang_id) v = await vorgangLaden(env, p.vorgang_id).catch(() => null);
  if (!v && p.anfrage_id) {
    const r = await env.DB.prepare("SELECT id FROM vorgaenge WHERE anfrage_id=? ORDER BY angelegt DESC LIMIT 1").bind(p.anfrage_id).first();
    if (r) v = await vorgangLaden(env, r.id);
  }
  let neu = false;
  if (!v) {
    // Heizlast ohne Angebot (z. B. SHK-Partner, der per Mail beauftragt hat): Projekt mit Paketpreis anlegen
    const d = js(p.daten, {});
    const ang = (d.agent && d.agent.angaben) || {};
    const r = await vApi(env, null, "/vorgaenge", "POST", { marke: "heizlast", anfrage_id: p.anfrage_id || "",
      titel: ["Heizlastberechnung", p.adresse || ang.ort].filter(Boolean).join(", "),
      kunde: { name: /@/.test(p.kunde || "") ? "" : p.kunde || "", mail: p.kunde_mail || "" } });
    v = r.vorgang; neu = true;
    v.status = "Beauftragt";
    await vorgangSpeichern(env, v, "Automatisch angelegt: Heizlast wurde ohne Angebot geliefert");
    await heizlastFuerVorgang(env, v).catch(() => {});
  }
  if (["Angebot in Arbeit", "Angebot gesendet"].includes(v.status)) { v.status = "Beauftragt"; await vorgangSpeichern(env, v, "Geliefert, also beauftragt"); }
  const g = (js(p.daten, {}).agent || {}).ergebnis_gesendet;
  return { v, neu, geliefert: (g && g.zeit) || heuteISO() };
}

// Heizlast-Projekt geliefert: Rechnungs-Entwurf vorbereiten (erscheint unter Freigaben)
export async function nachLieferung(env, pid) {
  const E = await autopilotEinst(env);
  if (!E.rechnung_auto) return { ok: true, aus: true };
  const { v, neu, geliefert } = await vorgangFuerHeizlast(env, pid);
  const ok = await rechnungsEntwurf(env, v, { geliefert, grund: "Heizlast geliefert" });
  return { ok: true, vorgang_id: v.id, neu, rechnung: ok };
}

// „Rechnung gleich mitschicken“ beim Heizlast-Ergebnis: festschreiben und PDF zurückgeben
export async function rechnungFuerErgebnis(env, pid) {
  let { v } = await vorgangFuerHeizlast(env, pid);
  await rechnungsEntwurf(env, v, { grund: "mit dem Ergebnis" });
  v = await vorgangLaden(env, v.id);
  if (!v.rechnung.festgeschrieben) {
    const e = await belegEinstellungen(env);
    const fehlt = fehltFuerRechnung(e, v);
    if (fehlt.length) throw new NutzerFehler(`Für die Rechnung fehlt noch: ${fehlt.join(", ")}. Ohne Rechnung senden oder erst im Projekt eintragen.`);
    v = (await vApi(env, null, `/vorgang/${encodeURIComponent(v.id)}/festschreiben`, "POST", {})).vorgang;
  }
  const pdf = await pdfVon(env, v, "rechnung");
  return { vorgang_id: v.id, nummer: v.rechnung.nummer, name: dateiName(v, "rechnung"), base64: b64(pdf) };
}
export async function rechnungAlsGesendet(env, vid, an, messageId = "") {
  const v = await vorgangLaden(env, vid);
  v.rechnung.gesendet_am = jetzt(); v.rechnung.gesendet_an = an; v.rechnung.gesendet_wie = "mit dem Heizlast-Ergebnis";
  await vorgangSpeichern(env, v, `Rechnung ${v.rechnung.nummer} mit dem Heizlast-Ergebnis gesendet an ${an}`);
}
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };

// ---------------------------------------------------------------------
//  Hintergrund-Schritt (Cron alle 10 Minuten, nur Datenbank)
// ---------------------------------------------------------------------
export async function autopilotLauf(env) {
  const E = await autopilotEinst(env);
  const erg = { angebote: 0, rechnungen: 0, abgeschlossen: 0 };
  // 1. Angebots-Entwürfe zu neuen Anfragen
  if (E.angebot_auto) {
    const grenze = new Date(Date.now() - ANFRAGE_MAX_TAGE * 864e5).toISOString();
    const l = (await env.DB.prepare(`SELECT a.* FROM anfragen a WHERE a.status='Entwurf bereit' AND a.eingang>? AND a.quelle<>'agent'
        AND NOT EXISTS (SELECT 1 FROM vorgaenge v WHERE v.anfrage_id=a.id) ORDER BY a.eingang LIMIT 5`).bind(grenze).all()).results;
    for (const a of l) {
      const pr = js(a.pruefung, {});
      if (pr.art !== "anfrage" || pr.passt !== "ja") continue;
      // Gehört die Mail zu einem Heizlast-Projekt, zählt nur dessen Angebot, egal in welchem Stand und von welcher Adresse:
      // „Danke, schon überwiesen“ bekommt kein neues Angebot, das zweite Haus eines Heizungsbauers dagegen schon.
      // Ohne Projekt: Gleicher Kunde hat schon etwas Offenes → kein zweites Angebot.
      const da = a.projekt_id
        ? await env.DB.prepare(`SELECT 1 FROM vorgaenge v JOIN heizlast_projekte h ON h.id=? WHERE v.id=h.vorgang_id OR (h.anfrage_id<>'' AND v.anfrage_id=h.anfrage_id)`).bind(a.projekt_id).first()
        : await env.DB.prepare(`SELECT 1 FROM vorgaenge WHERE lower(json_extract(kunde,'$.mail'))=lower(?) AND status IN ('Angebot in Arbeit','Angebot gesendet','Beauftragt')`).bind(a.von_mail || "-").first();
      if (da) continue;
      try {
        const r = await vApi(env, null, "/vorgaenge", "POST", { anfrage_id: a.id });
        r.vorgang.angebot.automatisch = jetzt();
        await vorgangSpeichern(env, r.vorgang, "Angebots-Entwurf automatisch angelegt – wartet auf deine Freigabe");
        erg.angebote++;
      } catch (e) { console.log("Autopilot Angebot:", e.message); }
    }
  }
  // 2. Rechnung nach Lieferung
  if (E.rechnung_auto) {
    // Heizlast geliefert, Rechnung noch leer
    const hl = (await env.DB.prepare(`SELECT h.id FROM heizlast_projekte h WHERE h.status='Geliefert' AND h.geaendert>?
        AND NOT EXISTS (SELECT 1 FROM vorgaenge v WHERE (v.id=h.vorgang_id OR (h.anfrage_id<>'' AND v.anfrage_id=h.anfrage_id))
          AND (json_array_length(json_extract(v.rechnung,'$.positionen'))>0 OR json_extract(v.rechnung,'$.festgeschrieben') IS NOT NULL))
        LIMIT 5`).bind(new Date(Date.now() - 60 * 864e5).toISOString()).all()).results;
    for (const h of hl) {
      try { const r = await nachLieferung(env, h.id); if (r.rechnung) erg.rechnungen++; } catch (e) { console.log("Autopilot Rechnung:", e.message); }
    }
    // Andere Projekte (BIM, Entwässerung): To-do „… liefern“ abgehakt = geliefert
    const bv = (await env.DB.prepare(`SELECT v.id, t.erledigt_am FROM vorgaenge v JOIN aufgaben t ON t.id=v.aufgabe_id
        WHERE v.status='Beauftragt' AND t.erledigt=1 AND (v.rechnung IS NULL OR v.rechnung='{}' OR json_extract(v.rechnung,'$.positionen') IS NULL) LIMIT 5`).all()).results;
    for (const x of bv) {
      try { if (await rechnungsEntwurf(env, await vorgangLaden(env, x.id), { geliefert: x.erledigt_am || heuteISO(), grund: "To-do „liefern“ erledigt" })) erg.rechnungen++; }
      catch (e) { console.log("Autopilot Rechnung:", e.message); }
    }
  }
  // 3. Bezahlt: alles abschließen
  if (E.abschluss_auto) {
    const l = (await env.DB.prepare(`SELECT v.id, b.bezahlt_am FROM vorgaenge v JOIN buchungen b ON b.id=v.buchung_id
        WHERE b.status='bezahlt' AND v.status='Rechnung gestellt'`).all()).results;
    for (const x of l) {
      const v = await vorgangLaden(env, x.id);
      v.status = "Bezahlt";
      const t = jetzt();
      const h = await heizlastZuVorgang(env, v).catch(() => null);
      if (h) await env.DB.prepare("UPDATE heizlast_projekte SET status='Abgeschlossen', geaendert=? WHERE id=? AND status<>'Archiv'").bind(t, h.id).run();
      if (v.aufgabe_id) await env.DB.prepare("UPDATE aufgaben SET erledigt=1, erledigt_am=?, geaendert=? WHERE id=? AND erledigt=0").bind(t.slice(0, 10), t, v.aufgabe_id).run();
      if (v.treffer_id) await env.DB.prepare("UPDATE bearbeitung SET status='Abgeschlossen', geaendert=? WHERE id=?").bind(t, v.treffer_id).run();
      await vorgangSpeichern(env, v, `Zahlung eingegangen${x.bezahlt_am ? " am " + datumDE(x.bezahlt_am) : ""}: Projekt abgeschlossen${h ? ", Heizlast-Projekt abgeschlossen" : ""}`);
      erg.abgeschlossen++;
    }
  }
  return { ok: true, ...erg };
}

// Mo–Fr morgens: eine Mail an Mo selbst, wenn Freigaben warten (einmal am Tag)
export async function autopilotMorgen(env, verbinde) {
  const E = await autopilotEinst(env);
  if (!E.morgen_mail || !(await einst(env, "freigabe_an")).trim() || !postfachEingerichtet(env, "heizlast")) return { ok: false, grund: "aus" };
  const tag = heuteISO();
  if ((await einst(env, "autopilot_morgen_tag")) === tag) return { ok: false, grund: "heute schon" };
  await autopilotLauf(env).catch(() => {});
  const { schritte } = await freigabenListe(env);
  await setzeEinst(env, "autopilot_morgen_tag", tag);
  if (!schritte.length) return { ok: true, anzahl: 0 };
  const geld = schritte.filter((s) => s.betrag && ["rechnung", "erinnerung"].includes(s.art)).reduce((n, s) => n + s.betrag, 0);
  const text = `Guten Morgen,\n\nim Auftragsmanager warten ${schritte.length} Freigabe${schritte.length > 1 ? "n" : ""} auf dich${geld ? ` (darin ${euro(geld)} Rechnungen/Erinnerungen)` : ""}:\n\n`
    + schritte.slice(0, 15).map((s) => `- ${s.titel}: ${s.kunde}${s.betrag ? " · " + euro(s.betrag) : ""}`).join("\n")
    + `${schritte.length > 15 ? `\n… und ${schritte.length - 15} weitere` : ""}\n\nAlles ist vorbereitet. Öffne Übersicht → Freigaben und klick dich durch. Ohne deinen Klick geht nichts an Kunden raus.`;
  await mailAnMo(env, verbinde, `${schritte.length} Freigabe${schritte.length > 1 ? "n" : ""} warten`, text);
  return { ok: true, anzahl: schritte.length };
}

// ---------------------------------------------------------------------
//  Liste der Freigaben
// ---------------------------------------------------------------------
const PRIO = { zusage: 1, bestaetigung: 2, rechnung: 2, beleg: 2, erinnerung: 3, anfrage_angebot: 4, heizlast: 5, anfrage: 6, angebot: 7, unterlagen: 7, nachfassen: 8, bewertung: 9, loeschfrist: 10 };

async function signatur(env, marke) { return signaturText(env, await regelnLaden(env, marke === "bim" ? "bim" : "heizlast")); }

// Angebots-Absatz für die Antwort auf die Anfrage (vor den Gruß gesetzt)
async function angebotAbsatz(env, v, entwurf = "") {
  const a = v.angebot;
  let link = "";
  try { const l = await linkFuer(env, "vorgang", v.id); if (l.aktiv) link = l.url; } catch (e) { /* ohne Link */ }
  // Infoliste (src/infoliste.js): Fragt die Antwort schon nach Unterlagen (Liste mit „- “), nur kurz auf das PDF verweisen
  const il = await infolisteFuer(env, v).catch(() => null);
  let liste = infolisteMailAbsatz(il);
  if (liste && /^\s*-\s+\S/m.test(entwurf)) liste = infolistePdf(il) ? "Im Angebot finden Sie auf der letzten Seite noch einmal die Liste, was ich für die Bearbeitung brauche." : "";
  return `Mein Angebot ${a.nummer} über ${euro(summe(a.positionen))} (Kleinunternehmer, ohne Umsatzsteuer) finden Sie im Anhang.`
    + ` ${annahmeText(v, link)}${liste ? "\n\n" + liste : ""}`;
}
export function vorGruss(text, absatz) {
  // Das Angebot hängt an: Ankündigungen wie „… schicke Ihnen kurzfristig ein verbindliches Angebot“ passen dann nicht mehr
  const t = String(text || "").replace(/\s+$/, "").replace(/[ \t]*Ich prüfe alles und (?:schicke Ihnen kurzfristig ein|melde mich kurzfristig mit einem)(?: verbindliche[ns]?)? Angebot\.\n*/, "\n\n").replace(/\n{3,}/g, "\n\n");
  const m = t.match(/\n\s*\n(?=(Viele Grüße|Mit freundlichen Grüßen|Freundliche Grüße|Beste Grüße|Herzliche Grüße|Gruß|Grüße)\b)/i);
  if (m) return t.slice(0, m.index) + "\n\n" + absatz + t.slice(m.index);
  return t + "\n\n" + absatz;
}

function fehltFuerRechnung(e, v) {
  return [!e.absender.steuernummer && "Steuernummer", !e.absender.iban && "IBAN",
    !(v.kunde.name || v.kunde.firma) && "Kundenname", !(v.kunde.strasse && v.kunde.ort) && "Anschrift des Kunden"].filter(Boolean);
}

export async function freigabenListe(env) {
  const E = await autopilotEinst(env);
  const pause = await pausen(env);
  const heute = heuteISO();
  const e = await belegEinstellungen(env);
  const pf = { heizlast: postfachEingerichtet(env, "heizlast"), bim: postfachEingerichtet(env, "bim") };
  const vorgaenge = (await env.DB.prepare(`SELECT v.*, b.status AS zahlung FROM vorgaenge v LEFT JOIN buchungen b ON b.id=v.buchung_id
      WHERE v.status NOT IN ('Bezahlt','Abgelehnt') ORDER BY v.geaendert DESC LIMIT 500`).all()).results
    .map((r) => ({ ...r, kunde: js(r.kunde, {}), angebot: js(r.angebot, {}), rechnung: js(r.rechnung, {}), verlauf: js(r.verlauf, []) }));
  const anfragen = (await env.DB.prepare(`SELECT * FROM anfragen WHERE status IN ('Entwurf bereit','Neu') AND quelle<>'agent'
      AND eingang>? ORDER BY eingang DESC LIMIT 200`).bind(new Date(Date.now() - 60 * 864e5).toISOString()).all()).results;
  // Zu welchem Vorgang gehört welches Heizlast-Projekt?
  const hlAlle = (await env.DB.prepare("SELECT id, status, vorgang_id, anfrage_id FROM heizlast_projekte ORDER BY geaendert DESC LIMIT 1000").all().catch(() => ({ results: [] }))).results;
  for (const v of vorgaenge) v.heizlast_ids = hlAlle.filter((p) => p.vorgang_id === v.id || (!p.vorgang_id && p.anfrage_id && p.anfrage_id === v.anfrage_id)).map((p) => p.id);
  const projektStatus = new Map(hlAlle.map((p) => [p.id, p.status]));
  const schritte = [];
  const dazu = (s) => { if (!(pause[s.id] && pause[s.id] > heute)) schritte.push({ prio: PRIO[s.art] || 9, ...s }); };
  const verbraucht = new Set(); // Anfragen, die schon in einem anderen Schritt stecken

  // Kunde hat über den Kunden-Link gesagt, dass er beauftragen möchte: Mo prüft und bestätigt
  for (const v of vorgaenge.filter(wunschOffen)) {
    const w = v.angebot.wunsch;
    dazu({ id: `zusage:${v.id}`, art: "zusage", marke: v.marke, vorgang_id: v.id, kunde: kundeName(v.kunde), betrag: w.summe, titel: "Kunde möchte beauftragen",
      text: `${w.name} möchte Angebot ${w.nummer} beauftragen${w.zusatz.length ? `, dazu ${w.zusatz.map((p) => p.text).join(", ")}` : ""}.${w.sofort ? " Du sollst schon vor Ablauf der Widerrufsfrist beginnen." : ""}`,
      zitat: w.nachricht, deutung: "zusage", folge: "Bis du bestätigst, gilt noch nichts.",
      aktionen: [["oeffnen", "Prüfen und bestätigen", 1], ["absage", "Absagen"]] });
  }

  // Zusage/Absage: Kundenmail nach dem gesendeten Angebot
  for (const v of vorgaenge.filter((x) => x.status === "Angebot gesendet" && !x.angebot.wunsch && x.angebot.gesendet_am && x.kunde.mail)) {
    if (!E.zusage_erkennen) break;
    // Alle Mails seit dem Angebot, auch von der Partnerin und auch schon abgehakte: Eine Zusage darf nicht verloren gehen,
    // nur weil der Kunde danach noch die Pläne schickt. Die neueste klare Aussage zählt.
    const antworten = (await env.DB.prepare(`SELECT * FROM anfragen WHERE quelle<>'agent' AND status<>'Aussortiert' AND eingang>?
        AND (lower(von_mail)=? OR projekt_id IN (SELECT id FROM heizlast_projekte WHERE vorgang_id=? OR (anfrage_id<>'' AND anfrage_id=?)))
        ORDER BY eingang DESC LIMIT 20`).bind(v.angebot.gesendet_am, String(v.kunde.mail).toLowerCase(), v.id, v.anfrage_id || "-").all()).results;
    const offenJetzt = (x) => ["Entwurf bereit", "Neu"].includes(x.status);
    const treffer = antworten.map((x) => ({ a: x, d: antwortDeuten(x.text) }))
      .find(({ a: x, d: y }) => y !== "frage" && (y !== "unklar" || offenJetzt(x)) && !(pause[`zusage:${v.id}:${x.id}`] > heute));
    if (!treffer) continue; // normale Rückfrage: bleibt als Anfrage-Antwort in der Liste
    const { a, d } = treffer;
    // Bei „unklar“ bleibt der normale Antwort-Entwurf zusätzlich sichtbar, ebenso Mails, die nach der Zusage kamen
    if (d !== "unklar") antworten.filter((x) => x.eingang <= a.eingang).forEach((x) => verbraucht.add(x.id));
    dazu({ id: `zusage:${v.id}:${a.id}`, art: "zusage", marke: v.marke, vorgang_id: v.id, anfrage_id: a.id, kunde: kundeName(v.kunde), betrag: summe(angebotFuerKunden(v.angebot).positionen),
      titel: d === "zusage" ? "Zusage erkannt" : d === "absage" ? "Absage erkannt" : "Antwort auf Angebot",
      text: `${kundeName(v.kunde)} hat auf Angebot ${angebotFuerKunden(v.angebot).nummer} geantwortet (${zeitKurz(a.eingang)}):`,
      zitat: neuerTeil(a.text).slice(0, 600), deutung: d,
      folge: d === "absage" ? "„Absage bestätigen“ setzt das Projekt auf Abgelehnt." : "„Zusage bestätigen“ vergibt die Projektnummer, legt To-do, Drive-Ordner und Heizlast-Projekt an. Es geht keine Mail raus.",
      aktionen: d === "absage" ? [["absage", "Absage bestätigen", 1], ["zusage", "Doch Zusage"], ["nie", "Weder noch"], ["oeffnen", "Projekt öffnen"]]
        // Mit Zusatzleistungen im Angebot muss Mo wählen, welche der Kunde möchte
        : [(angebotFuerKunden(v.angebot).zusatz || []).length ? ["oeffnen", "Prüfen und bestätigen", 1] : ["zusage", "Zusage bestätigen", 1], ["absage", "Ist eine Absage"], ["nie", "Weder noch"], ["oeffnen", "Projekt öffnen"]] });
  }

  // „Hat sich erledigt“, bevor ein Angebot raus ist: abschließen statt weiter nach Unterlagen fragen
  for (const a of anfragen.filter((x) => x.projekt_id && x.postfach !== "bim" && x.status === "Entwurf bereit" && !verbraucht.has(x.id) && !(pause[`zusage:${x.id}`] > heute) && klareAbsage(x.text))) {
    const p = await env.DB.prepare("SELECT id, status, vorgang_id, anfrage_id FROM heizlast_projekte WHERE id=?").bind(a.projekt_id).first();
    const v = p && vorgaenge.find((x) => x.id === p.vorgang_id || (p.anfrage_id && x.anfrage_id === p.anfrage_id));
    if (!p || ["Geliefert", "Abgeschlossen", "Archiv"].includes(p.status) || (v && v.status !== "Angebot in Arbeit")) continue;
    verbraucht.add(a.id);
    if (v) verbraucht.add("v:" + v.id);
    dazu({ id: `zusage:${a.id}`, art: "zusage", marke: "heizlast", vorgang_id: v ? v.id : "", heizlast_id: p.id, anfrage_id: a.id, kunde: a.von_name || a.von_mail, postfach_ok: pf.heizlast,
      titel: "Absage erkannt", text: `${a.von_name || a.von_mail} hat die Anfrage zurückgezogen (${zeitKurz(a.eingang)}):`, zitat: neuerTeil(a.text).slice(0, 600), deutung: "absage",
      folge: "Beides legt das Heizlast-Projekt ins Archiv. Mit der Mail bedankst du dich kurz.",
      mail: { an: a.von_mail, betreff: a.entwurf_betreff || "Re: " + a.betreff, text: a.entwurf_text, anhang: [] },
      aktionen: [["senden", "Kurz antworten und abschließen", 1], ["absage", "Ohne Antwort abschließen"], ["nie", "Ist keine Absage"], ["oeffnen", "Projekt öffnen"]] });
  }

  // Hinweise aus offenen Mails des Kunden (Storno, Reklamation, „schon bezahlt“ …) stehen auch an den anderen Schritten desselben Projekts
  const lage = (v) => ({ beauftragt: !!v && ["Beauftragt", "Rechnung gestellt"].includes(v.status), geliefert: !!v && (!!(v.rechnung || {}).positionen || v.status === "Rechnung gestellt") });
  const vorgangZu = (a) => vorgaenge.find((v) => (v.heizlast_ids || []).includes(a.projekt_id)) || vorgaenge.find((v) => v.anfrage_id === a.id);
  const lageMail = (a) => {
    const v = vorgangZu(a), p = projektStatus.get(a.projekt_id) || "";
    const fertig = ["Geliefert", "Abgeschlossen"].includes(p);
    return { beauftragt: fertig || lage(v).beauftragt, geliefert: fertig };
  };
  const warnungenZu = (v) => {
    const l = anfragen.filter((a) => a.projekt_id && (v.heizlast_ids || []).includes(a.projekt_id)).flatMap((a) => hinweiseFuer(a.text, lage(v)).filter((h) => ["storno", "beschwerde", "aenderung", "bezahlt", "rechnung"].includes(h.id)).map((h) => `${zeitKurz(a.eingang)}: ${h.text}`));
    return [...new Set(l)];
  };

  // Anfragen mit Antwort-Entwurf (mit Angebot im Anhang, wenn eins vorbereitet ist)
  for (const a of anfragen.filter((x) => x.status === "Entwurf bereit" && !verbraucht.has(x.id) && String(x.entwurf_text || "").trim())) {
    const pr = js(a.pruefung, {});
    if (["werbung"].includes(pr.art)) continue;
    const k = a.postfach === "bim" ? "bim" : "heizlast";
    // Hat der Kunde vor dem Angebot noch einmal geschrieben, kommt das Angebot mit der Antwort auf die neueste Mail (eine Mail statt zwei)
    const v = vorgaenge.find((x) => x.anfrage_id === a.id && x.status === "Angebot in Arbeit")
      || (a.projekt_id && !(pr.fragen || []).length && vorgaenge.find((x) => x.heizlast_ids.includes(a.projekt_id) && x.status === "Angebot in Arbeit" && !verbraucht.has("v:" + x.id) && !anfragen.some((y) => y.id === x.anfrage_id && y.status === "Entwurf bereit")));
    const basis = { marke: k, anfrage_id: a.id, kunde: a.von_name || a.von_mail, postfach_ok: pf[k],
      zusammenfassung: pr.zusammenfassung || "", passt: pr.passt || "", fehlt_unterlagen: pr.fehlt || [],
      warnung: [...(/kam nicht an/.test(a.fehler || "") ? [a.fehler] : []), ...(k === "heizlast" ? hinweiseFuer(a.text, a.projekt_id ? lageMail(a) : {}) : []).map((h) => h.text)] };
    if (v) {
      verbraucht.add("v:" + v.id);
      const betrag = summe(v.angebot.positionen);
      dazu({ ...basis, id: `anfrage:${a.id}`, art: "anfrage_angebot", vorgang_id: v.id, betrag,
        titel: "Anfrage beantworten + Angebot", text: `Antwort auf „${a.betreff || "Anfrage"}“ mit Angebot ${v.angebot.nummer} als PDF im Anhang.`,
        fehlt: betrag ? [] : ["Preis im Angebot"],
        mail: { an: a.von_mail, betreff: a.entwurf_betreff || "Re: " + a.betreff, text: ["Mein Angebot", "Mein verbindliches Angebot"].some((x) => a.entwurf_text.includes(`${x} ${v.angebot.nummer} `)) ? a.entwurf_text : vorGruss(a.entwurf_text, await angebotAbsatz(env, v, a.entwurf_text)), anhang: [`Angebot ${v.angebot.nummer}.pdf`] },
        aktionen: [["senden", "Freigeben und senden", 1], ["nur_antwort", "Nur Antwort, ohne Angebot"], ["oeffnen", "Angebot bearbeiten"], ["spaeter", "Später"]] });
    } else {
      dazu({ ...basis, id: `anfrage:${a.id}`, art: "anfrage", titel: pr.passt === "nein" ? "Anfrage passt nicht – Antwort?" : "Anfrage beantworten",
        text: `Antwort auf „${a.betreff || "Anfrage"}“${pr.passt === "unklar" ? " (KI unsicher, bitte lesen)" : ""}.`,
        mail: { an: a.von_mail, betreff: a.entwurf_betreff || "Re: " + a.betreff, text: a.entwurf_text, anhang: [] },
        aktionen: [["senden", "Freigeben und senden", 1], ...(vorgangZu(a) || ["Geliefert", "Abgeschlossen"].includes(projektStatus.get(a.projekt_id)) ? [["erledigt", "Keine Antwort nötig"]] : [["angebot", "Angebot dazu erstellen"]]), ["oeffnen", "In Anfragen öffnen"], ["spaeter", "Später"]] });
    }
  }

  for (const v of vorgaenge) {
    const k = v.marke === "bim" ? "bim" : "heizlast";
    const basis = { marke: k, vorgang_id: v.id, kunde: kundeName(v.kunde), postfach_ok: pf[k], warnung: warnungenZu(v) };
    // Angebot fertig, aber nicht gesendet (und nicht schon oben mit der Anfrage)
    const geaendert = v.status === "Angebot gesendet" && angebotGeaendert(v.angebot);
    if ((v.status === "Angebot in Arbeit" || geaendert) && !verbraucht.has("v:" + v.id) && (v.angebot.positionen || []).length) {
      const betrag = summe(v.angebot.positionen);
      const m = await mailVorschlagLeicht(env, v, "angebot");
      dazu({ ...basis, id: `angebot:${v.id}`, art: "angebot", betrag, titel: geaendert ? "Geändertes Angebot senden" : "Angebot senden",
        text: `Angebot ${v.angebot.nummer}: ${v.titel}${geaendert ? `. Der Kunde hat bisher nur ${v.angebot.gesendet_stand.nummer}.` : ""}`,
        fehlt: [!betrag && "Preis", !mailOk(v.kunde.mail) && "Mail-Adresse des Kunden"].filter(Boolean),
        mail: { ...m, anhang: [`Angebot ${v.angebot.nummer}.pdf`] }, aktionen: [["senden", "Freigeben und senden", 1], ["oeffnen", "Angebot bearbeiten"], ["spaeter", "Später"]] });
    }
    // Nach der Zusage: kurze Auftragsbestätigung (mit Upload-Link, falls noch Unterlagen fehlen)
    if (v.status === "Beauftragt" && !v.angebot.bestaetigt_am && mailOk(v.kunde.mail) && !(v.rechnung.positionen || []).length) {
      const z = (v.verlauf || []).find((x) => /^Zusage/.test(String(x[1])));
      if (z && tageSeit(v.geaendert) <= 14) {
        const m = await bestaetigungEntwurf(env, v);
        dazu({ ...basis, id: `bestaetigung:${v.id}`, art: "bestaetigung", betrag: summe(v.angebot.positionen), titel: "Auftrag bestätigen",
          text: `Projekt ${v.projekt_nr}: kurze Bestätigung an ${kundeName(v.kunde)}${m.upload ? ", mit der Liste der fehlenden Unterlagen" : ""}.`,
          mail: { an: v.kunde.mail, betreff: m.betreff, text: m.text, anhang: [] },
          aktionen: [["senden", "Freigeben und senden", 1], ["nie", "Nicht nötig"], ["oeffnen", "Projekt öffnen"]] });
      }
    }
    // Rechnung: Entwurf liegt bereit (nach Lieferung) oder festgeschrieben, aber noch nicht gesendet
    const r = v.rechnung || {};
    if ((r.positionen || []).length && !r.gesendet_am && ["Beauftragt", "Rechnung gestellt", "Angebot gesendet", "Angebot in Arbeit"].includes(v.status)) {
      // Entwurf einer Schlussrechnung: Abschläge werden beim Festschreiben abgezogen
      const betrag = summe(r.positionen) - (r.festgeschrieben ? 0 : abschlaegeGueltig(r).reduce((s, a) => s + summe(a.positionen), 0));
      const fehlt = r.festgeschrieben ? [] : fehltFuerRechnung(e, v);
      if (!mailOk(v.kunde.mail)) fehlt.push("Mail-Adresse des Kunden");
      if (!betrag) fehlt.push("Betrag");
      const m = await mailVorschlagLeicht(env, v, "rechnung");
      dazu({ ...basis, id: `rechnung:${v.id}`, art: "rechnung", betrag, titel: r.festgeschrieben ? "Rechnung senden" : "Rechnung stellen",
        text: `${r.festgeschrieben ? "Rechnung " + r.nummer : "Rechnung (Entwurf)"} zu ${v.projekt_nr ? "Projekt " + v.projekt_nr : v.titel}${r.leistung_bis ? ", geliefert " + datumDE(r.leistung_bis) : ""}.`,
        folge: r.festgeschrieben ? "" : `„Freigeben und senden“ vergibt die nächste Rechnungsnummer (RE-${e.jahr}-${String(e.naechste.rechnung).padStart(3, "0")}), bucht sie im Reiter Geld und sendet sie als PDF. Danach ist sie nicht mehr änderbar.`,
        fehlt, mail: { ...m, anhang: [`Rechnung ${r.nummer || "RE-…"}.pdf`] },
        aktionen: [["senden", r.festgeschrieben ? "Freigeben und senden" : "Festschreiben und senden", 1], ["oeffnen", "Rechnung bearbeiten"], ["spaeter", "Später"]] });
    }
  }

  // Abschlags- und Stornorechnungen, die der Kunde noch nicht hat
  for (const v of vorgaenge) {
    const k = v.marke === "bim" ? "bim" : "heizlast", r = v.rechnung || {};
    const l = [...(r.abschlaege || []).filter((a) => !a.storno && !a.gesendet_am && tageSeit(a.festgeschrieben) <= 60),
      ...[...(r.frueher || []), ...(r.abschlaege || [])].filter((f) => f.storno && f.gesendet_am && !f.storno.gesendet_am && tageSeit(f.storno.festgeschrieben) <= 60).map((f) => f.storno)];
    for (const b of l) {
      const m = await vApi(env, null, `/vorgang/${encodeURIComponent(v.id)}/mail?art=rechnung&nr=${encodeURIComponent(b.nummer)}`, "GET").catch(() => null);
      if (!m) continue;
      dazu({ id: `beleg:${v.id}:${b.nummer}`, art: "beleg", marke: k, vorgang_id: v.id, kunde: kundeName(v.kunde), postfach_ok: pf[k], betrag: summe(b.positionen),
        titel: b.storno_von ? "Stornorechnung senden" : "Abschlagsrechnung senden", text: `${b.betreff || b.nummer}.`, fehlt: mailOk(v.kunde.mail) ? [] : ["Mail-Adresse des Kunden"],
        mail: { an: m.an, betreff: m.betreff, text: m.text, anhang: [m.datei] },
        aktionen: [["senden", "Freigeben und senden", 1], ["nie", "Nicht nötig"], ["oeffnen", "Projekt öffnen"], ["spaeter", "Später"]] });
    }
  }

  // Heizlast: Ergebnis liegt zur Prüfung bereit (Prüfen braucht Mos Blick in die Räume)
  const hl = (await env.DB.prepare(`SELECT id, name, kunde, adresse, daten, status FROM heizlast_projekte WHERE status NOT IN ('Geliefert','Abgeschlossen','Archiv')
      ORDER BY geaendert DESC LIMIT 200`).all()).results;
  for (const p of hl) {
    const ag = js(p.daten, {}).agent || {};
    // Alles da, aber das Auslesen klappt nicht (Plan als DWG/HEIC, unlesbar, KI nicht erreichbar): sonst bliebe das Projekt still liegen
    if (ag.phase === "bereit" && (ag.fehlversuche || 0) >= 2 && !(js(p.daten, {}).raeume || []).length) {
      dazu({ id: `heizlast:${p.id}:lesen`, art: "heizlast", marke: "heizlast", heizlast_id: p.id, kunde: p.kunde || p.name, titel: "Plan konnte nicht ausgelesen werden",
        text: `${p.name}: ${ag.lesefehler || "Das automatische Auslesen hat nicht geklappt."}`, folge: "Im Projekt kannst du einen anderen Plan hochladen, neu auslesen oder die Räume von Hand anlegen.",
        aktionen: [["oeffnen", "Projekt öffnen", 1], ["spaeter", "Später"]] });
      continue;
    }
    if (ag.phase !== "ergebnis_pruefen") continue;
    const v = vorgaenge.find((x) => x.heizlast_ids.includes(p.id));
    const ohneAuftrag = v && ["Angebot in Arbeit", "Angebot gesendet"].includes(v.status);
    const raeume = js(p.daten, {}).raeume || [];
    const offen = raeume.filter((x) => !x.geprueft).length;
    dazu({ id: `heizlast:${p.id}`, art: "heizlast", marke: "heizlast", heizlast_id: p.id, kunde: p.kunde || p.name, titel: ohneAuftrag ? "Heizlast liegt bereit, Auftrag fehlt noch" : "Heizlast prüfen und senden",
      prio: ohneAuftrag ? 8 : PRIO.heizlast, warnung: [...(ohneAuftrag ? ["Der Kunde hat noch nicht zugesagt. Das Ergebnis erst nach der Zusage senden."] : []), ...(ag.neu ? [ag.neu.text] : []), ...(v ? warnungenZu(v) : [])],
      text: `${p.name}: die KI hat ausgelesen und gerechnet.${raeume.length ? ` ${raeume.length - offen} von ${raeume.length} Räumen geprüft.` : ""}`,
      folge: "Öffnet das Projekt. Dort „Ergebnis an Kunden“: Bericht und Excel, auf Wunsch mit Rechnung in derselben Mail.",
      aktionen: [["oeffnen", "Prüfen", 1], ["spaeter", "Später"]] });
  }

  // Nachfassen (Angebote ohne Antwort, überfällige Rechnungen, Bewertung)
  const nf = await nachfassenListe(env).catch(() => ({ angebote: [], rechnungen: [], bewertungen: [] }));
  for (const x of nf.rechnungen) {
    const vx = vorgaenge.find((v) => v.id === x.vorgang_id);
    const warnung = vx ? warnungenZu(vx) : [];
    // Kunde hat gerade geschrieben, dass er bezahlt hat: ein paar Tage auf den Zahlungseingang warten statt weiter zu mahnen
    const bezahltMail = vx && (await env.DB.prepare(`SELECT eingang, text FROM anfragen WHERE quelle<>'agent' AND status<>'Aussortiert' AND eingang>? AND (lower(von_mail)=? OR projekt_id IN (${vx.heizlast_ids.map(() => "?").join(",") || "''"})) ORDER BY eingang DESC LIMIT 10`)
      .bind(vx.rechnung.gesendet_am || vx.rechnung.festgeschrieben || "", String(vx.kunde.mail || "-").toLowerCase(), ...vx.heizlast_ids).all()).results.find((a) => hinweiseFuer(a.text, { geliefert: true }).some((h) => h.id === "bezahlt"));
    if (bezahltMail && tageSeit(bezahltMail.eingang) < 5) continue;
    if (bezahltMail && !warnung.length) warnung.push(`${zeitKurz(bezahltMail.eingang)}: Kunde schrieb, dass er schon bezahlt hat. Bitte Konto prüfen, bevor du erinnerst.`);
    const m = await nachfassenEntwurf(env, { art: "rechnung", id: x.vorgang_id, stufe: x.stufe }).catch(() => null);
    if (!m) continue;
    dazu({ id: `erinnerung:${x.vorgang_id}:${x.stufe}`, art: "erinnerung", marke: x.marke, vorgang_id: x.vorgang_id, kunde: x.kunde, betrag: x.betrag, stufe: x.stufe,
      postfach_ok: m.postfach_ok, titel: x.stufe >= 3 ? "Mahnung" : x.stufe === 2 ? "Zweite Zahlungserinnerung" : "Zahlungserinnerung",
      text: `Rechnung ${x.nummer} über ${euro(x.betrag)} ist seit ${x.tage_ueber} Tagen fällig.${x.letzte_stufe >= 3 ? " Eine Mahnung hast du schon geschickt." : ""}`, warnung,
      folge: x.letzte_stufe >= 3 ? "Hilft auch ein Anruf nicht, ist der nächste Schritt ein gerichtlicher Mahnbescheid (online-mahnantrag.de). Schon bezahlt? Dann „Ist bezahlt“." : "Schon bezahlt? Dann „Ist bezahlt“: Buchung im Reiter Geld, Projekt wird abgeschlossen.",
      mail: { an: m.an, betreff: m.betreff, text: m.text, anhang: [`Rechnung ${x.nummer}.pdf`] },
      aktionen: [["senden", "Freigeben und senden", 1], ["bezahlt", "Ist bezahlt"], ["oeffnen", "Projekt öffnen"], ["spaeter", "Später"]] });
  }
  for (const x of nf.angebote) {
    const m = await nachfassenEntwurf(env, { art: "angebot", id: x.vorgang_id }).catch(() => null);
    if (!m) continue;
    dazu({ id: `nachfassen:${x.vorgang_id}:${x.erinnert}`, art: "nachfassen", marke: x.marke, vorgang_id: x.vorgang_id, kunde: x.kunde, betrag: x.betrag,
      postfach_ok: m.postfach_ok, titel: "Beim Angebot nachfragen", text: `Angebot ${x.nummer} ist seit ${x.seit_tage} Tagen ohne Antwort${x.erinnert ? `, schon ${x.erinnert}× nachgefragt` : ""}.`,
      mail: { an: m.an, betreff: m.betreff, text: m.text, anhang: [`Angebot ${x.nummer}.pdf`] },
      aktionen: [["senden", "Freigeben und senden", 1], ["zusage", "Hat zugesagt"], ["absage", "Hat abgesagt"], ["spaeter", "Später"]] });
  }
  // Fehlende Unterlagen: nach der Rückfrage nachhaken, wenn der Kunde nichts geschickt hat (src/unterlagen.js)
  for (const x of await unterlagenOffen(env).catch(() => [])) {
    const m = await erinnerungEntwurf(env, x).catch(() => null);
    if (!m) continue;
    dazu({ id: `unterlagen:${x.anfrage_id}:${x.schon}`, art: "unterlagen", marke: x.postfach, anfrage_id: x.anfrage_id, heizlast_id: x.projekt_id || "",
      kunde: x.name || x.an, postfach_ok: pf[x.postfach], titel: x.schon ? "Noch einmal an Unterlagen erinnern" : "Fehlende Unterlagen nachfordern",
      text: `Seit ${x.seit_tage} Tagen keine Antwort auf die Rückfrage${x.schon ? `, schon ${x.schon}× erinnert` : ""}. Es fehlt noch: ${x.fehlt.join("; ")}.`,
      folge: "Schickt der Kunde etwas, verschwindet dieser Schritt von selbst. Höchstens zwei Erinnerungen.",
      mail: { an: m.an, betreff: m.betreff, text: m.text, anhang: [] },
      aktionen: [["senden", "Freigeben und senden", 1], ["nie", "Nicht mehr erinnern"], ["oeffnen", "Anfrage öffnen"], ["spaeter", "Später"]] });
  }
  if (nf.bewertung_link) for (const x of nf.bewertungen) {
    const m = await nachfassenEntwurf(env, { art: "bewertung", id: x.vorgang_id }).catch(() => null);
    if (!m) continue;
    dazu({ id: `bewertung:${x.vorgang_id}`, art: "bewertung", marke: x.marke, vorgang_id: x.vorgang_id, kunde: x.kunde, postfach_ok: m.postfach_ok,
      titel: "Um Bewertung bitten", text: `Rechnung ${x.nummer} ist bezahlt. Jetzt ist der beste Moment für eine Bewertung.`,
      mail: { an: m.an, betreff: m.betreff, text: m.text, anhang: [] }, aktionen: [["senden", "Freigeben und senden", 1], ["nie", "Nicht fragen"], ["spaeter", "Später"]] });
  }
  // Speicherfrist (DSGVO): alte Anfragen ohne Auftrag als Löschvorschlag, gelöscht wird nur auf Klick
  const alt = await fristAbgelaufen(env).catch(() => []);
  if (alt.length) dazu({ id: `loeschfrist:${alt.length}:${alt[alt.length - 1].id}`, art: "loeschfrist", kunde: `${alt.length} Anfrage${alt.length > 1 ? "n" : ""}`,
    titel: "Alte Anfragen löschen (Speicherfrist)", text: `${alt.length} Anfrage${alt.length > 1 ? "n" : ""} ohne Auftrag ${alt.length > 1 ? "sind" : "ist"} älter als ${FRIST_JAHRE} Jahre, z. B. ${alt.slice(0, 3).map((a) => a.von_name || a.von_mail).filter(Boolean).join(", ")}.`,
    folge: "Personendaten nur so lange speichern, wie sie gebraucht werden (DSGVO). Anfragen mit Auftrag bleiben.",
    aktionen: [["loeschen", "Endgültig löschen", 1], ["liste", "Liste ansehen"], ["spaeter", "Später"]] });
  schritte.sort((a, b) => a.prio - b.prio);
  return { schritte, einstellungen: E, standard: AUTOPILOT_STANDARD, postfaecher: pf, pausiert: Object.values(pause).filter((d) => d > heute).length };
}
const zeitKurz = (iso) => (iso ? new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

// Auftragsbestätigung nach der Zusage (nur Entwurf)
async function bestaetigungEntwurf(env, v) {
  const sig = await signatur(env, v.marke);
  let upload = "";
  if (v.marke === "heizlast") {
    const h = await heizlastZuVorgang(env, v).catch(() => null);
    const ag = h ? (js(h.daten, {}).agent || {}) : {};
    if (h && (ag.fehlt || []).length) {
      const absatz = await uploadAbsatz(env, h.id).catch(() => "");
      // Auch ohne Kunden-Link gehört die Liste in die Bestätigung
      upload = `Damit ich starten kann, fehlt mir noch:\n${ag.fehlt.map((f) => "- " + f).join("\n")}\n\n${absatz || "Am einfachsten schicken Sie alles als Antwort auf diese Mail. Was Sie nicht wissen, ist kein Problem: Dann treffe ich begründete Annahmen."}`;
    }
  }
  const dauer = v.marke === "heizlast" ? "Die Berechnung liegt etwa 48 Stunden nach Eingang der vollständigen Unterlagen vor." : (v.frist ? `Als Termin habe ich den ${datumDE(v.frist)} eingeplant.` : "");
  return { upload: !!upload, betreff: `Auftragsbestätigung ${v.projekt_nr}: ${v.angebot.betreff || v.titel}`.slice(0, 180),
    text: `${anrede(v.kunde)}\n\nvielen Dank für Ihren Auftrag. Hiermit bestätige ich ihn auf Grundlage meines Angebots ${(v.angebot.gesendet_stand || v.angebot).nummer || ""}. Ihre Projektnummer ist ${v.projekt_nr}.\n\nVereinbart ist:\n${(v.angebot.positionen || []).map((p) => `- ${String(p.text).split("\n")[0]}: ${euro(posSumme(p))}`).join("\n")}\nGesamt: ${euro(summe(v.angebot.positionen))} (Kleinunternehmer, ohne Umsatzsteuer)\n\n${upload ? upload + "\n\n" : ""}${dauer ? dauer + " " : ""}Die Rechnung erhalten Sie nach Lieferung.\n\n${sig}`.replace(/\n{3,}/g, "\n\n") };
}

// Mail-Vorschlag aus vorgaenge.js; die Rechnungsnummer gibt es erst beim Festschreiben → Platzhalter
export const NR_PLATZHALTER = "[Rechnungsnummer]";
async function mailVorschlagLeicht(env, v, art) {
  const r = await vApi(env, null, `/vorgang/${encodeURIComponent(v.id)}/mail?art=${art}`, "GET");
  const nr = (t) => String(t || "").replace(/\b(Rechnung|Angebot) (undefined|null)\b/g, `$1 ${NR_PLATZHALTER}`);
  return { an: r.an, betreff: nr(r.betreff), text: nr(r.text) };
}

// ---------------------------------------------------------------------
//  Freigabe ausführen
// ---------------------------------------------------------------------
async function ausfuehren(env, verbinde, body) {
  const id = String(body.id || ""), aktion = String(body.aktion || "");
  const art = id.split(":")[0];
  const ref = String(body.anfrage_id || ""), vid = String(body.vorgang_id || "");
  const mail = { an: String(body.an || "").trim(), betreff: String(body.betreff || ""), text: String(body.text || "") };
  if (art === "loeschfrist" && aktion === "loeschen") {
    const alt = await fristAbgelaufen(env);
    const r = await dsgvoLoeschen(env, { auswahl: alt.map((a) => ({ tabelle: "anfragen", id: a.id })), bestaetigt: true, grund: "frist" });
    return { ok: true, meldung: `${r.geloescht} alte Anfragen gelöscht${r.gesperrt ? `, ${r.gesperrt} gesperrt` : ""}.` };
  }
  if (art === "unterlagen" && aktion === "nie") {
    await erinnerungMerken(env, ref, { aus: true });
    return { ok: true, meldung: "Für diese Anfrage kommt keine Erinnerung mehr." };
  }
  if (aktion === "spaeter" || aktion === "nie") {
    const p = await pausen(env);
    const bis = new Date(Date.now() + (aktion === "nie" ? 3650 : PAUSE_TAGE) * 864e5).toISOString().slice(0, 10);
    p[id] = bis;
    for (const [k, d] of Object.entries(p)) if (d < heuteISO()) delete p[k];
    await setzeEinst(env, "autopilot_pause", JSON.stringify(p));
    return { ok: true, meldung: aktion === "nie" ? "Wird nicht mehr vorgeschlagen." : `Ausgeblendet bis ${datumDE(bis)}.` };
  }
  const brauchtMail = () => {
    if (!mailOk(mail.an)) throw new NutzerFehler("Bitte eine gültige Empfängeradresse eintragen.");
    if (!mail.text.trim()) throw new NutzerFehler("Der Text ist leer.");
  };
  if (art === "anfrage") {
    const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(ref).first();
    if (!a) throw new NutzerFehler("Anfrage nicht gefunden.", 404);
    if (a.status === "Gesendet") throw new NutzerFehler("Diese Anfrage wurde schon beantwortet.", 409);
    if (aktion === "angebot") {
      const r = await vApi(env, null, "/vorgaenge", "POST", { anfrage_id: a.id });
      return { ok: true, vorgang_id: r.vorgang.id, meldung: `Angebot ${r.vorgang.angebot.nummer} angelegt.` };
    }
    if (aktion === "nur_antwort" || (aktion === "senden" && !body.vorgang_id)) {
      brauchtMail();
      const r = await anfrageSenden(env, verbinde, a.id, mail);
      return { ok: true, meldung: `Antwort an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.` };
    }
    if (aktion === "senden") {
      brauchtMail();
      const v = await vorgangLaden(env, body.vorgang_id);
      if (!summe(v.angebot.positionen)) throw new NutzerFehler("Im Angebot fehlt noch der Preis. Bitte erst im Angebot eintragen.");
      const r = await vApi(env, verbinde, `/vorgang/${encodeURIComponent(v.id)}/senden`, "POST", { art: "angebot", anfrage_selbst: true, ...mail });
      if (r.message_id) {
        const pid = a.projekt_id || "";
        await mailIdMerken(env, r.message_id, pid).catch(() => {});
      }
      await env.DB.prepare(`UPDATE anfragen SET status='Gesendet', gesendet_am=?, antwort_id=COALESCE(?, antwort_id), entwurf_betreff=?, entwurf_text=?,
          verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
        .bind(jetzt(), r.message_id || null, mail.betreff, mail.text, JSON.stringify([zeitDE(), `Antwort mit Angebot ${v.angebot.nummer} gesendet an ${mail.an}`]), jetzt(), a.id).run();
      // War die erste Adresse falsch, gilt ab jetzt die richtige
      if (/kam nicht an/.test(a.fehler || "") && mail.an.toLowerCase() !== String(a.von_mail).toLowerCase()) {
        const x = await vorgangLaden(env, v.id);
        x.kunde.mail = mail.an;
        await vorgangSpeichern(env, x, `Mail-Adresse des Kunden berichtigt: ${mail.an}`);
        if (a.projekt_id) await env.DB.prepare("UPDATE heizlast_projekte SET kunde_mail=? WHERE id=?").bind(mail.an.toLowerCase(), a.projekt_id).run();
      }
      await env.DB.prepare("UPDATE anfragen SET fehler='' WHERE id=? AND fehler LIKE '%kam nicht an%'").bind(a.id).run();
      return { ok: true, meldung: `Antwort mit Angebot ${v.angebot.nummer} an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.` };
    }
  }
  if (aktion === "oeffnen") return { ok: true, oeffnen: true };
  if (aktion === "zusage") {
    const r = await zusage(env, vid, {});
    if (ref) await anfrageErledigt(env, ref, "Als Zusage übernommen");
    return { ok: true, meldung: `Zusage übernommen: Projekt ${r.vorgang.projekt_nr}.`, hinweise: r.hinweise, heizlast_id: r.heizlast_id };
  }
  if (aktion === "erledigt" && ref) {
    await anfrageErledigt(env, ref, "Von dir abgehakt: keine Antwort nötig");
    return { ok: true, meldung: "Abgehakt, es geht keine Mail raus." };
  }
  // Absage vor dem Angebot: auf Wunsch kurz antworten, Projekt ins Archiv
  if (art === "zusage" && ["absage", "senden"].includes(aktion) && body.heizlast_id) {
    if (aktion === "senden") { brauchtMail(); await anfrageSenden(env, verbinde, ref, mail); }
    if (vid) await vApi(env, null, `/vorgang/${encodeURIComponent(vid)}/absage`, "POST", {});
    await heizlastArchivieren(env, String(body.heizlast_id), "Kunde hat die Anfrage zurückgezogen");
    await anfrageErledigt(env, ref, "Als Absage übernommen");
    return { ok: true, meldung: aktion === "senden" ? `Antwort an ${mail.an} gesendet, Projekt liegt im Archiv.` : "Projekt liegt im Archiv." };
  }
  if (aktion === "absage") {
    await vApi(env, null, `/vorgang/${encodeURIComponent(vid)}/absage`, "POST", {});
    if (ref) await anfrageErledigt(env, ref, "Als Absage übernommen");
    return { ok: true, meldung: "Projekt auf „Abgelehnt“ gesetzt." };
  }
  if (aktion === "bezahlt") {
    const v = await vorgangLaden(env, vid);
    if (!v.buchung_id) throw new NutzerFehler("Zu diesem Projekt gibt es keine Buchung.");
    await env.DB.prepare("UPDATE buchungen SET status='bezahlt', bezahlt_am=COALESCE(NULLIF(bezahlt_am,''), ?), geaendert=? WHERE id=?").bind(heuteISO(), jetzt(), v.buchung_id).run();
    await autopilotLauf(env);
    return { ok: true, meldung: "Als bezahlt gebucht, Projekt abgeschlossen." };
  }
  if (aktion !== "senden") throw new NutzerFehler("Unbekannte Aktion.");
  brauchtMail();
  if (art === "bestaetigung") {
    const v = await vorgangLaden(env, vid);
    const r = await postfachSenden(env, verbinde, v.marke === "bim" ? "bim" : "heizlast", { ...mail });
    const h = await heizlastZuVorgang(env, v).catch(() => null);
    if (r.message_id && h) await mailIdMerken(env, r.message_id, h.id).catch(() => {});
    v.angebot.bestaetigt_am = jetzt();
    await vorgangSpeichern(env, v, `Auftragsbestätigung gesendet an ${mail.an}${r.kopie ? " (Kopie in " + r.kopie + ")" : ""}`);
    return { ok: true, meldung: `Auftragsbestätigung an ${mail.an} gesendet.` };
  }
  if (art === "angebot") {
    const r = await vApi(env, verbinde, `/vorgang/${encodeURIComponent(vid)}/senden`, "POST", { art: "angebot", ...mail });
    return { ok: true, meldung: `Angebot an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.` };
  }
  if (art === "rechnung") {
    let v = await vorgangLaden(env, vid);
    let hinweise = [];
    if (!v.rechnung.festgeschrieben) {
      const f = await vApi(env, null, `/vorgang/${encodeURIComponent(vid)}/festschreiben`, "POST", {});
      v = f.vorgang; hinweise = f.hinweise || [];
      // Platzhalter im Text durch die echte Nummer ersetzen
      mail.betreff = mail.betreff.split(NR_PLATZHALTER).join(v.rechnung.nummer);
      mail.text = mail.text.split(NR_PLATZHALTER).join(v.rechnung.nummer);
    }
    const r = await vApi(env, verbinde, `/vorgang/${encodeURIComponent(vid)}/senden`, "POST", { art: "rechnung", ...mail });
    return { ok: true, meldung: `Rechnung ${v.rechnung.nummer} an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.`, hinweise };
  }
  if (art === "beleg") {
    const nr = id.split(":").pop();
    const r = await vApi(env, verbinde, `/vorgang/${encodeURIComponent(vid)}/senden`, "POST", { art: "rechnung", nr, ...mail });
    return { ok: true, meldung: `${nr} an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.` };
  }
  if (art === "erinnerung") {
    const r = await vApi(env, verbinde, `/vorgang/${encodeURIComponent(vid)}/senden`, "POST", { art: "rechnung", zweck: "erinnerung", stufe: Number(body.stufe) || 1, ...mail });
    return { ok: true, meldung: `Erinnerung an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.` };
  }
  if (art === "nachfassen") {
    const r = await vApi(env, verbinde, `/vorgang/${encodeURIComponent(vid)}/senden`, "POST", { art: "angebot", zweck: "nachfassen", ...mail });
    return { ok: true, meldung: `Nachfrage an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.` };
  }
  if (art === "unterlagen") {
    const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(ref).first();
    if (!a) throw new NutzerFehler("Anfrage nicht gefunden.", 404);
    const r = await postfachSenden(env, verbinde, a.postfach === "bim" ? "bim" : "heizlast", { ...mail, antwortAuf: a.antwort_id || a.message_id || "" });
    if (r.message_id) await mailIdMerken(env, r.message_id, a.projekt_id || "").catch(() => {});
    const e = await erinnerungMerken(env, a.id);
    await env.DB.prepare(`UPDATE anfragen SET verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
      .bind(JSON.stringify([zeitDE(), `${e.n}. Erinnerung an fehlende Unterlagen gesendet an ${mail.an}`]), jetzt(), a.id).run();
    return { ok: true, meldung: `Erinnerung an ${mail.an} gesendet${r.kopie ? ", Kopie in „" + r.kopie + "“" : ""}.` };
  }
  if (art === "bewertung") {
    await vApi(env, verbinde, `/vorgang/${encodeURIComponent(vid)}/senden`, "POST", { art: "rechnung", zweck: "bewertung", ...mail });
    return { ok: true, meldung: `Bitte um Bewertung an ${mail.an} gesendet.` };
  }
  throw new NutzerFehler("Unbekannte Freigabe.");
}
async function anfrageErledigt(env, id, text) {
  await env.DB.prepare(`UPDATE anfragen SET status='Erledigt', verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=? AND status<>'Gesendet'`)
    .bind(JSON.stringify([zeitDE(), text]), jetzt(), id).run();
}

export async function autopilotApi(env, verbinde, pfad, m, body) {
  if (pfad === "/autopilot" && m === "GET") { await autopilotLauf(env).catch((e) => console.log("Autopilot:", e.message)); return freigabenListe(env); }
  if (pfad === "/autopilot" && m === "PUT") {
    const e = await autopilotEinst(env);
    for (const k of Object.keys(AUTOPILOT_STANDARD)) if (body && k in body) e[k] = !!body[k];
    await setzeEinst(env, "autopilot", JSON.stringify(e));
    return { ok: true, einstellungen: e };
  }
  if (pfad === "/autopilot/lauf" && m === "POST") return autopilotLauf(env);
  if (pfad === "/autopilot/ausfuehren" && m === "POST") return ausfuehren(env, verbinde, body || {});
  return null;
}
