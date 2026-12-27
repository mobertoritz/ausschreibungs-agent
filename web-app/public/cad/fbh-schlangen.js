// =====================================================================
//  TGA-CAD – Rohrschlangen der Fußbodenheizung zeichnen (Rechenkern, ohne Oberfläche)
//    schlangenVerlegen(p, gid, { abstand(raum) in m, lauf })  → { neu: [heizkreis …], hinweise: [{ el, text }] }, ändert p nicht
//
//  Ein Heizkreis = ein Rohr: Vorlauf am Verteiler → Raum → Rücklauf am Verteiler. Verlegt wird als Schnecke, damit
//  warmes und abgekühltes Rohr nebeneinanderliegen und der Boden gleichmäßig warm wird.
//  So geht es:
//   1. Jeder Raum bekommt ein Raster aus Feldern, zwei Verlegeabstände groß. Frei bleiben Randstreifen, Wanne, Dusche, Schacht.
//      Reicht ein Rohr nicht, wird der Raum in mehrere Kreise geteilt.
//   2. Die Zuleitungen (Vorlauf und Rücklauf nebeneinander) laufen auf einem 10-cm-Raster vom Verteiler zu den Räumen:
//      durch Türen oder quer durch Innenwände, nie durch Außenwände. Keine zwei Zuleitungen teilen sich eine Stelle.
//   3. Was von den Feldern frei bleibt, wird mit einer Schnecke gefüllt: ein Baum über alle Felder, das Rohr läuft einmal darum herum.
//  Gerechnet wird in gedrehten Koordinaten, sodass die meisten Wände waagerecht oder senkrecht liegen.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { abstand, imUmriss, insWelt, lot, mitte, neuesElement, rund } from "./modell.js";
import { querwaende } from "./platzieren.js";
import { hauptwinkel, wohnungen } from "./routing.js";

export const RAND = 0.1;         // Rohr bis Wand (m)
export const KREIS_MAX = 100;    // längster Heizkreis samt Zuleitung (m), wie werte.js fbh.kreis_max
export const TIEFE = -0.04;      // Rohrmitte unter dem Fußboden (m): im Estrich, über den anderen Leitungen in der Dämmung
const SCHRITT = 0.1, SPUR = 0.025, KREISE_RAUM = 8; // Raster der Zuleitungen, halber Abstand Vorlauf/Rücklauf
const R4 = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const laengeVon = (l) => l.reduce((s, q, i) => s + (i ? abstand(l[i - 1], q) : 0), 0);

// Verteiler, der einen Raum versorgt: derselbe wie beim Rechnen (rechnen/netz-cad.js), in derselben Wohnung zuerst
export function verteilerFuer(p, raum, wohnung = wohnungen(p, raum.geschoss)) {
  const fest = (raum.heizflaeche || {}).verteiler && p.elemente.find((e) => e.id === raum.heizflaeche.verteiler && e.art === "fbh_verteiler" && e.geschoss === raum.geschoss); if (fest) return fest;
  const m = mitte(raum.umriss), w = wohnung && wohnung(m), l = p.elemente.filter((e) => e.art === "fbh_verteiler" && e.typ === "gegenstand" && e.geschoss === raum.geschoss), eigene = w ? l.filter((v) => wohnung(insWelt(v, [0, 0.2])) === w) : [];
  return (eigene.length ? eigene : l).sort((a, b) => abstand(a.p, m) - abstand(b.p, m))[0] || null;
}

