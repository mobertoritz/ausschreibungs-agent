// =====================================================================
//  Kleiner PDF-Schreiber ohne Fremdbibliothek (für Angebote und Rechnungen)
//  Schriften: Helvetica und Helvetica-Bold (in jedem PDF-Programm vorhanden),
//  Zeichensatz WinAnsi (deckt ä ö ü ß € § – „ “ ab). Maße in Punkt, A4 hochkant.
//  Breitentabellen aus den Adobe-Metriken (AFM) der Standardschriften.
// =====================================================================

const BREITE = {
  F1: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,0,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
  F2: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,0,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556],
};
export const A4 = { b: 595.28, h: 841.89 };
export const mm = (x) => x * 72 / 25.4;

// Unicode → WinAnsi (cp1252)
const CP = { 0x20ac: 128, 0x201a: 130, 0x0192: 131, 0x201e: 132, 0x2026: 133, 0x2020: 134, 0x2021: 135, 0x02c6: 136, 0x2030: 137,
  0x0160: 138, 0x2039: 139, 0x0152: 140, 0x017d: 142, 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149,
  0x2013: 150, 0x2014: 151, 0x02dc: 152, 0x2122: 153, 0x0161: 154, 0x203a: 155, 0x0153: 156, 0x017e: 158, 0x0178: 159 };
export function codes(t) {
  const out = [];
  for (const ch of String(t ?? "").normalize("NFC")) {
    const u = ch.codePointAt(0);
    if (u === 9 || u === 0xa0) out.push(32);
    else if (u >= 32 && u < 127) out.push(u);
    else if (u >= 160 && u <= 255) out.push(u);
    else if (CP[u]) out.push(CP[u]);
    else if (u === 0x2212 || u === 0x2010 || u === 0x2011) out.push(45);
    else if (u >= 32) out.push(63); // ?
  }
  return out;
}
export function breite(t, groesse = 10, fett = false) {
  const w = BREITE[fett ? "F2" : "F1"];
  return codes(t).reduce((s, c) => s + (w[c - 32] || 556), 0) * groesse / 1000;
}
// Text in Zeilen umbrechen (Absätze mit \n bleiben erhalten)
export function umbrechen(t, maxBreite, groesse = 10, fett = false) {
  const zeilen = [];
  for (const absatz of String(t ?? "").replace(/\r/g, "").split("\n")) {
    let z = "";
    for (const wort of absatz.split(/ +/)) {
      const probe = z ? z + " " + wort : wort;
      if (breite(probe, groesse, fett) <= maxBreite || !z) {
        if (breite(probe, groesse, fett) > maxBreite && !z) { // überlanges Wort hart teilen
          let rest = wort;
          while (breite(rest, groesse, fett) > maxBreite) {
            let n = rest.length; while (n > 1 && breite(rest.slice(0, n), groesse, fett) > maxBreite) n--;
            zeilen.push(rest.slice(0, n)); rest = rest.slice(n);
          }
          z = rest;
        } else z = probe;
      } else { zeilen.push(z); z = wort; }
    }
    zeilen.push(z);
  }
  return zeilen;
}

const farbe = (hex) => {
  const h = String(hex || "#000000").replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)];
  return v.map((x) => (parseInt(x, 16) / 255).toFixed(3)).join(" ");
};
const zahl = (n) => (Math.round(n * 100) / 100).toString();
const pdfText = (t) => codes(t).map((c) => c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c)
  : c < 128 ? String.fromCharCode(c) : "\\" + c.toString(8).padStart(3, "0")).join("");

