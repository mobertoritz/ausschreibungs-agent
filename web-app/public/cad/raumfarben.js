// =====================================================================
//  TGA-CAD – Räume einfärben: Heizlast, Temperatur, ob die Heizfläche reicht, Herkunft der Heizlast (nur Anzeige)
//  Wird von faerbung.js aufgerufen und liefert dieselbe Form: { teile, farben, legende: [{ farbe, text, anzahl }], hinweis }
//    raumHeizung(projekt) → Map Raum-Id → { bedarf, heizkoerper, boden, kann, art }   art: reicht | knapp | keine | fehlt | kalt
//  Farben: helle Flächen, damit Leitungen und Schrift lesbar bleiben. Blau gegen Orange statt Grün gegen Rot, das unterscheiden alle.
// =====================================================================
import { istHeizkoerper } from "./bauteile.js";
import { heizkoerperStand } from "./eigenschaften.js";
import { istBeheizt, STAND, raumStaende } from "./heizlast-verbindung.js";
import { flaeche, raumVon } from "./modell.js";
import { einstellung, fussboden, raumTemperatur } from "./rechnen/netz-cad.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";
import { szene, zahlDe } from "./szene.js";

export const RAUM_NACH = { raum_heizlast: "Räume: Heizlast je m²", raum_temperatur: "Räume: Temperatur", raum_heizung: "Räume: Reicht die Heizung?", raum_stand: "Räume: Stand der Heizlast" };
const GRAU = "#d5dadc", LEER = "#ffffff";
const HEIZLAST = [[30, "#fff3d6", "bis 30 W/m²"], [50, "#fdd9a0", "über 30 bis 50 W/m²"], [70, "#fbbb74", "über 50 bis 70 W/m²"], [100, "#f49a5c", "über 70 bis 100 W/m²"], [Infinity, "#e8795a", "über 100 W/m²"]];
const TEMPERATUR = [[12, "#9ecae1", "bis 12 °C"], [17, "#c9e2f0", "über 12 bis 17 °C"], [19, "#fff3d6", "über 17 bis 19 °C"], [21, "#fdd49e", "über 19 bis 21 °C"], [23, "#fdb26a", "über 21 bis 23 °C"], [Infinity, "#f7a56f", "über 23 °C"]];
const HEIZUNG = { reicht: ["#bfdcee", "Heizung reicht"], knapp: ["#f7a56f", "Heizung reicht nicht"], keine: ["#fdd49e", "keine Heizfläche im Raum"], fehlt: [LEER, "Heizlast fehlt"], kalt: [GRAU, "unbeheizt"] };
const STANDFARBE = { neu: "#f7a56f", gebaeude: "#fdd49e", aktuell: "#bfdcee", hand: "#d9cbe8", angenommen: "#fff3d6", fehlt: LEER, kalt: GRAU };
const zahl = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));

export function raumHeizung(p) {
  const raeume = p.elemente.filter((e) => e.typ === "raum"), boden = new Map(raeume.some((r) => (r.heizflaeche || {}).art === "fbh") ? fussboden(p, WERTE_STANDARD, einstellung(p)).raeume.map((r) => [r.id, r]) : []), hk = new Map();
  for (const e of p.elemente) if (e.typ === "gegenstand" && istHeizkoerper(e.art)) { const r = raumVon(p, e); if (r) hk.set(r.id, [...(hk.get(r.id) || []), e]); }
  return new Map(raeume.map((r) => {
    const l = hk.get(r.id) || [], b = boden.get(r.id), bedarf = zahl(r.heizlast), k = l.reduce((s, e) => s + (heizkoerperStand(p, e).kann || 0), 0), f = (b && b.leistung) || 0, fbh = (r.heizflaeche || {}).art === "fbh";
    const art = !(bedarf > 0) ? (istBeheizt(r) ? "fehlt" : "kalt") : !l.length && !fbh ? "keine" : k + f >= bedarf * 0.99 ? "reicht" : "knapp";
    return [r.id, { bedarf, heizkoerper: l.map((e) => e.id), kannHk: k, boden: f, fbh, kann: k + f, art }];
  }));
}

export function raumFaerbung(p, nach) {
  const raeume = p.elemente.filter((e) => e.typ === "raum" && Array.isArray(e.umriss) && e.umriss.length > 2), wahl = new Map(), stufe = (S, w) => { const i = S.findIndex((x) => w <= x[0]); return { farbe: S[i][1], text: S[i][2], rang: i }; };
  if (nach === "raum_heizlast") for (const r of raeume) { const w = zahl(r.heizlast), a = Math.abs(flaeche(r.umriss)); wahl.set(r.id, w > 0 && a > 0 ? stufe(HEIZLAST, w / a) : istBeheizt(r) ? { farbe: LEER, text: "Heizlast fehlt", rang: 90 } : { farbe: GRAU, text: "unbeheizt", rang: 91 }); }
  if (nach === "raum_temperatur") for (const r of raeume) wahl.set(r.id, zahl(r.temperatur) != null || istBeheizt(r) ? stufe(TEMPERATUR, raumTemperatur(r)) : { farbe: GRAU, text: "unbeheizt, keine Temperatur eingetragen", rang: 91 });
  if (nach === "raum_heizung") for (const [id, h] of raumHeizung(p)) wahl.set(id, { farbe: HEIZUNG[h.art][0], text: HEIZUNG[h.art][1], rang: Object.keys(HEIZUNG).indexOf(h.art) });
  if (nach === "raum_stand") for (const [id, s] of raumStaende(p)) wahl.set(id, { farbe: STANDFARBE[s], text: STAND[s], rang: Object.keys(STANDFARBE).indexOf(s) });
  const teile = {}, legende = new Map(), da = new Set(raeume.map((r) => r.id));
  for (const g of p.geschosse) for (const t of szene(p, g.id, { alleLayer: true })) if (da.has(t.e)) (teile[t.e] || (teile[t.e] = [])).push(t.zu ? { ...t, fuell: wahl.get(t.e).farbe, nurSchirm: false } : t);
  for (const r of raeume) { const x = wahl.get(r.id); if (!legende.has(x.text)) legende.set(x.text, { ...x, anzahl: 0 }); legende.get(x.text).anzahl++; }
  const l = p.layer.find((x) => x.id === "raum"), angenommen = nach === "raum_temperatur" ? raeume.filter((r) => zahl(r.temperatur) == null && istBeheizt(r)).length : 0;
  return { teile, farben: {}, legende: [...legende.values()].sort((a, b) => a.rang - b.rang).map(({ farbe, text, anzahl }) => ({ farbe, text, anzahl })),
    hinweis: !raeume.length ? "Es gibt noch keine Räume." : l && l.sichtbar === false ? "Der Layer „Räume“ ist ausgeblendet, deshalb siehst du keine Farben." : angenommen ? `Bei ${angenommen === 1 ? "einem Raum ist" : zahlDe(angenommen, 0) + " Räumen ist"} keine Temperatur eingetragen, dort gelten 20 °C, im Bad 24 °C.` : "Die Farben siehst du im Grundriss, nicht in 3D." };
}
