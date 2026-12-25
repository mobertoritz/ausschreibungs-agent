// =====================================================================
//  Auftragsmanager – Projekte: „Gebäudemodell (IFC)“
//  IFC-Datei wählen → im Hintergrund lesen (public/ifc/ifc-arbeiter.js) → Räume, Bauteile, 3D.
//  Gespeichert werden die gelesenen Daten (src/ifc.js), nicht die Datei selbst.
//  Der eigentliche Leser und die 3D-Ansicht liegen getrennt in public/ifc/ und sind
//  auch in anderen Programmen nutzbar.
// =====================================================================
"use strict";

// Aussehen liegt in einer eigenen Datei, damit style.css unberührt bleibt
if (typeof document !== "undefined" && !document.querySelector('link[href="/ifc/ifc.css"]')) {
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/ifc/ifc.css"; document.head.appendChild(l);
}

const IFC = { modelle: {}, laden: {}, auf: {}, lesen: null, fehler: {}, fenster: null };
const ifcZahl = (n, st = 2) => (n == null || n === "" ? "–" : Number(n).toLocaleString("de-DE", { maximumFractionDigits: st }));
const ifcMb = (b) => (b >= 1048576 ? ifcZahl(b / 1048576, 1) + " MB" : ifcZahl(Math.max(1, b / 1024), 0) + " KB");
let ifcModul = null;
// Gängige englische Namen aus IFC (BaseQuantities, Pset_…Common) auf Deutsch
const IFC_NAMEN = { Length: "Länge m", Width: "Breite / Dicke m", Height: "Höhe m", Depth: "Tiefe m", Perimeter: "Umfang m",
  NetSideArea: "Wandfläche netto m²", GrossSideArea: "Wandfläche brutto m²", NetArea: "Fläche netto m²", GrossArea: "Fläche brutto m²",
  NetVolume: "Volumen netto m³", GrossVolume: "Volumen brutto m³", NetFloorArea: "Nettogrundfläche m²", GrossFloorArea: "Bruttogrundfläche m²",
  FinishCeilingHeight: "Lichte Höhe m", NetPerimeter: "Umfang netto m", GrossPerimeter: "Umfang brutto m",
  IsExternal: "Außenbauteil", ThermalTransmittance: "U-Wert W/(m²K)", LoadBearing: "Tragend", FireRating: "Feuerwiderstand",
  AcousticRating: "Schallschutz", Reference: "Bezeichnung", Status: "Status", Combustible: "Brennbar", HeatOutput: "Wärmeleistung W" };
const ifcLeser = () => (ifcModul = ifcModul || import("/ifc/ifc-lesen.js"));

// Block im Projekt (aufgerufen aus pjDetail)
function pjIfcBlock(v) {
  const auf = IFC.auf[v.id] ?? ((IFC.modelle[v.id] || []).length || IFC.lesen || IFC.fehler[v.id]);
  return `<details class="an-block pj-block" id="pj-ifc" ${auf ? "open" : ""}>
    <summary><h3>Gebäudemodell (IFC) ${(IFC.modelle[v.id] || []).length ? `<span class="chip">${IFC.modelle[v.id].length}</span>` : ""}</h3></summary>
    <div id="pj-ifc-inhalt">${pjIfcInhalt(v)}</div></details>`;
}

