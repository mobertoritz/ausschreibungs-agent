// TGA-CAD – Vorschau: Teile aus szene.js oder schnitt.js als SVG. Elemente tragen data-e, damit man sie anklicken kann.
import { LINIEN } from "./ausgabe.js";
import { grenzen } from "./szene.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n = (x) => String(Math.round(x * 100) / 100);
// Ein Punkt im SVG = 1 mm auf dem Papier. Liefert { svg, breite, hoehe }
export function teileSvg(teile, layer, massstab, rand = 6) {
  const b = grenzen(teile) || [0, 0, 1, 1], f = 1000 / massstab, B = (b[2] - b[0]) * f + 2 * rand, H = (b[3] - b[1]) * f + 2 * rand, L = new Map(layer.map((l) => [l.id, l]));
  const X = (x) => n((x - b[0]) * f + rand), Y = (y) => n(H - rand - (y - b[1]) * f);
  const aus = teile.map((t) => {
    const l = L.get(t.l) || { farbe: "#111827", staerke: 0.25, linie: "voll" }, farbe = t.farbe || l.farbe, e = t.e ? ` data-e="${esc(t.e)}"` : "";
    if (t.t != null) return `<text x="${X(t.x)}" y="${Y(t.y)}" font-size="${n((t.h * f) / 0.72)}" fill="${farbe}" dominant-baseline="central" text-anchor="${{ l: "start", r: "end" }[t.anker] || "middle"}"${t.w ? ` transform="rotate(${n(-t.w)} ${X(t.x)} ${Y(t.y)})"` : ""}${e}>${esc(t.t)}</text>`;
    const fuell = !t.fuell ? "none" : t.fuell === "layer" ? farbe : t.fuell === "papier" ? "#fff" : t.fuell, li = LINIEN[t.linie || l.linie] || [];
    return `<path d="${t.p.map((q, i) => `${i ? "L" : "M"}${X(q[0])} ${Y(q[1])}`).join("")}${t.zu ? "Z" : ""}" fill="${fuell}"${t.ohneRand ? "" : ` stroke="${farbe}" stroke-width="${t.staerke || l.staerke || 0.25}"${li.length ? ` stroke-dasharray="${li.join(" ")}"` : ""}`}${e}/>`;
  });
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(B)} ${n(H)}" width="${n(B)}" height="${n(H)}" font-family="Arial, sans-serif" stroke-linejoin="round" stroke-linecap="round">${aus.join("")}</svg>`, breite: B, hoehe: H };
}
