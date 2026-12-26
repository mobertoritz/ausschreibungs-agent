// =====================================================================
//  TGA-CAD – Fenster „Mengen“: Positionen aus der Zeichnung ansehen, anpassen und als GAEB-Datei oder Excel ausgeben. Gerechnet wird in mengen.js.
// =====================================================================
import { EINHEITEN, KURZ_MAX, TITEL, eigeneLoeschen, eigeneSetzen, einstellung, gaeb, leistungen, setze, tabelle, textSetzen, weglassen } from "./mengen.js";
import { vorgabeText } from "./schellen.js";
import { rohrartVon } from "./rohre.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";
import { MEDIEN } from "./modell.js";
import { STIL, esc, inRuhe, zahlAus } from "./stil.js";

let cad;
const S = STIL + `<style>.mg td.m{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.mg th.m{text-align:right}.mg td.oz{white-space:nowrap;font-variant-numeric:tabular-nums}.mg td:first-child,.mg th:first-child{width:26px}.mg tr.aus td{opacity:.55}.mg tr.aus td:first-child{opacity:1}
.mg tr.titel td{font-weight:600;padding-top:18px}.mg textarea{width:100%}.mg .hoch{display:flex;flex-direction:column;gap:4px;margin:12px 0}.mg .hoch :is(input,select,textarea){width:100%}.mg .paar{display:grid;grid-template-columns:1fr 1fr;gap:12px}.mg .paar .hoch{margin:0}</style>`;
const zahl = (x) => (+x).toLocaleString("de-DE", { maximumFractionDigits: 3 });
const mach = async (titel, fn, text) => { try { await cad.aendern(titel, fn); if (text) cad.meldung(text); } catch (e) { cad.meldung(e.message); } malen(); };

export function oeffnen(c) { cad = c; cad.bei("projekt", inRuhe(malen)); malen(); }

