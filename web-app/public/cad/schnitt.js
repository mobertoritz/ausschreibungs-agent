// =====================================================================
//  TGA-CAD – Schnitt durchs Haus (Rechenkern, ohne Oberfläche)
//  Aus einer Schnittlinie im Grundriss (Element „schnitt“) entsteht die Ansicht mit Decken, Wänden, Gegenständen,
//  Leitungen und Durchbrüchen auf ihrer echten Höhe. Der Schnitt wird nie gespeichert, nur die Linie, und ist damit immer aktuell.
//    schnittBild(projekt, schnitt, { hinterWand?, beschriften?, gewerke? }) → { teile, layer, meldungen, anzahl }
//  Teile wie in szene.js: x = Weg entlang der Schnittlinie ab Punkt a, y = Höhe über ±0,00, in Metern.
//  Blickrichtung: seite 1 = links der Linie von a nach b, tiefe = so weit reicht der Blick.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { koerperHoehe } from "./katalog-abwasser.js";
import { MEDIEN, abstand, geschoss as geschossVon, geschosseSortiert, imUmriss, inWand, insWelt, vorwandHoehe, wandHoeheBei } from "./modell.js";
import { breite as textBreite } from "./schrift.js";
import { bogen, hoehenText, oeffnungLage, wandUmriss, zahlDe } from "./szene.js";
import { dxfText, pdfDatei, planSeite } from "./ausgabe.js";
import { regelnAus } from "./routing.js";
import { bauAus, koerper } from "./hoehen.js";

// Unter- und Oberkante der Gegenstände über dem Fußboden, nur zur Anschauung (wie KOERPER in freecad-tga/tga/form.py)
export const HOEHEN = { wc: [0, 0.95], waschtisch: [0.7, 0.86], doppelwaschtisch: [0.7, 0.86], handwaschbecken: [0.72, 0.86], dusche: [0, 0.04], wanne: [0, 0.58], bidet: [0, 0.42], urinal: [0.6, 1.2], spuele: [0, 0.9], geschirrspueler: [0, 0.85], waschmaschine: [0, 0.85],
  ausguss: [0.5, 0.85], bodenablauf: [-0.05, 0.01], schacht: [-0.8, 0], hebeanlage: [0, 0.7], hausanschluss: [0.9, 1.1], speicher: [0, 1.75], durchlauferhitzer: [1.2, 1.7], aussenzapfstelle: [0.55, 0.65], heizkoerper: [0.12, 0.72], badheizkoerper: [0.12, 1.8],
  fbh_verteiler: [0.3, 0.9], waermepumpe: [0.1, 1.2], waermeerzeuger: [0.5, 1.7], pufferspeicher: [0, 1.75], hz_mag: [0.6, 1.2], tw_mag: [0.6, 1.1],
  dusche_rinne: [-0.09, 0.02], dusche_stoepsel: [0, 0.15] };
// Alle übrigen Entwässerungsgegenstände: Höhe aus ihrem 3D-Körper
for (const k of Object.values(KATALOG)) if (k.koerper && !HOEHEN[k.art]) HOEHEN[k.art] = koerperHoehe(k.koerper);
const EIGENE = [
  { id: "s_decke", name: "SCHN_Decken", farbe: "#4b5563", aci: 252, staerke: 0.5, linie: "voll", gewerk: "bau", sichtbar: true, drucken: true },
  { id: "s_ansicht", name: "SCHN_Ansicht", farbe: "#9ca3af", aci: 9, staerke: 0.18, linie: "voll", gewerk: "bau", sichtbar: true, drucken: true },
  { id: "s_text", name: "SCHN_Hoehen_Text", farbe: "#374151", aci: 8, staerke: 0.18, linie: "voll", gewerk: "allgemein", sichtbar: true, drucken: true },
];

export function naechsterName(p) { const da = new Set(p.elemente.filter((e) => e.typ === "schnitt").map((e) => e.name)); for (let i = 0; ; i++) { const n = String.fromCharCode(65 + (i % 26)) + (i > 25 ? Math.floor(i / 26) + 1 : ""); if (!da.has(n)) return n; } }

