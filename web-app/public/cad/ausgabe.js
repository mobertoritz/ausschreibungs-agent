// =====================================================================
//  TGA-CAD – Ausgabe als DXF und PDF. Beides nimmt „Teile“ aus szene.js, also auch
//  eigene Zeichnungen (z. B. Strangschema):
//    dxfText({ layer, teile, massstab, einheit:"m"|"cm"|"mm", bloecke? })            → Text (AutoCAD 2000, mit Linienstärken)
//    pdfDatei({ titel, seiten:[{ layer, teile, massstab, breite, hoehe, x0, y0, papier?, bilder? }] })  → Uint8Array
//    planSeite({ layer, teile, massstab, format:"auto"|"A4"…, plankopf:{…}, legende:[…], bilder })      → Seite mit Rahmen und Plankopf
//  Teil: { l: Layer-Id, p: [[x,y]…], zu, fuell, ohneRand, linie, farbe, staerke, z } | { l, t, x, y, h, w, anker, farbe } | { l, block, x, y, sx, sy, w, z }
//  Maße der Teile in Metern (Natur). Für ein Schema ohne Maßstab: massstab 1000 setzen und mm als Meter eintragen (1 mm Papier = 1 m).
// =====================================================================
import { KATALOG } from "./katalog.js";
import { eintrag, masseText } from "./bauteile.js";
import { MEDIEN, geschoss, geschosseSortiert, insWelt } from "./modell.js";
import { ROHRARTEN, darstellung, rohrProbe, rohrartVon, stilVon } from "./rohre.js";
import { gegenstandFormen, grenzen, hintergrundEcken, szene } from "./szene.js";
import { massstabWechseln } from "./massstab.js";
import { durchbruchLegende, durchbruchTexte, istPlan, nurDurchbrueche } from "./durchbruchsplan.js";
import { breite as textBreite, codes } from "./schrift.js";

export const LINIEN = { voll: [], strich: [4, 2], strichpunkt: [8, 1.5, 0.8, 1.5], punkt: [0.6, 1.4] }; // mm auf dem Papier
const LW = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
const lw = (mm) => LW.reduce((a, b) => (Math.abs(b - mm * 100) < Math.abs(a - mm * 100) ? b : a));
const name = (t) => String(t).normalize("NFC").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss").replace(/[^\w$ -]/g, "_").slice(0, 200) || "0";
const uni = (t) => [...String(t)].map((c) => { const u = c.codePointAt(0); return u < 32 ? " " : u < 127 ? c : u < 65536 ? "\\U+" + u.toString(16).toUpperCase().padStart(4, "0") : "?"; }).join("");

// Nächste AutoCAD-Farbnummer zu einer Farbe (10 bis 249: 24 Farbtöne in 5 Helligkeiten, kräftig und blass; 250 bis 255: Grau)
const ACI = [];
for (let i = 10; i < 250; i++) {
  const h = ((Math.floor(i / 10) - 1) * 15) / 60, v = [255, 165, 127, 76, 38][Math.floor((i % 10) / 2)], s = i % 2 ? 0.5 : 1, c = v * s, x = c * (1 - Math.abs((h % 2) - 1)), m = v - c;
  ACI.push([i, ...[[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6].map((y) => y + m)]);
}
[51, 91, 132, 173, 214, 255].forEach((g, i) => ACI.push([250 + i, g, g, g]));
export function aciNah(hex) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16)); return ACI.reduce((a, x) => { const d = (x[1] - r) ** 2 + (x[2] - g) ** 2 + (x[3] - b) ** 2; return d < a[1] ? [x[0], d] : a; }, [7, Infinity])[0]; }

