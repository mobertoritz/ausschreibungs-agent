// =====================================================================
//  Infoliste zum Angebot: Was braucht Mo vom Kunden, um den Auftrag zu bearbeiten?
//
//  Geht mit jedem Angebot mit, in der Mail und/oder als eigener Abschnitt im PDF.
//  - Je Website eine Liste (heizlast-profi.de / BIM und CAD), in Projekte → Einstellungen anpassbar
//    und ganz abschaltbar. Bei BIM und CAD gelten nur die Punkte zur angebotenen Leistung
//    (Präfix „Entwässerung:“, „Lüftung:“, „TGA:“, „BIM:“, wie bei den Anfrage-Regeln).
//  - Was der Kunde schon geliefert hat (Anfrage-Mail, Antworten auf die Grundinfo-Abfrage,
//    Anhänge, Uploads über den Kunden-Link), wird nicht noch einmal abgefragt.
//  - Mo kann die Liste je Angebot ändern oder für ein Angebot abschalten (angebot.infoliste).
//  Fester Code, ohne KI. Gesendet wird nur, wenn Mo das Angebot sendet.
// =====================================================================
import { GRUNDINFOS, grundinfosPruefen } from "./grundinfos.js";
import { STANDARD_REGELN_BIM, unterlagenErkennen, angabenErgaenzen } from "./anfragen.js";

export const WO = ["beides", "mail", "pdf"];

// Die Listen selbst erst beim Aufruf holen (anfragen.js und vorgaenge.js laden sich gegenseitig)
export const standardListe = (k) => (k === "bim" ? STANDARD_REGELN_BIM.pflicht : GRUNDINFOS.map((g) => g.frage)).slice();
export const STANDARD_INFOLISTE = {
  aus: false,
  wo: "beides",
  titel: "Was ich für die Bearbeitung von Ihnen brauche",
  einleitung: "Damit ich nach Ihrer Beauftragung gleich loslegen kann, brauche ich noch folgende Angaben und Unterlagen:",
  schluss: "Am einfachsten schicken Sie alles als Antwort auf meine Mail. Was Sie nicht wissen, ist kein Problem: Dann treffe ich begründete Annahmen.",
};

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const einst = async (env, k) => { const r = await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel=?").bind(k).first(); return r ? r.wert : ""; };
const zeilenSauber = (l, max = 40) => (Array.isArray(l) ? l : String(l || "").split("\n"))
  .map((x) => String(x || "").replace(/^\s*(?:[-–•*☐]|\d{1,2}[.)])\s*/, "").trim().slice(0, 300)).filter(Boolean).slice(0, max);

export async function infolisteEinstellungen(env) {
  const g = js(await einst(env, "infoliste"), {});
  const e = { ...STANDARD_INFOLISTE, ...g };
  for (const k of ["heizlast", "bim"]) e[k] = Array.isArray(g[k]) && g[k].length ? zeilenSauber(g[k]) : standardListe(k);
  e.aus = !!e.aus;
  if (!WO.includes(e.wo)) e.wo = "beides";
  for (const k of ["titel", "einleitung", "schluss"]) if (!String(e[k] || "").trim()) e[k] = STANDARD_INFOLISTE[k];
  return e;
}

export function infolisteSauber(b = {}) {
  const e = {};
  if ("aus" in b) e.aus = !!b.aus;
  if ("wo" in b) e.wo = WO.includes(b.wo) ? b.wo : "beides";
  for (const k of ["titel", "einleitung", "schluss"]) if (k in b) e[k] = String(b[k] ?? "").trim().slice(0, 600);
  for (const k of ["heizlast", "bim"]) if (k in b) e[k] = zeilenSauber(b[k]);
  return e;
}

export async function infolisteSpeichern(env, body) {
  const alt = js(await einst(env, "infoliste"), {});
  const neu = { ...alt, ...infolisteSauber(body) };
  // „Standard wiederherstellen“: leere Liste = Standardliste
  for (const k of ["heizlast", "bim"]) if (Array.isArray(neu[k]) && !neu[k].length) delete neu[k];
  await env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind("infoliste", JSON.stringify(neu)).run();
  return infolisteEinstellungen(env);
}

