// ERFUNDENES Beispielhaus (kein Kundenplan) mit bekannter Lösung, gezeichnet wie ein üblicher
// Architektenplan: Wandlinien an Türen und einmündenden Wänden unterbrochen, Türbögen, Fenster,
// Möbel, Treppe, Maßketten, Raumstempel. Daraus entstehen DWG, Vektor-PDF und „Scan“.
//   node test/hilfe/einlesen-haus.mjs   schreibt die Beispiele nach public/cad/beispiel/ (Scan: nur mit Playwright)
const AW = 0.365, IW = 0.115, TW = 0.24;
// Wände als Rechtecke [x1, y1, x2, y2]; Öffnungen je Wand: [von, breite, hoehe, art, bruestung]
export function haus(geschoss = "EG") {
  const eg = geschoss === "EG";
  const w = [
    { r: [0, 0, 11.24, AW], o: eg ? [[1.2, 2.01, 1.385, "F", 0.9], [5.2, 1.26, 1.385, "F", 0.9], [8.6, 1.51, 1.385, "F", 0.9]] : [[1.2, 1.51, 1.385, "F", 0.9], [8.6, 1.51, 1.385, "F", 0.9]] },
    { r: [11.24 - AW, 0, 11.24, 6.5], o: [[1.5, 1.01, 1.385, "F", 0.9], [4.6, 0.885, 1.01, "F", 1.2]] },
    { r: [7, 6.5 - AW, 11.24, 6.5], o: [[8.4, 0.76, 0.76, "F", 1.4]] },
    { r: [7 - AW, 6.5 - AW, 7, 9.5], o: eg ? [[7.4, 1.01, 2.135, "T"]] : [[7.4, 1.01, 1.385, "F", 0.9]] },
    { r: [0, 9.5 - AW, 7, 9.5], o: [[0.9, 1.76, 1.385, "F", 0.9], [5.05, 1.26, 1.385, "F", 0.9]] },
    { r: [0, 0, AW, 9.5], o: [[2, 2.26, eg ? 2.135 : 1.385, "F", eg ? 0 : 0.9], [6.9, 1.01, 1.385, "F", 0.9]] },
    { r: [4.5, AW, 4.5 + TW, 9.5 - AW], o: [[1.3, 0.885, 2.01, "T"], [7.6, 0.885, 2.01, "T"]] },
    { r: [AW, 5, 4.5, 5 + IW], o: [[3.3, 0.76, 2.01, "T"]] },
    { r: [4.5 + TW, 4, 11.24 - AW, 4 + IW], o: [[5.4, 0.885, 2.01, "T"], [8, 0.76, 2.01, "T"]] },
    { r: [7.4, AW, 7.4 + IW, 4], o: [[2.6, 0.885, 2.01, "T"]] },
  ];
  const raeume = eg ? [["Wohnen", 2.4, 2.9], ["Küche", 2.4, 7.4], ["Arbeiten", 6, 2.1], ["Gäste", 9.2, 1.9], ["Bad", 9, 5.1], ["Diele", 5.6, 5.6]]
    : [["Schlafen", 2.4, 2.9], ["Kind 1", 2.4, 7.4], ["Ankleide", 6, 2.1], ["Kind 2", 9.2, 1.9], ["Bad", 9, 5.1], ["Flur", 5.6, 5.6]];
  w.push({ r: [7, 4 + IW, 7 + IW, 6.5 - AW], o: [[4.8, 0.76, 2.01, "T"]] });
  const flaechen = { 0: rect(AW, AW, 4.5, 5), 1: rect(AW, 5 + IW, 4.5, 9.5 - AW), 2: rect(4.5 + TW, AW, 7.4, 4), 3: rect(7.4 + IW, AW, 11.24 - AW, 4), 4: rect(7 + IW, 4 + IW, 11.24 - AW, 6.5 - AW) };
  const diele = (7 - (4.5 + TW)) * (6.5 - AW - 4 - IW) + (7 - AW - 4.5 - TW) * (9.5 - AW - 6.5 + AW);
  return { name: eg ? "Erdgeschoss" : "Obergeschoss", waende: w, hoehe: 2.5,
    raeume: raeume.map(([name, x, y], i) => ({ name, x, y, flaeche: Math.round((i === 5 ? diele : flaechen[i]) * 100) / 100 })) };
}
const rect = (a, b, c, d) => (c - a) * (d - b);

