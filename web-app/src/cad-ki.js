// =====================================================================
//  CAD – Grundriss-Bild mit Claude ablesen (nur auf Knopfdruck)
//
//  Wände, Maßstab und Flächen bestimmt der feste Code im Browser
//  (public/cad/einlesen/). Die KI ergänzt nur, was fester Code nicht kann:
//  Texte in gescannten Plänen lesen, Tür und Fenster unterscheiden, schräge
//  oder fehlende Wände zeigen. Alles kommt mit Bildpunkten zurück und wird
//  hier streng geprüft: Was nicht passt, fällt weg und wird gezählt.
//
//  POST /api/cad-ki/lesen { bild: Base64, typ, breite, hoehe }
//  GET  /api/cad-ki       { bereit, modell }
//  Ohne Schlüssel ANTHROPIC_API_KEY läuft das Einlesen ohne KI weiter.
// =====================================================================
import Anthropic from "@anthropic-ai/sdk";
import { MODELL, kostenDollar, fehlerText } from "./heizlast/erfassen.js";
import { NutzerFehler } from "./fehler.js";
import { passtInsBild } from "../public/cad/einlesen/ki.js";

const oderNull = (type) => ({ anyOf: [{ type }, { type: "null" }] });
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const liste = (properties) => ({ type: "array", items: obj(properties) });
const px = { type: "number" };

export const CAD_KI_SCHEMA = obj({
  massstab: oderNull("string"),
  raeume: liste({ name: { type: "string" }, x: px, y: px, flaeche_m2: oderNull("number"), hoehe_m: oderNull("number") }),
  masse: liste({ text: { type: "string" }, meter: { type: "number" }, x1: px, y1: px, x2: px, y2: px }),
  oeffnungen: liste({ art: { type: "string", enum: ["fenster", "tuer", "durchgang"] }, x: px, y: px, breite_m: oderNull("number"), hoehe_m: oderNull("number"), bruestung_m: oderNull("number") }),
  fehlende_waende: liste({ x1: px, y1: px, x2: px, y2: px, dicke_m: oderNull("number") }),
  hinweise: { type: "array", items: { type: "string" } },
});

export const CAD_KI_ANWEISUNG = `Du liest einen deutschen Grundriss als Bild ab. Ein fester Rechenweg hat die geraden Wände schon gefunden, du lieferst die Beschriftungen und das, was er nicht kann.

Alle Orte sind absolute Bildpunkte des gesendeten Bildes: Ursprung oben links, x nach rechts, y nach unten. Keine Prozentwerte, keine Werte von 0 bis 1000.

- raeume: jeder beschriftete Raum mit Name, dem Punkt in der Mitte seines Raumstempels, gedruckter Fläche in m² und lichter Höhe (LH, RH). Treppenhaus und Schacht gehören dazu. Unbeschriftete Räume lässt du weg.
- masse: bis zu 12 gut lesbare Maße aus den Maßketten, am besten die längsten. x1/y1 und x2/y2 sind die beiden Endpunkte der Maßlinie, die zu genau dieser Zahl gehört. meter ist der Wert in Metern: "3,76⁵" ist 3.765, "24" in einer Maßkette ist 0.24.
- oeffnungen: Fenster, Türen und offene Durchgänge mit dem Mittelpunkt der Öffnung in der Wand. "1,26/1,385" bedeutet Breite/Höhe in Metern, BRH ist die Brüstungshöhe.
- fehlende_waende: nur schräge oder sehr schlecht lesbare Wände, als Mittellinie von Ende zu Ende. Gerade, gut sichtbare Wände lässt du weg.
- massstab: gedruckte Angabe wie "1:100", sonst null.
- hinweise: kurze deutsche Sätze zu Stellen, die unlesbar oder widersprüchlich sind.

Was du nicht sicher lesen kannst, ist null oder fehlt. Erfinde nichts und rechne nichts aus.`;

const fehler = (text, status, code) => Object.assign(new NutzerFehler(text, status), code ? { code } : {});
const MAX_BASE64 = 7_000_000; // rund 5 MB Bild

export function bildPruefen(b) {
  if (!b || typeof b.bild !== "string" || !/^image\/(png|jpeg)$/.test(b.typ || "")) throw fehler("Es fehlt das Bild des Plans (PNG oder JPG).");
  if (b.bild.length > MAX_BASE64) throw fehler("Das Bild ist zu groß. Bitte nur den Grundriss ohne Rand auswählen.", 413);
  if (!/^[A-Za-z0-9+/]+=*$/.test(b.bild.slice(0, 200))) throw fehler("Das Bild ist beschädigt. Bitte die Datei neu öffnen.");
  const breite = Number(b.breite), hoehe = Number(b.hoehe);
  if (!Number.isInteger(breite) || !Number.isInteger(hoehe) || breite < 100 || hoehe < 100) throw fehler("Die Bildgröße fehlt.");
  // Größere Bilder verkleinert Claude selbst. Dann stimmen die Bildpunkte nicht mehr.
  if (!passtInsBild(breite, hoehe)) throw fehler("Das Bild ist zu groß für die KI. Bitte die Datei neu öffnen.", 413);
  return { bild: b.bild, typ: b.typ, breite, hoehe };
}

