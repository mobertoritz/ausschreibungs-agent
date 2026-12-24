// =====================================================================
//  TGA-CAD – Katalog Entwässerung: alles, was Abwasser oder Regenwasser liefert, führt oder aufnimmt
//  Formen und Anschlüsse wie in katalog.js beschrieben. Zusätzlich je Gegenstand:
//    kurz      Kürzel im Schema
//    seite     Seitenansicht im Schema, mm, Mitte unten = Abfluss: ["l",[x,y,…]] Linie · ["z",[…]] geschlossen · ["k",x,y,r] Kreis
//    flur      so viele mm der Seitenansicht stecken im Boden (Bodenablauf, Rinne) oder in der Dachfläche
//    koerper   3D-Körper, Meter, z ab Fußboden: ["q",x,y,z,b,t,h] Quader · ["s",x,y,z,b,t,h,wand] offene Wanne (Boden und Rand)
//              ["z",x,y,z,r,h] Zylinder · ["o",x,y,z,rx,ry,h] ovaler Zylinder · ["r",x,y,z,länge,r] liegendes Rohr in x-Richtung ab x · ["p",z,h,x1,y1,x2,y2,…] Vieleck
//    regen     liefert Regenwasser, braucht eine Fläche · dach: zählt zum Notüberlauf · dachlinie: sitzt im Schema auf dem Dach
//    einbau    sitzt auf einer Leitung und steht im Schema als Einbauteil · einbauZeichen: Zeichen dort in mm (sonst zeichen)
//    schacht   Leitungen laufen hindurch · pumpe: Zulauf „sw“ und Druckleitung „druck“ · ende: "kanal" | "regen" = Ziel des Wassers
//    schutz    schützt vor Rückstau · belueftet: belüftet die Leitung · abscheider: nichts Fäkales davor
//  Anschlusswerte (du, l/s) sind noch nicht mit der Norm geprüft. Herkunft: rechnen/werte.js.
// =====================================================================
const san = (name, gruppe, breite, tiefe, mehr) => ({ name, gruppe, breite, tiefe, layer: "sanitaer", ...mehr });
const sw = (x, y, z, dn, r = 270) => ({ id: "sw", medium: "sw", dn, p: [x, y, z], richtung: r });
const k = (x, y, z) => ({ id: "twk", medium: "twk", dn: 15, p: [x, y, z], richtung: 270 });
const w = (x, y, z) => ({ id: "tww", medium: "tww", dn: 15, p: [x, y, z], richtung: 270 });
const rw = (dn, z = 0, x = 0, y = 0, r = null) => ({ id: "rw", medium: "rw", dn, p: [x, y, z], richtung: r });
const B = (x, y, b, h) => [x, y, x + b, y, x + b, y + h, x, y + h];
const kreuz = (b, t) => [["l", -b / 2, -t / 2, b / 2, t / 2], ["l", -b / 2, t / 2, b / 2, -t / 2]];
const imRohr = (name, mehr) => ({ name, gruppe: "entwaesserung", layer: "sw", breite: 5, tiefe: 3, papier: true, inLeitung: true, einbau: true, anschluesse: [], ...mehr });
// Abscheider: maßstäblicher Behälter, im Schema ein beschrifteter Kasten
const behaelter = (name, zeichen, b, t, h, mehr = {}) => ({ name, gruppe: "entwaesserung", layer: "sw", breite: b, tiefe: t, inLeitung: true, einbau: true, mittig: true, anschluesse: [],
  zeichen: [["r", -b / 2, -t / 2, b, t, 0.04], ["l", -b * 0.3, -t / 2, -b * 0.3, t / 2], ["t", b * 0.1, 0, zeichen, Math.min(b, t) * 0.4]],
  einbauZeichen: [["r", -2.5, -1.7, 5, 3.4], ["l", -1.5, -1.7, -1.5, 1.7], ["t", 0.5, 0, zeichen, zeichen.length > 1 ? 1.7 : 2.1]], koerper: [["q", -b / 2, -t / 2, -h * 0.75, b, t, h]], ...mehr });