// Je Angebot: { aus: true } oder { punkte: [...] } (eigene Liste), null = Standard
export function angebotInfolisteSauber(x) {
  if (x == null || typeof x !== "object") return null;
  const f = {};
  if (x.aus) f.aus = true;
  if (Array.isArray(x.punkte)) f.punkte = zeilenSauber(x.punkte);
  return Object.keys(f).length ? f : null;
}

// ---------------------------------------------------------------------
//  BIM und CAD: welche Leistung steckt im Angebot?
// ---------------------------------------------------------------------
const BEREICHE = [
  ["entwässerung", /entwässer|entwaesser|kanal|regenwasser|schmutzwasser|1986|versicker|überflutung|ueberflutung/i],
  ["lüftung", /lüftungskonzept|lueftungskonzept|1946|wohnraumlüftung|lüftungsanlage|feuchteschutz/i],
  ["bim", /bim-daten|\bbim\b|\bifc\b|revit|attribut|\baia\b|merkmal|modellpr|ortskennz|\boks\b/i],
  ["tga", /\btga\b|hoai|\blph\b|leistungsphase|anlagengruppe|sanitär|sanitaer|heizungsplanung/i],
];
export function bereicheAus(text) {
  return BEREICHE.filter(([, re]) => re.test(text)).map(([k]) => k);
}
const PRAEFIX = /^(TGA|BIM|Entwässerung|Entwaesserung|Lüftung|Lueftung)\s*:\s*/i;
const praefix = (z) => { const m = String(z).match(PRAEFIX); return m ? m[1].toLowerCase().replace("ae", "ä").replace("ue", "ü") : ""; };
export const ohnePraefix = (z) => String(z).replace(PRAEFIX, "").trim();

export function bimPunkteWaehlen(liste, text) {
  const b = bereicheAus(text);
  if (!b.length) return liste;
  const l = liste.filter((z) => { const p = praefix(z); return !p || b.includes(p); });
  return l.length ? l : liste;
}

// ---------------------------------------------------------------------
//  Heizlast: Zeile der Liste → Frage der Grundinfo-Abfrage (auch bei eigenen Texten)
// ---------------------------------------------------------------------
const OHNE_WORT = { adresse: /adresse|anschrift|postleitzahl|\bplz\b/i, baujahr: /baujahr/i, flaeche: /wohnfläche|wohnflaeche|fläche|flaeche|\bm²/i };
export function grundinfoFuer(zeile) {
  const z = String(zeile || "").trim();
  const g = GRUNDINFOS.find((x) => x.frage === z) || GRUNDINFOS.find((x) => z.toLowerCase().startsWith(x.name.toLowerCase()));
  if (g) return g.id;
  // Reihenfolge wichtig: zuerst die engen Begriffe, damit „Heizkörper“ nicht als „Heizung“ zählt
  for (const id of ["plaene", "fotos", "energieausweis", "heizflaechen", "fenster", "keller", "dach", "waende", "geschosse", "gebaeude", "heizung"]) {
    const x = GRUNDINFOS.find((g2) => g2.id === id);
    if (x && x.wort && x.wort.test(z)) return id;
  }
  for (const [id, re] of Object.entries(OHNE_WORT)) if (re.test(z)) return id;
  return "";
}

