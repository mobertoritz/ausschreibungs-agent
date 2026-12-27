// =====================================================================
//  Heizlast – Schnittstelle der Web-App (/api/heizlast/...)
//  Projekte, hochgeladene Pläne (in Stücken in D1), KI-Erfassung, Rechnung, Excel
// =====================================================================

import { berechne, pruefeErfassung, BAUTEIL_TYPEN, GEGEN, NUTZUNGEN } from "./rechnen.js";
import { PARAMETER_STANDARD, ZU_PRUEFEN, U_PAUSCHAL, BAUALTER } from "./parameter.js";
import { grundrissAuslesen, entwurfAusErfassung, kostenDollar, KATALOG_STANDARD, MODELL } from "./erfassen.js";
import { grundrissAuslesenFrei, FREIE_MODELLE, FREI_STANDARD } from "./erfassen-frei.js";
import { bewerten } from "./vision-test.js";
import { BEISPIEL_ERFASSUNG, BEISPIEL_GEBAEUDE } from "./beispiel.js";
import { xlsx } from "./xlsx.js";
import { berichtPdf, jpegAusBase64 } from "./bericht-pdf.js";
import { dxf, ifc, csv, cp1252 } from "./austausch.js";
import { firmaLaden } from "../firma.js";
import { heizflaechenCheck, HF_STANDARD, HF_ARTEN, HF_BEZUG, PLATTEN_TYPEN, AUSLEGUNG_STANDARD } from "./heizflaechen.js";
import { abgleichPdf } from "./heizflaechen-pdf.js";
import { cadZusammenfuehren } from "./cad.js";

