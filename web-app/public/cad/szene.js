// =====================================================================
//  TGA-CAD – Szene: macht aus den Elementen einfache Linien und Texte in Metern.
//  Eine Quelle für Bildschirm (ansicht.js), PDF und DXF (ausgabe.js), damit alles gleich aussieht.
//  Teil = { e: Element-Id, l: Layer-Id, p: [[x,y]…], zu, fuell: Farbe|"papier"|null, ohneRand, linie?, farbe?, nurSchirm?, wand? }
//       | { e, l, t: Text, x, y, h (m), w (Grad), anker: "l"|"m"|"r", farbe?, maske?, mb? (Breite des weißen Felds) }
//  v, vs = Höhe und Schrittweite (mm) für FreeCAD, nur bei Layern mit eigener Reihenfolge (reihenfolge.js)
// =====================================================================
import { KATALOG } from "./katalog.js";
import { eintrag, bauteilText, masseText } from "./bauteile.js";
import { breite } from "./schrift.js";
import { stilVon } from "./stile.js";
import { MEDIEN, PFEILE, abstand, anschluesse, dnBei, flaeche, geschoss, inWand, insWelt, istSchlitz, leitungLaenge, lot, mitte, punktZ, strangVerlauf, vorwandHoehe } from "./modell.js";
import { REIHE, hoehe, rangVon, stufenVon } from "./reihenfolge.js";
import { abzweige, rohrMass, rohrName, rohrReihe, rohrTeile, rohrartVon, runden } from "./rohre.js";

const RAD = Math.PI / 180;
// Maße und Höhe eines Durchbruchs
const dbCm = (x) => zahlDe(x * 100, 1).replace(/,0$/, "");
export const hoehenText = (x) => (Math.abs(x) < 0.005 ? "±0,00" : (x > 0 ? "+" : "−") + zahlDe(Math.abs(x), 2));
export const dbMasse = (e) => (istSchlitz(e) ? (e.art === "senkrecht" ? `B ${dbCm(e.breite)} × T ${dbCm(e.tiefe)} cm, H ${zahlDe(e.hoehe)} m` : `H ${dbCm(e.hoehe)} × T ${dbCm(e.tiefe)} cm, L ${zahlDe(e.breite)} m`) : e.form === "rund" ? `Ø ${dbCm(e.breite)} cm` : `${dbCm(e.breite)} × ${dbCm(e.hoehe)} cm`);
export const dbLage = (e) => (inWand(e) ? "UK " + hoehenText(e.z - (e.form === "rund" ? e.breite : e.hoehe) / 2) : e.art === "boden" ? "Bodenplatte" : "Decke");
export const zahlDe = (x, n = 2) => (x == null || !Number.isFinite(+x) ? "" : (+x).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n }));
// Maßzahl in Metern, Millimeter nur wenn nötig
export const massText = (m, einheit = "m") => {
  const mm = Math.round(m * 1000);
  if (einheit === "mm") return String(mm);
  if (einheit === "cm" || (einheit === "m_cm" && mm < 1000)) return zahlDe(mm / 10, mm % 10 ? 1 : 0);
  return zahlDe(mm / 1000, mm % 10 ? 3 : 2); };

