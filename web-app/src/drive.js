// =====================================================================
//  Google-Drive-Ablage für Heizlast-Projekte (beide Richtungen)
//
//  Die ganze Arbeit mit Google macht das Apps Script in Mos Google-Konto
//  (google/projektablage.gs, Zeitauslöser alle 10 Minuten). Es fragt hier nach,
//  was zu tun ist, und holt bzw. bringt Dateien in kleinen Stücken:
//   1. Projekt ohne Ordner  → Script legt „BIM und CAD/01 Planung und Zeichnen/Projekte/…“ an
//   2. Datei in der App (Mail-Anhang, Upload) ohne Drive-Kopie → Script lädt sie Stück für Stück und legt sie ab
//   3. Neue Datei im Drive-Ordner → Script meldet sie; PDFs und Bilder bringt es in Stücken in die App
//      (andere Dateien erscheinen als Link). Zu PDFs schickt es ein Seitenbild (Drive-Vorschau) mit,
//      damit die kostenlose Bilderkennung auch CAD-PDFs ohne Browser lesen kann.
//  Gelöscht wird nie etwas automatisch, in keiner Richtung.
//  Anmeldung des Scripts: Kopfzeile X-Ablage-Token = Schlüssel aus Projekte → Einstellungen → Google.
// =====================================================================

export const DRIVE_SCHEMA = [
  // Ordner je Heizlast-Projekt. ordner_id leer = Ordner soll angelegt werden.
  `CREATE TABLE IF NOT EXISTS drive_ordner (projekt_id TEXT PRIMARY KEY, ordner_id TEXT DEFAULT '', url TEXT DEFAULT '',
     name TEXT DEFAULT '', angelegt TEXT, geprueft TEXT DEFAULT '')`,
  // Jede Datei, die im Drive liegt (von der App abgelegt oder von Mo hineingelegt)
  `CREATE TABLE IF NOT EXISTS drive_dateien (drive_id TEXT PRIMARY KEY, projekt_id TEXT, datei_id TEXT DEFAULT '',
     name TEXT DEFAULT '', typ TEXT DEFAULT '', groesse INTEGER DEFAULT 0, url TEXT DEFAULT '', herkunft TEXT DEFAULT 'app',
     vorschau_von TEXT DEFAULT '', status TEXT DEFAULT 'fertig', zeit TEXT)`,
  // Anhänge, die keine Pläne sind (Word, Excel, HEIC-Fotos …): nur für die Ablage im Drive
  `CREATE TABLE IF NOT EXISTS ablage_dateien (id TEXT PRIMARY KEY, projekt_id TEXT, name TEXT, typ TEXT,
     groesse INTEGER DEFAULT 0, teile INTEGER DEFAULT 0, angelegt TEXT)`,
];

export const PLAN_TYP = /^(application\/pdf|image\/(png|jpeg|webp|gif))$/;
const MAX_DATEI = 15 * 1024 * 1024;
const MAX_STUECK = 1_500_000;
const jetzt = () => new Date().toISOString();
const neueId = () => "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const json = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } };

async function einst(env, k) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(k).first();
  return r ? String(r.wert || "") : "";
}
async function setzeEinst(env, k, w) {
  await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(w)).run();
}

