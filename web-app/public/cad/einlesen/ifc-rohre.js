// =====================================================================
//  Rohre aus einer IFC-Datei → bearbeitbare Leitungen und Steigstränge
//  Teil 1  rohreLesen()   holt aus der Datei gerade Rohre, Formteile und Systeme (Weltlage, Meter). Aufruf: ifc-gebaeude.js
//  Teil 2  rohreBauen()   macht daraus Elemente wie von Hand gezeichnet. Läuft erst beim Übernehmen, weil der Nutzer vorher
//          im Fenster festlegt, welches System welches Medium ist.
//
//  In der Datei steht nicht, was woran hängt. Revit (über den Umwandler) liefert einzelne Rohrstücke, dazwischen Formteile nur als Form.
//  Deshalb: Rohrenden, die im selben Formteil stecken, treffen sich dort, wo sich ihre Achsen schneiden. Daraus wird
//   - ein durchgehender Zug, solange Nennweite und Medium gleich bleiben und nichts abzweigt,
//   - am Abzweig eine Hauptleitung, auf der die andere Leitung endet,
//   - ein Steigstrang, wo ein senkrechtes Rohr durch eine Decke geht.
// =====================================================================
import { MEDIEN, abstand, neuesElement, rund } from "../modell.js";
import { aussen, rohrIds, rohrVorgabe } from "../rohre.js";
import { WERTE_STANDARD } from "../rechnen/werte.js";

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], laenge = (v) => Math.hypot(v[0], v[1], v[2]);
const auf = (a, u, t) => [a[0] + u[0] * t, a[1] + u[1] * t, a[2] + u[2] * t], weit = (a, b) => laenge(minus(a, b)), norm = (v) => { const l = laenge(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const kennung = (guid) => "r" + String(guid).replace(/\$/g, "-").replace(/[^\w-]/g, "");
const mittel = (l) => [0, 1, 2].map((i) => l.reduce((s, q) => s + q[i], 0) / l.length);

// ---------------------------------------------------------------------
//  1. Lesen
// ---------------------------------------------------------------------
const einmalig = (tri) => { const m = new Map(); for (let i = 0; i < tri.length; i += 3) m.set(`${Math.round(tri[i] * 2e4)},${Math.round(tri[i + 1] * 2e4)},${Math.round(tri[i + 2] * 2e4)}`, [tri[i], tri[i + 1], tri[i + 2]]); return [...m.values()]; };
// Ebene Kreisflächen eines Körpers: [{ c: Mitte, n: Richtung, r }]. Das sind die Stellen, an denen Rohre anschließen
export function kreisflaechen(tri) {
  const l = [];
  for (let i = 0; i < tri.length; i += 9) {
    const a = [tri[i], tri[i + 1], tri[i + 2]], b = [tri[i + 3], tri[i + 4], tri[i + 5]], c = [tri[i + 6], tri[i + 7], tri[i + 8]], u = minus(b, a), v = minus(c, a), k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], f = laenge(k);
    if (f < 1e-9) continue; const n = norm(k), d = punkt(n, a), g = l.find((x) => punkt(x.n, n) > 0.9998 && Math.abs(x.d - d) < 2e-4); if (g) { g.p.push(a, b, c); g.f += f / 2; } else l.push({ n, d, p: [a, b, c], f: f / 2 });
  }
  return l.flatMap((g) => {
    const p = einmalig(g.p.flat()); if (p.length < 6) return [];
    const c = [0, 1, 2].map((i) => (Math.min(...p.map((q) => q[i])) + Math.max(...p.map((q) => q[i]))) / 2), m = mittel(p), mitte = weit(c, m) < 0.02 ? m : c, r = Math.max(...p.map((q) => weit(q, mitte))), rand = p.filter((q) => weit(q, mitte) > r * 0.97);
    return rand.length >= 6 && r > 0.003 && g.f > 0 && rand.length + p.filter((q) => weit(q, mitte) < r * 0.97).length === p.length ? [{ c: mitte, n: g.n, r, f: g.f }] : [];
  });
}
// Gerader runder Körper → { a, b, r } oder null (gebogen, eckig, schräg abgeschnitten)
export function zylinder(tri) {
  if (tri.length < 9 * 12) return null; const p = einmalig(tri);
  for (const k of kreisflaechen(tri).sort((x, y) => y.f - x.f).slice(0, 4)) {
    const h = p.map((q) => punkt(minus(q, k.c), k.n)), lo = Math.min(...h), hi = Math.max(...h); if (hi - lo < 0.002) continue;
    if (!h.every((x) => x - lo < 1e-3 || hi - x < 1e-3)) continue;
    const a = mittel(p.filter((_, i) => h[i] - lo < 1e-3)), b = mittel(p.filter((_, i) => hi - h[i] < 1e-3)), u = norm(minus(b, a)), r = Math.max(...p.map((q) => { const w = minus(q, a); return laenge(minus(w, u.map((x) => x * punkt(w, u)))); }));
    if (punkt(u, k.n) ** 2 < 0.9998) continue;
    return { a, b, r };
  }
  return null;
}
// Gebogenes oder biegsames Rohr: zwei gleich große runde Enden. Nachgebaut wird es über den Schnittpunkt der beiden Achsen (Bogen), sonst als gerade Strecke
// zwischen den Enden. → [[Punkt, Punkt], …] mit Radius oder null
export function krummesRohr(tri) {
  const k = kreisflaechen(tri); if (k.length !== 2 || Math.abs(k[0].r - k[1].r) > 0.1 * k[0].r || weit(k[0].c, k[1].c) < 0.01) return null;
  const q = treffpunkt(k.map(({ c, n }) => ({ p: c, u: n }))), l = weit(k[0].c, k[1].c), gut = q && k.every(({ c, n }) => neben(c, n, q) < KNAPP && weit(c, q) > 0.005 && weit(c, q) < 1.5 * l);
  return { r: (k[0].r + k[1].r) / 2, strecken: gut ? [[k[0].c, q], [q, k[1].c]] : [[k[0].c, k[1].c]] };
}
const kastenVon = (t, hin = (q) => q) => { const k = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < t.length; i += 3) { const q = hin([t[i], t[i + 1], t[i + 2]]); for (let j = 0; j < 3; j++) { k[j] = Math.min(k[j], q[j]); k[j + 3] = Math.max(k[j + 3], q[j]); } } return k; };

