// =====================================================================
//  TGA-CAD – Handskizze: Foto passend auf den Plan legen (reines JS, ohne Oberfläche)
//
//  Ein Ausdruck wird meist schräg fotografiert. Aus einem Rechteck wird dabei ein schiefes Viereck. Eine Matrix H mit
//  neun Zahlen beschreibt das genau: H macht aus einem Punkt im Plan (Meter) den Bildpunkt im Foto.
//
//  So findet lageFinden() die Matrix, ohne KI:
//   1. Kanten im Foto suchen und daraus lange gerade Linien
//   2. Die Linien laufen in zwei Richtungen auf je einen Fluchtpunkt zu. Damit ist die Schräge bekannt.
//   3. Die Abstände der Wände im Plan mit den Abständen der Linien im Foto vergleichen, für alle vier Drehungen des Blatts
//   4. Die besten Treffer an den Wandkanten nachziehen und den besten nehmen
//  Ist das Ergebnis nicht eindeutig, steht sicher = false. Dann zieht der Anwender vier Punkte selbst.
// =====================================================================
import { abstand } from "../modell.js";

// --- Matrizen (Liste mit 9 Zahlen, zeilenweise) ---------------------------------------------
export const mal = (A, B) => { const r = Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j]; return r; };
export function umkehren(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-300) return null;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((x) => x / det);
}
export const abbilden = (H, [x, y]) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
// Lineares Gleichungssystem A·x = b, null = nicht lösbar
function loesen(A, b) {
  const n = b.length, M = A.map((z, i) => [...z, b[i]]);
  for (let i = 0; i < n; i++) {
    let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[k][i])) k = j;
    if (Math.abs(M[k][i]) < 1e-12) return null; [M[i], M[k]] = [M[k], M[i]];
    for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; if (f) for (let l = i; l <= n; l++) M[j][l] -= f * M[i][l]; }
  }
  return M.map((z, i) => z[n] / z[i]);
}
// Punkte auf handliche Größe bringen, sonst rechnet es sich ungenau
function norm(l) { const m = [0, 1].map((k) => l.reduce((s, q) => s + q[k], 0) / l.length), d = l.reduce((s, q) => s + abstand(q, m), 0) / l.length || 1; return [1 / d, 0, -m[0] / d, 0, 1 / d, -m[1] / d, 0, 0, 1]; }
/** Matrix aus vier Paaren: plan[i] (Meter) liegt im Foto bei foto[i]. null = drei Punkte auf einer Linie oder überkreuzt */
export function ausPunkten(plan, foto) {
  const kreuz = (l, i) => { const [a, b, c] = [l[i], l[(i + 1) % 4], l[(i + 2) % 4]]; return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / ((abstand(a, b) * abstand(b, c)) || 1); };
  const f = [0, 1, 2, 3].map((i) => kreuz(foto, i)); if (f.some((x) => Math.abs(x) < 0.03) || f.some((x) => Math.sign(x) !== Math.sign(f[0]))) return null;
  const P = norm(plan), F = norm(foto), A = [], b = [];
  plan.forEach((q, i) => { const [X, Y] = abbilden(P, q), [u, v] = abbilden(F, foto[i]); A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y], [0, 0, 0, X, Y, 1, -v * X, -v * Y]); b.push(u, v); });
  const h = loesen(A, b); if (!h) return null; return mal(umkehren(F), mal([...h, 1], P));
}
/** Spiegelverkehrt oder verdreht hinter dem Bild? Der Plan hat y nach oben, das Foto y nach unten: gesund ist ein negatives Vorzeichen */
export function gesund(H, punkte) { if (!H || H.some((x) => !Number.isFinite(x))) return false; const w = punkte.map((q) => H[6] * q[0] + H[7] * q[1] + H[8]), d = H[0] * (H[4] * H[8] - H[5] * H[7]) - H[1] * (H[3] * H[8] - H[5] * H[6]) + H[2] * (H[3] * H[7] - H[4] * H[6]); return w.every((x) => x * w[0] > 0) && d * Math.sign(w[0]) < 0; }

