// =====================================================================
//  Wochenbericht: montags früh eine kurze Mail NUR an Mo (Freigabe-Adresse aus Anfragen → Regeln).
//  Was liegt an, was wartet auf Mo, was auf Kunden, was ist offen beim Geld. Nur lesen, nichts ändern.
//  Ausschalten: Einstellung wochenbericht_aus = 1 (Knopf im Reiter Heute).
// =====================================================================
import { kennzahlen } from "./kennzahlen.js";
import { nachfassenListe } from "./nachfassen.js";
import { mailAnMo, postfachEingerichtet } from "./anfragen.js";
import { euro } from "./beleg-pdf.js";

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const plusTage = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const de = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.` : ""; };

export function istMontag(d = new Date()) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", weekday: "short" }).format(d) === "Mon";
}

export async function wochenberichtDaten(env, heute = heuteISO()) {
  const vor7 = plusTage(heute, -7), in7 = plusTage(heute, 7);
  const [an, hl, auf, tr] = await Promise.all([
    env.DB.prepare("SELECT eingang, status, quelle, postfach, betreff, von_name, von_mail FROM anfragen WHERE eingang >= ? OR status='Entwurf bereit'").bind(vor7).all(),
    env.DB.prepare("SELECT id, name, status, geaendert, json_extract(daten,'$.agent.phase') AS phase FROM heizlast_projekte").all(),
    env.DB.prepare("SELECT titel, faellig, prioritaet FROM aufgaben WHERE erledigt=0 AND faellig<>'' AND faellig <= ? ORDER BY faellig, prioritaet").bind(in7).all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM treffer WHERE gefunden >= ? AND eigen=0").bind(vor7).first().catch(() => ({ n: 0 })),
  ]);
  const neu = an.results.filter((a) => String(a.eingang) >= vor7 && a.quelle !== "agent" && !["Aussortiert"].includes(a.status));
  const entwuerfe = an.results.filter((a) => a.status === "Entwurf bereit");
  const projekte = hl.results.filter((p) => !["Geliefert", "Bezahlt"].includes(p.status) && p.phase !== "abgeschlossen");
  const fuerMo = projekte.filter((p) => ["ergebnis_pruefen", "bereit"].includes(p.phase));
  const fuerKunde = projekte.filter((p) => p.phase === "unterlagen_fehlen");
  const nf = await nachfassenListe(env, heute).catch(() => ({ angebote: [], rechnungen: [], bewertungen: [] }));
  const k = await kennzahlen(env, heute).catch(() => null);
  const monat = heute.slice(0, 7);
  const umsatzMonat = k ? ((k.umsatz.je_monat.find((x) => x.monat === monat) || {}).summe || 0) : 0;
  return {
    heute, neu: neu.length, neu_heizlast: neu.filter((a) => (a.postfach || "heizlast") === "heizlast").length,
    neu_bim: neu.filter((a) => a.postfach === "bim").length, entwuerfe, fuerMo, fuerKunde,
    todos: auf.results, ueberfaellig: auf.results.filter((t) => t.faellig < heute).length,
    nachfassen: { angebote: nf.angebote.length, rechnungen: nf.rechnungen.length, bewertungen: nf.bewertungen.length },
    treffer: (tr && tr.n) || 0, umsatz_monat: umsatzMonat, offen: k ? k.offen_forderungen : 0,
    ku: k ? k.ku : null, trichter: k ? k.trichter : null,
  };
}

export function wochenberichtText(d) {
  const z = [];
  z.push(`Guten Morgen Mo,`, ``, `hier dein Überblick für die Woche ab ${de(d.heute)}:`, ``);
  z.push(`WARTET AUF DICH`);
  const fuerMo = [];
  if (d.entwuerfe.length) fuerMo.push(`• ${d.entwuerfe.length} Antwort-Entwurf${d.entwuerfe.length > 1 ? "e" : ""} zum Freigeben (Reiter Anfragen)`);
  if (d.fuerMo.length) fuerMo.push(`• ${d.fuerMo.length} Heizlast-Projekt${d.fuerMo.length > 1 ? "e" : ""} zum Prüfen: ${d.fuerMo.slice(0, 5).map((p) => p.name).join(", ")}${d.fuerMo.length > 5 ? " …" : ""}`);
  const nf = d.nachfassen;
  if (nf.angebote) fuerMo.push(`• ${nf.angebote} Angebot${nf.angebote > 1 ? "e" : ""} ohne Antwort – Nachfrage-Entwurf bereit`);
  if (nf.rechnungen) fuerMo.push(`• ${nf.rechnungen} Rechnung${nf.rechnungen > 1 ? "en" : ""} überfällig – Erinnerung bereit`);
  if (nf.bewertungen) fuerMo.push(`• ${nf.bewertungen} zufriedene Kunden – um Bewertung bitten`);
  if (d.ueberfaellig) fuerMo.push(`• ${d.ueberfaellig} To-do${d.ueberfaellig > 1 ? "s" : ""} überfällig`);
  z.push(...(fuerMo.length ? fuerMo : ["• Nichts Dringendes. 👍"]), ``);
  z.push(`DIESE WOCHE FÄLLIG`);
  const woche = d.todos.filter((t) => t.faellig >= d.heute);
  z.push(...(woche.length ? woche.slice(0, 10).map((t) => `• ${de(t.faellig)} ${t.titel}`) : ["• keine To-dos mit Termin"]), ``);
  z.push(`WARTET AUF KUNDEN`);
  z.push(d.fuerKunde.length ? `• ${d.fuerKunde.length} Heizlast-Projekt${d.fuerKunde.length > 1 ? "e" : ""} ohne vollständige Unterlagen` : "• keine", ``);
  z.push(`LETZTE 7 TAGE`);
  z.push(`• ${d.neu} neue Anfragen (Heizlast ${d.neu_heizlast}, BIM und CAD ${d.neu_bim})`);
  z.push(`• ${d.treffer} neue Treffer vom Ausschreibungs-Agenten`, ``);
  z.push(`GELD`);
  z.push(`• Umsatz diesen Monat: ${euro(d.umsatz_monat)}`);
  z.push(`• Offene Forderungen: ${euro(d.offen)}`);
  if (d.ku) z.push(`• Kleinunternehmer-Grenze: ${euro(d.ku.umsatz_jahr)} von ${euro(d.ku.grenze_vorjahr)} (Vorjahresgrenze, alle Tätigkeiten)`);
  if (d.trichter && d.trichter.quote_abschluss != null) z.push(`• Abschlussquote Angebote (12 Monate): ${Math.round(d.trichter.quote_abschluss * 100)} %`);
  z.push(``, `Schönen Wochenstart!`, `Dein Auftragsmanager`);
  return z.join("\n");
}

export async function wochenberichtSenden(env, verbinde, { nurVorschau = false, heute = heuteISO() } = {}) {
  const d = await wochenberichtDaten(env, heute);
  const text = wochenberichtText(d);
  const betreff = `Wochenüberblick ${de(heute)}: ${d.entwuerfe.length + d.fuerMo.length} warten auf dich`;
  if (nurVorschau) return { betreff, text };
  if (!postfachEingerichtet(env, "heizlast")) return { ok: false, grund: "Postfach nicht eingerichtet", betreff, text };
  await mailAnMo(env, verbinde, betreff, text, "heizlast");
  await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('wochenbericht_zuletzt', ?)").bind(heute).run();
  return { ok: true, betreff, text };
}

// Aus dem Morgen-Cron: nur montags, nur einmal am Tag, abschaltbar
export async function wochenberichtFaellig(env, verbinde, jetzt = new Date()) {
  if (!istMontag(jetzt)) return null;
  const e = Object.fromEntries((await env.DB.prepare("SELECT schluessel, wert FROM einstellungen WHERE schluessel IN ('wochenbericht_aus','wochenbericht_zuletzt')").all()).results.map((r) => [r.schluessel, r.wert]));
  const heute = jetzt.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  if (e.wochenbericht_aus === "1" || e.wochenbericht_zuletzt === heute) return null;
  return wochenberichtSenden(env, verbinde, { heute });
}
