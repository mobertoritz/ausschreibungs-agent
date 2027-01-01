// =====================================================================
//  IFC-Datei → Gebäude fürs TGA-CAD: Geschosse, Wände, Decken, Fenster, Türen, Räume (Meter)
//  Ohne Oberfläche, läuft im Browser (Nebenfaden: ifc-arbeiter.js), in Node und in den Tests.
//    haus = gebaeudeAusIfc(text, { gebaeude?, drehen?, lage? })
//    ifcUebernehmen(projekt, haus, { geschosse:[{ i, ziel?, name?, kurz? }], aufbau, decke })
//
//  Der Leser der Datei selbst ist ../../ifc/ifc-lesen.js. Hier wird aus den 3D-Körpern ein Grundriss:
//   - Wand: gegenüberliegende Seitenflächen bilden Achse und Dicke. Das geht für jede Schreibweise
//     (Extrusion, Flächenmodell, Schichten als Einzelteile). Runde Wände werden zu kurzen geraden Stücken.
//   - Was über mehrere Geschosse reicht, wird je Geschoss aufgeteilt. Hilfsebenen ohne Inhalt fallen weg.
//   - Lage: Das Haus wird gerade gedreht und auf 0/0 geschoben. haus.lage merkt sich beides,
//     damit die IFC-Ausgabe wieder genau im Modell des Architekten liegt.
// =====================================================================
import { argumente as argumenteLesen, zerlegen, geometrieLeser, IfcFehler } from "../../ifc/ifc-lesen.js";
import { abstand, flaeche, grenzen, median, punktInPoly, runden, schnitt, vereinfachen } from "./geometrie.js";
import { ausrichtung, beheiztAusName, innenpunkt, nutzungAusName, raeumeErgaenzen, wandRichtung, wandUmriss } from "./erkennen.js";
import { rangAusText } from "./geschoss.js";
import { rohreLegen, rohreLesen, rohreUebernehmen } from "./ifc-rohre.js";
import { geraeteLegen, geraeteLesen, geraeteUebernehmen } from "./ifc-geraete.js";
import { geschossUebernehmen, neuesProjekt, rund } from "../modell.js";

const PREFIX = { KILO: 1e3, HECTO: 1e2, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 0.001, MICRO: 1e-6 };
const WAND = ["IFCWALL", "IFCWALLSTANDARDCASE", "IFCWALLELEMENTEDCASE"], FENSTER = ["IFCWINDOW", "IFCWINDOWSTANDARDCASE"], TUER = ["IFCDOOR", "IFCDOORSTANDARDCASE"];
const LOCH = ["IFCOPENINGELEMENT", "IFCOPENINGSTANDARDCASE"], PLATTE = ["IFCSLAB", "IFCSLABSTANDARDCASE", "IFCSLABELEMENTEDCASE"];
// Zur Orientierung im Grundriss hinterlegt, nicht als eigene Bauteile
const DAZU = { Treppen: ["IFCSTAIR", "IFCSTAIRFLIGHT", "IFCRAMP", "IFCRAMPFLIGHT"], Stuetzen: ["IFCCOLUMN", "IFCCOLUMNSTANDARDCASE"], Sanitaer: ["IFCSANITARYTERMINAL", "IFCFLOWTERMINAL"], Einrichtung: ["IFCFURNISHINGELEMENT", "IFCFURNITURE", "IFCSYSTEMFURNITUREELEMENT"] };
const ENGLISCH = [[/bath|shower|ensuite|restroom/i, "bad"], [/toilet|lavatory|powder/i, "wc"], [/kitchen|pantry/i, "kueche"], [/stair/i, "treppenhaus"], [/bed ?room/i, "schlafen"], [/living|lounge/i, "wohnen"], [/dining/i, "essen"], [/office|study|meeting|conference/i, "arbeiten"],
  [/hall|corridor|foyer|entr(y|ance)|lobby|vestibule/i, "flur"], [/laundry|utility/i, "hauswirtschaft"], [/storage|closet|mechanical|electrical|garage|janitor|shaft|roof/i, "nebenraum"]];
const nutzung = (name) => { const n = nutzungAusName(name); return n !== "sonstiges" ? n : (ENGLISCH.find(([r]) => r.test(name || "")) || [0, "sonstiges"])[1]; };
const UNBEHEIZT = /garage|mechanical|electrical|storage|shaft|roof|balcony|terrace|patio|deck|stairwell/i;
const ueberlappung = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
const kennung = (guid, mehr = "") => "i" + String(guid || "").replace(/\$/g, "-").replace(/[^\w-]/g, "") + mehr;

