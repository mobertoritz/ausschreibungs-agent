// =====================================================================
//  TGA-CAD – Katalog der Gegenstände (Sanitär, Trinkwasser, Heizung)
//  Neuer Gegenstand = ein Eintrag hier, mehr ist nicht nötig. Entwässerung (und alles fürs Schema): katalog-abwasser.js
//
//  Koordinaten je Gegenstand: Ursprung = Mitte der Wandseite, y zeigt in den Raum, Meter.
//  papier: true → Maße in mm auf dem Plan (Armaturen, die im Maßstab zu klein wären), Ursprung = Mitte.
//  zeichen (Formen): ["l",x1,y1,x2,y2] Linie · ["r",x,y,b,h,radius?] Rechteck · ["k",x,y,r] Kreis · ["e",x,y,rx,ry] Ellipse
//    ["b",x,y,r,von°,bis°] Bogen · ["p",[x,y,…],zu?] Linienzug · ["t",x,y,Text,Höhe] Text. Großer Buchstabe = gefüllt.
//  anschluesse: p = [x,y,z] (z ab Fußboden), richtung = Grad, in die die Leitung weggeht (90 = in den Raum, 270 = zur Wand)
//    stutzen = [[x,y]…]: Der Anschluss sitzt mit Abstand neben dem Gerät. Über diese Punkte führt ein kurzes Stück vom Gerät zum runden Anschluss, beides wird mitgezeichnet.
//    scheibe = true: Trinkwasseranschluss mit Wandscheibe (Liste MIT_SCHEIBE ganz unten). Am Gegenstand mit ohneScheiben abschaltbar.
//  hindernis: true → Leitungen laufen beim Verlegen nicht durch den Gegenstand; "rund" → runder Grundriss; [x,y,b,h] → abweichendes Rechteck
//  werte: Vorgaben, je Gegenstand im Programm änderbar:
//    du = Anschlusswert l/s (DIN EN 12056-2, System I) · vr_k / vr_w = Berechnungsdurchfluss kalt/warm l/s (DIN 1988-300) · leistung = W
//    Stand 12/2026 aus frei zugänglichen Quellen, noch nicht mit der Norm abgeglichen.
// =====================================================================
import { NEU, DAZU } from "./katalog-abwasser.js";
const sw = (x, y, z, dn, r = 270) => ({ id: "sw", medium: "sw", dn, p: [x, y, z], richtung: r });
const k = (x, y, z, dn = 15) => ({ id: "twk", medium: "twk", dn, p: [x, y, z], richtung: 270 });
const w = (x, y, z, dn = 15) => ({ id: "tww", medium: "tww", dn, p: [x, y, z], richtung: 270 });
const hz = (medium, x, y, z, r = 270, dn = 15, id = medium) => ({ id, medium, dn, p: [x, y, z], richtung: r });
// Zwei runde Anschlüsse neben dem Gerät: Vorlauf 8 cm, Rücklauf 16 cm neben der Kante, in der Tiefe 8 cm versetzt (y = Tiefe des Rücklaufs).
// So laufen beide Leitungen ohne Kreuzung heran, an der Wand entlang wie aus dem Raum. y = 0,10 ist die Spur, auf der Leitungen an der Wand liegen.
// av, ar = Tiefe, in der die Stutzen am Gerät sitzen. Am Heizkörper genau in der Tiefe der Anschlüsse: Beide Stutzen sind gerade und parallel, ohne Knick.
const seitlich = (kante, y, av, ar, z, dn = 15, zr = z) => { const s = Math.sign(kante), r = s > 0 ? 0 : 180, ein = (m, weg, t, a, h) => ({ ...hz(m, kante + s * weg, t, h, r, dn), stutzen: [[kante, a], ...(a === t ? [] : [[kante + s * weg, a]])] });
  return [ein("hvl", 0.08, y + 0.08, av, z), ein("hrl", 0.16, y, ar, zr)]; };