// --- 1) Felder eines Raums --------------------------------------------------------------------------
// sperren: Vielecke, in denen kein Rohr liegen darf. → { nx, ny, tx, ty, x0, y0, frei: Set("i|j") }
function felder(U, T, sperren) {
  const X = U.map((q) => q[0]), Y = U.map((q) => q[1]), a = [Math.min(...X) + RAND, Math.min(...Y) + RAND], b = [Math.max(...X) - RAND, Math.max(...Y) - RAND];
  const teile = (l) => { if (l < 0.04) return null; const n = Math.max(1, Math.ceil((l / (T * 1.04) + 1) / 2 - 1e-6)); return [n, Math.min(T * 1.04, l / (2 * n - 1))]; }, gx = teile(b[0] - a[0]), gy = teile(b[1] - a[1]); if (!gx || !gy) return null;
  const F = { nx: gx[0], ny: gy[0], tx: gx[1], ty: gy[1], x0: a[0], y0: a[1], frei: new Set() };
  // schmale Räume: Reihe in die Mitte rücken
  F.x0 += (b[0] - a[0] - (2 * F.nx - 1) * F.tx) / 2; F.y0 += (b[1] - a[1] - (2 * F.ny - 1) * F.ty) / 2;
  const gut = (q) => imUmriss(U, q) && U.every((c, i) => lot(c, U[(i + 1) % U.length], q).d > Math.min(RAND, T / 2) - 0.03) && !sperren.some((S) => imUmriss(S, q));
  for (let i = 0; i < F.nx; i++) for (let j = 0; j < F.ny; j++) if (punkteIm(F, i, j).every(gut)) F.frei.add(i + "|" + j);
  return F;
}
// Die vier Rohrpunkte eines Felds: [links unten, rechts unten, rechts oben, links oben]
const punkteIm = (F, i, j) => { const x = F.x0 + 2 * i * F.tx, y = F.y0 + 2 * j * F.ty; return [[x, y], [x + F.tx, y], [x + F.tx, y + F.ty], [x, y + F.ty]]; };
const feldBei = (F, q) => { const i = Math.floor((q[0] - F.x0 + F.tx / 2) / (2 * F.tx)), j = Math.floor((q[1] - F.y0 + F.ty / 2) / (2 * F.ty)); return i >= 0 && j >= 0 && i < F.nx && j < F.ny ? i + "|" + j : null; };
const nachbarn = (k) => { const [i, j] = k.split("|").map(Number); return R4.map(([a, b]) => i + a + "|" + (j + b)); };
function zusammen(menge, start) { // zusammenhängender Teil ab start
  const da = new Set([start]), st = [start]; while (st.length) for (const n of nachbarn(st.pop())) if (menge.has(n) && !da.has(n)) { da.add(n); st.push(n); } return da;
}
const groesster = (menge) => { let rest = new Set(menge), best = new Set(); while (rest.size) { const t = zusammen(rest, rest.values().next().value); for (const k of t) rest.delete(k); if (t.size > best.size) best = t; } return best; };
// Felder in n etwa gleich große, zusammenhängende Teile: streifenweise längs der langen Seite. n ≤ Zahl der Felder
// Ist der Raum schon durch Zuleitungen zerschnitten, bekommt jedes Stück ab 1,5 m² eigene Kreise.
function aufteilen(F, n, frei = F.frei) {
  const m2 = 4 * F.tx * F.ty, stuecke = []; let rest = new Set(frei); while (rest.size) { const t = zusammen(rest, rest.values().next().value); for (const k of t) rest.delete(k); stuecke.push(t); }
  stuecke.sort((a, b) => b.size - a.size); const l = stuecke.filter((t, i) => !i || t.size * m2 >= 1.5); if (!l.length) return [];
  const zahl = l.map(() => 1), je = (i) => l[i].size / zahl[i]; for (let k = l.length; k < n; k++) { let b = 0; for (let i = 1; i < l.length; i++) if (je(i) > je(b)) b = i; zahl[b]++; }
  return l.flatMap((t, i) => streifen(F, t, zahl[i]));
}
function streifen(F, alle, n) {
  if (n <= 1) return [alle];
  const quer = F.nx * F.tx >= F.ny * F.ty, l = [...alle].map((k) => k.split("|").map(Number)).sort((a, b) => (quer ? a[0] - b[0] || (a[0] % 2 ? b[1] - a[1] : a[1] - b[1]) : a[1] - b[1] || (a[1] % 2 ? b[0] - a[0] : a[0] - b[0]))).map((x) => x.join("|"));
  const teile = Array.from({ length: n }, (_, i) => new Set(l.slice(Math.round((i * l.length) / n), Math.round(((i + 1) * l.length) / n)))).filter((t) => t.size);
  // Abgeschnittene Reste wandern zu dem Nachbarn, an dem sie hängen
  for (let runde = 0; runde < 6; runde++) { let neu = false; for (const t of teile) { const g = groesster(t); for (const k of [...t]) if (!g.has(k)) { const z = teile.find((x) => x !== t && nachbarn(k).some((m) => x.has(m))); if (z) { t.delete(k); z.add(k); neu = true; } } } if (!neu) break; }
  return teile.map(groesster);
}