const abzug = (teile, a, b) => teile.flatMap(([p, q]) => (b <= p + 1e-9 || a >= q - 1e-9 ? [[p, q]] : [[p, a], [b, q]].filter(([x, y]) => y - x > 1e-6)));
const de = (z, n = 2) => z.toFixed(n).replace(".", ",").replace(/(,\d\d)0$/, "$1");

// Zeichenelemente in Metern: { linien:[{a,b,layer,lw}], boegen, texte, flaechen }
export function zeichnen(h, opt = {}) {
  const z = { linien: [], boegen: [], texte: [], flaechen: [] };
  const l = (x1, y1, x2, y2, layer, lw = 0.18) => z.linien.push({ a: [x1, y1], b: [x2, y2], layer, lw });
  const t = (x, y, text, hh, layer, winkel = 0) => z.texte.push({ x, y, text, h: hh, layer, winkel });
  h.waende.forEach((w, wi) => {
    const [x1, y1, x2, y2] = w.r, quer = x2 - x1 > y2 - y1; // quer = waagerechte Wand
    const L = (u1, v1, u2, v2, ly, lw) => (quer ? l(u1, v1, u2, v2, ly, lw) : l(v1, u1, v2, u2, ly, lw));
    const [u1, u2, v1, v2] = quer ? [x1, x2, y1, y2] : [y1, y2, x1, x2];
    const andere = h.waende.filter((_, i) => i !== wi).map((q) => (quer ? [q.r[0], q.r[2], q.r[1], q.r[3]] : [q.r[1], q.r[3], q.r[0], q.r[2]]));
    for (const v of [v1, v2]) {
      let s = [[u1, u2]];
      for (const [a, b, c, d] of andere) if (v > c + 1e-6 && v < d - 1e-6) s = abzug(s, a, b);
      for (const [von, br] of w.o) s = abzug(s, von, von + br);
      // Stoßstelle: wo eine andere Wand bündig anschließt, bleibt die Linie offen
      for (const [a, b, c, d] of andere) if ((Math.abs(v - c) < 1e-6 || Math.abs(v - d) < 1e-6) && b - a < d - c && b - a < 0.4) s = abzug(s, a, b);
      for (const [a, b] of s) L(a, v, b, v, "A_WAND", 0.5);
    }
    if (opt.gefuellt) { let s = [[u1, u2]]; for (const [von, br] of w.o) s = abzug(s, von, von + br); for (const [a, b] of s) z.flaechen.push(quer ? [[a, v1], [b, v1], [b, v2], [a, v2]] : [[v1, a], [v2, a], [v2, b], [v1, b]]); }
    for (const [von, br, ho, art, brh] of w.o) {
      const m = (v1 + v2) / 2, bis = von + br, aussen = v2 - v1 > 0.3;
      L(von, v1, von, v2, "A_WAND", 0.5); L(bis, v1, bis, v2, "A_WAND", 0.5);
      if (art === "F") { for (const v of [v1, v2, m - 0.03, m + 0.03]) L(von, v, bis, v, "A_FENSTER", 0.18); }
      else { // Türblatt und Bogen in den Raum
        const r = br, ab = v1; L(von, ab, von, ab - r, "A_TUER", 0.25);
        z.boegen.push(quer ? { m: [von, ab], r, w1: -Math.PI / 2, w2: 0, layer: "A_TUER" } : { m: [ab, von], r, w1: Math.PI / 2, w2: Math.PI, layer: "A_TUER" });
      }
      const seite = aussen && (v1 < 0.2) ? v1 - 0.28 : v2 + (aussen ? 0.28 : 0.14), c = (von + bis) / 2;
      if (art === "F" || aussen) { const s = `${de(br, 3)}/${de(ho, 3)}`; quer ? t(c, seite, s, 0.12, "A_TEXT") : t(seite, c, s, 0.12, "A_TEXT", Math.PI / 2); }
      if (brh > 0 && brh !== 0.9) quer ? t(c, v1 - 0.18, `BRH ${de(brh)}`, 0.1, "A_TEXT") : t(v1 - 0.18, c, `BRH ${de(brh)}`, 0.1, "A_TEXT", Math.PI / 2);
    }
  });
  for (const r of h.raeume) { t(r.x, r.y + 0.28, r.name, 0.2, "A_TEXT"); t(r.x, r.y, `${de(r.flaeche)} m²`, 0.15, "A_TEXT"); t(r.x, r.y - 0.24, `LH ${de(h.hoehe)}`, 0.12, "A_TEXT"); }
  // Möbel: Sofa, Tisch, Küchenzeile, Bett, Wanne
  const kasten = (a, b, c, d) => { l(a, b, c, b, "A_MOEBEL"); l(c, b, c, d, "A_MOEBEL"); l(c, d, a, d, "A_MOEBEL"); l(a, d, a, b, "A_MOEBEL"); };
  kasten(0.5, 0.6, 1.4, 1.8); kasten(2.6, 3.6, 4, 4.4); kasten(AW, 8.535, 4.5, 9.135); for (let x = 0.965; x < 4.4; x += 0.6) l(x, 8.535, x, 9.135, "A_MOEBEL");
  kasten(9.4, 2.4, 10.8, 3.9); kasten(10.075, 4.2, 10.83, 5.9);
  // Treppe in der Diele
  for (let i = 0; i < 8; i++) l(5.75, 6.7 + i * 0.27, 6.6, 6.7 + i * 0.27, "A_TREPPE");
  l(5.75, 6.7, 5.75, 6.7 + 7 * 0.27, "A_TREPPE");
  // Maßketten unten und links
  const kette = (us, v, quer) => {
    const L = (a, b, c, d) => (quer ? l(a, b, c, d, "A_MASS", 0.13) : l(b, a, d, c, "A_MASS", 0.13));
    L(us[0] - 0.1, v, us[us.length - 1] + 0.1, v);
    for (const u of us) { L(u, v - 0.12, u, v + 0.12); L(u - 0.06, v - 0.06, u + 0.06, v + 0.06); }
    for (let i = 1; i < us.length; i++) { const m = (us[i] + us[i - 1]) / 2, s = us[i] - us[i - 1], tx = de(s, 3); quer ? t(m, v + 0.11, tx, 0.12, "A_MASS") : t(v - 0.11, m, tx, 0.12, "A_MASS", Math.PI / 2); }
  };
  kette([0, 1.2, 3.21, 5.2, 6.46, 8.6, 10.11, 11.24], -0.9, true); kette([0, 11.24], -1.4, true);
  kette([AW, 4.5, 4.74, 7.4, 7.515, 10.875], 1.05, true);
  kette([0, 2, 4.26, 6.9, 7.91, 9.5], -0.9, false); kette([0, 9.5], -1.4, false);
  // Plankopf, Nordpfeil
  kasten2(9.2, -4.3, 14, -2.2); t(11.6, -2.7, `Grundriss ${h.name}`, 0.22, "A_PLANKOPF"); t(11.6, -3.2, "Beispielhaus (erfunden)", 0.16, "A_PLANKOPF"); t(11.6, -3.8, `M 1:${opt.massstab || 100}`, 0.2, "A_PLANKOPF");
  function kasten2(a, b, c, d) { l(a, b, c, b, "A_PLANKOPF"); l(c, b, c, d, "A_PLANKOPF"); l(c, d, a, d, "A_PLANKOPF"); l(a, d, a, b, "A_PLANKOPF"); }
  l(12.9, 8, 12.9, 9.2, "A_PLANKOPF"); l(12.9, 9.2, 12.7, 8.7, "A_PLANKOPF"); l(12.9, 9.2, 13.1, 8.7, "A_PLANKOPF"); t(12.9, 9.45, "N", 0.25, "A_PLANKOPF");
  return z;
}

