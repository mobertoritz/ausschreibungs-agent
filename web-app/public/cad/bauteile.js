// =====================================================================
//  TGA-CAD – Bauteilkatalog: Typen, Größen und Leistungen (Rechenkern, ohne Oberfläche)
//
//  Der Katalog (katalog.js) kennt je Gegenstand ein Standardmaß. Hier entsteht daraus das wirkliche Bauteil:
//    eintrag(e)        Katalog-Eintrag mit den Maßen dieses Gegenstands. Zeichnung, 3D, Schnitt, IFC und Verlegen fragen immer hier.
//    normleistung(e)   Wärmeleistung bei 75/65/20 °C mit Exponent und Quelle
//    bauteilText(e)    „Heizkörper Typ 22, 600 × 1000 mm“ für Listen und Beschriftung
//
//  Felder am Gegenstand (Meter, Watt):
//    breite, tiefe, hoehe      Maße. Beim Heizkörper steht die Bauhöhe in werte.hoehe (war schon immer so)
//    werte.typ                 Plattenheizkörper 10 … 33
//    werte.saeulen             Röhrenheizkörper: Säulen hintereinander (die Glieder nebeneinander ergeben sich aus der Breite)
//    werte.bodenabstand        Unterkante über dem Fußboden, sonst 0,12
//    werte.wandabstand         Rückseite bis Wand, sonst mittig vor den Anschlüssen
//    werte.anschlussart        siehe ANSCHLUSSARTEN
//    werte.norm, exponent      Leistung vom Datenblatt, geht vor der Tabelle
//    werte.anschluesse         „Eigenes Bauteil“: [{ medium, dn, seite, lage, hoehe }]
//    bauteil, typName          Id und Name des eigenen Typs in einstellungen.bauteile
//    merkmale                  freie Eigenschaften [{ name, wert }]
//
//  Die Leistungen stammen aus frei zugänglichen Unterlagen der Hersteller (QUELLEN). Andere Fabrikate weichen einige Prozent ab.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { koerperHoehe } from "./katalog-abwasser.js";

const rund = (x, n = 4) => { const f = 10 ** n; return Math.round(x * f) / f; };
const zahl = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
const zwischen = (x, a, b) => Math.min(b, Math.max(a, x));
const mm = (x) => String(Math.round(x * 1000));

export const QUELLEN = {
  platte: { name: "Buderus Logatrend C-Profil, Planungsunterlage 2020/03", url: "https://schornstein-fachhandel.de/media/pdf/01/cd/6c/Planungsunterlage-Logatrend-Heizkorper.pdf" },
  roehre: { name: "Arbonia Röhrenheizkörper 2008", url: "http://www.bosy-online.de/hydraulischer_Abgleich/Gliederheizkoerper.pdf" },
  bad: { name: "Purmo Flores, Technik Badheizkörper 1-2021", url: "https://www.purmo.com/docs/P_TEC_Bad-HK_1-2021_DE_201216_web.pdf" },
};

// --- Plattenheizkörper -----------------------------------------------------------
// platten = wasserführende Platten, bleche = Lamellenbleche dazwischen, tiefe in m
export const PLATTEN = {
  10: { name: "Typ 10", platten: 1, bleche: 0, tiefe: 0.062 },
  11: { name: "Typ 11", platten: 1, bleche: 1, tiefe: 0.062 },
  20: { name: "Typ 20", platten: 2, bleche: 0, tiefe: 0.066 },
  21: { name: "Typ 21", platten: 2, bleche: 1, tiefe: 0.066 },
  22: { name: "Typ 22", platten: 2, bleche: 2, tiefe: 0.102 },
  33: { name: "Typ 33", platten: 3, bleche: 3, tiefe: 0.157 },
};
const wort = (n, ein, mehr) => (n ? `${n} ${n === 1 ? ein : mehr}` : `ohne ${mehr}`);
export const plattenName = (t) => { const x = PLATTEN[t]; return x ? `${x.name} (${wort(x.platten, "Platte", "Platten")}, ${wort(x.bleche, "Lamellenblech", "Lamellenbleche")})` : `Typ ${t}`; };
// Bauhöhe in mm → Typ → [W je Meter bei 75/65/20 °C, Exponent, Wasser l/m]
const W_PLATTE = {
  300: { 10: [340, 1.3396, 2.1], 11: [554, 1.2806, 2.1], 21: [765, 1.2748, 4.2], 22: [979, 1.3028, 4.2], 33: [1422, 1.2882, 6.1] },
  400: { 10: [442, 1.3195, 2.57], 11: [706, 1.283, 2.57], 21: [949, 1.2858, 5.17], 22: [1221, 1.3056, 5.17], 33: [1766, 1.2984, 7.87] },
  500: { 10: [541, 1.2993, 3.03], 11: [853, 1.2853, 3.03], 21: [1127, 1.2967, 6.13], 22: [1456, 1.3084, 6.13], 33: [2093, 1.3085, 9.63] },
  600: { 10: [636, 1.2792, 3.5], 11: [997, 1.2877, 3.5], 21: [1302, 1.3077, 7.1], 22: [1688, 1.3112, 7.1], 33: [2410, 1.3186, 11.4] },
  900: { 10: [902, 1.2956, 5.1], 11: [1418, 1.298, 5.1], 21: [1820, 1.3368, 10.1], 22: [2377, 1.3331, 10.1], 33: [3322, 1.3304, 15.4] },
};
const TYP20 = 960 / 1302; // Typ 20 steht in keiner der Unterlagen: Richtwert im Verhältnis zu Typ 21, ungeprüft
export const PLATTEN_HOEHEN = [0.3, 0.4, 0.5, 0.6, 0.9];
export const PLATTEN_LAENGEN = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.4, 1.6, 1.8, 2, 2.3, 2.6, 3];

