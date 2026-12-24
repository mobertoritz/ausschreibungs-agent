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

// --- Zeichenfläche im Fenster: <div class="bild">…svg…</div> mit Knöpfen #plus, #minus, #passt. Ziehen verschiebt, Strg und Mausrad zoomt.
// Z.zoom merkt sich die Vergrößerung (0 = einpassen), rolle = [links, oben] von vor dem Neuzeichnen, klick(id) bei Klick auf ein Element.
export const BILD = `<style>.cw .bild{border:1px solid var(--rand,#cbd5e1);border-radius:10px;background:#fff;overflow:auto;height:calc(100vh - 262px);min-height:300px;cursor:grab;position:relative}.cw .bild.zieht{cursor:grabbing}.cw .bild svg{display:block;margin:auto}.cw .bild svg [data-e]{cursor:pointer}.cw .bild svg .an{stroke:#f59e0b!important;stroke-width:1!important}.cw .bild svg text.an{fill:#b45309!important;stroke:none!important}</style>`;
export function bildflaeche(el, v, Z, rolle, klick) {
  const $ = (q) => el.querySelector(q), bild = $(".bild"); if (!bild) return;
  const svg = bild.querySelector("svg"), passt = () => Math.max(0.2, Math.min((bild.clientWidth - 18) / v.breite, (bild.clientHeight - 18) / v.hoehe));
  const zoom = (f, mx = bild.clientWidth / 2, my = bild.clientHeight / 2) => { const vor = Z.zoom || passt(), neuZ = f ? Math.min(40, Math.max(0.5, vor * f)) : 0, z = neuZ || passt(), rx = (bild.scrollLeft + mx) / vor, ry = (bild.scrollTop + my) / vor; Z.zoom = neuZ; svg.setAttribute("width", v.breite * z); svg.setAttribute("height", v.hoehe * z); if (f) { bild.scrollLeft = rx * z - mx; bild.scrollTop = ry * z - my; } };
  zoom(Z.zoom ? 1 : 0, 0, 0); if (Z.zoom && rolle) [bild.scrollLeft, bild.scrollTop] = rolle;
  $("#plus").onclick = () => zoom(1.4); $("#minus").onclick = () => zoom(1 / 1.4); $("#passt").onclick = () => zoom(0);
  bild.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); const r = bild.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  let zug = null; bild.onpointerdown = (e) => { zug = { x: e.clientX, y: e.clientY, l: bild.scrollLeft, t: bild.scrollTop, weit: false, e: e.target.dataset && e.target.dataset.e }; };
  bild.onpointermove = (e) => { if (!zug || !e.buttons) return; const dx = e.clientX - zug.x, dy = e.clientY - zug.y; if (Math.hypot(dx, dy) > 4) { zug.weit = true; bild.classList.add("zieht"); } if (zug.weit) { bild.scrollLeft = zug.l - dx; bild.scrollTop = zug.t - dy; } };
  bild.onpointerup = () => { bild.classList.remove("zieht"); if (zug && !zug.weit && zug.e) klick(zug.e); zug = null; };
}