// --- Ausgabe als Vektor-PDF (von Hand geschrieben, ohne Baustein) ---
const cp = (s) => Buffer.from(s.replace(/[^\x00-\xff]/g, "?"), "latin1").toString("latin1").replace(/[\\()]/g, "\\$&");
export function pdf(z, { massstab = 100, papier = [420, 297], layer = false, ohneMassstab = false } = {}) {
  const f = 1000 / massstab / 25.4 * 72, ox = 90, oy = 190, X = (p) => (p[0] * f + ox).toFixed(3) + " " + (p[1] * f + oy).toFixed(3);
  let s = ""; const wrap = (n, i) => (layer ? `/OC /L${n} BDC\n${i}EMC\n` : i), je = {};
  const namen = ["A_WAND", "A_FENSTER", "A_TUER", "A_TEXT", "A_MOEBEL", "A_TREPPE", "A_MASS", "A_PLANKOPF"];
  for (const p of z.flaechen) je.A_WAND = (je.A_WAND || "") + `0.75 g ${X(p[0])} m ${p.slice(1).map((q) => X(q) + " l").join(" ")} h f\n`;
  for (const l of z.linien) je[l.layer] = (je[l.layer] || "") + `${((l.lw / 25.4) * 72).toFixed(2)} w ${X(l.a)} m ${X(l.b)} l S\n`;
  for (const b of z.boegen) {
    const d = b.w2 - b.w1, k = (4 / 3) * Math.tan(d / 4) * b.r, p = (w) => [b.m[0] + b.r * Math.cos(w), b.m[1] + b.r * Math.sin(w)], a = p(b.w1), e = p(b.w2);
    je[b.layer] = (je[b.layer] || "") + `0.4 w ${X(a)} m ${X([a[0] - k * Math.sin(b.w1), a[1] + k * Math.cos(b.w1)])} ${X([e[0] + k * Math.sin(b.w2), e[1] - k * Math.cos(b.w2)])} ${X(e)} c S\n`;
  }
  for (const t of z.texte) {
    if (ohneMassstab && /1:\d/.test(t.text)) continue;
    const g = (t.h / 0.72) * f, c = Math.cos(t.winkel), n = Math.sin(t.winkel), b = breite(t.text) * g, x = t.x * f + ox - (b / 2) * c + 0.36 * g * n, y = t.y * f + oy - (b / 2) * n - 0.36 * g * c;
    je[t.layer] = (je[t.layer] || "") + `0 g BT /F1 ${g.toFixed(2)} Tf ${c.toFixed(4)} ${n.toFixed(4)} ${(-n).toFixed(4)} ${c.toFixed(4)} ${x.toFixed(2)} ${y.toFixed(2)} Tm (${cp(t.text)}) Tj ET\n`;
  }
  for (const n of namen) if (je[n]) s += wrap(n, je[n]);
  const o = [], add = (x) => o.push(x), ocg = layer ? namen.map((n, i) => 6 + i) : [];
  add(`<</Type/Catalog/Pages 2 0 R${layer ? `/OCProperties<</OCGs[${ocg.map((i) => i + " 0 R").join(" ")}]/D<</Order[${ocg.map((i) => i + " 0 R").join(" ")}]>>>>` : ""}>>`);
  add("<</Type/Pages/Kids[3 0 R]/Count 1>>");
  add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${(papier[0] / 25.4 * 72).toFixed(2)} ${(papier[1] / 25.4 * 72).toFixed(2)}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>${layer ? `/Properties<<${namen.map((n, i) => `/L${n} ${6 + i} 0 R`).join("")}>>` : ""}>>>>`);
  add(`<</Length ${Buffer.byteLength(s, "latin1")}>>stream\n${s}endstream`);
  add("<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>");
  if (layer) for (const n of namen) add(`<</Type/OCG/Name(${n})>>`);
  return pdfDatei(o);
}
const breite = (t) => [...t].reduce((s, c) => s + (/[,.:;il/ ]/.test(c) ? 0.278 : /[mMWÄÖÜ]/.test(c) ? 0.8 : /[A-Z]/.test(c) ? 0.68 : 0.546), 0);
function pdfDatei(o) {
  let d = "%PDF-1.5\n"; const pos = [];
  o.forEach((x, i) => { pos.push(Buffer.byteLength(d, "latin1")); d += `${i + 1} 0 obj\n${x}\nendobj\n`; });
  const x = Buffer.byteLength(d, "latin1");
  d += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n${pos.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer<</Size ${o.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(d, "latin1"));
}
// JPEG in eine PDF-Seite packen (so kommen Scans vom Kopierer)
export function scanPdf(jpeg, b, h, papier = [420, 297]) {
  const P = papier.map((x) => (x / 25.4 * 72).toFixed(2)), inhalt = `q ${P[0]} 0 0 ${P[1]} 0 0 cm /I Do Q\n`;
  return pdfDatei(["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${P.join(" ")}]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>`,
    `<</Length ${inhalt.length}>>stream\n${inhalt}endstream`,
    `<</Type/XObject/Subtype/Image/Width ${b}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>stream\n${Buffer.from(jpeg).toString("latin1")}\nendstream`]);
}