// ---------------------------------------------------------------------
//  Was hat der Kunde schon geliefert?
// ---------------------------------------------------------------------
async function gelieferteDaten(env, v) {
  const mails = [], dateien = [];
  const ids = new Set();
  const mailDazu = (m) => {
    if (!m || ids.has(m.id)) return;
    ids.add(m.id);
    mails.push({ id: m.id, text: String(m.text || ""), eingang: m.eingang || "", pruefung: js(m.pruefung, {}) });
    for (const a of js(m.anhaenge, [])) dateien.push(String((a && a.name) || a || ""));
  };
  let anfrage = null;
  if (v.anfrage_id) {
    anfrage = await env.DB.prepare("SELECT id, text, eingang, anhaenge, pruefung, projekt_id FROM anfragen WHERE id=?").bind(v.anfrage_id).first().catch(() => null);
    if (anfrage) mailDazu(anfrage);
  }
  // Heizlast-Projekt zum Angebot (verknüpft, über die Anfrage oder über die Grundinfo-Abfrage an dieselbe Adresse)
  const mail = String((v.kunde && v.kunde.mail) || "").trim().toLowerCase();
  const pids = new Set();
  const q = async (sql, ...a) => ((await env.DB.prepare(sql).bind(...a).all().catch(() => ({ results: [] }))).results || []);
  for (const r of await q("SELECT id FROM heizlast_projekte WHERE vorgang_id=?", v.id)) pids.add(r.id);
  if (v.anfrage_id) for (const r of await q("SELECT id FROM heizlast_projekte WHERE anfrage_id=?", v.anfrage_id)) pids.add(r.id);
  if (anfrage && anfrage.projekt_id) pids.add(anfrage.projekt_id);
  if (mail) for (const r of await q("SELECT id FROM heizlast_projekte WHERE lower(kunde_mail)=? AND json_extract(daten,'$.agent.grundinfos') IS NOT NULL", mail)) pids.add(r.id);
  for (const pid of pids) {
    for (const m of await q("SELECT id, text, eingang, anhaenge, pruefung FROM anfragen WHERE projekt_id=? AND quelle<>'agent' AND status<>'Aussortiert'", pid)) mailDazu(m);
    for (const d of await q("SELECT name FROM heizlast_dateien WHERE projekt_id=?", pid)) dateien.push(d.name);
    for (const d of await q("SELECT name FROM agent_anhaenge WHERE projekt_id=? AND status<>'übersprungen'", pid)) dateien.push(d.name);
  }
  // Antworten an dieselbe Adresse nach der Anfrage (Kunde hat neu geschrieben statt zu antworten)
  if (mail) {
    const seit = (anfrage && anfrage.eingang) || "";
    if (seit) for (const m of await q("SELECT id, text, eingang, anhaenge, pruefung FROM anfragen WHERE lower(von_mail)=? AND quelle IN ('mail','manuell') AND eingang>=? AND status<>'Aussortiert' LIMIT 20", mail, seit)) mailDazu(m);
  }
  return { mails, dateien: [...new Set(dateien.filter(Boolean))] };
}

// Kern (ohne Datenbank, gut testbar): Liste + Geliefertes → Punkte mit „schon da“
export function infolistePruefen({ marke, liste, mails = [], dateien = [] }) {
  if (marke !== "bim") {
    const stand = grundinfosPruefen(mails, dateien);
    const alles = mails.map((m) => m.text).join("\n");
    return liste.map((text) => {
      const id = grundinfoFuer(text);
      const p = id && stand.punkte.find((x) => x.id === id);
      let schon = !!p && (p.status === "da" || p.status === "unbekannt");
      // Lieber einmal zu viel fragen: „Erdgeschoss“ in einem Satz über Pläne ist noch keine Angabe zu Geschossen und Raumhöhe
      if (schon && id === "geschosse" && p.status === "da" && !/raumh(?:ö|oe)he|deckenh(?:ö|oe)he|\b[23][,.]\d{1,2}\s?m\b|beheizt|geschoss(?:e)?\s*:/i.test(alles)) schon = false;
      const wert = !schon ? "" : p.status === "unbekannt" ? "Kunde weiß es nicht, Annahme" : p.wert.length > 50 ? "in der Mail" : p.wert;
      return { text, schon, wert };
    });
  }
  const text = mails.map((m) => m.text).join("\n");
  const angaben = angabenErgaenzen({}, text);
  // Was die KI-Prüfung der Anfrage schon als vorhanden erkannt hat
  const kiDa = new Set();
  for (const m of mails) for (const u of (m.pruefung && m.pruefung.unterlagen) || []) if (u && u.status === "vorhanden") kiDa.add(ohnePraefix(u.name).toLowerCase());
  const erkannt = unterlagenErkennen({ text, anhaenge: dateien }, liste, angaben);
  return liste.map((z, i) => {
    const t = ohnePraefix(z);
    const schon = kiDa.has(t.toLowerCase()) || (erkannt[i] && erkannt[i].status === "vorhanden" && mails.length > 0);
    return { text: t, schon, wert: schon ? (kiDa.has(t.toLowerCase()) ? "laut Anfrage vorhanden" : erkannt[i].quelle === "anhang" ? "als Anhang da" : "steht in der Anfrage") : "" };
  });
}

