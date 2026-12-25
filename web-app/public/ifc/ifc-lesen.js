// =====================================================================
//  IFC-Leser (eigenständiger Baustein, ohne fremde Bibliothek)
//  Liest IFC 2x3, IFC 4 und IFC 4.3 im Textformat (STEP, *.ifc) und gibt zurück:
//  Projekt, Geschosse, Räume (Fläche, Volumen, Höhe, Raumbegrenzungen),
//  Bauteile mit Eigenschaften, Mengen und Material, dazu Dreiecke für die 3D-Ansicht.
//
//  Läuft im Browser (auch im Web Worker), in Node und im Cloudflare Worker.
//  Keine Abhängigkeiten zur App: kann 1:1 in ein anderes Programm übernommen werden.
//    import { ifcLesen } from "./ifc-lesen.js";
//    const modell = ifcLesen(text, { geometrie: true, fortschritt: (anteil) => … });
//  Geometrie: Extrusionen, Breps, Dreiecks-/Polygonnetze, Mapped Items, Rohre (Swept Disk),
//  Quader. Schräge Abschnitte (Wand unter dem Dach) werden geschnitten, Öffnungen und Freiformflächen für die Vorschau weggelassen.
// =====================================================================

export const IFC_MAX_BYTES = 300 * 1024 * 1024;

export class IfcFehler extends Error {
  constructor(code, text) { super(text); this.name = "IfcFehler"; this.code = code; }
}

// ---------------------------------------------------------------------
//  1. Text in Einträge zerlegen (#12=IFCWALL(...);)
// ---------------------------------------------------------------------
const istZiffer = (c) => c >= 48 && c <= 57;

export function zerlegen(text, fortschritt) {
  if (typeof text !== "string" || !text.trim()) throw new IfcFehler("leer", "Die Datei ist leer.");
  const kopfEnde = text.indexOf("ENDSEC;");
  if (!/^\s*ISO-10303-21\s*;/.test(text.slice(0, 200)))
    throw new IfcFehler("kein-ifc", "Das ist keine IFC-Datei im Textformat. Erwartet wird eine Datei, die mit „ISO-10303-21;“ beginnt (Export als *.ifc aus Revit, ArchiCAD, Allplan, Vectorworks …).");
  const kopf = text.slice(0, kopfEnde > 0 ? kopfEnde : 4000);
  const daten = text.indexOf("DATA;", kopfEnde > 0 ? kopfEnde : 0);
  if (daten < 0) throw new IfcFehler("kaputt", "Die Datei hat keinen Datenteil (DATA;). Sie ist vermutlich unvollständig.");
  const typ = new Map(), roh = new Map(), proTyp = new Map();
  const n = text.length;
  let i = daten + 5, naechsteMeldung = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c !== 35 /* # */) {
      if (c === 69 /* E */ && text.startsWith("ENDSEC;", i)) break;
      if (c === 47 && text.charCodeAt(i + 1) === 42) { const e = text.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
      i++; continue;
    }
    let j = i + 1, id = 0;
    while (j < n && istZiffer(text.charCodeAt(j))) { id = id * 10 + text.charCodeAt(j) - 48; j++; }
    while (j < n && text.charCodeAt(j) <= 32) j++;
    if (text.charCodeAt(j) !== 61 /* = */) { i = j; continue; }
    j++;
    while (j < n && text.charCodeAt(j) <= 32) j++;
    const tStart = j;
    while (j < n && text.charCodeAt(j) !== 40 /* ( */ && text.charCodeAt(j) > 32) j++;
    const t = text.slice(tStart, j).toUpperCase();
    while (j < n && text.charCodeAt(j) !== 40) j++;
    // passende schließende Klammer suchen, Texte in '…' überspringen
    const aStart = j + 1;
    let tiefe = 0, k = j;
    for (; k < n; k++) {
      const z = text.charCodeAt(k);
      if (z === 39 /* ' */) { k++; while (k < n) { if (text.charCodeAt(k) === 39) { if (text.charCodeAt(k + 1) === 39) k += 2; else break; } else k++; } }
      else if (z === 40) tiefe++;
      else if (z === 41) { tiefe--; if (tiefe === 0) break; }
    }
    if (k >= n) break; // abgeschnittene Datei: was bis hier gelesen ist, bleibt
    typ.set(id, t); roh.set(id, text.slice(aStart, k));
    let l = proTyp.get(t); if (!l) proTyp.set(t, (l = [])); l.push(id);
    i = k + 1;
    if (fortschritt && i > naechsteMeldung) { fortschritt(i / n); naechsteMeldung = i + n / 50; }
  }
  if (!typ.size) throw new IfcFehler("kaputt", "In der Datei stehen keine lesbaren Bauteile. Sie ist vermutlich beschädigt oder unvollständig.");
  return { kopf, typ, roh, proTyp, unvollstaendig: !/END-ISO-10303-21/.test(text.slice(-400)) };
}

// ---------------------------------------------------------------------
//  2. Argumente lesen (#5, 'Text', .ENUM., 1.5, (Liste), IFCLABEL('x'), $)
// ---------------------------------------------------------------------
const REF = Symbol("ref");
export const istRef = (v) => v !== null && typeof v === "object" && v[REF] === true;
const ref = (n) => ({ [REF]: true, n });

export function textDekodieren(s) {
  if (s.indexOf("\\") < 0) return s;
  let aus = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== "\\") { aus += c; continue; }
    const r = s.slice(i);
    let m;
    if ((m = /^\\X2\\((?:[0-9A-Fa-f]{4})*)\\X0\\/.exec(r))) {
      for (let k = 0; k < m[1].length; k += 4) aus += String.fromCharCode(parseInt(m[1].slice(k, k + 4), 16));
      i += m[0].length - 1;
    } else if ((m = /^\\X4\\((?:[0-9A-Fa-f]{8})*)\\X0\\/.exec(r))) {
      for (let k = 0; k < m[1].length; k += 8) aus += String.fromCodePoint(parseInt(m[1].slice(k, k + 8), 16));
      i += m[0].length - 1;
    } else if ((m = /^\\X\\([0-9A-Fa-f]{2})/.exec(r))) { aus += String.fromCharCode(parseInt(m[1], 16)); i += 4; }
    else if ((m = /^\\S\\(.)/.exec(r))) { aus += String.fromCharCode(m[1].charCodeAt(0) + 128); i += 3; }
    else if (r.startsWith("\\P") && r[3] === "\\") i += 3; // Code-Page-Wechsel: ignorieren
    else if (r.startsWith("\\\\")) { aus += "\\"; i++; }
    else aus += c;
  }
  return aus;
}

export function argumente(s) {
  let i = 0;
  const n = s.length;
  const leer = () => { while (i < n && s.charCodeAt(i) <= 32) i++; };
  function wert() {
    leer();
    const c = s[i];
    if (c === "(") { i++; const l = []; leer(); if (s[i] === ")") { i++; return l; } for (;;) { l.push(wert()); leer(); if (s[i] === ",") { i++; continue; } if (s[i] === ")") i++; return l; } }
    if (c === "'") {
      let j = i + 1, t = "";
      for (;;) { const e = s.indexOf("'", j); if (e < 0) { t += s.slice(j); i = n; break; } t += s.slice(j, e); if (s[e + 1] === "'") { t += "'"; j = e + 2; } else { i = e + 1; break; } }
      return textDekodieren(t);
    }
    if (c === "#") { i++; let k = 0; while (i < n && istZiffer(s.charCodeAt(i))) { k = k * 10 + s.charCodeAt(i) - 48; i++; } return ref(k); }
    if (c === "$" || c === "*") { i++; return null; }
    if (c === ".") { const e = s.indexOf(".", i + 1); const t = s.slice(i + 1, e); i = e + 1; return t === "T" ? true : t === "F" ? false : t === "U" ? null : { e: t }; }
    if (c === '"') { const e = s.indexOf('"', i + 1); const t = s.slice(i + 1, e); i = e + 1; return t; }
    if (c === "-" || c === "+" || (c >= "0" && c <= "9")) { const m = /^[-+]?(\d+\.?\d*(E[-+]?\d+)?|\.\d+)/i.exec(s.slice(i, i + 40)); i += m ? m[0].length : 1; return m ? parseFloat(m[0]) : 0; }
    if (/[A-Za-z]/.test(c)) { // getypter Wert: IFCLABEL('x')
      let j = i; while (j < n && /[A-Za-z0-9_]/.test(s[j])) j++;
      const t = s.slice(i, j).toUpperCase(); i = j; leer();
      if (s[i] === "(") { i++; const v = wert(); leer(); if (s[i] === ")") i++; return { t, v }; }
      return { t, v: null };
    }
    i++; return null;
  }
  const l = []; leer();
  if (i >= n) return l;
  for (;;) { l.push(wert()); leer(); if (s[i] === ",") { i++; continue; } break; }
  return l;
}