const ART = { DOMESTICCOLDWATER: "twk", DOMESTICHOTWATER: "tww", HEATING: "", SEWAGE: "sw", WASTEWATER: "sw", DRAINAGE: "sw", RAINWATER: "rw", STORMWATER: "rw", VENT: "lu", FIREPROTECTION: "-", CHILLEDWATER: "-", GAS: "-", COMPRESSEDAIR: "-", CONDENSERWATER: "-", FUEL: "-", OIL: "-" };
/** Medium aus dem Namen eines Systems, "" = nicht erkannt oder im CAD nicht vorhanden (Löschwasser, Gas, Kälte …) */
export function mediumAus(name, art = "") {
  const t = ` ${String(name || "").toLowerCase().replace(/[_\-./,]+/g, " ")} `, ja = (r) => r.test(t);
  if (ja(/fire|sprinkler|lösch|feuer|hydrant|\bgas\b|erdgas|druckluft|compressed|kälte|kühl|chilled|cooling|\bkvl\b|\bkrl\b|kaltwasser (?:vor|rück)lauf|solar|dampf|steam|\böl\b|refrigerant|kältemittel|\bsole\b/)) return "";
  if (ja(/zirkulation|circulat|recirc|\btwz\b|\bpwh c\b|\btww z\b/)) return "twz";
  const rueck = ja(/rücklauf|ruecklauf|return|\brl\b|\bhrl\b|\brl\d/), vor = ja(/vorlauf|supply|\bvl\b|\bhvl\b|\bvl\d/), luft = ja(/\bair\b|zuluft|abluft/);
  if (luft) return "";
  if (rueck && !ja(/domestic|trink/)) return "hrl"; if (vor && !ja(/domestic|trink/)) return "hvl";
  if (ja(/regen|rain|storm|\brw\b|niederschlag/)) return "rw"; if (ja(/mischwasser|\bmw\b/)) return "mw";
  if (ja(/entlüftung|entlueftung|\bvent\b|\blü\b|belüftung/)) return "lu";
  if (ja(/schmutz|abwasser|sanit|sewage|waste|drain|entwässer|\bsw\b|fäkal/)) return "sw";
  if (ja(/warmwasser|hot water|\btww\b|\bpwh\b|\bww\b|trinkwasser warm|trinkwarm/)) return "tww";
  if (ja(/kaltwasser|cold water|\btwk\b|\bpwc\b|\bkw\b|trinkwasser|trinkkalt|potable/)) return "twk";
  const a = ART[String(art || "").toUpperCase()]; return a && a !== "-" ? a : "";
}

