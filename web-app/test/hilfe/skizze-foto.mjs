// Erfundenes „Handyfoto“ eines ausgedruckten Grundrisses mit Handzeichnung: schräg, mit Schatten und Rauschen. Nur zum Testen.
import { entzerren, mal, umkehren, abbilden, ausPunkten, wandkanten } from "../../public/cad/skizze/lage.js";

export const zufall = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
/** striche: [{ p: [[x, y] …], farbe: [r, g, b], breite: m }], ecken: wo die vier Blattecken im Foto liegen (links unten, rechts unten, rechts oben, links oben) */
export function fotoMalen(p, gid, { striche = [], ecken, breite = 1600, hoehe = 1200, blatt = [-2.5, -3, 12.5, 11], rahmen = true, rauschen = 10 } = {}) {
  const px = 90, [x0, y0, x1, y1] = blatt, b = Math.round((x1 - x0) * px), h = Math.round((y1 - y0) * px), data = new Uint8ClampedArray(b * h * 4).fill(255), z = zufall(7);
  const strich = (a, c, dick, f) => {
    const A = [(a[0] - x0) * px, (y1 - a[1]) * px], C = [(c[0] - x0) * px, (y1 - c[1]) * px], r = Math.max(0.8, (dick * px) / 2), dx = C[0] - A[0], dy = C[1] - A[1], l2 = dx * dx + dy * dy || 1;
    for (let y = Math.max(0, Math.floor(Math.min(A[1], C[1]) - r - 1)); y < Math.min(h, Math.max(A[1], C[1]) + r + 2); y++) for (let x = Math.max(0, Math.floor(Math.min(A[0], C[0]) - r - 1)); x < Math.min(b, Math.max(A[0], C[0]) + r + 2); x++) {
      const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / l2)), k = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x - A[0] - t * dx, y - A[1] - t * dy))), i = (y * b + x) * 4; if (k > 0) for (let q = 0; q < 3; q++) data[i + q] = data[i + q] * (1 - k) + f[q] * k;
    }
  };
  for (const [a, c] of wandkanten(p, gid)) strich(a, c, 0.02, [40, 40, 45]);
  if (rahmen) { const r = [[x0 + 0.4, y0 + 0.3], [x1 - 0.3, y0 + 0.3], [x1 - 0.3, y1 - 0.3], [x0 + 0.4, y1 - 0.3]]; r.forEach((q, i) => strich(q, r[(i + 1) % 4], 0.025, [20, 20, 20])); strich([5, y0 + 0.3], [5, y0 + 1.6], 0.012, [20, 20, 20]); strich([5, y0 + 1.6], [x1 - 0.3, y0 + 1.6], 0.012, [20, 20, 20]); }
  for (const s of striche) for (let i = 1; i < s.p.length; i++) { // zittrig wie von Hand
    const [a, c] = [s.p[i - 1], s.p[i]], n = Math.max(2, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.25)); let v = a; for (let k = 1; k <= n; k++) { const w = k === n ? c : [a[0] + ((c[0] - a[0]) * k) / n + (z() - 0.5) * 0.05, a[1] + ((c[1] - a[1]) * k) / n + (z() - 0.5) * 0.05]; strich(v, w, s.breite || 0.035, s.farbe || [30, 60, 190]); v = w; }
  }
  const H = ausPunkten([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ecken), Hi = umkehren(H), aufBlatt = [px, 0, -x0 * px, 0, -px, y1 * px, 0, 0, 1];
  // entzerren() holt sich Bildpunkte über eine Matrix, das geht auch in die andere Richtung (y läuft dort nach oben)
  const f = entzerren({ data, width: b, height: h }, mal(aufBlatt, mal(Hi, [1, 0, 0, 0, -1, hoehe, 0, 0, 1])), { x0: 0, y0: 0, x1: breite, y1: hoehe }, 1);
  for (let y = 0; y < hoehe; y++) for (let x = 0; x < breite; x++) {
    const [X, Y] = abbilden(Hi, [x, y]), i = (y * breite + x) * 4, drauf = X > x0 && X < x1 && Y > y0 && Y < y1, licht = 0.72 + 0.25 * (x / breite) - 0.1 * (y / hoehe), r = (z() - 0.5) * rauschen;
    for (let q = 0; q < 3; q++) f.data[i + q] = drauf ? f.data[i + q] * licht + r : [120, 85, 60][q] + r * 1.5; f.data[i + 3] = 255;
  }
  return { bild: f, H };
}
