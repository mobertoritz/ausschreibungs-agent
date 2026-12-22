// =====================================================================
//  Ausschreibungs-Agent (läuft über GitHub Actions: scripts/run.mjs;
//  der Export unten erlaubt alternativ auch Cloudflare Workers)
//  - holt täglich neue Bekanntmachungen (TED, service.bund.de,
//    oeffentlichevergabe.de)
//  - bewertet sie nach festen Regeln aus src/regeln/
//  - optional: KI-Vorsortierung (Note 1–5, Fachgebiet, Begründung) mit
//    Cloudflare Workers AI, siehe src/ki.js und src/regeln/ki.js
//  - merkt sich gemeldete Treffer im KV-Speicher (keine Doppelmeldungen)
//  - schickt eine Zusammenfassung per Mail
// =====================================================================
import { GEMEINSAM } from "./regeln/gemeinsam.js";
import bim from "./regeln/bim.js";
import heizlast from "./regeln/heizlast.js";
import entwaesserung from "./regeln/entwaesserung.js";
import { KI } from "./regeln/ki.js";
import { kiBewerteListe, kiSterne, KI_FACH } from "./ki.js";

// Neues Fachgebiet: Datei in src/regeln/ anlegen, oben importieren, hier eintragen
const FACHGEBIETE = [bim, heizlast, entwaesserung];

// Aus gemeinsamen Regeln + Fachgebiet ein vollständiges Regelwerk bauen
function regelwerk(f, G) {
  return {
    ID: f.id,
    BEREICH: f.bereich || f.id, // "heizlast" (heizlast-profi.de) oder "bim" (bimundcad.de)
    GEWERK: f.gewerk || null,
    PROFIL: f.name,
    GRUPPEN: f.stichwoerter,
    BONUS: [...(f.bonus || []), ...G.bonus],
    MINUS: { punkte: G.minusPunkte, woerter: [...G.minus, ...(f.minus || [])] },
    PFLICHT: f.pflicht || [],
    ROLLEN_MINUS: f.rollenMinus || null,
    CPV: f.cpv || [],
    CPV_PUNKTE: f.cpvPunkte ?? 2,
    CPV_MINUS: G.cpvMinus,
    CPV_MINUS_PUNKTE: G.cpvMinusPunkte,
    SCHWELLE_TOP: f.schwelleTop,
    SCHWELLE_MAIL: f.schwelleMail,
    TED_SUCHBEGRIFFE: f.tedSuche,
    JOB_SUCHE: f.jobSuche || [],
    TED_TAGE_ZURUECK: G.tedTageZurueck,
    ABSENDER: { ...G.absender, ...(f.absender || {}) },
    VORLAGEN: f.vorlagen || {},
  };
}
// Fachgebiete: welche aktiv sind, steht im Workflow bei PROFILE (leer = alle)
const PROFILE = Object.fromEntries(FACHGEBIETE.map((f) => [f.id, regelwerk(f, GEMEINSAM)]));

const TED_URL = "https://api.ted.europa.eu/v3/notices/search";
const BUND_RSS =
  "https://www.service.bund.de/Content/Globals/Functions/RSSFeed/RSSGenerator_Ausschreibungen.xml";
const OEV_URL = "https://oeffentlichevergabe.de/api/notice-exports";
// Land Berlin: vergebene Aufträge (Pflichtveröffentlichung nach § 30 UVgO / § 20 VOB/A), offizielles RSS-Abo
const BERLIN_RSS = "https://www.berlin.de/vergabeplattform/veroeffentlichungen/info-19-20/feed.rss";
const KV_KEY = "gesehen";
const MERKEN_TAGE = 120;