function pjIfcInhalt(v) {
  const l = IFC.modelle[v.id];
  if (!l) return `<p class="laden">Lade Modelle …</p>`;
  const f = IFC.fehler[v.id];
  const lesen = IFC.lesen && IFC.lesen.vid === v.id ? IFC.lesen : null;
  return `
    ${l.map((m) => `<div class="ifc-modell" data-id="${esc(m.id)}">
      <div><b>${esc(m.kurz.projekt || m.name)}</b><div class="meta">${esc(m.name)} · ${ifcMb(m.groesse)} · ${esc(m.schema || "IFC")} · ${pjZeit(m.angelegt)}</div>
        <div class="meta">${m.kurz.raeume} Räume · ${ifcZahl(m.kurz.flaeche)} m² · ${ifcZahl(m.kurz.volumen)} m³ · ${m.kurz.geschosse} Geschosse · ${m.kurz.bauteile} Bauteile${m.hat_geometrie ? "" : " · ohne 3D"}</div></div>
      <div class="knoepfe"><button class="btn klein haupt" data-ifc-auf="${esc(m.id)}">Öffnen</button><button class="btn klein" data-ifc-weg="${esc(m.id)}" title="Modell aus dem Projekt entfernen">Entfernen</button></div>
    </div>`).join("")}
    ${lesen ? `<div class="ifc-lesen" role="status"><div class="meta">${esc(lesen.name)} (${ifcMb(lesen.groesse)}): ${esc(lesen.schritt)} … ${Math.round(lesen.anteil * 100)} %</div>
        <div class="ifc-balken"><span style="width:${Math.round(lesen.anteil * 100)}%"></span></div>
        <button class="btn klein" id="pj-ifc-stopp">Abbrechen</button></div>`
    : `<label class="ifc-ablage" id="pj-ifc-ablage">
        <input type="file" id="pj-ifc-datei" accept=".ifc,.ifczip,.zip" hidden>
        <b>📐 IFC-Datei wählen</b> <span class="meta">oder hierher ziehen</span>
        <span class="meta">IFC 2x3 oder IFC 4 aus Revit, ArchiCAD, Allplan, Vectorworks … Die Datei wird auf deinem Gerät gelesen. Im Projekt gespeichert werden Räume, Flächen, Bauteile und die 3D-Ansicht.</span>
      </label>`}
    ${f ? `<div class="an-fehler ifc-fehler" role="alert">⚠ ${esc(f)}</div>` : ""}
    ${!l.length && !lesen && !f ? `<p class="hinweis">Noch kein Modell. Liegt vom Architekten ein IFC vor, lies es hier ein: Raumliste mit Flächen und Volumen, Bauteile mit Aufbau und U-Werten und ein 3D-Blick aufs Gebäude.</p>` : ""}`;
}

function pjIfcNeu(v) {
  const d = $("#pj-ifc"); if (d && (IFC.lesen || IFC.fehler[v.id]) && !d.open) { d.open = true; IFC.auf[v.id] = true; }
  const n = (IFC.modelle[v.id] || []).length, h = d && d.querySelector("summary h3");
  if (h) h.innerHTML = `Gebäudemodell (IFC) ${n ? `<span class="chip">${n}</span>` : ""}`; const el = $("#pj-ifc-inhalt"); if (el && PJ.aktuell === v.id) { el.innerHTML = pjIfcInhalt(v); pjIfcBinden(v); } }

async function pjIfcLaden(v) {
  if (IFC.laden[v.id]) return;
  IFC.laden[v.id] = true;
  try { IFC.modelle[v.id] = (await api("/vorgang/" + encodeURIComponent(v.id) + "/ifc")).modelle; }
  catch (e) { IFC.modelle[v.id] = []; IFC.fehler[v.id] = "Modelle konnten nicht geladen werden: " + e.message; }
  IFC.laden[v.id] = false;
  if (PJ.aktuell === v.id) {
    const d = $("#pj-ifc"); if (d && IFC.modelle[v.id].length && IFC.auf[v.id] == null) d.open = true;
    const s = d && d.querySelector("summary h3"); if (s) s.innerHTML = `Gebäudemodell (IFC) ${IFC.modelle[v.id].length ? `<span class="chip">${IFC.modelle[v.id].length}</span>` : ""}`;
    pjIfcNeu(v);
  }
}