export const HEIZLAST_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS heizlast_projekte (id TEXT PRIMARY KEY, name TEXT DEFAULT '', kunde TEXT DEFAULT '',
     adresse TEXT DEFAULT '', anfrage_id TEXT DEFAULT '', status TEXT DEFAULT 'Erfassung', daten TEXT DEFAULT '{}',
     ergebnis TEXT DEFAULT '', angelegt TEXT, geaendert TEXT)`,
  `CREATE TABLE IF NOT EXISTS heizlast_dateien (id TEXT PRIMARY KEY, projekt_id TEXT, name TEXT, typ TEXT,
     groesse INTEGER DEFAULT 0, teile INTEGER DEFAULT 0, angelegt TEXT)`,
  `CREATE TABLE IF NOT EXISTS heizlast_teile (datei_id TEXT, nr INTEGER, daten TEXT, PRIMARY KEY (datei_id, nr))`,
];

const MAX_DATEI = 15 * 1024 * 1024;   // Claude nimmt bis 32 MB je Anfrage; Pläne als PDF sind meist < 5 MB
const jetzt = () => new Date().toISOString();
const neueId = () => "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function eigeneParameter(env) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='heizlast_parameter'").first();
  try { return r && r.wert ? JSON.parse(r.wert) : {}; } catch (e) { return {}; }
}

// Ventile mit Voreinstellstufen (kv je Stufe) für den hydraulischen Abgleich, von Mo gepflegt
async function ventileLaden(env) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='heizflaechen_ventile'").first();
  try { const v = r && r.wert ? JSON.parse(r.wert) : []; return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
export function ventileBereinigen(liste) {
  return (Array.isArray(liste) ? liste : []).slice(0, 40).map((v) => ({
    name: String((v && v.name) || "").trim().slice(0, 80),
    art: v && v.art === "dynamisch" ? "dynamisch" : "stufen",
    raster: Number(v && v.raster) > 0 ? Number(v.raster) : undefined,
    stufen: (Array.isArray(v && v.stufen) ? v.stufen : []).slice(0, 30)
      .map((z) => [String(z[0] ?? "").trim().slice(0, 10), Number(String(z[1] ?? "").replace(",", "."))])
      .filter(([s, k]) => s && k > 0),
  })).filter((v) => v.name);
}
// Heizkörper-Check + Abgleich für ein Projekt (null, wenn keine Heizflächen erfasst sind)
async function hfCheck(env, p, e) {
  const hf = p.daten.heizflaechen;
  if (!hf || !(hf.koerper || []).length) return null;
  return heizflaechenCheck(hf, e, { ventile: await ventileLaden(env) });
}

// Welche Bilderkennung? Einstellung heizlast_ki: { quelle: auto|claude|frei, modell_frei }
// auto = Claude, wenn ein Schlüssel da ist, sonst das kostenlose Modell.
export async function kiEinst(env) {
  const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='heizlast_ki'").first();
  let e = {};
  try { e = r && r.wert ? JSON.parse(r.wert) : {}; } catch (x) { e = {}; }
  const quelle = ["auto", "claude", "frei"].includes(e.quelle) ? e.quelle : "auto";
  const modell_frei = FREIE_MODELLE[e.modell_frei] ? e.modell_frei : FREI_STANDARD;
  const claude = !!env.ANTHROPIC_API_KEY, frei = !!env.AI;
  let art = quelle === "frei" || (quelle === "auto" && !claude) ? "frei" : "claude";
  if (art === "frei" && !frei) art = "claude";
  const bereit = art === "claude" ? claude : frei;
  return { quelle, modell_frei, art, bereit, claude_bereit: claude, frei_bereit: frei,
    modell: art === "claude" ? MODELL : modell_frei, name: art === "claude" ? "Claude" : FREIE_MODELLE[modell_frei], modelle_frei: FREIE_MODELLE };
}

// Pläne auslesen mit der eingestellten KI. bilder = im Browser aus PDFs erzeugte Seitenbilder (optional)
export async function planAuslesen(env, dateien, vorgaben, bilder = []) {
  const k = await kiEinst(env);
  if (k.art === "frei") {
    const ai = (modell, eingabe) => env.AI.run(modell, eingabe);
    // Hat der Browser die Pläne schon in passende Bilder umgewandelt, nur diese nehmen
    const liste = bilder.length ? bilder : dateien;
    return grundrissAuslesenFrei(ai, k.modell_frei, liste, vorgaben);
  }
  // Zu große Fotos hat der Browser verkleinert mitgeschickt: das Original dadurch ersetzen
  const klein = new Map(bilder.map((b) => [b.name, b]));
  return grundrissAuslesen(env, dateien.map((d) => klein.get(d.name) || d), vorgaben);
}

async function projektLaden(env, id) {
  const p = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(id).first();
  if (!p) throw new Error("Projekt nicht gefunden");
  const dateien = (await env.DB.prepare("SELECT id, name, typ, groesse, teile, angelegt FROM heizlast_dateien WHERE projekt_id=? ORDER BY angelegt").bind(id).all()).results;
  return { ...p, daten: JSON.parse(p.daten || "{}"), ergebnis: p.ergebnis ? JSON.parse(p.ergebnis) : null, dateien };
}

async function projektSpeichern(env, id, felder) {
  const alt = await projektLaden(env, id);
  const neu = { ...alt, ...felder };
  await env.DB.prepare(`UPDATE heizlast_projekte SET name=?, kunde=?, adresse=?, anfrage_id=?, status=?, daten=?, ergebnis=?, geaendert=? WHERE id=?`)
    .bind(neu.name || "", neu.kunde || "", neu.adresse || "", neu.anfrage_id || "", neu.status || "Erfassung",
      JSON.stringify(neu.daten || {}), neu.ergebnis ? JSON.stringify(neu.ergebnis) : "", jetzt(), id).run();
  return projektLaden(env, id);
}

async function dateiInhalt(env, dateiId) {
  const d = await env.DB.prepare("SELECT * FROM heizlast_dateien WHERE id=?").bind(dateiId).first();
  if (!d) throw new Error("Datei nicht gefunden");
  const t = (await env.DB.prepare("SELECT nr, daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").bind(dateiId).all()).results;
  if (t.length !== d.teile) throw new Error(`Datei ${d.name} ist unvollständig hochgeladen, bitte neu hochladen.`);
  return { name: d.name, typ: d.typ, daten: t.map((x) => x.daten).join("") };
}

function rechnenUndSpeichern(projekt, param) {
  const e = berechne({ gebaeude: projekt.daten.gebaeude || {}, raeume: projekt.daten.raeume || [] }, param);
  e.pruefung = pruefeErfassung({ raeume: projekt.daten.raeume || [] }, param);
  e.zeit = jetzt();
  e.parameter_geprueft = param && param._geprueft ? param._geprueft : null;
  return e;
}

export async function heizlastApi(env, pfad, m, body) {
  let r;
  if (pfad === "/heizlast" && m === "GET") {
    const liste = (await env.DB.prepare(`SELECT id, name, kunde, adresse, status, anfrage_id, angelegt, geaendert,
        json_extract(daten, '$.agent.phase') AS phase FROM heizlast_projekte ORDER BY geaendert DESC`).all()).results;
    const k = await kiEinst(env);
    return { projekte: liste, ki_bereit: k.bereit, modell: k.name, ki: k, parameter: await eigeneParameter(env) };
  }
  if (pfad === "/heizlast/ki/test" && m === "POST") {
    // Erfundener Testplan (public/heizlast-test) mit bekannter Lösung: zeigt, wie gut ein Modell abliest
    const claude = body.quelle === "claude";
    if (claude && !env.ANTHROPIC_API_KEY) throw new Error("Claude-Schlüssel fehlt noch.");
    if (!claude && !env.AI) throw new Error("Workers AI ist nicht verbunden.");
    const modell = claude ? MODELL : FREIE_MODELLE[body.modell] ? body.modell : FREI_STANDARD;
    const holen = (d) => env.ASSETS.fetch(new Request("https://intern/heizlast-test/" + d));
    const wahrheit = await (await holen("wahrheit.json")).json();
    const bytes = new Uint8Array(await (await holen("testplan-eg.png")).arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const t0 = Date.now();
    const plan = [{ name: "testplan-eg.png", typ: "image/png", daten: btoa(bin) }], vorgabe = { hinweis: "Keller unbeheizt" };
    const r = claude ? await grundrissAuslesen(env, plan, vorgabe) : await grundrissAuslesenFrei((mm, e) => env.AI.run(mm, e), modell, plan, vorgabe);
    const z = bewerten(r.daten, wahrheit);
    return { modell, name: claude ? "Claude" : FREIE_MODELLE[modell], kosten: claude ? kostenDollar(r.modell, r.verbrauch) : 0, sekunden: Math.round((Date.now() - t0) / 1000), verbrauch: r.verbrauch, gesamt: z.gesamt, kurz: z.kurz, details: z.details };
  }
  if (pfad === "/heizlast/ki" && m === "PUT") {
    const neu = { quelle: ["auto", "claude", "frei"].includes(body.quelle) ? body.quelle : "auto",
      modell_frei: FREIE_MODELLE[body.modell_frei] ? body.modell_frei : FREI_STANDARD };
    await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('heizlast_ki', ?)").bind(JSON.stringify(neu)).run();
    return kiEinst(env);
  }
  if (pfad === "/heizlast/stammdaten" && m === "GET") {
    return { standard: PARAMETER_STANDARD, zu_pruefen: ZU_PRUEFEN, eigene: await eigeneParameter(env),
      u_pauschal: U_PAUSCHAL, baualter: BAUALTER, typen: BAUTEIL_TYPEN, gegen: GEGEN, nutzungen: NUTZUNGEN, katalog: KATALOG_STANDARD,
      heizflaechen: { standard: HF_STANDARD, arten: HF_ARTEN, bezug: Object.keys(HF_BEZUG), platten: PLATTEN_TYPEN, auslegung: AUSLEGUNG_STANDARD, ventile: await ventileLaden(env) } };
  }
  if (pfad === "/heizlast/ventile" && m === "PUT") {
    const v = ventileBereinigen(body.ventile);
    await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('heizflaechen_ventile', ?)").bind(JSON.stringify(v)).run();
    return { ventile: v };
  }
  if (pfad === "/heizlast/parameter" && m === "PUT") {
    await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('heizlast_parameter', ?)").bind(JSON.stringify(body || {})).run();
    return { ok: true };
  }
  if (pfad === "/heizlast" && m === "POST") {
    const id = neueId();
    const daten = { gebaeude: { katalog: structuredClone(KATALOG_STANDARD), n50_art: "bestand", unten: "unbeheizt", oben: "unbeheizt" }, raeume: [] };
    await env.DB.prepare(`INSERT INTO heizlast_projekte (id, name, kunde, adresse, anfrage_id, daten, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?)`)
      .bind(id, body.name || "Neues Projekt", body.kunde || "", body.adresse || "", body.anfrage_id || "", JSON.stringify(daten), jetzt(), jetzt()).run();
    return projektLaden(env, id);
  }

  // Dateien (Pläne)
  if ((r = pfad.match(/^\/heizlast\/datei\/([^/]+)\/(\d+)$/))) {
    const [, did, nr] = r;
    if (m === "PUT") {
      if (typeof body.daten !== "string" || body.daten.length > 1_500_000) throw new Error("Dateistück ungültig");
      await env.DB.prepare("INSERT OR REPLACE INTO heizlast_teile VALUES (?,?,?)").bind(did, Number(nr), body.daten).run();
      return { ok: true };
    }
    if (m === "GET") {
      const t = await env.DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? AND nr=?").bind(did, Number(nr)).first();
      if (!t) throw new Error("Dateistück fehlt");
      return { daten: t.daten };
    }
  }
  if ((r = pfad.match(/^\/heizlast\/datei\/([^/]+)$/)) && m === "DELETE") {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM heizlast_teile WHERE datei_id=?").bind(r[1]),
      env.DB.prepare("DELETE FROM heizlast_dateien WHERE id=?").bind(r[1]),
    ]);
    return { ok: true };
  }

  if (!(r = pfad.match(/^\/heizlast\/([^/]+)(?:\/([a-z]+))?$/))) return null;
  const id = decodeURIComponent(r[1]), aktion = r[2] || "";

  if (!aktion && m === "GET") return projektLaden(env, id);
  if (!aktion && m === "PUT") {
    const felder = {};
    for (const k of ["name", "kunde", "adresse", "anfrage_id", "status", "daten"]) if (body[k] !== undefined) felder[k] = body[k];
    if (felder.daten) { // Agent-Stand gehört dem Server (läuft parallel im Hintergrund)
      const alt = await projektLaden(env, id);
      if (alt.daten.agent) felder.daten = { ...felder.daten, agent: alt.daten.agent };
    }
    return projektSpeichern(env, id, felder);
  }
  if (!aktion && m === "DELETE") {
    const ds = (await env.DB.prepare("SELECT id FROM heizlast_dateien WHERE projekt_id=?").bind(id).all()).results;
    await env.DB.batch([
      ...ds.map((d) => env.DB.prepare("DELETE FROM heizlast_teile WHERE datei_id=?").bind(d.id)),
      env.DB.prepare("DELETE FROM heizlast_dateien WHERE projekt_id=?").bind(id),
      env.DB.prepare("DELETE FROM heizlast_projekte WHERE id=?").bind(id),
    ]);
    // Ablage-Anhänge und Drive-Zuordnung entfernen (der Ordner in Google Drive bleibt, gelöscht wird dort nie etwas)
    try {
      const ab = (await env.DB.prepare("SELECT id FROM ablage_dateien WHERE projekt_id IN (?, ?)").bind(id, "vorschau:" + id).all()).results;
      await env.DB.batch([
        ...ab.map((d) => env.DB.prepare("DELETE FROM heizlast_teile WHERE datei_id=?").bind(d.id)),
        env.DB.prepare("DELETE FROM ablage_dateien WHERE projekt_id IN (?, ?)").bind(id, "vorschau:" + id),
        env.DB.prepare("DELETE FROM drive_dateien WHERE projekt_id=?").bind(id),
        env.DB.prepare("DELETE FROM drive_ordner WHERE projekt_id=?").bind(id),
      ]);
    } catch (e) { /* Tabellen gibt es erst mit der Drive-Ablage */ }
    return { ok: true };
  }
  if (aktion === "datei" && m === "POST") {
    const groesse = Number(body.groesse) || 0;
    if (groesse > MAX_DATEI) throw new Error("Datei zu groß (max. 15 MB). Bitte als PDF exportieren oder Bild verkleinern.");
    if (!/^(application\/pdf|image\/(png|jpeg|webp|gif))$/.test(body.typ || "")) throw new Error("Bitte PDF, PNG oder JPG hochladen.");
    const did = neueId();
    await env.DB.prepare("INSERT INTO heizlast_dateien VALUES (?,?,?,?,?,?,?)")
      .bind(did, id, String(body.name || "Plan").slice(0, 200), body.typ, groesse, Number(body.teile) || 1, jetzt()).run();
    return { id: did };
  }
  if (aktion === "erfassen" && m === "POST") {
    const p = await projektLaden(env, id);
    const ids = body.dateien && body.dateien.length ? body.dateien : p.dateien.map((d) => d.id);
    if (!ids.length) throw new Error("Erst einen Grundriss hochladen.");
    const dateien = [];
    for (const d of ids) dateien.push(await dateiInhalt(env, d));
    const g = p.daten.gebaeude || {};
    const bilder = (Array.isArray(body.bilder) ? body.bilder : []).filter((b) => b && /^image\/(png|jpeg)$/.test(b.typ) && typeof b.daten === "string").slice(0, 8);
    const ki = await planAuslesen(env, dateien, { baujahr: g.baujahr, hinweis: body.hinweis || "" }, bilder);
    return uebernehmen(env, p, ki.daten, { modell: ki.modell, verbrauch: ki.verbrauch, dateien: dateien.map((d) => d.name) });
  }
  if (aktion === "cad" && m === "POST") { // Räume und Wände aus dem CAD (public/cad/einlesen/heizlast.js)
    const e = body.erfassung;
    if (!e || !Array.isArray(e.geschosse) || !e.geschosse.some((g) => g && Array.isArray(g.raeume) && g.raeume.length)) throw new Error("Im CAD gibt es noch keine Räume zum Übernehmen.");
    if (e.geschosse.some((g) => !g || !g.name || !Array.isArray(g.raeume) || g.raeume.some((x) => !x || !x.name || !(x.flaeche_plan > 0)))) throw new Error("Die Daten aus dem CAD sind unvollständig. Bitte jedem Geschoss und Raum einen Namen geben.");
    return uebernehmen(env, await projektLaden(env, id), e, { modell: "Aus dem CAD übernommen (ohne KI)", dateien: [] });
  }
  if (aktion === "cad" && m === "GET") { // Heizlast fürs CAD: frisch gerechnet, denn die App speichert ihr Ergebnis nicht nach jeder Eingabe. Gespeichert wird nichts
    const p = await projektLaden(env, id), raeume = p.daten.raeume || [];
    return { id: p.id, name: p.name, status: p.status, geaendert: p.geaendert, ergebnis: raeume.length ? rechnenUndSpeichern(p, await eigeneParameter(env)) : null,
      raeume: raeume.map((x) => ({ id: x.id, name: x.name, geschoss: x.geschoss, cad_id: x.cad_id || null })) };
  }
  if (aktion === "beispiel" && m === "POST") {
    const p = await projektLaden(env, id);
    const alt = p.daten.gebaeude || {};
    p.daten.gebaeude = { ...structuredClone(BEISPIEL_GEBAEUDE), ...(body.gebaeude_behalten ? alt : {}), ...(alt.baujahr ? { baujahr: alt.baujahr } : {}) }; // Baujahr aus der Anfrage behalten
    return uebernehmen(env, p, BEISPIEL_ERFASSUNG, { modell: "Beispiel (ohne KI)", dateien: [] });
  }
  if (aktion === "rechnen" && m === "POST") {
    const p = await projektLaden(env, id);
    const ergebnis = rechnenUndSpeichern(p, await eigeneParameter(env));
    return projektSpeichern(env, id, { ergebnis, status: p.status === "Erfassung" ? "Berechnet" : p.status });
  }
  // Kundenbericht als PDF; POST mit { plaene: [{ daten: JPEG-Base64, titel }] } bettet Grundrisse mit Raum-Heizlasten ein
  if (aktion === "bericht" && (m === "GET" || m === "POST")) {
    const x = await berichtDatei(env, id, (body && body.plaene) || []);
    return new Response(x.bytes, { headers: { "content-type": "application/pdf",
      "content-disposition": `${m === "GET" ? "inline" : "attachment"}; filename="${encodeURIComponent(x.name)}"; filename*=UTF-8''${encodeURIComponent(x.name)}`, "cache-control": "no-store" } });
  }
  // Heizkörper-Check und Abgleich-Tabelle als eigenes PDF (für den Monteur)
  if (aktion === "abgleich" && m === "GET") {
    const x = await abgleichDatei(env, id);
    return new Response(x.bytes, { headers: { "content-type": "application/pdf",
      "content-disposition": `inline; filename="${dateiName(x.name)}"; filename*=UTF-8''${encodeURIComponent(x.name)}`, "cache-control": "no-store" } });
  }
  // Austauschformate für CAD und Rohrnetz-Programme
  if (["dxf", "ifc", "csv"].includes(aktion) && m === "GET") {
    const x = await austauschDatei(env, id, aktion);
    return new Response(x.bytes, { headers: { "content-type": x.typ,
      "content-disposition": `attachment; filename="${dateiName(x.name)}"; filename*=UTF-8''${encodeURIComponent(x.name)}`, "cache-control": "no-store" } });
  }
  if (aktion === "excel" && m === "GET") {
    const x = await excelDatei(env, id);
    return new Response(x.bytes, { headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${dateiName(x.name)}"; filename*=UTF-8''${encodeURIComponent(x.name)}`,
      "cache-control": "no-store" } });
  }
  return null;
}