function malen() {
  const p = cad.projekt, E = einstellung(p), L = leistungen(p), alle = L.titel.flatMap((t) => t.positionen), an = alle.filter((x) => !x.aus), y = document.scrollingElement.scrollTop, aus = an.length ? "" : " disabled";
  const zeile = (x) => `<tr data-key="${esc(x.key)}" class="${x.aus ? "aus" : ""}"><td><input type="checkbox" class="an" aria-label="${esc(x.kurz)} ausschreiben"${x.aus ? "" : " checked"}></td><td class="oz">${x.oz || "–"}</td><td><button class="link text" title="Text ansehen und ändern">${esc(x.kurz)}</button>${x.eigen ? ` <span class="leise">von Hand</span>` : x.geaendert ? ` <span class="leise">Text geändert</span>` : ""}</td><td class="m">${zahl(x.menge)}</td><td>${esc(x.einheit)}</td>${L.geschosse.length > 1 ? `<td class="leise">${x.je ? esc(x.je.map((v, i) => (v ? `${L.geschosse[i]} ${zahl(v)}` : "")).filter(Boolean).join(", ")) : ""}</td>` : ""}</tr>`;
  cad.seite(`${S}<div class="cw mg"><p class="leise">Aus der Zeichnung wird ein Leistungsverzeichnis ohne Preise. Die Texte sind Vorschläge, bitte vor dem Verschicken prüfen.</p>
  <div class="reihe"><button class="haupt" id="x83"${aus} title="Austauschphase 83: Firmen lesen die Datei ein und tragen ihre Preise ein">GAEB für Angebote (X83)</button><button id="x81"${aus} title="Austauschphase 81, zum Weiterbearbeiten in einem Ausschreibungsprogramm">GAEB nur Leistungen (X81)</button><button id="excel"${aus}>Excel</button><button id="neu">Eigene Position …</button></div>
  <div class="reihe"><label for="ag">Auftraggeber</label><input id="ag" maxlength="40" size="26" value="${esc(E.auftraggeber)}" placeholder="steht in der GAEB-Datei"><label for="zu">Zuschlag für Verschnitt</label><span><input id="zu" inputmode="decimal" size="4" value="${zahl(E.zuschlag)}"> %</span><label><input type="checkbox" id="dae"${E.daemmung ? " checked" : ""}> Dämmung als eigene Positionen</label><label><input type="checkbox" id="sch"${E.schellen ? " checked" : ""}> Rohrschellen als eigene Positionen</label>${E.schellen && rohrarten(p).length ? `<button id="abst">Schellenabstände …</button>` : ""}</div>
  ${L.hinweise.length ? `<div class="hinweis">${L.hinweise.map(esc).join("<br>")}</div>` : ""}
  ${alle.length ? `<p class="leise">${an.length} von ${alle.length} Positionen werden ausgeschrieben.</p><table><thead><tr><th></th><th>Pos.</th><th>Kurztext</th><th class="m">Menge</th><th>Einheit</th>${L.geschosse.length > 1 ? "<th>je Geschoss</th>" : ""}</tr></thead><tbody>${L.titel.map((t) => `<tr class="titel" data-titel="${t.id}"><td><input type="checkbox" class="ganz" aria-label="${esc(t.name)} ganz ausschreiben"${t.positionen.every((x) => !x.aus) ? " checked" : ""}></td><td class="oz">${t.nr || "–"}</td><td colspan="4">${esc(t.name)}</td></tr>${t.positionen.map(zeile).join("")}`).join("")}</tbody></table>`
    : `<div class="leer">Es ist noch nichts gezeichnet, was man ausschreiben könnte. Erst Leitungen und Gegenstände setzen. Eigene Positionen gehen auch jetzt.</div>`}</div>`, (s) => {
    const $ = (q) => s.querySelector(q), key = (e) => e.target.closest("tr").dataset.key, name = (cad.projekt.name || "Projekt") + " Mengen";
    const datei = (phase) => { try { cad.datei(`${name}.X${phase}`, gaeb(cad.projekt, { phase })).catch((e) => cad.meldung(e.message)); } catch (e) { cad.meldung(e.message); } };
    $("#x83").onclick = () => datei(83); $("#x81").onclick = () => datei(81); $("#excel").onclick = () => cad.tabelle(name + ".xlsx", [tabelle(cad.projekt)]).catch((e) => cad.meldung(e.message)); $("#neu").onclick = () => eigene(null);
    $("#ag").onchange = (e) => { const v = e.target.value.trim(); mach("Auftraggeber eintragen", (q) => setze(q, { auftraggeber: v })); };
    $("#zu").onchange = (e) => { const v = zahlAus(e.target.value); if (!(v >= 0 && v <= 50)) { cad.meldung("Zuschlag: bitte 0 bis 50 % eingeben."); return malen(); } mach("Zuschlag ändern", (q) => setze(q, { zuschlag: v })); };
    $("#dae").onchange = (e) => { const v = e.target.checked; mach("Dämmung ausschreiben", (q) => setze(q, { daemmung: v })); };
    $("#sch").onchange = (e) => { const v = e.target.checked; mach("Rohrschellen ausschreiben", (q) => setze(q, { schellen: v })); }; if ($("#abst")) $("#abst").onclick = abstaende;
    s.querySelectorAll(".an").forEach((b) => { b.onchange = (e) => { const k = key(e), v = !e.target.checked; mach("Position wählen", (q) => weglassen(q, [k], v)); }; });
    s.querySelectorAll(".ganz").forEach((b) => { const t = L.titel.find((x) => x.id === b.closest("tr").dataset.titel), n = t.positionen.filter((x) => !x.aus).length; b.indeterminate = n > 0 && n < t.positionen.length; b.onchange = (e) => { const v = !e.target.checked; mach("Positionen wählen", (q) => weglassen(q, t.positionen.map((x) => x.key), v)); }; });
    s.querySelectorAll(".text").forEach((b) => { b.onclick = (e) => { const x = alle.find((z) => z.key === key(e)); x.eigen ? eigene(x) : texte(x); }; });
  });
  document.scrollingElement.scrollTop = y;
}

