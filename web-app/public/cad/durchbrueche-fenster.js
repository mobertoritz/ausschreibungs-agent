// =====================================================================
//  TGA-CAD – Fenster „Durchbrüche“: suchen, abgleichen, Stand führen, Liste ausgeben. Gerechnet wird in durchbrueche.js.
// =====================================================================
import { ARTEN, REGELN, STATUS, abgleichen, einstellung, geplante, liste, tabelle, unterkante } from "./durchbrueche.js";
import { autoBeschriften } from "./bearbeiten.js";
import { geschosseSortiert } from "./modell.js";
import { STIL, esc, inRuhe, zahlAus } from "./stil.js";

const Z = { geschoss: "", stand: "", beschriften: true, laeuft: false, offen: null, bericht: "" };
let cad, el, uhr, sanft;
const S = STIL + `<style>.db td.n{white-space:nowrap}.db td:nth-child(2){min-width:220px}.db tr.weg td{opacity:.6;text-decoration:line-through}.db tr.weg td:last-child,.db tr.weg td.st{text-decoration:none;opacity:1}.db tr.an td{background:var(--akzent-hell,#eff6ff)}.db select.st{min-height:30px;padding:2px 6px}</style>`;
const summe = (e) => [[e.neu, "neu"], [e.geaendert, "geändert"], [e.gleich, "unverändert"], [e.entfernt, "nicht mehr nötig und gelöscht"], [e.entfallen, "entfallen, waren aber schon angefragt oder freigegeben"]].filter(([l]) => l.length).map(([l, t]) => `${l.length} ${t}`).join(", ");

export function oeffnen(c) {
  cad = c; sanft = inRuhe(malen); cad.bei("projekt", () => { sanft(); pruefenSpaeter(); }); cad.bei("auswahl", sanft); malen(); pruefenSpaeter();
}
// Passen die Durchbrüche noch zu den Leitungen? Läuft kurz nach der letzten Änderung.
function pruefenSpaeter() { clearTimeout(uhr); uhr = setTimeout(() => { if (Z.laeuft) return; try { Z.offen = geplante(cad.projekt).length ? abgleichen(cad.projekt, { probe: true }) : null; } catch (e) { console.error(e); Z.offen = null; } sanft(); }, 700); }
const mach = async (titel, fn, nachher) => { try { const x = await cad.aendern(titel, fn); if (nachher) nachher(x); } catch (e) { cad.meldung(e.message); } malen(); pruefenSpaeter(); };

function suchen() {
  if (Z.laeuft) return; Z.laeuft = true; malen();
  setTimeout(async () => {
    try {
      const r = await cad.aendern("Durchbrüche abgleichen", (p) => {
        const e = abgleichen(p), da = new Set(p.elemente.filter((x) => x.typ === "text").map((x) => x.bezug));
        if (Z.beschriften) for (const g of p.geschosse) { const ids = geplante(p).filter((x) => x.geschoss === g.id && !da.has(x.id)).map((x) => x.id); if (ids.length) autoBeschriften(p, g.id, { ids }); }
        return e;
      });
      Z.bericht = summe(r) ? "Ergebnis: " + summe(r) + "." : "Keine Leitung geht durch eine Wand oder Decke."; Z.offen = null;
    } catch (e) { cad.meldung(e.message); }
    Z.laeuft = false; malen();
  }, 30);
}

