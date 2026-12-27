// =====================================================================
//  TGA-CAD – Fenster „Heizkreise“: Liste je Verteiler der Fußbodenheizung für den Monteur, als PDF und Excel. Gerechnet wird in heizkreisliste.js.
// =====================================================================
import { heizkreisBlaetter, heizkreisPdf, heizkreisliste, laengeText } from "./heizkreisliste.js";
import { STIL, esc, inRuhe } from "./stil.js";
import { werteFehler, werteMischen } from "./rechnen/werte.js";

const S = STIL + `<style>.hk td.m,.hk th.m{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.hk td:first-child,.hk th:first-child{width:36px}.hk tfoot td{font-weight:600;border-bottom:0}.hk ul{margin:0;padding-left:18px}</style>`;
const kz = (x, n = 0) => (x == null ? "–" : Number(x).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n }));
let cad, W, warnung = "";
export async function oeffnen(c) {
  cad = c; cad.bei("projekt", inRuhe(malen)); malen();
  if (!cad.verbunden && !cad.buero) return;
  // Eigene Rechenwerte wie im Fenster „Berechnen“, damit beide dieselben Zahlen zeigen
  try { const t = ((await cad.holen("/alles")).einstellungen || {}).cad_werte; if (!t) return; const w = JSON.parse(t); if (werteFehler(w).length) throw 0; W = werteMischen(w); } catch { warnung = "Deine eigenen Rechenwerte wurden nicht geladen. Es gelten die Startwerte."; }
  malen();
}

function malen() {
  const p = cad.projekt, L = heizkreisliste(p, W), y = document.scrollingElement.scrollTop, mit = L.verteiler.filter((v) => v.kreise.length), stamm = `${p.name} Heizkreise`;
  const zeile = (z) => `<tr><td>${z.nr}</td><td><button class="link" data-id="${esc(z.el || z.raumId)}" title="In der Zeichnung zeigen">${esc(z.raum)}</button></td><td class="m">${laengeText(z)}</td><td class="m">${z.abstand == null ? "–" : kz(z.abstand, z.abstand % 1 ? 1 : 0) + " cm"}</td><td class="m"><b>${z.lmin == null ? "–" : kz(z.lmin, 1) + " l/min"}</b></td><td class="m">${z.lh == null ? "–" : kz(z.lh) + " l/h"}</td><td class="m">${z.dp == null ? "–" : kz(z.dp) + " mbar"}</td></tr>`;
  const tabelle = (l, fuss = "") => `<table><thead><tr><th>Nr.</th><th>Raum</th><th class="m">Länge</th><th class="m">Abstand</th><th class="m">einstellen auf</th><th class="m">Durchfluss</th><th class="m">Druckverlust</th></tr></thead><tbody>${l.map(zeile).join("")}</tbody>${fuss}</table>`;
  cad.seite(`${S}<div class="cw hk"><p class="leise">Je Verteiler alle Heizkreise mit Rohrlänge und Durchfluss, zum Einstellen auf der Baustelle.</p>
  ${mit.length ? `<div class="reihe"><button class="haupt" id="pdf">PDF für die Baustelle</button><button id="excel">Excel</button></div>` : ""}
  ${warnung ? `<div class="hinweis">${warnung}</div>` : ""}
  ${L.hinweise.length ? `<div class="hinweis"><ul>${[...new Set(L.hinweise)].map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
  ${mit.map((v) => `<h3><button class="link" data-id="${esc(v.id)}" title="In der Zeichnung zeigen">${esc(v.name)}</button></h3><p class="leise">${esc(v.ort)}. Vorlauf ${kz(v.vorlauf)} °C, Rücklauf ${kz(v.ruecklauf)} °C, Rohr ${esc(v.rohr)}${v.mischer ? ", mit Mischer und Pumpe" : ""}.</p>${tabelle(v.kreise, `<tfoot><tr><td></td><td>${v.kreise.length === 1 ? "1 Heizkreis" : v.kreise.length + " Heizkreise"}</td><td class="m">${kz(v.rohr_m)} m</td><td></td><td class="m">${kz(v.lh / 60, 1)} l/min</td><td class="m">${kz(v.lh)} l/h</td><td></td></tr></tfoot>`)}`).join("")}
  ${L.ohne.length ? `<h3>Ohne Verteiler</h3>${tabelle(L.ohne)}` : ""}
  ${!mit.length && !L.ohne.length ? `<div class="leer">Es gibt noch keine Fußbodenheizung. Wähle sie unter „Berechnen“ am Raum als Heizfläche oder schreib im Chat „Fußbodenheizung im Erdgeschoss“.<div class="reihe"><button id="rechnen">Berechnen öffnen</button></div></div>` : `<p class="leise">Die Rechenwerte sind noch nicht mit der Norm abgeglichen.</p>`}</div>`, (s) => {
    const $ = (q) => s.querySelector(q), fehler = (e) => cad.meldung(e.message);
    s.querySelectorAll("[data-id]").forEach((b) => { b.onclick = () => cad.zeigen([b.dataset.id]); });
    if ($("#pdf")) $("#pdf").onclick = async () => { try { const { Pdf } = await import("/cad-kern/pdf.js"); await cad.datei(stamm + ".pdf", heizkreisPdf(Pdf, cad.projekt, { W, datum: new Date().toLocaleDateString("de-DE") })); } catch (e) { fehler(e); } };
    if ($("#excel")) $("#excel").onclick = () => cad.tabelle(stamm + ".xlsx", heizkreisBlaetter(cad.projekt, W)).catch(fehler);
    if ($("#rechnen")) $("#rechnen").onclick = () => cad.fenster("berechnen").catch(fehler);
  });
  document.scrollingElement.scrollTop = y;
}
