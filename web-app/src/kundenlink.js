// =====================================================================
//  Kunden-Link: eine persönliche Seite pro Projekt, ohne Login, nur mit geheimem Schlüssel im Link.
//   /k/<schluessel>  (Seite)   und   /api/kunde/<schluessel>/…  (Daten)
//  - Heizlast-Projekt: Kunde sieht, was noch fehlt, lädt Pläne/Fotos selbst hoch (PDF, JPG, PNG, max. 15 MB je Datei)
//    und kann fehlende Angaben in ein Textfeld schreiben. Danach prüft der Agent sofort neu (planEingegangen),
//    Mo bekommt ein To-do.
//  - Angebot (Vorgang): Kunde sieht das Angebot, lädt das PDF und beauftragt mit einem Klick
//    („Zahlungspflichtig beauftragen“, Name + Häkchen). Das löst dieselbe Zusage aus wie Mos Knopf
//    „Kunde hat zugesagt“ (Projektnummer, To-do, Drive, Heizlast-Projekt).
//  Es wird nie etwas automatisch gemailt. Der Link steht nur in Entwürfen, die Mo selbst freigibt.
// =====================================================================
import { euro, datumDE, summe, posSumme, MARKEN } from "./beleg-pdf.js";
import { laden as vorgangLaden, pdfVon, wunschMerken, wunschOffen, dateiName, angebotFuerKunden, belegEinstellungen } from "./vorgaenge.js";
import { rechtFuerKunden } from "./rechtliches.js";
import { planEingegangen, PHASEN } from "./agent.js";
import { NutzerFehler } from "./fehler.js";

export const KUNDENLINK_SCHEMA = `CREATE TABLE IF NOT EXISTS kunden_links (schluessel TEXT PRIMARY KEY, art TEXT, ziel_id TEXT,
  angelegt TEXT, ablauf TEXT, dateien TEXT DEFAULT '[]', aufrufe INTEGER DEFAULT 0)`;

export const STANDARD_APP_URL = "https://auftragsmanager.eisbach-moritz.workers.dev";
const GUELTIG_TAGE = 90;
// Datenschutz (Speicherbegrenzung): abgelaufene Links nach weiteren 30 Tagen aus der Tabelle löschen.
// Bis dahin zeigt die Seite noch „abgelaufen, bitte melden“. Hochgeladene Dateien gehören zum Projekt und bleiben.
const AUFRAEUMEN_TAGE = 30;
// Impressum je Marke (Pflichtangabe auf jeder Seite, die Kunden sehen)
const IMPRESSUM = { heizlast: "https://www.heizlast-profi.de/index.html#impressum", bim: "https://bimundcad.de/impressum.html" };
const MAX_DATEI = 15 * 1024 * 1024;
const MAX_DATEIEN = 30;
const TYPEN = /^(application\/pdf|image\/(png|jpeg|webp))$/;

const jetzt = () => new Date().toISOString();
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const zeitDE = () => new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });
const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let schemaOk = false;
async function schema(env) {
  if (schemaOk) return;
  await env.DB.prepare(KUNDENLINK_SCHEMA).run();
  schemaOk = true;
}

export async function einstellungen(env) {
  const r = (await env.DB.prepare("SELECT schluessel, wert FROM einstellungen WHERE schluessel IN ('app_url','kundenlink_an','kundenlink_hinweis')").all()).results;
  const e = Object.fromEntries(r.map((x) => [x.schluessel, x.wert]));
  return { app_url: (e.app_url || STANDARD_APP_URL).replace(/\/+$/, ""), aktiv: e.kundenlink_an === "1", hinweis: e.kundenlink_hinweis || "" };
}