// --- 3) Schnecke --------------------------------------------------------------------------------------
// Geschlossenes Rohr um einen Baum über alle Felder, aufgeschnitten an der Eingangsseite (seite = Richtung nach draußen).
// → offene Punktfolge; erster und letzter Punkt liegen an der Eingangsseite
function schnecke(F, menge, start, seite) {
  const kante = (a, b) => (a < b ? a + ">" + b : b + ">" + a);
  // Immer zuerst am Rand entlang, links oder rechts herum: So wickelt sich der Baum von außen nach innen
  const wickeln = (folge) => {
    const baum = new Set(), da = new Set([start]), st = [{ k: start, r: (seite + 2) % 4, n: 0 }]; let enden = 0, vor = 0;
    while (st.length) {
      const s = st[st.length - 1]; if (s.n > 2) { st.pop(); if (vor) enden++; vor = 0; continue; }
      const r = (s.r + folge[s.n++]) % 4, z = nachbarn(s.k)[r]; if (!menge.has(z) || da.has(z)) continue;
      da.add(z); baum.add(kante(s.k, z)); st.push({ k: z, r, n: 0 }); vor = 1;
    }
    return { baum, da, enden };
  }, L = wickeln([1, 0, 3]), Re = wickeln([3, 0, 1]), { baum, da } = Re.enden < L.enden ? Re : L; // je weniger Äste, desto sauberer liegen Vorlauf und Rücklauf nebeneinander
  // Unterpunkte 0…3 je Feld; Seite r des Felds liegt zwischen den Punkten E[r]
  const E = [[1, 2], [2, 3], [3, 0], [0, 1]], nb = new Map(), dazu = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { if (!nb.has(x)) nb.set(x, []); nb.get(x).push(y); } };
  for (const k of da) nachbarn(k).forEach((z, r) => {
    const [a, b] = E[r]; if (!da.has(z) || !baum.has(kante(k, z))) { if (!(k === start && r === seite)) dazu(k + "#" + a, k + "#" + b); return; }
    if (r < 2) { const [c, d] = E[r + 2]; dazu(k + "#" + a, z + "#" + d); dazu(k + "#" + b, z + "#" + c); }
  });
  const [a, b] = E[seite], weg = [start + "#" + a]; let vor = null;
  for (let k = weg[0]; ; ) { const z = (nb.get(k) || []).find((x) => x !== vor); if (!z) break; weg.push(z); vor = k; k = z; if (weg.length > da.size * 4 + 2) break; }
  return { punkte: weg.map((s) => { const [k, n] = s.split("#"), [i, j] = k.split("|").map(Number); return punkteIm(F, i, j)[n]; }), ende: weg[weg.length - 1] === start + "#" + b };
}
const gerade = (l) => { const e = []; for (const q of l) { const n = e.length; if (n && abstand(e[n - 1], q) < 1e-4) continue; if (n > 1 && Math.abs((e[n - 1][0] - e[n - 2][0]) * (q[1] - e[n - 1][1]) - (e[n - 1][1] - e[n - 2][1]) * (q[0] - e[n - 1][0])) < 1e-7 && (e[n - 1][0] - e[n - 2][0]) * (q[0] - e[n - 1][0]) + (e[n - 1][1] - e[n - 2][1]) * (q[1] - e[n - 1][1]) > 0) e[n - 1] = q; else e.push(q); } return e; };
// Parallele zu einem rechtwinkligen Weg, d > 0 = links
function daneben(l, d) {
  const u = l.slice(1).map((q, i) => { const s = abstand(l[i], q) || 1; return [(q[0] - l[i][0]) / s, (q[1] - l[i][1]) / s]; });
  return l.map((q, i) => { const a = u[Math.max(0, i - 1)], b = u[Math.min(u.length - 1, i)], n = [-(a[1] + b[1]), a[0] + b[0]], c = (n[0] * -a[1] + n[1] * a[0]) || 1; return [q[0] + (n[0] * d) / c, q[1] + (n[1] * d) / c]; });
}