export function gebaeudeAusIfc(text, opt = {}) {
  const melde = opt.fortschritt || (() => {});
  if (/^\s*<\?xml|^\s*<ifcXML/i.test(text.slice(0, 300))) throw new IfcFehler("xml", "Das ist eine IFC-Datei im XML-Format. Bitte als normale IFC-Datei (*.ifc) speichern lassen.");
  if (text.startsWith("\u00d0\u00cf\u0011\u00e0")) throw new IfcFehler("revit", "Das ist ein Revit-Projekt und keine IFC-Datei. In Revit über „Datei → Exportieren → IFC“ ausgeben.");
  const z = zerlegen(text, (a) => melde(a * 0.4, "Datei lesen"));
  const { typ, roh, proTyp } = z, cache = new Map();
  const A = (id) => { if (id == null) return []; let a = cache.get(id); if (!a) { const r = roh.get(id); a = r == null ? [] : argumenteLesen(r); cache.set(id, a); } return a; };
  const T = (id) => typ.get(id) || "", R = (v) => (v !== null && typeof v === "object" && "n" in v ? v.n : null), alle = (...t) => t.flatMap((x) => proTyp.get(x) || []);
  const hinweise = [], sagen = (text, stufe = "info") => hinweise.push({ text, stufe }), wieviele = (n, ein, mehr) => `${n} ${n === 1 ? ein : mehr}`;
  if (z.unvollstaendig) sagen("Die Datei ist am Ende abgeschnitten. Geladen ist, was lesbar war. Lass sie dir am besten noch einmal schicken.", "warnung");

  // --- Kopf und Einheiten ---
  const schema = ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(z.kopf) || [])[1] || "").toUpperCase();
  const app = A(alle("IFCAPPLICATION")[0]), programm = String(app[2] || "").trim();
  let lf = null, wf = 1;
  const faktor = (u, n = 0) => { const t = T(u), a = A(u); if (n > 4) return 1; if (t === "IFCSIUNIT") return PREFIX[a[2] && a[2].e] || 1; if (/^IFCCONVERSIONBASEDUNIT/.test(t)) { const m = A(R(a[3])), v = m[0] && typeof m[0] === "object" ? m[0].v : m[0]; return (Number(v) || 1) * faktor(R(m[1]), n + 1); } return 1; };
  for (const u of A(R(A(alle("IFCPROJECT")[0])[8]) ?? alle("IFCUNITASSIGNMENT")[0])[0] || []) { const id = R(u), art = (A(id)[1] || {}).e; if (art === "LENGTHUNIT") lf = faktor(id); if (art === "PLANEANGLEUNIT") wf = faktor(id); }
  if (lf == null) { lf = 1; sagen("In der Datei steht keine Längeneinheit, angenommen sind Meter. Bitte ein bekanntes Maß prüfen.", "warnung"); }
  const geo = geometrieLeser(A, T, R, lf, wf);

  // --- Beziehungen ---
  const eltern = new Map(), kinder = new Map(), saetze = new Map(), typVon = new Map(), loecher = new Map(), fuellung = new Map(), lochVon = new Map();
  const dazu = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const r of alle("IFCRELAGGREGATES", "IFCRELNESTS")) { const a = A(r), p = R(a[4]); for (const c of a[5] || []) { eltern.set(R(c), p); dazu(kinder, p, R(c)); } }
  for (const r of alle("IFCRELCONTAINEDINSPATIALSTRUCTURE")) { const a = A(r); for (const c of a[4] || []) if (!eltern.has(R(c))) eltern.set(R(c), R(a[5])); }
  for (const r of alle("IFCRELDEFINESBYPROPERTIES")) { const a = A(r); for (const c of a[4] || []) dazu(saetze, R(c), R(a[5])); }
  for (const r of alle("IFCRELDEFINESBYTYPE")) { const a = A(r); for (const c of a[4] || []) typVon.set(R(c), R(a[5])); }
  for (const r of alle("IFCRELVOIDSELEMENT")) { const a = A(r); dazu(loecher, R(a[4]), R(a[5])); lochVon.set(R(a[5]), R(a[4])); }
  for (const r of alle("IFCRELFILLSELEMENT")) { const a = A(r); fuellung.set(R(a[4]), R(a[5])); }
  const obenVon = (id, art) => { let x = id; for (let k = 0; k < 15 && x != null; k++) { if (T(x) === art) return x; x = eltern.has(x) ? eltern.get(x) : lochVon.get(x); } return null; };
  const wert = (id, name) => { // Eigenschaft am Bauteil, sonst am Typ
    for (const s of [...(saetze.get(id) || []), ...((A(typVon.get(id))[5] || []).map(R))]) if (T(s) === "IFCPROPERTYSET") for (const p of A(s)[4] || []) { const a = A(R(p)); if (a[0] === name && a[2] != null) return a[2] && typeof a[2] === "object" && "v" in a[2] ? a[2].v : a[2]; }
    return null;
  };
  // Dreiecke in Weltlage, sonst die der Teile (Wand aus Schichten, Dach aus Flächen)
  const formen = new Map();
  const koerper = (id, n = 0) => { if (n === 0 && formen.has(id)) return formen.get(id); let t = geo.dreiecke(id) || []; if (!t.length && n < 4) for (const k of kinder.get(id) || []) if (!LOCH.includes(T(k))) { const x = koerper(k, n + 1); for (const v of x) t.push(v); } if (n === 0) formen.set(id, t); return t; };

  // --- Gebäude und Geschosse ---
  const haeuser = alle("IFCBUILDING").map((id) => ({ id, name: A(id)[2] || A(id)[7] || "Gebäude", menge: 0 }));
  for (const id of alle(...WAND)) { const h = haeuser.find((x) => x.id === obenVon(id, "IFCBUILDING")); if (h) h.menge++; }
  const haus = haeuser.find((h) => h.id === opt.gebaeude) || [...haeuser].sort((a, b) => b.menge - a.menge)[0] || null, viele = haeuser.filter((h) => h.menge).length > 1;
  const gehoert = (id) => !viele || obenVon(id, "IFCBUILDING") === haus.id;
  let ebenen = alle("IFCBUILDINGSTOREY").filter(gehoert).map((id) => { const a = A(id); return { id, name: String(a[2] || a[7] || "Geschoss").trim(), lang: String(a[7] || "").trim(), z: geo.platz(id)[11], angabe: Number.isFinite(a[9]) ? a[9] * lf : null, raeume: 0, waende: 0, sonst: 0 }; });
  const waende = alle(...WAND).filter(gehoert), fassaden = alle("IFCCURTAINWALL").filter(gehoert), fenster = alle(...FENSTER).filter(gehoert), tueren = alle(...TUER).filter(gehoert), raumIds = alle("IFCSPACE").filter(gehoert);
  const rohre = rohreLesen({ A, T, R, geo, alle, lf, typVon, gehoert, wert }), nurRohre = !waende.length && !fassaden.length && !raumIds.length && rohre.teile.length > 0; // Haustechnikmodell ohne Gebäude
  if (!nurRohre && !waende.length && !fassaden.length && !raumIds.length) throw new IfcFehler("ohne-waende", alle("IFCPIPESEGMENT", "IFCFLOWSEGMENT", "IFCDUCTSEGMENT").length ? "In dieser Datei stecken keine Wände, keine Räume und keine lesbaren Rohre. Bitte ein Architekturmodell laden oder ein Haustechnikmodell mit Rohren. Lüftungskanäle kann das CAD noch nicht übernehmen." : "In dieser Datei stecken keine Wände und keine Räume. Bitte das Architekturmodell laden, nicht nur Tragwerk oder Gelände.");
  if (!ebenen.length) { ebenen = [{ id: null, name: "Erdgeschoss", lang: "", z: null, angabe: 0, raeume: 0, waende: 0, sonst: 0 }]; sagen("In der Datei fehlen die Geschosse. Alles liegt jetzt in einem Geschoss.", "warnung"); }
  melde(0.42, "Wände");

  // --- Wände aus ihren Seitenflächen ---
  const stuecke = [], ohneForm = [], ebeneVon = (id) => obenVon(id, "IFCBUILDINGSTOREY");
  waende.forEach((id, k) => {
    const oeff = (loecher.get(id) || []).map((l) => koerper(l)).filter((t) => t.length), teile = !(geo.darstellungen(id).length) && (kinder.get(id) || []).length > 1;
    const l = wandstuecke(koerper(id), oeff, teile);
    if (!l.length) ohneForm.push(id);
    for (const w of l) stuecke.push({ ...w, id, ebene: ebeneVon(id), aussen: wert(id, "IsExternal") });
    if (k % 50 === 0) melde(0.42 + (0.25 * k) / waende.length, "Wände");
  });
  let glas = 0;
  for (const id of fassaden) { const w = umkasten(koerper(id)); if (!w) { ohneForm.push(id); continue; } glas++; stuecke.push({ ...w, dicke: Math.min(0.3, Math.max(0.08, w.dicke)), id, ebene: ebeneVon(id), aussen: true, fassade: true }); }
  if (ohneForm.length) sagen(`${wieviele(ohneForm.length, "Wand hat", "Wände haben")} in der Datei keine lesbare Form und fehl${ohneForm.length === 1 ? "t" : "en"}.`, "warnung");
  melde(0.68, "Räume");

  // --- Räume ---
  const raeume = []; let raumOhne = 0;
  for (const id of raumIds) {
    const a = A(id), t = koerper(id), g = t.length ? grundflaeche(t) : null, nr = String(a[2] || "").trim(), name = String(a[7] || "").trim();
    if (!g) { raumOhne++; continue; } // Die eigene IFC-Ausgabe schreibt statt der Nummer die innere Kennung (neueId), die soll niemand sehen
    const draussen = (a[9] && a[9].e === "EXTERNAL") || wert(id, "IsExternal") === true;
    raeume.push({ id, guid: a[0], nr: name && nr !== name && !/^[a-z]{1,3}m[a-z0-9]{10,}$/.test(nr) ? nr : "", name: name || nr, ...g, ebene: ebeneVon(id), draussen });
  }
  if (raumOhne) sagen(`${wieviele(raumOhne, "Raum hat", "Räume haben")} in der Datei keine lesbare Grundfläche.`, "warnung");
  // Flächen, die nur andere Räume zusammenfassen (Wohnung, Bruttofläche), sind keine eigenen Räume
  for (const r of raeume) r.mitte = innenpunkt(r.umriss);
  const zonen = new Set(raeume.filter((r) => { const drin = raeume.filter((x) => x !== r && Math.abs(x.z0 - r.z0) < 0.5 && Math.abs(flaeche(x.umriss)) < 0.9 * Math.abs(flaeche(r.umriss)) && punktInPoly(...x.mitte, r.umriss)); return drin.length > 1 && drin.reduce((s, x) => s + Math.abs(flaeche(x.umriss)), 0) > 0.6 * Math.abs(flaeche(r.umriss)); }));
  if (zonen.size) sagen(`${wieviele(zonen.size, "Fläche fasst", "Flächen fassen")} nur andere Räume zusammen und ${zonen.size === 1 ? "ist" : "sind"} weggelassen.`);
  const raumListe = raeume.filter((r) => !zonen.has(r));

  // --- Decken und Bodenplatten ---
  const platten = alle(...PLATTE).filter(gehoert).filter((id) => { const a = A(id); return !(a[8] && a[8].e === "ROOF") && T(eltern.get(id)) !== "IFCROOF"; }).map((id) => { const t = koerper(id); if (!t.length) return null; let z0 = Infinity, z1 = -Infinity; for (let i = 2; i < t.length; i += 3) { if (t[i] < z0) z0 = t[i]; if (t[i] > z1) z1 = t[i]; } const o = grundflaeche(t, true); return { id, z0, z1, dicke: z1 - z0, umriss: o ? o.umriss : null, flaeche: o ? Math.abs(flaeche(o.umriss)) : 0 }; }).filter(Boolean);
  const tragend = platten.filter((p) => p.dicke >= 0.1 && p.dicke <= 0.8 && p.flaeche > 4), unter = (zb) => tragend.filter((p) => zb - p.z1 > -0.06 && zb - p.z1 < 0.45), groesste = (l) => l.reduce((b, p) => (!b || p.flaeche > b.flaeche ? p : b), null);

  // --- Welche Ebenen sind echte Geschosse? ---
  const nachId = new Map(ebenen.map((e) => [e.id, e]));
  if (ebenen[0].id == null) ebenen[0].z = Math.min(...stuecke.map((w) => w.z0), ...raumListe.map((r) => r.z0), ...(nurRohre ? rohre.teile.flatMap((t) => [t.a[2], t.b[2]]) : []));
  for (const r of raumListe) { const e = nachId.get(r.ebene); if (e) e.raeume++; }
  for (const w of stuecke) { const e = nachId.get(w.ebene); if (e && w.z1 - w.z0 > 1.8) e.waende++; }
  for (const id of tueren) { const e = nachId.get(ebeneVon(id)); if (e) e.sonst++; }
  ebenen.sort((a, b) => a.z - b.z);
  if (nurRohre) for (const e of ebenen) { const o = ebenen[ebenen.indexOf(e) + 1]; if (rohre.teile.some((t) => { const z = (t.a[2] + t.b[2]) / 2; return z >= e.z - 0.2 && (!o || z < o.z - 0.2); })) e.sonst++; }
  // Hohe Wände und Fassaden laufen in manchen Dateien durch: Ebene zählt, wenn dort eine Decke liegt und mehrere Wände weitergehen
  for (const e of ebenen) if (e.id != null && !e.raeume && !e.sonst && e.waende <= 2 && (!tragend.length || tragend.some((p) => p.flaeche > 20 && Math.abs(p.z1 - e.z) < 0.3))) e.durch = stuecke.filter((w) => w.z0 < e.z - 1.5 && w.z1 > e.z + 1.8).length;
  let echt = ebenen.filter((e) => e.id == null || e.raeume || e.sonst || e.waende > 2 || e.durch > 2); if (!echt.length) echt = ebenen.filter((e) => e.waende); if (!echt.length) echt = ebenen.slice(0, 1);
  // Fußboden: Unterkante der Räume, wenn sie nahe an der Geschosshöhe liegt
  for (const e of echt) { const z0 = median(raumListe.filter((r) => r.ebene === e.id).map((r) => r.z0)); e.boden = z0 != null && Math.abs(z0 - e.z) < 0.6 ? z0 : e.z; }
  for (const e of echt) { const d = groesste(tragend.filter((p) => p.dicke < 0.45 && p.z0 < e.boden + 0.02 && p.z1 > e.boden + 0.03 && p.z1 < e.boden + 0.35)), r = d && Math.max(0, ...raumListe.filter((x) => Math.abs(x.z0 - e.boden) < 0.6).map((x) => Math.abs(flaeche(x.umriss)))); if (d && d.flaeche > Math.max(20, r)) e.boden = d.z1; } // Platte liegt auf der Ebene: begehbar ist ihre Oberseite
  const zusammen = [];
  echt = echt.reduce((l, e) => { const u = l[l.length - 1]; if (u && e.boden - u.boden < 1.8) { const g = (x) => x.raeume * 5 + x.sonst * 2 + x.waende, [bleibt, geht] = g(e) > g(u) ? [e, u] : [u, e]; zusammen.push(`„${geht.name}“ in „${bleibt.name}“`); bleibt.auch = [...(bleibt.auch || []), geht.id, ...(geht.auch || [])]; l[l.length - 1] = bleibt; } else l.push(e); return l; }, []);
  if (zusammen.length) sagen(`Ebenen mit weniger als 1,80 m Abstand sind zusammengelegt: ${zusammen.join(", ")}.`);
  const weg = ebenen.filter((e) => !echt.includes(e) && !echt.some((x) => (x.auch || []).includes(e.id)));
  if (weg.length) sagen(`Hilfsebenen ohne Räume und Wände sind weggelassen: ${weg.map((e) => `„${e.name}“`).join(", ")}.`);

  // --- Lage: gerade drehen, Hausecke auf 0/0, Erdgeschoss auf ±0 ---
  const null0 = echt.find((e) => (rangAusText(e.name) || rangAusText(e.lang) || {}).rang === 0) || [...echt].sort((a, b) => Math.abs(a.angabe ?? a.z) - Math.abs(b.angabe ?? b.z))[0];
  const nullZ = null0.angabe != null && Math.abs(null0.angabe) <= 3 && Math.abs(null0.angabe) > 0.0005 ? null0.boden - null0.angabe : null0.boden;
  let lage = opt.lage || null;
  if (!lage) {
    const grad = opt.drehen === false ? 0 : hauptrichtung(nurRohre ? rohre.teile.map((t) => [t.a, t.b]) : stuecke.length ? stuecke.map((w) => [w.a, w.b]) : raumListe.flatMap((r) => r.umriss.map((p, i) => [p, r.umriss[(i + 1) % r.umriss.length]])));
    const c = Math.cos(grad), s = Math.sin(grad), pts = [...stuecke.flatMap((w) => wandUmriss(w)), ...raumListe.flatMap((r) => r.umriss), ...(nurRohre ? rohre.teile.flatMap((t) => [t.a, t.b]) : [])].map((p) => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c]);
    const u = grenzen(pts), ux = runden(u.x1), uy = runden(u.y1); lage = { x: ux * c - uy * s, y: ux * s + uy * c, z: nullZ, drehung: (grad * 180) / Math.PI };
  }
  const dr = (lage.drehung * Math.PI) / 180, dc = Math.cos(dr), ds = Math.sin(dr), hin = (p) => { const x = p[0] - lage.x, y = p[1] - lage.y; return [x * dc + y * ds, -x * ds + y * dc]; };
  for (const w of stuecke) { w.a = hin(w.a); w.b = hin(w.b); w.z0 -= lage.z; w.z1 -= lage.z; if (w.oben) w.oben = w.oben.map(([s, h]) => [s, h - lage.z]); }
  for (const r of raumListe) { r.umriss = r.umriss.map(hin); r.mitte = hin(r.mitte); r.z0 -= lage.z; r.z1 -= lage.z; }
  for (const e of echt) { e.boden -= lage.z; e.z -= lage.z; }

  for (const p of platten) { p.z0 -= lage.z; p.z1 -= lage.z; if (p.umriss) p.umriss = p.umriss.map(hin); }

  // --- Decken: Dicke, Unterkante, Fußbodenaufbau ---
  const aufbauten = [], dicken = [];
  echt.forEach((e, i) => {
    const o = echt[i + 1], d = o && groesste(unter(o.boden)), hoch = median(raumListe.filter((r) => r.ebene === e.id || (e.auch || []).includes(r.ebene)).map((r) => r.z1 - r.z0)), wandhoch = median(stuecke.filter((w) => w.ebene === e.id && w.z1 - w.z0 > 1.8).map((w) => w.z1 - e.boden)); // e.auch: zusammengelegte Ebenen
    if (d) { dicken.push(d.dicke); aufbauten.push(Math.max(0, o.boden - d.z1)); }
    e.gesamt = o ? o.boden - e.boden : null;
    const bis = d ? d.z0 - e.boden : null, passt = (h) => h > 1.8 && (e.gesamt == null || h <= e.gesamt + 0.01);
    e.raumhoehe = passt(bis) ? bis : passt(hoch) && (e.gesamt == null || e.gesamt - hoch < 1.5) ? hoch : e.gesamt ? Math.max(1.8, e.gesamt - 0.36) : hoch > 1.8 ? hoch : wandhoch > 1.8 ? wandhoch : 2.5;
    if (!o && hoch > 1.8) e.raumhoehe = hoch;
  });
  const decke = { dicke: dicken.length ? runden(median(dicken), 3) : null, aufbau: aufbauten.length ? runden(median(aufbauten), 3) : null };

  // --- Auf Geschosse verteilen ---
  melde(0.75, "Fenster und Türen");
  const eigene = (e, id) => e.id === id || (e.auch || []).includes(id), geschossBei = (zz) => echt.reduce((b, e) => (zz >= e.boden - 0.35 ? e : b), echt[0]);
  let schraeg = 0, zuHoch = 0;
  for (const e of echt) e.waende = [];
  for (const w of stuecke) {
    let da = false; const mehrere = echt.filter((e) => ueberlappung(w.z0, w.z1, e.boden, e.boden + (e.gesamt || Math.max(e.raumhoehe, w.z1 - e.boden))) > 1.2).length > 1;
    for (const e of echt) {
      const oben = e.boden + (e.gesamt || Math.max(e.raumhoehe, w.z1 - e.boden)), o = ueberlappung(w.z0, w.z1, e.boden, oben);
      if (!(o > 1.2 || o >= 0.5 * (oben - e.boden) || (eigene(e, w.ebene) && o > 0.15))) continue;
      if (w.z0 > e.boden + 1.2) { zuHoch++; da = true; continue; } // Stück nur unter der Decke (Sturz, Schürze): im Grundriss keine Wand
      const kappe = e.gesamt ? e.boden + e.raumhoehe : Infinity, hoehe = Math.min(w.z1, kappe) - e.boden, x = { q: w, id: w.id, a: [...w.a], b: [...w.b], dicke: w.dicke, hoehe, aussen: w.aussen, fassade: w.fassade };
      if (w.oben) { const p = w.oben.map(([s, h]) => [s, Math.min(h, kappe) - e.boden]); if (Math.min(...p.map((q) => q[1])) < hoehe - 0.05) { x.oben = p; schraeg++; } }
      e.waende.push(x); da = true;
    }
    if (!da) { const e = echt.find((y) => eigene(y, w.ebene)); if (e && w.z1 > e.boden + 0.15 && !mehrere) e.waende.push({ q: w, id: w.id, a: [...w.a], b: [...w.b], dicke: w.dicke, hoehe: w.z1 - e.boden, aussen: w.aussen }); }
  }
  if (zuHoch) sagen(`${wieviele(zuHoch, "Wandstück beginnt", "Wandstücke beginnen")} erst über Kopfhöhe (Stürze, Schürzen) und ${zuHoch === 1 ? "ist" : "sind"} nicht im Grundriss.`);
  for (const e of echt) { e.waende = doppelteWeg(e.waende); endenAnschliessen(e.waende); }
  if (glas) sagen(`${wieviele(glas, "Glasfassade ist", "Glasfassaden sind")} als dünne Außenwand mit großem Fenster gezeichnet.`);
  for (const r of raumListe) { const e = echt.find((x) => eigene(x, r.ebene) && r.z0 - x.boden < 1.5 && r.z0 - x.boden > -1.5) || geschossBei(r.z0); (e.raumliste = e.raumliste || []).push(r); }

  // --- Öffnungen ---
  const oeffnungen = [], benutzt = new Set(); let nischen = 0, kleine = 0;
  const kasten = (t) => { const p = []; let z0 = Infinity, z1 = -Infinity; for (let i = 0; i < t.length; i += 3) { p.push(hin([t[i], t[i + 1]])); if (t[i + 2] < z0) z0 = t[i + 2]; if (t[i + 2] > z1) z1 = t[i + 2]; } return { p, z0: z0 - lage.z, z1: z1 - lage.z }; };
  const setzen = (k, wandId, art, guid, unsicher) => { // Quader k in die Wände der Geschosse eintragen
    let n = 0;
    for (const e of echt) {
      const oben = e.boden + (e.gesamt || Infinity), o = ueberlappung(k.z0, k.z1, e.boden, oben); if (o < 0.15 || (o < 0.8 && o < 0.6 * (k.z1 - k.z0))) continue;
      let best = null;
      for (const w of e.waende) {
        if (wandId != null && w.id !== wandId) continue;
        const [c, s] = wandRichtung(w), len = abstand(w.a, w.b), us = k.p.map((q) => (q[0] - w.a[0]) * c + (q[1] - w.a[1]) * s), vs = k.p.map((q) => -(q[0] - w.a[0]) * s + (q[1] - w.a[1]) * c);
        const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), ov = ueberlappung(u0, u1, 0, len), quer = ueberlappung(v0, v1, -w.dicke / 2, w.dicke / 2);
        if (ov < 0.6 * (u1 - u0) || quer <= 0.005 || (u1 - u0) < 0.05 || (v1 - v0) > (u1 - u0) * 1.5 + w.dicke + 0.6) continue;
        if (!best || ov > best.ov + 0.01) best = { w, u0: Math.max(0, u0), u1: Math.min(len, u1), ov, quer };
      }
      if (!best) continue;
      n++;
      const { w } = best, breite = best.u1 - best.u0, br = Math.max(0, k.z0 - e.boden), hoehe = Math.min(k.z1, oben) - e.boden - br;
      if (!art && best.quer < 0.6 * w.dicke) { nischen++; continue; }
      if (!art && breite < 0.4 && hoehe < 0.4) { kleine++; (e.linien = e.linien || []).push(["Vorhandene Durchbrüche", quadrat(w, best.u0, best.u1)]); continue; }
      const stumm = br < 0.1 || (art === "tuer" && br < 0.35);
      const x = { guid, wand: w, art: art || (stumm && hoehe > 1.5 ? "durchgang" : "fenster"), mitte: (best.u0 + best.u1) / 2, breite, hoehe, bruestung: stumm ? 0 : br, unsicher: unsicher || (!art && !(stumm && hoehe > 1.5) ? "Öffnung ohne Fenster in der Datei" : null) };
      if (stumm) x.hoehe = Math.min(k.z1, oben) - e.boden;
      (e.oeffnungen = e.oeffnungen || []).push(x);
    }
    return n;
  };
  for (const id of waende) for (const l of loecher.get(id) || []) {
    const t = koerper(l), f = fuellung.get(l); if (!t.length) continue;
    if (setzen(kasten(t), id, f == null ? null : FENSTER.includes(T(f)) ? "fenster" : TUER.includes(T(f)) ? "tuer" : null, A(f ?? l)[0]) && f != null) benutzt.add(f);
  }
  // Wände, die am Fenster einfach aufhören und dahinter weitergehen: Lücke schließen, dann passt das Fenster hinein
  const luecke = (k, art, guid) => {
    const m = [0, 1].map((i) => (Math.min(...k.p.map((q) => q[i])) + Math.max(...k.p.map((q) => q[i]))) / 2); let n = 0;
    for (const e of echt) {
      const oben = e.boden + (e.gesamt || Infinity), o = ueberlappung(k.z0, k.z1, e.boden, oben); if (o < 0.15 || (o < 0.8 && o < 0.6 * (k.z1 - k.z0))) continue;
      const kand = [];
      for (const w of e.waende) {
        const [c, s] = wandRichtung(w), len = abstand(w.a, w.b), us = k.p.map((q) => (q[0] - w.a[0]) * c + (q[1] - w.a[1]) * s), vs = k.p.map((q) => -(q[0] - w.a[0]) * s + (q[1] - w.a[1]) * c), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), quer = Math.max(v0 - w.dicke / 2, -w.dicke / 2 - v1);
        if (u1 - u0 < 0.3 || v1 - v0 > (u1 - u0) * 0.9 || quer > 0.2) continue;
        const um = (m[0] - w.a[0]) * c + (m[1] - w.a[1]) * s; if (um > 0 && um < len) continue;
        if (u0 > len - 0.3 && u0 < len + 0.35) kand.push({ w, ende: "b", u0, u1, len, c, s, quer }); else if (u1 < 0.3 && u1 > -0.35) kand.push({ w, ende: "a", u0, u1, len, c, s, quer });
      }
      if (!kand.length) continue;
      const fertig = new Set();
      for (const x of kand.sort((a, b) => a.quer - b.quer || b.len - a.len)) {
        if (fertig.has(x.w)) continue;
        const y = kand.find((q) => { if (q === x || fertig.has(q.w)) return false; const gleich = q.c * x.c + q.s * x.s, v = -(q.w.a[0] - x.w.a[0]) * x.s + (q.w.a[1] - x.w.a[1]) * x.c; return Math.abs(gleich) > 0.999 && (gleich > 0 ? q.ende !== x.ende : q.ende === x.ende) && Math.abs(v) < 0.03 && Math.abs(q.w.dicke - x.w.dicke) < 0.03; });
        if (!y && (n || x.quer > 0.02)) continue; // Zweite Schale nur, wenn sie auf beiden Seiten weitergeht
        const ziel = y && y.w[y.ende === "a" ? "b" : "a"], u = x.ende === "b" ? x.u1 + 0.02 : x.u0 - 0.02, alt = x.w[x.ende], neu = ziel || [x.w.a[0] + x.c * u, x.w.a[1] + x.s * u];
        if (x.w.oben && x.ende === "a") { const d = abstand(alt, neu); x.w.oben = x.w.oben.map(([p, h]) => [p + d, h]); }
        x.w[x.ende] = [...neu]; x.w.hoehe = Math.max(x.w.hoehe, y ? y.w.hoehe : 0, Math.min(k.z1, oben) - e.boden); if (y && (y.w.oben || x.w.oben)) delete x.w.oben;
        for (const q of e.oeffnungen || []) { if (q.wand === x.w && x.ende === "a") q.mitte += abstand(alt, neu); if (y && q.wand === y.w) { const p = [y.w.a[0] + y.c * q.mitte, y.w.a[1] + y.s * q.mitte]; q.wand = x.w; q.mitte = abstand(x.w.a, p); } }
        if (y) { e.waende = e.waende.filter((w) => w !== y.w); fertig.add(y.w); } fertig.add(x.w);
        const a = x.w.a, u0 = Math.min(...k.p.map((q) => (q[0] - a[0]) * x.c + (q[1] - a[1]) * x.s)), u1 = Math.max(...k.p.map((q) => (q[0] - a[0]) * x.c + (q[1] - a[1]) * x.s)), br = Math.max(0, k.z0 - e.boden), stumm = br < 0.1 || (art === "tuer" && br < 0.35), z1 = Math.min(k.z1, oben) - e.boden;
        (e.oeffnungen = e.oeffnungen || []).push({ guid, wand: x.w, art, mitte: (u0 + u1) / 2, breite: u1 - u0, hoehe: stumm ? z1 : z1 - br, bruestung: stumm ? 0 : br, unsicher: null }); n++;
      }
    }
    return n;
  };
  let ohneWand = 0;
  for (const [liste, art] of [[fenster, "fenster"], [tueren, "tuer"]]) for (const id of liste) {
    if (benutzt.has(id) || obenVon(eltern.get(id), "IFCCURTAINWALL") != null && art === "fenster") continue;
    const t = koerper(id), fassade = obenVon(eltern.get(id), "IFCCURTAINWALL"); if (!t.length) continue;
    const k = kasten(t), gr = grenzen(k.p); if (k.z1 - k.z0 < 0.25 || Math.hypot(gr.x2 - gr.x1, gr.y2 - gr.y1) < 0.55) continue; // Fensterbank, Schwelle, Zarge: nur ein Einzelteil
    k.p = schmal(k.p, Number(A(id)[9]) * lf); // Drücker und Aufschlag stehen über: auf die Breite der Tür begrenzen
    if (!setzen(k, fassade, art, A(id)[0]) && !(fassade != null && setzen(k, null, art, A(id)[0])) && !luecke(k, art, A(id)[0])) ohneWand++;
  }
  if (ohneWand) sagen(`${wieviele(ohneWand, "Fenster oder Tür liegt", "Fenster oder Türen liegen")} in keiner Wand (zum Beispiel Dachfenster) und fehl${ohneWand === 1 ? "t" : "en"}.`);
  if (nischen) sagen(`${wieviele(nischen, "Nische", "Nischen")} in Wänden ${nischen === 1 ? "ist" : "sind"} nicht eingetragen.`);
  if (kleine) sagen(`${wieviele(kleine, "kleiner Durchbruch", "kleine Durchbrüche")} aus der Datei ${kleine === 1 ? "liegt" : "liegen"} als Linien im Hintergrund.`);

  // --- Fertige Geschosse ---
  melde(0.85, "Geschosse"); let ohneRaeume = 0;
  const vergeben = new Map(), neueKennung = (guid) => { const n = (vergeben.get(guid) || 0) + 1; vergeben.set(guid, n); return kennung(guid || "x", n > 1 ? "_" + n : ""); };
  const geschosse = echt.map((e, i) => {
    const waendeNeu = new Map(), wl = e.waende.filter((w) => abstand(w.a, w.b) > 0.05).map((w) => { const x = { id: neueKennung(A(w.id)[0]), a: w.a.map((v) => runden(v)), b: w.b.map((v) => runden(v)), dicke: runden(w.dicke), hoehe: runden(w.hoehe), art: w.aussen === true ? "aussen" : "innen", unsicher: null, ...(w.oben ? { oben: w.oben.map(([s, h]) => [runden(s), runden(h)]) } : {}) }; waendeNeu.set(w, x); return x; });
    const ol = [], frei = (w, u0, u1, z0, z1) => !ol.some((o) => o.wand === w.id && ueberlappung(o.abstand - o.breite / 2, o.abstand + o.breite / 2, u0, u1) > 0.05 && ueberlappung(o.bruestung, o.bruestung + o.hoehe, z0, z1) > 0.05);
    for (const o of [...(e.oeffnungen || [])].sort((a, b) => (a.unsicher ? 1 : 0) - (b.unsicher ? 1 : 0))) { const w = waendeNeu.get(o.wand); if (!w || !frei(w, o.mitte - o.breite / 2, o.mitte + o.breite / 2, o.bruestung, o.bruestung + o.hoehe)) continue; ol.push({ id: neueKennung(o.guid), wand: w.id, art: o.art, abstand: runden(o.mitte), breite: runden(o.breite), hoehe: runden(o.hoehe), bruestung: runden(o.bruestung), unsicher: o.unsicher || null }); }
    for (const w of e.waende) if (w.fassade && waendeNeu.has(w)) glasflaechen(waendeNeu.get(w), ol, neueKennung, A(w.id)[0]);
    const rl = (e.raumliste || []).map((r) => { const h = r.z1 - r.z0; return { id: neueKennung(r.guid), nr: r.nr, name: r.name || "Raum", nutzung: nutzung(r.name), umriss: r.umriss.map((p) => p.map((v) => runden(v))), hoehe: runden(h > 1.5 ? h : e.raumhoehe), beheizt: !r.draussen && beheiztAusName(r.name) && !UNBEHEIZT.test(r.name), unsicher: r.name ? null : "Raumname fehlt", flaeche: runden(Math.abs(flaeche(r.umriss)), 2) }; });
    // Innen oder außen und, falls die Datei keine Räume hat, Räume zwischen den Wänden
    let gefunden = false;
    if (wl.length) {
      const g = raeumeErgaenzen({ waende: wl.map((w) => ({ ...w })), oeffnungen: ol.map((o) => ({ ...o })), raeume: [], warnungen: [] }, null, {});
      for (const w of g.waende) { const x = wl.find((y) => y.id === w.id); if (!w.unsicher) x.art = w.art; } // unsicher: grenzt an keinen Raum, dann gilt die Angabe der Datei
      if (!rl.length && g.raeume.length) { gefunden = true; ohneRaeume++; for (const r of g.raeume) rl.push({ id: `ir${i}_${r.id}`, nr: "", name: r.name, nutzung: "sonstiges", umriss: r.polygon, hoehe: runden(e.raumhoehe), beheizt: true, unsicher: "Aus den Wänden erkannt, Raumname fehlt", flaeche: r.flaeche }); }
    }
    return { name: e.name, kurz: kurzname(e, i, echt.indexOf(null0)), z: runden(e.boden), raumhoehe: runden(e.raumhoehe), hoehe: e.gesamt ? runden(e.gesamt) : null, waende: wl, oeffnungen: ol.map(({ art, ...o }) => ({ ...o, art: art === "fenster" ? "fenster" : "tuer", ...(art === "durchgang" ? { durchgang: true } : {}) })), raeume: rl, erkannt: gefunden, vorschlag: !(/roof|dach(?!g)|dak$/i.test(e.name) && !ol.length), _e: e };
  }).filter((g) => g.waende.length || g.raeume.length || nurRohre);
  if (!geschosse.length) throw new IfcFehler("ohne-form", "Die Wände in dieser Datei haben keine lesbare Form. Bitte die Datei noch einmal ausgeben lassen, am besten als „IFC4 Reference View“ oder „IFC2x3 Coordination View“.");
  if (ohneRaeume) sagen(`${ohneRaeume === geschosse.length ? "In der Datei fehlen die Räume" : `In ${wieviele(ohneRaeume, "Geschoss", "Geschossen")} fehlen die Räume`}. Sie sind aus den Wänden erkannt und heißen „Raum 1“, „Raum 2“. Namen kannst du nach dem Übernehmen in FreeCAD ändern. Oder den Architekten bitten, die Räume mit auszugeben.`, "warnung");
  const leer = geschosse.filter((g) => !g.raeume.length); if (leer.length && !nurRohre) sagen(`Ohne Räume: ${leer.map((g) => `„${g.name}“`).join(", ")}. Die Wände bilden dort keine geschlossenen Flächen.`, "warnung");

  // --- Hintergrund: Treppen, Stützen, Deckenränder, Sanitär und Möbel aus der Datei ---
  melde(0.9, "Hintergrund");
  const geraete = geraeteLesen({ A, T, alle, geo, typVon, gehoert, wert, koerper, kanten }), alsGeraet = new Set(geraete.map((g) => g.id)); // die zeichnet hintergrundMitGeraeten(), falls sie nicht übernommen werden
  for (const [layer, arten] of Object.entries(DAZU)) for (const id of alle(...arten).filter(gehoert)) {
    if (alsGeraet.has(id)) continue;
    if (layer === "Sanitaer" && /light|leuchte|lamp|steckdose|outlet|air|luft|diffus/i.test(`${A(id)[2] || ""} ${A(id)[4] || ""}`)) continue;
    if (arten.includes(T(eltern.get(id)))) continue; // Treppenlauf steckt schon in der Treppe
    const t = koerper(id); if (!t.length) continue;
    let z0 = Infinity; for (let i = 2; i < t.length; i += 3) if (t[i] < z0) z0 = t[i];
    const e = geschossBei(z0 - lage.z + 0.1); (e.linien = e.linien || []).push([{ Stuetzen: "Stützen", Sanitaer: "Sanitär (Architekt)" }[layer] || layer, kanten(t).map((l) => [hin(l[0]), hin(l[1])])]);
  }
  for (const p of platten) { const e = echt.find((x) => Math.abs(x.boden - p.z1) < 0.45); if (!e) continue; e.linien = e.linien || [];
    if (p.umriss) e.linien.push(["Deckenränder", p.umriss.map((q, i) => [q, p.umriss[(i + 1) % p.umriss.length]])]);
    for (const l of loecher.get(p.id) || []) { const t = koerper(l), g = t.length && grundflaeche(t); if (g) { const u = g.umriss.map(hin); e.linien.push(["Deckenöffnungen", u.map((q, i) => [q, u[(i + 1) % u.length]])]); } } }
  for (const g of geschosse) { const h = { layer: [], linien: [], texte: [] }; for (const [name, l] of g._e.linien || []) { let n = h.layer.indexOf(name); if (n < 0) n = h.layer.push(name) - 1; for (const [a, b] of l) if (h.linien.length < 40000 && abstand(a, b) > 0.004) h.linien.push([runden(a[0]), runden(a[1]), runden(b[0]), runden(b[1]), n]); } g.hintergrund = h.linien.length ? h : null; delete g._e; }

  // --- Norden: TrueNorth der Datei, um die Drehung berichtigt. Grad gegen den Uhrzeigersinn von „oben“ ---
  let nord = null; for (const k of alle("IFCGEOMETRICREPRESENTATIONCONTEXT")) { const d = A(R(A(k)[5]))[0]; if (d && Number.isFinite(d[0]) && Number.isFinite(d[1])) { nord = runden((((Math.atan2(-d[0], d[1]) * 180) / Math.PI - lage.drehung + 540) % 360) - 180, 2); break; } }
  if (schraeg) sagen(`${wieviele(schraeg, "Wand ist", "Wände sind")} oben schräg (Dach). Die Schräge ist in 3D und im Schnitt zu sehen.`);
  if (Math.hypot(lage.x, lage.y) > 1000) sagen("Das Haus liegt in der Datei weit vom Nullpunkt (Landeskoordinaten). Hier liegt es auf 0/0, die IFC-Ausgabe legt es wieder an die alte Stelle.");
  melde(1, "fertig");
  return { schema: schema || "IFC", programm, projekt: String(A(alle("IFCPROJECT")[0])[2] || A(alle("IFCPROJECT")[0])[5] || "").trim(), einheit: { 0.001: "mm", 0.01: "cm", 1: "m" }[lf] || (Math.abs(lf - 0.3048) < 1e-4 ? "Fuß" : Math.abs(lf - 0.0254) < 1e-4 ? "Zoll" : `${lf} m`), gebaeude: haeuser.filter((h) => h.menge), gewaehlt: haus && haus.id, geschosse, decke, lage, nord, hinweise, nurRohre, geraete: geraeteLegen(geraete, hin, lage.z),
    rohre: rohre.teile.length || rohre.krumm.length ? rohreLegen(rohre, (q) => [...hin(q), q[2] - lage.z]) : null };
}