const dateiName = (t) => String(t).replace(/[^\w .-]/g, "_");
const projektDateiName = (p) => String(p.name || "Projekt").replace(/[^\w äöüÄÖÜß.-]/g, "_").slice(0, 80);
export async function berichtDatei(env, id, plaene = []) {
  const p = await projektLaden(env, id);
  const e = rechnenUndSpeichern(p, await eigeneParameter(env));
  const bilder = (Array.isArray(plaene) ? plaene : []).slice(0, 8).map((x) => ({ ...jpegAusBase64(x.daten), titel: String(x.titel || "Grundriss").slice(0, 120) }));
  return { name: `Heizlast ${projektDateiName(p)}.pdf`, bytes: berichtPdf(p, e, { firma: await firmaLaden(env), plaene: bilder, heizflaechen: await hfCheck(env, p, e) }) };
}
export async function abgleichDatei(env, id) {
  const p = await projektLaden(env, id);
  const e = rechnenUndSpeichern(p, await eigeneParameter(env));
  const c = await hfCheck(env, p, e);
  if (!c) throw new Error("Noch keine Heizkörper erfasst.");
  return { name: `Heizkörper und Abgleich ${projektDateiName(p)}.pdf`, bytes: abgleichPdf(p, c, { firma: await firmaLaden(env) }) };
}
export async function austauschDatei(env, id, art) {
  const p = await projektLaden(env, id);
  const e = rechnenUndSpeichern(p, await eigeneParameter(env));
  const firma = await firmaLaden(env);
  const projekt = { id: p.id, name: p.name, gebaeude: p.daten.gebaeude || {}, raeume: p.daten.raeume || [], zeichnungen: p.daten.zeichnungen || [] };
  const meta = { id: p.id, projekt: p.name, adresse: p.adresse, autor: firma.name, firma: firma.firma || "heizlast-profi.de", absender: [firma.name, "heizlast-profi.de"].filter(Boolean).join(" · "),
    norm: "Raumweise Heizlast " + ((e.parameter && e.parameter._norm) || "nach DIN EN 12831 mit Beiblatt 1"), zeit: e.zeit };
  const n = `Heizlast ${projektDateiName(p)}`;
  if (art === "dxf") return { name: n + ".dxf", typ: "application/dxf", bytes: cp1252(dxf(projekt, e, meta)) };
  if (art === "ifc") return { name: n + ".ifc", typ: "application/x-step", bytes: new TextEncoder().encode(ifc(projekt, e, meta)) };
  return { name: n + " Raumliste.csv", typ: "text/csv; charset=utf-8", bytes: new TextEncoder().encode(csv(projekt, e)) };
}

