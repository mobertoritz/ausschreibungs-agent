// =====================================================================
//  KI-Vorsortierung der Treffer (Cloudflare Workers AI)
//  Wird von zwei Stellen benutzt:
//   - vom Agenten auf GitHub Actions (über die Cloudflare-REST-Schnittstelle,
//     Geheimnisse CF_ACCOUNT_ID und CF_AI_TOKEN), damit die Note in der Mail steht
//   - von der Web-App (Cloudflare Worker mit Bindung "AI"), für alles, was noch
//     keine Note hat
//  Was die KI über Mo weiß, steht in src/regeln/ki.js.
// =====================================================================
import { KI } from "./regeln/ki.js";

export const KI_FACH = { bim: "BIM", heizlast: "Heizlast/TGA", entwaesserung: "Entwässerung", keins: "keins" };

// Ein Treffer ist dieselbe Bekanntmachung, auch wenn mehrere Fachgebiete ihn gefunden haben
export function kiSchluessel(t) {
  return `${t.art}|${String(t.titel || "").toLowerCase().replace(/\s+/g, " ").trim()}|${String(t.auftraggeber || "").toLowerCase().trim()}`;
}

function systemText() {
  const fach = Object.entries(KI.fachgebiete).map(([k, v]) => `- ${k}: ${v}`).join("\n");
  const noten = Object.entries(KI.noten).sort((a, b) => b[0] - a[0]).map(([k, v]) => `${k} = ${v}`).join("; ");
  return `Du sortierst Ausschreibungs-Treffer für einen Freiberufler vor. Antworte nur mit JSON.

Über ihn: ${KI.wer}

Seine Fachgebiete:
${fach}

Passt gut:
${KI.passt.map((s) => "- " + s).join("\n")}

Passt nicht:
${KI.passtNicht.map((s) => "- " + s).join("\n")}

Bei einem "Zuschlag" geht es nicht darum, sich selbst zu bewerben: Der Gewinner (meist ein Büro) könnte Mo als Unterauftragnehmer brauchen. Bewerte, ob der Gewinner für Mos Leistungen einen Zuarbeiter brauchen könnte.
Bei einer "Stellenanzeige" bewerte, ob die suchende Firma Mo als freien Mitarbeiter für seine Leistungen beauftragen könnte.

Felder:
- fachgebiet: "bim", "heizlast", "entwaesserung" oder "keins" (welches seiner Fachgebiete am besten passt)
- note: ganze Zahl 1 bis 5 (${noten})
- begruendung: ein kurzer deutscher Satz (höchstens 25 Wörter), warum die Note so ist
- einstieg: ein bis zwei Sätze auf Deutsch in Sie-Form als persönlicher Einstieg für Mos Anschreiben an die suchende Firma, nur bei einer "Stellenanzeige". Bei einem "Zuschlag" immer leer lassen (Mo gratuliert nicht und spricht das Projekt nicht an). Nur Fakten aus dem Treffer verwenden, nichts erfinden, keine Anrede, keine Grußformel. Bei note 1 oder 2 leer lassen.`;
}

function nutzerText(t) {
  const z = [
    `Art: ${t.art || ""}`,
    `Titel: ${t.titel || ""}`,
    `Auftraggeber/Arbeitgeber: ${t.auftraggeber || ""}`,
    t.gewinner ? `Gewinner: ${t.gewinner}` : "",
    t.ort ? `Ort: ${t.ort}` : "",
    t.kategorie ? `Kategorie laut Stichwort-Regeln: ${t.kategorie}` : "",
    t.cpv && t.cpv.length ? `CPV: ${t.cpv.slice(0, 6).join(", ")}` : "",
    `Beschreibung: ${String(t.beschreibung || "").replace(/\s+/g, " ").trim().slice(0, 1400) || "(keine)"}`,
  ];
  return z.filter(Boolean).join("\n");
}

