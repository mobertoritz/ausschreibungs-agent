// =====================================================================
//  TGA-CAD – Abstand der Außen-Wärmepumpe zu Fenstern, Türen und Lichtschächten (Rechenkern, ohne Oberfläche)
//  Warum: Viele Geräte haben Propan als Kältemittel. Das brennt und ist schwerer als Luft. Läuft es aus, darf es nicht ins Haus gelangen.
//  Wie groß der Schutzbereich ist, legt der Hersteller fest. 1 m ist nur eine übliche Größe und NICHT geprüft.
//    schutzabstand(e)            Abstand in Meter: am Gerät eingestellt (werte.schutzabstand), sonst die Vorgabe
//    gelaendeHoehe(p, unterschied?) Höhe des Geländes über ±0,00 (angenommen)
//    schutzStellen(p, gid, z?)   alles, wovon die Wärmepumpe Abstand hält: [{ el, name, a, b | umriss, z }]
//    zuNah(p, e, stellen?)       [{ el, name, luft }], die engste Stelle zuerst; leer = alles frei
//  Gemessen wird auf dem kürzesten Weg von der Gerätekante, auch ums Eck. Fenster weit über dem Gerät zählen mit ihrem Höhenunterschied,
//  alles darunter (Kellerfenster, Kellertür) wie auf gleicher Höhe, weil das Gas nach unten sinkt.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { eintrag } from "./bauteile.js";
import { abstand, geschoss as geschossVon, geschosseSortiert, imUmriss, insWelt, lot, raumBei, rund } from "./modell.js";
import { istKeller } from "./einbau.js";

export const SCHUTZABSTAND = KATALOG.waermepumpe.werte.schutzabstand;
const GERAETEHOEHE = 1.2, LICHTSCHACHT = /lichtschacht|kellertreppe|kellerabgang/i;
export function schutzabstand(e) { const v = (e.werte || {}).schutzabstand; return v != null && v !== "" && Number(v) >= 0 ? Number(v) : SCHUTZABSTAND; }

// Geländehöhe über ±0,00: Fußboden des untersten Geschosses, das kein Keller ist, dazu der Unterschied draußen (Meter, negativ = tiefer).
// Das Modell kennt das Gelände nicht, darum ist beides eine Annahme.
export function gelaendeHoehe(p, unterschied = 0) { const G = geschosseSortiert(p); return rund((G.find((x) => !istKeller(p, x.id)) || G[G.length - 1]).z + unterschied, 3); }
// Unterkante des Geräts über ±0,00. Ohne eigene Höhe zählt sein Geschoss, bei einem Kellerraum das Gelände.
const standHoehe = (p, gid, z) => (z != null ? geschossVon(p, gid).z + z : istKeller(p, gid) ? gelaendeHoehe(p) : geschossVon(p, gid).z);

export function schutzStellen(p, gid, z) {
  const z0 = standHoehe(p, gid, z), nach = new Map(p.elemente.map((e) => [e.id, e])), aus = [], ort = (g) => (g && g.id !== gid ? `, ${g.name}` : "");
  for (const e of p.elemente) {
    const g = geschossVon(p, e.geschoss); if (!g) continue;
    if (e.typ === "oeffnung") {
      const w = nach.get(e.wand); if (!w) continue;
      const l = abstand(w.a, w.b) || 1, u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], bei = (s, q = 0) => [w.a[0] + u[0] * s - u[1] * q, w.a[1] + u[1] * s + u[0] * q], t = w.dicke / 2 + 0.15;
      if (w.art !== "aussen" && raumBei(p, w.geschoss, bei(e.abstand, t)) && raumBei(p, w.geschoss, bei(e.abstand, -t))) continue; // führt nicht nach draußen
      const n = w.dicke / 2, h = e.breite / 2, r = raumBei(p, w.geschoss, bei(e.abstand, t)) || raumBei(p, w.geschoss, bei(e.abstand, -t));
      aus.push({ el: e.id, name: `${e.art === "fenster" ? "Fenster" : "Tür"}${r && r.name ? ` „${r.name}“` : ""}${ort(g)}`, umriss: [bei(e.abstand - h, -n), bei(e.abstand + h, -n), bei(e.abstand + h, n), bei(e.abstand - h, n)], z: Math.max(0, g.z + (e.bruestung || 0) - z0 - GERAETEHOEHE) });
    } else if (e.typ === "gegenstand" && e.art === "lichtschachtablauf") aus.push({ el: e.id, name: `Lichtschacht oder Kellertreppe${ort(g)}`, umriss: [e.p], z: 0 });
    else if ((e.typ === "raum" || e.typ === "bereich") && (e.umriss || []).length > 2 && LICHTSCHACHT.test(e.name || "")) aus.push({ el: e.id, name: `„${e.name}“${ort(g)}`, umriss: e.umriss, z: 0 });
  }
  return aus;
}

const kanten = (U) => (U.length > 1 ? U.map((a, i) => [a, U[(i + 1) % U.length]]) : []);
const kreuzt = (a, b, c, d) => { const s = (o, q, r) => (q[0] - o[0]) * (r[1] - o[1]) - (q[1] - o[1]) * (r[0] - o[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
function zwischen(A, B) {
  if (A.some((q) => B.length > 2 && imUmriss(B, q)) || B.some((q) => imUmriss(A, q)) || kanten(A).some(([a, b]) => kanten(B).some(([c, d]) => kreuzt(a, b, c, d)))) return 0;
  return Math.min(...A.flatMap((q) => kanten(B).map(([a, b]) => lot(a, b, q).d)), ...B.flatMap((q) => kanten(A).map(([a, b]) => lot(a, b, q).d)));
}
export function zuNah(p, e, stellen = schutzStellen(p, e.geschoss, e.z)) {
  const k = eintrag(e), b = (e.breite || k.breite) / 2, soll = schutzabstand(e), R = [[-b, 0], [b, 0], [b, k.tiefe], [-b, k.tiefe]].map((q) => insWelt(e, q));
  return stellen.map((s) => ({ el: s.el, name: s.name, luft: Math.hypot(zwischen(R, s.umriss), s.z) })).filter((x) => x.luft < soll - 0.005).sort((x, y) => x.luft - y.luft);
}
export function schutzText(e, l) {
  const m = (x) => String(rund(x, 2)).replace(".", ","), n = l.length - 1;
  return `${e.name || KATALOG[e.art].name} steht nur ${m(l[0].luft)} m neben: ${l[0].name}${n ? ` (und ${n} weitere ${n > 1 ? "Stellen" : "Stelle"})` : ""}. Eingestellt sind ${m(schutzabstand(e))} m Abstand (ungeprüft, den Schutzbereich legt der Hersteller fest). Bitte weiter weg stellen.`;
}