// --- DXF -------------------------------------------------------------------------
export function dxfText({ layer, teile, massstab = 50, einheit = "m", bloecke = {} }) {
  const f = { m: 1, cm: 100, mm: 1000 }[einheit] || 1, mm = (massstab / 1000) * f, z = [], g = (...x) => { for (let i = 0; i < x.length; i += 2) z.push(String(x[i]), String(x[i + 1])); };
  let hNr = 0x100; const H = () => (hNr++).toString(16).toUpperCase(), n = (x) => { const r = Math.round(x * f * 1e5) / 1e5; return Object.is(r, -0) ? 0 : r; };
  const L = new Map(layer.map((l) => [l.id, l])), lname = (id) => name((L.get(id) || { name: id || "0" }).name);
  const aci = (farbe, l) => { if (!farbe) return null; const t = layer.find((x) => x.farbe === farbe); return t && t.id !== l ? t.aci : null; };
  const handles = { bt: "1", lay: "2", lt: "5", st: "3", vp: "8", vw: "6", ucs: "7", app: "9", dim: "A", root: "C", grp: "D", ms: "1F", ps: "1B" };
  const namen = Object.keys(bloecke), br = Object.fromEntries(namen.map((b) => [b, H()]));

  const teil = (t, besitzer, imBlock) => {
    const kopf = (typ) => { g(0, typ, 5, H(), 330, besitzer, 100, "AcDbEntity", 8, imBlock ? "0" : lname(t.l)); const c = aci(t.farbe, t.l); if (imBlock) g(62, 0, 370, -2); else if (c) g(62, c); };
    const hz = t.z ? n(t.z) : 0;
    if (t.block) { kopf("INSERT"); g(100, "AcDbBlockReference", 2, name(t.block), 10, n(t.x), 20, n(t.y), 30, hz, 41, t.sx || 1, 42, t.sy || 1, 43, 1, 50, t.w || 0); return; }
    if (t.t != null) {
      if (!t.t) return;
      kopf("TEXT"); const a = { l: 0, m: 1, r: 2 }[t.anker || "l"];
      g(100, "AcDbText", 10, n(t.x), 20, n(t.y), 30, hz, 40, n(t.h), 1, uni(t.t), 50, Math.round((t.w || 0) * 100) / 100, 7, "TGA", 72, a, 11, n(t.x), 21, n(t.y), 31, hz, 100, "AcDbText", 73, 2);
      return;
    }
    if (t.fuell === "layer" || t.wand || t.rohr) { // rohr: Schattierung des 3D-Rohrs
      kopf("HATCH"); if (t.wand) g(62, 254); if (t.rohr) g(62, aciNah(t.fuell));
      g(100, "AcDbHatch", 10, 0, 20, 0, 30, hz, 210, 0, 220, 0, 230, 1, 2, "SOLID", 70, 1, 71, 0, 91, 1, 92, 2, 72, 0, 73, 1, 93, t.p.length);
      for (const q of t.p) g(10, n(q[0]), 20, n(q[1])); g(97, 0, 75, 0, 76, 1, 98, 1, 10, n(t.p[0][0]), 20, n(t.p[0][1]));
      if (t.fuell === "layer") return;
    }
    if (t.ohneRand) return;
    kopf("LWPOLYLINE");
    const l = L.get(t.l); if (t.linie && !imBlock && l && t.linie !== l.linie) g(6, t.linie === "voll" ? "CONTINUOUS" : "TGA_" + t.linie.toUpperCase());
    if (t.staerke && !imBlock) g(370, lw(t.staerke));
    g(100, "AcDbPolyline", 90, t.p.length, 70, (t.zu ? 1 : 0) + 128, 38, hz);
    for (const q of t.p) g(10, n(q[0]), 20, n(q[1]));
  };

  const b = grenzen(teile.filter((t) => t.p || t.t)) || [0, 0, 1, 1];
  // Tabellen
  const tab = (typ, h, l) => { g(0, "TABLE", 2, typ, 5, h, 330, 0, 100, "AcDbSymbolTable", 70, l.length); if (typ === "DIMSTYLE") g(100, "AcDbDimStyleTable"); l.forEach((x) => x()); g(0, "ENDTAB"); };
  const satz = (typ, h, tb, art, nm, rest) => () => { g(0, typ, typ === "DIMSTYLE" ? 105 : 5, h, 330, tb, 100, "AcDbSymbolTableRecord", 100, art, 2, nm, ...rest); };
  g(0, "SECTION", 2, "TABLES");
  tab("VPORT", handles.vp, [satz("VPORT", H(), handles.vp, "AcDbViewportTableRecord", "*ACTIVE", [70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, n((b[0] + b[2]) / 2), 22, n((b[1] + b[3]) / 2), 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, Math.max(n(b[3] - b[1]) * 1.1, 1), 41, 1.6, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0])]);
  const ltyp = (nm, text, m) => satz("LTYPE", H(), handles.lt, "AcDbLinetypeTableRecord", nm, [70, 0, 3, text, 72, 65, 73, m.length, 40, m.reduce((s, x) => s + Math.abs(x), 0) * mm, ...m.flatMap((x) => [49, x * mm, 74, 0])]);
  tab("LTYPE", handles.lt, [ltyp("BYBLOCK", "", []), ltyp("BYLAYER", "", []), ltyp("CONTINUOUS", "Durchgezogen", []), ...Object.entries(LINIEN).filter(([, m]) => m.length).map(([k, m]) => ltyp("TGA_" + k.toUpperCase(), k, m.map((x, i) => (i % 2 ? -x : x))))]);
  const lsatz = (nm, farbe, linie, st, an, druck) => satz("LAYER", H(), handles.lay, "AcDbLayerTableRecord", nm, [70, 0, 62, an ? farbe : -farbe, 6, linie, 290, druck ? 1 : 0, 370, st, 390, "F"]);
  const gesehen = new Set(["0"]);
  tab("LAYER", handles.lay, [lsatz("0", 7, "CONTINUOUS", 25, true, true), ...layer.filter((l) => { const k = name(l.name).toUpperCase(); if (gesehen.has(k)) return false; gesehen.add(k); return true; }).map((l) => lsatz(name(l.name), l.aci || 7, l.linie === "voll" || !LINIEN[l.linie] ? "CONTINUOUS" : "TGA_" + l.linie.toUpperCase(), lw(l.staerke || 0.25), l.sichtbar !== false, l.drucken !== false))]);
  tab("STYLE", handles.st, ["STANDARD", "TGA"].map((s) => satz("STYLE", H(), handles.st, "AcDbTextStyleTableRecord", s, [70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 2.5, 3, "arial.ttf", 4, ""])));
  tab("VIEW", handles.vw, []); tab("UCS", handles.ucs, []);
  tab("APPID", handles.app, [satz("APPID", H(), handles.app, "AcDbRegAppTableRecord", "ACAD", [70, 0])]);
  tab("DIMSTYLE", handles.dim, [satz("DIMSTYLE", H(), handles.dim, "AcDbDimStyleTableRecord", "STANDARD", [70, 0])]);
  tab("BLOCK_RECORD", handles.bt, [["*MODEL_SPACE", handles.ms], ["*PAPER_SPACE", handles.ps], ...namen.map((x) => [name(x), br[x]])].map(([nm, h]) => satz("BLOCK_RECORD", h, handles.bt, "AcDbBlockTableRecord", nm, [])));
  g(0, "ENDSEC", 0, "SECTION", 2, "BLOCKS");
  const block = (nm, h, inhalt, papier) => { g(0, "BLOCK", 5, H(), 330, h, 100, "AcDbEntity", ...(papier ? [67, 1] : []), 8, "0", 100, "AcDbBlockBegin", 2, nm, 70, 0, 10, 0, 20, 0, 30, 0, 3, nm, 1, ""); inhalt(); g(0, "ENDBLK", 5, H(), 330, h, 100, "AcDbEntity", ...(papier ? [67, 1] : []), 8, "0", 100, "AcDbBlockEnd"); };
  block("*MODEL_SPACE", handles.ms, () => {}); block("*PAPER_SPACE", handles.ps, () => {}, true);
  for (const x of namen) block(name(x), br[x], () => bloecke[x].forEach((t) => teil(t, br[x], true)));
  g(0, "ENDSEC", 0, "SECTION", 2, "ENTITIES"); teile.forEach((t) => teil(t, handles.ms)); g(0, "ENDSEC");
  g(0, "SECTION", 2, "OBJECTS", 0, "DICTIONARY", 5, handles.root, 330, 0, 100, "AcDbDictionary", 281, 1, 3, "ACAD_GROUP", 350, handles.grp, 3, "ACAD_PLOTSTYLENAME", 350, "E",
    0, "DICTIONARY", 5, handles.grp, 330, handles.root, 100, "AcDbDictionary", 281, 1,
    0, "ACDBDICTIONARYWDFLT", 5, "E", 330, handles.root, 100, "AcDbDictionary", 281, 1, 3, "Normal", 350, "F", 100, "AcDbDictionaryWithDefault", 340, "F",
    0, "ACDBPLACEHOLDER", 5, "F", 330, "E", 0, "ENDSEC", 0, "EOF");
  const rest = z.splice(0);
  g(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1015", 9, "$DWGCODEPAGE", 3, "ANSI_1252", 9, "$INSUNITS", 70, { m: 6, cm: 5, mm: 4 }[einheit] || 6, 9, "$MEASUREMENT", 70, 1, 9, "$LTSCALE", 40, 1, 9, "$LWDISPLAY", 290, 1,
    9, "$EXTMIN", 10, n(b[0]), 20, n(b[1]), 30, 0, 9, "$EXTMAX", 10, n(b[2]), 20, n(b[3]), 30, 0, 9, "$HANDSEED", 5, H(), 0, "ENDSEC");
  return [...z, ...rest].join("\r\n") + "\r\n";
}

