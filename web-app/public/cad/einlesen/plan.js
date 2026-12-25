// =====================================================================
//  Eingelesener Plan: Aufbau, Umrechnen in Meter, Maßstab finden
//
//  Plan (Einheit der Quelle, y nach oben):
//    { quelle: "dwg"|"pdf"|"scan", linien:[{a,b,layer,farbe,staerke,strich}], boegen:[{m,r,w1,w2}],
//      texte:[{x,y,h,text,winkel}], flaechen:[{poly,dunkel}], masse:[{a,b,wert,text}], layer:[{name,farbe,anzahl}],
//      raster?: { b, h, grau, je }   (nur Scan: Bildpunkte, je = Einheiten je Bildpunkt)
//      m_vorgabe?: Meter je Einheit laut Datei, papier?: Meter Papier je Einheit (PDF) }
// =====================================================================
import { grenzen, median, runden } from "./geometrie.js";
import { zahl } from "./erkennen.js";

export const MASSSTAEBE = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500];

export function planGrenzen(plan) { return grenzen([...plan.linien.flatMap((l) => [l.a, l.b]), ...plan.boegen.map((b) => b.m)]); }

// Nur einen Teil des Blatts nehmen (mehrere Geschosse, Schnitte und Ansichten auf einem Plan). k = { x1, y1, x2, y2 }
export function ausschnitt(plan, k) {
  const da = (x, y) => x >= k.x1 && x <= k.x2 && y >= k.y1 && y <= k.y2, halb = (l) => da((l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2);
  const neu = { ...plan, ausschnitt: k, linien: plan.linien.filter(halb), boegen: plan.boegen.filter((b) => da(...b.m)), texte: plan.texte.filter((t) => da(t.x, t.y) || /1\s*:\s*\d{2,3}\b/.test(t.text)), masse: (plan.masse || []).filter(halb),
    flaechen: plan.flaechen.filter((f) => f.poly.some((p) => da(...p))) };
  if (plan.varianten) neu.varianten = plan.varianten.map((v) => v.filter(halb));
  if (plan.ki) neu.ki = { ...plan.ki, oeffnungen: plan.ki.oeffnungen.filter((o) => da(...o.p)), waende: plan.ki.waende.filter(halb) };
  const r = plan.raster;
  if (r) {
    const x = Math.max(0, Math.floor(k.x1)), y = Math.max(0, Math.floor(r.h - k.y2)), b = Math.min(r.b, Math.ceil(k.x2)) - x, h = Math.min(r.h, Math.ceil(r.h - k.y1)) - y, grau = new Uint8Array(b * h);
    for (let j = 0; j < h; j++) grau.set(r.grau.subarray((y + j) * r.b + x, (y + j) * r.b + x + b), j * b);
    neu.raster = { ...r, grau, b, h, x0: x, y0: r.h - y - h };
  }
  return neu;
}

// in Meter umrechnen; ursprung = Punkt der Quelle, der zu [0, 0] wird
export function inMeter(plan, f, ursprung = [0, 0]) {
  const p = (q) => [(q[0] - ursprung[0]) * f, (q[1] - ursprung[1]) * f];
  return { ...plan, faktor: f, ursprung,
    linien: plan.linien.map((l) => ({ ...l, a: p(l.a), b: p(l.b) })), varianten: undefined, boegen: plan.boegen.map((b) => ({ ...b, m: p(b.m), r: b.r * f })),
    texte: plan.texte.map((t) => { const [x, y] = p([t.x, t.y]); return { ...t, x, y, h: t.h * f }; }),
    flaechen: plan.flaechen.map((x) => ({ ...x, poly: x.poly.map(p) })), masse: (plan.masse || []).map((m) => ({ ...m, a: p(m.a), b: p(m.b) })),
    raster: plan.raster ? { ...plan.raster, je: plan.raster.je * f, x0: ((plan.raster.x0 || 0) - ursprung[0]) * f, y0: ((plan.raster.y0 || 0) - ursprung[1]) * f } : undefined,
    unschaerfe: plan.unschaerfe ? plan.unschaerfe * f : undefined };
}

// Maßzahl lesen: „3,76⁵“, „3,765“, „24“ (cm), „36⁵“ (cm)
export function masszahl(t) {
  const s = String(t).trim().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c));
  if (/^\d{1,2}[.,]\d{2,3}$/.test(s)) return zahl(s);
  if (/^\d{3,5}$/.test(s) && Number(s) >= 500) return Number(s) / 1000; // Maße in mm
  return null;
}