export function schnittBild(p, sch, opt = {}) {
  if (opt.massstab) p = { ...p, massstab: opt.massstab }; // Schriftgrößen gelten auf dem Papier
  const L = abstand(sch.a, sch.b), u = [(sch.b[0] - sch.a[0]) / L, (sch.b[1] - sch.a[1]) / L], v = sch.seite < 0 ? -1 : 1, n = [-u[1] * v, u[0] * v], tief = sch.tiefe, mm = p.massstab / 1000;
  const S = (q) => (q[0] - sch.a[0]) * u[0] + (q[1] - sch.a[1]) * u[1], D = (q) => (q[0] - sch.a[0]) * n[0] + (q[1] - sch.a[1]) * n[1]; // Weg entlang, Entfernung vom Schnitt
  // Wer nach links schaut (seite 1), hat b rechts von sich, sonst a. Die Zeichnung zeigt, was man von dort sieht.
  const X = v > 0 ? (s) => s : (s) => L - s;
  const bau = bauAus((p.einstellungen || {}).routing), regeln = regelnAus((p.einstellungen || {}).routing), an = new Set(p.layer.filter((l) => l.sichtbar !== false).map((l) => l.id)), gewerke = opt.gewerke && new Set(opt.gewerke);
  const teile = [], T = (o) => teile.push(o), rechteck = (l, s0, s1, z0, z1, mehr) => T({ l, p: [[X(s0), z0], [X(s1), z0], [X(s1), z1], [X(s0), z1]], zu: true, ...mehr }), kappen = (s0, s1) => [Math.max(0, Math.min(s0, s1)), Math.min(L, Math.max(s0, s1))];
  const waende = p.elemente.filter((e) => e.typ === "wand"), sort = geschosseSortiert(p), davor = [], zone = new Map(); // davor: Ansichtswände mit Lücken, verdecken Leitungen dahinter

  // --- Bauteile
  const cuts = [], ansicht = [];
  // Oberkante einer Wand unter dem Dach, von links nach rechts über den sichtbaren Teil
  const dachKante = (w, z, oben) => {
    const l = abstand(w.a, w.b) || 1, sa = S(w.a), sb = S(w.b); if (Math.abs(sb - sa) < 0.02) return null;
    const auf = (s) => ((s - sa) / (sb - sa)) * l, [s0, s1] = kappen(sa, sb), hoch = (s) => [s, Math.min(oben, z + wandHoeheBei(w, auf(s)))];
    return [s0, ...w.oben.map(([q]) => sa + ((sb - sa) * q) / l).filter((s) => s > s0 + 0.01 && s < s1 - 0.01).sort((a, b) => a - b), s1].map(hoch);
  };
  for (const w of waende) {
    const g = geschossVon(p, w.geschoss), q = wandUmriss(w, waende), d = q.map(D), s = q.map(S), oben = Math.min(g.z + (w.hoehe || g.hoehe), g.z + g.hoehe - bau.aufbau - bau.decke), oeff = p.elemente.filter((o) => o.typ === "oeffnung" && o.wand === w.id);
    const treffer = []; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if ((d[i] < 0) !== (d[j] < 0)) treffer.push(s[i] + ((s[j] - s[i]) * -d[i]) / (d[j] - d[i])); }
    if (treffer.length > 1) {
      const [s0, s1] = kappen(Math.min(...treffer), Math.max(...treffer)); if (s1 - s0 < 0.005) continue;
      const m = (s0 + s1) / 2, ort = [sch.a[0] + u[0] * m, sch.a[1] + u[1] * m], l = abstand(w.a, w.b) || 1, k = ((ort[0] - w.a[0]) * (w.b[0] - w.a[0]) + (ort[1] - w.a[1]) * (w.b[1] - w.a[1])) / l;
      cuts.push({ w, g, s0, s1, oben: Math.min(oben, g.z + wandHoeheBei(w, k)), oeff: oeff.filter((o) => Math.abs(k - o.abstand) < o.breite / 2) });
      if (!zone.has(g.id)) zone.set(g.id, []); zone.get(g.id).push(s0, s1);
    } else if (Math.min(...d) >= 0 && Math.min(...d) < tief) {
      const [s0, s1] = kappen(Math.min(...s), Math.max(...s)); if (s1 - s0 < 0.02) continue;
      ansicht.push({ w, g, s0, s1, oben, schraeg: w.oben && dachKante(w, g.z, oben), d: Math.min(...d), oeff: oeff.map((o) => { const y = oeffnungLage(o, w), [a, b] = kappen(S(y.auf(y.s0, 0)), S(y.auf(y.s1, 0))), z = o.art === "tuer" ? 0 : o.bruestung || 0; return { o, s0: a, s1: b, z0: g.z + z, z1: Math.min(oben, g.z + z + o.hoehe) }; }).filter((x) => x.s1 - x.s0 > 0.02) });
    }
  }
  for (const r of p.elemente) if (r.typ === "raum") for (let i = 0; i <= 40; i++) { const s = (L * i) / 40; if (imUmriss(r.umriss, [sch.a[0] + u[0] * s, sch.a[1] + u[1] * s])) { if (!zone.has(r.geschoss)) zone.set(r.geschoss, []); zone.get(r.geschoss).push(s); } }
  // Ansichtswände, die nächsten zuletzt
  const wandFarbe = "#f8fafc";
  for (const x of ansicht.sort((a, b) => b.d - a.d)) {
    if (an.has("wand")) { if (x.schraeg) T({ l: "s_ansicht", p: [[X(x.s0), x.g.z], ...x.schraeg.map(([s, z]) => [X(s), z]), [X(x.s1), x.g.z]], zu: true, fuell: wandFarbe, e: x.w.id }); else rechteck("s_ansicht", x.s0, x.s1, x.g.z, x.oben, { fuell: wandFarbe, e: x.w.id }); for (const o of x.oeff) if (an.has("oeffnung")) { rechteck("s_ansicht", o.s0, o.s1, o.z0, o.z1, { fuell: "#ffffff", e: o.o.id }); if (o.o.art === "fenster") rechteck("s_ansicht", o.s0 + 0.05, o.s1 - 0.05, o.z0 + 0.05, o.z1 - 0.05, {}); } }
    davor.push(x);
  }
  // Gegenstände, die weiter weg stehenden zuerst
  const ding = p.elemente.filter((e) => e.typ === "gegenstand" && an.has(e.layer) && !(KATALOG[e.art] || {}).papier).map((e) => { const k = KATALOG[e.art] || {}, b = (e.breite || k.breite || 0.3) / 2, t = k.tiefe || 0.3, m = k.mittig ? t / 2 : 0, q = [[-b, -m], [b, -m], [b, t - m], [-b, t - m]].map((y) => insWelt(e, y)), d = q.map(D), s = q.map(S); return { e, k, d0: Math.min(...d), d1: Math.max(...d), s0: Math.min(...s), s1: Math.max(...s) }; })
    .filter((x) => x.d1 > 0 && x.d0 < tief && x.s1 > 0 && x.s0 < L).sort((a, b) => b.d0 - a.d0);
  const verdeckt = (s, z, d) => davor.some((w) => w.d + 0.01 < d && s > w.s0 && s < w.s1 && z > w.g.z && z < w.oben && !w.oeff.some((o) => s > o.s0 && s < o.s1 && z > o.z0 && z < o.z1)); // steht eine Wand davor?
  let gegenstaende = 0; const namen = [];
  for (const x of ding) {
    const g = geschossVon(p, x.e.geschoss), zmax = Math.max(0.1, ...((x.k.anschluesse || []).map((a) => a.p[2] || 0))), [z0, z1] = HOEHEN[x.e.art] || [0, Math.max(0.3, zmax)], z = g.z + (x.e.z || 0), [s0, s1] = kappen(x.s0, x.s1), mitte = [(s0 + s1) / 2, z + (z0 + z1) / 2];
    if (!opt.hinterWand && verdeckt(mitte[0], mitte[1], (x.d0 + x.d1) / 2)) continue;
    if (gewerke && x.k.anschluesse && x.k.anschluesse.length && !x.k.anschluesse.some((a) => gewerke.has(MEDIEN[a.medium].gewerk))) continue;
    if (x.e.vorwand && an.has("wand")) { const b = (x.e.breite || x.k.breite) / 2, l = [[-b, -x.e.vorwand], [b, -x.e.vorwand], [b, 0], [-b, 0]].map((q) => S(insWelt(x.e, q))), [v0, v1] = kappen(Math.min(...l), Math.max(...l)); if (v1 - v0 > 0.005) rechteck("s_ansicht", v0, v1, g.z, g.z + vorwandHoehe(x.e), { fuell: "#eef2f7", e: x.e.id }); }
    gegenstaende++; rechteck(x.e.layer, s0, s1, z + z0, z + z1, { fuell: "#ffffff", e: x.e.id, staerke: 0.25 });
    const name = x.e.name || x.k.name || "", h = 1.8 * mm; if (opt.beschriften !== false && textBreite(name, h / 0.72) < s1 - s0 && z1 - z0 > h * 1.6) namen.push({ e: x.e.id, t: name, x: X(mitte[0]), y: mitte[1], oben: z + z1 - h, unten: z + z0 + h, h });
  }
  // Decken, Bodenplatte, Fußbodenaufbau und geschnittene Wände
  for (const [i, g] of sort.entries()) {
    const z = zone.get(g.id) || [], drunter = i ? zone.get(sort[i - 1].id) || [] : []; if (!z.length && !drunter.length) continue;
    const alle = [...z, ...drunter], s0 = Math.min(...alle), s1 = Math.max(...alle), roh = g.z - bau.aufbau;
    if (s1 - s0 < 0.05) continue;
    if (z.length) rechteck("s_ansicht", Math.min(...z), Math.max(...z), roh, g.z, { fuell: "#f3f4f6" });
    rechteck("s_decke", s0, s1, roh - bau.decke, roh, { fuell: "#d1d5db" });
    if (i === sort.length - 1 && z.length) { const o = g.z + g.hoehe - bau.aufbau; rechteck("s_decke", Math.min(...z), Math.max(...z), o - bau.decke, o, { fuell: "#d1d5db" }); }
  }
  for (const c of cuts) if (an.has("wand")) {
    let z = c.g.z - bau.aufbau; const stueck = (a, b) => { if (b - a > 0.005) rechteck("wand", c.s0, c.s1, a, b, { fuell: c.w.art === "innen" ? "#e5e7eb" : "#d1d5db", e: c.w.id }); };
    for (const o of c.oeff.map((o) => { const a = c.g.z + (o.art === "tuer" ? 0 : o.bruestung || 0); return { o, a, b: Math.min(c.oben, a + o.hoehe) }; }).sort((a, b) => a.a - b.a)) { stueck(z, o.a); if (an.has("oeffnung")) rechteck("oeffnung", c.s0, c.s1, o.a, o.b, { fuell: "#ffffff", e: o.o.id }); z = o.b; }
    stueck(z, c.oben);
  }
  // Durchbrüche: im Schnitt als Loch, in der Ansicht als Rahmen mit Kreuz
  if (an.has("durchbruch")) for (const e of p.elemente) if (e.typ === "durchbruch" && !e.entfallen) {
    const g = geschossVon(p, e.geschoss), w = (e.winkel * Math.PI) / 180, c = Math.cos(w), si = Math.sin(w), B = e.breite / 2, H = (e.form === "rund" ? e.breite : e.hoehe) / 2, t = inWand(e) ? e.tiefe / 2 : H, q = [[-B, -t], [B, -t], [B, t], [-B, t]].map(([x, y]) => [e.p[0] + x * c - y * si, e.p[1] + x * si + y * c]), d = q.map(D), s = q.map(S);
    const uk = inWand(e) ? g.z + e.z - H : e.art === "boden" ? g.z - bau.aufbau - bau.decke : g.z + g.hoehe - bau.aufbau - bau.decke, ok = inWand(e) ? uk + 2 * H : uk + bau.decke, [s0, s1] = kappen(Math.min(...s), Math.max(...s));
    if (s1 - s0 < 0.005 || Math.max(...d) < 0 || Math.min(...d) > (inWand(e) ? tief : 0)) continue; // Decken sind nur an der Schnittlinie zu sehen
    if (Math.min(...d) > 0 && !opt.hinterWand && verdeckt((s0 + s1) / 2, (uk + ok) / 2, Math.min(...d) - 0.02)) continue;
    rechteck("durchbruch", s0, s1, uk, ok, { fuell: "#ffffff", e: e.id }); T({ l: "durchbruch", e: e.id, p: [[X(s0), uk], [X(s1), ok]], staerke: 0.18 });
  }

  // --- Leitungen und Stränge
  const rohre = koerper(p, null), nachId = new Map(p.elemente.map((e) => [e.id, e])), zuBeschriften = new Map(); let leitungen = new Set();
  const stuecke = [];
  for (const k of rohre) {
    const e = nachId.get(k.el); if (!an.has(e.layer) || (gewerke && !gewerke.has(MEDIEN[k.medium].gewerk))) continue;
    let t0 = 0, t1 = 1; const sa = S(k.a), sb = S(k.b), da = D(k.a), db = D(k.b);
    for (const [a, b, lo, hi] of [[sa, sb, 0, L], [da, db, -k.r, tief]]) { const d = b - a; if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) t1 = -1; continue; } const x = (lo - a) / d, y = (hi - a) / d; t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y)); }
    if (t1 < t0) continue;
    const an3 = (t) => [sa + (sb - sa) * t, k.a[2] + (k.b[2] - k.a[2]) * t, da + (db - da) * t], anfang = t0; let sicht = null;
    const lang = abstand(k.a, k.b) + Math.abs(k.b[2] - k.a[2]), N = Math.max(1, Math.ceil(((t1 - t0) * lang) / 0.05)), rein = (a, b) => stuecke.push({ k, e, a: an3(a), b: an3(b), geschnitten: a === anfang && da * db < 0 || Math.min(Math.abs(da), Math.abs(db)) < k.r });
    for (let i = 0; i <= N; i++) { const t = t0 + ((t1 - t0) * i) / N, q = an3(t), zu = !opt.hinterWand && verdeckt(q[0], q[1], q[2]); if (!zu && sicht == null) sicht = t; if ((zu || i === N) && sicht != null) { rein(sicht, t); sicht = null; } }
  }
  const hell = (h) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.3 + 255 * 0.7).toString(16).padStart(2, "0")).join(""), farbe = Object.fromEntries(p.layer.map((l) => [l.id, l.farbe]));
  for (const { k, e, a, b, geschnitten } of stuecke.sort((x, y) => Math.min(y.a[2], y.b[2]) - Math.min(x.a[2], x.b[2]))) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), r = Math.max(k.r, 0.25 * mm), A = [X(a[0]), a[1]], B = [X(b[0]), b[1]]; leitungen.add(k.el);
    if (l < 2 * r) T({ l: e.layer, e: e.id, p: bogen(A[0], A[1], r, 0, 360).slice(0, -1), zu: true, fuell: geschnitten ? "layer" : hell(farbe[e.layer]), linie: "voll", staerke: 0.25 });
    else {
      const q = [((B[1] - A[1]) / l) * -r, ((B[0] - A[0]) / l) * r];
      T({ l: e.layer, e: e.id, p: [[A[0] + q[0], A[1] + q[1]], [B[0] + q[0], B[1] + q[1]], [B[0] - q[0], B[1] - q[1]], [A[0] - q[0], A[1] - q[1]]], zu: true, fuell: hell(farbe[e.layer]), linie: "voll", staerke: 0.13 });
      T({ l: e.layer, e: e.id, p: [A, B] });
    }
    // Das längste sichtbare Stück trägt die Beschriftung, ein Strang einmal je Geschoss
    const alt = zuBeschriften.get(e.id); if (!alt || l > alt.l) zuBeschriften.set(e.id, { l, e, k, A, B, r });
  }

  // --- Höhen, Räume, Beschriftung
  const belegt = [], kasten = (x, y, t, h, anker) => { const b = textBreite(t, h / 0.72), x0 = anker === "l" ? x : anker === "r" ? x - b : x - b / 2; return [x0 - 0.5 * mm, y - h * 0.8, x0 + b + 0.5 * mm, y + h * 0.8]; }, strecken = stuecke.map(({ a, b }) => ({ A: [X(a[0]), a[1]], B: [X(b[0]), b[1]] })),
    quert = (c) => strecken.filter(({ A, B }) => { let t0 = 0, t1 = 1; for (const [a, d, lo, hi] of [[A[0], B[0] - A[0], c[0], c[2]], [A[1], B[1] - A[1], c[1], c[3]]]) { if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return false; continue; } const x = (lo - a) / d, y = (hi - a) / d; t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y)); } return t0 <= t1; }).length,
    frei = (c) => !belegt.some((k) => k[0] < c[2] && k[2] > c[0] && k[1] < c[3] && k[3] > c[1]);
  const texte = (t, x, y, h, anker, mehr) => { belegt.push(kasten(x, y, t, h, anker)); T({ l: "s_text", t, x, y, h, w: 0, anker, ...mehr }); };
  const alleS = [...zone.values()].flat(), rand = alleS.length ? [Math.min(...alleS.map(X)), Math.max(...alleS.map(X))] : [0, L];
  const kote = (z, t, links) => { const x = links ? rand[0] - 14 * mm : rand[1] + 14 * mm, w = 1.6 * mm; T({ l: "s_text", p: [[links ? x - 6 * mm : rand[1] + 2 * mm, z], [links ? rand[0] - 2 * mm : x + 6 * mm, z]], staerke: 0.13 }); T({ l: "s_text", p: [[x, z], [x - w, z + w], [x + w, z + w]], zu: true, fuell: links ? "layer" : null, linie: "voll" }); texte(`${t}  ${hoehenText(z)}`, links ? x - 8 * mm : x + 8 * mm, z, 2 * mm, links ? "r" : "l"); };
  for (const [i, g] of sort.entries()) if ((zone.get(g.id) || []).length) {
    kote(g.z, `OKFF ${g.kurz || g.name}`, true); kote(g.z - bau.aufbau, "OK Rohdecke", false); kote(g.z + g.hoehe - bau.aufbau - bau.decke, "UK Decke", false);
    for (const r of p.elemente) if (r.typ === "raum" && r.geschoss === g.id && an.has("raum")) {
      const l = []; for (let k = 0; k <= 100; k++) { const s = (L * k) / 100; if (imUmriss(r.umriss, [sch.a[0] + u[0] * s, sch.a[1] + u[1] * s])) l.push(s); }
      const t = [r.nr, r.name].filter(Boolean).join(" "); if (l.length > 1 && t && opt.beschriften !== false && textBreite(t, (2.5 * mm) / 0.72) < l[l.length - 1] - l[0]) { const y = g.z + g.hoehe - bau.aufbau - bau.decke - 5 * mm, x = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map((f) => X(l[0] + (l[l.length - 1] - l[0]) * f)), k = x.find((q) => !quert(kasten(q, y, t, 2.5 * mm, "m"))); texte(t, k ?? x[0], y, 2.5 * mm, "m"); }
    }
  }
  for (const q of namen) { const y = [q.y, q.oben, q.unten].find((v) => !quert(kasten(q.x, v, q.t, q.h, "m")) && frei(kasten(q.x, v, q.t, q.h, "m"))); if (y != null) texte(q.t, q.x, y, q.h, "m", { e: q.e }); }
  let ohnePlatz = 0;
  if (opt.beschriften !== false) for (const { l, e, k, A, B, r } of [...zuBeschriften.values()].sort((a, b) => b.l - a.l)) {
    const strang = e.typ === "strang", waag = Math.abs(B[1] - A[1]) < 0.2 * Math.abs(B[0] - A[0]), kreis = l < 2 * r, h = 1.8 * mm; if (!kreis && l < 0.25) continue;
    const g = geschossVon(p, e.geschoss), M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], t = strang ? `${e.strang} DN ${k.dn}` : `${MEDIEN[e.medium].kurz} DN ${k.dn}${waag || kreis ? `  UK ${hoehenText(Math.min(A[1], B[1]) - k.r - g.z)}` : ""}`;
    const stellen = [...(waag && !kreis ? [1, -1].flatMap((o) => [0.5, 0.3, 0.7].map((f) => [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f + o * (r + 2 * mm), "m"])) : []), ...(waag || kreis ? [] : [1, -1].flatMap((o) => [0.5, 0.3, 0.7].map((f) => [A[0] + (B[0] - A[0]) * f + o * (r + 1.5 * mm), A[1] + (B[1] - A[1]) * f, o > 0 ? "l" : "r"])))];
    for (let w = 6; w <= 26; w += 4) for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0.4, 1.4], [-0.4, 1.4]]) stellen.push([M[0] + x * w * mm, M[1] + y * w * 0.7 * mm, x > 0 ? "l" : "r", true]);
    let s = null, note = Infinity; // möglichst nah und nicht quer über andere Leitungen
    for (const [i, x] of stellen.entries()) { const c = kasten(x[0], x[1], t, h, x[2]); if (!frei(c)) continue; const w = quert(c) * 8 + i * 0.4; if (w < note) { note = w; s = x; } }
    if (!s) { ohnePlatz++; continue; }
    if (s[3]) T({ l: "s_text", p: [M, [s[0], s[1]]], staerke: 0.13 });
    texte(t, s[0], s[1], h, s[2], { e: e.id, farbe: farbe[e.layer] });
  }
  const meldungen = [];
  if (!cuts.length && !alleS.length) meldungen.push("Die Schnittlinie trifft kein Gebäude.");
  const luecke = sort.slice(1).map((g, i) => ({ u: sort[i], g, d: g.z - sort[i].z })).find((x) => Math.abs(x.d - x.u.hoehe) > 0.02);
  if (luecke) meldungen.push(`${luecke.u.name}: Geschosshöhe ${zahlDe(luecke.u.hoehe, 2)} m, bis zum Fußboden darüber sind es aber ${zahlDe(luecke.d, 2)} m. Bitte in FreeCAD rechts unter „Geschosse“ angleichen, sonst stimmen Decken und Höhen nicht.`);
  if (!leitungen.size) meldungen.push("Im Blickfeld liegen keine Leitungen. Mehr Blicktiefe wählen oder die Schnittlinie verschieben.");
  if (ohnePlatz) meldungen.push(ohnePlatz === 1 ? "Eine Leitung blieb ohne Beschriftung, dort ist kein Platz." : `${ohnePlatz} Leitungen blieben ohne Beschriftung, dort ist kein Platz.`);
  if (p.elemente.some((e) => e.typ === "leitung" && leitungen.has(e.id) && !e.punkte.some((q) => q[2] != null))) meldungen.push("Einige Leitungen haben noch keine echten Höhen und liegen alle auf gleicher Höhe. „Leitungen verlegen“, „In 3D“ ordnet sie.");
  return { teile, layer: [...p.layer, ...EIGENE], meldungen, anzahl: { leitungen: leitungen.size, gegenstaende, waende: cuts.length }, laenge: L };
}

export const titel = (s) => `Schnitt ${s.name}–${s.name}`;
export function schnittPdf(p, schnitte, opt = {}) {
  const seiten = schnitte.map((s) => { const b = schnittBild(p, s, opt), k = p.plankopf || {};
    try { return planSeite({ layer: b.layer, teile: b.teile, massstab: opt.massstab || p.massstab, format: opt.format || "auto", plankopf: { ...k, bauvorhaben: k.bauvorhaben || p.name, plan: titel(s), geschoss: "", nummer: k.nummer ? `${k.nummer}-S${s.name}` : "" } }); }
    catch (e) { throw new Error(`${titel(s)}: ${e.message}`); } });
  return pdfDatei({ titel: `${p.name}, ${schnitte.map(titel).join(", ")}`, seiten });
}
export const schnittDxf = (p, s, opt = {}) => { const b = schnittBild(p, s, opt); return dxfText({ layer: b.layer, teile: b.teile, massstab: opt.massstab || p.massstab }); };
