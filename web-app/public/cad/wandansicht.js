// =====================================================================
//  TGA-CAD – Wandansichten eines Raums (Rechenkern, ohne Oberfläche)
//  Zeichnet jede Wand so, wie man sie vom Raum aus sieht: Türen, Fenster, Gegenstände, Leitungen an und in der Wand, Schlitze,
//  Durchbrüche, dazu Achsmaße und Höhen der Anschlüsse. Nichts wird gespeichert, die Ansicht ist immer aktuell.
//    wandAnsicht(p, raumId, { massstab, alle?, leitungen? }) → { teile, layer, meldungen, anzahl: { waende, gegenstaende, leitungen } }
//  Teile wie in szene.js in Metern, nebeneinander gelegt (zwei je Reihe). Höhen gelten über dem fertigen Fußboden.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { MEDIEN, abstand, anschluesse, geschoss as geschossVon, geschosseSortiert, inWand, insWelt, istSchlitz, vorwandHoehe } from "./modell.js";
import { dxfText, pdfDatei, planSeite } from "./ausgabe.js";
import { bauAus, koerper } from "./hoehen.js";
import { HOEHEN } from "./schnitt.js";
import { breite as textBreite } from "./schrift.js";
import { bogen, hoehenText, massText } from "./szene.js";

const L_ANSICHT = { id: "wa_linie", name: "WAND_Ansicht", farbe: "#4b5563", aci: 252, staerke: 0.35, linie: "voll", gewerk: "bau", sichtbar: true, drucken: true };
const L_MASS = { id: "wa_mass", name: "WAND_Masse_Text", farbe: "#374151", aci: 8, staerke: 0.13, linie: "voll", gewerk: "allgemein", sichtbar: true, drucken: true };
const NAH = 0.12, MIN = 0.3; // so weit darf ein Gegenstand von der Wand abstehen, kürzere Wandstücke entfallen

// Räume in Reihenfolge der Geschosse, mit Zahl der Sanitärgegenstände
export function raeume(p) {
  const reihe = geschosseSortiert(p).map((g) => g.id);
  return p.elemente.filter((e) => e.typ === "raum").map((r) => ({ id: r.id, name: [r.nr, r.name].filter(Boolean).join(" ") || "Raum", geschoss: (geschossVon(p, r.geschoss) || {}).name || "", gid: r.geschoss, sanitaer: waende(p, r).reduce((s, w) => s + w.dinge.filter((x) => x.k.gruppe === "sanitaer").length, 0) }))
    .sort((a, b) => reihe.indexOf(a.gid) - reihe.indexOf(b.gid) || a.name.localeCompare(b.name, "de", { numeric: true }));
}
// Wände des Raums von innen gesehen: { nr, a (linkes Ende), u (nach rechts), n (in den Raum), l, dinge }
export function waende(p, raum) {
  let q = raum.umriss.filter((x, i, l) => abstand(x, l[(i + 1) % l.length]) > 1e-3);
  q = q.filter((x, i, l) => { const v = l[(i + l.length - 1) % l.length], n = l[(i + 1) % l.length], kreuz = (x[0] - v[0]) * (n[1] - x[1]) - (x[1] - v[1]) * (n[0] - x[0]); return Math.abs(kreuz) > 1e-3 * abstand(v, x) * abstand(x, n); });
  if (q.length < 3) return [];
  let f = 0; q.forEach((x, i) => { const n = q[(i + 1) % q.length]; f += x[0] * n[1] - n[0] * x[1]; }); if (f > 0) q = q.slice().reverse(); // im Uhrzeigersinn: der Raum liegt rechts, von innen läuft die Wand von links nach rechts
  const dinge = p.elemente.filter((e) => e.typ === "gegenstand" && e.geschoss === raum.geschoss && !(KATALOG[e.art] || {}).papier && !(KATALOG[e.art] || {}).mittig), aus = [];
  q.forEach((a, i) => {
    const b = q[(i + 1) % q.length], l = abstand(a, b); if (l < MIN) return;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [u[1], -u[0]], S = (x) => (x[0] - a[0]) * u[0] + (x[1] - a[1]) * u[1], D = (x) => (x[0] - a[0]) * n[0] + (x[1] - a[1]) * n[1];
    aus.push({ nr: aus.length + 1, a, b, u, n, l, S, D, dinge: dinge.map((e) => { const k = KATALOG[e.art] || {}, w = ((e.drehung || 0) * Math.PI) / 180, vorn = -Math.sin(w) * n[0] + Math.cos(w) * n[1], s = S(e.p), d = D(e.p); return { e, k, s, d, passt: vorn > 0.7 && d > -0.05 && d < NAH && s > 0 && s < l }; }).filter((x) => x.passt).sort((x, y) => x.s - y.s) });
  });
  return aus;
}