/** Rohre, Formteile und Systeme aus der Datei. Zugriff wie in ifc-gebaeude.js */
export function rohreLesen({ A, T, R, geo, alle, lf, typVon, gehoert, wert }) {
  const gruppe = new Map(); // Bauteil → [System]
  for (const r of alle("IFCRELASSIGNSTOGROUP")) { const a = A(r), g = R(a[6]); if (!/^IFC(DISTRIBUTION)?SYSTEM$|^IFCDISTRIBUTIONCIRCUIT$/.test(T(g))) continue; for (const x of a[4] || []) { const i = R(x), l = gruppe.get(i); if (l) l.push(g); else gruppe.set(i, [g]); } }
  const text = (v) => (v == null ? "" : typeof v === "object" ? String(v.v ?? "") : String(v)).trim();
  const systemVon = (id) => {
    const l = (gruppe.get(id) || []).map((g) => { const a = A(g), name = text(a[2]) || text(a[5]) || text(a[4]), art = (a[6] && a[6].e) || ""; return { name, medium: mediumAus(`${text(a[2])} ${text(a[4])} ${text(a[5])}`, art) }; }).filter((x) => x.name);
    if (l.length) return l.find((x) => x.medium) || l[0];
    for (const k of ["System Type", "Systemtyp", "System Classification", "Systemklassifizierung", "System Name", "Systemname", "Medium"]) { const n = text(wert(id, k)); if (n) return { name: n, medium: mediumAus(n) }; }
    return { name: "", medium: "" };
  };
  const zuTyp = (id) => T(typVon.get(id)), flussArt = (id, art) => zuTyp(id) === art;
  const nennweite = (id) => { const s = text(wert(id, "Nennweite")), m = /DN\s*(\d+)/i.exec(s); if (m) return +m[1]; const n = Number(wert(id, "NominalDiameter")); return n > 0 ? rund(n * lf * 1000, 1) : null; };
  const aus = { teile: [], formteile: [], krumm: [], zahl: {} };
  const krumm = (x, t, id) => { const k = t.length ? krummesRohr(t) : null; if (!k) { aus.krumm.push(x); return; } aus.zahl.gebogen = (aus.zahl.gebogen || 0) + 1; k.strecken.forEach(([a, b], i) => aus.teile.push({ ...x, guid: x.guid + (i ? "-k" + i : ""), a, b, da: rund(k.r * 2000, 2), dn: nennweite(id) })); };
  for (const id of alle("IFCPIPESEGMENT", "IFCFLOWSEGMENT").filter(gehoert)) {
    const t = geo.dreiecke(id) || [], sy = systemVon(id);
    if (T(id) === "IFCFLOWSEGMENT" && !flussArt(id, "IFCPIPESEGMENTTYPE") && (zuTyp(id) || !(sy.medium || /pipe|rohr/i.test(text(A(id)[2]))))) continue;
    const z = t.length ? zylinder(t) : null, x = { guid: A(id)[0], system: sy.name, medium: sy.medium };
    if (z) aus.teile.push({ ...x, a: z.a, b: z.b, da: rund(z.r * 2000, 2), dn: nennweite(id) }); else krumm(x, t, id);
  }
  for (const id of alle("IFCBUILDINGELEMENTPROXY").filter(gehoert)) if (/^(flex pipes|flexible rohre|flexrohre)/i.test(text(A(id)[2]))) { const sy = systemVon(id); krumm({ guid: A(id)[0], system: sy.name, medium: sy.medium }, geo.dreiecke(id) || [], id); }
  if (aus.teile.length) {
    const proxy = alle("IFCBUILDINGELEMENTPROXY").filter((id) => /^(pipe (fittings|accessories)|rohr(formteile|zubehör|leitungsformteile))/i.test(text(A(id)[2])));
    for (const id of [...alle("IFCPIPEFITTING", "IFCVALVE", "IFCFLOWMETER"), ...alle("IFCFLOWFITTING").filter((i) => !/DUCT|CABLE/.test(zuTyp(i))), ...alle("IFCFLOWCONTROLLER").filter((i) => zuTyp(i) === "IFCVALVETYPE"), ...proxy].filter(gehoert)) {
      const t = geo.dreiecke(id) || []; if (!t.length) continue; const m = geo.platz(id);
      aus.formteile.push({ p: [m[3], m[7], m[11]], form: t, kreise: kreisflaechen(t).map(({ c, n }) => ({ c, n })) });
    }
  }
  const z = aus.zahl; z.kanaele = alle("IFCDUCTSEGMENT").filter(gehoert).length + alle("IFCFLOWSEGMENT").filter((i) => zuTyp(i) === "IFCDUCTSEGMENTTYPE").length;
  return aus;
}
/** Weltlage → Plan. hin: Punkt [x, y, z] → [x, y, z] im Plan, dreht und verschiebt nur */
export function rohreLegen(r, hin) {
  const null0 = hin([0, 0, 0]), ri = (n) => minus(hin(n), null0), fuenftel = (q) => hin(q).map((v) => rund(v, 5));
  return { ...r, teile: r.teile.map((t) => ({ ...t, a: fuenftel(t.a), b: fuenftel(t.b) })), formteile: r.formteile.map(({ form, ...f }) => ({ p: hin(f.p), kasten: kastenVon(form, hin), kreise: f.kreise.map((k) => ({ c: hin(k.c), n: ri(k.n) })) })) };
}