// --- Ausgabe als DWG in Millimetern: Türen als Block, Maße als echte Bemaßung wäre AutoCAD-Sache, hier Linien ---
export async function dwg(z, { einheit = 1000, ohneEinheit = false, allesLayer0 = false } = {}) {
  const A = await import("@node-projects/acad-ts"), doc = new A.CadDocument();
  doc.header.version = A.ACadVersion.AC1024; doc.header.insUnits = ohneEinheit ? A.UnitsType.Unitless : A.UnitsType.Millimeters;
  const L = new Map(), ly = (n) => { if (allesLayer0) n = "0"; if (n === "0") return [...doc.layers].find((l) => l.name === "0"); if (!L.has(n)) { const l = new A.Layer(n); l.color = new A.Color(7); doc.layers.add(l); L.set(n, l); } return L.get(n); };
  const P = (p) => new A.XYZ(p[0] * einheit, p[1] * einheit, 0), rein = (e, n, ziel = doc.modelSpace) => { e.layer = ly(n); ziel.entities.add(e); };
  for (const l of z.linien) { const e = new A.Line(); e.startPoint = P(l.a); e.endPoint = P(l.b); rein(e, l.layer); }
  const block = new A.BlockRecord("TUERBOGEN"); doc.blockRecords.add(block);
  const bogen = new A.Arc(new A.XYZ(0, 0, 0), 1, 0, Math.PI / 2); block.entities.add(bogen);
  for (const b of z.boegen) { const i = new A.Insert(block); i.insertPoint = P(b.m); i.xScale = i.yScale = b.r * einheit; i.zScale = 1; i.rotation = b.w1; rein(i, b.layer); }
  for (const t of z.texte) { const e = new A.TextEntity(t.text); e.height = t.h * einheit; e.rotation = t.winkel; const b = t.text.length * t.h * 0.3, c = Math.cos(t.winkel), s = Math.sin(t.winkel); e.insertPoint = P([t.x - b * c + t.h / 2 * s, t.y - b * s - t.h / 2 * c]); rein(e, t.layer); }
  return new Uint8Array(A.DwgWriter.writeToBuffer(doc));
}