// --- Röhrenheizkörper ------------------------------------------------------------
export const GLIED = 0.045; // Baulänge je Glied in m
export const SAEULEN = { 2: 0.065, 3: 0.105, 4: 0.145, 5: 0.185, 6: 0.225 }; // Tiefe in m
// Bauhöhe in mm → [W je Glied für 2 … 6 Säulen], [Exponent für 2 … 6 Säulen]
const N_KLEIN = [1.31, 1.36, 1.35, 1.39, 1.41], N_MITTE = [1.31, 1.36, 1.35, 1.39, 1.4];
const W_ROEHRE = {
  300: [[24, 33, 43, 53, 62], [1.26, 1.33, 1.33, 1.36, 1.39]], 400: [[31, 43, 56, 69, 81], N_KLEIN], 500: [[39, 53, 69, 85, 99], N_KLEIN], 600: [[46, 63, 81, 100, 117], N_KLEIN],
  750: [[57, 78, 100, 123, 143], N_MITTE], 900: [[67, 92, 117, 144, 168], N_MITTE], 1000: [[74, 102, 129, 158, 185], [1.32, 1.36, 1.35, 1.38, 1.4]], 1200: [[88, 120, 152, 186, 217], [1.32, 1.35, 1.35, 1.38, 1.4]],
  1500: [[109, 147, 186, 225, 264], [1.32, 1.35, 1.35, 1.37, 1.4]], 1800: [[130, 173, 219, 263, 309], [1.32, 1.35, 1.34, 1.37, 1.39]], 2000: [[144, 190, 241, 287, 339], [1.32, 1.34, 1.34, 1.37, 1.39]],
};
export const ROEHREN_HOEHEN = Object.keys(W_ROEHRE).map((h) => h / 1000);

// --- Badheizkörper ---------------------------------------------------------------
// Bauhöhe in mm → Breite in mm → [W, Exponent]
const W_BAD = {
  862: { 450: [368, 1.25], 500: [405, 1.26], 600: [473, 1.27], 750: [575, 1.28] },
  1222: { 450: [520, 1.25], 500: [595, 1.26], 600: [695, 1.27], 750: [846, 1.29] },
  1537: { 450: [631, 1.26], 500: [689, 1.25], 600: [804, 1.25], 750: [976, 1.24] },
  1807: { 450: [787, 1.25], 500: [874, 1.26], 600: [1032, 1.28], 750: [1270, 1.3] },
};
export const BAD_HOEHEN = Object.keys(W_BAD).map((h) => h / 1000), BAD_BREITEN = [0.45, 0.5, 0.6, 0.75];

// --- Anschlussarten der Heizkörper ------------------------------------------------
export const ANSCHLUSSARTEN = {
  ventil: { name: "unten, beide auf einer Seite" }, // so saßen die Anschlüsse schon immer
  mitte: { name: "unten in der Mitte" },
  reitend: { name: "unten, links und rechts" },
  seitlich: { name: "seitlich, Vorlauf oben, Rücklauf unten" },
  wechselseitig: { name: "wechselseitig, Vorlauf oben, Rücklauf gegenüber unten" },
};
const REITEND = 0.85; // Vor- und Rücklauf unten an beiden Enden: bis zu 15 % weniger Leistung (Buderus, Unterlage K-/VK-Profil 2002)

