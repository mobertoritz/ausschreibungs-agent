// =====================================================================
//  Datenschutz (DSGVO): Auskunft (Art. 15), Löschen (Art. 17) bzw. Sperren (Art. 18) und Speicherfristen.
//  - Suche nach Mail-Adresse oder Name über alle Tabellen mit Personendaten
//  - Auskunft als JSON-Datei (für die Antwort an die Person)
//  - Löschen: Anfragen, Heizlast-Projekte (mit Dateien), Projekte ohne Rechnung, Kontakte, Kunden-Links.
//    Rechnungen und Buchungen müssen 10 Jahre aufbewahrt werden (§ 147 AO, § 14b UStG): die werden nur gesperrt.
//  - Speicherfrist: Anfragen ohne Auftrag nach 3 Jahren als Löschvorschlag unter Freigaben (nie automatisch).
//  Ein Protokoll (ohne die Personendaten selbst) hält fest, wann was gelöscht wurde (Rechenschaftspflicht).
// =====================================================================
import { NutzerFehler } from "./fehler.js";

export const FRIST_JAHRE = 3;
// Heizlast-Projekte hatten keine Notiz-Spalte: ohne sie scheitert das Sperren (Vermerk „DSGVO gesperrt“)
export const DSGVO_SPALTEN = ["ALTER TABLE heizlast_projekte ADD COLUMN notiz TEXT DEFAULT ''"];
const jetzt = () => new Date().toISOString();
const js = (t, e) => { try { const v = JSON.parse(t || ""); return v == null ? e : v; } catch (x) { return e; } };

// Wo stehen Personendaten? [Tabelle, Spalten für die Suche, Spalte für die Anzeige, was beim Löschen passiert]
export const DSGVO_TABELLEN = [
  { t: "anfragen", such: ["von_mail", "von_name", "text", "betreff"], titel: (r) => `${r.von_name || r.von_mail} · ${r.betreff || ""}`.trim(), datum: "eingang", name: "Anfrage" },
  { t: "heizlast_projekte", such: ["kunde", "adresse", "name"], titel: (r) => `${r.name || ""} ${r.adresse ? "· " + r.adresse : ""}`.trim(), datum: "angelegt", name: "Heizlast-Projekt" },
  { t: "vorgaenge", such: ["kunde", "titel"], titel: (r) => { const k = js(r.kunde, {}); return `${r.projekt_nr || ""} ${r.titel || ""} · ${k.firma || k.name || ""}`.trim(); }, datum: "angelegt", name: "Projekt" },
  { t: "bueros", such: ["name", "ansprechpartner", "mail"], titel: (r) => `${r.name || ""}${r.ansprechpartner ? " · " + r.ansprechpartner : ""}`, datum: "angelegt", name: "Kontakt (Büro)" },
  { t: "shk_betriebe", such: ["name", "ansprechpartner", "mail"], titel: (r) => `${r.name || ""}${r.ansprechpartner ? " · " + r.ansprechpartner : ""}`, datum: "angelegt", name: "SHK-Partner" },
  { t: "buchungen", such: ["partner", "beschreibung"], titel: (r) => `${r.nummer || ""} ${r.partner || ""} · ${r.betrag} €`.trim(), datum: "datum", name: "Buchung" },
];