// ---------------------------------------------------------------------
//  2. Nennweiten
// ---------------------------------------------------------------------
// In der Datei steht nur ein Durchmesser. Je nach Programm ist das der Außendurchmesser oder die Nennweite, in Millimetern oder in Zoll.
// Welche Reihe passt, zeigt sich erst an allen Rohren zusammen: 15, 18, 22, 28 ist Kupfer außen, 15, 20, 25, 32 sind Nennweiten.
const NENN = [6, 8, 10, 12, 15, 20, 25, 32, 40, 50, 56, 65, 70, 80, 90, 100, 125, 150, 200, 250, 300], ZOLL = [[9.525, 10], [12.7, 15], [19.05, 20], [25.4, 25], [31.75, 32], [38.1, 40], [50.8, 50], [63.5, 65], [76.2, 80], [88.9, 90], [101.6, 100], [127, 125], [152.4, 150], [203.2, 200], [254, 250], [304.8, 300]];
const GROSS = [[139.7, 125], [168.3, 150], [219.1, 200], [273, 250], [323.9, 300]]; // Stahlrohr, größer als die Reihen im CAD
/** teile: [{ da }] eines Gewerks → { art: "aussen"|"nenn"|"zoll", rohr?, dn(da) }. vorgabe: Rohrart des Projekts, gewinnt bei Gleichstand */
export function reiheErkennen(teile, gewerk, revit = false, vorgabe = "") {
  const R = WERTE_STANDARD.rohre, l = [
    ...Object.keys(R).filter((k) => R[k].reihe && (R[k].gewerke || []).includes(gewerk)).map((k) => ({ art: "aussen", rohr: k, r: [...R[k].reihe.map(([dn, bez]) => [aussen(bez, dn), dn]), ...(gewerk === "heizung" ? GROSS : [])] })),
    { art: "nenn", r: NENN.map((d) => [d, d]) }, { art: "zoll", r: ZOLL }];
  const treffer = (x) => teile.filter((t) => x.r.some(([d]) => Math.abs(d - t.da) <= 0.35)).length;
  for (const x of l) x.n = treffer(x); const beste = Math.max(...l.map((x) => x.n)), rang = (x) => (x.art === "nenn" ? (revit ? 0 : 2) : x.art === "zoll" ? 3 : x.rohr === vorgabe ? 0.5 : 1);
  const w = l.filter((x) => x.n === beste).sort((a, b) => rang(a) - rang(b))[0];
  return { art: w.art, rohr: w.rohr, dn: (da) => w.r.reduce((a, b) => (Math.abs(b[0] - da) < Math.abs(a[0] - da) ? b : a))[1] };
}

// ---------------------------------------------------------------------
//  3. Netz aus Rohrstücken und Formteilen
// ---------------------------------------------------------------------
const KNAPP = 0.015, EINS = 0.01; // m: so weit darf eine Achse am Treffpunkt vorbeigehen; näher zusammen = ein Punkt
function gitter(weite) { // Suche nach Nachbarn ohne jeden mit jedem zu vergleichen
  const m = new Map(), f = (x) => Math.floor(x / weite);
  return { rein(k, x) { for (let i = f(k[0]); i <= f(k[3]); i++) for (let j = f(k[1]); j <= f(k[4]); j++) for (let n = f(k[2]); n <= f(k[5]); n++) { const s = `${i},${j},${n}`, l = m.get(s); if (l) l.push(x); else m.set(s, [x]); } }, bei: (q) => m.get(`${f(q[0])},${f(q[1])},${f(q[2])}`) || [] };
}
const groesser = (k, d) => [k[0] - d, k[1] - d, k[2] - d, k[3] + d, k[4] + d, k[5] + d], drin = (k, q) => [0, 1, 2].every((i) => q[i] >= k[i] && q[i] <= k[i + 3]), umPunkt = (q, d) => [q[0] - d, q[1] - d, q[2] - d, q[0] + d, q[1] + d, q[2] + d];
// Punkt, der allen Achsen am nächsten liegt (kleinste Quadrate). null = alle parallel
function treffpunkt(l) {
  const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (const { p, u } of l) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const w = (i === j ? 1 : 0) - u[i] * u[j]; M[i][j] += w; M[i][3] += w * p[j]; }
  for (let i = 0; i < 3; i++) { let g = i; for (let j = i + 1; j < 3; j++) if (Math.abs(M[j][i]) > Math.abs(M[g][i])) g = j; [M[i], M[g]] = [M[g], M[i]]; if (Math.abs(M[i][i]) < 1e-3) return null; for (let j = 0; j < 3; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k < 4; k++) M[j][k] -= f * M[i][k]; } }
  return [0, 1, 2].map((i) => M[i][3] / M[i][i]);
}
const neben = (p, u, q) => { const w = minus(q, p); return laenge(minus(w, u.map((x) => x * punkt(w, u)))); };