const SCHEMA = {
  type: "object",
  properties: {
    fachgebiet: { type: "string", enum: ["bim", "heizlast", "entwaesserung", "keins"] },
    note: { type: "integer", minimum: 1, maximum: 5 },
    begruendung: { type: "string" },
    einstieg: { type: "string" },
  },
  required: ["fachgebiet", "note", "begruendung", "einstieg"],
};

// Antwort der KI prüfen und in eine saubere Form bringen
export function kiAuswerten(antwort) {
  let o = antwort;
  if (typeof o === "string") {
    const m = o.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("KI-Antwort ohne JSON");
    o = JSON.parse(m[0]);
  }
  if (!o || typeof o !== "object") throw new Error("KI-Antwort leer");
  const note = Math.round(Number(o.note));
  if (!(note >= 1 && note <= 5)) throw new Error("KI-Note ungültig: " + o.note);
  const fachgebiet = KI_FACH[o.fachgebiet] ? o.fachgebiet : "keins";
  const kurz = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  return {
    fachgebiet, note,
    begruendung: kurz(o.begruendung, 300),
    einstieg: note >= 3 ? kurz(o.einstieg, 500) : "",
  };
}

// ausfuehren(modell, body) -> Ergebnis-Objekt von Workers AI ({ response: ... })
export async function kiBewerteEinen(t, ausfuehren, modell = KI.modell) {
  const messages = [{ role: "system", content: systemText() }, { role: "user", content: nutzerText(t) }];
  let r;
  try {
    r = await ausfuehren(modell, { messages, max_tokens: 400, temperature: 0.2, response_format: { type: "json_schema", json_schema: SCHEMA } });
    return kiAuswerten(r && r.response);
  } catch (e) {
    // Zweiter Versuch ohne JSON-Modus (manchmal lehnt das Modell das Schema ab)
    r = await ausfuehren(modell, { messages, max_tokens: 400, temperature: 0.2 });
    return kiAuswerten(r && r.response);
  }
}

// Viele Treffer bewerten. cache: Map kiSchluessel -> ki (schon Bewertetes wird nicht neu gefragt)
// Gibt { bewertet, fehler, uebersprungen, letzterFehler } zurück und schreibt t.ki direkt in die Treffer.
export async function kiBewerteListe(liste, ausfuehren, { cache = new Map(), max = KI.maxProLauf, modell = KI.modell, heute = new Date().toISOString().slice(0, 10) } = {}) {
  const stat = { bewertet: 0, fehler: 0, uebersprungen: 0, letzterFehler: "" };
  let fehlerFolge = 0, abbruch = false;
  for (const t of liste) {
    const k = kiSchluessel(t);
    if (t.ki && t.ki.note) { cache.set(k, t.ki); continue; }
    if (cache.has(k)) { t.ki = cache.get(k); continue; }
    if (abbruch || stat.bewertet + stat.fehler >= max) { stat.uebersprungen++; continue; }
    try {
      const ki = { ...(await kiBewerteEinen(t, ausfuehren, modell)), datum: heute };
      cache.set(k, ki);
      t.ki = ki;
      stat.bewertet++;
      fehlerFolge = 0;
    } catch (e) {
      stat.fehler++;
      stat.letzterFehler = String((e && e.message) || e).slice(0, 200);
      // nach 3 Fehlern am Stück aufhören (z. B. Tageskontingent aufgebraucht)
      if (++fehlerFolge >= 3) abbruch = true;
    }
  }
  return stat;
}

// Ausführer für die Cloudflare-REST-Schnittstelle (GitHub Actions, eigener PC)
export function kiRest(accountId, token) {
  return async (modell, body) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${modell}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || d.success === false) {
      const msg = (d.errors || []).map((e) => e.message).join("; ") || `HTTP ${res.status}`;
      throw new Error(`Workers AI: ${msg}`);
    }
    return d.result;
  };
}

// Ausführer für die Bindung in einem Cloudflare Worker (env.AI)
export function kiBindung(AI) {
  return (modell, body) => AI.run(modell, body);
}

// Sterne für Mail und App
export const kiSterne = (note) => "★".repeat(note) + "☆".repeat(5 - note);