// Für den Projekt-Agenten (src/agent.js)
export async function excelDatei(env, id) {
  const p = await projektLaden(env, id);
  const e = rechnenUndSpeichern(p, await eigeneParameter(env));
  return { name: `Heizlast ${String(p.name).replace(/[^\w äöüÄÖÜß.-]/g, "_")}.xlsx`, bytes: xlsx(excelBlaetter(p, e, await hfCheck(env, p, e))) };
}
export async function heizlastUebernehmen(env, id, kiDaten, meta) {
  return uebernehmen(env, await projektLaden(env, id), kiDaten, meta);
}
export async function heizlastRechnen(env, id) {
  const p = await projektLaden(env, id);
  return projektSpeichern(env, id, { ergebnis: rechnenUndSpeichern(p, await eigeneParameter(env)) });
}

// Beim erneuten Auslesen behalten gleich benannte Räume ihre Kennung. Daran hängen
// erfasste Heizkörper und die Stempel im Grundriss, die sonst verloren gingen.
export function kennungenBehalten(neu, alt) {
  const schluessel = (r) => `${r.geschoss || ""}|${r.name || ""}`.trim().toLowerCase();
  const frei = new Map(), cad = new Map((alt || []).filter((r) => r.cad_id).map((r) => [r.cad_id, r.id]));
  const tausch = new Map(), vergeben = new Set();
  for (const r of neu) if (r.cad_id && cad.has(r.cad_id)) { tausch.set(r.id, cad.get(r.cad_id)); vergeben.add(cad.get(r.cad_id)); } // aus dem CAD: auch umbenannte Räume
  // Räume aus dem CAD, die es dort noch gibt, gehören nur ihrer Kennung. Ein neuer Raum mit altem Namen übernimmt sie nicht
  for (const r of alt || []) if (!vergeben.has(r.id) && !frei.has(schluessel(r))) frei.set(schluessel(r), r.id);
  for (const r of neu) { const k = schluessel(r); if (!tausch.has(r.id) && frei.has(k)) { tausch.set(r.id, frei.get(k)); frei.delete(k); } }
  return neu.map((r) => ({ ...r, id: tausch.get(r.id) || r.id,
    bauteile: (r.bauteile || []).map((b) => (b.raum ? { ...b, raum: tausch.get(b.raum) || b.raum } : b)) }));
}