/** rohre: [{ a, b, dn, medium, … }] → { kanten: [{ k: [Knoten, Knoten], … }], lose }. Knoten = { p, an: [Kante] }, getrennt nach Medium */
export function verbinden(rohre, formteile) {
  const G = gitter(0.5), knoten = [], kanten = []; formteile.forEach((f) => G.rein(groesser(f.kasten, 0.012), f));
  const neu = (p, medium) => { const k = { p: [...p], medium, an: [] }; knoten.push(k); return k; }, kante = (x, a, b) => { const e = { ...x, k: [a, b] }; a.an.push(e); b.an.push(e); kanten.push(e); return e; };
  // Rohrenden den Formteilen zuordnen. u zeigt aus dem Rohr heraus
  const enden = rohre.flatMap((r) => { const u = norm(minus(r.b, r.a)); return [{ r, p: r.a, u: u.map((x) => -x) }, { r, p: r.b, u }]; }), treff = new Map();
  for (const e of enden) {
    const l = G.bei(e.p).filter((f) => drin(groesser(f.kasten, 0.012), e.p)); if (!l.length) continue;
    const kreis = (f) => Math.min(1, ...f.kreise.map((k) => weit(k.c, e.p))), guete = (f) => (kreis(f) < 0.004 ? 0 : 1) + (neben(e.p, e.u, f.p) < KNAPP && punkt(minus(f.p, e.p), e.u) > -0.005 ? 0 : 2) + weit(f.p, e.p);
    const f = l.reduce((a, b) => (guete(b) < guete(a) ? b : a)); if (!treff.has(f)) treff.set(f, new Map()); const m = treff.get(f), g = MEDIEN[e.r.medium].gruppe; if (!m.has(g)) m.set(g, []); m.get(g).push(e);
  }
  const mitte = new Map(); // Formteil → Map(Mediengruppe → Knoten)
  for (const [f, m] of treff) for (const [g, l] of m) {
    let q = l.length > 1 ? treffpunkt(l) : null; if (q && !(l.every((e) => neben(e.p, e.u, q) < KNAPP) && drin(groesser(f.kasten, 0.1), q))) q = null;
    if (!q && l.every((e) => neben(e.p, e.u, f.p) < KNAPP) && drin(groesser(f.kasten, 0.005), f.p)) q = f.p;
    if (!q) q = l.length > 1 ? mittel(l.map((e) => e.p)) : l[0].p;
    const k = neu(q, l[0].r.medium); if (!mitte.has(f)) mitte.set(f, new Map()); mitte.get(f).set(g, k);
    for (const e of l) { if (neben(e.p, e.u, q) < KNAPP) e.k = k; else { e.k = neu(e.p, e.r.medium); kante({ ...e.r, guid: e.r.guid + "-v", stueck: true }, e.k, k); } }
  }
  // Übrige Enden: was sich berührt, ist ein Punkt
  const P = gitter(0.05); for (const k of knoten) P.rein(umPunkt(k.p, EINS), k);
  for (const e of enden) if (!e.k) { e.k = P.bei(e.p).find((k) => MEDIEN[k.medium].gruppe === MEDIEN[e.r.medium].gruppe && weit(k.p, e.p) <= EINS); if (!e.k) { e.k = neu(e.p, e.r.medium); P.rein(umPunkt(e.p, EINS), e.k); } }
  for (let i = 0; i < enden.length; i += 2) if (enden[i].k !== enden[i + 1].k) kante(enden[i].r, enden[i].k, enden[i + 1].k);
  // Formteile, die direkt aneinander sitzen (Bogen an Bogen, Reduzierung am T-Stück): kurzes Stück dazwischen
  const K = gitter(0.05), paare = []; for (const f of formteile) for (const k of f.kreise) { for (const o of K.bei(k.c)) if (o.f !== f && weit(o.k.c, k.c) < 0.004 && Math.abs(punkt(o.k.n, k.n)) > 0.99) paare.push([f, o.f, k.c]); K.rein(umPunkt(k.c, 0.004), { f, k }); for (const o of G.bei(k.c)) if (o !== f && o.kreise.length < 2 && drin(groesser(o.kasten, 0.003), k.c)) paare.push([f, o, k.c]); } // schräge Reduzierungen haben keine lesbare Kreisfläche, da zählt die Berührung
  for (let lauf = 0, mehr = true; mehr && lauf < 20; lauf++) { mehr = false; // Formteile ohne eigenes Rohr bekommen das Medium vom Nachbarn
    for (const [a, b] of paare) for (const [x, y] of [[a, b], [b, a]]) if (mitte.has(x) && !mitte.has(y)) { const m = new Map(); for (const [g, k] of mitte.get(x)) { const n = neu(y.p, k.medium); n.dn = k.dn || Math.min(...k.an.map((e) => e.dn)); m.set(g, n); } mitte.set(y, m); mehr = true; } }
  const wurzel = (k) => { while (k.eltern) k = k.eltern; return k; };
  for (const e of kanten) { const [a, b] = e.k.map(wurzel); if (a !== b) b.eltern = a; }
  paare.sort((x, y) => weit(x[0].p, x[1].p) - weit(y[0].p, y[1].p));
  for (const [a, b, c] of paare) for (const [g, x] of mitte.get(a) || []) {
    const y = (mitte.get(b) || new Map()).get(g); if (!y || x === y) continue; const [u, v] = [wurzel(x), wurzel(y)]; if (u === v) continue; v.eltern = u;
    const dn = (k) => (k.an.length ? Math.min(...k.an.map((e) => e.dn)) : k.dn), d = Math.min(dn(x) || Infinity, dn(y) || Infinity), basis = [...x.an, ...y.an].find((e) => e.dn === d) || x.an[0] || y.an[0] || { medium: x.medium, dn: d }; if (weit(x.p, y.p) < 1e-4) { for (const e of y.an) { e.k = e.k.map((k) => (k === y ? x : k)); x.an.push(e); } mitte.get(b).set(g, x); continue; }
    const s = { ...basis, guid: `${basis.guid || "x"}-${kanten.length}`, stueck: true }; delete s.k;
    if (neben(x.p, norm(minus(y.p, x.p)), c) < KNAPP) kante(s, x, y); else { const m = neu(c, x.medium); kante(s, x, m); kante({ ...s, guid: s.guid + "b" }, m, y); }
  }
  return { knoten, kanten };
}

