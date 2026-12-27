// =====================================================================
//  Auftragsmanager – Reiter "Heizlast"
//  Grundriss hochladen → KI (Claude oder kostenloses Modell) liest Räume, Maße, Fenster aus → Mo prüft
//  hier (Plan links, Raumliste rechts) → fester Rechenkern rechnet die
//  raumweise Norm-Heizlast → Bericht (Drucken/PDF) und Excel.
//  Server-Teil: src/heizlast/ (Rechenkern läuft zusätzlich live im Browser)
// =====================================================================
"use strict";

const HL = { liste: null, stamm: null, ki: false, modell: "", p: null, plaene: {}, aktivPlan: null, erg: null, kern: null, t: null, eigene: {} };
const HL_STATUS = ["Unterlagen", "Erfassung", "Prüfen", "Berechnet", "Geliefert", "Abgeschlossen", "Archiv"];
const HL_PHASEN = { unterlagen_fehlen: "Unterlagen fehlen", dateien_laden: "Anhänge werden geladen", bereit: "Bereit zum Auslesen", ergebnis_pruefen: "Ergebnis prüfen", abgeschlossen: "Ergebnis gesendet" };
const HL_TYPEN_WAND = ["AW", "IW", "DA", "DE", "FB", "KW"];
const HL_GEGEN_KURZ = { aussen: "außen", erdreich: "Erdreich", unbeheizt: "unbeheizt", beheizt: "beheizt", nachbar_wohnung: "Nachbarwhg.", nachbar_gebaeude: "Nachbarhaus" };
const RICHTUNGEN = ["", "N", "NO", "O", "SO", "S", "SW", "W", "NW"];
const hlZahl = (x) => (x === "" || x == null || isNaN(Number(x)) ? null : Number(x));
const hlW = (x) => Math.round(x || 0).toLocaleString("de-DE");
const hlKomma = (x) => (typeof x === "number" ? String(x).replace(".", ",") : x ?? "");
const hlF = (x, n = 2) => (x == null || x === "" ? "" : Number(x).toLocaleString("de-DE", { maximumFractionDigits: n }));

async function hlLaden() {
  const r = await api("/heizlast");
  HL.liste = r.projekte; HL.ki = r.ki_bereit; HL.modell = r.modell; HL.kiInfo = r.ki || {}; HL.eigene = r.parameter || {};
  if (!HL.stamm) HL.stamm = await api("/heizlast/stammdaten");
  if (!HL.kern) {
    try { HL.kern = await import("/heizlast-kern/rechnen.js"); } catch (e) { HL.kern = null; } // Fallback: Server rechnet
  }
}

async function heizlast(el) {
  if (!HL.liste) { el.innerHTML = `<p class="laden">Lade Heizlast-Projekte …</p>`; try { await hlLaden(); } catch (e) { el.innerHTML = `<p class="laden">Fehler: ${esc(e.message)}</p>`; return; } }
  if (HL.p) hlProjektAnsicht(el); else hlListe(el);
}

// ---------------------------------------------------------------------
//  Projektliste
// ---------------------------------------------------------------------
function hlListe(el) {
  el.innerHTML = `
    <div class="karte hl-block">
      <div class="reihe" style="align-items:center">
        <div style="flex:1"><b>Heizlast-Projekte</b><div class="meta">Grundriss hochladen, von der KI auslesen lassen, prüfen, rechnen. ${HL.ki ? `Bilderkennung: ${esc(HL.modell)}.` : "Keine Bilderkennung bereit: Räume von Hand anlegen oder das Beispiel laden."}</div></div>
        <button class="btn" id="hl-kiwahl" title="Claude oder kostenloses Modell">Bilderkennung</button>
        <button class="btn" id="hl-agent">Agent</button>
        <button class="btn" id="hl-param">Rechenwerte</button>
        <button class="btn haupt" id="hl-neu">＋ Neues Projekt</button>
      </div>
      ${hlParameterGeprueft() ? "" : `<div class="hl-warn">Die Rechenwerte (Innentemperaturen, Zuschläge, Faktoren) sind noch nicht gegen deine Norm geprüft. Unter „Rechenwerte“ einmal durchgehen.</div>`}
    </div>
    <div class="liste" id="hl-liste">${HL.liste.map((p) => `
      <div class="eintrag" data-id="${esc(p.id)}"><b>${esc(p.name)}</b> <span class="chip ${p.status === "Prüfen" ? "rot" : p.status === "Berechnet" ? "blau" : ["Geliefert", "Abgeschlossen"].includes(p.status) ? "gruen" : ""}">${esc(p.status)}</span>${p.phase ? ` <span class="chip ${p.phase === "ergebnis_pruefen" || p.phase === "bereit" ? "rot" : ""}" title="Projekt-Agent">🤖 ${esc(HL_PHASEN[p.phase] || p.phase)}</span>` : ""}
      <div class="meta">${esc([p.kunde, p.adresse].filter(Boolean).join(" · "))} · geändert ${esc(new Date(p.geaendert).toLocaleDateString("de-DE"))}</div></div>`).join("") || `<div class="a-leer">Noch keine Projekte.</div>`}</div>`;
  $("#hl-neu").onclick = hlNeu;
  $("#hl-param").onclick = hlParameterDialog;
  $("#hl-agent").onclick = hlAgentEinstellungen;
  $("#hl-kiwahl").onclick = hlKiWahl;
  $("#hl-liste").onclick = async (e) => { const k = e.target.closest(".eintrag"); if (k) await hlOeffnen(k.dataset.id); };
}

function hlMischen(a, b) {
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" && !Array.isArray(a[k])) hlMischen(a[k], v);
    else a[k] = v;
  }
  return a;
}
// Werte, mit denen wirklich gerechnet wird: Startwerte plus Mos eigene Rechenwerte
function hlWerte() { return hlMischen(structuredClone(HL.stamm.standard), HL.eigene || {}); }
const hlEuroCent = (dollar) => (dollar == null ? "" : dollar < 0.01 ? "unter 1 US-Cent" : `etwa ${Math.round(dollar * 100)} US-Cent`);
function hlParameterGeprueft() { return !!(HL.eigene && HL.eigene._geprueft); }

function hlNeu() {
  dialog(`<h2>Neues Heizlast-Projekt</h2>
    <div class="feld"><label>Projektname</label><input id="n-name" placeholder="z. B. EFH Müller, Wermelskirchen"></div>
    <div class="reihe"><div class="feld"><label>Kunde</label><input id="n-kunde"></div><div class="feld"><label>Adresse</label><input id="n-adr"></div></div>
    <div class="knoepfe"><button class="btn haupt" id="n-ok">Anlegen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#n-name", hg).focus();
    $("#n-ok", hg).onclick = async () => {
      const p = await speichere("/heizlast", "POST", { name: $("#n-name", hg).value || "Neues Projekt", kunde: $("#n-kunde", hg).value, adresse: $("#n-adr", hg).value });
      hg.remove(); HL.liste.unshift(p); HL.p = p; HL.aktivPlan = null; inhalt();
    };
  });
}

async function hlOeffnen(id) {
  HL.p = await api("/heizlast/" + encodeURIComponent(id));
  HL.aktivPlan = HL.p.dateien[0] ? HL.p.dateien[0].id : null;
  inhalt();
}

// ---------------------------------------------------------------------
//  Projekt: Plan links, Daten rechts
// ---------------------------------------------------------------------
function hlProjektAnsicht(el) {
  const p = HL.p;
  el.innerHTML = `
    <div class="karte hl-block hl-kopf">
      <button class="btn klein" id="hl-zurueck">← Projekte</button>
      <input class="hl-titel" data-feld="name" value="${esc(p.name)}">
      <input data-feld="kunde" placeholder="Kunde" value="${esc(p.kunde)}">
      <input data-feld="adresse" placeholder="Adresse" value="${esc(p.adresse)}">
      <select data-feld="status">${HL_STATUS.map((s) => `<option ${s === p.status ? "selected" : ""}>${s}</option>`).join("")}</select>
      ${p.vorgang_id && typeof zeigeVorgang === "function" ? `<button class="btn klein" id="hl-vorgang" title="Angebot, Zusage und Rechnung zu diesem Projekt">📁 ${esc((p.daten.vorgang && (p.daten.vorgang.projekt_nr || p.daten.vorgang.angebot_nr)) || "Projekt")}</button>` : ""}
      <span class="gespeichert" id="hl-gesp"></span>
      <span style="flex:1"></span>
      <button class="btn" id="hl-ki" title="${HL.ki ? `${esc(HL.modell)} liest Räume, Maße und Fenster aus dem Plan` : "Keine Bilderkennung bereit"}" ${HL.ki ? "" : "disabled"}>✨ Mit KI auslesen</button>
      <button class="btn" id="hl-bsp" title="Erfundenes Beispielhaus laden (ohne KI)">Beispiel laden</button>
      <button class="btn" id="hl-zeichnen" title="Heizlast je Raum in den Grundriss setzen (für Bericht, DXF, IFC)">✏️ Im Grundriss</button>
      <button class="btn" id="hl-bericht" title="Kundenbericht als PDF">📄 Bericht</button>
      <button class="btn" id="hl-export" title="Excel, DXF, IFC, CSV">Export ▾</button>
      <button class="btn haupt" id="hl-senden" title="Bericht und Dateien an den Kunden mailen (nur nach deinem Klick)">📤 Ergebnis senden</button>
      <button class="btn klein" id="hl-mehr">⋯</button>
    </div>
    <div class="hl-raster">
      <div class="karte hl-plan" id="hl-plan"></div>
      <div>
        ${p.daten.agent ? `<div class="karte hl-block hl-agent" id="hl-agent-box"><p class="meta">Lade Agent …</p></div>` : ""}
        <div class="karte hl-block" id="hl-drive-box"><span class="meta">Google Drive …</span></div>
        <details class="karte hl-block" id="hl-geb" ${p.daten.raeume && p.daten.raeume.length ? "" : "open"}><summary><b>Gebäude und Bauteile</b> <span class="meta">θ_e, Baujahr, U-Werte</span></summary><div id="hl-geb-inhalt"></div></details>
        <div class="karte hl-block" id="hl-ergebnis"></div>
        <div class="karte hl-block" id="hl-hinweise"></div>
        <div id="hl-raeume"></div>
        <div class="knoepfe" style="margin:10px 0 40px"><button class="btn" id="hl-raum-neu">＋ Raum</button></div>
      </div>
    </div>
    <details class="karte hl-block hl-hf" id="hl-hf"></details>`;
  // Erst speichern, dann zurück (sonst gingen Änderungen der letzten Sekunde verloren)
  $("#hl-zurueck").onclick = async (ev) => { ev.target.disabled = true; try { await hlSpeichernJetzt(); } catch (e) { ev.target.disabled = false; return; } HL.p = null; HL.liste = null; inhalt(); };
  const vg = $("#hl-vorgang"); if (vg) vg.onclick = async () => { await hlSpeichernJetzt(); zeigeVorgang(p.vorgang_id); };
  el.querySelectorAll(".hl-kopf [data-feld]").forEach((i) => i.onchange = () => { p[i.dataset.feld] = i.value; hlSpeichern(true); });
  $("#hl-ki").onclick = hlKi;
  $("#hl-bsp").onclick = hlBeispiel;
  $("#hl-bericht").onclick = () => hlBerichtPdf().catch((e) => toast(e.message, 6000));
  $("#hl-export").onclick = (e) => hlExportMenue(e.currentTarget);
  $("#hl-zeichnen").onclick = () => hlZeichnen().catch((e) => toast(e.message, 6000));
  $("#hl-senden").onclick = () => hlErgebnisDialog().catch((e) => toast(e.message, 6000));
  $("#hl-mehr").onclick = (e) => kleinesMenue(e.currentTarget, [
    ["Rechenwerte (Parameter)", "", hlParameterDialog],
    ["🔗 Kunden-Link (Unterlagen hochladen)", "", () => kundenLinkZeigen("heizlast", HL.p.id)],
    ...(HL.p.daten.raeume_vorher ? [[`↩ Raumliste von vor dem Auslesen (${HL.p.daten.raeume_vorher.raeume.length} Räume)`, "", hlRaeumeZurueck]] : []),
    ["Als geliefert markieren (ohne Mail)", "", () => hlGeliefert("")],
    ["Projekt löschen", "", hlLoeschen],
  ]);
  $("#hl-raum-neu").onclick = () => {
    const vor = p.daten.raeume[p.daten.raeume.length - 1];
    const r = { id: hlId("r"), name: "Neuer Raum", geschoss: vor ? vor.geschoss : "EG", nutzung: "wohnen", beheizt: true,
      bauteile: [{ id: hlId("b"), typ: "AW", katalog: "AW", bezeichnung: "Außenwand", gegen: "aussen", oeffnungen: [{ typ: "FE", katalog: "FE", bezeichnung: "Fenster", anzahl: 1 }] }] };
    p.daten.raeume.push(r); (HL.offen = HL.offen || {})[r.id] = true; hlRaeume(); hlRechnen(); hlSpeichern();
    setTimeout(() => { const d = document.querySelector(`[data-rid="${r.id}"]`); if (d) { d.scrollIntoView({ behavior: "smooth", block: "center" }); const n = d.querySelector("input"); n && n.select(); } }, 50);
  };
  hlPlan(); hlGebaeude(); hlRaeume(); hlRechnen();
  if (p.daten.agent) hlAgentBox();
  hlDriveBox();
}

// ---------------------------------------------------------------------
//  Google-Drive-Ordner des Projekts (Abgleich in beide Richtungen macht das Apps Script)
// ---------------------------------------------------------------------
async function hlDriveBox() {
  const box = $("#hl-drive-box"); if (!box) return;
  let d;
  try { d = await api("/drive/projekt/" + encodeURIComponent(HL.p.id)); } catch (e) { box.innerHTML = `<span class="meta">Google Drive: ${esc(e.message)}</span>`; return; }
  const o = d.ordner;
  const fremd = d.dateien.filter((x) => x.herkunft === "drive");
  const kb = (b) => b ? (b > 1048576 ? (b / 1048576).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB") : "";
  box.innerHTML = !d.eingerichtet
    ? `<b>📁 Google Drive</b> <span class="meta">nicht verbunden. Einrichten unter Projekte → Einstellungen → Google.</span>`
    : `<div class="reihe" style="align-items:center;gap:8px;flex-wrap:wrap">
        <b>📁 Google Drive</b>
        ${o && o.ordner_id ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.name || "Ordner öffnen")}</a>` : o ? `<span class="meta">Ordner wird beim nächsten Abgleich angelegt</span>` : `<button class="btn klein" id="dr-anlegen">Ordner anlegen</button>`}
        <span style="flex:1"></span>
        <button class="btn klein" id="dr-jetzt" title="Sonst alle 10 Minuten von selbst">Jetzt abgleichen</button>
      </div>
      <div class="meta">Mail-Anhänge und hochgeladene Pläne landen im Ordner. Was du dort hineinlegst, erscheint hier (PDF und Bilder als Plan, alles andere als Link). Gelöscht wird nichts.${d.letzter_abgleich ? ` Letzter Abgleich: ${esc(d.letzter_abgleich)}.` : ""}</div>
      ${fremd.length ? `<div class="meta" style="margin-top:6px"><b>Aus dem Drive-Ordner</b></div>${fremd.map((x) => `<div class="hl-agent-zeile"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a> <span class="meta">${kb(x.groesse)}</span> ${x.datei_id ? `<span class="chip gruen">als Plan übernommen</span>` : x.status === "laden" ? `<span class="chip">wird übertragen</span>` : `<span class="chip">Link</span>`}</div>`).join("")}` : ""}
      ${d.ablage.length ? `<div class="meta" style="margin-top:6px"><b>Weitere Mail-Anhänge</b> (nur Ablage, werden nicht ausgelesen)</div>${d.ablage.map((x) => { const g = d.dateien.find((y) => y.datei_id === x.id); return `<div class="hl-agent-zeile">${g ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : esc(x.name)} <span class="meta">${kb(x.groesse)}${g ? "" : " · kommt beim nächsten Abgleich ins Drive"}</span></div>`; }).join("")}` : ""}`;
  const an = $("#dr-anlegen"); if (an) an.onclick = async () => { await speichere("/drive/projekt/" + encodeURIComponent(HL.p.id) + "/anlegen", "POST", {}); hlDriveBox(); };
  const j = $("#dr-jetzt");
  if (j) j.onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = "Gleiche ab …";
    try {
      const r = await speichere("/vorgaenge/drive-abgleich", "POST", {});
      if (!r.ok) toast(r.fehler, 8000);
      else { const a = r.antwort || {}; toast(`Abgleich: ${a.ordner || 0} Ordner, ${a.abgelegt || 0} abgelegt, ${a.uebernommen || 0} übernommen${(a.fehler || []).length ? " · " + a.fehler.join(" · ") : ""}`, 8000); }
      await hlOeffnen(HL.p.id);
    } catch (x) { toast(x.message, 8000); e.target.disabled = false; e.target.textContent = "Jetzt abgleichen"; }
  };
}

