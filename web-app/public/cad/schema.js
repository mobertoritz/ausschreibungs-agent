// =====================================================================
//  TGA-CAD – Fenster „Schema Abwasser“
//  Zwei Wege: aus dem gezeichneten Grundriss erzeugen oder Fallstränge, Gegenstände und Kanal direkt setzen.
//  Gespeichert wird im Projekt unter einstellungen.schemaAbwasser, immer über cad.aendern().
//  Daten: schema-modell.js · Zeichnung: schema-bild.js · Dimensionen: rechnen/abwasser.js
// =====================================================================
import * as S from "./schema-modell.js";
import { schemaZeichnen, bildSvg, zielBei, symbolSvg, einbauSvg } from "./schema-bild.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";
import { KATALOG_GRUPPEN } from "./katalog.js";

const klon = (x) => JSON.parse(JSON.stringify(x));
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const kommaZahl = (t) => { const s = String(t).trim().replace(",", "."); if (!s) return null; const v = Number(s); return Number.isFinite(v) ? v : NaN; };
const zeig = (v) => (v == null ? "" : String(v).replace(".", ","));
const UNGEPRUEFT = "Dimensionen: noch nicht mit der Norm geprüft.";
const K_WERTE = [[0.5, "Wohnen, Büro (0,5)"], [0.7, "Schule, Hotel, Krankenhaus (0,7)"], [1, "Öffentliche Anlagen (1,0)"]];

const C = WERTE_STANDARD.regen.c, OBERFLAECHEN = [[C.dach, "Dach oder Asphalt"], [C.pflaster, "Pflaster"], [C.kiesdach, "Kiesdach"], [C.kies, "Kies, Pflaster mit Fugen"], [C.gruendach, "Gründach"], [C.rasen, "Rasen, dickes Gründach"]].map(([c, n]) => [c, `${n} (${String(c).replace(".", ",")})`]);

const IC = {
  zurueck: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', vor: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  zu: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', ganz: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  zeiger: '<path d="m5 3 6 17 2.5-7L20 10.5z"/>', einst: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
};
const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

function stil() {
  if (document.getElementById("schemaStil")) return;
  const l = document.createElement("link"); l.id = "schemaStil"; l.rel = "stylesheet"; l.href = "/cad/schema.css"; document.head.appendChild(l);
}

