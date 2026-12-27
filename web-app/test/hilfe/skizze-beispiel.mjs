// Erfundene Handskizze auf dem Obergeschoss des Beispielhauses: was eingezeichnet ist (Meter im Plan) und was die KI dazu antworten würde.
//   node test/hilfe/skizze-beispiel.mjs [Datei.jpg]     malt daraus ein „Handyfoto“ (braucht Playwright): Ausdruck schräg auf einem Tisch
import { beispielProjekt } from "../../public/cad/beispiel.js";
import { planRahmen } from "../../public/cad/skizze/lage.js";

export const GESCHOSS = "og";
export function haus() { const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => ["wand", "oeffnung", "raum"].includes(e.typ)); p.layouts = []; return p; }
const BRAUN = "#7a4a1e", BLAU = "#1f4fc4", ROT = "#c8261c";
export const LEITUNGEN = [
  { medien: ["sw"], farbe: BRAUN, punkte: [[5, 7.6], [5.02, 7.28], [5.9, 7.33], [6.93, 7.42]] },
  { medien: ["twk"], farbe: BLAU, punkte: [[4.3, 7.3], [4.32, 6.96], [6.3, 6.92], [6.28, 7.5]] },
  { medien: ["hvl"], farbe: ROT, punkte: [[3.72, 4.5], [3.68, 0.95], [2.95, 0.92], [2.97, 0.4]] },
  { medien: ["hrl"], farbe: BLAU, punkte: [[3.57, 4.5], [3.53, 1.1], [2.82, 1.06], [2.84, 0.4]] },
  { medien: ["tww"], farbe: ROT, punkte: [[4.45, 7.3], [4.47, 7.12], [4.88, 7.1], [4.9, 7.55]], sicher: false, frage: "Der rote Strich zum Waschtisch: Ist das Warmwasser oder Heizung?", auswahl: ["tww", "hvl"] },
  { medien: ["twk"], punkte: [[7.5, 2], [9, 2]] }, // von der KI erfunden: Auf dem Foto ist dort nichts
];
export const GEGENSTAENDE = [
  { art: "wc", ort: [6.2, 7.52], box: [0.4, 0.55], form: "oval" }, { art: "wanne", ort: [9.4, 6.6], box: [0.75, 1.7], form: "wanne" }, { art: "waschtisch", ort: [5, 7.66], box: [0.6, 0.4], form: "oval" },
  { art: "heizkoerper", ort: [2.1, 0.36], box: [1.7, 0.2], form: "gitter" }, { art: "", ort: [7.7, 7.45], box: [0.5, 0.5], form: "kreuz", sicher: false, frage: "Was ist das Viereck mit Kreuz neben dem WC?", auswahl: ["dusche", "bodenablauf"] },
];
export const STRAENGE = [{ medium: "sw", ort: [6.95, 7.45], farbe: BRAUN, text: "SW" }, { medium: "twk", ort: [4.3, 7.4], farbe: BLAU, text: "KW" }];
export const NOTIZ = { text: "Estrich 6 cm", ort: [1.2, 5.6] };