export const istHeizkoerper = (art) => art === "heizkoerper" || art === "badheizkoerper" || art === "roehrenheizkoerper";
export const HEIZKOERPER = ["heizkoerper", "badheizkoerper", "roehrenheizkoerper"];
export const bauhoehe = (e) => zahl((e.werte || {}).hoehe) || (KATALOG[e.art].werte || {}).hoehe;
export const glieder = (e) => Math.max(2, Math.round((zahl(e.breite) || KATALOG.roehrenheizkoerper.breite) / GLIED));
export const saeulen = (e) => (SAEULEN[(e.werte || {}).saeulen] ? Number(e.werte.saeulen) : 3);
export const typVon = (e) => (PLATTEN[(e.werte || {}).typ] ? String(e.werte.typ) : "22");
export const baulaenge = (e) => (e.art === "roehrenheizkoerper" ? rund(glieder(e) * GLIED) : zahl(e.breite) || KATALOG[e.art].breite);
export const bautiefe = (e) => zahl(e.tiefe) || (e.art === "heizkoerper" ? PLATTEN[typVon(e)].tiefe : e.art === "roehrenheizkoerper" ? SAEULEN[saeulen(e)] : 0.03);

// Unter- und Oberkante der Gegenstände über dem Fußboden im Standardmaß (wie KOERPER in freecad-tga/tga/form.py)
export const HOEHEN = { wc: [0, 0.95], waschtisch: [0.7, 0.86], doppelwaschtisch: [0.7, 0.86], handwaschbecken: [0.72, 0.86], dusche: [0, 0.04], wanne: [0, 0.58], bidet: [0, 0.42], urinal: [0.6, 1.2], spuele: [0, 0.9], geschirrspueler: [0, 0.85], waschmaschine: [0, 0.85],
  ausguss: [0.5, 0.85], bodenablauf: [-0.05, 0.01], schacht: [-0.8, 0], hebeanlage: [0, 0.7], hausanschluss: [0.9, 1.1], speicher: [0, 1.75], durchlauferhitzer: [1.2, 1.7], aussenzapfstelle: [0.55, 0.65], heizkoerper: [0.12, 0.72], badheizkoerper: [0.12, 1.92], roehrenheizkoerper: [0.12, 0.72],
  fbh_verteiler: [0.3, 0.9], waermepumpe: [0.1, 1.2], waermeerzeuger: [0.5, 1.7], pufferspeicher: [0, 1.75], hz_mag: [0.6, 1.2], tw_mag: [0.6, 1.1], eigenes: [0, 0.8],
  dusche_rinne: [-0.09, 0.02], dusche_stoepsel: [0, 0.15] };
// Alle übrigen Entwässerungsgegenstände: Höhe aus ihrem 3D-Körper
for (const k of Object.values(KATALOG)) if (k.koerper && !HOEHEN[k.art]) HOEHEN[k.art] = koerperHoehe(k.koerper);
export function hoeheVon(e) { return eintrag(e).hoehen || HOEHEN[e.art] || null; }

/** Lieferbare Größen: { typen?, saeulen?, hoehen, breiten } in Metern. Leer bei Gegenständen ohne Größenreihe */
export function lieferbar(art) {
  if (art === "heizkoerper") return { typen: Object.keys(PLATTEN), hoehen: PLATTEN_HOEHEN, breiten: PLATTEN_LAENGEN };
  if (art === "badheizkoerper") return { hoehen: BAD_HOEHEN, breiten: BAD_BREITEN };
  if (art === "roehrenheizkoerper") return { saeulen: Object.keys(SAEULEN).map(Number), hoehen: ROEHREN_HOEHEN, breiten: Array.from({ length: 56 }, (_, i) => rund((i + 4) * GLIED)) };
  return {};
}