// ---------------------------------------------------------------------
//  Projekt-Agent: Stand, Mailverlauf, Anhänge, Ergebnis senden
// ---------------------------------------------------------------------
async function hlAgentBox() {
  const box = $("#hl-agent-box"); if (!box) return;
  let a;
  try { a = await api("/agent/projekt/" + encodeURIComponent(HL.p.id)); } catch (e) { box.innerHTML = `<p class="meta">Agent: ${esc(e.message)}</p>`; return; }
  HL.agent = a;
  const ag = a.agent || {};
  // Server-Stand übernehmen (Agent ändert Phase/Status im Hintergrund, z. B. nach Plan-Upload),
  // sonst schreibt das nächste automatische Speichern den alten Status zurück
  if (HL.p) {
    HL.p.daten.agent = ag;
    if (a.status && a.status !== HL.p.status && !HL.ungespeichert) {
      HL.p.status = a.status;
      const sel = document.querySelector('.hl-kopf [data-feld="status"]'); if (sel) sel.value = a.status;
    }
  }
  const offen = a.anhaenge.filter((x) => x.status === "offen").length;
  const rot = ["ergebnis_pruefen", "bereit"].includes(ag.phase);
  box.innerHTML = `
    <div class="reihe" style="align-items:center;gap:8px;flex-wrap:wrap">
      <b>🤖 Projekt-Agent</b> <span class="chip ${rot ? "rot" : ag.phase === "abgeschlossen" ? "gruen" : ""}">${esc(a.phase_text || ag.phase)}</span>
      <span class="meta">${esc(a.kunde_mail)}</span><span style="flex:1"></span>
      <button class="btn klein" id="ag-pruefen" title="Ganzen Mailverlauf neu prüfen (1 KI-Prüfung)">Neu prüfen</button>
      <button class="btn klein" id="ag-auslesen" ${HL.ki ? "" : "disabled title=\"Keine Bilderkennung bereit\""}>Auslesen + rechnen</button>
    </div>
    ${ag.zusammenfassung ? `<div class="meta" style="margin-top:4px">${esc(ag.zusammenfassung)}</div>` : ""}
    ${(() => { const g = ag.angaben || {}; const l = [g.telefon ? `☎ <a href="tel:${esc(String(g.telefon).replace(/[^\d+]/g, ""))}">${esc(g.telefon)}</a>` : "", g.gebaeudetyp ? esc(g.gebaeudetyp) : "", g.baujahr ? "Baujahr " + esc(g.baujahr) : "", g.flaeche_m2 ? esc(g.flaeche_m2) + " m²" : ""].filter(Boolean); return l.length ? `<div class="meta" style="margin-top:4px">${l.join(" · ")}</div>` : ""; })()}
    ${(ag.links || []).length ? `<div class="hl-warn">Der Kunde hat Download-Links geschickt, die die App nicht selbst laden kann. Bitte öffnen, Dateien speichern und in den Drive-Ordner legen: ${ag.links.map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(l.replace(/^https:\/\//, "").slice(0, 40))}</a>`).join(" · ")}</div>` : ""}
    ${(ag.annahmen || []).length ? `<div class="hl-warn">Kunde hat keine weiteren Unterlagen. Mit Annahmen rechnen: ${esc(ag.annahmen.join(" · "))}</div>` : ""}
    ${ag.phase === "unterlagen_fehlen" && (ag.fehlt || []).length ? `<div class="hl-warn">Fehlt noch: ${esc(ag.fehlt.join(" · "))}<br><span class="meta">${(ag.annahmen || []).length ? "Keine neue Rückfrage: bitte selbst entscheiden (Räume von Hand anlegen oder Kunden anrufen)." : `Die Rückfrage liegt als Entwurf unter <a href="#" id="ag-zu-anfragen">Anfragen</a>.`}</span></div>` : ""}
    ${ag.phase === "bereit" && !HL.ki ? `<div class="hl-warn">Alles da. Keine Bilderkennung bereit: Räume von Hand anlegen.</div>` : ""}
    ${ag.warnung ? `<div class="hl-warn">${esc(ag.warnung)}</div>` : ""}
    ${ag.neu && ag.phase === "ergebnis_pruefen" ? `<div class="hl-warn">${esc(ag.neu.text)}</div>` : ""}
    ${ag.lesefehler && ag.phase === "bereit" ? `<div class="hl-warn">${esc(ag.lesefehler)}</div>` : ""}
    ${ag.phase === "ergebnis_pruefen" ? `<div class="hl-warn">Bitte Räume, θ_e und U-Werte prüfen. Danach oben „📤 Ergebnis senden“. Ohne deinen Klick geht nichts raus.</div>` : ""}
    <div class="hl-agent-spalten">
      <div><div class="meta"><b>Mails</b></div>${a.mails.map((m) => `<div class="hl-agent-zeile">${esc(String(m.eingang).slice(0, 10))} · ${esc(m.betreff)} <span class="chip">${esc(m.status)}</span></div>`).join("") || `<div class="meta">–</div>`}</div>
      <div><div class="meta"><b>Anhänge</b>${offen ? ` (${offen} werden geladen)` : ""}</div>${a.anhaenge.map((x) => `<div class="hl-agent-zeile">${esc(x.name)}${/^(application\/pdf|image\/(png|jpeg|webp|gif))$/.test(x.typ) ? "" : ` <span class="meta">(Ablage)</span>`} <span class="chip ${x.status === "fertig" ? "gruen" : x.status === "offen" ? "" : "rot"}">${esc(x.status)}</span>${x.fehler ? ` <span class="meta">${esc(x.fehler)}</span>` : ""}</div>`).join("") || `<div class="meta">keine</div>`}</div>
    </div>
    <details><summary class="meta">Verlauf</summary>${(ag.log || []).slice().reverse().map(([z, t]) => `<div class="hl-agent-zeile"><span class="meta">${esc(z)}</span> ${esc(t)}</div>`).join("")}</details>`;
  const neu = async () => { await hlOeffnen(HL.p.id); };
  // Offene Anhänge gleich hier laden (schneller als der 10-Minuten-Takt), Stück für Stück
  if (offen && !HL.laedt) {
    HL.laedt = true;
    (async () => {
      let rest = offen, runden = 0;
      try {
        while (rest > 0 && runden++ < 200 && HL.p && $("#hl-agent-box")) {
          const r = await speichere("/agent/projekt/" + encodeURIComponent(HL.p.id) + "/laden", "POST", {});
          if (r.fehler) { toast("Anhänge laden: " + r.fehler, 8000); break; }
          rest = r.offen;
          if (!r.stuecke && rest) break;
        }
        if (runden > 1) await neu();
      } catch (x) { toast("Anhänge laden: " + x.message, 8000); }
      HL.laedt = false;
    })();
  }
  $("#ag-pruefen").onclick = async (e) => { e.target.disabled = true; try { await speichere("/agent/projekt/" + encodeURIComponent(HL.p.id) + "/pruefen", "POST", {}); toast("Neu geprüft"); await neu(); } catch (x) { toast(x.message); e.target.disabled = false; } };
  $("#ag-auslesen").onclick = async (e) => {
    if ((HL.p.daten.raeume || []).length && !confirm("Die vorhandenen Räume werden durch das neue Auslesen ersetzt. Weiter?")) return;
    e.target.disabled = true; e.target.textContent = "KI liest …";
    try {
      const bilder = HL.kiInfo.art === "frei" ? await hlPlanBilder((t) => { e.target.textContent = t.slice(0, 40); }) : [];
      const r = await speichere("/agent/projekt/" + encodeURIComponent(HL.p.id) + "/auslesen", "POST", { bilder }); if (r && r.ok === false) toast(r.fehler); await neu(); }
    catch (x) { toast(x.message); e.target.disabled = false; e.target.textContent = "Auslesen + rechnen"; }
  };
  const zu = $("#ag-zu-anfragen"); if (zu) zu.onclick = (e) => { e.preventDefault(); geheZu("anfragen"); };
}

function hlDateiB64(f) {
  return new Promise((ja, nein) => { const r = new FileReader(); r.onload = () => ja(String(r.result).split(",")[1]); r.onerror = nein; r.readAsDataURL(f); });
}

async function hlErgebnisDialog() {
  await hlSpeichernJetzt();
  await speichere(`/heizlast/${encodeURIComponent(HL.p.id)}/rechnen`, "POST", {});
  if (!HL.erg) await hlRechnen();
  const a = await api("/agent/projekt/" + encodeURIComponent(HL.p.id));
  const w = a.entwurf;
  const fehler = HL.erg ? HL.erg.hinweise.filter((h) => h.stufe === "fehler").length : 0;
  const ungeprueft = (HL.p.daten.raeume || []).filter((r) => !r.geprueft).length;
  const plaeneN = hlzAnzahl();
  const warn = [
    fehler ? `${fehler} Angabe(n) fehlen noch in der Berechnung (siehe Prüfliste).` : "",
    ungeprueft ? `${ungeprueft} von ${(HL.p.daten.raeume || []).length} Räumen sind noch nicht als „von mir geprüft“ markiert.` : "",
    hlParameterGeprueft() ? "" : "Die Rechenwerte sind noch nicht als geprüft eingetragen (Bericht zeigt „Entwurf“).",
  ].filter(Boolean);
  const haken = (id, an, text, hilfe) => `<div><label class="hl-haken"><input type="checkbox" id="${id}" ${an ? "checked" : ""}> ${text}</label>${hilfe ? `<div class="meta" style="margin:-2px 0 6px 24px">${hilfe}</div>` : ""}</div>`;
  dialog(`<h2>Ergebnis an den Kunden</h2>
    ${warn.length ? `<div class="hl-warn">${warn.map(esc).join("<br>")}</div>` : `<div class="meta" style="margin-bottom:8px">✓ Alle Räume geprüft, keine fehlenden Angaben.</div>`}
    <div class="feld"><label>An</label><input id="eg-an" type="email" value="${esc(w.an)}" placeholder="kunde@beispiel.de"></div>
    <div class="feld"><label>Betreff</label><input id="eg-betreff" value="${esc(w.betreff)}"></div>
    <div class="feld"><label>Text</label><textarea id="eg-text" rows="10">${esc(w.text)}</textarea></div>
    <div class="meta" style="margin:4px 0"><b>Anhänge</b></div>
    ${haken("eg-bericht", true, "📄 Heizlast-Bericht (PDF)", plaeneN ? `mit Grundriss und ${plaeneN} eingezeichneten Räumen` : "ohne Grundriss – mit „✏️ Im Grundriss“ kommen die Werte auch in den Plan")}
    ${haken("eg-excel", true, "Excel-Tabelle")}
    ${haken("eg-ifc", false, "IFC (für Rohrnetz-/TGA-Programme)", "für Planer und Fachbetriebe, die weiterrechnen")}
    ${haken("eg-dxf", false, "DXF (Grundriss-Overlay für CAD)")}
    ${haken("eg-csv", false, "Raumliste CSV")}
    ${haken("eg-rechnung", false, "🧾 Rechnung gleich mitschicken", "vergibt die nächste Rechnungsnummer, bucht sie im Reiter Geld und hängt sie als PDF an (ohne Haken: Rechnung liegt danach unter Freigaben bereit)")}
    <div class="feld"><label>Weitere Dateien (optional)</label><input type="file" id="eg-pdf" multiple></div>
    ${a.postfach_ok
      ? `<p class="meta">Gesendet wird von info@heizlast-profi.de${a.mails && a.mails.length ? " als Antwort im Mailverlauf des Kunden" : ""}, mit Kopie in „Gesendet“. Nichts geht ohne deinen Klick raus.</p>`
      : `<p class="an-fehler">Das Postfach info@heizlast-profi.de ist noch nicht mit der App verbunden. So geht es trotzdem: „Dateien herunterladen“, dann „Im Mailprogramm öffnen“ und die Dateien anhängen. Danach „Als geliefert markieren“.</p>`}
    <div class="knoepfe">${a.postfach_ok ? `<button class="btn haupt" id="eg-senden">Jetzt senden</button>` : `<button class="btn haupt" id="eg-laden">Dateien herunterladen</button><button class="btn" id="eg-mailto">Im Mailprogramm öffnen</button>`}
      <button class="btn" id="eg-geliefert" title="Ohne Mail aus der App">Als geliefert markieren</button><button class="btn" id="eg-vorschau">Bericht ansehen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#eg-vorschau", hg).onclick = () => hlBerichtPdf().catch((x) => toast(x.message, 6000));
    $("#eg-geliefert", hg).onclick = async () => { hg.remove(); await hlGeliefert($("#eg-an", hg).value.trim()); };
    const laden = $("#eg-laden", hg);
    if (laden) laden.onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = "Erstelle …";
      try {
        const id = encodeURIComponent(HL.p.id), holen = async (url, opt, name) => {
          const r = await fetch(url, { credentials: "same-origin", ...opt }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).fehler || "Fehler " + r.status);
          const m = (r.headers.get("content-disposition") || "").match(/filename\*=UTF-8''([^;]+)/);
          const x = document.createElement("a"); x.href = URL.createObjectURL(await r.blob()); x.download = m ? decodeURIComponent(m[1]) : name.replace(/\.excel$/, ".xlsx"); document.body.appendChild(x); x.click(); x.remove();
          await new Promise((ok) => setTimeout(ok, 400));
        };
        if ($("#eg-bericht", hg).checked) await holen(`/api/heizlast/${id}/bericht`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plaene: await hlPlaeneFuerBericht() }) }, "Heizlast.pdf");
        for (const art of ["excel", "ifc", "dxf", "csv"]) if ($("#eg-" + art, hg).checked) await holen(`/api/heizlast/${id}/${art}`, {}, "Heizlast." + art);
        toast("Dateien sind im Download-Ordner.");
      } catch (x) { toast(x.message, 8000); }
      e.target.disabled = false; e.target.textContent = "Dateien herunterladen";
    };
    const mt = $("#eg-mailto", hg);
    if (mt) mt.onclick = () => { location.href = `mailto:${encodeURIComponent($("#eg-an", hg).value.trim())}?subject=${encodeURIComponent($("#eg-betreff", hg).value)}&body=${encodeURIComponent($("#eg-text", hg).value)}`; };
    if (!$("#eg-senden", hg)) return;
    $("#eg-senden", hg).onclick = async (e) => {
      const an = $("#eg-an", hg).value.trim();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(an)) return toast("Bitte eine gültige Empfängeradresse eintragen.");
      if (warn.length && !confirm("Achtung:\n• " + warn.join("\n• ") + "\n\nTrotzdem senden?")) return;
      if (!confirm(`Ergebnis jetzt an ${an} senden?`)) return;
      e.target.disabled = true; e.target.textContent = "Bereite vor …";
      try {
        const dateien = [];
        for (const f of $("#eg-pdf", hg).files) dateien.push({ name: f.name, typ: f.type || "application/octet-stream", base64: await hlDateiB64(f) });
        const bericht = $("#eg-bericht", hg).checked;
        const plaene = bericht ? await hlPlaeneFuerBericht() : [];
        e.target.textContent = "Sende …";
        const r = await speichere("/agent/projekt/" + encodeURIComponent(HL.p.id) + "/ergebnis", "POST", {
          an, betreff: $("#eg-betreff", hg).value, text: $("#eg-text", hg).value, excel: $("#eg-excel", hg).checked,
          bericht, plaene, austausch: ["ifc", "dxf", "csv"].filter((x) => $("#eg-" + x, hg).checked), dateien, rechnung_mit: $("#eg-rechnung", hg).checked });
        hg.remove();
        HL.p.status = "Geliefert";
        if (typeof FG !== "undefined") FG.daten = null;
        if (typeof PJ !== "undefined") PJ.liste = null;
        await hlOeffnen(HL.p.id);
        toast(r.rechnung ? `Ergebnis mit Rechnung ${r.rechnung} gesendet.` : r.rechnung_entwurf ? "Ergebnis gesendet. Die Rechnung liegt unter Freigaben bereit." : "Ergebnis gesendet", 8000);
      } catch (x) { toast(x.message, 8000); e.target.disabled = false; e.target.textContent = "Jetzt senden"; }
    };
  });
}