/** Antwort in Bildpunkten, wie sie die KI zu einem gerade gerückten Bild dieser Größe geben würde */
export function antwort(breite, hoehe) {
  const r = planRahmen(haus(), GESCHOSS, 1.2), px = breite / (r.x1 - r.x0), o = ([x, y]) => ({ x: Math.round((x - r.x0) * px), y: Math.round(Math.min(hoehe, (r.y1 - y) * px)) }), rest = (e) => ({ sicher: e.sicher !== false, frage: e.frage || "", auswahl: e.auswahl || [] });
  return {
    leitungen: LEITUNGEN.map((l) => ({ medien: l.medien, punkte: l.punkte.map(o), dn: 0, ...rest(l) })),
    gegenstaende: GEGENSTAENDE.map((g) => { const a = o([g.ort[0] - g.box[0] / 2, g.ort[1] + g.box[1] / 2]), b = o([g.ort[0] + g.box[0] / 2, g.ort[1] - g.box[1] / 2]); return { art: g.art, x1: a.x, y1: a.y, x2: b.x, y2: b.y, breite_cm: 0, ...rest(g) }; }),
    straenge: STRAENGE.map((s) => ({ medium: s.medium, ...o(s.ort), ...rest(s) })), notizen: [{ text: NOTIZ.text, ...o(NOTIZ.ort) }], hinweise: [], unlesbar: false,
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const { szene } = await import("../../public/cad/szene.js"), { teileSvg } = await import("../../public/cad/bild-svg.js"), { zufall } = await import("./skizze-foto.mjs"), { createRequire } = await import("node:module");
  const p = haus(), S = szene(p, GESCHOSS, { alleLayer: true }), z = zufall(11), k = 1000 / p.massstab, { svg, breite, hoehe } = teileSvg(S, p.layer, p.massstab, 0), { grenzen } = await import("../../public/cad/szene.js"), g = grenzen(S);
  const P = ([x, y]) => [(x - g[0]) * k, (g[3] - y) * k], zittern = (l, weit = 0.03) => { const aus = []; for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2)); for (let j = i > 1 ? 1 : 0; j <= n; j++) aus.push([a[0] + ((b[0] - a[0]) * j) / n + (z() - 0.5) * weit, a[1] + ((b[1] - a[1]) * j) / n + (z() - 0.5) * weit]); } return aus; };
  const glatt = (l) => { const q = l.map(P); let d = `M${q[0].map((v) => v.toFixed(2)).join(" ")}`; for (let i = 1; i < q.length - 1; i++) d += `Q${q[i].map((v) => v.toFixed(2)).join(" ")} ${((q[i][0] + q[i + 1][0]) / 2).toFixed(2)} ${((q[i][1] + q[i + 1][1]) / 2).toFixed(2)}`; return d + `L${q.at(-1).map((v) => v.toFixed(2)).join(" ")}`; };
  const strich = (l, f, dick = 0.55, weit) => `<path d="${glatt(zittern(l, weit))}" fill="none" stroke="${f}" stroke-width="${dick}" stroke-opacity=".85"/>`, kreis = ([x, y], a, b, f) => strich(Array.from({ length: 26 }, (_, i) => [x + a * Math.cos(i * 0.26), y + b * Math.sin(i * 0.26)]), f, 0.5, 0.012), schrift = ([x, y], t, f, h = 3.4) => { const q = P([x, y]); return `<text x="${q[0]}" y="${q[1]}" font-family="Comic Neue, Comic Sans MS, cursive" font-style="italic" font-size="${h}" fill="${f}" transform="rotate(${(z() - 0.5) * 6} ${q[0]} ${q[1]})">${t}</text>`; };
  const TINTE = "#23262e", eck = ([x, y], [a, b], f = TINTE) => strich([[x - a / 2, y - b / 2], [x + a / 2, y - b / 2], [x + a / 2, y + b / 2], [x - a / 2, y + b / 2], [x - a / 2, y - b / 2]], f, 0.5, 0.02);
  const hand = [...LEITUNGEN.filter((l) => l.farbe).map((l) => strich(l.punkte, l.farbe)), ...STRAENGE.map((s) => kreis(s.ort, 0.09, 0.09, s.farbe) + schrift([s.ort[0] + 0.14, s.ort[1] - 0.22], s.text, s.farbe, 2.6)), schrift(NOTIZ.ort, NOTIZ.text, TINTE),
    ...GEGENSTAENDE.map(({ ort: q, box: b, form }) => (form === "oval" ? kreis(q, b[0] / 2, b[1] / 2, TINTE) : eck(q, b)) + (form === "wanne" ? kreis([q[0], q[1] - 0.05], b[0] * 0.36, b[1] * 0.4, TINTE) : form === "kreuz" ? strich([[q[0] - b[0] / 2, q[1] - b[1] / 2], [q[0] + b[0] / 2, q[1] + b[1] / 2]], TINTE, 0.5, 0.02) + strich([[q[0] - b[0] / 2, q[1] + b[1] / 2], [q[0] + b[0] / 2, q[1] - b[1] / 2]], TINTE, 0.5, 0.02) : form === "gitter" ? [0.2, 0.4, 0.6, 0.8].map((t) => strich([[q[0] - b[0] / 2 + b[0] * t, q[1] - b[1] / 2], [q[0] - b[0] / 2 + b[0] * t, q[1] + b[1] / 2]], TINTE, 0.45, 0.01)).join("") : ""))].join("");
  const W = breite + 60, H = hoehe + 66, blatt = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -26 ${W} ${H}" width="${W * 5}" height="${H * 5}"><rect x="-30" y="-26" width="${W}" height="${H}" fill="#fbfaf6"/><rect x="-22" y="-20" width="${W - 16}" height="${H - 12}" fill="none" stroke="#222" stroke-width=".5"/>${svg.replace(/^<svg[^>]*>|<\/svg>$/g, "").replace(/^/, '<g font-family="Arial, sans-serif" stroke-linejoin="round" stroke-linecap="round">')}</g><g stroke-linecap="round" stroke-linejoin="round">${hand}</g><g font-family="Arial" fill="#222"><path d="M${breite - 62} ${hoehe + 34}v-20h84" fill="none" stroke="#222" stroke-width=".35"/><text x="${breite - 58}" y="${hoehe + 21}" font-size="4">Obergeschoss</text><text x="${breite - 58}" y="${hoehe + 28}" font-size="3">Beispielhaus · Maßstab 1:${p.massstab}</text></g></svg>`;
  const require = createRequire("/opt/node22/lib/node_modules/"), { chromium } = await import("playwright").catch(() => require("playwright")), browser = await chromium.launch(), seite = await browser.newPage({ viewport: { width: 1920, height: 1440 } });
  await seite.setContent(`<body style="margin:0;height:100vh;overflow:hidden;background:repeating-linear-gradient(93deg,#7d5a3c 0 38px,#86623f 38px 81px,#745234 81px 120px);perspective:2600px"><div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotateX(24deg) rotateY(-9deg) rotateZ(5deg) scale(${(1500 / (W * 5)).toFixed(3)});box-shadow:0 14px 60px #000a">${blatt}</div><div style="position:absolute;inset:0;background:linear-gradient(115deg,#fff0 30%,#1a12084d),radial-gradient(circle at 28% 22%,#fff3,#fff0 45%)"></div></body>`);
  await seite.screenshot({ path: process.argv[2] || "skizze-foto.jpg", type: "jpeg", quality: 78 }); await browser.close();
}
