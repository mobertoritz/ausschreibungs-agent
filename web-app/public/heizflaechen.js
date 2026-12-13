// =====================================================================
//  Auftragsmanager – Heizlast-Projekt: Heizkörper-Check und hydraulischer Abgleich
//  Heizkörper je Raum erfassen → Leistung bei z. B. 55/45 °C, nötige
//  Vorlauftemperatur, Tauschvorschläge → Volumenstrom, kv-Wert und
//  Voreinstellung je Ventil, Pumpe. Rechnet live im Browser mit dem
//  gleichen Code wie der Server (src/heizlast/heizflaechen.js).
// =====================================================================
"use strict";

const HF = { kern: null, ventile: null, offen: false };
const HF_STATUS = { ok: ["reicht", "ok"], knapp: ["knapp", "knapp"], zu_klein: ["zu klein", "schlecht"], keine: ["keine Heizfläche", "schlecht"] };

async function hfLaden() {
  if (!HF.kern) { try { HF.kern = await import("/heizlast-kern/heizflaechen.js"); } catch (e) { HF.kern = null; } }
  if (!HF.ventile) HF.ventile = (HL.stamm && HL.stamm.heizflaechen && HL.stamm.heizflaechen.ventile) || [];
}
function hfDaten() {
  const d = HL.p.daten;
  d.heizflaechen = d.heizflaechen || {};
  d.heizflaechen.auslegung = { ...((HL.stamm.heizflaechen && HL.stamm.heizflaechen.auslegung) || { vorlauf: 55, spreizung: 10, dp_ventil_mbar: 100 }), ...(d.heizflaechen.auslegung || {}) };
  d.heizflaechen.koerper = d.heizflaechen.koerper || [];
  return d.heizflaechen;
}
function hfCheck() {
  if (!HF.kern || !HL.erg) return null;
  return HF.kern.heizflaechenCheck(hfDaten(), HL.erg, { ventile: HF.ventile || [] });
}

// Wird nach jeder Neuberechnung der Heizlast aufgerufen (hlRechnen)
async function hfAktualisieren() {
  const box = $("#hl-hf"); if (!box || !HL.p) return;
  await hfLaden();
  const hf = hfDaten(), c = hfCheck();
  const g = c && c.gebaeude;
  const kurz = !hf.koerper.length ? "noch keine Heizkörper erfasst"
    : !c ? "Live-Rechnung nicht geladen"
    : `${hf.koerper.length} Heizflächen · ${g.unerreichbar ? "Vorlauf über 75 °C nötig" : g.vorlauf_noetig_rund != null ? `nötiger Vorlauf ${g.vorlauf_noetig_rund} °C` : "Vorlauf frei wählbar"}${g.zu_klein + g.ohne ? ` · ${g.zu_klein + g.ohne} Räume zu klein` : " · alles reicht"}`;
  box.innerHTML = `<summary><b>Heizkörper und Abgleich</b> <span class="meta">${esc(kurz)}</span></summary><div id="hl-hf-inhalt"></div>`;
  box.open = HF.offen;
  box.ontoggle = () => { HF.offen = box.open; };
  hfInhalt(c);
}