function kurzname(e, i, null0) {
  const r = rangAusText(e.name) || rangAusText(e.lang);
  if (r) return r.rang >= 100 ? "DG" : r.rang === 0 ? "EG" : r.rang > 0 ? (r.genau ? `${r.rang}. OG` : "OG") : r.rang === -1 ? "KG" : `${-r.rang}. UG`;
  if (/roof|dach|attic|dak$/i.test(e.name)) return "DG";
  const rang = i - null0; return rang === 0 ? "EG" : rang > 0 ? `${rang}. OG` : rang === -1 ? "UG" : `${-rang}. UG`;
}

// Vorherrschende Richtung der Strecken (0 bis 90 Grad), als Drehung zwischen -45 und 45 Grad im Bogenmaß
function hauptrichtung(strecken) {
  const V = Math.PI / 2, l = strecken.map(([a, b]) => ({ w: ((Math.atan2(b[1] - a[1], b[0] - a[0]) % V) + V) % V, l: abstand(a, b) })).filter((x) => x.l > 0.3); if (!l.length) return 0;
  const faecher = new Float64Array(180); for (const x of l) faecher[Math.floor((x.w / V) * 180) % 180] += x.l;
  let k = 0; for (let i = 1; i < 180; i++) if (faecher[i] + faecher[(i + 1) % 180] > faecher[k] + faecher[(k + 1) % 180]) k = i;
  const um = ((k + 1) / 180) * V; let s = 0, g = 0;
  for (const x of l) { let d = x.w - um; if (d > V / 2) d -= V; if (d < -V / 2) d += V; if (Math.abs(d) < 0.012) { s += d * x.l; g += x.l; } }
  let w = um + (g ? s / g : 0); if (w > V / 2) w -= V;
  return Math.abs(w) < 1e-5 ? 0 : w;
}