// Ergebnis ohne App-Mail geliefert: Status setzen, auf Rechnung hinweisen
async function hlGeliefert(an) {
  await hlSpeichernJetzt();
  const r = await speichere("/agent/projekt/" + encodeURIComponent(HL.p.id) + "/geliefert", "POST", { an: an || "" });
  if (typeof FG !== "undefined") FG.daten = null;
  if (typeof PJ !== "undefined") PJ.liste = null;
  await hlOeffnen(HL.p.id);
  toast(r.rechnung_entwurf ? "Als geliefert markiert. Die Rechnung liegt unter Freigaben bereit." : "Als geliefert markiert.", 7000);
}

async function hlAgentEinstellungen() {
  const [r, kl, wb] = await Promise.all([api("/agent"), api("/kundenlink").catch(() => ({ aktiv: false })), api("/wochenbericht").catch(() => ({ aktiv: true }))]);
  const e = r.einstellungen;
  const haken = (id, an, text, hilfe) => `<label class="hl-haken"><input type="checkbox" id="${id}" ${an ? "checked" : ""}> ${text}</label>${hilfe ? `<div class="meta" style="margin:-2px 0 8px 24px">${hilfe}</div>` : ""}`;
  dialog(`<h2>Projekt-Agent (heizlast-profi.de)</h2>
    ${haken("ae-aktiv", e.aktiv, "Agent eingeschaltet", "Liest neue Mails an info@heizlast-profi.de mit, nur lesen, nichts wird markiert.")}
    ${haken("ae-anlegen", e.projekt_anlegen, "Für passende Anfragen automatisch ein Heizlast-Projekt anlegen", "Anhänge (PDF, JPG, PNG) werden im Projekt gespeichert. Antworten des Kunden werden dem Projekt zugeordnet.")}
    ${haken("ae-rueck", e.auto_senden.rueckfrage, "Rückfragen automatisch senden", "Aus: Rückfragen liegen als Entwurf unter „Anfragen“ und gehen erst nach deinem Klick raus. An: nur wenn die KI die Anfrage als passend erkannt hat.")}
    <div class="meta" style="margin:0 0 10px 24px">Das Ergebnis geht nie automatisch raus: immer erst deine Prüfung, dann „Ergebnis an Kunden“.</div>
    ${haken("ae-ki", e.ki_auslesen, `Pläne automatisch auslesen und rechnen, sobald alles da ist (${esc((r.ki && r.ki.name) || "KI")})`, r.ki && r.ki.art === "frei" ? "Kostenloses Modell: liest nur Bilder und eingescannte PDFs. CAD-PDFs bitte im Projekt mit „Mit KI auslesen“ starten, dann wandelt der Browser sie um." : r.ki_bereit ? "" : "Keine Bilderkennung bereit, bis dahin passiert hier nichts.")}
    <div class="feld"><label>Höchstens automatische Auslesungen pro Tag (Claude ca. 10–40 Cent je Plan, kostenloses Modell verbraucht Tageskontingent)</label><input id="ae-max" inputmode="numeric" value="${esc(e.claude_max_tag)}"></div>
    ${haken("ae-mo", e.mo_benachrichtigen, "Mir eine Mail schicken, wenn ein Ergebnis zur Prüfung bereitliegt", "Geht an die Freigabe-Adresse aus Anfragen → Regeln.")}
    ${haken("ae-link", kl.aktiv, "Persönlichen Kunden-Link in Rückfragen und Angebote schreiben", "Rückfrage: der Kunde lädt Pläne und Fotos selbst hoch (auch vom Handy), der Agent prüft sofort neu. Angebot: der Kunde kann es ansehen und dir seinen Wunsch schicken, du bestätigst. Ausgeschaltet läuft alles nur per E-Mail. Der Link steht nur im Entwurf, gesendet wird weiter nur auf deinen Klick.")}
    <div class="feld" style="margin-left:24px"><label>Hinweis auf der Kundenseite (freiwillig)</label><textarea id="ae-hinweis" rows="2">${esc(kl.hinweis || "")}</textarea></div>
    ${haken("ae-woche", wb.aktiv, "Montags früh einen Wochenüberblick an mich mailen", "Was wartet auf dich, was auf Kunden, was ist offen beim Geld. <a href='#' id='ae-wb-vorschau'>Vorschau ansehen</a>")}
    <div class="knoepfe"><button class="btn haupt" id="ae-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#ae-wb-vorschau", hg).onclick = (ev) => { ev.preventDefault(); dialog(`<h2>${esc(wb.betreff || "Wochenüberblick")}</h2><pre style="white-space:pre-wrap;font:inherit">${esc(wb.text || "")}</pre><div class="knoepfe"><button class="btn" id="wb-jetzt">Jetzt an mich senden</button><button class="btn" id="zu">Schließen</button></div>`, (h2) => {
      $("#wb-jetzt", h2).onclick = async () => { const x = await speichere("/wochenbericht", "POST", {}); toast(x.ok ? "Gesendet." : "Nicht gesendet: " + (x.grund || ""), 5000); h2.remove(); };
    }); };
    $("#ae-ok", hg).onclick = async () => {
      await speichere("/kundenlink", "PUT", { aktiv: $("#ae-link", hg).checked, hinweis: $("#ae-hinweis", hg).value });
      await speichere("/wochenbericht", "PUT", { aktiv: $("#ae-woche", hg).checked });
      await speichere("/agent", "PUT", {
        aktiv: $("#ae-aktiv", hg).checked, projekt_anlegen: $("#ae-anlegen", hg).checked, auto_senden: { rueckfrage: $("#ae-rueck", hg).checked },
        ki_auslesen: $("#ae-ki", hg).checked, claude_max_tag: Number($("#ae-max", hg).value) || 0, mo_benachrichtigen: $("#ae-mo", hg).checked });
      hg.remove(); toast("Agent-Einstellungen gespeichert");
    };
  });
}
const hlId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// --- Speichern (verzögert) ---
function hlSpeichern(sofort) { clearTimeout(HL.t); HL.ungespeichert = true; HL.aenderung = (HL.aenderung || 0) + 1; $("#hl-gesp") && ($("#hl-gesp").textContent = "…"); HL.t = setTimeout(hlSpeichernJetzt, sofort ? 10 : 900); }
async function hlSpeichernJetzt() {
  clearTimeout(HL.t);
  const p = HL.p; if (!p) return;
  const stand = HL.aenderung;
  await speichere("/heizlast/" + encodeURIComponent(p.id), "PUT", { name: p.name, kunde: p.kunde, adresse: p.adresse, status: p.status, daten: p.daten });
  if (HL.aenderung === stand) HL.ungespeichert = false; // während des Speicherns neu geändert: Flag bleibt, Timer speichert gleich nach
  const g = $("#hl-gesp"); if (g) { g.textContent = "gespeichert"; setTimeout(() => g.textContent = "", 1500); }
}
async function hlLoeschen() {
  if (!confirm(`Projekt „${HL.p.name}“ mit allen Plänen löschen?`)) return;
  await speichere("/heizlast/" + encodeURIComponent(HL.p.id), "DELETE");
  HL.p = null; HL.liste = null; inhalt();
}

// ---------------------------------------------------------------------
//  Plan: hochladen (in Stücken), anzeigen
// ---------------------------------------------------------------------
function hlPlan() {
  const p = HL.p, box = $("#hl-plan");
  box.innerHTML = `<div class="hl-tabs">${p.dateien.map((d) => `<button class="btn klein ${d.id === HL.aktivPlan ? "an" : ""}" data-d="${esc(d.id)}">${esc(d.name)}</button>`).join("")}
      <label class="btn klein haupt">＋ Plan hochladen<input type="file" id="hl-datei" accept="application/pdf,image/png,image/jpeg,image/webp" multiple hidden></label>
      ${HL.aktivPlan ? `<button class="btn klein" id="hl-plan-weg" title="Diesen Plan entfernen">✕</button>` : ""}</div>
    <div class="hl-ansicht" id="hl-ansicht">${p.dateien.length ? `<p class="laden">Lade Plan …</p>` : `<div class="hl-leer">Grundrisse als PDF (am besten direkt aus dem CAD) oder Foto/Scan hochladen. Mehrere Geschosse = mehrere Dateien oder ein mehrseitiges PDF.</div>`}</div>`;
  box.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { HL.aktivPlan = b.dataset.d; hlPlan(); });
  $("#hl-datei").onchange = (e) => hlHochladen([...e.target.files]);
  const weg = $("#hl-plan-weg");
  if (weg) weg.onclick = async () => {
    if (!confirm("Plan entfernen?")) return;
    await speichere("/heizlast/datei/" + encodeURIComponent(HL.aktivPlan), "DELETE");
    p.dateien = p.dateien.filter((d) => d.id !== HL.aktivPlan); HL.aktivPlan = p.dateien[0] ? p.dateien[0].id : null; hlPlan();
  };
  if (HL.aktivPlan) hlPlanZeigen(HL.aktivPlan);
}

async function hlPlanZeigen(id) {
  const d = HL.p.dateien.find((x) => x.id === id); if (!d) return;
  if (!HL.plaene[id]) {
    let b64 = "";
    for (let i = 0; i < d.teile; i++) b64 += (await api(`/heizlast/datei/${encodeURIComponent(id)}/${i}`)).daten;
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    HL.plaene[id] = URL.createObjectURL(new Blob([bytes], { type: d.typ }));
  }
  const a = $("#hl-ansicht"); if (!a || HL.aktivPlan !== id) return;
  if (d.typ === "application/pdf" && matchMedia("(pointer: coarse)").matches) return hlPdfSeiten(a, id, d);
  a.innerHTML = d.typ === "application/pdf"
    ? `<iframe src="${HL.plaene[id]}#view=FitH" title="Plan"></iframe>`
    : `<div class="hl-bild"><img src="${HL.plaene[id]}" alt="Plan"></div><div class="meta">Zum Vergrößern ins Bild klicken.</div>`;
  const img = $(".hl-bild img", a); if (img) img.onclick = () => img.classList.toggle("gross");
}

// Handy und Tablet zeigen PDFs nicht im Rahmen an: Seiten als Bilder zeichnen (Antippen vergrößert)
async function hlPdfSeiten(a, id, d) {
  a.innerHTML = `<p class="laden">Lade Plan …</p>`;
  const link = `<a class="btn klein" href="${HL.plaene[id]}" target="_blank" rel="noopener">PDF öffnen</a>`;
  try {
    const pdfjs = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
    const doc = await pdfjs.getDocument({ data: await (await fetch(HL.plaene[id])).arrayBuffer() }).promise;
    if (HL.aktivPlan !== id || !a.isConnected) return;
    a.innerHTML = `<div class="hl-bild" id="hl-pdf-seiten"></div><div class="meta" style="padding:6px 8px">Zum Vergrößern antippen. ${link}${doc.numPages > 8 ? ` Gezeigt werden 8 von ${doc.numPages} Seiten.` : ""}</div>`;
    const box = $("#hl-pdf-seiten", a);
    for (let n = 1; n <= Math.min(doc.numPages, 8); n++) {
      const seite = await doc.getPage(n), v0 = seite.getViewport({ scale: 1 });
      const v = seite.getViewport({ scale: 2200 / Math.max(v0.width, v0.height) });
      const c = document.createElement("canvas"); c.width = Math.round(v.width); c.height = Math.round(v.height);
      c.setAttribute("role", "img"); c.setAttribute("aria-label", `${d.name}, Seite ${n}`);
      await seite.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
      c.onclick = () => c.classList.toggle("gross");
      if (!box.isConnected) return;
      box.appendChild(c);
    }
  } catch (e) {
    if (a.isConnected) a.innerHTML = `<div class="hl-leer">Der Plan kann hier nicht angezeigt werden.<br><br>${link}</div>`;
  }
}

async function hlHochladen(dateien) {
  for (const f0 of dateien) {
    let f = f0;
    if (f.type.startsWith("image/") && f.size > HL_FOTO_MAX) f = await hlBildVerkleinern(f);
    if (f.size > 15 * 1024 * 1024) { toast(`${f.name}: zu groß (max. 15 MB).`, 5000); continue; }
    toast(`Lade ${f.name} hoch …`, 60000);
    const b64 = await new Promise((ok, fehler) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = fehler; r.readAsDataURL(f); });
    const STK = 1_000_000, teile = Math.ceil(b64.length / STK) || 1;
    const { id } = await speichere(`/heizlast/${encodeURIComponent(HL.p.id)}/datei`, "POST", { name: f.name, typ: f.type, groesse: f.size, teile });
    for (let i = 0; i < teile; i++) await speichere(`/heizlast/datei/${encodeURIComponent(id)}/${i}`, "PUT", { daten: b64.slice(i * STK, (i + 1) * STK) });
    HL.p.dateien.push({ id, name: f.name, typ: f.type, groesse: f.size, teile });
    HL.aktivPlan = id;
  }
  toast("Hochgeladen.");
  hlPlan();
  // Agent-Projekt: fehlte nur der Grundriss, ist es jetzt bereit
  if (HL.p.daten.agent) { try { await speichere("/agent/projekt/" + encodeURIComponent(HL.p.id) + "/plan", "POST", {}); hlAgentBox(); } catch (e) { /* egal */ } }
}
// Fotos über 3,6 MB auf max. 4000 px verkleinern (Claude nimmt Bilder bis 5 MB)
async function hlBildVerkleinern(f) {
  const bmp = await createImageBitmap(f);
  const s = Math.min(1, 4000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.88));
  return new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

// ---------------------------------------------------------------------
//  KI-Erfassung und Beispiel
// ---------------------------------------------------------------------
async function hlKi() {
  const p = HL.p;
  if (!p.dateien.length) return toast("Erst einen Grundriss hochladen.");
  const frei = HL.kiInfo.art === "frei";
  dialog(`<h2>Grundriss mit ${esc(HL.modell)} auslesen</h2>
    <p>Die KI liest Räume, Raumstempel, Maße, Fenster und Nachbarräume aus ${p.dateien.length === 1 ? "dem Plan" : `den ${p.dateien.length} Plänen`}. Gerechnet wird danach vom festen Programm. ${frei ? "Kostenloses Modell (Test): kostet nichts, verbraucht aber Tageskontingent und ist ungenauer als Claude. Bitte alles prüfen." : "Kosten: etwa 10–40 Cent je Durchlauf."}</p>
    ${p.daten.raeume.length ? `<p class="hl-warn">Die aktuelle Raumliste (${p.daten.raeume.length} Räume) wird dabei ersetzt. Zurückholen geht über ⋯.</p>` : ""}
    <div class="feld"><label>Hinweis an die KI (optional)</label><textarea id="ki-hinweis" placeholder="z. B. Keller unbeheizt, Treppenhaus gehört zur Wohnung, Seite 2 ist das OG"></textarea></div>
    <div class="knoepfe"><button class="btn haupt" id="ki-los">Auslesen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#ki-hinweis", hg).value = HL.kiHinweis || "";
    const los = async () => {
      const feld = $("#ki-hinweis", hg); if (feld) HL.kiHinweis = feld.value; // beim zweiten Versuch gilt der alte Hinweis
      hg.innerHTML = `<div class="dialog"><h2>${esc(HL.modell)} liest den Plan …</h2><p class="laden" id="ki-stand">${frei ? "Pläne werden vorbereitet …" : "Das dauert meist 1 bis 3 Minuten. Fenster offen lassen."}</p></div>`;
      try {
        await hlSpeichernJetzt();
        const stand = (t) => { const x = $("#ki-stand", hg); if (x) x.textContent = t; };
        const zuGross = p.dateien.filter((d) => d.typ.startsWith("image/") && d.groesse > HL_FOTO_MAX);
        const bilder = frei ? await hlPlanBilder(stand) : zuGross.length ? await hlPlanBilder(stand, zuGross, 4000) : [];
        HL.p = await api(`/heizlast/${encodeURIComponent(p.id)}/erfassen`, "POST", { hinweis: HL.kiHinweis, bilder });
        const k = HL.p.daten.ki || {}; HL.kiHinweis = "";
        hg.remove(); inhalt();
        toast(`${HL.p.daten.raeume.length} Räume gelesen${k.kosten != null ? " (" + hlEuroCent(k.kosten) + ")" : ""}. Bitte die orangen Werte prüfen.`, 5000);
      } catch (e) {
        hg.innerHTML = `<div class="dialog"><h2>Auslesen hat nicht geklappt</h2><div class="hl-warn">${esc(e.message)}</div>
          <p class="meta">Deine bisherigen Räume sind unverändert.</p>
          <div class="knoepfe"><button class="btn haupt" id="ki-nochmal">Noch einmal versuchen</button><button class="btn" id="ki-zu">Schließen</button></div></div>`;
        $("#ki-nochmal", hg).onclick = los;
        $("#ki-zu", hg).onclick = () => hg.remove();
      }
    };
    $("#ki-los", hg).onclick = los;
  });
}
// Für das kostenlose Modell: alle Pläne als JPG-Bilder (PDF-Seiten über pdf.js, Fotos verkleinert)
// oder, für Claude, nur die zu großen Fotos (z. B. aus Mails) verkleinert.
const HL_BILD_MAX = 2000;
const HL_FOTO_MAX = 3.6 * 1024 * 1024; // als Base64 knapp unter 5 MB
async function hlPlanBilder(stand, dateien = HL.p.dateien, maxPx = HL_BILD_MAX) {
  const bilder = [];
  for (const d of dateien) {
    stand(`Bereite ${d.name} vor …`);
    let b64 = "";
    for (let i = 0; i < d.teile; i++) b64 += (await api(`/heizlast/datei/${encodeURIComponent(d.id)}/${i}`)).daten;
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (d.typ === "application/pdf") {
      const pdfjs = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
      const doc = await pdfjs.getDocument({ data: bytes }).promise;
      for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
        const seite = await doc.getPage(n);
        const v0 = seite.getViewport({ scale: 1 });
        const v = seite.getViewport({ scale: HL_BILD_MAX / Math.max(v0.width, v0.height) });
        const c = document.createElement("canvas"); c.width = Math.round(v.width); c.height = Math.round(v.height);
        const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
        await seite.render({ canvasContext: ctx, viewport: v }).promise;
        bilder.push({ name: `${d.name} – Seite ${n}`, typ: "image/jpeg", daten: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
      }
    } else {
      const bmp = await createImageBitmap(new Blob([bytes], { type: d.typ }));
      const f = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
      const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
      bilder.push({ name: d.name, typ: "image/jpeg", daten: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
    }
  }
  stand(`${bilder.length} Bild(er) an ${HL.modell} geschickt. Das dauert meist 1 bis 2 Minuten …`);
  return bilder;
}

// Bilderkennung wählen: automatisch / Claude / kostenlos
async function hlKiWahl() {
  const k = HL.kiInfo || {};
  const modelle = k.modelle_frei || {};
  const radio = (w, text, hilfe) => `<label class="hl-haken"><input type="radio" name="kiq" value="${w}" ${k.quelle === w ? "checked" : ""}> ${text}</label><div class="meta" style="margin:-2px 0 8px 24px">${hilfe}</div>`;
  dialog(`<h2>Bilderkennung für Grundrisse</h2>
    ${radio("auto", "Automatisch", "Claude, sobald ein Claude-Schlüssel hinterlegt ist, sonst das kostenlose Modell.")}
    ${radio("claude", "Claude", k.claude_bereit ? "Beste Qualität, etwa 10–40 Cent je Plan." : "Claude-Schlüssel fehlt noch.")}
    ${radio("frei", "Kostenloses Modell (Test)", "Läuft über Cloudflare Workers AI, verbraucht Tageskontingent (10.000 Neuronen, geteilt mit der Anfragen-Prüfung). Ungenauer: alles prüfen.")}
    <div class="feld"><label>Kostenloses Modell</label><select id="ki-mf">${Object.entries(modelle).map(([id, n]) => `<option value="${esc(id)}" ${id === k.modell_frei ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
    <div class="meta">Probelauf: Die oben gewählte Bilderkennung liest einen erfundenen Musterplan (7 Räume, 10 Fenster/Türen) mit bekannter Lösung.${k.claude_bereit ? " Mit Claude kostet das ein paar Cent." : ""} <a href="/heizlast-test/testplan-eg.png" target="_blank">Musterplan ansehen</a></div>
    <div id="ki-test-erg"></div>
    <div class="knoepfe"><button class="btn haupt" id="ki-ok">Speichern</button><button class="btn" id="ki-test">Probelauf mit Musterplan</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#ki-test", hg).onclick = async (ev) => {
      const box = $("#ki-test-erg", hg); ev.target.disabled = true;
      const q = (hg.querySelector("input[name=kiq]:checked") || {}).value;
      const mitClaude = q === "claude" || (q === "auto" && k.claude_bereit);
      box.innerHTML = `<p class="laden">Modell liest den Musterplan, meist 20–90 Sekunden …</p>`;
      try {
        const r = await api("/heizlast/ki/test", "POST", { modell: $("#ki-mf", hg).value, quelle: mitClaude ? "claude" : "frei" });
        box.innerHTML = `<div class="karte" style="margin:8px 0"><b>${esc(r.name)}: ${r.gesamt} % richtig</b> <span class="meta">(${r.sekunden} s${r.kosten ? ", " + hlEuroCent(r.kosten) : ""})</span><div class="meta">${esc(r.kurz)}</div>${r.details.length ? `<details><summary class="meta">Fehler (${r.details.length})</summary>${r.details.map((d) => `<div class="meta">${esc(d)}</div>`).join("")}</details>` : ""}</div>`;
      } catch (x) { box.innerHTML = `<div class="hl-warn">Probelauf fehlgeschlagen: ${esc(x.message)}</div>`; }
      ev.target.disabled = false;
    };
    $("#ki-ok", hg).onclick = async () => {
      const q = hg.querySelector("input[name=kiq]:checked");
      const r = await speichere("/heizlast/ki", "PUT", { quelle: q ? q.value : "auto", modell_frei: $("#ki-mf", hg).value });
      HL.kiInfo = r; HL.ki = r.bereit; HL.modell = r.name;
      hg.remove(); toast(`Bilderkennung: ${r.name}`); inhalt();
    };
  });
}

// Raumliste von vor dem letzten Auslesen zurückholen (nochmal drücken tauscht wieder)
function hlRaeumeZurueck() {
  const d = HL.p.daten, v = d.raeume_vorher;
  d.raeume_vorher = { zeit: new Date().toISOString(), raeume: d.raeume };
  d.raeume = v.raeume;
  hlRaeume(); hlRechnen(); hlSpeichern(); toast("Vorherige Raumliste ist wieder da.");
}

async function hlBeispiel() {
  if (HL.p.daten.raeume.length && !confirm("Beispielhaus laden? Raumliste und Gebäudedaten werden ersetzt.")) return;
  await hlSpeichernJetzt();
  HL.p = await api(`/heizlast/${encodeURIComponent(HL.p.id)}/beispiel`, "POST", {});
  inhalt();
}

// ---------------------------------------------------------------------
//  Gebäudedaten und Bauteilkatalog
// ---------------------------------------------------------------------
function hlGebaeude() {
  const g = HL.p.daten.gebaeude = HL.p.daten.gebaeude || {};
  g.katalog = g.katalog || structuredClone(HL.stamm.katalog);
  g.bodenplatte = g.bodenplatte || {};
  const P = hlWerte();
  const sel = (pfad, opts, wert) => `<select data-g="${pfad}">${opts.map(([v, t]) => `<option value="${v}" ${String(v) === String(wert ?? "") ? "selected" : ""}>${t}</option>`).join("")}</select>`;
  const inp = (pfad, wert, ph = "", num = true) => `<input data-g="${pfad}" ${num ? 'data-num="1" inputmode="decimal"' : ""} value="${esc(num ? hlKomma(wert) : wert ?? "")}" placeholder="${esc(ph)}">`;
  $("#hl-geb-inhalt").innerHTML = `
    <div class="hl-gitter">
      <label>Baujahr ${inp("baujahr", g.baujahr, "z. B. 1965")}</label>
      <label>Norm-Außentemperatur θ_e °C ${inp("theta_e", g.theta_e, "z. B. -12")}</label>
      <label>Jahresmittel θ_m,e °C ${inp("theta_m_e", g.theta_m_e, "z. B. 9,5")}</label>
      <label>Raumhöhe Standard m ${inp("raumhoehe", g.raumhoehe, "2,50")}</label>
      <label>Luftdichtheit ${sel("n50_art", Object.entries(P.luft.n50).map(([k, v]) => [k, `${{ neubau_anlage: "Neubau mit Lüftungsanlage", neubau: "Neubau ab 2002", bestand_modernisiert: "Bestand modernisiert", bestand: "Bestand" }[k] || k} (n50 = ${hlF(v)})`]), g.n50_art)}</label>
      <label>n50 gemessen 1/h ${inp("n50", g.n50, "nur bei Blower-Door")}</label>
      <label>Wärmebrücken ${sel("waermebruecke", Object.entries(P.waermebruecke).map(([k, v]) => [k, `${{ ohne: "ohne Zuschlag", standard: "pauschal (Norm)", kategorie_a: "Kategorie A", kategorie_b: "Kategorie B", innendaemmung: "Innendämmung" }[k] || k} (${hlF(v)})`]), g.waermebruecke || P.waermebruecke_vorgabe)}</label>
      <label>Unter dem untersten beheizten Geschoss ${sel("unten", [["unbeheizt", "unbeheizter Keller"], ["erdreich", "Erdreich (Bodenplatte)"], ["aussen", "Außenluft"], ["beheizt", "beheizt"]], g.unten)}</label>
      <label>Über dem obersten beheizten Geschoss ${sel("oben", [["unbeheizt", "unbeheizter Dachraum"], ["aussen", "Außenluft (Dach)"], ["beheizt", "beheizt"]], g.oben)}</label>
      <label>Bodenplatte Fläche m² ${inp("bodenplatte.flaeche", g.bodenplatte.flaeche, "für Erdreich")}</label>
      <label>Bodenplatte Umfang m ${inp("bodenplatte.umfang", g.bodenplatte.umfang, "für Erdreich")}</label>
      <label>Wandhöhe (Geschosshöhe) m ${inp("wandhoehe", g.wandhoehe, "leer = Raumhöhe")}</label>
      <label>Wandmaße ${sel("wandmasse", [["", "Innenmaße (Standard)"], ["aussen", "Außenmaße (Beiblatt 1)"]], g.wandmasse)}</label>
      ${g.wandmasse === "aussen" ? `<label>Dicke Außenwand m ${inp("dicke_aussen", g.dicke_aussen, "0,365")}</label>
      <label>Dicke Innenwand m ${inp("dicke_innen", g.dicke_innen, "0,115")}</label>
      <label>Dicke Decke m ${inp("dicke_decke", g.dicke_decke, "0,25")}</label>` : ""}
      <label>Abschirmung e ${inp("e", g.e, hlF(P.luft.e, 2))}</label>
      <label>Windabschirmung ${sel("abschirmung", [["moderat", "moderat (Standard)"], ["keine", "keine (freie Lage)"], ["gut", "gut (Stadtzentrum)"]], g.abschirmung)}</label>
      <label>Höhenkorrektur ε ${inp("epsilon", g.epsilon, hlF(P.luft.epsilon ?? 1, 1))}</label>
      <label>Erdreich rechnen ${sel("erdreich_verfahren", [["", "Standard (" + (P.erdreich.verfahren === "b_faktor" ? "Faktor b" : "Jahresmittel θ_m,e") + ")"], ["jahresmittel", "Jahresmittel θ_m,e, f_g1, G_w"], ["b_faktor", "vereinfacht mit Faktor b"]], g.erdreich_verfahren)}</label>
      <label>Beheizte Nachbarn ${sel("nachbar_modus", [["", "Standard (" + ({ jahresmittel: "Norm: Jahresmittel", gleich: "ΔT = 0", fest: "feste Temperatur" }[P.nachbar.modus] || P.nachbar.modus) + ")"], ["jahresmittel", "Norm: Wohnung (θ_int+θ_m,e)/2, Gebäude θ_m,e"], ["fest", "feste Temperatur (Rechenwerte)"], ["gleich", "gleich warm, ΔT = 0"]], g.nachbar_modus)}</label>
      <label class="hl-haken"><input type="checkbox" data-g="grundwasser_hoch" ${g.grundwasser_hoch ? "checked" : ""}> Grundwasser weniger als 3 m unter Bodenplatte</label>
      <label>Aufheizleistung W/m² (getrennt) ${inp("aufheiz_w_m2", g.aufheiz_w_m2, "0 = keine")}</label>
    </div>
    ${g.wandmasse === "aussen" ? `<p class="meta">Außenmaße: In der Raumliste weiter Innenmaße eintragen. Die App rechnet Wanddicken und Decke selbst dazu. Das Raumvolumen bleibt innen.</p>` : ""}
    <h4>Bauteilkatalog <span class="meta">U-Werte gelten für alle Bauteile mit diesem Kürzel</span></h4>
    <table class="hl-tab"><tr><th>Kürzel</th><th>Bezeichnung</th><th>U W/m²K</th><th></th></tr>
    ${Object.entries(g.katalog).map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td><input data-g="katalog.${k}.bezeichnung" value="${esc(v.bezeichnung || "")}"></td>
      <td><input class="kurz ${v.u == null || v.u === "" ? "leer" : ""}" data-g="katalog.${k}.u" data-num="1" inputmode="decimal" value="${esc(v.u ?? "")}"></td>
      <td><button class="btn klein" data-pauschal="${k}" title="Pauschalwert nach Baujahr (Bekanntmachung 2020)">nach Baujahr</button></td></tr>`).join("")}
    </table>
    <button class="btn klein" id="hl-kat-neu">＋ Kürzel</button>
    <p class="meta">Pauschalwerte: Bekanntmachung der Regeln zur Datenaufnahme im Wohngebäudebestand (BAnz AT 04.12.2020 B1), nur für ungedämmte Bauteile. Bekannte Aufbauten immer mit eigenem U-Wert eintragen.</p>`;
  const box = $("#hl-geb-inhalt");
  box.querySelectorAll("[data-g]").forEach((i) => i.onchange = () => {
    const v = i.type === "checkbox" ? i.checked : i.dataset.num ? hlZahl(i.value.replace(",", ".")) : i.value;
    hlSetze(g, i.dataset.g, v);
    if (i.dataset.g === "raumhoehe") hlRaeume();
    if (i.dataset.g === "wandmasse") { hlGebaeude(); const n = $('[data-g="wandmasse"]'); if (n) n.focus(); }
    hlRechnen(); hlSpeichern();
  });
  box.querySelectorAll("[data-pauschal]").forEach((b) => b.onclick = () => hlPauschalDialog(b.dataset.pauschal));
  $("#hl-kat-neu").onclick = () => { const k = (prompt("Kürzel für das neue Bauteil (z. B. AW2, FE_DACH):") || "").trim().toUpperCase().replace(/[^A-Z0-9_]/g, ""); if (k && !g.katalog[k]) { g.katalog[k] = { bezeichnung: "", u: null }; hlGebaeude(); hlRaeume(); hlSpeichern(); } };
}
function hlSetze(o, pfad, v) {
  const t = pfad.split("."); let x = o;
  for (const k of t.slice(0, -1)) x = x[k] = x[k] ?? {};
  x[t[t.length - 1]] = v;
}
function hlPauschalDialog(kuerzel) {
  const g = HL.p.daten.gebaeude;
  if (!g.baujahr) return toast("Erst das Baujahr eintragen.");
  const kl = HL.stamm.baualter, U = HL.stamm.u_pauschal;
  const k = (() => { const j = Number(g.baujahr); const gr = [1918, 1948, 1957, 1968, 1978, 1983, 1994, 2001]; const i = gr.findIndex((x) => j <= x); return i === -1 ? 8 : i; })();
  const zeilen = Object.entries(U).filter(([, v]) => v.u[k] != null);
  dialog(`<h2>Pauschaler U-Wert für ${esc(kuerzel)}</h2><p class="meta">Baualtersklasse ${esc(kl[k])}. Antippen übernimmt den Wert.</p>
    <div class="hl-pauschal">${zeilen.map(([s, v]) => `<button class="btn" data-s="${s}"><span>${esc(v.name)}</span><b>${hlF(v.u[k])}</b></button>`).join("")}</div>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`, (hg) => {
    hg.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => {
      const v = U[b.dataset.s];
      g.katalog[kuerzel] = { bezeichnung: `${v.name} (pauschal ${kl[k]})`, u: v.u[k] };
      hg.remove(); hlGebaeude(); hlRaeume(); hlRechnen(); hlSpeichern();
    });
  });
}

// ---------------------------------------------------------------------
//  Räume und Bauteile (Prüfansicht)
// ---------------------------------------------------------------------
function hlRaeume() {
  const p = HL.p, d = p.daten, S2 = HL.stamm, g = d.gebaeude || {};
  const kat = Object.keys(g.katalog || {});
  const nutz = Object.entries(S2.nutzungen);
  const P = hlWerte();
  const ti = (r) => P.innentemperatur[r.nutzung] ?? 20;
  const offen = HL.offen = HL.offen || {};
  const u = (x) => (x.unsicher ? ` unsicher" title="${esc(typeof x.unsicher === "string" ? x.unsicher : "unsicher erkannt")}` : "");
  const stimmt = (x, pfad) => (x.unsicher ? `<button class="btn klein hl-stimmt" data-stimmt="${pfad}" title="${esc(`${typeof x.unsicher === "string" ? x.unsicher : "Unsicher erkannt"}. Antippen, wenn der Wert stimmt`)}">✓ stimmt</button>` : "");
  const feld = (pfad, wert, ph = "", cls = "", num = true) => `<input class="${cls}" data-p="${pfad}" ${num ? 'data-num="1" inputmode="decimal"' : ""} value="${esc(num ? hlKomma(wert) : wert ?? "")}" placeholder="${esc(ph)}">`;
  const katSel = (pfad, wert) => `<select data-p="${pfad}"><option value="">eigener U</option>${kat.map((k) => `<option ${k === wert ? "selected" : ""}>${esc(k)}</option>`).join("")}</select>`;
  const uPh = (x) => { const k = g.katalog && g.katalog[x.katalog]; return k && k.u != null ? hlF(k.u) : "U"; };

  $("#hl-raeume").innerHTML = d.raeume.map((r, ri) => {
    const rp = `raeume.${ri}`;
    const bt = (r.bauteile || []).map((b, bi) => {
      const bp = `${rp}.bauteile.${bi}`;
      const extra = b.gegen === "unbeheizt"
        ? `<select data-p="${bp}.b_u_art" title="Art des unbeheizten Raums (b_u)"><option value="">b_u …</option>${Object.entries(P.b_u).map(([k, v]) => `<option value="${k}" ${k === b.b_u_art ? "selected" : ""}>${k.replace(/_/g, " ")} (${hlF(v)})</option>`).join("")}</select>`
        : b.gegen === "beheizt" ? `<select data-p="${bp}.raum"><option value="">Raum …</option>${d.raeume.filter((x) => x.id !== r.id).map((x) => `<option value="${esc(x.id)}" ${x.id === b.raum ? "selected" : ""}>${esc(x.name)} (${esc(x.geschoss || "")})</option>`).join("")}</select>`
        : b.gegen === "erdreich" ? feld(`${bp}.tiefe_z`, b.tiefe_z, "Tiefe z m", "kurz")
        : b.gegen && b.gegen.startsWith("nachbar") ? feld(`${bp}.theta_a`, b.theta_a, "θ °C", "kurz") : "";
      const oe = (b.oeffnungen || []).map((o, oi) => {
        const op = `${bp}.oeffnungen.${oi}`;
        return `<tr class="hl-oeff${u(o)}"><td>↳ <select data-p="${op}.typ"><option ${o.typ === "FE" ? "selected" : ""}>FE</option><option ${o.typ === "TU" ? "selected" : ""}>TU</option></select></td>
          <td>${feld(`${op}.bezeichnung`, o.bezeichnung, "Bezeichnung", "", false)}${stimmt(o, op)}</td><td></td>
          <td>${katSel(`${op}.katalog`, o.katalog)} ${feld(`${op}.u`, o.u, uPh(o), "kurz")}</td>
          <td><span class="hl-paar">${feld(`${op}.breite`, o.breite, "B", "kurz")} × ${feld(`${op}.hoehe`, o.hoehe, "H", "kurz")}</span></td>
          <td title="Anzahl" class="hl-stk">${feld(`${op}.anzahl`, o.anzahl, "1", "kurz")}</td><td></td><td class="hl-nw"><button class="btn klein" data-weg="${op}" title="Entfernen">✕</button></td></tr>`;
      }).join("");
      return `<tr class="${u(b).trim() ? "unsicher" : ""}" ${b.unsicher ? `title="${esc(String(b.unsicher))}"` : ""}>
        <td><select data-p="${bp}.typ" title="${esc(S2.typen[b.typ] || "")}">${Object.entries(S2.typen).filter(([k]) => HL_TYPEN_WAND.includes(k)).map(([k, t]) => `<option value="${k}" title="${esc(t)}" ${k === b.typ ? "selected" : ""}>${k}</option>`).join("")}</select></td>
        <td>${feld(`${bp}.bezeichnung`, b.bezeichnung, "Bezeichnung", "", false)}${stimmt(b, bp)}</td>
        <td><div class="hl-gg"><select data-p="${bp}.gegen" data-neu="1">${Object.entries(HL_GEGEN_KURZ).map(([k, t]) => `<option value="${k}" ${k === b.gegen ? "selected" : ""}>${t}</option>`).join("")}</select>${extra}</div></td>
        <td>${katSel(`${bp}.katalog`, b.katalog)} ${feld(`${bp}.u`, b.u, uPh(b), "kurz")}</td>
        <td><span class="hl-paar">${feld(`${bp}.laenge`, b.laenge, "L", "kurz")} × ${feld(`${bp}.hoehe`, b.hoehe, hlF(r.hoehe ?? g.raumhoehe ?? 2.5), "kurz")}</span></td>
        <td>${feld(`${bp}.flaeche`, b.flaeche, b.flaeche_wie_raum ? "= Raum" : "A m²", "kurz")}</td>
        <td><select data-p="${bp}.orientierung">${RICHTUNGEN.map((x) => `<option ${x === (b.orientierung === "unbekannt" ? "" : b.orientierung || "") ? "selected" : ""}>${x}</option>`).join("")}</select></td>
        <td class="hl-nw"><button class="btn klein" data-fe="${bp}" title="Fenster hinzufügen">+F</button><button class="btn klein" data-tu="${bp}" title="Tür hinzufügen">+T</button><button class="btn klein" data-weg="${bp}" title="Entfernen">✕</button></td></tr>${oe}`;
    }).join("");
    const offenR = offen[r.id] ?? !!(r.unsicher || (r.bauteile || []).some((b) => b.unsicher || (b.oeffnungen || []).some((o) => o.unsicher)));
    return `<details class="karte hl-raum ${r.beheizt === false ? "aus" : ""} ${r.geprueft ? "ok" : ""}" data-rid="${esc(r.id)}" ${offenR ? "open" : ""}>
      <summary><span class="hl-rname">${esc(r.name)}</span> <span class="meta">${esc(r.geschoss || "")} · ${hlF(r.flaeche)} m²</span>
        ${r.unsicher ? `<span class="chip rot" title="${esc(String(r.unsicher))}">prüfen</span>` : ""}${r.geprueft ? `<span class="chip gruen">geprüft</span>` : ""}
        <span class="hl-rerg" id="erg-${esc(r.id)}"></span></summary>
      <div class="hl-rkopf">
        <label>Name ${feld(`${rp}.name`, r.name, "", "", false)}</label>
        <label>Geschoss ${feld(`${rp}.geschoss`, r.geschoss, "EG", "kurz", false)}</label>
        <label>Nutzung <select data-p="${rp}.nutzung">${nutz.map(([k, t]) => `<option value="${k}" ${k === r.nutzung ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label>θ_int °C ${feld(`${rp}.theta_int`, r.theta_int, String(ti(r)), "kurz")}</label>
        <label class="${r.flaeche == null ? "unsicher" : ""}">Fläche m² ${feld(`${rp}.flaeche`, r.flaeche, "", "kurz")}</label>
        <label>Höhe m ${feld(`${rp}.hoehe`, r.hoehe, hlF(g.raumhoehe ?? 2.5), "kurz")}</label>
        <label title="Länge × Breite aus den Maßketten, nur zur Kontrolle">L × B m <span class="hl-paar">${feld(`${rp}.laenge`, r.laenge, "", "kurz")} × ${feld(`${rp}.breite`, r.breite, "", "kurz")}</span></label>
        <label class="hl-haken"><input type="checkbox" data-p="${rp}.beheizt" ${r.beheizt !== false ? "checked" : ""}> beheizt</label>
        <label class="hl-haken"><input type="checkbox" data-p="${rp}.geprueft" ${r.geprueft ? "checked" : ""}> von mir geprüft</label>
        ${r.unsicher ? `<span class="hl-grund">${esc(typeof r.unsicher === "string" ? r.unsicher : "Von der KI unsicher erkannt")} ${stimmt(r, rp)}</span>` : ""}
        ${r.flaeche_plan != null ? `<span class="meta">Plan: ${hlF(r.flaeche_plan)} m²</span>` : ""}
      </div>
      <div class="hl-scroll"><table class="hl-tab hl-bt"><tr><th>Typ</th><th>Bezeichnung</th><th>grenzt an</th><th>Katalog / U</th><th>Länge × Höhe m</th><th>Fläche m² / Stk</th><th>Ri.</th><th></th></tr>${bt}</table></div>
      <div class="knoepfe"><button class="btn klein" data-bt="${ri}">＋ Bauteil</button><button class="btn klein" data-rkopie="${ri}" title="Raum mit allen Bauteilen kopieren">Raum kopieren</button><button class="btn klein" data-rweg="${ri}">Raum löschen</button></div>
    </details>`;
  }).join("") || `<div class="karte hl-block hl-leer">Noch keine Räume. Plan hochladen und „Mit KI auslesen“, „Beispiel laden“ oder „＋ Raum“.</div>`;

  const box = $("#hl-raeume");
  box.querySelectorAll("details.hl-raum").forEach((det) => det.ontoggle = () => { offen[det.dataset.rid] = det.open; });
  box.querySelectorAll("[data-p]").forEach((i) => {
    i.onchange = () => {
      let v = i.type === "checkbox" ? i.checked : i.dataset.num ? hlZahl(i.value.replace(",", ".")) : i.value;
      if (i.tagName === "SELECT" && v === "") v = null;
      const t = i.dataset.p.split("."), feldName = t.pop();
      let o = d; for (const k of t) o = o[k];
      o[feldName] = v;
      if (o.unsicher && !["geprueft", "beheizt"].includes(feldName)) { o.unsicher = null; i.closest(".unsicher") && i.closest(".unsicher").classList.remove("unsicher"); }
      if (i.dataset.neu || ["katalog", "name", "geprueft", "beheizt", "flaeche", "geschoss"].includes(feldName)) hlRaeume();
      hlRechnen(); hlSpeichern();
    };
  });
  box.querySelectorAll("[data-stimmt]").forEach((b) => b.onclick = () => { hole(b.dataset.stimmt).unsicher = null; hlRaeume(); hlRechnen(); hlSpeichern(); });
  const hole = (pfad) => { let o = d; for (const k of pfad.split(".")) o = o[k]; return o; };
  box.querySelectorAll("[data-fe],[data-tu]").forEach((b) => b.onclick = () => {
    const w = hole(b.dataset.fe || b.dataset.tu); const fe = !!b.dataset.fe;
    (w.oeffnungen = w.oeffnungen || []).push({ typ: fe ? "FE" : "TU", katalog: fe ? "FE" : "TU", bezeichnung: fe ? "Fenster" : "Tür", anzahl: 1 });
    hlRaeume(); hlSpeichern();
  });
  box.querySelectorAll("[data-weg]").forEach((b) => b.onclick = () => {
    const t = b.dataset.weg.split("."), i = Number(t.pop());
    hole(t.join(".")).splice(i, 1); hlRaeume(); hlRechnen(); hlSpeichern();
  });
  box.querySelectorAll("[data-bt]").forEach((b) => b.onclick = () => {
    const r = d.raeume[Number(b.dataset.bt)];
    (r.bauteile = r.bauteile || []).push({ id: hlId("b"), typ: "AW", katalog: "AW", bezeichnung: "Außenwand", gegen: "aussen", oeffnungen: [] });
    offen[r.id] = true; hlRaeume(); hlSpeichern();
  });
  box.querySelectorAll("[data-rkopie]").forEach((b) => b.onclick = () => {
    const i = Number(b.dataset.rkopie), r = structuredClone(d.raeume[i]);
    r.id = hlId("r"); delete r.cad_id; r.name = r.name + " (Kopie)"; r.geprueft = false;
    for (const x of r.bauteile || []) { x.id = hlId("b"); if (x.raum) x.raum = x.raum; }
    d.raeume.splice(i + 1, 0, r); offen[r.id] = true; hlRaeume(); hlRechnen(); hlSpeichern();
    toast("Raum kopiert. Name und Maße anpassen.");
  });
  box.querySelectorAll("[data-rweg]").forEach((b) => b.onclick = () => {
    const r = d.raeume[Number(b.dataset.rweg)];
    if (!confirm(`Raum „${r.name}“ löschen?`)) return;
    d.raeume.splice(Number(b.dataset.rweg), 1); hlRaeume(); hlRechnen(); hlSpeichern();
  });
  hlErgebnisseInRaeume();
}

