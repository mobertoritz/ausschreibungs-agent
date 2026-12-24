// =====================================================================
//  TGA-CAD – Layouts: fertige Pläne mit Blatt, Maßstab und Beschriftungsstil
//  projekt.layouts = [{ id, name, geschoss, massstab, stil (Id oder "" = nach Maßstab), format, ausrichtung, gewerke (null = alle),
//    ausschnitt (null oder [x0, y0, x1, y1] in m), plan: "ohne_masse" | "ganz" | "aus", masse: Seiten der Maßketten, ergaenzen, inhalt, nummer }]
//  Ein Layout ändert die Zeichnung nie: Beschriftung und Maßketten entstehen für seinen Maßstab auf einer Kopie.
// =====================================================================
import { FORMATE, blattFlaechen, blattFuer, blattInhalt, dxfProjekt, nurGewerke, pdfDatei, planSeite } from "./ausgabe.js";
import { autoMasse } from "./bearbeiten.js";
import { durchbruchTexte, istPlan } from "./durchbruchsplan.js";
import { massstabWechseln } from "./massstab.js";
import { geschoss, geschosseSortiert, neueId } from "./modell.js";
import { rohrLinien } from "./rohre.js";
import { MASSSTAEBE, stilFuer, stile } from "./stile.js";
import { breite } from "./schrift.js";

const klon = (x) => JSON.parse(JSON.stringify(x));
export const SEITEN = { unten: "unten", links: "links", oben: "oben", rechts: "rechts" };
export const PLANARTEN = { ohne_masse: "ohne Maße, Texte", ganz: "vollständig", aus: "nicht zeigen" };

export function neuesLayout(p, felder = {}) {
  const gid = felder.geschoss || p.geschosse[0].id, g = geschoss(p, gid), M = felder.massstab || p.massstab;
  const l = { id: neueId("l"), geschoss: gid, massstab: M, stil: "", format: "auto", ausrichtung: "", gewerke: null, ausschnitt: null, plan: p.elemente.some((e) => e.typ === "wand" && e.geschoss === gid) ? "ohne_masse" : "ganz", masse: ["unten", "links"], ergaenzen: true, inhalt: "", nummer: "", ...felder };
  if (!l.name) l.name = freierName(p, `${g.name} 1:${M}`);
  return l;
}
export function freierName(p, name, ausser) { const da = new Set((p.layouts || []).filter((l) => l.id !== ausser).map((l) => l.name)); let n = name; for (let i = 2; da.has(n); i++) n = `${name} (${i})`; return n; }
export const stilZu = (p, l) => { const s = l.stil && stile(p).find((x) => x.id === l.stil); return s ? { stil: s, passend: s.massstaebe.includes(l.massstab), fest: true } : stilFuer(p, l.massstab); };

