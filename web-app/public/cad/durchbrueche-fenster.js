// =====================================================================
//  TGA-CAD – Fenster „Durchbrüche“: suchen, abgleichen, Stand führen, Liste ausgeben. Gerechnet wird in durchbrueche.js.
// =====================================================================
import { ARTEN, REGELN, STATUS, schlitzTiefe, abgleichen, einstellung, geplante, liste, tabelle, unterkante } from "./durchbrueche.js";
import { autoBeschriften } from "./bearbeiten.js";
import { durchbruchLayouts } from "./layout.js";
import { geschosseSortiert, inWand, istSchlitz } from "./modell.js";
import { GRENZEN, SPALTEN, grenzen } from "./schlitz-grenzen.js";
import { STIL, esc, inRuhe, zahlAus } from "./stil.js";

const Z = { geschoss: "", stand: "", art: "", beschriften: true, laeuft: false, offen: null, bericht: "" };
let cad, el, uhr, sanft;
const S = STIL + `<style>.db td.n{white-space:nowrap}.db td:nth-child(2){min-width:220px}.db tr.weg td{opacity:.6;text-decoration:line-through}.db tr.weg td:last-child,.db tr.weg td.st{text-decoration:none;opacity:1}.db .knapp{color:var(--rot);font-size:13px}.db .urteil{white-space:normal;max-width:260px;font-size:13px}.db .grenzen input{width:4.5em}.db .grenzen th{white-space:normal;vertical-align:bottom}</style>`;
const mz = (n, e, m) => `${n} ${n === 1 ? e : m}`, zaehlen = (l) => { const s = l.filter((x) => istSchlitz(x.e)).length, d = l.length - s; return [d || !s ? mz(d, "Durchbruch", "Durchbrüche") : "", s ? mz(s, "Schlitz", "Schlitze") : ""].filter(Boolean).join(", "); };
const summe = (e) => [[e.neu, "neu"], [e.geaendert, "geändert"], [e.gleich, "unverändert"], [e.entfernt, "nicht mehr nötig und gelöscht"], [e.entfallen, "entfallen, waren aber schon angefragt oder freigegeben"]].filter(([l]) => l.length).map(([l, t]) => `${l.length} ${t}`).join(", ");

export function oeffnen(c) {
  cad = c; sanft = inRuhe(malen); cad.bei("projekt", () => { sanft(); pruefenSpaeter(); }); cad.bei("auswahl", sanft); malen(); pruefenSpaeter();
}
// Passen die Durchbrüche noch zu den Leitungen? Läuft kurz nach der letzten Änderung.
function pruefenSpaeter() { clearTimeout(uhr); uhr = setTimeout(() => { if (Z.laeuft) return; try { Z.offen = geplante(cad.projekt).length ? abgleichen(cad.projekt, { probe: true }) : null; } catch (e) { console.error(e); Z.offen = null; } sanft(); }, 700); }
const mach = async (titel, fn, nachher) => { try { const x = await cad.aendern(titel, fn); if (nachher) nachher(x); } catch (e) { cad.meldung(e.message); } malen(); pruefenSpaeter(); };

function suchen(plan = false) {
  if (Z.laeuft) return; Z.laeuft = true; malen();
  setTimeout(async () => {
    try {
      const r = await cad.aendern("Durchbrüche und Schlitze abgleichen", (p) => {
        const e = abgleichen(p), da = new Set(p.elemente.filter((x) => x.typ === "text").map((x) => x.bezug));
        if (Z.beschriften) for (const g of p.geschosse) { const ids = geplante(p).filter((x) => x.geschoss === g.id && !da.has(x.id)).map((x) => x.id); if (ids.length) autoBeschriften(p, g.id, { ids }); }
        if (plan) durchbruchLayouts(p);
        return e;
      });
      Z.bericht = summe(r) ? "Ergebnis: " + summe(r) + "." : "Keine Leitung geht durch eine Wand oder Decke, und keine läuft in einer Wand."; Z.offen = null;
      if (plan) { if ((cad.projekt.layouts || []).some((l) => (l.gewerke || [])[0] === "durchbruch")) await cad.fenster("plaene"); else cad.meldung("Es gibt noch keinen Durchbruch für einen Plan."); }
    } catch (e) { cad.meldung(e.message); }
    Z.laeuft = false; malen();
  }, 30);
}