export default {
  // Zeitgesteuerter Lauf (Cron in wrangler.toml)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(lauf(env, { senden: true, speichern: true }));
  },

  // Manueller Aufruf im Browser:
  //   /vorschau?key=DEIN_RUN_KEY  -> zeigt die Mail im Browser, speichert nichts
  //   /senden?key=DEIN_RUN_KEY    -> echter Lauf mit Mail
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.RUN_KEY || url.searchParams.get("key") !== env.RUN_KEY) {
      return new Response("Nicht gefunden", { status: 404 });
    }
    if (url.pathname === "/vorschau") {
      const r = await lauf(env, { senden: false, speichern: false });
      return new Response(r.html, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/senden") {
      const r = await lauf(env, { senden: true, speichern: true });
      return new Response(`Fertig. ${r.anzahl} Treffer gemeldet. ${r.mailStatus}`, {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    return new Response("Nicht gefunden", { status: 404 });
  },
};

// ---------------------------------------------------------------------
export async function lauf(env, { senden, speichern, alleNeu = false }) {
  const quellen = (env.QUELLEN || "ted,bund,oev").split(",").map((s) => s.trim());
  const profile = (env.PROFILE || Object.keys(PROFILE).join(",")).split(",").map((s) => s.trim()).filter((p) => PROFILE[p]);
  const heute = new Date();
  // Weiter zurück suchen (Knopf „Run workflow“, Feld tage), z. B. einmalig nach neuen Quellen; leer = normal
  const tageExtra = Math.min(60, Math.max(0, parseInt(env.TAGE, 10) || 0));
  const namen = { jobs: "Jobbörse (Arbeitsagentur)", ted: "TED (EU)", bund: "service.bund.de", oev: "oeffentlichevergabe.de", berlin: "Vergabeplattform Berlin" };
  const fehlertext = (e) => String(e && e.message ? e.message : e).slice(0, 200);

  // Quellen, die für alle Profile gleich sind, nur einmal holen
  const gemeinsam = [];
  const protokollGemeinsam = [];
  const jobs = {
    bund: () => holeBund(),
    berlin: () => holeBerlin(),
    // montags auch Freitag + Samstag nachholen (Lauf ist nur Mo–Fr)
    oev: async () => {
      const tage = Math.min(14, tageExtra) || (heute.getUTCDay() === 1 ? 3 : 1);
      let l = [];
      for (let i = 1; i <= tage; i++) l = l.concat(await holeOEV(tagDavor(heute, i)));
      return l;
    },
  };
  for (const q of quellen) {
    if (!jobs[q]) continue;
    try {
      const liste = await jobs[q]();
      protokollGemeinsam.push(`${namen[q]}: ${liste.length} Bekanntmachungen geprüft`);
      gemeinsam.push(...liste);
    } catch (e) {
      protokollGemeinsam.push(`${namen[q]}: FEHLER – ${fehlertext(e)}`);
    }
  }

  let gesehen = {};
  if (env.SEEN) {
    try { gesehen = (await env.SEEN.get(KV_KEY, "json")) || {}; } catch (_) { gesehen = {}; }
  }
  const tag = heute.toISOString().slice(0, 10);

  const tedProtokoll = [];
  const teile = []; // je Fachgebiet: { pid, R, neu, schluessel }

  for (const pid of profile) {
    const R = tageExtra ? { ...PROFILE[pid], TED_TAGE_ZURUECK: tageExtra } : PROFILE[pid];
    let alle = [...gemeinsam];
    if (quellen.includes("ted")) {
      try {
        const liste = await holeTED(heute, R);
        tedProtokoll.push(`${namen.ted} (${R.PROFIL}): ${liste.length} Bekanntmachungen geprüft`);
        alle = alle.concat(liste);
      } catch (e) {
        tedProtokoll.push(`${namen.ted} (${R.PROFIL}): FEHLER – ${fehlertext(e)}`);
      }
    }
    // Zweiter Weg: Firmen, die den Bau gewonnen haben (Heizungsbauer, Generalunternehmer), siehe "gewerk" in den Regeln
    if (quellen.includes("ted") && R.GEWERK && R.GEWERK.ted) {
      try {
        const liste = await holeTED(heute, R, `notice-type IN (can-standard can-social) AND (${R.GEWERK.ted})`);
        tedProtokoll.push(`${namen.ted} (${R.GEWERK.name}): ${liste.length} Bekanntmachungen geprüft`);
        alle = alle.concat(liste);
      } catch (e) {
        tedProtokoll.push(`${namen.ted} (${R.GEWERK.name}): FEHLER – ${fehlertext(e)}`);
      }
    }
    if (quellen.includes("jobs") && R.JOB_SUCHE.length) {
      try {
        const liste = await holeJobs(R);
        tedProtokoll.push(`${namen.jobs} (${R.PROFIL}): ${liste.length} Stellenanzeigen geprüft`);
        alle = alle.concat(liste);
      } catch (e) {
        tedProtokoll.push(`${namen.jobs} (${R.PROFIL}): FEHLER – ${fehlertext(e)}`);
      }
    }

    // Bewerten
    const arten = GEMEINSAM.arten || ["Ausschreibung", "Vorinformation", "Zuschlag", "Stellenanzeige"];
    const bewertet = alle.filter((n) => arten.includes(n.art))
      .map((n) => bewerteMitGewerk(n, R)).filter((t) => t.punkte >= R.SCHWELLE_MAIL && t.kategorie)
      .filter((t) => !(t.art !== "Zuschlag" && t.frist && t.frist < tag)); // Frist schon abgelaufen

    // Gleiche Bekanntmachung aus mehreren Quellen zusammenfassen
    const zusammen = new Map();
    for (const t of bewertet) {
      const k = titelSchluessel(t);
      const alt = zusammen.get(k);
      if (!alt) zusammen.set(k, t);
      else {
        if (!alt.quelle.includes(t.quelle)) alt.quelle += " + " + t.quelle;
        if (!alt.frist && t.frist) alt.frist = t.frist;
        if (!alt.mailAuftraggeber && t.mailAuftraggeber) alt.mailAuftraggeber = t.mailAuftraggeber;
        if (!alt.mailGewinner && t.mailGewinner) alt.mailGewinner = t.mailGewinner;
        for (const k of ["gewinnerStrasse", "gewinnerOrt", "gewinnerTel", "gewinnerWeb"]) if (!alt[k] && t[k]) alt[k] = t[k];
        alt.ids.push(...t.ids);
      }
    }

    // Schon gemeldete herausfiltern (jedes Fachgebiet merkt sich seine eigenen)
    const schluessel = (t) => [...t.ids, titelSchluessel(t)].map((k) => `${pid}|${k}`);
    // alleNeu: auch schon gemeldete zurückgeben (zum Nachladen in die Desktop-App)
    const neu = [...zusammen.values()].filter((t) => alleNeu || !schluessel(t).some((k) => gesehen[k]));
    neu.sort((a, b) => b.punkte - a.punkte);
    // Vom Zweitweg höchstens so viele pro Lauf (die besten), damit die Liste abarbeitbar bleibt
    if (R.GEWERK && !alleNeu) {
      let n = 0;
      neu.splice(0, neu.length, ...neu.filter((t) => !t.gewerk || ++n <= (R.GEWERK.maxProLauf || 15)));
    }
    teile.push({ pid, R, neu, schluessel });
  }

  const protokoll = [...tedProtokoll, ...protokollGemeinsam];

  // KI-Vorsortierung (nur wenn eingerichtet: env.KI = Ausführer, env.KI_CACHE = schon Bewertetes)
  let kiStat = null;
  if (env.KI) {
    const alleNeu = teile.flatMap((t) => t.neu);
    const s = kiStat = await kiBewerteListe(alleNeu, env.KI, { cache: env.KI_CACHE || new Map(), heute: tag });
    protokoll.push(`KI-Vorsortierung (${KI.modell.split("/").pop()}): ${s.bewertet} neu bewertet` +
      (s.uebersprungen ? `, ${s.uebersprungen} später` : "") +
      (s.fehler ? `, ${s.fehler} ohne Note (${s.letzterFehler})` : ""));
  } else {
    protokoll.push("KI-Vorsortierung: nicht eingerichtet (Geheimnisse CF_ACCOUNT_ID und CF_AI_TOKEN fehlen)");
  }
  const anzahl = teile.reduce((n, t) => n + t.neu.length, 0);
  const merken = (liste) => { for (const t of liste) for (const tr of t.neu) for (const k of t.schluessel(tr)) gesehen[k] = tag; };
  const fertigeMails = env.MAIL_EINZELN === "ja"
    ? teile.map((t) => ({ teile: [t], betreff: `${t.R.PROFIL}-Ausschreibungen: ${t.neu.length} neue Treffer (${datumDE(heute)})` }))
    : [{ teile, betreff: `Ausschreibungen ${datumDE(heute)}: ` + teile.map((t) => `${t.R.PROFIL} ${t.neu.length}`).join(" · ") }];

  let mailStatus = "Keine Mail verschickt.";
  let html = "";
  for (const m of fertigeMails) {
    const summe = m.teile.reduce((n, t) => n + t.neu.length, 0);
    const mHtml = baueGesamtMail(m.teile, protokoll, heute);
    const mText = m.teile.map((t) => `##### ${t.R.PROFIL} (${t.neu.length}) #####\n` + baueText(t.neu, t.R)).join("\n\n") + "\n\n" + protokoll.join("\n");
    html += mHtml;
    if (!senden) continue;
    if (summe === 0 && env.LEERE_MAIL === "nein") { mailStatus = "Keine neuen Treffer, keine Mail."; continue; }
    try {
      await sendeMail(env, { subject: m.betreff, html: mHtml, text: mText });
      mailStatus = "Mail verschickt.";
      if (speichern) merken(m.teile);
    } catch (e) {
      mailStatus = `Mail-FEHLER: ${e && e.code ? e.code + " " : ""}${fehlertext(e)}`;
    }
  }

  console.log(protokoll.join(" | "), `| neu: ${anzahl} | ${mailStatus}`);
  const ergebnis = {
    anzahl, html, mailStatus, protokoll, kiStat,
    treffer: Object.fromEntries(teile.map((t) => [t.pid, t.neu])),
  };

  if (speichern && env.SEEN) {
    const grenze = new Date(heute.getTime() - MERKEN_TAGE * 864e5).toISOString().slice(0, 10);
    for (const [k, v] of Object.entries(gesehen)) if (v < grenze) delete gesehen[k];
    await env.SEEN.put(KV_KEY, JSON.stringify(gesehen)); // nur 1 Schreibvorgang pro Lauf
  }
  return ergebnis;
}

// ---------------------------------------------------------------------
//  Bewertung nach festen Regeln
// ---------------------------------------------------------------------
const rx = (w) => new RegExp(w, "iu");
const GEWINNER_MINUS_RX = (GEMEINSAM.gewinnerMinus || []).map((w) => new RegExp(w, "iu"));
// Zuschlag ohne ansprechbaren Gewinner (Behörde/Netzbetreiber/Stadtwerk oder gleich dem Auftraggeber)?
export function gewinnerUnpassend(n) {
  if (n.art !== "Zuschlag" || !n.gewinner) return false;
  const namen = String(n.gewinner).split(";").map((x) => x.trim()).filter(Boolean);
  const ag = String(n.auftraggeber || "").trim().toLowerCase();
  return namen.length > 0 && namen.every((g) => GEWINNER_MINUS_RX.some((r) => r.test(g)) || (ag && g.toLowerCase() === ag));
}
// Doppelte Gewinner-Namen (z. B. „Sweco GmbH; Sweco GmbH“) zusammenfassen
const einmal = (namen) => [...new Set(namen.map((x) => String(x || "").trim()).filter(Boolean))].join("; ");
const ARBEITGEBER_MINUS_RX = ((GEMEINSAM.jobs && GEMEINSAM.jobs.arbeitgeberMinus) || []).map((w) => new RegExp(w, "iu"));
const KOMPILIERT = new Map();
function kompiliere(R) {
  if (!KOMPILIERT.has(R)) KOMPILIERT.set(R, {
    GRUPPEN_RX: R.GRUPPEN.map((g) => ({ ...g, rx: g.woerter.map((w) => [w, rx(w)]) })),
    BONUS_RX: R.BONUS.map((b) => ({ ...b, rx: b.woerter.map((w) => [w, rx(w)]) })),
    MINUS_RX: R.MINUS.woerter.map((w) => [w, rx(w)]),
    PFLICHT_RX: (R.PFLICHT || []).map(rx),
    ROLLEN_RX: ((R.ROLLEN_MINUS && R.ROLLEN_MINUS.woerter) || []).map((w) => [w, rx(w)]),
  });
  return KOMPILIERT.get(R);
}
const sauber = (w) => w.replace(/\\b/g, "");

export function bewerte(n, R) {
  const { GRUPPEN_RX, BONUS_RX, MINUS_RX, PFLICHT_RX, ROLLEN_RX } = kompiliere(R);
  const text = `${n.titel}\n${n.beschreibung || ""}`;
  const ortText = `${n.auftraggeber || ""}\n${n.ort || ""}\n${n.titel}`;
  let punkte = 0;
  const gruende = [];
  let besteGruppe = null;

  for (const g of GRUPPEN_RX) {
    const hits = g.rx.filter(([, r]) => r.test(text)).map(([w]) => sauber(w));
    if (!hits.length) continue;
    const p = Math.min(hits.length, 3) * g.punkte;
    punkte += p;
    gruende.push(...hits);
    if (!besteGruppe) besteGruppe = g.name; // Kategorie = erste passende Gruppe (Reihenfolge in den Regeln)
  }
  for (const b of BONUS_RX) {
    let hit = b.rx.find(([, r]) => r.test(ortText));
    if (hit) { punkte += b.punkte; gruende.push(`${b.grund} (${sauber(hit[0])})`); }
  }
  // Rollen, die nicht gewünscht sind (nur bei Ausschreibungen, nicht bei Zuschlägen)
  if (n.art !== "Zuschlag") {
    const rolle = ROLLEN_RX.filter(([, r]) => r.test(text)).map(([w]) => sauber(w));
    if (rolle.length) { punkte += R.ROLLEN_MINUS.punkte; gruende.push(`minus Rolle: ${rolle.join(", ")}`); }
  }
  if (n.art === "Stellenanzeige") {
    // Treffer der gezielten Stellensuche: kleiner Bonus; Personalvermittler raus
    punkte += 2; gruende.push(`Stellensuche „${n.suchbegriff}“`);
    if (ARBEITGEBER_MINUS_RX.some((r) => r.test(n.auftraggeber || "")))
      return { ...n, punkte: -99, gruende, kategorie: null, ids: [...(n.ids || [])] };
  }
  if (gewinnerUnpassend(n)) return { ...n, punkte: -99, gruende: [...gruende, "Gewinner nicht ansprechbar (Behörde/Stadtwerk)"], kategorie: null, ids: [...(n.ids || [])] };
  // Zuschlag ohne genannten Gewinner: niemand, den Mo direkt ansprechen kann (Mo, 09.12.) -> Abzug
  if (n.art === "Zuschlag" && !String(n.gewinner || "").trim()) { punkte -= 4; gruende.push("minus: Gewinner nicht genannt"); }
  const minus = MINUS_RX.filter(([, r]) => r.test(text)).map(([w]) => sauber(w));
  if (minus.length) { punkte += R.MINUS.punkte; gruende.push(`minus: ${minus.join(", ")}`); }

  const cpvHit = (n.cpv || []).find((c) => R.CPV.some((p) => String(c).startsWith(p)));
  if (cpvHit) { punkte += R.CPV_PUNKTE; gruende.push(`CPV ${cpvHit}`); }
  // Quellen ohne CPV-Codes (Berlin) nicht benachteiligen: Planungsleistung im Titel zählt wie ein passender Code
  else if (n.art === "Zuschlag" && !(n.cpv || []).length && besteGruppe && /planung|planer|ingenieur|architekt/i.test(n.titel)) {
    punkte += R.CPV_PUNKTE; gruende.push("Planungsleistung");
  }

  // CPV für Bauarbeiten/Lieferungen (z. B. 45… = Bauarbeiten) -> Abzug
  const cpvMinus = (n.cpv || []).find((c) => (R.CPV_MINUS || []).some((p) => String(c).startsWith(p)));
  if (cpvMinus && !cpvHit) { punkte += R.CPV_MINUS_PUNKTE || -6; gruende.push(`minus: CPV ${cpvMinus}`); }

  // Pflicht: mindestens ein Wort, das nach Planung/Dienstleistung klingt
  if (PFLICHT_RX.length) {
    const ok = PFLICHT_RX.some((r) => r.test(text)) || (n.cpv || []).some((c) => String(c).startsWith("71"));
    if (!ok) return { ...n, punkte: -99, gruende, kategorie: null, ids: [...(n.ids || [])] };
  }

  return { ...n, punkte, gruende, kategorie: besteGruppe, ids: [...(n.ids || [])] };
}

// Zweitweg: Zuschläge für die Ausführung. Der Gewinner (Heizungsbauer, Generalunternehmer) ist selbst
// der mögliche Kunde. Die normale Bewertung wirft solche Bauaufträge raus, deshalb eigene Prüfung.
const NRW_PLZ = /^(3[23]|4[0-8]|5[0-3]|5[7-9])\d{3}\b/;
export function bewerteMitGewerk(n, R) {
  const normal = bewerte(n, R);
  if (normal.kategorie && normal.punkte >= R.SCHWELLE_MAIL) return normal;
  const G = R.GEWERK;
  if (!G || n.art !== "Zuschlag" || gewinnerUnpassend(n)) return normal;
  const namen = String(n.gewinner || "").split(";").map((x) => x.trim()).filter(Boolean);
  // Bei vielen Gewinnern (Sammelmeldung aller Gewerke) ist nicht erkennbar, wer die Heizung macht
  if (!namen.length || namen.length > (G.maxGewinner || 2)) return normal;
  if (n.gewinnerLand && !/DEU|deutschland|germany|\bDE\b/i.test(n.gewinnerLand)) return normal;
  if (G.nurCpv && (n.cpv || []).length && !n.cpv.some((c) => G.nurCpv.some((p) => String(c).startsWith(p)))) return normal;
  const titel = String(n.titel || "");
  if (G.nicht.some((w) => rx(w).test(titel))) return normal;
  const wort = G.woerter.find((w) => rx(w).test(titel)) || (G.auchBeschreibung && G.woerter.find((w) => rx(w).test(n.beschreibung || "")));
  const cpv = (n.cpv || []).find((c) => (G.cpv || []).some((p) => String(c).startsWith(p)));
  if (!wort && !cpv) return normal;
  let punkte = G.punkte;
  const gruende = [wort ? sauber(wort) : `CPV ${cpv}`];
  if (wort && cpv) { punkte += 1; gruende.push(`CPV ${cpv}`); }
  if (NRW_PLZ.test(n.gewinnerOrt || "")) { punkte += 2; gruende.push("Gewinner in NRW"); }
  if (n.gewinnerTel) { punkte += 1; gruende.push("Telefon bekannt"); }
  return { ...n, punkte, gruende, kategorie: G.nameBuero && /planung|planer|ingenieur|hoai|\blph\b|leistungsphase/i.test(titel) ? G.nameBuero : G.name, gewerk: true, ids: [...(n.ids || [])] };
}

export function titelSchluessel(t) {
  const klein = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9äöüß]/g, "");
  // Titel wie „Sanitär - Heizung“ gibt es oft: dort zählt der Gewinner mit, sonst gingen neue Aufträge verloren
  const zusatz = t.gewerk || /Berlin/.test(t.quelle || "") ? ":" + klein(t.gewinner).slice(0, 40) : "";
  return "t:" + (t.art || "") + ":" + klein(t.titel).slice(0, 80) + zusatz;
}

