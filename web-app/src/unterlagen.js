// =====================================================================
//  Fehlende Unterlagen nachfordern (Erinnerung als Entwurf im Reiter „Freigaben“)
//  Die erste Rückfrage schreibt schon die Anfragen-Prüfung (src/anfragen.js) bzw. der Heizlast-Agent
//  (src/agent.js). Hier kommt das Nachhaken dazu: Hat der Kunde nach der Rückfrage ERINNERN_TAGE lang
//  nichts geschickt, liegt eine freundliche Erinnerung mit der Liste der fehlenden Punkte bereit.
//  Höchstens MAX_ERINNERUNGEN Mal, mit PAUSE_TAGE Abstand. Gesendet wird NUR auf Mos Klick.
// =====================================================================
import { regelnLaden, signaturText } from "./anfragen.js";
import { anliegenErkennen } from "./anliegen.js";
import { uploadAbsatz } from "./kundenlink.js";

export const ERINNERN_TAGE = 4;
export const PAUSE_TAGE = 5;
export const MAX_ERINNERUNGEN = 2;
const ALT_TAGE = 45; // ältere Anfragen nicht mehr anstoßen

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const tage = (a, b = new Date().toISOString()) => Math.floor((Date.parse(b) - Date.parse(a)) / 864e5);
const einst = async (env, k) => { const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(k).first(); return r ? r.wert : ""; };
const setze = (env, k, v) => env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(v)).run();

// Gemerkte Erinnerungen: { anfrage_id: { n: Anzahl, zuletzt: ISO, aus: true = nicht mehr erinnern } }
export const erinnerungen = async (env) => js(await einst(env, "unterlagen_erinnert"), {});

// Was fehlt laut Prüfung? Präfixe wie „TGA:“ fallen für den Kunden weg.
export function fehltAus(a, projektDaten) {
  let l = [];
  if (a.projekt_id && projektDaten) {
    const ag = projektDaten.agent || {};
    if (ag.phase !== "unterlagen_fehlen") return [];
    l = ag.fehlt || [];
  } else {
    const pr = js(a.pruefung, {});
    l = (pr.fehlt && pr.fehlt.length) ? pr.fehlt : (pr.unterlagen || []).filter((u) => u.status !== "vorhanden").map((u) => u.name);
  }
  return [...new Set(l.map((x) => String(x || "").replace(/^(TGA|BIM|Entwässerung|Lüftung)\s*:\s*/i, "").trim()).filter(Boolean))];
}