export function bogen(cx, cy, r, von, bis, ry = r) {
  const n = Math.max(6, Math.ceil(Math.abs(bis - von) / 12)), p = [];
  for (let i = 0; i <= n; i++) { const a = (von + ((bis - von) * i) / n) * RAD; p.push([cx + r * Math.cos(a), cy + ry * Math.sin(a)]); }
  return p;
}
// Katalog-Zeichen → [{ p, zu, voll }] bzw. { t, x, y, h } im Koordinatensystem des Gegenstands
export function zeichenFormen(zeichen) {
  return (zeichen || []).map((z) => {
    const a = z[0].toLowerCase(), voll = z[0] !== a;
    if (a === "l") return { p: [[z[1], z[2]], [z[3], z[4]]], zu: false };
    const m = [z[1], z[2]]; // Mitte: Kreise bleiben beim Strecken rund
    if (a === "k") return { m, p: bogen(z[1], z[2], z[3], 0, 360).slice(0, -1), zu: true, voll };
    if (a === "e") return { m, p: bogen(z[1], z[2], z[3], 0, 360, z[4]).slice(0, -1), zu: true, voll };
    if (a === "b") return { p: bogen(z[1], z[2], z[3], z[4], z[5]), zu: false };
    if (a === "p") { const p = []; for (let i = 0; i < z[1].length; i += 2) p.push([z[1][i], z[1][i + 1]]); return { p, zu: !!z[2], voll }; }
    if (a === "t") return { t: z[3], x: z[1], y: z[2], h: z[4] };
    const [, x, y, b, h, r = 0] = z;
    if (!r) return { p: [[x, y], [x + b, y], [x + b, y + h], [x, y + h]], zu: true, voll };
    return { p: [...bogen(x + b - r, y + r, r, -90, 0), ...bogen(x + b - r, y + h - r, r, 0, 90), ...bogen(x + r, y + h - r, r, 90, 180), ...bogen(x + r, y + r, r, 180, 270)], zu: true, voll };
  });
}
export function gegenstandFormen(e) { return zeichenFormen(e.symbol || eintrag(e).zeichen); }
// Pumpe und Mischer am Verteiler der Fußbodenheizung, wenn das Heizungsnetz wärmer ist (steht nach dem Rechnen im Verteiler)
const MISCHER = [["k", -0.31, 0.06, 0.05], ["p", [-0.345, 0.025, -0.26, 0.06, -0.345, 0.095], true], ["p", [-0.22, 0.02, -0.17, 0.06, -0.22, 0.1], true], ["p", [-0.12, 0.02, -0.17, 0.06, -0.12, 0.1], true], ["p", [-0.205, 0.01, -0.17, 0.06, -0.135, 0.01], true]];
export const mitMischer = (e) => e.art === "fbh_verteiler" && !!(e.berechnet || {}).mischer;
// Rohrschlange im Boden: vordere Hälfte Vorlauf, hintere Rücklauf. → [[Punkte, Medium], …]
export function schlangenHaelften(e) {
  const weg = runden(e.punkte.map((q) => [q[0], q[1], 0]), Math.min(0.08, (e.abstand || 0.15) / 2), 0.016).p.map((q) => [q[0], q[1]]), halb = weg.reduce((s, q, i) => s + (i ? abstand(weg[i - 1], q) : 0), 0) / 2;
  let s = 0, i = 1; while (i < weg.length - 1 && s + abstand(weg[i - 1], weg[i]) < halb) { s += abstand(weg[i - 1], weg[i]); i++; }
  const a = weg[i - 1], b = weg[i], t = Math.min(1, (halb - s) / (abstand(a, b) || 1)), m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return [[[...weg.slice(0, i), m], "hvl"], [[m, ...weg.slice(i)], "hrl"]];
}
const masstabX = (e, k) => (k && k.streckbar && e.breite > 0 ? e.breite / k.breite : 1);

// Wand als Viereck, an Ecken bis zur Außenkante der Nachbarwand verlängert, am Stoß auf eine durchgehende Wand bis zu deren Kante gekürzt
export function wandUmriss(e, waende) {
  const l = abstand(e.a, e.b) || 1, u = [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l], n = [-u[1] * e.dicke / 2, u[0] * e.dicke / 2];
  const plus = (pt) => {
    let v = 0, stoss = 0;
    for (const w of waende) {
      if (w === e || w.geschoss !== e.geschoss) continue;
      const ecke = abstand(w.a, pt) <= 0.02 || abstand(w.b, pt) <= 0.02;
      if (!ecke && lot(w.a, w.b, pt).d > 0.02) continue;
      const wl = abstand(w.a, w.b) || 1, quer = Math.abs(((w.b[0] - w.a[0]) * u[1] - (w.b[1] - w.a[1]) * u[0]) / wl);
      if (quer > 0.3) { if (ecke) v = Math.max(v, w.dicke / 2); else stoss = Math.max(stoss, w.dicke / 2 / quer); }
    }
    return v || -Math.min(stoss, l / 3);
  };
  const va = plus(e.a), vb = plus(e.b), a = [e.a[0] - u[0] * va, e.a[1] - u[1] * va], b = [e.b[0] + u[0] * vb, e.b[1] + u[1] * vb];
  return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]];
}
export function oeffnungLage(o, w) {
  const l = abstand(w.a, w.b) || 1, u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], n = [-u[1], u[0]];
  const auf = (s, q) => [w.a[0] + u[0] * s + n[0] * q, w.a[1] + u[1] * s + n[1] * q];
  return { auf, s0: o.abstand - o.breite / 2, s1: o.abstand + o.breite / 2, d: w.dicke / 2, winkel: Math.atan2(u[1], u[0]) / RAD };
}