export function wandAnsicht(p, raumId, opt = {}) {
  const raum = p.elemente.find((e) => e.id === raumId && e.typ === "raum"); if (!raum) throw new Error("Diesen Raum gibt es nicht mehr.");
  const M = opt.massstab || 20, mm = M / 1000, g = geschossVon(p, raum.geschoss), bau = bauAus((p.einstellungen || {}).routing), H = g.hoehe - bau.aufbau - bau.decke, farbe = Object.fromEntries(p.layer.map((l) => [l.id, l.farbe])), an = new Set(p.layer.filter((l) => l.sichtbar !== false).map((l) => l.id));
  const rohre = opt.leitungen === false ? [] : koerper(p, null).filter((k) => { const e = p.elemente.find((x) => x.id === k.el); return e && an.has(e.layer); }), hell = (h) => "#" + [1, 3, 5].map((i) => Math.round(parseInt((h || "#888888").slice(i, i + 2), 16) * 0.35 + 255 * 0.65).toString(16).padStart(2, "0")).join("");
  const mauern = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === raum.geschoss), ansichten = [], gesehen = new Set(), leitungen = new Set(), ohneHoehe = new Set(); let gegenstaende = 0;

  for (const w of waende(p, raum)) {
    const teile = [], T = (o) => teile.push(o), kapp = (x, y) => [Math.max(0, Math.min(x, y)), Math.min(w.l, Math.max(x, y))], kasten = (l, x0, x1, z0, z1, mehr) => T({ l, p: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], zu: true, ...mehr });
    // Zu welchen Mauern gehört diese Raumseite? Parallel und gleich dahinter
    const eigene = mauern.filter((m) => { const ml = abstand(m.a, m.b) || 1, c = Math.abs(((m.b[0] - m.a[0]) * w.u[1] - (m.b[1] - m.a[1]) * w.u[0]) / ml), d = -(w.D(m.a) + w.D(m.b)) / 2, [x0, x1] = kapp(w.S(m.a), w.S(m.b)); return c < 0.05 && Math.abs(d - m.dicke / 2) < 0.08 && x1 - x0 > 0.05; }), dicke = Math.max(0.05, ...eigene.map((m) => m.dicke)), ids = new Set(eigene.map((m) => m.id));
    kasten("wa_linie", 0, w.l, 0, H, { fuell: "#f8fafc" });
    if (an.has("oeffnung")) for (const o of p.elemente) if (o.typ === "oeffnung" && ids.has(o.wand)) {
      const m = eigene.find((x) => x.id === o.wand), ml = abstand(m.a, m.b) || 1, ort = (s) => w.S([m.a[0] + ((m.b[0] - m.a[0]) * s) / ml, m.a[1] + ((m.b[1] - m.a[1]) * s) / ml]), [x0, x1] = kapp(ort(o.abstand - o.breite / 2), ort(o.abstand + o.breite / 2)), z0 = o.art === "tuer" ? 0 : o.bruestung || 0, z1 = Math.min(H, z0 + o.hoehe); if (x1 - x0 < 0.05) continue;
      kasten("wa_linie", x0, x1, z0, z1, { fuell: "#ffffff", e: o.id, staerke: 0.25 }); if (o.art === "fenster" && x1 - x0 > 0.2 && z1 - z0 > 0.2) kasten("wa_linie", x0 + 0.05, x1 - 0.05, z0 + 0.05, z1 - 0.05, { e: o.id, staerke: 0.13 });
      T({ l: "wa_mass", t: o.art === "tuer" ? "Tür" : "Fenster", x: (x0 + x1) / 2, y: z1 - 4 * mm, h: 2 * mm, w: 0, anker: "m" });
    }
    if (an.has("durchbruch")) for (const e of p.elemente) if (e.typ === "durchbruch" && !e.entfallen && inWand(e) && ids.has(e.wand)) {
      if (istSchlitz(e) && w.D(e.p) < -dicke / 2 - 0.01) continue; // Schlitz von der anderen Seite
      const s = w.S(e.p), h = e.form === "rund" ? e.breite : e.hoehe, [x0, x1] = kapp(s - e.breite / 2, s + e.breite / 2); if (x1 - x0 < 0.01 || Math.min(H, e.z + h / 2) < 0.03 || e.z - h / 2 > H - 0.03) continue; // unter dem Boden oder über der Decke
      const schl = istSchlitz(e); kasten("durchbruch", x0, x1, Math.max(0, e.z - h / 2), Math.min(H, e.z + h / 2), { fuell: schl ? "#ffedd5" : "#ffffff", e: e.id }); if (!schl) T({ l: "durchbruch", e: e.id, p: [[x0, Math.max(0, e.z - h / 2)], [x1, Math.min(H, e.z + h / 2)]], staerke: 0.13 });
    }
    const vorw = w.dinge.filter((x) => x.e.vorwand && an.has(x.e.layer)).map((x) => ({ x0: x.s - (x.e.breite || x.k.breite || 0.3) / 2, x1: x.s + (x.e.breite || x.k.breite || 0.3) / 2, t: x.e.vorwand, h: Math.min(H, vorwandHoehe(x.e)), e: x.e.id })); // Ständerwerk hinter dem Gegenstand
    for (const v of vorw) kasten("wa_linie", v.x0, v.x1, 0, v.h, { fuell: "#eef2f7", e: v.e, staerke: 0.18, vorwand: true });
    // Leitungen in der Wand (gestrichelt) und davor, bis zur Tiefe der Vorwand
    let hier = 0; const vor = bau.vorwandtiefe + 0.05;
    const rohrTeile = [];
    for (const k of rohre) {
      const a = [w.S(k.a), w.D(k.a), k.a[2] - g.z], b = [w.S(k.b), w.D(k.b), k.b[2] - g.z]; let t0 = 0, t1 = 1;
      for (const [x, y, lo, hi] of [[a[0], b[0], 0, w.l], [a[1], b[1], -dicke, vor], [a[2], b[2], 0, H]]) { const d = y - x; if (Math.abs(d) < 1e-9) { if (x < lo - 1e-6 || x > hi + 1e-6) t1 = -1; continue; } const c = (lo - x) / d, e = (hi - x) / d; t0 = Math.max(t0, Math.min(c, e)); t1 = Math.min(t1, Math.max(c, e)); }
      if (t1 < t0) continue;
      const e = p.elemente.find((x) => x.id === k.el), pt = (t) => [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t], A = pt(t0), B = pt(t1), l = Math.hypot(B[0] - A[0], B[1] - A[1]), r = Math.max(k.r, 0.3 * mm), tief = (a[1] + b[1]) / 2, drin = tief < 0 || vorw.some((v) => tief < v.t && (A[0] + B[0]) / 2 > v.x0 && (A[0] + B[0]) / 2 < v.x1);
      const vorn = (a[1] + b[1]) / 2, weg = (A[0] + B[0]) / 2; if (vorn > 0.02 && Math.min(weg, w.l - weg) < vorn) continue; // liegt näher an der Nachbarwand und steht dort
      if (l < 0.03) continue; // läuft auf den Betrachter zu, dort sitzt der Anschluss
      hier++; leitungen.add(e.id); if (e.typ === "leitung" && !e.punkte.some((q) => q[2] != null)) ohneHoehe.add(e.id);
      const q = [((B[1] - A[1]) / l) * -r, ((B[0] - A[0]) / l) * r]; rohrTeile.push({ d: (a[1] + b[1]) / 2, t: { l: e.layer, e: e.id, p: [[A[0] + q[0], A[1] + q[1]], [B[0] + q[0], B[1] + q[1]], [B[0] - q[0], B[1] - q[1]], [A[0] - q[0], A[1] - q[1]]], zu: true, fuell: drin ? null : hell(farbe[e.layer]), linie: drin ? "strich" : "voll", staerke: 0.18 } });
    }
    rohrTeile.sort((x, y) => x.d - y.d).forEach((x) => T(x.t));
    // Gegenstände als Umriss, damit die Leitungen dahinter zu sehen bleiben, dazu die Anschlüsse
    const spalten = [];
    for (const { e, k, s } of w.dinge) if (an.has(e.layer)) {
      gegenstaende++; gesehen.add(e.id); const b = (e.breite || k.breite || 0.3) / 2, an2 = anschluesse(e, p.massstab), [z0, z1] = HOEHEN[e.art] || [0, Math.max(0.3, ...an2.map((a) => a.p[2] || 0))], z = e.z || 0; kasten(e.layer, s - b, s + b, Math.max(0, z + z0), Math.min(H, z + z1), { e: e.id, staerke: 0.35 });
      const zeilen = [{ t: e.name || k.name || "" }];
      for (const a of an2) { const x = w.S(a.p), y = a.p[2] || 0, f = farbe[a.medium] || "#374151", c = 1.6 * mm; if (y >= 0 && y <= H && x >= 0 && x <= w.l) { if (a.scheibe) { T({ l: "wa_mass", e: e.id, p: bogen(x, y, 0.025, 0, 360).slice(0, -1), zu: true, farbe: f, fuell: hell(f), linie: "voll", staerke: 0.25 }); T({ l: "wa_mass", e: e.id, p: bogen(x, y, 0.011, 0, 360).slice(0, -1), zu: true, farbe: f, fuell: "#ffffff", linie: "voll", staerke: 0.18 }); } T({ l: "wa_mass", p: [[x - c, y], [x + c, y]], farbe: f, staerke: 0.35 }); T({ l: "wa_mass", p: [[x, y - c], [x, y + c]], farbe: f, staerke: 0.35 }); } zeilen.push({ t: `${MEDIEN[a.medium].kurz} DN ${a.dn}  ${hoehenText(y)}`, f }); }
      const ws = an2.filter((a) => a.scheibe).length; if (ws) zeilen.push({ t: ws > 1 ? `${ws} Wandscheiben` : "Wandscheibe" });
      spalten.push({ x: s, zeilen });
    }
    if (!opt.alle && !w.dinge.length && !hier) continue;
    // Maßkette der Achsen unter dem Boden, darunter je Gegenstand Name und Anschlusshöhen
    const y0 = -7 * mm, st = [0, ...spalten.map((x) => x.x), w.l].filter((x, i, l) => !i || x - l[i - 1] > 0.005); T({ l: "wa_mass", p: [[-2 * mm, y0], [w.l + 2 * mm, y0]] });
    st.forEach((x, i) => { T({ l: "wa_mass", p: [[x, y0 - 1.5 * mm], [x, i && i < st.length - 1 ? 0 : -1.5 * mm]] }); T({ l: "wa_mass", p: [[x - mm, y0 - mm], [x + mm, y0 + mm]], staerke: 0.35 }); if (i) { const t = massText(x - st[i - 1]), eng = textBreite(t, (2 * mm) / 0.72) > x - st[i - 1]; T({ l: "wa_mass", t, x: (x + st[i - 1]) / 2, y: y0 + (eng ? -2.4 : 1.8) * mm, h: 2 * mm, w: 0, anker: "m" }); } });
    const zh = 3.2 * mm, belegt = []; let tief = y0 - 4 * mm;
    for (const s of spalten) {
      const b = Math.max(...s.zeilen.map((z) => textBreite(z.t, (2 * mm) / 0.72))) / 2 + mm, h = s.zeilen.length * zh; let y = y0 - 6 * mm;
      for (let neu = true; neu;) { neu = false; for (const k of belegt) if (k[0] < s.x + b && k[2] > s.x - b && k[1] < y && k[3] > y - h) { y = k[1] - 1.5 * mm; neu = true; } }
      belegt.push([s.x - b, y - h, s.x + b, y]); s.zeilen.forEach((z, i) => T({ l: "wa_mass", t: z.t, x: s.x, y: y - (i + 0.5) * zh, h: 2 * mm, w: 0, anker: "m", ...(z.f ? { farbe: z.f } : {}) })); if (y < y0 - 7 * mm) T({ l: "wa_mass", p: [[s.x, y0 - 1.5 * mm], [s.x, y]], staerke: 0.09, linie: "strich" }); tief = Math.min(tief, y - h);
    }
    // Raumhöhe links
    const xl = -7 * mm; T({ l: "wa_mass", p: [[xl, -2 * mm], [xl, H + 2 * mm]] }); for (const y of [0, H]) { T({ l: "wa_mass", p: [[xl - 1.5 * mm, y], [-1.5 * mm, y]] }); T({ l: "wa_mass", p: [[xl - mm, y - mm], [xl + mm, y + mm]], staerke: 0.35 }); } T({ l: "wa_mass", t: massText(H), x: xl - 2 * mm, y: H / 2, h: 2 * mm, w: 90, anker: "m" });
    T({ l: "wa_mass", t: `Wand ${w.nr}`, x: 0, y: H + 5 * mm, h: 3.5 * mm, w: 0, anker: "l" });
    const rechts = Math.max(w.l, ...belegt.map((k) => k[2])), links = Math.min(xl - 5 * mm, ...belegt.map((k) => k[0]));
    ansichten.push({ w, teile, box: [links, tief, rechts, H + 9 * mm] });
  }

  // Zwei Ansichten je Reihe, die Böden einer Reihe auf gleicher Höhe
  const teile = [], abst = 12 * mm; let y = 0, breit = 0;
  for (let i = 0; i < ansichten.length; i += 2) {
    const zeile = ansichten.slice(i, i + 2), oben = Math.max(...zeile.map((x) => x.box[3])), unten = Math.min(...zeile.map((x) => x.box[1])); let x = 0;
    for (const v of zeile) { const dx = x - v.box[0], dy = y - oben; for (const t of v.teile) teile.push(t.p ? { ...t, p: t.p.map((q) => [q[0] + dx, q[1] + dy]) } : { ...t, x: t.x + dx, y: t.y + dy }); x = dx + v.box[2] + abst; } breit = Math.max(breit, x); y -= oben - unten + abst;
  }
  // Kleiner Grundriss zeigt, welche Nummer zu welcher Wand gehört
  if (ansichten.length) {
    const X = raum.umriss.map((q) => q[0]), Y = raum.umriss.map((q) => q[1]), x0 = Math.min(...X), y1 = Math.max(...Y), gr = Math.max(Math.max(...X) - x0, y1 - Math.min(...Y)), f = (45 * mm) / gr, P = (q) => [breit + (q[0] - x0) * f, -9 * mm + (q[1] - y1) * f];
    teile.push({ l: "wa_mass", t: "Übersicht", x: breit, y: -4 * mm, h: 2.5 * mm, w: 0, anker: "l" }, { l: "wa_linie", p: raum.umriss.map(P), zu: true, fuell: "#f8fafc" });
    for (const { w } of ansichten) { const m = P([(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]); teile.push({ l: "wa_mass", t: String(w.nr), x: m[0] + w.n[0] * 3.5 * mm, y: m[1] + w.n[1] * 3.5 * mm, h: 2.5 * mm, w: 0, anker: "m" }); }
  }
  const meldungen = [];
  if (!ansichten.length) meldungen.push("An den Wänden dieses Raums sitzen keine Gegenstände und keine Leitungen. „Alle Wände“ zeigt sie trotzdem.");
  if (ohneHoehe.size) meldungen.push("Einige Leitungen haben noch keine echten Höhen. „Leitungen verlegen“, „In 3D“ ordnet sie.");
  return { teile, layer: [...p.layer, L_ANSICHT, L_MASS], meldungen, anzahl: { waende: ansichten.length, gegenstaende, leitungen: leitungen.size } };
}

export const titel = (r) => `Wandansichten ${r.name}`;
export function wandPdf(p, liste, opt = {}) {
  const seiten = liste.map((r) => { const b = wandAnsicht(p, r.id, opt), k = p.plankopf || {}; if (!b.anzahl.waende) return null;
    try { return planSeite({ layer: b.layer, teile: b.teile, massstab: opt.massstab || 20, plankopf: { ...k, bauvorhaben: k.bauvorhaben || p.name, plan: titel(r), geschoss: r.geschoss, nummer: "" } }); } catch (e) { throw new Error(`${r.name}: ${e.message}`); } }).filter(Boolean);
  if (!seiten.length) throw new Error("In diesen Räumen gibt es an den Wänden nichts zu zeigen.");
  return pdfDatei({ titel: `${p.name}, Wandansichten`, seiten });
}
export const wandDxf = (p, r, opt = {}) => { const b = wandAnsicht(p, r.id, opt); return dxfText({ layer: b.layer, teile: b.teile, massstab: opt.massstab || 20 }); };