async function gibtTabelle(env, t) {
  return !!(await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").bind(t).first());
}

// Wurde schon irgendeine Rechnung gestellt? Auch Abschläge, Schlussrechnung und Storniertes muss Mo aufbewahren.
const hatRechnung = (text) => { const re = js(text, {}); return !!re.festgeschrieben || (re.frueher || []).length > 0 || (re.abschlaege || []).length > 0; };

// Gibt es unter den passenden Aufträgen einen mit Rechnung? Bei einem Datenbank-Fehler lieber abbrechen als löschen.
async function auftragMitRechnung(env, wo, ...werte) {
  try {
    return (await env.DB.prepare(`SELECT rechnung FROM vorgaenge WHERE ${wo}`).bind(...werte).all()).results.some((v) => hatRechnung(v.rechnung));
  } catch (e) {
    if (/no such table: vorgaenge/i.test(e.message)) return false;
    throw e;
  }
}

// Was ist mit einem Treffer erlaubt? löschen | sperren
async function behandlung(env, t, r) {
  if (t === "buchungen") return { aktion: "sperren", grund: "Buchungen 10 Jahre aufbewahren (§ 147 AO)" };
  if (t === "vorgaenge" && hatRechnung(r.rechnung)) return { aktion: "sperren", grund: "Rechnung 10 Jahre aufbewahren (§ 14b UStG)" };
  // Ein Heizlast-Projekt hängt direkt oder über dieselbe Anfrage am Auftrag (wie in verknuepfung.js)
  const mitRechnung = t === "heizlast_projekte"
    ? await auftragMitRechnung(env, "(id=? AND id<>'') OR (anfrage_id=? AND anfrage_id<>'')", r.vorgang_id || "", r.anfrage_id || "")
    : t === "anfragen" && await auftragMitRechnung(env, `anfrage_id=? OR id IN (SELECT vorgang_id FROM heizlast_projekte
        WHERE vorgang_id<>'' AND (anfrage_id=? OR id=?))`, r.id, r.id, r.projekt_id || "");
  if (mitRechnung) return { aktion: "sperren", grund: "gehört zu einem Auftrag mit Rechnung" };
  return { aktion: "loeschen", grund: "" };
}

export async function dsgvoSuche(env, q) {
  const s = String(q || "").trim().toLowerCase();
  if (s.length < 3) throw new NutzerFehler("Bitte mindestens 3 Zeichen eingeben (am besten die Mail-Adresse).");
  const treffer = [];
  for (const d of DSGVO_TABELLEN) {
    if (!(await gibtTabelle(env, d.t))) continue;
    const wo = d.such.map((c) => `LOWER(COALESCE(${c},'')) LIKE ?`).join(" OR ");
    const rows = (await env.DB.prepare(`SELECT * FROM ${d.t} WHERE ${wo} LIMIT 200`).bind(...d.such.map(() => `%${s}%`)).all()).results;
    for (const r of rows) {
      const b = await behandlung(env, d.t, r);
      treffer.push({ tabelle: d.t, id: r.id, art: d.name, titel: d.titel(r).slice(0, 160), datum: String(r[d.datum] || "").slice(0, 10), ...b,
        gesperrt: /DSGVO gesperrt/.test(String(r.notiz || "")) || !!js(r.kunde, {}).gesperrt });
    }
  }
  return { suche: s, treffer };
}

// Auskunft: alle gefundenen Datensätze vollständig (ohne Datei-Inhalte)
export async function dsgvoAuskunft(env, q) {
  const { suche, treffer } = await dsgvoSuche(env, q);
  const daten = {};
  for (const x of treffer) {
    const r = await env.DB.prepare(`SELECT * FROM ${x.tabelle} WHERE id=?`).bind(x.id).first();
    if (!r) continue;
    const o = {};
    for (const [k, v] of Object.entries(r)) o[k] = typeof v === "string" && /^[[{]/.test(v) ? js(v, v) : v;
    if (x.tabelle === "heizlast_projekte" && await gibtTabelle(env, "heizlast_dateien")) {
      o.dateien = (await env.DB.prepare("SELECT name, typ, groesse, angelegt FROM heizlast_dateien WHERE projekt_id=?").bind(x.id).all()).results;
    }
    (daten[x.art] = daten[x.art] || []).push(o);
  }
  return {
    art: "Auskunft nach Art. 15 DSGVO", erstellt: jetzt(), suche,
    hinweise: [
      "Zweck: Bearbeitung Ihrer Anfrage, Angebot, Auftrag und Abrechnung (Art. 6 Abs. 1 lit. b DSGVO), Aufbewahrung von Rechnungen (Art. 6 Abs. 1 lit. c DSGVO, § 147 AO).",
      "Empfänger: Hosting der App (Cloudflare), E-Mail-Postfach (Strato), Ablage (Google Drive), KI-Assistenz (Anthropic, wenn genutzt), bei Bedarf Steuerberatung.",
      "Speicherdauer: Anfragen ohne Auftrag bis zu 3 Jahre, Rechnungen und Buchungen 10 Jahre.",
      "Sie haben das Recht auf Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerspruch und Beschwerde bei einer Aufsichtsbehörde.",
    ],
    anzahl: treffer.length, daten,
  };
}

async function protokoll(env, eintrag) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='dsgvo_protokoll'").first();
  const l = js(r && r.wert, []);
  l.push({ zeit: jetzt(), ...eintrag });
  await env.DB.prepare("INSERT INTO einstellungen (schluessel, wert) VALUES ('dsgvo_protokoll', ?) ON CONFLICT(schluessel) DO UPDATE SET wert=excluded.wert")
    .bind(JSON.stringify(l.slice(-500))).run();
}

async function loeschenEins(env, t, id, hinweise) {
  const del = async (sql, ...a) => { try { await env.DB.prepare(sql).bind(...a).run(); } catch (e) { /* Tabelle fehlt */ } };
  if (t === "anfragen") {
    // Dateien, die nur zu dieser Anfrage gehören (Postfach bimundcad.de), samt Inhalt löschen
    await del("DELETE FROM heizlast_teile WHERE datei_id IN (SELECT datei_id FROM agent_anhaenge WHERE anfrage_id=? AND datei_id<>'' AND COALESCE(projekt_id,'')='')", id);
    await del("DELETE FROM ablage_dateien WHERE projekt_id=?", "anfrage:" + id);
    await del("DELETE FROM agent_anhaenge WHERE anfrage_id=?", id);
    await del("DELETE FROM anfragen WHERE id=?", id);
  } else if (t === "heizlast_projekte") {
    const d = await env.DB.prepare("SELECT url FROM drive_ordner WHERE projekt_id=?").bind(id).first().catch(() => null);
    if (d && d.url) hinweise.push(`Drive-Ordner bitte von Hand löschen: ${d.url}`);
    for (const tab of ["heizlast_dateien", "ablage_dateien"]) {
      const ids = (await env.DB.prepare(`SELECT id FROM ${tab} WHERE projekt_id=?`).bind(id).all().catch(() => ({ results: [] }))).results;
      for (const x of ids) await del("DELETE FROM heizlast_teile WHERE datei_id=?", x.id);
      await del(`DELETE FROM ${tab} WHERE projekt_id=?`, id);
    }
    await del("DELETE FROM drive_dateien WHERE projekt_id=?", id);
    await del("DELETE FROM drive_ordner WHERE projekt_id=?", id);
    await del("DELETE FROM agent_anhaenge WHERE projekt_id=?", id);
    await del("DELETE FROM kunden_links WHERE ziel_id=?", id);
    await del("DELETE FROM heizlast_projekte WHERE id=?", id);
  } else if (t === "vorgaenge") {
    const v = await env.DB.prepare("SELECT drive FROM vorgaenge WHERE id=?").bind(id).first();
    const dr = js(v && v.drive, {});
    if (dr.url) hinweise.push(`Drive-Ordner bitte von Hand löschen: ${dr.url}`);
    await del("DELETE FROM kunden_links WHERE ziel_id=?", id);
    await del("DELETE FROM vorgaenge WHERE id=?", id);
  } else if (t === "bueros" || t === "shk_betriebe") {
    await del(`DELETE FROM ${t} WHERE id=?`, id);
  }
}

async function sperrenEins(env, t, id) {
  const marke = `DSGVO gesperrt ${jetzt().slice(0, 10)}`;
  if (t === "vorgaenge") {
    const v = await env.DB.prepare("SELECT kunde, notiz FROM vorgaenge WHERE id=?").bind(id).first();
    if (!v) return;
    const k = js(v.kunde, {}); k.gesperrt = jetzt().slice(0, 10);
    await env.DB.prepare("UPDATE vorgaenge SET kunde=?, notiz=? WHERE id=?").bind(JSON.stringify(k), `${marke}. ${v.notiz || ""}`.trim(), id).run();
  } else {
    await env.DB.prepare(`UPDATE ${t} SET notiz=TRIM(COALESCE(notiz,'') || ' · ' || ?) WHERE id=? AND COALESCE(notiz,'') NOT LIKE '%DSGVO gesperrt%'`).bind(marke, id).run();
  }
}

// auswahl: [{tabelle, id}] aus der Suche. Was nicht gelöscht werden darf, wird gesperrt.
export async function dsgvoLoeschen(env, body) {
  const auswahl = Array.isArray(body.auswahl) ? body.auswahl.slice(0, 300) : [];
  if (!auswahl.length) throw new NutzerFehler("Bitte mindestens einen Eintrag auswählen.");
  if (body.bestaetigt !== true) throw new NutzerFehler("Bitte das Löschen ausdrücklich bestätigen.");
  const erlaubt = new Set(DSGVO_TABELLEN.map((d) => d.t));
  let geloescht = 0, gesperrt = 0;
  const hinweise = [], je = {};
  for (const x of auswahl) {
    const t = String(x.tabelle || ""), id = String(x.id || "");
    if (!erlaubt.has(t) || !id) continue;
    const r = await env.DB.prepare(`SELECT * FROM ${t} WHERE id=?`).bind(id).first();
    if (!r) continue;
    const b = await behandlung(env, t, r);
    if (b.aktion === "loeschen") { await loeschenEins(env, t, id, hinweise); geloescht++; }
    else { await sperrenEins(env, t, id); gesperrt++; }
    je[t] = (je[t] || 0) + 1;
  }
  await protokoll(env, { aktion: body.grund === "frist" ? "Speicherfrist abgelaufen" : "Löschanfrage", geloescht, gesperrt, tabellen: je });
  return { ok: true, geloescht, gesperrt, hinweise };
}

// Anfragen ohne Auftrag, älter als 3 Jahre (Speicherfrist)
export async function fristAbgelaufen(env, heute = new Date()) {
  if (!(await gibtTabelle(env, "anfragen"))) return [];
  const grenze = new Date(heute); grenze.setUTCFullYear(grenze.getUTCFullYear() - FRIST_JAHRE);
  const g = grenze.toISOString();
  const hatVorgang = await gibtTabelle(env, "vorgaenge");
  const rows = (await env.DB.prepare(`SELECT a.id, a.von_name, a.von_mail, a.betreff, a.eingang, a.angelegt FROM anfragen a
      WHERE COALESCE(NULLIF(a.eingang,''), a.angelegt) < ?
      ${hatVorgang ? "AND NOT EXISTS (SELECT 1 FROM vorgaenge v WHERE v.anfrage_id = a.id AND v.projekt_nr <> '')" : ""}
      ORDER BY a.eingang LIMIT 300`).bind(g).all()).results;
  return rows;
}

export async function datenschutzApi(env, pfad, m, body, url) {
  if (pfad === "/dsgvo/suche" && m === "GET") return dsgvoSuche(env, url.searchParams.get("q"));
  if (pfad === "/dsgvo/auskunft" && m === "GET") {
    const a = await dsgvoAuskunft(env, url.searchParams.get("q"));
    const name = `Auskunft_DSGVO_${a.suche.replace(/[^\w.@-]+/g, "_").slice(0, 40)}_${a.erstellt.slice(0, 10)}.json`;
    return new Response(JSON.stringify(a, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
  }
  if (pfad === "/dsgvo/loeschen" && m === "POST") return dsgvoLoeschen(env, body || {});
  if (pfad === "/dsgvo/fristen" && m === "GET") return { frist_jahre: FRIST_JAHRE, anfragen: await fristAbgelaufen(env) };
  if (pfad === "/dsgvo/protokoll" && m === "GET") {
    const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='dsgvo_protokoll'").first();
    return { protokoll: js(r && r.wert, []).reverse() };
  }
  return null;
}