// --- Beschriftung mit Platzhaltern -------------------------------------------
export const VORLAGEN = {
  leitung: ["DN {dn}", "{kurz} DN {dn}", "{kurz} DN {dn}  {gefaelle}", "{medium}", "{kurz} DN {dn}  L = {laenge} m", "{kurz} DN {dn}  {material}", "{kurz} {rohr}", "{rechnung}"],
  strang: ["{strang}  DN {dn}", "{strang}  DN {dn}  {material}", "{strang}", "{strang}  {medium}  DN {dn}", "{strang}  {pfeil}"],
  gegenstand: ["{name}", "{name}  {leistung}", "{name}  DU {du}"],
  raum: ["{name}\n{flaeche} m²", "{nr} {name}\n{flaeche} m²", "{name}\n{temperatur}  {heizlast}"],
  wand: ["d = {dicke} cm"],
  durchbruch: ["{nr}\n{masse}\n{lage}", "{nr}", "{nr}\n{masse}"],
};
export function textInhalt(p, e, nachId) {
  if (!e.vorlage) return e.text || "";
  let b = nachId ? nachId.get(e.bezug) : p.elemente.find((x) => x.id === e.bezug);
  if (!b) return e.text || "";
  // Steigstrang nach oben: Die Weite steht am unteren Geschoss jeder Strecke. Beschriftet wird, was hier ankommt, wie beim Strang nach unten.
  if (b.typ === "strang" && b.pfeil === "durch_auf" && !b.dnFest && b.dnBerechnet) { const v = strangVerlauf(p, b.strang), u = v[v.findIndex((x) => x.id === b.id) - 1]; if (u && u.dnBerechnet > b.dnBerechnet) b = { ...b, dnBerechnet: u.dnBerechnet, berechnet: u.berechnet }; }
  const k = KATALOG[b.art] || {}, w = b.werte || {}, m = MEDIEN[b.medium] || {};
  let dn = b.dnFest ? b.dn : b.dnBerechnet || b.dn, absch = null;
  if (b.typ === "leitung") { const s = stationBei(b, e.ziel || e.p); dn = dnBei(b, s); absch = (b.abschnitte || []).find((x) => s >= x.von - 1e-6 && s <= x.bis + 1e-6); }
  const f = {
    dn, kurz: m.kurz, medium: m.name, gefaelle: b.gefaelle && b.medium !== "lu" ? zahlDe(b.gefaelle, 1).replace(/,0$/, "") + " %" : "", laenge: b.typ === "leitung" ? zahlDe(leitungLaenge(b)) : "",
    rechnung: (absch && absch.text) || (b.berechnet && b.berechnet.text) || "DN " + dn, strang: b.strang || m.kurz, pfeil: (PFEILE[b.pfeil] || {}).name,
    name: b.name || k.name || "", typ: b.typ === "gegenstand" ? masseText(b) : "", bauteil: b.typ === "gegenstand" ? bauteilText(b) : "", nr: b.nr, leistung: w.leistung ? Math.round(w.leistung) + " W" : "", du: w.du != null ? zahlDe(w.du, 1) : "",
    flaeche: b.umriss ? zahlDe(flaeche(b.umriss)) : "", temperatur: b.temperatur != null ? b.temperatur + " °C" : "", heizlast: b.heizlast ? Math.round(b.heizlast) + " W" : "", dicke: b.dicke ? zahlDe(b.dicke * 100, 1).replace(/,0$/, "") : "",
    ...(b.typ === "durchbruch" ? { masse: dbMasse(b), lage: dbLage(b), leitungen: b.leitungen || "" } : {}),
  };
  if (b.typ === "leitung" || b.typ === "strang") { f.material = b.material || rohrName(p, b); f.rohr = rohrMass(rohrartVon(p, b), dn, (absch && absch.rohr) || (!b.dnFest && b.berechnet && b.berechnet.rohr) || "").bez.replace("x", " × ") || "DN " + dn; }
  return e.vorlage.replace(/\{(\w+)\}/g, (_, x) => f[x] ?? "").split("\n").map((z) => z.trim()).filter(Boolean).join("\n");
}
// Station (Meter ab Anfang) des Punktes, der auf der Leitung am nächsten an q liegt
export function stationBei(e, q) {
  let s = 0, best = { d: Infinity, s: 0 };
  for (let i = 1; i < e.punkte.length; i++) {
    const a = e.punkte[i - 1], b = e.punkte[i], l = Math.hypot(abstand(a, b), punktZ(e, b) - punktZ(e, a)), r = lot(a, b, q);
    if (r.d < best.d) best = { d: r.d, s: s + r.t * l };
    s += l;
  }
  return best.s;
}

// --- Maßkette ------------------------------------------------------------------
export function massLage(e) {
  const w = (e.winkel || 0) * RAD, u = [Math.cos(w), Math.sin(w)], n = [-u[1], u[0]];
  const c = e.lage[0] * n[0] + e.lage[1] * n[1];
  const l = e.punkte.map((q) => ({ q, s: q[0] * u[0] + q[1] * u[1] })).sort((a, b) => a.s - b.s).filter((x, i, a) => !i || x.s - a[i - 1].s > 0.001);
  return { u, n, punkte: l.map((x) => ({ ...x, p: [u[0] * x.s + n[0] * c, u[1] * x.s + n[1] * c] })) };
}
// Lesbar von unten oder rechts
export const leseWinkel = (w) => { w = ((w % 360) + 360) % 360; return w > 90.5 && w <= 270.5 ? (w + 180) % 360 : w; };

const pfeilspitze = (p, r, l, b) => { const s = [-r[1], r[0]]; return [p, [p[0] - r[0] * l + s[0] * b, p[1] - r[1] * l + s[1] * b], [p[0] - r[0] * l - s[0] * b, p[1] - r[1] * l - s[1] * b]]; };

