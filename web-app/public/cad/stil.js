// TGA-CAD – gemeinsames Aussehen neuer Fenster (Klasse „cw“). Farben kommen aus der /style.css des Auftragsmanagers.
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const zahlAus = (t) => { const x = String(t).trim().replace(",", "."); return x === "" ? NaN : Number(x); };
// Neu malen, was von außen kommt (Änderung in FreeCAD). Wer gerade tippt, behält seine Eingabe: dann erst nach dem Verlassen des Feldes.
export function inRuhe(malen) {
  let wartet = false; const tippt = () => document.activeElement && document.activeElement.matches("#seite input:not([type=checkbox]),#seite select");
  document.addEventListener("focusout", () => { if (wartet) setTimeout(() => { if (wartet && !tippt()) { wartet = false; malen(); } }, 0); });
  return () => { if (tippt()) wartet = true; else malen(); };
}
export const STIL = `<style>.cw{font-size:14px;line-height:1.45;color:var(--text,#0f172a)}.cw h2{font-size:18px;margin:0 0 2px}.cw h3{font-size:14px;margin:0 0 6px}.cw p{margin:4px 0}.cw .leise{color:var(--text2,#56657c);font-size:13px}
.cw button{font:inherit;color:inherit;cursor:pointer;border:1px solid var(--rand,#cbd5e1);background:var(--weiss,#fff);border-radius:8px;padding:6px 12px;min-height:34px}
.cw button:hover:not(:disabled){border-color:var(--akzent,#2563eb)}.cw button:disabled{opacity:.5;cursor:default}
.cw button.haupt{background:var(--akzent,#2563eb);border-color:var(--akzent,#2563eb);color:#fff;font-weight:600}.cw button.link{border:0;background:none;padding:0;min-height:0;color:var(--akzent,#2563eb);text-align:left}.cw button.link:hover{text-decoration:underline}
.cw :is(button,input,select):focus-visible{outline:2px solid var(--akzent,#2563eb);outline-offset:1px}
.cw input:not([type=checkbox]),.cw select{font:inherit;color:inherit;background:var(--weiss,#fff);border:1px solid var(--rand,#cbd5e1);border-radius:8px;padding:5px 8px;min-height:34px;box-sizing:border-box}
.cw .reihe{display:flex;gap:8px 10px;flex-wrap:wrap;align-items:center;margin:10px 0}.cw label{display:inline-flex;gap:6px;align-items:center}.cw .weit{flex:1}
.cw table{width:100%;border-collapse:collapse}.cw th{text-align:left;font-weight:400;font-size:13px;color:var(--text2,#56657c);padding:6px 10px 6px 0;border-bottom:1px solid var(--rand,#cbd5e1)}.cw td{padding:6px 10px 6px 0;border-bottom:1px solid var(--rand,#e2e7ef);vertical-align:top}
.cw .hinweis{border:1px solid var(--gelb,#b45309);border-radius:8px;padding:8px 12px;margin:10px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.cw .leer{border:1px dashed var(--rand,#cbd5e1);border-radius:10px;padding:28px;text-align:center;margin:14px 0}
.cw .felder{display:grid;grid-template-columns:1fr 150px;gap:8px 14px;align-items:center}</style>`;
