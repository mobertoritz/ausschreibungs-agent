// TGA-CAD – gemeinsame Bausteine neuer Fenster (Klasse „cw“). Knöpfe, Felder, Tabellen und Farben: freecad-tga/seiten/fenster.css und werte.css. Hier nur die Anordnung.
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const zahlAus = (t) => { const x = String(t).trim().replace(",", "."); return x === "" ? NaN : Number(x); };
// Neu malen, was von außen kommt (Änderung in FreeCAD). Wer gerade tippt, behält seine Eingabe: dann erst nach dem Verlassen des Feldes.
export function inRuhe(malen) {
  let wartet = false; const tippt = () => document.activeElement && document.activeElement.matches("#seite input:not([type=checkbox]),#seite select");
  document.addEventListener("focusout", () => { if (wartet) setTimeout(() => { if (wartet && !tippt()) { wartet = false; malen(); } }, 0); });
  return () => { if (tippt()) wartet = true; else malen(); };
}
export const STIL = `<style>.cw .reihe{display:flex;gap:7px 9px;flex-wrap:wrap;align-items:center;margin:9px 0}.cw label{display:inline-flex;gap:6px;align-items:center}.cw .weit{flex:1}.cw .hoch label{display:block}
.cw .hinweis{margin:10px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.cw .felder{display:grid;grid-template-columns:1fr 150px;gap:8px 14px;align-items:center}</style>`;