function teile(p, e, x) {
  const mm = p.massstab / 1000, st = x.stil, aus = [], T = (o) => aus.push({ e: e.id, l: e.layer, ...o, ...(o.maske ? { mb: breite(o.t, o.h / 0.72) } : {}) });
  if (e.typ === "bereich") {
    T({ p: e.umriss, zu: true, fuell: { trasse: "#f59e0b22", sperre: "#ef444426", schacht: "#6366f12b" }[e.art], farbe: e.art === "sperre" ? "#dc2626" : e.art === "schacht" ? "#4f46e5" : null });
  } else if (e.typ === "raum") {
    T({ p: e.umriss, zu: true, fuell: e.unsicher ? "#f59e0b18" : null, nurSchirm: x.waende.some((w) => w.geschoss === e.geschoss) });
    if (st.raum.an && !x.texteZu.has(e.id)) {
      const m = e.textLage || mitte(e.umriss), alle = { name: [e.nr, e.name].filter(Boolean).join(" "), flaeche: zahlDe(flaeche(e.umriss)) + " m²", werte: [e.temperatur != null ? e.temperatur + " °C" : "", e.heizlast ? Math.round(e.heizlast) + " W" : ""].filter(Boolean).join(" · ") };
      // In kleinen Räumen: Zeilen weglassen und bis 1,8 mm verkleinern, statt über die Wände zu schreiben
      const X = e.umriss.map((q) => q[0]), Y = e.umriss.map((q) => q[1]), bw = Math.max(...X) - Math.min(...X) - mm, bh = Math.max(...Y) - Math.min(...Y), hoch = st.raum.hoehe, klein = Math.min(hoch, Math.max(1.8, hoch - 0.5)), schritt = hoch * 1.36;
      const h = (t, i) => { const soll = i ? klein : hoch, br = breite(t, (soll * mm) / 0.72); return br > bw ? Math.min(soll, Math.max(1.8, (soll * bw) / br)) : soll; };
      const zeilen = st.raum.zeilen.map((z) => alle[z]).filter(Boolean).filter((t, i) => !i || ((i + 1) * schritt * mm <= bh && breite(t, (h(t, i) * mm) / 0.72) <= bw));
      zeilen.forEach((t, i) => T({ t, x: m[0], y: m[1] - (i - (zeilen.length - 1) / 2) * schritt * mm, h: h(t, i) * mm, w: 0, anker: "m", maske: st.freistellen }));
    }
  } else if (e.typ === "wand") {
    T({ p: wandUmriss(e, x.waende), zu: true, fuell: e.unsicher && !x.druck ? "#fcd9a5" : e.art === "innen" ? "#e5e7eb" : "#d1d5db", wand: true });
  } else if (e.typ === "oeffnung") {
    const w = x.nachId.get(e.wand); if (!w) return aus;
    const { auf, s0, s1, d, winkel } = oeffnungLage(e, w);
    T({ p: [auf(s0, d), auf(s1, d), auf(s1, -d), auf(s0, -d)], zu: true, fuell: "papier", ohneRand: true });
    T({ p: [auf(s0, d), auf(s0, -d)] }); T({ p: [auf(s1, d), auf(s1, -d)] });
    if (e.art === "tuer") {
      const li = e.anschlag !== "rechts", seite = e.seite === "unten" ? -1 : 1, m = auf(li ? s0 : s1, seite * d), ziel = auf(li ? s0 : s1, seite * (d + e.breite));
      T({ p: [m, ziel] });
      const a0 = winkel + (li ? 0 : 180), a1 = winkel + 90 * seite; let dw = ((a1 - a0 + 540) % 360) - 180;
      T({ p: bogen(m[0], m[1], e.breite, a0, a0 + dw), linie: "voll" });
    } else { T({ p: [auf(s0, d), auf(s1, d)] }); T({ p: [auf(s0, -d), auf(s1, -d)] }); T({ p: [auf(s0, 0), auf(s1, 0)] }); }
  } else if (e.typ === "durchbruch") {
    const w = (e.winkel || 0) * RAD, c = Math.cos(w), s = Math.sin(w), B = e.breite / 2, H = (inWand(e) ? e.tiefe : e.hoehe) / 2, q = ([x, y]) => [e.p[0] + x * c - y * s, e.p[1] + x * s + y * c], farbe = e.entfallen || e.status === "abgelehnt" ? "#9ca3af" : null;
    const eckig = inWand(e) || e.form !== "rund", rand = eckig ? [[-B, -H], [B, -H], [B, H], [-B, H]].map(q) : bogen(e.p[0], e.p[1], B, 0, 360).slice(0, -1), d = eckig ? 1 : Math.SQRT1_2;
    T({ p: rand, zu: true, fuell: istSchlitz(e) ? (farbe ? "#e5e7eb" : "#fed7aa") : "papier", farbe }); if (!istSchlitz(e)) T({ p: [q([-B * d, -H * d]), q([B * d, H * d])], farbe, staerke: 0.18 });
    if (!inWand(e)) T({ p: [q([-B * d, H * d]), q([B * d, -H * d])], farbe, staerke: 0.18 }); // Decke: Kreuz
  } else if (e.typ === "schnitt") {
    const l = abstand(e.a, e.b) || 1, u = [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l], v = e.seite < 0 ? -1 : 1, n = [-u[1] * v, u[0] * v], k = Math.min(10 * mm, l / 3);
    T({ p: [e.a, e.b], staerke: 0.25 });
    for (const [q, r] of [[e.a, 1], [e.b, -1]]) {
      T({ p: [q, [q[0] + u[0] * k * r, q[1] + u[1] * k * r]], staerke: 0.7, linie: "voll" });
      const sp = [q[0] + n[0] * 8 * mm, q[1] + n[1] * 8 * mm]; T({ p: [q, sp], staerke: 0.35, linie: "voll" }); T({ p: pfeilspitze(sp, n, 4 * mm, 1.4 * mm), zu: true, fuell: "layer", linie: "voll" });
      T({ t: e.name || "A", x: q[0] - u[0] * r * 4 * mm + n[0] * 3 * mm, y: q[1] - u[1] * r * 4 * mm + n[1] * 3 * mm, h: 5 * mm, w: 0, anker: "m" });
    }
  } else if (e.typ === "linie") T({ p: e.punkte, zu: e.geschlossen, linie: e.linie, farbe: e.farbe });
  else if (e.typ === "gegenstand") {
    const k = eintrag(e), f = k.papier ? mm : 1, fx = masstabX(e, k), welt = (s) => s.p.map((q) => insWelt(e, [(s.m ? q[0] + s.m[0] * (fx - 1) : q[0] * fx) * f, q[1] * f]));
    if (e.vorwand) { const b = (k.breite * fx) / 2; T({ l: "wand", p: [[-b, -e.vorwand], [b, -e.vorwand], [b, 0], [-b, 0]].map((q) => insWelt(e, q)), zu: true, fuell: "#f1f5f9", linie: "voll", vorwand: vorwandHoehe(e) }); }
    // liegt der Gegenstand vor Leitungen, verdeckt er sie
    if (x.deckend && x.deckend(e)) for (const s of gegenstandFormen(e)) if (s.zu) T({ p: welt(s), zu: true, fuell: "papier", ohneRand: true });
    for (const s of gegenstandFormen(e)) {
      if (s.t) { const q = insWelt(e, [s.x * f * fx, s.y * f]); T({ t: s.t, x: q[0], y: q[1], h: s.h * f, w: leseWinkel(e.drehung || 0), anker: "m" }); }
      else T({ p: welt(s), zu: s.zu, fuell: s.voll ? "layer" : (k.papier || k.inLeitung) && s.zu ? "papier" : null });
    }
    if (mitMischer(e)) { const b = ((e.breite || k.breite) - k.breite) / 2; for (const s of zeichenFormen(MISCHER)) T({ p: s.p.map((q) => insWelt(e, [q[0] - b, q[1]])), zu: s.zu, fuell: "papier" }); }
    const an = anschluesse(e, p.massstab), punkt = Math.min(0.7 * mm, ...an.flatMap((a, i) => an.slice(i + 1).map((b) => Math.max(0.012, abstand(a.p, b.p) * 0.35)))); // Punkte berühren sich nie
    // Anschluss mit Abstand zum Gerät: kurzes Stück und runder Anschluss gehören zum Zeichen und werden mitgedruckt
    for (const a of an) if (a.stutzen) {
      const c = x.farbe[a.medium] || "#888";
      T({ p: [...a.stutzen, [a.p[0], a.p[1]]], linie: "voll", farbe: c, anschluss: true, m: a.medium });
      T({ p: bogen(a.p[0], a.p[1], Math.min(punkt, 0.028), 0, 360).slice(0, -1), zu: true, linie: "voll", farbe: c, fuell: c, anschluss: true, m: a.medium });
    } else if (a.scheibe) { // Wandscheibe: Platte hinter dem Rohr (im Schlitz oder in der Vorwand), das Gewinde endet an der Wandfläche. Auf dem Plan mindestens 1,6 mm breit, nie breiter als der Platz bis zum Nachbarn
      const c = x.farbe[a.medium] || "#888", b = Math.min(Math.max(0.05, 1.6 * mm), ...an.filter((y) => y !== a && y.scheibe).map((y) => abstand(y.p, a.p) * 0.75), ...an.filter((y) => !y.scheibe && y.inWand).map((y) => 2 * abstand(y.p, a.p) - y.dn / 1000 - 0.02)) / 2, w = (e.drehung || 0) * RAD, q = ([u, v]) => [a.p[0] + u * b * Math.cos(w) - v * Math.sin(w), a.p[1] + u * b * Math.sin(w) + v * Math.cos(w)];
      const [ab, bis] = a.inWand ? [-0.02, 0.04] : e.einbau ? [-0.03, 0.02] : [0, 1.3 * b], dick = ab + Math.min(0.45 * b, (bis - ab) * 0.4);
      T({ p: [[-1, ab], [1, ab], [1, dick], [0.42, dick], [0.42, bis], [-0.42, bis], [-0.42, dick], [-1, dick]].map(q), zu: true, linie: "voll", farbe: c, fuell: c, staerke: 0.13, anschluss: true, m: a.medium, scheibe: { p: a.p, ab, bis: e.einbau ? bis : 0.034 } });
    } else T({ p: bogen(a.p[0], a.p[1], punkt, 0, 360).slice(0, -1), zu: true, fuell: (x.farbe[a.medium] || "#888") , ohneRand: true, nurSchirm: true, anschluss: true, m: a.medium });
  } else if (e.typ === "heizkreis") {
    const h = schlangenHaelften(e); for (const [q, m] of h) T({ p: q, farbe: x.farbe[m] || null });
    // Nummer und Länge in der Mitte der Schnecke, unter der Beschriftung des Raums, falls die dort steht
    const r = x.nachId.get(e.raum), c = h[1][0][0], m = r && (r.textLage || mitte(r.umriss)), hoch = 1.8 * mm, nah = m && !x.texteZu.has(e.raum) && st.raum.an && Math.abs(m[0] - c[0]) < 14 * mm && Math.abs(m[1] - c[1]) < 9 * mm;
    T({ t: `HK ${e.nr}  ${Math.round(leitungLaenge(e))} m`, x: nah ? m[0] : c[0], y: nah ? m[1] - 9 * mm : c[1], h: hoch, w: 0, anker: "m", maske: st.freistellen });
  } else if (e.typ === "leitung") rohrTeile(p, e, x, T);
  else if (e.typ === "strang") {
    const mm = (p.massstab / 1000) * st.symbol, [cx, cy] = e.p, r = 1.6 * mm, P = PFEILE[e.pfeil], q = Math.SQRT1_2, auf = (d) => [cx + q * d * mm, cy + q * d * mm];
    const zweig = (vz, art, weg) => { // vz: 1 = nach oben (rechts oben), -1 = nach unten (links unten); weg: Pfeil zeigt vom Kreis weg
      const lage = art === "lueftung" ? "lu" : e.layer, A = auf(vz * 1.6), B = auf(vz * 7.5);
      T({ p: [A, B], l: lage, linie: art === "lueftung" ? "strich" : "voll" });
      const sp = weg ? B : auf(vz * 1.6 + vz * 0.4), ri = weg ? vz : -vz;
      T({ p: pfeilspitze(sp, [q * ri, q * ri], 2.6 * mm, 0.85 * mm), zu: true, fuell: "layer", l: lage, linie: "voll" });
    };
    if (P.oben) zweig(1, P.oben, P.oben === "lueftung" || P.fluss === "auf");
    if (P.unten) zweig(-1, P.unten, P.fluss === "ab");
    T({ p: bogen(cx, cy, r, 0, 360).slice(0, -1), zu: true, fuell: "papier", linie: "voll" });
    if (!(P.oben && P.unten) || P.oben === "lueftung") T({ p: bogen(cx, cy, r * 0.42, 0, 360).slice(0, -1), zu: true, fuell: "layer", linie: "voll" });
  } else if (e.typ === "mass") {
    const m = massLage(e), h = e.hoehe * mm, w = leseWinkel(e.winkel || 0), dreh = [Math.cos((w + 90) * RAD), Math.sin((w + 90) * RAD)];
    if (m.punkte.length < 2) return aus;
    const A = m.punkte[0].p, B = m.punkte[m.punkte.length - 1].p, u = m.u;
    T({ p: [[A[0] - u[0] * 1.5 * mm, A[1] - u[1] * 1.5 * mm], [B[0] + u[0] * 1.5 * mm, B[1] + u[1] * 1.5 * mm]] });
    // Maßzahlen: breite Felder zuerst über die Linie, enge weichen darunter oder in eine zweite Reihe aus
    const felder = m.punkte.slice(1).map((k, i) => { const v = m.punkte[i], t = massText(k.s - v.s, st.mass.einheit), br = breite(t, h / 0.72); return { t, c: (k.s + v.s) / 2, br, eng: k.s - v.s < br + 0.4 * h }; }), n = felder.length, reihen = [[], [], [], []];
    // am Ende der Kette ist außen Platz: enge Randmaße stehen neben der letzten Maßhilfslinie
    if (n > 1) for (const [f, vz, s] of [[felder[0], -1, m.punkte[0].s], [felder[n - 1], 1, m.punkte[n].s]]) if (f.eng) { f.c = s + vz * (f.br / 2 + 0.75 * h); f.eng = false; f.aussen = true; }
    for (const f of [...felder].sort((a, b) => a.eng - b.eng || a.c - b.c)) {
      const frei = (r) => reihen[r].every((g) => Math.abs(g.c - f.c) >= (g.br + f.br) / 2 + 0.25 * h); // reihen: über, unter, weit über, weit unter der Linie
      f.r = (f.eng ? [1, 0, 3, 2] : [0, 1, 2, 3]).find(frei) ?? (f.eng ? 3 : 0); reihen[f.r].push(f);
    }
    m.punkte.forEach((k, i) => {
      const d = (k.p[0] - k.q[0]) * m.n[0] + (k.p[1] - k.q[1]) * m.n[1], vz = Math.sign(d) || 1;
      if (Math.abs(d) > 2 * mm) T({ p: [[k.q[0] + m.n[0] * vz * mm, k.q[1] + m.n[1] * vz * mm], [k.p[0] + m.n[0] * vz * 1.5 * mm, k.p[1] + m.n[1] * vz * 1.5 * mm]] });
      const s = [(u[0] + m.n[0]) * 1.1 * mm, (u[1] + m.n[1]) * 1.1 * mm];
      T({ p: [[k.p[0] - s[0], k.p[1] - s[1]], [k.p[0] + s[0], k.p[1] + s[1]]], staerke: 0.35 });
      if (!i) return;
      const v = m.punkte[i - 1], ds = felder[i - 1].c - k.s, mi = [k.p[0] + u[0] * ds, k.p[1] + u[1] * ds], hoch = [0.85, -0.85, 2.15, -2.15][felder[i - 1].r] * h;
      T({ t: felder[i - 1].t, x: mi[0] + dreh[0] * hoch, y: mi[1] + dreh[1] * hoch, h, w, anker: "m" });
    });
  } else if (e.typ === "text") {
    const h = e.hoehe * mm, zeilen = textInhalt(p, e, x.nachId).split("\n"), w = e.drehung || 0, o = [-Math.sin(w * RAD), Math.cos(w * RAD)], b = x.nachId.get(e.bezug);
    const farbe = e.farbe || (st.farbe === "layer" && b && (b.typ === "leitung" || b.typ === "strang") ? x.farbe[b.layer] : null);
    if (e.ziel) { // Hinweislinie bis an den Rand des Textes
      const br = Math.max(...zeilen.map((t) => breite(t, h / 0.72))) / 2 + h * 0.2, ho = zeilen.length * h * 0.72, c = Math.cos(w * RAD), s = Math.sin(w * RAD), d = [e.ziel[0] - e.p[0], e.ziel[1] - e.p[1]], u = d[0] * c + d[1] * s, v = d[1] * c - d[0] * s, f = Math.min(1, br / (Math.abs(u) || 1e-9), ho / (Math.abs(v) || 1e-9)),
        rand = Math.abs(u) > br ? [e.p[0] + Math.sign(u) * br * c, e.p[1] + Math.sign(u) * br * s] : [e.p[0] + d[0] * f, e.p[1] + d[1] * f]; // von der Seite kommend in die Mitte der Schmalseite, so bleiben Texte darüber und darunter frei
      T({ p: [e.ziel, rand], farbe }); T({ p: bogen(e.ziel[0], e.ziel[1], 0.5 * mm, 0, 360).slice(0, -1), zu: true, fuell: farbe || "layer", farbe }); }
    zeilen.forEach((t, i) => { const v = ((zeilen.length - 1) / 2 - i) * h * 1.45; T({ t, x: e.p[0] + o[0] * v, y: e.p[1] + o[1] * v, h, w, anker: "m", farbe, maske: st.freistellen }); });
    if (e.rahmen) { const br = Math.max(...zeilen.map((t) => t.length)) * h * 0.31 + h * 0.6, ho = (zeilen.length * 1.45 * h) / 2 + h * 0.25, c = Math.cos(w * RAD), s = Math.sin(w * RAD); T({ p: [[-br, -ho], [br, -ho], [br, ho], [-br, ho]].map(([a, d]) => [e.p[0] + a * c - d * s, e.p[1] + a * s + d * c]), zu: true, farbe }); }
  }
  return aus;
}