const WC_OBEN = [["r", -0.18, 0, 0.36, 0.15, 0.02], ["e", 0, 0.345, 0.175, 0.195], ["e", 0, 0.34, 0.115, 0.14]];
const WC_SEITE = [["z", [-1, 0, 1, 0, 2.6, 4, -2.4, 4]], ["z", B(-3.6, 4, 1.4, 4)]];
const WC_3D = [["q", -0.18, 0, 0.4, 0.36, 0.15, 0.55], ["o", 0, 0.345, 0.18, 0.175, 0.195, 0.24], ["q", -0.1, 0.12, 0.1, 0.2, 0.3, 0.25]];
const WC_STAND_3D = [["q", -0.18, 0, 0.4, 0.36, 0.17, 0.4], ["o", 0, 0.36, 0.2, 0.175, 0.2, 0.22], ["o", 0, 0.3, 0, 0.11, 0.17, 0.2]];
const WT_SEITE = [["z", [-3.4, 5, 3.4, 5, 2.2, 2.6, -2.2, 2.6]], ["l", [0, 2.6, 0, 0]], ["l", [-1, 6.8, -1, 5]], ["l", [-1, 6.8, 0.6, 6.8]]];
const DU_SEITE = [["z", B(-4.4, 0, 8.8, 1.2)], ["l", [-3.6, 1.2, -3.6, 8, -1.4, 8]], ["l", [-2.2, 8, -0.6, 8]]];
const BW_SEITE = [["z", [-5, 3.8, 5, 3.8, 4, 0, -4, 0]], ["l", [-4, 5.6, -4, 3.8]], ["l", [-4, 5.6, -2.6, 5.6]]];
const UR_SEITE = [["z", [-1.6, 6.6, 1.6, 6.6, 1.6, 2.8, 0, 1.6, -1.6, 2.8]], ["l", [0, 1.6, 0, 0]]];
const SP_SEITE = [["l", [-5, 5.4, 5, 5.4]], ["z", B(-2.4, 2.8, 4.8, 2.6)], ["l", [0, 2.8, 0, 0]]];
const WM_SEITE = [["z", B(-3, 0, 6, 6.8)], ["k", 0, 3, 1.9]];
const BA_SEITE = [["z", B(-1.8, 0, 3.6, 1.4)], ["l", [-1.8, 1.4, 1.8, 0]], ["l", [-1.8, 0, 1.8, 1.4]]];
const HA_SEITE = [["z", B(-2.2, 0, 4.4, 3)], ["l", [-4, 3, 4, 3]], ["l", [-1, 3, -1, 1.8]], ["l", [1, 3, 1, 1.8]]];
const UR_OBEN = [["p", [-0.17, 0, 0.17, 0, 0.13, 0.22, 0, 0.33, -0.13, 0.22], true], ["e", 0, 0.14, 0.09, 0.1]];
const UR_3D = [["q", -0.17, 0, 0.6, 0.34, 0.1, 0.6], ["o", 0, 0.17, 0.6, 0.15, 0.16, 0.22]];
const ablauf3d = (b, r) => [["q", -b / 2, -b / 2, -0.01, b, b, 0.02], ["z", 0, 0, -0.16, r, 0.15]];
const WT_BECKEN = (x, y = 0.26) => [["e", x, y, 0.22, 0.15], ["k", x, 0.07, 0.02]];
const armatur = (x, y, z) => [["z", x, y, z, 0.02, 0.14], ["q", x - 0.015, y, z + 0.11, 0.03, 0.12, 0.03]];

// Unter- und Oberkante eines Körpers in m
export function koerperHoehe(l) {
  const z = l.flatMap((q) => (q[0] === "p" ? [q[1], q[1] + q[2]] : q[0] === "r" ? [q[3] - q[5], q[3] + q[5]] : [q[3], q[3] + q[6 - (q[0] === "z" ? 1 : 0)]]));
  return [Math.min(...z), Math.max(...z)].map((x) => Math.round(x * 1000) / 1000);
}