async function uebernehmen(env, p, kiDaten, meta) {
  const g = p.daten.gebaeude || {};
  const entwurf = entwurfAusErfassung(kiDaten, g);
  const vorher = p.daten.raeume || [], raeume = kennungenBehalten(entwurf.raeume, vorher);
  // Aus dem CAD: geprüfte Räume behalten, solange sich im CAD nichts daran geändert hat
  const cad = entwurf.raeume.some((r) => r.cad_id) ? cadZusammenfuehren(raeume, vorher, (p.daten.ki || {}).roh, g) : null;
  if (vorher.length && (!cad || cad.geaendert)) p.daten.raeume_vorher = { zeit: jetzt(), raeume: vorher }; // zum Zurückholen
  p.daten.raeume = cad ? cad.raeume : raeume;
  p.daten.ki = { ...meta, kosten: kostenDollar(meta.modell, meta.verbrauch), zeit: jetzt(), massstab: entwurf.massstab, nordpfeil: entwurf.nordpfeil, hinweise: entwurf.hinweise_ki, roh: kiDaten };
  const neu = await projektSpeichern(env, p.id, { daten: p.daten, ...(cad && !cad.geaendert && p.ergebnis ? {} : { ergebnis: null, status: "Prüfen" }) });
  return cad ? { ...neu, cad: cad.cad } : neu;
}