export class Pdf {
  constructor(meta = {}) { this.seiten = []; this.bilder = []; this.meta = meta; this.neueSeite(); }
  neueSeite() { this.s = []; this.seiten.push(this.s); return this; }
  // y von oben gemessen (bequemer für Briefe)
  text(x, y, t, { groesse = 10, fett = false, farbe: f = "#1a1a1a", rechts = false, mitte = false } = {}) {
    let xx = x;
    if (rechts) xx = x - breite(t, groesse, fett);
    else if (mitte) xx = x - breite(t, groesse, fett) / 2;
    this.s.push(`BT /${fett ? "F2" : "F1"} ${zahl(groesse)} Tf ${farbe(f)} rg ${zahl(xx)} ${zahl(A4.h - y)} Td (${pdfText(t)}) Tj ET`);
    return this;
  }
  // Formelzeichen aus der Standardschrift „Symbol“ (Φ θ Δ ε Σ η ρ), Code = Buchstabe der Symbol-Kodierung
  symbol(x, y, code, { groesse = 10, farbe: f = "#1a1a1a" } = {}) {
    this.s.push(`BT /F3 ${zahl(groesse)} Tf ${farbe(f)} rg ${zahl(x)} ${zahl(A4.h - y)} Td (${code}) Tj ET`);
    return this;
  }
  // Text um 90° gedreht (von unten nach oben lesbar), x/y = Anfang unten
  textHoch(x, y, t, { groesse = 8, fett = false, farbe: f = "#1a1a1a" } = {}) {
    this.s.push(`BT /${fett ? "F2" : "F1"} ${zahl(groesse)} Tf ${farbe(f)} rg 0 1 -1 0 ${zahl(x)} ${zahl(A4.h - y)} Tm (${pdfText(t)}) Tj ET`);
    return this;
  }
  linie(x1, y1, x2, y2, { staerke = 0.5, farbe: f = "#999999" } = {}) {
    this.s.push(`${zahl(staerke)} w ${farbe(f)} RG ${zahl(x1)} ${zahl(A4.h - y1)} m ${zahl(x2)} ${zahl(A4.h - y2)} l S`);
    return this;
  }
  rechteck(x, y, b, h, { fuellung = "#eeeeee" } = {}) {
    this.s.push(`${farbe(fuellung)} rg ${zahl(x)} ${zahl(A4.h - y - h)} ${zahl(b)} ${zahl(h)} re f`);
    return this;
  }
  rahmen(x, y, b, h, { staerke = 0.5, farbe: f = "#999999" } = {}) {
    this.s.push(`${zahl(staerke)} w ${farbe(f)} RG ${zahl(x)} ${zahl(A4.h - y - h)} ${zahl(b)} ${zahl(h)} re S`);
    return this;
  }
  // JPEG-Bild (Uint8Array) einsetzen; pxB/pxH = Bildgröße in Pixeln, x/y/b/h = Platz in Punkt (y von oben)
  bild(jpeg, pxB, pxH, x, y, b, h) {
    let n = this.bilder.findIndex((q) => q.jpeg === jpeg);
    if (n < 0) { this.bilder.push({ jpeg, pxB, pxH }); n = this.bilder.length - 1; }
    this.s.push(`q ${zahl(b)} 0 0 ${zahl(h)} ${zahl(x)} ${zahl(A4.h - y - h)} cm /Im${n + 1} Do Q`);
    return this;
  }
  // Gibt das fertige PDF als Uint8Array zurück
  bytes() {
    const obj = [];
    const add = (s) => { obj.push(s); return obj.length; };
    const katalog = add(null), seitenId = add(null);
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const f3 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>");
    const kinder = [];
    // Bilder: Platzhalter im Text, Binärdaten werden beim Zusammensetzen eingefügt
    const binaer = {};
    const bildIds = this.bilder.map((b, i) => { const id = add(null); binaer[id] = b; return id; });
    const xo = bildIds.length ? ` /XObject << ${bildIds.map((id, i) => `/Im${i + 1} ${id} 0 R`).join(" ")} >>` : "";
    for (const s of this.seiten) {
      const inhalt = s.join("\n");
      const c = add(`<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`);
      kinder.push(add(`<< /Type /Page /Parent ${seitenId} 0 R /MediaBox [0 0 ${A4.b} ${A4.h}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >>${xo} >> /Contents ${c} 0 R >>`));
    }
    obj[katalog - 1] = `<< /Type /Catalog /Pages ${seitenId} 0 R >>`;
    obj[seitenId - 1] = `<< /Type /Pages /Kids [${kinder.map((k) => k + " 0 R").join(" ")}] /Count ${kinder.length} >>`;
    const d = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const info = add(`<< /Title (${pdfText(this.meta.titel || "")}) /Author (${pdfText(this.meta.autor || "")}) /Producer (Auftragsmanager) /CreationDate (D:${d}Z) >>`);
    const teile = []; let laenge = 0;
    const schreib = (t) => { const u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i) & 255; teile.push(u); laenge += u.length; };
    schreib("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    const pos = [];
    obj.forEach((o, i) => {
      pos.push(laenge);
      const b = binaer[i + 1];
      if (b) {
        schreib(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${b.pxB} /Height ${b.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.jpeg.length} >>\nstream\n`);
        teile.push(b.jpeg); laenge += b.jpeg.length;
        schreib("\nendstream\nendobj\n");
      } else schreib(`${i + 1} 0 obj\n${o}\nendobj\n`);
    });
    const xref = laenge;
    schreib(`xref\n0 ${obj.length + 1}\n0000000000 65535 f \n` + pos.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join(""));
    schreib(`trailer\n<< /Size ${obj.length + 1} /Root ${katalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const u = new Uint8Array(laenge); let o = 0;
    for (const t of teile) { u.set(t, o); o += t.length; }
    return u;
  }
}
