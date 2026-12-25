// Prüft ein gezeichnetes Schema: Texte liegen weder aufeinander noch auf Leitungen noch außerhalb des Blatts
import { textBreite } from "../../public/cad/schema-zeichen.js";
export function ueberdeckungen(bild) {
  const T = bild.teile.filter((f) => f.t === "t" && f.layer !== "sanitaer").map((f) => { const b = textBreite(f.text, f.h, f.fett), x = f.x - { l: 0, m: b / 2, r: b }[f.anker]; return { text: f.text, k: f.dreh ? [f.x - f.h, f.y - b / 2, f.x, f.y + b / 2] : [x, f.y, x + b, f.y + f.h] }; });
  const L = bild.teile.filter((f) => f.t === "l" && ["sw", "rw", "mw", "lu", "twk", "tww", "twz"].includes(f.layer) && !f.rse).flatMap((f) => f.p.slice(0, -2).map((_, i) => i).filter((i) => i % 2 === 0).map((i) => [Math.min(f.p[i], f.p[i + 2]), Math.min(f.p[i + 1], f.p[i + 3]), Math.max(f.p[i], f.p[i + 2]), Math.max(f.p[i + 1], f.p[i + 3])]));
  const trifft = (a, b) => a[0] < b[2] - 0.05 && b[0] < a[2] - 0.05 && a[1] < b[3] - 0.05 && b[1] < a[3] - 0.05, dick = (l) => [l[0] - 0.1, l[1] - 0.1, l[2] + 0.1, l[3] + 0.1], r = [];
  T.forEach((a, i) => { for (const b of T.slice(i + 1)) if (trifft(a.k, b.k)) r.push(`${a.text} auf ${b.text}`); for (const l of L) if (trifft(a.k, dick(l))) r.push(`Leitung durch ${a.text}`); if (a.k[0] < 0 || a.k[1] < 0 || a.k[2] > bild.breite || a.k[3] > bild.hoehe) r.push(`${a.text} neben dem Blatt`); });
  return r;
}

// Leitungen verschiedener Strecken, die ein Stück weit aufeinander laufen (kreuzen ist erlaubt), und Leitungen durch fremde Einbauteile
export function doppelt(bild) {
  const M = ["twk", "tww", "twz"], S = bild.teile.filter((f) => f.t === "l" && M.includes(f.layer) && f.id).flatMap((f) => f.p.slice(0, -2).map((_, i) => i).filter((i) => i % 2 === 0).map((i) => ({ id: f.id, m: f.layer, k: [Math.min(f.p[i], f.p[i + 2]), Math.min(f.p[i + 1], f.p[i + 3]), Math.max(f.p[i], f.p[i + 2]), Math.max(f.p[i + 1], f.p[i + 3])] })));
  const nah = 0.7, r = [], lang = (a, b, i) => Math.min(a[i + 2], b[i + 2]) - Math.max(a[i], b[i]);
  S.forEach((a, n) => { for (const b of S.slice(n + 1)) for (const i of [0, 1]) { const q = 1 - i; if (a.k[q + 2] - a.k[q] < 0.01 && b.k[q + 2] - b.k[q] < 0.01 && Math.abs(a.k[q] - b.k[q]) < nah && lang(a.k, b.k, i) > 0.7) r.push(`${a.m} auf ${b.m} bei ${a.k.map(Math.round)}`); } });
  const E = new Map(); for (const f of bild.teile) if (f.layer === "sanitaer" && f.t === "l" && S.some((s) => s.id === f.id)) { const x = f.p.filter((_, i) => i % 2 === 0), y = f.p.filter((_, i) => i % 2); const o = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], v = E.get(f.id); E.set(f.id, v ? [Math.min(v[0], o[0]), Math.min(v[1], o[1]), Math.max(v[2], o[2]), Math.max(v[3], o[3])] : o); }
  for (const [id, k] of E) for (const s of S) if (s.id !== id && s.k[0] < k[2] && k[0] < s.k[2] && s.k[1] < k[3] && k[1] < s.k[3]) r.push(`${s.m} durch Einbauteil`);
  for (const [id, k] of E) for (const f of bild.teile) if (f.t === "t" && f.layer === "text" && !f.dreh && f.id !== id) { const b = textBreite(f.text, f.h, f.fett), x = f.x - { l: 0, m: b / 2, r: b }[f.anker]; if (x < k[2] && k[0] < x + b && f.y < k[3] && k[1] < f.y + f.h) r.push(`${f.text} auf Einbauteil`); }
  return r;
}