// ---------------------------------------------------------------------
//  Excel: Übersicht, Räume, Bauteile, Randbedingungen
// ---------------------------------------------------------------------
export function excelBlaetter(p, e, hf = null) {
  const F = (v) => ({ v: Math.round(v * 100) / 100, format: "0.00" });
  const W = (v) => ({ v: Math.round(v), format: "0" });
  const fett = (v) => ({ v, fett: true });
  const g = e.gebaeude;
  const uebersicht = [
    [fett("Raumweise Heizlast " + (e.parameter?._norm || "nach DIN EN 12831 (Standardverfahren) mit Beiblatt 1"))],
    ["Projekt", p.name], ["Kunde", p.kunde], ["Adresse", p.adresse], ["Berechnet", new Date(e.zeit).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })],
    [],
    [fett("Raum"), fett("Geschoss"), fett("θ_int °C"), fett("Fläche m²"), fett("Volumen m³"), fett("Φ_T W"), fett("Φ_V W"), fett("Φ_RH W (zusätzl.)"), fett("Φ_HL W"), fett("W/m²")],
    ...e.raeume.map((r) => [r.name, r.geschoss, r.theta_int, F(r.flaeche), F(r.volumen), W(r.phi_T), W(r.phi_V), W(r.phi_RH || 0), W(r.phi_HL), W(r.w_m2)]),
    [fett("Summe Räume"), "", "", F(g.flaeche), F(g.volumen), "", "", "", { v: Math.round(g.summe_raeume), fett: true, format: "0" }],
    [],
    [fett("Gebäudeheizlast"), "", "", "", "", W(g.phi_T), W(g.phi_V), W(g.phi_RH || 0), { v: Math.round(g.phi_HL), fett: true, format: "0" }, W(g.w_m2)],
    ...(g.phi_RH ? [["Auslegungsheizlast mit Aufheizleistung", "", "", "", "", "", "", "", W(g.phi_auslegung)]] : []),
  ];
  const bauteile = [[fett("Raum"), fett("Bauteil"), fett("Typ"), fett("grenzt an"), fett("Richtung"), fett("A m²"), fett("U W/m²K"), fett("U korr."), fett("Faktor"), fett("θ_a °C"), fett("ΔT K"), fett("H W/K"), fett("Φ W"), fett("Info")]];
  for (const r of e.raeume) for (const x of r.posten)
    bauteile.push([r.name, x.bezeichnung, BAUTEIL_TYPEN[x.typ] || x.typ, GEGEN[x.gegen] || x.gegen, x.orientierung, F(x.A), F(x.u), F(x.u_korr), F(x.faktor), F(x.theta_a), F(x.dT), F(x.H), W(x.phi), x.info]);
  const lueftung = [[fett("Raum"), fett("Volumen m³"), fett("n_min 1/h"), fett("q_min m³/h"), fett("e"), fett("q_inf m³/h"), fett("q_v m³/h"), fett("θ_int − θ_e K"), fett("Φ_V W")],
    ...e.raeume.map((r) => [r.name, F(r.volumen), F(r.n_min), F(r.q_min), F(r.e ?? 0), F(r.q_inf), F(r.q_v), F(r.theta_int - g.theta_e), W(r.phi_V)]),
    [], ["Verfahren", g.lueftung_verfahren === "huelle" ? "Gebäudewert nach Hüllfläche verteilt" : "je Raum q_inf = 2 · V · n50 · e · ε"], ["Gebäude: q_v (mit Gleichzeitigkeit)", F(g.q_v)]];
  const rb = [
    [fett("Randbedingung"), fett("Wert")],
    ["Norm-Außentemperatur θ_e °C", g.theta_e], ["Jahresmittel θ_m,e °C", g.theta_m_e ?? ""],
    ["Wärmebrückenzuschlag ΔU_WB W/m²K", g.delta_u_wb], ["n50 1/h", g.n50], ["Höhenkorrektur ε", g.epsilon ?? ""], ["Erdreich", g.erdreich_verfahren], ["Beheizte Nachbarn", g.nachbar_modus], ["Wandmaße", g.wandmasse === "aussen" ? "Außenmaße (Beiblatt 1)" : "Innenmaße"], ["B' Bodenplatte m", g.b_strich ?? ""],
    ["Mittlere Innentemperatur °C", F(g.theta_mittel)],
    ["Baujahr", (p.daten.gebaeude || {}).baujahr || ""],
    [], [fett("Bauteilkatalog"), fett("U W/m²K")],
    ...Object.entries((p.daten.gebaeude || {}).katalog || {}).map(([k, v]) => [`${k}: ${v.bezeichnung || ""}`, v.u ?? ""]),
    [], [fett("Hinweise")], ...e.hinweise.concat(e.pruefung || []).map((h) => [`${h.stufe}${h.raum ? " · " + h.raum : ""}`, h.text]),
    [], [e.parameter_geprueft ? `Parameter geprüft: ${e.parameter_geprueft}` : "Achtung: Rechenparameter noch nicht gegen die Norm geprüft."],
  ];
  return [
    { name: "Übersicht", zeilen: uebersicht, breiten: [26, 10, 9, 10, 11, 9, 9, 9, 10, 8] },
    { name: "Bauteile", zeilen: bauteile, breiten: [20, 30, 16, 18, 9, 8, 9, 8, 7, 7, 7, 8, 8, 24] },
    { name: "Lüftung", zeilen: lueftung, breiten: [30, 11, 9, 11, 11, 11, 10, 13, 9] },
    { name: "Randbedingungen", zeilen: rb, breiten: [44, 60] },
    ...(hf ? heizflaechenBlaetter(hf, F, W, fett) : []),
  ];
}