// ---------------------------------------------------------------------
//  Dreiecke → Wandstücke
// ---------------------------------------------------------------------
// Senkrechte Flächen nach Ebene sammeln: { n:[x,y], d, t:[x,y], v:[[von,bis]…], z0, z1, fl, tri }. Bezug: p0
function seiten(tri, p0) {
  const l = []; let vol = 0;
  for (let i = 0; i < tri.length; i += 9) {
    const a = [tri[i] - p0[0], tri[i + 1] - p0[1], tri[i + 2] - p0[2]], b = [tri[i + 3] - p0[0], tri[i + 4] - p0[1], tri[i + 5] - p0[2]], c = [tri[i + 6] - p0[0], tri[i + 7] - p0[1], tri[i + 8] - p0[2]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], f = Math.hypot(...n);
    if (f < 1e-7) continue;
    vol += a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
    if (Math.abs(n[2]) > 0.05 * f) continue;
    const q = Math.hypot(n[0], n[1]), nx = n[0] / q, ny = n[1] / q, d = (nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1])) / 3, s = [a, b, c].map((p) => -ny * p[0] + nx * p[1]), z = [a[2], b[2], c[2]];
    const von = Math.min(...s), bis = Math.max(...s);
    let g = l.find((x) => x.n[0] * nx + x.n[1] * ny > 0.99998 && Math.abs(x.d - d) < 0.004);
    if (!g) l.push((g = { n: [nx, ny], d, t: [-ny, nx], v: [], z0: Infinity, z1: -Infinity, fl: 0, tri: [] }));
    g.v.push([von, bis]); g.z0 = Math.min(g.z0, ...z); g.z1 = Math.max(g.z1, ...z); g.fl += f / 2; g.tri.push([s, z]);
  }
  if (vol < 0) for (const g of l) { g.n = [-g.n[0], -g.n[1]]; g.d = -g.d; g.t = [-g.t[0], -g.t[1]]; g.v = g.v.map(([a, b]) => [-b, -a]); for (const x of g.tri) x[0] = x[0].map((w) => -w); } // Flächen zeigen nach innen
  return l;
}
const vereinen = (v, luecke = 0.02, zu = () => false) => { const s = [...v].sort((a, b) => a[0] - b[0]), aus = []; for (const [a, b] of s) { const l = aus[aus.length - 1]; if (l && (a - l[1] < luecke || zu(l[1], a))) l[1] = Math.max(l[1], b); else aus.push([a, b]); } return aus; };

