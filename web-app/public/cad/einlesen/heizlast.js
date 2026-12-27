// =====================================================================
//  Gebäude → Heizlast: aus Wänden, Öffnungen und Räumen wird dieselbe Liste,
//  die auch das KI-Auslesen im Reiter Heizlast liefert (Räume, Außenwände mit
//  Himmelsrichtung, Fenster, Nachbarräume). Gerechnet wird hier nichts.
//
//  geschosse: [{ name, z, hoehe, waende, oeffnungen, raeume:[{name, nutzung, umriss, hoehe, beheizt, flaeche_plan?, unsicher}] }]
//  Hat ein Raum cad_id (und temperatur), geht beides mit: Daran erkennt der Auftragsmanager ihn beim nächsten Senden wieder.
//  nord: Winkel des Nordpfeils in Grad gegen den Uhrzeigersinn ab „oben im Plan“, null = unbekannt
// =====================================================================
import { abstand, flaeche, punktInPoly, runden, grenzen } from "./geometrie.js";
import { wandRichtung, nutzungAusName } from "./erkennen.js";

const NUTZUNG = new Set(["wohnen", "schlafen", "kind", "kueche", "essen", "arbeiten", "flur", "bad", "dusche", "wc", "hauswirtschaft", "treppenhaus", "nebenraum", "sonstiges"]);
const RICHTUNG = ["N", "NW", "W", "SW", "S", "SO", "O", "NO"];
const m = (z) => (z == null ? null : runden(z, 3));

export function lageAusName(name, z) {
  const n = String(name || "");
  if (/keller|(^|\W)(kg|ug)(\W|$)|untergeschoss/i.test(n)) return "keller";
  if (/dach|(^|\W)dg(\W|$)|spitzboden/i.test(n)) return "dachgeschoss";
  if (/ober|(^|\W|\d)og(\W|$)|\d\.?\s*(stock|etage)/i.test(n)) return "obergeschoss";
  if (/erd|(^|\W)eg(\W|$)|parterre/i.test(n)) return "erdgeschoss";
  if (z == null) return "unbekannt";
  return z < -1 ? "keller" : z < 1.5 ? "erdgeschoss" : "obergeschoss";
}
function richtungAus(nx, ny, nord) {
  if (nord == null) return "unbekannt";
  const w = (Math.atan2(ny, nx) * 180) / Math.PI - 90 - nord; // 0 = Norden, gegen den Uhrzeigersinn
  return RICHTUNG[((Math.round(w / 45) % 8) + 8) % 8];
}

export function erfassungAusGebaeude(geschosse, { nord = null, massstab = null } = {}) {
  const unklar = [], aus = [];
  for (const g of geschosse) {
    const raeume = g.raeume.filter((r) => (r.umriss || r.polygon || []).length >= 3).map((r) => ({ r, poly: gegenUhr(r.umriss || r.polygon) }));
    const namen = new Map(); // gleiche Namen eindeutig machen: „Kind“, „Kind (2)“
    for (const x of raeume) { const n = (x.r.name || "Raum").trim(), k = n.toLowerCase(), z = (namen.get(k) || 0) + 1; namen.set(k, z); x.name = z > 1 ? `${n} (${z})` : n; }
    const lage = lageAusName(g.name, g.z);
    aus.push({ name: g.name, lage, raumhoehe: m(Math.max(0, ...raeume.map((x) => x.r.hoehe || 0)) || g.hoehe) ?? null, raeume: raeume.map((x) => raumErfassen(x, raeume, g, nord)) });
    if (!raeume.length) unklar.push(`${g.name}: Es gibt noch keine Räume.`);
  }
  if (nord == null) unklar.push("Die Nordrichtung ist nicht angegeben, deshalb fehlen die Himmelsrichtungen der Außenwände.");
  return { massstab, nordpfeil_vorhanden: nord != null, plan_hinweise: "Aus dem Gebäude im CAD übernommen", geschosse: aus, unklarheiten: unklar };
}
const gegenUhr = (p) => (flaeche(p) < 0 ? [...p].reverse() : p);