// ---------------------------------------------------------------------
//  3. Modell lesen
// ---------------------------------------------------------------------
const ART = {
  IFCWALL: "Wand", IFCWALLSTANDARDCASE: "Wand", IFCWALLELEMENTEDCASE: "Wand", IFCCURTAINWALL: "Vorhangfassade",
  IFCSLAB: "Decke / Bodenplatte", IFCSLABSTANDARDCASE: "Decke / Bodenplatte", IFCROOF: "Dach", IFCCOVERING: "Bekleidung",
  IFCWINDOW: "Fenster", IFCWINDOWSTANDARDCASE: "Fenster", IFCDOOR: "Tür", IFCDOORSTANDARDCASE: "Tür",
  IFCCOLUMN: "Stütze", IFCCOLUMNSTANDARDCASE: "Stütze", IFCBEAM: "Träger", IFCBEAMSTANDARDCASE: "Träger",
  IFCSTAIR: "Treppe", IFCSTAIRFLIGHT: "Treppenlauf", IFCRAMP: "Rampe", IFCRAMPFLIGHT: "Rampenlauf", IFCRAILING: "Geländer",
  IFCPLATE: "Platte", IFCMEMBER: "Stab / Profil", IFCFOOTING: "Fundament", IFCPILE: "Pfahl", IFCCHIMNEY: "Schornstein",
  IFCBUILDINGELEMENTPROXY: "Sonstiges Bauteil", IFCBUILDINGELEMENTPART: "Bauteil-Schicht",
  IFCFURNISHINGELEMENT: "Einrichtung", IFCFURNITURE: "Möbel", IFCSYSTEMFURNITUREELEMENT: "Möbel",
  IFCSPACEHEATER: "Heizkörper", IFCPIPESEGMENT: "Rohr", IFCPIPEFITTING: "Rohr-Formteil", IFCDUCTSEGMENT: "Lüftungskanal",
  IFCDUCTFITTING: "Kanal-Formteil", IFCAIRTERMINAL: "Luftauslass", IFCVALVE: "Armatur", IFCPUMP: "Pumpe", IFCBOILER: "Wärmeerzeuger",
  IFCSANITARYTERMINAL: "Sanitär", IFCLIGHTFIXTURE: "Leuchte", IFCFLOWTERMINAL: "Endgerät (TGA)", IFCFLOWSEGMENT: "Leitung (TGA)",
  IFCFLOWFITTING: "Formteil (TGA)", IFCFLOWCONTROLLER: "Armatur (TGA)", IFCENERGYCONVERSIONDEVICE: "Energiegerät (TGA)",
  IFCDISTRIBUTIONELEMENT: "TGA-Element", IFCELECTRICAPPLIANCE: "Elektrogerät", IFCOUTLET: "Steckdose", IFCSWITCHINGDEVICE: "Schalter",
  IFCSPACE: "Raum",
};
const KATEGORIE = (t) =>
  t === "IFCSPACE" ? "raum" : /^IFCWALL|CURTAINWALL/.test(t) ? "wand" : /^IFCSLAB|^IFCCOVERING|^IFCFOOTING/.test(t) ? "decke" : t === "IFCROOF" ? "dach"
  : /^IFCWINDOW/.test(t) ? "fenster" : /^IFCDOOR/.test(t) ? "tuer" : /COLUMN|BEAM|MEMBER|PLATE|PILE/.test(t) ? "tragwerk"
  : /STAIR|RAMP|RAILING/.test(t) ? "treppe" : /FURNI/.test(t) ? "moebel"
  : /PIPE|DUCT|FLOW|HEATER|TERMINAL|VALVE|PUMP|BOILER|DISTRIBUTION|ENERGY|LIGHT|ELECTRIC|OUTLET|SWITCH/.test(t) ? "tga" : "sonst";
export const KATEGORIEN = { wand: "Wände", decke: "Decken und Böden", dach: "Dach", fenster: "Fenster", tuer: "Türen", tragwerk: "Tragwerk",
  treppe: "Treppen", tga: "Haustechnik", moebel: "Einrichtung", sonst: "Sonstiges", raum: "Räume" };
const RAUMLOS = new Set(["IFCOPENINGELEMENT", "IFCOPENINGSTANDARDCASE", "IFCVIRTUALELEMENT", "IFCANNOTATION", "IFCGRID", "IFCSPACE",
  "IFCBUILDINGSTOREY", "IFCBUILDING", "IFCSITE", "IFCPROJECT", "IFCFACILITY", "IFCFACILITYPART"]);
const RELSPACEBOUNDARY = ["IFCRELSPACEBOUNDARY", "IFCRELSPACEBOUNDARY1STLEVEL", "IFCRELSPACEBOUNDARY2NDLEVEL"];
const PREFIX = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 0.001, MICRO: 1e-6, NANO: 1e-9 };
const runde = (x, s = 100) => Math.round(x * s) / s;