// --- Kanten im Foto -------------------------------------------------------------------------
/** Foto verkleinern und in Grau: bild = { data (RGBA), width, height } → { g, b, h, f } (f = Bildpunkt klein / Bildpunkt Foto) */
function grau(bild, lang = 1100) {
  const f = Math.min(1, lang / Math.max(bild.width, bild.height)), b = Math.max(1, Math.round(bild.width * f)), h = Math.max(1, Math.round(bild.height * f)), g = new Float32Array(b * h), d = bild.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
    const x0 = Math.floor((x * bild.width) / b), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * bild.width) / b)), y0 = Math.floor((y * bild.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * bild.height) / h)); let s = 0, n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * bild.width + i) * 4; s += 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]; n++; }
    g[y * b + x] = s / n;
  }
  return { g, b, h, f };
}
function kantenbild({ g, b, h }) {
  const w = new Float32Array(b * h), nx = new Float32Array(b * h), ny = new Float32Array(b * h), hist = new Uint32Array(1024);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < b - 1; x++) {
    const k = y * b + x, dx = g[k - b + 1] + 2 * g[k + 1] + g[k + b + 1] - g[k - b - 1] - 2 * g[k - 1] - g[k + b - 1], dy = g[k + b - 1] + 2 * g[k + b] + g[k + b + 1] - g[k - b - 1] - 2 * g[k - b] - g[k - b + 1], l = Math.hypot(dx, dy);
    w[k] = l; if (l) { nx[k] = dx / l; ny[k] = dy / l; } hist[Math.min(1023, l | 0)]++;
  }
  // Schwelle: höchstens ein Zehntel der Fläche ist Kante, und Papierkorn zählt nie
  let n = 0, t = 1023; for (; t > 40 && n < 0.1 * b * h; t--) n += hist[t];
  const punkte = [];
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < b - 2; x++) {
    const k = y * b + x; if (w[k] < t) continue;
    const s = Math.round(nx[k]) + Math.round(ny[k]) * b; if (w[k] < w[k + s] || w[k] <= w[k - s]) continue;
    punkte.push([x, y, nx[k], ny[k]]);
  }
  return punkte;
}
// Lange gerade Linien: [{ n:[a, b], c, m:[x, y], z }], a·x + b·y = c, m = Mitte, z = Anzahl Kantenpunkte
function geraden(punkte, b, h, max = 70) {
  const W = 180, D = Math.ceil(Math.hypot(b, h)), R = D + 1, feld = new Int32Array(W * R), c = [], s = []; for (let i = 0; i < W; i++) { c.push(Math.cos((i * Math.PI) / W)); s.push(Math.sin((i * Math.PI) / W)); }
  const wo = punkte.map(([x, y, a, e]) => { let w = Math.round((Math.atan2(e, a) * W) / Math.PI); w = ((w % W) + W) % W; return w; });
  const stimme = (i, v) => { const [x, y] = punkte[i]; for (let q = -2; q <= 2; q++) { const w = (wo[i] + q + W) % W; feld[w * R + ((Math.round(x * c[w] + y * s[w]) + D) >> 1)] += v; } };
  for (let i = 0; i < punkte.length; i++) stimme(i, 1);
  const frei = new Uint8Array(punkte.length).fill(1), aus = [], min = 0.05 * Math.max(b, h);
  while (aus.length < max) {
    let best = 0, k = -1; for (let i = 0; i < feld.length; i++) if (feld[i] > best) { best = feld[i]; k = i; } if (best < min) break;
    let w = Math.floor(k / R), a = c[w], e = s[w], r = (k - w * R) * 2 - D + 0.5, l = [];
    for (const weit of [3, 1.6]) { // Ausgleichsgerade durch die Punkte, die dazugehören
      l = []; for (let i = 0; i < punkte.length; i++) if (frei[i] && Math.abs(punkte[i][0] * a + punkte[i][1] * e - r) < weit && Math.abs(punkte[i][2] * a + punkte[i][3] * e) > 0.985) l.push(i); if (l.length < 8) break;
      let mx = 0, my = 0; for (const i of l) { mx += punkte[i][0]; my += punkte[i][1]; } mx /= l.length; my /= l.length; let xx = 0, xy = 0, yy = 0; for (const i of l) { const p = punkte[i][0] - mx, q = punkte[i][1] - my; xx += p * p; xy += p * q; yy += q * q; }
      const g = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2; a = Math.cos(g); e = Math.sin(g); r = mx * a + my * e;
    }
    feld[k] = 0; if (l.length < Math.max(8, 0.6 * min)) continue;
    for (const i of l) { stimme(i, -1); frei[i] = 0; }
    aus.push({ n: [a, e], c: r, m: [l.reduce((t, i) => t + punkte[i][0], 0) / l.length, l.reduce((t, i) => t + punkte[i][1], 0) / l.length], z: l.length });
  }
  return aus;
}
// Abstand jedes Bildpunkts zur nächsten Kante (Bildpunkte), höchstens 60
function abstandsbild(punkte, b, h) {
  const d = new Float32Array(b * h).fill(60); for (const [x, y] of punkte) d[y * b + x] = 0; const q = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) { const k = y * b + x; if (x) d[k] = Math.min(d[k], d[k - 1] + 1); if (y) { d[k] = Math.min(d[k], d[k - b] + 1); if (x) d[k] = Math.min(d[k], d[k - b - 1] + q); if (x < b - 1) d[k] = Math.min(d[k], d[k - b + 1] + q); } }
  for (let y = h - 1; y >= 0; y--) for (let x = b - 1; x >= 0; x--) { const k = y * b + x; if (x < b - 1) d[k] = Math.min(d[k], d[k + 1] + 1); if (y < h - 1) { d[k] = Math.min(d[k], d[k + b] + 1); if (x) d[k] = Math.min(d[k], d[k + b - 1] + q); if (x < b - 1) d[k] = Math.min(d[k], d[k + b + 1] + q); } }
  return d;
}