function wandstuecke(tri, oeff, teile) {
  if (tri.length < 9) return [];
  const p0 = [tri[0], tri[1], tri[2]], g = seiten(tri, p0).filter((x) => x.fl > 0.01); let zMin = Infinity, zMax = -Infinity; for (let i = 2; i < tri.length; i += 3) { if (tri[i] < zMin) zMin = tri[i]; if (tri[i] > zMax) zMax = tri[i]; }
  const loch = oeff.map((t) => { const p = []; for (let i = 0; i < t.length; i += 3) p.push([t[i] - p0[0], t[i + 1] - p0[1]]); return p; });
  for (const x of g) x.v = vereinen(x.v, 0.02, (a, b) => loch.some((p) => { const s = p.map((q) => q[0] * x.t[0] + q[1] * x.t[1]), m = p.map((q) => q[0] * x.n[0] + q[1] * x.n[1]); return Math.min(...s) < a + 0.03 && Math.max(...s) > b - 0.03 && Math.min(...m) < x.d + 0.05 && Math.max(...m) > x.d - 1; }));
  // Paare: Rücken an Rücken, Abstand = Dicke
  const paare = [];
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const a = g[i], b = g[j]; if (a.n[0] * b.n[0] + a.n[1] * b.n[1] > -0.9995) continue;
    const dicke = a.d + b.d; if (dicke < 0.02 || dicke > 1.5) continue;
    const gegen = b.v.map(([u, v]) => [-v, -u]);
    for (const x of a.v) for (const y of gegen) { const l = ueberlappung(x[0], x[1], y[0], y[1]); if (l > 0.08 && l > dicke * 0.8) paare.push({ a, b, dicke, x, y, l, hoch: Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) }); }
  }
  paare.sort((p, q) => { const f = q.l - p.l; return Math.abs(f) > 0.25 * Math.max(p.l, q.l) ? f : teile ? q.dicke - p.dicke : p.dicke - q.dicke; });
  let aus = []; const belegt = [], frei = (s, [u, v]) => { let l = [[u, v]]; for (const b of belegt) if (b.s === s) l = l.flatMap(([a, e]) => (b.v < a + 1e-6 || b.u > e - 1e-6 ? [[a, e]] : [[a, b.u], [b.v, e]].filter(([m, n]) => n - m > 1e-3))); return l; };
  const imKasten = (p, w) => { const dx = p[0] - w.m[0], dy = p[1] - w.m[1]; return Math.abs(dx * w.t[0] + dy * w.t[1]) < w.l / 2 + 0.01 && Math.abs(dx * w.n[0] + dy * w.n[1]) < w.dicke / 2 + 0.01; };
  for (const p of paare) for (const fa of frei(p.a, p.x)) for (const fb of frei(p.b, [-p.y[1], -p.y[0]])) {
    const y = [-fb[1], -fb[0]], l = ueberlappung(fa[0], fa[1], y[0], y[1]); if (l < 0.08 || l < p.dicke * 0.8 || p.hoch < 0.1) continue;
    // Gehrung: Achse endet in der Mitte zwischen langer und kurzer Seite. Läuft eine Seite viel weiter, endet das Stück dort, wo beide aufhören
    const ende = (m, n) => (Math.abs(m - n) < p.dicke * 1.3 + 0.02 ? (m + n) / 2 : null), u = ende(fa[0], y[0]) ?? Math.max(fa[0], y[0]), v = ende(fa[1], y[1]) ?? Math.min(fa[1], y[1]); if (v - u < 0.05) continue;
    const m = p.a.d - p.dicke / 2, at = (s) => [p.a.n[0] * m + p.a.t[0] * s, p.a.n[1] * m + p.a.t[1] * s], mitte = at((u + v) / 2), w = { a: at(u), b: at(v), m: mitte, t: p.a.t, n: p.a.n, l: v - u, dicke: p.dicke, s: p.a, u, z0: Math.min(p.a.z0, p.b.z0), z1: Math.max(p.a.z1, p.b.z1) };
    if (aus.some((x) => imKasten(w.m, x) && Math.abs(x.t[0] * w.t[0] + x.t[1] * w.t[1]) < 0.9 && w.l < x.dicke + 0.05)) continue; // Stirnseiten einer Wand sind kein eigenes Stück
    if (aus.some((x) => imKasten(w.m, x) && imKasten(at(u + 0.02), x) && imKasten(at(v - 0.02), x))) continue; // Schicht im Inneren
    aus.push(w); belegt.push({ s: p.a, u: Math.min(u, fa[0] > u - p.dicke * 1.3 ? fa[0] : u), v: Math.max(v, fa[1] < v + p.dicke * 1.3 ? fa[1] : v) }, { s: p.b, u: -Math.max(v, y[1] < v + p.dicke * 1.3 ? y[1] : v), v: -Math.min(u, y[0] > u - p.dicke * 1.3 ? y[0] : u) });
  }
  aus = nischenSchliessen(aus);
  if (!aus.length) { const k = umkasten(tri); return k && k.dicke <= 1.5 && abstand(k.a, k.b) > k.dicke ? [k] : []; }
  return aus.map((w) => { const oben = oberkante(w); return { a: [w.a[0] + p0[0], w.a[1] + p0[1]], b: [w.b[0] + p0[0], w.b[1] + p0[1]], dicke: w.dicke, z0: (aus.length > 1 ? w.z0 + p0[2] : zMin), z1: oben ? Math.max(...oben.map((q) => q[1])) + p0[2] : aus.length > 1 ? w.z1 + p0[2] : zMax, ...(oben ? { oben: oben.map(([s, h]) => [s, h + p0[2]]) } : {}) }; });
}
// Dünneres Stück zwischen zwei gleich dicken auf derselben Außenseite ist eine Nische: durchgehende Wand daraus machen
function nischenSchliessen(l) {
  for (let geaendert = true; geaendert;) {
    geaendert = false;
    for (const x of l) for (const y of l) {
      if (x === y || Math.abs(x.dicke - y.dicke) > 0.005 || x.t[0] * y.t[0] + x.t[1] * y.t[1] < 0.9999 || Math.abs((y.m[0] - x.m[0]) * x.n[0] + (y.m[1] - x.m[1]) * x.n[1]) > 0.005) continue;
      const s = (p) => (p[0] - x.a[0]) * x.t[0] + (p[1] - x.a[1]) * x.t[1], a = s(y.a), luecke = a - x.l; if (luecke < -0.01 || luecke > 2.6) continue;
      const dazwischen = l.filter((z) => z !== x && z !== y && z.dicke < x.dicke && Math.abs(z.t[0] * x.t[0] + z.t[1] * x.t[1]) > 0.9999 && s(z.m) > x.l && s(z.m) < a && Math.abs((z.m[0] - x.m[0]) * x.n[0] + (z.m[1] - x.m[1]) * x.n[1]) < x.dicke / 2);
      if (luecke > 0.02 && !dazwischen.length) continue;
      const e = s(y.b), neu = { ...x, b: y.b, l: e, m: [(x.a[0] + y.b[0]) / 2, (x.a[1] + y.b[1]) / 2], z0: Math.min(x.z0, y.z0), z1: Math.max(x.z1, y.z1) };
      l = l.filter((z) => z !== x && z !== y && !dazwischen.includes(z)); l.push(neu); geaendert = true; break;
    }
  }
  return l;
}
// Verlauf der Oberkante längs der Wand [[s, z]…], nur wenn sie nicht waagerecht ist
function oberkante(w) {
  const { tri } = w.s, xs = [...new Set(tri.flatMap(([s]) => s.map((v) => runden(v, 3))))].filter((v) => v > w.u - 0.3 && v < w.u + w.l + 0.3).sort((a, b) => a - b); if (xs.length < 2) return null;
  const bei = (x) => { let h = -Infinity; for (const [s, z] of tri) for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, a = Math.min(s[i], s[j]), b = Math.max(s[i], s[j]); if (x < a - 1e-6 || x > b + 1e-6) continue; const v = b - a < 1e-6 ? Math.max(z[i], z[j]) : z[i] + ((z[j] - z[i]) * (x - s[i])) / (s[j] - s[i]); if (v > h) h = v; } return h; };
  let p = xs.flatMap((x, i) => [...(i ? [x - 0.002] : []), ...(i < xs.length - 1 ? [x + 0.002] : [])]).map((x) => [x - w.u, bei(x)]).filter((q) => Number.isFinite(q[1]));
  if (p.length < 2) return null;
  const hs = p.map((q) => q[1]); if (Math.max(...hs) - Math.min(...hs) < 0.05) return null;
  p = vereinfachen(p, 0.01); return p.length < 2 || p.length > 40 ? null : p;
}
// Notlösung und Fassaden: kleinster Quader in der längsten waagerechten Richtung
function umkasten(tri) {
  if (tri.length < 9) return null;
  const p = [], x0 = tri[0], y0 = tri[1]; let z0 = Infinity, z1 = -Infinity; for (let i = 0; i < tri.length; i += 3) { p.push([tri[i] - x0, tri[i + 1] - y0]); if (tri[i + 2] < z0) z0 = tri[i + 2]; if (tri[i + 2] > z1) z1 = tri[i + 2]; }
  const h = huelle(p); if (h.length < 2) return null; let best = null;
  for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length], l = abstand(a, b); if (l < 1e-3) continue; const c = (b[0] - a[0]) / l, s = (b[1] - a[1]) / l, us = h.map((q) => q[0] * c + q[1] * s), vs = h.map((q) => -q[0] * s + q[1] * c), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), f = (u1 - u0) * (v1 - v0 + 0.01); if (!best || f < best.f) best = { f, c, s, u0, u1, v0, v1 }; }
  if (!best) return null; let { c, s, u0, u1, v0, v1 } = best; if (v1 - v0 > u1 - u0) { [c, s, u0, u1, v0, v1] = [-s, c, v0, v1, -u1, -u0]; }
  const v = (v0 + v1) / 2, at = (u) => [u * c - v * s + x0, u * s + v * c + y0]; return { a: at(u0), b: at(u1), dicke: Math.max(0.02, v1 - v0), z0, z1 };
}
function huelle(p) {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), k = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), halb = (l) => { const h = []; for (const q of l) { while (h.length > 1 && k(h[h.length - 2], h[h.length - 1], q) <= 1e-9) h.pop(); h.push(q); } h.pop(); return h; };
  return [...halb(s), ...halb(s.reverse())];
}