// --- Maße und Anschlüsse eines Heizkörpers -----------------------------------------
const hz = (medium, x, y, z, richtung, dn, stutzen, id = medium) => ({ id, medium, dn, p: [rund(x), rund(y), rund(z)], richtung, stutzen: [stutzen.map((v) => rund(v))] });
function heizkoerper(e, k) {
  const w = e.werte || {}, b = baulaenge(e), t = bautiefe(e), h = bauhoehe(e), uk = zahl(w.bodenabstand) ?? 0.12, c = zahl(w.wandabstand) != null ? w.wandabstand + t / 2 : Math.max(0.14, 0.03 + t / 2);
  const y0 = rund(c - t / 2), y1 = rund(c + t / 2), r = Math.min(0.01, t / 3), innen = (y) => zwischen(y, y0 + r, y1 - r), yv = c + 0.04, yr = c - 0.04, unten = uk + 0.03, oben = uk + h - 0.05, H = b / 2, art = ANSCHLUSSARTEN[w.anschlussart] ? w.anschlussart : "ventil", dn = zahl(w.dn) || 15;
  const an = {
    ventil: () => [hz("hvl", H + 0.08, yv, unten, 0, dn, [H, innen(yv)]), hz("hrl", H + 0.16, yr, unten, 0, dn, [H, innen(yr)])],
    seitlich: () => [hz("hvl", H + 0.08, yv, oben, 0, dn, [H, innen(yv)]), hz("hrl", H + 0.16, yr, unten, 0, dn, [H, innen(yr)])],
    wechselseitig: () => [hz("hvl", H + 0.08, yv, oben, 0, dn, [H, innen(yv)]), hz("hrl", -H - 0.08, yr, unten, 180, dn, [-H, innen(yr)])],
    reitend: () => [hz("hvl", H + 0.08, yv, unten, 0, dn, [H, innen(yv)]), hz("hrl", -H - 0.08, yr, unten, 180, dn, [-H, innen(yr)])],
    mitte: () => [hz("hvl", -0.04, Math.max(y1, c + 0.05) + 0.05, unten, 90, dn, [-0.04, y1]), hz("hrl", 0.04, Math.max(y1, c + 0.05) + 0.05, unten, 90, dn, [0.04, y1])],
  }[art]();
  const g0 = Math.min(y0, c - 0.09), g1 = Math.max(y1, c + 0.05);
  const { zeichen, koerper } = { heizkoerper: platteForm, badheizkoerper: badForm, roehrenheizkoerper: roehreForm }[e.art](e, b, t, h, y0, uk);
  return { ...k, breite: b, tiefe: y1, ab: y0, hoehen: [rund(uk), rund(uk + h)], zeichen, koerper, anschluesse: an, hindernis: [rund(-H), rund(g0), b, rund(g1 - g0)] };
}
function platteForm(e, b, t, h, y0, uk) {
  const x = PLATTEN[typVon(e)], H = b / 2, D = Math.min(0.012, t / 4), n = x.platten, lage = (i) => (n === 1 ? (x.bleche ? t - D : (t - D) / 2) : ((t - D) * i) / (n - 1)); // eine Platte: zum Raum hin, das Blech sitzt dahinter
  const zeichen = [["r", -H, y0, b, t]], koerper = [];
  for (let i = 0; i < n; i++) { const y = y0 + lage(i); koerper.push(["q", -H, rund(y), uk, b, D, h]); if (n === 1 || (i && i < n - 1)) zeichen.push(["l", -H, rund(y + D / 2), H, rund(y + D / 2)]); }
  const felder = n === 1 ? [[y0, y0 + lage(0)]] : Array.from({ length: n - 1 }, (_, i) => [y0 + lage(i) + D, y0 + lage(i + 1)]), je = Array.from({ length: felder.length }, (_, i) => Math.floor(x.bleche / felder.length) + (i < x.bleche % felder.length ? 1 : 0));
  felder.forEach(([a, z], i) => { const m = je[i], d = m ? (z - a) / m : 0; for (let j = 0; j < m; j++) koerper.push(["q", -H + 0.03, rund(a + j * d + 0.003), uk + 0.04, b - 0.06, rund(d - 0.006), h - 0.08]); }); // Blech etwas kleiner als die Platte
  if (x.bleche) { // Lamellen im Grundriss: Zickzack im ersten Feld, damit man Typ 10 und 11, 20 und 22 unterscheidet
    const [a, z] = felder[0], N = Math.max(2, Math.round((b - 0.06) / 0.1)), p = []; for (let i = 0; i <= N; i++) p.push(rund(-H + 0.03 + ((b - 0.06) * i) / N), rund(i % 2 ? z : a)); zeichen.push(["p", p, false]);
  }
  return { zeichen, koerper };
}
function badForm(e, b, t, h, y0, uk) {
  const H = b / 2, m = y0 + t / 2, r = Math.min(0.02, t / 2), koerper = [["z", -H + r, m, uk, r, h], ["z", H - r, m, uk, r, h]], n = Math.max(3, Math.round(h / 0.09));
  for (let i = 0; i < n; i++) if (n < 8 || i % 6 !== 5) koerper.push(["r", -H + r, m, rund(uk + 0.03 + ((h - 0.06) * i) / (n - 1)), b - 2 * r, 0.011]); // jede sechste Sprosse fehlt: dort hängt das Handtuch
  return { zeichen: [["r", -H, y0, b, t], ["k", -H + r, m, r], ["k", H - r, m, r]], koerper };
}
function roehreForm(e, b, t, h, y0, uk) {
  const H = b / 2, n = glieder(e), zeichen = [["r", -H, y0, b, t]], koerper = [["q", -H, y0, uk, b, t, 0.04], ["q", -H, y0, rund(uk + h - 0.04), b, t, 0.04]];
  for (let i = 0; i < n; i++) { const x = -H + GLIED * (i + 0.5); koerper.push(["q", rund(x - 0.0125), y0, rund(uk + 0.04), 0.025, t, rund(h - 0.08)]); if (i) zeichen.push(["l", rund(x - GLIED / 2), y0, rund(x - GLIED / 2), rund(y0 + t)]); }
  return { zeichen, koerper };
}

