// =====================================================================
//  TGA-CAD – Fenster „Schema Trinkwasser“
//  Aus dem gezeichneten Grundriss erzeugen oder Stränge und Gegenstände direkt setzen.
//  Gespeichert wird im Projekt unter einstellungen.schemaTrinkwasser, immer über cad.aendern().
//  Daten: schema-tw-modell.js · Zeichnung: schema-tw-bild.js · Bedienung wie beim Abwasser (schema.js)
// =====================================================================
import * as S from "./schema-tw-modell.js";
import { twZeichnen, twZielBei } from "./schema-tw-bild.js";
import { bildSvg } from "./schema-bild.js";
import { symbolSvg, einbauSvg } from "./schema-zeichen.js";
import { geschossDazu } from "./schema-modell.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";
import { rohrVorgabe } from "./rohre.js";
import { KATALOG, KATALOG_GRUPPEN } from "./katalog.js";
import { klon, esc, kommaZahl, zeig, ic, stil, feld, zahlFeld, wahl, ausgeben as dateiAusgeben } from "./schema-fenster.js";

const UNGEPRUEFT = "Nennweiten: noch nicht mit der Norm geprüft.";
const komma = (v, n = 2) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });

export function oeffnen(cad) {
  document.querySelector(".schemafenster")?.remove();
  stil();
  const W = document.createElement("div");
  W.className = "schemafenster"; W.setAttribute("role", "dialog"); W.setAttribute("aria-label", "Schema Trinkwasser");
  document.body.appendChild(W);
  const gespeichert = () => S.twLesen((cad.projekt.einstellungen || {}).schemaTrinkwasser);
  let schema = gespeichert(), erg = { strecken: {}, meldungen: [], stellen: [] }, bild = null;
  let auswahl = null, werkzeug = null, zoom = 0, vonHand = false, px = 0, py = 0, meldungZeit = 0, abmelden = null;
  const zurueck = [], vor = [];
  // In FreeCAD ist das Schema ein eigenes Programmfenster mit eigenem Schließkreuz und bleibt neben der Zeichnung offen
  const eigenes = !!cad.schliessen, zuKnopf = eigenes ? "" : `<button class="sc-ikon" data-tu="schliessen" title="Schließen" aria-label="Schließen">${ic("zu")}</button>`;
  const q = (s) => W.querySelector(s);

  function schliessen() { window.removeEventListener("keydown", taste, true); window.removeEventListener("resize", groesse); if (abmelden) abmelden(); W.remove(); }
  function imPlanZeigen(els) { if (eigenes) melden("In der Zeichnung markiert."); else schliessen(); cad.zeigen(els); }
  function melden(t) { const m = q(".sc-meldung"); if (!m) return; m.textContent = t; m.classList.add("an"); clearTimeout(meldungZeit); meldungZeit = setTimeout(() => m.classList.remove("an"), 4200); }

  // --- Ändern, Rückgängig, Speichern ---
  function ablegen(titel) {
    const s = schema && klon(schema);
    const fertig = cad.aendern(titel, (p) => { p.einstellungen = p.einstellungen || {}; if (s) p.einstellungen.schemaTrinkwasser = s; else delete p.einstellungen.schemaTrinkwasser; });
    Promise.resolve(fertig).catch((e) => melden("Das Schema wurde nicht gespeichert: " + e.message));
  }
  function aendern(titel, fn) {
    const vorher = klon(schema);
    try { fn(schema); } catch (e) { schema = vorher; melden(e.message); return false; }
    zurueck.push(vorher); if (zurueck.length > 100) zurueck.shift(); vor.length = 0;
    q(".sc-meldung")?.classList.remove("an");
    ablegen(titel); neu();
    return true;
  }
  function schritt(von, nach) {
    if (!von.length) return;
    nach.push(schema && klon(schema)); const warLeer = !schema; schema = von.pop(); auswahl = null;
    ablegen("Schema: Schritt zurück oder vor");
    if (!schema || warLeer) rahmen(); else neu();
  }
  const sortiert = (x) => JSON.stringify(x ?? null, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  // In der Zeichnung hat sich etwas geändert: neu rechnen (Druck, Rohrart), Hinweis „veraltet“ zeigen, nach Rückgängig in FreeCAD den dortigen Stand übernehmen
  function vonAussen() {
    const neuer = gespeichert();
    if (sortiert(neuer) !== sortiert(schema && S.twLesen(schema))) {
      zurueck.length = vor.length = 0; schema = neuer; auswahl = null; rahmen();
      return melden("Der Stand aus FreeCAD wurde geladen.");
    }
    if (q(".sc-start")) return start();
    erg = S.twRechnen(schema, cad.projekt); malen(); banner(); if (vonHand) lage(); else einpassen(); if (!q(".sc-seite").contains(document.activeElement)) seite();
  }
  const veraltet = () => schema && schema.quelle === "grundriss" && schema.stempel !== S.twStempel(cad.projekt);

  // =====================================================================
  //  Start: zwei Wege
  // =====================================================================
  function start() {
    werkzeug = null; auswahl = null;
    const p = cad.projekt, probe = S.twAusProjekt(p), s = probe.schema, g = s ? s.gegenstaende.filter((x) => x.art !== "hausanschluss" && x.art !== "speicher").length : 0, st = s ? s.straenge.length : 0;
    const lose = [...new Set(probe.hinweise.filter((h) => h.stufe === "fehler").map((h) => h.text))], liste = lose.length ? `<ul class="sc-warn">${lose.slice(0, 6).map((t) => `<li>${esc(t)}</li>`).join("")}${lose.length > 6 ? `<li>und ${lose.length - 6} weitere</li>` : ""}</ul>` : "";
    W.innerHTML = `<header class="sc-kopf"><h2>Schema Trinkwasser</h2><span class="sc-weit"></span>${schema ? `<button data-tu="abbrechen">Abbrechen</button>` : ""}${zuKnopf}</header>
      <div class="sc-start"><div class="sc-wege">
        <section><h3>Aus dem Grundriss</h3>
          ${s ? `<p>${g} ${g === 1 ? "Entnahmestelle" : "Entnahmestellen"} und ${st} ${st === 1 ? "Strang" : "Stränge"} in ${p.geschosse.length} ${p.geschosse.length === 1 ? "Geschoss" : "Geschossen"} gefunden.</p>${liste}
          <button class="sc-haupt" data-tu="ausPlan">Schema erzeugen</button>`
          : `<p>Im Grundriss sind noch keine Gegenstände mit Trinkwasserleitungen verbunden.</p>${liste}<p>Setze dort Gegenstände, Hausanschluss und Speicher und verbinde sie mit „Leitungen verlegen“${eigenes ? ". Dieses Fenster merkt die Änderung von selbst." : ". Öffne das Schema dann noch einmal."}</p>`}</section>
        <section><h3>Direkt zeichnen</h3><p>Stränge und Gegenstände selbst setzen. Leitungen, Nennweiten und Wandscheiben entstehen von allein, Längen sind erst angenommen.</p>
          ${p.geschosse.length > 1 ? `<p>Die ${p.geschosse.length} Geschosse kommen aus dem Projekt.</p>` : `<div class="sc-reihe"><label>Obergeschosse<input id="scOg" type="number" inputmode="numeric" min="0" max="20" value="2"></label><label class="sc-haken"><input id="scKg" type="checkbox"> Mit Keller</label></div>`}
          <label class="sc-haken"><input id="scSp" type="checkbox" checked> Warmwasserspeicher für das ganze Haus</label>
          <button class="${s ? "" : "sc-haupt"}" data-tu="frei">Leeres Schema anlegen</button></section>
      </div></div><div class="sc-meldung" role="status"></div>`;
  }
  function ausPlan() {
    const r = S.twAusProjekt(cad.projekt); if (!r.schema) return melden("Im Grundriss sind keine verbundenen Trinkwasserleitungen.");
    if (schema) r.schema.titel = schema.titel;
    ersetzen("Schema aus Grundriss erzeugt", r.schema);
  }
  function ersetzen(titel, s) { zurueck.push(schema && klon(schema)); vor.length = 0; schema = s; ablegen(titel); auswahl = null; rahmen(); }
  function freiAnlegen() {
    const p = { ...cad.projekt }, s = { geschosse: klon(p.geschosse).sort((a, b) => a.z - b.z) };
    if (s.geschosse.length === 1) {
      const n = Math.max(0, Math.min(20, Math.round(Number((q("#scOg") || {}).value) || 0)));
      for (let i = 0; i < n; i++) geschossDazu(s, "oben");
      if ((q("#scKg") || {}).checked) geschossDazu(s, "unten");
    }
    ersetzen("Schema angelegt", S.twNeu({ ...p, geschosse: s.geschosse }, { speicher: q("#scSp").checked }));
    werkzeugWaehlen("strang");
  }

  // =====================================================================
  //  Arbeitsfläche
  // =====================================================================
  function rahmen() {
    if (!schema) return start();
    const arten = S.twArten(), gruppen = [...new Set(arten.map((k) => k.gruppe))].map((g) => [KATALOG_GRUPPEN[g], arten.filter((k) => k.gruppe === g).map((k) => [k.art, k.name, symbolSvg(k.art)])]);
    gruppen.push(["Einbauteile", Object.entries(S.EINBAU_TW).map(([k, n]) => ["einbau:" + k, n, einbauSvg(k)])]);
    W.innerHTML = `<header class="sc-kopf"><h2>Schema Trinkwasser</h2>
        <button class="sc-ikon" data-tu="zurueck" title="Rückgängig (Strg+Z)" aria-label="Rückgängig">${ic("zurueck")}</button><button class="sc-ikon" data-tu="vor" title="Wiederholen (Strg+Y)" aria-label="Wiederholen">${ic("vor")}</button>
        <span class="sc-weit"></span>
        <button data-tu="neustart">Neu erzeugen</button><button data-tu="dxf">DXF</button><button data-tu="pdf">PDF</button>${zuKnopf}</header>
      <div class="sc-mitte">
        <nav class="sc-palette" aria-label="Setzen">
          <button data-werkzeug="" title="Auswählen und ziehen (Esc)">${ic("zeiger")}<span>Auswahl</span></button>
          <button data-werkzeug="strang" title="Strang: kalt und warm nebeneinander"><svg viewBox="-6 -9 12 10" aria-hidden="true"><g fill="none" stroke-width=".9"><path d="M-1.5 1V-9" stroke="#15803d"/><path d="M1.5 1V-9" stroke="#dc2626"/></g></svg><span>Strang</span></button>
          <input type="search" class="sc-suche" data-suche placeholder="Gegenstand suchen" aria-label="Gegenstand suchen" autocomplete="off">
          ${gruppen.map(([name, l], i) => `<details${i ? "" : " open"}><summary>${name}</summary>${l.map(([w, n, b]) => `<button data-werkzeug="${w}" title="${esc(n)}">${b}<span>${esc(n.replace(/ \d+ ×.*$/, ""))}</span></button>`).join("")}</details>`).join("")}
          <p class="sc-klein" data-nichts hidden>Nichts gefunden.</p>
        </nav>
        <div class="sc-flaeche"><div class="sc-blatt"></div><div class="sc-vorschau" hidden></div><div class="sc-banner"></div><div class="sc-leer" hidden><p>Noch leer. Beginne mit einem Strang.</p><button class="sc-haupt" data-tu="strangSetzen">Strang setzen</button></div>
          <div class="sc-zoom"><button class="sc-ikon" data-tu="groesser" aria-label="Größer">${ic("plus")}</button><button class="sc-ikon" data-tu="kleiner" aria-label="Kleiner">${ic("minus")}</button><button class="sc-ikon" data-tu="ganz" title="Alles zeigen" aria-label="Alles zeigen">${ic("ganz")}</button></div></div>
        <aside class="sc-seite"></aside>
      </div><div class="sc-meldung" role="status"></div>`;
    flaecheBinden();
    zoom = 0; vonHand = false; neu(); werkzeugWaehlen(null);
    // Beim ersten Öffnen kommt die Gestaltung erst nach der Zeichnung an, dann noch einmal einpassen
    new ResizeObserver(() => { if (!vonHand) groesse(); }).observe(q(".sc-flaeche"));
  }
  const leer = () => !schema.straenge.length && !schema.gegenstaende.some((g) => g.art !== "hausanschluss" && g.art !== "speicher");
  function neu() {
    if (!q(".sc-blatt")) return rahmen();
    if (auswahl && !gibtEs(auswahl)) auswahl = null;
    erg = S.twRechnen(schema, cad.projekt);
    malen(); seite(); banner();
    if (!zoom || !vonHand) einpassen(); else lage();
    q('[data-tu="zurueck"]').disabled = !zurueck.length; q('[data-tu="vor"]').disabled = !vor.length;
    for (const t of ["dxf", "pdf"]) q(`[data-tu="${t}"]`).disabled = leer();
    q(".sc-leer").hidden = !leer() || !!werkzeug;
  }
  const gibtEs = (a) => (a.startsWith("geschoss=") ? schema.geschosse.some((g) => g.id === a.slice(9)) : !!(S.gegenstandVon(schema, a) || S.strangVon(schema, a) || S.streckeVon(schema, a)));
  const zeichnen = () => twZeichnen(schema, erg, { untertitel: cad.projekt.name });
  function malen() { bild = zeichnen(); q(".sc-blatt").innerHTML = bildSvg(bild, cad.projekt.layer, { auswahl, bedienbar: true }); }
  function banner() { q(".sc-banner").innerHTML = veraltet() ? `<div class="sc-hinweis">Der Grundriss wurde geändert. <button data-tu="ausPlan">Schema neu erzeugen</button></div>` : ""; }

  // --- Zoom und Verschieben ---
  function lage() {
    const s = q(".sc-blatt svg"); if (!s) return;
    s.style.width = bild.breite * zoom + "px"; s.style.height = bild.hoehe * zoom + "px";
    q(".sc-blatt").style.transform = `translate(${px}px,${py}px)`;
  }
  function einpassen() {
    const f = q(".sc-flaeche").getBoundingClientRect(), r = 14, oben = q(".sc-banner").offsetHeight;
    zoom = Math.max(0.4, Math.min(8, Math.min((f.width - 2 * r) / bild.breite, (f.height - 2 * r - oben) / bild.hoehe)));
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
    const F = q(".sc-flaeche"); let los = null, zieh = null;
    F.addEventListener("wheel", (e) => { e.preventDefault(); const f = F.getBoundingClientRect(); zoomen(Math.exp(-e.deltaY * 0.0015), e.clientX - f.left, e.clientY - f.top); }, { passive: false });
    F.addEventListener("pointerdown", (e) => {
      if (los || e.target.closest("button, .sc-hinweis, .sc-leer")) return;
      F.setPointerCapture(e.pointerId);
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-id],[data-geschoss]");
      los = { x: e.clientX, y: e.clientY, px, py, id: t && t.dataset.id, geschoss: t && t.dataset.geschoss, bewegt: false };
    });
    F.addEventListener("pointermove", (e) => {
      if (!los) { if (werkzeug && e.pointerType === "mouse") vorschau(e); return; }
      if (!los.bewegt) {
        if (Math.hypot(e.clientX - los.x, e.clientY - los.y) < 6) return;
        los.bewegt = true;
        // Gegenstände und Stränge (an ihrem Namen) lassen sich ziehen, alles andere verschiebt das Blatt
        if (!werkzeug && los.id) zieh = S.gegenstandVon(schema, los.id) || S.strangVon(schema, los.id);
      }
      if (zieh) vorschau(e, zieh); else { px = los.px + e.clientX - los.x; py = los.py + e.clientY - los.y; vonHand = true; lage(); }
    });
    const ende = (e) => {
      if (!los) return;
      const l = los, z = zieh; los = zieh = null; vorschau(null);
      if (e.type === "pointercancel") return;
      if (z) return ablegenZug(e, z);
      if (l.bewegt) return;
      if (werkzeug) return setzen(e, l.id);
      waehlen(l.id || (l.geschoss ? "geschoss=" + l.geschoss : null));
    };
    F.addEventListener("pointerup", ende); F.addEventListener("pointercancel", ende);
    F.addEventListener("pointerleave", () => { if (!los) vorschau(null); });
  }
  // Zeigt, wo das Teil landen würde
  function vorschau(e, teil) {
    const v = q(".sc-vorschau"); if (!e || einbauArt()) { v.hidden = true; return; }
    const strang = teil ? !teil.art : werkzeug === "strang", [x, y] = blattPunkt(e), X = (mm) => px + mm * zoom, Y = (mm) => py + (bild.hoehe - mm) * zoom; let h = "";
    const kasten = (x0, x1, yu, yo, art) => `<i class="${art}" style="left:${Math.min(X(x0), X(x1))}px;top:${Y(yo)}px;width:${Math.abs(X(x1) - X(x0))}px;height:${Y(yu) - Y(yo)}px"></i>`;
    if (strang) h = [-2.8, 2.8].map((d) => kasten(x + d - 0.4, x + d + 0.4, bild.geschosse[0].unten, bild.yDach + 4, "strich")).join("");
    else {
      const z = twZielBei(schema, bild, x, y, "gegenstand");
      if (!z.fehler) { const g = bild.geschosse.find((k) => k.id === z.geschoss); h = kasten(x - 8, x + 8, g.y, g.y + 14, "feld") + kasten(x - 0.3, x + 0.3, g.y + 14, g.unten, "strich"); if (z.achse != null) h += kasten(z.achse, x, g.unten - 0.3, g.unten + 0.3, "strich"); }
    }
    v.innerHTML = h; v.hidden = !h;
  }
  const einbauArt = () => (werkzeug && werkzeug.startsWith("einbau:") ? werkzeug.slice(7) : null);
  function setzen(e, id) {
    const [x, y] = blattPunkt(e), ein = einbauArt();
    if (ein) {
      const st = id && S.streckeVon(schema, id); if (!st) return melden("Bitte auf eine Leitung klicken.");
      if (st.einbau.includes(ein)) return melden(`${S.EINBAU_TW[ein]} sitzt dort schon.`);
      return void aendern("Einbauteil gesetzt", (s) => { S.streckeVon(s, id).einbau.push(ein); auswahl = id; });
    }
    if (werkzeug === "strang") return void aendern("Strang gesetzt", (s) => { auswahl = S.twStrangSetzen(s, twZielBei(s, bild, x, y, "strang").ziel.i).id; });
    const z = twZielBei(schema, bild, x, y, "gegenstand"), art = werkzeug; if (z.fehler) return melden(z.fehler);
    aendern("Gegenstand gesetzt", (s) => { auswahl = S.twSetzen(s, z.ziel, art).id; });
  }
  function ablegenZug(e, teil) {
    const [x, y] = blattPunkt(e), z = twZielBei(schema, bild, x, y, teil.art ? "gegenstand" : "strang"); if (z.fehler) return melden(z.fehler);
    aendern("Im Schema verschoben", (s) => { if (teil.art) S.twVerschieben(s, teil.id, z.ziel); else S.twStrangSchieben(s, teil.id, z.ziel.i); auswahl = teil.id; });
  }
  function werkzeugWaehlen(w) {
    werkzeug = w || null; if (werkzeug) auswahl = null;
    for (const b of W.querySelectorAll("[data-werkzeug]")) { const an = (b.dataset.werkzeug || null) === werkzeug; b.classList.toggle("an", an); b.setAttribute("aria-pressed", an); }
    W.classList.toggle("setzt", !!werkzeug); vorschau(null);
    q(".sc-leer").hidden = !leer() || !!werkzeug;
    q(".sc-meldung").classList.remove("an");
    if (werkzeug) melden(werkzeug === "strang" ? "Klicke dorthin, wo der Strang stehen soll." : einbauArt() ? "Klicke auf die Leitung, in der das Bauteil sitzen soll." : "Klicke in das Geschoss neben einen Strang.");
    malen(); lage(); seite();
  }
  function waehlen(id) { auswahl = id || null; malen(); lage(); seite(); }

  // =====================================================================
  //  Seite rechts
  // =====================================================================
  const loeschen = (n) => `<button class="sc-weg" data-tu="loeschen">${n} löschen</button>`;
  const zeigen = (els) => ((els || []).some((i) => cad.projekt.elemente.some((e) => e.id === i)) ? `<button data-tu="imPlan">Im Grundriss zeigen</button>` : "");
  const einbauFeld = (st) => `<fieldset><legend>Einbauteile</legend>${st.einbau.map((k) => `<div class="sc-einbau">${einbauSvg(k)}<span>${esc(S.EINBAU_TW[k])}</span><button class="sc-ikon" data-einbauweg="${k}" title="Entfernen" aria-label="${esc(S.EINBAU_TW[k])} entfernen">${ic("zu")}</button></div>`).join("")}${wahl("einbau", "", st.einbau.length ? "Weiteres einbauen" : "Einbauen", [["", "Auswählen …"], ...Object.entries(S.EINBAU_TW).filter(([k]) => !st.einbau.includes(k))])}</fieldset>`;
  const reihe = (e) => { const W0 = WERTE_STANDARD; return (W0.rohre[e.rohr] || W0.rohre[rohrVorgabe(cad.projekt, "trinkwasser")] || W0.rohre[W0.trinkwasser.rohr]).reihe; };
  function hinweise() {
    const l = S.twPruefen(schema);
    if (schema.quelle === "grundriss" && !veraltet()) for (const h of schema.meldungen || []) if (h.stufe !== "info") l.push(h);
    for (const m of erg.meldungen) l.push({ ...m, text: ort(m.ziel) + m.text });
    return leer() ? [] : l.filter((h, i) => l.findIndex((x) => x.text === h.text) === i);
  }
  function ort(i) { const e = i && S.streckeVon(schema, i); return e ? leitungName(e) + ": " : ""; }
  function leitungName(e) {
    const a = schema.knoten.find((k) => k.id === e.von), b = schema.knoten.find((k) => k.id === e.nach), g = schema.geschosse.find((x) => x.id === b.geschoss), st = S.strangVon(schema, b.s || a.s);
    return S.steigt(schema, e) && st ? st.namen[e.m] : [S.MEDIUM_NAME[e.m], g.kurz || g.name].join(", ");
  }
  function seite() { const A = q(".sc-seite"); if (A) A.innerHTML = inhalt(); }
  function inhalt() {
    if (auswahl && auswahl.startsWith("geschoss=")) {
      const g = schema.geschosse.find((x) => x.id === auswahl.slice(9));
      return `<h3>${esc(g.name)}</h3>${feld("g_name", g.name, "Name")}<div class="sc-reihe">${feld("g_kurz", g.kurz, "Kurz")}${zahlFeld("g_z", g.z, "Höhe (m)")}</div>
        <div class="sc-knoepfe"><button data-tu="gOben">Geschoss oben dazu</button><button data-tu="gUnten">Geschoss unten dazu</button></div>${schema.geschosse.length > 1 ? loeschen("Geschoss") : ""}`;
    }
    const g = auswahl && S.gegenstandVon(schema, auswahl);
    if (g) {
      if (g.art === "hausanschluss" || g.art === "speicher") return `<h3>${esc(S.nameVon(g))}</h3>${feld("name", g.name || "", "Beschriftung", 'placeholder="nur Kürzel" maxlength="24"')}${g.art === "hausanschluss" ? `<p>Versorgungsdruck ${komma(erg.druck, 1)} bar${erg.druckAngenommen ? " (angenommen)" : ""}. Ändern im Fenster „Berechnen“.</p>` : ""}${zeigen([g.el])}`;
      const k = KATALOG[g.art], hat = (m) => k.anschluesse.some((a) => a.medium === m), dle = g.art === "durchlauferhitzer";
      const stellen = erg.stellen.filter((x) => { const n = schema.knoten.find((y) => y.id === x.knoten); return n && n.g === g.id; });
      return `<h3>${esc(S.nameVon(g))}${g.raum ? ` <span class="sc-klein">${esc(g.raum)}</span>` : ""}</h3>${wahl("art", g.art, "Gegenstand", S.twArten().map((x) => [x.art, x.name]))}${feld("name", g.name || "", "Beschriftung", 'placeholder="nur Kürzel" maxlength="24"')}
        ${dle ? "" : `<div class="sc-reihe">${zahlFeld("vr_k", g.werte.vr_k, "Kalt (l/s)")}${hat("tww") ? zahlFeld("vr_w", g.werte.vr_w, "Warm (l/s)") : ""}</div>`}
        ${k.anschluesse.some((a) => a.scheibe) ? `<label class="sc-haken"><input type="checkbox" name="scheiben"${g.ohneScheiben ? "" : " checked"}> Mit Wandscheiben</label>` : ""}
        ${["twk", "tww"].filter((m) => (dle ? m === "twk" : g.werte[m === "twk" ? "vr_k" : "vr_w"] > 0 && hat(m)) && !S.knotenVon(schema, g, m)).map((m) => `<p class="sc-rot">Nicht an ${S.MEDIUM_NAME[m]} angeschlossen.</p><button data-anschluss="${m}">An ${S.MEDIUM_NAME[m]} anschließen</button>`).join("")}
        ${stellen.map((x) => `<p class="sc-klein${x.reserve < 0 ? " sc-rot" : ""}">${x.art === "warm" ? "Warm" : "Kalt"}: ${komma(x.druck, 1)} bar am Anschluss, nötig ${komma(x.noetig, 1)} bar</p>`).join("")}
        <div class="sc-knoepfe"><button data-tu="links">Nach links</button><button data-tu="rechts">Nach rechts</button></div>${zeigen([g.el])}${loeschen("Gegenstand")}`;
    }
    const b = auswahl && S.strangVon(schema, auswahl);
    if (b) {
      const voll = schema.geschosse.filter((x) => schema.gegenstaende.some((y) => y.an === b.id && y.geschoss === x.id));
      return `<h3>${esc(b.name)}</h3>${feld("b_name", b.name, "Name")}${S.MEDIEN_TW.filter((m) => b.namen[m]).map((m) => feld("b_" + m, b.namen[m], S.MEDIUM_NAME[m])).join("")}
        ${b.namen.tww ? `<label class="sc-haken"><input type="checkbox" name="zirk"${b.namen.twz ? " checked" : ""}> Mit Zirkulation</label>` : ""}
        ${voll.length && schema.geschosse.length > 1 ? `<fieldset><legend>Geschoss übertragen</legend>${wahl("kopieVon", voll[voll.length - 1].id, "Vorlage", voll.map((x) => [x.id, x.name]))}<div class="sc-haken-liste">${schema.geschosse.map((x) => `<label class="sc-haken"><input type="checkbox" name="kopieNach" value="${x.id}"${voll.includes(x) ? "" : " checked"}> ${esc(x.kurz || x.name)}</label>`).join("")}</div><button data-tu="kopieren">Übertragen</button></fieldset>` : ""}
        <div class="sc-knoepfe"><button data-tu="links">Nach links</button><button data-tu="rechts">Nach rechts</button></div>${zeigen(b.els)}${loeschen("Strang")}`;
    }
    const e = auswahl && S.streckeVon(schema, auswahl);
    if (e) {
      const r = erg.strecken[e.id], st = S.steigt(schema, e) && schema.knoten.find((k) => k.id === e.von).s;
      return `<h3>${esc(leitungName(e))}</h3>${wahl("dnFest", e.dnFest || "", "Nennweite", [["", r ? (e.dnFest ? "Berechnen" : `Berechnet (DN ${r.dn}, ${r.rohr})`) : "Berechnet"], ...reihe(e).map((x) => [x[0], `DN ${x[0]} festlegen (${x[1]})`])])}
        ${zahlFeld("laenge", e.laenge, e.angenommen ? "Länge (m), angenommen" : "Länge (m)")}${einbauFeld(e)}
        ${r ? `${r.warnung ? `<p class="sc-rot">${esc(r.warnung)}</p>` : ""}<details><summary>Rechenweg</summary><ul>${r.rechenweg.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details><p class="sc-klein">${UNGEPRUEFT}</p>` : '<p class="sc-klein">Hier ist noch nichts angeschlossen.</p>'}
        ${st ? `<button data-strang="${st}">Zum ${esc(S.strangVon(schema, st).name)}</button> ` : ""}${zeigen(e.els)}`;
    }
    const h = hinweise();
    return `${h.length ? `<h3>Hinweise</h3><ul class="sc-hinweise">${h.map((x, i) => `<li class="${x.stufe}"><button data-hinweis="${i}">${esc(x.text)}</button></li>`).join("")}</ul>` : leer() ? "" : `<h3>Hinweise</h3><p class="sc-gut">Keine Auffälligkeiten gefunden.</p>`}
      <h3>Blatt</h3>${feld("titel", schema.titel, "Überschrift")}
      ${leer() ? "" : `<button data-tu="armaturen">Übliche Armaturen ergänzen</button><p class="sc-klein">Setzt Absperrventile an die Abzweige, Filter und Rückflussverhinderer an den Hausanschluss, Absperrung und Rückflussverhinderer vor den Speicher, die Pumpe in die Zirkulation. Ein Vorschlag, bitte prüfen.</p>`}
      <h3>Geschosse</h3><ul class="sc-geschosse">${[...schema.geschosse].reverse().map((x) => `<li><button data-geschosswahl="${x.id}">${esc(x.name)}<span>${zeig(x.z)} m</span></button></li>`).join("")}</ul><div class="sc-knoepfe"><button data-tu="gOben">Oben dazu</button><button data-tu="gUnten">Unten dazu</button></div>
      <p class="sc-klein">${UNGEPRUEFT} Druck am Hausanschluss ${komma(erg.druck, 1)} bar${erg.druckAngenommen ? " (angenommen)" : ""}. Druck, Nutzung und Rohrart stellst du im Fenster „Berechnen“ ein.</p>`;
  }
  function eingabe(el) {
    const n = el.name; if (!n || n === "kopieNach" || n === "kopieVon") return;
    const zahlen = ["g_z", "vr_k", "vr_w", "laenge"], w = el.type === "checkbox" ? el.checked : zahlen.includes(n) ? kommaZahl(el.value) : el.value.trim();
    if (zahlen.includes(n) && (w == null || Number.isNaN(w) || (w < 0 && n !== "g_z"))) { el.setAttribute("aria-invalid", "true"); return melden("Bitte eine Zahl eintragen, zum Beispiel 1,5."); }
    const ok = aendern("Schema geändert", (s) => {
      if (n === "titel") s.titel = w || "Strangschema Trinkwasser";
      else if (n.startsWith("g_")) {
        const g = s.geschosse.find((x) => x.id === auswahl.slice(9));
        if (n === "g_z") {
          if (s.geschosse.some((x) => x !== g && Math.abs(x.z - w) < 0.01)) throw new Error("Auf dieser Höhe liegt schon ein Geschoss.");
          const i = s.geschosse.indexOf(g); if ((s.geschosse[i - 1] && s.geschosse[i - 1].z > w) || (s.geschosse[i + 1] && s.geschosse[i + 1].z < w)) throw new Error("Die Reihenfolge der Geschosse muss bleiben.");
          for (const k of s.knoten) if (k.geschoss === g.id) k.z = Math.round((k.z + w - g.z) * 1000) / 1000;
          g.z = w; s.geschosse.forEach((x, j) => { if (s.geschosse[j + 1]) x.hoehe = Math.round((s.geschosse[j + 1].z - x.z) * 100) / 100; });
        } else if (w) g[n.slice(2)] = w;
      } else if (n.startsWith("b_")) { const b = S.strangVon(s, auswahl); if (w) { if (n === "b_name") b.name = w; else b.namen[n.slice(2)] = w; } }
      else if (n === "zirk") S.zirkulationSetzen(s, auswahl, w);
      else if (n === "art") auswahl = S.twArtAendern(s, auswahl, w).id;
      else if (n === "dnFest" || n === "laenge" || n === "einbau") {
        const e = S.streckeVon(s, auswahl);
        if (n === "dnFest") { if (w) e.dnFest = Number(w); else delete e.dnFest; } else if (n === "laenge") { e.laenge = w; delete e.angenommen; } else if (w) e.einbau.push(w);
      } else {
        const g = S.gegenstandVon(s, auswahl);
        if (n === "name") { if (w) g.name = w; else delete g.name; } else if (n === "scheiben") { if (w) delete g.ohneScheiben; else g.ohneScheiben = true; } else g.werte[n] = w;
      }
    });
    if (!ok) seite();
  }
  function umstellen(richtung) { // auf dem Blatt nach links (−1) oder rechts (+1)
    const b = S.strangVon(schema, auswahl), g = S.gegenstandVon(schema, auswahl);
    if (b) { const i = schema.straenge.indexOf(b), z = i + richtung; if (z < 0 || z >= schema.straenge.length) return melden("Weiter geht es hier nicht."); return void aendern("Reihenfolge geändert", (s) => S.twStrangSchieben(s, b.id, richtung > 0 ? i + 2 : i - 1)); }
    const l = schema.gegenstaende.filter((x) => x.an === g.an && x.geschoss === g.geschoss && (g.an ? x.seite === g.seite : x.nach === g.nach)), i = l.indexOf(g), d = g.an && g.seite === "l" ? -richtung : richtung, z = i + d;
    if (z < 0 || z >= l.length || ["hausanschluss", "speicher"].includes(l[z].art)) return melden("Weiter geht es hier nicht. Zum Wechseln an einen anderen Strang ziehen.");
    aendern("Reihenfolge geändert", (s) => S.twVerschieben(s, g.id, { strang: g.an, geschoss: g.geschoss, seite: g.seite, nach: g.nach, i: d > 0 ? i + 2 : i - 1 }));
  }
  function loeschenAuswahl() {
    if (!auswahl) return;
    if (auswahl.startsWith("geschoss=")) {
      if (schema.geschosse.length < 2) return melden("Ein Geschoss muss bleiben.");
      if (aendern("Geschoss gelöscht", (s) => { S.twGeschossWeg(s, auswahl.slice(9)); })) melden("Geschoss gelöscht. Rückgängig holt es zurück.");
      return;
    }
    if (S.streckeVon(schema, auswahl)) return melden("Leitungen entstehen von allein. Lösche den Gegenstand oder den Strang.");
    aendern("Aus dem Schema gelöscht", (s) => { S.twEntfernen(s, auswahl); });
  }

  const ausgeben = (art) => dateiAusgeben(cad, q(`[data-tu="${art}"]`), melden, "Schema_Trinkwasser." + art, async () => {
    const m = await import("./schema-ausgabe.js"), b = zeichnen();
    return art === "dxf" ? m.schemaDxf(b, cad.projekt.layer, "TW_Schema_Warnung") : m.schemaPdf(b, cad.projekt.layer, cad.projekt, schema.titel);
  });

  // --- Bedienung ---
  const TUN = {
    schliessen, abbrechen: () => rahmen(), ausPlan, frei: freiAnlegen, neustart: () => start(), zurueck: () => schritt(zurueck, vor), vor: () => schritt(vor, zurueck),
    dxf: () => ausgeben("dxf"), pdf: () => ausgeben("pdf"), groesser: () => zoomen(1.3), kleiner: () => zoomen(1 / 1.3), ganz: () => { vonHand = false; einpassen(); },
    strangSetzen: () => werkzeugWaehlen("strang"), loeschen: loeschenAuswahl, links: () => umstellen(-1), rechts: () => umstellen(1),
    gOben: () => aendern("Geschoss dazu", (s) => geschossDazu(s, "oben")), gUnten: () => aendern("Geschoss dazu", (s) => geschossDazu(s, "unten")),
    armaturen: () => { let n = 0; const probe = klon(schema); n = S.armaturenErgaenzen(probe); if (!n) return melden("Alle üblichen Armaturen sind schon da."); aendern("Armaturen ergänzt", (s) => S.armaturenErgaenzen(s)); melden(`${n} ${n === 1 ? "Armatur" : "Armaturen"} ergänzt.`); },
    kopieren: () => {
      const von = q('[name="kopieVon"]').value, nach = [...W.querySelectorAll('[name="kopieNach"]:checked')].map((x) => x.value).filter((x) => x !== von);
      if (!nach.length) return melden("Bitte mindestens ein anderes Geschoss ankreuzen.");
      let n = 0; if (aendern("Geschoss übertragen", (s) => { n = S.twGeschossKopieren(s, auswahl, von, nach); })) melden(`${n} ${n === 1 ? "Gegenstand" : "Gegenstände"} übertragen.`);
    },
    imPlan: () => { const x = S.gegenstandVon(schema, auswahl); imPlanZeigen(x ? [x.el] : (S.strangVon(schema, auswahl) || S.streckeVon(schema, auswahl)).els); },
  };
  W.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    if (b.dataset.tu) TUN[b.dataset.tu]();
    else if (b.dataset.werkzeug != null) werkzeugWaehlen(b.dataset.werkzeug === werkzeug ? null : b.dataset.werkzeug);
    else if (b.dataset.einbauweg) aendern("Einbauteil entfernt", (s) => { const st = S.streckeVon(s, auswahl); st.einbau = st.einbau.filter((x) => x !== b.dataset.einbauweg); });
    else if (b.dataset.anschluss) aendern("Angeschlossen", (s) => S.nachholen(s, auswahl, b.dataset.anschluss));
    else if (b.dataset.geschosswahl) waehlen("geschoss=" + b.dataset.geschosswahl);
    else if (b.dataset.strang) waehlen(b.dataset.strang);
    else if (b.dataset.hinweis) { const h = hinweise()[Number(b.dataset.hinweis)]; if (h.ziel) waehlen(h.ziel); else if (h.els && h.els.length) imPlanZeigen(h.els); }
  });
  W.addEventListener("change", (e) => { if (e.target.closest(".sc-seite")) eingabe(e.target); });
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
    if (!schema || !q(".sc-blatt")) return;
    if (e.key === "Escape") { if (werkzeug) werkzeugWaehlen(null); else if (auswahl) waehlen(null); return; }
    if (imFeld) { if (e.key === "Enter") e.target.blur(); return; }
    if (strg && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) TUN.vor(); else TUN.zurueck(); }
    else if (strg && e.key.toLowerCase() === "y") { e.preventDefault(); TUN.vor(); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); loeschenAuswahl(); }
  }
  window.addEventListener("keydown", taste, true); window.addEventListener("resize", groesse);
  if (cad.bei) abmelden = cad.bei("projekt", vonAussen);
  rahmen();
  return { schliessen };
}