// Alle Teile eines Geschosses in Zeichenreihenfolge. opt.alleLayer: auch ausgeblendete; opt.druck: nur Druckbares
export function szene(p, gid, opt = {}) {
  const x = { druck: !!opt.druck, stil: stilVon(p), waende: p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid), nachId: new Map(p.elemente.map((e) => [e.id, e])),
    texteZu: new Set(p.elemente.filter((e) => e.typ === "text" && e.bezug).map((e) => e.bezug)), farbe: Object.fromEntries(p.layer.map((l) => [l.id, l.farbe])) };
  // Rohre mit Breite verdecken sich: höhere liegen oben, Abzweige unter ihrer Hauptleitung
  x.zweig = abzweige(p, gid); const reihe = rohrReihe(p, gid, x.zweig), stelle = (e, i) => (e.typ === "leitung" ? reihe.get(e.id) : i);
  const an = new Set(p.layer.filter((l) => opt.alleLayer || (l.sichtbar && (!opt.druck || l.drucken))).map((l) => l.id));
  const zu = (e) => e.typ === "text" && e.bezug && ["leitung", "strang", "gegenstand", "heizkreis"].includes((x.nachId.get(e.bezug) || {}).typ) && !an.has(x.nachId.get(e.bezug).layer); // Beschriftung verschwindet mit ihrem Teil
  const stufe = stufenVon(p), hier = p.elemente.filter((e) => e.geschoss === gid && an.has(e.layer) && !zu(e)), hinten = Math.min(...hier.map((e) => (e.typ === "leitung" ? stufe(e) : Infinity)));
  x.deckend = (e) => stufe.fest.size > 0 && stufe(e) > hinten && rangVon(e) === REIHE.gegenstand;
  const folge = hier.map((e, i) => [stufe(e), rangVon(e), stelle(e, i), e]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const lage = stufe.fest.size ? lagen(folge, stufe.fest) : null;
  const alle = folge.flatMap(([, , i, e]) => { const t = teile(p, e, x); if (e.typ === "leitung") for (const y of t) y.o = i; if (lage && lage.has(e.id)) for (const y of t) Object.assign(y, lage.get(e.id)); return t; }).filter((t) => an.has(t.l) && (!t.m || an.has(t.m)) && !(opt.druck && t.nurSchirm));
  // Wandscheiben und runde Anschlüsse liegen auf den Leitungen, sonst verdeckt sie das Rohr, das dort endet
  const obenauf = (t) => t.anschluss && !t.nurSchirm && !stufe.fest.has(t.l); if (!alle.some(obenauf)) return alle;
  const i = alle.findIndex((t) => { const e = x.nachId.get(t.e); return e && stufe(e) >= REIHE.strang; }), rest = (l) => l.filter((t) => !obenauf(t)), cut = i < 0 ? alle.length : i;
  return [...rest(alle.slice(0, cut)), ...alle.filter(obenauf), ...rest(alle.slice(cut))];
}
// Höhe je Element für Layer mit eigener Reihenfolge: gleichmäßig verteilt bis zur nächsten benutzten Lage
function lagen(folge, fest) {
  const aus = new Map(), stufen = [...new Set(folge.map((f) => f[0]))];
  stufen.forEach((s, n) => {
    const l = folge.filter((f) => f[0] === s && fest.has(f[3].layer)); if (!l.length) return;
    const h = hoehe(s), platz = Math.min(15, (n + 1 < stufen.length ? hoehe(stufen[n + 1]) - h : 99) * 0.8) / l.length;
    l.forEach((f, i) => aus.set(f[3].id, { v: Math.round((h + i * platz) * 1000) / 1000, vs: Math.round(platz * 900) / 1000 }));
  });
  return aus;
}
export const einzelTeile = (p, e) => { const q = { ...p, elemente: p.elemente.some((y) => y.id === e.id) ? p.elemente : [...p.elemente, e] };
  return teile(q, e, { stil: stilVon(p), waende: q.elemente.filter((w) => w.typ === "wand"), nachId: new Map(q.elemente.map((y) => [y.id, y])), texteZu: new Set(), farbe: Object.fromEntries(p.layer.map((l) => [l.id, l.farbe])) }); };
