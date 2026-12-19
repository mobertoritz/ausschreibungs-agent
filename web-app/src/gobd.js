// =====================================================================
//  GoBD-Verfahrensdokumentation: Vorlage aus den Daten der App (druckbare HTML-Seite).
//  Aufbau nach dem Muster der AWV (Allgemeine Beschreibung, Anwender-, technische System- und
//  Betriebsdokumentation). Was die App nicht wissen kann, ist als [bitte ergänzen] markiert.
//  Einmal erstellen, ausdrucken oder als PDF speichern, jährlich prüfen. Keine Steuerberatung.
// =====================================================================
import { firmaLaden } from "./firma.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ergaenzen = `<span class="luecke">[bitte ergänzen]</span>`;
const wert = (v) => (v ? esc(v) : ergaenzen);

async function zahl(env, sql, ...a) {
  try { const r = await env.DB.prepare(sql).bind(...a).first(); return r ? Object.values(r)[0] || 0 : 0; } catch (e) { return 0; }
}

// Kennzahlen aus der Datenbank (nur Zählungen, keine Inhalte)
export async function gobdDaten(env) {
  const firma = await firmaLaden(env);
  const jahre = (await env.DB.prepare("SELECT substr(datum,1,4) AS jahr, art, COUNT(*) AS n FROM buchungen WHERE datum<>'' GROUP BY jahr, art ORDER BY jahr").all()).results;
  const nummern = (await env.DB.prepare("SELECT schluessel, wert FROM einstellungen WHERE schluessel LIKE 'nr_rechnung_%' ORDER BY schluessel").all()).results
    .map((r) => ({ jahr: r.schluessel.slice(-4), letzte: Number(r.wert) || 0 }));
  return {
    firma, jahre, nummern,
    erechnungen: await zahl(env, "SELECT COUNT(*) FROM e_rechnungen"),
    belege: await zahl(env, "SELECT COUNT(*) FROM belege"),
    storniert: await zahl(env, "SELECT COUNT(*) FROM buchungen WHERE status='storniert'"),
    projekte: await zahl(env, "SELECT COUNT(*) FROM vorgaenge WHERE json_extract(rechnung,'$.festgeschrieben') IS NOT NULL"),
    drive: !!(await zahl(env, "SELECT COUNT(*) FROM einstellungen WHERE schluessel='google_hook_url' AND wert<>''")),
  };
}

