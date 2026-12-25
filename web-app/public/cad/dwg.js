// =====================================================================
//  DWG und DXF lesen und schreiben (im Browser, ohne Server)
//  Baustein: @node-projects/acad-ts (MIT-Lizenz, Portierung von ACadSharp).
//  bauen.mjs kopiert ihn nach public/cad-bausteine/. Geladen wird er erst bei Bedarf.
//
//    dwgLesen(bytes)          → Plan in Zeichnungseinheiten (siehe einlesen/plan.js)
//    dxfZuDwg(text | bytes)   → Uint8Array (DWG, Format AutoCAD 2010)
//    planZuDwg(plan, geb, { format: "dwg" | "dxf" }) → Uint8Array, 1 Einheit = 1 mm
// =====================================================================
import { grenzen, kreisDurch } from "./einlesen/geometrie.js";
import { wandUmriss, wandRichtung, innenpunkt, de } from "./einlesen/erkennen.js";

let lib = null;
export async function cadBaustein() {
  if (lib) return lib;
  const imNode = typeof process !== "undefined" && process.versions && process.versions.node;
  try { lib = await import(imNode ? "@node-projects/acad-ts" : "/cad-bausteine/acad-ts.js"); }
  catch (e) { throw new Error("Der DWG-Baustein konnte nicht geladen werden. Bitte Internetverbindung prüfen und noch einmal versuchen."); }
  return lib;
}
const bytesVon = (x) => (x instanceof Uint8Array ? x : new Uint8Array(x));
const text7 = (b) => String.fromCharCode(...b.subarray(0, 6));
export const DWG_JAHR = { AC1009: "R12", AC1012: "R13", AC1014: "R14", AC1015: "2000", AC1018: "2004", AC1021: "2007", AC1024: "2010", AC1027: "2013", AC1032: "2018" };

// --- Lesen -------------------------------------------------------------------
export async function dwgLesen(roh, name = "") {
  const b = bytesVon(roh);
  if (b.length < 100) throw new Error("Die Datei ist leer oder abgeschnitten.");
  const kopf = text7(b), istDwg = /^AC1\d{3}/.test(kopf);
  if (/\.dwg$/i.test(name) && !istDwg) throw new Error("Das ist keine gültige DWG-Datei (der Dateikopf fehlt). Bitte neu exportieren.");
  if (istDwg && !DWG_JAHR[kopf]) throw new Error(`Diese DWG-Version (${kopf}) wird nicht unterstützt. Bitte in AutoCAD als „AutoCAD 2018“ oder älter speichern.`);
  const A = await cadBaustein(), meldungen = [];
  const notiz = (_, e) => { if (e && e.message && meldungen.length < 200) meldungen.push(String(e.message)); };
  let doc;
  try {
    if (istDwg) doc = A.DwgReader.readFromStream(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), notiz);
    else {
      const anfang = new TextDecoder("latin1").decode(b.subarray(0, 4000));
      if (!/^\s*(0\s*[\r\n]+\s*SECTION|999)|AutoCAD Binary DXF/i.test(anfang)) throw new Error("kein DXF");
      doc = A.DxfReader.readFromStream(b, notiz);
    }
  } catch (e) { throw new Error(`Die ${istDwg ? "DWG" : "DXF"}-Datei ist beschädigt oder nicht lesbar. Tipp: in AutoCAD öffnen, „Prüfung“ (_AUDIT) ausführen und neu speichern.`, { cause: e }); }
  const plan = dokumentZuPlan(doc, A);
  plan.format = istDwg ? `DWG ${DWG_JAHR[kopf]}` : "DXF";
  if (!plan.linien.length) throw new Error(plan.fremd ? "Die Zeichnung enthält nur Architektur-Objekte (AutoCAD Architecture, Allplan …), die sich nicht direkt lesen lassen. Bitte dort mit „_-EXPORTTOAUTOCAD“ speichern oder als PDF ausgeben." : "In der Datei sind keine Linien im Modellbereich. Ist der Plan nur als Bild oder externe Referenz eingefügt?");
  if (plan.fremd) plan.hinweise.push(`${plan.fremd} Architektur- oder Fremdobjekte konnten nicht gelesen werden. Fehlen Wände, die Datei mit „_-EXPORTTOAUTOCAD“ neu speichern.`);
  return plan;
}