// --- 2) Zuleitungen -------------------------------------------------------------------------------------
// Kürzester Weg auf dem Raster. preis(n) in Schritten oder Infinity, ziel(n, von) = am Ziel
function suche(N, start, preis, ziel) {
  const Z = N.nx * N.ny * 4, g = N.g || (N.g = new Float64Array(Z)), eltern = N.eltern || (N.eltern = new Int32Array(Z)), eimer = [], legen = (k, c) => { const i = Math.round(c * 10); (eimer[i] = eimer[i] || []).push(k); };
  g.fill(Infinity); // eltern: Vorgänger, -1 = Startplatz
  for (const s of start) { const c = preis(s.n) + s.c, k = s.n * 4 + s.r; if (!Number.isFinite(c)) continue; g[k] = c; eltern[k] = -1; legen(k, c); }
  for (let i = 0; i < eimer.length; i++) for (let j = 0; eimer[i] && j < eimer[i].length; j++) {
    const k = eimer[i][j]; if (Math.round(g[k] * 10) !== i) continue; const n = Math.floor(k / 4), r = k % 4, vor = eltern[k];
    if (vor >= 0 && ziel(n, Math.floor(vor / 4))) { const l = []; for (let x = k; x >= 0; x = eltern[x]) l.unshift(Math.floor(x / 4)); return l; }
    for (const r2 of [r, (r + 1) % 4, (r + 3) % 4]) {
      const x = (n % N.nx) + R4[r2][0], y = Math.floor(n / N.nx) + R4[r2][1]; if (x < 0 || y < 0 || x >= N.nx || y >= N.ny) continue;
      const m = y * N.nx + x, c = g[k] + preis(m, n) + (r2 === r ? 0 : 0.6), z = m * 4 + r2; if (c >= g[z] - 1e-9 || !Number.isFinite(c)) continue;
      g[z] = c; eltern[z] = k; legen(z, c);
    }
  }
  return null;
}