function pjIfcBinden(v) {
  const d = $("#pj-ifc"); if (d) d.ontoggle = () => { IFC.auf[v.id] = d.open; };
  if (!IFC.modelle[v.id]) { pjIfcLaden(v); return; }
  const inp = $("#pj-ifc-datei");
  if (inp) inp.onchange = () => { if (inp.files[0]) pjIfcLesen(v, inp.files[0]); };
  const ab = $("#pj-ifc-ablage");
  if (ab) {
    ab.ondragover = (e) => { e.preventDefault(); ab.classList.add("drueber"); };
    ab.ondragleave = () => ab.classList.remove("drueber");
    ab.ondrop = (e) => { e.preventDefault(); ab.classList.remove("drueber"); const f = e.dataTransfer.files[0]; if (f) pjIfcLesen(v, f); };
  }
  const st = $("#pj-ifc-stopp"); if (st) st.onclick = () => { if (IFC.lesen && IFC.lesen.arbeiter) IFC.lesen.arbeiter.terminate(); IFC.lesen = null; pjIfcNeu(v); };
  document.querySelectorAll("[data-ifc-auf]").forEach((b) => b.onclick = () => pjIfcOeffnen(v, b.dataset.ifcAuf));
  document.querySelectorAll("[data-ifc-weg]").forEach((b) => b.onclick = () => {
    const m = IFC.modelle[v.id].find((x) => x.id === b.dataset.ifcWeg);
    dialog(`<h3>Modell entfernen?</h3><p>„${esc(m ? m.name : "")}“ wird aus dem Projekt entfernt (Raumliste, Bauteile, 3D). Die IFC-Datei selbst bleibt, wo sie ist.</p>
      <div class="knoepfe"><button class="btn" id="zu">Abbrechen</button><button class="btn haupt" id="ja" style="background:var(--rot)">Entfernen</button></div>`, (hg) => {
      $("#ja", hg).onclick = async () => {
        await speichere("/ifc/" + encodeURIComponent(b.dataset.ifcWeg), "DELETE");
        IFC.modelle[v.id] = IFC.modelle[v.id].filter((x) => x.id !== b.dataset.ifcWeg);
        hg.remove(); toast("Modell entfernt"); pjIfcNeu(v);
      };
    });
  });
}

