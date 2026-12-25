// =====================================================================
//  Eingescannter Plan oder Foto: gerade richten, Striche und Kanten finden
//  Eingabe: { data (RGBA), width, height } wie aus canvas.getImageData. Einheit danach: Bildpunkt, y nach oben.
//  Gefunden werden waagerechte und senkrechte Kanten; schräge Wände ergänzt man von Hand.
// =====================================================================

function graustufen(bild) {
  const { data, width: b, height: h } = bild, g = new Uint8Array(b * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) { const a = data[j + 3] / 255; g[i] = (data[j] * 0.3 + data[j + 1] * 0.59 + data[j + 2] * 0.11) * a + 255 * (1 - a); }
  return g;
}
// Papierhelligkeit herausrechnen (Schatten auf Fotos): Papier = 255
function ausgleichen(g, b, h) {
  const K = Math.max(24, Math.round(Math.max(b, h) / 40)), nx = Math.ceil(b / K), ny = Math.ceil(h / K); let p = new Float32Array(nx * ny);
  const hist = new Uint32Array(256);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    hist.fill(0); let n = 0;
    for (let y = j * K; y < Math.min(h, (j + 1) * K); y += 2) for (let x = i * K; x < Math.min(b, (i + 1) * K); x += 2) { hist[g[y * b + x]]++; n++; }
    let s = 0, w = 255; for (; w > 0; w--) { s += hist[w]; if (s > n * 0.12) break; }
    p[j * nx + i] = w;
  }
  for (let r = 0; r < 3; r++) { // Kacheln ganz in einer dunklen Wand übernehmen die Nachbarn
    const q = p.slice();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let m = 0, n = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const v = p[(j + y) * nx + i + x]; if (i + x >= 0 && i + x < nx && v > 0) { m = Math.max(m, v); n++; } } if (n && q[j * nx + i] < m * 0.9) q[j * nx + i] = m * 0.97; }
    p = q;
  }
  const aus = new Uint8Array(b * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(ny - 1, y / K - 0.5)), j = Math.floor(fy), ty = fy - j, j2 = Math.min(ny - 1, j + 1);
    for (let x = 0; x < b; x++) {
      const fx = Math.max(0, Math.min(nx - 1, x / K - 0.5)), i = Math.floor(fx), tx = fx - i, i2 = Math.min(nx - 1, i + 1);
      const pa = (p[j * nx + i] * (1 - tx) + p[j * nx + i2] * tx) * (1 - ty) + (p[j2 * nx + i] * (1 - tx) + p[j2 * nx + i2] * tx) * ty;
      aus[y * b + x] = Math.min(255, (g[y * b + x] / Math.max(40, pa)) * 255);
    }
  }
  return aus;
}
function otsu(g) {
  const h = new Float64Array(256); for (let i = 0; i < g.length; i += 3) h[g[i]]++;
  let n = 0, s = 0; for (let i = 0; i < 256; i++) { n += h[i]; s += i * h[i]; }
  let n1 = 0, s1 = 0, best = -1, t = 128;
  for (let i = 0; i < 256; i++) { n1 += h[i]; if (!n1 || n1 === n) continue; s1 += i * h[i]; const d = s1 / n1 - (s - s1) / (n - n1), v = n1 * (n - n1) * d * d; if (v > best) { best = v; t = i; } }
  t = Math.max(90, Math.min(205, t + 8));
  // Graue Wandfüllung? Dann die Schwelle deutlich darunter legen, sonst flackern Strich und Füllung ineinander.
  const um = (m, r) => { let z = 0; for (let i = m - r; i <= m + r; i++) z += h[i] || 0; return z / (2 * r + 1); };
  let grau = 0, gw = 0;
  for (let m = 125; m < 225; m++) { const v = um(m, 5); if (v > gw && v > 1.5 * um(m - 28, 5) && v > 1.5 * um(Math.min(240, m + 22), 3)) { gw = v; grau = m; } }
  if (gw * 11 > 0.004 * n && t > grau - 38) t = Math.max(80, grau - 38);
  return t;
}
function schieflage(g, b, h, t) {
  const px = [], schritt = Math.max(1, Math.round((b * h) / 1.5e6)); // nur in x ausdünnen: ausgelassene Zeilen würden 0° vortäuschen
  for (let y = 1; y < h; y++) for (let x = 0; x < b; x += schritt) if (g[y * b + x] < t && g[(y - 1) * b + x] >= t) px.push(x, y);
  const nehme = Math.max(1, Math.ceil(px.length / 2 / 60000)), D = Math.ceil(Math.hypot(b, h)), hist = new Uint32Array(2 * D);
  const guete = (w) => { hist.fill(0); const c = Math.cos(w), s = Math.sin(w); for (let i = 0; i < px.length; i += 2 * nehme) hist[Math.round(-px[i] * s + px[i + 1] * c) + D]++; let q = 0; for (let i = 0; i < hist.length; i++) q += hist[i] * hist[i]; return q; };
  let best = 0, bq = -1;
  for (let w = -6; w <= 6.001; w += 0.2) { const q = guete((w * Math.PI) / 180); if (q > bq) { bq = q; best = w; } }
  const grob = best; for (let w = grob - 0.2; w <= grob + 0.201; w += 0.025) { const q = guete((w * Math.PI) / 180); if (q > bq) { bq = q; best = w; } }
  return (best * Math.PI) / 180;
}
function drehen(g, b, h, w) {
  const aus = new Uint8Array(b * h).fill(255), c = Math.cos(w), s = Math.sin(w), cx = b / 2, cy = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
    const qx = c * (x - cx) - s * (y - cy) + cx, qy = s * (x - cx) + c * (y - cy) + cy, i = Math.floor(qx), j = Math.floor(qy);
    if (i < 0 || j < 0 || i >= b - 1 || j >= h - 1) continue;
    const u = qx - i, v = qy - j, k = j * b + i;
    aus[y * b + x] = (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + b] * (1 - u) + g[k + b + 1] * u) * v;
  }
  return aus;
}
// Kanten verfolgen: an(i, j) = schwarz, i läuft längs. Liefert [{ v, u1, u2 }], v genau zwischen den Bildpunkten
function kanten(an, L, Q, oben, min) {
  let offen = []; const fertig = [];
  const schluss = (k) => { if (k.u2 - k.u1 >= min && k.n > 0.7 * (k.u2 - k.u1)) fertig.push({ v: k.s / k.n, u1: k.u1, u2: k.u2 + 1 }); };
  for (let i = 0; i < L; i++) {
    const neu = [];
    let vor = false;
    for (let j = 0; j <= Q; j++) { const s = j < Q && an(i, j); if (oben ? s && !vor : !s && vor) neu.push(j); vor = s; }
    let k0 = 0; const weiter = [];
    for (const k of offen) {
      const soll = k.v; while (k0 < neu.length && neu[k0] < soll - 1.6) k0++;
      let hit = -1; for (let q = k0; q < neu.length && neu[q] <= soll + 1.6; q++) if (hit < 0 || Math.abs(neu[q] - soll) < Math.abs(neu[hit] - soll)) hit = q;
      if (hit >= 0 && !neu[hit + "x"]) { k.s += neu[hit]; k.n++; k.v = k.v * 0.9 + neu[hit] * 0.1; k.u2 = i; neu[hit + "x"] = 1; weiter.push(k); }
      else if (i - k.u2 > 3) schluss(k); else weiter.push(k);
    }
    for (let q = 0; q < neu.length; q++) if (!neu[q + "x"]) weiter.push({ v: neu[q], s: neu[q], n: 1, u1: i, u2: i });
    weiter.sort((a, b) => a.v - b.v); offen = weiter;
  }
  offen.forEach(schluss);
  return fertig;
}
// Zwei Kanten dicht beieinander sind ein Strich → Mittellinie. Dicke Flächen behalten beide Kanten.
function striche(o, u, duenn) {
  const aus = [], us = u.map((x) => ({ ...x, belegt: [] })).sort((a, b) => a.v - b.v);
  for (const k of o) {
    let teile = [[k.u1, k.u2]];
    for (const x of us) {
      if (x.v <= k.v) continue; if (x.v - k.v > duenn) break;
      const a = Math.max(k.u1, x.u1), b = Math.min(k.u2, x.u2); if (b - a < 6) continue;
      aus.push({ v: (k.v + x.v) / 2, u1: a, u2: b, t: x.v - k.v }); x.belegt.push([a, b]);
      teile = teile.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([c, d]) => d - c > 8)));
    }
    for (const [a, b] of teile) aus.push({ v: k.v, u1: a, u2: b, t: 0, kante: true });
  }
  for (const x of us) { let teile = [[x.u1, x.u2]]; for (const [a, b] of x.belegt) teile = teile.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([c, d]) => d - c > 8))); for (const [a, b] of teile) aus.push({ v: x.v, u1: a, u2: b, t: 0, kante: true }); }
  return aus;
}
// Rauschen alter Kopien: kleine schwarze Flecken, die an nichts hängen, zu Papier machen
function flecken(g, b, h, t, klein) {
  const aus = g.slice(), da = new Uint8Array(b * h), stapel = new Int32Array(b * h);
  for (let k = 0; k < g.length; k++) {
    if (da[k] || g[k] >= t) continue;
    let n = 0, m = 0, x1 = b, x2 = 0, y1 = h, y2 = 0; stapel[n++] = k; da[k] = 1;
    while (m < n) {
      const q = stapel[m++], x = q % b, y = (q - x) / b; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= b || Y >= h) continue; const l = Y * b + X; if (!da[l] && g[l] < t) { da[l] = 1; stapel[n++] = l; } }
    }
    if (x2 - x1 < klein && y2 - y1 < klein) for (let i = 0; i < n; i++) aus[stapel[i]] = 255;
  }
  return aus;
}
// Bis zu welcher Dicke ist etwas ein Strich? Häufigste Strichstärke, nach Länge gewichtet
function strichstaerke(o, u) {
  const z = new Float64Array(20), us = [...u].sort((a, b) => a.v - b.v);
  for (const k of o) for (const x of us) { if (x.v <= k.v) continue; if (x.v - k.v > 16) break; const l = Math.min(k.u2, x.u2) - Math.max(k.u1, x.u1); if (l > 6) { z[Math.round(x.v - k.v)] += l; break; } }
  let best = 2, w = -1; for (let i = 1; i < 18; i++) { const v = z[i - 1] / 2 + z[i] + z[i + 1] / 2; if (v > w) { w = v; best = i; } }
  let dick = best; for (let i = best + 1; i <= Math.min(15, best * 3); i++) if (z[i] > 0.15 * z[best]) dick = i; // Wandumrisse sind oft kräftiger als der Rest
  return Math.max(best * 1.6 + 2, dick * 1.3 + 1);
}
export function scanLesen(bild) {
  const { width: b, height: h } = bild;
  if (b < 300 || h < 300) throw new Error("Das Bild ist zu klein. Bitte mit mindestens 200 dpi scannen oder näher fotografieren.");
  let g = ausgleichen(graustufen(bild), b, h);
  const t0 = otsu(g), w = schieflage(g, b, h, t0);
  if (Math.abs(w) > 0.0006) g = drehen(g, b, h, w);
  const t = otsu(g), rein = flecken(g, b, h, t, Math.max(4, Math.round(Math.max(b, h) / 330))), an = (x, y) => rein[y * b + x] < t;
  const min = Math.max(14, Math.round(Math.max(b, h) / 170)), quer = (i, j) => an(i, j), hoch = (i, j) => an(j, i);
  const wo = kanten(quer, b, h, true, min), wu = kanten(quer, b, h, false, min), so = kanten(hoch, h, b, true, min), su = kanten(hoch, h, b, false, min);
  const duenn = Math.max(4, Math.min(15, Math.max(strichstaerke(wo, wu), strichstaerke(so, su))));
  const alsLinien = (d) => [...striche(wo, wu, d).map((s) => ({ a: [s.u1, h - s.v], b: [s.u2, h - s.v] })), ...striche(so, su, d).map((s) => ({ a: [s.v, h - s.u2], b: [s.v, h - s.u1] }))].map((l) => ({ ...l, layer: "" }));
  // Wo Strich aufhört und dünne Wand anfängt, ist je Plan anders: ablauf.js nimmt die Fassung mit dem stimmigsten Grundriss
  const varianten = [...new Set([duenn, 5.5, 9, 12].map((x) => Math.round(x)))].map(alsLinien), linien = varianten[0];
  const plan = { quelle: "scan", linien, varianten, boegen: [], texte: [], flaechen: [], masse: [], layer: [], hinweise: [], breite: b, hoehe: h, schieflage: w, unschaerfe: 2.2,
    raster: { b, h, grau: g, schwelle: t, je: 1, x0: 0, y0: 0 } };
  if (Math.abs(w) > 0.003) plan.hinweise.push(`Der Scan lag um ${((Math.abs(w) * 180) / Math.PI).toFixed(1).replace(".", ",")}° schief und wurde gerade gerichtet.`);
  return plan;
}
export function rasterTests(r) {
  const px = (x, y) => [Math.round((x - r.x0) / r.je), Math.round(r.h - (y - r.y0) / r.je)];
  const dunkelAn = (x, y) => { const [i, j] = px(x, y); if (i < 2 || j < 2 || i >= r.b - 2 || j >= r.h - 2) return false; let s = 0; for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) s += r.grau[(j + a) * r.b + i + c]; return s / 25 < 222; };
  dunkelAn.ab = r.je * 9; // dünnere Paare: Striche und Füllung nicht zu unterscheiden
  const schwarz = (x, y) => { const [i, j] = px(x, y); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const k = i + c, l = j + a; if (k >= 0 && l >= 0 && k < r.b && l < r.h && r.grau[l * r.b + k] < Math.max(r.schwelle, 170)) return true; } return false; };
  const bogenAn = (f) => { // Viertelkreis im Bild: fast alle Punkte schwarz, daneben (kleinerer Radius) aber nicht
    let n = 0, k = 0; for (let w = 0.22; w < 1.36; w += 0.07) { n++; if (schwarz(...f(w))) k++; } return k / n > 0.75; };
  return { dunkelAn, bogenAn };
}