const san = (name, gruppe, breite, tiefe, mehr) => ({ name, gruppe, breite, tiefe, layer: "sanitaer", ...mehr });
const inLeitung = (name, gruppe, layer, zeichen, mehr = {}) => ({ name, gruppe, papier: true, breite: 5, tiefe: 3, layer, zeichen, inLeitung: true, anschluesse: [], ...mehr });
const ventil = [["p", [-2.5, 1.5, 2.5, -1.5, 2.5, 1.5, -2.5, -1.5], true]];

const EINTRAEGE = {
  // --- Sanitär ---
  wc: san("WC", "sanitaer", 0.36, 0.54, { zeichen: [["r", -0.18, 0, 0.36, 0.15, 0.02], ["e", 0, 0.345, 0.175, 0.195], ["e", 0, 0.34, 0.115, 0.14]], werte: { du: 2.0, vr_k: 0.13 }, anschluesse: [sw(0, 0, 0.18, 90), k(-0.12, 0, 1.0)] }),
  waschtisch: san("Waschtisch", "sanitaer", 0.6, 0.48, { zeichen: [["r", -0.3, 0, 0.6, 0.48, 0.06], ["e", 0, 0.26, 0.22, 0.15], ["k", 0, 0.07, 0.02]], werte: { du: 0.5, vr_k: 0.07, vr_w: 0.07 }, anschluesse: [sw(0, 0, 0.53, 40), k(0.075, 0, 0.55), w(-0.075, 0, 0.55)] }),
  doppelwaschtisch: san("Doppelwaschtisch", "sanitaer", 1.2, 0.48, { zeichen: [["r", -0.6, 0, 1.2, 0.48, 0.06], ["e", -0.3, 0.26, 0.22, 0.15], ["e", 0.3, 0.26, 0.22, 0.15], ["k", -0.3, 0.07, 0.02], ["k", 0.3, 0.07, 0.02]], werte: { du: 1.0, vr_k: 0.14, vr_w: 0.14 }, anschluesse: [sw(0, 0, 0.53, 50), k(0.075, 0, 0.55), w(-0.075, 0, 0.55)] }),
  handwaschbecken: san("Handwaschbecken", "sanitaer", 0.45, 0.34, { zeichen: [["r", -0.225, 0, 0.45, 0.34, 0.05], ["e", 0, 0.19, 0.16, 0.1], ["k", 0, 0.05, 0.015]], werte: { du: 0.5, vr_k: 0.07 }, anschluesse: [sw(0, 0, 0.53, 40), k(0.075, 0, 0.55)] }),
  dusche: san("Dusche 90 × 90", "sanitaer", 0.9, 0.9, { zeichen: [["r", -0.45, 0, 0.9, 0.9], ["l", -0.45, 0, 0.45, 0.9], ["l", 0.45, 0, -0.45, 0.9], ["K", 0, 0.45, 0.045]], werte: { du: 0.6, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0, 0.45, 0, 50, 270), k(0.075, 0, 1.1), w(-0.075, 0, 1.1)] }),
  wanne: san("Badewanne 170 × 75", "sanitaer", 1.7, 0.75, { zeichen: [["r", -0.85, 0, 1.7, 0.75], ["r", -0.77, 0.08, 1.54, 0.59, 0.2], ["k", 0.6, 0.375, 0.025]], werte: { du: 0.8, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0.6, 0.375, 0.05, 50, 270), k(0.675, 0, 0.7), w(0.525, 0, 0.7)] }),
  bidet: san("Bidet", "sanitaer", 0.36, 0.54, { zeichen: [["r", -0.18, 0, 0.36, 0.1, 0.02], ["e", 0, 0.32, 0.175, 0.215], ["k", 0, 0.3, 0.025]], werte: { du: 0.5, vr_k: 0.07, vr_w: 0.07 }, anschluesse: [sw(0, 0, 0.1, 40), k(0.075, 0, 0.18), w(-0.075, 0, 0.18)] }),
  urinal: san("Urinal", "sanitaer", 0.34, 0.33, { zeichen: [["p", [-0.17, 0, 0.17, 0, 0.13, 0.22, 0, 0.33, -0.13, 0.22], true], ["e", 0, 0.14, 0.09, 0.1]], werte: { du: 0.8, vr_k: 0.3 }, anschluesse: [sw(0, 0, 0.5, 50), k(0, 0, 1.15)] }),
  spuele: san("Küchenspüle", "sanitaer", 1.0, 0.6, { zeichen: [["r", -0.5, 0, 1.0, 0.6], ["r", -0.42, 0.1, 0.42, 0.4, 0.05], ["k", -0.21, 0.3, 0.03], ["l", 0.1, 0.12, 0.42, 0.12], ["l", 0.1, 0.24, 0.42, 0.24], ["l", 0.1, 0.36, 0.42, 0.36], ["l", 0.1, 0.48, 0.42, 0.48], ["k", -0.21, 0.05, 0.02]], werte: { du: 0.8, vr_k: 0.07, vr_w: 0.07 }, anschluesse: [sw(-0.21, 0, 0.5, 50), k(-0.135, 0, 0.55), w(-0.285, 0, 0.55)] }),
  geschirrspueler: san("Geschirrspüler", "sanitaer", 0.6, 0.6, { zeichen: [["r", -0.3, 0, 0.6, 0.6], ["t", 0, 0.3, "GS", 0.16]], werte: { du: 0.8, vr_k: 0.07 }, anschluesse: [sw(0, 0, 0.5, 50), k(0.1, 0, 0.55)] }),
  waschmaschine: san("Waschmaschine", "sanitaer", 0.6, 0.6, { zeichen: [["r", -0.3, 0, 0.6, 0.6], ["k", 0, 0.33, 0.2], ["t", 0, 0.33, "WM", 0.12]], werte: { du: 0.8, vr_k: 0.15 }, anschluesse: [sw(0, 0, 0.6, 50), k(0.1, 0, 0.9)] }),
  ausguss: san("Ausgussbecken", "sanitaer", 0.5, 0.42, { zeichen: [["r", -0.25, 0, 0.5, 0.42], ["r", -0.21, 0.05, 0.42, 0.33, 0.04], ["k", 0, 0.21, 0.03]], werte: { du: 0.8, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0, 0, 0.4, 50), k(0.075, 0, 1.0), w(-0.075, 0, 1.0)] }),
  bodenablauf: san("Bodenablauf", "sanitaer", 0.15, 0.15, { mittig: true, zeichen: [["r", -0.075, -0.075, 0.15, 0.15], ["k", 0, 0, 0.05], ["l", -0.035, 0, 0.035, 0], ["l", 0, -0.035, 0, 0.035]], werte: { du: 0.8 }, anschluesse: [sw(0, 0, 0, 50, null)] }),
  // --- Entwässerung ---
  kanal: san("Kanalanschluss", "entwaesserung", 6, 6, { papier: true, mittig: true, layer: "sw", zeichen: [["k", 0, 0, 3], ["t", 0, 0, "K", 3]], anschluesse: [{ id: "sw", medium: "mw", dn: 150, p: [0, 0, 0], richtung: null }] }),
  kanal_rw: san("Regenwasser-Einleitung", "entwaesserung", 6, 6, { papier: true, mittig: true, layer: "rw", zeichen: [["k", 0, 0, 3], ["t", 0, 0, "R", 3]], anschluesse: [{ id: "rw", medium: "rw", dn: 150, p: [0, 0, 0], richtung: null }] }),
  schacht: san("Kontrollschacht DN 1000", "entwaesserung", 1.24, 1.24, { mittig: true, layer: "sw", zeichen: [["k", 0, 0, 0.62], ["k", 0, 0, 0.5]], anschluesse: [{ id: "sw", medium: "mw", dn: 150, p: [0, 0, -0.8], richtung: null }] }),
  revision: inLeitung("Reinigungsöffnung", "entwaesserung", "sw", [["R", -1.5, -1, 3, 2]]),
  rueckstau: inLeitung("Rückstauverschluss", "entwaesserung", "sw", [["r", -2.5, -1.5, 5, 3], ["l", -1, -1.5, 1, 1.5]]),
  hebeanlage: san("Hebeanlage", "entwaesserung", 0.7, 0.6, { layer: "sw", zeichen: [["r", -0.35, 0, 0.7, 0.6], ["k", 0, 0.3, 0.2], ["p", [-0.14, 0.2, 0.14, 0.2, 0, 0.5], true]], anschluesse: [sw(-0.35, 0.3, 0.2, 100, 180), { id: "druck", medium: "sw", dn: 32, p: [0.35, 0.3, 0.5], richtung: 0 }, { id: "lu", medium: "lu", dn: 70, p: [0, 0, 0.6], richtung: 270 }] }),
  dachablauf: san("Dachablauf", "entwaesserung", 0.3, 0.3, { mittig: true, layer: "rw", zeichen: [["k", 0, 0, 0.15], ["k", 0, 0, 0.06]], anschluesse: [{ id: "rw", medium: "rw", dn: 100, p: [0, 0, 0], richtung: null }] }),
  hofablauf: san("Hofablauf", "entwaesserung", 0.4, 0.4, { mittig: true, layer: "rw", zeichen: [["r", -0.2, -0.2, 0.4, 0.4], ["l", -0.2, -0.2, 0.2, 0.2], ["l", -0.2, 0.2, 0.2, -0.2]], anschluesse: [{ id: "rw", medium: "rw", dn: 100, p: [0, 0, -0.5], richtung: null }] }),
  // --- Trinkwasser ---
  hausanschluss: san("Hausanschluss mit Zähler", "trinkwasser", 0.7, 0.2, { layer: "tw_geraete", zeichen: [["r", -0.35, 0, 0.7, 0.2], ["k", 0, 0.1, 0.08], ["t", 0, 0.1, "m³", 0.07]], anschluesse: [{ id: "twk", medium: "twk", dn: 25, p: [0.35, 0.1, 1.0], richtung: 0 }], quelle: "twk", kurz: "HA", seite: [["z", [-4, 2, 4, 2, 4, 8, -4, 8]], ["k", 0, 5, 2], ["l", [0, 5, 1.2, 6.2]]] }),
  speicher: san("Warmwasserspeicher", "trinkwasser", 0.65, 0.65, { layer: "tw_geraete", zeichen: [["k", 0, 0.325, 0.325], ["k", 0, 0.325, 0.27], ["t", 0, 0.325, "TWW", 0.11]], hindernis: "rund", anschluesse: [k(-0.25, 0.1, 0.2, 20), w(0.25, 0.1, 1.5, 20), { id: "twz", medium: "twz", dn: 15, p: [0, 0.655, 1.0], richtung: 90 }, hz("hvl", 0.325, 0.4, 1.0, 0, 20), hz("hrl", 0.325, 0.25, 0.3, 0, 20)], quelle: "tww", kurz: "WWS", seite: [["z", [-4.4, 0, 4.4, 0, 4.4, 10, 3, 11, -3, 11, -4.4, 10]], ["l", [-2.4, 2, 2.4, 3, -2.4, 4, 2.4, 5, -2.4, 6, 2.4, 7]]] }),
  durchlauferhitzer: san("Durchlauferhitzer", "trinkwasser", 0.24, 0.14, { layer: "tw_geraete", zeichen: [["r", -0.12, 0, 0.24, 0.14], ["t", 0, 0.07, "DLE", 0.06]], anschluesse: [k(0.05, 0, 1.4), w(-0.05, 0, 1.4)], quelle: "tww", kurz: "DLE", seite: [["z", [-2.6, 2.5, 2.6, 2.5, 2.6, 8, -2.6, 8]], ["l", [0.5, 7.2, -0.8, 5.2, 0.8, 5.2, -0.5, 3.2]]] }),
  aussenzapfstelle: san("Außenzapfstelle", "trinkwasser", 0.12, 0.16, { layer: "tw_geraete", zeichen: [["l", 0, 0, 0, 0.1], ["K", 0, 0.12, 0.035]], werte: { vr_k: 0.3 }, anschluesse: [k(0, 0, 0.6)], kurz: "AZ", seite: [["l", [0, 7, 0, 5, 2.4, 5, 2.4, 3.6]], ["l", [1, 5, 1, 6.2]], ["l", [0.2, 6.2, 1.8, 6.2]]] }),
  tw_mag: san("Ausdehnungsgefäß Trinkwasser", "trinkwasser", 0.35, 0.35, { layer: "tw_geraete", gefaess: true, zeichen: [["k", 0, 0.175, 0.175], ["l", -0.175, 0.175, 0.175, 0.175]], anschluesse: [k(0, 0, 0.8, 20)], kurz: "AG", seite: [["k", 0, 5, 2.4], ["l", [-2.4, 5, 2.4, 5]]] }),
  tw_absperr: inLeitung("Absperrventil", "trinkwasser", "tw_geraete", ventil),
  tw_rv: inLeitung("Rückflussverhinderer", "trinkwasser", "tw_geraete", [["p", [-2, 1.5, -2, -1.5, 2, 0], true], ["l", 2, 1.5, 2, -1.5]]),
  tw_filter: inLeitung("Filter mit Druckminderer", "trinkwasser", "tw_geraete", [["r", -2.5, -1.5, 5, 3], ["l", 0, -1.5, 0, 1.5], ["l", -2.5, -1.5, 0, 1.5]]),
  tw_pumpe: inLeitung("Zirkulationspumpe", "trinkwasser", "tw_geraete", [["k", 0, 0, 2], ["p", [-1, 1.7, -1, -1.7, 2, 0], true]]),
  // --- Heizung ---
  heizkoerper: san("Heizkörper", "heizung", 1.0, 0.19, { layer: "hz_geraete", streckbar: true, zeichen: [["r", -0.5, 0.05, 1.0, 0.14], ["l", -0.5, 0.12, 0.5, 0.12]], werte: { leistung: null, hoehe: 0.6, typ: "22" }, hindernis: [-0.5, 0.05, 1.0, 0.14], anschluesse: seitlich(0.5, 0.1, 0.18, 0.1, 0.15) }),
  badheizkoerper: san("Badheizkörper", "heizung", 0.6, 0.19, { layer: "hz_geraete", streckbar: true, zeichen: [["r", -0.3, 0.05, 0.6, 0.14], ["k", -0.27, 0.12, 0.02], ["k", 0.27, 0.12, 0.02]], werte: { leistung: null, hoehe: 1.8 }, hindernis: [-0.3, 0.05, 0.6, 0.14], anschluesse: seitlich(0.3, 0.1, 0.18, 0.1, 0.15) }),
  // Maße, Zeichen und Anschlüsse der drei Heizkörper-Arten kommen je Typ und Größe aus bauteile.js (eintrag)
  roehrenheizkoerper: san("Röhrenheizkörper", "heizung", 0.9, 0.19, { layer: "hz_geraete", streckbar: true, zeichen: [["r", -0.45, 0.0875, 0.9, 0.105], ...Array.from({ length: 9 }, (_, i) => ["l", -0.36 + 0.09 * i, 0.0875, -0.36 + 0.09 * i, 0.1925])], werte: { leistung: null, hoehe: 0.6, saeulen: 3 }, hindernis: [-0.45, 0.05, 0.9, 0.1425], anschluesse: seitlich(0.45, 0.1, 0.18, 0.1, 0.15) }),
  fbh_verteiler: san("Verteiler Fußbodenheizung", "heizung", 0.8, 0.12, { layer: "hz_geraete", streckbar: true, zeichen: [["r", -0.4, 0, 0.8, 0.12], ["l", -0.36, 0.04, 0.36, 0.04], ["l", -0.36, 0.08, 0.36, 0.08], ["k", -0.2, 0.06, 0.02], ["k", 0, 0.06, 0.02], ["k", 0.2, 0.06, 0.02]], werte: { kreise: null }, hindernis: true, anschluesse: seitlich(-0.4, 0.1, 0.08, 0.04, 0.6, 20, 0.4) }),
  waermepumpe: san("Wärmepumpe außen", "heizung", 1.1, 0.5, { layer: "hz_geraete", zeichen: [["r", -0.55, 0, 1.1, 0.5], ["k", -0.15, 0.25, 0.2], ["l", -0.35, 0.25, 0.05, 0.25], ["l", -0.15, 0.05, -0.15, 0.45], ["t", 0.33, 0.25, "WP", 0.13]], werte: { leistung: null, schutzabstand: 1 }, hindernis: true, anschluesse: [hz("hvl", 0.25, 0, 0.3, 270, 25), hz("hrl", 0.4, 0, 0.3, 270, 25)], quelle: "hvl" }),
  waermeerzeuger: san("Wärmeerzeuger innen", "heizung", 0.6, 0.6, { layer: "hz_geraete", zeichen: [["r", -0.3, 0, 0.6, 0.6], ["t", 0, 0.3, "WE", 0.16]], werte: { leistung: null }, hindernis: true, anschluesse: seitlich(0.3, 0.25, 0.33, 0.25, 1.6, 25), quelle: "hvl" }),
  // Speicher mit zwei Seiten: Erzeugerkreis links, Heizkreis rechts
  pufferspeicher: san("Pufferspeicher", "heizung", 0.7, 0.7, { layer: "hz_geraete", zeichen: [["k", 0, 0.35, 0.35], ["t", 0, 0.35, "PS", 0.16]], werte: { inhalt: null, anschlussart: "trenn" }, hindernis: "rund", anschluesse: [hz("hvl", -0.35, 0.42, 1.4, 180, 25, "hvl_e"), hz("hrl", -0.35, 0.28, 0.3, 180, 25, "hrl_e"), hz("hvl", 0.35, 0.42, 1.4, 0, 25, "hvl_v"), hz("hrl", 0.35, 0.28, 0.3, 0, 25, "hrl_v")] }),
  hz_absperr: inLeitung("Absperrventil", "heizung", "hz_geraete", ventil),
  hz_regulier: inLeitung("Strangregulierventil", "heizung", "hz_geraete", [...ventil, ["l", 0, 0, 0, 2.2], ["l", -1.2, 2.2, 1.2, 2.2]]),
  hz_pumpe: inLeitung("Umwälzpumpe", "heizung", "hz_geraete", [["k", 0, 0, 2], ["p", [-1, 1.7, -1, -1.7, 2, 0], true]]),
  hz_umschalt: inLeitung("Umschaltventil Warmwasser", "heizung", "hz_geraete", [["p", [-2.5, 1.5, 0, 0, -2.5, -1.5], true], ["p", [2.5, 1.5, 0, 0, 2.5, -1.5], true], ["p", [-1.5, 2.5, 0, 0, 1.5, 2.5], true]]),
  hz_mag: san("Ausdehnungsgefäß", "heizung", 0.4, 0.4, { layer: "hz_geraete", gefaess: true, zeichen: [["k", 0, 0.2, 0.2], ["l", -0.2, 0.2, 0.2, 0.2]], anschluesse: [hz("hrl", 0, 0, 0.8)] }),
  // --- Eigene ---
  eigenes: san("Eigenes Bauteil", "eigene", 0.6, 0.6, { layer: "hz_geraete", zeichen: [["r", -0.3, 0, 0.6, 0.6], ["l", -0.3, 0, 0.3, 0.6], ["l", -0.3, 0.6, 0.3, 0]], werte: { anschluesse: [] }, anschluesse: [] }),
};
export const KATALOG_GRUPPEN = { sanitaer: "Sanitär", entwaesserung: "Entwässerung", regen: "Regenwasser", trinkwasser: "Trinkwasser", heizung: "Heizung", eigene: "Eigene Bauteile" };
// Damit man findet, was im Alltag anders heißt, und Häufiges oben steht
export const HAEUFIG = ["wc", "waschtisch", "dusche", "wanne", "spuele", "waschmaschine", "geschirrspueler", "heizkoerper", "badheizkoerper", "roehrenheizkoerper", "fbh_verteiler", "waermeerzeuger", "waermepumpe", "pufferspeicher", "speicher", "hausanschluss", "bodenablauf", "kanal"];
export const SUCHWORTE = {
  wc: "Toilette Klo", wc_stand: "Toilette Klo", waschtisch: "Waschbecken", doppelwaschtisch: "Waschbecken", handwaschbecken: "Waschbecken Gäste-WC", wanne: "Wanne Bad", dusche: "Brause Duschtasse", spuele: "Spülbecken Küche", geschirrspueler: "Spülmaschine", ausguss: "Putzbecken",
  heizkoerper: "Plattenheizkörper Flachheizkörper Radiator Typ 10 11 20 21 22 33 Lamellen", badheizkoerper: "Handtuchheizkörper Handtuchtrockner Radiator", roehrenheizkoerper: "Gliederheizkörper Säulen Glieder Lamellen Radiator", fbh_verteiler: "Fußboden Heizkreisverteiler FBH",
  waermeerzeuger: "Kessel Heizkessel Therme Gastherme Heizgerät Brennwert Gas Öl Pellets", waermepumpe: "Außengerät Monoblock Heizgerät", pufferspeicher: "Puffer Heizungspuffer", speicher: "Boiler Warmwasserbereiter Trinkwasserspeicher", durchlauferhitzer: "DLE Warmwasser", hausanschluss: "Wasserzähler Hauswasser",
  hz_mag: "MAG Druckausgleich", tw_mag: "MAG", hz_pumpe: "Heizungspumpe", tw_absperr: "Kugelhahn Ventil", hz_absperr: "Kugelhahn Ventil", tw_filter: "Hauswasserstation", bodenablauf: "Gully", dachablauf: "Gully", revision: "Putzstück", kanal: "Abwasser Hausanschluss", aussenzapfstelle: "Gartenwasser Wasserhahn", eigenes: "Neu",
};
const NACH_GRUPPE = Object.keys(KATALOG_GRUPPEN);
for (const [art, x] of Object.entries(DAZU)) Object.assign(EINTRAEGE[art], x);
export const KATALOG = Object.fromEntries(Object.entries({ ...EINTRAEGE, ...NEU }).sort((a, b) => NACH_GRUPPE.indexOf(a[1].gruppe) - NACH_GRUPPE.indexOf(b[1].gruppe) || a[1].name.localeCompare(b[1].name, "de")));
for (const [art, x] of Object.entries(KATALOG)) { x.art = art; x.werte = x.werte || {}; }
// Hier endet die Trinkwasserleitung an einer Wandscheibe. WC und Urinal haben ihren Anschluss am Spülkasten oder Montageelement.
export const MIT_SCHEIBE = ["dusche", "dusche_rinne", "dusche_stoepsel", "wanne", "wanne_eck", "waschtisch", "waschtisch_barrierefrei", "doppelwaschtisch", "handwaschbecken", "waschrinne", "bidet", "spuele", "spuele_gs", "gewerbespuele", "geschirrspueler", "waschmaschine", "waschmaschine12", "trinkbrunnen", "ausguss", "aussenzapfstelle"];
for (const art of MIT_SCHEIBE) for (const a of KATALOG[art].anschluesse) if (a.medium === "twk" || a.medium === "tww") a.scheibe = true;
// Anschlüsse auf der Wandfläche (y = 0, Richtung Wand): Sie liegen später im Schlitz, in der Vorwand oder sichtbar davor (einbau.js)
for (const k of Object.values(KATALOG)) if (k.gruppe === "sanitaer" && !k.papier) for (const a of k.anschluesse || []) if (a.p[1] === 0 && a.richtung === 270) { a.wandseitig = true; k.anDerWand = true; }
