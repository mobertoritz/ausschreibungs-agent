// =====================================================================
//  QR-Code-Erzeuger (ISO/IEC 18004), eigene kleine Umsetzung ohne Fremdpaket.
//  Nur Byte-Modus (UTF-8), Fehlerkorrektur L/M/Q/H, Versionen 1–40, Maske nach Strafpunkten.
//  Aufbau nach dem bekannten Verfahren (Reed-Solomon über GF(256), Polynom 0x11D).
//  Verwendet für den GiroCode (EPC-QR) auf Rechnungen: src/beleg-pdf.js
// =====================================================================

const STUFE = { L: [0, 1], M: [1, 0], Q: [2, 3], H: [3, 2] }; // [Tabellen-Index, Formatbits]
const ECC_JE_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const BLOECKE = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

const bit = (x, i) => ((x >>> i) & 1) !== 0;

function rohModule(ver) {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}
const datenWorte = (ver, e) => Math.floor(rohModule(ver) / 8) - ECC_JE_BLOCK[e][ver] * BLOECKE[e][ver];

// --- Reed-Solomon ---
function gfMal(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function rsTeiler(grad) {
  const r = new Array(grad).fill(0);
  r[grad - 1] = 1;
  let wurzel = 1;
  for (let i = 0; i < grad; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = gfMal(r[j], wurzel);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    wurzel = gfMal(wurzel, 0x02);
  }
  return r;
}
function rsRest(daten, teiler) {
  const r = teiler.map(() => 0);
  for (const b of daten) {
    const f = b ^ r.shift();
    r.push(0);
    teiler.forEach((c, i) => (r[i] ^= gfMal(c, f)));
  }
  return r;
}

function mitEccVerschraenkt(daten, ver, e) {
  const nBl = BLOECKE[e][ver], eccLen = ECC_JE_BLOCK[e][ver];
  const roh = Math.floor(rohModule(ver) / 8);
  const nKurz = nBl - (roh % nBl), kurzLen = Math.floor(roh / nBl);
  const teiler = rsTeiler(eccLen);
  const bloecke = [];
  for (let i = 0, k = 0; i < nBl; i++) {
    const d = daten.slice(k, k + kurzLen - eccLen + (i < nKurz ? 0 : 1));
    k += d.length;
    const ecc = rsRest(d, teiler);
    if (i < nKurz) d.push(0);
    bloecke.push(d.concat(ecc));
  }
  const aus = [];
  for (let i = 0; i < bloecke[0].length; i++) {
    bloecke.forEach((b, j) => { if (i !== kurzLen - eccLen || j >= nKurz) aus.push(b[i]); });
  }
  return aus;
}

function ausrichtung(ver, groesse) {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const schritt = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const r = [6];
  for (let p = groesse - 7; r.length < n; p -= schritt) r.splice(1, 0, p);
  return r;
}

/** Erzeugt einen QR-Code. Rückgabe: { groesse, version, module: boolean[y][x] } */
export function qrCode(text, { stufe = "M", minVersion = 1 } = {}) {
  const [e, formatBits] = STUFE[stufe] || STUFE.M;
  const bytes = [...new TextEncoder().encode(String(text))];
  let ver = minVersion;
  for (; ; ver++) {
    if (ver > 40) throw new Error("Text zu lang für einen QR-Code");
    const bits = 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8;
    if (bits <= datenWorte(ver, e) * 8) break;
  }
  // Bitfolge: Modus Byte (0100), Länge, Daten, Abschluss, Füllbytes
  const bb = [];
  const schreib = (wert, n) => { for (let i = n - 1; i >= 0; i--) bb.push((wert >>> i) & 1); };
  schreib(4, 4);
  schreib(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) schreib(b, 8);
  const kap = datenWorte(ver, e) * 8;
  schreib(0, Math.min(4, kap - bb.length));
  schreib(0, (8 - (bb.length % 8)) % 8);
  for (let f = 0xec; bb.length < kap; f ^= 0xec ^ 0x11) schreib(f, 8);
  const worte = [];
  for (let i = 0; i < bb.length; i += 8) worte.push(bb.slice(i, i + 8).reduce((s, x) => (s << 1) | x, 0));
  const alle = mitEccVerschraenkt(worte, ver, e);

  const g = ver * 4 + 17;
  const mod = Array.from({ length: g }, () => new Array(g).fill(false));
  const fest = Array.from({ length: g }, () => new Array(g).fill(false));
  const setze = (x, y, dunkel) => { mod[y][x] = dunkel; fest[y][x] = true; };

  // Feste Muster
  for (let i = 0; i < g; i++) { setze(6, i, i % 2 === 0); setze(i, 6, i % 2 === 0); }
  const finder = (x, y) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < g && yy >= 0 && yy < g) setze(xx, yy, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(g - 4, 3); finder(3, g - 4);
  const ap = ausrichtung(ver, g);
  for (let i = 0; i < ap.length; i++) for (let j = 0; j < ap.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setze(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const format = (maske) => {
    const d = (formatBits << 3) | maske;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setze(8, i, bit(b, i));
    setze(8, 7, bit(b, 6)); setze(8, 8, bit(b, 7)); setze(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) setze(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) setze(g - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) setze(8, g - 15 + i, bit(b, i));
    setze(8, g - 8, true);
  };
  format(0);
  if (ver >= 7) {
    let r = ver;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) { const a = g - 11 + (i % 3), c = Math.floor(i / 3); setze(a, c, bit(b, i)); setze(c, a, bit(b, i)); }
  }

  // Daten im Zickzack von unten rechts
  let k = 0;
  for (let rechts = g - 1; rechts >= 1; rechts -= 2) {
    if (rechts === 6) rechts = 5;
    for (let v = 0; v < g; v++) for (let j = 0; j < 2; j++) {
      const x = rechts - j, hoch = ((rechts + 1) & 2) === 0, y = hoch ? g - 1 - v : v;
      if (!fest[y][x] && k < alle.length * 8) { mod[y][x] = bit(alle[k >>> 3], 7 - (k & 7)); k++; }
    }
  }

  const MASKEN = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const maskiere = (m) => { for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) if (!fest[y][x] && MASKEN[m](x, y)) mod[y][x] = !mod[y][x]; };
  let beste = 0, minStrafe = Infinity;
  for (let m = 0; m < 8; m++) {
    maskiere(m); format(m);
    const s = strafe(mod, g);
    if (s < minStrafe) { minStrafe = s; beste = m; }
    maskiere(m); // zurück (XOR)
  }
  maskiere(beste); format(beste);
  return { groesse: g, version: ver, module: mod };
}

// Strafpunkte (vereinfachte Regeln 1–4 der Norm): lange Reihen, 2×2-Blöcke, Finder-ähnliche Muster, Dunkelanteil
function strafe(mod, g) {
  let s = 0, dunkel = 0;
  const reihe = (lesen) => {
    let lauf = 1, z = "";
    for (let i = 0; i < g; i++) {
      const v = lesen(i);
      z += v ? "1" : "0";
      if (i > 0 && v === lesen(i - 1)) { lauf++; if (lauf === 5) s += 3; else if (lauf > 5) s++; } else lauf = 1;
    }
    s += 40 * ((z.match(/(?=10111010000)/g) || []).length + (z.match(/(?=00001011101)/g) || []).length);
  };
  for (let y = 0; y < g; y++) {
    reihe((x) => mod[y][x]);
    reihe((x) => mod[x][y]);
    for (let x = 0; x < g; x++) {
      if (mod[y][x]) dunkel++;
      if (x < g - 1 && y < g - 1 && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) s += 3;
    }
  }
  s += 10 * Math.floor(Math.abs(dunkel * 20 - g * g * 10) / (g * g));
  return s;
}

// ---------------------------------------------------------------------
//  GiroCode / EPC-QR (European Payments Council, Version 002, UTF-8, SEPA-Überweisung)
// ---------------------------------------------------------------------
export function epcText({ name, iban, bic = "", betrag, zweck = "" }) {
  const i = String(iban || "").replace(/\s+/g, "").toUpperCase();
  if (!i) throw new Error("IBAN fehlt");
  const n = String(name || "").replace(/[\r\n]+/g, " ").trim().slice(0, 70);
  if (!n) throw new Error("Name des Kontoinhabers fehlt");
  const b = Math.round((Number(betrag) || 0) * 100) / 100;
  const zeilen = ["BCD", "002", "1", "SCT", String(bic || "").replace(/\s+/g, "").toUpperCase(), n, i,
    b > 0 && b <= 999999999.99 ? "EUR" + b.toFixed(2) : "", "", "", String(zweck || "").replace(/[\r\n]+/g, " ").slice(0, 140)];
  return zeilen.join("\n");
}