/** abstand(raum) = Verlegeabstand in m. raeume: nur diese (Ids), sonst alle mit Fußbodenheizung */
export function schlangenVerlegen(p, gid, opt = {}) {
  const alle = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid && (e.heizflaeche || {}).art === "fbh"), hinweise = [], neu = [];
  const raeume = alle.filter((r) => !opt.raeume || opt.raeume.includes(r.id)); if (!raeume.length) return { neu, hinweise };
  const w = hauptwinkel(p, gid) || 0, c = Math.cos(w), s = Math.sin(w), hin = (q) => [q[0] * c + q[1] * s, -q[0] * s + q[1] * c], her = (q) => [rund(q[0] * c - q[1] * s), rund(q[0] * s + q[1] * c)];
  const wohnung = wohnungen(p, gid), jeV = new Map(); for (const r of raeume) { const v = verteilerFuer(p, r, wohnung); if (!v) { hinweise.push({ el: r.id, text: `${r.name || "Raum"}: Auf diesem Geschoss fehlt ein Verteiler, deshalb gibt es keine Rohrschlangen.` }); continue; } if (!jeV.has(v)) jeV.set(v, []); jeV.get(v).push(r); }
  // Raster über das ganze Geschoss
  const R = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid).map((e) => ({ e, U: e.umriss.map(hin), zu: /schacht|aufzug|treppe/i.test(`${e.name || ""} ${e.nutzung || ""}`) }));
  const X = R.flatMap((r) => r.U.map((q) => q[0])), Y = R.flatMap((r) => r.U.map((q) => q[1])), o = [Math.min(...X) - 0.2, Math.min(...Y) - 0.2], N = { nx: Math.ceil((Math.max(...X) + 0.2 - o[0]) / SCHRITT) + 1, ny: Math.ceil((Math.max(...Y) + 0.2 - o[1]) / SCHRITT) + 1 };
  const ort = (n) => [o[0] + (n % N.nx) * SCHRITT, o[1] + Math.floor(n / N.nx) * SCHRITT], WAND = 6; // eine Stelle in der Wand kostet so viel wie 60 cm Umweg
  const raumAuf = new Int16Array(N.nx * N.ny).fill(-1), grund = new Float32Array(N.nx * N.ny).fill(Infinity), achse = new Int8Array(N.nx * N.ny).fill(-1); // achse: Wand läuft 0 = waagerecht, 1 = senkrecht
  R.forEach((r, i) => { const x = r.U.map((q) => q[0]), y = r.U.map((q) => q[1]); for (let a = Math.max(0, Math.floor((Math.min(...x) - o[0]) / SCHRITT)); a <= Math.min(N.nx - 1, Math.ceil((Math.max(...x) - o[0]) / SCHRITT)); a++) for (let b = Math.max(0, Math.floor((Math.min(...y) - o[1]) / SCHRITT)); b <= Math.min(N.ny - 1, Math.ceil((Math.max(...y) - o[1]) / SCHRITT)); b++) {
    const n = b * N.nx + a, q = ort(n); if (!imUmriss(r.U, q)) continue; raumAuf[n] = i;
    const d = Math.min(...r.U.map((v, k) => lot(v, r.U[(k + 1) % r.U.length], q).d)); grund[n] = r.zu ? Infinity : d < 0.045 ? 3 : 1;
  } });
  // Innenwände: durch die Tür ohne Aufpreis, sonst mit. Außenwände nie
  const waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid).map((e) => ({ e, a: hin(e.a), b: hin(e.b) })), tueren = p.elemente.filter((e) => e.typ === "oeffnung" && e.geschoss === gid && e.art !== "fenster").map((t) => { const x = waende.find((y) => y.e.id === t.wand); if (!x) return null; const l = abstand(x.a, x.b) || 1, f = t.abstand / l; return { m: [x.a[0] + (x.b[0] - x.a[0]) * f, x.a[1] + (x.b[1] - x.a[1]) * f], b: t.breite / 2 - 0.05, u: [(x.b[0] - x.a[0]) / l, (x.b[1] - x.a[1]) / l], w: x.e }; }).filter(Boolean);
  for (const x of waende) { const d = x.e.dicke / 2 + 0.03, x0 = Math.min(x.a[0], x.b[0]) - d, x1 = Math.max(x.a[0], x.b[0]) + d, y0 = Math.min(x.a[1], x.b[1]) - d, y1 = Math.max(x.a[1], x.b[1]) + d;
    const laeuft = Math.abs(x.b[0] - x.a[0]) >= Math.abs(x.b[1] - x.a[1]) ? 0 : 1;
    for (let a = Math.max(0, Math.floor((x0 - o[0]) / SCHRITT)); a <= Math.min(N.nx - 1, Math.ceil((x1 - o[0]) / SCHRITT)); a++) for (let b = Math.max(0, Math.floor((y0 - o[1]) / SCHRITT)); b <= Math.min(N.ny - 1, Math.ceil((y1 - o[1]) / SCHRITT)); b++) {
      const n = b * N.nx + a, q = ort(n); if (raumAuf[n] >= 0 || lot(x.a, x.b, q).d > d) continue;
      achse[n] = laeuft; if (x.e.art === "aussen" || x.e.dicke > 0.3) { grund[n] = Infinity; raumAuf[n] = -2; } else if (raumAuf[n] !== -2) grund[n] = tueren.some((t) => t.w === x.e && Math.abs((q[0] - t.m[0]) * t.u[0] + (q[1] - t.m[1]) * t.u[1]) <= t.b) ? 1 : Math.min(grund[n], WAND);
    } }
  const dinge = p.elemente.filter((e) => e.geschoss === gid && ((e.typ === "gegenstand" && /^(wanne|dusche|fbh_verteiler)/.test(e.art || "")) || (e.typ === "bereich" && (e.art === "schacht" || e.art === "sperre"))));
  const S = [...dinge.map((e) => { if (e.typ === "bereich") return e.umriss.map(hin); const k = KATALOG[e.art], b = (e.breite || k.breite) / 2 + 0.05; return [[-b, -0.05], [b, -0.05], [b, k.tiefe + 0.05], [-b, k.tiefe + 0.05]].map((q) => hin(insWelt(e, q))); }), ...raeume.flatMap((r) => querwaende(p, r).map((l) => l.map(hin)))];
  for (let n = 0; n < grund.length; n++) if (Number.isFinite(grund[n]) && S.some((v) => imUmriss(v, ort(n)))) grund[n] = Infinity;

  for (const [v, liste] of jeV) {
    // Startplätze: Reihe vor dem Verteiler, je Heizkreis einer
    const k = KATALOG.fbh_verteiler, b = (v.breite || k.breite) / 2, vorn = hin(insWelt(v, [0, k.tiefe + 0.06])), auf = hin(insWelt(v, [0, k.tiefe + 1.06])), raus = [auf[0] - vorn[0], auf[1] - vorn[1]], ri = R4.reduce((x, y, i) => (y[0] * raus[0] + y[1] * raus[1] > R4[x][0] * raus[0] + R4[x][1] * raus[1] ? i : x), 0), quer = R4[(ri + 1) % 4];
    const reihe = [], n0 = (() => { let best = null; for (let n = 0; n < grund.length; n++) { const q = ort(n), t = (q[0] - vorn[0]) * R4[ri][0] + (q[1] - vorn[1]) * R4[ri][1]; if (t < -1e-6 || !Number.isFinite(grund[n])) continue; const d = abstand(q, vorn); if (!best || d < best.d) best = { n, d }; } return best && best.n; })(); if (n0 == null) { hinweise.push({ el: v.id, text: "Vor dem Verteiler ist kein Platz für die Rohre." }); continue; }
    for (let i = -14; i <= 14; i++) { const n = n0 + i * (quer[0] + quer[1] * N.nx), q = ort(n); if (n >= 0 && n < grund.length && Number.isFinite(grund[n]) && raumAuf[n] === raumAuf[n0]) reihe.push({ n, d: Math.abs((q[0] - vorn[0]) * quer[0] + (q[1] - vorn[1]) * quer[1]) }); }
    reihe.sort((x, y) => x.d - y.d);
    // Das Rohr beginnt an der Vorderkante des Verteilers, neben ihm ohne Stück davor
    const anschluss = (q) => { const a = (q[0] - vorn[0]) * quer[0] + (q[1] - vorn[1]) * quer[1], t = (q[0] - vorn[0]) * R4[ri][0] + (q[1] - vorn[1]) * R4[ri][1] + 0.06; return Math.abs(a) < b ? [q[0] - R4[ri][0] * t, q[1] - R4[ri][1] * t] : q; };
    const zustand = liste.map((r) => ({ r, U: R.find((x) => x.e === r).U, T: opt.abstand(r), n: 1 })); let best = null;
    // Zahl der Kreise je Raum so lange erhöhen, bis kein Rohr zu lang ist
    for (let runde = 0; runde < 7; runde++) {
      const e = verlegen(zustand, { N, grund, achse, raumAuf, ort, reihe, ri, S, R, b, anschluss }), zuLang = zustand.filter((z) => z.n < KREISE_RAUM && e.kreise.some((x) => x.z === z && x.laenge > KREIS_MAX));
      best = e; if (!zuLang.length) break;
      for (const z of zuLang) z.n = Math.min(KREISE_RAUM, Math.max(z.n + 1, Math.ceil(e.kreise.filter((x) => x.z === z).reduce((a, x) => a + x.laenge, 0) / (KREIS_MAX * 1.03))));
    }
    // Von links nach rechts am Verteiler durchzählen
    best.kreise.sort((x, y) => (x.start[0] - y.start[0]) * quer[0] + (x.start[1] - y.start[1]) * quer[1]).forEach((x, i) => {
      const punkte = x.punkte.map(her); neu.push(neuesElement("heizkreis", { geschoss: gid, raum: x.z.r.id, verteiler: v.id, nr: i + 1, punkte, abstand: rund(x.T, 3), laenge: rund(laengeVon(x.punkte), 1), flaeche: rund(x.flaeche, 2), z: TIEFE, auto: { fbh: opt.lauf || true } }));
      if (x.laenge > KREIS_MAX * 1.005) hinweise.push({ el: x.z.r.id, text: `${x.z.r.name || "Raum"}: Heizkreis ${i + 1} ist ${Math.round(x.laenge)} m lang, vorgesehen sind höchstens ${KREIS_MAX} m.` });
    });
    for (const z of best.ohne) hinweise.push({ el: z.r.id, text: z.grund === "platz" ? `${z.r.name || "Raum"}: Neben den Zuleitungen bleibt kein Platz für eine eigene Rohrschlange.` : `${z.r.name || "Raum"}: Vom Verteiler führt kein Weg für die Rohre dorthin.` });
    if (best.kreuzt) hinweise.push({ el: v.id, text: `Zuleitungen kreuzen sich an ${best.kreuzt === 1 ? "einer Stelle" : `${best.kreuzt} Stellen`}. Bitte dort von Hand nachbessern oder den Verteiler versetzen.` });
  }
  return { neu, hinweise };
}