function malen() {
  const zu = document.querySelector(".db details"); if (zu) Z.auf = zu.open;
  const p = cad.projekt, alle = liste(p), gs = geschosseSortiert(p), z = alle.filter((x) => (!Z.geschoss || x.e.geschoss === Z.geschoss) && (!Z.stand || (Z.stand === "entfallen" ? x.e.entfallen : x.e.status === Z.stand && !x.e.entfallen)));
  const o = Z.offen, anders = o ? o.neu.length + o.geaendert.length + o.entfernt.length : 0, E = einstellung(p), rohre = p.elemente.some((e) => e.typ === "leitung" || e.typ === "strang");
  const y = document.scrollingElement.scrollTop;
  el = cad.seite(`${S}<div class="cw db"><h2>Durchbrüche</h2><p class="leise">Findet, wo Leitungen durch Wände und Decken gehen, und führt die Liste für Rohbau und Statik. Brandschutz prüft das Programm nicht.</p>
  <div class="reihe"><button class="haupt" id="suchen"${Z.laeuft || !rohre ? " disabled" : ""}>${Z.laeuft ? "Wird gesucht …" : alle.length ? "Neu abgleichen" : "Durchbrüche suchen"}</button><button id="hand">Von Hand setzen …</button><button id="excel"${alle.length ? "" : " disabled"}>Excel-Liste</button>
  <label><input type="checkbox" id="text"${Z.beschriften ? " checked" : ""}> im Plan beschriften</label></div>
  ${Z.bericht ? `<p role="status">${esc(Z.bericht)}</p>` : ""}
  ${anders ? `<div class="hinweis">Die Leitungen haben sich geändert: ${esc(summe({ ...o, gleich: [], entfallen: [] }))}. Bitte neu abgleichen, Nummern und Freigaben bleiben erhalten.</div>` : ""}
  ${alle.length ? `<div class="reihe"><label>Geschoss <select id="g"><option value="">alle</option>${gs.map((g) => `<option value="${esc(g.id)}"${g.id === Z.geschoss ? " selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label>
    <label>Stand <select id="s"><option value="">alle</option>${Object.entries({ ...STATUS, entfallen: "entfällt" }).map(([k, t]) => `<option value="${k}"${k === Z.stand ? " selected" : ""}>${t}</option>`).join("")}</select></label><span class="leise">${z.length === alle.length ? `${alle.length} Durchbrüche` : `${z.length} von ${alle.length}`}</span><span class="weit"></span>
    <label>Alle gezeigten auf <select id="sammel"><option value="">Stand wählen …</option>${Object.entries(STATUS).filter(([k]) => k !== "pruefen").map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label></div>
    ${z.length ? `<table><thead><tr><th>Nr.</th><th>Ort</th><th>Größe</th><th>Leitungen</th><th>Stand</th><th></th></tr></thead><tbody>${z.map((x) => `<tr data-id="${esc(x.id)}" class="${x.e.entfallen ? "weg" : ""} ${cad.auswahl.has(x.id) ? "an" : ""}"><td class="n"><button class="link zeig" title="In der Zeichnung zeigen">${esc(x.nr)}</button></td><td>${esc(x.bauteil)}${x.raum ? ", " + esc(x.raum) : ""}<div class="leise">${esc(x.geschoss)}${x.notiz ? " · " + esc(x.notiz) : ""}</div></td><td class="n">${esc(x.masse)}<div class="leise">${esc(x.lage)}</div></td><td>${esc(x.leitungen.join(", ") || "von Hand")}</td><td class="st">${x.e.entfallen ? "entfällt" : `<select class="st" aria-label="Stand ${esc(x.nr)}">${Object.entries(STATUS).filter(([k]) => k !== "pruefen" || x.e.status === k).map(([k, t]) => `<option value="${k}"${k === x.e.status ? " selected" : ""}>${t}</option>`).join("")}</select>`}</td><td class="n">${x.e.entfallen ? "" : `<button class="link aend">Ändern</button> &nbsp; `}<button class="link loe">Löschen</button></td></tr>`).join("")}</tbody></table>` : `<p class="leer">Kein Durchbruch passt zu dieser Auswahl.</p>`}`
    : `<div class="leer">${rohre ? "Noch keine Durchbrüche. „Durchbrüche suchen“ geht alle Leitungen und Steigstränge im Haus durch." : "Es gibt noch keine Leitungen. Erst Leitungen zeichnen oder verlegen, dann findet das Programm die Durchbrüche. Von Hand setzen geht auch jetzt."}</div>`}
  <details style="margin-top:18px"${Z.auf ? " open" : ""}><summary>Größe der Durchbrüche einstellen</summary><p class="leise">Übliche Erfahrungswerte, keine Normwerte. Gilt beim nächsten Abgleichen.</p><div class="felder">${REGELN.map((r) => `<label for="r_${r.id}"><span>${r.name}<br><span class="leise">${r.hilfe}</span></span></label><span><input id="r_${r.id}" inputmode="decimal" size="6" value="${String(Math.round(E[r.id] * 1000) / 10).replace(".", ",")}"> cm</span>`).join("")}<label for="rund">Einzelne Rohre als runde Bohrung</label><span><input type="checkbox" id="rund"${E.rund ? " checked" : ""}></span></div></details></div>`, (s) => {
    const $ = (q) => s.querySelector(q), id = (e) => e.target.closest("tr").dataset.id;
    $("#suchen").onclick = suchen; $("#text").onchange = (e) => { Z.beschriften = e.target.checked; };
    $("#hand").onclick = () => mass({ breite: 0.2, hoehe: 0.2, uk: 0.3, form: "eckig" }, "Durchbruch von Hand setzen", "In der Zeichnung platzieren", async (w) => { cad.meldung("Jetzt in FreeCAD die Stelle anklicken: auf einer Wand wird es ein Wanddurchbruch, sonst ein Deckendurchbruch."); const n = await cad.werkzeug("durchbruch", w).catch((e) => cad.meldung(e.message)); if (n) cad.meldung("Durchbruch gesetzt."); malen(); });
    $("#excel").onclick = () => cad.tabelle(cad.projekt.name + " Durchbrüche.xlsx", [tabelle(cad.projekt)]).catch((e) => cad.meldung(e.message));
    if ($("#g")) { $("#g").onchange = (e) => { Z.geschoss = e.target.value; malen(); }; $("#s").onchange = (e) => { Z.stand = e.target.value; malen(); };
      $("#sammel").onchange = (e) => { const v = e.target.value, ids = new Set(z.filter((x) => !x.e.entfallen).map((x) => x.id)); if (v && ids.size) mach("Stand ändern", (q) => { for (const x of geplante(q)) if (ids.has(x.id)) x.status = v; }, () => cad.meldung(`${ids.size} Durchbrüche auf „${STATUS[v]}“ gesetzt.`)); else malen(); }; }
    s.querySelectorAll(".zeig").forEach((b) => { b.onclick = (e) => cad.zeigen([id(e)]); });
    s.querySelectorAll("select.st").forEach((b) => { b.onchange = (e) => { const i = id(e), v = e.target.value; mach("Stand ändern", (q) => { q.elemente.find((x) => x.id === i).status = v; }); }; });
    s.querySelectorAll(".loe").forEach((b) => { b.onclick = (e) => { const i = id(e), nr = b.closest("tr").querySelector(".zeig").textContent; mach("Durchbruch löschen", (q) => { q.elemente = q.elemente.filter((x) => x.id !== i && x.bezug !== i); }, () => cad.meldung(`${nr} gelöscht. Rückgängig geht in FreeCAD mit Strg+Z.`)); }; });
    s.querySelectorAll(".aend").forEach((b) => { b.onclick = (e) => { const x = alle.find((y) => y.id === id(e)).e;
      mass({ breite: x.breite, hoehe: x.hoehe, uk: unterkante(x), form: x.form, notiz: x.notiz || "", wand: x.art === "wand" }, `${x.nr} (${ARTEN[x.art].name})`, "Übernehmen", (w) => mach("Durchbruch ändern", (q) => { const y = q.elemente.find((k) => k.id === x.id); if (!y) throw new Error("Diesen Durchbruch gibt es nicht mehr."); const vor = JSON.stringify([y.breite, y.hoehe, y.form, y.z]);
        y.breite = w.breite; y.hoehe = w.form === "rund" ? w.breite : w.hoehe; y.form = w.form; y.notiz = w.notiz; if (y.art === "wand") y.z = Math.round((w.uk + y.hoehe / 2) * 1000) / 1000;
        if (JSON.stringify([y.breite, y.hoehe, y.form, y.z]) !== vor) { y.fest = true; if (["frei", "angefragt"].includes(y.status)) y.status = "pruefen"; } }), true); }; });
    for (const r of REGELN) $("#r_" + r.id).onchange = (e) => { const v = zahlAus(e.target.value) / 100; if (!(v >= r.min && v <= r.max)) { cad.meldung(`${r.name}: bitte ${r.min * 100} bis ${r.max * 100} cm eingeben.`); return malen(); } mach("Durchbrüche einstellen", (q) => { q.einstellungen = { ...q.einstellungen, durchbrueche: { ...(q.einstellungen || {}).durchbrueche, [r.id]: v } }; }); };
    $("#rund").onchange = (e) => { const v = e.target.checked; mach("Durchbrüche einstellen", (q) => { q.einstellungen = { ...q.einstellungen, durchbrueche: { ...(q.einstellungen || {}).durchbrueche, rund: v } }; }); };
  });
  document.scrollingElement.scrollTop = y;
}

// Eingabe der Maße. bestehend: mit Notiz, Unterkante nur bei Wänden
function mass(w, titel, knopf, fertig, bestehend = false) {
  const cm = (x) => String(Math.round(x * 1000) / 10).replace(".", ","), uk = !bestehend || w.wand;
  cad.dialog(`<div class="cw"><h2>${esc(titel)}</h2><form class="felder" style="margin:14px 0"><label for="f">Form</label><select id="f"><option value="eckig">eckig</option><option value="rund"${w.form === "rund" ? " selected" : ""}>rund</option></select>
    <label for="b" id="bn">Breite (cm)</label><input id="b" inputmode="decimal" value="${cm(w.breite)}"><label for="h" class="hh">Höhe (cm)</label><input id="h" class="hh" inputmode="decimal" value="${cm(w.hoehe)}">
    ${uk ? `<label for="u">Unterkante über Fußboden (cm)${bestehend ? "" : ", nur in Wänden"}</label><input id="u" inputmode="decimal" value="${cm(w.uk)}">` : ""}${bestehend ? `<label for="n">Bemerkung</label><input id="n" maxlength="200" value="${esc(w.notiz)}">` : ""}</form><p id="f_fehler" role="alert" style="color:var(--rot,#b42318)"></p><div class="reihe"><button class="haupt" id="ok">${esc(knopf)}</button><button id="zu">Abbrechen</button></div></div>`, (d) => {
    const $ = (q) => d.querySelector(q), form = () => { const r = $("#f").value === "rund"; $("#bn").textContent = r ? "Durchmesser (cm)" : "Breite (cm)"; d.querySelectorAll(".hh").forEach((x) => { x.style.display = r ? "none" : ""; }); }; form(); $("#f").onchange = form;
    const ok = () => { const rund = $("#f").value === "rund", b = zahlAus($("#b").value) / 100, h = rund ? b : zahlAus($("#h").value) / 100, u = uk ? zahlAus($("#u").value) / 100 : 0;
      const f = !(b >= 0.02 && b <= 5) ? `${rund ? "Durchmesser" : "Breite"}: bitte 2 bis 500 cm eingeben.` : !(h >= 0.02 && h <= 5) ? "Höhe: bitte 2 bis 500 cm eingeben." : !(u >= -1 && u <= 10) ? "Unterkante: bitte −100 bis 1000 cm eingeben." : "";
      if (f) { $("#f_fehler").textContent = f; return; } const n = $("#n") ? $("#n").value.trim() : ""; d.remove(); fertig({ breite: b, hoehe: h, uk: u, form: rund ? "rund" : "eckig", notiz: n }); };
    $("#ok").onclick = ok; $("form").onsubmit = (e) => { e.preventDefault(); ok(); }; d.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); ok(); } });
  });
}