// Excel-Blätter Heizkörper-Check und Abgleich (nur wenn Heizflächen erfasst sind)
function heizflaechenBlaetter(c, F, W, fett) {
  const a = c.auslegung, g = c.gebaeude;
  const name = (k) => k.bezeichnung || (k.art === "platte" ? `Typ ${k.typ} ${k.hoehe}×${k.laenge}` : k.art === "fbh" ? `FBH ${k.flaeche} m²` : HF_ARTEN[k.art] || "Heizkörper");
  const status = { ok: "reicht", knapp: "knapp", zu_klein: "zu klein", keine: "keine Heizfläche" };
  const check = [[fett(`Heizkörper-Check für ${a.vorlauf}/${a.ruecklauf} °C`)],
    ["Nötiger Vorlauf", g.vorlauf_noetig_rund != null ? g.vorlauf_noetig_rund + " °C" : g.unerreichbar ? "über 75 °C" : "–", g.kritisch ? "kritischer Raum: " + g.kritisch : ""], [],
    [fett("Raum"), fett("Heizfläche"), fett("θ_int °C"), fett("Heizlast W"), fett("Norm 75/65 W"), fett(`bei ${a.vorlauf}/${a.ruecklauf} W`), fett("Deckung %"), fett("Ergebnis"), fett("VL nötig °C"), fett("Tauschvorschlag")]];
  for (const r of c.raeume) {
    check.push([r.name, "", r.theta_int, W(r.bedarf), W(r.phi_n_summe), W(r.phi_ausl), W(r.deckung * 100), status[r.status] || r.status, r.vorlauf_noetig != null ? Math.ceil(r.vorlauf_noetig) : "", ""]);
    for (const k of r.koerper) check.push(["", name(k), "", W(k.anteil || 0), k.phi_n ? W(k.phi_n) : "", k.phi_ausl ? W(k.phi_ausl) : "", "", k.fehlt ? "Leistung fehlt" : "", "", k.tausch ? k.tausch.text : k.noetig_n ? `mind. ${Math.round(k.noetig_n)} W Normleistung` : ""]);
  }
  const abgl = [[fett(`Hydraulischer Abgleich (Verfahren B), Vorlauf ${a.vorlauf} °C, Δp Ventil ${a.dp_ventil_mbar} mbar`)], [],
    [fett("Raum"), fett("Heizfläche"), fett("Ventil"), fett("Leistung W"), fett("Rücklauf °C"), fett("Spreizung K"), fett("Volumenstrom l/h"), fett("kv m³/h"), fett("Einstellung")]];
  for (const r of c.raeume) for (const k of r.koerper)
    abgl.push([r.name, name(k), k.ventil || a.ventil || "", W(k.anteil || 0), k.ruecklauf != null ? F(k.ruecklauf) : "", k.spreizung != null ? F(k.spreizung) : "", k.lh ? W(k.lh) : "", k.kv != null ? { v: Math.round(k.kv * 1000) / 1000, format: "0.000" } : "", k.einstellung || ""]);
  abgl.push([], [fett("Pumpe")], ["Gesamtvolumenstrom l/h", W(g.volumenstrom)], ["Strang hin + zurück m", g.strang_m, g.strang_geschaetzt ? "geschätzt" : ""],
    ["Förderhöhe mbar", W(g.dp_gesamt_mbar)], ["Förderhöhe m", F(g.foerderhoehe_m)], [], [fett("Hinweise")], ...c.hinweise.map((h) => [h.raum || "", h.text]));
  return [{ name: "Heizkörper", zeilen: check, breiten: [22, 26, 9, 11, 13, 13, 10, 14, 11, 20] },
    { name: "Abgleich", zeilen: abgl, breiten: [22, 26, 20, 11, 12, 12, 15, 10, 14] }];
}