// ---------------------------------------------------------------------
//  4. Leitungen und Steigstränge wie von Hand gezeichnet
// ---------------------------------------------------------------------
const ABWAERTS = new Set(["sw", "rw", "mw", "hrl"]);
/** Kennzeichen des unveränderten Zustands. Weicht das Element später davon ab, hat es der Nutzer bearbeitet */
export const rohrSpur = (e) => [e.geschoss, e.medium, e.dn, e.dnFest ? 1 : 0, e.rohrart || "", e.von ?? "", e.bis ?? "", e.pfeil || "", e.gefaelle ?? "", e.fest ? 1 : 0, (e.merkmale || []).length, ...(e.punkte || [e.p]).map((q) => q.map((x) => Math.round(x * 1000)).join())].join("|");
export const ausDatei = (e) => !!(e.datei && e.datei.spur), unveraendert = (e) => e.datei.spur === rohrSpur(e);

/** geschosse: [{ id, z }] im Projekt (id null = nicht geladen, was dort liegt fällt weg), rohre wie bei verbinden(). Liefert fertige Elemente, straenge: schon vergebene Namen */
export function rohreBauen(rohre, formteile, geschosse, { aufbau = 0.16, straenge = new Set(), datei = "" } = {}) {
  const G = [...geschosse].sort((a, b) => a.z - b.z), grenze = (i) => (i <= 0 ? -Infinity : i >= G.length ? Infinity : G[i].z - aufbau), stock = (z) => { let i = 0; while (i + 1 < G.length && z >= grenze(i + 1) - 0.002) i++; return i; };
  const { kanten } = verbinden(rohre, formteile), steil = (e) => { const d = minus(e.k[1].p, e.k[0].p); return Math.abs(d[2]) > 0.02 && Math.hypot(d[0], d[1]) < Math.max(0.006, 0.01 * Math.abs(d[2])) && Math.hypot(d[0], d[1]) < 0.03; };
  // Senkrechte Rohre genau senkrecht stellen: beide Enden auf dieselbe Stelle im Grundriss
  const chef = (k) => { while (k.lot) k = k.lot; return k; };
  for (const e of kanten) if (steil(e)) { e.senkrecht = true; const [a, b] = e.k.map(chef); if (a !== b) b.lot = a; }
  for (const k of new Set(kanten.flatMap((e) => e.k))) { const c = chef(k); k.q = [rund(c.p[0], 3), rund(c.p[1], 3), rund(k.p[2], 3)]; }
  const gleich = (a, b) => a.medium === b.medium && a.dn === b.dn && a.rohrart === b.rohrart, andere = (e, k) => (e.k[0] === k ? e.k[1] : e.k[0]), weg = (e, k) => norm(minus(andere(e, k).q, k.q));
  const strich = [], elemente = [], fertig = new Set();
  // Wer läuft an einem Knoten in wen weiter? Zwei Rohre: immer. Mehr: nur das gerade durchgehende Paar
  const weiter = (e, k) => { const l = k.an; if (l.length === 2) { const o = l[0] === e ? l[1] : l[0]; return o !== e && gleich(e, o) ? o : null; } if (l.length < 3) return null; const u = weg(e, k); let best = null, w = -0.995; for (const o of l) if (o !== e && gleich(e, o)) { const c = punkt(u, weg(o, k)); if (c < w) { w = c; best = o; } } return best; };
  const zug = (start, darf) => { // Kette in beide Richtungen
    const l = [start]; fertig.add(start); const enden = [start.k[0], start.k[1]];
    for (const s of [1, 0]) for (;;) { const e = s ? l[l.length - 1] : l[0], k = enden[s], o = weiter(e, k); if (!o || fertig.has(o) || weiter(o, k) !== e || !darf(o, e)) break; fertig.add(o); enden[s] = andere(o, k); if (s) l.push(o); else l.unshift(o); }
    const pts = [enden[0]]; for (const e of l) pts.push(andere(e, pts[pts.length - 1])); return { l, k: pts };
  };
  const name = (medium) => { let n = 1; while (straenge.has(`${MEDIEN[medium].kurz} ${n}`)) n++; const s = `${MEDIEN[medium].kurz} ${n}`; straenge.add(s); return s; };
  const mit = (e, l) => { const erste = l.find((x) => !x.stueck) || l[0]; e.id = kennung(erste.guid) + (e.typ === "strang" ? "_" + e.geschoss : ""); e.dnFest = true; if (l[0].rohrart) e.rohrart = l[0].rohrart; e.datei = { dn: e.dn, system: l[0].system || "", name: datei }; e.datei.spur = rohrSpur(e); elemente.push(e); return e; };
  const hoehen = (von, bis) => ({ ...(Math.abs(von) > 0.0005 ? { von: rund(von, 3) } : {}), ...(bis != null ? { bis: rund(bis, 3) } : {}) }); // nur, was vom Üblichen abweicht
  // a) senkrecht durch eine oder mehrere Decken: Steigstrang
  for (const e of kanten) if (e.senkrecht && !fertig.has(e)) {
    const z = zug(e, (o) => o.senkrecht), h = z.k.map((k) => k.q[2]), lo = Math.min(...h), hi = Math.max(...h), i0 = stock(lo), i1 = stock(hi); if (i0 === i1) { z.l.forEach((x) => fertig.delete(x)); continue; }
    const s = name(e.medium), ab = ABWAERTS.has(e.medium), [x, y] = z.k[0].q; z.k.forEach((k) => { k.strang = true; });
    // Getrennt wird am Fußboden wie bei gezeichneten Strängen. Endet das Rohr schon im Fußbodenaufbau, liegt die Trennung an der Rohdecke
    const schnitt = (i) => (i === i1 && hi < G[i].z + 0.02 ? grenze(i) : G[i].z);
    for (let i = i0; i <= i1; i++) if (G[i].id) mit(neuesElement("strang", { geschoss: G[i].id, medium: e.medium, dn: e.dn, strang: s, p: [x, y], ...hoehen(i === i0 ? lo - G[i].z : schnitt(i) - G[i].z, i === i1 ? hi - G[i].z : i + 1 === i1 && schnitt(i1) < G[i1].z ? schnitt(i1) - G[i].z : null),
      pfeil: i === i0 ? (ab ? "ende_von_oben" : "start_auf") : i === i1 ? (ab ? "start_ab" : "ende_von_unten") : ab ? "durch_ab" : "durch_auf" }), z.l);
  }
  // b) alles andere: Leitung in ihrem Geschoss
  const ort = (e) => stock((e.k[0].q[2] + e.k[1].q[2]) / 2);
  for (const e of kanten) if (!fertig.has(e)) {
    const i = ort(e); if (!G[i].id) { fertig.add(e); continue; } const z = zug(e, (o) => ort(o) === i); let k = z.k; const frei = MEDIEN[e.medium].gewerk === "abwasser" && e.medium !== "lu"; if (frei && k[0].q[2] < k[k.length - 1].q[2]) k = [...k].reverse();
    const pts = k.map((x) => [x.q[0], x.q[1], rund(x.q[2] - G[i].z, 3)]).filter((q, n, l) => !n || weit(q, l[n - 1]) > 0.0015); if (pts.length < 2) continue;
    for (let n = pts.length - 2; n > 0; n--) { const u = norm(minus(pts[n], pts[n - 1])), v = norm(minus(pts[n + 1], pts[n])); if (punkt(u, v) > 0.999999 || (punkt(u, v) > 0.9995 && neben(pts[n - 1], norm(minus(pts[n + 1], pts[n - 1])), pts[n]) < 0.0015)) pts.splice(n, 1); } // gerade durch: kein Punkt nötig
    const flach = pts.reduce((s, q, n) => s + (n && Math.abs(q[2] - pts[n - 1][2]) < 0.2 * abstand(q, pts[n - 1]) ? abstand(q, pts[n - 1]) : 0), 0), fall = pts.reduce((s, q, n) => s + (n && Math.abs(q[2] - pts[n - 1][2]) < 0.2 * abstand(q, pts[n - 1]) ? pts[n - 1][2] - q[2] : 0), 0), gef = frei && flach > 0.3 ? rund((100 * fall) / flach, 1) : 0;
    mit(neuesElement("leitung", { geschoss: G[i].id, medium: e.medium, dn: e.dn, z: pts[0][2], punkte: pts, ...(gef > 0 ? { gefaelle: gef } : {}) }), z.l);
  }
  return elemente;
}