function malen() {
  const zu = document.querySelector(".db details"); if (zu) Z.auf = zu.open;
  const p = cad.projekt, alle = liste(p), gs = geschosseSortiert(p), z = alle.filter((x) => (!Z.geschoss || x.e.geschoss === Z.geschoss) && (!Z.art || (Z.art === "s") === istSchlitz(x.e)) && (!Z.stand || (Z.stand === "entfallen" ? x.e.entfallen : x.e.status === Z.stand && !x.e.entfallen)));
  const o = Z.offen, anders = o ? o.neu.length + o.geaendert.length + o.entfernt.length : 0, E = einstellung(p), rohre = p.elemente.some((e) => e.typ === "leitung" || e.typ === "strang");
  const y = document.scrollingElement.scrollTop;
  el = cad.seite(`${S}<div class="cw db"><p class="leise">Findet, wo Leitungen durch Wände und Decken gehen oder in einer Wand liegen, und führt die Liste für Rohbau und Statik. Leitungen vor der Wand brauchen keinen Schlitz. Brandschutz prüft das Programm nicht. Was bei Schlitzen in tragenden Wänden erlaubt ist, sagt eine ungeprüfte Tabelle (unten bei „Größen einstellen“), das letzte Wort hat der Statiker.</p>
  <div class="reihe"><button class="haupt" id="suchen"${Z.laeuft || !rohre ? " disabled" : ""}>${Z.laeuft ? "Wird gesucht …" : alle.length ? "Neu abgleichen" : "Durchbrüche und Schlitze suchen"}</button><button id="dbplan"${Z.laeuft || !(rohre || alle.length) ? " disabled" : ""} title="Je Geschoss ein Plan mit allen Durchbrüchen, Größen und Maßen, als PDF und DXF">Durchbruchsplan erstellen</button><button id="schacht" title="Leitungen wählen, die Schachtgröße ergibt sich von selbst">Schacht setzen …</button><button id="hand">Von Hand setzen …</button><button id="excel"${alle.length ? "" : " disabled"}>Excel-Liste</button>
  <label><input type="checkbox" id="text"${Z.beschriften ? " checked" : ""}> im Plan beschriften</label></div>
  ${Z.bericht ? `<p role="status">${esc(Z.bericht)}</p>` : ""}
  ${anders ? `<div class="hinweis">Die Leitungen haben sich geändert: ${esc(summe({ ...o, gleich: [], entfallen: [] }))}. Bitte neu abgleichen, Nummern und Freigaben bleiben erhalten.</div>` : ""}
  ${alle.length ? `<div class="reihe"><label>Geschoss <select id="g"><option value="">alle</option>${gs.map((g) => `<option value="${esc(g.id)}"${g.id === Z.geschoss ? " selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label>
    <label>Art <select id="a"><option value="">alle</option><option value="d"${Z.art === "d" ? " selected" : ""}>Durchbrüche</option><option value="s"${Z.art === "s" ? " selected" : ""}>Schlitze</option></select></label>
    <label>Stand <select id="s"><option value="">alle</option>${Object.entries({ ...STATUS, entfallen: "entfällt" }).map(([k, t]) => `<option value="${k}"${k === Z.stand ? " selected" : ""}>${t}</option>`).join("")}</select></label><span class="leise">${z.length === alle.length ? `${zaehlen(alle)}` : `${z.length} von ${alle.length}`}</span><span class="weit"></span>
    <label>Alle gezeigten auf <select id="sammel"><option value="">Stand wählen …</option>${Object.entries(STATUS).filter(([k]) => k !== "pruefen").map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label></div>
    ${z.length ? `<table><thead><tr><th>Nr.</th><th>Ort</th><th>Größe</th><th>Leitungen</th><th>Stand</th><th></th></tr></thead><tbody>${z.map((x) => `<tr data-id="${esc(x.id)}" class="${x.e.entfallen ? "weg" : ""} ${cad.auswahl.has(x.id) ? "an" : ""}"><td class="n"><button class="link zeig" title="In der Zeichnung zeigen">${esc(x.nr)}</button></td><td>${istSchlitz(x.e) ? esc(x.art) + ", " : ""}${esc(x.bauteil)}${x.raum ? ", " + esc(x.raum) : ""}<div class="leise">${esc(x.geschoss)}${x.notiz ? " · " + esc(x.notiz) : ""}</div></td><td class="n">${esc(x.masse)}<div class="leise">${esc(x.lage)}</div>${x.rest == null || x.e.entfallen ? "" : `<div class="${x.knapp ? "knapp" : "leise"}">${x.rest < 0.001 ? "geht durch die ganze Wand" : `${x.knapp ? "nur " : ""}${cm(x.rest)} cm Wand bleiben`}</div>`}${x.schlitz ? `<div class="urteil ${x.schlitz.stufe === "statiker" && x.e.status !== "frei" ? "knapp" : "leise"}">${esc(x.schlitz.text)}</div>` : ""}</td><td>${esc(x.leitungen.join(", ") || "von Hand")}</td><td class="st">${x.e.entfallen ? "entfällt" : `<select class="st" aria-label="Stand ${esc(x.nr)}">${Object.entries(STATUS).filter(([k]) => k !== "pruefen" || x.e.status === k).map(([k, t]) => `<option value="${k}"${k === x.e.status ? " selected" : ""}>${t}</option>`).join("")}</select>`}</td><td class="n">${x.e.entfallen ? "" : `<button class="link aend">Ändern</button> &nbsp; `}<button class="link loe">Löschen</button></td></tr>`).join("")}</tbody></table>` : `<p class="leer">Nichts passt zu dieser Auswahl.</p>`}`
    : `<div class="leer">${rohre ? "Noch keine Durchbrüche oder Schlitze. „Durchbrüche und Schlitze suchen“ geht alle Leitungen und Steigstränge im Haus durch." : "Es gibt noch keine Leitungen. Erst Leitungen zeichnen oder verlegen, dann findet das Programm Durchbrüche und Schlitze. Ein Schacht mit Leitungen geht auch ohne Gebäude: „Schacht setzen …“."}</div>`}
  <details style="margin-top:18px"${Z.auf ? " open" : ""}><summary>Größen einstellen</summary><p class="leise">Übliche Erfahrungswerte, keine Normwerte. Gilt beim nächsten Abgleichen.</p><div class="felder">${REGELN.map((r) => `<label for="r_${r.id}"><span>${r.name}<br><span class="leise">${r.hilfe}</span></span></label><span><input id="r_${r.id}" inputmode="decimal" size="6" value="${String(Math.round(E[r.id] * 1000) / 10).replace(".", ",")}"> cm</span>`).join("")}<label for="rund">Einzelne Rohre als runde Bohrung</label><span><input type="checkbox" id="rund"${E.rund ? " checked" : ""}></span></div>
  <h3>Schlitze in tragenden Wänden ohne Statiker</h3><p class="leise">Aus einem Merkblatt zum Eurocode 6 von 2015, ungeprüft: nicht mit der Norm abgeglichen. Alles in cm, 0 heißt nicht erlaubt. Gilt sofort. Ob eine Wand trägt, weiß das Programm nicht und rechnet deshalb immer so.</p>
  <table class="grenzen"><thead><tr><th>Wand ab</th>${SPALTEN.map((x) => `<th>${x.name}</th>`).join("")}</tr></thead><tbody>${grenzen(p).map((r) => `<tr><td class="n">${cm(r.ab)}</td>${SPALTEN.map((x) => `<td><input data-ab="${r.ab}" data-sp="${x.id}" inputmode="decimal" aria-label="Wand ab ${cm(r.ab)} cm, ${x.name}" value="${cm(r[x.id])}"></td>`).join("")}</tr>`).join("")}</tbody></table>
  <div class="reihe"><button id="grenz0"${JSON.stringify(grenzen(p)) === JSON.stringify(GRENZEN) ? " disabled" : ""}>Tabelle zurücksetzen</button></div></details></div>`, (s) => {
    const $ = (q) => s.querySelector(q), id = (e) => e.target.closest("tr").dataset.id;
    $("#suchen").onclick = () => suchen(); $("#dbplan").onclick = () => suchen(true); $("#schacht").onclick = () => { cad.meldung("Weiter geht es in FreeCAD."); cad.werkzeug("schacht").catch((e) => cad.meldung(e.message)); }; $("#text").onchange = (e) => { Z.beschriften = e.target.checked; };
    $("#hand").onclick = () => mass({ breite: 0.2, hoehe: 0.2, uk: 0.3, form: "eckig", tiefe: 0.1 }, "Durchbruch oder Schlitz von Hand setzen", "In der Zeichnung platzieren", async (w) => { cad.meldung(w.schlitz ? "Jetzt in FreeCAD die Wand anklicken, auf der Seite, auf der der Schlitz liegen soll." : "Jetzt in FreeCAD die Stelle anklicken: auf einer Wand wird es ein Wanddurchbruch, sonst ein Deckendurchbruch."); const n = await cad.werkzeug("durchbruch", w).catch((e) => cad.meldung(e.message)); if (n) cad.meldung(w.schlitz ? "Schlitz gesetzt." : "Durchbruch gesetzt."); malen(); });
    $("#excel").onclick = () => cad.tabelle(cad.projekt.name + " Durchbrüche und Schlitze.xlsx", [tabelle(cad.projekt)]).catch((e) => cad.meldung(e.message));
    if ($("#g")) { $("#g").onchange = (e) => { Z.geschoss = e.target.value; malen(); }; $("#a").onchange = (e) => { Z.art = e.target.value; malen(); }; $("#s").onchange = (e) => { Z.stand = e.target.value; malen(); };
      $("#sammel").onchange = (e) => { const v = e.target.value, ids = new Set(z.filter((x) => !x.e.entfallen).map((x) => x.id)); if (v && ids.size) mach("Stand ändern", (q) => { for (const x of geplante(q)) if (ids.has(x.id)) x.status = v; }, () => cad.meldung(`${ids.size} auf „${STATUS[v]}“ gesetzt.`)); else malen(); }; }
    s.querySelectorAll(".zeig").forEach((b) => { b.onclick = (e) => cad.zeigen([id(e)]); });
    s.querySelectorAll("select.st").forEach((b) => { b.onchange = (e) => { const i = id(e), v = e.target.value; mach("Stand ändern", (q) => { q.elemente.find((x) => x.id === i).status = v; }); }; });
    s.querySelectorAll(".loe").forEach((b) => { b.onclick = (e) => { const i = id(e), nr = b.closest("tr").querySelector(".zeig").textContent; mach("Löschen", (q) => { q.elemente = q.elemente.filter((x) => x.id !== i && x.bezug !== i); }, () => cad.meldung(`${nr} gelöscht. Rückgängig geht in FreeCAD mit Strg+Z.`)); }; });
    s.querySelectorAll(".aend").forEach((b) => { b.onclick = (e) => { const x = alle.find((y) => y.id === id(e)).e;
      mass({ breite: x.breite, hoehe: x.hoehe, uk: unterkante(x), form: x.form, notiz: x.notiz || "", wand: inWand(x), schlitz: istSchlitz(x) ? x.art : "", tiefe: x.tiefe, dicke: istSchlitz(x) ? (cad.projekt.elemente.find((k) => k.id === x.wand) || {}).dicke : 0 }, `${x.nr} (${ARTEN[x.art].name})`, "Übernehmen", (w) => mach(istSchlitz(x) ? "Schlitz ändern" : "Durchbruch ändern", (q) => { const y = q.elemente.find((k) => k.id === x.id); if (!y) throw new Error("Diesen Eintrag gibt es nicht mehr."); const vor = JSON.stringify([y.breite, y.hoehe, y.form, y.z, y.tiefe]);
        y.breite = w.breite; y.hoehe = w.form === "rund" ? w.breite : w.hoehe; y.form = w.form; y.notiz = w.notiz; if (inWand(y)) y.z = Math.round((w.uk + y.hoehe / 2) * 1000) / 1000; if (istSchlitz(y)) schlitzTiefe(y, w.tiefe);
        if (JSON.stringify([y.breite, y.hoehe, y.form, y.z, y.tiefe]) !== vor) { y.fest = true; if (["frei", "angefragt"].includes(y.status)) y.status = "pruefen"; } }), true); }; });
    for (const r of REGELN) $("#r_" + r.id).onchange = (e) => { const v = zahlAus(e.target.value) / 100; if (!(v >= r.min && v <= r.max)) { cad.meldung(`${r.name}: bitte ${r.min * 100} bis ${r.max * 100} cm eingeben.`); return malen(); } mach("Durchbrüche einstellen", (q) => { q.einstellungen = { ...q.einstellungen, durchbrueche: { ...(q.einstellungen || {}).durchbrueche, [r.id]: v } }; }); };
    const grenze = (fn) => mach("Schlitz-Tabelle ändern", (q) => { const d = { ...(q.einstellungen || {}).durchbrueche }; fn(d); q.einstellungen = { ...q.einstellungen, durchbrueche: d }; });
    s.querySelectorAll(".grenzen input").forEach((b) => { b.onchange = () => { const v = zahlAus(b.value) / 100, { ab, sp } = b.dataset; if (!(v >= 0 && v <= 1)) { cad.meldung("Bitte 0 bis 100 cm eingeben."); return malen(); } grenze((d) => { d.grenzen = { ...d.grenzen, [ab]: { ...(d.grenzen || {})[ab], [sp]: v } }; }); }; });
    $("#grenz0").onclick = () => grenze((d) => { delete d.grenzen; });
    $("#rund").onchange = (e) => { const v = e.target.checked; mach("Durchbrüche einstellen", (q) => { q.einstellungen = { ...q.einstellungen, durchbrueche: { ...(q.einstellungen || {}).durchbrueche, rund: v } }; }); };
  });
  document.scrollingElement.scrollTop = y;
}

const cm = (x) => String(Math.round(x * 1000) / 10).replace(".", ",");
// Eingabe der Maße. bestehend: mit Notiz, Unterkante nur bei Wänden
function mass(w, titel, knopf, fertig, bestehend = false) {
  const uk = !bestehend || w.wand;
  cad.dialog(`<div class="cw"><h2>${esc(titel)}</h2><form class="felder" style="margin:14px 0;grid-template-columns:1fr 190px">${w.schlitz ? "" : `<label for="f">Form</label><select id="f"><option value="eckig">${bestehend ? "eckig" : "Durchbruch eckig"}</option><option value="rund"${w.form === "rund" ? " selected" : ""}>${bestehend ? "rund" : "Durchbruch rund"}</option>${bestehend ? "" : `<option value="senkrecht">Schlitz senkrecht</option><option value="waagerecht">Schlitz waagerecht</option>`}</select>`}
    <label for="b" id="bn">Breite (cm)</label><input id="b" inputmode="decimal" value="${cm(w.breite)}"><label for="h" class="hh">Höhe (cm)</label><input id="h" class="hh" inputmode="decimal" value="${cm(w.hoehe)}">
    <label for="t" class="tt">Tiefe (cm)</label><input id="t" class="tt" inputmode="decimal" value="${cm(w.tiefe ?? 0.1)}">
    ${uk ? `<label for="u" id="un">Unterkante über Fußboden (cm)</label><input id="u" inputmode="decimal" value="${cm(w.uk)}">` : ""}${bestehend ? `<label for="n">Bemerkung</label><input id="n" maxlength="200" value="${esc(w.notiz)}">` : ""}</form><p id="f_fehler" role="alert" style="color:var(--rot)"></p><div class="reihe"><button class="haupt" id="ok">${esc(knopf)}</button><button id="zu">Abbrechen</button></div></div>`, (d) => {
    const $ = (q) => d.querySelector(q), art = () => w.schlitz || $("#f").value, istS = () => art() === "senkrecht" || art() === "waagerecht"; let war = "";
    const zeig = (k, an) => d.querySelectorAll(k).forEach((x) => { x.style.display = an ? "" : "none"; });
    const form = () => {
      const f = art(); $("#bn").textContent = f === "rund" ? "Durchmesser (cm)" : f === "waagerecht" ? "Länge (cm)" : "Breite (cm)"; zeig(".hh", f !== "rund"); zeig(".tt", istS());
      if ($("#un") && !bestehend) $("#un").textContent = "Unterkante über Fußboden (cm)" + (istS() ? "" : ", nur in Wänden");
      if (!w.schlitz && war && istS()) { $("#b").value = f === "senkrecht" ? "20" : "100"; $("#h").value = f === "senkrecht" ? "100" : "10"; } // übliche Startwerte, frei änderbar
      war = f;
    }; form(); if ($("#f")) $("#f").onchange = form;
    const ok = () => { const f = art(), rund = f === "rund", S = istS(), b = zahlAus($("#b").value) / 100, h = rund ? b : zahlAus($("#h").value) / 100, u = uk ? zahlAus($("#u").value) / 100 : 0, t = S ? zahlAus($("#t").value) / 100 : 0, max = S ? 20 : 5, bn = rund ? "Durchmesser" : f === "waagerecht" ? "Länge" : "Breite", von = (n) => `${n}: bitte 2 bis ${max * 100} cm eingeben.`;
      const x = !(b >= 0.02 && b <= max) ? von(bn) : !(h >= 0.02 && h <= max) ? von("Höhe") : S && !(t >= 0.01 && t <= (w.dicke || 1)) ? `Tiefe: bitte 1 bis ${cm(w.dicke || 1)} cm eingeben${w.dicke ? ", so dick ist die Wand" : ""}.` : !(u >= -1 && u <= 10) ? "Unterkante: bitte −100 bis 1000 cm eingeben." : "";
      if (x) { $("#f_fehler").textContent = x; return; } const n = $("#n") ? $("#n").value.trim() : ""; d.remove(); fertig({ breite: b, hoehe: h, uk: u, form: rund ? "rund" : "eckig", notiz: n, ...(S ? { schlitz: f, tiefe: t } : {}) }); };
    $("#ok").onclick = ok; $("form").onsubmit = (e) => { e.preventDefault(); ok(); }; d.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); ok(); } });
  });
}
