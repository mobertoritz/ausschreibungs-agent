// =====================================================================
//  Nachfassen: Angebote ohne Antwort, überfällige Rechnungen (Mahnstufe 1–3), Bitte um Bewertung.
//  Es entstehen NUR Entwürfe. Gesendet wird ausschließlich auf Mos Klick („Ja, jetzt senden“)
//  über den vorhandenen Versandweg /api/vorgang/{id}/senden (mit zweck), oder Mo kopiert den Text.
// =====================================================================
import { euro, datumDE, summe } from "./beleg-pdf.js";
import { regelnLaden, postfachEingerichtet } from "./anfragen.js";
import { anrede, angebotFuerKunden, angebotGeaendert } from "./vorgaenge.js";
import { NutzerFehler } from "./fehler.js";

export const ANGEBOT_TAGE = 5;     // so lange auf Antwort warten, dann nachfragen
export const PAUSE_TAGE = 7;       // nach einer Erinnerung so lange Ruhe
const BEWERTUNG_TAGE = 60;         // Bitte um Bewertung nur für frisch bezahlte Aufträge

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const tageZwischen = (a, b) => Math.floor((Date.parse(String(b).slice(0, 10) + "T12:00:00Z") - Date.parse(String(a).slice(0, 10) + "T12:00:00Z")) / 864e5);
const plusTage = (iso, n) => { const d = new Date(String(iso).slice(0, 10) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Mahnstufe nach Tagen über dem Zahlungsziel: 1 = freundliche Erinnerung, 2 = zweite Erinnerung, 3 = Mahnung
export function mahnstufe(tageUeber, letzteStufe = 0) {
  const nachZeit = tageUeber >= 28 ? 3 : tageUeber >= 14 ? 2 : 1;
  return Math.min(3, Math.max(nachZeit, letzteStufe + 1));
}

export async function nachfassenListe(env, heute = heuteISO()) {
  const zeilen = (await env.DB.prepare(`SELECT v.*, b.status AS zahlung, b.bezahlt_am, b.betrag AS offen_betrag FROM vorgaenge v LEFT JOIN buchungen b ON b.id = v.buchung_id`).all()).results;
  const ziel = Number((await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='beleg_zahlungsziel'").first() || {}).wert) || 14;
  const aus = { angebote: [], rechnungen: [], bewertungen: [], ohne_vorgang: [] };
  for (const r of zeilen) {
    const v = { ...r, kunde: js(r.kunde, {}), angebot: js(r.angebot, {}), rechnung: js(r.rechnung, {}) };
    const kunde = v.kunde.firma || v.kunde.name || v.kunde.mail || "Kunde";
    const basis = { vorgang_id: v.id, titel: v.titel, kunde, mail: v.kunde.mail || "", marke: v.marke, projekt_nr: v.projekt_nr || "" };
    const letzte = (l) => (l || []).slice(-1)[0] || null;
    // Angebot gesendet, keine Entscheidung
    if (v.status === "Angebot gesendet" && v.angebot.gesendet_am && !angebotGeaendert(v.angebot) && !v.angebot.wunsch) {
      const seit = tageZwischen(v.angebot.gesendet_am, heute);
      const l = letzte(v.angebot.erinnerungen);
      const ruhe = l ? tageZwischen(l.zeit, heute) : Infinity;
      if (seit > ANGEBOT_TAGE && ruhe >= PAUSE_TAGE) {
        aus.angebote.push({ ...basis, art: "angebot", nummer: v.angebot.nummer, betrag: summe(v.angebot.positionen), seit_tage: seit,
          gesendet_am: v.angebot.gesendet_am, erinnert: (v.angebot.erinnerungen || []).length, letzte_erinnerung: l ? l.zeit : "" });
      }
    }
    // Rechnung festgeschrieben, nicht bezahlt, Zahlungsziel überschritten
    if (v.rechnung.festgeschrieben && v.zahlung !== "bezahlt" && v.status !== "Abgelehnt") {
      const faellig = v.rechnung.faellig || plusTage(v.rechnung.datum || heute, ziel);
      const ueber = tageZwischen(faellig, heute);
      const l = letzte(v.rechnung.erinnerungen);
      const ruhe = l ? tageZwischen(l.zeit, heute) : Infinity;
      if (ueber > 0 && ruhe >= PAUSE_TAGE) {
        aus.rechnungen.push({ ...basis, art: "rechnung", nummer: v.rechnung.nummer, betrag: r.offen_betrag == null ? summe(v.rechnung.positionen) : Number(r.offen_betrag), faellig,
          tage_ueber: ueber, stufe: mahnstufe(ueber, l ? l.stufe : 0), letzte_stufe: l ? l.stufe : 0, letzte_erinnerung: l ? l.zeit : "" });
      }
    }
    // Bezahlt: um eine Bewertung bitten (einmal)
    if (v.zahlung === "bezahlt" && v.rechnung.festgeschrieben && !v.rechnung.bewertung_angefragt) {
      const seit = tageZwischen(r.bezahlt_am || v.rechnung.datum || heute, heute);
      if (seit <= BEWERTUNG_TAGE) aus.bewertungen.push({ ...basis, art: "bewertung", nummer: v.rechnung.nummer, bezahlt_am: r.bezahlt_am || "", seit_tage: seit });
    }
  }
  // Offene Einnahmen ohne Projekt (z. B. aus der Zeiterfassung oder importiert): nur Hinweis, Text zum Kopieren
  // Stornierte Rechnungen sind nicht mehr offen
  const mitVorgang = new Set(zeilen.map((r) => r.buchung_id).filter(Boolean));
  for (const b of (await env.DB.prepare("SELECT * FROM buchungen WHERE art='einnahme' AND status='offen'").all()).results) {
    if (mitVorgang.has(b.id) || !b.datum) continue;
    const faellig = plusTage(b.datum, ziel), ueber = tageZwischen(faellig, heute);
    if (ueber > 0) aus.ohne_vorgang.push({ art: "buchung", buchung_id: b.id, nummer: b.nummer || "", kunde: b.partner || "", titel: b.beschreibung || "",
      betrag: Number(b.betrag) || 0, faellig, tage_ueber: ueber, stufe: mahnstufe(ueber) });
  }
  aus.angebote.sort((a, b) => b.seit_tage - a.seit_tage);
  aus.rechnungen.sort((a, b) => b.tage_ueber - a.tage_ueber);
  const link = (await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='bewertung_link'").first() || {}).wert || "";
  return { ...aus, anzahl: aus.angebote.length + aus.rechnungen.length + aus.bewertungen.length + aus.ohne_vorgang.length,
    bewertung_link: !!link, regeln: { angebot_tage: ANGEBOT_TAGE, pause_tage: PAUSE_TAGE } };
}

async function signatur(env, marke) {
  const regeln = await regelnLaden(env, marke === "bim" ? "bim" : "heizlast");
  const e = Object.fromEntries((await env.DB.prepare("SELECT * FROM einstellungen WHERE schluessel LIKE 'sig_%'").all()).results.map((r) => [r.schluessel, r.wert]));
  return String(regeln.signatur || "").replace(/\{(sig_\w+)\}/g, (_, k) => e[k] || "").trim();
}

// Entwurf für einen Eintrag der Liste. art: angebot | rechnung | bewertung | buchung
export async function nachfassenEntwurf(env, { art, id, stufe }, heute = heuteISO()) {
  if (art === "buchung") {
    const b = await env.DB.prepare("SELECT * FROM buchungen WHERE id=?").bind(id).first();
    if (!b) throw new NutzerFehler("Buchung nicht gefunden.", 404);
    const s = Math.min(3, Math.max(1, Number(stufe) || 1));
    const sig = await signatur(env, "heizlast");
    return { art, stufe: s, an: "", senden_moeglich: false, betreff: `${s === 3 ? "Mahnung" : "Zahlungserinnerung"}: Rechnung ${b.nummer || ""}`.trim(),
      text: rechnungText({ anrede: "Guten Tag,", nummer: b.nummer || "", datum: b.datum, betrag: Number(b.betrag) || 0, faellig: plusTage(b.datum, 14), stufe: s, heute, sig, anhang: false }) };
  }
  const r = await env.DB.prepare("SELECT * FROM vorgaenge WHERE id=?").bind(id).first();
  if (!r) throw new NutzerFehler("Projekt nicht gefunden.", 404);
  const v = { ...r, kunde: js(r.kunde, {}), angebot: js(r.angebot, {}), rechnung: js(r.rechnung, {}) };
  const sig = await signatur(env, v.marke);
  const gruss = anrede(v.kunde);
  const postfach_ok = postfachEingerichtet(env, v.marke === "bim" ? "bim" : "heizlast");
  const basis = { art, an: v.kunde.mail || "", postfach_ok, senden_moeglich: true, vorgang_id: v.id, marke: v.marke };
  if (art === "angebot") {
    const a = angebotFuerKunden(v.angebot);
    if (!a.nummer) throw new NutzerFehler("Zu diesem Projekt gibt es kein Angebot.");
    return { ...basis, beleg: "angebot", zweck: "nachfassen", betreff: `Ihr Angebot ${a.nummer}${a.betreff ? ": " + a.betreff : ""}`.slice(0, 180),
      text: `${gruss}\n\nvor einigen Tagen habe ich Ihnen mein Angebot ${a.nummer} über ${euro(summe(a.positionen))}${a.betreff ? ` für „${a.betreff}“` : ""} geschickt. `
        + `Haben Sie noch Fragen dazu, oder fehlt Ihnen etwas für die Entscheidung? Ich helfe gern weiter.\n\n`
        + `Wenn Sie beauftragen möchten, genügt eine kurze Antwort auf diese Mail, ich bestätige Ihnen den Auftrag dann.${a.gueltig_bis ? ` Das Angebot gilt bis ${datumDE(a.gueltig_bis)}.` : ""} Das Angebot hänge ich zur Sicherheit noch einmal an.\n\n${sig}` };
  }
  if (art === "rechnung") {
    const b = v.rechnung;
    if (!b.festgeschrieben) throw new NutzerFehler("Die Rechnung ist noch nicht festgeschrieben.");
    const l = (b.erinnerungen || []).slice(-1)[0];
    const bu = v.buchung_id ? await env.DB.prepare("SELECT betrag, status FROM buchungen WHERE id=?").bind(v.buchung_id).first() : null;
    const gesamt = summe(b.positionen), offen = bu && bu.status === "offen" ? Number(bu.betrag) : gesamt;
    const s = Math.min(3, Math.max(1, Number(stufe) || mahnstufe(tageZwischen(b.faellig || heute, heute), l ? l.stufe : 0)));
    return { ...basis, beleg: "rechnung", zweck: "erinnerung", stufe: s,
      betreff: `${s === 3 ? "Mahnung" : s === 2 ? "Zweite Zahlungserinnerung" : "Zahlungserinnerung"}: Rechnung ${b.nummer}`,
      text: rechnungText({ anrede: gruss, nummer: b.nummer, datum: b.datum, betrag: gesamt, offen, faellig: b.faellig, stufe: s, heute, sig, anhang: true, vorher: (b.erinnerungen || []).length }) };
  }
  if (art === "bewertung") return bewertungEntwurf(env, v, { ...basis, sig, gruss });
  throw new NutzerFehler("Unbekannte Art.");
}

function rechnungText({ anrede: gruss, nummer, datum, betrag, offen = betrag, faellig, stufe, heute, sig, anhang, vorher = 0 }) {
  const frist = datumDE(plusTage(heute, 7));
  const kopf = `meine Rechnung ${nummer}${datum ? " vom " + datumDE(datum) : ""} über ${euro(betrag)}${faellig ? ` war am ${datumDE(faellig)} fällig` : " ist noch offen"}.${offen < betrag ? ` Davon sind ${euro(betrag - offen)} eingegangen, vielen Dank. Offen sind noch ${euro(offen)}.` : ""}`;
  const keins = offen < betrag ? "keine weitere Zahlung" : "keinen Zahlungseingang";
  const nochmal = anhang ? " Die Rechnung hänge ich noch einmal an." : "";
  const schon = "Falls Sie schon überwiesen haben, betrachten Sie diese Mail bitte als gegenstandslos.";
  if (stufe >= 3) return `${gruss}\n\n${kopf} ${vorher ? "Trotz meiner Erinnerung" + (vorher > 1 ? "en" : "") + " habe ich" : "Ich habe"} bisher ${keins} gesehen.\n\n`
    + `Bitte überweisen Sie den offenen Betrag von ${euro(offen)} bis spätestens ${frist} unter Angabe der Rechnungsnummer ${nummer}.${nochmal} `
    + `Geht bis dahin keine Zahlung ein, muss ich weitere Schritte prüfen. Gibt es ein Problem mit der Rechnung, melden Sie sich bitte kurz bei mir.\n\n${schon}\n\n${sig}`;
  if (stufe === 2) return `${gruss}\n\n${kopf} ${vorher ? "Auf meine Erinnerung habe ich" : "Ich habe"} noch ${keins} gesehen.\n\n`
    + `Bitte überweisen Sie ${offen < betrag ? "den Rest" : "den Betrag"} bis ${frist} unter Angabe der Rechnungsnummer ${nummer}.${nochmal}\n\n${schon}\n\n${sig}`;
  return `${gruss}\n\nsicher ist es im Alltag untergegangen: ${kopf.charAt(0).toUpperCase() + kopf.slice(1)} Bisher habe ich noch ${keins} gesehen.\n\n`
    + `Bitte überweisen Sie ${offen < betrag ? "den Rest" : "den Betrag"} in den nächsten Tagen unter Angabe der Rechnungsnummer ${nummer}.${nochmal}\n\n${schon}\n\n${sig}`;
}

// Bitte um Bewertung nach „Bezahlt“ (Link aus der Einstellung bewertung_link). Nur Entwurf.
export async function bewertungEntwurf(env, v, extra = {}) {
  const link = (await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='bewertung_link'").first() || {}).wert || "";
  const sig = extra.sig || (await signatur(env, v.marke));
  const gruss = extra.gruss || anrede(v.kunde);
  const leistung = v.marke === "heizlast" ? "Heizlastberechnung" : (v.titel || "Planung");
  return { art: "bewertung", beleg: "rechnung", zweck: "bewertung", an: v.kunde.mail || "", vorgang_id: v.id, marke: v.marke, senden_moeglich: true,
    postfach_ok: extra.postfach_ok ?? postfachEingerichtet(env, v.marke === "bim" ? "bim" : "heizlast"), link_fehlt: !link,
    betreff: "Eine kurze Bitte: Ihre Bewertung",
    text: `${gruss}\n\nvielen Dank für Ihren Auftrag und die Zahlung. Ich hoffe, die ${leistung} hilft Ihnen gut weiter.\n\n`
      + `Wenn Sie zufrieden waren, freue ich mich sehr über eine kurze Bewertung. Das dauert etwa eine Minute und hilft anderen bei der Suche nach einem Planer:\n`
      + `${link || "[Bewertungs-Link unter ⋮ → Einstellungen → Firma und Absender eintragen]"}\n\nVielen Dank!\n\n${sig}` };
}
