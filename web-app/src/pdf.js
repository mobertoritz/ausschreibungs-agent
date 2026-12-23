// =====================================================================
//  Kleiner PDF-Schreiber ohne Fremdbibliothek (für Angebote und Rechnungen)
//  Schriften: Helvetica und Helvetica-Bold (in jedem PDF-Programm vorhanden),
//  Zeichensatz WinAnsi (deckt ä ö ü ß € § – „ “ ab). Maße in Punkt, A4 hochkant.
//  Breitentabellen: public/cad/schrift.js
// =====================================================================

import { codes, breite } from "../public/cad/schrift.js";
export { codes, breite };

export const A4 = { b: 595.28, h: 841.89 };
export const mm = (x) => x * 72 / 25.4;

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