// Projekt → DXF. geschosse: Ids; mehrere Geschosse liegen auf ihrer Höhe übereinander und haben das Kürzel im Layernamen.
// plaene = { [hintergrund.id]: Vektor-Inhalt }
export function dxfProjekt(p, { geschosse, einheit = "m", plaene = {} } = {}) {
  const ids = geschosse || [p.geschosse[0].id], viele = ids.length > 1, layer = [], teile = [], bloecke = {}, M = p.massstab;
  // Jede Größe ist ein eigener Block. Der Standard behält seinen kurzen Namen
  const namen = new Map(), blockName = (e, k) => {
    if (k === KATALOG[e.art]) return "TGA_" + e.art; if (namen.has(k)) return namen.get(k);
    const n = ("TGA_" + e.art + "_" + masseText(e).replace(/ × /g, "x")).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/_mm$/, ""), da = [...namen.values()]; let i = 1, x = n; while (da.includes(x)) x = `${n}_${++i}`; namen.set(k, x); return x; };
  for (const gid of ids) {
    const g = geschoss(p, gid), vor = viele ? g.id + "|" : "", z = viele ? g.z : 0;
    for (const l of p.layer) layer.push({ ...l, id: vor + l.id, name: (viele ? g.kurz + "_" : "") + l.name });
    for (const h of p.hintergrund) {
      if (h.geschoss !== gid || !plaene[h.id] || !plaene[h.id].linien) continue;
      const v = h.ohneMasse ? planOhneMasse(p, h, plaene[h.id]) : plaene[h.id];
      const farb = new Map(); (v.layer || ["Plan"]).forEach((nm, i) => { const id = vor + h.id + i; farb.set(i, id); layer.push({ id, name: (viele ? g.kurz + "_" : "") + "PLAN_" + nm, aci: 8, farbe: "#8a94a3", staerke: 0.13, linie: "voll" }); });
      const abb = planPunkt(h);
      for (const s of v.linien) teile.push({ l: farb.get(s[4]) || farb.get(0) || vor + "plan", p: [abb(s[0], s[1]), abb(s[2], s[3])], z });
      for (const t of v.texte || []) { const q = abb(t.x, t.y); teile.push({ l: farb.get(t.layer) || farb.get(0) || vor + "plan", t: String(t.text), x: q[0], y: q[1], h: t.h || 0.1, w: (t.winkel || 0) + (h.drehung || 0), z }); }
    }
    const gez = new Set();
    for (const t of szene(p, gid, { alleLayer: true })) {
      if (t.nurSchirm) continue;
      const e = t.e && p.elemente.find((x) => x.id === t.e);
      if (e && e.typ === "gegenstand" && KATALOG[e.art] && !e.symbol && !t.anschluss && !t.vorwand) { // als Block, damit man ihn in AutoCAD als Ganzes greift
        if (gez.has(e.id)) continue; gez.add(e.id);
        const k = eintrag(e), f = k.papier ? M / 1000 : 1, nm = blockName(e, k);
        if (!bloecke[nm]) bloecke[nm] = gegenstandFormen(e).map((s) => (s.t ? { t: s.t, x: s.x * f, y: s.y * f, h: s.h * f, anker: "m" } : { p: s.p.map((q) => [q[0] * f, q[1] * f]), zu: s.zu, fuell: s.voll ? "layer" : null }));
        teile.push({ l: vor + e.layer, block: nm, x: insWelt(e, [0, 0])[0], y: insWelt(e, [0, 0])[1], sx: (e.spiegel ? -1 : 1) * (k.streckbar && e.breite > 0 ? e.breite / k.breite : 1), w: e.drehung || 0, z });
        continue;
      }
      teile.push({ ...t, l: vor + t.l, z });
    }
  }
  return dxfText({ layer, teile, massstab: M, einheit, bloecke });
}
// Punkt eines Vektor-Plans in Projektkoordinaten (Ursprung h.p, Drehung, Faktor für geeichte Pläne)
export function planPunkt(h) { const w = ((h.drehung || 0) * Math.PI) / 180, f = h.faktor || 1, c = Math.cos(w) * f, s = Math.sin(w) * f, [x0, y0] = h.p || [0, 0]; return (x, y) => [x0 + x * c - y * s, y0 + x * s + y * c]; }

