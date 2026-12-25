// Kleine Geometrie-Helfer fürs Einlesen von Grundrissen. Punkte sind [x, y], Winkel im Bogenmaß.
export const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const runden = (z, n = 3) => { const f = 10 ** n; return Math.round(z * f) / f; };
export const median = (l) => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function flaeche(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}
export function punktInPoly(x, y, poly) {
  let innen = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}
export function abstandStrecke(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
// Schnittpunkt zweier Geraden, je durch Punkt und Richtung gegeben (null = parallel)
export function schnitt(p, r, q, s) {
  const n = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(n) < 1e-6 * Math.hypot(...r) * Math.hypot(...s)) return null;
  const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / n;
  return [p[0] + t * r[0], p[1] + t * r[1]];
}
// Kreis durch drei Punkte (null, wenn sie auf einer Geraden liegen)
export function kreisDurch(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const q = (p) => p[0] * p[0] + p[1] * p[1];
  const m = [(q(a) * (b[1] - c[1]) + q(b) * (c[1] - a[1]) + q(c) * (a[1] - b[1])) / d, (q(a) * (c[0] - b[0]) + q(b) * (a[0] - c[0]) + q(c) * (b[0] - a[0])) / d];
  return { m, r: abstand(a, m) };
}
// Umgrenzung einer Punktliste
export function grenzen(punkte) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [x, y] of punkte) { if (x < x1) x1 = x; if (y < y1) y1 = y; if (x > x2) x2 = x; if (y > y2) y2 = y; }
  return x1 <= x2 ? { x1, y1, x2, y2 } : { x1: 0, y1: 0, x2: 0, y2: 0 };
}
// Vereinfachen (Douglas-Peucker), offener Linienzug
export function vereinfachen(p, tol) {
  if (p.length < 3) return p;
  const behalten = new Uint8Array(p.length); behalten[0] = behalten[p.length - 1] = 1;
  const stapel = [[0, p.length - 1]];
  while (stapel.length) {
    const [i, j] = stapel.pop(); let best = 0, k = -1;
    for (let m = i + 1; m < j; m++) { const d = abstandStrecke(p[m], p[i], p[j]); if (d > best) { best = d; k = m; } }
    if (best > tol) { behalten[k] = 1; stapel.push([i, k], [k, j]); }
  }
  return p.filter((_, i) => behalten[i]);
}