// Adresse der App merken, sobald Mo sie benutzt (für Links in Entwürfen, die der Hintergrund-Agent schreibt)
let gemerkt = "";
export async function appUrlMerken(env, origin) {
  if (!origin || origin === gemerkt || !/^https:\/\//.test(origin) || /localhost|127\.0\.0\.1/.test(origin)) return;
  gemerkt = origin;
  await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('app_url', ?)").bind(origin).run().catch(() => {});
}

// Vorhandenen gültigen Link holen oder neuen anlegen. art: "heizlast" | "vorgang"
export async function linkFuer(env, art, zielId) {
  await schema(env);
  const e = await einstellungen(env);
  const heute = jetzt();
  await env.DB.prepare("DELETE FROM kunden_links WHERE ablauf<?").bind(new Date(Date.now() - AUFRAEUMEN_TAGE * 864e5).toISOString()).run();
  let z = await env.DB.prepare("SELECT * FROM kunden_links WHERE art=? AND ziel_id=? AND ablauf>? ORDER BY angelegt DESC LIMIT 1").bind(art, zielId, heute).first();
  if (!z) {
    const b = crypto.getRandomValues(new Uint8Array(18));
    const schluessel = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const ablauf = new Date(Date.now() + GUELTIG_TAGE * 864e5).toISOString();
    await env.DB.prepare("INSERT INTO kunden_links (schluessel, art, ziel_id, angelegt, ablauf) VALUES (?,?,?,?,?)").bind(schluessel, art, zielId, heute, ablauf).run();
    z = { schluessel, ablauf };
  }
  return { url: `${e.app_url}/k/${z.schluessel}`, schluessel: z.schluessel, ablauf: z.ablauf, aktiv: e.aktiv };
}

// Absatz mit Upload-Link vor den Gruß eines Entwurfs setzen (nur, wenn er noch nicht drinsteht)
export function linkEinfuegen(text, absatz) {
  const t = String(text || "");
  if (!t.trim() || t.includes("/k/")) return t;
  const m = t.match(/\n\s*\n(?=(Viele Grüße|Mit freundlichen Grüßen|Freundliche Grüße|Beste Grüße|Herzliche Grüße|Gruß|Grüße)\b)/i);
  if (m) return t.slice(0, m.index) + "\n\n" + absatz + t.slice(m.index);
  return t.replace(/\s*$/, "") + "\n\n" + absatz;
}

export async function uploadAbsatz(env, pid) {
  const l = await linkFuer(env, "heizlast", pid);
  if (!l.aktiv) return "";
  return `Pläne und Fotos können Sie auch direkt über diesen persönlichen Link hochladen, auch vom Handy aus:\n${l.url}`;
}

// Nach der Agent-Prüfung: fehlen Unterlagen, kommt der Upload-Link in den Rückfrage-Entwurf
export async function linkInRueckfrage(env, pid, anfrageId) {
  const p = await env.DB.prepare("SELECT daten FROM heizlast_projekte WHERE id=?").bind(pid).first();
  const ag = js(p && p.daten, {}).agent || {};
  if (!(ag.fehlt || []).length) return false;
  const a = await env.DB.prepare("SELECT entwurf_text, status FROM anfragen WHERE id=?").bind(anfrageId).first();
  if (!a || a.status !== "Entwurf bereit" || !String(a.entwurf_text || "").trim()) return false;
  const absatz = await uploadAbsatz(env, pid);
  if (!absatz) return false;
  const neu = linkEinfuegen(a.entwurf_text, absatz);
  if (neu === a.entwurf_text) return false;
  await env.DB.prepare("UPDATE anfragen SET entwurf_text=? WHERE id=?").bind(neu, anfrageId).run();
  return true;
}

// ---------------------------------------------------------------------
//  Öffentliche Daten-API (ohne Login, nur mit Schlüssel)
// ---------------------------------------------------------------------
async function linkLaden(env, schluessel) {
  await schema(env);
  if (!/^[\w-]{20,40}$/.test(schluessel || "")) throw new NutzerFehler("Link ungültig.", 404);
  const z = await env.DB.prepare("SELECT * FROM kunden_links WHERE schluessel=?").bind(schluessel).first();
  if (!z) throw new NutzerFehler("Link ungültig.", 404);
  if (z.ablauf < jetzt()) throw new NutzerFehler("Dieser Link ist abgelaufen. Bitte melden Sie sich kurz per E-Mail, dann schicke ich einen neuen.", 410);
  return { ...z, dateien: js(z.dateien, []) };
}

async function heizlastFuerLink(env, z) {
  if (z.art === "heizlast") return env.DB.prepare("SELECT id, name, kunde, daten FROM heizlast_projekte WHERE id=?").bind(z.ziel_id).first();
  return env.DB.prepare("SELECT id, name, kunde, daten FROM heizlast_projekte WHERE vorgang_id=? ORDER BY angelegt LIMIT 1").bind(z.ziel_id).first().catch(() => null);
}

async function ansicht(env, z) {
  const aus = { art: z.art, marke: "heizlast" };
  const hp = await heizlastFuerLink(env, z);
  if (z.art === "vorgang") {
    const v = await vorgangLaden(env, z.ziel_id);
    aus.marke = v.marke === "bim" ? "bim" : "heizlast";
    const b = angebotFuerKunden(v.angebot); // nur, was wirklich gesendet wurde, nicht Mos angefangene Änderungen
    aus.angebot = summe(b.positionen) ? {
      nummer: b.nummer || "", datum: b.datum || "", gueltig_bis: b.gueltig_bis || "", betreff: b.betreff || v.titel || "",
      positionen: b.positionen.map((p) => ({ text: p.text, menge: p.menge, einheit: p.einheit, preis: p.preis, summe: posSumme(p) })),
      zusatz: (b.zusatz || []).map((p) => ({ text: p.text, summe: posSumme(p) })),
      summe: summe(b.positionen), gesendet: !!b.gesendet_am, abgelaufen: !!b.gueltig_bis && b.gueltig_bis < heuteISO(),
    } : null;
    aus.kunde = (v.kunde && (v.kunde.name || v.kunde.firma)) || "";
    aus.beauftragt = ["Beauftragt", "Rechnung gestellt", "Bezahlt"].includes(v.status);
    aus.abgelehnt = v.status === "Abgelehnt";
    const w = wunschOffen(v);
    aus.wunsch = w ? { zeit: w.zeit, summe: w.summe, zusatz: w.zusatz.map((p) => p.text) } : null;
    aus.recht = await rechtFuerKunden(env, (await belegEinstellungen(env)).absender, MARKEN[aus.marke].mail);
  }
  if (hp) {
    const ag = js(hp.daten, {}).agent || {};
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM heizlast_dateien WHERE projekt_id=?").bind(hp.id).first()).n;
    aus.upload = { fehlt: ag.fehlt || [], dateien_bisher: n, eigene: z.dateien.length, abgeschlossen: ag.phase === "abgeschlossen",
      phase: PHASEN[ag.phase] || "" };
    if (!aus.kunde) aus.kunde = hp.kunde || "";
  }
  const e = await einstellungen(env);
  aus.hinweis = e.hinweis;
  return aus;
}

// Wann hat der Kunde die Seite geöffnet? Nur die Zeit, keine IP, kein Gerät. Darf die Seite nie aufhalten.
async function geoeffnetMerken(env, schluessel) {
  const merken = () => env.DB.prepare("UPDATE kunden_links SET aufrufe=aufrufe+1, geoeffnet=? WHERE schluessel=?").bind(jetzt(), schluessel).run();
  try { await merken(); } catch (e) { // Spalte fehlt noch (Datenbank von vor dieser Fassung)
    await env.DB.prepare("ALTER TABLE kunden_links ADD COLUMN geoeffnet TEXT DEFAULT ''").run().catch(() => {});
    await merken().catch(() => {});
  }
}
// Zuletzt geöffnet je Projekt: { vorgang_id: zeit }
export async function linkOeffnungen(env, ids) {
  await schema(env);
  const aus = {};
  for (let i = 0; i < ids.length; i += 80) {
    const t = ids.slice(i, i + 80);
    for (const z of (await env.DB.prepare(`SELECT ziel_id, MAX(geoeffnet) AS zeit FROM kunden_links WHERE art='vorgang' AND ziel_id IN (${t.map(() => "?").join(",")}) GROUP BY ziel_id`).bind(...t).all()).results) if (z.zeit) aus[z.ziel_id] = z.zeit;
  }
  return aus;
}

// intern = Mo ist in der App angemeldet und schaut selbst nach: zählt nicht als Kunde
export async function kundenApi(env, pfad, m, body, intern = false) {
  const r = pfad.match(/^\/kunde\/([\w-]+)(?:\/(.*))?$/);
  if (!r) return null;
  const z = await linkLaden(env, r[1]);
  const rest = r[2] || "";

  if (!rest && m === "GET") {
    if (!intern) await geoeffnetMerken(env, z.schluessel);
    return ansicht(env, z);
  }
  if (rest === "angebot.pdf" && m === "GET" && z.art === "vorgang") {
    const v = await vorgangLaden(env, z.ziel_id);
    const pdf = await pdfVon(env, v, "angebot", "", { gesendet: true });
    return new Response(pdf, { headers: { "content-type": "application/pdf", "cache-control": "no-store",
      "content-disposition": `inline; filename="${encodeURIComponent(dateiName(v, "angebot", angebotFuerKunden(v.angebot)))}"` } });
  }
  // Seite von früher noch offen („Zahlungspflichtig beauftragen“): gilt nicht mehr
  if (rest === "beauftragen" && m === "POST") throw new NutzerFehler("Bitte laden Sie die Seite neu. Es wurde nichts beauftragt.", 409);
  if (rest === "wunsch" && m === "POST" && z.art === "vorgang") {
    const name = String((body && body.name) || "").trim().slice(0, 120);
    if (name.length < 3) throw new NutzerFehler("Bitte Ihren Namen eintragen.");
    const a = angebotFuerKunden((await vorgangLaden(env, z.ziel_id)).angebot);
    if (!summe(a.positionen)) throw new NutzerFehler("Zu diesem Link gibt es noch kein Angebot.");
    if (a.gueltig_bis && a.gueltig_bis < heuteISO())
      throw new NutzerFehler("Das Angebot ist nicht mehr gültig. Bitte melden Sie sich kurz per E-Mail.");
    const r = await wunschMerken(env, z.ziel_id, { name, nummer: String(body.nummer || ""), zusatz: (Array.isArray(body.zusatz) ? body.zusatz : []).map(Number),
      nachricht: String(body.nachricht || "").trim().slice(0, 2000), sofort: !!body.sofort });
    if (r.schon) return { ok: true, schon: true };
    const w = r.vorgang.angebot.wunsch;
    await todo(env, `Kunde möchte beauftragen: ${r.vorgang.titel || "Projekt"} (${name})`,
      `Angebot ${w.nummer} über ${euro(w.summe)}${w.zusatz.length ? " mit " + w.zusatz.map((p) => p.text).join(", ") : ""}. Bitte prüfen und bestätigen, vorher gilt nichts.${w.nachricht ? "\n\nNachricht: " + w.nachricht : ""}`, "v:" + r.vorgang.id, 1);
    return { ok: true };
  }

  // Upload (nur mit verknüpftem Heizlast-Projekt)
  const hp = await heizlastFuerLink(env, z);
  if (rest === "datei" && m === "POST") {
    if (!hp) throw new NutzerFehler("Hochladen ist erst möglich, wenn der Auftrag bestätigt ist.");
    if (z.dateien.length >= MAX_DATEIEN) throw new NutzerFehler("Es sind schon sehr viele Dateien da. Bitte schicken Sie weitere per E-Mail.");
    const groesse = Number(body.groesse) || 0;
    if (groesse > MAX_DATEI) throw new NutzerFehler("Datei zu groß (max. 15 MB). Bitte als PDF speichern oder das Foto verkleinern.");
    if (!TYPEN.test(body.typ || "")) throw new NutzerFehler("Bitte PDF, JPG oder PNG hochladen.");
    const teile = Math.max(1, Math.min(20, Number(body.teile) || 1));
    const did = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    const name = "Kunde – " + String(body.name || "Datei").replace(/[^\w äöüÄÖÜß().,-]/g, "_").slice(0, 150);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO heizlast_dateien VALUES (?,?,?,?,?,?,?)").bind(did, hp.id, name, body.typ, groesse, teile, jetzt()),
      env.DB.prepare("UPDATE kunden_links SET dateien=? WHERE schluessel=?").bind(JSON.stringify([...z.dateien, { id: did, teile, fertig: false }]), z.schluessel),
    ]);
    return { id: did };
  }
  let d;
  if ((d = rest.match(/^datei\/(\w+)\/(\d+)$/)) && m === "PUT") {
    const eintrag = z.dateien.find((x) => x.id === d[1]);
    if (!eintrag || Number(d[2]) >= eintrag.teile) throw new NutzerFehler("Dateistück gehört nicht zu diesem Link.", 403);
    if (typeof body.daten !== "string" || body.daten.length > 1_500_000 || !/^[A-Za-z0-9+/=]*$/.test(body.daten.slice(0, 200))) throw new NutzerFehler("Dateistück ungültig.");
    await env.DB.prepare("INSERT OR REPLACE INTO heizlast_teile VALUES (?,?,?)").bind(d[1], Number(d[2]), body.daten).run();
    return { ok: true };
  }
  if (rest === "fertig" && m === "POST") {
    if (!hp) throw new NutzerFehler("Kein Projekt verknüpft.");
    const notiz = String((body && body.notiz) || "").trim().slice(0, 3000);
    const neu = z.dateien.filter((x) => !x.fertig);
    if (!neu.length && !notiz) throw new NutzerFehler("Bitte eine Datei auswählen oder etwas ins Textfeld schreiben.");
    const p = await env.DB.prepare("SELECT daten FROM heizlast_projekte WHERE id=?").bind(hp.id).first();
    const daten = js(p.daten, {});
    daten.agent = daten.agent || {};
    const was = [neu.length ? `${neu.length} Datei${neu.length > 1 ? "en" : ""}` : "", notiz ? "eine Nachricht" : ""].filter(Boolean).join(" und ");
    daten.agent.log = [...(daten.agent.log || []), [zeitDE(), `Kunde hat über den Kunden-Link ${was} geschickt${notiz ? ": „" + notiz.slice(0, 300) + (notiz.length > 300 ? " …" : "") + "“" : ""}`]].slice(-80);
    if (notiz) daten.agent.kunden_nachrichten = [...(daten.agent.kunden_nachrichten || []), { zeit: jetzt(), text: notiz }].slice(-20);
    await env.DB.batch([
      env.DB.prepare("UPDATE heizlast_projekte SET daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(daten), jetzt(), hp.id),
      env.DB.prepare("UPDATE kunden_links SET dateien=? WHERE schluessel=?").bind(JSON.stringify(z.dateien.map((x) => ({ ...x, fertig: true }))), z.schluessel),
    ]);
    // Dateien und Text zählen beide: Was fehlt noch, und ist das Projekt jetzt bereit?
    await planEingegangen(env, hp.id, { vomKunden: true }).catch((e) => console.log("Kunden-Link:", e.message));
    await todo(env, `Kunde hat Unterlagen geschickt: ${hp.name || hp.kunde || "Heizlast-Projekt"}`,
      `${was} über den Kunden-Link.${notiz ? "\n\nNachricht: " + notiz : ""}`, "h:" + hp.id, 2);
    return { ok: true };
  }
  return null;
}

