// =====================================================================
//  Heizlast – Grundriss auslesen mit einem KOSTENLOSEN Bildmodell
//  (Cloudflare Workers AI, z. B. Llama 4 Scout). Test-Variante zu Claude.
//
//  Unterschiede zu Claude:
//  - Workers AI liest nur Bilder (PNG/JPG), keine PDFs. PDFs werden im
//    Browser in Bilder umgewandelt; im Agenten (ohne Browser) werden
//    eingebettete Scans aus dem PDF gezogen (pdfBilder).
//  - Ein Aufruf je Bild (Geschoss), danach zusammengeführt.
//  - Das Ergebnis wird in dieselbe Form gebracht wie bei Claude, damit
//    Prüfansicht und Rechenkern unverändert bleiben.
//  - Kostet nur Neuronen aus dem Tageskontingent (10.000/Tag frei, geteilt
//    mit Anfragen-Prüfung und KI-Noten).
// =====================================================================

import { ANWEISUNG } from "./erfassen.js";

export const FREIE_MODELLE = {
  "@cf/meta/llama-4-scout-17b-16e-instruct": "Llama 4 Scout (kostenlos)",
  "@cf/mistralai/mistral-small-3.1-24b-instruct": "Mistral Small 3.1 (kostenlos)",
  "@cf/qwen/qwen3.8-27b": "Qwen 3.8 27B (kostenlos)",
};
export const FREI_STANDARD = "@cf/meta/llama-4-scout-17b-16e-instruct";

const NUTZUNG = ["wohnen", "schlafen", "kind", "kueche", "essen", "arbeiten", "flur", "bad", "dusche", "wc",
  "hauswirtschaft", "treppenhaus", "nebenraum", "sonstiges"];
const LAGE = ["keller", "erdgeschoss", "obergeschoss", "dachgeschoss", "unbekannt"];
const RICHTUNG = ["N", "NO", "O", "SO", "S", "SW", "W", "NW", "unbekannt"];
const NACHBAR = ["raum", "treppenhaus_unbeheizt", "unbeheizt", "nachbarwohnung", "nachbargebaeude"];

// Einfache Vorlage statt großem Schema: kleine Modelle halten sich daran besser.
const VORLAGE = `Antworte NUR mit JSON in genau dieser Form (keine Erklärung, kein Markdown):
{
 "massstab": "1:100" oder null,
 "nordpfeil": true/false,
 "geschoss": {"name": "Erdgeschoss", "lage": "keller|erdgeschoss|obergeschoss|dachgeschoss|unbekannt", "raumhoehe": 2.5 oder null},
 "raeume": [
  {"name": "Küche", "nutzung": "${NUTZUNG.join("|")}", "beheizt": true,
   "flaeche": 11.2, "laenge": 3.5, "breite": 3.2, "hoehe": 2.5,
   "aussenwaende": [{"richtung": "N|NO|O|SO|S|SW|W|NW|unbekannt", "laenge": 3.5,
      "fenster": [{"breite": 1.26, "hoehe": 1.385, "anzahl": 1}],
      "tueren": [{"breite": 1.01, "hoehe": 2.135, "anzahl": 1}]}],
   "nachbarn": [{"art": "${NACHBAR.join("|")}", "raum_name": "Flur", "wandlaenge": 3.2}],
   "unsicher": null}
 ],
 "unklarheiten": ["..."]
}
Zahlen in Metern mit Punkt. Unlesbares: null. Jedes Fenster genau einmal, bei dem Raum, in dem es liegt.`;

// Ein Bild auslesen. ai(modell, eingabe) → result (Workers-AI-Bindung oder REST).
export async function bildAuslesen(ai, modell, bild, vorgaben = {}) {
  const zusatz = [
    vorgaben.baujahr ? `Baujahr: ${vorgaben.baujahr}` : "",
    vorgaben.hinweis ? `Hinweis vom Planer: ${vorgaben.hinweis}` : "",
  ].filter(Boolean).join("\n");
  const eingabe = {
    messages: [
      { role: "system", content: ANWEISUNG + "\n\n" + VORLAGE },
      { role: "user", content: [
        { type: "text", text: `Lies diesen Grundriss aus (${bild.name}).${zusatz ? "\n" + zusatz : ""}` },
        { type: "image_url", image_url: { url: `data:${bild.typ};base64,${bild.daten}` } },
      ] },
    ],
    max_tokens: 6000,
    temperature: 0.1,
  };
  const r = await ai(modell, eingabe);
  const text = antwortText(r);
  const daten = jsonFinden(text);
  if (!daten) throw new Error(`${FREIE_MODELLE[modell] || modell}: Antwort war kein lesbares JSON.`);
  return { daten, verbrauch: r && r.usage ? r.usage : null };
}