// --- PDF -------------------------------------------------------------------------
const PT = 72 / 25.4;
export const FORMATE = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
const rgb = (hex) => { const h = String(hex || "#000000").replace("#", ""), v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), a = h.length > 6 ? parseInt(h.slice(6, 8), 16) / 255 : 1; return v.map((x) => (1 - a + x * a).toFixed(3)).join(" "); };
const pt = (t) => codes(t).map((c) => (c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 128 ? String.fromCharCode(c) : "\\" + c.toString(8).padStart(3, "0"))).join("");
const num = (x) => (Math.round(x * 1000) / 1000).toString();

export function pdfDatei({ titel = "Plan", autor = "", seiten }) {
  const obj = [], add = (s, bin) => { obj.push([s, bin]); return obj.length; }, kat = add(""), baum = add("");
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"), f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const ocg = new Map(), kinder = [];
  for (const s of seiten) {
    const mm = 1000 / s.massstab, X = (x) => num((x - s.x0) * mm * PT), Y = (y) => num((y - s.y0) * mm * PT), aus = [], bild = [];
    const L = new Map(s.layer.map((l) => [l.id, l])), P = (p) => p.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? "l" : "m"}`).join(" ");
    const oc = (l) => { const k = l.name; if (!ocg.has(k)) ocg.set(k, { nr: ocg.size, id: add(`<< /Type /OCG /Name (${pt(k)}) >>`), an: l.sichtbar !== false }); return "/OC /L" + ocg.get(k).nr + " BDC"; };
    const text = (t, x, y, h, w, anker, farbe, fett) => { // h = Höhe der Großbuchstaben in mm
      const gr = (h * PT) / 0.72, br = textBreite(t, gr, fett), a = (w * Math.PI) / 180, c = Math.cos(a), si = Math.sin(a), dx = anker === "m" ? -br / 2 : anker === "r" ? -br : 0, dy = anker === "m" ? (-h * PT) / 2 : 0;
      return `BT /${fett ? "F2" : "F1"} ${num(gr)} Tf ${rgb(farbe)} rg ${num(c)} ${num(si)} ${num(-si)} ${num(c)} ${num(x + dx * c - dy * si)} ${num(y + dx * si + dy * c)} Tm (${pt(t)}) Tj ET`;
    };
    aus.push("1 J 1 j");
    if (s.rahmen) { const [a, b, c, d] = s.rahmen.map((v) => num(v * PT)); aus.push(`q ${a} ${b} ${c} ${d} re W n`); }
    for (const b of s.bilder || []) { const id = add(`<< /Type /XObject /Subtype /Image /Width ${b.pxB} /Height ${b.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.jpeg.length} >>`, b.jpeg), h = b.h, e = hintergrundEcken(h); bild.push(id);
      const v = (q, r) => [num((q[0] - r[0]) * mm * PT), num((q[1] - r[1]) * mm * PT)]; aus.push(`q ${v(e[1], e[0]).join(" ")} ${v(e[3], e[0]).join(" ")} ${X(e[0][0])} ${Y(e[0][1])} cm /Im${id} Do Q`); }
    const zeichne = (t, l, art) => {
      if (t.t && t.maske) { const w = ((t.w || 0) * Math.PI) / 180, c = Math.cos(w), si = Math.sin(w), b = textBreite(t.t, t.h / 0.72) / 2 + t.h * 0.15, h = t.h * 0.62; // weiß hinterlegt, damit Linien nicht durch den Text laufen
        aus.push(`1 1 1 rg ${P([[-b, -h], [b, -h], [b, h], [-b, h]].map(([x, y]) => [t.x + x * c - y * si, t.y + x * si + y * c]))} h f`); }
      if (t.t != null) { if (t.t) aus.push(text(t.t, +X(t.x), +Y(t.y), t.h * mm, t.w || 0, t.anker, t.farbe || l.farbe, t.fett)); return; }
      const li = LINIEN[t.linie || l.linie] || [], fuell = t.fuell && art !== "rand" ? (t.fuell === "layer" ? t.farbe || l.farbe : t.fuell === "papier" ? "#ffffff" : t.fuell) : null, rand = !t.ohneRand && art !== "fuell";
      aus.push(`${rand ? `${num((t.staerke || l.staerke) * PT)} w [${li.map((x) => num(x * PT)).join(" ")}] 0 d ${rgb(t.farbe || l.farbe)} RG ` : ""}${fuell ? rgb(fuell) + " rg " : ""}${P(t.p)}${t.zu ? " h" : ""} ${fuell ? (rand ? "B" : "f") : rand ? "S" : "n"}`);
    };
    // Wände: erst alle Ränder, dann alle Füllungen, so verschwinden die Stoßkanten
    const gruppe = (l, fn) => { aus.push(oc(l)); fn(); aus.push("EMC"); };
    let i = 0;
    while (i < s.teile.length) {
      const l = L.get(s.teile[i].l) || s.layer[0]; let j = i; while (j < s.teile.length && s.teile[j].l === s.teile[i].l && !!s.teile[j].wand === !!s.teile[i].wand) j++;
      const st = s.teile.slice(i, j); gruppe(l, () => { if (st[0].wand) { st.forEach((t) => zeichne({ ...t, staerke: l.staerke * 2 }, l, "rand")); st.forEach((t) => zeichne(t, l, "fuell")); } else st.forEach((t) => zeichne(t, l)); }); i = j;
    }
    if (s.rahmen) aus.push("Q");
    // Papierteile (Rahmen, Plankopf) in mm ab linker unterer Ecke
    for (const t of s.papier || []) aus.push(t.t != null ? text(t.t, t.x * PT, t.y * PT, t.h, 0, t.anker || "l", t.farbe || "#111827", t.fett)
      : `[${(LINIEN[t.linie] || []).map((x) => num(x * PT)).join(" ")}] 0 d ${num((t.staerke || 0.25) * PT)} w ${rgb(t.farbe || "#111827")} RG ${t.fuell ? rgb(t.fuell) + " rg " : ""}${t.p.map((q, k) => `${num(q[0] * PT)} ${num(q[1] * PT)} ${k ? "l" : "m"}`).join(" ")}${t.zu ? " h" : ""} ${t.fuell ? (t.ohneRand ? "f" : "B") : "S"}`);
    const roh = aus.join("\n"), c = add(`<< /Length ${roh.length} >>\nstream\n${roh}\nendstream`);
    kinder.push(add(`<< /Type /Page /Parent ${baum} 0 R /MediaBox [0 0 ${num(s.breite * PT)} ${num(s.hoehe * PT)}] /Contents ${c} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /XObject << ${bild.map((b) => `/Im${b} ${b} 0 R`).join(" ")} >> /Properties << ${[...ocg.values()].map((o) => `/L${o.nr} ${o.id} 0 R`).join(" ")} >> >> >>`));
  }
  const alle = [...ocg.values()], ref = (l) => l.map((o) => o.id + " 0 R").join(" ");
  // PrintScaling None: Druckprogramme sollen den Plan nicht auf die Seite schrumpfen, sonst stimmt der Maßstab nicht
  obj[kat - 1][0] = `<< /Type /Catalog /Pages ${baum} 0 R /ViewerPreferences << /PrintScaling /None >> /OCProperties << /OCGs [${ref(alle)}] /D << /Order [${ref(alle)}] /OFF [${ref(alle.filter((o) => !o.an))}] >> >> >>`;
  obj[baum - 1][0] = `<< /Type /Pages /Kids [${kinder.map((x) => x + " 0 R").join(" ")}] /Count ${kinder.length} >>`;
  const info = add(`<< /Title (${pt(titel)}) /Author (${pt(autor)}) /Producer (Auftragsmanager TGA-CAD) >>`);
  const st = []; let len = 0; const rein = (t) => { const u = typeof t === "string" ? Uint8Array.from(t, (c) => c.charCodeAt(0) & 255) : t; st.push(u); len += u.length; };
  rein("%PDF-1.5\n%\xe2\xe3\xcf\xd3\n"); const pos = [];
  obj.forEach(([s, bin], i) => { pos.push(len); rein(`${i + 1} 0 obj\n${s}`); if (bin) { rein("\nstream\n"); rein(bin); rein("\nendstream"); } rein("\nendobj\n"); });
  const xref = len; rein(`xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map((x) => String(x).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${obj.length + 1} /Root ${kat} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const u = new Uint8Array(len); let o = 0; for (const t of st) { u.set(t, o); o += t.length; } return u;
}

// Seite mit Rahmen, Plankopf und Legende. plankopf = { bauvorhaben, bauherr, plan, nummer, datum, geschoss, firma, masstabText? }
// ausrichtung: "" (automatisch) | "quer" | "hoch". ausschnitt: [x0, y0, x1, y1] in m, nur dieser Teil kommt aufs Blatt.
// Wirft einen Fehler mit verständlichem Text, wenn die Zeichnung auf das gewählte Blatt nicht passt. trotzdem: Seite trotzdem liefern, mit passt: false (Vorschau).
const KOPF_B = 180, KOPF_H = 50;
const BLAETTER = Object.keys(FORMATE).flatMap((f) => [[f, "quer"], [f, "hoch"]]), blattMasse = ([f, a]) => (a === "hoch" ? [...FORMATE[f]].reverse() : FORMATE[f]);
// Nutzbare Fläche in mm: Zeichnung über dem Plankopf oder links daneben
export function blattFlaechen(blatt) { const [B, H] = blattMasse(blatt); return { oben: [B - 38, H - 28 - KOPF_H], links: [B - 38 - KOPF_B, H - 28] }; }
export function blattFuer(w, h, { format = "auto", ausrichtung = "" } = {}) {
  for (const b of BLAETTER) if ((format === "auto" || b[0] === format) && (!ausrichtung || b[1] === ausrichtung)) { const f = blattFlaechen(b), lage = ["oben", "links"].find((k) => w <= f[k][0] + 1e-6 && h <= f[k][1] + 1e-6); if (lage) return { blatt: b, lage }; }
  return null;
}
export function planSeite({ layer, teile, massstab, format = "auto", ausrichtung = "", ausschnitt = null, trotzdem = false, plankopf = {}, legende = [], bilder = [] }) {
  const b = ausschnitt || grenzen(teile, bilder.map((x) => x.h)) || [0, 0, 1, 1], w = ((b[2] - b[0]) * 1000) / massstab, h = ((b[3] - b[1]) * 1000) / massstab;
  const gewaehlt = blattFuer(w, h, { format, ausrichtung }), passt = !!gewaehlt, [blatt, lage] = gewaehlt ? [gewaehlt.blatt, gewaehlt.lage] : [[format === "auto" ? "A0" : format, ausrichtung || "quer"], "oben"], fo = blatt[0];
  if (!passt && !trotzdem) {
    if (format === "auto") throw new Error(`Die Zeichnung ist im Maßstab 1:${massstab} größer als A0. Bitte einen kleineren Maßstab wählen, z. B. 1:${massstab * 2}.`);
    const besser = (blattFuer(w, h) || { blatt: [] }).blatt[0]; throw new Error(`Die Zeichnung passt im Maßstab 1:${massstab} nicht auf ${fo}.` + (besser ? ` Bitte ${besser} wählen.` : " Bitte einen kleineren Maßstab wählen.")); }
  const [B, HH] = blattMasse(blatt), x1 = B - 10, y1 = HH - 10, frei = lage === "oben" ? [20, 10 + KOPF_H, x1, y1] : [20, 10, x1 - KOPF_B, y1];
  const mx = (frei[0] + frei[2]) / 2, my = (frei[1] + frei[3]) / 2, x0 = (b[0] + b[2]) / 2 - (mx * massstab) / 1000, y0 = (b[1] + b[3]) / 2 - (my * massstab) / 1000;
  const pap = [{ p: [[20, 10], [x1, 10], [x1, y1], [20, y1]], zu: true, staerke: 0.5 }], kx = x1 - KOPF_B, r = (x, y, bb, hh) => pap.push({ p: [[x, y], [x + bb, y], [x + bb, y + hh], [x, y + hh]], zu: true, staerke: 0.25, fuell: "#ffffff" });
  const feld = (x, y, bb, hh, titel, wert, gross) => { r(x, y, bb, hh); pap.push({ t: titel, x: x + 2, y: y + hh - 3.6, h: 1.6, farbe: "#6b7280" }); const s = kuerzen(wert, bb - 4, gross || 2.6); pap.push({ t: s, x: x + 2, y: y + 2.6, h: gross || 2.6, fett: !!gross }); };
  feld(kx, 48, 130, 12, "Bauvorhaben", plankopf.bauvorhaben, 3.2); feld(kx + 130, 48, 50, 12, "Bauherr", plankopf.bauherr);
  feld(kx, 34, 130, 14, "Planinhalt", [plankopf.plan, plankopf.geschoss].filter(Boolean).join(" · "), 3.8); feld(kx + 130, 34, 50, 14, "Plan-Nr.", plankopf.nummer, 3.2);
  feld(kx, 22, 60, 12, "Datum", plankopf.datum); feld(kx + 60, 22, 70, 12, "Blattgröße", fo + " (" + B + " × " + HH + " mm)"); feld(kx + 130, 22, 50, 12, "Maßstab", plankopf.masstabText || "1:" + massstab, 3.2);
  feld(kx, 10, plankopf.masstabText ? 180 : 130, 12, "Planverfasser", plankopf.firma);
  if (!plankopf.masstabText) { // Maßstabsleiste: zeigt auch nach einem verkleinerten Ausdruck oder einer Kopie die richtige Länge
    const m = [20, 15, 10, 8, 5, 4, 3, 2, 1, 0.5, 0.2].find((x) => (x * 1000) / massstab <= 40) || 0.1, l = (m * 1000) / massstab, x = kx + 134, y = 12.5; r(kx + 130, 10, 50, 12);
    for (let i = 0; i < 4; i++) pap.push({ p: [[x + (l * i) / 4, y], [x + (l * (i + 1)) / 4, y], [x + (l * (i + 1)) / 4, y + 1.6], [x + (l * i) / 4, y + 1.6]], zu: true, staerke: 0.18, fuell: i % 2 ? "#ffffff" : "#111827" });
    pap.push({ t: "0", x, y: y + 3, h: 1.8 }, { t: String(m).replace(".", ",") + " m", x: x + l, y: y + 3, h: 1.8, anker: "r" });
  }
  if (legende.length) {
    const spalten = lage === "oben" ? Math.max(1, Math.floor((kx - 24) / 62)) : 3, je = Math.max(1, Math.ceil(legende.length / spalten)), lx = lage === "oben" ? 24 : kx + 3, oben = lage === "oben" ? 10 + KOPF_H - 4 : 10 + KOPF_H + je * 5.4 + 6;
    pap.push({ t: "Legende", x: lx, y: oben - 2.5, h: 2.2, fett: true });
    legende.forEach((l, i) => { const x = lx + Math.floor(i / je) * (lage === "oben" ? 62 : 59), y = oben - 8 - (i % je) * 5.4; pap.push(...(l.bild ? l.bild.map((t) => ({ ...t, ...(t.p ? { p: t.p.map((q) => [x + q[0], y + 1 + q[1]]) } : { x: x + t.x, y: y + 1 + t.y - t.h / 2 }), fuell: t.fuell === "papier" ? "#ffffff" : t.fuell === "layer" ? t.farbe : t.fuell })) : [{ p: [[x, y + 1], [x + 14, y + 1]], staerke: l.staerke, farbe: l.farbe, linie: l.linie }]), { t: l.text, x: x + 17, y, h: 1.9 }); });
  }
  let rahmen = [20, 10, B - 30, HH - 20];
  if (ausschnitt) { const mm = 1000 / massstab, a = Math.max(20, (b[0] - x0) * mm), c = Math.max(10, (b[1] - y0) * mm); rahmen = [a, c, Math.min(x1, (b[2] - x0) * mm) - a, Math.min(y1, (b[3] - y0) * mm) - c]; }
  return { layer, teile, massstab, breite: B, hoehe: HH, x0, y0, papier: pap, rahmen, bilder, format: fo, ausrichtung: blatt[1], passt, groesse: [w, h], grenzen: b };
}
function kuerzen(t, b, h) { t = String(t || ""); const br = (x) => textBreite(x, h / 0.72); if (br(t) <= b) return t; while (t.length > 1 && br(t + "…") > b) t = t.slice(0, -1); return t + "…"; }

// Nur bestimmte Gewerke zeigen: Leitungen und Stränge der Gewerke, dazu alles, was daran angeschlossen wird. Gebäude, freie Texte und Maße bleiben.
export function nurGewerke(p, gewerke) {
  if (istPlan(gewerke)) return nurDurchbrueche(p);
  const g = new Set(gewerke), layer = new Map(p.layer.map((l) => [l.id, l.gewerk])), weg = new Set();
  for (const e of p.elemente) {
    if ((e.typ === "leitung" || e.typ === "strang") && !g.has(MEDIEN[e.medium].gewerk)) weg.add(e.id);
    if (e.typ === "heizkreis" && !g.has("heizung")) weg.add(e.id);
    if (e.typ === "gegenstand") { const a = e.anschluesse || (KATALOG[e.art] || {}).anschluesse || []; if (!(a.length ? a.some((x) => g.has(MEDIEN[x.medium].gewerk)) : g.has(layer.get(e.layer)))) weg.add(e.id); }
  }
  return { ...p, elemente: p.elemente.filter((e) => !weg.has(e.id) && !weg.has(e.bezug)) };
}
export const BLATTARTEN = {
  alles: { name: "Alles in einem Plan", blaetter: [["", null]] },
  zwei: { name: "Sanitär und Heizung getrennt", blaetter: [["Sanitär", ["abwasser", "trinkwasser"], "S"], ["Heizung", ["heizung"], "H"]] },
  gewerk: { name: "Jedes Gewerk für sich", blaetter: [["Entwässerung", ["abwasser"], "E"], ["Trinkwasser", ["trinkwasser"], "T"], ["Heizung", ["heizung"], "H"]] },
  durchbruch: { name: "Durchbruchsplan", blaetter: [["Durchbruchsplan", ["durchbruch"], "D"]] },
};

// Hinterlegten Grundriss ohne dessen eigene Texte und Maße: Die Zeichnung hat eigene, die zum Maßstab passen.
// Mit Layern zählt der Name, ohne (PDF) fällt weg, was außerhalb des erkannten Gebäudes liegt.
export function planOhneMasse(p, h, v) {
  const weg = (v.layer || []).map((n) => /ma(ß|ss)|bem|dim|plankopf|text|txt|beschr|schrift/i.test(n));
  const aus = { ...v, texte: [] };
  if (weg.some(Boolean)) { aus.linien = v.linien.filter((l) => !weg[l[4]]); return aus; }
  const q = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === h.geschoss).flatMap((e) => [e.a, e.b]); if (!q.length) return v;
  const R = 0.6, x0 = Math.min(...q.map((a) => a[0])) - R, x1 = Math.max(...q.map((a) => a[0])) + R, y0 = Math.min(...q.map((a) => a[1])) - R, y1 = Math.max(...q.map((a) => a[1])) + R, abb = planPunkt(h), drin = (a) => a[0] >= x0 && a[0] <= x1 && a[1] >= y0 && a[1] <= y1;
  aus.linien = v.linien.filter((l) => drin(abb(l[0], l[1])) && drin(abb(l[2], l[3]))); return aus;
}
// Zeichenteile eines Geschosses samt Hinterlegung, dazu Legende und Bilder. plan: "ganz" | "ohne_masse" | "aus"
export function blattInhalt(p, gid, { plaene = {}, bilder = {}, plan = "ganz" } = {}) {
  const sicht = new Set(p.layer.filter((l) => l.sichtbar && l.drucken).map((l) => l.id)), teile = [], hg = sicht.has("plan") && plan !== "aus" ? p.hintergrund.filter((h) => h.geschoss === gid && h.sichtbar !== false) : [];
  for (const h of hg) {
    if (!plaene[h.id] || !plaene[h.id].linien) continue;
    const v = plan === "ohne_masse" || h.ohneMasse ? planOhneMasse(p, h, plaene[h.id]) : plaene[h.id], abb = planPunkt(h);
    for (const s of v.linien) teile.push({ l: "plan", p: [abb(s[0], s[1]), abb(s[2], s[3])] });
    for (const t of v.texte || []) { const q = abb(t.x, t.y); teile.push({ l: "plan", t: String(t.text), x: q[0], y: q[1], h: t.h || 0.1, w: (t.winkel || 0) + (h.drehung || 0) }); }
  }
  teile.push(...szene(p, gid, { druck: true }));
  const med = Object.keys(MEDIEN).filter((m) => p.elemente.some((e) => (e.typ === "leitung" || e.typ === "strang") && e.medium === m && e.geschoss === gid && sicht.has(e.layer)));
  // Je Medium und Rohrart eine Zeile, gezeichnet wie im Plan
  const legende = med.flatMap((m) => {
    const l = p.layer.find((x) => x.id === m), da = new Map(); for (const e of p.elemente) if ((e.typ === "leitung" || e.typ === "strang") && e.medium === m && e.geschoss === gid && sicht.has(e.layer)) { const a = rohrartVon(p, e), st = stilVon(p, e), k = a + "|" + st.id; if (!da.has(k)) da.set(k, [a, st]); }
    return [...da.values()].map(([a, st]) => ({ text: `${MEDIEN[m].kurz}  ${MEDIEN[m].name}, ${(ROHRARTEN[a] || { kurz: a }).kurz}`, farbe: l.farbe, linie: l.linie, staerke: l.staerke, bild: rohrProbe(st, a, { modus: darstellung(p).modus, farbe: l.farbe, linie: l.linie, staerke: l.staerke }) }));
  });
  const kreise = p.elemente.filter((e) => e.typ === "heizkreis" && e.geschoss === gid && sicht.has(e.layer)), fl = p.layer.find((x) => x.id === "hz_fbh");
  if (kreise.length && fl) legende.push({ text: "FBH  Fußbodenheizung, Vorlauf rot, Rücklauf blau", farbe: fl.farbe, linie: fl.linie, staerke: fl.staerke });
  if (p.durchbruchsplan) legende.push(...durchbruchLegende(p, gid));
  return { teile, legende, bilder: hg.filter((h) => bilder[h.id]).map((h) => ({ ...bilder[h.id], h })) };
}
// massstab: anderer Maßstab als in der Zeichnung, die Beschriftung wird dafür passend gesetzt (die Zeichnung bleibt, wie sie ist)
// Projekt → PDF, eine Seite je Geschoss (und je Gewerk, siehe BLATTARTEN). Blätter ohne Inhalt des Gewerks entfallen. plaene wie bei dxfProjekt, bilder = { [hintergrund.id]: { jpeg, pxB, pxH } }
export function pdfProjekt(p, { geschosse, format = "auto", firma = "", plaene = {}, bilder = {}, blattart = "alles", massstab = p.massstab } = {}) {
  const ids = geschosse || geschosseSortiert(p).map((g) => g.id), seiten = [], ganz = p, art = BLATTARTEN[blattart] || BLATTARTEN.alles, tga = (q, gid) => q.elemente.some((e) => e.geschoss === gid && (blattart === "durchbruch" ? ["durchbruch"] : ["leitung", "strang", "gegenstand"]).includes(e.typ));
  const alle = ids.flatMap((gid) => art.blaetter.map(([titel, gewerke, kurz]) => ({ gid, titel, kurz, p: gewerke ? nurGewerke(ganz, gewerke) : ganz })));
  const blaetter = alle.filter((b) => !b.titel || tga(b.p, b.gid)), mehrere = blaetter.length > 1, dbPlan = blattart === "durchbruch";
  if (dbPlan && !blaetter.length) throw new Error("In den gewählten Geschossen gibt es noch keine Durchbrüche. Bitte zuerst im Fenster „Durchbrüche“ suchen lassen.");
  for (const { gid, titel, kurz, p: roh } of blaetter.length ? blaetter : ids.map((gid) => ({ gid, titel: "", p: ganz }))) {
    const p = massstab === roh.massstab && !dbPlan ? roh : massstabWechseln(JSON.parse(JSON.stringify(roh)), massstab, { geschosse: [gid] }), g = geschoss(p, gid);
    if (dbPlan) durchbruchTexte(p, gid);
    try { seiten.push(planSeite({ layer: p.layer, massstab, format, ...blattInhalt(p, gid, { plaene, bilder, plan: dbPlan && p.elemente.some((e) => e.typ === "wand" && e.geschoss === gid) ? "ohne_masse" : "ganz" }), plankopf: { ...p.plankopf, bauvorhaben: (p.plankopf || {}).bauvorhaben || p.name, plan: titel || (p.plankopf || {}).plan, geschoss: g.name, firma: firma || (p.plankopf || {}).firma,
      nummer: (p.plankopf || {}).nummer ? [p.plankopf.nummer, kurz, mehrere ? String(g.kurz || "").replace(/\W/g, "") : ""].filter(Boolean).join("-") : "" } })); }
    catch (e) { throw new Error(`${g.name}: ${e.message}`); }
  }
  return pdfDatei({ titel: p.name, autor: firma, seiten });
}
