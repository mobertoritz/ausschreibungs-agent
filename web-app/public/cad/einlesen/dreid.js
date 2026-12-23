// =====================================================================
//  Geschosse → 3D-Körper für public/ifc/ifc-ansicht.js: Wände mit ausgeschnittenen
//  Öffnungen, Fenster, Türen, Raumböden und der Grundriss auf seiner Höhe.
//  geschosse: [{ id, name, z, hoehe, waende, oeffnungen, raeume, hintergrund? }]  (Meter, z nach oben)
//  Liefert { teile:[{id, kat, geschoss, pos}], groesse, mitte }: x/y um die Mitte verschoben.
// =====================================================================
import { abstand, flaeche, grenzen, punktInPoly } from "./geometrie.js";
import { wandRichtung } from "./erkennen.js";

export function gebaeudeKoerper(geschosse, { plan = true } = {}) {
  const alle = geschosse.flatMap((g) => g.waende.flatMap((w) => [w.a, w.b])), linien = geschosse.flatMap((g) => (g.hintergrund ? g.hintergrund.linien : [])).flatMap((l) => [[l[0], l[1]], [l[2], l[3]]]);
  if (!alle.length && !linien.length) return { teile: [], groesse: [10, 10, 3], mitte: [0, 0] };
  const b = grenzen(alle.length ? alle : linien), mx = (b.x1 + b.x2) / 2, my = (b.y1 + b.y2) / 2, z0 = Math.min(...geschosse.map((g) => g.z || 0));
  const teile = []; let oben = 0;
  for (const g of geschosse) {
    const z = (g.z || 0) - z0, P = (x, y, h) => [x - mx, y - my, z + h], neu = (id, kat, pos) => pos.length && teile.push({ id: `${g.id}:${id}`, kat, geschoss: g.id, pos: new Float32Array(pos) });
    oben = Math.max(oben, z + (g.hoehe || 2.5));
    for (const w of g.waende) {
      const [c, s] = wandRichtung(w), H = w.hoehe || g.hoehe || 2.5; let len = abstand(w.a, w.b);
      const ecke = (p) => { const x = g.waende.find((q) => q !== w && (abstand(q.a, p) < 0.06 || abstand(q.b, p) < 0.06)); return x ? x.dicke / 2 : 0; }; // Hausecken voll ausfüllen
      const u0 = -ecke(w.a), u9 = len + ecke(w.b);
      const quader = (u1, u2, h1, h2, d) => { // Kasten entlang der Wand
        if (u2 - u1 < 0.005 || h2 - h1 < 0.005) return [];
        const q = (u, v, h) => P(w.a[0] + c * u - s * v, w.a[1] + s * u + c * v, h), e = [q(u1, -d, h1), q(u2, -d, h1), q(u2, d, h1), q(u1, d, h1), q(u1, -d, h2), q(u2, -d, h2), q(u2, d, h2), q(u1, d, h2)];
        return [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]].flatMap(([i, j, k, l]) => [...e[i], ...e[j], ...e[k], ...e[i], ...e[k], ...e[l]]);
      };
      const pos = [], oe = g.oeffnungen.filter((o) => o.wand === w.id).map((o) => ({ o, u1: Math.max(0, o.abstand - o.breite / 2), u2: Math.min(len, o.abstand + o.breite / 2), h1: Math.min(H, Math.max(0, o.bruestung || 0)), h2: Math.min(H, (o.bruestung || 0) + o.hoehe) })).sort((x, y) => x.u1 - y.u1);
      let u = u0;
      for (const x of oe) {
        const a = Math.max(u, x.u1); if (x.u2 <= a) continue;
        pos.push(...quader(u, a, 0, H, w.dicke / 2), ...quader(a, x.u2, 0, x.h1, w.dicke / 2), ...quader(a, x.u2, x.h2, H, w.dicke / 2)); u = x.u2;
        if (!x.o.durchgang) neu(x.o.id, x.o.art === "fenster" ? "fenster" : "tuer", quader(a, x.u2, x.h1, x.h2, x.o.art === "fenster" ? 0.03 : 0.025));
      }
      pos.push(...quader(u, u9, 0, H, w.dicke / 2));
      neu(w.id, "wand", pos);
    }
    for (const r of g.raeume) neu(r.id, "raum", dreiecke(r.umriss || r.polygon).flatMap((d) => d.flatMap(([x, y]) => P(x, y, 0.01))));
    if (plan && g.hintergrund) {
      const pos = [];
      for (const [x1, y1, x2, y2] of g.hintergrund.linien.slice(0, 40000)) {
        const l = Math.hypot(x2 - x1, y2 - y1); if (l < 0.01) continue;
        const nx = (-(y2 - y1) / l) * 0.012, ny = ((x2 - x1) / l) * 0.012, e = [P(x1 + nx, y1 + ny, 0.02), P(x2 + nx, y2 + ny, 0.02), P(x2 - nx, y2 - ny, 0.02), P(x1 - nx, y1 - ny, 0.02)];
        pos.push(...e[0], ...e[1], ...e[2], ...e[0], ...e[2], ...e[3]);
      }
      neu("plan", "plan", pos);
    }
  }
  return { teile, groesse: [b.x2 - b.x1, b.y2 - b.y1, oben], mitte: [mx, my] };
}
// Vieleck in Dreiecke zerlegen (Ohren abschneiden)
export function dreiecke(poly) {
  const p = flaeche(poly) < 0 ? [...poly].reverse() : [...poly], aus = [];
  const drehsinn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let schutz = 0; p.length > 3 && schutz < 5000; schutz++) {
    let gefunden = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], d = drehsinn(a, b, c);
      if (Math.abs(d) < 1e-9) { p.splice(i, 1); gefunden = true; break; }
      if (d < 0 || p.some((q) => q !== a && q !== b && q !== c && punktInPoly(q[0], q[1], [a, b, c]))) continue;
      aus.push([a, b, c]); p.splice(i, 1); gefunden = true; break;
    }
    if (!gefunden) break;
  }
  if (p.length === 3) aus.push(p);
  return aus;
}