export function ifcLesen(text, opt = {}) {
  const melde = opt.fortschritt || (() => {});
  const z = zerlegen(text, (a) => melde(a * 0.6, "lesen"));
  const { typ, roh, proTyp } = z;
  const cache = new Map();
  const A = (id) => { if (id == null) return []; let a = cache.get(id); if (!a) { const r = roh.get(id); a = r == null ? [] : argumente(r); cache.set(id, a); } return a; };
  const T = (id) => typ.get(id) || "";
  const R = (v) => (istRef(v) ? v.n : null);
  const alle = (t) => proTyp.get(t) || [];
  const hinweise = [];
  if (z.unvollstaendig) hinweise.push("Die Datei endet nicht ordentlich (vermutlich abgeschnitten). Angezeigt wird, was lesbar war.");

  // Kopf: Schema, Programm, Dateiname
  const kopf = z.kopf;
  const schema = ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(kopf) || [])[1] || "").toUpperCase();
  const fn = /FILE_NAME\s*\(([\s\S]*?)\)\s*;/i.exec(kopf);
  let software = "", dateiDatum = "";
  if (fn) { const a = argumente(fn[1]); dateiDatum = typeof a[1] === "string" ? a[1].slice(0, 10) : ""; software = [a[5], a[6]].filter((x) => typeof x === "string" && x.trim()).join(" · "); }

  // Einheiten
  const einheit = { laenge: 1, flaeche: 1, volumen: 1, winkel: 1 };
  const faktor = (u, tiefe = 0) => {
    if (u == null || tiefe > 4) return 1;
    const t = T(u), a = A(u);
    if (t === "IFCSIUNIT") return (PREFIX[a[2] && a[2].e] || 1) ** ({ AREAUNIT: 2, VOLUMEUNIT: 3 }[a[1] && a[1].e] || 1);
    if (t === "IFCCONVERSIONBASEDUNIT" || t === "IFCCONVERSIONBASEDUNITWITHOFFSET") {
      const m = A(R(a[3])); const v = m[0] && typeof m[0] === "object" ? m[0].v : m[0];
      return (Number(v) || 1) * faktor(R(m[1]), tiefe + 1);
    }
    return 1;
  };
  const projektId = alle("IFCPROJECT")[0];
  const ua = alle("IFCUNITASSIGNMENT")[0];
  if (ua != null) for (const u of A(ua)[0] || []) {
    const id = R(u); if (id == null) continue;
    const art = (A(id)[1] || {}).e;
    if (art === "LENGTHUNIT") einheit.laenge = faktor(id);
    if (art === "AREAUNIT") einheit.flaeche = faktor(id);
    if (art === "VOLUMEUNIT") einheit.volumen = faktor(id);
    if (art === "PLANEANGLEUNIT") einheit.winkel = faktor(id);
  }

  // Beziehungen
  const eltern = new Map(), kinder = new Map(), enthalten = new Map(), inhalt = new Map();
  const defs = new Map(), typVon = new Map(), material = new Map(), grenzen = new Map();
  const dazu = (map, k, v) => { let l = map.get(k); if (!l) map.set(k, (l = [])); l.push(v); };
  for (const r of alle("IFCRELAGGREGATES").concat(alle("IFCRELNESTS"))) {
    const a = A(r), p = R(a[4]);
    for (const c of a[5] || []) { const k = R(c); if (k != null && p != null) { eltern.set(k, p); dazu(kinder, p, k); } }
  }
  for (const r of alle("IFCRELCONTAINEDINSPATIALSTRUCTURE")) {
    const a = A(r), s = R(a[5]);
    for (const c of a[4] || []) { const k = R(c); if (k != null && s != null) { enthalten.set(k, s); dazu(inhalt, s, k); } }
  }
  for (const r of alle("IFCRELDEFINESBYPROPERTIES")) {
    const a = A(r), d = R(a[5]);
    for (const c of a[4] || []) { const k = R(c); if (k != null && d != null) dazu(defs, k, d); }
  }
  for (const r of alle("IFCRELDEFINESBYTYPE")) {
    const a = A(r), d = R(a[5]);
    for (const c of a[4] || []) { const k = R(c); if (k != null && d != null) typVon.set(k, d); }
  }
  for (const r of alle("IFCRELASSOCIATESMATERIAL")) {
    const a = A(r), d = R(a[5]);
    for (const c of a[4] || []) { const k = R(c); if (k != null && d != null) material.set(k, d); }
  }
  for (const t of RELSPACEBOUNDARY) for (const r of alle(t)) {
    const a = A(r), raum = R(a[4]), el = R(a[5]);
    if (raum == null) continue;
    let g = grenzen.get(raum); if (!g) grenzen.set(raum, (g = { aussen: 0, innen: 0, bauteile: new Set() }));
    const io = a[8] && a[8].e; if (io === "EXTERNAL" || /^EXTERNAL/.test(io || "")) g.aussen++; else g.innen++;
    if (el != null) g.bauteile.add(el);
  }
  melde(0.65, "auswerten");

  // Werte und Eigenschaften
  const wertVon = (v) => {
    if (v == null) return null;
    if (Array.isArray(v)) return v.map(wertVon).filter((x) => x != null).join(", ");
    if (typeof v === "object" && "t" in v) {
      if (/BOOLEAN|LOGICAL/.test(v.t)) return v.v === true ? "Ja" : v.v === false ? "Nein" : null;
      return wertVon(v.v);
    }
    if (typeof v === "object" && "e" in v) return v.e;
    if (typeof v === "boolean") return v ? "Ja" : "Nein";
    return v;
  };
  const MENGE = { IFCQUANTITYLENGTH: () => einheit.laenge, IFCQUANTITYAREA: () => einheit.flaeche, IFCQUANTITYVOLUME: () => einheit.volumen,
    IFCQUANTITYCOUNT: () => 1, IFCQUANTITYWEIGHT: () => 1, IFCQUANTITYTIME: () => 1, IFCQUANTITYNUMBER: () => 1 };
  const eigenschaft = (p, aus, tiefe = 0) => {
    const t = T(p), a = A(p), name = a[0];
    if (typeof name !== "string" || tiefe > 3) return;
    if (t === "IFCPROPERTYSINGLEVALUE") aus[name] = wertVon(a[2]);
    else if (t === "IFCPROPERTYENUMERATEDVALUE" || t === "IFCPROPERTYLISTVALUE") aus[name] = wertVon(a[2]);
    else if (t === "IFCPROPERTYBOUNDEDVALUE") aus[name] = [wertVon(a[3]), wertVon(a[2])].filter((x) => x != null).join(" … ");
    else if (t === "IFCCOMPLEXPROPERTY") for (const q of a[3] || []) eigenschaft(R(q), aus, tiefe + 1);
    else if (MENGE[t]) { const v = Number(wertVon(a[3])); if (Number.isFinite(v)) aus[name] = runde(v * MENGE[t](), 1000); }
  };
  const satz = (d) => {
    const t = T(d), a = A(d);
    if (t === "IFCPROPERTYSET") { const w = {}; for (const p of a[4] || []) eigenschaft(R(p), w); return { name: a[2] || "Eigenschaften", werte: w, mengen: false }; }
    if (t === "IFCELEMENTQUANTITY") { const w = {}; for (const p of a[5] || []) eigenschaft(R(p), w); return { name: a[2] || "Mengen", werte: w, mengen: true }; }
    return null;
  };
  const saetze = (id) => {
    const aus = { psets: {}, mengen: {} };
    const typId = typVon.get(id);
    const quellen = (typId != null ? (A(typId)[5] || []).map(R) : []).concat(defs.get(id) || []);
    for (const d of quellen) {
      if (d == null) continue;
      const s = satz(d); if (!s || !Object.keys(s.werte).length) continue;
      const ziel = s.mengen ? aus.mengen : aus.psets;
      ziel[s.name] = Object.assign(ziel[s.name] || {}, s.werte);
    }
    return aus;
  };
  const materialVon = (id) => {
    let m = material.get(id);
    if (m == null && typVon.has(id)) m = material.get(typVon.get(id));
    if (m == null) return [];
    const aus = [], name = (x) => (A(x)[0] || "");
    const geh = (x, tiefe = 0) => {
      if (x == null || tiefe > 4) return;
      const t = T(x), a = A(x);
      if (t === "IFCMATERIAL") aus.push({ name: a[0] || "" });
      else if (t === "IFCMATERIALLAYERSETUSAGE" || t === "IFCMATERIALPROFILESETUSAGE" || t === "IFCMATERIALPROFILESETUSAGETAPERING") geh(R(a[0]), tiefe + 1);
      else if (t === "IFCMATERIALLAYERSET") for (const l of a[0] || []) { const la = A(R(l)); aus.push({ name: name(R(la[0])) || la[3] || "", dicke: runde((Number(la[1]) || 0) * einheit.laenge * 1000, 10) }); }
      else if (t === "IFCMATERIALLAYER") aus.push({ name: name(R(a[0])), dicke: runde((Number(a[1]) || 0) * einheit.laenge * 1000, 10) });
      else if (t === "IFCMATERIALLIST") for (const l of a[0] || []) geh(R(l), tiefe + 1);
      else if (t === "IFCMATERIALCONSTITUENTSET") for (const l of a[2] || []) geh(R(A(R(l))[2]), tiefe + 1);
      else if (t === "IFCMATERIALPROFILESET") for (const l of a[2] || []) geh(R(A(R(l))[2]), tiefe + 1);
    };
    geh(m);
    return aus.filter((x) => x.name || x.dicke);
  };

  // Räumliche Gliederung
  const geschossVon = (id) => {
    let x = id;
    for (let k = 0; k < 12 && x != null; k++) {
      if (T(x) === "IFCBUILDINGSTOREY") return x;
      x = enthalten.has(x) ? enthalten.get(x) : eltern.get(x);
    }
    return null;
  };
  const geschossIds = alle("IFCBUILDINGSTOREY");
  const geschosse = geschossIds.map((g) => {
    const a = A(g);
    return { id: g, name: a[2] || a[7] || "Geschoss", langname: a[7] || "", hoehe: Number.isFinite(Number(a[9])) ? runde(Number(a[9]) * einheit.laenge, 1000) : null, raeume: 0, bauteile: 0 };
  }).sort((a, b) => (a.hoehe ?? 0) - (b.hoehe ?? 0));
  const geschossName = new Map(geschosse.map((g) => [g.id, g.name]));
  const projekt = projektId != null ? { name: A(projektId)[2] || "", langname: A(projektId)[5] || "", beschreibung: A(projektId)[3] || "" } : { name: "" };
  const gebaeude = alle("IFCBUILDING").map((b) => ({ id: b, name: A(b)[2] || "", langname: A(b)[7] || "" }));

  // Geometrie (für Raumflächen ohne Mengen und für die 3D-Ansicht)
  const geo = geometrieLeser(A, T, R, einheit.laenge, einheit.winkel);

  // Räume
  const zahl = (o, ...namen) => {
    for (const s of Object.values(o)) for (const n of namen) { const v = s[n]; if (typeof v === "number" && v > 0) return v; }
    return null;
  };
  const raeume = alle("IFCSPACE").map((id) => {
    const a = A(id), s = saetze(id), g = grenzen.get(id), gid = geschossVon(id);
    const r = { id, guid: a[0] || "", nr: a[2] || "", name: a[7] || "", geschoss: gid != null ? geschossName.get(gid) || "" : "", geschossId: gid,
      flaeche: zahl(s.mengen, "NetFloorArea", "GrossFloorArea"), flaecheBrutto: zahl(s.mengen, "GrossFloorArea"),
      volumen: zahl(s.mengen, "NetVolume", "GrossVolume"), hoehe: zahl(s.mengen, "FinishCeilingHeight", "Height", "NetHeight", "GrossHeight"),
      umfang: zahl(s.mengen, "NetPerimeter", "GrossPerimeter"), quelle: "Mengen", psets: s.psets, mengen: s.mengen,
      grenzen: g ? { aussen: g.aussen, innen: g.innen, bauteile: [...g.bauteile] } : null };
    // Revit/ArchiCAD schreiben die Fläche oft nur als Eigenschaft
    if (r.flaeche == null) { const v = zahl(s.psets, "Fläche", "Flaeche", "Area", "NetFloorArea", "GrossFloorArea", "Nettogrundfläche"); if (v) { r.flaeche = v; r.quelle = "Eigenschaften"; } }
    if (r.volumen == null) { const v = zahl(s.psets, "Volumen", "Volume", "NetVolume", "GrossVolume", "Rauminhalt"); if (v) r.volumen = v; }
    if (r.hoehe == null) { const v = zahl(s.psets, "Höhe", "Hoehe", "Height", "Raumhöhe", "Lichte Höhe", "FinishCeilingHeight", "Unbounded Height"); if (v) r.hoehe = v < 100 ? v : runde(v * einheit.laenge, 1000); }
    if (r.flaeche == null || r.volumen == null) {
      const m = geo.grundriss(id);
      if (m) {
        if (r.flaeche == null) { r.flaeche = m.flaeche; r.quelle = "Geometrie"; }
        if (r.hoehe == null) r.hoehe = m.hoehe;
        if (r.volumen == null) r.volumen = m.flaeche * m.hoehe;
      }
    }
    if (r.volumen == null && r.flaeche && r.hoehe) r.volumen = r.flaeche * r.hoehe;
    if (r.flaeche == null) r.quelle = "";
    for (const k of ["flaeche", "flaecheBrutto", "volumen", "hoehe", "umfang"]) if (r[k] != null) r[k] = runde(r[k], k === "hoehe" ? 1000 : 100);
    return r;
  }).sort((a, b) => sortGeschoss(geschosse, a.geschossId, b.geschossId) || String(a.nr).localeCompare(String(b.nr), "de", { numeric: true }));
  melde(0.72, "auswerten");

  // Bauteile: alles, was in einem Geschoss/Gebäude steht, und deren Teile
  const ids = new Set();
  for (const k of enthalten.keys()) if (!RAUMLOS.has(T(k))) ids.add(k);
  for (const k of [...ids]) for (const c of kinder.get(k) || []) if (!RAUMLOS.has(T(c))) ids.add(c);
  const bauteile = [];
  for (const id of ids) {
    const t = T(id), a = A(id), s = saetze(id), gid = geschossVon(id);
    const b = { id, guid: a[0] || "", typ: t, art: ART[t] || artAusTyp(t), kat: KATEGORIE(t), name: a[2] || "", typname: "",
      geschoss: gid != null ? geschossName.get(gid) || "" : "", teilVon: ids.has(eltern.get(id)) ? eltern.get(id) : null,
      psets: s.psets, mengen: s.mengen, material: materialVon(id) };
    const ty = typVon.get(id); if (ty != null) b.typname = A(ty)[2] || "";
    if (/^IFCSLAB/.test(t) && a[8] && a[8].e === "ROOF") { b.kat = "dach"; b.art = "Dachfläche"; }
    if (/^IFC(WINDOW|DOOR)/.test(t)) {
      const h = Number(a[8]), w = Number(a[9]);
      if (h > 0 || w > 0) b.mengen["Abmessungen"] = Object.assign({}, h > 0 && { Höhe: runde(h * einheit.laenge, 1000) }, w > 0 && { Breite: runde(w * einheit.laenge, 1000) });
    }
    if (gid != null) { const g = geschosse.find((x) => x.id === gid); if (g) g.bauteile++; }
    bauteile.push(b);
  }
  // Teile (z. B. Dachplatten eines Daches) bekommen die Farbe/Gruppe des Ganzen
  const nachId = new Map(bauteile.map((b) => [b.id, b]));
  for (const b of bauteile) if (b.teilVon != null && nachId.has(b.teilVon)) b.kat = nachId.get(b.teilVon).kat;
  for (const r of raeume) { const g = geschosse.find((x) => x.id === r.geschossId); if (g) g.raeume++; }
  bauteile.sort((a, b) => a.art.localeCompare(b.art, "de") || sortGeschoss(geschosse, geschossVonName(geschosse, a.geschoss), geschossVonName(geschosse, b.geschoss)) || String(a.name).localeCompare(String(b.name), "de", { numeric: true }));
  const artZahl = new Map();
  for (const b of bauteile) if (b.teilVon == null) { const k = b.art; const x = artZahl.get(k) || { art: k, kat: b.kat, anzahl: 0 }; x.anzahl++; artZahl.set(k, x); }
  const arten = [...artZahl.values()].sort((a, b) => b.anzahl - a.anzahl || a.art.localeCompare(b.art, "de"));
  melde(0.78, "geometrie");

  // 3D
  let geometrie = null;
  if (opt.geometrie !== false) {
    const teile = [];
    const liste = bauteile.map((b) => [b.id, b.kat]).concat(raeume.map((r) => [r.id, "raum"]));
    let dreiecke = 0;
    const grenze = opt.maxDreiecke || 2_000_000;
    for (let k = 0; k < liste.length; k++) {
      const [id, kat] = liste[k];
      const pos = geo.dreiecke(id);
      if (pos && pos.length) { teile.push({ id, kat, pos }); dreiecke += pos.length / 9; }
      if (dreiecke > grenze) { hinweise.push(`Das Modell ist sehr groß. Die 3D-Ansicht zeigt nur die ersten ${Math.round(grenze / 1000)} Tausend Dreiecke.`); break; }
      if (k % 200 === 0) melde(0.78 + 0.2 * (k / liste.length), "geometrie");
    }
    geometrie = verpacken(teile);
    const ohne = bauteile.filter((b) => b.teilVon == null && !teile.some((t) => t.id === b.id) && !(kinder.get(b.id) || []).some((c) => teile.some((t) => t.id === c))).length;
    if (ohne) hinweise.push(`${ohne} Bauteil${ohne === 1 ? "" : "e"} ohne darstellbare Form (z. B. Freiformflächen) fehlen in der 3D-Ansicht, stehen aber in der Liste.`);
  }
  for (const h of geo.hinweise()) hinweise.push(h);
  melde(1, "fertig");

  const summe = (k) => runde(raeume.reduce((s, r) => s + (r[k] || 0), 0), 100);
  return {
    schema, software, dateiDatum, projekt, gebaeude: gebaeude.map(({ name, langname }) => ({ name, langname })),
    einheit: { laenge: einheit.laenge === 0.001 ? "mm" : einheit.laenge === 0.01 ? "cm" : einheit.laenge === 1 ? "m" : String(einheit.laenge) },
    geschosse: geschosse.map(({ id, ...g }) => ({ id, ...g })), raeume, bauteile, arten,
    summen: { raeume: raeume.length, flaeche: summe("flaeche"), volumen: summe("volumen"), bauteile: bauteile.filter((b) => b.teilVon == null).length, entitaeten: typ.size },
    hinweise, geometrie,
  };
}