export const NEU = {
  // --- Sanitär ---
  wc45: san("WC sparsam (4,5 l)", "sanitaer", 0.36, 0.54, { kurz: "WC", seite: WC_SEITE, koerper: WC_3D, zeichen: WC_OBEN, werte: { du: 1.8, vr_k: 0.13 }, anschluesse: [sw(0, 0, 0.18, 90), k(-0.12, 0, 1.0)] }),
  wc9: san("WC mit großer Spülung (9 l)", "sanitaer", 0.36, 0.54, { kurz: "WC", seite: WC_SEITE, koerper: WC_3D, zeichen: WC_OBEN, werte: { du: 2.5, vr_k: 0.13 }, anschluesse: [sw(0, 0, 0.18, 100), k(-0.12, 0, 1.0)] }),
  wc_stand: san("WC bodenstehend", "sanitaer", 0.38, 0.66, { kurz: "WC", seite: WC_SEITE, koerper: WC_STAND_3D, zeichen: [["r", -0.19, 0, 0.38, 0.17, 0.02], ["e", 0, 0.42, 0.18, 0.24], ["e", 0, 0.41, 0.12, 0.17]], werte: { du: 2.0, vr_k: 0.13 }, anschluesse: [sw(0, 0.2, 0, 100), k(-0.22, 0, 0.7)] }),
  wc_barrierefrei: san("WC barrierefrei", "sanitaer", 0.36, 0.7, { kurz: "WC", seite: WC_SEITE, koerper: [["q", -0.18, 0, 0.46, 0.36, 0.15, 0.5], ["q", -0.1, 0.12, 0.14, 0.2, 0.42, 0.27], ["o", 0, 0.45, 0.22, 0.175, 0.25, 0.26], ["q", -0.37, 0, 0.73, 0.04, 0.8, 0.04], ["q", 0.33, 0, 0.73, 0.04, 0.8, 0.04]],
    zeichen: [["r", -0.18, 0, 0.36, 0.15, 0.02], ["e", 0, 0.42, 0.175, 0.28], ["e", 0, 0.42, 0.115, 0.2], ["r", -0.37, 0, 0.04, 0.8], ["r", 0.33, 0, 0.04, 0.8]], werte: { du: 2.0, vr_k: 0.13 }, anschluesse: [sw(0, 0, 0.22, 90), k(-0.12, 0, 1.0)] }),
  waschtisch_barrierefrei: san("Waschtisch barrierefrei", "sanitaer", 0.65, 0.55, { kurz: "WT", seite: WT_SEITE, koerper: [["s", -0.325, 0, 0.7, 0.65, 0.55, 0.12, 0.04], ...armatur(0, 0.05, 0.82)], zeichen: [["r", -0.325, 0, 0.65, 0.55, 0.05], ...WT_BECKEN(0, 0.31)], werte: { du: 0.5, vr_k: 0.07, vr_w: 0.07 }, anschluesse: [sw(0, 0, 0.53, 40), k(0.075, 0, 0.55), w(-0.075, 0, 0.55)] }),
  waschrinne: san("Waschrinne (3 Plätze)", "sanitaer", 1.8, 0.45, { kurz: "WR", seite: [["z", [-5, 5, 5, 5, 4.2, 2.6, -4.2, 2.6]], ["l", [0, 2.6, 0, 0]], ["l", [-3, 6.8, -3, 5]], ["l", [0, 6.8, 0, 5]], ["l", [3, 6.8, 3, 5]]], koerper: [["s", -0.9, 0, 0.7, 1.8, 0.45, 0.16, 0.04], ...armatur(-0.6, 0.04, 0.86), ...armatur(0, 0.04, 0.86), ...armatur(0.6, 0.04, 0.86)],
    zeichen: [["r", -0.9, 0, 1.8, 0.45, 0.04], ["r", -0.84, 0.1, 1.68, 0.29, 0.06], ["k", -0.6, 0.05, 0.02], ["k", 0, 0.05, 0.02], ["k", 0.6, 0.05, 0.02]], werte: { du: 1.5, vr_k: 0.21, vr_w: 0.21 }, anschluesse: [sw(0, 0, 0.5, 50), k(0.075, 0, 0.55), w(-0.075, 0, 0.55)] }),
  trinkbrunnen: san("Trinkbrunnen", "sanitaer", 0.35, 0.35, { kurz: "TB", seite: [["z", [-2, 5, 2, 5, 1, 3, -1, 3]], ["l", [0, 3, 0, 0]], ["l", [-0.6, 5, -0.6, 6.4, 0.6, 6]]], koerper: [["q", -0.13, 0, 0, 0.26, 0.25, 0.8], ["s", -0.175, 0, 0.8, 0.35, 0.35, 0.12, 0.03]], zeichen: [["r", -0.175, 0, 0.35, 0.35, 0.05], ["k", 0, 0.19, 0.11], ["K", 0, 0.05, 0.02]], werte: { du: 0.5, vr_k: 0.07 }, anschluesse: [sw(0, 0, 0.5, 40), k(0.075, 0, 0.55)] }),
  dusche_rinne: san("Dusche bodengleich mit Rinne", "sanitaer", 1.2, 0.9, { flur: 1.2, kurz: "DU", seite: [["l", [-4.6, 1.2, 4.6, 1.2]], ["z", B(-1.6, 0, 3.2, 1.2)], ["l", [-3.6, 1.2, -3.6, 8, -1.4, 8]], ["l", [-2.2, 8, -0.6, 8]]], koerper: [["q", -0.6, 0, -0.01, 1.2, 0.9, 0.02], ["q", -0.45, 0.05, -0.09, 0.9, 0.08, 0.11], ["z", 0, 0.05, 1.0, 0.012, 1.1], ["z", 0, 0.3, 2.08, 0.12, 0.02], ["q", -0.01, 0.05, 2.08, 0.02, 0.25, 0.02]],
    zeichen: [["r", -0.6, 0, 1.2, 0.9], ["r", -0.45, 0.05, 0.9, 0.08], ["l", -0.6, 0.9, -0.45, 0.13], ["l", 0.6, 0.9, 0.45, 0.13]], werte: { du: 0.6, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0, 0.09, 0, 50), k(0.075, 0, 1.1), w(-0.075, 0, 1.1)] }),
  dusche_stoepsel: san("Dusche mit Stöpsel", "sanitaer", 0.9, 0.9, { kurz: "DU", seite: DU_SEITE, koerper: [["s", -0.45, 0, 0, 0.9, 0.9, 0.15, 0.04], ["z", 0, 0.05, 1.0, 0.012, 1.1], ["z", 0, 0.3, 2.08, 0.12, 0.02]], zeichen: [["r", -0.45, 0, 0.9, 0.9], ["r", -0.4, 0.05, 0.8, 0.8, 0.1], ["K", 0, 0.45, 0.045]], werte: { du: 0.8, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0, 0.45, 0, 50), k(0.075, 0, 1.1), w(-0.075, 0, 1.1)] }),
  wanne_frei: san("Badewanne freistehend", "sanitaer", 1.8, 0.8, { kurz: "BW", mittig: true, seite: BW_SEITE, koerper: [["o", 0, 0, 0, 0.8, 0.32, 0.1], ["o", 0, 0, 0.1, 0.9, 0.4, 0.48]], zeichen: [["e", 0, 0, 0.9, 0.4], ["e", 0, 0, 0.82, 0.32], ["k", 0, 0, 0.025]], werte: { du: 0.8, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0, 0, 0, 50, null), k(0.075, -0.45, 0), w(-0.075, -0.45, 0)] }),
  wanne_eck: san("Badewanne für die Ecke", "sanitaer", 1.4, 1.4, { kurz: "BW", seite: BW_SEITE, koerper: [["p", 0, 0.55, -0.7, 0, 0.7, 0, 0.7, 0.7, 0, 1.4, -0.7, 1.4]], zeichen: [["p", [-0.7, 0, 0.7, 0, 0.7, 0.7, 0, 1.4, -0.7, 1.4], true], ["e", -0.08, 0.6, 0.5, 0.45], ["k", -0.08, 0.6, 0.025]], werte: { du: 0.8, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(-0.08, 0.6, 0.05, 50), k(0.075, 0, 0.7), w(-0.075, 0, 0.7)] }),
  urinal_druck: san("Urinal mit Druckspüler", "sanitaer", 0.34, 0.33, { kurz: "UR", seite: [...UR_SEITE, ["l", [0, 6.6, 0, 8]], ["l", [-0.8, 8, 0.8, 8]]], koerper: [...UR_3D, ["z", 0, 0.04, 1.2, 0.02, 0.15]], zeichen: [...UR_OBEN, ["K", 0, 0.03, 0.02]], werte: { du: 0.5, vr_k: 0.3 }, anschluesse: [sw(0, 0, 0.5, 50), k(0, 0, 1.15)] }),
  urinal_trocken: san("Urinal ohne Wasser", "sanitaer", 0.34, 0.33, { kurz: "URT", seite: UR_SEITE, koerper: UR_3D, zeichen: UR_OBEN, werte: { du: 0.1 }, anschluesse: [sw(0, 0, 0.5, 50)] }),
  urinalrinne: san("Urinalrinne (3 Plätze)", "sanitaer", 1.8, 0.35, { kurz: "URR", seite: [["z", [-5, 6.4, 5, 6.4, 4.4, 2.6, -4.4, 2.6]], ["l", [0, 2.6, 0, 0]]], koerper: [["q", -0.9, 0, 0.45, 1.8, 0.04, 0.8], ["s", -0.9, 0.04, 0.45, 1.8, 0.31, 0.18, 0.03]], zeichen: [["r", -0.9, 0, 1.8, 0.35], ["r", -0.85, 0.08, 1.7, 0.2, 0.05], ["k", 0, 0.18, 0.03]], werte: { du: 0.6, vr_k: 0.3 }, anschluesse: [sw(0, 0, 0.4, 50), k(0.2, 0, 1.15)] }),
  spuele_gs: san("Küchenspüle mit Geschirrspüler", "sanitaer", 1.6, 0.6, { kurz: "SP+GS", seite: [...SP_SEITE, ["l", [2.6, 5.4, 2.6, 0, 5, 0, 5, 5.4]]], koerper: [["q", -0.8, 0, 0, 1.6, 0.6, 0.86], ["s", -0.72, 0.1, 0.86, 0.42, 0.4, 0.04, 0.02], ...armatur(-0.51, 0.05, 0.9)], zeichen: [["r", -0.8, 0, 1.0, 0.6], ["r", -0.72, 0.1, 0.42, 0.4, 0.05], ["k", -0.51, 0.3, 0.03], ["l", -0.2, 0.2, 0.12, 0.2], ["l", -0.2, 0.4, 0.12, 0.4], ["r", 0.2, 0, 0.6, 0.6], ["t", 0.5, 0.3, "GS", 0.16]],
    werte: { du: 0.8, vr_k: 0.14, vr_w: 0.07 }, anschluesse: [sw(-0.51, 0, 0.5, 50), k(-0.435, 0, 0.55), w(-0.585, 0, 0.55)] }),
  gewerbespuele: san("Gewerbespüle (2 Becken)", "sanitaer", 1.4, 0.7, { kurz: "GSP", seite: [["l", [-5, 5.4, 5, 5.4]], ["z", B(-4.4, 2.6, 4, 2.8)], ["z", B(0.4, 2.6, 4, 2.8)], ["l", [-2.4, 2.6, -2.4, 1.4, 2.4, 1.4, 2.4, 2.6]], ["l", [0, 1.4, 0, 0]]], koerper: [["s", -0.68, 0.1, 0.55, 0.66, 0.55, 0.35, 0.03], ["s", 0.02, 0.1, 0.55, 0.66, 0.55, 0.35, 0.03], ...[[-0.68, 0.02], [0.64, 0.02], [-0.68, 0.64], [0.64, 0.64]].map(([x, y]) => ["q", x, y, 0, 0.04, 0.04, 0.55])],
    zeichen: [["r", -0.7, 0, 1.4, 0.7], ["r", -0.63, 0.12, 0.58, 0.5, 0.04], ["r", 0.05, 0.12, 0.58, 0.5, 0.04], ["k", -0.34, 0.37, 0.03], ["k", 0.34, 0.37, 0.03]], werte: { du: 1.6, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0, 0, 0.35, 50), k(0.075, 0, 0.55), w(-0.075, 0, 0.55)] }),
  waschmaschine12: san("Waschmaschine groß (12 kg)", "sanitaer", 0.7, 0.75, { kurz: "WM", seite: WM_SEITE, koerper: [["q", -0.35, 0, 0, 0.7, 0.75, 1.0]], zeichen: [["r", -0.35, 0, 0.7, 0.75], ["k", 0, 0.42, 0.24], ["t", 0, 0.42, "WM", 0.13]], werte: { du: 1.5, vr_k: 0.15 }, anschluesse: [sw(0, 0, 0.6, 70), k(0.1, 0, 0.9)] }),
  trockner: san("Wäschetrockner mit Ablauf", "sanitaer", 0.6, 0.6, { kurz: "TR", seite: [["z", B(-3, 0, 6, 6.8)], ["k", 0, 3, 1.9], ["l", [-1.2, 3, 1.2, 3]]], koerper: [["q", -0.3, 0, 0, 0.6, 0.6, 0.85]], zeichen: [["r", -0.3, 0, 0.6, 0.6], ["k", 0, 0.33, 0.2], ["t", 0, 0.33, "TR", 0.12]], werte: { du: 0.5 }, anschluesse: [sw(0, 0, 0.6, 40)] }),
  ablauftrichter: san("Ablauftrichter (Kondensat, Sicherheitsventil)", "sanitaer", 0.12, 0.12, { kurz: "TR", mittig: true, seite: [["z", [-2, 4.4, 2, 4.4, 0.5, 2.2, -0.5, 2.2]], ["l", [0, 2.2, 0, 0]], ["l", [0, 7, 0, 5.2]]], koerper: [["z", 0, 0, 0.5, 0.05, 0.08], ["z", 0, 0, 0.3, 0.02, 0.2]], zeichen: [["k", 0, 0, 0.06], ["K", 0, 0, 0.02]], werte: { du: 0.5 }, anschluesse: [sw(0, 0, 0.3, 40, null)] }),
  steckbecken: san("Steckbeckenspüler", "sanitaer", 0.6, 0.55, { kurz: "SBS", seite: [["z", B(-2.6, 0, 5.2, 7.4)], ["z", [-1.6, 5, 1.6, 5, 0.6, 2.4, -0.6, 2.4]]], koerper: [["q", -0.3, 0, 0, 0.6, 0.55, 1.6]], zeichen: [["r", -0.3, 0, 0.6, 0.55], ["e", 0, 0.3, 0.17, 0.14], ["t", 0, 0.3, "SB", 0.11]], werte: { du: 2.0, vr_k: 0.15, vr_w: 0.15 }, anschluesse: [sw(0, 0, 0.18, 100), k(0.1, 0, 1.0), w(-0.1, 0, 1.0)] }),
  bodenablauf70: san("Bodenablauf, Abgang DN 70", "sanitaer", 0.2, 0.2, { flur: 1.4, kurz: "BA", mittig: true, seite: BA_SEITE, koerper: ablauf3d(0.2, 0.05), zeichen: [["r", -0.1, -0.1, 0.2, 0.2], ["k", 0, 0, 0.07], ["l", -0.05, 0, 0.05, 0], ["l", 0, -0.05, 0, 0.05]], werte: { du: 1.5 }, anschluesse: [sw(0, 0, 0, 70, null)] }),
  bodenablauf100: san("Bodenablauf, Abgang DN 100", "sanitaer", 0.25, 0.25, { flur: 1.4, kurz: "BA", mittig: true, seite: BA_SEITE, koerper: ablauf3d(0.25, 0.06), zeichen: [["r", -0.125, -0.125, 0.25, 0.25], ["k", 0, 0, 0.09], ["l", -0.06, 0, 0.06, 0], ["l", 0, -0.06, 0, 0.06]], werte: { du: 2.0 }, anschluesse: [sw(0, 0, 0, 100, null)] }),
  kellerablauf: san("Kellerablauf mit Rückstauverschluss", "sanitaer", 0.35, 0.25, { flur: 2.4, kurz: "KA", mittig: true, schutz: true, seite: [["z", B(-2.4, 0, 4.8, 2.4)], ["l", [-3.4, 2.4, 3.4, 2.4]], ["l", [-0.8, 0, 0.8, 2.4]]], koerper: [["q", -0.175, -0.125, -0.3, 0.35, 0.25, 0.31]], zeichen: [["r", -0.175, -0.125, 0.35, 0.25], ["r", -0.15, -0.1, 0.2, 0.2], ["l", 0.07, -0.125, 0.155, 0.125]], werte: { du: 2.0 }, anschluesse: [sw(0, 0, 0, 100, null)] }),
  bodenrinne: san("Bodenrinne (Küche, Halle)", "sanitaer", 1.0, 0.2, { flur: 2.4, kurz: "BR", mittig: true, streckbar: true, seite: [["z", B(-4.6, 1, 9.2, 1.4)], ["l", [0, 1, 0, 0]], ["l", [-3, 2.4, -3, 1.6]], ["l", [-1, 2.4, -1, 1.6]], ["l", [1, 2.4, 1, 1.6]], ["l", [3, 2.4, 3, 1.6]]], koerper: [["s", -0.5, -0.1, -0.12, 1.0, 0.2, 0.12, 0.01], ["z", 0, 0, -0.25, 0.055, 0.13]], zeichen: [["r", -0.5, -0.1, 1.0, 0.2], ["r", -0.48, -0.08, 0.96, 0.16], ["k", 0, 0, 0.055], ["l", -0.3, -0.08, -0.3, 0.08], ["l", -0.15, -0.08, -0.15, 0.08], ["l", 0.15, -0.08, 0.15, 0.08], ["l", 0.3, -0.08, 0.3, 0.08]], werte: { du: 2.0 }, anschluesse: [sw(0, 0, 0, 100, null)] }),
  // --- Entwässerung: Ziele, Schächte, Pumpen ---
  klaeranlage: san("Kleinkläranlage", "entwaesserung", 2.2, 2.2, { ende: "kanal", kurz: "KKA", mittig: true, layer: "sw", koerper: [["z", 0, 0, -2.2, 1.1, 2.2]], zeichen: [["k", 0, 0, 1.1], ["l", 0, -1.1, 0, 1.1], ["l", 0, 0, 1.1, 0], ["t", -0.5, 0, "KKA", 0.35]], anschluesse: [{ id: "sw", medium: "mw", dn: 150, p: [0, 0, -0.8], richtung: null }] }),
  sammelgrube: san("Abflusslose Sammelgrube", "entwaesserung", 2.0, 2.0, { ende: "kanal", kurz: "SG", mittig: true, layer: "sw", koerper: [["z", 0, 0, -2.2, 1.0, 2.2]], zeichen: [["k", 0, 0, 1.0], ["k", 0, 0, 0.9], ["t", 0, 0, "SG", 0.45]], anschluesse: [{ id: "sw", medium: "mw", dn: 150, p: [0, 0, -0.8], richtung: null }] }),
  schacht400: san("Inspektionsschacht DN 400", "entwaesserung", 0.44, 0.44, { schacht: true, einbauZeichen: [["k", 0, 0, 2]], mittig: true, layer: "sw", koerper: [["z", 0, 0, -0.8, 0.22, 0.82]], zeichen: [["k", 0, 0, 0.22], ["k", 0, 0, 0.18]], anschluesse: [{ id: "sw", medium: "mw", dn: 150, p: [0, 0, -0.8], richtung: null }] }),
  absturzschacht: san("Absturzschacht DN 1000", "entwaesserung", 1.24, 1.24, { schacht: true, einbauZeichen: [["k", 0, 0, 2.4], ["p", [-1.2, 1, 0, 1, 0, -1.2]], ["P", [-0.6, -0.6, 0.6, -0.6, 0, -1.6], true]], mittig: true, layer: "sw", koerper: [["z", 0, 0, -1.8, 0.62, 1.8]], zeichen: [["k", 0, 0, 0.62], ["k", 0, 0, 0.5], ["p", [-0.3, 0.2, 0, 0.2, 0, -0.2]], ["P", [-0.1, -0.1, 0.1, -0.1, 0, -0.3], true]], anschluesse: [{ id: "sw", medium: "mw", dn: 150, p: [0, 0, -0.8], richtung: null }] }),
  kleinhebeanlage: san("Kleinhebeanlage (hinter dem WC)", "entwaesserung", 0.5, 0.2, { pumpe: true, schutz: true, layer: "sw", koerper: [["q", -0.25, 0, 0, 0.5, 0.2, 0.28]], einbauZeichen: [["r", -2.4, -1.7, 4.8, 3.4], ["P", [-1.1, -0.9, 1.1, -0.9, 0, 1.1], true]], zeichen: [["r", -0.25, 0, 0.5, 0.2, 0.03], ["P", [-0.07, 0.05, 0.07, 0.05, 0, 0.16], true]], anschluesse: [sw(-0.25, 0.1, 0.15, 100, 180), { id: "druck", medium: "sw", dn: 32, p: [0.25, 0.1, 0.25], richtung: 0 }] }),
  pumpensumpf: san("Tauchpumpe im Pumpensumpf", "entwaesserung", 0.5, 0.5, { pumpe: true, schutz: true, mittig: true, layer: "sw", koerper: [["s", -0.25, -0.25, -0.6, 0.5, 0.5, 0.6, 0.03], ["z", 0, 0, -0.55, 0.1, 0.35]], einbauZeichen: [["r", -2.2, -2.2, 4.4, 4.4], ["k", 0, 0, 1.6], ["P", [-0.9, -0.8, 0.9, -0.8, 0, 0.9], true]], zeichen: [["r", -0.25, -0.25, 0.5, 0.5], ["k", 0, 0, 0.13], ["P", [-0.07, -0.06, 0.07, -0.06, 0, 0.09], true]], anschluesse: [sw(-0.25, 0, -0.2, 100, 180), { id: "druck", medium: "sw", dn: 32, p: [0.25, 0, -0.1], richtung: 0 }] }),
  // --- Entwässerung: Einbauteile auf der Leitung ---
  geruchverschluss: imRohr("Geruchverschluss", { zeichen: [["l", -2.5, 0, -1.4, 0], ["b", 0, 0, 1.4, 180, 360], ["l", 1.4, 0, 2.5, 0]], koerper: [["r", -0.12, 0, 0, 0.24, 0.05], ["z", 0, 0, -0.15, 0.05, 0.15]] }),
  belueftungsventil: imRohr("Belüftungsventil", { belueftet: true, zeichen: [["r", -1.5, -1.5, 3, 3], ["l", -1.5, -1.5, 1.5, 1.5], ["l", 0, 1.5, 0, 2.6], ["l", -1.2, 2.6, 1.2, 2.6]], koerper: [["z", 0, 0, 0, 0.03, 0.2], ["z", 0, 0, 0.2, 0.05, 0.08]] }),
  absperrschieber: imRohr("Absperrschieber", { zeichen: [["p", [-2.5, 1.5, 2.5, -1.5, 2.5, 1.5, -2.5, -1.5], true], ["l", 0, 0, 0, 2.4], ["l", -1, 2.4, 1, 2.4]], koerper: [["r", -0.1, 0, 0, 0.2, 0.07], ["z", 0, 0, 0, 0.025, 0.3], ["z", 0, 0, 0.3, 0.07, 0.02]] }),
  heizoelsperre: imRohr("Heizölsperre", { zeichen: [["r", -2.2, -1.6, 4.4, 3.2], ["t", 0, 0, "HÖ", 1.8]], koerper: [["q", -0.15, -0.12, -0.15, 0.3, 0.24, 0.3]] }),
  schlammfang: behaelter("Schlammfang", "S", 1.0, 1.0, 1.4),
  fettabscheider: behaelter("Fettabscheider", "F", 1.8, 0.9, 1.4, { abscheider: "Fettabscheider" }),
  staerkeabscheider: behaelter("Stärkeabscheider", "ST", 1.6, 0.9, 1.4, { abscheider: "Stärkeabscheider" }),
  leichtabscheider: behaelter("Benzin- und Ölabscheider", "B", 1.5, 1.2, 1.6, { abscheider: "Benzin- und Ölabscheider" }),
  neutralisation: behaelter("Neutralisation (Brennwertgerät)", "N", 0.45, 0.3, 0.3, { koerper: [["q", -0.225, -0.15, -0.05, 0.45, 0.3, 0.3]] }),
  probenahme: behaelter("Probenahmeschacht", "P", 0.5, 0.5, 0.9),
  // --- Regenwasser ---
  attikaablauf: san("Attikaablauf", "regen", 0.4, 0.3, { regen: true, dach: true, dachlinie: true, flur: 1.8, kurz: "AA", layer: "rw", seite: [["z", [-2.6, 1.8, 2.6, 1.8, 0.8, 0, -0.8, 0]], ["l", [-4.4, 1.8, 2.6, 1.8, 2.6, 4.4, 4.4, 4.4]]], koerper: [["q", -0.2, 0, 0, 0.4, 0.3, 0.03], ["q", -0.1, -0.3, 0, 0.2, 0.32, 0.12]], zeichen: [["r", -0.2, 0, 0.4, 0.3], ["p", [-0.12, 0.2, 0, 0, 0.12, 0.2], true]], anschluesse: [rw(100, 0, 0, 0, 270)] }),
  dachrinne: san("Dachrinne mit Ablauf", "regen", 2.0, 0.15, { regen: true, dachlinie: true, flur: 1.8, kurz: "RI", mittig: true, streckbar: true, layer: "rw", seite: [["l", [-4.6, 3, -4.6, 1.8, 4.6, 1.8, 4.6, 3]], ["z", [-0.9, 1.8, 0.9, 1.8, 0.6, 0, -0.6, 0]]], koerper: [["s", -1.0, -0.075, 0, 2.0, 0.15, 0.08, 0.005], ["z", 0, 0, -0.15, 0.05, 0.15]], zeichen: [["r", -1.0, -0.075, 2.0, 0.15], ["l", -1.0, 0, 1.0, 0], ["k", 0, 0, 0.05]], anschluesse: [rw(100)] }),
  balkonablauf: san("Balkon- und Terrassenablauf", "regen", 0.2, 0.2, { regen: true, flur: 1.6, kurz: "BT", mittig: true, layer: "rw", seite: [["z", B(-1.8, 0, 3.6, 1.6)], ["l", [-4, 1.6, 4, 1.6]]], koerper: ablauf3d(0.2, 0.04), zeichen: [["r", -0.1, -0.1, 0.2, 0.2], ["k", 0, 0, 0.07]], anschluesse: [rw(70)] }),
  entwaesserungsrinne: san("Entwässerungsrinne außen", "regen", 1.0, 0.16, { regen: true, flur: 2.8, kurz: "ER", mittig: true, streckbar: true, layer: "rw", seite: [["z", B(-4.6, 1, 9.2, 1.8)], ["l", [0, 1, 0, 0]], ["l", [-3, 2.8, -3, 1.8]], ["l", [-1, 2.8, -1, 1.8]], ["l", [1, 2.8, 1, 1.8]], ["l", [3, 2.8, 3, 1.8]]], koerper: [["s", -0.5, -0.08, -0.2, 1.0, 0.16, 0.2, 0.015], ["z", 0, 0, -0.5, 0.055, 0.3]], zeichen: [["r", -0.5, -0.08, 1.0, 0.16], ["l", -0.5, 0, 0.5, 0], ["k", 0, 0, 0.05], ...[-0.4, -0.3, -0.2, -0.1, 0.1, 0.2, 0.3, 0.4].map((x) => ["l", x, -0.08, x, 0.08])], anschluesse: [rw(100, -0.5)] }),
  strassenablauf: san("Straßenablauf", "regen", 0.5, 0.5, { regen: true, flur: 3, kurz: "SA", mittig: true, layer: "rw", seite: [...HA_SEITE, ["l", [0, 3, 0, 1.8]]], koerper: [["q", -0.25, -0.25, -0.02, 0.5, 0.5, 0.03], ["z", 0, 0, -0.9, 0.225, 0.88]], zeichen: [["r", -0.25, -0.25, 0.5, 0.5], ...[-0.15, -0.05, 0.05, 0.15].map((x) => ["l", x, -0.2, x, 0.2])], anschluesse: [rw(150, -0.6)] }),
  lichtschachtablauf: san("Ablauf Lichtschacht oder Kellertreppe", "regen", 0.2, 0.2, { regen: true, flur: 3, kurz: "LA", mittig: true, layer: "rw", seite: [...HA_SEITE, ["l", [-4, 3, -4, 6]], ["l", [4, 3, 4, 6]]], koerper: ablauf3d(0.2, 0.055), zeichen: [["r", -0.1, -0.1, 0.2, 0.2], ...kreuz(0.2, 0.2)], anschluesse: [rw(100)] }),
  versickerung: san("Rigole zur Versickerung", "regen", 2.4, 1.2, { ende: "regen", kurz: "V", mittig: true, streckbar: true, layer: "rw", koerper: [["q", -1.2, -0.6, -1.5, 2.4, 1.2, 0.7]], zeichen: [["r", -1.2, -0.6, 2.4, 1.2], ["l", -0.8, 0.6, -0.8, -0.6], ["l", 0.8, 0.6, 0.8, -0.6], ["t", 0, 0, "V", 0.6]], anschluesse: [rw(150, -0.8)] }),
  sickerschacht: san("Sickerschacht", "regen", 1.24, 1.24, { ende: "regen", kurz: "S", mittig: true, layer: "rw", koerper: [["z", 0, 0, -2, 0.62, 2]], zeichen: [["k", 0, 0, 0.62], ["k", 0, 0, 0.5], ["t", 0, 0, "V", 0.4]], anschluesse: [rw(150, -0.8)] }),
  zisterne: san("Zisterne", "regen", 2.2, 2.2, { ende: "regen", kurz: "Z", mittig: true, layer: "rw", koerper: [["z", 0, 0, -2.4, 1.1, 2.1], ["z", 0, 0, -0.3, 0.35, 0.3]], zeichen: [["k", 0, 0, 1.1], ["k", 0, 0, 0.35], ["t", 0, 0.7, "Z", 0.45]], anschluesse: [rw(150, -0.8)] }),
};