// ---------------------------------------------------------------------
//  Quelle 1: TED (EU-Amtsblatt), Suche per API, ohne Schlüssel
//  Doku: https://docs.ted.europa.eu/api/latest/index.html
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
//  Quelle: Jobbörse der Bundesagentur für Arbeit (öffentliche Such-API)
//  Büros und Firmen, die Planer/Zeichner suchen, haben Arbeit übrig.
//  Auf eine Stellenanzeige darf man sich melden (Kontakt ist erwünscht).
//  Doku: https://github.com/bundesAPI/jobsuche-api
// ---------------------------------------------------------------------
const JOBS_URLS = [
  "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs",
  "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobs",
];
async function holeJobs(R) {
  const J = GEMEINSAM.jobs || {};
  const out = new Map();
  for (const begriff of R.JOB_SUCHE) {
    for (const angebotsart of [1, 2]) { // 1 = Anstellung, 2 = Selbstständigkeit/freie Mitarbeit
      const q = new URLSearchParams({
        was: begriff, wo: J.wo || "Köln", umkreis: String(J.umkreis || 100),
        veroeffentlichtseit: String(J.tageZurueck || 7), angebotsart: String(angebotsart),
        size: "100", page: "1",
      });
      let res;
      const versuche = [];
      for (const url of JOBS_URLS) {
        res = await fetch(`${url}?${q}`, { headers: { "X-API-Key": "jobboerse-jobsuche", accept: "application/json" } });
        if (res.ok || res.status === 204) break;
        versuche.push(`${url.includes("v6") ? "v6" : "v4"}: HTTP ${res.status} ${(await res.text()).slice(0, 80)}`);
      }
      if (res.status === 204) continue;
      if (!res.ok) throw new Error(versuche.join(" | "));
      const data = await res.json();
      const roh = data.ergebnisliste || data.stellenangebote || data.stellenAngebote || data.ergebnisse || [];
      for (const j of roh) {
        const refnr = j.refnr || j.referenznummer || j.stellenangebotsId || j.id;
        if (!refnr || out.has(refnr)) continue;
        const lok = Array.isArray(j.stellenlokationen) ? j.stellenlokationen[0] : null;
        const o = j.arbeitsort || (lok && (lok.adresse || lok)) || {};
        out.set(refnr, {
          quelle: "Jobbörse",
          ids: ["job:" + refnr],
          titel: j.stellenangebotsTitel || j.titel || j.beruf || "(ohne Titel)",
          beschreibung: [j.beruf, j.titel].filter(Boolean).join(" "),
          auftraggeber: (typeof j.arbeitgeber === "object" ? j.arbeitgeber && (j.arbeitgeber.name || j.arbeitgeber.firmenname) : j.arbeitgeber) || j.arbeitgeberName || j.firma || j.firmenname || "",
          ort: [o.plz, o.ort].filter(Boolean).join(" "),
          nuts: [], cpv: [],
          frist: "",
          art: "Stellenanzeige",
          freiberuflich: angebotsart === 2,
          suchbegriff: begriff,
          veroeffentlicht: (j.aktuelleVeroeffentlichungsdatum || j.veroeffentlichungsdatum || j.datumErsteVeroeffentlichung || "").slice(0, 10),
          link: j.externeUrl || `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(refnr)}`,
        });
      }
    }
  }
  return [...out.values()];
}