// ---------------------------------------------------------------------
//  Rechnen (live im Browser mit demselben Rechenkern wie der Server)
// ---------------------------------------------------------------------
async function hlRechnen() {
  const d = HL.p.daten;
  const projekt = { gebaeude: d.gebaeude || {}, raeume: d.raeume || [] };
  if (HL.kern) {
    HL.erg = HL.kern.berechne(projekt, HL.eigene);
    // Bei Außenmaßen zum Vergleich auch das Ergebnis mit Innenmaßen zeigen
    if (projekt.gebaeude.wandmasse === "aussen") HL.erg.innen = HL.kern.berechne({ ...projekt, gebaeude: { ...projekt.gebaeude, wandmasse: "" } }, HL.eigene).gebaeude.phi_HL;
    HL.erg.pruefung = HL.kern.pruefeErfassung(projekt, HL.eigene);
  } else {
    await hlSpeichernJetzt();
    HL.p = await api(`/heizlast/${encodeURIComponent(HL.p.id)}/rechnen`, "POST", {});
    HL.erg = HL.p.ergebnis;
  }
  hlErgebnis(); hlHinweise(); hlErgebnisseInRaeume();
  if (typeof hfAktualisieren === "function") hfAktualisieren().catch((e) => console.warn("Heizkörper-Check:", e));
}
function hlErgebnis() {
  const e = HL.erg, box = $("#hl-ergebnis"); if (!box || !e) return;
  const g = e.gebaeude;
  const fehler = e.hinweise.filter((h) => h.stufe === "fehler").length;
  box.innerHTML = `<div class="hl-summe">
      <div><span class="meta">Gebäudeheizlast</span><b>${fehler ? "–" : hlW(g.phi_HL) + " W"}</b><span class="meta">${fehler ? `${fehler} Angabe(n) fehlen` : `${hlF(g.w_m2, 0)} W/m² · ${hlF(g.flaeche, 1)} m²`}</span></div>
      <div><span class="meta">Summe Räume</span><b>${hlW(g.summe_raeume)} W</b><span class="meta">Transmission ${hlW(g.phi_T)} W · Lüftung ${hlW(g.phi_V)} W</span></div>
      ${g.phi_RH ? `<div><span class="meta">Auslegung mit Aufheizen</span><b>${hlW(g.phi_auslegung)} W</b><span class="meta">Aufheizleistung ${hlW(g.phi_RH)} W</span></div>` : ""}
    </div>
    ${e.innen && !fehler ? `<div class="meta">Mit Außenmaßen gerechnet. Mit Innenmaßen wären es ${hlW(e.innen)} W (Außenmaße: ${g.phi_HL >= e.innen ? "+" : "−"}${hlF(Math.abs(g.phi_HL / e.innen - 1) * 100, 1)} %).</div>` : ""}
    ${HL.p.daten.ki ? `<div class="meta">Erfasst: ${esc(HL.p.daten.ki.modell || "")} · ${esc(new Date(HL.p.daten.ki.zeit).toLocaleString("de-DE"))}${HL.p.daten.ki.massstab ? " · Maßstab " + esc(HL.p.daten.ki.massstab) : ""}${HL.p.daten.ki.kosten != null ? " · Kosten " + hlEuroCent(HL.p.daten.ki.kosten) : ""}</div>` : ""}`;
}
function hlHinweise() {
  const e = HL.erg, box = $("#hl-hinweise"); if (!box || !e) return;
  // Fehlende U-Werte, θ_e und Raumhöhe werden oben einmal gesammelt abgefragt statt je Bauteil gemeldet
  const kat = (HL.p.daten.gebaeude || {}).katalog || {};
  const gesammelt = (h) => h.fehlt === "theta_e" || h.fehlt === "raumhoehe" || (h.fehlt === "u" && kat[h.katalog]);
  const schnell = e.hinweise.filter(gesammelt);
  const hoeheDoppelt = new Set(schnell.filter((h) => h.fehlt === "raumhoehe").map((h) => h.rid));
  const pruefung = (e.pruefung || []).filter((h) => !(h.stufe === "info" && hoeheDoppelt.has(h.rid) && /Raumhöhe fehlt/.test(h.text)));
  const alle = [...e.hinweise.filter((h) => !gesammelt(h)), ...pruefung, ...((HL.p.daten.ki && HL.p.daten.ki.hinweise) || []).map((t) => ({ stufe: "info", text: "KI: " + t, raum: "" }))];
  const offenRaeume = (HL.p.daten.raeume || []).filter((r) => !r.geprueft).length;
  if (!offenRaeume && (HL.p.daten.raeume || []).length && !e.hinweise.some((h) => h.stufe === "fehler") && ["Erfassung", "Prüfen"].includes(HL.p.status)) {
    HL.p.status = "Berechnet"; const sel = document.querySelector('.hl-kopf [data-feld="status"]'); if (sel) sel.value = "Berechnet"; hlSpeichern();
  }
  // Wichtiges zuerst; Unsicheres je Raum zusammengefasst, damit die Liste kurz bleibt
  const mitRaum = (h) => { const r = (HL.p.daten.raeume || []).find((x) => x.id === h.rid); return r ? `${r.geschoss ? r.geschoss + " · " : ""}${r.name}` : h.raum; };
  const zeile = (h) => `<li class="${h.stufe}">${h.rid ? `<button class="hl-sprung" data-sprung="${esc(h.rid)}" title="Raum öffnen">${esc(mitRaum(h))}</button> ` : h.raum ? `<b>${esc(h.raum)}:</b> ` : ""}${esc(h.text)}</li>`;
  const infos = alle.filter((h) => h.stufe === "info" && h.rid), proRaum = new Map();
  for (const h of infos) proRaum.set(h.rid, [...(proRaum.get(h.rid) || []), h.text]);
  const gruppe = (titel, liste, kl) => (liste.length ? `<div class="hl-pgruppe ${kl}"><b>${titel}</b> <span class="meta">${liste.length}</span><ul class="hl-hinweise">${liste.map(zeile).join("")}</ul></div>` : "");
  const abw = hlAbweichungen();
  box.innerHTML = `<b>Prüfliste</b> <span class="meta">${!(HL.p.daten.raeume || []).length ? "noch keine Räume" : offenRaeume ? `${offenRaeume} Räume noch nicht als geprüft markiert` : "alle Räume geprüft"}</span>
    ${hlParameterGeprueft() ? "" : `<div class="hl-warn">Rechenwerte noch nicht gegen die Norm geprüft (⋯ → Rechenwerte).</div>`}
    ${hlSchnellHtml(schnell)}
    ${gruppe("Fehlt noch", alle.filter((h) => h.stufe === "fehler"), "fehler")}
    ${gruppe("Passt nicht zusammen", alle.filter((h) => h.stufe === "warnung"), "warnung")}
    ${gruppe("Von der KI unsicher gelesen", [...proRaum].map(([rid, t]) => ({ stufe: "info", rid, text: t.join(" ") })), "info")}
    ${gruppe("Hinweise zum Plan", alle.filter((h) => h.stufe === "info" && !h.rid), "info")}
    ${abw.length ? `<div class="hl-pgruppe info"><b>Anders als dein Standard</b><ul class="hl-hinweise">${abw.map((t) => `<li class="info">${esc(t)}</li>`).join("")}</ul></div>` : ""}
    ${alle.length || schnell.length || !(HL.p.daten.raeume || []).length ? "" : `<ul class="hl-hinweise"><li class="ok">Keine Auffälligkeiten.</li></ul>`}`;
  hlSchnellVerbinden(box);
  box.querySelectorAll("[data-sprung]").forEach((b) => b.onclick = () => {
    const det = document.querySelector(`.hl-raum[data-rid="${CSS.escape(b.dataset.sprung)}"]`); if (!det) return;
    det.open = true; det.scrollIntoView({ behavior: "smooth", block: "start" });
    det.classList.add("hl-blink"); setTimeout(() => det.classList.remove("hl-blink"), 1600);
  });
}
// "Kurz ergänzen": die wenigen Angaben, die für viele Bauteile gleichzeitig fehlen
function hlSchnellHtml(fehlt) {
  if (!fehlt.length) return "";
  const g = HL.p.daten.gebaeude, kat = g.katalog || {}, zahl = {};
  for (const h of fehlt) if (h.fehlt === "u") zahl[h.katalog] = (zahl[h.katalog] || 0) + 1;
  const hat = (art) => fehlt.some((h) => h.fehlt === art);
  const feld = (pfad, text, ph, extra = "") => `<label><span>${text}</span><span class="hl-paar"><input data-schnell="${pfad}" inputmode="${pfad === "theta_e" ? "text" : "decimal"}" placeholder="${ph}">${extra}</span></label>`;
  return `<div class="hl-schnell"><b>Kurz ergänzen</b> <span class="meta">gilt für das ganze Haus</span><div class="hl-schnell-felder">
    ${hat("theta_e") ? feld("theta_e", "Außentemperatur θ_e °C", "z. B. -12") : ""}
    ${hat("raumhoehe") ? feld("raumhoehe", `Raumhöhe m (${fehlt.filter((h) => h.fehlt === "raumhoehe").length} Räume)`, "z. B. 2,50") : ""}
    ${Object.keys(zahl).length && !g.baujahr ? feld("baujahr", "Baujahr", "z. B. 1974") : ""}
    ${Object.entries(zahl).map(([k, n]) => feld(`katalog.${k}.u`, `U-Wert ${esc(kat[k].bezeichnung || k)} (${n}×)`, "W/m²K", g.baujahr ? `<button class="btn klein" tabindex="-1" data-schnell-bj="${esc(k)}" title="Pauschalwert nach Baujahr ${esc(g.baujahr)}">nach Baujahr</button>` : "")).join("")}
  </div></div>`;
}
function hlSchnellVerbinden(box) {
  box.querySelectorAll("[data-schnell]").forEach((i) => i.onchange = () => {
    let v = hlZahl(i.value.replace(",", ".").replace(/^\s*[−–]/, "-")); if (v == null) return;
    // Norm-Außentemperaturen sind in Deutschland immer unter null: vergessenes Minus ergänzen und sagen
    if (i.dataset.schnell === "theta_e" && v > 0) { v = -v; toast(`Außentemperatur als ${v} °C übernommen (Minus ergänzt).`, 5000); }
    const g = HL.p.daten.gebaeude; hlSetze(g, i.dataset.schnell, v);
    if (i.dataset.schnell === "raumhoehe") for (const r of HL.p.daten.raeume) if (r.unsicher === "Raumhöhe fehlt") r.unsicher = null;
    // erst den Sprung ins nächste Feld abwarten, dann neu zeichnen und dort weitermachen
    setTimeout(() => {
      const weiter = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.schnell : "";
      hlGebaeude(); hlRaeume(); hlRechnen(); hlSpeichern();
      const n = weiter && document.querySelector(`[data-schnell="${CSS.escape(weiter)}"]`); if (n) n.focus();
    }, 0);
  });
  box.querySelectorAll("[data-schnell-bj]").forEach((b) => b.onclick = () => hlPauschalDialog(b.dataset.schnellBj));
}
// Einstellungen im Projekt, die von Mos üblicher Rechenweise abweichen (z. B. ältere Projekte mit Wärmebrückenzuschlag)
function hlAbweichungen() {
  const g = HL.p.daten.gebaeude || {}, P = hlWerte(), l = [];
  if (g.waermebruecke && g.waermebruecke !== P.waermebruecke_vorgabe) l.push(`Wärmebrückenzuschlag ${hlF(P.waermebruecke[g.waermebruecke])} W/m²K ist an (Standard: ${hlF(P.waermebruecke[P.waermebruecke_vorgabe])}).`);
  if (g.wandmasse === "aussen") l.push("Wände, Böden und Decken werden mit Außenmaßen gerechnet (Standard: Innenmaße).");
  if (g.nachbar_modus && g.nachbar_modus !== P.nachbar.modus) l.push("Beheizte Nachbarn werden nicht als gleich warm gerechnet.");
  if (g.erdreich_verfahren && g.erdreich_verfahren !== P.erdreich.verfahren) l.push("Erdreich wird nicht mit dem üblichen Verfahren gerechnet.");
  return l;
}
function hlErgebnisseInRaeume() {
  if (!HL.erg) return;
  for (const r of HL.erg.raeume) {
    const el = document.getElementById("erg-" + r.id);
    if (el) el.innerHTML = `<b>${hlW(r.phi_HL)} W</b> <span class="meta">${hlF(r.w_m2, 0)} W/m² · T ${hlW(r.phi_T)} · L ${hlW(r.phi_V)}</span>`;
  }
}