const EINHEIT = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 14: 0.1 }; // $INSUNITS → Meter
const hex = (rgb) => "#" + rgb.map((z) => Math.max(0, Math.min(255, z | 0)).toString(16).padStart(2, "0")).join("");
const MAX = 400000;

function dokumentZuPlan(doc, A) {
  const plan = { quelle: "dwg", linien: [], boegen: [], texte: [], flaechen: [], masse: [], layer: [], hinweise: [], fremd: 0, fehlt: [] };
  const layer = new Map();
  for (const l of doc.layers || []) layer.set(l.name, { name: l.name, aus: l.isOn === false || !!(Number(l.layerFlags) & 1), farbe: farbe(l.color), staerke: staerke(l.lineWeight), linie: (l.lineType && l.lineType.name) || "", anzahl: 0 });
  function farbe(c) { try { return c && !c.isByLayer && !c.isByBlock ? hex(c.getRgb()) : null; } catch (e) { return null; } }
  function staerke(w) { const n = Number(w); return n > 0 ? n / 100 : 0; }

  // m = [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f
  const mal = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const kette = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const kopie = (n) => (n && n.z < -0.5 ? [-1, 0, 0, 1, 0, 0] : null); // gespiegelt gezeichnet

  function gehe(liste, m, elternLayer, tiefe) {
    for (const e of liste || []) {
      if (plan.linien.length > MAX) return;
      if (!e || e.isInvisible) continue;
      let ln = (e.layer && e.layer.name) || "0"; if (ln === "0" && elternLayer) ln = elternLayer;
      const l = layer.get(ln) || { name: ln, anzahl: 0 }; if (!layer.has(ln)) layer.set(ln, l);
      if (l.aus) continue;
      const lt = (e.lineType && e.lineType.name) || "", art = /^bylayer$|^byblock$|^$/i.test(lt) ? l.linie || "" : lt;
      const eig = { layer: ln, strich: /dash|hidden|strich|verdeckt|dot|center|phantom|divide|border/i.test(art) || undefined, farbe: farbe(e.color) || l.farbe, staerke: staerke(e.lineWeight) || l.staerke };
      const strecke = (p, q) => { if (p[0] !== q[0] || p[1] !== q[1]) { if ([...p, ...q].every(Number.isFinite)) { plan.linien.push({ a: p, b: q, ...eig }); l.anzahl++; } } };
      const zug = (pts, zu) => { for (let i = 1; i < pts.length; i++) strecke(pts[i - 1], pts[i]); if (zu && pts.length > 2) strecke(pts[pts.length - 1], pts[0]); };
      const bogen = (mm, c, r, w1, w2) => {
        let d = w2 - w1; while (d <= 1e-9) d += 2 * Math.PI;
        const p = (w) => mal(mm, c.x + r * Math.cos(w), c.y + r * Math.sin(w)), s = p(w1), h = p(w1 + d / 2), z = p(w1 + d), k = d > 6.28 ? null : kreisDurch(s, h, z);
        if (d > 6.28) { const ce = mal(mm, c.x, c.y); plan.boegen.push({ m: ce, r: Math.hypot(s[0] - ce[0], s[1] - ce[1]), w1: 0, w2: 2 * Math.PI, ...eig }); }
        else if (k) {
          const w = (q) => Math.atan2(q[1] - k.m[1], q[0] - k.m[0]); let a = w(s), b = w(z); const mitte = w(h);
          const inn = (x, u, v) => { let t = x - u, sp = v - u; while (t < 0) t += 2 * Math.PI; while (sp < 0) sp += 2 * Math.PI; return t <= sp; };
          if (!inn(mitte, a, b)) [a, b] = [b, a];
          while (b < a) b += 2 * Math.PI;
          plan.boegen.push({ m: k.m, r: k.r, w1: a, w2: b, ...eig });
        }
        l.anzahl++;
      };
      const poly = (mm, pts, zu) => {
        const n = pts.length;
        for (let i = 0; i < (zu ? n : n - 1); i++) {
          const p = pts[i], q = pts[(i + 1) % n];
          if (Math.abs(p.bulge || 0) < 1e-4) { strecke(mal(mm, p.x, p.y), mal(mm, q.x, q.y)); continue; }
          const s = Math.hypot(q.x - p.x, q.y - p.y); if (!s) continue;
          const b = p.bulge, r = (s * (1 + b * b)) / (4 * b), h = r - (b * s) / 2; // Mittelpunkt links der Sehne (b > 0)
          const cx = (p.x + q.x) / 2 - ((q.y - p.y) / s) * h, cy = (p.y + q.y) / 2 + ((q.x - p.x) / s) * h;
          const w1 = Math.atan2(p.y - cy, p.x - cx), w2 = Math.atan2(q.y - cy, q.x - cx);
          bogen(mm, { x: cx, y: cy }, Math.abs(r), b > 0 ? w1 : w2, b > 0 ? w2 : w1);
        }
      };
      const spiegel = kopie(e.normal), mm = spiegel ? kette(m, spiegel) : m;
      try {
        switch (e.objectName) {
          case "LINE": strecke(mal(m, e.startPoint.x, e.startPoint.y), mal(m, e.endPoint.x, e.endPoint.y)); break;
          case "LWPOLYLINE": poly(mm, e.vertices.map((v) => ({ x: v.location.x, y: v.location.y, bulge: v.bulge })), e.isClosed); break;
          case "POLYLINE": { const v = [...e.vertices].filter((x) => x.location).map((x) => ({ x: x.location.x, y: x.location.y, bulge: x.bulge })); if (v.length > 1) poly(mm, v, e.isClosed); break; }
          case "ARC": bogen(mm, e.center, e.radius, e.startAngle, e.endAngle); break;
          case "CIRCLE": bogen(mm, e.center, e.radius, 0, 2 * Math.PI); break;
          case "ELLIPSE": case "SPLINE": zug(e.polygonalVertexes(24).map((p) => mal(m, p.x, p.y)), !!e.isFullEllipse); break;
          case "SOLID": case "TRACE": { const p = [e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner].filter(Boolean).map((q) => mal(mm, q.x, q.y)); if (p.length > 2) plan.flaechen.push({ poly: p, dunkel: true, layer: ln }); break; }
          case "MLINE": mlinie(e, m, zug); break;
          case "HATCH": {
            const hell = eig.farbe && /^#f[a-f0-9]f[a-f0-9]f/i.test(eig.farbe) && e.isSolid && e.color && e.color.isTrueColor;
            for (const pf of e.paths || []) { const p = pf.getPoints(16).map((q) => mal(mm, q.x, q.y)); if (p.length > 2) plan.flaechen.push({ poly: p, dunkel: !hell, layer: ln }); }
            break;
          }
          case "TEXT": case "ATTRIB": text(e, m, eig, e.value, ausrichtung(e)); break;
          case "MTEXT": text(e, m, eig, e.plainText ?? e.value, e.insertPoint, true); break;
          case "INSERT": {
            if (!e.block || tiefe > 8) break;
            const verweis = e.block.blockEntity && e.block.blockEntity.xRefPath; // externe Referenz: steckt nicht in dieser Datei
            if (verweis && ![...(e.block.entities || [])].length) { const n = String(verweis).split(/[\\/]/).pop(); if (!plan.fehlt.includes(n)) plan.fehlt.push(n); break; }
            const bp = (e.block.blockEntity && e.block.blockEntity.basePoint) || { x: 0, y: 0 }, c = Math.cos(e.rotation || 0), s = Math.sin(e.rotation || 0);
            for (let i = 0; i < Math.max(1, e.columnCount || 1); i++) for (let j = 0; j < Math.max(1, e.rowCount || 1); j++) {
              const vx = i * (e.columnSpacing || 0), vy = j * (e.rowSpacing || 0);
              const t = [c * e.xScale, s * e.xScale, -s * e.yScale, c * e.yScale, e.insertPoint.x + c * vx - s * vy, e.insertPoint.y + s * vx + c * vy];
              gehe(e.block.entities, kette(kette(mm, t), [1, 0, 0, 1, -bp.x, -bp.y]), ln, tiefe + 1);
            }
            for (const a of e.attributes || []) if (a.value) text(a, m, eig, a.value, ausrichtung(a));
            break;
          }
          default:
            if (e.objectName && e.objectName.startsWith("DIMENSION") || (e.firstPoint && e.measurement != null)) {
              if (e.firstPoint && e.secondPoint) plan.masse.push({ a: mal(m, e.firstPoint.x, e.firstPoint.y), b: mal(m, e.secondPoint.x, e.secondPoint.y), text: e.text && e.text !== "<>" ? e.text : "", wert: e.measurement });
            } else if (/PROXY|AEC|UNKNOWN|ACAD_/i.test(e.objectName || "") || /Proxy|Unknown/.test(e.constructor.name)) plan.fremd++;
        }
      } catch (x) { plan.uebersprungen = (plan.uebersprungen || 0) + 1; }
    }
  }
  const ausrichtung = (e) => ((Number(e.horizontalAlignment) || Number(e.verticalAlignment)) && e.alignmentPoint && (e.alignmentPoint.x || e.alignmentPoint.y) ? e.alignmentPoint : e.insertPoint);
  function text(e, m, eig, wert, p, mehrzeilig) {
    if (!wert || !p) return;
    const f = Math.hypot(m[2], m[3]) || 1, h = (e.height || 0) * f, w = (e.rotation || 0) + Math.atan2(m[1], m[0]);
    const zeilen = String(wert).replace(/%%c/gi, "Ø").replace(/%%d/gi, "°").replace(/%%p/gi, "±").split(/\\P|\r?\n/);
    const breit = Math.max(...zeilen.map((z) => z.length)) * h * 0.6;
    zeilen.forEach((z, i) => {
      const t = z.trim(); if (!t) return;
      const [x, y] = mal(m, p.x, p.y);
      const at = Number(e.attachmentPoint) || 1, sp = mehrzeilig ? (at - 1) % 3 : Number(e.horizontalAlignment) === 1 || Number(e.horizontalAlignment) === 4 ? 1 : Number(e.horizontalAlignment) === 2 ? 2 : 0;
      const dx = [breit / 2, 0, -breit / 2][sp], oben = mehrzeilig ? [0, (zeilen.length * h * 1.5) / 2, zeilen.length * h * 1.5][Math.floor((at - 1) / 3)] : h;
      const dy = oben - (mehrzeilig ? (i + 0.6) * h * 1.5 : h / 2);
      plan.texte.push({ x: x + dx * Math.cos(w) - dy * Math.sin(w), y: y + dx * Math.sin(w) + dy * Math.cos(w), h, text: t, winkel: w, layer: eig.layer });
    });
  }
  function mlinie(e, m, zug) {
    const el = (e.style && e.style.elements) || [], v = e.vertices || [], zu = !!(Number(e.flags) & 2);
    const n = Math.max(el.length, ...(v.map((x) => (x.segments || []).length)), 0);
    for (let i = 0; i < n; i++) zug(v.map((x) => { const d = (x.segments[i] && x.segments[i].parameters[0]) || 0; return mal(m, x.position.x + x.miter.x * d, x.position.y + x.miter.y * d); }), zu);
  }

  gehe(doc.modelSpace.entities, [1, 0, 0, 1, 0, 0], null, 0);
  if (plan.linien.length > MAX) plan.hinweise.push("Sehr große Zeichnung: es wurde nur ein Teil gelesen. Bitte nicht benötigte Ebenen ausschalten.");
  plan.layer = [...layer.values()].filter((l) => l.anzahl).sort((a, b) => b.anzahl - a.anzahl).map(({ name, farbe: f, anzahl }) => ({ name, farbe: f, anzahl }));
  plan.m_vorgabe = EINHEIT[Number(doc.header && doc.header.insUnits)] || null;
  return plan;
}