// --- Einfaches Bild für Tests: Linien und Bögen als schwarze Pixel, leicht gedreht und verrauscht, ohne Texte ---
export function bild(z, { pxJeMeter = 79, grad = 0.8, rauschen = 14, dick = 3 } = {}) {
  const b = Math.round(16.5 * pxJeMeter), h = Math.round(15.5 * pxJeMeter), d = new Uint8ClampedArray(b * h * 4); let saat = 7;
  const zufall = () => (saat = (saat * 16807) % 2147483647) / 2147483647, w = (grad * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w);
  for (let i = 0; i < b * h; i++) { const v = 238 - zufall() * rauschen - 20 * ((i % b) / b); d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = v; d[4 * i + 3] = 255; }
  const punkt = (x, y, r) => { const px = (x + 2) * pxJeMeter, py = h - (y + 4.7) * pxJeMeter, qx = c * (px - b / 2) - s * (py - h / 2) + b / 2, qy = s * (px - b / 2) + c * (py - h / 2) + h / 2;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = Math.round(qx + i / 1.5), Y = Math.round(qy + j / 1.5); if (X >= 0 && Y >= 0 && X < b && Y < h) { const v = 30 + zufall() * 40, k = 4 * (Y * b + X); d[k] = d[k + 1] = d[k + 2] = v; } } };
  for (const l of z.linien) { const n = Math.ceil(Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) * pxJeMeter * 1.5); for (let i = 0; i <= n; i++) punkt(l.a[0] + ((l.b[0] - l.a[0]) * i) / n, l.a[1] + ((l.b[1] - l.a[1]) * i) / n, l.lw > 0.3 ? dick - 1 : dick - 2); }
  for (const o of z.boegen) for (let i = 0; i <= 120; i++) { const u = o.w1 + ((o.w2 - o.w1) * i) / 120; punkt(o.m[0] + o.r * Math.cos(u), o.m[1] + o.r * Math.sin(u), dick - 2); }
  return { data: d, width: b, height: h };
}