// --- Eigenes Bauteil: Kasten oder Zylinder mit frei wählbaren Anschlüssen ------------
export const SEITEN = { hinten: "hinten", links: "links", rechts: "rechts", vorne: "vorne", oben: "oben" };
function eigenes(e, k) {
  const w = e.werte || {}, rundes = w.form === "rund", b = zahl(e.breite) || k.breite, t = rundes ? b : zahl(e.tiefe) || k.tiefe, h = zahl(e.hoehe) || 0.8, H = b / 2, liste = w.anschluesse || [], text = String(w.kurz || "").slice(0, 6);
  const zahlen = {}, an = liste.map((a) => {
    zahlen[a.medium] = (zahlen[a.medium] || 0) + 1; const id = a.medium + (zahlen[a.medium] > 1 ? "_" + zahlen[a.medium] : ""), z = zahl(a.hoehe) ?? 0, l = zahl(a.lage) ?? 0, dn = zahl(a.dn) || 15, W = 0.08;
    if (a.seite === "links" || a.seite === "rechts") { const s = a.seite === "links" ? -1 : 1, y = zwischen(t / 2 + l, 0, t); return { ...hz(a.medium, s * (H + W), y, z, s > 0 ? 0 : 180, dn, [rundes ? 0 : s * H, y], id) }; }
    if (a.seite === "vorne") return hz(a.medium, zwischen(l, -H, H), t + W, z, 90, dn, [zwischen(l, -H, H), rundes ? t / 2 : t], id);
    if (a.seite === "oben") return { id, medium: a.medium, dn, p: [rund(zwischen(l, -H, H)), rund(t / 2), z], richtung: null };
    return { id, medium: a.medium, dn, p: [rund(zwischen(l, -H, H)), 0, z], richtung: 90 };
  });
  const frei = liste.some((a) => a.seite === "hinten" || a.seite === "oben" || !a.seite);
  return { ...k, breite: b, tiefe: t, ab: 0, hoehen: [0, h], zeichen: [rundes ? ["k", 0, H, H] : ["r", -H, 0, b, t], ...(text ? [["t", 0, t / 2, text, rund(Math.min(t * 0.4, (b * 1.3) / Math.max(2, text.length)))]] : [])], koerper: rundes ? [["z", 0, H, 0, H, h]] : [["q", -H, 0, 0, b, t, h]], anschluesse: an, hindernis: frei ? null : rundes ? "rund" : true };
}

