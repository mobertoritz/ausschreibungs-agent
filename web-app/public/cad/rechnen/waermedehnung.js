// =====================================================================
//  TGA-CAD – Wärmedehnung warmer Rohre
//  laengenaenderung(…)   mm für eine gerade Strecke
//  dehnung(…)            Längenänderung und was dort hin muss (Dehnungsbögen, Schenkellänge)
//  geradeStrecken(teile) gerade Strecken aus Rohrstücken im Raum, über Leitungsgrenzen hinweg
//  Werte: W.dehnung, dazu je Rohrart rohre.<art>.dehnung (mm je m und K) und .bogen (Beiwert für den Schenkel).
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { komma as kz } from "./netz.js";

export const laengenaenderung = (laenge, beiwert, kelvin) => laenge * beiwert * kelvin;
/** Schenkel eines U-Bogens in m: Beiwert · √(Außendurchmesser mm · Längenänderung mm) */
export const schenkel = (beiwert, da, mm) => beiwert * Math.sqrt(da * mm) / 1000;

/** { mm, kelvin, zuLang, boegen, schenkel, rechenweg } oder null, wenn die Rohrart keinen Dehnungswert hat */
export function dehnung({ laenge, rohr, da, temp, einbau, grenze }, { werte = WERTE_STANDARD } = {}) {
  const D = werte.dehnung, R = werte.rohre[rohr] || {}, von = einbau ?? D.einbau, ab = grenze ?? D.grenze; if (!(R.dehnung > 0)) return null;
  const kelvin = Math.max(0, temp - von), mm = laengenaenderung(laenge, R.dehnung, kelvin), zuLang = laenge >= ab - 1e-6 && mm > 0;
  const r = { mm, kelvin, zuLang, boegen: 0, schenkel: null, rechenweg: [`${R.name}: ${kz(R.dehnung, 4)} mm je Meter und Grad`, `Einbau bei ${kz(von, 0)} °C, Betrieb bei ${kz(temp, 0)} °C: ${kz(kelvin, 0)} Grad Unterschied`, `${kz(laenge, 1)} m × ${kz(R.dehnung, 4)} × ${kz(kelvin, 0)} = ${kz(mm, 1)} mm`] };
  if (!zuLang) { r.rechenweg.push(mm > 0 ? `Gerade Strecke unter ${kz(ab, 1)} m: Richtungswechsel und lose Schellen reichen meist` : "Das Rohr wird im Betrieb nicht wärmer als beim Einbau"); return r; }
  r.boegen = Math.floor(laenge / ab + 1e-6); // danach ist jedes gerade Stück kürzer als die Grenze
  if (R.bogen > 0 && da > 0) {
    const je = mm / r.boegen; r.schenkel = schenkel(R.bogen, da, je);
    r.rechenweg.push(`${r.boegen === 1 ? "Ein Dehnungsbogen" : `${r.boegen} Dehnungsbögen, je ${kz(je, 1)} mm`}: Schenkel ${kz(R.bogen, 1)} × √(${kz(da, 1)} mm × ${kz(je, 1)} mm) = ${kz(r.schenkel * 1000, 0)} mm`);
  }
  return r;
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], laenge = (a) => Math.hypot(...a);
const GERADE = 0.9986, NAH = 0.03; // 3 Grad; Abstand zweier Rohrenden in m
/**
 * teile = [{ a, b, …eigene Angaben }], a und b Punkte in m. noetig(teile, laenge) = kleinster Versatz in m, der die Strecke unterbricht:
 * Ein kürzerer Knick nimmt die Dehnung nicht auf, das Rohr zählt dahinter als dieselbe gerade Strecke.
 * → [{ laenge, teile }], jedes Rohrstück kommt in höchstens einer Strecke vor
 */
export function geradeStrecken(teile, noetig = () => 0) {
  const S = teile.map((t) => { const d = minus(t.b, t.a), l = laenge(d); return { t, l, d: d.map((x) => x / l), e: [t.a, t.b] }; }).filter((s) => s.l > 0.005), an = new Map(), key = (q) => q.map((x) => Math.floor(x / NAH));
  for (const s of S) for (const i of [0, 1]) { const k = key(s.e[i]).join(); an.set(k, [...(an.get(k) || []), { s, i }]); }
  const bei = (q) => { const [x, y, z] = key(q), l = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const h of an.get([x + a, y + b, z + c].join()) || []) if (laenge(minus(h.s.e[h.i], q)) <= NAH) l.push(h); return l; };
  const benutzt = new Set(), aus = [];
  for (const s of [...S].sort((a, b) => b.l - a.l)) {
    if (benutzt.has(s)) continue; benutzt.add(s);
    const g = { laenge: s.l, l: [s] };
    for (const seite of [1, 0]) {
      const r = seite ? s.d : s.d.map((x) => -x); let ende = s.e[seite];
      for (;;) {
        // Nächstes Stück in gleicher Richtung suchen, dazwischen höchstens ein kurzer Knick
        let gefunden = null; const offen = [{ q: ende, weg: 0, ueber: [] }], da = new Set();
        while (offen.length && !gefunden) {
          const o = offen.shift();
          for (const h of bei(o.q)) {
            if (benutzt.has(h.s) || da.has(h.s)) continue;
            const v = h.i ? h.s.d.map((x) => -x) : h.s.d, c = punkt(v, r), nach = h.s.e[1 - h.i];
            if (c > GERADE) { if (!o.ueber.length || noetig([...g.l, h.s].map((x) => x.t), g.laenge + h.s.l) > o.weg + 1e-6) { gefunden = { s: h.s, ende: nach }; break; } continue; }
            da.add(h.s); const weg = o.weg + h.s.l; if (c > -0.02 && o.ueber.length < 3 && weg < 3) offen.push({ q: nach, weg, ueber: [...o.ueber, h.s] });
          }
        }
        if (!gefunden) break;
        benutzt.add(gefunden.s); g.l.push(gefunden.s); g.laenge += gefunden.s.l; ende = gefunden.ende;
      }
    }
    aus.push({ laenge: g.laenge, teile: g.l.map((x) => x.t) });
  }
  return aus.sort((a, b) => b.laenge - a.laenge);
}
