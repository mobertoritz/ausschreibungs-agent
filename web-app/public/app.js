// =====================================================================
//  Auftragsmanager – Web-App (läuft im Browser, auf Android als App installierbar)
//  Daten liegen in der Cloudflare-Datenbank, siehe src/index.js
// =====================================================================
"use strict";

const STATUS = ["Neu", "Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "In Arbeit", "Abgeschlossen", "Verloren", "Passt nicht"];
const ERLEDIGT = new Set(["Abgeschlossen", "Verloren", "Passt nicht"]);
const PROJEKT = new Set(["Gewonnen", "In Arbeit"]);
const PIPELINE = ["Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "In Arbeit", "Abgeschlossen"];
const FACH = { bim: "BIM/CAD", heizlast: "Heizlast/TGA", entwaesserung: "Entwässerung", eigen: "Eigene" };
const GRUENDE = ["Bauleistung / Lieferung, keine Planung", "Falsches Fachgebiet", "Zu groß / Generalplanung", "Zu weit weg",
  "Nur Wartung / Betrieb", "Frist zu knapp", "Schon bekannt / doppelt"];
// Offene Ausschreibungen/Vorinformationen liefert der Agent nicht mehr (nur Zuschläge + Stellenanzeigen).
// Alte, unbearbeitete bleiben in der Datenbank, werden aber ausgeblendet.
const ALT_ARTEN = new Set(["Ausschreibung", "Vorinformation"]);
const ausgeblendet = (d) => ALT_ARTEN.has(d.art) && !d.eigen && (d.status || "Neu") === "Neu";
const KI_GUT = "KI: passt gut (4–5 ★)";
const KI_FACH = { bim: "BIM", heizlast: "Heizlast/TGA", entwaesserung: "Entwässerung", keins: "keins" };
const kiNote = (d) => (d.ki && d.ki.note) || 0;
const kiSterne = (n) => "★".repeat(n) + "☆".repeat(5 - n);
const ANSICHTEN = ["Offene", KI_GUT, "Zuschläge", "Stellenanzeigen", "Alle", "Ungelesen", "Laufende Projekte", "Frist in 7 Tagen", "Wiedervorlage fällig", ...STATUS, "Alte Ausschreibungen"];
const BUERO_STATUS = ["Neu", "Brief geplant", "Brief geschickt", "2. Brief geschickt", "Gespräch", "Antwort erhalten", "Kunde", "Kein Bedarf", "Kein Interesse / Sperre"];
const BUERO_AKTIV = new Set(["Gespräch", "Antwort erhalten", "Kunde"]);
const LEISTUNGEN = ["Entwässerung", "Heizlast", "BIM"];
const AUSTRAGEN = "Sie möchten keine weiteren Schreiben von mir? Eine kurze Nachricht genügt, dann nehme ich Sie aus meiner Liste.";
const BRIEF_VORLAGEN = {
  "Entwässerung": {
    betreff: "Entwässerungsanträge als Zuarbeit – schnell, prüffähig, zum Festpreis",
    text: "Sehr geehrte Damen und Herren,\n\n{bezug}ich bin technischer Zeichner und Systemplaner und erstelle für Planungsbüros Entwässerungsgesuche nach DIN 1986-100 und DIN EN 12056: Lagepläne und Grundrisse der Grundstücksentwässerung, Schnitte, Bemessung der Leitungen, Überflutungs- und Rückhaltenachweis sowie die Formulare der jeweiligen Stadt.\n\nSie geben mir Ihre Pläne (DWG, PDF oder IFC), ich liefere die fertigen Unterlagen zur Unterschrift durch Ihren Bauvorlageberechtigten. Prüffähig in der Regel in 5 Werktagen, zum Festpreis ab 750 € für ein Einfamilienhaus (Kleinunternehmer, ohne Umsatzsteuer). Umfang, Unterlagen und Ablauf: bimundcad.de/entwaesserungsgesuche.html\n\nDas lohnt sich für Sie, wenn Entwässerungsanträge bei Ihnen Zeit binden, die im Entwurf fehlt, oder wenn Spitzen abgefangen werden müssen.\n\nEin Beispielplan liegt bei. Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann melden Sie sich gern per Mail an {mail} oder unter {telefon}.",
  },
  "Heizlast": {
    betreff: "Raumweise Heizlast nach DIN EN 12831 als externe Zuarbeit",
    text: "Sehr geehrte Damen und Herren,\n\n{bezug}ich bin technischer Zeichner und Systemplaner und rechne für TGA-Büros die raumweise Heizlast nach DIN EN 12831-1 aus Grundrissen, Schnitten und Bauteilaufbauten. Auf Wunsch kommen Heizflächenauslegung, hydraulischer Abgleich und das Zeichnen von TGA-Plänen in CAD oder im BIM-Modell dazu.\n\nSie bekommen eine nachvollziehbare Berechnung mit allen Randbedingungen als PDF, damit Ihr Projektleiter sie prüfen und übernehmen kann.\n\nGerade in den Leistungsphasen 3 und 5 entlastet das Ihr Team, ohne dass Sie jemanden einstellen müssen. Abrechnung pro Projekt oder nach Stunden.\n\nEin anonymisiertes Beispiel liegt bei. Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann erreichen Sie mich unter {mail} oder {telefon}.",
  },
  "BIM": {
    betreff: "Attribute, Positionsnummern und Ortskennzeichnung im BIM-Modell – als Zuarbeit",
    text: "Sehr geehrte Damen und Herren,\n\n{bezug}bei öffentlichen Auftraggebern wie dem BLB NRW stecken in BIM-Projekten viele Stunden Datenpflege: Attribute nach AIA befüllen und prüfen, Positionsnummern vergeben, Ortskennzeichnung (OKS) einpflegen, Listen ein- und auslesen.\n\nGenau diese Arbeit übernehme ich als technischer Zeichner und Systemplaner. Zuletzt habe ich für ein BLB-NRW-Projekt Leuchten mit Positionsnummern und Ortskennzeichnung im Modell versehen. Ich liefere geprüfte Modelle mit Prüfprotokoll zurück.\n\nSie sparen damit teure Architekten- und Ingenieurstunden für Routinearbeit und halten die AIA-Termine.\n\nHaben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann melden Sie sich unter {mail} oder {telefon}. Ich zeige Ihnen gern in 15 Minuten am Bildschirm, wie das bei Ihnen aussehen könnte.",
  },
};

// ---------------------------------------------------------------------
//  Zustand
// ---------------------------------------------------------------------
const S = {
  reiter: localStorage.getItem("reiter") || "heute",
  treffer: [], bueros: [], einst: {},
  ansicht: "Offene", fach: "Alle", land: "Alle", umkreis: "", suche: "",
  bStatus: "Alle",
  aktuell: null, bAktuell: null, sort: "gefunden", grenze: 60,
  plz: null, namen: null, heimat: null,
};

// ---------------------------------------------------------------------
//  Hilfsfunktionen
// ---------------------------------------------------------------------
const $ = (s, el = document) => el.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const heute = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
function datum(s) {
  s = String(s || "").trim().slice(0, 10);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  return null;
}
const iso = (d) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
const de = (d) => d ? d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
const plusTage = (n) => { const d = heute(); d.setDate(d.getDate() + n); return d; };
function tageText(d) {
  if (!d) return "";
  const n = Math.round((d - heute()) / 864e5);
  return n === 0 ? "heute" : n === 1 ? "morgen" : n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`;
}
function alsEuro(s) {
  let t = String(s || "").toLowerCase().replace(/€|eur|\s/g, "");
  if (!t) return null;
  let f = 1;
  if (/t(sd)?$/.test(t)) { f = 1000; t = t.replace(/t(sd)?$/, ""); }
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/\.\d{3}$/.test(t)) t = t.replace(/\./g, "");
  const n = parseFloat(t);
  return isNaN(n) ? null : n * f;
}
const euro = (n) => n ? Math.round(n).toLocaleString("de-DE") + " €" : "";
function km(a, b) {
  const r = Math.PI / 180, la1 = a[0] * r, la2 = b[0] * r, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r;
  const h = Math.sin(dla / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(h)));
}
function toast(t, ms = 2600) {
  const el = $("#toast"); el.textContent = t; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), ms);
}
function oeffnen(url) { window.open(url, "_blank", "noopener"); }
function mailto(an, betreff, text) {
  location.href = `mailto:${encodeURIComponent(an || "")}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`;
}
function download(name, inhalt, typ) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([inhalt], { type: typ }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------------------------------------------------------------
//  Server
// ---------------------------------------------------------------------
async function api(pfad, methode = "GET", daten) {
  let r;
  try {
    r = await fetch("/api" + pfad, {
      method: methode, credentials: "same-origin",
      headers: daten ? { "content-type": "application/json" } : {},
      body: daten ? JSON.stringify(daten) : undefined,
    });
  } catch { const e = new Error("keine Verbindung zum Server"); e.netz = true; throw e; }
  if (r.status === 401 && pfad !== "/login") { zeigeLogin(); throw new Error("Bitte anmelden"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.fehler || "Fehler " + r.status);
  return j;
}
// Speichern. Änderungen (PUT) überstehen ein kurzes Funkloch: Die App versucht es von selbst noch ein paar Mal.
// Änderungen am selben Eintrag laufen nacheinander, damit nie eine ältere eine neuere überschreibt.
// POST (Anlegen, Senden) wird nie wiederholt, sonst entstünde etwas doppelt.
const SPEICHER_PAUSEN = [1500, 4000, 10000];
const speicherKette = new Map();
async function speichere(pfad, methode, daten) {
  if (methode !== "PUT") {
    try { return await api(pfad, methode, daten); }
    catch (e) { toast("Nicht gespeichert: " + e.message, 5000); throw e; }
  }
  const lauf = (speicherKette.get(pfad) || Promise.resolve()).catch(() => {}).then(() => speichereMitGeduld(pfad, daten));
  speicherKette.set(pfad, lauf);
  try { return await lauf; }
  finally { if (speicherKette.get(pfad) === lauf) speicherKette.delete(pfad); }
}
async function speichereMitGeduld(pfad, daten) {
  for (let i = 0; ; i++) {
    try {
      const r = await api(pfad, "PUT", daten);
      if (i) toast("Verbindung ist wieder da, alles gespeichert.");
      return r;
    } catch (e) {
      if (!e.netz || i >= SPEICHER_PAUSEN.length) { toast(`Nicht gespeichert: ${e.message}.${e.netz ? " Bitte die letzte Änderung noch einmal machen." : ""}`, e.netz ? 12000 : 5000); throw e; }
      toast("Keine Verbindung. Ich versuche weiter zu speichern …", SPEICHER_PAUSEN[i] + 3000);
      await new Promise((r) => setTimeout(r, SPEICHER_PAUSEN[i]));
    }
  }
}
window.addEventListener("beforeunload", (e) => { if (speicherKette.size) e.preventDefault(); });

async function laden() {
  // Alles gleichzeitig holen statt nacheinander; Google Kalender (langsam) kommt nach
  const [d] = await Promise.all([api("/alles"), plzLaden(), aufgabenLaden(), window.zeitenLaden ? zeitenLaden() : null,
    window.geldLaden ? geldLaden().catch(() => {}) : null, window.anfragenLaden ? anfragenLaden() : null, window.projekteLaden ? projekteLaden() : null,
    window.shkLaden ? shkLaden().catch(() => {}) : null]);
  S.treffer = d.treffer; S.bueros = d.bueros; S.einst = d.einstellungen || {};
  await ortsdaten();
  S.treffer.forEach(ableiten);
  S.bueros.forEach(bueroAbleiten);
  if (window.shkAbleiten && typeof SHK !== "undefined") (SHK.liste || []).forEach(shkAbleiten); // Entfernungen brauchen den Standort
  laden.zeit = Date.now();
  if (window.kGoogleLaden) {
    const vorher = K.googleZeit;
    kGoogleLaden().then(() => { if (K.googleZeit !== vorher && K.google.eingerichtet && S.reiter === "heute" && ruhig()) render(); });
  }
}
// Niemand tippt gerade und kein Fenster ist offen: neu zeichnen stört nicht
const fensterOffen = () => !!$(".dialog-hg, .palette-hg, .menue, .mehr-hg, .glocke-panel, .hlz-hg, .druck-ebene");
const ruhig = () => !fensterOffen() && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
// Cursor steht noch in einem leeren Textfeld (z. B. nach „Neue Aufgabe“): stört auch nicht, danach wieder hineinsetzen
const leeresFeld = () => { const f = document.activeElement; return !fensterOffen() && f.id && !f.value && /^(text|search)$/.test(f.type) ? f.id : ""; };

// Zurück in der App (z. B. am Handy etwas geändert, jetzt am PC): nach 5 Minuten still auffrischen.
// Nur in Reitern ohne offene Formulare, die Eingaben verlieren könnten.
const AUFFRISCHEN = new Set(["heute", "todos", "kalender", "pipeline", "akquise", "freigaben"]);
async function auffrischen() {
  const darf = () => laden.zeit && document.visibilityState === "visible" && AUFFRISCHEN.has(S.reiter) && (ruhig() || leeresFeld()) && !speicherKette.size && !(S.reiter === "freigaben" && typeof FG !== "undefined" && FG.offen);
  if (!darf() || Date.now() - laden.zeit < 5 * 60e3 || auffrischen.laeuft) return;
  auffrischen.laeuft = true;
  try {
    await Promise.all([laden(), typeof freigabenLaden === "function" ? freigabenLaden() : null, typeof hlLaden === "function" ? hlLaden().catch(() => {}) : null]);
    if (darf()) { const y = scrollY, feld = leeresFeld(); render(); if (feld) document.getElementById(feld)?.focus(); scrollTo(0, y); }
  } catch { /* offline: alte Anzeige bleibt */ }
  finally { auffrischen.laeuft = false; }
}
document.addEventListener("visibilitychange", auffrischen);

async function plzLaden() {
  if (S.plz) return;
  try { S.plz = await (await fetch("/plz.json")).json(); } catch { S.plz = {}; }
  S.namen = {};
  for (const k of Object.keys(S.plz).sort()) {
    const n = norm(S.plz[k][2]);
    if (!(n in S.namen)) S.namen[n] = k;
    const erst = n.split(" ")[0];
    if (!(erst in S.namen)) S.namen[erst] = k;
  }
}
async function ortsdaten() {
  await plzLaden();
  const h = findeOrt(S.einst.standort_plz);
  S.heimat = h && h.lat != null ? [h.lat, h.lon] : null;
}
const norm = (t) => String(t || "").toLowerCase().replace(/\(.*?\)|,.*$/g, "").replace(/-/g, " ").replace(/\s+/g, " ").trim();
function findeOrt(text) {
  const t = String(text || "");
  const m = t.match(/\b(\d{5})\b/);
  if (m) {
    const p = S.plz && S.plz[m[1]];
    return p ? { plz: m[1], lat: p[0], lon: p[1], ort: p[2], land: p[3] } : { plz: m[1] };
  }
  const n = norm(t.replace(/\d+/g, ""));
  for (const k of [n, n.split(" ")[0]]) {
    if (k && S.namen && S.namen[k]) { const p = S.plz[S.namen[k]]; return { plz: S.namen[k], lat: p[0], lon: p[1], ort: p[2], land: p[3] }; }
  }
  return null;
}

function ableiten(d) {
  const h = heute(), in7 = plusTage(7);
  d.frist_d = datum(d.frist); d.wv_d = datum(d.wiedervorlage);
  const g = findeOrt(d.ort) || findeOrt(d.auftraggeber);
  d.plz = g ? g.plz : ""; d.land = g && g.land || "";
  d.ortname = g && g.ort || String(d.ort || "").replace(/^\d{5}\s*/, "");
  d.km = S.heimat && g && g.lat != null ? km(S.heimat, [g.lat, g.lon]) : null;
  d.offen = !ERLEDIGT.has(d.status);
  d.fristbald = !!(d.frist_d && d.frist_d >= h && d.frist_d <= in7 && d.offen);
  d.wvfaellig = !!(d.wv_d && d.wv_d <= h && d.offen);
}
function bueroAbleiten(b) {
  const g = b.ort ? findeOrt(b.ort) : null;
  b.plz = g ? g.plz : ""; b.land = g && g.land || "";
  b.ortname = g && g.ort || String(b.ort || "").replace(/^\d{5}\s*/, "");
  b.km = S.heimat && g && g.lat != null ? km(S.heimat, [g.lat, g.lon]) : null;
  b.wv_d = datum(b.wiedervorlage);
  b.fach = [...new Set((b.herkunft || []).map((x) => FACH[x.fachgebiet]).filter(Boolean))].join(", ");
}

// ---------------------------------------------------------------------
//  Filter
// ---------------------------------------------------------------------
function passtRegion(x) {
  if (S.land !== "Alle" && x.land !== S.land) return false;
  if (S.umkreis && (x.km == null || x.km > +S.umkreis)) return false;
  return true;
}
function passtTreffer(d, mitAnsicht = true) {
  if (S.fach !== "Alle" && d.fachgebiet !== S.fach) return false;
  if (!passtRegion(d)) return false;
  if (S.suche) {
    const heu = [d.titel, d.auftraggeber, d.ort, d.plz, d.gewinner, d.notiz, d.kategorie, d.beschreibung].join(" ").toLowerCase();
    if (!S.suche.toLowerCase().split(/\s+/).every((w) => heu.includes(w))) return false;
  }
  if (!mitAnsicht) return true;
  const a = S.ansicht;
  if (a === "Alte Ausschreibungen") return ausgeblendet(d);
  if (ausgeblendet(d)) return false;
  if (a === "Zuschläge") return d.art === "Zuschlag" && d.offen;
  if (a === "Stellenanzeigen") return d.art === "Stellenanzeige" && d.offen;
  if (a === "Offene") return d.offen;
  if (a === "Ungelesen") return !d.gelesen;
  if (a === KI_GUT) return d.offen && kiNote(d) >= 4;
  if (a === "Laufende Projekte") return PROJEKT.has(d.status);
  if (a === "Frist in 7 Tagen") return d.fristbald;
  if (a === "Wiedervorlage fällig") return d.wvfaellig;
  if (STATUS.includes(a)) return d.status === a;
  return true;
}
const SORT = {
  gefunden: [(d) => `${d.gefunden || ""}|${String(d.punkte || 0).padStart(4, "0")}`, -1, "Neueste"],
  punkte: [(d) => +d.punkte || 0, -1, "Punkte"],
  ki: [(d) => kiNote(d) * 1000 + (+d.punkte || 0), -1, "KI-Note"],
  frist: [(d) => d.frist_d ? iso(d.frist_d) : "9999", 1, "Frist"],
  plz: [(d) => d.plz || "99999", 1, "PLZ"],
  km: [(d) => d.km ?? 99999, 1, "Entfernung"],
  wv: [(d) => d.wv_d ? iso(d.wv_d) : "9999", 1, "Wiedervorlage"],
};
function sortiert(liste) {
  const [f, r] = SORT[S.sort] || SORT.gefunden;
  return liste.sort((a, b) => (f(a) > f(b) ? r : f(a) < f(b) ? -r : 0));
}

// ---------------------------------------------------------------------
//  Oberfläche
// ---------------------------------------------------------------------
// REITER: alle Ansichten der App. Was davon wo im Menü steht, regelt MENUE darunter.
// shk.js und karte.js hängen sich in „Akquise“ ein, kontakte.js legt „Stammdaten“ an.
const REITER = [
  ["Start", [["heute", "Übersicht", "home"], ["todos", "To-dos", "check"], ["kalender", "Kalender", "kalender"]]],
  ["Akquise", [["anfragen", "Anfragen", "brief"], ["auftraege", "Ausschreibungen", "inbox"], ["pipeline", "Pipeline", "spalten"], ["bueros", "Büros", "gebaeude"]]],
  ["Projekte", [["projekte", "Projekte", "ordner"], ["heizlast", "Heizlast", "flamme"], ["zeit", "Zeiterfassung", "uhr"], ["nachfassen", "Nachfassen", "nachfassen"]]],
  ["Finanzen", [["geld", "Geld", "euro"], ["kennzahlen", "Kennzahlen", "diagramm"]]],
];
// Menü: 11 Einträge. Verwandte Ansichten teilen sich einen Eintrag und stehen dort oben als Umschalter:
// [Gruppe, [[Name im Menü, [[Reiter, Name im Umschalter], …]], …]]
const MENUE = [
  ["Täglich", [["Übersicht", [["heute"]]], ["Freigaben", [["freigaben", "Freigaben"], ["nachfassen", "Nachfassen"]]], ["To-dos", [["todos"]]], ["Kalender", [["kalender"]]]]],
  ["Arbeit", [["Projekte", [["projekte", "Projekte"], ["heizlast", "Heizlast"]]], ["Zeiterfassung", [["zeit"]]]]],
  ["Neue Aufträge", [["Anfragen", [["anfragen"]]], ["Akquise", [["akquise", "Heute"], ["bueros", "Büros"], ["shk", "SHK-Partner"], ["karte", "Karte"]]], ["Ausschreibungen", [["auftraege", "Liste"], ["pipeline", "Pipeline"]]]]],
  ["Büro", [["Kontakte", [["kontakte"]]], ["Geld", [["geld", "Geld"], ["kennzahlen", "Kennzahlen"]]]]],
];
// Menü mit den Symbolen aus REITER. Ein neuer Reiter, der in MENUE noch fehlt, erscheint unter „Weitere“ statt zu verschwinden.
function menueGruppen() {
  const da = new Map(REITER.flatMap(([, l]) => l.map((x) => [x[0], x])));
  const g = MENUE.map(([name, l]) => [name, l.map(([t, u]) => ({ t, unter: u.filter(([k]) => da.has(k)) })).filter((p) => p.unter.length)
    .map((p) => ({ ...p, k: p.unter[0][0], ic: da.get(p.unter[0][0])[2] }))]);
  MENUE.forEach(([, l]) => l.forEach(([, u]) => u.forEach(([k]) => da.delete(k))));
  if (da.size) g.push(["Weitere", [...da.values()].map(([k, t, ic]) => ({ t, k, ic, unter: [[k, t]] }))]);
  return g.filter(([, l]) => l.length);
}
const menuePunkt = (r) => menueGruppen().flatMap(([, l]) => l).find((p) => p.unter.some(([k]) => k === r));

// Handy: feste Leiste unten mit den vier häufigsten Reitern, alles andere unter „Mehr“
const UNTEN = [["heute", "Übersicht", "home"], ["todos", "To-dos", "check"], ["projekte", "Projekte", "ordner"], ["heizlast", "Heizlast", "flamme"]];
const REITER_NAME = Object.fromEntries(REITER.flatMap(([, l]) => l.map(([k, t]) => [k, t])));
function render() {
  const n = S.treffer.filter((d) => (d.wvfaellig || d.fristbald) && !ausgeblendet(d)).length;
  const laender = [...new Set([...S.treffer, ...S.bueros].map((x) => x.land).filter(Boolean))].sort();
  const tn = typeof tagZahl === "function" ? tagZahl() : n;
  const zahl = (k) => k === "heute" && tn ? `<span class="zahl blau">${tn}</span>`
    : k === "todos" && aHeuteZahl() ? `<span class="zahl blau">${aHeuteZahl()}</span>`
    : k === "projekte" && typeof pjOffenZahl === "function" && pjOffenZahl() ? `<span class="zahl blau">${pjOffenZahl()}</span>`
    : k === "anfragen" && typeof anOffenZahl === "function" && anOffenZahl() ? `<span class="zahl">${anOffenZahl()}</span>`
    : k === "nachfassen" && typeof nachfassenZahl === "function" && nachfassenZahl() ? `<span class="zahl gelb">${nachfassenZahl()}</span>`
    : k === "freigaben" && typeof fgZahl === "function" && fgZahl() ? `<span class="zahl">${fgZahl()}</span>`
    : k === "auftraege" && S.treffer.some((d) => !d.gelesen && !ausgeblendet(d)) ? `<span class="zahl grau">${S.treffer.filter((d) => !d.gelesen && !ausgeblendet(d)).length}</span>` : "";
  const i = window.ICON || {};
  const gruppen = menueGruppen(), punkt = menuePunkt(S.reiter);
  // Zahl am Menüpunkt: die der ersten Ansicht, sonst die einer weiteren (damit nichts Offenes verborgen bleibt)
  const zahlM = (p) => p.unter.map(([k]) => zahl(k)).find(Boolean) || "";
  $("#app").innerHTML = `
    <header class="kopf">
      <h1>${esc(punkt ? punkt.t : "Auftragsmanager")}</h1>
      <button id="suchen" class="suchknopf" title="Alles durchsuchen (Strg+K)">${i.suche || "🔍"}<span>Suchen oder Befehl …</span><kbd>Strg K</kbd></button>
      <span id="uhr-mini"></span>
      <button id="glocke" class="ikon" title="Erinnerungen">${i.glocke || "🔔"}<span class="zahl" hidden></span></button>
      <button id="holen" class="ikon" title="Neue Treffer holen">${i.sync || "⟳"}</button>
      <button id="plus" class="ikon haupt" title="Neu …">${i.plus || "＋"}</button>
      <button id="menue" class="ikon" title="Menü">${i.mehr || "⋮"}</button>
    </header>
    <nav class="reiter">
      <div class="marke"><img src="/icon-192.png" alt=""><div><b>Auftragsmanager</b><small>Heizlast · BIM und CAD</small></div></div>
      ${gruppen.map(([g, l]) => `<div class="r-gruppe">${g}</div>` + l.map((p) =>
        `<button data-r="${p.k}" class="${p.k === punkt?.k ? "an" : ""}">${i[p.ic] || ""}<span class="r-text">${esc(p.t)}</span>${zahlM(p)}</button>`).join("")).join("")}
      <div class="r-fuss">
        <button id="thema" title="Hell / Dunkel (Strg+Shift+L)">${i.mond || "◐"}<span class="r-text">Darstellung</span></button>
        <button id="tasten" title="Tastenkürzel (?)">${i.tastatur || "⌨"}<span class="r-text">Tastenkürzel</span></button>
      </div>
    </nav>
    <nav class="unten" aria-label="Hauptnavigation">
      ${UNTEN.map(([k, t, ic]) => `<button data-r="${k}" class="${S.reiter === k ? "an" : ""}">${i[ic] || ""}<span>${t}</span>${zahl(k)}</button>`).join("")}
      <button id="mehr-reiter" class="${UNTEN.some(([k]) => k === S.reiter) ? "" : "an"}">${i.mehrfach || "☰"}<span>${UNTEN.some(([k]) => k === S.reiter) ? "Mehr" : esc(punkt ? punkt.t : "Mehr")}</span>${gruppen.some(([, l]) => l.some((p) => !UNTEN.some(([u]) => u === p.k) && zahlM(p))) ? '<span class="punkt"></span>' : ""}</button>
    </nav>
    ${punkt && punkt.unter.length > 1 ? `<nav class="unterreiter" aria-label="${esc(punkt.t)}">${punkt.unter.map(([k, t]) =>
      `<button data-r="${k}" class="${S.reiter === k ? "an" : ""}"${S.reiter === k ? ' aria-current="page"' : ""}>${esc(t)}${k === punkt.k ? "" : zahl(k)}</button>`).join("")}</nav>` : ""}
    ${["heute", "todos", "geld", "kalender", "zeit", "anfragen", "projekte", "heizlast", "nachfassen", "kennzahlen", "kontakte", "freigaben"].includes(S.reiter) ? "" : `
    <div class="filter">
      <input type="search" id="suche" placeholder="Liste filtern …" value="${esc(S.suche)}">
      ${S.reiter === "auftraege" ? `<select id="ansicht">${ANSICHTEN.map((a) => `<option ${a === S.ansicht ? "selected" : ""}>${a}</option>`).join("")}</select>
        <select id="sort">${Object.entries(SORT).map(([k, v]) => `<option value="${k}" ${k === S.sort ? "selected" : ""}>Sortierung: ${v[2]}</option>`).join("")}</select>` : ""}
      ${S.reiter === "bueros" ? `<select id="bstatus"><option>Alle</option>${BUERO_STATUS.map((a) => `<option ${a === S.bStatus ? "selected" : ""}>${a}</option>`).join("")}</select>` : ""}
      ${S.reiter !== "bueros" ? `<select id="fach"><option value="Alle">Alle Fachgebiete</option>${Object.entries(FACH).map(([k, v]) => `<option value="${k}" ${k === S.fach ? "selected" : ""}>${v}</option>`).join("")}</select>` : ""}
      <select id="land"><option value="Alle">Alle Bundesländer</option>${laender.map((l) => `<option ${l === S.land ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <select id="umkreis"><option value="">ganz Deutschland</option>${[50, 100, 150, 200, 300, 500].map((k) => `<option value="${k}" ${String(k) === S.umkreis ? "selected" : ""}>bis ${k} km</option>`).join("")}</select>
      ${S.umkreis && !S.heimat ? `<span class="klein">Für den Umkreis im Menü unter Einstellungen deine PLZ eintragen.</span>` : ""}
    </div>`}
    <main id="inhalt"></main>`;
  document.querySelectorAll(".reiter button[data-r], .unten button[data-r], .unterreiter button").forEach((b) => b.onclick = () => geheZu(b.dataset.r));
  $("#mehr-reiter").onclick = () => mehrReiter(zahlM);
  $("#holen").onclick = holen;
  $("#plus").onclick = (e) => (window.neuMenue ? neuMenue(e) : eigenerAuftrag());
  if (window.kopfBinden) kopfBinden();
  $("#menue").onclick = menue;
  const bind = (id, k) => { const el = $("#" + id); if (el) el.onchange = () => { S[k] = el.value; S.grenze = 60; inhalt(); }; };
  bind("ansicht", "ansicht"); bind("sort", "sort"); bind("fach", "fach"); bind("land", "land"); bind("bstatus", "bStatus");
  const u = $("#umkreis"); if (u) u.onchange = () => { S.umkreis = u.value; render(); };
  const s = $("#suche"); if (s) s.oninput = () => { S.suche = s.value; S.grenze = 60; clearTimeout(s.t); s.t = setTimeout(inhalt, 200); };
  inhalt();
}

// Handy: alle Reiter nach Gruppen als Blatt von unten
function mehrReiter(zahlM) {
  const i = window.ICON || {}, jetzt = menuePunkt(S.reiter)?.k;
  const hg = document.createElement("div");
  hg.className = "mehr-hg";
  hg.innerHTML = `<div class="mehr-blatt" role="dialog" aria-label="Alle Bereiche">
    ${menueGruppen().map(([g, l]) => `<div class="mehr-gruppe">${esc(g)}</div><div class="mehr-raster">${l.map((p) =>
      `<button data-r="${p.k}" class="${p.k === jetzt ? "an" : ""}">${i[p.ic] || ""}<span>${esc(p.t)}</span>${zahlM(p)}</button>`).join("")}</div>`).join("")}
    <div class="mehr-raster mehr-fuss"><button data-x="thema">${i.mond || "◐"}<span>Hell / Dunkel</span></button><button data-x="menue">${i.mehr || "⋮"}<span>Menü</span></button></div>
  </div>`;
  document.body.appendChild(hg);
  const zu = () => hg.remove();
  hg.onclick = (e) => {
    if (e.target === hg) return zu();
    const b = e.target.closest("button");
    if (!b) return;
    zu();
    if (b.dataset.r) geheZu(b.dataset.r);
    else if (b.dataset.x === "thema") { const t = $("#thema"); if (t) t.click(); }
    else if (b.dataset.x === "menue") menue();
  };
}

function geheZu(r) { S.reiter = r; localStorage.setItem("reiter", r); render(); window.scrollTo(0, 0); }
function inhalt() {
  const el = $("#inhalt");
  if (S.reiter === "heute") el.innerHTML = heuteHtml(), heuteBinden();
  else if (S.reiter === "auftraege") auftraege(el);
  else if (S.reiter === "pipeline") pipeline(el);
  else if (S.reiter === "todos") aufgaben(el);
  else if (S.reiter === "geld") geld(el);
  else if (S.reiter === "kalender") kalender(el);
  else if (S.reiter === "zeit") zeiterfassung(el);
  else if (S.reiter === "anfragen") anfragen(el);
  else if (S.reiter === "projekte") projekte(el);
  else if (S.reiter === "heizlast") heizlast(el);
  else if (S.reiter === "nachfassen") nachfassen(el);
  else if (S.reiter === "kennzahlen") kennzahlenAnsicht(el);
  else bueros(el);
}

// --- Heute ---
function heuteHtml() {
  const h = heute(), offen = S.treffer.filter((d) => d.offen && !ausgeblendet(d));
  const tageSeit = (d) => {
    const s = [...(d.verlauf || [])].reverse().find((v) => String(v[1]).startsWith("Status"));
    if (!s) return 0;
    const m = String(s[0]).match(/(\d{2})\.(\d{2})\.(\d{4})/);
    return m ? Math.round((h - new Date(+m[3], +m[2] - 1, +m[1])) / 864e5) : 0;
  };
  const gHeute = (typeof K !== "undefined" ? kGoogleTermine() : []).filter((x) => x.tag === iso(h));
  const gs = heuteGeschaeft();
  const bereiche = [
    ...gs.bereiche,
    ...(gHeute.length ? [["Termine heute (Google Kalender)", gHeute.sort((a, b) => String(a.zeit || "").localeCompare(b.zeit || "")), "g"]] : []),
    ["To-dos für heute", aOffen().filter((a) => aFaellig(a) && aFaellig(a) <= h)
      .sort((a, b) => a.prioritaet - b.prioritaet), "t"],
    ["Wiedervorlagen fällig", offen.filter((d) => d.wvfaellig), "a"],
    ["Fristen in den nächsten 7 Tagen", offen.filter((d) => d.fristbald).sort((a, b) => a.frist_d - b.frist_d), "a"],
    ["Laufende Projekte", S.treffer.filter((d) => PROJEKT.has(d.status)), "a"],
    ["Nachfassen? (seit 14+ Tagen angefragt)", offen.filter((d) => ["Angefragt", "Angebot abgegeben"].includes(d.status) && !d.wv_d && tageSeit(d) >= 14), "a"],
    ["Büros: Wiedervorlage fällig", S.bueros.filter((b) => b.wv_d && b.wv_d <= h && b.status !== "Kein Interesse / Sperre"), "b"],
    ["Büros mit Personalbedarf (Stellenanzeigen)", offen.filter((d) => d.art === "Stellenanzeige" && ["Neu", "Interessant"].includes(d.status)).sort((a, b) => (b.punkte || 0) - (a.punkte || 0)), "a"],
    ["Neue Zuschläge (Gewinner = mögliche Auftraggeber)", S.treffer.filter((d) => !d.gelesen && d.art === "Zuschlag").sort((a, b) => (b.punkte || 0) - (a.punkte || 0)), "a"],
  ];
  const gewonnen = S.treffer.filter((d) => PROJEKT.has(d.status) || d.status === "Abgeschlossen");
  const entschieden = gewonnen.length + S.treffer.filter((d) => d.status === "Verloren").length;
  const summe = (l) => l.reduce((s, d) => s + (alsEuro(d.auftragswert) || 0), 0);
  const monat = iso(h).slice(0, 7);
  const kacheln = [
    ...(typeof fgZahl === "function" && fgZahl() ? [["Freigaben warten", fgZahl(), "", true, "freigaben"]] : []),
    ...gs.kacheln,
    ["Neue Zuschläge", S.treffer.filter((d) => !d.gelesen && d.art === "Zuschlag").length, "Zuschläge"],
    ["Neue Stellenanzeigen", S.treffer.filter((d) => !d.gelesen && d.art === "Stellenanzeige").length, "Stellenanzeigen"],
    ["Fristen ≤ 7 Tage", offen.filter((d) => d.fristbald).length, "Frist in 7 Tagen", true],
    ["Wiedervorlage fällig", offen.filter((d) => d.wvfaellig).length, "Wiedervorlage fällig", true],
    ["Treffer angefragt / Angebot", S.treffer.filter((d) => ["Angefragt", "Angebot abgegeben"].includes(d.status)).length, "Angefragt"],
    ["Treffer in Arbeit", S.treffer.filter((d) => PROJEKT.has(d.status)).length, "Laufende Projekte"],
    ["Neue Treffer diesen Monat", S.treffer.filter((d) => String(d.gefunden).startsWith(monat)).length],
    ["Erfolgsquote", entschieden ? Math.round(100 * gewonnen.length / entschieden) + " %" : "–"],
    ["Wert in der Pipeline", euro(summe(S.treffer.filter((d) => ["Interessant", "Angefragt", "Angebot abgegeben"].includes(d.status)))) || "–"],
    ["Wert gewonnene Aufträge", euro(summe(gewonnen)) || "–"],
    ["Büros angeschrieben", S.bueros.filter((b) => !["Neu", "Brief geplant"].includes(b.status)).length],
  ];
  if (typeof Z !== "undefined" && Z.zeiten.length) {
    const ws = wocheStart(0);
    kacheln.splice(5, 0, ["Stunden diese Woche", zStd(Z.zeiten.filter((z) => new Date(z.beginn) >= ws).reduce((s, z) => s + zMin(z), 0)), "", false, "zeit"]);
  }
  const wt = h.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  const std = new Date().getHours();
  const gruss = std < 11 ? "Guten Morgen" : std < 18 ? "Hallo" : "Guten Abend";
  const name = String(S.einst.sig_name || "").split(" ")[0];
  const neuStart = !S.treffer.length && !(S.aufgaben || []).length && !(typeof PJ !== "undefined" && PJ.liste && PJ.liste.length);
  return `<div class="h-kopf"><h2>${gruss}${name ? ", " + esc(name) : ""}</h2><span class="meta">${wt}</span></div>
    ${neuStart ? `<div class="karte h-start"><h3>Los geht's: drei Schritte zum ersten Auftrag</h3>
      <div class="h-schritte">
        <button class="h-schritt" data-start="holen"><b>1. Treffer holen</b><span>Lädt die Ausschreibungen und Zuschläge, die der Agent gefunden hat.</span></button>
        <button class="h-schritt" data-start="kontakt"><b>2. Kontakt anlegen</b><span>Planungsbüro oder Kunde, mit dem du schon zu tun hast.</span></button>
        <button class="h-schritt" data-start="angebot"><b>3. Angebot schreiben</b><span>Angebot als PDF, später mit einem Klick zur Rechnung.</span></button>
      </div></div>` : ""}
    ${typeof tagHtml === "function" ? tagHtml(kacheln) : ""}
    <details class="h-alles" id="h-alles" ${localStorage.getItem("hAlles") || typeof tagHtml !== "function" ? "open" : ""}><summary>Alle Zahlen und Listen</summary>
    ${heuteKachelGruppen(kacheln)}
    <div class="bereiche">${bereiche.filter(([, l]) => l.length).map(([t, l, art]) => `<div class="karte bereich"><h3>${t} (${l.length})</h3>
      ${l.length ? l.slice(0, 8).map((x) => art === "g" ? `<div class="zeile" data-g="1">${esc(x.text)} <span class="meta">${x.zeit ? "" : "· ganztägig"}</span></div>` : art === "t"
        ? `<div class="zeile h-todo" data-todo="${esc(x.id)}"><button class="h-haken" data-ab="${esc(x.id)}" title="Erledigt"></button><span>${esc(x.titel)} <span class="meta">${x.projekt ? "· # " + esc(x.projekt) : ""}${aFaellig(x) < h ? " · überfällig" : ""}</span></span></div>`
        : art === "h" ? `<div class="zeile" data-hl="${esc(x.id)}">${esc(x.name || "Heizlast-Projekt")} <span class="meta">· ${esc(x.phaseText)}</span></div>`
        : art === "v" ? `<div class="zeile" data-v="${esc(x.v.id)}">${esc(x.text)} <span class="meta">· ${esc(x.meta)}</span></div>`
        : art === "a"
        ? `<div class="zeile ${t.startsWith("Wiedervorlagen") ? "h-wv" : ""}" data-t="${esc(x.id)}"><span>${esc(x.titel)} <span class="meta">· ${esc(x.auftraggeber || "")}${x.frist_d && t.startsWith("Fristen") ? " · Frist " + de(x.frist_d) : x.wv_d ? " · WV " + de(x.wv_d) : " · " + esc(x.status)}</span></span>${t.startsWith("Wiedervorlagen") ? `<span class="h-schieb"><button class="btn klein" data-wvs="1" title="Auf morgen schieben">morgen</button><button class="btn klein" data-wvs="7" title="Eine Woche später">+1 W</button></span>` : ""}</div>`
        : `<div class="zeile" data-b="${esc(x.id)}">${esc(x.name)} <span class="meta">· ${esc(x.status)} · WV ${de(x.wv_d)}</span></div>`).join("")
        + (l.length > 8 ? `<div class="meta">… und ${l.length - 8} weitere</div>` : "")
      : `<div class="meta">Nichts zu tun.</div>`}</div>`).join("")}</div>
    ${bereiche.some(([, l]) => !l.length) ? `<p class="leer-zeile">✓ Nichts offen bei: ${bereiche.filter(([, l]) => !l.length).map(([t]) => esc(t.replace(/\s*\(.*\)$/, ""))).join(" · ")}</p>` : ""}
    <p class="hinweis" style="margin-top:16px">Letzter Abruf: ${esc(S.einst.stand || "noch nie")}. Neue Treffer kommen Mo–Fr morgens automatisch.</p></details>`;
}
// Kacheln wie in Büro-/CAFM-Dashboards: drei Gruppen, leere Zahlen ausgeblendet (außer den Kernzahlen)
const K_GRUPPE = {
  "Heute zu tun": ["Freigaben warten", "Heizlast offen", "Fristen ≤ 7 Tage", "Wiedervorlage fällig", "Nachfassen"],
  "Geld": ["Angebote offen", "Rechnungen offen", "Stunden diese Woche", "Wert in der Pipeline", "Wert gewonnene Aufträge"],
};
const K_IMMER = new Set(["Heizlast offen", "Angebote offen", "Rechnungen offen"]);
function heuteKachelGruppen(kacheln) {
  const leer = (z) => z === 0 || z === "0" || z === "–" || z === "" || z == null;
  const gruppe = (t) => Object.keys(K_GRUPPE).find((g) => K_GRUPPE[g].includes(t)) || "Akquise";
  const gruppen = { "Heute zu tun": [], "Geld": [], "Akquise": [] };
  for (const k of kacheln) if (K_IMMER.has(k[0]) || !leer(k[1])) gruppen[gruppe(k[0])].push(k);
  const kachel = ([t, z, a, rot, r, extra]) => `<div class="kachel ${rot && z ? "rot" : ""}" ${a ? `data-a="${a}"` : ""} ${r ? `data-r="${r}"` : ""} ${extra || ""}><b>${z}</b><span>${t}</span></div>`;
  return `<div class="k-gruppen">${Object.entries(gruppen).map(([g, l]) => `<div class="k-gruppe"><h3>${g}</h3>
    ${l.length ? `<div class="kacheln">${l.map(kachel).join("")}</div>` : `<div class="meta">${g === "Heute zu tun" ? "Nichts Dringendes." : "Gerade nichts Neues."}</div>`}</div>`).join("")}</div>`;
}
function heuteBinden() {
  if (typeof tagBinden === "function") tagBinden();
  document.querySelectorAll(".kachel[data-a]").forEach((k) => k.onclick = () => { S.ansicht = k.dataset.a; S.reiter = "auftraege"; render(); });
  document.querySelectorAll(".kachel[data-r]").forEach((k) => k.onclick = () => geheZu(k.dataset.r));
  document.querySelectorAll(".zeile[data-t]").forEach((z) => z.onclick = () => zeigeTreffer(z.dataset.t));
  document.querySelectorAll(".zeile[data-b]").forEach((z) => z.onclick = () => zeigeBuero(z.dataset.b));
  document.querySelectorAll(".zeile[data-g]").forEach((z) => z.onclick = () => geheZu("kalender"));
  document.querySelectorAll(".zeile[data-hl]").forEach((z) => z.onclick = () => heizlastOeffnen(z.dataset.hl));
  document.querySelectorAll(".zeile[data-v]").forEach((z) => z.onclick = () => zeigeVorgang(z.dataset.v));
  document.querySelectorAll(".kachel[data-pjf]").forEach((k) => k.onclick = () => { PJ.filter = k.dataset.pjf; PJ.seite = "Alle"; PJ.aktuell = null; geheZu("projekte"); });
  document.querySelectorAll(".kachel[data-hlk]").forEach((k) => k.onclick = () => geheZu("heizlast"));
  // Heizlast-Projekte, Angebote und Nachfassen nachladen, falls noch nicht da (dann Übersicht neu zeichnen)
  const fehlt = [];
  if (typeof HL !== "undefined" && !HL.liste && !heuteBinden.hl) { heuteBinden.hl = 1; fehlt.push(hlLaden().catch(() => {})); }
  if (typeof PJ !== "undefined" && !PJ.liste && !heuteBinden.pj) { heuteBinden.pj = 1; fehlt.push(projekteLaden().catch(() => {})); }
  if (typeof BU !== "undefined" && !BU.nachfassen && !heuteBinden.nf) { heuteBinden.nf = 1; fehlt.push(nachfassenLaden().catch(() => {})); }
  if (fehlt.length) Promise.all(fehlt).then(() => { if (S.reiter === "heute" && !$(".dialog-hg") && !$(".palette-hg")) render(); });
  document.querySelectorAll(".zeile[data-todo]").forEach((z) => z.onclick = () => { S.reiter = "todos"; S.aAnsicht = "heute"; localStorage.setItem("reiter", "todos"); render(); });
  // Direkt auf der Übersicht abhaken bzw. Wiedervorlage verschieben (ohne den Reiter zu wechseln)
  document.querySelectorAll(".h-haken[data-ab]").forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const a = (S.aufgaben || []).find((x) => x.id === b.dataset.ab);
    if (!a) return;
    b.classList.add("an");
    await aAbhaken(a, b.closest(".zeile"));
    setTimeout(() => { if (S.reiter === "heute") render(); }, 300);
  });
  document.querySelectorAll(".h-wv [data-wvs]").forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const d = eintrag(b.closest(".zeile").dataset.t);
    if (!d) return;
    const alt = d.wiedervorlage || "", neu = iso(plusTage(+b.dataset.wvs));
    d.wiedervorlage = neu; ableiten(d); render();
    await speichere("/bearbeitung/" + encodeURIComponent(d.id), "PUT", { wiedervorlage: neu, verlauf_eintrag: "Wiedervorlage: " + de(datum(neu)) }).catch(() => {});
    if (window.rueckgaengig) rueckgaengig(`Wiedervorlage → ${de(datum(neu))}`, async () => {
      d.wiedervorlage = alt; ableiten(d);
      await speichere("/bearbeitung/" + encodeURIComponent(d.id), "PUT", { wiedervorlage: alt, verlauf_eintrag: "Wiedervorlage: " + (de(datum(alt)) || "entfernt") });
      if (S.reiter === "heute") render();
    });
  });
  document.querySelectorAll("[data-start]").forEach((b) => b.onclick = () => {
    const w = b.dataset.start;
    if (w === "holen") holen();
    else if (w === "kontakt") { geheZu("kontakte"); setTimeout(() => window.koBearbeiten && koBearbeiten(null), 300); }
    else if (w === "angebot") { geheZu("projekte"); setTimeout(() => window.pjNeuDialog && pjNeuDialog(), 300); }
  });
}
// Übersicht: Heizlast (Kerngeschäft), offene Angebote und unbezahlte Rechnungen
const HL_PHASE_TEXT = { unterlagen_fehlen: "Unterlagen fehlen", dateien_laden: "Anhänge werden geladen", bereit: "Bereit zum Auslesen", ergebnis_pruefen: "Ergebnis prüfen", abgeschlossen: "Ergebnis gesendet" };
function heuteGeschaeft() {
  const kacheln = [], bereiche = [];
  if (typeof HL !== "undefined" && HL.liste) {
    const offen = HL.liste.filter((p) => !["Abgeschlossen", "Archiv", "Geliefert"].includes(p.status) && p.phase !== "abgeschlossen");
    const phase = (p) => HL_PHASE_TEXT[p.phase] || p.status || "Erfassung";
    const prio = { ergebnis_pruefen: 0, bereit: 1, dateien_laden: 2, unterlagen_fehlen: 3 };
    const l = offen.map((p) => ({ ...p, phaseText: phase(p) })).sort((a, b) => (prio[a.phase] ?? 1.5) - (prio[b.phase] ?? 1.5));
    const zaehl = {};
    for (const p of l) zaehl[p.phaseText] = (zaehl[p.phaseText] || 0) + 1;
    const pruefen = offen.filter((p) => p.phase === "ergebnis_pruefen" || p.status === "Prüfen").length;
    kacheln.push(["Heizlast offen", offen.length, "", pruefen > 0, "", `data-hlk="1" title="${esc(Object.entries(zaehl).map(([k, n]) => n + " " + k).join(", "))}"`]);
    bereiche.push([`Heizlast-Projekte${Object.keys(zaehl).length ? " · " + Object.entries(zaehl).map(([k, n]) => `${n} ${k}`).join(" · ") : ""}`, l, "h"]);
  }
  if (typeof PJ !== "undefined" && PJ.liste) {
    const summe = (pos) => (pos || []).reduce((s, p) => s + (Number(p.menge) || 0) * (Number(p.preis) || 0), 0);
    const angebote = PJ.liste.filter((v) => ["Angebot in Arbeit", "Angebot gesendet"].includes(v.status));
    const rechnungen = PJ.liste.filter((v) => v.status === "Rechnung gestellt");
    const ueber = rechnungen.filter((v) => v.rechnung.faellig && datum(v.rechnung.faellig) < heute());
    kacheln.push(["Angebote offen", angebote.length, "", false, "", `data-pjf="Angebote"`]);
    // Eine Zahl für alle offenen Rechnungen: Buchungen aus „Geld“ plus Projekt-Rechnungen, die dort (noch) nicht stehen
    const buch = (typeof G !== "undefined" && G.buchungen || []).filter((b) => b.art === "einnahme");
    const extra = rechnungen.filter((v) => !buch.some((b) => b.id === v.buchung_id || (b.nummer && b.nummer === v.rechnung.nummer)));
    const offenB = buch.filter((b) => b.status === "offen"), n = offenB.length + extra.length;
    const zuSpaet = offenB.some((b) => { const f = datum(b.datum); if (f) f.setDate(f.getDate() + 14); return f && f < heute(); });
    kacheln.push(["Rechnungen offen", n ? `${n} · ${euro(offenB.reduce((s, b) => s + (+b.betrag || 0), 0) + extra.reduce((s, v) => s + (v.offen ?? summe(v.rechnung.positionen)), 0)) || "0 €"}` : 0, "", ueber.length > 0 || zuSpaet, "geld"]);
    const zeile = (v, meta) => ({ v, text: `${v.angebot.nummer || ""} ${v.kunde.firma || v.kunde.name || v.titel}`.trim(), meta });
    if (angebote.length || rechnungen.length) bereiche.push(["Offene Angebote und Rechnungen", [
      ...ueber.map((v) => zeile(v, `Rechnung ${v.rechnung.nummer} überfällig seit ${de(datum(v.rechnung.faellig))}`)),
      ...rechnungen.filter((v) => !ueber.includes(v)).map((v) => zeile(v, `Rechnung ${v.rechnung.nummer} · ${euro(summe(v.rechnung.positionen))}`)),
      ...angebote.map((v) => zeile(v, `${v.status === "Angebot gesendet" ? "gesendet" : "Entwurf, noch nicht gesendet"} · ${euro(summe(v.angebot.positionen)) || "ohne Preis"}`)),
    ], "v"]);
  }
  if (typeof BU !== "undefined" && BU.nachfassen && BU.nachfassen.anzahl) kacheln.push(["Nachfassen", BU.nachfassen.anzahl, "", false, "nachfassen"]);
  return { kacheln, bereiche };
}
function zeigeVorgang(id) { PJ.aktuell = id; PJ.filter = "Alle"; PJ.seite = "Alle"; detailVerlauf(); geheZu("projekte"); }
function zeigeTreffer(id) { S.ansicht = "Alle"; S.suche = ""; S.reiter = "auftraege"; S.aktuell = id; detailVerlauf(); render(); }
function zeigeBuero(id) { S.bStatus = "Alle"; S.suche = ""; S.reiter = "bueros"; S.bAktuell = id; detailVerlauf(); render(); }