async function todo(env, titel, notiz, bezug, prio) {
  const t = jetzt();
  const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  await env.DB.prepare(`INSERT INTO aufgaben (id, titel, notiz, projekt, faellig, prioritaet, bezug, reihenfolge, angelegt, geaendert)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind("a|" + crypto.randomUUID().slice(0, 13), titel.slice(0, 200), notiz.slice(0, 2000), "Kunden-Link", heute, prio, bezug, Date.now(), t, t).run().catch(() => {});
}

// ---------------------------------------------------------------------
//  Seite /k/<schluessel>: kleine eigenständige HTML-Seite im Stil der jeweiligen Marke
// ---------------------------------------------------------------------
export async function kundenSeite(env, schluessel) {
  let marke = "heizlast", fehler = "";
  try {
    const z = await linkLaden(env, schluessel);
    if (z.art === "vorgang") { const v = await vorgangLaden(env, z.ziel_id); if (v.marke === "bim") marke = "bim"; }
  } catch (e) { fehler = e.message || "Link ungültig."; }
  const M = MARKEN[marke];
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(M.name)} – Ihr Projekt</title>
<style>
:root{--d:${M.dunkel};--a:${M.akzent}}*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a;background:#f4f5f7}
header{background:var(--d);color:#fff;padding:18px 20px;border-bottom:4px solid var(--a)}header b{font-size:20px}header div{opacity:.75;font-size:13px}
main{max-width:680px;margin:0 auto;padding:16px}.karte{background:#fff;border-radius:10px;padding:18px;margin:14px 0;box-shadow:0 1px 3px #0001}
h2{font-size:18px;margin:0 0 10px}table{width:100%;border-collapse:collapse;font-size:14px}td{padding:6px 4px;border-bottom:1px solid #eee;vertical-align:top}
td.r{text-align:right;white-space:nowrap}tr.s td{font-weight:700;border-bottom:0}.meta{color:#5b6372;font-size:14px}
.btn{display:inline-block;background:var(--d);color:#fff;border:0;border-radius:8px;padding:12px 18px;font-size:16px;cursor:pointer;text-decoration:none}
.btn.a{background:var(--a);color:#111;font-weight:700}.btn:disabled{opacity:.5}.hell{background:#e8eaee;color:#1a1a1a}
input[type=text],textarea{width:100%;padding:10px;border:1px solid #c9c9c9;border-radius:8px;font:inherit}label{display:block;margin:8px 0}
.wahl{display:flex;gap:8px;align-items:flex-start}.wahl span{flex:1}.wahl b{white-space:nowrap}summary{cursor:pointer;padding:6px 0}.recht{white-space:pre-line;font-size:14px}ul{padding-left:20px}.ok{color:#1d7a3a;font-weight:600}.fehler{color:#b3261e;font-weight:600}.zone{border:2px dashed #c9c9c9;border-radius:10px;padding:18px;text-align:center}
.datei{display:flex;justify-content:space-between;font-size:14px;padding:4px 0;border-bottom:1px solid #f0f0f0}footer{text-align:center;font-size:12px;color:#5b6372;padding:20px}
</style></head><body><header><b>${esc(M.name)}</b><div>${esc(M.zusatz)}</div></header><main id="m">
${fehler ? `<div class="karte"><p class="fehler">${esc(fehler)}</p><p class="meta">Kontakt: ${esc(M.mail)}</p></div>` : `<div class="karte"><p class="meta">Wird geladen …</p></div>`}
</main><footer>${esc(M.name)} · <a href="${IMPRESSUM[marke]}">Impressum</a> · <a href="https://${esc(M.web)}/datenschutz.html">Datenschutz</a> · ${esc(M.mail)}<br>Ihre Dateien werden nur für die Bearbeitung Ihres Auftrags verwendet.</footer>
${fehler ? "" : `<script>${SEITEN_SKRIPT.replace("__S__", schluessel)}</script>`}</body></html>`;
  return new Response(html, { status: fehler ? 404 : 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
    "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
}

const SEITEN_SKRIPT = String.raw`
const S="__S__", A="/api/kunde/"+S, m=document.getElementById("m");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const euro=n=>(Math.round((+n||0)*100)/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
const dat=i=>{const x=String(i||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return x?x[3]+"."+x[2]+"."+x[1]:""};
async function rufe(p,o){const r=await fetch(A+p,o);const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.fehler||"Fehler "+r.status);return j}
const post=(p,b,meth="POST")=>rufe(p,{method:meth,headers:{"content-type":"application/json"},body:JSON.stringify(b)});
let D, gewaehlt=[];
async function start(){try{D=await rufe("");zeigen()}catch(e){m.innerHTML='<div class="karte"><p class="fehler">'+esc(e.message)+'</p></div>'}}
function zeigen(){let h="";
 if(D.kunde)h+='<p>Guten Tag '+esc(D.kunde)+',</p>';
 if(D.art==="vorgang"){const a=D.angebot;
  if(!a)h+='<div class="karte"><p>Das Angebot wird gerade vorbereitet.</p></div>';
  else{h+='<div class="karte"><h2>Angebot '+esc(a.nummer)+'</h2><p class="meta">'+esc(a.betreff)+(a.datum?' · vom '+dat(a.datum):'')+(a.gueltig_bis?' · gültig bis '+dat(a.gueltig_bis):'')+'</p><table>'+
   a.positionen.map(p=>'<tr><td>'+esc(p.text)+'</td><td class="r">'+(p.menge!=1?String(p.menge).replace(".",",")+" "+esc(p.einheit)+" · ":"")+euro(p.summe)+'</td></tr>').join("")+
   '<tr class="s"><td>Gesamt</td><td class="r">'+euro(a.summe)+'</td></tr></table><p class="meta">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>'+
   '<p><a class="btn hell" href="'+A+'/angebot.pdf" target="_blank" rel="noopener">Angebot als PDF</a></p></div>';
   if(D.beauftragt)h+='<div class="karte"><p class="ok">✓ Ihr Auftrag ist angenommen. Vielen Dank!</p>'+(D.upload?'<p>Bitte laden Sie unten Ihre Unterlagen hoch.</p>':'<p>Ich melde mich mit den nächsten Schritten.</p>')+'</div>';
   else if(D.wunsch)h+='<div class="karte"><p class="ok">✓ Ihr Wunsch ist angekommen ('+new Date(D.wunsch.zeit).toLocaleString("de-DE",{timeZone:"Europe/Berlin",dateStyle:"medium",timeStyle:"short"})+').</p>'+(D.wunsch.zusatz.length?'<p>Zusätzlich gewünscht:</p><ul>'+D.wunsch.zusatz.map(t=>'<li>'+esc(t)+'</li>').join("")+'</ul>':'')+'<p>Ich prüfe alles und melde mich per E-Mail. Der Auftrag gilt erst, wenn ich ihn bestätige.</p></div>';
   else if(D.abgelehnt)h+='<div class="karte"><p>Dieses Angebot ist nicht mehr aktiv. Bei Fragen melden Sie sich gern per E-Mail.</p></div>';
   else if(a.abgelaufen)h+='<div class="karte"><p>Dieses Angebot war bis '+dat(a.gueltig_bis)+' gültig. Schreiben Sie mir kurz eine E-Mail, dann bekommen Sie ein aktuelles.</p></div>';
   else h+='<div class="karte"><h2>Möchten Sie beauftragen?</h2><p>Schicken Sie mir Ihren Wunsch. Ich prüfe alles und bestätige Ihnen den Auftrag per E-Mail. Erst dann ist er verbindlich.</p>'+
    (a.zusatz.length?'<p><b>Gern auch dazu:</b></p>'+a.zusatz.map((p,i)=>'<label class="wahl"><input type="checkbox" class="bz" value="'+i+'"> <span>'+esc(p.text)+'</span> <b>+ '+euro(p.summe)+'</b></label>').join("")+'<p>Gesamt mit Ihrer Auswahl: <b id="bg">'+euro(a.summe)+'</b></p>':'')+
    '<label>Ihr Name<input type="text" id="bn" autocomplete="name" value="'+esc(D.kunde)+'"></label><label>Nachricht (freiwillig)<textarea id="bt" rows="2"></textarea></label>'+
    (D.recht?'<label class="wahl"><input type="checkbox" id="bso"> <span>Freiwillig, nur für Verbraucher: Bitte beginnen Sie schon vor Ablauf der Widerrufsfrist. Mir ist bekannt, dass mein Widerrufsrecht erlischt, wenn die Leistung vollständig erbracht ist.</span></label>':'')+
    (D.hinweis?'<p class="meta">'+esc(D.hinweis).replace(/\n/g,"<br>")+'</p>':'')+
    '<button class="btn a" id="bb">Wunsch unverbindlich senden</button> <span id="bm" class="meta"></span></div>';
   if(D.recht)h+='<div class="karte"><details><summary>Widerrufsbelehrung</summary><p class="recht">'+esc(D.recht.widerruf)+'</p></details><details><summary>Allgemeine Geschäftsbedingungen</summary><p class="recht">'+esc(D.recht.agb)+'</p></details></div>';
  }
 }
 if(D.upload){const u=D.upload;
  h+='<div class="karte"><h2>Unterlagen hochladen</h2>';
  if(u.abgeschlossen)h+='<p class="ok">✓ Die Berechnung ist bereits fertig.</p><p class="meta">Nachträge können Sie trotzdem hier hochladen.</p>';
  else if(u.fehlt.length)h+='<p>Für die Berechnung fehlt noch:</p><ul>'+u.fehlt.map(f=>'<li>'+esc(f)+'</li>').join("")+'</ul>';
  else if(u.dateien_bisher)h+='<p class="ok">✓ Ihre Unterlagen sind vollständig da. Vielen Dank!</p><p class="meta">Nachträge können Sie hier hochladen.</p>';
  else h+='<p>Bitte laden Sie Grundrisse (am besten bemaßt, alle Geschosse) und gern Fotos hoch.</p>';
  h+='<div class="zone"><input type="file" id="f" multiple accept="application/pdf,image/jpeg,image/png,image/webp" style="display:none"><button class="btn hell" id="fw">📎 Dateien auswählen</button><p class="meta">PDF, JPG oder PNG · bis 15 MB je Datei · Handyfotos gehen auch</p><div id="fl"></div></div>'+
   '<label>Nachricht oder fehlende Angaben (z. B. Baujahr, Sanierungen, Keller beheizt?)<textarea id="fn" rows="3"></textarea></label>'+
   '<button class="btn a" id="fs">Absenden</button> <span id="fm" class="meta"></span>';
  if(u.eigene)h+='<p class="meta">Über diesen Link bisher hochgeladen: '+u.eigene+' Datei(en).</p>';
  h+='</div>';
 }
 m.innerHTML=h;
 const bb=document.getElementById("bb");if(bb)bb.onclick=wunsch;
 document.querySelectorAll(".bz").forEach(x=>x.onchange=()=>{document.getElementById("bg").textContent=euro(wahl().reduce((s,i)=>s+D.angebot.zusatz[i].summe,D.angebot.summe))});
 const fw=document.getElementById("fw");if(fw){const f=document.getElementById("f");fw.onclick=()=>f.click();f.onchange=()=>{gewaehlt=[...gewaehlt,...f.files];liste()};document.getElementById("fs").onclick=senden}
}
function liste(){document.getElementById("fl").innerHTML=gewaehlt.map((f,i)=>'<div class="datei"><span>'+esc(f.name)+'</span><span id="fz'+i+'">'+(f.size/1048576).toFixed(1)+' MB</span></div>').join("")}
const wahl=()=>[...document.querySelectorAll(".bz:checked")].map(x=>+x.value);
async function wunsch(){const b=document.getElementById("bb"),mm=document.getElementById("bm"),so=document.getElementById("bso");
 b.disabled=true;mm.textContent="Wird gesendet …";
 try{await post("/wunsch",{name:document.getElementById("bn").value,nachricht:document.getElementById("bt").value,zusatz:wahl(),sofort:!!(so&&so.checked),nummer:D.angebot.nummer});await start()}catch(e){b.disabled=false;mm.textContent=e.message}}
function b64(f){return new Promise((ok,nein)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(",")[1]||"");r.onerror=nein;r.readAsDataURL(f)})}
async function verkleinern(f){if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size<4e6)return f;
 try{const bm=await createImageBitmap(f),s=Math.min(1,3000/Math.max(bm.width,bm.height)),c=document.createElement("canvas");c.width=bm.width*s;c.height=bm.height*s;c.getContext("2d").drawImage(bm,0,0,c.width,c.height);
 const bl=await new Promise(ok=>c.toBlob(ok,"image/jpeg",.85));return new File([bl],f.name.replace(/\.\w+$/,"")+".jpg",{type:"image/jpeg"})}catch(e){return f}}
async function senden(){const b=document.getElementById("fs"),mm=document.getElementById("fm"),notiz=document.getElementById("fn").value;
 if(!gewaehlt.length&&!notiz.trim()){mm.textContent="Bitte eine Datei auswählen oder etwas schreiben.";return}
 b.disabled=true;
 try{for(let i=0;i<gewaehlt.length;i++){const z=document.getElementById("fz"+i);z.textContent="lädt …";
   const f=await verkleinern(gewaehlt[i]);if(f.size>15*1048576)throw new Error(f.name+": zu groß (max. 15 MB)");
   const d=await b64(f),N=1400000,t=Math.max(1,Math.ceil(d.length/N));
   const r=await post("/datei",{name:f.name,typ:f.type||"application/pdf",groesse:f.size,teile:t});
   for(let k=0;k<t;k++){await post("/datei/"+r.id+"/"+k,{daten:d.slice(k*N,(k+1)*N)},"PUT");z.textContent=Math.round((k+1)/t*100)+" %"}
   z.textContent="✓"}
  await post("/fertig",{notiz});gewaehlt=[];mm.innerHTML='';await start();
  m.insertAdjacentHTML("afterbegin",'<div class="karte"><p class="ok">✓ Vielen Dank, Ihre Unterlagen sind angekommen. Ich melde mich, sobald die Berechnung fertig ist oder falls noch etwas fehlt.</p></div>')}
 catch(e){b.disabled=false;mm.textContent=e.message}}
start();`;