// Aus Maßzahlen und den Strichen daneben: wie viele Meter ist eine Einheit?
export function massstabAusMassen(plan) {
  const zahlen = plan.texte.map((t) => ({ t, wert: masszahl(t.text) })).filter((z) => z.wert >= 0.5 && z.wert <= 60).slice(0, 250);
  if (!zahlen.length) return null;
  const zelle = 60 * (median(zahlen.map((z) => z.t.h).filter((h) => h > 0)) || 1) / 6, karte = new Map();
  const merken = (x, y) => { const k = Math.floor(x / zelle) + "|" + Math.floor(y / zelle); if (!karte.has(k)) karte.set(k, []); const l = karte.get(k); if (l.length < 400) l.push([x, y]); };
  for (const l of plan.linien) { merken(...l.a); merken(...l.b); }
  const jeText = [];
  for (const { t, wert } of zahlen) {
    const h = t.h || zelle / 10, c = Math.cos(t.winkel || 0), s = Math.sin(t.winkel || 0), us = [];
    const R = zelle * 6, x0 = Math.floor((t.x - R) / zelle), y0 = Math.floor((t.y - R) / zelle);
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) for (const p of karte.get(x0 + i + "|" + (y0 + j)) || []) {
      const dx = p[0] - t.x, dy = p[1] - t.y, v = -dx * s + dy * c;
      if (Math.abs(v) < 2.6 * h) us.push(dx * c + dy * s);
    }
    const li = [...new Set(us.filter((u) => u < 0).map((u) => runden(u, 3)))].sort((a, b) => b - a).slice(0, 25), re = [...new Set(us.filter((u) => u > 0).map((u) => runden(u, 3)))].sort((a, b) => a - b).slice(0, 25);
    const f = new Set();
    for (const a of li) for (const b of re) if (b - a > h && Math.abs(a + b) / 2 < 0.35 * h + 0.03 * (b - a)) f.add(wert / (b - a));
    if (f.size) jeText.push({ f: [...f], wert });
  }
  // Der Faktor, den die meisten Maßzahlen bestätigen
  const alle = jeText.flatMap((x, i) => x.f.map((f) => ({ f, i }))).sort((a, b) => a.f - b.f);
  let best = { n: 0 };
  for (let i = 0, j = 0; i < alle.length; i++) {
    while (alle[j].f < alle[i].f * 0.988) j++;
    const teil = alle.slice(j, i + 1), n = new Set(teil.map((x) => x.i)).size, werte = new Set(teil.map((x) => jeText[x.i].wert)).size;
    if (n + werte > best.n + (best.werte || 0)) best = { n, werte, f: median(teil.map((x) => x.f)) };
  }
  return best.n ? { faktor: best.f, treffer: best.n, werte: best.werte, von: zahlen.length } : null;
}

