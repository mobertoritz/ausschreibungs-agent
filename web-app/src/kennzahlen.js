// =====================================================================
//  Kennzahlen fürs Büro: Umsatz je Leistung und Monat, Anfragen → Angebote → Zusagen,
//  Durchlaufzeit, durchschnittlicher Auftragswert, Kleinunternehmer-Grenze.
//  Nur lesen, nichts wird geändert. Anzeige: public/kennzahlen.js
// =====================================================================
import { summe } from "./beleg-pdf.js";

export const LEISTUNGEN = ["Heizlast", "Entwässerung", "BIM", "TGA"];
export const KU_GRENZE_VORJAHR = 25000, KU_GRENZE_LAUFEND = 100000; // § 19 UStG seit 2025, netto, alle Tätigkeiten

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const tage = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
const rund = (n, s = 2) => Math.round(n * 10 ** s) / 10 ** s;

// Welche Leistung? Projekte über Website und Text, sonstige Einnahmen über Stichwörter
export function leistungVon({ marke = "", text = "", bereich = "" }) {
  const t = String(text).toLowerCase();
  if (marke === "heizlast") return "Heizlast";
  if (bereich === "training") return "Training";
  if (/entwässer|entwaesser|1986|kanal/.test(t)) return "Entwässerung";
  if (/heizlast|12831/.test(t)) return "Heizlast";
  if (/\btga\b|heizung|lüftung|lueftung|sanitär|sanitaer|hoai|leistungsphase/.test(t)) return "TGA";
  if (marke === "bim" || /\bbim\b|attribut|revit|\bifc\b|modell|positionsnummer|ortskennz/.test(t)) return "BIM";
  return "Sonstiges";
}

// Auf welche Monate fällt eine Rechnung? Feld "aufteilung" {"YYYY-MM": Betrag} (Leistungsmonate,
// z. B. Trainerstunden Januar bis März), sonst der Monat des Rechnungsdatums. Liefert [[Monat, netto], …].
export function monatsTeile(b) {
  const netto = (Number(b.betrag) || 0) - (Number(b.ust) || 0);
  const a = js(b.aufteilung, {});
  const teile = a && typeof a === "object" && !Array.isArray(a)
    ? Object.entries(a).filter(([m, v]) => /^\d{4}-\d{2}$/.test(m) && Number(v)).map(([m, v]) => [m, Number(v)]) : [];
  if (!teile.length) return [[String(b.datum || "").slice(0, 7), netto]];
  // Aufteilung ist brutto erfasst: bei ausgewiesener USt anteilig auf netto umrechnen
  const brutto = Number(b.betrag) || 0, f = brutto && Number(b.ust) ? netto / brutto : 1;
  return teile.map(([m, v]) => [m, rund(v * f)]);
}

export function letzteMonate(heute, n = 12) {
  const [j, m] = heute.split("-").map(Number);
  const aus = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.UTC(j, m - 1 - i, 1)); aus.push(d.toISOString().slice(0, 7)); }
  return aus;
}