// --- Aufträge ---
function auftraege(el) {
  const liste = sortiert(S.treffer.filter((d) => passtTreffer(d)));
  el.innerHTML = `<div class="zwei"><div class="liste" id="liste"></div><div class="detail karte ${S.aktuell ? "" : "leer"}" id="detail"></div></div>`;
  const l = $("#liste");
  l.innerHTML = `<div class="meta" style="margin-bottom:8px">${liste.length} Einträge</div>` +
    liste.slice(0, S.grenze).map(trefferKarte).join("") +
    (liste.length > S.grenze ? `<div class="mehr"><button class="btn" id="mehr">Weitere ${Math.min(60, liste.length - S.grenze)} anzeigen</button></div>` : "");
  l.onclick = (e) => {
    const k = e.target.closest(".eintrag");
    if (k) { S.aktuell = k.dataset.id; detailVerlauf(); detail(); markiere(); }
  };
  const m = $("#mehr"); if (m) m.onclick = (e) => { e.stopPropagation(); S.grenze += 60; auftraege(el); };
  detail();
}
function trefferKarte(d) {
  const kl = ["eintrag", d.gelesen ? "" : "neu", d.fristbald || d.wvfaellig ? "dringend" : "", PROJEKT.has(d.status) ? "projekt" : "",
    !d.offen ? "erledigt" : "", d.id === S.aktuell ? "an" : ""].join(" ");
  const chips = [
    kiNote(d) ? `<span class="chip ${kiNote(d) >= 4 ? "gruen" : kiNote(d) <= 2 ? "" : "gelb"}" title="${esc(d.ki.begruendung || "")}">KI ${kiSterne(kiNote(d))}</span>` : "",
    d.top ? `<span class="chip blau">★ ${d.punkte} Pkt</span>` : d.punkte != null && d.punkte !== "" ? `<span class="chip">${d.punkte} Pkt</span>` : "",
    `<span class="chip">${esc(FACH[d.fachgebiet] || "")}</span>`,
    d.art === "Stellenanzeige" ? `<span class="chip lila">Stellenanzeige</span>` : `<span class="chip">${esc(d.art || "")}</span>`,
    d.freiberuflich ? `<span class="chip gruen">freiberuflich</span>` : "",
    d.veroeffentlicht ? `<span class="chip">seit ${esc(de(datum(d.veroeffentlicht)) || d.veroeffentlicht)}</span>` : "",
    d.status !== "Neu" ? `<span class="chip ${PROJEKT.has(d.status) ? "gruen" : "blau"}">${esc(d.status)}</span>` : "",
    d.frist_d ? `<span class="chip ${d.fristbald ? "rot" : ""}">Frist ${de(d.frist_d)}</span>` : "",
    d.wv_d ? `<span class="chip ${d.wvfaellig ? "rot" : ""}">WV ${de(d.wv_d)}</span>` : "",
    d.km != null ? `<span class="chip">${d.km} km</span>` : "",
  ].join("");
  return `<div class="${kl}" data-id="${esc(d.id)}"><div class="t">${esc(d.titel)}</div>
    <div class="meta">${esc(d.auftraggeber || "")}${d.plz || d.ortname ? " · " + esc([d.plz, d.ortname].filter(Boolean).join(" ")) : ""}</div>
    <div class="chips">${chips}</div></div>`;
}
function markiere() {
  document.querySelectorAll(".eintrag").forEach((k) => k.classList.toggle("an", k.dataset.id === S.aktuell));
}
const eintrag = (id) => S.treffer.find((d) => d.id === id);