// ---------------------------------------------------------------------
//  Dreiecke → Grundfläche (Räume, Decken) und sichtbare Kanten (Hintergrund)
// ---------------------------------------------------------------------
// Höhe der größten waagerechten Fläche: Räume haben an Türen und Fassaden oft schmale tiefere Streifen
function hauptebene(tri, z0, z1, oben) {
  const l = new Map(), mitte = (z0 + z1) / 2;
  for (let i = 0; i < tri.length; i += 9) {
    const a = tri[i + 2], b = tri[i + 5], c = tri[i + 8], z = (a + b + c) / 3; if (Math.max(a, b, c) - Math.min(a, b, c) > 0.02 || (oben ? z < mitte - 1e-6 : z > mitte + 1e-6)) continue;
    const k = Math.round((z - z0) * 50), f = Math.abs((tri[i + 3] - tri[i]) * (tri[i + 7] - tri[i + 1]) - (tri[i + 4] - tri[i + 1]) * (tri[i + 6] - tri[i])), e = l.get(k); if (e) { e.f += f; e.z += z * f; } else l.set(k, { f, z: z * f });
  }
  const b = [...l.values()].filter((e) => e.f > 0).sort((x, y) => y.f - x.f)[0]; return b ? b.z / b.f : oben ? z1 : z0;
}
// Rand der waagerechten Unterseite (oben = Oberseite). Größter Umriss, Ausschnitte im Inneren bleiben weg
function grundflaeche(tri, oben = false) {
  const x0 = tri[0], y0 = tri[1]; let z0 = Infinity, z1 = -Infinity; for (let i = 2; i < tri.length; i += 3) { if (tri[i] < z0) z0 = tri[i]; if (tri[i] > z1) z1 = tri[i]; }
  const ebene = hauptebene(tri, z0, z1, oben), punkte = new Map(), P = [], nr = (x, y) => { const a = Math.round((x - x0) * 1000), b = Math.round((y - y0) * 1000); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = punkte.get(a + i + "|" + (b + j)); if (k != null) return k; } P.push([x - x0, y - y0]); punkte.set(a + "|" + b, P.length - 1); return P.length - 1; };
  const zaehlen = new Map(); let n = 0;
  for (let i = 0; i < tri.length; i += 9) {
    if (Math.max(Math.abs(tri[i + 2] - ebene), Math.abs(tri[i + 5] - ebene), Math.abs(tri[i + 8] - ebene)) > 0.03) continue;
    let k = [nr(tri[i], tri[i + 1]), nr(tri[i + 3], tri[i + 4]), nr(tri[i + 6], tri[i + 7])]; const f = flaeche(k.map((j) => P[j])); if (Math.abs(f) < 1e-7 || k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue; if (f < 0) k = [k[0], k[2], k[1]]; n++;
    for (let j = 0; j < 3; j++) { const a = k[j], b = k[(j + 1) % 3], g = b + "|" + a; if (zaehlen.has(g)) zaehlen.delete(g); else zaehlen.set(a + "|" + b, [a, b]); }
  }
  const hoehen = { z0: oben ? z0 : ebene, z1: oben ? ebene : z1 }, sauber = (u) => { let p = u.filter((q, i) => abstand(q, u[(i + 1) % u.length]) > 0.002); for (let i = 0; i < p.length && p.length > 3;) { const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], q = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (abstand(a, c) || 1); if (q < 0.002) p.splice(i, 1); else i++; } return p; };
  const fertig = (u) => ({ umriss: u.map((q) => [q[0] + x0, q[1] + y0]), ...hoehen });
  if (n) {
    // Ecke einer Teilfläche mitten auf der Kante der nächsten: Kante dort teilen, sonst schließt der Rand nicht
    const rand = [...zaehlen.values()], ecken = [...new Set(rand.flat())]; if (rand.length < 3000) {
      zaehlen.clear();
      for (const [a, b] of rand) {
        const [ax, ay] = P[a], dx = P[b][0] - ax, dy = P[b][1] - ay, L = Math.hypot(dx, dy), auf = L < 1e-6 ? [] : ecken.filter((k) => k !== a && k !== b).map((k) => { const x = P[k][0] - ax, y = P[k][1] - ay; return { k, u: (x * dx + y * dy) / L, v: Math.abs(x * dy - y * dx) / L }; }).filter((q) => q.v < 0.002 && q.u > 0.001 && q.u < L - 0.001).sort((p, q) => p.u - q.u);
        const kette = [a, ...auf.map((q) => q.k), b]; for (let i = 1; i < kette.length; i++) { const p = kette[i - 1], q = kette[i]; if (zaehlen.has(q + "|" + p)) zaehlen.delete(q + "|" + p); else zaehlen.set(p + "|" + q, [p, q]); }
      }
    }
    const ab = new Map(); for (const [a, b] of zaehlen.values()) { const l = ab.get(a); if (l) l.push(b); else ab.set(a, [b]); }
    let best = null;
    for (const start of [...ab.keys()]) while ((ab.get(start) || []).length) {
      const l = [start]; let x = ab.get(start).pop(), vor = start; for (let i = 0; x !== start && i < 1e5; i++) { l.push(x); const w = ab.get(x); if (!w || !w.length) { x = null; break; } let k = 0; if (w.length > 1) { const d = (q) => { const r = Math.atan2(P[q][1] - P[x][1], P[q][0] - P[x][0]) - Math.atan2(P[vor][1] - P[x][1], P[vor][0] - P[x][0]); return (r + 4 * Math.PI) % (2 * Math.PI); }; w.forEach((q, j) => { if (d(q) > d(w[k])) k = j; }); } vor = x; x = w.splice(k, 1)[0]; }
      if (x == null) continue; const u = l.map((k) => P[k]), f = flaeche(u); if (f > 0.05 && (!best || f > best.f)) best = { f, u };
    }
    if (best) { const u = sauber(best.u); if (u.length > 2) return fertig(u); }
  }
  // Boden nicht eben oder Rand nicht geschlossen: Umriss aller Punkte
  const h = []; for (let i = 0; i < tri.length; i += 3) h.push([tri[i] - x0, tri[i + 1] - y0]); const u = sauber(huelle(h)); return u.length > 2 && flaeche(u) > 0.05 ? fertig(u) : null;
}
// Knicke und Ränder eines Körpers von oben. Sehr feine Körper: nur der Umriss
function kanten(tri) {
  const x0 = tri[0], y0 = tri[1], k = new Map(), s = (i) => `${Math.round((tri[i] - x0) * 500)},${Math.round((tri[i + 1] - y0) * 500)},${Math.round(tri[i + 2] * 500)}`;
  if (tri.length < 9 * 3000) for (let i = 0; i < tri.length; i += 9) {
    const u = [tri[i + 3] - tri[i], tri[i + 4] - tri[i + 1], tri[i + 5] - tri[i + 2]], v = [tri[i + 6] - tri[i], tri[i + 7] - tri[i + 1], tri[i + 8] - tri[i + 2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], f = Math.hypot(...n); if (f < 1e-10) continue;
    for (const [a, b] of [[i, i + 3], [i + 3, i + 6], [i + 6, i]]) { const p = s(a), q = s(b), g = p < q ? p + "|" + q : q + "|" + p, e = k.get(g); if (e) { e.n++; if (Math.abs(e.v[0] * n[0] + e.v[1] * n[1] + e.v[2] * n[2]) / f < 0.9) e.knick = true; } else k.set(g, { a, b, n: 1, v: n.map((x) => x / f) }); }
  }
  const da = new Set(), aus = [];
  for (const e of k.values()) if (e.knick || e.n === 1) { const a = [tri[e.a], tri[e.a + 1]], b = [tri[e.b], tri[e.b + 1]]; if (abstand(a, b) < 0.01) continue; const g = [a, b].map((q) => q.map((v, i) => Math.round((v - [x0, y0][i]) * 200)).join()).sort().join("|"); if (!da.has(g)) { da.add(g); aus.push([a, b]); } }
  if (aus.length && aus.length < 400) return aus;
  const p = []; for (let i = 0; i < tri.length; i += 3) p.push([tri[i] - x0, tri[i + 1] - y0]); const h = huelle(p).map((q) => [q[0] + x0, q[1] + y0]); return h.map((q, i) => [q, h[(i + 1) % h.length]]);
}

// ---------------------------------------------------------------------
//  Wände eines Geschosses in Ordnung bringen
// ---------------------------------------------------------------------
const quadrat = (w, u0, u1) => { const [c, s] = wandRichtung(w), at = (u) => [w.a[0] + c * u, w.a[1] + s * u], u = wandUmriss({ a: at(u0), b: at(u1), dicke: w.dicke }); return u.map((q, i) => [q, u[(i + 1) % 4]]); };
// Dieselbe Wand noch einmal (Doppelungen beim Zusammenlegen oder Bekleidung in der Wand)
function doppelteWeg(l) {
  const drin = (p, w) => { const [c, s] = wandRichtung(w), x = p[0] - w.a[0], y = p[1] - w.a[1], u = x * c + y * s; return u > -0.03 && u < abstand(w.a, w.b) + 0.03 && Math.abs(-x * s + y * c) < w.dicke / 2 - 0.004; };
  return l.filter((w, i) => !l.some((x, j) => x !== w && drin(w.a, x) && drin(w.b, x) && Math.abs(wandRichtung(w)[0] * wandRichtung(x)[0] + wandRichtung(w)[1] * wandRichtung(x)[1]) > 0.999 && (w.dicke < x.dicke - 0.001 || (abstand(w.a, w.b) <= abstand(x.a, x.b) && (j < i || abstand(w.a, w.b) < abstand(x.a, x.b) - 0.01)))));
}
// Wandenden bis zur Achse der Wand ziehen, auf die sie stoßen. Verschobener Anfang: Schräge oben wandert mit
function endenAnschliessen(l) {
  for (let runde = 0; runde < 2; runde++) for (const w of l) for (const ende of ["a", "b"]) {
    const [c, s] = wandRichtung(w), len = abstand(w.a, w.b); let best = null;
    for (const x of l) {
      if (x === w || x.id === w.id && abstand(x.a, w.b) > 0.4 && abstand(x.b, w.a) > 0.4 && abstand(x.a, w.a) > 0.4 && abstand(x.b, w.b) > 0.4) continue;
      const [xc, xs] = wandRichtung(x), sin = Math.abs(c * xs - s * xc); if (sin < 0.08) continue;
      const p = schnitt(w.a, [c, s], x.a, [xc, xs]); if (!p) continue;
      const u = (p[0] - w.a[0]) * c + (p[1] - w.a[1]) * s, d = ende === "a" ? -u : u - len, ux = (p[0] - x.a[0]) * xc + (p[1] - x.a[1]) * xs, lx = abstand(x.a, x.b), rand = w.dicke / 2 / sin + 0.06;
      if (Math.abs(d) > x.dicke / 2 / sin + (sin < 0.6 ? 0.03 : 0.06) || ux < -rand || ux > lx + rand) continue;
      if (d < 0 && -d > len * 0.4) continue;
      if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, p };
    }
    if (best && Math.abs(best.d) > 1e-5) { if (ende === "a" && w.oben) w.oben = w.oben.map(([u, h]) => [u + best.d, h]); w[ende] = best.p; }
  }
}
// Türkörper auf die angegebene Breite begrenzen (Drücker, Öffnungsbogen)
function schmal(p, breite) {
  const h = huelle(p); if (!(breite > 0.3) || h.length < 3) return p; const g = grenzen(h), m = [(g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2], b = g.x2 - g.x1, t = g.y2 - g.y1;
  if (Math.max(b, t) < breite + 0.02 || Math.min(b, t) > 0.6) return p; const x = b > t ? breite / 2 : b / 2, y = b > t ? t / 2 : breite / 2; return [[m[0] - x, m[1] - y], [m[0] + x, m[1] - y], [m[0] + x, m[1] + y], [m[0] - x, m[1] + y]];
}
// Glasfassade: alles zwischen den Türen ist Fenster
function glasflaechen(w, ol, neueKennung, guid) {
  const len = abstand(w.a, w.b), tueren = ol.filter((o) => o.wand === w.id).map((o) => [o.abstand - o.breite / 2 - 0.05, o.abstand + o.breite / 2 + 0.05]).sort((a, b) => a[0] - b[0]); let u = 0.05;
  for (const [a, b] of [...tueren, [len - 0.05, len]]) { if (a - u > 0.3 && w.hoehe > 0.4) ol.push({ id: neueKennung(guid + "g"), wand: w.id, art: "fenster", abstand: runden((u + a) / 2), breite: runden(a - u), hoehe: runden(w.hoehe - 0.1), bruestung: 0.05, unsicher: null }); u = Math.max(u, b); }
}

// ---------------------------------------------------------------------
//  Ins Projekt übernehmen
// ---------------------------------------------------------------------
// Vorschlag, welches Geschoss des Projekts ersetzt wird: gleicher Rang im Namen oder gleiche Höhe. Leeres Projekt: alles neu
export const istLeer = (p) => !p || !p.elemente.length;
export function zieleVorschlagen(p, haus) {
  if (istLeer(p)) return haus.geschosse.map(() => null);
  const frei = new Set(p.geschosse.map((g) => g.id)), nimm = (g) => { if (g) frei.delete(g.id); return g ? g.id : null; };
  return haus.geschosse.map((h) => nimm(p.geschosse.find((g) => frei.has(g.id) && (Math.abs(g.z - h.z) < 0.4 || (rangAusText(h.name) && rangAusText(g.name) && rangAusText(h.name).rang === rangAusText(g.name).rang && Math.abs(g.z - h.z) < 1.5)))));
}
// Liegt das neu gelesene Haus dort, wo im Projekt schon Wände stehen? Sonst gehört die gemerkte Lage zu einer anderen Datei
const waendeVon = (p, id) => p.elemente.filter((e) => e.typ === "wand" && (!id || e.geschoss === id));
export function passtZumProjekt(p, haus) {
  const alt = waendeVon(p), neu = haus.geschosse.flatMap((g) => g.waende), fremd = p.elemente.filter((e) => e.datei && e.datei.spur).flatMap((e) => e.punkte || [e.p]);
  // Nur Rohre auf einer der beiden Seiten: Sie müssen im Haus liegen
  if (haus.nurRohre || (!alt.length && neu.length && fremd.length)) {
    const innen = haus.nurRohre ? haus.rohre.teile.flatMap((t) => [t.a, t.b]) : fremd, um = haus.nurRohre ? [...alt.flatMap(wandUmriss), ...fremd] : neu.flatMap(wandUmriss); if (!um.length) return false;
    const u = grenzen(um); return innen.filter((q) => q[0] > u.x1 - 2 && q[0] < u.x2 + 2 && q[1] > u.y1 - 2 && q[1] < u.y2 + 2).length > 0.7 * innen.length && haus.geschosse.some((g) => p.geschosse.some((h) => Math.abs(h.z - g.z) < 0.6));
  }
  if (!alt.length || !neu.length) return false;
  const a = grenzen(alt.flatMap(wandUmriss)), n = grenzen(neu.flatMap(wandUmriss)), x = ueberlappung(a.x1, a.x2, n.x1, n.x2), y = ueberlappung(a.y1, a.y2, n.y1, n.y2);
  // mindestens ein Viertel der Wände muss auf einer vorhandenen Wand liegen, sonst ist es ein anderes Haus am selben Nullpunkt
  let lang = 0, gleich = 0;
  for (const g of haus.geschosse) {
    const h = p.geschosse.find((q) => Math.abs(q.z - g.z) < 0.6), dort = h ? waendeVon(p, h.id) : []; if (!dort.length) continue;
    for (const w of g.waende) {
      const l = abstand(w.a, w.b) || 1, c = (w.b[0] - w.a[0]) / l, s = (w.b[1] - w.a[1]) / l, auf = (q) => (q[0] - w.a[0]) * c + (q[1] - w.a[1]) * s, quer = (q) => Math.abs((q[1] - w.a[1]) * c - (q[0] - w.a[0]) * s); lang += l;
      gleich += Math.min(l, dort.filter((v) => quer(v.a) < 0.1 && quer(v.b) < 0.1).reduce((m, v) => m + Math.max(0, ueberlappung(0, l, Math.min(auf(v.a), auf(v.b)), Math.max(auf(v.a), auf(v.b)))), 0));
    }
  }
  if (gleich < 0.25 * lang) return false;
  return x > 0.5 * Math.min(a.x2 - a.x1, n.x2 - n.x1) && y > 0.5 * Math.min(a.y2 - a.y1, n.y2 - n.y1) && haus.geschosse.some((g) => p.geschosse.some((h) => Math.abs(h.z - g.z) < 0.6));
}
// Projekt aus Grundrissen, dazu eine IFC-Datei: Haus an die vorhandenen Wände legen. null = nichts zum Anlegen da
export function versatzZumProjekt(p, haus) {
  const ziele = zieleVorschlagen(p, haus); let best = null;
  haus.geschosse.forEach((g, i) => { const alt = ziele[i] ? waendeVon(p, ziele[i]) : []; if (!alt.length || !g.waende.length) return; const v = ausrichtung(g, alt); if (!best || (v.sicher && !best.sicher)) best = v; });
  return best;
}
export function lageVersetzt(lage, { dx, dy }) { const r = (lage.drehung * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return { ...lage, x: lage.x - dx * c + dy * s, y: lage.y - dx * s - dy * c }; }
const RAUM_BLEIBT = ["temperatur", "heizlast", "heizflaeche", "heizlastQuelle", "heizlastAngenommen"];
// auswahl.geschosse: [{ i, ziel (Id oder null = neu), name, kurz }], aufbau/decke in m. rohre: false oder { System: Medium, "" = nicht übernehmen }.
// Ändert p, liefert [{ i, id }], daran .rohre und .geraete mit den Zahlen aus rohreUebernehmen() und geraeteUebernehmen().
// geraete: false oder { Typ: Art im Katalog, "" = nicht übernehmen }, Schlüssel aus geraeteGruppen()
export function ifcUebernehmen(p, haus, { geschosse = haus.geschosse.map((_, i) => ({ i })), aufbau = 0.16, decke = 0.2, rohre = {}, geraete = {} } = {}) {
  const leer = istLeer(p), alt = leer ? p.geschosse.map((g) => g.id) : [], aus = [];
  if (leer) p.geschosse = [];
  for (const w of geschosse) {
    const g = haus.geschosse[w.i], ziel = w.ziel && p.geschosse.find((x) => x.id === w.ziel), raeume = ziel ? p.elemente.filter((e) => e.typ === "raum" && e.geschoss === ziel.id) : [];
    if (haus.nurRohre && ziel) { aus.push({ i: w.i, id: ziel.id }); continue; } // das Gebäude im Plan bleibt, wie es ist
    // Geänderte Fassung: Angaben am Raum (Temperatur, Heizlast, Heizfläche) bleiben. Erst gleiche Kennung, dann gleiche Stelle
    const neu = g.raeume.map((r) => { const m = innenpunkt(r.umriss), v = raeume.find((x) => x.id === r.id) || raeume.find((x) => punktInPoly(...m, x.umriss)); return { ...r, ...(v ? Object.fromEntries(RAUM_BLEIBT.filter((k) => v[k] != null).map((k) => [k, v[k]])) : {}), ...(v && !r.name.match(/^(?!Raum \d+$)./) && v.name ? { name: v.name, unsicher: v.unsicher || null } : {}) }; });
    const id = geschossUebernehmen(p, { ...g, raeume: neu, name: w.name || g.name, kurz: w.kurz || g.kurz, hoehe: rund(g.hoehe || g.raumhoehe + aufbau + decke, 3) }, ziel ? { geschoss: ziel.id } : {});
    aus.push({ i: w.i, id });
  }
  if (!p.geschosse.length) p.geschosse = neuesProjekt().geschosse;
  p.geschosse.sort((a, b) => a.z - b.z);
  const ersetzt = new Set(aus.map((x) => x.id)); p.hintergrund = (p.hintergrund || []).filter((h) => !((h.quelle === "ifc-rohre" || (h.quelle === "ifc" && !haus.nurRohre)) && ersetzt.has(h.geschoss)));
  const e = (p.einstellungen = p.einstellungen || {}); if (!haus.nurRohre || leer) e.routing = { ...(e.routing || {}), bau: { ...((e.routing || {}).bau || {}), aufbau: rund(aufbau, 3), decke: rund(decke, 3) } };
  if (!haus.nurRohre || !e.ifc) e.ifc = { lage: haus.lage, datei: haus.datei || "", nord: haus.nord };
  if (leer) { p.hintergrund = (p.hintergrund || []).filter((h) => !alt.includes(h.geschoss)); if (p.layouts) p.layouts = p.layouts.filter((l) => !alt.includes(l.geschoss)); }
  if (haus.rohre && rohre) aus.rohre = rohreUebernehmen(p, haus, aus, { zuordnung: rohre, aufbau });
  if (haus.geraete.length && geraete) aus.geraete = geraeteUebernehmen(p, haus, aus, { zuordnung: geraete });
  return aus;
}
// Aufbau und Rohdecke für das Projekt: aus der Datei, sonst übliche Werte. Zusammen passen sie zum Abstand zwischen Raum und Fußboden darüber
export function deckenVorschlag(haus) {
  const l = haus.geschosse.filter((g) => g.hoehe).map((g) => g.hoehe - g.raumhoehe).filter((x) => x > 0.08 && x < 1.2), gesamt = l.length ? median(l) : null, { dicke, aufbau } = haus.decke;
  if (dicke && aufbau >= 0.05) return { decke: dicke, aufbau, sicher: true, text: "Aus der Datei gelesen." };
  const g = dicke && gesamt > 0.6 ? dicke : gesamt || dicke;
  if (!dicke && gesamt > 0.6) return { decke: 0.25, aufbau: 0.16, sicher: false, text: "Die Raumhöhe in der Datei reicht nur bis zur abgehängten Decke, die Rohdecke steht nicht drin. Angesetzt sind übliche Werte." };
  if (!g) return { decke: 0.2, aufbau: 0.16, sicher: false, text: "In der Datei stehen keine Decken, angesetzt sind übliche Werte." };
  const a = Math.min(0.16, Math.max(0.05, runden(g - (g >= 0.28 ? 0.2 : 0.18), 3)));
  return { decke: runden(Math.max(0.05, g - a), 3), aufbau: a, sicher: false, text: `In der Datei ist die Decke mit Fußboden ${String(runden(g * 100, 1)).replace(".", ",")} cm dick, ohne eigenen Fußbodenaufbau. Die Aufteilung ist geschätzt.` };
}