// Datei lesen (im Web Worker; ohne Worker-Unterstützung direkt)
async function pjIfcLesen(v, datei) {
  IFC.fehler[v.id] = "";
  const L = await ifcLeser();
  if (!/\.(ifc|ifczip|zip)$/i.test(datei.name)) { IFC.fehler[v.id] = `„${datei.name}“ ist keine IFC-Datei. Bitte eine Datei mit der Endung .ifc wählen.`; return pjIfcNeu(v); }
  if (datei.size > L.IFC_MAX_BYTES) { IFC.fehler[v.id] = `Die Datei ist ${ifcMb(datei.size)} groß, möglich sind ${ifcMb(L.IFC_MAX_BYTES)}. Bitte im CAD-Programm nur einen Teil (z. B. ohne Möbel) als IFC ausgeben.`; return pjIfcNeu(v); }
  if (!datei.size) { IFC.fehler[v.id] = "Die Datei ist leer."; return pjIfcNeu(v); }
  const SCHRITT = { laden: "Datei laden", lesen: "Datei lesen", auswerten: "Räume und Bauteile auswerten", geometrie: "3D-Form berechnen", fertig: "Fertig" };
  IFC.lesen = { vid: v.id, name: datei.name, groesse: datei.size, anteil: 0, schritt: SCHRITT.laden };
  pjIfcNeu(v);
  let modell;
  try {
    modell = await new Promise((ok, nein) => {
      let w;
      try { w = new Worker("/ifc/ifc-arbeiter.js", { type: "module" }); } catch (e) { w = null; }
      if (!w) { // Notweg: im Hauptfenster lesen
        datei.arrayBuffer().then((b) => L.dateiZuText(b, (u8) => L.zipEntpacken(u8))).then((t) => ok(L.ifcLesen(t))).catch(nein);
        return;
      }
      IFC.lesen.arbeiter = w;
      let zuletzt = 0, gestartet = false;
      const imFenster = () => datei.arrayBuffer().then((b) => L.dateiZuText(b, (u8) => L.zipEntpacken(u8))).then((t) => ok(L.ifcLesen(t))).catch(nein);
      w.onmessage = (e) => {
        const d = e.data;
        gestartet = true;
        if (d.fehler) { w.terminate(); return nein(Object.assign(new Error(d.fehler), { code: d.code })); }
        if (d.modell) { w.terminate(); return ok(d.modell); }
        if (IFC.lesen && Date.now() - zuletzt > 150) {
          zuletzt = Date.now(); IFC.lesen.anteil = d.fortschritt; IFC.lesen.schritt = SCHRITT[d.schritt] || d.schritt;
          const s = $(".ifc-lesen .meta"), b = $(".ifc-balken span");
          if (s) s.textContent = `${IFC.lesen.name} (${ifcMb(IFC.lesen.groesse)}): ${IFC.lesen.schritt} … ${Math.round(d.fortschritt * 100)} %`;
          if (b) b.style.width = Math.round(d.fortschritt * 100) + "%";
        }
      };
      w.onerror = (e) => { e.preventDefault && e.preventDefault(); w.terminate(); if (!gestartet) return imFenster(); nein(new Error("Der Speicher reicht für diese Datei nicht. Bitte am PC öffnen oder eine kleinere IFC ausgeben.")); };
      w.postMessage(datei);
    });
  } catch (e) {
    if (!IFC.lesen) return; // abgebrochen
    IFC.lesen = null; IFC.fehler[v.id] = e.message; return pjIfcNeu(v);
  }
  if (!IFC.lesen) return; // abgebrochen
  IFC.lesen = null;
  if (!modell.raeume.length && !modell.bauteile.length) {
    IFC.fehler[v.id] = "Die Datei ist lesbar, enthält aber weder Räume noch Bauteile. Ist das vielleicht nur ein Lageplan oder eine leere Vorlage?";
    return pjIfcNeu(v);
  }
  // Speichern: Daten + (wenn klein genug) die 3D-Form gepackt
  let gespeichert = null, hinweis = "";
  try {
    const daten = L.zumSpeichern(modell);
    let geo = "";
    const bytes = L.geometriePacken(modell.geometrie);
    if (bytes) {
      const z = typeof CompressionStream === "function" ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()) : null;
      if (z && z.length * 1.34 < 1_900_000) geo = ifcBase64(z);
      else hinweis = "Die 3D-Form ist zu groß zum Speichern. Zum Ansehen die Datei später erneut wählen.";
    }
    if (daten.gekuerzt) hinweis = (hinweis ? hinweis + " " : "") + "Wegen der Größe sind nicht alle Bauteil-Eigenschaften gespeichert.";
    const r = await api("/vorgang/" + encodeURIComponent(v.id) + "/ifc", "POST", { name: datei.name, groesse: datei.size, daten, geometrie: geo });
    gespeichert = r.modell;
    // Dieselbe Datei nochmal eingelesen: alte Fassung ersetzen statt doppelt führen
    const alt = (IFC.modelle[v.id] || []).filter((x) => x.name === datei.name && x.groesse === datei.size);
    for (const x of alt) await api("/ifc/" + encodeURIComponent(x.id), "DELETE").catch(() => {});
    IFC.modelle[v.id] = [gespeichert].concat((IFC.modelle[v.id] || []).filter((x) => !alt.includes(x)));
    toast(hinweis ? "Gespeichert. " + hinweis : "Modell gelesen und im Projekt gespeichert", hinweis ? 7000 : 3000);
  } catch (e) {
    IFC.fehler[v.id] = "Gelesen, aber nicht gespeichert: " + e.message + " Die Ansicht geht trotzdem.";
  }
  pjIfcNeu(v);
  ifcFenster(modell, modell.geometrie, gespeichert ? gespeichert.name : datei.name);
}