// Umgrenzung [x0, y0, x1, y1] oder null
export function grenzen(teileListe, hinter = []) {
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  const rein = ([x, y]) => { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; };
  for (const t of teileListe) if (t.p) t.p.forEach(rein); else { const h = t.t.length * t.h * 0.35, c = Math.abs(Math.cos((t.w || 0) * RAD)), s = Math.abs(Math.sin((t.w || 0) * RAD)); const a = t.anker === "l" ? h : t.anker === "r" ? -h : 0, W = (t.w || 0) * RAD, x = t.x + a * Math.cos(W), y = t.y + a * Math.sin(W); rein([x - h * c - t.h * s, y - h * s - t.h * c]); rein([x + h * c + t.h * s, y + h * s + t.h * c]); }
  for (const h of hinter) for (const q of hintergrundEcken(h)) rein(q);
  return Number.isFinite(b[0]) ? b : null;
}
export function hintergrundEcken(h) {
  const w = (h.drehung || 0) * RAD, c = Math.cos(w), s = Math.sin(w);
  return [[0, 0], [h.breite || 0, 0], [h.breite || 0, h.hoehe || 0], [0, h.hoehe || 0]].map(([x, y]) => [h.p[0] + x * c - y * s, h.p[1] + x * s + y * c]);
}
export const geschossName = (p, id) => (geschoss(p, id) || {}).name || "";
