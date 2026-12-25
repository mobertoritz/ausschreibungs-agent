// =====================================================================
//  PDF-Seite lesen: Linien, Flächen, Bögen, Texte und Ebenen (Einheit: PDF-Punkt, y nach oben)
//  Baustein: pdf.js von Mozilla (Apache-2.0), von bauen.mjs nach public/cad-bausteine/ kopiert.
// =====================================================================
import { kreisDurch, abstand } from "./geometrie.js";

let lib = null;
export async function pdfBaustein() {
  if (lib) return lib;
  const imNode = typeof process !== "undefined" && process.versions && process.versions.node;
  try {
    lib = await import(imNode ? "pdfjs-dist/legacy/build/pdf.mjs" : "/cad-bausteine/pdf.min.mjs");
    if (!imNode) lib.GlobalWorkerOptions.workerSrc = "/cad-bausteine/pdf.worker.min.mjs";
  } catch (e) { throw new Error("Der PDF-Baustein konnte nicht geladen werden. Bitte Internetverbindung prüfen und noch einmal versuchen."); }
  return lib;
}
export async function pdfOeffnen(bytes) {
  const kopf = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  if (!kopf.includes("%PDF")) throw new Error("Das ist keine gültige PDF-Datei. Bitte neu exportieren.");
  const pdfjs = await pdfBaustein();
  try { return await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise; }
  catch (e) { throw new Error(e && e.name === "PasswordException" ? "Das PDF ist mit einem Passwort geschützt. Bitte ohne Passwort speichern." : "Das PDF ist beschädigt und lässt sich nicht öffnen. Bitte neu exportieren.", { cause: e }); }
}

const hex = (a) => (typeof a[0] === "string" ? a[0] : "#" + [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(a[i]))).toString(16).padStart(2, "0")).join(""));
const helligkeit = (h) => { const z = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return (z[0] * 0.3 + z[1] * 0.59 + z[2] * 0.11) / 255; };
const MAX = 400000;

