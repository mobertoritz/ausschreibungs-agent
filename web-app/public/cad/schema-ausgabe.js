// =====================================================================
//  TGA-CAD – Strangschema als DXF und PDF
//  Eingabe sind die Zeichenteile aus schemaZeichnen() (mm auf dem Blatt).
// =====================================================================
const r3 = (v) => Math.round(v * 1000) / 1000;
const LT = { voll: "CONTINUOUS", strich: "STRICH", strichpunkt: "STRICHPUNKT" };

// --- Text → Bytes in Windows-1252 (DXF) ---
const CP = { 0x20ac: 128, 0x201a: 130, 0x201e: 132, 0x2026: 133, 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2013: 150, 0x2014: 151, 0x2212: 45 };
const bytes = (t) => Uint8Array.from([...t].map((c) => { const u = c.codePointAt(0); return u < 128 || (u >= 160 && u <= 255) ? u : CP[u] || 63; }));

// DXF R12, Einheit mm. Strichstärken stehen als Breite an den Linienzügen, damit sie in jedem Programm ankommen.
export function schemaDxfText(bild, layer) {
  const Z = [], g = (c, w) => Z.push(String(c), String(w).replace(/[\r\n]+/g, " "));
  const benutzt = new Set(bild.teile.map((f) => f.layer)), L = new Map(layer.map((l) => [l.id, l])), name = (id) => (L.get(id) || { name: "0" }).name;
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$DWGCODEPAGE"); g(3, "ANSI_1252"); g(9, "$INSUNITS"); g(70, 4);
  g(9, "$EXTMIN"); g(10, 0); g(20, 0); g(30, 0); g(9, "$EXTMAX"); g(10, r3(bild.breite)); g(20, r3(bild.hoehe)); g(30, 0); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES");
  g(0, "TABLE"); g(2, "LTYPE"); g(70, 3);
  for (const [n, t, m] of [["CONTINUOUS", "Volllinie", []], ["STRICH", "__ __ __", [2.4, -1.2]], ["STRICHPUNKT", "__ . __ .", [4, -1, 0.6, -1]]]) {
    g(0, "LTYPE"); g(2, n); g(70, 0); g(3, t); g(72, 65); g(73, m.length); g(40, r3(m.reduce((s, v) => s + Math.abs(v), 0))); for (const v of m) g(49, v);
  }
  g(0, "ENDTAB");
  const ll = layer.filter((l) => benutzt.has(l.id));
  g(0, "TABLE"); g(2, "LAYER"); g(70, ll.length + 1); g(0, "LAYER"); g(2, "0"); g(70, 0); g(62, 7); g(6, "CONTINUOUS");
  for (const l of ll) { g(0, "LAYER"); g(2, l.name); g(70, 0); g(62, l.aci || 7); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "STYLE"); g(70, 1); g(0, "STYLE"); g(2, "STANDARD"); g(70, 0); g(40, 0); g(41, 1); g(50, 0); g(71, 0); g(42, 2.5); g(3, "arial.ttf"); g(4, ""); g(0, "ENDTAB");
  g(0, "ENDSEC"); g(0, "SECTION"); g(2, "ENTITIES");
  for (const f of bild.teile) {
    const e = name(f.layer), kopf = (t) => { g(0, t); g(8, e); if (f.warnung || f.fehler) g(62, 1); };
    if (f.t === "l" && LT[f.s] && f.s !== "voll") { // gestrichelt als einfache Linien: Breite und Linienart zusammen zeigen viele Programme nicht
      for (let i = 2; i < f.p.length; i += 2) { kopf("LINE"); g(6, LT[f.s]); g(10, r3(f.p[i - 2])); g(20, r3(f.p[i - 1])); g(30, 0); g(11, r3(f.p[i])); g(21, r3(f.p[i + 1])); g(31, 0); }
    } else if (f.t === "l") {
      kopf("POLYLINE"); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, f.zu ? 1 : 0); g(40, f.b); g(41, f.b);
      for (let i = 0; i < f.p.length; i += 2) { g(0, "VERTEX"); g(8, e); g(10, r3(f.p[i])); g(20, r3(f.p[i + 1])); g(30, 0); }
      g(0, "SEQEND"); g(8, e);
      if (f.voll === true) { // gefüllt: 3 oder 4 Ecken (SOLID vertauscht die letzten beiden)
        const q = []; for (let i = 0; i < f.p.length; i += 2) q.push([f.p[i], f.p[i + 1]]);
        const s = q.length > 3 ? [q[0], q[1], q[3], q[2]] : [q[0], q[1], q[2], q[2]];
        kopf("SOLID"); s.forEach((p, i) => { g(10 + i, r3(p[0])); g(20 + i, r3(p[1])); g(30 + i, 0); });
      }
    } else if (f.t === "k") { kopf("CIRCLE"); g(10, r3(f.x)); g(20, r3(f.y)); g(30, 0); g(40, r3(f.r)); }
    else {
      kopf("TEXT"); g(10, r3(f.x)); g(20, r3(f.y)); g(30, 0); g(40, f.h); g(1, f.text); if (f.dreh) g(50, f.dreh); g(7, "STANDARD");
      const a = { l: 0, m: 1, r: 2 }[f.anker]; if (a) { g(72, a); g(11, r3(f.x)); g(21, r3(f.y)); g(31, 0); }
    }
  }
  g(0, "ENDSEC"); g(0, "EOF");
  return Z.join("\r\n") + "\r\n";
}
export const schemaDxf = (bild, layer) => bytes(schemaDxfText(bild, layer));