export function oeffnen(cad) {
  document.querySelector(".schemafenster")?.remove();
  stil();
  const W = document.createElement("div");
  W.className = "schemafenster"; W.setAttribute("role", "dialog"); W.setAttribute("aria-label", "Schema Abwasser");
  document.body.appendChild(W);
  let schema = S.schemaLesen((cad.projekt.einstellungen || {}).schemaAbwasser), erg = { teile: {}, meldungen: [] }, bild = null;
  let auswahl = null, werkzeug = null, amGrund = false, zoom = 0, vonHand = false, px = 0, py = 0, meldungZeit = 0;
  const zurueck = [], vor = [];
  // In FreeCAD ist das Schema ein eigenes Programmfenster mit eigenem Schließkreuz und bleibt neben der Zeichnung offen
  const eigenes = !!cad.schliessen, zuKnopf = eigenes ? "" : `<button class="sc-ikon" data-tu="schliessen" title="Schließen" aria-label="Schließen">${ic("zu")}</button>`;
  let abmelden = null;
  const q = (s) => W.querySelector(s);

  function schliessen() { window.removeEventListener("keydown", taste, true); window.removeEventListener("resize", groesse); if (abmelden) abmelden(); W.remove(); }
  function imPlanZeigen(els) { if (eigenes) melden("In der Zeichnung markiert."); else schliessen(); cad.zeigen(els); }
  function melden(t) { const m = q(".sc-meldung"); if (!m) return; m.textContent = t; m.classList.add("an"); clearTimeout(meldungZeit); meldungZeit = setTimeout(() => m.classList.remove("an"), 4200); }

  // --- Ändern, Rückgängig, Speichern ---
  function ablegen(titel) {
    const s = schema && klon(schema);
    const fertig = cad.aendern(titel, (p) => { p.einstellungen = p.einstellungen || {}; if (s) p.einstellungen.schemaAbwasser = s; else delete p.einstellungen.schemaAbwasser; });
    Promise.resolve(fertig).catch((e) => melden("Das Schema wurde nicht gespeichert: " + e.message));
  }
  function aendern(titel, fn) {
    const vorher = schema && klon(schema);
    try { fn(schema); } catch (e) { schema = vorher; melden(e.message); return false; }
    zurueck.push(vorher); if (zurueck.length > 100) zurueck.shift(); vor.length = 0;
    q(".sc-meldung")?.classList.remove("an");
    if (schema) S.aufraeumen(schema);
    ablegen(titel); neu();
    return true;
  }
  function schritt(von, nach) {
    if (!von.length) return;
    nach.push(schema && klon(schema)); const warLeer = !schema; schema = von.pop(); auswahl = null;
    ablegen("Schema: Schritt zurück oder vor");
    if (!schema || warLeer) rahmen(); else neu();
  }
  // In der Zeichnung hat sich etwas geändert: Hinweis „veraltet“ sofort zeigen, nach Rückgängig in FreeCAD den dortigen Stand übernehmen
  const sortiert = (x) => JSON.stringify(x ?? null, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  function vonAussen() {
    const neuer = S.schemaLesen((cad.projekt.einstellungen || {}).schemaAbwasser);
    if (sortiert(neuer) !== sortiert(schema && S.schemaLesen(klon(schema)))) {
      zurueck.length = vor.length = 0; // die alten Schritte gehören zu einem anderen Stand oder Projekt
      schema = neuer; auswahl = null; rahmen();
      return melden("Der Stand aus FreeCAD wurde geladen.");
    }
    if (q(".sc-start")) return start();
    banner(); if (!vonHand) einpassen(); if (!q(".sc-seite").contains(document.activeElement)) seite();
  }
  const veraltet = () => schema && schema.quelle === "grundriss" && schema.stempel !== S.planStempel(cad.projekt);

  // =====================================================================
  //  Start: zwei Wege
  // =====================================================================
  function start() {
    werkzeug = null; auswahl = null;
    const p = cad.projekt, probe = S.schemaAusProjekt(p), g = probe.schema ? S.gegenstaende(probe.schema.teile).length : 0, st = probe.schema ? S.straenge(probe.schema).length : 0;
    const lose = probe.hinweise.filter((h) => h.stufe === "fehler").map((h) => h.text);
    const mehrere = p.geschosse.length > 1;
    W.innerHTML = `<header class="sc-kopf"><h2>Schema Abwasser</h2><span class="sc-weit"></span>${schema ? `<button data-tu="abbrechen">Abbrechen</button>` : ""}${zuKnopf}</header>
      <div class="sc-start"><div class="sc-wege">
        <section><h3>Aus dem Grundriss</h3>
          ${probe.schema ? `<p>${g} ${g === 1 ? "Gegenstand" : "Gegenstände"} und ${st} ${st === 1 ? "Fallstrang" : "Fallstränge"} in ${p.geschosse.length} ${p.geschosse.length === 1 ? "Geschoss" : "Geschossen"} gefunden.</p>${lose.length ? `<ul class="sc-warn">${lose.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
          <button class="sc-haupt" data-tu="ausPlan">Schema erzeugen</button>`
          : `<p>Im Grundriss sind noch keine Gegenstände mit Abwasserleitungen verbunden.</p>${lose.length ? `<ul class="sc-warn">${lose.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}<p>Setze dort Gegenstände, zeichne die Leitungen bis zum Kanalanschluss${eigenes ? ". Dieses Fenster merkt die Änderung von selbst." : " und öffne das Schema dann noch einmal."}</p>`}</section>
        <section><h3>Direkt zeichnen</h3><p>Fallstränge, Gegenstände und Kanalanschluss selbst setzen. Die Leitungen und Dimensionen entstehen von allein.</p>
          ${mehrere ? `<p>Die ${p.geschosse.length} Geschosse kommen aus dem Projekt.</p>` : `<div class="sc-reihe"><label>Obergeschosse<input id="scOg" type="number" inputmode="numeric" min="0" max="20" value="2"></label><label class="sc-haken"><input id="scKg" type="checkbox"> Mit Keller</label></div>`}
          <button class="${probe.schema ? "" : "sc-haupt"}" data-tu="frei">Leeres Schema anlegen</button></section>
      </div></div><div class="sc-meldung" role="status"></div>`;
  }
  function ausPlan() {
    const r = S.schemaAusProjekt(cad.projekt);
    if (!r.schema) { melden("Im Grundriss sind keine verbundenen Abwasserleitungen."); return; }
    const alt = schema; r.schema.k = alt ? alt.k : undefined; if (alt && alt.regen_r) r.schema.regen_r = r.schema.regen_r || alt.regen_r; if (alt) { r.schema.titel = alt.titel; r.schema.rueckstauebene = alt.rueckstauebene; }
    aendernNeu("Schema aus Grundriss erzeugt", r.schema);
  }
  function aendernNeu(titel, s) { zurueck.push(schema && klon(schema)); vor.length = 0; schema = s; ablegen(titel); auswahl = null; rahmen(); }
  function freiAnlegen() {
    const s = S.neuesSchema(cad.projekt);
    if (s.geschosse.length === 1) {
      const n = Math.max(0, Math.min(20, Math.round(Number((q("#scOg") || {}).value) || 0)));
      for (let i = 0; i < n; i++) S.geschossDazu(s, "oben");
      if ((q("#scKg") || {}).checked) S.geschossDazu(s, "unten");
    }
    aendernNeu("Schema angelegt", s);
    werkzeugWaehlen("strang");
  }

  // =====================================================================
  //  Arbeitsfläche
  // =====================================================================
  function rahmen() {
    if (!schema) return start();
    const arten = S.schemaArten().map((k) => [k.gruppe, k.art, k.name, symbolSvg(k.art)]);
    const gruppen = [...new Set(arten.map((k) => k[0]))].map((g) => [KATALOG_GRUPPEN[g], arten.filter((k) => k[0] === g).map((k) => k.slice(1))]);
    gruppen.push(["Einbauteile", Object.entries(S.EINBAU).map(([k, n]) => ["einbau:" + k, n, einbauSvg(k)])]);
    W.innerHTML = `<header class="sc-kopf"><h2>Schema Abwasser</h2>
        <button class="sc-ikon" data-tu="zurueck" title="Rückgängig (Strg+Z)" aria-label="Rückgängig">${ic("zurueck")}</button><button class="sc-ikon" data-tu="vor" title="Wiederholen (Strg+Y)" aria-label="Wiederholen">${ic("vor")}</button>
        <span class="sc-weit"></span>
        <button data-tu="neustart" class="sc-nurpc">Neu erzeugen</button><button data-tu="dxf">DXF</button><button data-tu="pdf">PDF</button>
        <button class="sc-ikon sc-nurhandy" data-tu="blatt" title="Einstellungen und Hinweise" aria-label="Einstellungen und Hinweise">${ic("einst")}<i class="sc-punkt" hidden></i></button>
        ${zuKnopf}</header>
      <div class="sc-mitte">
        <nav class="sc-palette" aria-label="Setzen">
          <button data-werkzeug="" title="Auswählen und ziehen (Esc)">${ic("zeiger")}<span>Auswahl</span></button>
          <button data-werkzeug="strang"><svg viewBox="-6 -9 12 10" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".7"><path d="M0 1V-5"/><path d="M0-5V-9" stroke-dasharray="1 .7"/></g></svg><span>Fallstrang</span></button>
          <button data-werkzeug="regenstrang"><svg viewBox="-6 -9 12 10" aria-hidden="true"><g fill="none" stroke="#0b7fc7" stroke-width=".7"><path d="M0 1V-7M-4-9L-1-7H1L4-9"/></g></svg><span>Regenstrang</span></button>
          <button data-werkzeug="kanal"><svg viewBox="-6 -9 12 10" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".7"><circle cx="2" cy="-4" r="3"/><path d="M-6-4h5"/></g></svg><span>Kanal</span></button>
          <input type="search" class="sc-suche" data-suche placeholder="Gegenstand suchen" aria-label="Gegenstand suchen" autocomplete="off">
          ${gruppen.map(([name, liste], i) => `<details${i ? "" : " open"}><summary>${name}</summary>${liste.map(([w, n, bild]) => `<button data-werkzeug="${w}" title="${esc(n)}">${bild}<span>${esc(n.replace(/ \d+ ×.*$/, ""))}</span></button>`).join("")}</details>`).join("")}
          <p class="sc-klein" data-nichts hidden>Nichts gefunden.</p>
          <label class="sc-haken sc-grund"><input type="checkbox" data-grund${amGrund ? " checked" : ""}> Direkt an die Grundleitung</label>
        </nav>
        <div class="sc-flaeche"><div class="sc-blatt"></div><div class="sc-vorschau" hidden></div><div class="sc-banner"></div><div class="sc-leer" hidden></div>
          <div class="sc-zoom"><button class="sc-ikon" data-tu="groesser" aria-label="Größer">${ic("plus")}</button><button class="sc-ikon" data-tu="kleiner" aria-label="Kleiner">${ic("minus")}</button><button class="sc-ikon" data-tu="ganz" title="Alles zeigen" aria-label="Alles zeigen">${ic("ganz")}</button></div></div>
        <aside class="sc-seite"></aside>
      </div><div class="sc-meldung" role="status"></div>`;
    flaecheBinden();
    zoom = 0; vonHand = false; neu(); werkzeugWaehlen(null);
    // Beim ersten Öffnen kommt die Gestaltung erst nach der Zeichnung an, dann noch einmal einpassen
    new ResizeObserver(() => { if (!vonHand) groesse(); }).observe(q(".sc-flaeche"));
  }
  function neu() {
    if (!q(".sc-blatt")) return rahmen();
    if (auswahl && !gibtEs(auswahl)) auswahl = null;
    erg = S.schemaRechnen(schema);
    malen(); seite();
    banner();
    if (!zoom || !vonHand) einpassen(); else lage();
    q('[data-tu="zurueck"]').disabled = !zurueck.length; q('[data-tu="vor"]').disabled = !vor.length;
    const leer = !schema.teile.length;
    for (const t of ["dxf", "pdf"]) q(`[data-tu="${t}"]`).disabled = leer;
    const l = q(".sc-leer"); l.hidden = !leer || !!werkzeug;
    if (leer) l.innerHTML = `<p>Noch leer. Beginne mit einem Fallstrang.</p><button class="sc-haupt" data-tu="strangSetzen">Fallstrang setzen</button>`;
  }
  const gibtEs = (a) => a === "blatt" || a === "kanal?" || (schema.kanal && schema.kanal.id === a) || (a.startsWith("geschoss=") ? schema.geschosse.some((g) => g.id === a.slice(9)) : !!S.finden(schema, a.split(":")[0]));
  function malen() {
    bild = schemaZeichnen(schema, erg, { untertitel: cad.projekt.name });
    q(".sc-blatt").innerHTML = bildSvg(bild, cad.projekt.layer, { auswahl, bedienbar: true });
  }
  function banner() {
    const b = q(".sc-banner"), h = [];
    if (veraltet()) h.push(`<div class="sc-hinweis">Der Grundriss wurde geändert. <button data-tu="ausPlan">Schema neu erzeugen</button></div>`);
    if (schema.teile.some((t) => !t.ende) && !schema.kanal) h.push(`<div class="sc-hinweis rot">Der Kanalanschluss fehlt. <button data-tu="kanalSetzen">Kanal setzen</button></div>`);
    b.innerHTML = h.join("");
  }

  // --- Zoom und Verschieben ---
  function lage() {
    const s = q(".sc-blatt svg"); if (!s) return;
    s.style.width = bild.breite * zoom + "px"; s.style.height = bild.hoehe * zoom + "px";
    q(".sc-blatt").style.transform = `translate(${px}px,${py}px)`;
  }
  function einpassen() {
    const f = q(".sc-flaeche").getBoundingClientRect(), r = 14, oben = q(".sc-banner").offsetHeight;
    zoom = Math.max(0.4, Math.min(8, Math.min((f.width - 2 * r) / bild.breite, (f.height - 2 * r - oben) / bild.hoehe)));
    // Auf dem Handy lieber lesbar als ganz: Breite darf überstehen
    if (f.width < 700) zoom = Math.max(zoom, Math.min(2.6, (f.height - 2 * r - oben) / bild.hoehe));
    px = Math.max(r, (f.width - bild.breite * zoom) / 2); py = oben + Math.max(r, (f.height - oben - bild.hoehe * zoom) / 2); lage();
  }
  function zoomen(faktor, cx, cy) {
    const f = q(".sc-flaeche").getBoundingClientRect(); cx = cx ?? f.width / 2; cy = cy ?? f.height / 2;
    const z = Math.max(0.4, Math.min(20, zoom * faktor)), k = z / zoom;
    px = cx - (cx - px) * k; py = cy - (cy - py) * k; zoom = z; vonHand = true; lage();
  }
  const groesse = () => { if (bild && q(".sc-blatt")) einpassen(); };
  const blattPunkt = (e) => { const f = q(".sc-flaeche").getBoundingClientRect(); return [(e.clientX - f.left - px) / zoom, bild.hoehe - (e.clientY - f.top - py) / zoom]; };

  function flaecheBinden() {
    const F = q(".sc-flaeche"), finger = new Map(); let los = null, zieh = null, spreiz = 0;
    F.addEventListener("wheel", (e) => { e.preventDefault(); const f = F.getBoundingClientRect(); zoomen(Math.exp(-e.deltaY * 0.0015), e.clientX - f.left, e.clientY - f.top); }, { passive: false });
    F.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button, .sc-hinweis, .sc-leer")) return;
      F.setPointerCapture(e.pointerId); finger.set(e.pointerId, [e.clientX, e.clientY]);
      if (finger.size === 2) { const [a, b] = [...finger.values()]; spreiz = Math.hypot(a[0] - b[0], a[1] - b[1]); los = zieh = null; vorschau(null); return; }
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-id],[data-geschoss],[data-rse]");
      los = { x: e.clientX, y: e.clientY, px, py, id: t && t.dataset.id, geschoss: t && t.dataset.geschoss, rse: t && t.dataset.rse, bewegt: false };
    });
    F.addEventListener("pointermove", (e) => {
      if (finger.has(e.pointerId)) finger.set(e.pointerId, [e.clientX, e.clientY]);
      if (finger.size === 2) {
        const [a, b] = [...finger.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), f = F.getBoundingClientRect();
        if (spreiz) zoomen(d / spreiz, (a[0] + b[0]) / 2 - f.left, (a[1] + b[1]) / 2 - f.top); spreiz = d; return;
      }
      if (!los) { if (werkzeug && e.pointerType === "mouse") vorschau(e); return; }
      if (!los.bewegt && Math.hypot(e.clientX - los.x, e.clientY - los.y) < 6) return;
      if (!los.bewegt) {
        los.bewegt = true;
        // Gegenstände und Fallstränge lassen sich ziehen, alles andere verschiebt das Blatt
        const f = !werkzeug && los.id && S.finden(schema, los.id.split(":")[0]);
        if (f && (los.id.endsWith(":f") || (!los.id.includes(":") && f.teil.typ === "gegenstand")) && !(f.teil.typ === "strang" && !oben(f.teil))) zieh = f.teil;
      }
      if (zieh) vorschau(e, zieh); else { px = los.px + e.clientX - los.x; py = los.py + e.clientY - los.y; vonHand = true; lage(); }
    });
    const ende = (e) => {
      finger.delete(e.pointerId); spreiz = 0;
      if (!los) return;
      const l = los, z = zieh; los = zieh = null; vorschau(null);
      if (e.type === "pointercancel") return;
      if (z) return ablegenZug(e, z);
      if (l.bewegt) return;
      if (werkzeug) return setzen(e, l.id);
      waehlen(l.id || (l.geschoss ? "geschoss=" + l.geschoss : l.rse ? "blatt" : null));
    };
    F.addEventListener("pointerup", ende); F.addEventListener("pointercancel", ende);
    F.addEventListener("pointerleave", () => { if (!los) vorschau(null); });
  }
  function zielFuer(e, was, teil) {
    const [x, y] = blattPunkt(e);
    const grund = teil ? oben(teil) && y < bild.y0 + bild.band * 0.999 && !imStrangBereich(x) : amGrund;
    const regen = teil ? (teil.typ === "strang" ? S.regenStrang(teil) : S.istRegen(teil.art)) : werkzeug === "regenstrang" || S.istRegen(werkzeug);
    return { ...zielBei(schema, bild, x, y, was, { grund, regen }), y };
  }
  // liegt das Teil direkt an einer Grundleitung?
  const oben = (t) => schema.teile.includes(t) || schema.teile.some((z) => z.ende === "regen" && z.teile.includes(t));
  const imStrangBereich = (x) => bild.stellen.some((s) => s.anschluss && Math.abs(s.x - x) < 8);
  // Zeigt, wo das Teil landen würde
  function vorschau(e, teil) {
    const v = q(".sc-vorschau"); if (!e || einbauArt()) { v.hidden = true; return; }
    const was = teil ? (teil.typ === "strang" ? "strang" : "gegenstand") : /strang$/.test(werkzeug) ? "strang" : werkzeug === "kanal" ? "kanal" : "gegenstand";
    const [x] = blattPunkt(e); let h = "";
    const X = (mm) => px + mm * zoom, Y = (mm) => py + (bild.hoehe - mm) * zoom;
    const kasten = (x0, x1, yu, yo, art) => `<i class="${art}" style="left:${Math.min(X(x0), X(x1))}px;top:${Y(yo)}px;width:${Math.abs(X(x1) - X(x0))}px;height:${Y(yu) - Y(yo)}px"></i>`;
    if (was === "strang") h = kasten(x - 0.4, x + 0.4, bild.yGrund, bild.yDach + 8, "strich");
    else if (was === "kanal") { const r = x > bild.breite / 2; h = kasten(r ? bild.breite - 14 : 34, r ? bild.breite - 6 : 42, bild.yGrund - 4, bild.yGrund + 4, "feld"); }
    else {
      const z = zielFuer(e, "gegenstand", teil);
      if (!z.fehler) {
        const i = bild.geschosse.indexOf(z.geschoss), yu = bild.y0 + i * bild.band;
        h = kasten(x - 8, x + 8, yu, yu + 15, "feld");
        if (z.achse != null) h += kasten(z.achse, x, yu - bild.tief - 0.5, yu - bild.tief + 0.5, "strich") + kasten(x - 0.4, x + 0.4, yu - bild.tief, yu, "strich");
        else h += kasten(x - 0.4, x + 0.4, bild.yGrund, yu, "strich");
      }
    }
    v.innerHTML = h; v.hidden = !h;
  }
  const einbauArt = () => (werkzeug && werkzeug.startsWith("einbau:") ? werkzeug.slice(7) : null);
  // Leitungsstück unter dem Zeiger, auf das ein Einbauteil passt. Ein Gegenstand steht für seine Anschlussleitung.
  function leitungUnter(id) {
    const f = id && id !== "kanal?" && S.stueckVon(schema, id.includes(":") ? id : id + ":a");
    if (!f || f.art === "f" || !f.stueck || (f.teil.typ !== "gegenstand" && !id.includes(":"))) return null;
    return id.includes(":") ? id : id + ":a";
  }
  function einbauSetzen(id) {
    const art = einbauArt(), key = leitungUnter(id);
    if (!key) return melden("Bitte auf eine waagerechte Leitung oder auf einen Gegenstand klicken.");
    if ((S.stueckVon(schema, key).stueck.einbau || []).includes(art)) return melden(`${S.EINBAU[art]} sitzt dort schon.`);
    aendern("Einbauteil gesetzt", (s) => { const st = S.stueckVon(s, key).stueck; st.einbau = [...(st.einbau || []), art]; auswahl = key; });
  }
  function setzen(e, id) {
    if (einbauArt()) return einbauSetzen(id);
    if (werkzeug === "kanal") { const [x] = blattPunkt(e); return kanalSetzen(x > bild.breite / 2 ? "r" : "l"); }
    if (/strang$/.test(werkzeug)) { const medium = werkzeug === "regenstrang" ? { medium: "rw" } : {}; const z = zielFuer(e, "strang"); return void aendern("Fallstrang gesetzt", (s) => { auswahl = S.strangSetzen(s, z.ziel.i, medium).id + ":f"; }); }
    const z = zielFuer(e, "gegenstand"); if (z.fehler) return melden(z.fehler);
    const art = werkzeug;
    aendern("Gegenstand gesetzt", (s) => { auswahl = S.gegenstandSetzen(s, z.ziel, art).id; });
  }
  function kanalSetzen(seiteNeu) { werkzeugWaehlen(null); aendern("Kanalanschluss gesetzt", (s) => { S.kanalSetzen(s, seiteNeu); s.kanal.dn = s.kanal.dn || 150; auswahl = s.kanal.id; }); }
  function ablegenZug(e, teil) {
    const z = zielFuer(e, teil.typ === "strang" ? "strang" : "gegenstand", teil);
    if (z.fehler) return melden(z.fehler);
    aendern("Im Schema verschoben", (s) => { S.verschieben(s, teil.id, z.ziel); auswahl = teil.typ === "strang" ? teil.id + ":f" : teil.id; });
  }
  function werkzeugWaehlen(w) {
    werkzeug = w || null; if (werkzeug) auswahl = null;
    for (const b of W.querySelectorAll("[data-werkzeug]")) { const an = (b.dataset.werkzeug || null) === werkzeug; b.classList.toggle("an", an); b.setAttribute("aria-pressed", an); }
    W.classList.toggle("setzt", !!werkzeug); vorschau(null);
    if (q(".sc-leer")) q(".sc-leer").hidden = !!schema.teile.length || !!werkzeug;
    q(".sc-meldung").classList.remove("an");
    if (werkzeug) melden({ strang: "Klicke dorthin, wo der Fallstrang stehen soll.", regenstrang: "Klicke dorthin, wo der Regenfallstrang stehen soll.", kanal: "Klicke links oder rechts neben das Gebäude." }[werkzeug] || (einbauArt() ? "Klicke auf die Leitung, in der das Bauteil sitzen soll." : amGrund ? "Klicke in das Geschoss. Der Gegenstand hängt direkt an der Grundleitung." : "Klicke in das Geschoss, links oder rechts vom Fallstrang."));
    if (bild) { malen(); lage(); seite(); }
  }
  function waehlen(id) { auswahl = id || null; malen(); lage(); seite(); }

  // =====================================================================
  //  Seite rechts (Handy: von unten)
  // =====================================================================
  const feld = (name, wert, n, mehr = "") => `<label>${n}<input name="${name}" value="${esc(wert)}" autocomplete="off" ${mehr}></label>`;
  const zahlFeld = (name, wert, n) => feld(name, zeig(wert), n, 'inputmode="decimal"');
  const wahl = (name, wert, n, liste) => `<label>${n}<select name="${name}">${liste.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(wert ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
  const dnFeld = (fest, r) => wahl("dnFest", fest || "", "Dimension", [["", r ? `Berechnet (DN ${r.dn_noetig})` : "Berechnet"], ...WERTE_STANDARD.abwasser.dn_auswahl.map((d) => [d, `DN ${d} festlegen`])]);
  const einbauFeld = (st) => {
    const da = (st.einbau || []).filter((k) => S.EINBAU[k]);
    return `<fieldset><legend>Einbauteile</legend>${da.map((k) => `<div class="sc-einbau">${einbauSvg(k)}<span>${esc(S.EINBAU[k])}</span><button class="sc-ikon" data-einbauweg="${k}" title="Entfernen" aria-label="${esc(S.EINBAU[k])} entfernen">${ic("zu")}</button></div>`).join("")}${wahl("einbau", "", da.length ? "Weiteres einbauen" : "Einbauen", [["", "Auswählen …"], ...Object.entries(S.EINBAU).filter(([k]) => !da.includes(k))])}</fieldset>`;
  };
  const rechnung = (r) => (r && (r.summeDu || r.regen) ? `${r.warnung ? `<p class="sc-rot">${esc(r.warnung)}</p>` : ""}<details><summary>Rechenweg</summary><ul>${r.rechenweg.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details><p class="sc-klein">${UNGEPRUEFT}</p>` : "");
  const loeschen = (n) => `<button class="sc-weg" data-tu="loeschen">${n} löschen</button>`;
  const zeigen = (els) => (els && els.some((i) => cad.projekt.elemente.some((e) => e.id === i)) ? `<button data-tu="imPlan">Im Grundriss zeigen</button>` : "");

  const zielName = (art) => (S.zieleFuer("kanal").concat(S.zieleFuer("regen")).find((z) => z[0] === art) || [0, "Kanalanschluss"])[1];

  function hinweise() {
    const l = [...S.schemaPruefen(schema)];
    if (schema.quelle === "grundriss" && !veraltet()) for (const h of schema.meldungen || []) l.push({ ...h, ids: [] });
    for (const m of erg.meldungen) l.push({ stufe: m.stufe, text: ortName(m.teil) + m.text, ids: m.teil ? [m.teil] : [] });
    return l;
  }
  function ortName(key) {
    const f = key && S.finden(schema, String(key).split(":")[0]); if (!f) return "";
    const g = schema.geschosse.find((x) => x.id === (f.teil.geschoss || (f.anschluss && f.anschluss.geschoss)));
    return (f.teil.typ === "strang" ? f.teil.name : [f.strang && f.strang.name, g && g.kurz, f.teil.typ === "gegenstand" && String(key).endsWith(":a") ? S.nameVon(f.teil) : f.strang ? "Sammelanschluss" : "Grundleitung"].filter(Boolean).join(", ")) + ": ";
  }
  function seite() {
    const A = q(".sc-seite"); if (!A) return;
    const h = hinweise(), pkt = q(".sc-punkt"); if (pkt) pkt.hidden = !h.length;
    A.innerHTML = `<button class="sc-ikon sc-nurhandy sc-seitezu" data-tu="seiteZu" aria-label="Zuklappen">${ic("zu")}</button>` + inhalt(h);
    A.classList.toggle("offen", !!auswahl && !werkzeug);
  }
  function inhalt(h) {
    if (auswahl && auswahl.startsWith("geschoss=")) {
      const g = schema.geschosse.find((x) => x.id === auswahl.slice(9));
      return `<h3>${esc(g.name)}</h3>${feld("g_name", g.name, "Name")}<div class="sc-reihe">${feld("g_kurz", g.kurz, "Kurz")}${zahlFeld("g_z", g.z, "Höhe (m)")}</div>
        <div class="sc-knoepfe"><button data-tu="gOben">Geschoss oben dazu</button><button data-tu="gUnten">Geschoss unten dazu</button></div>${schema.geschosse.length > 1 ? loeschen("Geschoss") : ""}`;
    }
    if (schema.kanal && auswahl === schema.kanal.id) return `<h3>${esc(zielName(schema.kanal.art || "kanal"))}</h3>${wahl("k_art", schema.kanal.art || "kanal", "Wohin fließt das Abwasser?", S.zieleFuer("kanal"))}${wahl("k_seite", schema.kanal.seite, "Lage", [["l", "Links"], ["r", "Rechts"]])}${wahl("k_dn", schema.kanal.dn || 150, "Größe des Anschlusses", [100, 125, 150, 200].map((d) => [d, "DN " + d]))}${zeigen([schema.kanal.el])}${loeschen("Anschluss")}`;
    const f = auswahl && S.stueckVon(schema, auswahl.includes(":") ? auswahl : auswahl + ":a");
    if (f && !auswahl.includes(":") && f.teil.typ === "zweig" && f.teil.ende) {
      const regen = f.teil.ende === "regen", standard = regen ? "kanal_rw" : "kanal";
      return `<h3>${esc(zielName(f.teil.ziel || standard))}</h3>${wahl("ziel", f.teil.ziel || standard, regen ? "Wohin fließt das Regenwasser?" : "Wohin fließt das Abwasser?", S.zieleFuer(f.teil.ende))}${regen ? '<p class="sc-klein">Die Größe von Rigole, Sickerschacht oder Zisterne wird nicht berechnet.</p>' : ""}`;
    }
    if (f && f.teil.typ === "strang" && f.art === "f") {
      const t = f.teil, r = erg.teile[auswahl], voll = schema.geschosse.filter((g) => t.anschluesse.some((a) => a.geschoss === g.id && !S.hatStrang(a.teile)));
      return `<h3>Fallstrang ${esc(t.name)}</h3>${feld("name", t.name, "Name")}${S.regenStrang(t) ? "" : wahl("lueftung", t.lueftung, "Entlüftung", Object.entries(S.LUEFTUNG))}${dnFeld(t.dnFest, r)}
        ${voll.length && schema.geschosse.length > 1 ? `<fieldset><legend>Geschoss übertragen</legend>${wahl("kopieVon", voll[voll.length - 1].id, "Vorlage", voll.map((g) => [g.id, g.name]))}<div class="sc-haken-liste">${schema.geschosse.map((g) => `<label class="sc-haken"><input type="checkbox" name="kopieNach" value="${g.id}"${g.id !== voll[voll.length - 1].id && g.z >= schema.rueckstauebene - 0.01 ? " checked" : ""}> ${esc(g.kurz || g.name)}</label>`).join("")}</div><button data-tu="kopieren">Auf diese Geschosse übertragen</button></fieldset>` : ""}
        ${rechnung(r)}${zeigen(t.els)}${loeschen("Fallstrang")}`;
    }
    if (f && !auswahl.includes(":") && f.teil.typ === "gegenstand") {
      const t = f.teil, r = erg.teile[t.id + ":a"];
      return `<h3>${esc(S.nameVon(t))}</h3>${wahl("art", t.art, "Gegenstand", S.schemaArten().filter((k) => S.istRegen(k.art) === S.istRegen(t.art)).map((k) => [k.art, k.name]))}${feld("name", t.name || "", "Beschriftung", 'placeholder="nur Kürzel" maxlength="24"')}${S.istRegen(t.art) ? zahlFeld("flaeche", S.flaecheVon(t) || null, "Angeschlossene Fläche (m²)") + wahl("c", S.beiwertVon(t), "Oberfläche", OBERFLAECHEN) : zahlFeld("du", S.duVon(t), "Anschlusswert DU (l/s)")}${dnFeld(t.leitung.dnFest, r)}${zahlFeld("laenge", t.leitung.laenge, "Länge der Leitung (m)")}
        <div class="sc-knoepfe"><button data-tu="links">Nach links</button><button data-tu="rechts">Nach rechts</button></div>${einbauFeld(t.leitung)}${rechnung(r)}${zeigen([t.el])}${loeschen("Gegenstand")}`;
    }
    if (f && f.stueck) {
      const r = erg.teile[auswahl], n = r ? { einzelanschluss: "Anschlussleitung", sammelanschluss: "Sammelanschluss", grundleitung: "Grundleitung" }[r.art] : "Leitung";
      return `<h3>${n}</h3>${dnFeld(f.stueck.dnFest, r)}<div class="sc-reihe">${zahlFeld("laenge", f.stueck.laenge, "Länge (m)")}${zahlFeld("gefaelle", f.stueck.gefaelle, "Gefälle (%)")}</div>${einbauFeld(f.stueck)}${rechnung(r)}${zeigen(f.stueck.els)}`;
    }
    return `${h.length ? `<h3>Hinweise</h3><ul class="sc-hinweise">${h.map((x, i) => `<li class="${x.stufe}"><button data-hinweis="${i}">${esc(x.text)}</button></li>`).join("")}</ul>` : schema.teile.length ? `<h3>Hinweise</h3><p class="sc-gut">Keine Auffälligkeiten gefunden.</p>` : ""}
      <h3>Blatt</h3>${feld("titel", schema.titel, "Überschrift")}${wahl("k", schema.k || 0.5, "Nutzung (Abflusskennzahl)", K_WERTE)}${zahlFeld("rueckstauebene", schema.rueckstauebene, "Rückstauebene (m, bezogen auf ±0)")}
      ${S.gegenstaende(schema.teile).some((g) => S.istRegen(g.art)) || S.straenge(schema).some(S.regenStrang) ? `${wahl("misch", schema.misch ? "ja" : "", "Regenwasser", [["", "Getrennt, eigene Einleitung"], ["ja", "Mit in den Kanal (Mischwasser)"]])}${zahlFeld("regen_r", schema.regen_r, `Regenspende l/(s·ha), sonst ${WERTE_STANDARD.regen.r} angenommen`)}` : ""}
      <h3>Geschosse</h3><ul class="sc-geschosse">${[...schema.geschosse].reverse().map((g) => `<li><button data-geschosswahl="${g.id}">${esc(g.name)}<span>${zeig(g.z)} m</span></button></li>`).join("")}</ul><div class="sc-knoepfe"><button data-tu="gOben">Oben dazu</button><button data-tu="gUnten">Unten dazu</button></div>
      <button data-tu="neustart" class="sc-nurhandy">Neu erzeugen</button><p class="sc-klein">${UNGEPRUEFT}</p>`;
  }
  function eingabe(el) {
    const n = el.name; if (!n || n === "kopieNach" || n === "kopieVon") return;
    const zahlen = ["g_z", "du", "flaeche", "regen_r", "laenge", "gefaelle", "rueckstauebene"], w = zahlen.includes(n) ? kommaZahl(el.value) : el.value.trim();
    const pflicht = ["g_z", "du", "rueckstauebene"];
    if (zahlen.includes(n) && (Number.isNaN(w) || (w == null && pflicht.includes(n)) || (w < 0 && !["g_z", "rueckstauebene"].includes(n)))) { el.setAttribute("aria-invalid", "true"); return melden("Bitte eine Zahl eintragen, zum Beispiel 1,5."); }
    aendern("Schema geändert", (s) => {
      if (n === "titel") s.titel = w || "Strangschema Abwasser";
      else if (n === "k") s.k = Number(w);
      else if (n === "misch") S.mischSetzen(s, !!w);
      else if (n === "regen_r") s.regen_r = w || undefined;
      else if (n === "rueckstauebene") s.rueckstauebene = w;
      else if (n.startsWith("g_")) {
        const g = s.geschosse.find((x) => x.id === auswahl.slice(9));
        if (n === "g_z") {
          if (s.geschosse.some((x) => x !== g && Math.abs(x.z - w) < 0.01)) throw new Error("Auf dieser Höhe liegt schon ein Geschoss.");
          g.z = w; s.geschosse.sort((a, b) => a.z - b.z); s.geschosse.forEach((x, i) => { if (s.geschosse[i + 1]) x.hoehe = Math.round((s.geschosse[i + 1].z - x.z) * 100) / 100; });
        } else if (w) g[n.slice(2)] = w;
      } else if (n === "k_seite") s.kanal.seite = w;
      else if (n === "k_dn") s.kanal.dn = Number(w);
      else if (n === "k_art") s.kanal.art = w === "kanal" ? undefined : w;
      else if (n === "ziel") S.finden(s, auswahl).teil.ziel = w === "kanal" || w === "kanal_rw" ? undefined : w;
      else {
        const f = S.stueckVon(s, auswahl.includes(":") ? auswahl : auswahl + ":a"), t = f.teil;
        if (n === "name") { if (t.typ === "strang") { if (!w) throw new Error("Der Fallstrang braucht einen Namen."); if (S.straenge(s).some((x) => x !== t && x.name === w)) throw new Error("Diesen Namen hat schon ein anderer Fallstrang."); t.name = w; } else t.name = w || undefined; }
        else if (n === "lueftung") t.lueftung = w;
        else if (n === "art") { t.art = w; if (!S.istRegen(w)) t.werte = { du: S.duVon({ art: w }) }; }
        else if (n === "flaeche") t.werte = { ...t.werte, flaeche: w || undefined };
        else if (n === "c") t.werte = { ...t.werte, c: Number(w) };
        else if (n === "du") t.werte = { ...t.werte, du: w };
        else if (n === "dnFest") f.stueck.dnFest = Number(w) || undefined;
        else if (n === "einbau") { if (w) f.stueck.einbau = [...(f.stueck.einbau || []), w]; }
        else f.stueck[n] = w == null ? undefined : w;
      }
    });
  }
  function umstellen(richtung) { // auf dem Blatt nach links (−1) oder rechts (+1)
    const f = S.finden(schema, auswahl); if (!f) return;
    const nachVorn = f.anschluss ? (f.anschluss.seite === "l" ? richtung : -richtung) : richtung * bild.spiegel, i = f.i + nachVorn;
    if (i < 0 || i >= f.kette.length) return melden("Weiter geht es hier nicht. Zum Wechseln an einen anderen Strang ziehen.");
    aendern("Reihenfolge geändert", () => { [f.kette[f.i], f.kette[i]] = [f.kette[i], f.kette[f.i]]; });
  }
  function loeschenAuswahl() {
    if (!auswahl || auswahl === "blatt" || auswahl === "kanal?") return;
    const a = auswahl;
    if (a.startsWith("geschoss=")) {
      const n = []; S.durchlaufen(schema.teile, (t) => t.typ === "gegenstand" && t.geschoss === a.slice(9) && n.push(t));
      if (schema.geschosse.length < 2) return melden("Ein Geschoss muss bleiben.");
      aendern("Geschoss gelöscht", (s) => { S.geschossWeg(s, a.slice(9)); auswahl = null; });
      return melden(`Geschoss gelöscht${n.length ? `, mit ${n.length} ${n.length === 1 ? "Gegenstand" : "Gegenständen"}` : ""}. Rückgängig holt es zurück.`);
    }
    if (a.includes(":") && !a.endsWith(":f")) return melden("Leitungen entstehen von allein. Lösche den Gegenstand oder den Fallstrang.");
    aendern("Aus dem Schema gelöscht", (s) => { S.entfernen(s, a.split(":")[0]); auswahl = null; });
  }

  // --- Ausgabe ---
  async function ausgeben(art) {
    const k = W.querySelector(`[data-tu="${art}"]`); k.disabled = true;
    try {
      const m = await import("./schema-ausgabe.js");
      const b = schemaZeichnen(schema, erg, { untertitel: cad.projekt.name });
      const name = (cad.projekt.name || "Projekt").replace(/[^\wäöüÄÖÜß-]+/g, "_") + "_Schema_Abwasser." + art;
      const inhalt = art === "dxf" ? m.schemaDxf(b, cad.projekt.layer) : m.schemaPdf(b, cad.projekt.layer, cad.projekt, schema.titel);
      if (cad.datei) { await cad.datei(name, inhalt); return; } // fragt nach dem Ort und meldet ihn
      const datei = new Blob([inhalt], { type: art === "dxf" ? "application/dxf" : "application/pdf" }), a = document.createElement("a"); a.href = URL.createObjectURL(datei); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      melden(name + " gespeichert.");
    } catch (e) { melden("Die Ausgabe hat nicht geklappt: " + e.message); } finally { k.disabled = false; }
  }

  // --- Bedienung ---
  const TUN = {
    schliessen, abbrechen: () => rahmen(), ausPlan, frei: freiAnlegen, neustart: () => start(), zurueck: () => schritt(zurueck, vor), vor: () => schritt(vor, zurueck),
    dxf: () => ausgeben("dxf"), pdf: () => ausgeben("pdf"), groesser: () => zoomen(1.3), kleiner: () => zoomen(1 / 1.3), ganz: () => { vonHand = false; einpassen(); }, blatt: () => waehlen("blatt"), seiteZu: () => waehlen(null),
    strangSetzen: () => werkzeugWaehlen("strang"), kanalSetzen: () => kanalSetzen("r"), loeschen: loeschenAuswahl, links: () => umstellen(-1), rechts: () => umstellen(1),
    gOben: () => aendern("Geschoss dazu", (s) => S.geschossDazu(s, "oben")), gUnten: () => aendern("Geschoss dazu", (s) => S.geschossDazu(s, "unten")),
    kopieren: () => {
      const von = q('[name="kopieVon"]').value, nach = [...W.querySelectorAll('[name="kopieNach"]:checked')].map((x) => x.value).filter((x) => x !== von);
      if (!nach.length) return melden("Bitte mindestens ein anderes Geschoss ankreuzen.");
      let n = 0; aendern("Geschoss übertragen", (s) => { n = S.geschossKopieren(s, auswahl.split(":")[0], von, nach); }); melden(`Auf ${n} ${n === 1 ? "Geschoss" : "Geschosse"} übertragen.`);
    },
    imPlan: () => {
      const f = S.stueckVon(schema, auswahl.includes(":") ? auswahl : auswahl + ":a"), els = (schema.kanal && auswahl === schema.kanal.id ? [schema.kanal.el] : f.teil.typ === "strang" && f.art === "f" ? f.teil.els : !auswahl.includes(":") ? [f.teil.el] : f.stueck.els).filter(Boolean);
      imPlanZeigen(els);
    },
  };
  W.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    if (b.dataset.tu) TUN[b.dataset.tu]();
    else if (b.dataset.werkzeug != null) werkzeugWaehlen(b.dataset.werkzeug === werkzeug ? null : b.dataset.werkzeug);
    else if (b.dataset.einbauweg) aendern("Einbauteil entfernt", (s) => { const st = S.stueckVon(s, auswahl.includes(":") ? auswahl : auswahl + ":a").stueck; st.einbau = st.einbau.filter((x) => x !== b.dataset.einbauweg); });
    else if (b.dataset.geschosswahl) waehlen("geschoss=" + b.dataset.geschosswahl);
    else if (b.dataset.hinweis) {
      const h = hinweise()[Number(b.dataset.hinweis)];
      if (h.ids && h.ids.length) { const i = String(h.ids[0]), t = S.finden(schema, i.split(":")[0]); waehlen(t && t.teil.typ === "strang" && !i.includes(":") ? i + ":f" : i.endsWith(":a") && t && t.teil.typ === "gegenstand" ? t.teil.id : i); }
      else if (h.els && h.els.length) imPlanZeigen(h.els);
      else if (h.art === "kanal") werkzeugWaehlen("kanal");
    }
  });
  W.addEventListener("change", (e) => { if (e.target.dataset.grund != null) { amGrund = e.target.checked; return; } if (e.target.closest(".sc-seite")) eingabe(e.target); });
  // Suche in der Liste: Gruppen mit Treffern klappen auf
  W.addEventListener("input", (e) => {
    if (e.target.dataset.suche == null) return;
    const t = e.target.value.trim().toLowerCase(); let n = 0;
    W.querySelectorAll(".sc-palette details").forEach((d, i) => {
      let da = 0; for (const b of d.querySelectorAll("button")) { b.hidden = !!t && !b.title.toLowerCase().includes(t); da += !b.hidden; }
      d.hidden = !da; d.open = t ? da > 0 : !i; n += da;
    });
    q("[data-nichts]").hidden = n > 0;
  });
  // Tasten gehören dem Schema, solange es offen ist (die Zeichenfläche darunter soll nicht mitlöschen)
  function taste(e) {
    if (!document.body.contains(W)) return window.removeEventListener("keydown", taste, true);
    e.stopPropagation();
    const imFeld = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "checkbox", strg = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") { if (werkzeug) werkzeugWaehlen(null); else if (auswahl) waehlen(null); return; }
    if (imFeld) { if (e.key === "Enter") e.target.blur(); return; }
    if (strg && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) TUN.vor(); else TUN.zurueck(); }
    else if (strg && e.key.toLowerCase() === "y") { e.preventDefault(); TUN.vor(); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); if (schema && q(".sc-blatt")) loeschenAuswahl(); }
  }
  window.addEventListener("keydown", taste, true); window.addEventListener("resize", groesse);
  if (cad.bei) abmelden = cad.bei("projekt", vonAussen);
  rahmen();
  return { schliessen };
}