const artAusTyp = (t) => { const n = t.replace(/^IFC/, "").toLowerCase(); return n.charAt(0).toUpperCase() + n.slice(1); };
const sortGeschoss = (gs, a, b) => { const i = gs.findIndex((g) => g.id === a), j = gs.findIndex((g) => g.id === b); return (i < 0 ? 999 : i) - (j < 0 ? 999 : j); };
const geschossVonName = (gs, n) => { const g = gs.find((x) => x.name === n); return g ? g.id : null; };

// Dreiecke aller Teile in einen gemeinsamen Ursprung (Mitte unten) schieben und als Float32Array ablegen
function verpacken(teile) {
  if (!teile.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of teile) for (let i = 0; i < t.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = t.pos[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  const mitte = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]];
  return {
    ursprung: mitte, groesse: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    teile: teile.map((t) => { const f = new Float32Array(t.pos.length); for (let i = 0; i < f.length; i++) f[i] = t.pos[i] - mitte[i % 3]; return { id: t.id, kat: t.kat, pos: f }; }),
  };
}

// ---------------------------------------------------------------------
//  4. Geometrie
// ---------------------------------------------------------------------
const EINHEIT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; // 3×4, Zeilen: [xx xy xz tx | yx …]
function mal(a, b) {
  const m = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) m[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c];
    m[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3];
  }
  return m;
}
const anwenden = (m, x, y, z, aus) => { aus.push(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]); };
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const achsen = (x, y, z, p, s = 1) => [x[0] * s, y[0] * s, z[0] * s, p[0], x[1] * s, y[1] * s, z[1] * s, p[1], x[2] * s, y[2] * s, z[2] * s, p[2]];

// Ohrenschneiden für ein einfaches Polygon (2D), liefert Index-Tripel
export function dreieckeAusPolygon(pt) {
  const n = pt.length;
  if (n < 3) return [];
  let fl = 0;
  for (let i = 0; i < n; i++) { const a = pt[i], b = pt[(i + 1) % n]; fl += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()];
  if (fl < 0) idx.reverse();
  const aus = [];
  const innen = (p, a, b, c) => {
    const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
    const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
    const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let schutz = n * n + 10;
  while (idx.length > 3 && schutz-- > 0) {
    let gefunden = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
      const a = pt[i0], b = pt[i1], c = pt[i2];
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0) continue;
      let ok = true;
      for (const j of idx) if (j !== i0 && j !== i1 && j !== i2 && innen(pt[j], a, b, c)) { ok = false; break; }
      if (!ok) continue;
      aus.push([i0, i1, i2]); idx.splice(i, 1); gefunden = true; break;
    }
    if (!gefunden) break;
  }
  if (idx.length > 3) for (let i = 1; i < idx.length - 1; i++) aus.push([idx[0], idx[i], idx[i + 1]]); // Notlösung: Fächer
  else if (idx.length === 3) aus.push([idx[0], idx[1], idx[2]]);
  return aus;
}