// ---------------------------------------------------------------------
//  Rechenwerte (Parameter) prüfen und anpassen
// ---------------------------------------------------------------------
// Klartext für die Rechenwerte (Schlüssel bleiben als Tooltip sichtbar)
const HL_PARAM_NAMEN = {
  "luft.rho_cp": "Wärmekapazität Luft ρ·c_p (Wh/m³K)", "luft.n_min_raum": "Mindestluftwechsel je Raum n_min (1/h)",
  "luft.n_min_gebaeude": "Mindestluftwechsel Gebäude (1/h)", "luft.e": "Abschirmungskoeffizient e", "luft.epsilon": "Höhenkorrektur ε",
  "luft.geb_faktor_inf": "Gleichzeitigkeit Infiltration (Gebäude)", "luft.geb_faktor_min": "Gleichzeitigkeit Mindestluftwechsel (Gebäude)",
  "luft.e_z": "Windanteil e_z (nur Hüllflächen-Verfahren)", "luft.kueche_klein_bis_m3": "Kleine Küche bis (m³)", "luft.n_min_kueche_klein": "n_min kleine Küche (1/h)",
  "erdreich.b_boden": "Faktor b Boden gegen Erdreich", "erdreich.b_wand": "Faktor b Wand gegen Erdreich", "erdreich.f_g1": "Jahresschwankung f_g1",
  "erdreich.g_w_normal": "Grundwasser-Faktor G_w normal", "erdreich.g_w_grundwasser": "Grundwasser-Faktor G_w hoch", "erdreich.lambda_boden": "Wärmeleitfähigkeit Erdreich λ (W/mK)",
  "nachbar.wohnung": "Temperatur Nachbarwohnung (°C)", "nachbar.gebaeude": "Temperatur Nachbargebäude (°C)", "aufheiz_w_m2": "Aufheizleistung (W/m²)",
  "plausibel.flaeche_abweichung": "Prüfung: zulässige Flächenabweichung", "plausibel.w_m2_min": "Prüfung: W/m² mindestens", "plausibel.w_m2_max": "Prüfung: W/m² höchstens",
  "plausibel.fensteranteil_max": "Prüfung: Fensteranteil höchstens",
};
const HL_PARAM_GRUPPE = { innentemperatur: "Innentemperatur", waermebruecke: "Wärmebrückenzuschlag ΔU_WB", "luft.n50": "Luftdichtheit n50", b_u: "Faktor b_u unbeheizt" };
function hlParamName(p) {
  if (HL_PARAM_NAMEN[p]) return HL_PARAM_NAMEN[p];
  const t = p.split("."), k = t.pop(), g = t.join(".");
  const nutz = HL.stamm && HL.stamm.nutzungen && HL.stamm.nutzungen[k];
  if (HL_PARAM_GRUPPE[g]) return `${HL_PARAM_GRUPPE[g]}: ${nutz || k.replace(/_/g, " ")}${g === "innentemperatur" ? " (°C)" : ""}`;
  return p.replace(/_/g, " ").replace(/\./g, " → ");
}
async function hlParameterDialog() {
  if (!HL.stamm) await hlLaden();
  const std = HL.stamm.standard, eig = HL.eigene || {};
  const blaetter = [];
  const lauf = (o, pfad) => { for (const [k, v] of Object.entries(o)) { const p = pfad ? pfad + "." + k : k; if (v && typeof v === "object") lauf(v, p); else if (typeof v === "number") blaetter.push([p, v]); } };
  lauf(std, "");
  const hole = (o, p) => p.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
  const pruefen = (p) => HL.stamm.zu_pruefen.some((z) => p === z || p.startsWith(z + "."));
  dialog(`<h2>Rechenwerte</h2>
    <p class="meta">Startwerte aus öffentlichen Quellen und deinen alten Berechnungen. Die normgenauen Werte liest du einmal mit „Normwerte-Datei laden“ ein (Datei liegt in deinen Projektdateien, nicht im öffentlichen Code). Leeres Feld = Startwert. Orange = besonders prüfen. Deine Werte bleiben nur in deiner App-Datenbank.</p>
    <div class="hl-param">${blaetter.map(([p, v]) => `<label class="${pruefen(p) ? "unsicher" : ""}" title="${esc(p)}"><span>${esc(hlParamName(p))}</span><input data-pp="${p}" inputmode="decimal" placeholder="${hlF(v, 3)}" value="${esc(hole(eig, p) ?? "")}"></label>`).join("")}</div>
    <div class="feld"><label>Geprüft (z. B. „12.12.2026, Moritz Eisbach, gegen DIN/TS 12831-1:2020-04“). Leer = Bericht zeigt einen Warnhinweis.</label><input id="pp-geprueft" value="${esc(eig._geprueft || "")}"></div>
    <div class="knoepfe"><button class="btn haupt" id="pp-ok">Speichern</button><label class="btn">Normwerte-Datei laden<input type="file" accept=".json,application/json" id="pp-datei" hidden></label><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#pp-datei", hg).onchange = async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      let daten;
      try { daten = JSON.parse(await f.text()); } catch { toast("Datei ist kein gültiges JSON."); return; }
      delete daten._hinweis;
      const neu = hlMischen(structuredClone(eig), daten);
      await speichere("/heizlast/parameter", "PUT", neu);
      HL.eigene = neu; hg.remove(); toast("Normwerte eingelesen. Bitte kurz durchsehen und „Geprüft“ ausfüllen.");
      hlParameterDialog();
      if (HL.p) hlRechnen();
    };
    $("#pp-ok", hg).onclick = async () => {
      // eingelesene Listen/Tabellen (z. B. Koeffizienten) behalten, Zahlenfelder aus dem Formular übernehmen
      const neu = structuredClone(eig); delete neu._geprueft;
      hg.querySelectorAll("[data-pp]").forEach((i) => {
        const z = hlZahl(i.value.replace(",", "."));
        if (z != null) hlSetze(neu, i.dataset.pp, z);
        else { const t = i.dataset.pp.split("."), k = t.pop(), o = t.reduce((x, y) => (x ? x[y] : undefined), neu); if (o) delete o[k]; }
      });
      const gp = $("#pp-geprueft", hg).value.trim(); if (gp) neu._geprueft = gp;
      await speichere("/heizlast/parameter", "PUT", neu);
      HL.eigene = neu; hg.remove(); toast("Rechenwerte gespeichert.");
      if (HL.p) { hlRechnen(); } else inhalt();
    };
  });
}

// ---------------------------------------------------------------------
//  Bericht (Druckansicht → als PDF speichern)
// ---------------------------------------------------------------------
async function hlBericht() {
  await hlSpeichernJetzt();
  if (!HL.erg) await hlRechnen();
  const e = HL.erg, g = e.gebaeude, p = HL.p, gd = p.daten.gebaeude || {};
  const fehler = e.hinweise.filter((h) => h.stufe === "fehler");
  if (fehler.length && !confirm(`Es fehlen noch ${fehler.length} Angaben. Bericht trotzdem als Entwurf zeigen?`)) return;
  const typ = HL.stamm.typen, geg = HL.stamm.gegen, nutz = HL.stamm.nutzungen;
  const a0 = typeof absender === "function" ? absender() : {};
  const a = { ...a0, name: a0.name && !a0.name.startsWith("[") ? a0.name : "Moritz Eisbach" };
  const raumTab = e.raeume.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.geschoss)}</td><td>${esc(nutz[r.nutzung] || "")}</td><td class="z">${r.theta_int}</td><td class="z">${hlF(r.flaeche)}</td><td class="z">${hlF(r.volumen, 1)}</td><td class="z">${hlW(r.phi_T)}</td><td class="z">${hlW(r.phi_V)}</td>${g.phi_RH ? `<td class="z">${hlW(r.phi_RH)}</td>` : ""}<td class="z"><b>${hlW(r.phi_HL)}</b></td><td class="z">${hlF(r.w_m2, 0)}</td></tr>`).join("");
  const details = e.raeume.map((r) => `<section class="raum"><h3>${esc(r.name)} <small>${esc(r.geschoss)} · θ_int = ${r.theta_int} °C · A = ${hlF(r.flaeche)} m² · V = ${hlF(r.volumen, 1)} m³</small></h3>
    <table><tr><th>Bauteil</th><th>grenzt an</th><th>Ri.</th><th class="z">A m²</th><th class="z">U</th><th class="z">U korr.</th><th class="z">f</th><th class="z">θ_a °C</th><th class="z">ΔT K</th><th class="z">Φ W</th></tr>
    ${r.posten.map((x) => `<tr><td>${esc(x.bezeichnung)}${x.info ? ` <small>(${esc(x.info)})</small>` : ""}</td><td>${esc(geg[x.gegen] || x.gegen)}</td><td>${esc(x.orientierung === "unbekannt" ? "" : x.orientierung || "")}</td><td class="z">${hlF(x.A)}</td><td class="z">${hlF(x.u)}</td><td class="z">${hlF(x.u_korr)}</td><td class="z">${x.faktor === 1 ? "" : hlF(x.faktor)}</td><td class="z">${hlF(x.theta_a, 1)}</td><td class="z">${hlF(x.dT, 1)}</td><td class="z">${hlW(x.phi)}</td></tr>`).join("")}
    <tr class="sum"><td colspan="9">Transmissionswärmeverlust Φ_T</td><td class="z">${hlW(r.phi_T)}</td></tr>
    <tr><td colspan="9">Lüftung: q_inf = ${g.lueftung_verfahren === "huelle" ? "Anteil Gebäude" : `2 · V · n50 · e · ε = 2 · ${hlF(r.volumen, 1)} · ${hlF(g.n50)} · ${hlF(r.e, 2)} · ${hlF(g.epsilon, 1)}`}; q_min = ${hlF(r.n_min)} · V = ${hlF(r.q_min, 1)} m³/h, q_inf = ${hlF(r.q_inf, 1)} m³/h → q_v = ${hlF(r.q_v, 1)} m³/h; Φ_V = 0,34 · q_v · ${hlF(r.theta_int - g.theta_e, 1)} K</td><td class="z">${hlW(r.phi_V)}</td></tr>
    <tr class="sum"><td colspan="9"><b>Norm-Heizlast Φ_HL</b> (${hlF(r.w_m2, 0)} W/m²)</td><td class="z"><b>${hlW(r.phi_HL)}</b></td></tr>
    ${r.phi_RH ? `<tr><td colspan="9">Aufheizleistung Φ_RH (zusätzlich) → Auslegungsheizlast ${hlW(r.phi_auslegung)} W</td><td class="z">${hlW(r.phi_RH)}</td></tr>` : ""}</table></section>`).join("");
  const kat = Object.entries(gd.katalog || {}).filter(([, v]) => v.u != null && v.u !== "").map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v.bezeichnung || "")}</td><td class="z">${hlF(v.u)}</td></tr>`).join("");
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Heizlast ${esc(p.name)}</title><style>
    @page { size: A4; margin: 14mm 13mm 16mm; }
    body { font: 9.5pt/1.4 Arial, sans-serif; color: #111; margin: 0; }
    h1 { font-size: 16pt; margin: 0 0 2mm; } h2 { font-size: 12pt; margin: 7mm 0 2mm; border-bottom: .6pt solid #333; padding-bottom: 1mm; }
    h3 { font-size: 10.5pt; margin: 5mm 0 1.5mm; } h3 small { font-weight: normal; color: #444; }
    table { width: 100%; border-collapse: collapse; } th, td { padding: 1.2mm 1.5mm; border-bottom: .3pt solid #bbb; text-align: left; vertical-align: top; }
    th { background: #f0f2f5; font-size: 8.5pt; } .z { text-align: right; white-space: nowrap; } tr.sum td { border-top: .6pt solid #333; }
    .kopf { display: flex; justify-content: space-between; gap: 10mm; } .kopf .abs { text-align: right; font-size: 8.5pt; color: #333; }
    .gross { font-size: 13pt; font-weight: bold; } .warn { border: 1pt solid #c2410c; color: #9a3412; padding: 2mm 3mm; margin: 3mm 0; }
    .raum { page-break-inside: avoid; } .klein { font-size: 8pt; color: #444; } .unter { margin-top: 14mm; display: flex; gap: 20mm; } .unter div { border-top: .5pt solid #333; padding-top: 1mm; width: 70mm; }
  </style></head><body>
    <div class="kopf"><div><h1>Raumweise Heizlastberechnung</h1>${esc((HL.eigene && HL.eigene._norm) || "nach DIN EN 12831 (Standardverfahren) mit Beiblatt 1")}<br><b>${esc(p.name)}</b>${p.adresse ? "<br>" + esc(p.adresse) : ""}${p.kunde ? "<br>Auftraggeber: " + esc(p.kunde) : ""}</div>
      <div class="abs">${esc(a.name || "Moritz Eisbach")}<br>heizlast-profi.de<br>${esc(new Date().toLocaleDateString("de-DE"))}</div></div>
    ${fehler.length ? `<div class="warn">ENTWURF: ${fehler.length} Angaben fehlen noch (${esc(fehler.slice(0, 3).map((h) => (h.raum ? h.raum + ": " : "") + h.text).join("; "))}${fehler.length > 3 ? " …" : ""}).</div>` : ""}
    ${hlParameterGeprueft() ? "" : `<div class="warn">Hinweis: Die Rechenparameter wurden noch nicht gegen die Norm freigegeben.</div>`}
    <h2>Ergebnis</h2>
    <p>Norm-Gebäudeheizlast <span class="gross">${hlW(g.phi_HL)} W</span> (${hlF(g.phi_HL / 1000, 1)} kW) bei θ_e = ${hlF(g.theta_e, 1)} °C · beheizte Fläche ${hlF(g.flaeche, 1)} m² · ${hlF(g.w_m2, 0)} W/m²<br>
    <span class="klein">Transmission ${hlW(g.phi_T)} W, Lüftung ${hlW(g.phi_V)} W${g.phi_RH ? `. Zusätzliche Aufheizleistung ${hlW(g.phi_RH)} W, Auslegungsheizlast ${hlW(g.phi_auslegung)} W` : ""}. Summe der Raumheizlasten ${hlW(g.summe_raeume)} W (für die Heizflächenauslegung).</span></p>
    <table><tr><th>Raum</th><th>Geschoss</th><th>Nutzung</th><th class="z">θ_int</th><th class="z">A m²</th><th class="z">V m³</th><th class="z">Φ_T W</th><th class="z">Φ_V W</th>${g.phi_RH ? `<th class="z">Φ_RH W</th>` : ""}<th class="z">Φ_HL W</th><th class="z">W/m²</th></tr>${raumTab}</table>
    <h2>Randbedingungen</h2>
    <table><tr><td>Norm-Außentemperatur θ_e</td><td class="z">${hlF(g.theta_e, 1)} °C</td><td>Jahresmittel θ_m,e</td><td class="z">${g.theta_m_e == null ? "–" : hlF(g.theta_m_e, 1) + " °C"}</td></tr>
    <tr><td>Wärmebrückenzuschlag ΔU_WB</td><td class="z">${hlF(g.delta_u_wb)} W/(m²K)</td><td>Luftdichtheit n50</td><td class="z">${hlF(g.n50)} 1/h</td></tr>
    <tr><td>Abschirmung e / Höhenkorrektur ε</td><td class="z">${e.raeume[0] ? hlF(e.raeume[0].e, 2) : "–"} / ${hlF(g.epsilon, 1)}</td><td>Erdreich / Nachbarn</td><td class="z">${g.erdreich_verfahren === "jahresmittel" ? "θ_m,e-Verfahren" : "Faktor b"} / ${{ jahresmittel: "Jahresmittel", gleich: "ΔT = 0", fest: "feste Temp." }[g.nachbar_modus] || ""}</td></tr>
    <tr><td>Baujahr</td><td class="z">${esc(gd.baujahr || "–")}</td><td>Innenvolumen beheizt</td><td class="z">${hlF(g.volumen, 1)} m³</td></tr>
    <tr><td>Wandmaße</td><td class="z">${g.wandmasse === "aussen" ? "Außenmaße" : "Innenmaße"}</td><td></td><td></td></tr></table>
    ${kat ? `<h3>Bauteile</h3><table><tr><th>Kürzel</th><th>Bauteil</th><th class="z">U W/(m²K)</th></tr>${kat}</table>` : ""}
    <h2>Raumweise Berechnung</h2>${details}
    <h2>Hinweise</h2><p class="klein">Grundlage: vom Auftraggeber übergebene Pläne${p.daten.ki && p.daten.ki.dateien && p.daten.ki.dateien.length ? " (" + esc(p.daten.ki.dateien.join(", ")) + ")" : ""}. Raumgeometrie KI-gestützt aus den Plänen übernommen und vom Bearbeiter geprüft. Rechnung durch festes Programm (Standardverfahren). U-Werte ohne Angabe von Aufbauten als Pauschalwerte nach Baualter. Die Berechnung gilt nur für die genannten Randbedingungen.</p>
    <div class="unter"><div>Ort, Datum</div><div>${esc(a.name || "Moritz Eisbach")}</div></div>
  </body></html>`;
  zeigeDruck(html, {});
}

