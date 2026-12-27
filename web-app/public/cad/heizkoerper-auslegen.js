// =====================================================================
//  TGA-CAD – Heizkörper nach der Heizlast der Räume auslegen (ohne Oberfläche)
//    auslegen(projekt, { hand })  ändert das Projekt → { zeilen, neu: [Ids], geaendert: [Ids] }
//    zeile = { raumId, raum, geschoss, art, text }   art: neu | groesser | passt | knapp | boden | fehlt
//  Räume ohne Heizkörper bekommen welche unter das Fenster, zu kleine werden größer (die Rohre bleiben dran). Größere als nötig bleiben, wie sie sind.
//  hand: true ersetzt von Hand eingetragene Leistungen durch die Heizlast des Raums.
// =====================================================================
import { bauteilText } from "./bauteile.js";
import { platzHinweise, vorschlagUebernehmen, heizkoerperStand } from "./eigenschaften.js";
import { heizkoerperGroesse } from "./ganzes-haus-platz.js";
import { istBeheizt } from "./heizlast-verbindung.js";
import { neueId } from "./modell.js";
import { raumAusstatten } from "./platzieren.js";
import { raumHeizung } from "./raumfarben.js";
import { einstellung, raumTemperatur } from "./rechnen/netz-cad.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";

const kz = (x) => Math.round(x).toLocaleString("de-DE");
const elem = (p, id) => p.elemente.find((e) => e.id === id);
const groesse = (e) => bauteilText(e).replace(/^Heizkörper, /, "");
export const handLeistungen = (p) => p.elemente.filter((e) => e.typ === "gegenstand" && /heizkoerper$/.test(e.art) && Number((e.werte || {}).leistung) > 0);

export function auslegen(p, { hand = true } = {}) {
  const E = einstellung(p), W = WERTE_STANDARD.heizung, lauf = neueId("hz"), zeilen = [], neu = [], geaendert = new Set(), raeume = p.elemente.filter((e) => e.typ === "raum");
  const zeile = (r, art, text) => zeilen.push({ raumId: r.id, raum: r.name || "Raum", geschoss: r.geschoss, art, text });
  if (hand) for (const e of handLeistungen(p)) { e.werte = { ...e.werte, leistung: null }; }
  const vorher = raumHeizung(p), tun = [];
  for (const r of raeume) {
    const h = vorher.get(r.id);
    if (h.art === "kalt") continue;
    if (h.art === "fehlt") { zeile(r, "fehlt", "Heizlast fehlt"); continue; }
    if (h.fbh && !h.heizkoerper.length) { zeile(r, h.art === "reicht" ? "boden" : "knapp", h.art === "reicht" ? `Fußbodenheizung schafft ${kz(h.boden)} W` : h.boden > 0 ? `Fußbodenheizung schafft nur ${kz(h.boden)} von ${kz(h.bedarf)} W. Bitte einen Heizkörper dazusetzen.` : "Fußbodenheizung lässt sich nicht auslegen, siehe „Berechnen“"); continue; }
    tun.push([r, h]);
  }
  // Räume ohne Heizkörper: setzen und gleich passend groß wählen
  const leer = new Set();
  for (const [r, h] of tun) if (!h.heizkoerper.length) { const a = raumAusstatten(p, r, ["heizkoerper"], { nochEins: true, lauf }).neu; if (a.length) { p.elemente.push(...a); leer.add(r.id); if (!(r.heizflaeche || {}).art) r.heizflaeche = { ...(r.heizflaeche || {}), art: "heizkoerper" }; } }
  const vor = new Set(p.elemente.map((e) => e.id));
  if (leer.size) heizkoerperGroesse(p, lauf, { vorlauf: E.vorlauf ?? W.vorlauf, spreizung: E.spreizung ?? W.spreizung, temperatur: raumTemperatur });
  for (const e of p.elemente) if ((e.auto || {}).platziert === lauf || !vor.has(e.id)) neu.push(e.id);
  // Die Größenwahl vom „Ganzen Haus“ nimmt gern den dicken Typ 33: Reicht der schlankere in gleicher Länge, dann den
  for (const id of neu) {
    const e = elem(p, id), werte = e.werte || {}, r = raeume.find((x) => raumHeizung(p).get(x.id).heizkoerper?.includes(id)); if (werte.typ !== "33" || !r || raumHeizung(p).get(r.id).art !== "reicht") continue;
    e.werte = { ...werte, typ: "22" }; if (raumHeizung(p).get(r.id).art !== "reicht") e.werte = werte;
  }
  // Vorhandene, die nicht reichen: der nächstgrößere, wenn er dort Platz hat
  const eng = new Set();
  for (const [r, h] of tun) if (h.heizkoerper.length) for (let runde = 0; runde < 4; runde++) {
    let anders = false;
    for (const id of h.heizkoerper) {
      const e = elem(p, id), s = heizkoerperStand(p, e); if (s.ok !== false || !s.vorschlag || eng.has(id)) continue;
      const stand = p.elemente, mangel = platzHinweise(p, e).length; vorschlagUebernehmen(p, id);
      if (platzHinweise(p, elem(p, id)).length > mangel) { p.elemente = stand; eng.add(id); continue; }
      geaendert.add(id); anders = true;
    }
    if (!anders) break;
  }
  const nachher = raumHeizung(p);
  for (const [r, h] of tun) {
    const n = nachher.get(r.id), namen = n.heizkoerper.map((id) => groesse(elem(p, id))), stueck = [...new Set(namen)].map((t) => { const z = namen.filter((x) => x === t).length; return z > 1 ? `${z} × ${t}` : t; }).join(" und "), schafft = `schafft ${kz(n.kann)} W von ${kz(n.bedarf)} W`;
    if (!n.heizkoerper.length) { zeile(r, "knapp", "kein Platz für einen Heizkörper gefunden"); continue; }
    const wie = leer.has(r.id) ? "neu" : h.heizkoerper.some((id) => geaendert.has(id)) ? "groesser" : "passt";
    if (n.art === "reicht") zeile(r, wie, `${stueck}, ${schafft}`);
    else zeile(r, "knapp", `${stueck}, ${schafft}. ${n.heizkoerper.some((id) => eng.has(id)) ? "Der größere hat dort keinen Platz." : "Bitte einen zweiten setzen oder den Vorlauf erhöhen."}`);
  }
  const ordnung = new Map(raeume.map((r, i) => [r.id, i])); zeilen.sort((a, b) => ordnung.get(a.raumId) - ordnung.get(b.raumId));
  return { zeilen, neu, geaendert: [...geaendert] };
}
export const kannAuslegen = (p) => p.elemente.some((r) => r.typ === "raum" && Number(r.heizlast) > 0 && istBeheizt(r));