export async function planBildLesen(env, eingabe, client) {
  const b = bildPruefen(eingabe);
  if (!client) {
    if (!env.ANTHROPIC_API_KEY) throw fehler("Noch kein Claude-Schlüssel hinterlegt. Der Plan wird ohne KI eingelesen. Raumnamen und unklare Stellen bitte von Hand ergänzen.", 409, "kein_schluessel");
    client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  }
  const anfrage = {
    model: MODELL, max_tokens: 32000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: CAD_KI_SCHEMA } },
    system: CAD_KI_ANWEISUNG,
    messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: b.typ, data: b.bild } },
      { type: "text", text: `Das Bild ist ${b.breite} Bildpunkte breit und ${b.hoehe} Bildpunkte hoch. Lies den Grundriss ab.` },
    ] }],
  };
  const verbrauch = { input_tokens: 0, output_tokens: 0 };
  let grund = "", modell = MODELL;
  // Auch ein Fehlversuch kann Geld gekostet haben: kosten hängt am Fehler (0 = nichts verbraucht, null = Preis unbekannt)
  const mitKosten = (e) => Object.assign(e, { kosten: verbrauch.input_tokens || verbrauch.output_tokens ? kostenDollar(modell, verbrauch) : 0 });
  for (let versuch = 0; versuch < 2; versuch++) { // passt die Antwort nicht zum festen Format: genau einmal neu
    let a;
    try { a = await client.beta.messages.stream(anfrage).finalMessage(); } catch (e) { throw mitKosten(Object.assign(new NutzerFehler(fehlerText(e), 502), { cause: e })); }
    modell = a.model || modell;
    for (const k of ["input_tokens", "output_tokens"]) verbrauch[k] += (a.usage && a.usage[k]) || 0;
    if (a.stop_reason === "refusal") throw mitKosten(fehler("Claude hat diesen Plan nicht ausgewertet. Bitte Namen und Maße von Hand ergänzen.", 422));
    if (a.stop_reason === "max_tokens") throw mitKosten(fehler("Der Plan hat zu viele Beschriftungen für einen Durchgang. Bitte nur ein Geschoss auswählen.", 422));
    if (a.stop_reason === "schema_enforcement_failed") { grund = "Format"; continue; }
    let roh;
    try { roh = JSON.parse((a.content || []).filter((x) => x.type === "text").map((x) => x.text).join("")); } catch (e) { grund = "JSON"; continue; }
    const daten = antwortPruefen(roh, b.breite, b.hoehe);
    if (!daten) { grund = "Inhalt"; continue; }
    return { ...daten, modell, verbrauch, kosten: kostenDollar(modell, verbrauch) };
  }
  throw mitKosten(Object.assign(fehler("Claude hat zweimal keine brauchbare Antwort geliefert. Der Plan bleibt, wie er ohne KI erkannt wurde.", 502), { grund }));
}

// Antwort der KI prüfen: nur Orte im Bild und mögliche Maße übernehmen. null = unbrauchbar
export function antwortPruefen(roh, breite, hoehe) {
  if (!roh || typeof roh !== "object" || Array.isArray(roh)) return null;
  const teile = ["raeume", "masse", "oeffnungen", "fehlende_waende"];
  if (!teile.some((k) => Array.isArray(roh[k]))) return null;
  let verworfen = 0;
  const imBild = (x, y) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x <= breite && y <= hoehe;
  const zahl = (z, von, bis) => (typeof z === "number" && z >= von && z <= bis ? z : null);
  const text = (t, n) => (typeof t === "string" ? t.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
  const nimm = (k, max, fn) => { const aus = []; for (const e of Array.isArray(roh[k]) ? roh[k].slice(0, max) : []) { const x = e && typeof e === "object" ? fn(e) : null; if (x) aus.push(x); else verworfen++; } return aus; };
  const strecke = (e) => imBild(e.x1, e.y1) && imBild(e.x2, e.y2) && Math.hypot(e.x2 - e.x1, e.y2 - e.y1) > 8;
  const ma = text(roh.massstab, 20).match(/1\s*:\s*(\d{1,4})/);
  const d = {
    massstab: ma ? Number(ma[1]) : null,
    raeume: nimm("raeume", 200, (e) => { const name = text(e.name, 60); return name && imBild(e.x, e.y) ? { name, x: e.x, y: e.y, flaeche_m2: zahl(e.flaeche_m2, 0.3, 5000), hoehe_m: zahl(e.hoehe_m, 1.5, 12) } : null; }),
    masse: nimm("masse", 40, (e) => (strecke(e) && zahl(e.meter, 0.1, 200) ? { text: text(e.text, 20), meter: e.meter, x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 } : null)),
    oeffnungen: nimm("oeffnungen", 400, (e) => (["fenster", "tuer", "durchgang"].includes(e.art) && imBild(e.x, e.y) ? { art: e.art, x: e.x, y: e.y, breite_m: zahl(e.breite_m, 0.3, 12), hoehe_m: zahl(e.hoehe_m, 0.3, 6), bruestung_m: zahl(e.bruestung_m, 0, 3) } : null)),
    fehlende_waende: nimm("fehlende_waende", 60, (e) => (strecke(e) ? { x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, dicke_m: zahl(e.dicke_m, 0.05, 1.2) } : null)),
    hinweise: (Array.isArray(roh.hinweise) ? roh.hinweise : []).map((t) => text(t, 300)).filter(Boolean).slice(0, 20),
  };
  d.verworfen = verworfen;
  return teile.some((k) => d[k].length) || !verworfen ? d : null;
}

export async function cadKiApi(env, pfad, m, body) {
  if (pfad === "/cad-ki" && m === "GET") return { bereit: !!env.ANTHROPIC_API_KEY, modell: MODELL };
  if (pfad === "/cad-ki/lesen" && m === "POST") return planBildLesen(env, body);
  return null;
}