// --- Fluchtpunkte ---------------------------------------------------------------------------
const kreuz3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], laenge3 = (v) => Math.hypot(...v), eins = (v) => { const l = laenge3(v) || 1; return v.map((x) => x / l); };
// Kleinster Eigenvektor einer symmetrischen 3×3-Matrix = Punkt, der allen Geraden am nächsten liegt
function kleinster(S, start) { const e = (S[0] + S[4] + S[8]) * 1e-9 + 1e-15, inv = umkehren(S.map((x, i) => x + (i % 4 ? 0 : e))); if (!inv) return start; let v = start; for (let i = 0; i < 30; i++) v = eins([0, 1, 2].map((j) => inv[j * 3] * v[0] + inv[j * 3 + 1] * v[1] + inv[j * 3 + 2] * v[2])); return v; }
function fluchtpunkt(G, erlaubt) {
  const passt = (g, v) => { const d = [v[0] - v[2] * g.q[0], v[1] - v[2] * g.q[1]], l = Math.hypot(...d) || 1; return Math.abs(d[0] * g.n[0] + d[1] * g.n[1]) / l < 0.022; }; // rund 1,3°
  let best = null;
  for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
    const v = eins(kreuz3(G[i].l, G[j].l)); if (!laenge3(v) || !erlaubt(v)) continue;
    let s = 0; for (const g of G) if (passt(g, v)) s += g.z; if (!best || s > best.s) best = { v, s };
  }
  if (!best) return null; let l = [];
  for (let k = 0; k < 4; k++) { l = G.filter((g) => passt(g, best.v)); const S = Array(9).fill(0); for (const g of l) for (let i = 0; i < 9; i++) S[i] += g.z * g.l[(i / 3) | 0] * g.l[i % 3]; const v = kleinster(S, best.v); if (!erlaubt(v)) break; best.v = v; }
  return { v: best.v, l };
}

