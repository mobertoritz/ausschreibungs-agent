// =====================================================================
//  TGA-CAD – Reihenfolge übereinander: Was liegt vorn und verdeckt das andere?
//  Ohne Einstellung gilt die feste Reihenfolge nach Art (REIHE). Ein Layer kann davon abweichen:
//  layer.reihe ist eine Zahl auf derselben Skala, größer = weiter vorn. Innerhalb des Layers bleibt die feste Reihenfolge.
//  Gilt für Zeichenfläche, Vorschau, PDF und DXF, denn alle nehmen die Teile aus szene.js.
// =====================================================================
import { KATALOG } from "./katalog.js";

export const REIHE = { bereich: 0, raum: 1, wand: 2, oeffnung: 3, linie: 4, heizkreis: 3.5, durchbruch: 4.5, gegenstand: 5, leitung: 6, strang: 8, mass: 9, text: 10, schnitt: 11 };
/** Feste Reihenfolge nach Art; Einbauteile (Ventile, Reinigungsöffnungen) liegen auf ihrem Rohr */
export const rangVon = (e) => (e.typ === "gegenstand" && (KATALOG[e.art] || {}).inLeitung ? 7 : REIHE[e.typ]);
/** Funktion Element → Stufe: Einstellung des Layers, sonst die feste Reihenfolge */
export function stufenVon(p) {
  const fest = new Map(p.layer.filter((l) => Number.isFinite(l.reihe)).map((l) => [l.id, l.reihe]));
  return Object.assign((e) => fest.get(e.layer) ?? rangVon(e), { fest });
}

const NATUR = { plan: -1, wand: 2, oeffnung: 3, raum: 1, hilfe: 4, durchbruch: 4.5, sanitaer: 5, tw_geraete: 5, hz_geraete: 5, hz_fbh: 3.5, mass: 9, text: 10, schnitt: 11, bereich: 0 };
// Stufen, die ein Layer gerade belegt: [unterste, oberste]
function belegt(p) {
  const aus = new Map(), stufe = stufenVon(p);
  for (const e of p.elemente) { const s = stufe(e), b = aus.get(e.layer); aus.set(e.layer, b ? [Math.min(b[0], s), Math.max(b[1], s)] : [s, s]); }
  for (const l of p.layer) if (!aus.has(l.id)) { const s = l.reihe ?? NATUR[l.id] ?? REIHE.leitung; aus.set(l.id, [s, s]); }
  return aus;
}
const RICHTUNG = ["ganz_vor", "vor", "zurueck", "ganz_zurueck"];
/**
 * Layer nach vorn oder hinten legen, ändert p. wohin: "vor" | "zurueck" | "ganz_vor" | "ganz_zurueck" | "standard".
 * Ein Schritt geht genau an der nächsten Lage vorbei, in der andere Layer etwas gezeichnet haben.
 * → { geaendert, ueber: [Layernamen], unter: [Layernamen] } (nur Layer, auf denen etwas liegt)
 */
export function layerSchieben(p, id, wohin) {
  const l = p.layer.find((x) => x.id === id); if (!l) throw new Error("Diesen Layer gibt es nicht.");
  if (id === "plan") throw new Error("Der hinterlegte Grundriss liegt immer ganz hinten.");
  const vorher = l.reihe;
  if (wohin === "standard") delete l.reihe;
  else {
    if (!RICHTUNG.includes(wohin)) throw new Error("Unbekannte Richtung: " + wohin);
    const b = belegt(p), da = new Set(p.elemente.map((e) => e.layer)), [von, bis] = b.get(id), vor = wohin.endsWith("vor");
    const andere = p.layer.filter((x) => x.id !== id && x.id !== "plan" && da.has(x.id)).flatMap((x) => b.get(x.id));
    const weiter = [...new Set(andere.filter((s) => (vor ? s >= bis : s <= von)))].sort((a, c) => (vor ? a - c : c - a)), ende = vor ? 1 : -1;
    if (weiter.length) l.reihe = wohin.startsWith("ganz") || weiter.length === 1 ? weiter[wohin.startsWith("ganz") ? weiter.length - 1 : 0] + ende : (weiter[0] + weiter[1]) / 2;
  }
  return { geaendert: l.reihe !== vorher, ...nachbarn(p, id) };
}
/** Welche benutzten Layer liegen ganz unter, welche ganz über diesem? */
export function nachbarn(p, id) {
  const b = belegt(p), da = new Set(p.elemente.map((e) => e.layer)), [von, bis] = b.get(id), rest = p.layer.filter((x) => x.id !== id && x.id !== "plan" && da.has(x.id));
  return { ueber: rest.filter((x) => b.get(x.id)[1] < von).map((x) => x.name), unter: rest.filter((x) => b.get(x.id)[0] > bis).map((x) => x.name) };
}
/** Layer-Ids von vorn nach hinten, für die Liste */
export function layerListe(p) {
  const b = belegt(p); return p.layer.map((l, i) => [l.id, b.get(l.id), i]).sort((a, c) => (c[0] === "plan" ? -1 : a[0] === "plan" ? 1 : c[1][0] - a[1][0] || c[1][1] - a[1][1] || a[2] - c[2])).map((x) => x[0]);
}

// Höhe über dem Boden (mm), mit der FreeCAD die Teile im Grundriss übereinanderlegt. Passt zu RANG in tga/ansicht.py.
const HOEHE = [[0, 10], [1, 20], [2, 40], [3, 60], [4, 80], [5, 100], [6, 120], [6.0001, 1190], [7, 1194], [8, 1200], [9, 1220], [10, 1240], [11, 1260]];
export function hoehe(s) {
  if (s < 0) return 10 / (1 - s);
  for (let i = 1; i < HOEHE.length; i++) { const [a, x] = HOEHE[i - 1], [b, y] = HOEHE[i]; if (s <= b) return x + ((s - a) / (b - a)) * (y - x); }
  return 1260 + 20 * (s - 11);
}