export async function kennzahlen(env, heute = heuteISO()) {
  const [vg, bu, an, hl] = await Promise.all([
    env.DB.prepare("SELECT id, marke, status, titel, anfrage_id, angebot, rechnung, projekt_nr, buchung_id, angelegt, verlauf FROM vorgaenge").all(),
    env.DB.prepare("SELECT id, art, bereich, datum, bezahlt_am, betrag, ust, status, beschreibung, kategorie, notiz, aufteilung FROM buchungen WHERE art='einnahme'").all(),
    env.DB.prepare("SELECT id, eingang, status, quelle, postfach, pruefung, projekt_id FROM anfragen").all(),
    env.DB.prepare("SELECT id, anfrage_id, angelegt, status, json_extract(daten, '$.agent.ergebnis_gesendet.zeit') AS ergebnis_zeit FROM heizlast_projekte").all(),
  ]);
  const vorgaenge = vg.results.map((r) => ({ ...r, angebot: js(r.angebot, {}), rechnung: js(r.rechnung, {}) }));
  const nachBuchung = new Map(vorgaenge.filter((v) => v.buchung_id).map((v) => [v.buchung_id, v]));
  const monate = letzteMonate(heute);
  const ab = monate[0] + "-01";

  // --- Umsatz je Leistung und Monat (Leistungsmonat laut "aufteilung", sonst Rechnungsdatum; netto) ---
  const jeMonat = Object.fromEntries(monate.map((m) => [m, {}]));
  const gesamt = {};
  for (const b of bu.results.filter((x) => x.status !== "storniert")) {
    const v = nachBuchung.get(b.id);
    const l = v ? leistungVon({ marke: v.marke === "heizlast" ? "heizlast" : "", text: `${v.titel} ${(v.rechnung.positionen || []).map((p) => p.text).join(" ")}`, bereich: b.bereich })
      : leistungVon({ text: `${b.beschreibung} ${b.kategorie} ${b.notiz}`, bereich: b.bereich });
    for (const [m, netto] of monatsTeile(b)) {
      if (jeMonat[m]) { jeMonat[m][l] = rund((jeMonat[m][l] || 0) + netto); gesamt[l] = rund((gesamt[l] || 0) + netto); }
    }
  }
  const leistungen = [...LEISTUNGEN, ...Object.keys(gesamt).filter((l) => !LEISTUNGEN.includes(l)).sort()];

  // --- Anfragen → Angebote → Zusagen (letzte 12 Monate) ---
  const echteAnfrage = (a) => a.quelle !== "agent" && !["Aussortiert", "Passt nicht"].includes(a.status)
    && !["nachtrag", "werbung", "sonstiges"].includes(js(a.pruefung, {}).art);
  const anfragen = an.results.filter((a) => String(a.eingang) >= ab && echteAnfrage(a));
  const angebote = vorgaenge.filter((v) => v.angebot.nummer && String(v.angelegt || v.angebot.datum || "") >= ab);
  const zusagen = angebote.filter((v) => v.projekt_nr && v.status !== "Abgelehnt");
  const abgelehnt = angebote.filter((v) => v.status === "Abgelehnt");
  const ausAnfrage = angebote.filter((v) => v.anfrage_id).length;
  const trichter = {
    anfragen: anfragen.length, angebote: angebote.length, zusagen: zusagen.length, abgelehnt: abgelehnt.length,
    offen: angebote.length - zusagen.length - abgelehnt.length, angebote_aus_anfragen: ausAnfrage,
    quote_angebot: anfragen.length ? rund(ausAnfrage / anfragen.length, 3) : null,
    quote_abschluss: angebote.length ? rund(zusagen.length / angebote.length, 3) : null,
    quote_entschieden: zusagen.length + abgelehnt.length ? rund(zusagen.length / (zusagen.length + abgelehnt.length), 3) : null,
  };

  // --- Durchlaufzeit: Eingang der Anfrage → Ergebnis gesendet (Heizlast) bzw. Rechnung festgeschrieben ---
  const anfrageVon = new Map(an.results.map((a) => [a.id, a]));
  const durch = [];
  const gesehen = new Set();
  for (const h of hl.results) {
    const a = anfrageVon.get(h.anfrage_id);
    if (!h.ergebnis_zeit || !(a && a.eingang)) continue;
    const t = tage(a.eingang, h.ergebnis_zeit);
    if (t >= 0) { durch.push({ leistung: "Heizlast", tage: t }); gesehen.add(h.anfrage_id); }
  }
  for (const v of vorgaenge) {
    if (!v.rechnung.festgeschrieben || !v.anfrage_id || gesehen.has(v.anfrage_id)) continue;
    const a = anfrageVon.get(v.anfrage_id);
    if (!a || !a.eingang) continue;
    const t = tage(a.eingang, v.rechnung.festgeschrieben);
    if (t >= 0) durch.push({ leistung: v.marke === "heizlast" ? "Heizlast" : "BIM und CAD", tage: t });
  }
  const mittel = (l) => (l.length ? rund(l.reduce((s, x) => s + x, 0) / l.length, 1) : null);
  const durchlauf = { tage_mittel: mittel(durch.map((d) => d.tage)), anzahl: durch.length,
    heizlast_tage: mittel(durch.filter((d) => d.leistung === "Heizlast").map((d) => d.tage)),
    median: durch.length ? rund(durch.map((d) => d.tage).sort((a, b) => a - b)[Math.floor(durch.length / 2)], 1) : null };

  // --- Durchschnittlicher Auftragswert (festgeschriebene Rechnungen, sonst zugesagte Angebote) ---
  const rechnungen = vorgaenge.filter((v) => v.rechnung.festgeschrieben).map((v) => ({ l: leistungVon({ marke: v.marke, text: v.titel }), w: summe(v.rechnung.positionen) }));
  const basis = rechnungen.length ? rechnungen : zusagen.map((v) => ({ l: leistungVon({ marke: v.marke, text: v.titel }), w: summe(v.angebot.positionen) }));
  const jeL = {};
  for (const x of basis) (jeL[x.l] = jeL[x.l] || []).push(x.w);
  const auftragswert = { mittel: mittel(basis.map((x) => x.w)), anzahl: basis.length, basis: rechnungen.length ? "Rechnungen" : "zugesagte Angebote",
    je_leistung: Object.fromEntries(Object.entries(jeL).map(([k, l]) => [k, mittel(l)])) };

  // --- Kleinunternehmer-Grenze (Rechnungsdatum, netto, alle Tätigkeiten zusammen) ---
  const jahr = Number(heute.slice(0, 4));
  const imJahr = (j) => rund(bu.results.filter((b) => b.status !== "storniert" && String(b.datum).startsWith(String(j))).reduce((s, b) => s + (Number(b.betrag) || 0) - (Number(b.ust) || 0), 0));
  const offen = rund(bu.results.filter((b) => b.status === "offen").reduce((s, b) => s + (Number(b.betrag) || 0), 0));
  const ku = { jahr, umsatz_jahr: imJahr(jahr), umsatz_vorjahr: imJahr(jahr - 1), grenze_vorjahr: KU_GRENZE_VORJAHR, grenze_laufend: KU_GRENZE_LAUFEND };

  return {
    stand: heute, monate, leistungen,
    umsatz: { je_monat: monate.map((m) => ({ monat: m, werte: jeMonat[m], summe: rund(Object.values(jeMonat[m]).reduce((s, x) => s + x, 0)) })), gesamt,
      summe: rund(Object.values(gesamt).reduce((s, x) => s + x, 0)) },
    trichter, durchlauf, auftragswert, ku, offen_forderungen: offen,
  };
}