// --- Wände vergleichen ----------------------------------------------------------------------
// Lagen gleicher Richtung: A = Wandkanten im Plan [[Lage, Länge]], B = Linien im Foto [[Lage, Gewicht]]. → [{ s, t, w }], Foto = s · Plan + t
function reihen(A, B, vz) {
  const aus = [], a0 = Math.min(...A.map((x) => x[0])), a1 = Math.max(...A.map((x) => x[0])), weit = a1 - a0; if (weit < 0.5) return aus;
  const stark = [...A].sort((x, y) => y[1] - x[1]).slice(0, 14), linien = [...B].sort((x, y) => y[1] - x[1]).slice(0, 34), b0 = Math.min(...B.map((x) => x[0])) - 0.03, b1 = Math.max(...B.map((x) => x[0])) + 0.03;
  for (const p of stark) for (const q of stark) {
    if (q[0] - p[0] < 0.3 * weit) continue;
    for (const u of linien) for (const v of linien) {
      const s = (v[0] - u[0]) / (q[0] - p[0]); if (s * vz <= 0 || Math.abs(s) * weit < 0.35 || Math.abs(s) * weit > 6) continue;
      const t = u[0] - s * p[0]; let gut = 0, alle = 0, sichtbar = 0;
      for (const x of A) { alle += x[1]; const y = s * x[0] + t; if (y < b0 || y > b1) continue; sichtbar += x[1]; let d = 1; for (const z of linien) d = Math.min(d, Math.abs(z[0] - y)); if (d < 0.014) gut += x[1] * (1 - d / 0.02); }
      if (sichtbar < 0.45 * alle) continue;
      const von = Math.min(s * a0, s * a1) + t - 0.01, bis = Math.max(s * a0, s * a1) + t + 0.01; let erkl = 0, drin = 0;
      for (const z of linien) if (z[0] > von && z[0] < bis) { drin += z[1]; let d = 1; for (const x of A) d = Math.min(d, Math.abs(s * x[0] + t - z[0])); if (d < 0.014) erkl += z[1]; }
      aus.push({ s, t, w: (gut / sichtbar) * (0.35 + 0.65 * (drin ? erkl / drin : 0)) * (0.6 + 0.4 * (sichtbar / alle)) });
    }
  }
  aus.sort((x, y) => y.w - x.w); const l = [];
  for (const x of aus) { if (l.length >= 14) break; if (!l.some((y) => Math.abs(y.s / x.s - 1) < 0.015 && Math.abs(y.s * a0 + y.t - x.s * a0 - x.t) < 0.015)) l.push(x); }
  return l;
}
const zusammen = (l, nah) => { const r = []; for (const [x, g] of l.sort((a, b) => a[0] - b[0])) { const e = r[r.length - 1]; if (e && x - e[0] < nah) { e[0] = (e[0] * e[1] + x * g) / (e[1] + g); e[1] += g; } else r.push([x, g]); } return r; };