async function holeTED(heute, R, bedingung = "") {
  const ab = new Date(heute.getTime() - R.TED_TAGE_ZURUECK * 864e5)
    .toISOString().slice(0, 10).replace(/-/g, "");
  const ft = R.TED_SUCHBEGRIFFE.map((b) => `FT ~ (${b})`).join(" OR ");
  const query = `buyer-country IN (DEU) AND publication-date >= ${ab} AND ${bedingung || `(${ft})`}`;
  const felderVoll = [
    "publication-number", "notice-type", "publication-date", "notice-title",
    "buyer-name", "buyer-city", "place-of-performance", "classification-cpv",
    "deadline-receipt-tender-date-lot", "description-proc", "winner-name",
    "buyer-email", "winner-email",
  ];
  // Ort/Land des Gewinners (für Brief und Büro-Anlage); kennt TED die Felder nicht, geht es ohne sie weiter
  const felderPlus = [...felderVoll, "winner-city", "winner-country"];
  const felderMin = ["publication-number", "notice-type", "notice-title", "buyer-name", "classification-cpv"];

  const ergebnisse = [];
  let token = null;
  let felder = felderPlus;
  for (let seite = 0; seite < 5; seite++) {
    const body = {
      query, fields: felder, limit: 100, scope: "ALL",
      paginationMode: "ITERATION", ...(token ? { iterationNextToken: token } : {}),
    };
    let res = await fetch(TED_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    // Falls TED ein Feld nicht kennt: erst ohne Gewinner-Ort, dann mit Minimal-Feldern probieren
    if (res.status === 400 && felder === felderPlus) {
      felder = felderVoll;
      res = await fetch(TED_URL, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ ...body, fields: felder }),
      });
    }
    if (res.status === 400 && felder === felderVoll) {
      felder = felderMin;
      res = await fetch(TED_URL, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ ...body, fields: felder }),
      });
    }
    if (!res.ok) throw new Error(`TED HTTP ${res.status}: ${(await res.text()).slice(0, 150)}`);
    const data = await res.json();
    const notices = data.notices || [];
    for (const n of notices) ergebnisse.push(tedNormalisieren(n));
    token = data.iterationNextToken;
    if (!token || notices.length < 100) break;
  }
  return ergebnisse;
}