// Kunden-Link anzeigen und kopieren (art: "heizlast" = Unterlagen hochladen, "vorgang" = Angebot ansehen und Wunsch schicken)
async function kundenLinkZeigen(art, id) {
  const l = await api(`/kundenlink/${art}/${encodeURIComponent(id)}`);
  const was = art === "vorgang" ? "Der Kunde sieht das Angebot, lädt das PDF und schickt dir seinen Wunsch. Verbindlich wird es erst, wenn du bestätigst. Bei Heizlast kann er danach die Pläne hochladen."
    : "Der Kunde sieht, was noch fehlt, und lädt Pläne und Fotos selbst hoch (auch vom Handy). Danach prüft der Agent sofort neu und du bekommst ein To-do.";
  dialog(`<h2>🔗 Kunden-Link</h2><p class="meta">${was}</p>
    <div class="feld"><input id="kl-url" readonly value="${esc(l.url)}" onclick="this.select()"></div>
    <p class="meta">Gültig bis ${esc(new Date(l.ablauf).toLocaleDateString("de-DE"))}. Kein Login nötig, der Link ist geheim und nur für diesen Kunden.${l.aktiv ? "" : " Automatisch in Entwürfe eingefügt wird er gerade nicht (Projekt-Agent → Einstellungen)."}</p>
    <div class="knoepfe"><button class="btn haupt" id="kl-kopieren">Kopieren</button><a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener">Ansehen wie der Kunde</a><button class="btn" id="zu">Schließen</button></div>`, (hg) => {
    $("#kl-kopieren", hg).onclick = () => navigator.clipboard.writeText(l.url).then(() => toast("Link kopiert"), () => { $("#kl-url", hg).select(); toast("Bitte mit Strg+C kopieren"); });
  });
}