// --- PDF: ein Blatt, möglichst in Originalgröße. schrift = { codes, breite } aus src/pdf.js ---
const FORMATE = [["A4", 210, 297], ["A3", 297, 420], ["A2", 420, 594], ["A1", 594, 841], ["A0", 841, 1189]];
export function blattWahl(b, h, rand = 10, fuss = 8) {
  for (const [name, x, y] of FORMATE) {
    const passt = [[x, y], [y, x]].map(([B, H]) => ({ name, b: B, h: H, m: Math.min(1, (B - 2 * rand) / b, (H - 2 * rand - fuss) / h) })).sort((p, q) => q.m - p.m)[0];
    if (passt.m >= 0.8 || name === "A0") return passt;
  }
}
export function schemaPdf(bild, layer, projekt, schrift) {
  const rand = 10, fuss = 8, B = blattWahl(bild.breite, bild.hoehe, rand, fuss), mm = 72 / 25.4, L = new Map(layer.map((l) => [l.id, l])), n = (v) => String(Math.round(v * 1000) / 1000);
  const farbe = (f) => { const h = f.warnung || f.fehler ? "#dc2626" : (L.get(f.layer) || { farbe: "#111827" }).farbe; return [1, 3, 5].map((i) => n(parseInt(h.slice(i, i + 2), 16) / 255)).join(" "); };
  const x0 = Math.max(rand, (B.b - bild.breite * B.m) / 2), y0 = rand + fuss + Math.max(0, (B.h - 2 * rand - fuss - bild.hoehe * B.m) / 2), s = [];
  const T = (t) => schrift.codes(t).map((c) => (c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 128 ? String.fromCharCode(c) : "\\" + c.toString(8).padStart(3, "0"))).join("");
  const text = (x, y, t, h, f, { anker = "l", dreh = 0, fett = false } = {}) => {
    const g = h * 1.38, w = schrift.breite(t, g, fett) * { l: 0, m: 0.5, r: 1 }[anker], a = (dreh * Math.PI) / 180, c = Math.cos(a), i = Math.sin(a);
    s.push(`BT /${fett ? "F2" : "F1"} ${n(g)} Tf ${f} rg ${n(c)} ${n(i)} ${n(-i)} ${n(c)} ${n(x - w * c)} ${n(y - w * i)} Tm (${T(t)}) Tj ET`);
  };
  s.push(`q ${n(mm)} 0 0 ${n(mm)} 0 0 cm q ${n(B.m)} 0 0 ${n(B.m)} ${n(x0)} ${n(y0)} cm 1 J 1 j`);
  for (const f of bild.teile) {
    const c = farbe(f);
    if (f.t === "t") { text(f.x, f.y, f.text, f.h, c, f); continue; }
    const fuell = f.voll === "weiss" ? "1 1 1 rg" : f.voll ? c + " rg" : "", ende = f.voll ? "B" : "S";
    s.push(`${n(f.b)} w ${c} RG ${fuell} [${{ strich: "2.4 1.2", strichpunkt: "4 1 0.6 1" }[f.s] || ""}] 0 d`);
    if (f.t === "k") {
      const k = 0.5523 * f.r, { x, y, r } = f;
      s.push(`${n(x + r)} ${n(y)} m ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} c ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} c ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} c ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} c h ${ende}`);
    } else {
      let d = ""; for (let i = 0; i < f.p.length; i += 2) d += `${n(f.p[i])} ${n(f.p[i + 1])} ${i ? "l" : "m"} `;
      s.push(d + (f.zu ? "h " : "") + ende);
    }
  }
  s.push("Q");
  const k = projekt.plankopf || {}, links = [k.bauvorhaben || projekt.name, k.bauherr && "Bauherr: " + k.bauherr, k.nummer && "Plan " + k.nummer].filter(Boolean).join("   ·   ");
  s.push(`0.13 w 0.6 0.64 0.7 RG [] 0 d ${rand} ${rand + 5} m ${n(B.b - rand)} ${rand + 5} l S`);
  text(rand, rand + 1.5, links, 2, "0.2 0.25 0.32"); text(B.b - rand, rand + 1.5, `Schema ohne Maßstab   ·   ${B.name}${k.datum ? "   ·   " + k.datum : ""}`, 2, "0.2 0.25 0.32", { anker: "r" });
  s.push("Q");
  const inhalt = s.join("\n"), font = (f) => `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`;
  const obj = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [5 0 R] /Count 1 >>", font("Helvetica"), font("Helvetica-Bold"),
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(B.b * mm)} ${n(B.h * mm)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>`,
    `<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`, `<< /Title (${T("Strangschema Abwasser")}) /Producer (Auftragsmanager) >>`];
  let aus = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const pos = [];
  obj.forEach((o, i) => { pos.push(aus.length); aus += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = aus.length;
  aus += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(aus, (c) => c.charCodeAt(0) & 255);
}
