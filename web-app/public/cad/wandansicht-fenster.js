// =====================================================================
//  TGA-CAD – Fenster „Wandansichten“: Raum wählen, Wände von vorn ansehen, als PDF oder DXF ausgeben. Gezeichnet wird in wandansicht.js.
// =====================================================================
import { raeume, titel, wandAnsicht, wandDxf, wandPdf } from "./wandansicht.js";
import { BILD, bildflaeche, teileSvg } from "./bild-svg.js";
import { STIL, esc, inRuhe } from "./stil.js";

const Z = { id: null, zoom: 0 }, S = STIL + BILD + `<style>.wa .bild{height:calc(100vh - 190px)}</style>`; let cad;
const opt = () => { const s = (cad.projekt.einstellungen || {}).wandansicht || {}; return { massstab: [10, 20, 25, 50].includes(s.massstab) ? s.massstab : 20, alle: !!s.alle, leitungen: s.leitungen !== false }; };
const stelleEin = (k, v) => { const lauf = cad.aendern("Wandansicht einstellen", (p) => { p.einstellungen = { ...p.einstellungen, wandansicht: { ...opt(), [k]: v } }; }); lauf.catch((e) => cad.meldung(e.message)).then(malen); malen(); };
const dateiname = (t) => t.replace(/[\\/:*?"<>|]/g, "_"), markieren = () => document.querySelectorAll(".wa svg [data-e]").forEach((x) => x.classList.toggle("an", cad.auswahl.has(x.dataset.e)));

export function oeffnen(c) {
  cad = c; const sanft = inRuhe(malen); cad.bei("projekt", sanft);
  cad.bei("auswahl", () => { const r = raeume(cad.projekt).find((x) => cad.auswahl.has(x.id)); if (r && r.id !== Z.id) { Z.id = r.id; Z.zoom = 0; sanft(); } else markieren(); }); malen();
}

function malen() {
  const p = cad.projekt, l = raeume(p), nass = l.filter((r) => r.sanitaer), o = opt();
  const r = l.find((x) => x.id === Z.id) || l.find((x) => cad.auswahl.has(x.id)) || nass.find((x) => x.gid === cad.geschoss) || nass[0] || l[0]; Z.id = r ? r.id : null;
  let b = null, v = null, fehler = ""; if (r) try { b = wandAnsicht(p, r.id, o); if (b.anzahl.waende) v = teileSvg(b.teile, b.layer, o.massstab, 8); } catch (e) { console.error(e); fehler = "Die Ansicht konnte nicht gezeichnet werden: " + e.message; }
  const alt = document.querySelector(".wa .bild"), rolle = alt && [alt.scrollLeft, alt.scrollTop], gs = [...new Set(l.map((x) => x.geschoss))];
  cad.seite(`${S}<div class="cw wa"><div class="reihe" style="margin-top:0"><h2 style="margin-right:8px">Wandansichten</h2>${r ? `<label>Raum <select id="raum">${gs.map((g) => `<optgroup label="${esc(g)}">${l.filter((x) => x.geschoss === g).map((x) => `<option value="${esc(x.id)}"${x === r ? " selected" : ""}>${esc(x.name)}${x.sanitaer ? ` (${x.sanitaer} Sanitärgegenst${x.sanitaer === 1 ? "and" : "ände"})` : ""}</option>`).join("")}</optgroup>`).join("")}</select></label><button id="zeig">Raum im Plan zeigen</button><span class="weit"></span><button id="pdf"${v ? "" : " disabled"}>PDF</button>${nass.length > 1 ? `<button id="pdfalle" title="Ein Blatt je Raum mit Sanitärgegenständen">Alle ${nass.length} Räume mit Sanitär als PDF</button>` : ""}<button id="dxf"${v ? "" : " disabled"}>DXF</button>` : ""}</div>
  ${!r ? `<div class="leer">Es gibt noch keine Räume. Erst den Grundriss einlesen oder Räume anlegen, dann siehst du hier die Wände von vorn.</div>` : `
  <div class="reihe"><label><input type="checkbox" id="leit"${o.leitungen ? " checked" : ""}> Leitungen zeigen</label><label><input type="checkbox" id="alle"${o.alle ? " checked" : ""}> Alle Wände, auch leere</label><span class="weit"></span><label>Maßstab <select id="ms">${[10, 20, 25, 50].map((m) => `<option value="${m}"${m === o.massstab ? " selected" : ""}>1:${m}</option>`).join("")}</select></label><button id="minus" aria-label="Kleiner">−</button><button id="passt">Einpassen</button><button id="plus" aria-label="Größer">+</button></div>
  ${fehler ? `<div class="hinweis" role="alert">${esc(fehler)}</div>` : v ? `<div class="bild" tabindex="0" aria-label="${esc(titel(r))}">${v.svg}</div>` : `<div class="leer">${esc(b.meldungen[0] || "")}</div>`}
  ${v ? `<p class="leise">Höhen über dem fertigen Fußboden. Gestrichelte Leitungen liegen in der Wand. ${b.meldungen.map(esc).join(" ")} Ein Teil anklicken zeigt es in FreeCAD.</p>` : ""}`}</div>`, (el) => {
    const $ = (q) => el.querySelector(q); if (!r) return;
    $("#raum").onchange = (e) => { Z.id = e.target.value; Z.zoom = 0; e.target.blur(); malen(); }; $("#zeig").onclick = () => cad.zeigen([r.id]);
    $("#leit").onchange = (e) => stelleEin("leitungen", e.target.checked); $("#alle").onchange = (e) => { Z.zoom = 0; stelleEin("alle", e.target.checked); }; $("#ms").onchange = (e) => { Z.zoom = 0; stelleEin("massstab", +e.target.value); };
    const aus = async (name, fn) => { try { await cad.datei(dateiname(name), fn()); } catch (e) { cad.meldung(e.message); } };
    $("#pdf").onclick = () => aus(`${p.name} ${titel(r)}, ${r.geschoss}.pdf`, () => wandPdf(p, [r], o)); if ($("#pdfalle")) $("#pdfalle").onclick = () => aus(`${p.name} Wandansichten.pdf`, () => wandPdf(p, nass, o)); $("#dxf").onclick = () => aus(`${p.name} ${titel(r)}, ${r.geschoss}.dxf`, () => wandDxf(p, r, o));
    if (v) bildflaeche(el, v, Z, rolle, (id) => cad.zeigen([id])); markieren();
  });
}
addEventListener("resize", () => { if (cad && !Z.zoom) malen(); });