function detail() {
  const el = $("#detail");
  const d = S.aktuell && eintrag(S.aktuell);
  if (!el) return;
  if (!d) { el.classList.add("leer"); el.innerHTML = `<p class="meta">Links einen Eintrag wählen.</p>`; return; }
  el.classList.remove("leer");
  if (!d.gelesen) {
    d.gelesen = true;
    speichere("/bearbeitung/" + encodeURIComponent(d.id), "PUT", { gelesen: 1 }).catch(() => {});
    const k = document.querySelector(`.eintrag[data-id="${CSS.escape(d.id)}"]`); if (k) k.classList.remove("neu");
  }
  const e = d.entwurf;
  const auch = [...new Set(S.treffer.filter((x) => x.id !== d.id && x.titel === d.titel).map((x) => FACH[x.fachgebiet]))];
  el.innerHTML = `
    <button class="btn klein zurueck" id="zurueck">← Zurück zur Liste</button>
    <h2>${esc(d.titel)}</h2>
    <div class="meta">${esc(d.auftraggeber || "")} ${esc(d.ort || "")}${d.land ? " · " + esc(d.land) : ""}${d.km != null ? ` · ${d.km} km von dir` : ""}${d.kontaktTel || d.gewinnerTel ? ` · <a href="tel:${esc(String(d.kontaktTel || d.gewinnerTel).replace(/[^\d+]/g, ""))}">${esc(d.kontaktTel || d.gewinnerTel)}</a>` : ""}</div>
    <div class="meta">${esc(FACH[d.fachgebiet] || "")} · ${esc(d.art || "")}${d.kategorie ? " · " + esc(d.kategorie) : ""}${d.punkte != null && d.punkte !== "" ? ` · ${d.punkte} Punkte` : ""}</div>
    <div class="meta">${d.frist_d ? `<b style="color:${d.fristbald ? "var(--rot)" : "inherit"}">Frist ${de(d.frist_d)} (${tageText(d.frist_d)})</b>` : d.frist ? "Frist " + esc(d.frist) : "Frist: keine Angabe"}
      ${d.gewinner ? " · Gewinner: " + esc(d.gewinner) : ""} · ${esc(d.quelle || "")} · gefunden ${de(datum(d.gefunden))}</div>
    ${auch.length ? `<div class="meta">Auch gefunden unter: ${esc(auch.join(", "))}</div>` : ""}
    ${kiBox(d)}
    <div class="knoepfe">
      ${d.link ? `<button class="btn haupt" id="link">${d.art === "Stellenanzeige" ? "Anzeige öffnen" : "Bekanntmachung öffnen"}</button>` : ""}
      ${e ? `<button class="btn" id="entwurf">Anfrage-Entwurf</button>` : ""}
      ${d.art === "Stellenanzeige" ? `<button class="btn" id="stellemail" title="Auf die Anzeige antworten: freie Mitarbeit anbieten">✉ Freie Mitarbeit anbieten</button>` : ""}
      ${d.gewinner ? `<button class="btn" id="zumbuero">Gewinner-Büro</button>` : ""}
      <button class="btn" id="alstodo" title="Aufgabe zu diesem Auftrag anlegen">＋ To-do</button>
      <button class="btn" id="zeitlos" title="Zeiterfassung für diesen Auftrag starten">⏱ Zeit starten</button>
    </div>
    <div class="reihe">
      <div class="feld"><label>Status</label><select id="status">${STATUS.map((s) => `<option ${s === d.status ? "selected" : ""}>${s}</option>`).join("")}</select></div>
      <div class="feld" style="flex:0 0 auto"><label>&nbsp;</label>
        <button class="btn" id="gut">👍 Interessant</button> <button class="btn" id="schlecht">👎 Passt nicht</button></div>
    </div>
    <div class="reihe">
      <div class="feld"><label>Wiedervorlage</label><input type="date" id="wv" value="${iso(d.wv_d)}"></div>
      <div class="feld" style="flex:0 0 auto"><label>&nbsp;</label>
        ${[["+3 T", 3], ["+1 W", 7], ["+2 W", 14]].map(([t, n]) => `<button class="btn klein wvplus" data-n="${n}">${t}</button>`).join(" ")}
        <button class="btn klein wvplus" data-n="">weg</button></div>
      <div class="feld"><label>Auftragswert (€)</label><input id="wert" inputmode="decimal" value="${esc(d.auftragswert)}" placeholder="z. B. 4.500"></div>
    </div>
    <div class="feld"><label>Passt nicht, weil …</label><input id="grund" value="${esc(d.grund)}" list="gruende">
      <datalist id="gruende">${GRUENDE.map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
      <div class="chips">${GRUENDE.map((g) => `<button class="chip grundchip" data-g="${esc(g)}" style="cursor:pointer">${esc(g)}</button>`).join("")}</div></div>
    <div class="feld"><label>Notizen</label><textarea id="notiz">${esc(d.notiz)}</textarea></div>
    <div class="gespeichert" id="gesp"></div>
    ${d.eigen ? `<button class="btn klein" id="loeschen">Eigenen Auftrag löschen</button>` : ""}
    <div class="feld"><label>Beschreibung, Gründe für die Punkte, Verlauf</label>
      <div class="box">${esc(d.beschreibung || "(keine Beschreibung)")}${d.gruende && d.gruende.length ? "\n\nGründe für die Punkte:\n• " + esc(d.gruende.join("\n• ")) : ""}${e ? `\n\nAnfrage-Entwurf an: ${esc(e.an || "(Adresse fehlt)")}` : ""}${d.verlauf && d.verlauf.length ? "\n\nVerlauf:\n" + d.verlauf.slice().reverse().map((v) => esc(v[0] + "  " + v[1])).join("\n") : ""}</div></div>`;
  const ändern = async (felder, verlauf) => {
    Object.assign(d, felder);
    if ("gelesen" in felder) d.gelesen = !!felder.gelesen;
    ableiten(d);
    const r = await speichere("/bearbeitung/" + encodeURIComponent(d.id), "PUT", { ...felder, verlauf_eintrag: verlauf });
    if (r && r.verlauf) d.verlauf = r.verlauf;
    $("#gesp") && ($("#gesp").textContent = "✓ gespeichert " + new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }));
    const k = document.querySelector(`.eintrag[data-id="${CSS.escape(d.id)}"]`);
    if (k) k.outerHTML = trefferKarte(d);
  };
  const statusSetzen = async (s, weiter) => {
    if (s === d.status) return;
    const alt = d.status;
    await ändern({ status: s }, `Status: ${alt} → ${s}`);
    if (weiter) naechster(); else detail();
  };
  $("#zurueck").onclick = zurueck;
  if ($("#link")) $("#link").onclick = () => oeffnen(d.link);
  if ($("#zumbuero")) $("#zumbuero").onclick = () => zeigeBuero(bueroId(d.gewinner.split(";")[0]));
  if ($("#entwurf")) $("#entwurf").onclick = () => {
    if (d.art === "Zuschlag" && d.gewinner && !confirm("Werbe-Mails an Firmen ohne vorherige Einwilligung sind unzulässig. Für den Erstkontakt ist ein Brief der sichere Weg (Knopf „Gewinner-Büro“).\n\nTrotzdem den Mail-Entwurf öffnen (z. B. weil ihr euch schon kennt)?")) return;
    mailto(e.an, e.betreff, e.text); // Absender setzt der Server ein (src/anschreiben.js)
    if (["Neu", "Interessant"].includes(d.status) && confirm("Wenn du die Mail abgeschickt hast: Status auf „Angefragt“ und Wiedervorlage in 1 Woche?")) {
      ändern({ status: "Angefragt", wiedervorlage: iso(plusTage(7)) }, `Status: ${d.status} → Angefragt`).then(detail);
    }
  };
  if ($("#kikopie")) $("#kikopie").onclick = async () => {
    try { await navigator.clipboard.writeText(d.ki.einstieg); toast("Einstieg kopiert. Vor dem Senden bitte prüfen."); }
    catch { toast("Kopieren ging nicht, bitte markieren und kopieren"); }
  };
  if ($("#stellemail")) $("#stellemail").onclick = () => {
    const a = absender();
    const ein = d.ki && d.ki.einstieg ? d.ki.einstieg + "\n\n" : "";
    mailto(d.mail || "", `Ihre Stellenanzeige „${d.titel}“ – Unterstützung als freier Mitarbeiter`,
      `Guten Tag,\n\n${ein}ich habe Ihre Anzeige „${d.titel}“ gelesen. Falls Sie die Arbeit nicht nur mit einer Festanstellung abdecken wollen: Ich unterstütze Planungsbüros als freier technischer Zeichner und Systemplaner, projektweise und kurzfristig.\n\nMeine Schwerpunkte: BIM-Datenarbeit (Attribute nach AIA, Positionsnummern, Ortskennzeichnung), Entwässerungsgesuche nach DIN 1986-100 und raumweise Heizlast nach DIN EN 12831.\n\nGern schicke ich Ihnen Referenzen und ein Angebot für ein konkretes Projekt.\n\n${mailGruss(a)}`);
    if (["Neu", "Interessant"].includes(d.status) && confirm("Wenn du die Mail abgeschickt hast: Status auf „Angefragt“ und Wiedervorlage in 1 Woche?")) {
      ändern({ status: "Angefragt", wiedervorlage: iso(plusTage(7)) }, `Status: ${d.status} → Angefragt (Antwort auf Stellenanzeige)`).then(detail);
    }
  };
  $("#alstodo").onclick = () => window.todoZu && todoZu(d.titel, "t:" + d.id);
  $("#zeitlos").onclick = () => window.zeitStarten && zeitStarten({ projekt: d.titel.slice(0, 80), bezug: "t:" + d.id });
  $("#status").onchange = (ev) => statusSetzen(ev.target.value, false);
  $("#gut").onclick = () => statusSetzen("Interessant", true);
  $("#schlecht").onclick = async () => { await statusSetzen("Passt nicht", false); $("#grund") && $("#grund").focus(); };
  $("#wv").onchange = (ev) => ändern({ wiedervorlage: ev.target.value }, "Wiedervorlage: " + (de(datum(ev.target.value)) || "entfernt")).then(detail);
  document.querySelectorAll(".wvplus").forEach((b) => b.onclick = () => {
    const v = b.dataset.n ? iso(plusTage(+b.dataset.n)) : "";
    ändern({ wiedervorlage: v }, "Wiedervorlage: " + (de(datum(v)) || "entfernt")).then(detail);
  });
  $("#wert").onchange = (ev) => {
    const v = ev.target.value.trim();
    if (v && alsEuro(v) == null) return toast("Bitte eine Zahl eingeben, z. B. 4500");
    ändern({ auftragswert: v }, "Auftragswert: " + (euro(alsEuro(v)) || "entfernt"));
  };
  $("#grund").onchange = (ev) => ändern({ grund: ev.target.value.trim(), ...(d.status !== "Passt nicht" ? { status: "Passt nicht" } : {}) },
    "Grund: " + ev.target.value.trim());
  document.querySelectorAll(".grundchip").forEach((c) => c.onclick = async () => {
    const alt = d.grund && !GRUENDE.includes(d.grund) ? d.grund + "; " : "";
    const g = alt + c.dataset.g;
    const st = d.status;
    await ändern({ grund: g, status: "Passt nicht" }, (st !== "Passt nicht" ? `Status: ${st} → Passt nicht; ` : "") + "Grund: " + g);
    naechster();
  });
  $("#notiz").onchange = (ev) => ändern({ notiz: ev.target.value });
  if ($("#loeschen")) $("#loeschen").onclick = async () => {
    if (!confirm("Diesen eigenen Auftrag wirklich löschen?")) return;
    await speichere("/eigen/" + encodeURIComponent(d.id), "DELETE");
    S.treffer = S.treffer.filter((x) => x.id !== d.id); S.aktuell = null; inhalt();
  };
}
// Handy: Zurück-Taste schließt die Detailansicht statt die App zu verlassen
const schmal = () => matchMedia("(max-width: 900px)").matches;
function detailVerlauf() { if (schmal() && !(history.state && history.state.detail)) history.pushState({ detail: 1 }, ""); }
function zurueck() { if (history.state && history.state.detail) history.back(); else schliesseDetail(); }
function schliesseDetail() {
  if (S.reiter === "auftraege" && S.aktuell) { S.aktuell = null; detail(); markiere(); }
  if (S.reiter === "bueros" && S.bAktuell) { S.bAktuell = null; bDetail(); }
  if (S.reiter === "projekte" && PJ.aktuell) { pjSichern(); PJ.aktuell = null; projekte($("#inhalt")); }
}
window.addEventListener("popstate", schliesseDetail);