function hfInhalt(c) {
  const el = $("#hl-hf-inhalt"); if (!el) return;
  const hf = hfDaten(), a = hf.auslegung, S = HL.stamm.heizflaechen || {};
  const arten = S.arten || { platte: "Plattenheizkörper" }, platten = S.platten || ["22"], bezug = S.bezug || ["75/65/20"];
  const ventilNamen = (HF.ventile || []).map((v) => v.name);
  const opt = (liste, wert, leer) => (leer != null ? `<option value="">${esc(leer)}</option>` : "") + liste.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(wert ?? "") ? "selected" : ""}>${esc(t)}</option>`).join("");
  const num = (pfad, wert, ph, cls = "kurz") => `<input class="${cls}" data-hf="${pfad}" data-num="1" inputmode="decimal" value="${esc(hlKomma(wert ?? ""))}" placeholder="${esc(ph || "")}">`;
  const g = c ? c.gebaeude : null;
  const raeume = (HL.erg && HL.erg.raeume) || [];
  const proRaum = Object.fromEntries(((c && c.raeume) || []).map((r) => [r.id, r]));

  let tab = "";
  for (const r of raeume) {
    const cr = proRaum[r.id] || { koerper: [], status: "keine", bedarf: r.phi_HL };
    const [stText, stKl] = HF_STATUS[cr.status] || ["", ""];
    tab += `<tr class="hf-raum"><td colspan="6"><b>${esc((r.geschoss ? r.geschoss + " · " : "") + r.name)}</b> <span class="meta">${hlW(cr.bedarf)} W bei ${hlF(r.theta_int, 0)} °C</span></td>
      <td colspan="3">${cr.bedarf ? `<span class="hf-st ${stKl}">${esc(stText)}</span> ${cr.koerper.length ? `<span class="meta">${hlF(cr.deckung * 100, 0)} %${cr.vorlauf_noetig != null ? ` · VL nötig ${Math.ceil(cr.vorlauf_noetig)} °C` : cr.status === "zu_klein" ? " · auch 75 °C reicht nicht" : ""}</span>` : ""}` : ""}</td>
      <td colspan="3" style="text-align:right"><button class="btn klein" data-neu="${esc(r.id)}" title="Heizfläche in diesem Raum ergänzen">＋</button></td></tr>`;
    const eigene = hf.koerper.filter((k) => k.raum === r.id);
    for (const k of eigene) {
      const z = cr.koerper.find((x) => x.id === k.id) || {};
      const i = hf.koerper.indexOf(k);
      const p = (f) => `koerper.${i}.${f}`;
      let mass;
      if (k.art === "platte") mass = `<select data-hf="${p("typ")}">${opt(platten.map((t) => [t, "Typ " + t]), k.typ)}</select> ${num(p("hoehe"), k.hoehe, "H mm")} × ${num(p("laenge"), k.laenge, "L mm")}`;
      else if (k.art === "glieder") mass = `${num(p("glieder"), k.glieder, "Glieder")} × ${num(p("w_glied"), k.w_glied, "W/Glied")}`;
      else if (k.art === "fbh") mass = `${num(p("flaeche"), k.flaeche, hlF(r.flaeche, 1) + " m²")} m²`;
      else mass = `${num(p("hoehe"), k.hoehe, "H mm")} × ${num(p("laenge"), k.laenge, "L mm")}`;
      const fbh = k.art === "fbh";
      tab += `<tr data-k="${esc(k.id)}">
        <td><select data-hf="${p("art")}">${opt(Object.entries(arten), k.art)}</select></td>
        <td class="hf-mass">${mass}</td>
        <td>${fbh ? "" : num(p("leistung"), k.leistung, "Norm W")}</td>
        <td>${fbh ? "" : `<select data-hf="${p("bezug")}" title="Prüfbedingung der angegebenen Leistung">${opt(bezug.map((b) => [b, b]), k.bezug || "75/65/20")}</select>`}</td>
        <td>${fbh ? "" : `<select data-hf="${p("ventil")}">${opt(ventilNamen.map((n) => [n, n]), k.ventil, a.ventil ? "wie Auslegung" : "Ventil …")}</select>`}</td>
        <td class="z" title="${esc(z.quelle || "")}">${fbh ? (z.q != null ? hlF(z.q, 0) + " W/m²" : "") : z.phi_n ? hlW(z.phi_n) : `<span class="hf-st schlecht">fehlt</span>`}</td>
        <td class="z">${fbh ? "" : z.phi_ausl ? hlW(z.phi_ausl) : ""}</td>
        <td class="z">${z.lh ? hlW(z.lh) + (z.min_gesetzt ? "*" : "") : ""}</td>
        <td class="z">${z.kv != null ? hlF(z.kv, 3) : ""}</td>
        <td><b>${esc(z.einstellung || "")}</b></td>
        <td>${z.tausch ? `<span class="hf-st schlecht" title="nötig ca. ${hlW(z.noetig_n)} W Normleistung">→ ${esc(z.tausch.text)}</span>` : z.noetig_n ? `<span class="hf-st schlecht">mind. ${hlW(z.noetig_n)} W (75/65)</span>` : ""}</td>
        <td><button class="btn klein" data-weg="${esc(k.id)}" title="Entfernen">✕</button></td></tr>`;
    }
  }
  el.innerHTML = `
    <p class="meta">Für Wärmepumpe und KfW-Förderung: Reichen die vorhandenen Heizkörper bei niedriger Vorlauftemperatur? Danach Einstellwerte für den Monteur (Verfahren B). Leistung aus Typ und Maß ist ein Richtwert, Herstellerangaben gehen vor (Feld „Norm W“).</p>
    <div class="hl-gitter">
      <label>Vorlauf °C ${num("auslegung.vorlauf", a.vorlauf, "55", "")}</label>
      <label>Spreizung K ${num("auslegung.spreizung", a.spreizung, "10", "")}</label>
      <label>Differenzdruck am Ventil mbar ${num("auslegung.dp_ventil_mbar", a.dp_ventil_mbar, "100", "")}</label>
      <label>Ventil (Standard) <select data-hf="auslegung.ventil">${opt(ventilNamen.map((n) => [n, n]), a.ventil, "ohne Stufen-Tabelle")}</select></label>
      <label>Strang hin + zurück m ${num("auslegung.strang_m", a.strang_m, g ? `geschätzt ${g.strang_m}` : "", "")}</label>
      <label>Druckverlust Wärmeerzeuger mbar ${num("auslegung.dp_erzeuger_mbar", a.dp_erzeuger_mbar, "0", "")}</label>
    </div>
    ${g ? `<div class="hl-summe">
      <div><span class="meta">Nötiger Vorlauf</span><b>${g.unerreichbar ? "> 75 °C" : g.vorlauf_noetig_rund != null ? g.vorlauf_noetig_rund + " °C" : "–"}</b><span class="meta">${g.unerreichbar ? "reicht nicht: " + esc(g.nicht_erreicht.join(", ")) : g.kritisch ? "kritisch: " + esc(g.kritisch) : "mit vorhandenen Heizflächen"}</span></div>
      <div><span class="meta">Zu klein / fehlt</span><b>${g.zu_klein + g.ohne} Räume</b><span class="meta">${g.tausch} ${g.tausch === 1 ? "Tauschvorschlag" : "Tauschvorschläge"}</span></div>
      <div><span class="meta">Pumpe</span><b>${hlW(g.volumenstrom)} l/h</b><span class="meta">Förderhöhe ca. ${hlF(g.foerderhoehe_m, 1)} m (${hlW(g.dp_gesamt_mbar)} mbar)</span></div>
    </div>` : ""}
    <div class="knoepfe" style="margin:8px 0">
      ${g && g.vorlauf_noetig_rund != null && g.vorlauf_noetig_rund !== Number(a.vorlauf) ? `<button class="btn klein" id="hf-vl">Vorlauf auf ${g.vorlauf_noetig_rund} °C setzen</button>` : ""}
      ${!hf.koerper.length ? `<button class="btn klein" id="hf-alle">Jedem Raum einen Heizkörper anlegen</button>` : ""}
      <button class="btn klein" id="hf-ventile">Ventile und Stufen …</button>
      <button class="btn klein" id="hf-pdf" ${hf.koerper.length ? "" : "disabled"}>📄 Monteur-Blatt (PDF)</button>
    </div>
    <div class="hl-scroll"><table class="hl-tab hf-tab"><tr><th>Art</th><th>Typ / Maß</th><th>Norm W</th><th>gilt bei</th><th>Ventil</th><th class="z">75/65 W</th><th class="z">bei ${esc(a.vorlauf)}/${esc(a.vorlauf - a.spreizung)} W</th><th class="z">l/h</th><th class="z">kv</th><th>Einstellung</th><th>Tausch</th><th></th></tr>${tab}</table></div>
    ${c && c.hinweise.length ? `<ul class="hl-hinweise">${c.hinweise.map((h) => `<li class="${h.stufe}">${h.raum ? `<b>${esc(h.raum)}:</b> ` : ""}${esc(h.text)}</li>`).join("")}</ul>` : ""}
    <p class="meta">Die Seiten „Heizkörper-Check“ und „Abgleich“ kommen automatisch in den PDF-Bericht und ins Excel, sobald Heizkörper erfasst sind.</p>`;

  const neuZeichnen = () => { hlSpeichern(); hfInhaltNeu(); };
  el.querySelectorAll("[data-hf]").forEach((i) => i.onchange = () => {
    const v = i.dataset.num ? hlZahl(i.value.replace(",", ".")) : i.value;
    hlSetze(hf, i.dataset.hf, v);
    neuZeichnen();
  });
  el.querySelectorAll("[data-neu]").forEach((b) => b.onclick = () => {
    const vor = hf.koerper.filter((k) => k.raum === b.dataset.neu).pop();
    hf.koerper.push(vor ? { ...vor, id: hlId("k"), leistung: null } : { id: hlId("k"), raum: b.dataset.neu, art: "platte", typ: "22", hoehe: 600, laenge: null, bezug: "75/65/20" });
    neuZeichnen();
  });
  el.querySelectorAll("[data-weg]").forEach((b) => b.onclick = () => { hf.koerper = hf.koerper.filter((k) => k.id !== b.dataset.weg); neuZeichnen(); });
  const vl = $("#hf-vl", el); if (vl) vl.onclick = () => { a.vorlauf = g.vorlauf_noetig_rund; neuZeichnen(); };
  const alle = $("#hf-alle", el); if (alle) alle.onclick = () => {
    for (const r of raeume) hf.koerper.push({ id: hlId("k"), raum: r.id, art: "platte", typ: "22", hoehe: 600, laenge: null, bezug: "75/65/20" });
    neuZeichnen(); toast("Je Raum ein Typ 22, 600 mm angelegt: Länge und Typ eintragen.", 5000);
  };
  $("#hf-ventile", el).onclick = hfVentileDialog;
  $("#hf-pdf", el).onclick = async () => { await hlSpeichernJetzt(); window.open(`/api/heizlast/${encodeURIComponent(HL.p.id)}/abgleich`, "_blank"); };
}
// Nur Inhalt neu rechnen und zeichnen (Kopfzeile mit Kurzinfo ebenfalls)
function hfInhaltNeu() { HF.offen = true; hfAktualisieren(); }

function hfVentileDialog() {
  const liste = structuredClone(HF.ventile || []);
  const zeile = (v, i) => `<div class="karte hl-block" data-v="${i}">
      <div class="hl-gitter"><label>Name ${`<input data-vf="name" value="${esc(v.name || "")}" placeholder="z. B. Thermostatventil Bestand">`}</label>
      <label>Art <select data-vf="art"><option value="stufen" ${v.art !== "dynamisch" ? "selected" : ""}>Voreinstellung in Stufen</option><option value="dynamisch" ${v.art === "dynamisch" ? "selected" : ""}>druckunabhängig (Einstellung in l/h)</option></select></label>
      <label>Raster l/h (nur druckunabhängig) <input data-vf="raster" inputmode="numeric" value="${esc(v.raster || "")}" placeholder="10"></label></div>
      <label class="meta">Stufen mit kv-Wert (m³/h) aus dem Datenblatt, je Zeile „Stufe: kv“</label>
      <textarea data-vf="stufen" rows="4" placeholder="1: 0,05&#10;2: 0,09&#10;3: 0,15">${esc((v.stufen || []).map(([s, k]) => `${s}: ${String(k).replace(".", ",")}`).join("\n"))}</textarea>
      <button class="btn klein" data-vweg="${i}">Entfernen</button></div>`;
  dialog(`<h2>Ventile für den Abgleich</h2>
    <p class="meta">Die kv-Werte je Voreinstellstufe stehen im Datenblatt des Ventilherstellers. Einmal eintragen, dann zeigt die App die Stufe direkt an. Ohne Tabelle erscheinen nur l/h und kv.</p>
    <div id="hfv-liste">${liste.map(zeile).join("")}</div>
    <div class="knoepfe"><button class="btn" id="hfv-neu">＋ Ventil</button><span style="flex:1"></span><button class="btn haupt" id="hfv-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const lesen = () => [...hg.querySelectorAll("[data-v]")].map((d) => ({
      name: $('[data-vf="name"]', d).value.trim(), art: $('[data-vf="art"]', d).value, raster: Number($('[data-vf="raster"]', d).value) || undefined,
      stufen: $('[data-vf="stufen"]', d).value.split(/\n+/).map((z) => z.split(/[:;=\t]/)).filter((z) => z.length >= 2).map(([s, k]) => [s.trim(), Number(k.trim().replace(",", "."))]),
    }));
    const binden = () => hg.querySelectorAll("[data-vweg]").forEach((b) => b.onclick = () => { const l = lesen(); l.splice(Number(b.dataset.vweg), 1); $("#hfv-liste", hg).innerHTML = l.map(zeile).join(""); binden(); });
    binden();
    $("#hfv-neu", hg).onclick = () => { const l = lesen(); l.push({ name: "", art: "stufen", stufen: [] }); $("#hfv-liste", hg).innerHTML = l.map(zeile).join(""); binden(); };
    $("#hfv-ok", hg).onclick = async () => {
      const r = await api("/heizlast/ventile", "PUT", { ventile: lesen() });
      HF.ventile = r.ventile; if (HL.stamm.heizflaechen) HL.stamm.heizflaechen.ventile = r.ventile;
      hg.remove(); toast("Ventile gespeichert"); hfInhaltNeu();
    };
  });
}