// Gleich lang und gleich schnell vergleichen, damit der Schlüssel nicht erraten werden kann
function gleich(a, b) {
  a = String(a || ""); b = String(b || "");
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
export async function scriptAngemeldet(request, env) {
  const soll = await einst(env, "google_hook_token");
  const ist = request.headers.get("x-ablage-token") || "";
  return soll.length >= 16 && gleich(ist, soll);
}

// Ordnername: „2026-12-11 Heizlast Max Muster – 42929 Wermelskirchen“
export function ordnerName(p, vorgangNr = "") {
  const roh = vorgangNr ? `${vorgangNr} Heizlast ${p.name || p.kunde || ""}` : `${String(p.angelegt || jetzt()).slice(0, 10)} Heizlast ${p.name || p.kunde || "Projekt"}`;
  return roh.replace(/[\\/:*?"<>|\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

// Welche Projekte bekommen einen Ordner? Alle ab dem ersten Kontakt mit dem Script (14 Tage zurück),
// ältere nur auf Knopfdruck in der App.
async function startZeit(env) {
  let s = await einst(env, "drive_start");
  if (!s) { s = new Date(Date.now() - 14 * 864e5).toISOString(); await setzeEinst(env, "drive_start", s); }
  return s;
}

// Für neue Projekte (Agent oder App) einen leeren Ordner-Wunsch eintragen
export async function ordnerVormerken(env, pid) {
  await env.DB.prepare("INSERT OR IGNORE INTO drive_ordner (projekt_id, angelegt) VALUES (?,?)").bind(pid, jetzt()).run();
}

// ---------------------------------------------------------------------
//  Was soll das Script tun?
// ---------------------------------------------------------------------
async function auftrag(env) {
  const start = await startZeit(env);
  await env.DB.prepare(`INSERT OR IGNORE INTO drive_ordner (projekt_id, angelegt)
      SELECT id, ? FROM heizlast_projekte WHERE angelegt>=?`).bind(jetzt(), start).run();
  const projekte = (await env.DB.prepare(`SELECT p.id, p.name, p.kunde, p.adresse, p.angelegt, p.anfrage_id, o.ordner_id, o.url
      FROM drive_ordner o JOIN heizlast_projekte p ON p.id=o.projekt_id ORDER BY p.angelegt`).all()).results;
  // Projekt schon beauftragt (Reiter Projekte)? Dann denselben Ordner nehmen bzw. dessen Nummer
  for (const p of projekte) {
    p.vorgang_nr = ""; p.vorgang_ordner = "";
    if (p.anfrage_id) {
      const v = await env.DB.prepare("SELECT projekt_nr, drive FROM vorgaenge WHERE anfrage_id=? ORDER BY angelegt DESC LIMIT 1").bind(p.anfrage_id).first().catch(() => null);
      if (v) { p.vorgang_nr = v.projekt_nr || ""; p.vorgang_ordner = json(v.drive, {}).ordner_id || ""; }
    }
    p.ordner_name = ordnerName(p, p.vorgang_nr);
  }
  const mitOrdner = projekte.filter((p) => p.ordner_id).map((p) => p.id);
  let hoch = [], bekannt = {};
  if (mitOrdner.length) {
    const ph = mitOrdner.map(() => "?").join(",");
    hoch = [
      ...(await env.DB.prepare(`SELECT id AS datei_id, projekt_id, name, typ, groesse, teile, 'plan' AS art FROM heizlast_dateien
          WHERE projekt_id IN (${ph}) AND id NOT IN (SELECT datei_id FROM drive_dateien WHERE datei_id<>'') ORDER BY angelegt LIMIT 20`).bind(...mitOrdner).all()).results,
      ...(await env.DB.prepare(`SELECT id AS datei_id, projekt_id, name, typ, groesse, teile, 'ablage' AS art FROM ablage_dateien
          WHERE projekt_id IN (${ph}) AND id NOT IN (SELECT datei_id FROM drive_dateien WHERE datei_id<>'') ORDER BY angelegt LIMIT 20`).bind(...mitOrdner).all()).results,
    ];
    // Nur vollständig gespeicherte Dateien ablegen (Anhänge, die noch laden, kommen beim nächsten Lauf)
    const voll = [];
    for (const d of hoch) {
      const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM heizlast_teile WHERE datei_id=?").bind(d.datei_id).first()).n;
      if (n && n === d.teile) voll.push(d);
    }
    hoch = voll;
    for (const r of (await env.DB.prepare(`SELECT projekt_id, drive_id FROM drive_dateien WHERE projekt_id IN (${ph}) AND status='fertig'`).bind(...mitOrdner).all()).results) {
      (bekannt[r.projekt_id] = bekannt[r.projekt_id] || []).push(r.drive_id);
    }
  }
  await setzeEinst(env, "drive_letzter_abgleich", new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" }));
  return { ok: true, projekte, hoch, bekannt, zeit: jetzt() };
}

async function projektLog(env, pid, text) {
  const p = await env.DB.prepare("SELECT daten FROM heizlast_projekte WHERE id=?").bind(pid).first();
  if (!p) return;
  const d = json(p.daten, {});
  if (!d.agent) return;
  const l = (d.agent.log = d.agent.log || []);
  l.push([new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" }), text]);
  if (l.length > 60) l.splice(0, l.length - 60);
  await env.DB.prepare("UPDATE heizlast_projekte SET daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(d), jetzt(), pid).run();
}

// ---------------------------------------------------------------------
//  API für das Script (/api/drive/...), Anmeldung per Schlüssel
// ---------------------------------------------------------------------
export async function driveScriptApi(env, pfad, m, body, hooks = {}) {
  let r;
  if (pfad === "/drive/auftrag" && m === "GET") return auftrag(env);
  if (pfad === "/drive/ordner" && m === "POST") {
    if (!body.projekt_id || !body.ordner_id) throw new Error("projekt_id und ordner_id fehlen");
    await env.DB.prepare(`INSERT INTO drive_ordner (projekt_id, ordner_id, url, name, angelegt) VALUES (?,?,?,?,?)
        ON CONFLICT(projekt_id) DO UPDATE SET ordner_id=excluded.ordner_id, url=excluded.url, name=excluded.name`)
      .bind(body.projekt_id, String(body.ordner_id), String(body.url || ""), String(body.name || ""), jetzt()).run();
    await projektLog(env, body.projekt_id, "Google-Drive-Ordner angelegt: " + (body.name || ""));
    return { ok: true };
  }
  if ((r = pfad.match(/^\/drive\/teil\/([^/]+)\/(\d+)$/))) {
    const [, did, nr] = r;
    if (m === "GET") {
      const t = await env.DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? AND nr=?").bind(did, Number(nr)).first();
      if (!t) throw new Error("Dateistück fehlt");
      return { daten: t.daten };
    }
    if (m === "PUT") {
      const ok = await env.DB.prepare("SELECT 1 FROM drive_dateien WHERE datei_id=? AND status='laden'").bind(did).first();
      if (!ok) throw new Error("Datei ist nicht zum Hochladen angemeldet");
      if (typeof body.daten !== "string" || body.daten.length > MAX_STUECK) throw new Error("Dateistück ungültig");
      await env.DB.prepare("INSERT OR REPLACE INTO heizlast_teile VALUES (?,?,?)").bind(did, Number(nr), body.daten).run();
      return { ok: true };
    }
  }
  // App-Datei liegt jetzt im Drive
  if (pfad === "/drive/abgelegt" && m === "POST") {
    if (!body.datei_id || !body.drive_id) throw new Error("datei_id und drive_id fehlen");
    await env.DB.prepare(`INSERT OR REPLACE INTO drive_dateien (drive_id, projekt_id, datei_id, name, typ, groesse, url, herkunft, status, zeit)
        VALUES (?,?,?,?,?,?,?,'app','fertig',?)`)
      .bind(String(body.drive_id), body.projekt_id || "", body.datei_id, String(body.name || "").slice(0, 200), body.typ || "", Number(body.groesse) || 0, String(body.url || ""), jetzt()).run();
    return { ok: true };
  }
  // Neue Datei im Drive-Ordner. Antwort: soll das Script den Inhalt schicken (laden=true) oder reicht der Link?
  if (pfad === "/drive/neu" && m === "POST") {
    const pid = body.projekt_id, did0 = String(body.drive_id || "");
    if (!pid || !did0) throw new Error("projekt_id und drive_id fehlen");
    if (!(await env.DB.prepare("SELECT 1 FROM heizlast_projekte WHERE id=?").bind(pid).first())) throw new Error("Projekt nicht gefunden");
    const alt = await env.DB.prepare("SELECT * FROM drive_dateien WHERE drive_id=?").bind(did0).first();
    if (alt && alt.status === "fertig") return { ok: true, laden: false, schon_da: true };
    const typ = String(body.typ || "").toLowerCase().replace("image/jpg", "image/jpeg");
    const groesse = Number(body.groesse) || 0, teile = Number(body.teile) || 0;
    const name = String(body.name || "Datei").slice(0, 200);
    const laden = PLAN_TYP.test(typ) && groesse > 0 && groesse <= MAX_DATEI && teile > 0;
    const datei_id = laden ? (alt && alt.datei_id) || neueId() : "";
    const vorschau = String(body.vorschau_von || "");
    if (laden) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM heizlast_teile WHERE datei_id=?").bind(datei_id),
        env.DB.prepare("DELETE FROM heizlast_dateien WHERE id=?").bind(datei_id),
      ]);
    }
    await env.DB.prepare(`INSERT OR REPLACE INTO drive_dateien (drive_id, projekt_id, datei_id, name, typ, groesse, url, herkunft, vorschau_von, status, zeit)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(did0, pid, datei_id, name, typ, groesse, String(body.url || ""), vorschau ? "vorschau" : "drive", vorschau, laden ? "laden" : "fertig", jetzt()).run();
    if (!laden && !vorschau) await projektLog(env, pid, `Im Drive-Ordner neu: ${name} (als Link, wird nicht ausgelesen)`);
    return { ok: true, laden, datei_id };
  }
  if (pfad === "/drive/fertig" && m === "POST") {
    const d = await env.DB.prepare("SELECT * FROM drive_dateien WHERE datei_id=? AND status='laden'").bind(body.datei_id || "").first();
    if (!d) throw new Error("Datei nicht angemeldet");
    const teile = (await env.DB.prepare("SELECT COUNT(*) AS n FROM heizlast_teile WHERE datei_id=?").bind(d.datei_id).first()).n;
    if (!teile || teile !== Number(body.teile)) throw new Error(`Unvollständig: ${teile} von ${body.teile} Stücken`);
    const sql = [env.DB.prepare("UPDATE drive_dateien SET status='fertig' WHERE drive_id=?").bind(d.drive_id)];
    // Seitenbilder (Vorschau) werden nicht als eigener Plan gezeigt, nur für die Bilderkennung gemerkt
    if (!d.vorschau_von) {
      sql.push(env.DB.prepare("INSERT OR REPLACE INTO heizlast_dateien (id, projekt_id, name, typ, groesse, teile, angelegt) VALUES (?,?,?,?,?,?,?)")
        .bind(d.datei_id, d.projekt_id, d.name, d.typ, d.groesse, teile, jetzt()));
    } else {
      sql.push(env.DB.prepare("INSERT OR REPLACE INTO ablage_dateien (id, projekt_id, name, typ, groesse, teile, angelegt) VALUES (?,?,?,?,?,?,?)")
        .bind(d.datei_id, "vorschau:" + d.projekt_id, d.name, d.typ, d.groesse, teile, jetzt()));
    }
    await env.DB.batch(sql);
    if (!d.vorschau_von) {
      await projektLog(env, d.projekt_id, `Aus Google Drive übernommen: ${d.name}`);
      if (hooks.neuerPlan) await hooks.neuerPlan(d.projekt_id).catch(() => {});
    }
    return { ok: true };
  }
  // Zu welchen PDFs fehlt noch ein Seitenbild? (für die kostenlose Bilderkennung)
  if (pfad === "/drive/vorschau-fehlt" && m === "GET") {
    const l = (await env.DB.prepare(`SELECT d.drive_id, d.projekt_id, d.datei_id, d.name FROM drive_dateien d
        WHERE d.typ='application/pdf' AND d.status='fertig' AND d.datei_id<>''
          AND d.drive_id NOT IN (SELECT vorschau_von FROM drive_dateien WHERE vorschau_von<>'') ORDER BY d.zeit DESC LIMIT 10`).all()).results;
    return { ok: true, pdfs: l };
  }
  return null;
}

// ---------------------------------------------------------------------
//  Für die App (normale Anmeldung)
// ---------------------------------------------------------------------
export async function driveAppApi(env, pfad, m) {
  let r;
  if ((r = pfad.match(/^\/drive\/projekt\/([^/]+)(?:\/(anlegen))?$/))) {
    const pid = decodeURIComponent(r[1]);
    if (r[2] === "anlegen" && m === "POST") { await ordnerVormerken(env, pid); return { ok: true }; }
    if (m === "GET") {
      const o = await env.DB.prepare("SELECT * FROM drive_ordner WHERE projekt_id=?").bind(pid).first();
      const dateien = (await env.DB.prepare(`SELECT drive_id, datei_id, name, typ, groesse, url, herkunft, status, zeit FROM drive_dateien
          WHERE projekt_id=? AND herkunft<>'vorschau' ORDER BY zeit`).bind(pid).all()).results;
      const ablage = (await env.DB.prepare("SELECT id, name, typ, groesse FROM ablage_dateien WHERE projekt_id=? ORDER BY angelegt").bind(pid).all()).results;
      const url = await einst(env, "google_hook_url"), token = await einst(env, "google_hook_token");
      return { eingerichtet: !!(url && token), ordner: o || null, dateien, ablage, letzter_abgleich: await einst(env, "drive_letzter_abgleich") };
    }
  }
  return null;
}

// Seitenbilder (aus Drive) zu den PDFs eines Projekts, für die kostenlose Bilderkennung ohne Browser.
// pdf_name = Name des PDFs in der App, das durch das Bild ersetzt werden kann.
export async function vorschauZuPdfs(env, pid) {
  const l = (await env.DB.prepare(`SELECT v.datei_id, v.name, v.typ, pdf.name AS pdf_name, a.teile FROM drive_dateien v
      JOIN drive_dateien pdf ON pdf.drive_id=v.vorschau_von
      JOIN heizlast_dateien h ON h.id=pdf.datei_id
      JOIN ablage_dateien a ON a.id=v.datei_id
      WHERE v.projekt_id=? AND v.herkunft='vorschau' AND v.status='fertig' ORDER BY v.zeit`).bind(pid).all()).results;
  const aus = [];
  for (const d of l.slice(0, 8)) {
    const t = (await env.DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").bind(d.datei_id).all()).results;
    if (t.length === d.teile) aus.push({ name: d.name, typ: d.typ, daten: t.map((x) => x.daten).join(""), pdf_name: d.pdf_name });
  }
  return aus;
}