/** Wandkanten eines Geschosses als Strecken [[a, b]] (Meter), Öffnungen ausgespart, dazu deren Leibungen */
export function wandkanten(p, gid) {
  const aus = [];
  for (const w of p.elemente) {
    if (w.typ !== "wand" || w.geschoss !== gid) continue; const l = abstand(w.a, w.b); if (l < 0.05) continue;
    const u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], n = [-u[1], u[0]], q = (s, v) => [w.a[0] + u[0] * s + n[0] * v, w.a[1] + u[1] * s + n[1] * v], d = w.dicke / 2;
    const loch = p.elemente.filter((o) => o.typ === "oeffnung" && o.wand === w.id).map((o) => [Math.max(0, o.abstand - o.breite / 2), Math.min(l, o.abstand + o.breite / 2), o.art]).sort((a, b) => a[0] - b[0]);
    for (const v of [d, -d]) { let s = 0; for (const [a, b, art] of loch) { if (art !== "tuer") continue; if (a - s > 0.05) aus.push([q(s, v), q(a, v)]); s = Math.max(s, b); } if (l - s > 0.05) aus.push([q(s, v), q(l, v)]); }
    for (const [a, b] of loch) aus.push([q(a, -d), q(a, d)], [q(b, -d), q(b, d)]);
  }
  return aus;
}
function proben(kanten, schritt) {
  const r = [], L = kanten.reduce((s, [a, b]) => s + abstand(a, b), 0), dicht = Math.max(schritt, L / 1500);
  for (const [a, b] of kanten) { const l = abstand(a, b), n = Math.max(1, Math.round(l / dicht)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; r.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }); } }
  return r;
}
// Vier Punkte am Gebäude, die möglichst weit auseinanderliegen, gegen den Uhrzeigersinn ab links unten
export function griffpunkte(p, gid) {
  const l = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid).flatMap((w) => [w.a, w.b]); if (!l.length) return null;
  const aussen = (sx, sy) => l.reduce((b, q) => (q[0] * sx + q[1] * sy > b[0] * sx + b[1] * sy + 1e-6 ? q : b)); let r = [aussen(-1, -1), aussen(1, -1), aussen(1, 1), aussen(-1, 1)].map((q) => [q[0], q[1]]);
  const x = l.map((q) => q[0]), y = l.map((q) => q[1]), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y);
  const spitz = r.some((q, i) => { const a = r[(i + 3) % 4], b = r[(i + 1) % 4], k = (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]); return k < 0.15 * (x1 - x0) * (y1 - y0); });
  return spitz ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] : r;
}

