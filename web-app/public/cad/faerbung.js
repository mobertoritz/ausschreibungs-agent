// =====================================================================
//  TGA-CAD – Leitungen oder Räume nach einem Wert einfärben (nur Anzeige, das Projekt bleibt unverändert)
//    faerbung(projekt, "dn") → { teile: { Element-Id: [Teile] }, farben: { Element-Id: Farbe }, legende: [{ farbe, text, meter }], hinweis }
//  Räume (raum_…): raumfarben.js, in der Legende steht dann anzahl statt meter.
//  teile ersetzen das Planbild der Leitungen und Stränge, farben gelten für den 3D-Körper (längster Abschnitt).
// =====================================================================
import { MEDIEN, abstand, leitungLaenge, punktZ } from "./modell.js";
import { hoehenText, szene, zahlDe } from "./szene.js";
import { bauAus } from "./hoehen.js";
import { RAUM_NACH, raumFaerbung } from "./raumfarben.js";

const REIHE = ["#2563eb", "#0891b2", "#16a34a", "#ca8a04", "#ea580c", "#dc2626", "#9d174d", "#7e22ce", "#334155"], GRAU = "#94a3b8";
export const NACH = { "": "Medium (normal)", dn: "Nennweite", v: "Fließgeschwindigkeit", r: "Druckverlust je Meter", gefaelle: "Gefälle", hoehe: "Höhe über Fußboden", stand: "Berechnet oder von Hand", ...RAUM_NACH };
// Stufen: [obere Grenze, Farbe, Text]
const STUFEN = {
  v: [[0.3, 0, "bis 0,3 m/s"], [0.5, 1, "bis 0,5 m/s"], [1, 2, "bis 1,0 m/s"], [2, 3, "bis 2,0 m/s"], [Infinity, 5, "über 2,0 m/s"]],
  r: [[50, 0, "bis 50 Pa/m"], [100, 2, "bis 100 Pa/m"], [500, 3, "bis 500 Pa/m"], [1500, 4, "bis 1500 Pa/m"], [Infinity, 5, "über 1500 Pa/m"]],
  gefaelle: [[0.05, 5, "ohne Gefälle"], [0.49, 4, "unter 0,5 %"], [0.99, 3, "0,5 bis unter 1 %"], [2.05, 2, "1 bis 2 %"], [5.05, 1, "über 2 bis 5 %"], [Infinity, 0, "über 5 %"]],
};