// Maßstab: { faktor, sicher, text, papier? }  (faktor = Meter je Einheit; null, wenn nichts zu finden ist)
export function massstabFinden(plan) {
  const m = massstabAusMassen(plan), gut = m && m.treffer >= 3 && m.werte >= 3 && m.treffer >= Math.min(8, m.von * 0.2);
  if (plan.quelle === "dwg") {
    const g = planGrenzen(plan), gr = Math.max(g.x2 - g.x1, g.y2 - g.y1);
    const namen = { 0.001: "Millimeter", 0.01: "Zentimeter", 0.1: "Dezimeter", 1: "Meter", 0.0254: "Zoll", 0.3048: "Fuß" };
    if (gut) for (const f of [0.001, 0.01, 1]) if (Math.abs(m.faktor / f - 1) < 0.015) return { faktor: f, sicher: true, text: `1 Einheit = 1 ${namen[f]}, mit ${m.treffer} Maßzahlen geprüft` };
    const dim = (plan.masse || []).map((x) => ({ w: masszahl(x.text), l: x.wert })).filter((x) => x.w && x.l > 0);
    if (dim.length >= 3) { const f = median(dim.map((x) => x.w / x.l)), k = [0.001, 0.01, 1].find((x) => Math.abs(f / x - 1) < 0.02); if (k) return { faktor: k, sicher: true, text: `1 Einheit = 1 ${namen[k]}, aus der Bemaßung` }; }
    if (plan.m_vorgabe && gr * plan.m_vorgabe > 3 && gr * plan.m_vorgabe < 400) return { faktor: plan.m_vorgabe, sicher: true, text: `1 Einheit = 1 ${namen[plan.m_vorgabe] || "?"} laut Datei` };
    const f = [0.001, 1, 0.01].find((x) => gr * x >= 5 && gr * x <= 150);
    return f ? { faktor: f, sicher: false, text: `1 Einheit = 1 ${namen[f]} geschätzt aus der Größe des Plans` } : { faktor: null, sicher: false, text: "Einheit unbekannt" };
  }
  const nenner = []; for (const t of plan.texte) for (const x of t.text.matchAll(/(?:^|[^\d:])1\s?:\s?(\d{2,4})(?!\d|\s?:)/g)) if (MASSSTAEBE.includes(Number(x[1]))) nenner.push(Number(x[1]));
  const eindeutig = [...new Set(nenner)];
  if (plan.papier) {
    if (gut) {
      const n = m.faktor / plan.papier, glatt = MASSSTAEBE.find((x) => Math.abs(n / x - 1) < 0.012);
      if (glatt) return { faktor: glatt * plan.papier, nenner: glatt, sicher: true, text: `Maßstab 1:${glatt}, mit ${m.treffer} Maßzahlen geprüft` };
      return { faktor: m.faktor, nenner: Math.round(n), sicher: true, text: `Plan ist nicht maßstäblich gedruckt (etwa 1:${Math.round(n)}). Der Maßstab kommt aus ${m.treffer} Maßzahlen` };
    }
    if (eindeutig.length) return { faktor: eindeutig[0] * plan.papier, nenner: eindeutig[0], sicher: false, text: eindeutig.length > 1 ? `Im Plan stehen mehrere Maßstäbe (${eindeutig.map((n) => "1:" + n).join(", ")}). Bitte prüfen` : `Maßstab 1:${eindeutig[0]} laut Plan. Bitte mit einem bekannten Maß prüfen` };
  }
  if (gut) return { faktor: m.faktor, sicher: m.treffer >= 5, text: `Maßstab aus ${m.treffer} Maßzahlen im Plan` };
  return { faktor: null, sicher: false, text: "Kein Maßstab gefunden" };
}
// Gedruckte und gemessene Raumflächen vergleichen: 1 = passt, sonst Korrekturfaktor für die Längen
export function flaechenProbe(raeume) {
  const q = raeume.filter((r) => r.flaeche_plan > 1 && r.flaeche > 0.5).map((r) => Math.sqrt(r.flaeche_plan / r.flaeche));
  if (q.length < 2) return null;
  const f = median(q), nah = q.filter((x) => Math.abs(x / f - 1) < 0.03).length;
  return { faktor: f, raeume: q.length, einig: nah >= Math.max(2, q.length * 0.6) };
}