// --- Andere Gegenstände in anderer Größe --------------------------------------------
// Beim Maß dürfen Zeichen, Körper und Anschlüsse mitwachsen. Einbauteile in der Leitung haben Papiermaße und bleiben, wie sie sind.
export const hatMasse = (k) => !!k && !k.papier && !k.inLeitung && !k.regen && k.art !== "schacht" && !istHeizkoerper(k.art);
export function groesseVon(e) { const k = eintrag(e), [a, b] = hoeheVon(e) || [0, 0]; return { breite: k.streckbar && zahl(e.breite) ? e.breite : k.breite, tiefe: rund(k.tiefe - (k.ab || 0)), hoehe: rund(b - a) }; }
function skaliert(e, k) {
  const rundes = k.hindernis === "rund", fx = k.streckbar ? 1 : (zahl(e.breite) || k.breite) / k.breite, fy = rundes ? fx : (zahl(e.tiefe) || k.tiefe) / k.tiefe, h0 = HOEHEN[k.art], fz = h0 && zahl(e.hoehe) ? e.hoehe / (h0[1] - h0[0]) : 1, fr = Math.min(fx, fy), Z = (z) => rund((h0 ? h0[0] : 0) + (z - (h0 ? h0[0] : 0)) * fz);
  if (Math.abs(fx - 1) < 1e-6 && Math.abs(fy - 1) < 1e-6 && Math.abs(fz - 1) < 1e-6) return k;
  const eck = (l) => l.map((v, i) => v * (i % 2 ? fy : fx));
  const z2 = { l: (z) => ["l", z[1] * fx, z[2] * fy, z[3] * fx, z[4] * fy], r: (z) => [z[0], z[1] * fx, z[2] * fy, z[3] * fx, z[4] * fy, ...(z[5] ? [z[5] * fr] : [])], k: (z) => [z[0], z[1] * fx, z[2] * fy, z[3] * fr], e: (z) => [z[0], z[1] * fx, z[2] * fy, z[3] * fx, z[4] * fy],
    b: (z) => ["b", z[1] * fx, z[2] * fy, z[3] * fr, z[4], z[5]], p: (z) => [z[0], eck(z[1]), z[2]], t: (z) => ["t", z[1] * fx, z[2] * fy, z[3], z[4] * fr] };
  const z3 = { q: ([a, x, y, z, b, t, h]) => [a, x * fx, y * fy, Z(z), b * fx, t * fy, h * fz], s: ([a, x, y, z, b, t, h, w]) => [a, x * fx, y * fy, Z(z), b * fx, t * fy, h * fz, w], z: ([a, x, y, z, r, h]) => [a, x * fx, y * fy, Z(z), r * fr, h * fz], o: ([a, x, y, z, rx, ry, h]) => [a, x * fx, y * fy, Z(z), rx * fx, ry * fy, h * fz],
    r: ([a, x, y, z, l, r]) => [a, x * fx, y * fy, Z(z), l * fx, r], p: ([a, z, h, ...p]) => [a, Z(z), h * fz, ...eck(p)] };
  const G = (q) => [rund(q[0] * fx), rund(q[1] * fy), ...(q.length > 2 ? [Z(q[2])] : [])], neu = { ...k, breite: k.streckbar ? k.breite : rund(k.breite * fx), tiefe: rund(k.tiefe * fy) };
  neu.zeichen = (k.zeichen || []).map((z) => z2[z[0].toLowerCase()](z)); if (k.koerper) neu.koerper = k.koerper.map((q) => z3[q[0]](q)); if (h0) neu.hoehen = [h0[0], rund(h0[0] + (h0[1] - h0[0]) * fz)];
  // Der Abstand der Rohre vom Gerät (Stutzen) bleibt, nur der Ansatzpunkt wandert mit
  neu.anschluesse = (k.anschluesse || []).map((a) => { if (!a.stutzen) return { ...a, p: G(a.p) }; const s = a.stutzen.map((q) => G(q)), von = a.stutzen[0], d = [a.p[0] - von[0], a.p[1] - von[1]]; return { ...a, stutzen: s.length > 1 ? s.map((q, i) => (i ? [rund(s[0][0] + a.stutzen[i][0] - von[0]), rund(s[0][1] + a.stutzen[i][1] - von[1])] : q)) : s, p: [rund(s[0][0] + d[0]), rund(s[0][1] + d[1]), ...(a.p.length > 2 ? [Z(a.p[2])] : [])] }; });
  if (Array.isArray(k.hindernis)) neu.hindernis = k.hindernis.map((v, i) => rund(v * (i % 2 ? fy : fx)));
  return neu;
}

const fertig = new Map(); // gleiche Maße = gleicher Eintrag, große Häuser fragen tausendfach danach
/** Katalog-Eintrag mit den wirklichen Maßen dieses Gegenstands. Ohne eigene Maße der unveränderte Eintrag aus dem Katalog. */
export function eintrag(e) {
  const k = KATALOG[e.art]; if (!k) return {};
  const hk = istHeizkoerper(e.art), frei = e.art === "eigenes";
  if (!hk && !frei && (!hatMasse(k) || !(e.tiefe > 0 || e.hoehe > 0 || (e.breite > 0 && !k.streckbar)))) return k;
  const w = e.werte || {}, key = JSON.stringify([e.art, e.breite, e.tiefe, e.hoehe, ...(hk ? [w.typ, w.hoehe, w.saeulen, w.bodenabstand, w.wandabstand, w.anschlussart, w.dn] : frei ? [w.form, w.kurz, w.anschluesse] : [])]);
  let r = fertig.get(key); if (!r) { if (fertig.size > 2000) fertig.clear(); fertig.set(key, r = hk ? heizkoerper(e, k) : frei ? eigenes(e, k) : skaliert(e, k)); }
  return r;
}