export function gobdHtml(d, heute = new Date()) {
  const f = d.firma;
  const datum = heute.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
  const jahre = [...new Set(d.jahre.map((j) => j.jahr))];
  const tabJahre = jahre.length ? `<table><tr><th>Jahr</th><th>Einnahmen</th><th>Ausgaben</th></tr>${jahre.map((j) => `<tr><td>${esc(j)}</td>
    <td>${(d.jahre.find((x) => x.jahr === j && x.art === "einnahme") || {}).n || 0}</td><td>${(d.jahre.find((x) => x.jahr === j && x.art === "ausgabe") || {}).n || 0}</td></tr>`).join("")}</table>`
    : `<p>Noch keine Buchungen in der App.</p>`;
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Verfahrensdokumentation ${esc(f.firma || f.name || "")}</title>
<style>
body{font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:820px;margin:0 auto;padding:24px;color:#1d2530}
h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 6px;border-bottom:1px solid #d5dbe3;padding-bottom:4px}h3{font-size:15px;margin:16px 0 4px}
table{border-collapse:collapse;margin:6px 0}td,th{border:1px solid #d5dbe3;padding:4px 10px;text-align:left}
.luecke{background:#fff3c4;padding:0 4px;border-radius:3px}.meta{color:#5b6573;font-size:13px}.druck{margin:12px 0}
@media print{.druck{display:none}body{padding:0}}
</style></head><body>
<div class="druck"><button onclick="print()">Drucken / als PDF speichern</button> <span class="meta">Gelb markierte Stellen bitte ergänzen (vor dem Drucken hier anklicken und tippen).</span></div>
<div contenteditable="true">
<h1>Verfahrensdokumentation nach GoBD</h1>
<p class="meta">Stand: ${esc(datum)} · erstellt aus dem Auftragsmanager · jährlich und bei Änderungen am Ablauf prüfen</p>

<h2>1. Allgemeine Beschreibung</h2>
<table>
<tr><td>Unternehmen</td><td>${wert(f.firma || f.name)}</td></tr>
<tr><td>Inhaber</td><td>${wert(f.name)}</td></tr>
<tr><td>Anschrift</td><td>${wert([f.strasse, f.ort].filter(Boolean).join(", "))}</td></tr>
<tr><td>Steuernummer</td><td>${wert(f.steuernummer)}</td></tr>
<tr><td>Gewinnermittlung</td><td>Einnahmen-Überschuss-Rechnung (§ 4 Abs. 3 EStG)</td></tr>
<tr><td>Umsatzsteuer</td><td>Kleinunternehmer nach § 19 UStG (Hinweis auf jeder Rechnung) ${ergaenzen}</td></tr>
<tr><td>Tätigkeiten</td><td>Planungsleistungen (Heizlast, TGA-Planung, BIM, Entwässerung) ${ergaenzen}</td></tr>
<tr><td>Steuerberatung</td><td>${ergaenzen}</td></tr>
<tr><td>Verantwortlich für die Buchführung</td><td>${wert(f.name)}</td></tr>
</table>

<h2>2. Anwenderdokumentation</h2>
<h3>2.1 Ausgangsrechnungen</h3>
<p>Angebote und Rechnungen entstehen im Auftragsmanager (Reiter Projekte). Eine Rechnung wird erst beim <b>Festschreiben</b> gültig:
sie erhält die nächste fortlaufende Nummer im Format RE-JJJJ-NNN, wird als offene Einnahme gebucht und danach gegen Änderungen gesperrt.
Eine Nummer wird nie doppelt vergeben (Prüfung gegen alle Buchungen und Projekte). Das PDF wird bei jedem Abruf aus den festgeschriebenen Daten erzeugt.</p>
<p>Korrekturen erfolgen ausschließlich über eine <b>Stornorechnung</b> mit eigener Nummer und negativem Betrag. Die ursprüngliche Rechnung bleibt unverändert erhalten
und wird als „storniert“ gekennzeichnet. Abschlagsrechnungen erhalten ebenfalls eine eigene Nummer und werden in der Schlussrechnung abgezogen.</p>
${d.nummern.length ? `<p>Vergebene Rechnungsnummern: ${d.nummern.map((n) => `${esc(n.jahr)}: bis RE-${esc(n.jahr)}-${String(n.letzte).padStart(3, "0")}`).join(" · ")}. Projekte mit festgeschriebener Rechnung: ${d.projekte}. Stornierte Buchungen: ${d.storniert}.</p>` : ""}
<p>Auf Wunsch wird zu einer Rechnung eine E-Rechnung im Format XRechnung 3.0 (CII) erzeugt.</p>

<h3>2.2 Eingangsrechnungen und Belege</h3>
<p>E-Rechnungen (XRechnung, ZUGFeRD) werden im Reiter Geld eingelesen. Die <b>Originaldatei</b> wird unverändert gespeichert und mit der Ausgabe verknüpft
(bisher ${d.erechnungen} E-Rechnungen). Papierbelege werden mit dem Handy fotografiert und an die Buchung gehängt (bisher ${d.belege} Belege).
Ein angehängter Beleg wird nicht überschrieben, weitere Belege kommen dazu.</p>
<p>Papierbelege nach dem Fotografieren: ${ergaenzen} (aufbewahren oder vernichten; bei Vernichtung muss das Foto vollständig und lesbar sein, ersetzendes Scannen).</p>
<p>E-Mails mit Rechnungen: ${ergaenzen} (z. B. Ablage im Postfach, Ordner „Belege“).</p>

<h3>2.3 Buchungen</h3>
<p>Einnahmen und Ausgaben werden im Reiter Geld erfasst (Datum, Partner, Betrag, Umsatzsteuer, Kategorie, Beleg). Einnahmen aus festgeschriebenen Rechnungen
entstehen automatisch. Zahlungseingänge werden mit Datum als „bezahlt“ markiert. Die EÜR wird aus diesen Buchungen erstellt.</p>
${tabJahre}
<p>Kasse / Barzahlungen: ${ergaenzen}</p>

<h2>3. Technische Systemdokumentation</h2>
<table>
<tr><td>Programm</td><td>Auftragsmanager (eigene Web-App), Quelltext versioniert auf GitHub, Änderungen nur über geprüfte Pull Requests</td></tr>
<tr><td>Betrieb</td><td>Cloudflare Workers, Datenbank Cloudflare D1 (Anbieter Cloudflare Inc., Standort laut Cloudflare-Konto ${ergaenzen})</td></tr>
<tr><td>Zugriff</td><td>Nur der Inhaber, Anmeldung mit Passwort, Sperre nach mehreren Fehlversuchen</td></tr>
<tr><td>Ablage</td><td>${d.drive ? "Rechnungen zusätzlich als PDF im Google-Drive-Projektordner" : `Google Drive ist nicht verbunden ${ergaenzen}`}</td></tr>
<tr><td>Weitere Programme</td><td>${ergaenzen} (z. B. Banking, ELSTER, Steuerprogramm)</td></tr>
</table>

<h2>4. Betriebsdokumentation</h2>
<h3>4.1 Datensicherung</h3>
<p>Über „Datensicherung herunterladen“ entsteht eine vollständige Sicherung aller Daten (inklusive Belegfotos und E-Rechnungen) als Datei.
Rhythmus und Ablageort: ${ergaenzen} (Empfehlung: monatlich, auf einem zweiten Speicher).</p>
<h3>4.2 Aufbewahrung</h3>
<p>Rechnungen, Buchungen und Belege werden 10 Jahre aufbewahrt (§ 147 AO, § 14b UStG), Geschäftsbriefe 6 Jahre. Rechnungen und Buchungen lassen sich in der App
nicht löschen, auch bei einer Löschanfrage nach DSGVO werden sie nur gesperrt.</p>
<h3>4.3 Internes Kontrollsystem</h3>
<p>Rechnungen gehen erst nach Freigabe durch den Inhaber hinaus. Festgeschriebene Rechnungen sind gesperrt. Offene Rechnungen werden über Mahnstufen überwacht.
Automatische Tests prüfen jede Programmänderung vor dem Einsatz.</p>
<h3>4.4 Änderungen dieser Dokumentation</h3>
<table><tr><th>Datum</th><th>Änderung</th></tr><tr><td>${esc(datum)}</td><td>Erstellt</td></tr><tr><td>${ergaenzen}</td><td></td></tr></table>
<p class="meta">Vorlage ohne Gewähr, keine Steuerberatung. Bitte mit der Steuerberatung abstimmen.</p>
</div></body></html>`;
}

export async function gobdApi(env, pfad, m, url) {
  if (pfad === "/gobd/verfahrensdoku" && m === "GET") {
    return new Response(gobdHtml(await gobdDaten(env)), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" } });
  }
  return null;
}