// Alle Zuleitungen werden immer wieder der Reihe nach neu gesucht. Eine Stelle, die zwei haben wollen, wird jedes Mal teurer,
// bis sich die Wege einig sind. Danach füllt die Schnecke, was von den Feldern frei geblieben ist.
function verlegen(zustand, O) {
  const { N, grund, achse, raumAuf, ort, R, reihe } = O;
  const ziele = zustand.flatMap((z) => { const F = z.F = felder(z.U, z.T, O.S); if (!F || !F.frei.size) return []; return aufteilen(F, Math.min(z.n, F.frei.size)).map((t) => ({ z, F, t, raum: R.findIndex((r) => r.e === z.r), m2: 4 * F.tx * F.ty })); });
  const zone = new Int16Array(grund.length).fill(-1), feld = new Array(grund.length).fill(null);
  ziele.forEach((x, i) => { for (const k of x.t) { const [a, b] = k.split("|").map(Number), P = punkteIm(x.F, a, b), O0 = ort(0), u = (v, w) => (v - O0[w]) / SCHRITT;
    for (let c = Math.max(0, Math.floor(u(P[0][0] - x.F.tx / 2, 0))); c <= Math.min(N.nx - 1, Math.ceil(u(P[2][0] + x.F.tx / 2, 0))); c++) for (let d = Math.max(0, Math.floor(u(P[0][1] - x.F.ty / 2, 1))); d <= Math.min(N.ny - 1, Math.ceil(u(P[2][1] + x.F.ty / 2, 1))); d++) { const n = d * N.nx + c; if (raumAuf[n] === x.raum && feldBei(x.F, ort(n)) === k) { zone[n] = i; feld[n] = k; } } } });
  const belegt = new Int16Array(grund.length), alt = new Float32Array(grund.length); // jetzt belegt, oft umkämpft
  const mitteReihe = ort(reihe[0].n), fern = (x) => Math.min(...[...x.t].map((k) => { const [i, j] = k.split("|").map(Number); return abstand(punkteIm(x.F, i, j)[0], mitteReihe); })), folge = [...ziele].sort((a, b) => fern(b) - fern(a)), wege = new Map(), weit = Math.max(O.b, 0.05 * ziele.length + 0.05);
  const nah = (F, k, ausser) => { const i = parseInt(k, 10), j = parseInt(k.slice(k.indexOf("|") + 1), 10), P = punkteIm(F, i, j), x0 = P[0][0] - 0.055, y0 = P[0][1] - 0.055, x1 = P[2][0] + 0.055, y1 = P[2][1] + 0.055; for (const [x, w] of wege) if (x !== ausser) for (const q of w.weg) if (q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1) return true; return false; };
  const rest = (x) => new Set([...x.t].filter((k) => !nah(x.F, k, x)));
  const eintreten = (x, frei, n, von) => { // Schritt über die Außenkante eines freien Felds?
    const f = zone[n] >= 0 && ziele[zone[n]] === x ? feld[n] : null; if (!f || !frei.has(f)) return null;
    if (zone[von] === zone[n] && frei.has(feld[von])) return null;
    const q = ort(n), a = ort(von), [i, j] = f.split("|").map(Number), P = punkteIm(x.F, i, j), wagr = Math.abs(n - von) === 1, r = wagr ? (a[0] < q[0] ? 2 : 0) : a[1] < q[1] ? 3 : 1, m = wagr ? (P[0][1] + P[2][1]) / 2 : (P[0][0] + P[2][0]) / 2, t = wagr ? q[1] : q[0];
    if (Math.abs(t - m) > (wagr ? x.F.ty : x.F.tx) - 0.04 || frei.has(nachbarn(f)[r])) return null;
    const kante = [P[2][0] + x.F.tx / 2, P[2][1] + x.F.ty / 2, P[0][0] - x.F.tx / 2, P[0][1] - x.F.ty / 2][r];
    return { feld: f, seite: r, p: wagr ? [kante, t] : [t, kante] };
  };
  let best = null, ruhe = 0;
  for (let runde = 0; runde < 40 && ruhe < 5; runde++) {
    const druck = 1.5 * 1.35 ** runde;
    for (const x of folge) {
      const da = wege.get(x); if (da) { for (const n of da.l) belegt[n]--; wege.delete(x); }
      const frei = groesster(rest(x)), ich = ziele.indexOf(x); if (!frei.size) continue;
      const preis = (n, von) => {
        const g = grund[n]; if (g === Infinity) return g; const z = zone[n];
        if (z === ich && frei.has(feld[n])) return von != null && eintreten(x, frei, n, von) ? 1 : Infinity;
        let c = g + alt[n]; if (von != null && achse[n] >= 0 && raumAuf[n] < 0 && achse[n] === (Math.abs(n - von) === 1 ? 0 : 1)) c += 12; // nicht in der Wand entlang
        if (z >= 0 && z !== ich) c += /flur|diele/i.test(ziele[z].z.r.name || "") ? 0.7 : 1.5; // dort geht Fläche verloren
        return c + belegt[n] * druck;
      };
      let ende = null; const l = suche(N, reihe.filter((y) => y.d <= weit).map((y) => ({ n: y.n, r: O.ri, c: y.d * 3 })), preis, (n, von) => { const e = eintreten(x, frei, n, von); if (e) ende = e; return !!e; }); if (!l) continue;
      l.pop(); for (const n of l) belegt[n]++; wege.set(x, { x, l, weg: [...l.map(ort), ende.p], feld: ende.feld, seite: ende.seite });
    }
    // Wie gut ist dieser Stand?
    let kreuzt = 0; for (let n = 0; n < belegt.length; n++) if (belegt[n] > 1) { kreuzt++; alt[n] += 1; }
    const e = { kreuzt, fehlt: ziele.filter((x) => !wege.has(x)), flaechen: [...wege.values()].map((w) => { const r = rest(w.x); return { w, menge: r.has(w.feld) ? zusammen(r, w.feld) : new Set() }; }) };
    e.guete = e.fehlt.reduce((s, x) => s + 300 + x.t.size * x.m2 * 20, 0) + kreuzt * 80 + e.flaechen.reduce((s, y) => { const zu = 2 * laengeVon(y.w.weg); return s + zu * 0.2 + (y.w.x.t.size - y.menge.size) * y.w.x.m2 * 15 + (y.menge.size ? 0 : 300) + Math.max(0, zu + y.menge.size * 2 * (y.w.x.F.tx + y.w.x.F.ty) - KREIS_MAX) * 4; }, 0);
    if (!best || e.guete < best.guete - 1e-6) { best = e; ruhe = 0; } else ruhe += best.kreuzt ? 0.4 : 1; // solange sich etwas kreuzt, länger suchen
  }
  const kreise = [], mit = new Set(), m2 = (y) => y.menge.size * y.w.x.m2;
  for (const y of best.flaechen) {
    const { w: x, menge } = y, F = x.x.F; if (!menge.size || (m2(y) < 1 && best.flaechen.some((o) => o !== y && o.w.x.z === x.x.z && m2(o) > m2(y)))) continue; // ein winziger Rest lohnt keinen eigenen Kreis
    const sn = schnecke(F, menge, x.feld, x.seite), zu = gerade([O.anschluss(x.weg[0]), ...x.weg]);
    const l = daneben(zu, SPUR), r = daneben(zu, -SPUR), A = sn.punkte[0], B = sn.punkte[sn.punkte.length - 1], links = seitig(zu, A) > seitig(zu, B), punkte = gerade([...(links ? l : r), ...sn.punkte, ...(links ? r : l).reverse()]);
    kreise.push({ z: x.x.z, punkte, laenge: laengeVon(punkte), start: x.weg[0], T: Math.sqrt(F.tx * F.ty), flaeche: m2(y) }); mit.add(x.x.z);
  }
  const ohne = zustand.filter((z) => !mit.has(z)); for (const z of ohne) z.grund = !z.F || !z.F.frei.size || best.fehlt.every((x) => x.z !== z) ? "platz" : "weg";
  return { kreise, ohne, kreuzt: best.kreuzt };
}
const seitig = (zu, q) => { const n = zu.length, a = zu[n - 2], b = zu[n - 1]; return (b[0] - a[0]) * (q[1] - b[1]) - (b[1] - a[1]) * (q[0] - b[0]); };