export function faerbung(p, nach) {
  if (!NACH[nach] || !nach) return { teile: {}, farben: {}, legende: [], hinweis: "" };
  if (RAUM_NACH[nach]) return raumFaerbung(p, nach);
  const L = p.elemente.filter((e) => e.typ === "leitung" || e.typ === "strang"), bau = bauAus((p.einstellungen || {}).routing), dns = [...new Set(L.flatMap((e) => (e.typ === "strang" ? [e.dnFest ? e.dn : e.dnBerechnet || e.dn] : [...(e.dnFest || !(e.abschnitte || []).length ? [e.dn] : e.abschnitte.map((a) => a.dn || e.dn))])))].sort((a, b) => a - b);
  const legende = new Map(), stufe = (art, w) => { const s = STUFEN[art].find((x) => w <= x[0]); return { farbe: REIHE[s[1]], text: s[2], rang: STUFEN[art].indexOf(s) }; }, grau = (text) => ({ farbe: GRAU, text, rang: 99 });
  const wert = (e, a, dn, lage) => {
    if (nach === "dn") { const i = dns.indexOf(dn); return { farbe: REIHE[dns.length > REIHE.length ? Math.floor((i * REIHE.length) / dns.length) : i], text: "DN " + dn, rang: i }; }
    if (nach === "stand") return e.dnFest ? { farbe: REIHE[4], text: "Nennweite von Hand festgelegt", rang: 1 } : a ? { farbe: REIHE[2], text: "berechnet", rang: 0 } : { farbe: REIHE[5], text: "noch nicht berechnet", rang: 2 };
    if (nach === "gefaelle") return MEDIEN[e.medium].gewerk !== "abwasser" || e.medium === "lu" || e.typ === "strang" || lage.senkrecht ? grau("kein Gefälle nötig") : stufe("gefaelle", lage.gefaelle);
    if (nach === "hoehe") { if (e.typ === "strang" || lage.senkrecht) return grau("senkrecht"); const z = lage.z; return z < -bau.aufbau ? { farbe: REIHE[7], text: "unter der Rohdecke", rang: 0 } : z < 0 ? { farbe: REIHE[0], text: "im Fußbodenaufbau", rang: 1 } : z < 1.2 ? { farbe: REIHE[2], text: `über Fußboden bis ${hoehenText(1.2)}`, rang: 2 } : { farbe: REIHE[4], text: `höher als ${hoehenText(1.2)}`, rang: 3 }; }
    const x = a && (nach === "v" ? a.geschwindigkeit : a.r); return x == null || !Number.isFinite(x) ? grau(a ? "kein Wert, zum Beispiel Abwasser" : "noch nicht berechnet") : stufe(nach, x);
  };
  const farben = {}, stueck = {}; // stueck: Element-Id → [{ s0, s1, farbe }]
  const merke = (x, m) => { const k = x.farbe + x.text; if (!legende.has(k)) legende.set(k, { ...x, meter: 0 }); legende.get(k).meter += m; };
  for (const e of L) {
    if (e.typ === "strang") { const x = wert(e, e.berechnet, e.dnFest ? e.dn : e.dnBerechnet || e.dn, {}); farben[e.id] = x.farbe; stueck[e.id] = [{ s0: 0, s1: Infinity, farbe: x.farbe }]; merke(x, 0); continue; }
    let s = 0; const l = []; stueck[e.id] = l;
    for (let i = 1; i < e.punkte.length; i++) {
      const a = e.punkte[i - 1], b = e.punkte[i], flach = abstand(a, b), dz = punktZ(e, b) - punktZ(e, a), len = Math.hypot(flach, dz), echte = a[2] != null || b[2] != null; if (len < 1e-6) continue;
      const grenzen = [s, ...(e.abschnitte || []).map((x) => x.bis).filter((x) => x > s + 1e-4 && x < s + len - 1e-4), s + len].sort((x, y) => x - y);
      for (let k = 1; k < grenzen.length; k++) {
        const m = (grenzen[k - 1] + grenzen[k]) / 2, ab = (e.abschnitte || []).find((x) => m >= x.von && m <= x.bis), t = (m - s) / len;
        const x = wert(e, ab, e.dnFest ? e.dn : (ab && ab.dn) || e.dn, { senkrecht: flach < 0.002, gefaelle: echte ? (Math.abs(dz) / (flach || 1)) * 100 : e.gefaelle || 0, z: punktZ(e, a) + dz * t });
        const vor = l[l.length - 1]; if (vor && vor.farbe === x.farbe) vor.s1 = grenzen[k]; else l.push({ s0: grenzen[k - 1], s1: grenzen[k], farbe: x.farbe });
        merke(x, grenzen[k] - grenzen[k - 1]);
      }
      s += len;
    }
    farben[e.id] = l.length ? l.reduce((a, b) => (b.s1 - b.s0 > a.s1 - a.s0 ? b : a)).farbe : GRAU;
  }
  const teile = {}, nachId = new Map(L.map((e) => [e.id, e]));
  // Eingefärbt wird immer der Einstrich: im Mehrstrich hätte ein Rohr mehrere Kanten und keine klare Farbe je Abschnitt
  const { rohrdarstellung: _, ...einst } = p.einstellungen || {}, einfach = { ...p, einstellungen: einst, elemente: p.elemente.map((e) => (e.stil && nachId.has(e.id) ? { ...e, stil: undefined } : e)) };
  for (const g of p.geschosse) for (const t of szene(einfach, g.id, { alleLayer: true })) {
    const e = nachId.get(t.e); if (!e) continue; const aus = teile[e.id] || (teile[e.id] = []);
    if (!t.p || e.typ === "strang" || t.zu || stueck[e.id].length < 2) { aus.push({ ...t, farbe: farben[e.id], linie: "voll" }); continue; }
    for (const x of stueck[e.id]) { const q = ausschnitt(e, x.s0, x.s1); if (q.length > 1) aus.push({ ...t, p: q, farbe: x.farbe, linie: "voll" }); }
  }
  const rechnen = ["v", "r"].includes(nach) && !L.some((e) => (e.abschnitte || []).length || e.berechnet);
  return { teile, farben, legende: [...legende.values()].sort((a, b) => a.rang - b.rang).map(({ farbe, text, meter }) => ({ farbe, text, meter: zahlDe(meter, 1) })), hinweis: !L.length ? "Es gibt noch keine Leitungen." : rechnen ? "Dafür zuerst „Berechnen“ ausführen und die Dimensionen eintragen." : "" };
}
// Grundriss-Punkte der Leitung zwischen zwei Stationen
function ausschnitt(e, s0, s1) {
  const aus = [], ges = leitungLaenge(e); let s = 0; s1 = Math.min(s1, ges);
  const rein = (q) => { const l = aus[aus.length - 1]; if (!l || abstand(l, q) > 1e-4) aus.push([q[0], q[1]]); };
  for (let i = 1; i < e.punkte.length; i++) {
    const a = e.punkte[i - 1], b = e.punkte[i], l = Math.hypot(abstand(a, b), punktZ(e, b) - punktZ(e, a)), von = Math.max(s0, s), bis = Math.min(s1, s + l);
    if (l > 1e-9 && bis > von - 1e-9) for (const x of [von, bis]) { const t = (x - s) / l; rein([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    s += l;
  }
  return aus;
}