// --- Wärmeleistung ------------------------------------------------------------------
// Zwischen zwei Tabellenzeilen gerade dazwischen, außerhalb im Verhältnis zur letzten Zeile
function stufe(reihe, x) {
  const l = Object.keys(reihe).map(Number).sort((a, b) => a - b), i = l.findIndex((v) => v >= x - 0.5);
  if (i >= 0 && Math.abs(l[i] - x) <= 0.5) return { a: l[i], b: l[i], t: 0, genau: true, f: 1 };
  if (i < 0) return { a: l[l.length - 1], b: l[l.length - 1], t: 0, aussen: true, f: x / l[l.length - 1] };
  if (!i) return { a: l[0], b: l[0], t: 0, aussen: true, f: x / l[0] };
  return { a: l[i - 1], b: l[i], t: (x - l[i - 1]) / (l[i] - l[i - 1]), f: 1 };
}
const misch = (s, wert) => { const a = wert(s.a), b = wert(s.b); return [(a[0] + (b[0] - a[0]) * s.t) * s.f, a[1] + (b[1] - a[1]) * s.t]; };
/** { watt, n, quelle, geprueft, hinweis } bei 75/65/20 °C. geprueft = steht genau so in der Unterlage des Herstellers. null = keine Leistung bekannt */
export function normleistung(e) {
  const w = e.werte || {}, vonHand = zahl(w.norm);
  if (vonHand > 0) return { watt: vonHand, n: zahl(w.exponent) || 1.3, quelle: "von Hand eingetragen", geprueft: false, hand: true, hinweis: zahl(w.exponent) ? "" : "Exponent 1,3 angenommen" };
  if (!istHeizkoerper(e.art)) return null;
  const h = bauhoehe(e) * 1000, L = baulaenge(e), hin = []; let watt, n, q, sicher = true;
  if (e.art === "heizkoerper") {
    const t = typVon(e), s = stufe(W_PLATTE, h), z = t === "20" ? "21" : t; [watt, n] = misch(s, (x) => W_PLATTE[x][z]); watt *= L * (t === "20" ? TYP20 : 1); q = QUELLEN.platte;
    if (t === "20") { sicher = false; hin.push("Für Typ 20 liegt keine Herstellertabelle vor, Richtwert"); } if (!s.genau) { sicher = false; hin.push(s.aussen ? "Bauhöhe außerhalb der Tabelle, geschätzt" : "Bauhöhe zwischen zwei Tabellenwerten gerechnet"); }
  } else if (e.art === "roehrenheizkoerper") {
    const s = stufe(W_ROEHRE, h), i = saeulen(e) - 2; [watt, n] = misch(s, (x) => [W_ROEHRE[x][0][i], W_ROEHRE[x][1][i]]); watt *= glieder(e); q = QUELLEN.roehre;
    if (!s.genau) { sicher = false; hin.push(s.aussen ? "Bauhöhe außerhalb der Tabelle, geschätzt" : "Bauhöhe zwischen zwei Tabellenwerten gerechnet"); }
  } else {
    const s = stufe(W_BAD, h), B = L * 1000; let breit; [watt, n] = misch(s, (x) => { breit = stufe(W_BAD[x], B); return misch(breit, (y) => W_BAD[x][y]); }); q = QUELLEN.bad;
    if (!s.genau || !breit.genau) { sicher = false; hin.push(s.aussen || breit.aussen ? "Größe außerhalb der Tabelle, geschätzt" : "Größe zwischen zwei Tabellenwerten gerechnet"); }
  }
  if (zahl(e.tiefe) && Math.abs(e.tiefe - bautiefe({ ...e, tiefe: null })) > 0.002) { sicher = false; hin.push("Tiefe von Hand geändert, die Leistung gilt für die übliche Tiefe"); }
  if (w.anschlussart === "reitend") { watt *= REITEND; hin.push("15 % Abzug, weil Vor- und Rücklauf unten sitzen"); }
  return { watt: Math.round(watt), n: rund(n), quelle: q.name, url: q.url, geprueft: sicher, hinweis: hin.join(". ") };
}