// ---------------------------------------------------------------------
//  5. Ins Projekt
// ---------------------------------------------------------------------
const AUSWEICH = { abwasser: ["sml", "kg", "pe"], trinkwasser: ["kupfer", "edelstahl"], heizung: ["kupfer", "stahl"] };
const passtDa = (rohr, dn, da) => (WERTE_STANDARD.rohre[rohr].reihe || []).some(([d, bez]) => d === dn && Math.abs(aussen(bez, d) - da) <= 0.35);
/** Jedem Rohr Medium, Nennweite und Rohrart geben. zuordnung: { System: Medium oder "" }. p: Projekt (für die Vorgabe der Rohrart) */
export function rohreZuordnen(haus, zuordnung, p) {
  const r = haus.rohre, mediumVon = (t) => (zuordnung && zuordnung[t.system] != null ? zuordnung[t.system] : t.medium), je = {}, revit = /revit/i.test(haus.programm || "");
  const gew = (m) => (m ? MEDIEN[m].gewerk : "heizung"); for (const t of r.teile) (je[gew(mediumVon(t))] ||= []).push(t);
  const info = {}; for (const [g, l] of Object.entries(je)) info[g] = { reihe: reiheErkennen(l, g, revit, rohrVorgabe(p || {}, g)), vorgabe: rohrVorgabe(p || {}, g) };
  return r.teile.map((t) => {
    const medium = mediumVon(t), g = gew(medium), { reihe, vorgabe } = info[g]; let dn = t.dn || reihe.dn(t.da), rohrart = "";
    if (g === "abwasser" && dn === 65) dn = 70; // heißt beim Abwasser DN 70
    const hat = (k) => (WERTE_STANDARD.rohre[k].reihe || []).some(([d]) => d === dn);
    if (t.dn) rohrart = passtDa(vorgabe, dn, t.da) ? "" : rohrIds(g).find((k) => passtDa(k, dn, t.da)) || "";
    else if (reihe.art === "aussen" && reihe.rohr !== vorgabe) rohrart = reihe.rohr;
    if (!rohrart && !hat(vorgabe)) rohrart = AUSWEICH[g].find((k) => hat(k)) || ""; // in der Rohrart des Projekts gibt es die Weite nicht
    return { guid: t.guid, a: t.a, b: t.b, medium, dn, system: t.system, ...(rohrart && rohrart !== vorgabe ? { rohrart } : {}) };
  });
}
/** Übersicht fürs Fenster: [{ name, medium, anzahl, laenge, dn: [klein, groß] }], größte zuerst */
export function rohrSysteme(haus, zuordnung, p) {
  const m = new Map(); if (!haus.rohre) return [];
  for (const t of rohreZuordnen(haus, zuordnung, p)) { const s = m.get(t.system) || { name: t.system, medium: t.medium, anzahl: 0, laenge: 0, dn: [Infinity, 0] }; s.anzahl++; s.laenge += weit(t.a, t.b); s.dn = [Math.min(s.dn[0], t.dn), Math.max(s.dn[1], t.dn)]; m.set(t.system, s); }
  return [...m.values()].sort((a, b) => b.laenge - a.laenge);
}
/** Hintergrund eines Geschosses samt grauer Linien für Rohre, die nicht übernommen werden. null = keiner */
export function hintergrundMitRohren(haus, i, zuordnung, mitRohren = true) {
  const g = haus.geschosse[i], alt = g.hintergrund; if (!haus.rohre) return alt;
  const linien = haus.rohre.teile.filter((t) => !(mitRohren && (zuordnung && zuordnung[t.system] != null ? zuordnung[t.system] : t.medium)) && stockVon(haus, (t.a[2] + t.b[2]) / 2) === i && Math.hypot(t.a[0] - t.b[0], t.a[1] - t.b[1]) > 0.02); if (!linien.length) return alt;
  const h = alt ? { ...alt, layer: [...alt.layer], linien: [...alt.linien] } : { layer: [], linien: [], texte: [] }, n = h.layer.push("Rohre, nicht übernommen") - 1;
  for (const t of linien) h.linien.push([rund(t.a[0], 3), rund(t.a[1], 3), rund(t.b[0], 3), rund(t.b[1], 3), n]); return h;
}
export const stockVon = (haus, z, aufbau = 0.16) => haus.geschosse.reduce((b, g, i) => (z >= g.z - aufbau - 0.002 ? i : b), 0);