// Liste der Anfragen, bei denen nachgehakt werden sollte
export async function unterlagenOffen(env, jetzt = new Date().toISOString()) {
  const gemerkt = await erinnerungen(env);
  const seit = new Date(Date.parse(jetzt) - ALT_TAGE * 864e5).toISOString();
  const l = (await env.DB.prepare(`SELECT * FROM anfragen WHERE status='Gesendet' AND gesendet_am<>'' AND gesendet_am>? ORDER BY gesendet_am DESC LIMIT 300`).bind(seit).all()).results;
  const aus = [];
  const gesehen = new Set(); // je Kunde nur die neueste Unterhaltung (z. B. Anfrage + spätere Rückfrage des Heizlast-Agenten)
  for (const a of l) {
    const mailK = String(a.von_mail || "").toLowerCase();
    if (!mailK || gesehen.has(mailK)) continue;
    gesehen.add(mailK);
    const g = gemerkt[a.id] || { n: 0 };
    if (g.aus || g.n >= MAX_ERINNERUNGEN) continue;
    const letzte = g.zuletzt && g.zuletzt > a.gesendet_am ? g.zuletzt : a.gesendet_am;
    if (tage(letzte, jetzt) < (g.n ? PAUSE_TAGE : ERINNERN_TAGE)) continue;
    const mail = mailK;
    // Hat der Kunde seitdem geschrieben (oder ist schon ein Projekt beauftragt)? Dann kein Nachhaken.
    // Abwesenheitsnotizen (aussortiert) zählen nicht. Antworten von einer anderen Adresse zum selben Projekt schon.
    const antwort = await env.DB.prepare(`SELECT 1 FROM anfragen WHERE (lower(von_mail)=? OR (COALESCE(projekt_id,'')<>'' AND projekt_id=?)) AND eingang>? AND id<>?
        AND quelle<>'agent' AND status<>'Aussortiert' LIMIT 1`).bind(mail, a.projekt_id || "-", a.gesendet_am, a.id).first();
    if (antwort) continue;
    // Wer abgesagt hat, stornieren will oder seine Daten gelöscht haben möchte, bekommt keine Erinnerung
    if (anliegenErkennen(a.text).some((x) => ["absage", "storno", "loeschen"].includes(x))) continue;
    const v = await env.DB.prepare("SELECT status FROM vorgaenge WHERE anfrage_id=? ORDER BY geaendert DESC LIMIT 1").bind(a.id).first().catch(() => null);
    if (v && ["Abgelehnt", "Rechnung gestellt", "Bezahlt"].includes(v.status)) continue;
    let daten = null;
    if (a.projekt_id) {
      const p = await env.DB.prepare("SELECT daten, status FROM heizlast_projekte WHERE id=?").bind(a.projekt_id).first().catch(() => null);
      if (p && ["Archiv", "Geliefert", "Abgeschlossen"].includes(p.status)) continue;
      daten = js(p && p.daten, {});
    }
    const fehlt = fehltAus(a, daten);
    if (!fehlt.length) continue;
    aus.push({ anfrage_id: a.id, postfach: a.postfach === "bim" ? "bim" : "heizlast", an: a.von_mail, name: a.von_name || "", betreff: a.betreff || "",
      message_id: a.antwort_id || a.message_id || "", projekt_id: a.projekt_id || "", fehlt, schon: g.n, seit_tage: tage(a.gesendet_am, jetzt) });
  }
  return aus;
}

// Text der Erinnerung
export async function erinnerungEntwurf(env, x) {
  const regeln = await regelnLaden(env, x.postfach);
  const sig = await signaturText(env, regeln);
  const person = x.name && !/@/.test(x.name) && !/gmbh|\bag\b|\bkg\b|büro|buero|ingenieur|planung|architekt|\bgbr\b/i.test(x.name);
  const upload = x.projekt_id ? await uploadAbsatz(env, x.projekt_id).catch(() => "") : "";
  const zweite = x.schon >= 1;
  const text = `Guten Tag${person ? " " + x.name : ""},

${zweite ? "ich melde mich noch einmal wegen Ihrer Anfrage." : "ich komme kurz auf Ihre Anfrage zurück."} Damit ich ${x.postfach === "bim" ? "Ihnen ein Angebot mit Preis und Termin machen" : "mit der Berechnung starten"} kann, fehlt mir noch:
${x.fehlt.map((f) => "- " + f).join("\n")}

Falls Sie etwas davon nicht haben, ist das kein Problem: Schreiben Sie mir kurz, was fehlt, dann treffe ich begründete Annahmen.${upload ? "\n\n" + upload : "\nDie Unterlagen können Sie einfach als Antwort auf diese Mail schicken."}${zweite ? "\n\nHat sich Ihr Vorhaben erledigt, genügt auch eine kurze Nachricht, dann melde ich mich nicht mehr." : ""}

${sig}`;
  return { an: x.an, betreff: (/^re:/i.test(x.betreff) ? x.betreff : "Re: " + (x.betreff || "Ihre Anfrage")).slice(0, 180), text: text.replace(/\n{3,}/g, "\n\n"), antwortAuf: x.message_id };
}

// Nach dem Senden bzw. bei „Nicht mehr erinnern“
export async function erinnerungMerken(env, anfrageId, { aus = false } = {}) {
  const g = await erinnerungen(env);
  const e = g[anfrageId] || { n: 0 };
  if (aus) e.aus = true; else { e.n = (e.n || 0) + 1; e.zuletzt = new Date().toISOString(); }
  g[anfrageId] = e;
  // Alte Einträge (über 90 Tage) aufräumen
  for (const [k, w] of Object.entries(g)) if (w.zuletzt && tage(w.zuletzt) > 90) delete g[k];
  await setze(env, "unterlagen_erinnert", JSON.stringify(g));
  return e;
}