// A(id) = Argumente, T(id) = Typ, R(wert) = Nummer eines Verweises, lf = Meter je Einheit, wf = Bogenmaß je Winkeleinheit
export function geometrieLeser(A, T, R, lf, wf = 1) {
  const plCache = new Map(), fehlt = new Map();
  const zahlen = (v) => (Array.isArray(v) ? v.map(Number) : []);
  const punkt = (id) => { const c = zahlen(A(id)[0]); return [(c[0] || 0) * lf, (c[1] || 0) * lf, (c[2] || 0) * lf]; };
  const richtung = (id, std) => { if (id == null) return std; const c = zahlen(A(id)[0]); return norm([c[0] || 0, c[1] || 0, c[2] || 0]); };
  function lage(id) { // IfcAxis2Placement2D/3D
    if (id == null) return EINHEIT;
    const t = T(id), a = A(id);
    const p = a[0] ? punkt(R(a[0])) : [0, 0, 0];
    if (t === "IFCAXIS2PLACEMENT2D") { const x = richtung(R(a[1]), [1, 0, 0]); return achsen([x[0], x[1], 0], [-x[1], x[0], 0], [0, 0, 1], p); }
    const zA = richtung(R(a[1]), [0, 0, 1]); let x = richtung(R(a[2]), [1, 0, 0]);
    const d = x[0] * zA[0] + x[1] * zA[1] + x[2] * zA[2];
    x = norm([x[0] - d * zA[0], x[1] - d * zA[1], x[2] - d * zA[2]]);
    if (!Number.isFinite(x[0]) || Math.hypot(...x) < 0.5) x = Math.abs(zA[0]) < 0.9 ? norm(kreuz([0, 1, 0], zA)) : norm(kreuz(zA, [0, 0, 1]));
    return achsen(x, kreuz(zA, x), zA, p);
  }
  function platzierung(id, tiefe = 0) {
    if (id == null || tiefe > 50) return EINHEIT;
    if (plCache.has(id)) return plCache.get(id);
    const a = A(id);
    const m = T(id) === "IFCLOCALPLACEMENT" ? mal(platzierung(R(a[0]), tiefe + 1), lage(R(a[1]))) : EINHEIT;
    plCache.set(id, m);
    return m;
  }
  function transformation(id) { // IfcCartesianTransformationOperator3D
    if (id == null) return EINHEIT;
    const a = A(id), t = T(id);
    const x1 = richtung(R(a[0]), [1, 0, 0]), o = a[2] ? punkt(R(a[2])) : [0, 0, 0], s = Number(a[3]) || 1;
    let zA = richtung(R(a[4]), [0, 0, 1]);
    if (t === "IFCCARTESIANTRANSFORMATIONOPERATOR2D" || t === "IFCCARTESIANTRANSFORMATIONOPERATOR2DNONUNIFORM") zA = [0, 0, 1];
    const x = x1, y = a[1] ? richtung(R(a[1]), [0, 1, 0]) : norm(kreuz(zA, x));
    const m = achsen(x, y, zA, o, s);
    if (/NONUNIFORM/.test(t)) { const s2 = Number(a[5]) || s, s3 = Number(a[6]) || s; for (let r = 0; r < 3; r++) { m[r * 4 + 1] *= s2 / s; m[r * 4 + 2] *= s3 / s; } }
    return m;
  }

  // Kurven → Punktfolge (2D oder 3D, in Metern)
  const kreisBogen = (mx, my, r, w0, w1, n) => { const aus = []; for (let i = 0; i <= n; i++) { const w = w0 + (w1 - w0) * i / n; aus.push([mx + r * Math.cos(w), my + r * Math.sin(w), 0]); } return aus; };
  const bogenDurch3 = (p1, p2, p3) => {
    const ax = p1[0], ay = p1[1], bx = p2[0], by = p2[1], cx = p3[0], cy = p3[1];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-12) return [p1, p3];
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
    const r = Math.hypot(ax - ux, ay - uy);
    const w0 = Math.atan2(ay - uy, ax - ux), w2 = Math.atan2(cy - uy, cx - ux);
    const ccw = ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) > 0;
    const norm2 = (w) => { while (w < 0) w += 2 * Math.PI; return w; };
    const ende = ccw ? norm2(w2 - w0) : -norm2(w0 - w2);
    return kreisBogen(ux, uy, r, w0, w0 + ende, 8);
  };
  function kurve(id, tiefe = 0) {
    if (id == null || tiefe > 6) return [];
    const t = T(id), a = A(id);
    if (t === "IFCPOLYLINE") return (a[0] || []).map((p) => punkt(R(p)));
    if (t === "IFCINDEXEDPOLYCURVE") {
      const pl = A(R(a[0]))[0] || [], P = (k) => { const c = zahlen(pl[k - 1]); return [(c[0] || 0) * lf, (c[1] || 0) * lf, (c[2] || 0) * lf]; };
      if (!Array.isArray(a[1]) || !a[1].length) return pl.map((_, k) => P(k + 1));
      const aus = [];
      for (const s of a[1]) {
        const ix = zahlen(s && s.v);
        if (s && s.t === "IFCARCINDEX" && ix.length === 3) aus.push(...bogenDurch3(P(ix[0]), P(ix[1]), P(ix[2])));
        else for (const k of ix) aus.push(P(k));
      }
      return aus;
    }
    if (t === "IFCCOMPOSITECURVE" || t === "IFCCOMPOSITECURVEONSURFACE") {
      const aus = [];
      for (const s of a[0] || []) {
        const sa = A(R(s)); let pts = kurve(R(sa[2]), tiefe + 1);
        if (sa[1] === false) pts = pts.slice().reverse();
        aus.push(...pts);
      }
      return aus;
    }
    if (t === "IFCCIRCLE" || t === "IFCELLIPSE") {
      const m = lage(R(a[0])), r1 = (Number(a[1]) || 0) * lf, r2 = t === "IFCELLIPSE" ? (Number(a[2]) || 0) * lf : r1;
      const aus = []; for (let i = 0; i < 24; i++) { const w = i / 24 * 2 * Math.PI; anwenden(m, r1 * Math.cos(w), r2 * Math.sin(w), 0, aus); }
      const pts = []; for (let i = 0; i < aus.length; i += 3) pts.push([aus[i], aus[i + 1], aus[i + 2]]); return pts;
    }
    if (t === "IFCTRIMMEDCURVE") {
      const b = R(a[0]), tb = T(b);
      const tp = (l) => { const p = (l || []).find(istRef); return p ? punkt(p.n) : null; };
      const tw = (l) => { const p = (l || []).find((x) => x && typeof x === "object" && x.t === "IFCPARAMETERVALUE"); return p ? Number(p.v) : null; };
      const p1 = tp(a[1]), p2 = tp(a[2]);
      if (tb === "IFCCIRCLE") {
        const ba = A(b), m = lage(R(ba[0])), r = (Number(ba[1]) || 0) * lf;
        const inv = (p) => { const dx = p[0] - m[3], dy = p[1] - m[7]; return Math.atan2(dx * m[1] + dy * m[5], dx * m[0] + dy * m[4]); };
        const grad = [tw(a[1]), tw(a[2])].some((w) => Math.abs(w) > 6.4) ? Math.PI / 180 : wf; // manche Dateien nennen Bogenmaß und schreiben Grad
        let w0 = p1 ? inv(p1) : (tw(a[1]) ?? 0) * grad, w1 = p2 ? inv(p2) : tw(a[2]) == null ? 2 * Math.PI : tw(a[2]) * grad;
        if (a[3] === false) { const h = w0; w0 = w1; w1 = h; }
        while (w1 <= w0) w1 += 2 * Math.PI;
        const pts = []; const n = Math.max(2, Math.ceil((w1 - w0) / (Math.PI / 12)));
        for (let i = 0; i <= n; i++) { const w = w0 + (w1 - w0) * i / n, aus = []; anwenden(m, r * Math.cos(w), r * Math.sin(w), 0, aus); pts.push(aus); }
        if (a[3] === false) pts.reverse();
        return pts;
      }
      if (tb === "IFCLINE") { // Gerade: Punkt + Wert × Richtung
        const ba = A(b), o = punkt(R(ba[0])), v = A(R(ba[1])), d = richtung(R(v[0]), [1, 0, 0]), l = (Number(v[1]) || 1) * lf, an = (w) => o.map((z, k) => z + d[k] * l * w);
        return [p1 || an(tw(a[1]) ?? 0), p2 || an(tw(a[2]) ?? 1)];
      }
      if (tb === "IFCPOLYLINE" && !p1) return kurve(b, tiefe + 1);
      return [p1, p2].filter(Boolean);
    }
    if (t === "IFCBSPLINECURVEWITHKNOTS" || t === "IFCBSPLINECURVE" || t === "IFCRATIONALBSPLINECURVEWITHKNOTS") return (a[1] || []).map((p) => punkt(R(p))); // Stützpunkte genügen als Näherung
    zaehle(t);
    return [];
  }
  const ohneDoppelte = (pts) => { const aus = []; for (const p of pts) { const l = aus[aus.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1], (p[2] || 0) - (l[2] || 0)) > 1e-7) aus.push(p); } if (aus.length > 2) { const f = aus[0], l = aus[aus.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1], (f[2] || 0) - (l[2] || 0)) < 1e-7) aus.pop(); } return aus; };

  // Profile → Liste von Polygonen (2D, in Metern)
  function profil(id, tiefe = 0) {
    if (id == null || tiefe > 4) return [];
    const t = T(id), a = A(id);
    const im = (pts) => { const m = lage(R(a[2])); return pts.map(([x, y]) => [m[0] * x + m[1] * y + m[3], m[4] * x + m[5] * y + m[7]]); };
    if (t === "IFCARBITRARYCLOSEDPROFILEDEF" || t === "IFCARBITRARYPROFILEDEFWITHVOIDS") return [ohneDoppelte(kurve(R(a[2])))];
    if (/^IFC(ROUNDED)?RECTANGLE(HOLLOW)?PROFILEDEF$/.test(t)) { const x = (Number(a[3]) || 0) * lf / 2, y = (Number(a[4]) || 0) * lf / 2; return [im([[-x, -y], [x, -y], [x, y], [-x, y]])]; }
    if (t === "IFCCIRCLEPROFILEDEF" || t === "IFCCIRCLEHOLLOWPROFILEDEF" || t === "IFCELLIPSEPROFILEDEF") {
      const r1 = (Number(a[3]) || 0) * lf, r2 = t === "IFCELLIPSEPROFILEDEF" ? (Number(a[4]) || 0) * lf : r1;
      const pts = []; for (let i = 0; i < 16; i++) { const w = i / 16 * 2 * Math.PI; pts.push([r1 * Math.cos(w), r2 * Math.sin(w)]); } return [im(pts)];
    }
    if (t === "IFCISHAPEPROFILEDEF") {
      const b = (Number(a[3]) || 0) * lf / 2, h = (Number(a[4]) || 0) * lf / 2, s = (Number(a[5]) || 0) * lf / 2, f = (Number(a[6]) || 0) * lf;
      return [im([[-b, -h], [b, -h], [b, -h + f], [s, -h + f], [s, h - f], [b, h - f], [b, h], [-b, h], [-b, h - f], [-s, h - f], [-s, -h + f], [-b, -h + f]])];
    }
    if (/^IFC(L|T|U|C|Z)SHAPEPROFILEDEF$|^IFCTRAPEZIUMPROFILEDEF$/.test(t)) { const x = (Number(a[3]) || 0) * lf / 2, y = (Number(a[4]) || 0) * lf / 2; return [im([[-x, -y], [x, -y], [x, y], [-x, y]])]; }
    if (t === "IFCDERIVEDPROFILEDEF") {
      const m = transformation(R(a[3]));
      return profil(R(a[2]), tiefe + 1).map((pl) => pl.map(([x, y]) => [m[0] * x + m[1] * y + m[3], m[4] * x + m[5] * y + m[7]]));
    }
    if (t === "IFCCOMPOSITEPROFILEDEF") return (a[2] || []).flatMap((p) => profil(R(p), tiefe + 1));
    zaehle(t);
    return [];
  }

  // Körper → Dreiecke (flaches Array x,y,z …)
  function polygon3D(pts, m, aus) {
    const p = ohneDoppelte(pts);
    if (p.length < 3) return;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const flach = az >= ax && az >= ay ? p.map((q) => [q[0], q[1]]) : ax >= ay ? p.map((q) => [q[1], q[2]]) : p.map((q) => [q[2], q[0]]);
    const tri = p.length === 3 ? [[0, 1, 2]] : dreieckeAusPolygon(flach);
    const vorz = az >= ax && az >= ay ? nz : ax >= ay ? nx : ny;
    for (const [i, j, k] of tri) {
      // Umlaufsinn des Originals beibehalten (Normale nach außen)
      const ord = vorz >= 0 ? [i, j, k] : [i, k, j];
      const a = flach[ord[0]], b = flach[ord[1]], c = flach[ord[2]];
      const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const o = (s >= 0) === (vorz >= 0) ? ord : [ord[0], ord[2], ord[1]];
      for (const x of o) anwenden(m, p[x][0], p[x][1], p[x][2] || 0, aus);
    }
  }
  function extrusion(polys, m, d, tiefe, aus) {
    for (const pl0 of polys) {
      const pl = ohneDoppelte(pl0);
      if (pl.length < 3) continue;
      const dx = d[0] * tiefe, dy = d[1] * tiefe, dz = d[2] * tiefe;
      const unten = pl.map(([x, y]) => [x, y, 0]), oben = pl.map(([x, y]) => [x + dx, y + dy, dz]);
      polygon3D(unten.slice().reverse(), m, aus); polygon3D(oben, m, aus);
      let fl = 0; for (let i = 0; i < pl.length; i++) { const a = pl[i], b = pl[(i + 1) % pl.length]; fl += a[0] * b[1] - b[0] * a[1]; }
      for (let i = 0; i < pl.length; i++) {
        let a = i, b = (i + 1) % pl.length; if (fl < 0) [a, b] = [b, a];
        const q = [unten[a], unten[b], oben[b], oben[a]];
        for (const [x, y, z] of [q[0], q[1], q[2], q[0], q[2], q[3]]) anwenden(m, x, y, z, aus);
      }
    }
  }
  function flaechen(faces, m, aus) {
    for (const f of faces || []) {
      const fa = A(R(f)), bounds = (fa[0] || []).map(R).filter((x) => x != null);
      const b = bounds.find((x) => T(x) === "IFCFACEOUTERBOUND") ?? bounds[0];
      if (b == null) continue;
      const ba = A(b), loop = R(ba[0]);
      let pts;
      if (T(loop) === "IFCPOLYLOOP") pts = (A(loop)[0] || []).map((p) => punkt(R(p)));
      else if (T(loop) === "IFCEDGELOOP") pts = (A(loop)[0] || []).flatMap((o) => { // Kanten mit Anfangs- und Endpunkt, Bögen aufgelöst
        const oa = A(R(o)), e = A(R(oa[3])), p = (v) => punkt(R(A(R(v))[0])), von = p(e[0]), nach = p(e[1]), g = R(e[2]);
        let l = [von, nach];
        if (T(g) === "IFCCIRCLE") { const k = A(g), m = lage(R(k[0])), r = (Number(k[1]) || 0) * lf, w = (q) => { const d = [q[0] - m[3], q[1] - m[7], q[2] - m[11]]; return Math.atan2(d[0] * m[1] + d[1] * m[5] + d[2] * m[9], d[0] * m[0] + d[1] * m[4] + d[2] * m[8]); };
          let w0 = w(von), w1 = w(nach); if (e[3] === false) while (w1 >= w0) w1 -= 2 * Math.PI; else while (w1 <= w0) w1 += 2 * Math.PI;
          const n = Math.max(1, Math.ceil(Math.abs(w1 - w0) / (Math.PI / 12))); l = []; for (let i = 0; i <= n; i++) { const x = w0 + ((w1 - w0) * i) / n, aus1 = []; anwenden(m, r * Math.cos(x), r * Math.sin(x), 0, aus1); l.push(aus1); } }
        if (oa[4] === false) l.reverse();
        return l.slice(0, -1);
      });
      else { zaehle(T(loop)); continue; }
      if (ba[1] === false) pts = pts.reverse();
      polygon3D(pts, m, aus);
    }
  }
  function koerper(id, m, aus, tiefe = 0) {
    if (id == null || tiefe > 8) return;
    const t = T(id), a = A(id);
    switch (t) {
      case "IFCEXTRUDEDAREASOLID": case "IFCEXTRUDEDAREASOLIDTAPERED":
        return extrusion(profil(R(a[0])), mal(m, lage(R(a[1]))), richtung(R(a[2]), [0, 0, 1]), (Number(a[3]) || 0) * lf, aus);
      case "IFCBOOLEANCLIPPINGRESULT": case "IFCBOOLEANRESULT": {
        const teil = []; let x = id; const weg = []; // viele Schnitte hintereinander: ohne Rekursion auflösen
        for (let i = 0; i < 500 && /^IFCBOOLEAN/.test(T(x)); i++) { const b = A(x); if (b[0] && b[0].e === "DIFFERENCE") weg.push(R(b[2])); x = R(b[1]); }
        koerper(x, m, teil, tiefe + 1);
        let rest = teil; for (const w of weg.reverse()) rest = abschneiden(rest, w, m);
        for (const v of rest) aus.push(v);
        return;
      }
      case "IFCCSGSOLID": return koerper(R(a[0]), m, aus, tiefe + 1);
      case "IFCFACETEDBREP": case "IFCFACETEDBREPWITHVOIDS": case "IFCMANIFOLDSOLIDBREP":
        return flaechen(A(R(a[0]))[0], m, aus);
      case "IFCCLOSEDSHELL": case "IFCOPENSHELL": case "IFCCONNECTEDFACESET": return flaechen(a[0], m, aus);
      case "IFCSHELLBASEDSURFACEMODEL": case "IFCFACEBASEDSURFACEMODEL":
        for (const s of a[0] || []) flaechen(A(R(s))[0], m, aus); return;
      case "IFCTRIANGULATEDFACESET": case "IFCTRIANGULATEDIRREGULARNETWORK": {
        const k = A(R(a[0]))[0] || [], pn = Array.isArray(a[4]) ? a[4] : null;
        const P = (i) => { const c = zahlen(k[(pn ? pn[i - 1] : i) - 1]); return [(c[0] || 0) * lf, (c[1] || 0) * lf, (c[2] || 0) * lf]; };
        for (const tri of a[3] || []) { const ix = zahlen(tri); if (ix.length === 3) for (const i of ix) { const p = P(i); anwenden(m, p[0], p[1], p[2], aus); } }
        return;
      }
      case "IFCPOLYGONALFACESET": {
        const k = A(R(a[0]))[0] || [], pn = Array.isArray(a[3]) ? a[3] : null;
        const P = (i) => { const c = zahlen(k[(pn ? pn[i - 1] : i) - 1]); return [(c[0] || 0) * lf, (c[1] || 0) * lf, (c[2] || 0) * lf]; };
        for (const f of a[2] || []) polygon3D(zahlen(A(R(f))[0]).map(P), m, aus);
        return;
      }
      case "IFCMAPPEDITEM": {
        const q = A(R(a[0])), mm = mal(mal(m, transformation(R(a[1]))), lage(R(q[0])));
        for (const it of A(R(q[1]))[3] || []) koerper(R(it), mm, aus, tiefe + 1);
        return;
      }
      case "IFCSWEPTDISKSOLID": case "IFCSWEPTDISKSOLIDPOLYGONAL": {
        const pts = kurve(R(a[0])), r = (Number(a[1]) || 0) * lf;
        for (let i = 0; i + 1 < pts.length; i++) rohr(pts[i], pts[i + 1], r, m, aus);
        return;
      }
      case "IFCBLOCK": {
        const x = (Number(a[1]) || 0) * lf, y = (Number(a[2]) || 0) * lf, z = (Number(a[3]) || 0) * lf;
        return extrusion([[[0, 0], [x, 0], [x, y], [0, y]]], mal(m, lage(R(a[0]))), [0, 0, 1], z, aus);
      }
      case "IFCBOUNDINGBOX": {
        const p = punkt(R(a[0])), x = (Number(a[1]) || 0) * lf, y = (Number(a[2]) || 0) * lf, z = (Number(a[3]) || 0) * lf;
        return extrusion([[[p[0], p[1]], [p[0] + x, p[1]], [p[0] + x, p[1] + y], [p[0], p[1] + y]]], mal(m, achsen([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, p[2]])), [0, 0, 1], z, aus);
      }
      default: zaehle(t);
    }
  }
  // Halbraum (Ebene, wahlweise mit Umriss), gerade Körper oder konvexen Körper von Dreiecken abziehen. Andere Schnittkörper bleiben unberücksichtigt.
  // Die Schnittfläche selbst bleibt offen, für Ansicht und Umrisse genügt das.
  function abschneiden(tri, id, m) {
    const t = T(id), a = A(id);
    if (/^IFC(EXTRUDEDAREASOLID|BLOCK|FACETEDBREP)$/.test(t)) {
      if (t !== "IFCEXTRUDEDAREASOLID") { const k = []; koerper(id, m, k); const e = konvex(k); return e ? ohneKeil(tri, e) : tri; }
      const mm = mal(m, lage(R(a[1]))), r = richtung(R(a[2]), [0, 0, 1]), h = (Number(a[3]) || 0) * lf, l = profil(R(a[0])); if (l.length !== 1) return tri; // mit Loch: selten
      const ganz = []; extrusion(l, mm, r, h, ganz); const e = konvex(ganz); if (e) return ohneKeil(tri, e);
      let rest = tri; for (const d of dreieckeAusPolygon(l[0])) { const k = []; extrusion([d.map((i) => l[0][i])], mm, r, h, k); const x = konvex(k); if (x) rest = ohneKeil(rest, x); }
      return rest;
    }
    if (!/^IFC(HALFSPACESOLID|POLYGONALBOUNDEDHALFSPACE|BOXEDHALFSPACE)$/.test(t) || T(R(a[0])) !== "IFCPLANE") return tri;
    const e = mal(m, lage(R(A(R(a[0]))[0]))), vz = a[1] === false ? -1 : 1; // AgreementFlag .T.: Material liegt auf der Gegenseite der Normalen
    const ebene = (n, p) => [n[0], n[1], n[2], n[0] * p[0] + n[1] * p[1] + n[2] * p[2]], h = ebene([e[2] * vz, e[6] * vz, e[10] * vz], [e[3], e[7], e[11]]);
    if (t !== "IFCPOLYGONALBOUNDEDHALFSPACE") return ohneKeil(tri, [h]);
    const l = mal(m, lage(R(a[2]))), u = ohneDoppelte(kurve(R(a[3]))).map((p) => [p[0], p[1]]);
    if (u.length < 3) return tri;
    const welt = (p) => { const w = []; anwenden(l, p[0], p[1], 0, w); return w; }; let rest = tri;
    for (const d of dreieckeAusPolygon(u)) {
      let k = d.map((i) => u[i]); if ((k[1][0] - k[0][0]) * (k[2][1] - k[0][1]) - (k[1][1] - k[0][1]) * (k[2][0] - k[0][0]) < 0) k = [k[0], k[2], k[1]];
      rest = ohneKeil(rest, [h, ...k.map((p, i) => { const q = k[(i + 1) % 3], dx = q[0] - p[0], dy = q[1] - p[1]; return ebene(norm([l[0] * dy - l[1] * dx, l[4] * dy - l[5] * dx, l[8] * dy - l[9] * dx]), welt(p)); })]);
    }
    return rest;
  }
  // Seitenflächen eines konvexen Körpers als Ebenen mit Normale nach außen, sonst null
  function konvex(tri) {
    if (tri.length < 36) return null;
    const mitte = [0, 0, 0], e = []; for (let i = 0; i < tri.length; i++) mitte[i % 3] += tri[i] / (tri.length / 3);
    for (let i = 0; i < tri.length; i += 9) {
      const n = kreuz([tri[i + 3] - tri[i], tri[i + 4] - tri[i + 1], tri[i + 5] - tri[i + 2]], [tri[i + 6] - tri[i], tri[i + 7] - tri[i + 1], tri[i + 8] - tri[i + 2]]), l = Math.hypot(...n); if (l < 1e-7) continue;
      let q = n.map((v) => v / l), d = q[0] * tri[i] + q[1] * tri[i + 1] + q[2] * tri[i + 2]; if (q[0] * mitte[0] + q[1] * mitte[1] + q[2] * mitte[2] > d) { q = q.map((v) => -v); d = -d; }
      if (e.some((x) => Math.abs(x[3] - d) < 1e-3 && x[0] * q[0] + x[1] * q[1] + x[2] * q[2] > 1 - 1e-7)) continue;
      for (let k = 0; k < tri.length; k += 3) if (q[0] * tri[k] + q[1] * tri[k + 1] + q[2] * tri[k + 2] > d + 2e-3) return null;
      e.push([...q, d]); if (e.length > 60) return null;
    }
    return e.length > 3 ? e : null;
  }
  // Zieht den Raum innerhalb aller Ebenen (Normale nach außen) ab: Was außerhalb einer Ebene liegt, bleibt
  function ohneKeil(tri, ebenen) {
    const aus = [], raus = (p) => { for (let i = 1; i + 1 < p.length; i++) aus.push(...p[0], ...p[i], ...p[i + 1]); };
    for (let i = 0; i < tri.length; i += 9) {
      const ganz = [0, 3, 6].map((k) => [tri[i + k], tri[i + k + 1], tri[i + k + 2]]), fern = [], nk = kreuz(ganz[1].map((v, k) => v - ganz[0][k]), ganz[2].map((v, k) => v - ganz[0][k])); let p = ganz;
      for (const [x, y, z, d] of ebenen) {
        const w = p.map((q) => q[0] * x + q[1] * y + q[2] * z - d);
        // Fläche liegt genau auf dem Rand des Schnittkörpers und zeigt in dieselbe Richtung: gehört zum Weggeschnittenen
        if (w.every((v) => v > -1e-5 && v < 1e-5) && nk[0] * x + nk[1] * y + nk[2] * z > 0) continue;
        if (w.every((v) => v > -1e-6)) { fern.push(p); p = []; break; }
        if (w.every((v) => v < 1e-6)) continue;
        const drin = [], drauss = [];
        for (let k = 0; k < p.length; k++) {
          const n = (k + 1) % p.length; if (w[k] >= -1e-6) drauss.push(p[k]); if (w[k] <= 1e-6) drin.push(p[k]);
          if ((w[k] > 1e-6 && w[n] < -1e-6) || (w[k] < -1e-6 && w[n] > 1e-6)) { const f = w[k] / (w[k] - w[n]), s = p[k].map((v, j) => v + (p[n][j] - v) * f); drin.push(s); drauss.push(s); }
        }
        fern.push(drauss); p = drin;
      }
      if (p.length === 3 && !fern.length) continue; // ganz weggeschnitten
      if (!p.length && fern.length === 1) raus(ganz); else fern.forEach(raus);
    }
    return aus;
  }
  function rohr(p, q, r, m, aus) {
    const d = [q[0] - p[0], q[1] - p[1], (q[2] || 0) - (p[2] || 0)], l = Math.hypot(...d);
    if (l < 1e-9 || r <= 0) return;
    const z = norm(d), x = Math.abs(z[2]) < 0.9 ? norm(kreuz([0, 0, 1], z)) : norm(kreuz([0, 1, 0], z));
    const y = kreuz(z, x), n = 8, kreisPkt = [];
    for (let i = 0; i < n; i++) { const w = i / n * 2 * Math.PI; kreisPkt.push([r * Math.cos(w), r * Math.sin(w)]); }
    extrusion([kreisPkt], mal(m, achsen(x, y, z, [p[0], p[1], p[2] || 0])), [0, 0, 1], l, aus);
  }
  function zaehle(t) { if (t) fehlt.set(t, (fehlt.get(t) || 0) + 1); }

  const darstellungen = (id) => {
    const a = A(id);
    const pds = R(a[6]);
    if (pds == null) return [];
    const reps = (A(pds)[2] || []).map(R).filter((x) => x != null);
    const ident = (r) => String(A(r)[1] || "").toLowerCase(), art = (r) => String(A(r)[2] || "").toLowerCase();
    const body = reps.filter((r) => ident(r) === "body" || ident(r) === "facetation");
    if (body.length) return body;
    const fest = reps.filter((r) => /solid|brep|tessellation|mapped|clipping|surface|csg/.test(art(r)));
    return fest.length ? fest : reps.filter((r) => art(r) === "boundingbox" || ident(r) === "box");
  };
  // Größter geschlossener Linienzug der Darstellung „FootPrint“
  const fussabdruck = (id) => {
    let best = null;
    for (const r of (A(R(A(id)[6]))[2] || []).map(R)) if (/^footprint$/i.test(String(A(r)[1] || ""))) for (const it of A(r)[3] || []) for (const c of /SET$/.test(T(R(it))) ? A(R(it))[0] || [] : [it]) {
      const k = kurve(R(c)).map((p) => [p[0], p[1]]); if (k.length > 3 && Math.hypot(k[0][0] - k[k.length - 1][0], k[0][1] - k[k.length - 1][1]) < 1e-4) k.pop(); else continue;
      let f = 0; for (let i = 0; i < k.length; i++) { const q = k[(i + 1) % k.length]; f += k[i][0] * q[1] - q[0] * k[i][1]; }
      if (Math.abs(f) > 0.02 && (!best || Math.abs(f) > best.f)) best = { f: Math.abs(f), k };
    }
    return best && best.k;
  };
  return {
    platz: (id) => platzierung(R(A(id)[5])), kurve, koerper, darstellungen,
    dreiecke(id) {
      const reps = darstellungen(id);
      if (!reps.length) return null;
      const m = platzierung(R(A(id)[5])), aus = [], nurKasten = !/box/i.test(`${A(reps[0])[1]}${A(reps[0])[2]}`) ? null : R((A(reps[0])[3] || [])[0]);
      if (T(nurKasten) === "IFCBOUNDINGBOX") { // Nur ein Umkasten: mit der Grundfläche daneben (FootPrint) wird daraus die echte Form
        const b = A(nurKasten), p = punkt(R(b[0])), h = (Number(b[3]) || 0) * lf, f = fussabdruck(id);
        if (f && h > 0) { extrusion([f], mal(m, achsen([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, p[2]])), [0, 0, 1], h, aus); return aus; }
      }
      for (const r of reps) for (const it of A(r)[3] || []) koerper(R(it), m, aus);
      return aus;
    },
    // Grundfläche und Höhe eines Raums aus einer senkrechten Extrusion
    grundriss(id) {
      for (const r of darstellungen(id)) for (const it of A(r)[3] || []) {
        let x = R(it), m = EINHEIT;
        for (let k = 0; k < 3 && /BOOLEAN/.test(T(x)); k++) x = R(A(x)[1]);
        if (T(x) !== "IFCEXTRUDEDAREASOLID") continue;
        const a = A(x), d = richtung(R(a[2]), [0, 0, 1]), lg = mal(m, lage(R(a[1])));
        if (Math.abs(d[2]) < 0.99 || Math.abs(lg[10]) < 0.99) continue;
        let fl = 0;
        for (const pl of profil(R(a[0]))) { let f = 0; for (let i = 0; i < pl.length; i++) { const p = pl[i], q = pl[(i + 1) % pl.length]; f += p[0] * q[1] - q[0] * p[1]; } fl += Math.abs(f) / 2; }
        const h = (Number(a[3]) || 0) * lf * Math.abs(d[2]);
        if (fl > 0) return { flaeche: fl, hoehe: h };
      }
      return null;
    },
    hinweise() {
      if (!fehlt.size) return [];
      const l = [...fehlt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => `${t.replace(/^IFC/, "")} (${n}×)`);
      return [`Für die 3D-Ansicht nicht umgesetzt: ${l.join(", ")}. Diese Formen fehlen in der Vorschau, die Daten stehen trotzdem in den Listen.`];
    },
  };
}