const rohrarten = (p) => [...new Set(p.elemente.filter((e) => (e.typ === "leitung" || e.typ === "strang") && MEDIEN[e.medium]).map((e) => rohrartVon(p, e)))].filter((a) => a !== "kg");
function abstaende() {
  const alt = einstellung(cad.projekt).schellen_abstand, l = rohrarten(cad.projekt);
  fenster(`<h2>Größter Abstand der Rohrschellen</h2><p class="leise">Leeres Feld = Vorgabe je nach Durchmesser. Die Vorgaben kommen aus freien Quellen und sind noch nicht mit Norm oder Hersteller abgeglichen. Leitungen im Erdreich bekommen keine Schellen.</p>
    ${l.map((a) => `<div class="hoch"><label for="a_${a}">${esc((WERTE_STANDARD.rohre[a] || {}).name || a)}, Abstand in m</label><input id="a_${a}" inputmode="decimal" value="${alt[a] ? zahl(alt[a]) : ""}" placeholder="${esc(vorgabeText(a))}"></div>`).join("")}${FUSS()}`, (d, $) => {
    $("#ok").onclick = () => {
      const neu = { ...alt };
      for (const a of l) { const t = $("#a_" + a).value.trim(), v = zahlAus(t); if (!t) delete neu[a]; else if (v >= 0.3 && v <= 10) neu[a] = v; else { $("#f_fehler").textContent = "Abstand: bitte 0,3 bis 10 m eingeben oder leer lassen."; return; } }
      d.remove(); mach("Schellenabstände ändern", (q) => setze(q, { schellen_abstand: neu }));
    };
  });
}
const TEXTFELDER = (kurz, lang) => `<div class="hoch"><label for="k">Kurztext (höchstens ${KURZ_MAX} Zeichen)</label><input id="k" maxlength="${KURZ_MAX}" value="${esc(kurz)}"></div><div class="hoch"><label for="l">Langtext</label><textarea id="l" rows="6">${esc(lang)}</textarea></div>`;
function fenster(html, ok) {
  cad.dialog(`<div class="cw mg">${html}</div>`, (d) => { ok(d, (q) => d.querySelector(q)); d.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); d.querySelector("#ok").click(); } }); });
}
const FUSS = (mehr = "") => `<p id="f_fehler" role="alert" style="color:var(--rot)"></p><div class="reihe"><button class="haupt" id="ok">Übernehmen</button><button id="zu">Abbrechen</button><span class="weit"></span>${mehr}</div>`;

function texte(x) {
  fenster(`<h2>${x.oz ? esc(x.oz) + " · " : ""}${zahl(x.menge)} ${esc(x.einheit)}</h2>${TEXTFELDER(x.kurz, x.lang)}${FUSS(x.geaendert ? `<button id="weg">Vorschlag wiederherstellen</button>` : "")}`, (d, $) => {
    $("#ok").onclick = () => { const kurz = $("#k").value.trim(), lang = $("#l").value.trim(); if (!kurz) { $("#f_fehler").textContent = "Bitte einen Kurztext eingeben."; return; } d.remove(); if (kurz === x.kurz && lang === x.lang) return; const gleich = kurz === x.vorschlag.kurz && lang === x.vorschlag.lang; mach("Text ändern", (q) => textSetzen(q, x.key, gleich ? null : { kurz, lang })); };
    if ($("#weg")) $("#weg").onclick = () => { d.remove(); mach("Vorschlag wiederherstellen", (q) => textSetzen(q, x.key, null)); };
  });
}
function eigene(x) {
  fenster(`<h2>${x ? "Eigene Position ändern" : "Eigene Position"}</h2><div class="hoch"><label for="t">Titel</label><select id="t">${Object.entries(TITEL).map(([k, n]) => `<option value="${k}"${x && x.titel === k ? " selected" : ""}>${n}</option>`).join("")}</select></div>${TEXTFELDER(x ? x.kurz : "", x ? x.lang : "")}
    <div class="paar"><div class="hoch"><label for="m">Menge</label><input id="m" inputmode="decimal" value="${x ? String(x.menge).replace(".", ",") : "1"}"></div><div class="hoch"><label for="e">Einheit</label><select id="e">${EINHEITEN.map((e) => `<option${x && x.einheit === e ? " selected" : ""}>${e}</option>`).join("")}</select></div></div>${FUSS(x ? `<button id="weg">Löschen</button>` : "")}`, (d, $) => {
    $("#ok").onclick = () => { const kurz = $("#k").value.trim(), menge = zahlAus($("#m").value), f = !kurz ? "Bitte einen Kurztext eingeben." : !(menge >= 0.001 && menge < 1e7) ? "Menge: bitte eine Zahl größer als 0 eingeben." : ""; if (f) { $("#f_fehler").textContent = f; return; }
      const neu = { id: x ? x.key : null, titel: $("#t").value, kurz, lang: $("#l").value, menge, einheit: $("#e").value }; d.remove(); mach("Eigene Position", (q) => eigeneSetzen(q, neu)); };
    if ($("#weg")) $("#weg").onclick = () => { d.remove(); mach("Position löschen", (q) => eigeneLoeschen(q, x.key), "Gelöscht. Rückgängig geht in FreeCAD mit Strg+Z."); };
  });
}