/** Foto vorbereiten. Teuer (rund 1 s), deshalb einmal je Foto. */
export function fotoVorbereiten(bild) {
  const k = grau(bild), punkte = kantenbild(k), { b, h, f } = k, sx = b / bild.width, sy = h / bild.height;
  // Je Richtung ein eigenes Abstandsbild: Eine waagerechte Wand darf nicht an senkrechten Strichen hängen bleiben
  const RICHT = 6, bilder = Array.from({ length: RICHT }, (_, i) => { const w = (i * Math.PI) / RICHT, c = Math.cos(w), s = Math.sin(w); return abstandsbild(punkte.filter((q) => Math.abs(q[2] * c + q[3] * s) > 0.9), b, h); });
  return { b, h, f, sx, sy, punkte, bilder, RICHT };
}
const abstandBei = (F, x, y, n) => { if (x < 1 || y < 1 || x >= F.b - 1 || y >= F.h - 1) return null; let w = Math.round((Math.atan2(n[1], n[0]) * F.RICHT) / Math.PI); w = ((w % F.RICHT) + F.RICHT) % F.RICHT; return F.bilder[w][Math.round(y) * F.b + Math.round(x)]; };
const wirf = (H, s) => { const q = abbilden(H, s.p), r = abbilden(H, [s.p[0] + s.u[0] * 0.01, s.p[1] + s.u[1] * 0.01]), l = abstand(q, r) || 1; return { q, n: [-(r[1] - q[1]) / l, (r[0] - q[0]) / l] }; };
// Wie gut liegen die Wandkanten auf Kanten im Foto? 0 bis 1. H bezieht sich auf das verkleinerte Foto
function guete(F, S, H, weit = 2.5) {
  let n = 0, s = 0; for (const x of S) { const { q, n: no } = wirf(H, x), d = abstandBei(F, q[0], q[1], no); if (d == null) continue; n++; s += Math.exp(-((d / weit) ** 2)); }
  return n < 0.4 * S.length || n < 20 ? 0 : (s / n) * (0.75 + 0.25 * (n / S.length));
}
// Matrix an die Kanten im Foto heranziehen
function nachziehen(F, S, H0, weiten = [14, 9, 6, 4, 3, 3]) {
  const P = norm(S.map((x) => x.p)), Pi = umkehren(P), Q = [2 / F.b, 0, -1, 0, 2 / F.b, -F.h / F.b, 0, 0, 1], Qi = umkehren(Q); let H = H0;
  for (const weit of weiten) {
    let M = mal(Q, mal(H, Pi)); if (Math.abs(M[8]) < 1e-9) return H; M = M.map((x) => x / M[8]);
    const A = Array.from({ length: 8 }, () => Array(8).fill(0)), b = Array(8).fill(0); let n = 0;
    for (const s of S) {
      const { q, n: no } = wirf(H, s); let best = null;
      for (let k = 0; k <= weit && best == null; k++) for (const v of k ? [k, -k] : [0]) { const d = abstandBei(F, q[0] + no[0] * v, q[1] + no[1] * v, no); if (d != null && d < 0.8) { best = v; break; } }
      if (best == null) continue; n++;
      const [X, Y] = abbilden(P, s.p), w = M[6] * X + M[7] * Y + 1, u = (M[0] * X + M[1] * Y + M[2]) / w, v = (M[3] * X + M[4] * Y + M[5]) / w, [a, e] = no, g = 1 / (1 + (best / (0.4 * weit)) ** 2);
      const J = [a * X, a * Y, a, e * X, e * Y, e, -(a * u + e * v) * X, -(a * u + e * v) * Y].map((x) => x / w), r = (best * 2) / F.b;
      for (let i = 0; i < 8; i++) { b[i] += g * J[i] * r; for (let j = 0; j < 8; j++) A[i][j] += g * J[i] * J[j]; }
    }
    if (n < 16) return H; for (let i = 0; i < 8; i++) A[i][i] += 1e-6 * n;
    const d = loesen(A, b); if (!d) return H; H = mal(Qi, mal([...M.slice(0, 8).map((x, i) => x + d[i]), 1], P));
  }
  return H;
}
const insKleine = (F, H) => mal([F.sx, 0, 0, 0, F.sy, 0, 0, 0, 1], H), insFoto = (F, H) => { const r = mal([1 / F.sx, 0, 0, 0, 1 / F.sy, 0, 0, 0, 1], H); return r.map((x) => x / (r[8] || 1)); };

/** Von Hand grob gelegt: an den Wandkanten einrasten. → { H, guete } */
export function einrasten(F, p, gid, H) {
  const S = proben(wandkanten(p, gid), 0.08), grob = S.filter((_, i) => i % 3 === 0), punkte = S.map((x) => x.p), alt = insKleine(F, H), Q = griffpunkte(p, gid);
  let best = { H: alt, guete: guete(F, S, alt) }; const probiere = (von) => { const h = nachziehen(F, S, von), g = gesund(h, punkte) ? guete(F, S, h) : 0; if (g > best.guete) best = { H: h, guete: g }; };
  probiere(alt);
  // Eine Ecke liegt daneben: jede der vier Ecken im Umkreis probieren, sonst rastet eine Wand an ihrer eigenen Rückseite ein
  let f = Q.map((q) => abbilden(alt, q)); for (const weite of [9, 9, 4]) for (let i = 0; i < 4; i++) {
    let top = null; for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) { const l = f.map((q, k) => (k === i ? [q[0] + x * weite, q[1] + y * weite] : q)), h = ausPunkten(Q, l); if (!h || !gesund(h, punkte)) continue; const g = guete(F, grob, h, 6) - 0.0004 * Math.hypot(x, y); if (!top || g > top.g) top = { g, l, h }; }
    if (top) { f = top.l; if (best.guete < 0.85) probiere(top.h); }
  }
  return best.H === alt ? { H, guete: best.guete } : { H: insFoto(F, best.H), guete: best.guete };
}
export const lageGuete = (F, p, gid, H) => guete(F, proben(wandkanten(p, gid), 0.08), insKleine(F, H));

