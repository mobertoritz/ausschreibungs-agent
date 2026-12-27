// =====================================================================
//  TGA-CAD – Chat: ein Eingang für FreeCAD (kern.py und seiten/rechnen.html)
//  verstehen → rechnen → Vorschau in der Zeichnung → übernehmen. Ablauf: freecad-tga/tga/chat.py
// =====================================================================
import { gebauteLeitungen } from "./abwasser-boegen.js";
import { BEISPIELE, ausfuehren, gehtSofort, unterschiede } from "./chat-befehle.js";
import { ladeWunsch, verstehen as satzVerstehen, vorliebeAus } from "./chat-verstehen.js";
import { anfrage, antwortPruefen } from "./chat-ki.js";
import { einzelTeile } from "./szene.js";
import { vorliebenSetzen } from "./routing.js";

export { heizflaechenKern } from "./fussboden-umbau.js";
export { BEISPIELE, ladeWunsch, anfrage as kiAnfrage, antwortPruefen as kiAntwort };
/** Satz in Befehle übersetzen, ohne KI. → siehe chat-verstehen.js, dazu sofort: ohne Wartezeit ausführbar */
export function verstehen(text, p, ctx) { const r = satzVerstehen(text, p, ctx); return r && r.befehle ? { ...r, sofort: gehtSofort(r.befehle) } : r; }
export const sofort = gehtSofort;
/** Braucht der Befehl etwas, das schon gezeichnet ist? In einem leeren Projekt fragt der Chat dann zuerst nach dem Gebäude. */
export const brauchtGebaeude = (befehle) => befehle.some((b) => (b.tun === "fenster" ? b.id === "ganzes_haus" : ["zaehlen", "zeigen"].includes(b.tun) || (b.tun !== "rohrart" && !gehtSofort([b]))));

// Linien und Texte für die Vorschau in der Zeichnung (vorschau.py). Leitungen mit Höhe, damit sie auch in 3D stimmen.
function bildTeile(p, ids, mehr = {}) {
  const z0 = Object.fromEntries(p.geschosse.map((g) => [g.id, g.z])), nach = new Map(p.elemente.map((e) => [e.id, e])), farbe = (e) => (p.layer.find((l) => l.id === e.layer) || {}).farbe;
  return ids.flatMap((i) => {
    const e = nach.get(i); if (!e) return [];
    if (e.typ === "leitung") return gebauteLeitungen(p, e).map((l) => ({ p: l.punkte.map((q) => [q[0], q[1], (z0[e.geschoss] || 0) + (q[2] ?? e.z ?? 0)]), raum: true, geschoss: e.geschoss, farbe: farbe(e), b: 3, ...mehr }));
    if (e.typ === "heizkreis") return einzelTeile(p, e).filter((t) => t.p).map((t) => ({ p: t.p, geschoss: e.geschoss, b: 2, farbe: t.farbe, ...mehr }));
    return einzelTeile(p, e).filter((t) => (t.p && t.p.length > 1) || (t.t && e.typ === "text")).map((t) => (t.t ? { t: t.t, x: t.x, y: t.y, h: 10, geschoss: e.geschoss, ...mehr } : { p: t.p, zu: !!t.zu, geschoss: e.geschoss, b: 2, ...mehr }));
  });
}
/**
 * Befehle ausrechnen. ctx wie in chat-befehle.js.
 * → Ergebnis von ausfuehren(), dazu bild: { teile, weg: [Ids], geschoss } oder null, wenn in der Zeichnung nichts zu sehen wäre
 */
export function rechnen(p, befehle, ctx) {
  vorliebenSetzen(ctx.vorlieben || []);
  const r = ausfuehren(p, befehle, ctx);
  if (!r.projekt || r.sofort) return { ...r, bild: null };
  const u = unterschiede(p, r.projekt), raum = new Set(r.projekt.elemente.filter((e) => e.typ === "raum").map((e) => e.id)), neu = [...u.neu, ...u.nurWerte.filter((i) => !raum.has(i))], da = new Set(r.projekt.elemente.map((e) => e.id)), fort = u.weg.filter((i) => !da.has(i));
  const hier = u.geschosse.filter((g) => p.geschosse.some((x) => x.id === g)); // ein neues Geschoss kann die Zeichnung vor dem Übernehmen noch nicht zeigen
  if ((!neu.length && !fort.length) || !hier.length) return { ...r, bild: null };
  return { ...r, bild: { teile: [...bildTeile(p, fort.filter((i) => !(p.elemente.find((e) => e.id === i) || {}).bezug), { farbe: "rot", b: 1 }), ...bildTeile(r.projekt, neu)], weg: u.weg, geschoss: hier.includes(ctx.geschoss) ? ctx.geschoss : hier[0], geschosse: hier } };
}
/** Satz im Gedächtnis ändern oder von Hand dazuschreiben → [Vorlieben] oder null, wenn keine feste Regel dazu passt */
export const ausSatz = (text, p) => vorliebeAus(text, p);