// ---------------------------------------------------------------------
//  5. Hilfen für Programme, die den Baustein nutzen
// ---------------------------------------------------------------------

// Datei (ArrayBuffer/Uint8Array) in Text wandeln: UTF-8, sonst Latin-1. *.ifczip wird entpackt (async).
export async function dateiZuText(bytes, entpacken) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length > IFC_MAX_BYTES) throw new IfcFehler("zu-gross", `Die Datei ist größer als ${Math.round(IFC_MAX_BYTES / 1048576)} MB. Bitte im CAD-Programm nur einen Teil (z. B. ohne Möbel und Haustechnik) als IFC ausgeben.`);
  if (u8[0] === 0x50 && u8[1] === 0x4b) {
    if (!entpacken) throw new IfcFehler("zip", "Gepackte IFC-Dateien (*.ifczip) kann dieses Programm hier nicht öffnen. Bitte vorher entpacken.");
    return dateiZuText(await entpacken(u8), null);
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(u8); }
  catch (e) { return new TextDecoder("latin1").decode(u8); }
}

// ZIP (ifczip): erste *.ifc-Datei entpacken. braucht DecompressionStream (Browser) oder zlib (Node, über inflate).
export async function zipEntpacken(u8, inflate) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let ende = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { ende = i; break; }
  if (ende < 0) throw new IfcFehler("kaputt", "Die gepackte Datei ist beschädigt.");
  let p = dv.getUint32(ende + 16, true);
  const n = dv.getUint16(ende + 10, true);
  for (let k = 0; k < n; k++) {
    const methode = dv.getUint16(p + 10, true), groesse = dv.getUint32(p + 20, true);
    const lName = dv.getUint16(p + 28, true), lExtra = dv.getUint16(p + 30, true), lKomm = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + lName));
    if (/\.ifc$/i.test(name)) {
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      const roh = u8.subarray(start, start + groesse);
      if (methode === 0) return roh;
      if (methode !== 8) throw new IfcFehler("zip", "Diese gepackte IFC-Datei nutzt ein unbekanntes Packverfahren. Bitte vorher entpacken.");
      if (inflate) return inflate(roh);
      const s = new Blob([roh]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(s).arrayBuffer());
    }
    p += 46 + lName + lExtra + lKomm;
  }
  throw new IfcFehler("zip", "In der gepackten Datei liegt keine *.ifc-Datei.");
}