/** Lage selbst finden. → { H, guete, sicher } oder null (kein Gebäude im Bild gefunden) */
export function lageFinden(F, p, gid) {
  const kanten = wandkanten(p, gid), W = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid); if (!kanten.length) return null;
  const hw = F.b / 2, G = geraden(F.punkte, F.b, F.h).map((g) => { const q = [(g.m[0] - F.b / 2) / hw, (g.m[1] - F.h / 2) / hw], c = q[0] * g.n[0] + q[1] * g.n[1]; return { ...g, q, l: eins([g.n[0], g.n[1], -c]) }; }); if (G.length < 5) return null;
  const weg = (v) => Math.hypot(v[0], v[1]) > 1.3 * Math.abs(v[2]); // Fluchtpunkte liegen nie mitten im Bild
  const f1 = fluchtpunkt(G, weg); if (!f1) return null; const r1 = eins([f1.v[0], f1.v[1], 0]);
  const f2 = fluchtpunkt(G.filter((g) => !f1.l.includes(g)), (v) => weg(v) && Math.abs(eins([v[0], v[1], 0]).reduce((s, x, i) => s + x * r1[i], 0)) < 0.64); if (!f2) return null;
  // M: entzerrte Ebene → Foto (gedachte Einheiten um die Bildmitte)
  const v1 = f1.v.map((x) => x / Math.hypot(f1.v[0], f1.v[1])), v2 = f2.v.map((x) => x / Math.hypot(f2.v[0], f2.v[1])), M = [v1[0], v2[0], 0, v1[1], v2[1], 0, v1[2], v2[2], 1], dreh = Math.sign(v1[0] * v2[1] - v1[1] * v2[0]);
  const lageVon = (g, k) => { const l = [0, 1, 2].map((i) => M[i] * g.l[0] + M[3 + i] * g.l[1] + M[6 + i] * g.l[2]); return -l[2] / l[k]; }, linien = (f, k) => zusammen(f.l.map((g) => [lageVon(g, k), g.z]).filter((x) => Math.abs(x[0]) < 3), 0.004), BY = linien(f1, 1), BX = linien(f2, 0); if (BX.length < 2 || BY.length < 2) return null;
  // Plan so drehen, dass die meisten Wände gerade liegen
  let cw = 0, sw = 0; for (const w of W) { const l = abstand(w.a, w.b), a = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 4; cw += l * Math.cos(a); sw += l * Math.sin(a); } const wi = Math.atan2(sw, cw) / 4, c = Math.cos(wi), s = Math.sin(wi), T = [c, s, 0, -s, c, 0, 0, 0, 1];
  const AX = [], AY = []; for (const w of W) { const a = abbilden(T, w.a), b = abbilden(T, w.b), l = abstand(a, b), d = w.dicke / 2; if (Math.abs(a[1] - b[1]) < 0.03 * l) AY.push([(a[1] + b[1]) / 2 - d, l], [(a[1] + b[1]) / 2 + d, l]); else if (Math.abs(a[0] - b[0]) < 0.03 * l) AX.push([(a[0] + b[0]) / 2 - d, l], [(a[0] + b[0]) / 2 + d, l]); }
  const ax = zusammen(AX, 0.012), ay = zusammen(AY, 0.012); if (ax.length < 2 || ay.length < 2) return null;
  const S = proben(kanten, 0.08), grob = S.filter((_, i) => i % 4 === 0), alle = S.map((x) => x.p), N = [hw, 0, F.b / 2, 0, hw, F.h / 2, 0, 0, 1], R = (A, B) => ({ 1: reihen(A, B, 1), [-1]: reihen(A, B, -1) }), gerade = [R(ax, BX), R(ay, BY)], quer = [R(ax, BY), R(ay, BX)], treffer = [];
  for (const q of [0, 1]) for (const vx of [1, -1]) {
    const vy = -vx * dreh * (q ? -1 : 1), [lx, ly] = q ? [quer[0][vx], quer[1][vy]] : [gerade[0][vx], gerade[1][vy]], l = [];
    for (const X of lx) for (const Y of ly) {
      const verh = Math.abs(X.s / Y.s); if (verh < 0.42 || verh > 2.4) continue;
      const E = q ? [0, Y.s, Y.t, X.s, 0, X.t, 0, 0, 1] : [X.s, 0, X.t, 0, Y.s, Y.t, 0, 0, 1], H = mal(N, mal(M, mal(E, T))); if (!gesund(H, alle)) continue;
      l.push({ H, w: guete(F, grob, H, 5) });
    }
    l.sort((a, b) => b.w - a.w); let best = null;
    for (const x of l.slice(0, 8)) { const H = nachziehen(F, S, x.H), w = gesund(H, alle) ? guete(F, S, H) : 0; if (!best || w > best.w) best = { H, w }; }
    if (best) treffer.push(best);
  }
  treffer.sort((a, b) => b.w - a.w); const [a, b] = treffer; if (!a || a.w < 0.3) return null;
  return { H: insFoto(F, a.H), guete: a.w, sicher: a.w > 0.7 && (!b || a.w - b.w > 0.06) };
}