// Zusatzangaben zu den Gegenständen, die schon in katalog.js stehen
export const DAZU = {
  wc: { kurz: "WC", seite: WC_SEITE, koerper: WC_3D },
  waschtisch: { kurz: "WT", seite: WT_SEITE, koerper: [["s", -0.3, 0, 0.7, 0.6, 0.48, 0.16, 0.04], ...armatur(0, 0.05, 0.86)] },
  doppelwaschtisch: { kurz: "DWT", koerper: [["s", -0.6, 0, 0.7, 0.6, 0.48, 0.16, 0.04], ["s", 0, 0, 0.7, 0.6, 0.48, 0.16, 0.04], ...armatur(-0.3, 0.05, 0.86), ...armatur(0.3, 0.05, 0.86)], seite: [["z", [-5, 5, -0.4, 5, -1.2, 2.6, -4.2, 2.6]], ["z", [0.4, 5, 5, 5, 4.2, 2.6, 1.2, 2.6]], ["l", [-2.7, 2.6, -2.7, 1.2, 2.7, 1.2, 2.7, 2.6]], ["l", [0, 1.2, 0, 0]]] },
  handwaschbecken: { kurz: "HWB", seite: [["z", [-2.4, 5, 2.4, 5, 1.6, 3, -1.6, 3]], ["l", [0, 3, 0, 0]]], koerper: [["s", -0.225, 0, 0.73, 0.45, 0.34, 0.13, 0.03], ...armatur(0, 0.04, 0.86)] },
  dusche: { kurz: "DU", seite: DU_SEITE, koerper: [["s", -0.45, 0, 0, 0.9, 0.9, 0.05, 0.03], ["z", 0, 0.05, 1.0, 0.012, 1.1], ["z", 0, 0.3, 2.08, 0.12, 0.02], ["q", -0.01, 0.05, 2.08, 0.02, 0.25, 0.02]] },
  wanne: { kurz: "BW", seite: BW_SEITE, koerper: [["s", -0.85, 0, 0, 1.7, 0.75, 0.58, 0.07]] },
  bidet: { kurz: "BI", seite: [["z", [-1, 0, 1, 0, 2.6, 3.6, -2.6, 3.6]]], koerper: [["q", -0.1, 0, 0.1, 0.2, 0.35, 0.25], ["o", 0, 0.32, 0.2, 0.175, 0.215, 0.22], ...armatur(0, 0.12, 0.42)] },
  urinal: { kurz: "UR", seite: UR_SEITE, koerper: UR_3D },
  spuele: { kurz: "SP", seite: SP_SEITE, koerper: [["q", -0.5, 0, 0, 1.0, 0.6, 0.86], ["s", -0.42, 0.1, 0.86, 0.42, 0.4, 0.04, 0.02], ...armatur(-0.21, 0.05, 0.9)] },
  geschirrspueler: { kurz: "GS", seite: [["z", B(-3, 0, 6, 6.4)], ["l", [-3, 5, 3, 5]]], koerper: [["q", -0.3, 0, 0, 0.6, 0.6, 0.85]] },
  waschmaschine: { kurz: "WM", seite: WM_SEITE, koerper: [["q", -0.3, 0, 0, 0.6, 0.6, 0.85]] },
  ausguss: { kurz: "AG", seite: [["z", B(-2.8, 2.6, 5.6, 3.2)], ["l", [0, 2.6, 0, 0]]], koerper: [["s", -0.25, 0, 0.5, 0.5, 0.42, 0.35, 0.03]] },
  bodenablauf: { flur: 1.4, kurz: "BA", seite: BA_SEITE, koerper: ablauf3d(0.15, 0.035) },
  kanal: { ende: "kanal", kurz: "K", koerper: [["z", 0, 0, -0.05, 0.1, 0.1]] },
  schacht: { schacht: true, einbauZeichen: [["k", 0, 0, 2.4], ["k", 0, 0, 1.7]], koerper: [["z", 0, 0, -0.8, 0.62, 0.8]] },
  revision: { einbau: true, koerper: [["r", -0.15, 0, 0, 0.3, 0.07], ["z", 0, 0, 0, 0.05, 0.11]] },
  rueckstau: { einbau: true, schutz: true, koerper: [["q", -0.2, -0.12, -0.1, 0.4, 0.24, 0.26]] },
  hebeanlage: { pumpe: true, schutz: true, einbauZeichen: [["k", 0, 0, 2.2], ["P", [-1.2, -1, 1.2, -1, 0, 1.4], true]], koerper: [["q", -0.35, 0, 0, 0.7, 0.6, 0.5], ["z", 0, 0.3, 0.5, 0.12, 0.2]] },
  kanal_rw: { gruppe: "regen", ende: "regen", kurz: "R", koerper: [["z", 0, 0, -0.05, 0.1, 0.1]] },
  dachablauf: { gruppe: "regen", regen: true, dach: true, dachlinie: true, flur: 1.8, kurz: "DA", seite: [["z", [-2.6, 1.8, 2.6, 1.8, 0.8, 0, -0.8, 0]], ["l", [-4.4, 1.8, 4.4, 1.8]]], koerper: [["z", 0, 0, 0, 0.15, 0.03], ["z", 0, 0, 0.03, 0.08, 0.07], ["z", 0, 0, -0.2, 0.055, 0.2]] },
  hofablauf: { gruppe: "regen", regen: true, flur: 3, kurz: "HA", seite: HA_SEITE, koerper: [["q", -0.2, -0.2, -0.02, 0.4, 0.4, 0.03], ["q", -0.17, -0.17, -0.6, 0.34, 0.34, 0.58]] },
};