function sprachwert(v) {
  // TED liefert mehrsprachige Felder als {deu: "...", eng: "..."} oder Listen
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(sprachwert).filter(Boolean).join("; ");
  if (typeof v === "object") {
    for (const k of ["deu", "DEU", "de", "eng", "ENG", "en"]) if (v[k] != null) return sprachwert(v[k]);
    const erster = Object.values(v)[0];
    return sprachwert(erster);
  }
  return String(v);
}
const liste = (v) => (v == null ? [] : Array.isArray(v) ? v.flat(3).map(String) : [String(v)]);

function ersteMail(v) {
  const m = JSON.stringify(v == null ? "" : v).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
  return m ? m[0] : "";
}

export function tedNormalisieren(n) {
  const nr = sprachwert(n["publication-number"]);
  const typ = sprachwert(n["notice-type"]).toLowerCase();
  const fristen = liste(n["deadline-receipt-tender-date-lot"]).sort();
  return {
    quelle: "TED",
    ids: ["ted:" + nr],
    // TED setzt "Deutschland – <CPV-Bezeichnung> – " vor den Titel: abschneiden
    titel: sprachwert(n["notice-title"]).replace(/^Deutschland\s*[–-]\s*[^–]+[–]\s*/, "") || "(ohne Titel)",
    beschreibung: sprachwert(n["description-proc"]),
    auftraggeber: sprachwert(n["buyer-name"]),
    ort: sprachwert(n["buyer-city"]),
    nuts: liste(n["place-of-performance"]),
    cpv: liste(n["classification-cpv"]),
    frist: fristen[0] ? fristen[0].slice(0, 10) : "",
    art: typ.startsWith("can") ? "Zuschlag" : typ.startsWith("pin") ? "Vorinformation" : "Ausschreibung",
    gewinner: einmal(sprachwert(n["winner-name"]).split(";")),
    mailAuftraggeber: ersteMail(n["buyer-email"]),
    mailGewinner: ersteMail(n["winner-email"]),
    // nur eindeutig, wenn es genau einen Gewinner gibt
    gewinnerOrt: einmal(sprachwert(n["winner-name"]).split(";")).includes(";") ? "" : sprachwert(n["winner-city"]).split(";")[0].trim(),
    gewinnerLand: einmal(sprachwert(n["winner-country"]).split(";")),
    link: `https://ted.europa.eu/de/notice/-/detail/${encodeURIComponent(nr)}`,
  };
}