// --- Entzerren ------------------------------------------------------------------------------
/** Ausschnitt des Plans, den das Foto zeigt: Gebäude mit Rand ringsum { x0, y0, x1, y1 } in Metern */
export function planRahmen(p, gid, rand = 1) { const l = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid).flatMap((w) => [w.a, w.b]), x = l.map((q) => q[0]), y = l.map((q) => q[1]); return { x0: Math.min(...x) - rand, y0: Math.min(...y) - rand, x1: Math.max(...x) + rand, y1: Math.max(...y) + rand }; }
/** So viele Bildpunkte je Meter gibt das Foto her */
export function schaerfe(H, r) { const m = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2], q = abbilden(H, m); return Math.max(abstand(q, abbilden(H, [m[0] + 0.1, m[1]])), abstand(q, abbilden(H, [m[0], m[1] + 0.1]))) * 10; }
/** Foto gerade gerückt: { data, width, height }, 1 m = px Bildpunkte, links oben = x0/y1 des Rahmens. Was das Foto nicht zeigt, wird weiß */
export function entzerren(bild, H, r, px) {
  const width = Math.round((r.x1 - r.x0) * px), height = Math.round((r.y1 - r.y0) * px), data = new Uint8ClampedArray(width * height * 4).fill(255), d = bild.data, B = bild.width, L = bild.height;
  for (let y = 0; y < height; y++) {
    const Y = r.y1 - (y + 0.5) / px;
    for (let x = 0; x < width; x++) {
      const X = r.x0 + (x + 0.5) / px, w = H[6] * X + H[7] * Y + H[8], u = (H[0] * X + H[1] * Y + H[2]) / w - 0.5, v = (H[3] * X + H[4] * Y + H[5]) / w - 0.5; if (!(u >= 0 && v >= 0 && u < B - 1 && v < L - 1)) continue;
      const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = (j * B + i) * 4, z = (y * width + x) * 4, a = (1 - fu) * (1 - fv), b = fu * (1 - fv), c = (1 - fu) * fv, e = fu * fv;
      for (let q = 0; q < 3; q++) data[z + q] = d[k + q] * a + d[k + 4 + q] * b + d[k + B * 4 + q] * c + d[k + B * 4 + 4 + q] * e;
    }
  }
  return { data, width, height };
}
/** Ist überhaupt etwas zu erkennen? Leeres, verwackeltes oder schwarzes Foto → Grund als Text, sonst "" */
export function fotoMangel(F) { return F.punkte.length < 0.0025 * F.b * F.h ? "Auf dem Foto sind keine klaren Linien zu erkennen. Bitte bei gutem Licht, scharf und möglichst gerade von oben fotografieren." : ""; }