function raumErfassen({ r, poly, name }, alle, g, nord) {
  const waende = new Map(), nachbarn = new Map(); let unsicher = r.unsicher || null;
  const box = alle.map((x) => grenzen(x.poly));
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], len = abstand(a, b); if (len < 0.05) continue;
    const c = (b[0] - a[0]) / len, s = (b[1] - a[1]) / len, nx = s, ny = -c; // außen liegt rechts der Laufrichtung
    // Kante in Schritten abgehen: Welcher Raum liegt hinter der Wand?
    const n = Math.max(1, Math.round(len / 0.05)), stueck = len / n; let nichts = 0;
    const hinter = (u) => {
      const p = [a[0] + c * u, a[1] + s * u];
      for (let d = 0.05; d <= 0.7; d += 0.05) { const x = p[0] + nx * d, y = p[1] + ny * d; for (let k = 0; k < alle.length; k++) { const bb = box[k]; if (alle[k].poly !== poly && x >= bb.x1 && x <= bb.x2 && y >= bb.y1 && y <= bb.y2 && punktInPoly(x, y, alle[k].poly)) return alle[k]; } }
      return null;
    };
    const folge = []; for (let k = 0; k < n; k++) folge.push(hinter((k + 0.5) * stueck));
    // Stirnseiten einbindender Innenwände (zwischen zwei Nachbarräumen) sind keine Außenwand
    for (let k = 0; k < n; ) { let e = k; while (e < n && folge[e] === folge[k]) e++; if (!folge[k] && (e - k) * stueck < 0.45 && k > 0 && e < n) for (let q = k; q < e; q++) folge[q] = folge[k - 1]; k = e; }
    for (const f of folge) if (f) nachbarn.set(f, (nachbarn.get(f) || 0) + stueck); else nichts += stueck;
    if (nichts < 0.1) continue;
    const ri = richtungAus(nx, ny, nord), k = nord == null ? `${Math.round(nx * 10)}|${Math.round(ny * 10)}` : ri;
    if (!waende.has(k)) waende.set(k, { richtung: ri, laenge: 0, laenge_quelle: "bemassung", fenster: [], tueren: [] });
    const w = waende.get(k); w.laenge += nichts;
    for (const o of g.oeffnungen || []) {
      const wd = g.waende.find((x) => x.id === o.wand); if (!wd) continue;
      const [wc, ws] = wandRichtung(wd); if (Math.abs(wc * s - ws * c) > 0.1) continue;
      const px = wd.a[0] + wc * o.abstand - a[0], py = wd.a[1] + ws * o.abstand - a[1], u = px * c + py * s, v = px * nx + py * ny;
      if (u < -0.05 || u > len + 0.05 || v < -0.05 || v > wd.dicke + 0.1 || folge[Math.max(0, Math.min(n - 1, Math.floor(u / stueck)))]) continue;
      (o.art === "fenster" ? w.fenster : w.tueren).push({ breite: m(o.breite), hoehe: m(o.hoehe), anzahl: 1, beschriftung: o.text || null, quelle: o.hoehe_angenommen ? "geschaetzt" : "bemassung",
        unsicher: o.unsicher || (o.hoehe_angenommen ? "Höhe steht nicht im Plan, üblicher Wert angenommen" : null) });
    }
  }
  const e = rechteck(poly), nutzung = NUTZUNG.has(r.nutzung) ? r.nutzung : nutzungAusName(name), A = Math.abs(flaeche(poly));
  if (r.hoehe == null && g.hoehe == null) unsicher = unsicher || "Raumhöhe fehlt";
  return { nummer: null, name, nutzung, beheizt: r.beheizt !== false, flaeche_plan: m(r.flaeche_plan) ?? runden(A, 2), laenge: e ? m(e[0]) : null, breite: e ? m(e[1]) : null, hoehe: m(r.hoehe) ?? null, rechteckig: !!e,
    aussenwaende: [...waende.values()].map((w) => ({ ...w, laenge: m(w.laenge) })),
    nachbarn: [...nachbarn].filter(([, l]) => l > 0.25).map(([x, l]) => ({ art: "raum", raum_name: x.name, wandlaenge: runden(l, 2), ...(x.r.cad_id ? { cad_id: x.r.cad_id } : {}) })), dachschraege: false, unsicher,
    ...(r.cad_id ? { cad_id: r.cad_id, ...(r.temperatur != null ? { temperatur: r.temperatur } : {}) } : {}) };
}
function rechteck(p) {
  if (p.length !== 4) return null;
  const k = p.map((a, i) => abstand(a, p[(i + 1) % 4])), A = Math.abs(flaeche(p));
  return Math.abs(k[0] - k[2]) < 0.05 && Math.abs(k[1] - k[3]) < 0.05 && Math.abs(k[0] * k[1] - A) < 0.02 * A ? [Math.max(k[0], k[1]), Math.min(k[0], k[1])] : null;
}