// ---------------------------------------------------------------------
//  Quelle 2: service.bund.de (RSS, Bundesbehörden inkl. BImA)
// ---------------------------------------------------------------------
async function holeBund() {
  const res = await fetch(BUND_RSS, { headers: { accept: "application/rss+xml, application/xml" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  return parseRss(xml);
}

export function parseRss(xml) {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  return items.map((it) => {
    const tag = (n) => {
      const m = it.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`));
      return m ? entities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim() : "";
    };
    const beschreibung = tag("description").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const link = tag("link");
    const ag = beschreibung.match(/(?:Vergabestelle|Auftraggeber)\s*:?\s*([^|;]{3,120})/i);
    const frist = beschreibung.match(/(?:Angebotsfrist|Frist|Abgabefrist)[^0-9]{0,30}(\d{2}\.\d{2}\.\d{4})/i);
    return {
      quelle: "service.bund.de",
      ids: ["bund:" + (tag("guid") || link)],
      titel: tag("title") || "(ohne Titel)",
      beschreibung,
      auftraggeber: ag ? ag[1].trim() : "",
      ort: "",
      nuts: [],
      cpv: [],
      frist: frist ? frist[1].split(".").reverse().join("-") : "", // als JJJJ-MM-TT
      art: "Ausschreibung",
      mailAuftraggeber: ersteMail(beschreibung),
      link,
    };
  });
}

// ---------------------------------------------------------------------
//  Quelle: Vergabeplattform Berlin, vergebene Aufträge (RSS)
//  Auch kleine Aufträge unter der EU-Schwelle, mit Namen der beauftragten Firma.
//  https://www.berlin.de/vergabeplattform/veroeffentlichungen/info-19-20/
// ---------------------------------------------------------------------
async function holeBerlin() {
  const res = await fetch(BERLIN_RSS, { headers: { accept: "application/rss+xml, application/xml" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const liste = parseBerlin(await res.text());
  if (!liste.length) throw new Error("RSS ohne lesbare Einträge (Aufbau geändert?)");
  return liste;
}

export function parseBerlin(xml) {
  const items = String(xml).match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  return items.map((it) => {
    const roh = (n) => {
      const m = it.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`));
      return m ? entities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")) : "";
    };
    const text = roh("description").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const namen = ["Auftragsgegenstand", "Vergabestelle", "Beauftragtes Unternehmen", "Online seit"];
    const feld = (name) => {
      const m = text.match(new RegExp(`${name}:\\s*(.*?)\\s*(?=(?:${namen.join("|")}):|$)`));
      return m ? m[1].trim() : "";
    };
    const link = roh("link").trim();
    const seit = feld("Online seit").match(/(\d{2})\.(\d{2})\.(\d{4})/);
    return {
      quelle: "Vergabeplattform Berlin",
      ids: ["berlin:" + (link.match(/info-19-20\/(.+?)\/?$/) || [, link])[1]],
      titel: roh("title").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "(ohne Titel)",
      beschreibung: feld("Auftragsgegenstand"),
      auftraggeber: feld("Vergabestelle"),
      ort: "Berlin",
      nuts: [], cpv: [], frist: "",
      art: "Zuschlag",
      gewinner: feld("Beauftragtes Unternehmen"),
      veroeffentlicht: seit ? `${seit[3]}-${seit[2]}-${seit[1]}` : "",
      link,
    };
  }).filter((t) => t.gewinner && /^https:\/\/www\.berlin\.de\//.test(t.link));
}

function entities(s) {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([aou])uml;/gi, (_, v) => ({ a: "ä", o: "ö", u: "ü", A: "Ä", O: "Ö", U: "Ü" }[v]))
    .replace(/&szlig;/g, "ß").replace(/&nbsp;/g, " ")
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

// ---------------------------------------------------------------------
//  Quelle 3: oeffentlichevergabe.de, täglicher Open-Data-Export (OCDS, ZIP)
//  Doku: https://oeffentlichevergabe.de/documentation/swagger-ui/opendata/index.html
// ---------------------------------------------------------------------
async function holeOEV(tag) {
  const url = `${OEV_URL}?pubDay=${tag}&format=ocds.zip`;
  const res = await fetch(url);
  if (res.status === 404) return []; // an dem Tag nichts veröffentlicht
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const zip = new Uint8Array(await res.arrayBuffer());
  const out = [];
  for (const datei of await entpackeZip(zip)) {
    if (!/\.json$/i.test(datei.name)) continue;
    for (const rel of ocdsReleases(datei.text)) out.push(ocdsNormalisieren(rel));
  }
  return out;
}

export function ocdsReleases(text) {
  const raus = [];
  const nimm = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(nimm);
    if (Array.isArray(o.releases)) return o.releases.forEach(nimm);
    if (Array.isArray(o.records)) return o.records.forEach((r) => nimm(r.compiledRelease || r.releases));
    if (o.tender || o.ocid) raus.push(o);
  };
  try { nimm(JSON.parse(text)); }
  catch (_) { // JSON Lines
    for (const zeile of text.split("\n")) { if (zeile.trim()) try { nimm(JSON.parse(zeile)); } catch (_) {} }
  }
  return raus;
}

export function ocdsNormalisieren(r) {
  const t = r.tender || {};
  const parteien = r.parties || [];
  const buyer = parteien.find((p) => (p.roles || []).includes("buyer")) || r.buyer || {};
  const adr = buyer.address || {};
  const cpv = new Set();
  const nuts = new Set();
  (function lauf(o) {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(lauf);
    if (o.id && /cpv/i.test(o.scheme || "")) cpv.add(String(o.id));
    if (o.region && /^[A-Z]{2}[A-Z0-9]{0,3}$/.test(o.region)) nuts.add(o.region);
    for (const v of Object.values(o)) if (v && typeof v === "object") lauf(v);
  })({ t, adr, lots: t.lots, items: t.items, deliveryAddresses: t.deliveryAddresses });
  const tags = (r.tag || []).join(",");
  const uuid = (String(r.id || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0];
  const lieferanten = parteien.filter((p) => (p.roles || []).includes("supplier"));
  const gewinner = einmal(lieferanten.map((p) => p.name));
  const lots = Array.isArray(t.lots) ? t.lots : [];
  return {
    quelle: "oeffentlichevergabe.de",
    ids: ["oev:" + (r.id || r.ocid)],
    titel: t.title || (lots[0] && lots[0].title) || "(ohne Titel)",
    beschreibung: [t.description, ...lots.map((l) => `${l.title || ""} ${l.description || ""}`)].filter(Boolean).join("\n"),
    auftraggeber: buyer.name || "",
    ort: [adr.postalCode, adr.locality].filter(Boolean).join(" "),
    nuts: [...nuts],
    cpv: [...cpv],
    frist: ((t.tenderPeriod && t.tenderPeriod.endDate) || "").slice(0, 10),
    art: /award|contract/.test(tags) ? "Zuschlag" : /planning/.test(tags) ? "Vorinformation" : "Ausschreibung",
    gewinner,
    mailAuftraggeber: ersteMail(buyer.contactPoint && buyer.contactPoint.email),
    mailGewinner: ersteMail(lieferanten.map((p) => p.contactPoint && p.contactPoint.email)),
    // Anschrift/Telefon/Website des Gewinners, wenn die Bekanntmachung sie enthält (nur bei genau einem Gewinner)
    ...(lieferanten.length === 1 ? ocdsKontakt(lieferanten[0]) : {}),
    gewinnerLand: lieferanten.map((p) => (p.address || {}).countryName || (p.address || {}).country || "").filter(Boolean).join(";"),
    link: uuid ? `https://oeffentlichevergabe.de/ui/de/notice/${uuid}` : "https://oeffentlichevergabe.de/ui/de/search",
  };
}

// Kontakt einer OCDS-Partei (Firmendaten aus der Bekanntmachung, keine Personennamen)
export function ocdsKontakt(p) {
  const a = p.address || {}, c = p.contactPoint || {};
  const web = String(c.url || p.url || "").trim();
  return {
    gewinnerStrasse: String(a.streetAddress || "").trim(),
    gewinnerOrt: [a.postalCode, a.locality].filter(Boolean).join(" ").trim(),
    gewinnerTel: String(c.telephone || "").trim(),
    gewinnerWeb: /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}/i.test(web) ? web : "",
  };
}

// Minimaler ZIP-Entpacker (ohne Zusatzpakete), nutzt DecompressionStream
export async function entpackeZip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Keine gültige ZIP-Datei");
  const anzahl = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dateien = [];
  const dec = new TextDecoder();
  for (let i = 0; i < anzahl; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const methode = dv.getUint16(p + 10, true);
    const gross = dv.getUint32(p + 20, true);
    const nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), cLen = dv.getUint16(p + 32, true);
    const lokal = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nLen));
    p += 46 + nLen + xLen + cLen;
    if (name.endsWith("/")) continue;
    const lnLen = dv.getUint16(lokal + 26, true), lxLen = dv.getUint16(lokal + 28, true);
    const start = lokal + 30 + lnLen + lxLen;
    const daten = buf.subarray(start, start + gross);
    let bytes;
    if (methode === 0) bytes = daten;
    else if (methode === 8) {
      const stream = new Blob([daten]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else continue;
    dateien.push({ name, text: dec.decode(bytes) });
  }
  return dateien;
}