// Kopie des Projekts, so beschriftet und bemaßt, wie es das Layout braucht
export function fuerLayout(p, l) {
  const q = klon(l.gewerke ? nurGewerke(p, l.gewerke) : p), hier = (e) => e.typ === "mass" && e.geschoss === l.geschoss && e.auto, soll = l.masse || [];
  q.elemente = q.elemente.filter((e) => !hier(e) || soll.includes(e.auto));
  const { stil } = stilZu(p, l);
  massstabWechseln(q, l.massstab, { stil: stil.id, geschosse: [l.geschoss], ergaenzen: l.ergaenzen !== false && !istPlan(l.gewerke), raumtexte: true });
  const fehlt = soll.filter((s) => !q.elemente.some((e) => hier(e) && e.auto === s)); if (fehlt.length) autoMasse(q, l.geschoss, fehlt);
  if (istPlan(l.gewerke)) durchbruchTexte(q, l.geschoss);
  if (stil.linien !== 1) { const dick = (x) => Math.max(0.13, Math.round(x * stil.linien * 100) / 100); q.layer = q.layer.map((x) => ({ ...x, staerke: dick(x.staerke) })); rohrLinien(q, dick); }
  return q;
}
// Plannummer: eigene des Plans, sonst die aus dem Plankopf mit Gewerk und Geschoss dahinter (wie bei pdfProjekt)
export function planNummer(p, l) {
  const nr = (p.plankopf || {}).nummer; if (l.nummer || !nr) return l.nummer || "";
  const kurz = { abwasser: "E", trinkwasser: "T", heizung: "H", "abwasser,trinkwasser": "S", durchbruch: "D" }[(l.gewerke || []).join()];
  return [nr, kurz, (p.layouts || []).length > 1 ? String(geschoss(p, l.geschoss).kurz || "").replace(/\W/g, "") : ""].filter(Boolean).join("-");
}
/** Je Geschoss mit Durchbrüchen einen Durchbruchsplan anlegen, vorhandene bleiben. → Ids aller Durchbruchspläne */
export function durchbruchLayouts(p, felder = {}) {
  p.layouts = p.layouts || [];
  for (const g of geschosseSortiert(p)) if (p.elemente.some((e) => e.typ === "durchbruch" && e.geschoss === g.id && !e.entfallen) && !p.layouts.some((l) => l.geschoss === g.id && istPlan(l.gewerke)))
    p.layouts.push(neuesLayout(p, { geschoss: g.id, gewerke: ["durchbruch"], name: freierName(p, "Durchbruchsplan " + g.name), inhalt: "Durchbruchsplan", ...felder }));
  return p.layouts.filter((l) => istPlan(l.gewerke)).map((l) => l.id);
}
// Seite für pdfDatei() und seiteSvg(). opt: { plaene, bilder, trotzdem }
export function layoutSeite(p, l, opt = {}) {
  const g = geschoss(p, l.geschoss); if (!g) throw new Error("Das Geschoss dieses Plans gibt es nicht mehr.");
  const q = fuerLayout(p, l), k = p.plankopf || {};
  try {
    return planSeite({ layer: q.layer, massstab: l.massstab, format: l.format, ausrichtung: l.ausrichtung, ausschnitt: l.ausschnitt, trotzdem: !!opt.trotzdem, ...blattInhalt(q, l.geschoss, { plaene: opt.plaene, bilder: opt.bilder, plan: l.plan }),
      plankopf: { ...k, bauvorhaben: k.bauvorhaben || p.name, plan: l.inhalt || k.plan, nummer: planNummer(p, l), geschoss: g.name } });
  } catch (e) { throw new Error(`${l.name}: ${e.message}`); }
}
export const layoutsPdf = (p, layouts, opt = {}) => pdfDatei({ titel: layouts.length === 1 ? `${p.name} – ${layouts[0].name}` : p.name, autor: (p.plankopf || {}).firma || "", seiten: layouts.map((l) => layoutSeite(p, l, opt)) });
export const layoutDxf = (p, l, opt = {}) => dxfProjekt({ ...fuerLayout(p, l), hintergrund: l.plan === "aus" ? [] : p.hintergrund.map((h) => (l.plan === "ohne_masse" ? { ...h, ohneMasse: true } : h)) }, { geschosse: [l.geschoss], plaene: opt.plaene });

// Was hilft, wenn der Plan nicht aufs Blatt passt? → { format, massstab, teile } (je null, wenn es nicht geht)
export function auswege(seite, l) {
  const [w, h] = seite.groesse, f = blattFuer(w, h, { ausrichtung: l.ausrichtung }) || blattFuer(w, h);
  const massstab = MASSSTAEBE.find((m) => m > l.massstab && blattFuer((w * l.massstab) / m, (h * l.massstab) / m, l)) || null;
  return { format: f && f.blatt[0] !== l.format ? f.blatt[0] : null, massstab, teile: aufteilen(seite, l).length };
}
// Teilt die Zeichnung auf so wenige Blätter wie nötig auf: Liste von Ausschnitten, 1 cm (auf dem Papier) Überlappung
export function aufteilen(seite, l) {
  const [x0, y0, x1, y1] = seite.grenzen, mm = l.massstab / 1000, format = l.format === "auto" ? "A0" : l.format, rand = 10;
  const raster = (l.ausrichtung ? [l.ausrichtung] : ["quer", "hoch"]).flatMap((a) => Object.values(blattFlaechen([format, a]))).filter(([b, h]) => b > 60 && h > 60)
    .map(([b, h]) => { const n = (laenge, blatt) => (laenge <= blatt ? 1 : Math.ceil((laenge - rand) / (blatt - rand))); return { b, h, nx: n((x1 - x0) / mm, b), ny: n((y1 - y0) / mm, h) }; }).sort((a, b) => a.nx * a.ny - b.nx * b.ny)[0];
  if (!raster) return [];
  const spanne = (a, b, n, i) => { const s = (b - a + (n - 1) * rand * mm) / n, u = a + i * (s - rand * mm); return [u, u + s]; }, aus = [];
  for (let j = raster.ny - 1; j >= 0; j--) for (let i = 0; i < raster.nx; i++) { const [a, c] = spanne(x0, x1, raster.nx, i), [b, d] = spanne(y0, y1, raster.ny, j); aus.push([a, b, c, d].map((v) => Math.round(v * 1000) / 1000)); }
  return aus;
}