if (process.argv[1] && import.meta.url.endsWith("/" + process.argv[1].split("/").pop())) {
  const fs = await import("node:fs"), { createRequire } = await import("node:module");
  const ziel = new URL("../../public/cad/beispiel/", import.meta.url); fs.mkdirSync(ziel, { recursive: true });
  const schreibe = (n, x) => { fs.writeFileSync(new URL(n, ziel), x); console.log(n, x.length); };
  schreibe("beispiel-eg.dwg", await dwg(zeichnen(haus("EG"))));
  schreibe("beispiel-og.pdf", pdf(zeichnen(haus("OG"), { gefuellt: true }), { massstab: 100 }));
  const { chromium } = createRequire(import.meta.url)("playwright"), br = await chromium.launch(), s = await br.newPage({ viewport: { width: 2480, height: 1754 } });
  const vek = pdf(zeichnen(haus("EG"), { gefuellt: true }), { massstab: 100 });
  // Vektor-PDF rendern, drehen, vergilben: sieht aus wie vom Kopierer
  await s.route("http://x/**", (r) => { const p = new URL(r.request().url()).pathname; r.fulfill(p === "/" ? { contentType: "text/html", body: "<canvas></canvas>" } : { contentType: "text/javascript", body: fs.readFileSync(new URL("../../node_modules/pdfjs-dist/build" + p, import.meta.url)) }); });
  await s.goto("http://x/");
  const jpg = await s.evaluate(async (b64) => {
    const p = await import("http://x/pdf.min.mjs"); p.GlobalWorkerOptions.workerSrc = "http://x/pdf.worker.min.mjs";
    const seite = await (await p.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise).getPage(1), v = seite.getViewport({ scale: 150 / 72 });
    const a = document.createElement("canvas"); a.width = v.width; a.height = v.height; await seite.render({ canvasContext: a.getContext("2d"), viewport: v }).promise;
    const c = document.querySelector("canvas"); c.width = a.width; c.height = a.height; const x = c.getContext("2d"); x.fillStyle = "#efece2"; x.fillRect(0, 0, c.width, c.height);
    x.translate(c.width / 2, c.height / 2); x.rotate(0.013); x.globalCompositeOperation = "multiply"; x.drawImage(a, -a.width / 2, -a.height / 2);
    const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { const r = (Math.random() - 0.5) * 22; d.data[i] += r; d.data[i + 1] += r; d.data[i + 2] += r; } x.putImageData(d, 0, 0);
    return { b: c.width, h: c.height, d: c.toDataURL("image/jpeg", 0.6).split(",")[1] };
  }, Buffer.from(vek).toString("base64"));
  await br.close();
  schreibe("beispiel-eg-scan.pdf", scanPdf(Buffer.from(jpg.d, "base64"), jpg.b, jpg.h));
}