// Für das Speichern: Modell ohne 3D und, falls zu groß, ohne Bauteil-Eigenschaften
export function zumSpeichern(modell, maxBytes = 1_800_000) {
  const { geometrie, ...rest } = modell;
  const kopie = { ...rest, gekuerzt: "" };
  let s = JSON.stringify(kopie);
  if (s.length <= maxBytes) return kopie;
  kopie.bauteile = rest.bauteile.map(({ psets, mengen, ...b }) => ({ ...b, psets: {}, mengen: {} }));
  kopie.gekuerzt = "eigenschaften";
  s = JSON.stringify(kopie);
  if (s.length <= maxBytes) return kopie;
  kopie.raeume = rest.raeume.map(({ psets, ...r }) => ({ ...r, psets: {} }));
  const proBauteil = s.length / Math.max(1, kopie.bauteile.length);
  kopie.bauteile = kopie.bauteile.slice(0, Math.max(0, Math.floor((maxBytes * 0.8) / proBauteil)));
  kopie.gekuerzt = "bauteile";
  return kopie;
}

// Raumliste als CSV (Semikolon, deutsches Zahlenformat) für Excel
export function raeumeCsv(modell) {
  const z = (v) => (v == null ? "" : String(v).replace(".", ","));
  const t = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const kopf = ["Geschoss", "Raumnummer", "Raumname", "Fläche m²", "Höhe m", "Volumen m³", "Quelle der Fläche", "Außenflächen (Anzahl Raumbegrenzungen)"];
  return "﻿" + [kopf.join(";")].concat(modell.raeume.map((r) => [t(r.geschoss), t(r.nr), t(r.name), z(r.flaeche), z(r.hoehe), z(r.volumen), t(r.quelle), r.grenzen ? r.grenzen.aussen : ""].join(";"))).join("\r\n");
}