// --- Schreiben -----------------------------------------------------------------
function fertig(A, doc, format) {
  if (format === "dxf") {
    const teile = [];
    new A.DxfWriter({ write: (t) => teile.push(t) }, doc).write();
    return new TextEncoder().encode(teile.join(""));
  }
  return new Uint8Array(A.DwgWriter.writeToBuffer(doc));
}
export async function dxfZuDwg(inhalt) {
  const A = await cadBaustein();
  const doc = A.DxfReader.readFromStream(typeof inhalt === "string" ? new TextEncoder().encode(inhalt) : bytesVon(inhalt), () => {});
  doc.header.version = A.ACadVersion.AC1024;
  return fertig(A, doc, "dwg");
}

// Eingelesenen Plan (in Metern) und das erkannte Gebäude als DWG/DXF in Millimetern
export async function planZuDwg(plan, geb, { format = "dwg" } = {}) {
  const A = await cadBaustein(), doc = new A.CadDocument();
  doc.header.version = A.ACadVersion.AC1024; doc.header.insUnits = A.UnitsType.Millimeters;
  const L = new Map(), rein = (e, l) => { e.layer = l; doc.modelSpace.entities.add(e); };
  const ebene = (roh, aci, lw) => {
    const name = String(roh || "PLAN").replace(/[<>/\\":;?*|=,`]/g, "_").slice(0, 120) || "PLAN";
    if (name === "0") { for (const l of doc.layers) if (l.name === "0") return l; }
    if (!L.has(name.toLowerCase())) { const l = new A.Layer(name); if (Array.isArray(aci)) l.color = new A.Color(A.Color.approxIndex(...aci)); else l.color = new A.Color(aci); if (lw) l.lineWeight = lw; doc.layers.add(l); L.set(name.toLowerCase(), l); }
    return L.get(name.toLowerCase());
  };
  const mm = (z) => Math.round(z * 1e6) / 1e3, P = (p) => new A.XYZ(mm(p[0]), mm(p[1]), 0);
  const rgb = (h) => (/^#[0-9a-f]{6}$/i.test(h || "") ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : null);
  const zug = (pts, l) => { const x = new A.LwPolyline(pts.map((p) => new A.XY(mm(p[0]), mm(p[1])))); x.isClosed = true; rein(x, l); };
  const schrift = (t, p, h, l, w = 0) => { const x = new A.TextEntity(String(t)); x.height = h * 1000; x.rotation = w; x.insertPoint = P(p); rein(x, l); };

  for (const z of plan.linien || []) { const e = new A.Line(); e.startPoint = P(z.a); e.endPoint = P(z.b); const c = rgb(z.farbe); rein(e, ebene(z.layer, c && Math.min(...c) < 200 ? c : 8)); }
  for (const b of plan.boegen || []) {
    const l = ebene(b.layer, 8), voll = Math.abs(b.w2 - b.w1) > 6.28;
    const e = voll ? new A.Circle() : new A.Arc(P(b.m), b.r * 1000, b.w1, b.w2 % (2 * Math.PI)); if (voll) { e.center = P(b.m); e.radius = b.r * 1000; }
    rein(e, l);
  }
  for (const t of plan.texte || []) { const h = t.h > 0 ? t.h : 0.15, b = t.text.length * h * 0.3, w = t.winkel || 0; schrift(t.text, [t.x - b * Math.cos(w) + (h / 2) * Math.sin(w), t.y - b * Math.sin(w) - (h / 2) * Math.cos(w)], h, ebene(t.layer ? t.layer : "PLAN_TEXT", 7), w); }

  if (geb && geb.waende.length) {
    const W = ebene("BAU_Waende", 252, A.LineWeightType.W35), O = ebene("BAU_Fenster_Tueren", 5), R = ebene("BAU_Raeume", 9), T = ebene("BAU_Raumstempel", 7);
    for (const w of geb.waende) zug(wandUmriss(w), W);
    for (const o of geb.oeffnungen) {
      const w = geb.waende.find((x) => x.id === o.wand); if (!w) continue;
      const [c, s] = wandRichtung(w), p = (u) => [w.a[0] + c * u, w.a[1] + s * u], a = p(o.abstand - o.breite / 2), b = p(o.abstand + o.breite / 2);
      zug(wandUmriss({ a, b, dicke: w.dicke }), O);
      if (o.art === "fenster") { const e = new A.Line(); e.startPoint = P(a); e.endPoint = P(b); rein(e, O); }
      else if (!o.durchgang) { const e = new A.Arc(P(a), o.breite * 1000, Math.atan2(s, c), (Math.atan2(s, c) + Math.PI / 2) % (2 * Math.PI)); rein(e, O); }
      schrift(`${de(o.breite)}/${de(o.hoehe)}`, p(o.abstand - o.breite / 2), 0.1, T, Math.atan2(s, c));
    }
    for (const r of geb.raeume) { zug(r.polygon, R); const [x, y] = innenpunkt(r.polygon); schrift(r.name, [x - r.name.length * 0.06, y], 0.2, T); schrift(`${de(r.flaeche)} m²`, [x - 0.4, y - 0.3], 0.15, T); }
  }
  const alles = grenzen([...(plan.linien || []).flatMap((l) => [l.a, l.b]), ...((geb && geb.waende) || []).flatMap((w) => [w.a, w.b])]);
  doc.header.modelSpaceExtMin = P([alles.x1, alles.y1]); doc.header.modelSpaceExtMax = P([alles.x2, alles.y2]);
  return fertig(A, doc, format);
}