function naechster() {
  const karten = [...document.querySelectorAll(".eintrag")];
  const i = karten.findIndex((k) => k.dataset.id === S.aktuell);
  const n = karten[i + 1] || karten[i - 1];
  if (n) { S.aktuell = n.dataset.id; n.scrollIntoView({ block: "nearest" }); }
  detail(); markiere();
}

// --- Pipeline ---
function pipeline(el) {
  el.innerHTML = `<div class="pipeline">${PIPELINE.map((st, i) => {
    const karten = S.treffer.filter((d) => d.status === st && passtTreffer(d, false))
      .sort((a, b) => (a.wv_d || a.frist_d || 9e15) - (b.wv_d || b.frist_d || 9e15));
    const summe = karten.reduce((s, d) => s + (alsEuro(d.auftragswert) || 0), 0);
    return `<div class="spalte"><div class="kopfzeile ${PROJEKT.has(st) || st === "Abgeschlossen" ? "gruen" : ""}">${st} (${karten.length})<small>${euro(summe) || "&nbsp;"}</small></div>
      ${karten.map((d) => `<div class="pkarte ${d.fristbald || d.wvfaellig ? "dringend" : ""}" data-id="${esc(d.id)}">
        <div class="t">${esc(d.titel)}</div><div class="meta">${esc(d.auftraggeber || "")}</div>
        <div class="meta">${d.frist_d ? "Frist " + de(d.frist_d) + " · " : ""}${d.wv_d ? "WV " + de(d.wv_d) + " · " : ""}${euro(alsEuro(d.auftragswert))}</div>
        <div class="pfeile">${i > 0 ? `<button class="btn klein" data-z="${PIPELINE[i - 1]}">◀</button>` : "<span></span>"}
          ${i < PIPELINE.length - 1 ? `<button class="btn klein" data-z="${PIPELINE[i + 1]}">▶</button>` : ""}</div></div>`).join("") || `<div class="meta" style="text-align:center;padding:10px">leer</div>`}
    </div>`;
  }).join("")}</div>
  <p class="hinweis">Karte antippen = öffnen. ◀ ▶ = weiterschieben. In die Pipeline kommt ein Treffer, sobald du ihn als „Interessant“ markierst.</p>`;
  el.querySelectorAll(".pkarte").forEach((k) => k.onclick = async (e) => {
    const z = e.target.closest("button[data-z]");
    const d = eintrag(k.dataset.id);
    if (z) {
      e.stopPropagation();
      const alt = d.status; d.status = z.dataset.z; ableiten(d); pipeline(el);
      await speichere("/bearbeitung/" + encodeURIComponent(d.id), "PUT", { status: d.status, verlauf_eintrag: `Status: ${alt} → ${d.status}` });
    } else zeigeTreffer(d.id);
  });
}

