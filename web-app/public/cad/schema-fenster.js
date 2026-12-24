// =====================================================================
//  TGA-CAD – gemeinsame Bausteine der Fenster „Schema“ (Abwasser) und „Schema Trinkwasser“: Symbole, Eingabefelder, Datei ausgeben
// =====================================================================
export const klon = (x) => JSON.parse(JSON.stringify(x));
export const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const kommaZahl = (t) => { const s = String(t).trim().replace(",", "."); if (!s) return null; const v = Number(s); return Number.isFinite(v) ? v : NaN; };
export const zeig = (v) => (v == null ? "" : String(v).replace(".", ","));

const IC = {
  zurueck: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', vor: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  zu: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', ganz: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  zeiger: '<path d="m5 3 6 17 2.5-7L20 10.5z"/>', einst: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
};
export const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

export function stil() {
  if (document.getElementById("schemaStil")) return;
  const l = document.createElement("link"); l.id = "schemaStil"; l.rel = "stylesheet"; l.href = "/cad/schema.css"; document.head.appendChild(l);
}

export const feld = (name, wert, n, mehr = "") => `<label>${n}<input name="${name}" value="${esc(wert)}" autocomplete="off" ${mehr}></label>`;
export const zahlFeld = (name, wert, n) => feld(name, zeig(wert), n, 'inputmode="decimal"');
export const wahl = (name, wert, n, liste) => `<label>${n}<select name="${name}">${liste.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(wert ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;

// Datei bauen und ablegen: in FreeCAD über den Speichern-Dialog, sonst als Download
export async function ausgeben(cad, knopf, melden, endung, bauen) {
  knopf.disabled = true;
  try {
    const name = (cad.projekt.name || "Projekt").replace(/[^\wäöüÄÖÜß-]+/g, "_") + "_" + endung, inhalt = await bauen();
    if (cad.datei) { await cad.datei(name, inhalt); return; } // fragt nach dem Ort und meldet ihn
    const datei = new Blob([inhalt], { type: endung.endsWith("dxf") ? "application/dxf" : "application/pdf" }), a = document.createElement("a"); a.href = URL.createObjectURL(datei); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    melden(name + " gespeichert.");
  } catch (e) { melden("Die Ausgabe hat nicht geklappt: " + e.message); } finally { knopf.disabled = false; }
}