// Liste für ein Angebot. Ergebnis: { aus, grund, eigene, wo, titel, einleitung, schluss, punkte:[{text, schon, wert, an}], offen:[text] }
export async function infolisteFuer(env, v) {
  const e = await infolisteEinstellungen(env);
  const a = v.angebot || {};
  const eigen = a.infoliste && typeof a.infoliste === "object" ? a.infoliste : null;
  const basis = { wo: e.wo, titel: e.titel, einleitung: e.einleitung, schluss: e.schluss, eigene: !!(eigen && eigen.punkte), global_aus: e.aus };
  if (e.aus) return { ...basis, aus: true, grund: "In Projekte → Einstellungen abgeschaltet.", punkte: [], offen: [] };
  const marke = v.marke === "bim" ? "bim" : "heizlast";
  let liste = e[marke];
  if (marke === "bim") {
    const t = [v.titel, a.betreff, ...(a.positionen || []).map((p) => p.text)].join(" \n");
    liste = bimPunkteWaehlen(liste, t);
  }
  const geliefert = await gelieferteDaten(env, v).catch(() => ({ mails: [], dateien: [] }));
  let punkte = infolistePruefen({ marke, liste, ...geliefert }).map((p) => ({ ...p, an: !p.schon }));
  if (eigen && eigen.punkte) {
    // Mos eigene Liste für dieses Angebot gilt; die übrigen Standardpunkte bleiben abgehakt zur Auswahl
    const an = new Set(eigen.punkte);
    const ausStandard = punkte.filter((p) => !an.has(p.text)).map((p) => ({ ...p, an: false }));
    punkte = [...eigen.punkte.map((t) => ({ ...(punkte.find((p) => p.text === t) || { text: t, schon: false, wert: "" }), an: true })), ...ausStandard];
  }
  const aus = !!(eigen && eigen.aus);
  return { ...basis, aus, grund: aus ? "Für dieses Angebot abgeschaltet." : "", punkte, offen: aus ? [] : punkte.filter((p) => p.an).map((p) => p.text) };
}

// Absatz für die Angebots-Mail ("" = nichts einfügen)
export function infolisteMailAbsatz(l) {
  if (!l || l.aus || !l.offen.length) return "";
  if (l.wo === "pdf") return `Im Angebot finden Sie auf der letzten Seite eine kurze Liste, was ich für die Bearbeitung noch von Ihnen brauche.`;
  // Ist alles Nötige da, klingt „brauche ich noch“ falsch: Es fehlt ja nichts mehr
  if (l.offen.every((t) => /^(?:falls\s+vorhanden|wenn\s+m(?:ö|oe)glich)/i.test(t))) return `Ich habe alles, was ich zum Start brauche. Wenn Sie es zur Hand haben, hilft mir zusätzlich:\n${l.offen.map((t) => "- " + t).join("\n")}`;
  return `${l.einleitung}\n${l.offen.map((t) => "- " + t).join("\n")}\n${l.schluss}`;
}

// Abschnitt für das PDF (null = keiner)
export function infolistePdf(l) {
  if (!l || l.aus || !l.offen.length || l.wo === "mail") return null;
  return { titel: l.titel, einleitung: l.einleitung, punkte: l.offen, schluss: l.schluss };
}