// ---------------------------------------------------------------------
//  Mail
//  Standard: Resend (resend.com, kostenlos bis 3.000 Mails/Monat).
//  Ohne eigene Domain geht der Versand von onboarding@resend.dev
//  an die Adresse, mit der du dich bei Resend angemeldet hast.
//  Alternative: Cloudflare-Mailversand (nur wenn die Domain bei Cloudflare liegt).
// ---------------------------------------------------------------------
async function sendeMail(env, { subject, html, text }) {
  if (env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_VON || "Ausschreibungs-Agent <onboarding@resend.dev>",
        to: [env.MAIL_AN], subject, html, text,
      }),
    });
    if (!res.ok) throw new Error(`Resend HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return;
  }
  if (env.EMAIL) return env.EMAIL.send({ to: env.MAIL_AN, from: env.MAIL_VON, subject, html, text });
  throw new Error("Kein Mailversand eingerichtet (RESEND_API_KEY fehlt)");
}
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function abschnitte(treffer, R) {
  const ausschr = treffer.filter((t) => t.art === "Ausschreibung" || t.art === "Vorinformation");
  return [
    ["Top-Treffer", ausschr.filter((t) => t.punkte >= R.SCHWELLE_TOP)],
    ["Zum Prüfen", ausschr.filter((t) => t.punkte < R.SCHWELLE_TOP)],
    ["Zuschläge (Gewinner für Sub-Aufträge ansprechen)", treffer.filter((t) => t.art === "Zuschlag")],
    ["Stellenanzeigen (Büros mit Personalbedarf)", treffer.filter((t) => t.art === "Stellenanzeige")],
  ];
}

// Eine Mail mit einem Abschnitt pro Fachgebiet
const MAX_ZUM_PRUEFEN = 15; // mehr "Zum Prüfen"-Treffer stehen nur in der App/Vorschau
const FARBEN = ["#2b6cb0", "#c05621", "#2f855a", "#6b46c1"];

function restTage(frist, heute) {
  if (!frist) return null;
  const f = Date.parse(frist.slice(0, 10) + "T23:59:59Z");
  return Number.isNaN(f) ? null : Math.floor((f - heute.getTime()) / 864e5);
}
const datumKurz = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "");
const badge = (text, bg, fg = "#fff") =>
  `<span style="display:inline-block;padding:1px 7px;margin:0 4px 2px 0;border-radius:10px;background:${bg};color:${fg};font-size:12px;white-space:nowrap">${text}</span>`;

// Mit KI-Note: beste Note zuerst, sonst nach Punkten
const kiNote = (t) => (t.ki && t.ki.note) || 0;
function sortiere(liste) {
  return [...liste].sort((a, b) => kiNote(b) - kiNote(a) || b.punkte - a.punkte || (a.frist || "9999").localeCompare(b.frist || "9999"));
}

// Zeile mit KI-Einschätzung (Sterne, Begründung, ggf. anderes Fachgebiet)
const KI_FARBE = { 5: "#276749", 4: "#2f855a", 3: "#b7791f", 2: "#a0aec0", 1: "#a0aec0" };
function kiZeile(t, R) {
  if (!t.ki || !t.ki.note) return "";
  const k = t.ki;
  const anders = k.fachgebiet === "keins" ? " · kein Fachgebiet"
    : k.fachgebiet && k.fachgebiet !== R.ID ? ` · eher <b>${esc(KI_FACH[k.fachgebiet])}</b>` : "";
  return `<div style="margin-top:4px;font-size:13px;color:${k.note <= 2 ? "#a0aec0" : "#2d3748"}"><span style="color:${KI_FARBE[k.note]};letter-spacing:1px" title="KI-Note ${k.note} von 5">${kiSterne(k.note)}</span> <b>KI ${k.note}/5</b>${anders}: ${esc(k.begruendung)}</div>`;
}

export function baueGesamtMail(teile, protokoll, heute) {
  const fehler = protokoll.filter((z) => /FEHLER/.test(z));
  let h = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;max-width:760px">
<h2 style="margin:0 0 10px">Ausschreibungen vom ${datumDE(heute)}</h2>`;
  if (fehler.length) {
    h += `<div style="background:#fff5f5;border:1px solid #feb2b2;color:#9b2c2c;padding:8px 12px;border-radius:4px;margin-bottom:12px">
<b>Achtung, nicht alle Quellen konnten gelesen werden:</b><br>${fehler.map(esc).join("<br>")}</div>`;
  }
  // Übersicht
  h += `<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;margin-bottom:8px;font-size:13px">
<tr style="background:#edf2f7"><th align="left">Fachgebiet</th><th>Top</th><th>Zum Prüfen</th><th>Zuschläge</th><th>Stellen</th><th>KI 4–5 ★</th><th>Frist ≤ 7 Tage</th></tr>`;
  teile.forEach((t, i) => {
    const [top, pruefen, zu, st] = abschnitte(t.neu, t.R).map(([, l]) => l.length);
    const eilig = t.neu.filter((x) => (x.art === "Ausschreibung" || x.art === "Vorinformation") && (restTage(x.frist, heute) ?? 99) <= 7).length;
    h += `<tr style="border-bottom:1px solid #e2e8f0"><td><span style="color:${FARBEN[i % 4]};font-weight:bold">■</span> ${esc(t.R.PROFIL)}</td>
<td align="center"><b>${top || "–"}</b></td><td align="center">${pruefen || "–"}</td><td align="center">${zu || "–"}</td><td align="center">${st || "–"}</td><td align="center" style="color:#2f855a"><b>${t.neu.filter((x) => kiNote(x) >= 4).length || "–"}</b></td><td align="center" style="color:${eilig ? "#c53030" : "#999"}">${eilig || "–"}</td></tr>`;
  });
  h += `</table>`;
  teile.forEach((t, i) => { h += baueAbschnitt(t.neu, t.R, FARBEN[i % 4], heute); });
  h += `<p style="color:#999;font-size:12px;margin-top:28px;border-top:1px solid #e2e8f0;padding-top:8px">${protokoll.map(esc).join("<br>")}</p></div>`;
  return h;
}

function karte(t, R, farbe, heute) {
  const rest = restTage(t.frist, heute);
  let frist = "";
  if (t.frist) {
    const txt = `Frist ${datumKurz(t.frist)}${rest != null ? ` · noch ${rest} ${rest === 1 ? "Tag" : "Tage"}` : ""}`;
    frist = badge(txt, rest != null && rest <= 7 ? "#c53030" : "#4a5568");
  }
  return `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px;border-left:4px solid ${farbe};background:#f7fafc"><tr><td style="padding:8px 12px">
<a href="${esc(t.link)}" style="font-weight:bold;color:${farbe};text-decoration:none">${esc(t.titel)}</a>
<div style="color:#4a5568;margin:2px 0 4px">${esc(t.auftraggeber || "Auftraggeber unbekannt")}${t.ort ? " · " + esc(t.ort) : ""}</div>
${t.art === "Zuschlag" && t.gewinner ? `<div style="margin:0 0 4px"><b>Gewinner:</b> ${esc(t.gewinner)}${[t.gewinnerStrasse, t.gewinnerOrt].filter(Boolean).length ? " · " + esc([t.gewinnerStrasse, t.gewinnerOrt].filter(Boolean).join(", ")) : ""}${t.gewinnerTel ? " · Tel. " + esc(t.gewinnerTel) : ""}</div>` : ""}
<div>${badge(t.punkte + " Punkte", farbe)}${frist}${t.art === "Vorinformation" ? badge("Vorinformation", "#d69e2e") : ""}${badge(esc(t.kategorie), "#e2e8f0", "#2d3748")}<span style="color:#a0aec0;font-size:12px">${esc(t.quelle)}</span></div>
${kiZeile(t, R)}<div style="color:#a0aec0;font-size:12px;margin-top:3px">Gefunden: ${esc(t.gruende.join(", "))}</div>${GEMEINSAM.mailEntwuerfe ? entwurfKnopf(t, R) : ""}
</td></tr></table>`;
}