/** Alle Rohre der Datei ins Projekt. ziele: [{ i, id }] der geladenen Geschosse. Früher geladene, unveränderte Rohre derselben Datei werden ersetzt,
 *  bearbeitete bleiben. → { leitungen, straenge, rohre, behalten, ausgelassen } */
export function rohreUebernehmen(p, haus, ziele, { zuordnung, aufbau = 0.16 } = {}) {
  const id = new Map(ziele.map((x) => [x.i, x.id])), G = haus.geschosse.map((g, i) => ({ id: id.get(i) || null, z: id.has(i) ? p.geschosse.find((x) => x.id === id.get(i)).z : g.z }));
  const alle = rohreZuordnen(haus, zuordnung, p), rohre = alle.filter((t) => t.medium), name = haus.datei || "", guids = new Set(alle.map((t) => kennung(t.guid)));
  const alt = new Map(); for (const e of p.elemente) if (e.typ !== "gegenstand" && ausDatei(e)) { const n = e.datei.name || ""; if (!alt.has(n)) alt.set(n, []); alt.get(n).push(e); }
  const weg = new Set(), fest = new Set(); let behalten = 0;
  for (const [n, l] of alt) { // dieselbe Datei oder eine neue Fassung davon (gleiche Kennungen)
    if (n !== name && !l.some((e) => guids.has(e.id.replace(/_g.*$/, "")))) continue;
    const straenge = new Set(l.filter((e) => e.typ === "strang" && !unveraendert(e)).map((e) => e.strang));
    for (const e of l) if (!unveraendert(e) || (e.typ === "strang" && straenge.has(e.strang))) { behalten++; fest.add(e.id); } else if ([...id.values()].includes(e.geschoss) || !p.geschosse.some((g) => g.id === e.geschoss)) weg.add(e.id); else fest.add(e.id);
  }
  p.elemente = p.elemente.filter((e) => !weg.has(e.id));
  const neu = rohreBauen(rohre, haus.rohre.formteile, G, { aufbau, datei: name, straenge: new Set(p.elemente.filter((e) => e.typ === "strang").map((e) => e.strang)) }).filter((e) => !fest.has(e.id));
  const da = new Set(p.elemente.map((e) => e.id)); for (const e of neu) { const wunsch = e.id; for (let n = 2; da.has(e.id); n++) e.id = `${wunsch}-${n}`; da.add(e.id); p.elemente.push(e); }
  const aus = alle.filter((t) => t.medium && !G[stockVon({ geschosse: G }, (t.a[2] + t.b[2]) / 2, aufbau)].id).length;
  return { rohre: rohre.length - aus, leitungen: neu.filter((e) => e.typ === "leitung").length, straenge: new Set(neu.filter((e) => e.typ === "strang").map((e) => e.strang)).size, behalten, ausgelassen: aus };
}