// --- Büros ---
function bueroId(name) {
  let t = String(name || "").toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ");
  t = t.replace(/\b(gmbh|mbh|co|kg|ag|ug|haftungsbeschränkt|partg|mbb|gbr|ohg|e k|ek|ingenieurgesellschaft)\b/g, " ");
  return t.replace(/\s+/g, " ").trim();
}
const buero = (id) => S.bueros.find((b) => b.id === id);
function gefilterteBueros() {
  const q = S.suche.toLowerCase().split(/\s+/).filter(Boolean);
  return S.bueros.filter((b) => (S.bStatus === "Alle" || b.status === S.bStatus) && passtRegion(b) &&
    (!q.length || q.every((w) => [b.name, b.ort, b.plz, b.leistung, b.fach, b.notiz].join(" ").toLowerCase().includes(w))))
    .sort((a, b) => (a.plz || "99999").localeCompare(b.plz || "99999") || a.name.localeCompare(b.name));
}
function bueros(el) {
  const liste = gefilterteBueros();
  el.innerHTML = `<div class="knoepfe">
      <button class="btn" id="bneu">＋ Büro</button>
      <button class="btn" id="bosm">Planungsbüros in der Nähe laden</button>
      <label class="btn">CSV importieren<input type="file" id="bcsv" accept=".csv,text/csv" hidden></label>
      <button class="btn" id="bvorlagen">Briefvorlagen</button>
      <button class="btn" id="bserie">Briefe für diese Liste</button>
    </div>
    <p class="hinweis">Erstkontakt per Anruf (allgemein fragen, ob sie etwas haben) oder per Brief. Eine Mail erst, wenn am Telefon jemand ja gesagt hat. Sortiert nach PLZ.</p>
    <div class="zwei"><div class="liste" id="bliste"></div><div class="detail karte ${S.bAktuell ? "" : "leer"}" id="bdetail"></div></div>`;
  $("#bliste").innerHTML = `<div class="meta" style="margin-bottom:8px">${liste.length} Büros</div>` + liste.slice(0, S.grenze).map((b) => `
    <div class="eintrag ${b.id === S.bAktuell ? "an" : ""} ${b.wv_d && b.wv_d <= heute() ? "dringend" : ""} ${b.status === "Kein Interesse / Sperre" ? "erledigt" : ""} ${BUERO_AKTIV.has(b.status) ? "projekt" : ""}" data-id="${esc(b.id)}">
      <div class="t">${esc(b.name)}</div>
      <div class="meta">${esc([b.plz, b.ortname].filter(Boolean).join(" "))}${b.km != null ? ` · ${b.km} km` : ""}</div>
      <div class="chips">${b.leistung ? `<span class="chip blau">${esc(b.leistung)}</span>` : ""}${bGewonnen(b).length ? `<span class="chip">${bGewonnen(b).length} Zuschlag</span>` : ""}${(b.herkunft || []).length > bGewonnen(b).length ? `<span class="chip">sucht Leute</span>` : ""}
        <span class="chip ${BUERO_AKTIV.has(b.status) ? "gruen" : ""}">${esc(b.status)}</span>${b.wv_d ? `<span class="chip ${b.wv_d <= heute() ? "rot" : ""}">WV ${de(b.wv_d)}</span>` : ""}</div>
    </div>`).join("") + (liste.length > S.grenze ? `<div class="mehr"><button class="btn" id="bmehr">Weitere anzeigen</button></div>` : "");
  // PC: rechts gleich das erste Büro zeigen statt einer leeren Fläche
  if (!S.bAktuell && !schmal() && liste.length) { S.bAktuell = liste[0].id; $("#bliste .eintrag").classList.add("an"); }
  $("#bliste").onclick = (e) => {
    const k = e.target.closest(".eintrag");
    if (k) { S.bAktuell = k.dataset.id; detailVerlauf(); bDetail(); document.querySelectorAll("#bliste .eintrag").forEach((x) => x.classList.toggle("an", x.dataset.id === S.bAktuell)); }
  };
  if ($("#bmehr")) $("#bmehr").onclick = () => { S.grenze += 60; bueros(el); };
  $("#bneu").onclick = bueroNeu;
  $("#bosm").onclick = () => akqBuerosLaden();
  $("#bcsv").onchange = (e) => csvImport(e.target.files[0]);
  $("#bvorlagen").onclick = briefVorlagen;
  $("#bserie").onclick = () => briefeListe(liste);
  bDetail();
}
const BFELDER = [["name", "Name"], ["strasse", "Straße"], ["ort", "PLZ und Ort"], ["leistung", "Passende Leistung (Entwässerung, Heizlast, BIM)"],
  ["bezug", "Bezug für den Brief (Anlass, ein Satz)"], ["telefon", "Telefon"], ["web", "Website"], ["mail", "E-Mail"], ["ansprechpartner", "Ansprechpartner"]];