// 3D-Form kompakt als Bytes (zum Speichern): [Länge Kopf][Kopf JSON][Füllbytes][Float32-Daten]
export function geometriePacken(g) {
  if (!g || !g.teile || !g.teile.length) return null;
  const kopf = new TextEncoder().encode(JSON.stringify({ v: 1, ursprung: g.ursprung, groesse: g.groesse, teile: g.teile.map((t) => [t.id, t.kat, t.pos.length]) }));
  const start = Math.ceil((4 + kopf.length) / 4) * 4;
  const n = g.teile.reduce((s, t) => s + t.pos.length, 0);
  const aus = new Uint8Array(start + n * 4);
  new DataView(aus.buffer).setUint32(0, kopf.length, true);
  aus.set(kopf, 4);
  const f = new Float32Array(aus.buffer, start, n);
  let o = 0;
  for (const t of g.teile) { f.set(t.pos, o); o += t.pos.length; }
  return aus;
}
export function geometrieEntpacken(u8) {
  const b = u8.byteOffset % 4 ? u8.slice() : u8;
  const lang = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0, true);
  const kopf = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + lang)));
  let o = b.byteOffset + Math.ceil((4 + lang) / 4) * 4;
  const teile = kopf.teile.map(([id, kat, n]) => { const pos = new Float32Array(b.buffer, o, n); o += n * 4; return { id, kat, pos }; });
  return { ursprung: kopf.ursprung, groesse: kopf.groesse, teile };
}