export async function pdfSeiteLesen(doc, nr) {
  const { OPS } = await pdfBaustein();
  const seite = await doc.getPage(nr), v = seite.getViewport({ scale: 1 });
  const plan = { quelle: "pdf", linien: [], boegen: [], texte: [], flaechen: [], masse: [], layer: [], hinweise: [], papier: (0.0254 / 72) * (seite.userUnit || 1), breite: v.width, hoehe: v.height, bilder: 0 };
  const ops = await seite.getOperatorList();
  let ebenen = null; try { ebenen = await doc.getOptionalContentConfig(); } catch (e) { /* keine Ebenen */ }
  const mal = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const grund = mal([1, 0, 0, -1, 0, v.height], v.transform);
  let z = { m: grund, strich: "#000000", fuell: "#000000", lw: 1, dash: false }; const stapel = [], marken = [], anzahl = new Map();
  let pfad = [], start = null, akt = null;
  const pkt = (x, y) => [z.m[0] * x + z.m[2] * y + z.m[4], z.m[1] * x + z.m[3] * y + z.m[5]];
  const layer = () => { for (let i = marken.length - 1; i >= 0; i--) if (marken[i]) return marken[i]; return null; };

  const neu = (p) => { akt = { p: [p], kurven: [] }; pfad.push(akt); start = p; };
  const linieZu = (p) => { if (!akt) neu(p); else akt.p.push(p); };
  const kurve = (a, b, c, d) => {
    const q = (t) => { const s = 1 - t; return [0, 1].map((i) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i]); };
    const k = kreisDurch(a, q(0.5), d); let bogen = null;
    if (k && Math.abs(abstand(k.m, q(0.25)) - k.r) < 0.02 * k.r && Math.abs(abstand(k.m, q(0.75)) - k.r) < 0.02 * k.r) {
      const w = (p) => Math.atan2(p[1] - k.m[1], p[0] - k.m[0]), n = (x) => { while (x < 0) x += 2 * Math.PI; return x; };
      let w1 = w(a), w2 = w(d); if (n(w(q(0.5)) - w1) > n(w2 - w1)) [w1, w2] = [w2, w1];
      bogen = { m: k.m, r: k.r, w1, w2: w1 + n(w2 - w1) };
    }
    if (bogen) { akt.kurven.push(bogen); akt.p.push(null, d); } // null = Lücke, der Bogen steht extra
    else for (let i = 1; i <= 8; i++) akt.p.push(q(i / 8));
    akt.rund = (akt.rund || []).concat([1, 2, 3].map((i) => q(i / 4)), [d]);
  };
  const pfadLesen = (o, c) => {
    let i = 0;
    for (const op of o) {
      if (op === OPS.moveTo) neu(pkt(c[i++], c[i++]));
      else if (op === OPS.lineTo) linieZu(pkt(c[i++], c[i++]));
      else if (op === OPS.curveTo) { const a = akt && akt.p[akt.p.length - 1]; const b = pkt(c[i++], c[i++]), e = pkt(c[i++], c[i++]), d = pkt(c[i++], c[i++]); if (a) kurve(a, b, e, d); }
      else if (op === OPS.curveTo2) { const a = akt && akt.p[akt.p.length - 1]; const e = pkt(c[i++], c[i++]), d = pkt(c[i++], c[i++]); if (a) kurve(a, a, e, d); }
      else if (op === OPS.curveTo3) { const a = akt && akt.p[akt.p.length - 1]; const b = pkt(c[i++], c[i++]), d = pkt(c[i++], c[i++]); if (a) kurve(a, b, d, d); }
      else if (op === OPS.closePath) { if (akt) { akt.p.push(start); akt.zu = true; } }
      else if (op === OPS.rectangle) { const x = c[i++], y = c[i++], b = c[i++], h = c[i++]; neu(pkt(x, y)); akt.p.push(pkt(x + b, y), pkt(x + b, y + h), pkt(x, y + h), akt.p[0]); akt.zu = true; }
    }
  };
  const malen = (strich, fuell) => {
    const ln = layer() || "", s = Math.sqrt(Math.abs(z.m[0] * z.m[3] - z.m[1] * z.m[2])), w = z.lw * s;
    if (ln) anzahl.set(ln, (anzahl.get(ln) || 0) + pfad.length);
    for (const t of pfad) {
      const p = t.p;
      if (fuell) {
        const poly = p.filter(Boolean), hell = helligkeit(z.fuell);
        if (poly.length > 2 && plan.flaechen.length < 60000) {
          const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]), b = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
          if (Math.max(b, h) > 1.5 && Math.min(b, h) < 1.2 && !strich) { // als schmale Fläche gezeichnete Linie
            const lang = b > h; plan.linien.push({ a: lang ? [Math.min(...xs), (ys[0] + ys[2]) / 2] : [(xs[0] + xs[2]) / 2, Math.min(...ys)], b: lang ? [Math.max(...xs), (ys[0] + ys[2]) / 2] : [(xs[0] + xs[2]) / 2, Math.max(...ys)], layer: ln, farbe: z.fuell, staerke: Math.min(b, h) });
          } else if (b * h > 4) { plan.flaechen.push({ poly, dunkel: hell < 0.93, layer: ln }); if (!strich && hell < 0.93) linien(p, ln, z.fuell, 0); }
        }
      }
      if (strich && helligkeit(z.strich) < 0.97) { linien(p, ln, z.strich, w); for (const k of t.kurven) plan.boegen.push({ ...k, layer: ln, farbe: z.strich, staerke: w }); }
    }
    pfad = []; akt = null;
  };
  const linien = (p, ln, farbe, staerke) => { for (let i = 1; i < p.length && plan.linien.length < MAX; i++) if (p[i] && p[i - 1] && abstand(p[i], p[i - 1]) > 0.05) plan.linien.push({ a: p[i - 1], b: p[i], layer: ln, farbe, staerke, strich: z.dash || undefined }); };

  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i], a = ops.argsArray[i];
    switch (f) {
      case OPS.save: stapel.push({ ...z }); break;
      case OPS.restore: if (stapel.length) z = stapel.pop(); break;
      case OPS.transform: z.m = mal(z.m, a); break;
      case OPS.paintFormXObjectBegin: stapel.push({ ...z }); if (a[0]) z.m = mal(z.m, a[0]); break;
      case OPS.paintFormXObjectEnd: if (stapel.length) z = stapel.pop(); break;
      case OPS.setLineWidth: z.lw = a[0]; break;
      case OPS.setDash: z.dash = !!(a[0] && a[0].length && a[0].some((x) => x > 0)); break;
      case OPS.setStrokeRGBColor: z.strich = hex(a); break;
      case OPS.setFillRGBColor: z.fuell = hex(a); break;
      case OPS.setFillColorN: z.fuell = "#bbbbbb"; break; // Muster (Schraffur)
      case OPS.setGState: for (const [k, w] of a[0] || []) { if (k === "LW") z.lw = w; if (k === "D") z.dash = !!(w[0] && w[0].length); } break;
      case OPS.beginMarkedContentProps: { let n = null; if (a[0] === "OC" && a[1] && ebenen) { const g = ebenen.getGroup(a[1].id); n = (g && g.name) || null; } marken.push(n); break; }
      case OPS.beginMarkedContent: marken.push(null); break;
      case OPS.endMarkedContent: marken.pop(); break;
      case OPS.constructPath: pfadLesen(a[0], a[1]); break;
      case OPS.stroke: case OPS.closeStroke: if (f === OPS.closeStroke) for (const t of pfad) if (!t.zu) t.p.push(t.p[0]); malen(true, false); break;
      case OPS.fill: case OPS.eoFill: malen(false, true); break;
      case OPS.fillStroke: case OPS.eoFillStroke: case OPS.closeFillStroke: case OPS.closeEOFillStroke: malen(true, true); break;
      case OPS.endPath: pfad = []; akt = null; break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: case OPS.paintJpegXObject: {
        const e = [Math.hypot(z.m[0], z.m[1]), Math.hypot(z.m[2], z.m[3])]; if (e[0] * e[1] > 0.12 * v.width * v.height) { plan.bilder++; const breit = typeof a[1] === "number" ? a[1] : a[0] && a[0].width; if (breit) plan.bildDpi = Math.max(plan.bildDpi || 0, Math.round((breit / e[0]) * 72)); } break;
      }
    }
  }
  const tc = await seite.getTextContent(), roh = [];
  for (const t of tc.items) {
    if (!t.str || !t.str.trim()) continue;
    const m = mal(grund, t.transform), h = Math.hypot(m[2], m[3]) || t.height || 1, w = Math.atan2(m[1], m[0]);
    roh.push({ u: m[4], v: m[5], b: t.width || t.str.length * h * 0.5, h, w, text: t.str });
  }
  plan.texte = texteVerbinden(roh);
  plan.layer = [...anzahl].map(([name, n]) => ({ name, farbe: null, anzahl: n })).sort((a, b) => b.anzahl - a.anzahl);
  if (plan.linien.length >= MAX) plan.hinweise.push("Sehr große Zeichnung: es wurde nur ein Teil gelesen.");
  plan.istScan = plan.bilder > 0 && plan.linien.length < 80;
  return plan;
}
// Einzelne Textstücke einer Zeile verbinden; hochgestellte Ziffer (3,76⁵) an die Zahl hängen
export function texteVerbinden(roh) {
  const s = roh.map((t) => ({ ...t })), aus = [];
  const lage = (a, b) => { const c = Math.cos(a.w), d = Math.sin(a.w), x = b.u - a.u, y = b.v - a.v; return [x * c + y * d - a.b, -x * d + y * c]; };
  for (const t of s) {
    const p = aus[aus.length - 1];
    if (p && Math.abs(p.w - t.w) < 0.02) {
      const [dx, dy] = lage(p, t);
      if (/^\d$/.test(t.text.trim()) && t.h < p.h * 0.85 && dy > 0.12 * p.h && dy < 0.9 * p.h && dx > -0.3 * p.h && dx < 0.35 * p.h && /\d$/.test(p.text)) { p.text += /[.,]\d{2}$/.test(p.text) ? t.text.trim() : "," + t.text.trim(); p.b += dx + t.b; continue; }
      if (Math.abs(dy) < 0.25 * p.h && dx > -0.4 * p.h && dx < 0.75 * p.h && Math.abs(t.h - p.h) < 0.3 * p.h) { p.text += (dx > 0.18 * p.h && !/\s$/.test(p.text) ? " " : "") + t.text; p.b += dx + t.b; continue; }
    }
    aus.push(t);
  }
  return aus.map((t) => ({ text: t.text.replace(/\s+/g, " ").trim(), h: t.h * 0.72, winkel: t.w,
    x: t.u + (t.b / 2) * Math.cos(t.w) - t.h * 0.36 * Math.sin(t.w), y: t.v + (t.b / 2) * Math.sin(t.w) + t.h * 0.36 * Math.cos(t.w) })).filter((t) => t.text);
}