function ifcBase64(u8) { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

async function pjIfcOeffnen(v, id) {
  const meta = (IFC.modelle[v.id] || []).find((m) => m.id === id);
  toast("Modell wird geöffnet …", 1500);
  try {
    const [L, r] = await Promise.all([ifcLeser(), api("/ifc/" + encodeURIComponent(id))]);
    let geo = null;
    if (meta && meta.hat_geometrie && typeof DecompressionStream === "function") {
      const g = await api("/ifc/" + encodeURIComponent(id) + "/geometrie").catch(() => null);
      if (g && g.geometrie) {
        const roh = Uint8Array.from(atob(g.geometrie), (c) => c.charCodeAt(0));
        geo = L.geometrieEntpacken(new Uint8Array(await new Response(new Blob([roh]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()));
      }
    }
    ifcFenster(r.modell.daten, geo, r.modell.name);
  } catch (e) { toast("Modell nicht geöffnet: " + e.message, 5000); }
}

// ---------------------------------------------------------------------
//  Modell-Fenster: 3D, Räume, Bauteile, Eigenschaften
// ---------------------------------------------------------------------
// Was beim Öffnen zu sehen ist: alles außer Möbeln und Räumen. Bleibt dann nichts übrig (Modell nur mit Räumen), die Räume.
function ifcStart(teile) {
  const alle = new Set(teile.map((t) => t.kat));
  const kats = [...alle].filter((k) => k !== "raum" && k !== "moebel");
  return { kats: new Set(kats.length || alle.has("raum") ? kats : alle), raeume: !kats.length && alle.has("raum") };
}
async function ifcFenster(m, geo, dateiname) {
  ifcFensterZu();
  const F = { m, geo, ansicht: null, reiter: "raeume", auswahl: null, geschoss: "", kats: null, raeumeZeigen: false };
  IFC.fenster = F;
  const kats = [...new Set((geo ? geo.teile : []).map((t) => t.kat))].filter((k) => k !== "raum");
  const start = ifcStart(geo ? geo.teile : []);
  F.kats = start.kats; F.raeumeZeigen = start.raeume;
  const KN = { wand: "Wände", decke: "Decken", dach: "Dach", fenster: "Fenster", tuer: "Türen", tragwerk: "Tragwerk", treppe: "Treppen", tga: "Haustechnik", moebel: "Möbel", sonst: "Sonstiges" };
  const hg = document.createElement("div");
  hg.className = "ifc-hg";
  hg.innerHTML = `<div class="ifc-fenster" role="dialog" aria-label="Gebäudemodell">
    <div class="ifc-kopf">
      <div><b>${esc(m.projekt && (m.projekt.langname || m.projekt.name) || dateiname)}</b>
        <div class="meta">${esc(dateiname)} · ${esc(m.schema || "IFC")}${m.software ? " · " + esc(m.software.slice(0, 80)) : ""}</div></div>
      <button class="btn klein" id="ifc-zu" aria-label="Schließen">✕ Schließen</button>
    </div>
    <div class="ifc-zahlen">
      <span><b>${m.raeume.length}</b> Räume</span><span><b>${ifcZahl(m.raeume.reduce((s, r) => s + (r.flaeche || 0), 0))}</b> m²</span>
      <span><b>${ifcZahl(m.raeume.reduce((s, r) => s + (r.volumen || 0), 0))}</b> m³</span><span><b>${m.geschosse.length}</b> Geschosse</span>
      <span><b>${m.bauteile.filter((b) => b.teilVon == null).length}</b> Bauteile</span>
    </div>
    ${(m.hinweise || []).concat(m.gekuerzt ? ["Wegen der Größe sind nicht alle Bauteil-Eigenschaften gespeichert. Für alle Details die Datei erneut wählen."] : []).map((h) => `<div class="ifc-hinweis">${esc(h)}</div>`).join("")}
    <div class="ifc-haupt">
      <div class="ifc-3d">
        ${geo ? `<div class="ifc-werkzeug">
            <select id="ifc-geschoss" aria-label="Geschoss"><option value="">Alle Geschosse</option>${m.geschosse.map((g) => `<option value="${esc(g.name)}">${esc(g.name)}${g.hoehe != null ? ` (${ifcZahl(g.hoehe)} m)` : ""}</option>`).join("")}</select>
            ${kats.map((k) => `<button class="btn klein ${F.kats.has(k) ? "an" : ""}" data-kat="${k}">${KN[k] || k}</button>`).join("")}
            ${geo.teile.some((t) => t.kat === "raum") ? `<button class="btn klein ${F.raeumeZeigen ? "an" : ""}" data-kat="raum">Räume</button>` : ""}
            <button class="btn klein" id="ifc-einpassen" title="Ganzes Modell zeigen">⟲</button>
          </div>
          <canvas id="ifc-canvas"></canvas>
          <div class="meta ifc-bedienung">Ziehen = drehen · Rechte Maustaste oder zwei Finger = verschieben · Rad oder zwei Finger = zoomen · Tippen = Bauteil wählen</div>`
        : `<div class="ifc-ohne3d"><p>Für dieses Modell ist keine 3D-Ansicht gespeichert.</p><p class="meta">Räume und Bauteile stehen rechts. Für die 3D-Ansicht die IFC-Datei im Projekt erneut wählen.</p></div>`}
      </div>
      <div class="ifc-seite">
        <div class="an-filter ifc-reiter">${[["raeume", `Räume (${m.raeume.length})`], ["bauteile", `Bauteile (${m.bauteile.filter((b) => b.teilVon == null).length})`], ["auswahl", "Auswahl"]].map(([k, t]) =>
          `<button class="btn klein ${k === F.reiter ? "an" : ""}" data-reiter="${k}">${t}</button>`).join("")}</div>
        <div id="ifc-liste" class="ifc-liste"></div>
      </div>
    </div>
  </div>`;
  document.body.appendChild(hg);
  document.body.classList.add("ifc-offen");
  F.hg = hg;
  $("#ifc-zu", hg).onclick = ifcFensterZu;
  hg.addEventListener("keydown", (e) => { if (e.key === "Escape") ifcFensterZu(); });
  $("#ifc-zu", hg).focus();
  if (geo) {
    try {
      const { ifcAnsicht } = await import("/ifc/ifc-ansicht.js");
      F.ansicht = ifcAnsicht($("#ifc-canvas", hg), geo, { beiAuswahl: (id) => ifcWaehle(id, false) });
      ifcFilter();
    } catch (e) { $(".ifc-3d", hg).innerHTML = `<div class="ifc-ohne3d"><p>${esc(e.message)}</p><p class="meta">Räume und Bauteile stehen trotzdem rechts.</p></div>`; }
    hg.querySelectorAll("[data-kat]").forEach((b) => b.onclick = () => {
      const k = b.dataset.kat;
      if (k === "raum") F.raeumeZeigen = !F.raeumeZeigen; else F.kats.has(k) ? F.kats.delete(k) : F.kats.add(k);
      b.classList.toggle("an", k === "raum" ? F.raeumeZeigen : F.kats.has(k));
      ifcFilter();
    });
    const gs = $("#ifc-geschoss", hg); if (gs) gs.onchange = () => { F.geschoss = gs.value; ifcFilter(); };
    const ep = $("#ifc-einpassen", hg); if (ep) ep.onclick = () => F.ansicht && F.ansicht.einpassen();
  }
  hg.querySelectorAll("[data-reiter]").forEach((b) => b.onclick = () => { F.reiter = b.dataset.reiter; ifcListe(); });
  ifcListe();
}

function ifcFensterZu() {
  const F = IFC.fenster;
  if (!F) return;
  if (F.ansicht) F.ansicht.zerstoeren();
  F.hg.remove(); IFC.fenster = null;
  document.body.classList.remove("ifc-offen");
}

function ifcFilter() {
  const F = IFC.fenster;
  if (!F || !F.ansicht) return;
  const kats = new Set(F.kats); if (F.raeumeZeigen) kats.add("raum");
  let geschoss = null;
  if (F.geschoss) geschoss = new Set(F.m.bauteile.filter((b) => b.geschoss === F.geschoss).map((b) => b.id).concat(F.m.raeume.filter((r) => r.geschoss === F.geschoss).map((r) => r.id)));
  // gewählter Raum wird immer gezeigt
  if (F.auswahl && F.m.raeume.some((r) => r.id === F.auswahl)) kats.add("raum");
  F.ansicht.zeigen({ kats, geschoss, markiert: new Set(F.auswahl != null ? [F.auswahl] : []) });
}

function ifcWaehle(id, hinsehen) {
  const F = IFC.fenster;
  if (!F) return;
  F.auswahl = id;
  ifcFilter();
  if (hinsehen && F.ansicht && id != null) F.ansicht.hinsehen(id);
  if (id != null) F.reiter = "auswahl";
  ifcListe();
}

function ifcListe() {
  const F = IFC.fenster, el = F && $("#ifc-liste", F.hg);
  if (!el) return;
  F.hg.querySelectorAll("[data-reiter]").forEach((b) => b.classList.toggle("an", b.dataset.reiter === F.reiter));
  const m = F.m;
  if (F.reiter === "raeume") {
    if (!m.raeume.length) { el.innerHTML = `<p class="meta">In diesem Modell sind keine Räume (IfcSpace) angelegt. Im CAD-Programm die Räume mit ausgeben, dann kommen hier Flächen und Volumen.</p>`; return; }
    let gs = "";
    el.innerHTML = `<table class="ifc-tabelle"><thead><tr><th>Nr.</th><th>Raum</th><th class="z">m²</th><th class="z">Höhe</th><th class="z">m³</th></tr></thead><tbody>
      ${m.raeume.map((r) => `${r.geschoss !== gs ? `<tr class="ifc-gs"><td colspan="5">${esc((gs = r.geschoss) || "ohne Geschoss")}</td></tr>` : ""}
        <tr data-id="${r.id}" class="${F.auswahl === r.id ? "an" : ""}"><td>${esc(r.nr)}</td><td>${esc(r.name || "–")}${r.quelle === "Geometrie" ? ` <span class="meta" title="Fläche aus der Raumform berechnet, im Modell stand keine">≈</span>` : ""}</td>
        <td class="z">${ifcZahl(r.flaeche)}</td><td class="z">${ifcZahl(r.hoehe)}</td><td class="z">${ifcZahl(r.volumen)}</td></tr>`).join("")}
      </tbody><tfoot><tr><td></td><td>Summe</td><td class="z">${ifcZahl(m.raeume.reduce((s, r) => s + (r.flaeche || 0), 0))}</td><td></td><td class="z">${ifcZahl(m.raeume.reduce((s, r) => s + (r.volumen || 0), 0))}</td></tr></tfoot></table>
      <div class="knoepfe"><button class="btn klein" id="ifc-csv">Raumliste als Excel (CSV)</button></div>
      ${m.raeume.some((r) => r.quelle === "Geometrie") ? `<p class="hinweis">≈ = Fläche aus der Raumform berechnet, weil das Modell keine Fläche mitliefert.</p>` : ""}`;
    el.querySelectorAll("tr[data-id]").forEach((t) => t.onclick = () => ifcWaehle(Number(t.dataset.id), true));
    $("#ifc-csv", el).onclick = async () => { const L = await ifcLeser(); download("Raumliste.csv", L.raeumeCsv(m), "text/csv;charset=utf-8"); };
    return;
  }
  if (F.reiter === "bauteile") {
    if (!m.bauteile.length) { el.innerHTML = `<p class="meta">Keine Bauteile im Modell.</p>`; return; }
    const gruppen = new Map();
    for (const b of m.bauteile) if (b.teilVon == null) { const k = b.art; if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(b); }
    el.innerHTML = [...gruppen.entries()].sort((a, b) => b[1].length - a[1].length).map(([art, l]) => `<details class="ifc-gruppe"><summary><b>${esc(art)}</b> <span class="meta">${l.length}</span></summary>
      ${l.slice(0, 300).map((b) => `<div class="ifc-zeile ${F.auswahl === b.id ? "an" : ""}" data-id="${b.id}">${esc(b.name || b.typname || art)}<span class="meta">${esc([b.geschoss, b.typname && b.typname !== b.name ? b.typname : ""].filter(Boolean).join(" · "))}</span></div>`).join("")}
      ${l.length > 300 ? `<p class="meta">… und ${l.length - 300} weitere</p>` : ""}</details>`).join("");
    el.querySelectorAll(".ifc-zeile").forEach((t) => t.onclick = () => ifcWaehle(Number(t.dataset.id), true));
    return;
  }
  // Auswahl: Eigenschaften
  const r = m.raeume.find((x) => x.id === F.auswahl), b = !r && m.bauteile.find((x) => x.id === F.auswahl);
  if (!r && !b) { el.innerHTML = `<p class="meta">${F.ansicht ? "Im 3D-Bild auf ein Bauteil tippen oder links in der Liste wählen." : "In der Raum- oder Bauteilliste etwas wählen."}</p>`; return; }
  const satz = (titel, w) => Object.keys(w || {}).length ? `<details class="ifc-gruppe" open><summary><b>${esc(titel)}</b></summary><table class="ifc-tabelle klein">${Object.entries(w).map(([k, x]) =>
    `<tr><td>${esc(IFC_NAMEN[k] || k)}</td><td>${esc(typeof x === "number" ? ifcZahl(x, 3) : x ?? "")}</td></tr>`).join("")}</table></details>` : "";
  const o = r || b;
  el.innerHTML = `<h3 class="ifc-titel">${esc(r ? [r.nr, r.name].filter(Boolean).join(" ") : b.name || b.art)}</h3>
    <div class="meta">${esc(r ? "Raum" : b.art)}${o.geschoss ? " · " + esc(o.geschoss) : ""}${b && b.typname ? " · Typ " + esc(b.typname) : ""}</div>
    ${r ? satz("Kennwerte", { "Fläche m²": r.flaeche, "Höhe m": r.hoehe, "Volumen m³": r.volumen, "Umfang m": r.umfang, "Fläche aus": r.quelle || "–",
      ...(r.grenzen ? { "Begrenzungen außen": r.grenzen.aussen, "Begrenzungen innen": r.grenzen.innen } : {}) }) : ""}
    ${b && b.material && b.material.length ? `<details class="ifc-gruppe" open><summary><b>Material / Aufbau</b></summary><table class="ifc-tabelle klein">${b.material.map((x) => `<tr><td>${esc(x.name || "–")}</td><td class="z">${x.dicke ? ifcZahl(x.dicke, 1) + " mm" : ""}</td></tr>`).join("")}
      ${b.material.some((x) => x.dicke) ? `<tr><td><b>Gesamt</b></td><td class="z"><b>${ifcZahl(b.material.reduce((s, x) => s + (x.dicke || 0), 0), 1)} mm</b></td></tr>` : ""}</table></details>` : ""}
    ${Object.entries(o.mengen || {}).map(([k, w]) => satz(k === "BaseQuantities" || k.startsWith("Qto_") ? "Mengen" : k, w)).join("")}
    ${Object.entries(o.psets || {}).map(([k, w]) => satz(k, w)).join("")}
    ${o.guid ? `<p class="meta">GUID ${esc(o.guid)}</p>` : ""}`;
}
