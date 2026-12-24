// =====================================================================
//  TGA-CAD – Fenster „Schnitt“: Schnittlinien verwalten, Schnitt ansehen, als PDF oder DXF ausgeben. Gezeichnet wird in schnitt.js.
// =====================================================================
import { schnittBild, schnittDxf, schnittPdf, titel } from "./schnitt.js";
import { teileSvg } from "./bild-svg.js";
import { geschosseSortiert, geschoss as geschossVon } from "./modell.js";
import { zahlDe } from "./szene.js";
import { STIL, esc, inRuhe, zahlAus } from "./stil.js";

const Z = { id: null, zoom: 0, wartet: false }, GEWERKE = { abwasser: "Entwässerung", trinkwasser: "Trinkwasser", heizung: "Heizung" };
let cad;
const S = STIL + `<style>.sn .bild{border:1px solid var(--rand,#cbd5e1);border-radius:10px;background:#fff;overflow:auto;height:calc(100vh - 262px);min-height:300px;cursor:grab;position:relative}.sn .bild.zieht{cursor:grabbing}.sn .bild svg{display:block;margin:auto}.sn svg [data-e]{cursor:pointer}.sn svg .an{stroke:#f59e0b!important;stroke-width:1!important}.sn svg text.an{fill:#b45309!important;stroke:none!important}
.sn .tabs{display:flex;gap:6px;flex-wrap:wrap}.sn .tabs [aria-pressed=true]{border-color:var(--akzent,#2563eb);box-shadow:inset 0 0 0 1px var(--akzent,#2563eb);font-weight:600}</style>`;
const alle = () => { const r = geschosseSortiert(cad.projekt).map((g) => g.id); return cad.projekt.elemente.filter((e) => e.typ === "schnitt").sort((a, b) => a.name.localeCompare(b.name, "de") || r.indexOf(a.geschoss) - r.indexOf(b.geschoss)); };
const opt = () => ({ hinterWand: false, beschriften: true, gewerke: Object.keys(GEWERKE), massstab: cad.projekt.massstab, ...(cad.projekt.einstellungen || {}).schnitt });
const wahl = () => { const l = alle(); return l.find((s) => s.id === Z.id) || l.find((s) => cad.auswahl.has(s.id)) || l[0] || null; };
const fuerBild = (o) => ({ ...o, gewerke: o.gewerke.length === 3 ? null : o.gewerke });
const mach = async (t, fn) => { const lauf = cad.aendern(t, fn); lauf.catch((e) => cad.meldung(e.message)).then(malen); malen(); };
const stelleEin = (k, v) => mach("Schnitt einstellen", (p) => { p.einstellungen = { ...p.einstellungen, schnitt: { ...opt(), [k]: v } }; });
const dateiname = (t) => t.replace(/[\\/:*?"<>|]/g, "_");

export function oeffnen(c) { cad = c; const sanft = inRuhe(malen); cad.bei("projekt", sanft); cad.bei("auswahl", () => { const s = alle().find((x) => cad.auswahl.has(x.id)); if (s && s.id !== Z.id) { Z.id = s.id; Z.zoom = 0; sanft(); } else markieren(); }); malen(); }

async function neu() {
  Z.wartet = true; malen(); cad.meldung("Jetzt in FreeCAD zeichnen: Anfang, Ende, dann die Seite, in die du schaust.");
  try { const id = await cad.werkzeug("schnitt"); if (id) { Z.id = id; Z.zoom = 0; } } catch (e) { cad.meldung(e.message); }
  Z.wartet = false; malen();
}
const markieren = () => document.querySelectorAll(".sn svg [data-e]").forEach((x) => x.classList.toggle("an", cad.auswahl.has(x.dataset.e)));

function malen() {
  const p = cad.projekt, l = alle(), s = wahl(), o = opt(); Z.id = s && s.id;
  let b = null, v = null, fehler = ""; if (s) try { b = schnittBild(p, s, fuerBild(o)); v = teileSvg(b.teile, b.layer, o.massstab, 8); } catch (e) { console.error(e); fehler = "Der Schnitt konnte nicht gezeichnet werden: " + e.message; }
  const alt = document.querySelector(".sn .bild"), rolle = alt && [alt.scrollLeft, alt.scrollTop];
  cad.seite(`${S}<div class="cw sn"><div class="reihe" style="margin-top:0"><h2 style="margin-right:8px">Schnitt</h2><div class="tabs">${l.map((x) => `<button data-s="${esc(x.id)}" aria-pressed="${x === s}">${esc(x.name)}–${esc(x.name)}</button>`).join("")}</div><button id="neu" class="${l.length ? "" : "haupt"}"${Z.wartet ? " disabled" : ""}>${Z.wartet ? "Wird in FreeCAD gezeichnet …" : "Neuen Schnitt legen"}</button><span class="weit"></span>
  ${s ? `<button id="pdf">PDF</button>${l.length > 1 ? `<button id="pdfalle">Alle als PDF</button>` : ""}<button id="dxf">DXF</button>` : ""}</div>
  ${!s ? `<div class="leer">Noch kein Schnitt. Mit „Neuen Schnitt legen“ im Grundriss eine Linie ziehen. Danach siehst du hier Decken, Wände und Leitungen auf ihrer echten Höhe.<br><span class="leise">Die Linie gilt für alle Geschosse und wird im Projekt gespeichert.</span></div>` : `
  <div class="reihe"><label>Name <input id="name" size="4" maxlength="6" value="${esc(s.name)}"></label><label>Blicktiefe <input id="tiefe" size="4" inputmode="decimal" value="${zahlDe(s.tiefe, 2)}"> m</label><button id="um">Andere Seite ansehen</button><button id="zeig">Linie im Plan zeigen</button><button id="weg">Löschen</button><span class="leise">${esc((geschossVon(p, s.geschoss) || {}).name || "")}, ${zahlDe(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), 2)} m lang</span></div>
  <div class="reihe">${Object.entries(GEWERKE).map(([k, n]) => `<label><input type="checkbox" class="gw" value="${k}"${o.gewerke.includes(k) ? " checked" : ""}> ${n}</label>`).join("")}<label><input type="checkbox" id="hinten"${o.hinterWand ? " checked" : ""}> Leitungen hinter Wänden zeigen</label><label><input type="checkbox" id="text"${o.beschriften ? " checked" : ""}> Beschriften</label><span class="weit"></span>
  <label>Maßstab <select id="ms">${[...new Set([20, 25, 50, 75, 100, 200, o.massstab])].sort((a, c) => a - c).map((m) => `<option value="${m}"${m === o.massstab ? " selected" : ""}>1:${m}</option>`).join("")}</select></label><button id="minus" aria-label="Kleiner">−</button><button id="passt">Einpassen</button><button id="plus" aria-label="Größer">+</button></div>
  ${fehler ? `<div class="hinweis" role="alert">${esc(fehler)}</div>` : `<div class="bild" tabindex="0" aria-label="${esc(titel(s))}">${v.svg}</div>`}
  <p class="leise">${b ? `${b.anzahl.leitungen} Leitungen und ${b.anzahl.gegenstaende} Gegenstände im Bild. ${b.meldungen.map(esc).join(" ")} Eine Leitung anklicken zeigt sie in FreeCAD. Strg und Mausrad zoomt.` : ""}</p>`}</div>`, (el) => {
    const $ = (q) => el.querySelector(q); $("#neu").onclick = neu; el.querySelectorAll("[data-s]").forEach((x) => { x.onclick = () => { Z.id = x.dataset.s; Z.zoom = 0; malen(); }; }); if (!s) return;
    const dies = (fn) => (q) => { const x = q.elemente.find((y) => y.id === s.id); if (!x) throw new Error("Diesen Schnitt gibt es nicht mehr."); fn(x); };
    $("#name").onchange = (e) => { const n = e.target.value.trim(); if (!n) { cad.meldung("Bitte einen Namen eingeben, zum Beispiel A."); return malen(); } if (l.some((x) => x !== s && x.name === n)) { cad.meldung(`Schnitt ${n} gibt es schon.`); return malen(); } mach("Schnitt umbenennen", dies((x) => { x.name = n; })); };
    $("#tiefe").onchange = (e) => { const t = zahlAus(e.target.value); if (!(t >= 0.1 && t <= 100)) { cad.meldung("Blicktiefe: bitte 0,1 bis 100 m eingeben."); return malen(); } mach("Blicktiefe ändern", dies((x) => { x.tiefe = t; })); };
    $("#um").onclick = () => mach("Schnitt umdrehen", dies((x) => { x.seite = x.seite < 0 ? 1 : -1; })); $("#zeig").onclick = () => cad.zeigen([s.id]);
    $("#weg").onclick = () => { mach("Schnitt löschen", (q) => { q.elemente = q.elemente.filter((x) => x.id !== s.id); }); cad.meldung(`Schnitt ${s.name} gelöscht. Rückgängig geht in FreeCAD mit Strg+Z.`); };
    el.querySelectorAll(".gw").forEach((x) => { x.onchange = () => stelleEin("gewerke", [...el.querySelectorAll(".gw:checked")].map((y) => y.value)); });
    $("#hinten").onchange = (e) => stelleEin("hinterWand", e.target.checked); $("#text").onchange = (e) => stelleEin("beschriften", e.target.checked); $("#ms").onchange = (e) => { Z.zoom = 0; stelleEin("massstab", +e.target.value); };
    const aus = async (name, fn) => { try { await cad.datei(dateiname(name), fn()); } catch (e) { cad.meldung(e.message); } };
    $("#pdf").onclick = () => aus(`${p.name} ${titel(s)}.pdf`, () => schnittPdf(p, [s], fuerBild(o))); if ($("#pdfalle")) $("#pdfalle").onclick = () => aus(`${p.name} Schnitte.pdf`, () => schnittPdf(p, l, fuerBild(o))); $("#dxf").onclick = () => aus(`${p.name} ${titel(s)}.dxf`, () => schnittDxf(p, s, fuerBild(o)));
    const bild = $(".bild"); if (!bild) return; const svg = bild.querySelector("svg"), passt = () => Math.max(0.2, Math.min((bild.clientWidth - 18) / v.breite, (bild.clientHeight - 18) / v.hoehe));
    const zoom = (f, mx = bild.clientWidth / 2, my = bild.clientHeight / 2) => { const vor = Z.zoom || passt(), neuZ = f ? Math.min(40, Math.max(0.5, vor * f)) : 0, z = neuZ || passt(), rx = (bild.scrollLeft + mx) / vor, ry = (bild.scrollTop + my) / vor; Z.zoom = neuZ; svg.setAttribute("width", v.breite * z); svg.setAttribute("height", v.hoehe * z); if (f) { bild.scrollLeft = rx * z - mx; bild.scrollTop = ry * z - my; } };
    zoom(Z.zoom ? 1 : 0, 0, 0); if (Z.zoom && rolle) [bild.scrollLeft, bild.scrollTop] = rolle;
    $("#plus").onclick = () => zoom(1.4); $("#minus").onclick = () => zoom(1 / 1.4); $("#passt").onclick = () => zoom(0);
    bild.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); const r = bild.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    let zug = null; bild.onpointerdown = (e) => { zug = { x: e.clientX, y: e.clientY, l: bild.scrollLeft, t: bild.scrollTop, weit: false, e: e.target.dataset && e.target.dataset.e }; };
    bild.onpointermove = (e) => { if (!zug || !e.buttons) return; const dx = e.clientX - zug.x, dy = e.clientY - zug.y; if (Math.hypot(dx, dy) > 4) { zug.weit = true; bild.classList.add("zieht"); } if (zug.weit) { bild.scrollLeft = zug.l - dx; bild.scrollTop = zug.t - dy; } };
    bild.onpointerup = () => { bild.classList.remove("zieht"); if (zug && !zug.weit && zug.e) cad.zeigen([zug.e]); zug = null; };
    markieren();
  });
}
addEventListener("resize", () => { if (cad && !Z.zoom) malen(); });