function bDetail() {
  const el = $("#bdetail"); const b = S.bAktuell && buero(S.bAktuell);
  if (!el) return;
  if (!b) { el.classList.add("leer"); el.innerHTML = `<p class="meta">Links ein Büro wählen.</p>`; return; }
  el.classList.remove("leer");
  el.innerHTML = `<button class="btn klein zurueck" id="bzurueck">← Zurück zur Liste</button>
    <h2>${esc(b.name)}</h2>
    <div class="knoepfe">
      ${LEISTUNGEN.map((l) => `<button class="btn ${leistungFuer(b) === l ? "haupt" : ""} brief" data-l="${l}">✉ Brief ${l}</button>`).join("")}
      <button class="btn" id="bmail">Antwort-Mail</button>
      ${b.web ? `<button class="btn" id="bweb">Website</button>` : ""}
      <button class="btn" id="bsuche">Im Web suchen</button>
      <button class="btn" id="btodo">＋ To-do</button>
      ${b.telefon ? `<a class="btn" href="tel:${esc(b.telefon.replace(/[^\d+]/g, ""))}">Anrufen</a>` : ""}
    </div>
    ${BFELDER.map(([k, t]) => `<div class="feld"><label>${t}</label><input data-k="${k}" value="${esc(b[k] || "")}"></div>`).join("")}
    <div class="reihe"><div class="feld"><label>Status</label><select data-k="status">${BUERO_STATUS.map((s) => `<option ${s === b.status ? "selected" : ""}>${s}</option>`).join("")}</select></div>
      <div class="feld"><label>Wiedervorlage</label><input type="date" data-k="wiedervorlage" value="${iso(b.wv_d)}"></div></div>
    <div class="feld"><label>Notizen</label><textarea data-k="notiz">${esc(b.notiz || "")}</textarea></div>
    <div class="gespeichert" id="bgesp"></div>
    <div class="box">${bGewonnen(b).length ? "Nur zur Info für dich (im Gespräch und in der Mail nicht erwähnen), gewonnene Ausschreibungen:\n" + bGewonnen(b).map((h) => "• " + esc(`${h.titel} (${h.auftraggeber || ""}, ${FACH[h.fachgebiet] || ""})`)).join("\n") + "\n\n" : ""}${b.angeschrieben ? "Zuletzt angeschrieben am " + de(datum(b.angeschrieben)) + "\n\n" : ""}${b.quelle ? "Quelle der Adresse: " + esc(b.quelle + " " + (b.quelle_url || "")) + "\n\n" : ""}${(b.verlauf || []).length ? "Verlauf:\n" + b.verlauf.slice().reverse().map((v) => esc(v[0] + "  " + v[1])).join("\n") : ""}</div>
    <p><button class="btn klein" id="bloeschen">Büro löschen</button></p>`;
  $("#bzurueck").onclick = zurueck;
  el.querySelectorAll("[data-k]").forEach((f) => f.onchange = async () => {
    const k = f.dataset.k, v = f.value.trim(), felder = { [k]: v };
    let verlauf;
    if (k === "status") {
      verlauf = `Status: ${b.status} → ${v}`;
      if (v.includes("Brief geschickt")) felder.angeschrieben = iso(heute());
    }
    Object.assign(b, felder); bueroAbleiten(b);
    const r = await speichere("/buero/" + encodeURIComponent(b.id), "PUT", { ...felder, verlauf_eintrag: verlauf });
    if (verlauf) b.verlauf = [...(b.verlauf || []), [new Date().toLocaleString("de-DE"), verlauf]];
    $("#bgesp").textContent = r ? "✓ gespeichert" : "";
  });
  el.querySelectorAll(".brief").forEach((x) => x.onclick = () => briefEinzeln(b, x.dataset.l));
  $("#bmail").onclick = () => {
    if (!BUERO_AKTIV.has(b.status) && !confirm("Dieses Büro hat noch nicht geantwortet. Werbe-Mails ohne Einwilligung sind unzulässig, für den Erstkontakt bitte einen Brief nehmen.\n\nTrotzdem eine Mail öffnen (z. B. weil ihr schon in Kontakt seid)?")) return;
    const a = absender();
    mailto(b.mail, "Re: Ihre Nachricht – Zusammenarbeit", `Guten Tag${b.ansprechpartner ? " " + b.ansprechpartner : ""},\n\ndanke für Ihre Rückmeldung. Damit ich Ihnen ein Angebot machen kann, schicken Sie mir bitte:\n- die Pläne (DWG, PDF oder IFC),\n- Stadt/Netzbetreiber (Entwässerung) bzw. Gebäudeart und Standort (Heizlast),\n- Ihren Wunschtermin.\n\nSie bekommen das Angebot innerhalb von 24 Stunden.\n\n${mailGruss(a)}`);
  };
  if ($("#bweb")) $("#bweb").onclick = () => oeffnen(/^https?:/.test(b.web) ? b.web : "https://" + b.web);
  $("#btodo").onclick = () => window.todoZu && todoZu("Nachfassen: " + b.name, "b:" + b.id);
  $("#bsuche").onclick = () => oeffnen("https://www.google.com/search?q=" + encodeURIComponent(`${b.name} ${b.ortname || ""} Impressum`));
  $("#bloeschen").onclick = async () => {
    if (!confirm(`„${b.name}“ wirklich löschen?`)) return;
    await speichere("/buero/" + encodeURIComponent(b.id), "DELETE");
    S.bueros = S.bueros.filter((x) => x.id !== b.id); S.bAktuell = null; inhalt();
  };
}
function leistungFuer(b) {
  const t = `${b.leistung || ""} ${b.fach || ""}`.toLowerCase();
  if (t.includes("entw")) return "Entwässerung";
  if (t.includes("heiz")) return "Heizlast";
  if (t.includes("bim")) return "BIM";
  return null;
}
function absender() {
  const e = S.einst;
  return { name: e.sig_name || "[Dein Name]", firma: e.sig_firma || "", strasse: e.sig_strasse || "", ort: e.sig_ort || "",
    telefon: e.sig_tel || "[Telefon]", mail: e.sig_mail || "[E-Mail]", web: e.sig_web || "" };
}
// Gruß unter Mails: Name, Anschrift, Telefon (aus „Firma und Absender“). Leere Angaben fallen weg.
function mailGruss(a) {
  const da = (x) => x && !/^\[.*\]$/.test(x);
  return ["Viele Grüße", a.name, a.firma, [a.strasse, a.ort].filter(Boolean).join(", "), da(a.telefon) ? "Tel. " + a.telefon : "", da(a.mail) ? a.mail : "", a.web].filter(Boolean).join("\n");
}
function vorlagen() {
  let eigene = {};
  try { eigene = JSON.parse(S.einst.brief_vorlagen || "{}"); } catch {}
  return Object.fromEntries(LEISTUNGEN.map((l) => [l, { ...BRIEF_VORLAGEN[l], ...(eigene[l] || {}) }]));
}
function briefHtml(b, leistung) {
  const a = absender(), v = vorlagen()[leistung];
  // Den alten Anlass „Sie haben den Zuschlag für …“ nicht mehr in Briefe schreiben: das Los ist nur Info für Mo
  let bezug = String(b.bezug || "").trim().replace(/^Sie haben den Zuschlag für[\s\S]*$/, "");
  if (bezug && !/[.!]$/.test(bezug)) bezug += ".";
  const w = { ...a, bezug: bezug ? bezug + "\n\n" : "", firma: b.name, ort: b.ortname || "" };
  const fuell = (t) => t.replace(/\{(\w+)\}/g, (m, k) => (k in w ? w[k] : m));
  const absZeile = [a.firma || a.name, a.strasse, a.ort].filter(Boolean).join(" · ");
  const ortDatum = `${a.ort ? a.ort.replace(/^\d{5}\s*/, "") + ", " : ""}${de(heute())}`;
  const datenschutz = b.quelle ? `Ihre Geschäftsadresse habe ich aus öffentlichen Quellen (${b.quelle}). Ich nutze sie nur, um Ihnen dieses Angebot zu schicken.` : "";
  const absatz = (t) => esc(t).replace(/\n/g, "<br>");
  return `<section class="brief">
    <div class="abs">${esc(absZeile)}</div>
    <div class="an">${esc(b.name)}<br>Geschäftsleitung<br>${esc(b.strasse || "")}<br>${esc(b.ort || "")}</div>
    <div class="datum">${esc(ortDatum)}</div>
    <div class="betreff">${esc(fuell(v.betreff))}</div>
    <div class="text">${absatz(fuell(v.text))}</div>
    <div class="gruss">Mit freundlichen Grüßen<br><br><br>${esc(a.name)}${a.firma ? "<br>" + esc(a.firma) : ""}<br>${esc([a.strasse, a.ort].filter(Boolean).join(" · "))}<br>${esc([a.telefon, a.mail, a.web].filter(Boolean).join(" · "))}</div>
    <div class="fuss">${esc(AUSTRAGEN)}${datenschutz ? "<br>" + esc(datenschutz) : ""}</div>
  </section>`;
}
function briefeDrucken(liste) {
  const w = window.open("", "_blank");
  if (!w) return toast("Bitte Pop-ups für diese Seite erlauben.", 5000);
  w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Briefe</title><style>
    @page { size: A4; margin: 0; }
    body { margin: 0; font: 11pt/1.45 Arial, sans-serif; color: #000; }
    .brief { width: 210mm; min-height: 297mm; padding: 27mm 20mm 20mm 25mm; box-sizing: border-box; page-break-after: always; position: relative; }
    .abs { font-size: 7.5pt; margin-top: 18mm; border-bottom: .3pt solid #999; display: inline-block; padding-bottom: 1mm; }
    .an { margin-top: 3mm; min-height: 32mm; }
    .datum { text-align: right; margin: 8mm 0 8mm; }
    .betreff { font-weight: bold; margin-bottom: 7mm; }
    .gruss { margin-top: 6mm; }
    .fuss { position: absolute; bottom: 15mm; left: 25mm; right: 20mm; font-size: 7.5pt; font-style: italic; color: #444; }
    .leiste { position: sticky; top: 0; background: #2b6cb0; color: #fff; padding: 10px 16px; font: 14px sans-serif; }
    .leiste button { margin-left: 8px; padding: 6px 12px; }
    @media print { .leiste { display: none; } }
  </style></head><body><div class="leiste">${liste.length} Brief(e). Prüfen, dann drucken oder als PDF speichern.<button onclick="print()">Drucken / PDF</button></div>
  ${liste.map(([b, l]) => briefHtml(b, l)).join("")}</body></html>`);
  w.document.close();
}
async function briefVermerken(b, leistung) {
  const status = b.status.includes("Brief geschickt") ? "2. Brief geschickt" : "Brief geschickt";
  const felder = { status, angeschrieben: iso(heute()), wiedervorlage: iso(plusTage(28)) };
  Object.assign(b, felder); bueroAbleiten(b);
  b.verlauf = [...(b.verlauf || []), [new Date().toLocaleString("de-DE"), `${status} (${leistung})`]];
  await speichere("/buero/" + encodeURIComponent(b.id), "PUT", { ...felder, verlauf_eintrag: `${status} (${leistung})` });
}
function briefEinzeln(b, leistung) {
  if (b.status === "Kein Interesse / Sperre") return toast("Dieses Büro möchte keine Post mehr (Sperre).");
  if (!b.strasse || !b.ort) return toast("Für den Brief fehlen Straße oder PLZ/Ort (z. B. aus dem Impressum).", 4500);
  briefeDrucken([[b, leistung]]);
  setTimeout(async () => {
    if (confirm("Brief geöffnet. Wenn du ihn verschickst: Status „Brief geschickt“ und Wiedervorlage in 4 Wochen?")) { await briefVermerken(b, leistung); bueros($("#inhalt")); }
  }, 600);
}
function briefeListe(liste) {
  const kand = liste.filter((b) => ["Neu", "Brief geplant"].includes(b.status));
  const ok = kand.filter((b) => b.strasse && b.ort && leistungFuer(b));
  if (!ok.length) return toast("Keine passenden Büros: nur Status Neu/Brief geplant, mit Adresse und Leistung. Tipp: nach Region filtern.", 6000);
  const ohne = kand.length - ok.length;
  if (!confirm(`${ok.length} Briefe erstellen (je Brief eine Seite)?${ohne ? `\n${ohne} ohne Adresse oder Leistung werden übersprungen.` : ""}`)) return;
  briefeDrucken(ok.map((b) => [b, leistungFuer(b)]));
  setTimeout(async () => {
    if (confirm(`Alle ${ok.length} auf „Brief geschickt“ setzen (Wiedervorlage in 4 Wochen)? Erst bestätigen, wenn du sie wirklich verschickst.`)) {
      for (const b of ok) await briefVermerken(b, leistungFuer(b));
      bueros($("#inhalt"));
    }
  }, 800);
}
function briefVorlagen() {
  const v = vorlagen();
  dialog(`<h2>Briefvorlagen</h2>
    <p class="hinweis">Platzhalter: {bezug} {mail} {telefon} {name} {web} {firma} {ort}. Stellen in [eckigen Klammern] einmal selbst ausfüllen. Der Austragen-Satz kommt automatisch unten dazu.</p>
    ${LEISTUNGEN.map((l) => `<h3>${l}</h3><div class="feld"><label>Betreff</label><input id="vb_${l}" value="${esc(v[l].betreff)}"></div>
      <div class="feld"><label>Text</label><textarea id="vt_${l}" style="min-height:220px">${esc(v[l].text)}</textarea></div>`).join("")}
    <div class="knoepfe"><button class="btn haupt" id="ok">Speichern</button><button class="btn" id="std">Alle auf Standard</button><button class="btn" id="zu">Abbrechen</button></div>`, (d) => {
    $("#ok", d).onclick = async () => {
      const wert = JSON.stringify(Object.fromEntries(LEISTUNGEN.map((l) => [l, { betreff: $("#vb_" + l, d).value, text: $("#vt_" + l, d).value }])));
      S.einst.brief_vorlagen = wert;
      await speichere("/einstellungen", "PUT", { brief_vorlagen: wert });
      d.remove(); toast("Vorlagen gespeichert");
    };
    $("#std", d).onclick = () => LEISTUNGEN.forEach((l) => { $("#vb_" + l, d).value = BRIEF_VORLAGEN[l].betreff; $("#vt_" + l, d).value = BRIEF_VORLAGEN[l].text; });
  });
}
// Gewonnene Aufträge ohne Stellenanzeigen (deren Kennung enthält "|job:")
const bGewonnen = (b) => (b.herkunft || []).filter((h) => !/\|job:/.test(h.id || ""));
function bueroNeu() {
  dialog(`<h2>Büro anlegen</h2>${BFELDER.map(([k, t]) => `<div class="feld"><label>${t}</label><input id="n_${k}"></div>`).join("")}
    <div class="knoepfe"><button class="btn haupt" id="ok">Anlegen</button><button class="btn" id="zu">Abbrechen</button></div>`, (d) => {
    $("#ok", d).onclick = async () => {
      const b = Object.fromEntries(BFELDER.map(([k]) => [k, $("#n_" + k, d).value.trim()]));
      if (!b.name) return toast("Bitte einen Namen eingeben");
      await speichere("/bueros", "POST", { bueros: [b] });
      d.remove(); await laden(); zeigeBuero(bueroId(b.name));
    };
  });
}
async function csvImport(datei) {
  if (!datei) return;
  const buf = await datei.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(buf);
  text = text.replace(/^\uFEFF/, "");
  const trenner = (text.split("\n")[0].match(/;/g) || []).length >= (text.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const zeilen = csvParse(text, trenner);
  const kopf = zeilen.shift().map((k) => k.trim().toLowerCase());
  const sp = (z, ...namen) => { const i = kopf.findIndex((k) => namen.some((n) => k === n)) ; const j = i >= 0 ? i : kopf.findIndex((k) => namen.some((n) => k.includes(n))); return j >= 0 ? (z[j] || "").trim() : ""; };
  const liste = zeilen.filter((z) => z.some((x) => x.trim())).map((z) => {
    let notiz = sp(z, "notiz", "bemerkung");
    if (sp(z, "adresse_geprueft").toLowerCase() === "nein") notiz = "Adresse vor dem Brief im Impressum prüfen. " + notiz;
    return {
      name: sp(z, "name", "firma", "büro", "unternehmen"), strasse: sp(z, "strasse", "straße", "adresse"),
      ort: [sp(z, "plz", "postleitzahl"), sp(z, "ort", "stadt")].filter(Boolean).join(" "),
      leistung: sp(z, "leistung"), telefon: sp(z, "telefon", "tel"), web: sp(z, "website", "web", "internet"),
      mail: sp(z, "e-mail", "email", "mail"), ansprechpartner: sp(z, "ansprechpartner"), quelle: sp(z, "quelle"),
      quelle_url: sp(z, "quelle_url"), notiz,
    };
  }).filter((b) => b.name);
  const r = await speichere("/bueros", "POST", { bueros: liste });
  toast(`${r.neu} neue Büros übernommen (${liste.length} gelesen).`, 4000);
  await laden(); inhalt();
}
function csvParse(text, t) {
  const zeilen = []; let z = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === t) { z.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; z.push(f); zeilen.push(z); z = []; f = ""; }
    else f += c;
  }
  if (f || z.length) { z.push(f); zeilen.push(z); }
  return zeilen;
}

// ---------------------------------------------------------------------
//  Menü, Dialoge, Aktionen
// ---------------------------------------------------------------------
function dialog(html, binden) {
  const hg = document.createElement("div");
  hg.className = "dialog-hg";
  hg.innerHTML = `<div class="dialog">${html}</div>`;
  hg.onclick = (e) => { if (e.target === hg) hg.remove(); };
  document.body.appendChild(hg);
  const zu = $("#zu", hg); if (zu) zu.onclick = () => hg.remove();
  binden && binden(hg);
  return hg;
}
function menue() {
  const alt = $(".menue"); if (alt) return alt.remove();
  const m = document.createElement("div");
  m.className = "menue";
  const punkte = [
    ["Einstellungen", einstellungen], ["KI-Noten nachholen", kiNachholen], ["Feedback für Claude kopieren", feedback], ["Liste als Excel (CSV)", csvExport],
    ["Fristen in den Kalender (.ics)", icsExport], ["Datenschutz: Auskunft und Löschen", () => dsgvoDialog()], ["Mit Claude verbinden", () => claudeDialog()], ["So installierst du die App", installHilfe], ["Abmelden", abmelden],
  ];
  m.innerHTML = punkte.map(([t], i) => `<button data-i="${i}">${t}</button>`).join("");
  m.onclick = (e) => { const b = e.target.closest("button"); if (b) { m.remove(); punkte[+b.dataset.i][1](); } };
  document.body.appendChild(m);
  setTimeout(() => document.addEventListener("click", function weg(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("click", weg); } }), 0);
}
// KI-Einschätzung im Detail (Note, Fachgebiet, Begründung, Vorschlag für den Einstieg)
function kiBox(d) {
  const k = d.ki;
  if (!k || !k.note) return "";
  const anders = k.fachgebiet === "keins" ? " · passt zu keinem Fachgebiet"
    : k.fachgebiet && k.fachgebiet !== d.fachgebiet ? ` · eher <b>${esc(KI_FACH[k.fachgebiet] || k.fachgebiet)}</b>` : "";
  return `<div class="kibox ${k.note >= 4 ? "gut" : k.note <= 2 ? "schwach" : ""}">
    <div><span class="sterne">${kiSterne(k.note)}</span> <b>KI-Note ${k.note} von 5</b>${anders}</div>
    <div>${esc(k.begruendung || "")}</div>
    ${k.einstieg ? `<div class="kieinstieg"><span class="meta">Vorschlag für den Einstieg deines Anschreibens (bitte prüfen):</span><br>„${esc(k.einstieg)}“
      <button class="btn klein" id="kikopie">Kopieren</button></div>` : ""}
    <div class="meta" style="font-size:11px">Einschätzung der KI vom ${esc(de(datum(k.datum)) || k.datum || "")}. Sie kann sich irren, die Punkte-Regeln bleiben daneben bestehen.</div>
  </div>`;
}
async function kiNachholen() {
  toast("KI bewertet Treffer ohne Note …", 60000);
  let summe = 0;
  try {
    for (let i = 0; i < 12; i++) {
      const r = await api("/treffer/ki", "POST");
      if (!r.ok) { toast(r.fehler, 6000); return; }
      summe += r.bewertet;
      if (r.fehler && !r.bewertet) { toast(`KI-Fehler: ${r.letzterFehler}`, 8000); break; }
      if (!r.offen) break;
      toast(`KI: ${summe} bewertet, noch ${r.offen} offen …`, 60000);
    }
    await laden(); render();
    toast(`KI: ${summe} Treffer bewertet.`);
  } catch (e) { toast("KI fehlgeschlagen: " + e.message, 6000); }
}
async function holen() {
  toast("Hole neue Treffer …");
  try {
    const r = await api("/treffer/holen", "POST");
    await laden(); render();
    toast(`${r.neu} neue Treffer (${r.gesamt} in der Datei).`);
  } catch (e) { toast("Abruf fehlgeschlagen: " + e.message, 5000); }
}
function eigenerAuftrag() {
  dialog(`<h2>Eigenen Auftrag anlegen</h2>
    <div class="feld"><label>Titel *</label><input id="e_titel"></div>
    <div class="feld"><label>Auftraggeber / Kunde</label><input id="e_auftraggeber"></div>
    <div class="reihe"><div class="feld"><label>PLZ und Ort</label><input id="e_ort"></div><div class="feld"><label>Frist</label><input type="date" id="e_frist"></div></div>
    <div class="feld"><label>Fachgebiet</label><select id="e_fach">${Object.entries(FACH).map(([k, v]) => `<option value="${k}" ${k === "eigen" ? "selected" : ""}>${v}</option>`).join("")}</select></div>
    <div class="feld"><label>Link (optional)</label><input id="e_link"></div>
    <div class="feld"><label>Beschreibung</label><textarea id="e_beschreibung"></textarea></div>
    <div class="knoepfe"><button class="btn haupt" id="ok">Anlegen</button><button class="btn" id="zu">Abbrechen</button></div>`, (d) => {
    $("#ok", d).onclick = async () => {
      const t = { titel: $("#e_titel", d).value.trim(), auftraggeber: $("#e_auftraggeber", d).value.trim(), ort: $("#e_ort", d).value.trim(),
        frist: $("#e_frist", d).value, link: $("#e_link", d).value.trim(), beschreibung: $("#e_beschreibung", d).value.trim(), fachgebiet: $("#e_fach", d).value };
      if (!t.titel) return toast("Bitte einen Titel eingeben");
      const r = await speichere("/eigen", "POST", t);
      d.remove(); await laden(); zeigeTreffer(r.id);
    };
  });
}
function einstellungen() {
  if (typeof firmaDialog === "function") return firmaDialog(); // eine Stelle für Firma, Absender, Bank (public/buero.js)
  const f = [["standort_plz", "Dein Standort (PLZ, für Umkreis und Entfernung)"], ["sig_name", "Dein Name"], ["sig_firma", "Firmenname"],
    ["sig_strasse", "Straße und Hausnummer (Briefabsender)"], ["sig_ort", "PLZ und Ort (Briefabsender)"], ["sig_tel", "Telefon"],
    ["sig_mail", "E-Mail"], ["sig_web", "Website"]];
  dialog(`<h2>Einstellungen</h2>${f.map(([k, t]) => `<div class="feld"><label>${t}</label><input id="s_${k}" value="${esc(S.einst[k] || "")}"></div>`).join("")}
    <div class="knoepfe"><button class="btn haupt" id="ok">Speichern</button><button class="btn" id="zu">Abbrechen</button></div>
    <p class="hinweis">Ortsdaten: GeoNames (geonames.org), CC BY 4.0.</p>`, (d) => {
    $("#ok", d).onclick = async () => {
      const w = Object.fromEntries(f.map(([k]) => [k, $("#s_" + k, d).value.trim()]));
      Object.assign(S.einst, w);
      await speichere("/einstellungen", "PUT", w);
      d.remove(); await ortsdaten(); S.treffer.forEach(ableiten); S.bueros.forEach(bueroAbleiten); render(); toast("Gespeichert");
    };
  });
}
function feedback() {
  const schlecht = S.treffer.filter((d) => d.status === "Passt nicht");
  const gut = S.treffer.filter((d) => !d.eigen && ["Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "In Arbeit"].includes(d.status));
  if (!schlecht.length && !gut.length) return toast("Noch nichts zum Melden. Markiere Treffer als „Passt nicht“ (mit Grund) oder „Interessant“.", 5000);
  const z = (d) => `- [${FACH[d.fachgebiet] || ""}] ${d.titel} (${d.auftraggeber || ""}, ${d.punkte ?? "?"} Pkt, ${d.art})`;
  let s = "Feedback zu den Treffern des Ausschreibungs-Agenten, bitte Regeln anpassen:\n\n";
  if (schlecht.length) s += "PASST NICHT:\n" + schlecht.map((d) => z(d) + (d.grund ? "\n  Grund: " + d.grund : "")).join("\n") + "\n\n";
  if (gut.length) s += "PASST GUT (mehr davon):\n" + gut.map(z).join("\n") + "\n";
  navigator.clipboard.writeText(s).then(() => toast("Kopiert. Einfach in den Chat mit Claude einfügen."), () => dialog(`<h2>Feedback</h2><textarea style="width:100%;min-height:300px">${esc(s)}</textarea><div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`));
}
function csvExport() {
  const felder = ["titel", "auftraggeber", "ort", "plz", "fachgebiet", "art", "punkte", "frist", "status", "wiedervorlage", "auftragswert", "notiz", "grund", "gewinner", "quelle", "link", "gefunden"];
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const zeilen = S.treffer.filter((d) => passtTreffer(d)).map((d) => felder.map((k) => q(k === "fachgebiet" ? FACH[d[k]] : d[k])).join(";"));
  download("auftraege.csv", "\uFEFF" + felder.join(";") + "\n" + zeilen.join("\n"), "text/csv;charset=utf-8");
}
function icsExport() {
  const t = [];
  for (const d of S.treffer) {
    if (!d.offen) continue;
    if (d.frist_d && d.frist_d >= heute()) t.push([d.frist_d, "Frist: " + d.titel, d]);
    if (d.wv_d) t.push([d.wv_d, "Wiedervorlage: " + d.titel, d]);
  }
  for (const b of S.bueros) if (b.wv_d && b.status !== "Kein Interesse / Sperre") t.push([b.wv_d, "Büro nachfassen: " + b.name, { id: "b|" + b.id, auftraggeber: b.ort, link: b.web || "", notiz: b.notiz }]);
  if (!t.length) return toast("Keine offenen Fristen oder Wiedervorlagen.");
  const e = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const f = (d) => iso(d).replace(/-/g, "");
  const n1 = (d) => { const x = new Date(d); x.setDate(x.getDate() + 1); return x; };
  const stempel = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const uid = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h.toString(16) + "@auftragsmanager"; };
  const z = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Auftragsmanager//DE", "CALSCALE:GREGORIAN"];
  for (const [tag, titel, d] of t) z.push("BEGIN:VEVENT", `UID:${uid(d.id + titel)}`, `DTSTAMP:${stempel}`, `DTSTART;VALUE=DATE:${f(tag)}`,
    `DTEND;VALUE=DATE:${f(n1(tag))}`, `SUMMARY:${e(titel.slice(0, 150))}`, `DESCRIPTION:${e([d.auftraggeber, d.link, d.notiz].filter(Boolean).join("\n"))}`,
    "BEGIN:VALARM", "TRIGGER:-PT15H", "ACTION:DISPLAY", `DESCRIPTION:${e(titel.slice(0, 150))}`, "END:VALARM", "END:VEVENT");
  z.push("END:VCALENDAR");
  download("auftraege-termine.ics", z.join("\r\n") + "\r\n", "text/calendar");
}
function installHilfe() {
  dialog(`<h2>Als App installieren</h2>
    <p><b>Android (Chrome):</b> Menü ⋮ oben rechts → <b>„App installieren“</b> oder „Zum Startbildschirm hinzufügen“. Danach startet der Auftragsmanager wie eine normale App.</p>
    <p><b>Windows (Chrome oder Edge):</b> In der Adresszeile rechts auf das Symbol <b>„App installieren“</b> klicken. Dann gibt es ein eigenes Fenster und ein Symbol im Startmenü.</p>
    <p><b>iPhone (Safari):</b> Teilen-Symbol → „Zum Home-Bildschirm“.</p>
    <p class="hinweis">Alle Geräte nutzen dieselben Daten. Du musst dich auf jedem Gerät einmal mit deinem Passwort anmelden.</p>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`);
}
async function abmelden() { localStorage.removeItem("angemeldet"); await api("/logout", "POST").catch(() => {}); zeigeLogin(); }

function zeigeLogin(fehler = "") {
  localStorage.removeItem("angemeldet");
  $("#app").innerHTML = `<div class="karte login"><h1>Auftragsmanager</h1>
    <form id="lf"><div class="feld"><label>Passwort</label><input type="password" id="pw" autocomplete="current-password" autofocus></div>
    <button class="btn haupt" style="width:100%">Anmelden</button><p class="hinweis" id="lfehler" style="color:var(--rot)">${esc(fehler)}</p></form></div>`;
  $("#lf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("/login", "POST", { passwort: $("#pw").value }); await start(); }
    catch (er) { $("#lfehler").textContent = er.message; }
  };
}

async function start() {
  // Schon einmal angemeldet: gleich laden (spart eine Rückfrage). Ist die Anmeldung abgelaufen, kommt die Anmeldeseite von selbst.
  if (!localStorage.getItem("angemeldet")) {
    try { const z = await api("/sitzung"); if (z && z.angemeldet === false) return zeigeLogin(); } catch (e) { /* unten meldet laden() den Fehler */ }
  }
  try { await laden(); }
  catch (e) { if (!/anmelden/i.test(e.message)) startFehler(e); return; }
  localStorage.setItem("angemeldet", "1");
  render();
  if (window.nachStart) nachStart();
}
function startFehler(e) {
  $("#app").innerHTML = `<div class="karte login"><h1>${e.netz ? "Keine Verbindung" : "Das Laden ging schief"}</h1>
    <p>${e.netz ? "Der Auftragsmanager erreicht den Server gerade nicht. Deine Daten sind sicher gespeichert. Sobald du wieder Netz hast, geht es von selbst weiter." : esc(e.message)}</p>
    <button class="btn haupt" id="nochmal" style="width:100%;justify-content:center">Erneut versuchen</button></div>`;
  const los = () => { window.removeEventListener("online", los); $("#app").innerHTML = `<div class="laden">Lade …</div>`; start(); };
  $("#nochmal").onclick = los;
  window.addEventListener("online", los);
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
// start() wird am Ende von pro.js aufgerufen, wenn alle Teile geladen sind