export function antwortText(r) {
  if (r == null) return "";
  if (typeof r === "string") return r;
  if (typeof r.response === "string") return r.response;
  if (r.response && typeof r.response === "object") return JSON.stringify(r.response);
  const c = r.choices && r.choices[0] && r.choices[0].message;
  if (c) return typeof c.content === "string" ? c.content : JSON.stringify(c.content);
  return JSON.stringify(r);
}

// Erstes vollständiges JSON-Objekt aus einem Text holen (auch aus ```json … ```)
export function jsonFinden(text) {
  if (!text) return null;
  const t = String(text).replace(/<think>[\s\S]*?<\/think>/g, "");
  const start = t.indexOf("{");
  if (start < 0) return null;
  let tiefe = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === "{") tiefe++;
    else if (ch === "}" && --tiefe === 0) {
      try { return JSON.parse(t.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

// ---------------------------------------------------------------------
//  Antworten in die Claude-Form (ERFASSUNG_SCHEMA) bringen
// ---------------------------------------------------------------------
const zahl = (x) => {
  if (x == null || x === "") return null;
  const n = typeof x === "number" ? x : Number(String(x).replace(/[^\d,.-]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const aus = (liste, x, ersatz) => (liste.includes(x) ? x : ersatz);
const richtung = (x) => {
  const s = String(x || "").toUpperCase().replace("OST", "O").replace("WEST", "W").replace("NORD", "N").replace("SÜD", "S").replace("SUED", "S").replace("E", "O");
  return aus(RICHTUNG, s, "unbekannt");
};
const oeffnung = (f) => ({
  breite: zahl(f && f.breite), hoehe: zahl(f && f.hoehe), anzahl: Math.max(1, Math.round(Number(f && f.anzahl) || 1)),
  beschriftung: f && f.breite && f.hoehe ? `${f.breite}/${f.hoehe}` : null,
  quelle: "bemassung", unsicher: null,
});

export function zusammenfuehren(antworten, modell) {
  const geschosse = [];
  let massstab = null, nordpfeil = false;
  const unklar = [];
  for (const { daten: d, name } of antworten) {
    massstab = massstab || (typeof d.massstab === "string" ? d.massstab : null);
    nordpfeil = nordpfeil || !!(d.nordpfeil ?? d.nordpfeil_vorhanden);
    // Manche Modelle liefern schon die Claude-Form mit "geschosse"
    const teile = Array.isArray(d.geschosse) ? d.geschosse : [{ ...(d.geschoss || {}), raeume: d.raeume || [] }];
    for (const g of teile) {
      geschosse.push({
        name: String(g.name || name || "Geschoss"),
        lage: aus(LAGE, String(g.lage || "").toLowerCase(), "unbekannt"),
        raumhoehe: zahl(g.raumhoehe),
        raeume: (g.raeume || []).filter((r) => r && r.name).map((r) => {
          const laenge = zahl(r.laenge), breite = zahl(r.breite);
          return {
            nummer: r.nummer ? String(r.nummer) : null,
            name: String(r.name),
            nutzung: aus(NUTZUNG, String(r.nutzung || "").toLowerCase(), "sonstiges"),
            beheizt: r.beheizt !== false,
            flaeche_plan: zahl(r.flaeche ?? r.flaeche_plan),
            laenge, breite, hoehe: zahl(r.hoehe),
            rechteckig: r.rechteckig !== false,
            aussenwaende: (r.aussenwaende || []).map((w) => ({
              richtung: richtung(w.richtung),
              laenge: zahl(w.laenge),
              laenge_quelle: "bemassung",
              fenster: (w.fenster || []).map(oeffnung),
              tueren: (w.tueren || []).map(oeffnung),
            })),
            nachbarn: (r.nachbarn || []).map((n) => ({
              art: aus(NACHBAR, String(n.art || ""), "raum"),
              raum_name: n.raum_name ? String(n.raum_name) : null,
              wandlaenge: zahl(n.wandlaenge),
            })),
            dachschraege: !!r.dachschraege,
            unsicher: r.unsicher ? String(r.unsicher) : null,
          };
        }),
      });
    }
    for (const u of d.unklarheiten || []) if (u) unklar.push(String(u));
  }
  return {
    massstab, nordpfeil_vorhanden: nordpfeil,
    plan_hinweise: `Ausgelesen mit ${FREIE_MODELLE[modell] || modell}. Kostenloses Modell: alle Werte besonders sorgfältig prüfen.`,
    geschosse, unklarheiten: unklar,
  };
}

// ---------------------------------------------------------------------
//  PDF: eingebettete Bilder (Scans, Fotos) herausziehen. Vektor-PDFs
//  (direkt aus dem CAD) haben keine; die wandelt der Browser um.
// ---------------------------------------------------------------------
export function pdfBilder(b64, min = 600) {
  const bin = atob(b64);
  const bilder = [];
  let pos = 0;
  while ((pos = bin.indexOf("/DCTDecode", pos)) >= 0) {
    const dictStart = bin.lastIndexOf("<<", pos);
    const s = bin.indexOf("stream", pos);
    if (dictStart < 0 || s < 0) break;
    const dict = bin.slice(dictStart, s);
    const w = Number((dict.match(/\/Width\s+(\d+)/) || [])[1] || 0);
    const h = Number((dict.match(/\/Height\s+(\d+)/) || [])[1] || 0);
    let a = s + 6;
    if (bin[a] === "\r") a++;
    if (bin[a] === "\n") a++;
    const e = bin.indexOf("endstream", a);
    if (e < 0) break;
    if (Math.max(w, h) >= min) {
      let ende = e;
      while (ende > a && (bin[ende - 1] === "\n" || bin[ende - 1] === "\r")) ende--;
      bilder.push({ typ: "image/jpeg", daten: btoa(bin.slice(a, ende)), breite: w, hoehe: h });
    }
    pos = e;
  }
  return bilder;
}

// Dateien vorbereiten: Bilder direkt, PDFs → eingebettete Bilder
export function bilderAusDateien(dateien) {
  const bilder = [];
  const ohne = [];
  for (const d of dateien) {
    if (/^image\/(png|jpeg|webp|gif)$/.test(d.typ)) bilder.push({ name: d.name, typ: d.typ, daten: d.daten });
    else if (d.typ === "application/pdf") {
      const b = pdfBilder(d.daten);
      if (!b.length) ohne.push(d.name);
      b.slice(0, 6).forEach((x, i) => bilder.push({ name: `${d.name} – Bild ${i + 1}`, typ: x.typ, daten: x.daten }));
    }
  }
  return { bilder, ohne };
}

// Hauptfunktion (gleiche Rückgabe wie grundrissAuslesen bei Claude)
export async function grundrissAuslesenFrei(ai, modell, dateien, vorgaben = {}) {
  modell = FREIE_MODELLE[modell] ? modell : FREI_STANDARD;
  const { bilder, ohne } = bilderAusDateien(dateien);
  if (!bilder.length) {
    const e = new Error(ohne.length
      ? `Das kostenlose Modell liest keine PDF-Zeichnungen direkt. Bitte das Projekt in der Web-App öffnen und dort „Mit KI auslesen“ drücken: der Browser wandelt die PDF dann in Bilder um.`
      : "Keine lesbaren Pläne (PNG, JPG oder PDF).");
    e.code = "pdf_umwandeln";
    throw e;
  }
  const antworten = [];
  const verbrauch = { prompt_tokens: 0, completion_tokens: 0 };
  for (const b of bilder.slice(0, 6)) {
    const r = await bildAuslesen(ai, modell, b, vorgaben);
    antworten.push({ daten: r.daten, name: b.name });
    if (r.verbrauch) {
      verbrauch.prompt_tokens += r.verbrauch.prompt_tokens || 0;
      verbrauch.completion_tokens += r.verbrauch.completion_tokens || 0;
    }
  }
  const daten = zusammenfuehren(antworten, modell);
  if (ohne.length) daten.unklarheiten.push(`Nicht gelesen (Vektor-PDF): ${ohne.join(", ")}`);
  return { daten, modell, verbrauch };
}