function baueAbschnitt(treffer, R, farbe, heute = new Date()) {
  let h = `<h2 style="margin:26px 0 8px;padding:6px 10px;background:${farbe};color:#fff;border-radius:4px;font-size:17px">${esc(R.PROFIL)} (${treffer.length})</h2>`;
  if (!treffer.length) return h + `<p style="color:#718096;margin:0 0 8px">Heute nichts Neues.</p>`;
  const [[, top], [, pruefen], [, zuschlaege], [, jobs]] = abschnitte(treffer, R);
  if (top.length) {
    h += `<h3 style="margin:14px 0 6px;font-size:15px">Top-Treffer (${top.length})</h3>`;
    for (const t of sortiere(top)) h += karte(t, R, farbe, heute);
  }
  if (pruefen.length) {
    h += `<h3 style="margin:14px 0 6px;font-size:15px">Zum Prüfen (${pruefen.length})</h3>`;
    const liste = sortiere(pruefen);
    for (const t of liste.slice(0, MAX_ZUM_PRUEFEN)) h += karte(t, R, "#718096", heute);
    if (liste.length > MAX_ZUM_PRUEFEN)
      h += `<p style="color:#718096;font-size:13px">+ ${liste.length - MAX_ZUM_PRUEFEN} weitere mit weniger Punkten (vollständige Liste in der Desktop-App)</p>`;
  }
  if (zuschlaege.length) {
    h += `<h3 style="margin:14px 0 6px;font-size:15px">Zuschläge – Gewinner anrufen (${zuschlaege.length})</h3>${GEMEINSAM.mailEntwuerfe ? "" : `<p style="color:#718096;font-size:12px;margin:0 0 6px">Anrufen und allgemein fragen, ob sie etwas haben. Das gewonnene Los ist nur Info für dich, nicht ansprechen. Mail erst danach mit Bezug auf das Telefonat (Web-App: Büros → Anrufliste). Keine Werbe-Mail ohne Gespräch (UWG § 7).</p>`}
<table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:13px">`;
    for (const t of sortiere(zuschlaege)) {
      h += `<tr style="border-bottom:1px solid #e2e8f0;vertical-align:top"><td>
<a href="${esc(t.link)}" style="color:${farbe};font-weight:bold;text-decoration:none">${esc(t.titel)}</a><br>
<span style="color:#4a5568">${esc(t.auftraggeber || "")}</span> · <span style="color:#a0aec0">${t.gewerk ? esc(t.kategorie) + " · " : ""}${esc(t.quelle)} · ${t.punkte} Punkte</span>${kiZeile(t, R)}</td>
<td width="38%">Gewinner: <b>${esc(t.gewinner || "nicht angegeben")}</b>${GEMEINSAM.mailEntwuerfe ? entwurfKnopf(t, R) : ""}</td></tr>`;
    }
    h += `</table>`;
  }
  if (jobs.length) {
    h += `<h3 style="margin:14px 0 6px;font-size:15px">Stellenanzeigen – Büros mit Personalbedarf (${jobs.length})</h3>
<p style="color:#718096;font-size:12px;margin:0 0 6px">Wer Leute sucht, hat Arbeit übrig. Auf eine Anzeige darfst du dich melden, auch mit dem Angebot freier Mitarbeit.</p>
<table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:13px">`;
    for (const t of sortiere(jobs)) {
      h += `<tr style="border-bottom:1px solid #e2e8f0;vertical-align:top"><td>
<a href="${esc(t.link)}" style="color:${farbe};font-weight:bold;text-decoration:none">${esc(t.titel)}</a>${t.freiberuflich ? " " + badge("freie Mitarbeit", "#2f855a") : ""}<br>
<b>${esc(t.auftraggeber || "Arbeitgeber unbekannt")}</b>${t.ort ? " · " + esc(t.ort) : ""} · <span style="color:#a0aec0">${t.punkte} Punkte${t.veroeffentlicht ? " · seit " + datumKurz(t.veroeffentlicht) : ""}</span>${kiZeile(t, R)}</td></tr>`;
    }
    h += `</table>`;
  }
  return h;
}

// Knopf, der einen fertigen Entwurf im Mailprogramm öffnet (mailto-Link)
// Fertiger Anfrage-Entwurf (Empfänger, Betreff, Text) oder null
export function entwurfDaten(t, R) {
  const v = R.VORLAGEN && R.VORLAGEN[t.art];
  if (!v) return null;
  const an = t.art === "Zuschlag" ? t.mailGewinner : t.mailAuftraggeber;
  const fuell = (s) => s.replace(/\{(\w+)\}/g, (_, k) => (t[k] != null ? String(t[k]) : ""));
  const a = R.ABSENDER || {};
  const gruss = [a.name, a.firma, a.telefon, a.web].filter(Boolean).join("\n");
  return { an: an || "", betreff: fuell(v.betreff), text: fuell(v.text) + "\n" + gruss };
}

// Knopf, der einen fertigen Entwurf im Mailprogramm öffnet (mailto-Link)
export function entwurfKnopf(t, R) {
  const e = entwurfDaten(t, R);
  if (!e) return "";
  const href = `mailto:${encodeURIComponent(e.an)}?subject=${encodeURIComponent(e.betreff)}` +
    `&body=${encodeURIComponent(e.text)}`;
  const hinweis = e.an ? `an ${esc(e.an)}` : "Adresse fehlt, bitte selbst eintragen";
  return `<br><a href="${esc(href)}" style="display:inline-block;margin-top:6px;padding:5px 10px;background:#2b6cb0;color:#fff;border-radius:4px;text-decoration:none;font-size:13px">Anfrage-Entwurf öffnen</a> <span style="color:#999;font-size:12px">${hinweis}</span>`;
}

// Treffer für die Desktop-App (daten/treffer.json): nur öffentliche Angaben
export function trefferFuerApp(ergebnis, tag) {
  const out = [];
  for (const [pid, liste] of Object.entries(ergebnis.treffer)) {
    const R = PROFILE[pid];
    for (const t of liste) {
      out.push({
        id: `${pid}|${t.ids[0]}`,
        bereich: R.BEREICH, fachgebiet: pid, fachgebietName: R.PROFIL, gefunden: tag,
        titel: t.titel, auftraggeber: t.auftraggeber || "", ort: t.ort || "",
        art: t.art, kategorie: t.kategorie || "", punkte: t.punkte,
        top: t.punkte >= R.SCHWELLE_TOP, frist: t.frist || "",
        gewinner: t.gewinner || "", mailGewinner: t.mailGewinner || "", mailAuftraggeber: t.mailAuftraggeber || "",
        ...Object.fromEntries(["gewinnerStrasse", "gewinnerOrt", "gewinnerTel", "gewinnerWeb", "gewinnerLand"].filter((k) => t[k]).map((k) => [k, t[k]])),
        quelle: t.quelle, link: t.link,
        gruende: t.gruende || [], cpv: (t.cpv || []).slice(0, 10),
        beschreibung: String(t.beschreibung || "").replace(/\s+/g, " ").trim().slice(0, 1500),
        entwurf: entwurfDaten(t, R),
        ...(t.ki ? { ki: t.ki } : {}),
      });
    }
  }
  return out;
}

function baueText(treffer, R) {
  let s = "";
  for (const [titel, liste] of abschnitte(treffer, R)) {
    if (!liste.length) continue;
    s += `\n== ${titel} ==\n`;
    for (const t of sortiere(liste)) s += `\n${t.titel}\n${t.auftraggeber} ${t.ort}\n${t.kategorie}, ${t.punkte} Punkte, ${t.art}${t.frist ? ", Frist " + t.frist : ""}${t.ki ? `\nKI ${t.ki.note}/5: ${t.ki.begruendung}` : ""}\n${t.link}\n`;
  }
  return s || "Heute nichts Neues.\n";
}

function tagDavor(d, n) { return new Date(d.getTime() - n * 864e5).toISOString().slice(0, 10); }
function datumDE(d) { return d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" }); }