// Wärmeleistung bei anderen Temperaturen: logarithmische Übertemperatur, 49,83 K sind 75/65/20 °C
const dtLn = (vl, rl, ti) => (rl <= ti || vl <= ti ? 0 : Math.abs(vl - rl) < 0.01 ? vl - ti : (vl - rl) / Math.log((vl - ti) / (rl - ti))), DT_NORM = dtLn(75, 65, 20);
export const leistungBei = (q, vl, rl, ti) => q.watt * (dtLn(vl, rl, ti) / DT_NORM) ** q.n;
/** Kleinste Änderung, mit der der Heizkörper `bedarf` Watt bei diesen Temperaturen schafft: { breite, werte, text } oder null */
export function groesserVorschlag(e, bedarf, vl, rl, ti) {
  const w = e.werte || {}, L = baulaenge(e), mit = (x) => ({ ...e, breite: x.breite, werte: { ...w, norm: null, ...x.werte } }), reicht = (x) => { const q = normleistung(mit(x)); return q && leistungBei(q, vl, rl, ti) >= bedarf; }, aus = [];
  if (!(dtLn(vl, rl, ti) > 0)) return null;
  if (e.art === "heizkoerper") { const typen = Object.keys(PLATTEN).filter((t) => t !== "20" && Number(t) >= Number(typVon(e))); for (const b of [L, ...PLATTEN_LAENGEN.filter((x) => x > L + 0.001)]) for (const typ of typen) aus.push({ breite: b, werte: { typ } }); }
  else if (e.art === "roehrenheizkoerper") { for (let n = glieder(e); n * GLIED <= 3; n++) for (const s of Object.keys(SAEULEN)) if (Number(s) >= saeulen(e)) aus.push({ breite: rund(n * GLIED), werte: { saeulen: Number(s) } }); }
  else for (const h of BAD_HOEHEN.filter((x) => x >= bauhoehe(e) - 0.001 || x === 1.807)) for (const b of BAD_BREITEN) if (b >= L - 0.001) aus.push({ breite: b, werte: { hoehe: h } });
  const best = aus.find(reicht); return best && { ...best, text: masseText(mit(best)) };
}

// --- Texte für Listen, Beschriftung und IFC -------------------------------------------
export function masseText(e) {
  const k = KATALOG[e.art]; if (!k) return "";
  if (istHeizkoerper(e.art)) return e.art === "heizkoerper" ? `Typ ${typVon(e)}, ${mm(bauhoehe(e))} × ${mm(baulaenge(e))} mm` : e.art === "roehrenheizkoerper" ? `${saeulen(e)} Säulen, ${glieder(e)} Glieder, ${mm(bauhoehe(e))} × ${mm(baulaenge(e))} mm` : `${mm(bauhoehe(e))} × ${mm(baulaenge(e))} mm`;
  if (!(e.breite > 0 || e.tiefe > 0 || e.hoehe > 0) || !hatMasse(k)) return "";
  const g = groesseVon(e); if (e.art !== "eigenes" && k.streckbar && !(e.tiefe > 0) && !(e.hoehe > 0)) return "";
  return e.art === "eigenes" && (e.werte || {}).form === "rund" ? `Durchmesser ${mm(g.breite)} mm, ${mm(g.hoehe)} mm hoch` : `${mm(g.breite)} × ${mm(g.tiefe)} × ${mm(g.hoehe)} mm`;
}
export const merkmal = (e, name) => ((e.merkmale || []).find((m) => m.name.toLowerCase() === name.toLowerCase()) || {}).wert || "";
/** Zusatz hinter dem Namen in Listen: Maße, Fabrikat und Artikelnummer. Leer, wenn nichts Besonderes eingetragen ist */
export function bauteilZusatz(e) {
  return [masseText(e), [merkmal(e, "Hersteller"), merkmal(e, "Bezeichnung") || (e.art !== "eigenes" && e.typName) || ""].filter(Boolean).join(" "), merkmal(e, "Artikelnummer") && "Art.-Nr. " + merkmal(e, "Artikelnummer")].filter(Boolean).map((t) => ", " + t).join("");
}
export const bauteilText = (e) => ((KATALOG[e.art] || {}).name && e.art !== "eigenes" ? KATALOG[e.art].name : e.name || "Eigenes Bauteil") + bauteilZusatz(e);