// Vorschau einer Seite als SVG in mm. Zeigt dasselbe wie das PDF.
export function seiteSvg(s) {
  const mm = 1000 / s.massstab, H = s.hoehe, L = new Map(s.layer.map((l) => [l.id, l])), n = (x) => Math.round(x * 100) / 100, X = (x) => n((x - s.x0) * mm), Y = (y) => n(H - (y - s.y0) * mm);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), farbe = (f) => (f && f.length > 7 ? `${f.slice(0, 7)}" fill-opacity="${n(parseInt(f.slice(7, 9), 16) / 255)}` : f);
  const MUSTER = { strich: "4 2", strichpunkt: "8 1.5 .8 1.5", punkt: ".6 1.4" }, anker = { m: "middle", r: "end" };
  const pfad = (p, zu, x, y) => p.map((q, i) => (i ? "L" : "M") + x(q[0]) + " " + y(q[1])).join("") + (zu ? "Z" : "");
  const text = (t, x, y, h, w, a, f, fett) => { const v = a === "m" ? h / 2 : 0, c = (w * Math.PI) / 180; return `<text x="${n(x + Math.sin(c) * v)}" y="${n(y + Math.cos(c) * v)}" font-size="${n(h / 0.72)}"${w ? ` transform="rotate(${n(-w)} ${n(x + Math.sin(c) * v)} ${n(y + Math.cos(c) * v)})"` : ""}${anker[a] ? ` text-anchor="${anker[a]}"` : ""}${fett ? ' font-weight="700"' : ""} fill="${f}">${esc(t)}</text>`; };
  const teil = (t, art) => {
    const l = L.get(t.l) || s.layer[0], f = t.farbe || l.farbe;
    if (t.t != null) {
      if (!t.t) return ""; const h = t.h * mm, b = breite(t.t, h / 0.72) / 2 + h * 0.15, x = X(t.x), y = Y(t.y);
      return (t.maske ? `<rect x="${n(x - b)}" y="${n(y - h * 0.62)}" width="${n(2 * b)}" height="${n(h * 1.24)}" fill="#fff"${t.w ? ` transform="rotate(${n(-t.w)} ${x} ${y})"` : ""}/>` : "") + text(t.t, x, y, h, t.w || 0, t.anker, f, t.fett);
    }
    const fuell = t.fuell && art !== "rand" ? (t.fuell === "layer" ? f : t.fuell === "papier" ? "#fff" : t.fuell) : "none", rand = !t.ohneRand && art !== "fuell", m = MUSTER[t.linie || l.linie];
    return `<path d="${pfad(t.p, t.zu, X, Y)}" fill="${farbe(fuell)}"${rand ? ` stroke="${f}" stroke-width="${n((t.staerke || l.staerke) * (art === "rand" ? 2 : 1))}"${m ? ` stroke-dasharray="${m}"` : ""}` : ""}/>`;
  };
  const waende = s.teile.filter((t) => t.wand), erste = s.teile.findIndex((t) => t.wand), [a, b, c, d] = s.rahmen;
  const bilder = (s.bilder || []).map(({ url, h }) => (url ? `<image href="${url}" width="${n(h.breite * mm)}" height="${n(h.hoehe * mm)}" preserveAspectRatio="none" transform="translate(${X(h.p[0])} ${Y(h.p[1])}) rotate(${-(h.drehung || 0)}) translate(0 ${n(-h.hoehe * mm)})"/>` : "")).join("");
  const inhalt = s.teile.map((t, i) => (i === erste ? waende.map((w) => teil(w, "rand")).join("") + waende.map((w) => teil(w, "fuell")).join("") : t.wand ? "" : teil(t))).join("");
  const papier = s.papier.map((t) => (t.t != null ? text(t.t, t.x, H - t.y, t.h, 0, t.anker === "m" ? "" : t.anker, t.farbe || "#111827", t.fett) : `<path d="${pfad(t.p, t.zu, n, (y) => n(H - y))}" fill="${t.fuell || "none"}" stroke="${t.ohneRand ? "none" : t.farbe || "#111827"}" stroke-width="${t.staerke || 0.25}"${MUSTER[t.linie] ? ` stroke-dasharray="${MUSTER[t.linie]}"` : ""}/>`)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.breite} ${H}" font-family="Helvetica, Arial, sans-serif" style="white-space:pre" stroke-linecap="round" stroke-linejoin="round"><rect width="${s.breite}" height="${H}" fill="#fff"/><clipPath id="blattrahmen"><rect x="${n(a)}" y="${n(H - b - d)}" width="${n(c)}" height="${n(d)}"/></clipPath><g clip-path="url(#blattrahmen)">${bilder}${inhalt}</g>${papier}</svg>`;
}
export { FORMATE };
