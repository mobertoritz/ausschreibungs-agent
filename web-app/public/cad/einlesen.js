// =====================================================================
//  Fenster „Grundriss einlesen“ (für den PC)
//  1. Datei wählen  2. prüfen und korrigieren  3. in den Plan übernehmen
//  Gelesen und erkannt wird in einlesen/ablauf.js, hier ist nur die Bedienung.
//  Von cad benutzt: seite(html, binden), projekt, geschossUebernehmen, hintergrundSetzen, datei, meldung.
// =====================================================================
import { planOeffnen, planAusBild, erkennen, pruefliste, fuerZeichenflaeche, hintergrund, ausrichtung, skalieren, scanDpi, DATEIARTEN } from "./einlesen/ablauf.js";
import { FREI, raeumeErgaenzen, wandRichtung, wandUmriss, innenpunkt, nutzungAusName, beheiztAusName, STANDARD, de } from "./einlesen/erkennen.js";
import { MASSSTAEBE, ausschnitt } from "./einlesen/plan.js";
import { bildGroesse, kiInPlan } from "./einlesen/ki.js";
import { erfassungAusGebaeude } from "./einlesen/heizlast.js";
import { gebaeudeIfc } from "./einlesen/ifc.js";
import { planZuDwg } from "./dwg.js";
import { abstand, runden, grenzen, punktInPoly, abstandStrecke } from "./einlesen/geometrie.js";

const BEISPIELE = [["beispiel-eg.dwg", "DWG"], ["beispiel-og.pdf", "PDF"], ["beispiel-eg-scan.pdf", "Scan"]];
const GESCHOSSE = [["Kellergeschoss", "KG", -2.6], ["Erdgeschoss", "EG", 0], ["Obergeschoss", "OG", 2.8], ["Dachgeschoss", "DG", 5.6]];
const NUTZUNGEN = { wohnen: "Wohnen", schlafen: "Schlafen", kind: "Kind", kueche: "Küche", essen: "Essen", arbeiten: "Arbeiten", flur: "Flur", bad: "Bad", wc: "WC", hauswirtschaft: "Hauswirtschaft", treppenhaus: "Treppenhaus", nebenraum: "Nebenraum", sonstiges: "Sonstiges" };
const h = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const zahl = (t) => { const z = parseFloat(String(t).trim().replace(",", ".")); return Number.isFinite(z) ? z : null; };
const klon = (x) => structuredClone(x);
const warten = () => new Promise((r) => setTimeout(r, 30)); // Anzeige „Lese …“ zuerst zeichnen lassen

const STIL = `<style>
.ge{display:flex;height:100%;min-height:560px;font:14px/1.45 system-ui,"Segoe UI",sans-serif;color:var(--text,#0f172a);background:var(--weiss,#fff)}
.ge *{box-sizing:border-box}.ge-bild{flex:1;min-width:0;position:relative;background:#fff;overflow:hidden}.ge-bild canvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none}
.ge-leiste{position:absolute;left:12px;top:12px;display:flex;gap:4px;padding:4px;background:var(--weiss,#fff);border:1px solid var(--rand,#d5dce6);border-radius:9px;box-shadow:0 2px 8px rgba(15,23,42,.1)}
.ge-tipp{position:absolute;left:12px;bottom:12px;padding:6px 10px;background:rgba(15,23,42,.82);color:#fff;border-radius:7px;font-size:13px;max-width:70%}.ge-tipp:empty{display:none}
.ge-rand{width:372px;flex:none;border-left:1px solid var(--rand,#d5dce6);overflow:auto;padding:16px 16px 0;display:flex;flex-direction:column;gap:16px}
.ge h2{font-size:17px;margin:0}.ge h3{font-size:13px;margin:0 0 6px;font-weight:650}.ge p{margin:0}.ge .leise{color:var(--text2,#5b6b82);font-size:13px}
.ge button{font:inherit;color:inherit;background:var(--weiss,#fff);border:1px solid var(--rand,#cbd5e1);border-radius:7px;padding:6px 11px;cursor:pointer}.ge button:hover{background:var(--flaeche2,#eef2f7)}.ge button:disabled{opacity:.5;cursor:default}
.ge button:focus-visible,.ge input:focus-visible,.ge select:focus-visible{outline:2px solid var(--akzent,#2563eb);outline-offset:1px}
.ge button.haupt{background:var(--akzent,#2563eb);border-color:var(--akzent,#2563eb);color:#fff;font-weight:600}.ge button.an{background:var(--akzent-hell,#e4ecff);border-color:var(--akzent,#2563eb)}
.ge input:not([type=checkbox]),.ge select{font:inherit;color:inherit;background:var(--weiss,#fff);border:1px solid var(--rand,#cbd5e1);border-radius:7px;padding:5px 8px;width:100%;min-width:0}
.ge label{display:block;font-size:13px}.ge label.haken{display:flex;gap:7px;align-items:center}.ge .reihe{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.ge .paar{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ge .stand{border-radius:8px;padding:8px 10px;font-size:13px}.ge .gut{background:#e9f8f1;color:#065f46}.ge .warn{background:#fff4e0;color:#7c3f00}.ge .schlecht{background:#fdecec;color:#991b1b}
.ge ul{list-style:none;margin:0;padding:0;max-height:230px;overflow:auto;border:1px solid var(--rand,#d5dce6);border-radius:8px}.ge li{display:flex;border-top:1px solid var(--linie,#e8edf4)}.ge li:first-child{border:0}
.ge li button{border:0;border-radius:0;background:none;text-align:left;padding:7px 10px;font-size:13px}.ge li button:first-child{flex:1}.ge li .ok{color:var(--akzent,#2563eb)}
.ge-fuss{position:sticky;bottom:0;background:var(--weiss,#fff);border-top:1px solid var(--rand,#d5dce6);margin:auto -16px 0;padding:12px 16px;display:flex;flex-direction:column;gap:8px}.ge-fuss .haupt{padding:9px}
.ge-start{margin:auto;max-width:560px;padding:32px;display:flex;flex-direction:column;gap:18px}.ge-ab{border:2px dashed var(--rand,#b9c5d6);border-radius:12px;padding:44px 24px;text-align:center;display:flex;flex-direction:column;gap:12px;align-items:center}.ge-ab.drauf{border-color:var(--akzent,#2563eb);background:var(--akzent-hell,#eef3ff)}
.ge details summary{cursor:pointer;font-size:13px;font-weight:650}.ge .ebenen{max-height:170px;overflow:auto;margin-top:6px;display:grid;gap:3px}
</style>`;

export function oeffnen(cad) {
  const S = { plan: null, stand: null, geb: null, name: "", bytes: null, seite: 1, bild: null, sel: null, werkzeug: "waehlen", ok: new Set(), rueck: [], vor: [], hand: false, layer: null, ki: null, kiFrage: false, geschoss: { ...vorschlagGeschoss(cad) }, nord: "", punkte: [], fertig: null };
  const api = cad.holen || (async (pfad, m = "GET", body) => { const r = await fetch("/api" + pfad, { method: m, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.fehler || "Der Auftragsmanager antwortet nicht."); return d; });
  let el = null, aufraeumen = () => {};
  api("/cad-ki").then((k) => { S.kiBereit = !!k.bereit; if (el && S.plan) rand(); }).catch(() => { S.kiBereit = null; });
  start();

  // ---------- 1. Datei ----------
  function start(fehler = "") {
    aufraeumen();
    cad.seite(`${STIL}<div class="ge"><div class="ge-start"><div><h2>Grundriss einlesen</h2><p class="leise">Aus dem Plan entsteht das Gebäude mit Wänden, Fenstern, Türen und Räumen. Du prüfst es, bevor es übernommen wird.</p></div>
      ${fehler ? `<div class="stand schlecht" role="alert">${h(fehler)}</div>` : ""}
      <div class="ge-ab"><b>Datei hier ablegen</b><button class="haupt" data-wahl>Datei wählen</button><span class="leise">DWG, DXF, PDF oder ein Bild (PNG, JPG)</span><input type="file" accept="${DATEIARTEN}" hidden></div>
      <div class="reihe"><span class="leise">Beispiel ausprobieren:</span>${BEISPIELE.map(([d, n]) => `<button data-bsp="${d}">${n}</button>`).join("")}</div>
      ${S.plan ? `<div><button data-zurueck>Zurück zum geöffneten Plan</button></div>` : ""}</div></div>`, (w) => {
      el = w; const ab = w.querySelector(".ge-ab"), wahl = w.querySelector("input[type=file]");
      w.querySelector("[data-wahl]").onclick = () => wahl.click();
      wahl.onchange = () => wahl.files[0] && lesen(wahl.files[0]);
      ab.ondragover = (e) => { e.preventDefault(); ab.classList.add("drauf"); }; ab.ondragleave = () => ab.classList.remove("drauf");
      ab.ondrop = (e) => { e.preventDefault(); ab.classList.remove("drauf"); if (e.dataTransfer.files[0]) lesen(e.dataTransfer.files[0]); };
      const zur = w.querySelector("[data-zurueck]"); if (zur) zur.onclick = () => pruefen();
      for (const b of w.querySelectorAll("[data-bsp]")) b.onclick = async () => { try { const r = await fetch("/cad/beispiel/" + b.dataset.bsp); if (!r.ok) throw 0; lesen(new File([await r.arrayBuffer()], b.dataset.bsp)); } catch (e) { start("Das Beispiel konnte nicht geladen werden."); } };
    });
  }
  async function lesen(datei, seite = 1) {
    if (datei.size > 80e6) return start("Die Datei ist größer als 80 MB. Bitte nur das benötigte Geschoss speichern.");
    cad.seite(`${STIL}<div class="ge"><div class="ge-start"><p role="status">Lese „${h(datei.name)}“ …</p></div></div>`, (w) => { el = w; });
    await warten();
    try {
      const bytes = new Uint8Array(await datei.arrayBuffer());
      let plan = await planOeffnen(bytes.slice(), datei.name, { seite }), original = null; S.dpi = null;
      if (plan.bildNoetig) {
        const alt = plan, dpi = plan.doc ? scanDpi(plan) : null; S.dpi = dpi;
        original = plan.doc ? await seiteMalen(plan.doc, seite, dpi / 72) : await bildLaden(datei);
        plan = { ...planAusBild(original.getContext("2d").getImageData(0, 0, original.width, original.height), { dpi }), seiten: alt.seiten };
      } else if (plan.doc) original = plan.doc;
      Object.assign(S, { plan, voll: plan, original, datei, seite, name: datei.name, sel: null, ok: new Set(), rueck: [], vor: [], hand: false, layer: null, ki: null, kiFrage: false, faktor: null, punkte: [], fertig: null, werkzeug: "waehlen" });
      const g = geschossAusText([datei.name, ...plan.texte.map((t) => t.text)].join(" ")); if (g) { const da = geschosse().find((x) => x.kurz === g.kurz || x.name === g.name); S.geschoss = da ? { name: da.name, kurz: da.kurz, z: da.z, hoehe: null, ziel: da.id } : { ...g, hoehe: null }; }
      neuErkennen(); pruefen();
    } catch (e) { console.warn(e); start(e && e.constructor === Error ? e.message : "Diese Datei konnte nicht gelesen werden. Bitte neu exportieren und noch einmal versuchen."); }
  }
  // Mehrere Geschosse auf einem Blatt: Rahmen wählen (k in Planeinheiten) oder wieder das ganze Blatt
  function schneiden(k) {
    const neu = k ? ausschnitt(S.voll, k) : S.voll;
    if (k && neu.linien.length < 20) return cad.meldung("In diesem Rahmen ist kein Grundriss.");
    Object.assign(S, { plan: neu, werkzeug: "waehlen", punkte: [], fertig: null, rot: null, rahmenFrage: null });
    const g = k && geschossAusText(neu.texte.map((t) => t.text).join(" ")); S.geschoss = g ? { ...g, hoehe: null } : S.geschoss.ziel ? { ...vorschlagGeschoss(cad) } : S.geschoss;
    const da = geschosse().find((x) => x.kurz === S.geschoss.kurz); if (da && g) S.geschoss = { name: da.name, kurz: da.kurz, z: da.z, hoehe: null, ziel: da.id };
    neuErkennen(); sicht = null; leiste(); rand(); malen();
  }
  async function drehen() {
    const o = S.original, c = document.createElement("canvas"); c.width = o.height; c.height = o.width;
    const x = c.getContext("2d"); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(o, 0, 0);
    const plan = { ...planAusBild(x.getImageData(0, 0, c.width, c.height), { dpi: S.dpi }), seiten: S.voll.seiten };
    Object.assign(S, { plan, voll: plan, original: c, ki: null, punkte: [], fertig: null, werkzeug: "waehlen" }); neuErkennen(); sicht = null; leiste(); rand(); malen();
  }
  function neuErkennen() {
    const s = erkennen(S.plan, { faktor: S.faktor, wandLayer: S.layer });
    S.stand = s; S.m = s.m; S.geb = s.gebaeude; S.hand = false; S.rueck = []; S.vor = []; S.sel = null; S.ok = new Set();
    if (s.fehler && S.werkzeug !== "messen") { S.werkzeug = "messen"; S.punkte = []; }
  }

  // ---------- 2. Prüfen ----------
  let cv, ctx, sicht, ziehen = null, maus = null;
  function pruefen() {
    aufraeumen();
    cad.seite(`${STIL}<div class="ge"><div class="ge-bild"><canvas tabindex="0" aria-label="Eingelesener Grundriss"></canvas><div class="ge-leiste" role="toolbar">
      ${[["waehlen", "Auswählen"], ["wand", "Wand"], ["fenster", "Fenster"], ["tuer", "Tür"], ["messen", "Maß prüfen"], ["ausschnitt", "Ausschnitt"]].map(([k, n]) => `<button data-w="${k}">${n}</button>`).join("")}
      <button data-rueck title="Rückgängig (Strg+Z)">↶</button><button data-vor title="Wiederholen (Strg+Y)">↷</button><button data-alles title="Alles zeigen">⤢</button></div><div class="ge-tipp" role="status"></div></div><div class="ge-rand"></div></div>`, (w) => {
      el = w; cv = w.querySelector("canvas"); ctx = cv.getContext("2d"); sicht = null;
      for (const b of w.querySelectorAll("[data-w]")) b.onclick = () => werkzeug(b.dataset.w);
      w.querySelector("[data-rueck]").onclick = () => zurueck(); w.querySelector("[data-vor]").onclick = () => zurueck(true); w.querySelector("[data-alles]").onclick = () => { sicht = null; malen(); };
      const ro = new ResizeObserver(() => malen()); ro.observe(cv.parentElement); bedienung();
      aufraeumen = () => { ro.disconnect(); aufraeumen = () => {}; };
      rand(); werkzeug(S.werkzeug);
    });
  }
  function werkzeug(k) {
    if (!S.geb && !["messen", "waehlen", "ausschnitt"].includes(k)) return;
    S.werkzeug = k; S.punkte = []; if (k !== "waehlen") S.sel = null;
    leiste(); rand(); malen();
  }
  function leiste() {
    for (const b of el.querySelectorAll("[data-w]")) { b.classList.toggle("an", b.dataset.w === S.werkzeug); b.setAttribute("aria-pressed", b.dataset.w === S.werkzeug); b.disabled = !S.geb && !["messen", "waehlen", "ausschnitt"].includes(b.dataset.w); }
    el.querySelector("[data-rueck]").disabled = !S.rueck.length; el.querySelector("[data-vor]").disabled = !S.vor.length;
    el.querySelector(".ge-tipp").textContent = S.werkzeug === "messen" ? (S.punkte.length === 0 ? "Klick den Anfang einer Strecke an, deren Länge du kennst, zum Beispiel eine Außenwand." : S.punkte.length === 1 ? "Jetzt das Ende anklicken." : "Trag rechts die richtige Länge ein.")
      : S.werkzeug === "wand" ? (S.punkte.length ? "Ende der Wand anklicken. Esc bricht ab." : "Anfang der Wand anklicken. Die Enden rasten an vorhandenen Wänden ein.")
        : S.werkzeug === "fenster" ? "Wand anklicken, in die das Fenster gehört." : S.werkzeug === "tuer" ? "Wand anklicken, in die die Tür gehört." : S.werkzeug === "ausschnitt" ? "Mit gedrückter Maustaste einen Rahmen um das Geschoss ziehen." + (S.hand ? " Deine Korrekturen beginnen dann neu." : "") : "";
  }
  // Jede Korrektur: Stand merken, ändern, Räume neu bestimmen
  function aendern(fn, raeume = true) {
    S.rueck.push(klon(S.geb)); if (S.rueck.length > 60) S.rueck.shift(); S.vor = []; S.hand = true; S.fertig = null;
    fn(S.geb); if (raeume) S.geb = raeumeErgaenzen(S.geb, S.m, {});
    leiste(); rand(); malen();
  }
  function zurueck(vor = false) { const von = vor ? S.vor : S.rueck, nach = vor ? S.rueck : S.vor; if (!von.length) return; nach.push(klon(S.geb)); S.geb = von.pop(); if (S.sel && !finde(S.sel)) S.sel = null; S.fertig = null; leiste(); rand(); malen(); }
  const finde = (s) => s && S.geb && (S.geb[{ wand: "waende", oeffnung: "oeffnungen", raum: "raeume" }[s.art]] || []).find((x) => x.id === s.id);
  const offen = () => pruefliste({ massstab: S.stand.massstab, gebaeude: S.geb }).filter((x) => !S.ok.has(schluessel(x)));
  const allein = (x) => { const w = x.art === "wand" && x.text === FREI && finde(x); return !!w && abstand(w.a, w.b) < 1.6; }; // lange Stücke können Außenwände eines noch offenen Raums sein
  const schluessel = (x) => [x.art, x.id || "", x.text].join("|");

  function rand() {
    const r = el && el.querySelector(".ge-rand"); if (!r) return;
    const ms = S.stand.massstab, g = S.geb, l = offen(), oben = r.scrollTop, scan = S.plan.quelle === "scan", n = (art) => g.oeffnungen.filter((o) => (art === "fenster") === (o.art === "fenster")).length;
    const inhalt = g && g.waende.length, dwg = S.plan.quelle === "dwg";
    r.innerHTML = `<div class="reihe" style="justify-content:space-between"><h2 style="overflow-wrap:anywhere">${h(S.name)}</h2><button data-neu>Andere Datei</button></div>
      ${S.plan.seiten > 1 ? `<label>Seite <select data-seite>${Array.from({ length: S.plan.seiten }, (_, i) => `<option${i + 1 === S.seite ? " selected" : ""}>${i + 1}</option>`).join("")}</select></label>` : ""}
      ${(S.plan.fehlt || []).length ? `<div class="stand warn">Diese Datei verweist auf „${h(S.plan.fehlt.slice(0, 3).join("“, „"))}“, der Inhalt steckt aber nicht darin. Fehlt der Grundriss, öffne stattdessen diese Datei.</div>` : ""}
      ${scan ? `<div class="reihe"><button data-drehen>Bild um 90° drehen</button></div>` : ""}
      ${S.plan.ausschnitt ? `<div class="reihe"><span class="leise">Nur ein Ausschnitt</span><button data-ganz>Ganzes Blatt</button></div>` : ""}
      ${(S.plan.hinweise || []).map((t) => `<p class="leise">${h(t)}</p>`).join("")}
      <section><h3>Maßstab</h3><div class="stand ${ms.sicher ? "gut" : ms.faktor ? "warn" : "schlecht"}">${h(ms.faktor ? ms.text : S.stand.fehler)}</div>
        ${S.werkzeug === "messen" && S.punkte.length === 2 ? `<form data-mass class="reihe" style="margin-top:8px;flex-wrap:nowrap"><label style="flex:1">Richtige Länge in Metern<input name="m" inputmode="decimal" autocomplete="off" value="${ms.faktor ? de(abstand(...S.punkte) * ms.faktor, 3) : ""}"></label><button class="haupt" style="align-self:end">Setzen</button></form>`
          : S.plan.papier ? `<label class="reihe" style="margin-top:8px;flex-wrap:nowrap"><span style="white-space:nowrap">Gedruckt in</span> <select data-nenner><option value="">automatisch</option>${MASSSTAEBE.map((x) => `<option value="${x}"${S.faktor && Math.abs(S.faktor / S.plan.papier / x - 1) < 1e-6 ? " selected" : ""}>1:${x}</option>`).join("")}</select></label>`
            : dwg ? `<label class="reihe" style="margin-top:8px;flex-wrap:nowrap"><span style="white-space:nowrap">Gezeichnet in</span> <select data-einheit>${[["", "automatisch"], [0.001, "Millimeter"], [0.01, "Zentimeter"], [1, "Meter"]].map(([v, t]) => `<option value="${v}"${S.faktor === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>` : ""}</section>
      ${g ? `<section><h3>Erkannt</h3><p>${[[g.raeume.length, "Raum", "Räume"], [g.waende.length, "Wand", "Wände"], [n("fenster"), "Fenster", "Fenster"], [n("tuer"), "Tür", "Türen"]].map(([z, a, b]) => `${z} ${z === 1 ? a : b}`).join(", ")}</p></section>` : ""}
      ${auswahl()}
      ${kiTeil(scan)}
      ${g ? `<section><h3>${l.length ? `Bitte prüfen (${l.length})` : "Geprüft"}</h3>${l.length ? `<ul>${l.some(allein) && l.filter(allein).length > 3 ? `<li><button data-ersteswand>${l.filter(allein).length} kurze Wandstücke ohne Raum, meist Treppe oder Möbel</button><button class="ok" data-stuecke title="Alle auf einmal löschen, lässt sich rückgängig machen">Löschen</button></li>` : ""}${l.map((x, i) => l.filter(allein).length > 3 && allein(x) ? "" : `<li><button data-zeig="${i}">${h(x.text)}</button>${x.stufe === "fehler" ? "" : `<button class="ok" data-ok="${i}" title="Stimmt so, Hinweis ausblenden">Passt</button>`}</li>`).join("")}</ul>` : `<div class="stand gut">Keine offenen Stellen.</div>`}</section>` : ""}
      ${S.plan.layer.length > 1 ? `<details ${S.layerOffen ? "open" : ""} data-ebenen><summary>Ebenen mit Wänden wählen</summary><p class="leise">Nur nötig, wenn zu viel oder zu wenig als Wand erkannt wurde.</p><div class="ebenen">${S.plan.layer.map((x, i) => `<label class="haken"><input type="checkbox" data-ebene="${i}"${S.layer && S.layer.includes(x.name) ? " checked" : ""}>${h(x.name || "ohne Ebene")} <span class="leise">${x.anzahl}</span></label>`).join("")}</div>${S.hand ? `<p class="leise">Beim Umstellen gehen deine Korrekturen verloren.</p>` : ""}</details>` : ""}
      ${inhalt ? `<section><h3>Geschoss</h3><div style="display:grid;gap:8px">${zielwahl()}<div class="paar"><label>Name<input data-g="name" value="${h(S.geschoss.name)}"></label><label>Kürzel<input data-g="kurz" value="${h(S.geschoss.kurz)}" maxlength="6"></label></div>
        <div class="paar"><label>Fußboden bei (m)<input data-g="z" inputmode="decimal" value="${de(S.geschoss.z)}"></label><label>Raumhöhe (m)<input data-g="hoehe" inputmode="decimal" placeholder="${de(planHoehe())}" value="${S.geschoss.hoehe ? de(S.geschoss.hoehe) : ""}"></label></div></div></section>
      <details data-mehr ${S.mehrOffen ? "open" : ""}><summary>Speichern oder an die Heizlast geben</summary><div style="display:grid;gap:10px;margin-top:8px"><div class="reihe"><button data-aus="dwg">Als DWG</button><button data-aus="dxf">Als DXF</button><button data-aus="ifc">Als IFC</button></div>
        <label>Norden im Plan liegt<select data-nord>${[["", "nicht bekannt"], [0, "oben"], [-45, "oben rechts"], [-90, "rechts"], [-135, "unten rechts"], [180, "unten"], [135, "unten links"], [90, "links"], [45, "oben links"]].map(([v, t]) => `<option value="${v}"${String(v) === String(S.nord) ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <div><button data-heizlast${g.raeume.length ? "" : " disabled"}>Als neues Heizlast-Projekt anlegen</button></div><p data-meldung class="leise" role="status">${h(S.meldung || "")}</p></div></details>
      <div class="ge-fuss">${S.rot ? `<div class="stand schlecht" role="alert">${h(S.rot)}</div>` : S.fertig ? `<div class="stand gut" role="status">${h(S.fertig)}</div>` : !ms.sicher ? `<p class="leise">Der Maßstab ist noch nicht sicher. Prüf ihn mit „Maß prüfen“, sonst stimmen alle Längen nicht.</p>` : ""}<button class="haupt" data-rein${S.laeuft ? " disabled" : ""}>${S.laeuft ? "Übernehme …" : S.fertig ? "Noch einmal übernehmen" : "In den Plan übernehmen"}</button></div>` : ""}`;
    r.scrollTop = oben; binden(r, l);
  }
  const planHoehe = () => { const w = S.geb.raeume.map((r) => r.hoehe).filter(Boolean); return w.length ? Math.max(...w) : STANDARD.raumhoehe; };
  const geschosse = () => (cad.projekt && cad.projekt.geschosse) || [];
  function zielwahl() { const l = geschosse(); return l.length ? `<label>Übernehmen als<select data-ziel><option value="">neues Geschoss</option>${l.map((g) => `<option value="${h(g.id)}"${S.geschoss.ziel === g.id ? " selected" : ""}>${h(g.name)} ersetzen</option>`).join("")}</select></label>` : ""; }
  function auswahl() {
    const x = finde(S.sel); if (!x) return "";
    const kopf = (t) => `<h3>${t}</h3>${x.unsicher ? `<div class="stand warn" style="margin-bottom:8px">${h(x.unsicher)}</div>` : ""}`, feld = (n, t, w, s = 3) => `<label>${t}<input data-f="${n}" inputmode="decimal" value="${w == null ? "" : de(w, s)}"></label>`;
    if (S.sel.art === "wand") return `<section>${kopf("Wand")}<div class="paar">${feld("dicke", "Dicke (m)", x.dicke)}<label>Länge der Achse<input value="${de(abstand(x.a, x.b), 2)} m" disabled></label></div><p class="leise" style="margin:6px 0">Endpunkte lassen sich im Plan ziehen.</p><button data-weg>Wand löschen</button></section>`;
    if (S.sel.art === "oeffnung") return `<section>${kopf("Öffnung")}<div style="display:grid;gap:8px"><label>Art<select data-f="art">${[["fenster", "Fenster"], ["tuer", "Tür"], ["durchgang", "Offener Durchgang"]].map(([v, t]) => `<option value="${v}"${x.art === v ? " selected" : ""}>${t}</option>`).join("")}</select></label><div class="paar">${feld("breite", "Breite (m)", x.breite)}${feld("hoehe", "Höhe (m)", x.hoehe)}</div>${x.art === "fenster" ? feld("bruestung", "Brüstung (m)", x.bruestung, 2) : ""}${x.hoehe_angenommen ? `<p class="leise">Die Höhe steht nicht im Plan, angesetzt ist ein üblicher Wert.</p>` : ""}<div><button data-weg>Löschen</button></div></div></section>`;
    return `<section>${kopf("Raum")}<div style="display:grid;gap:8px"><label>Name<input data-f="name" value="${h(x.name)}"></label><div class="paar"><label>Nutzung<select data-f="nutzung">${Object.entries(NUTZUNGEN).map(([v, t]) => `<option value="${v}"${x.nutzung === v ? " selected" : ""}>${t}</option>`).join("")}</select></label><label>Höhe (m)<input data-f="hoehe" inputmode="decimal" placeholder="wie Geschoss" value="${x.hoehe ? de(x.hoehe) : ""}"></label></div><label class="haken"><input type="checkbox" data-f="beheizt"${x.beheizt ? " checked" : ""}>beheizt</label><p class="leise">${de(x.flaeche)} m² gemessen${x.flaeche_plan ? `, ${de(x.flaeche_plan)} m² im Plan` : ""}</p></div></section>`;
  }
  function kiTeil(scan) {
    if (S.plan.quelle === "dwg") return ""; // DWG: Texte sind schon da
    const fehlt = scan || !S.plan.texte.length;
    if (S.ki === "laeuft") return `<section><h3>KI-Hilfe</h3><div class="stand warn" role="status">Claude liest den Plan ab. Das dauert meist unter zwei Minuten …</div></section>`;
    const text = S.kiFehler ? `<div class="stand schlecht" style="margin-bottom:8px">${h(S.kiFehler)}</div>` : S.ki ? `<div class="stand gut" style="margin-bottom:8px">${h(S.ki)}</div>` : "";
    if (!fehlt && !text) return "";
    if (S.kiBereit !== true) return `<section><h3>KI-Hilfe</h3>${text}<p class="leise">${S.kiBereit === false ? "Es ist noch kein Claude-Schlüssel hinterlegt. Raumnamen bitte von Hand eintragen: Raum anklicken und Namen schreiben." : "Der Auftragsmanager ist gerade nicht erreichbar. Raumnamen bitte von Hand eintragen."}</p></section>`;
    return `<section><h3>KI-Hilfe</h3>${text}<p class="leise" style="margin-bottom:6px">Claude liest Raumnamen, Flächen, Maße und Fensterhöhen aus dem Bild. Der Plan wird dafür an Anthropic geschickt.</p>${S.kiFrage ? `<p style="margin-bottom:6px">Deine Korrekturen gehen dabei verloren.</p>` : ""}<button data-ki>${S.kiFrage ? "Trotzdem ablesen" : S.ki ? "Noch einmal ablesen" : "Mit KI ablesen"}</button></section>`;
  }
  function binden(r, l) {
    const $ = (s) => r.querySelector(s), auf = (s, ev, fn) => { for (const x of r.querySelectorAll(s)) x[ev] = (e) => fn(x, e); };
    auf("[data-neu]", "onclick", () => start()); auf("[data-seite]", "onchange", (x) => lesen(S.datei, Number(x.value)));
    auf("[data-nenner]", "onchange", (x) => massstab(x.value ? Number(x.value) * S.plan.papier : null)); auf("[data-einheit]", "onchange", (x) => massstab(x.value ? Number(x.value) : null));
    auf("[data-mass]", "onsubmit", (x, e) => { e.preventDefault(); const m = zahl(x.m.value), d = abstand(...S.punkte); if (!(m > 0.05 && m < 500) || !(d > 0)) { x.m.setCustomValidity("Bitte eine Länge in Metern eintragen, zum Beispiel 11,24"); x.m.reportValidity(); x.m.oninput = () => x.m.setCustomValidity(""); return; } S.werkzeug = "waehlen"; massstab(m / d); });
    auf("[data-zeig]", "onclick", (x) => { const e = l[x.dataset.zeig]; if (e.art === "massstab") return werkzeug("messen"); S.sel = e.id ? { art: e.art, id: e.id } : null; S.werkzeug = "waehlen"; if (e.x != null) hinzoomen(e); leiste(); rand(); malen(); });
    auf("[data-ersteswand]", "onclick", () => { const e = l.find(allein); S.sel = { art: "wand", id: e.id }; S.werkzeug = "waehlen"; hinzoomen(e); leiste(); rand(); malen(); });
    auf("[data-stuecke]", "onclick", () => { const weg = new Set(l.filter(allein).map((x) => x.id)); S.sel = null; aendern((g) => { g.waende = g.waende.filter((w) => !weg.has(w.id)); g.oeffnungen = g.oeffnungen.filter((o) => !weg.has(o.wand)); }); });
    auf("[data-ok]", "onclick", (x) => { S.ok.add(schluessel(l[x.dataset.ok])); rand(); malen(); });
    auf("[data-ebenen]", "ontoggle", (x) => { S.layerOffen = x.open; }); auf("[data-mehr]", "ontoggle", (x) => { S.mehrOffen = x.open; });
    auf("[data-ebene]", "onchange", () => { const n = [...r.querySelectorAll("[data-ebene]:checked")].map((x) => S.plan.layer[x.dataset.ebene].name); S.layer = n.length ? n : null; neuErkennen(); leiste(); rand(); malen(); });
    auf("[data-drehen]", "onclick", () => { if (S.hand && !S.drehFrage) { S.drehFrage = true; cad.meldung("Deine Korrekturen gehen beim Drehen verloren. Zum Drehen noch einmal klicken."); return; } S.drehFrage = false; drehen(); }); auf("[data-ganz]", "onclick", () => schneiden(null));
    auf("[data-g]", "onchange", (x) => { const k = x.dataset.g; if (k === "z" || k === "hoehe") { const z = zahl(x.value); S.geschoss[k] = k === "z" ? z ?? 0 : z > 1.5 && z < 15 ? z : null; } else S.geschoss[k] = x.value.trim() || S.geschoss[k]; S.fertig = null; rand(); });
    auf("[data-ziel]", "onchange", (x) => { const g = geschosse().find((y) => y.id === x.value); S.geschoss = g ? { name: g.name, kurz: g.kurz, z: g.z, hoehe: g.hoehe, ziel: g.id } : { ...vorschlagGeschoss(cad) }; rand(); });
    auf("[data-nord]", "onchange", (x) => { S.nord = x.value; });
    auf("[data-f]", "onchange", (x) => feldSetzen(x)); auf("[data-weg]", "onclick", () => loeschen()); auf("[data-ki]", "onclick", () => kiLesen());
    auf("[data-aus]", "onclick", (x) => ausgeben(x.dataset.aus)); auf("[data-heizlast]", "onclick", () => heizlast()); auf("[data-rein]", "onclick", () => uebernehmen());
    const m = $("[data-mass] input"); if (m) { m.focus(); m.select(); }
  }
  function massstab(f) {
    const alt = S.stand.massstab.faktor;
    if (f && alt && S.hand) { // Korrekturen behalten
      const q = f / alt, u = S.m.ursprung; S.geb = skalieren(S.geb, q); S.faktor = f; S.rueck = []; S.vor = [];
      const neu = erkennen(S.plan, { faktor: f, wandLayer: S.layer }); S.stand = neu; S.m = neu.m; S.m.ursprung = u; S.geb = raeumeErgaenzen(S.geb, S.m, {});
    } else { S.faktor = f; neuErkennen(); }
    if (S.stand.fehler) S.werkzeug = "messen"; else if (S.werkzeug === "messen") S.werkzeug = "waehlen";
    S.punkte = []; sicht = null; leiste(); rand(); malen();
  }
  function feldSetzen(x) {
    const k = x.dataset.f, s = S.sel, grenzen = { dicke: [0.05, 1.2], breite: [0.2, 12], hoehe: s.art === "raum" ? [1.5, 15] : [0.2, 6], bruestung: [0, 3] }[k];
    let v = k === "beheizt" ? x.checked : x.value;
    if (grenzen) { v = x.value.trim() === "" && s.art === "raum" ? null : zahl(x.value); if (v !== null ? v < grenzen[0] || v > grenzen[1] : s.art !== "raum") { rand(); return cad.meldung(`Bitte einen Wert zwischen ${de(grenzen[0])} und ${de(grenzen[1])} m eintragen.`); } }
    if (k === "name") { v = v.trim().slice(0, 60); if (!v) return rand(); }
    aendern(() => {
      const e = finde(s); e[k] = v; e.hand = true; e.unsicher = null;
      if (k === "name") { e.name_fehlt = false; e.nutzung = nutzungAusName(v); e.beheizt = beheiztAusName(v); }
      if (k === "hoehe" && s.art === "oeffnung") e.hoehe_angenommen = false;
      if (k === "art") Object.assign(e, v === "fenster" ? { bruestung: STANDARD.bruestung, hoehe: STANDARD.fensterhoehe } : { bruestung: 0, hoehe: STANDARD.tuerhoehe });
    });
  }
  function loeschen() { const s = S.sel; if (!s || s.art === "raum") return; S.sel = null; aendern((g) => { if (s.art === "wand") { g.waende = g.waende.filter((w) => w.id !== s.id); g.oeffnungen = g.oeffnungen.filter((o) => o.wand !== s.id); } else g.oeffnungen = g.oeffnungen.filter((o) => o.id !== s.id); }); }

  // ---------- Zeichnen ----------
  // Vor dem ersten Maßstab wird in Planeinheiten gezeichnet (S.m fehlt noch)
  const bild = () => S.m || S.plan;
  function malen() {
    if (!cv || !cv.isConnected) return;
    const b = cv.parentElement.clientWidth, ho = cv.parentElement.clientHeight, dpr = window.devicePixelRatio || 1; if (!b || !ho) return;
    if (cv.width !== Math.round(b * dpr) || cv.height !== Math.round(ho * dpr)) { cv.width = Math.round(b * dpr); cv.height = Math.round(ho * dpr); }
    const p = bild(); if (S.pfadVon !== p) pfade(p);
    if (!sicht) { const g = S.geb && S.geb.waende.length ? grenzen(S.geb.waende.flatMap(wandUmriss)) : S.pfadGrenzen, rx = (g.x2 - g.x1) * 0.12 + 1e-6, z = Math.min(b / (g.x2 - g.x1 + 2 * rx), (ho - 70) / (g.y2 - g.y1 + rx)); sicht = { z, x: (g.x1 + g.x2) / 2 - b / 2 / z, y: (g.y1 + g.y2) / 2 + (ho / 2 + 25) / z }; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
    const z = sicht.z * dpr; ctx.setTransform(z, 0, 0, -z, -sicht.x * z, sicht.y * z);
    const px = 1 / sicht.z;
    if (S.scanBild) { ctx.save(); const r = p.raster; ctx.translate(r.x0, r.y0 + r.h * r.je); ctx.scale(r.je, -r.je); ctx.globalAlpha = 0.6; ctx.drawImage(S.scanBild, 0, 0); ctx.restore(); }
    else { ctx.lineWidth = px * 0.8; ctx.strokeStyle = "#8b98aa"; ctx.stroke(S.pfad); }
    const g = S.geb;
    if (!g) texte(p, px);
    else {
      const unsicher = new Set(offen().map((x) => x.art + x.id));
      const flaeche = (poly, f, s, lw = 1) => { ctx.beginPath(); poly.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.closePath(); if (f) { ctx.fillStyle = f; ctx.fill(); } if (s) { ctx.strokeStyle = s; ctx.lineWidth = px * lw; ctx.stroke(); } };
      const ist = (a, x) => S.sel && S.sel.art === a && S.sel.id === x.id;
      for (const r of g.raeume) flaeche(r.polygon, ist("raum", r) ? "rgba(37,99,235,.28)" : unsicher.has("raum" + r.id) ? "rgba(245,158,11,.22)" : "rgba(37,99,235,.09)");
      // Wände gleicher Farbe in einem Zug, Hausecken ausgefüllt
      const ecke = (w, q) => { const x = g.waende.find((y) => y !== w && (abstand(y.a, q) < 0.06 || abstand(y.b, q) < 0.06)); return x ? x.dicke / 2 : 0; };
      const farbe = (w) => (ist("wand", w) ? "#5b87ee" : unsicher.has("wand" + w.id) ? "#e2a048" : "#858d99");
      for (const f of ["#858d99", "#e2a048", "#5b87ee"]) {
        ctx.beginPath();
        for (const w of g.waende) { if (farbe(w) !== f) continue; const [c, s] = wandRichtung(w), e1 = ecke(w, w.a), e2 = ecke(w, w.b); wandUmriss({ ...w, a: [w.a[0] - c * e1, w.a[1] - s * e1], b: [w.b[0] + c * e2, w.b[1] + s * e2] }).forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.closePath(); }
        ctx.fillStyle = f; ctx.fill();
      }
      for (const o of g.oeffnungen) { const w = g.waende.find((x) => x.id === o.wand); if (!w) continue; const u = oeffUmriss(w, o); flaeche(u, "#fff"); flaeche(u, o.art === "fenster" ? "rgba(14,165,233,.45)" : "rgba(180,83,9,.3)", ist("oeffnung", o) ? "#2563eb" : unsicher.has("oeffnung" + o.id) ? "#d97706" : o.art === "fenster" ? "#0284c7" : "#92400e", ist("oeffnung", o) || unsicher.has("oeffnung" + o.id) ? 3 : 1); }
      const sw = finde(S.sel); if (S.sel && S.sel.art === "wand" && sw) for (const q of [sw.a, sw.b]) { ctx.beginPath(); ctx.arc(q[0], q[1], 6 * px, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 2 * px; ctx.stroke(); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const r of g.raeume) {
        const q = innenpunkt(r.polygon), [x, y] = zuBild(q), k = grenzen(r.polygon); if ((k.x2 - k.x1) * sicht.z < 46) continue;
        const t = [r.name, `${de(r.flaeche)} m²`]; ctx.font = "600 13px system-ui,sans-serif"; const br = Math.max(...t.map((s) => ctx.measureText(s).width)) + 12;
        ctx.fillStyle = "rgba(255,255,255,.88)"; ctx.fillRect(x - br / 2, y - 18, br, 36); ctx.fillStyle = r.name_fehlt ? "#b45309" : "#0f172a"; ctx.fillText(t[0], x, y - 8); ctx.font = "12px system-ui,sans-serif"; ctx.fillStyle = "#475569"; ctx.fillText(t[1], x, y + 9);
      }
    }
    if (ziehen && ziehen.bis) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = "rgba(37,99,235,.08)"; ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 2; const k = [ziehen.x, ziehen.y, ziehen.bis[0] - ziehen.x, ziehen.bis[1] - ziehen.y]; ctx.fillRect(...k); ctx.strokeRect(...k); }
    // laufendes Werkzeug
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const pk = S.punkte.map((q) => zuBild(S.werkzeug === "messen" ? ausPlan(q) : q));
    if (pk.length) { const e = pk[1] || (maus && zuBild(maus)); ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 2; if (e) { ctx.beginPath(); ctx.moveTo(...pk[0]); ctx.lineTo(...e); ctx.stroke(); const l = S.werkzeug === "wand" && maus && abstand(S.punkte[0], maus); if (l) { ctx.fillStyle = "#dc2626"; ctx.font = "600 13px system-ui"; ctx.fillText(de(l) + " m", (pk[0][0] + e[0]) / 2, (pk[0][1] + e[1]) / 2 - 12); } } }
    for (const q of [...pk, ...(S.werkzeug !== "waehlen" && maus && maus.fang ? [zuBild(maus)] : [])]) { ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, 7); ctx.fillStyle = "#dc2626"; ctx.fill(); }
  }
  function texte(p, px) { ctx.fillStyle = "#64748b"; for (const t of p.texte.slice(0, 3000)) { if (t.h < 5 * px) continue; ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.winkel || 0); ctx.scale(1, -1); ctx.font = `${t.h}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(t.text, 0, 0); ctx.restore(); } }
  function pfade(p) {
    S.pfadVon = p; S.pfad = new Path2D(); for (const l of p.linien) { S.pfad.moveTo(...l.a); S.pfad.lineTo(...l.b); }
    for (const b of p.boegen) { S.pfad.moveTo(b.m[0] + b.r * Math.cos(b.w1), b.m[1] + b.r * Math.sin(b.w1)); S.pfad.arc(b.m[0], b.m[1], b.r, b.w1, b.w2); }
    S.pfadGrenzen = grenzen(p.linien.length ? p.linien.flatMap((l) => [l.a, l.b]) : [[0, 0], [p.breite || 1, p.hoehe || 1]]);
    if (p.raster && S.scanVon !== p.raster.grau) { S.scanVon = p.raster.grau; S.scanBild = grauBild(p.raster); } else if (!p.raster) { S.scanBild = null; S.scanVon = null; }
  }
  const zuBild = (p) => [(p[0] - sicht.x) * sicht.z, (sicht.y - p[1]) * sicht.z], ausBild = (x, y) => [sicht.x + x / sicht.z, sicht.y - y / sicht.z];
  const zuPlan = (p) => (S.m ? [p[0] / S.m.faktor + S.m.ursprung[0], p[1] / S.m.faktor + S.m.ursprung[1]] : p), ausPlan = (p) => (S.m ? [(p[0] - S.m.ursprung[0]) * S.m.faktor, (p[1] - S.m.ursprung[1]) * S.m.faktor] : p);
  const oeffUmriss = (w, o) => { const [c, s] = wandRichtung(w), q = (u) => [w.a[0] + c * u, w.a[1] + s * u]; return wandUmriss({ a: q(o.abstand - o.breite / 2), b: q(o.abstand + o.breite / 2), dicke: w.dicke }); };
  function hinzoomen(e) { const b = cv.parentElement.clientWidth, ho = cv.parentElement.clientHeight, z = Math.max(sicht.z, b / 9); sicht = { z, x: e.x - b / 2 / z, y: e.y + ho / 2 / z }; }

  // ---------- Bedienung ----------
  function fangen(p, taste) { // Planpunkt einrasten: Wandenden, Wandachsen, Strichenden
    const tol = 11 / sicht.z; let best = null; const nimm = (q, d, mehr = 0) => { if (d < tol && (!best || d + mehr < best.d)) best = { q, d: d + mehr }; };
    if (S.werkzeug === "messen") { for (const l of bild().linien) for (const q of [l.a, l.b]) nimm(q, abstand(q, p)); }
    else {
      for (const w of S.geb.waende) { if (S.sel && S.sel.art === "wand" && S.sel.id === w.id) continue; for (const q of [w.a, w.b]) nimm(q, abstand(q, p)); const [c, s] = wandRichtung(w), u = (p[0] - w.a[0]) * c + (p[1] - w.a[1]) * s; if (u > 0 && u < abstand(w.a, w.b)) nimm([w.a[0] + c * u, w.a[1] + s * u], abstandStrecke(p, w.a, w.b), tol / 3); }
    }
    const r = best ? [...best.q] : [...p]; r.fang = !!best;
    const von = ziehen && ziehen.fest ? ziehen.fest : S.werkzeug === "wand" && S.punkte[0]; // gerade halten, Umschalt = frei
    if (von && !taste) { const dx = Math.abs(r[0] - von[0]), dy = Math.abs(r[1] - von[1]); if (dx < dy * 0.09) r[0] = von[0]; else if (dy < dx * 0.09) r[1] = von[1]; }
    return r;
  }
  function treffer(p) {
    const tol = 5 / sicht.z;
    for (const o of S.geb.oeffnungen) { const w = S.geb.waende.find((x) => x.id === o.wand); if (w && punktInPoly(p[0], p[1], oeffUmriss({ ...w, dicke: w.dicke + tol }, o))) return { art: "oeffnung", id: o.id }; }
    const w = S.geb.waende.find((x) => abstandStrecke(p, x.a, x.b) < x.dicke / 2 + tol); if (w) return { art: "wand", id: w.id };
    const r = S.geb.raeume.find((x) => punktInPoly(p[0], p[1], x.polygon)); return r ? { art: "raum", id: r.id } : null;
  }
  function bedienung() {
    const lage = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.onwheel = (e) => { e.preventDefault(); const [x, y] = lage(e), p = ausBild(x, y), z = sicht.z * Math.exp(-e.deltaY * 0.0015); sicht = { z, x: p[0] - x / z, y: p[1] + y / z }; malen(); };
    cv.oncontextmenu = (e) => e.preventDefault();
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId); cv.focus(); const [x, y] = lage(e), p = ausBild(x, y); ziehen = { x, y, sx: sicht.x, sy: sicht.y, art: S.werkzeug === "ausschnitt" && !e.button ? "rahmen" : "sicht", p };
      if (e.button || S.werkzeug !== "waehlen" || !S.geb) return;
      const s = finde(S.sel);
      if (s && S.sel.art === "wand") for (const k of ["a", "b"]) if (abstand(s[k], p) < 10 / sicht.z) ziehen = { ...ziehen, art: "ende", k, fest: s[k === "a" ? "b" : "a"], vorher: klon(S.geb) };
      if (s && S.sel.art === "oeffnung") { const t = treffer(p); if (t && t.id === s.id) ziehen = { ...ziehen, art: "oeffnung", von: s.abstand, p, vorher: klon(S.geb) }; }
    };
    cv.onpointermove = (e) => {
      const [x, y] = lage(e);
      if (ziehen && (Math.hypot(x - ziehen.x, y - ziehen.y) > 4 || ziehen.weit)) {
        ziehen.weit = true;
        if (ziehen.art === "rahmen") ziehen.bis = [x, y];
        else if (ziehen.art === "sicht") { sicht.x = ziehen.sx - (x - ziehen.x) / sicht.z; sicht.y = ziehen.sy + (y - ziehen.y) / sicht.z; }
        else { const o = finde(S.sel), p = ausBild(x, y); if (ziehen.art === "ende") o[ziehen.k] = [...fangen(p, e.shiftKey)].map((v) => runden(v)); else { const w = S.geb.waende.find((q) => q.id === o.wand), [c, s] = wandRichtung(w), l = abstand(w.a, w.b); o.abstand = runden(Math.max(o.breite / 2, Math.min(l - o.breite / 2, ziehen.von + (p[0] - ziehen.p[0]) * c + (p[1] - ziehen.p[1]) * s))); } }
        return malen();
      }
      if (S.werkzeug !== "waehlen" && (S.geb || S.werkzeug === "messen")) { maus = fangen(ausBild(x, y), e.shiftKey); malen(); }
      else { maus = null; const s = finde(S.sel), p = ausBild(x, y); cv.style.cursor = s && S.sel.art === "wand" && [s.a, s.b].some((q) => abstand(q, p) < 10 / sicht.z) ? "move" : S.geb && treffer(p) ? "pointer" : "grab"; return; }
      cv.style.cursor = "crosshair";
    };
    cv.onpointerup = (e) => {
      const z = ziehen; ziehen = null; if (!z) return;
      if (z.weit && z.art === "rahmen") { const q = zuPlan(z.p), t = zuPlan(ausBild(...lage(e))); return schneiden({ x1: Math.min(q[0], t[0]), y1: Math.min(q[1], t[1]), x2: Math.max(q[0], t[0]), y2: Math.max(q[1], t[1]) }); }
      if (z.weit) { if (z.art !== "sicht") { const neu = S.geb; S.geb = z.vorher; aendern(() => { S.geb = neu; const o = finde(S.sel); o.hand = true; o.unsicher = null; if (z.art === "ende") oeffnungenHalten(o, z); }); } return; }
      if (e.button) return;
      const [x, y] = lage(e); klick(ausBild(x, y), e.shiftKey);
    };
    cv.onkeydown = (e) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) { e.preventDefault(); return zurueck(k === "y" || e.shiftKey); }
      if (k === "escape") { if (S.punkte.length) { S.punkte = []; leiste(); rand(); malen(); } else { S.sel = null; werkzeug("waehlen"); } }
      if ((k === "delete" || k === "backspace") && S.sel) { e.preventDefault(); loeschen(); }
    };
  }
  // Wandanfang verschoben: Öffnungen bleiben an ihrer Stelle im Plan
  function oeffnungenHalten(w, z) { if (z.k !== "a") return; const alt = z.vorher.waende.find((x) => x.id === w.id), [c, s] = wandRichtung(w), d = (alt.a[0] - w.a[0]) * c + (alt.a[1] - w.a[1]) * s; for (const o of S.geb.oeffnungen) if (o.wand === w.id) o.abstand = runden(o.abstand + d); }
  const freieId = (l, p) => { let i = l.length + 1; while (l.some((x) => x.id === p + i)) i++; return p + i; };
  function klick(p, frei) {
    if (S.werkzeug === "messen") { const q = fangen(p, true); if (S.punkte.length === 2) S.punkte = []; S.punkte.push(zuPlan([q[0], q[1]])); leiste(); rand(); return malen(); }
    if (!S.geb) return;
    if (S.werkzeug === "wand") {
      const q = [...fangen(p, frei)].map((v) => runden(v));
      if (!S.punkte.length) { S.punkte = [q]; leiste(); return malen(); }
      const a = S.punkte[0]; if (abstand(a, q) < 0.1) return; S.punkte = [];
      const id = freieId(S.geb.waende, "w"), innen = S.geb.waende.filter((w) => w.art === "innen").map((w) => w.dicke).sort((x, y) => x - y);
      aendern((g) => g.waende.push({ id, a, b: q, dicke: innen[innen.length >> 1] || 0.115, hoehe: STANDARD.raumhoehe, art: "innen", unsicher: null, hand: true })); S.sel = { art: "wand", id }; S.werkzeug = "waehlen"; leiste(); rand(); return malen();
    }
    if (S.werkzeug === "fenster" || S.werkzeug === "tuer") {
      const w = S.geb.waende.find((x) => abstandStrecke(p, x.a, x.b) < x.dicke / 2 + 8 / sicht.z); if (!w) return cad.meldung("Bitte direkt auf eine Wand klicken.");
      const [c, s] = wandRichtung(w), l = abstand(w.a, w.b), f = S.werkzeug === "fenster", breite = Math.min(f ? 1.01 : 0.885, l * 0.8), id = freieId(S.geb.oeffnungen, "o");
      const u = Math.max(breite / 2, Math.min(l - breite / 2, (p[0] - w.a[0]) * c + (p[1] - w.a[1]) * s));
      if (S.geb.oeffnungen.some((o) => o.wand === w.id && Math.abs(o.abstand - u) < (o.breite + breite) / 2)) return cad.meldung("Hier ist schon eine Öffnung.");
      aendern((g) => g.oeffnungen.push({ id, wand: w.id, art: S.werkzeug, abstand: runden(u), breite: runden(breite), hoehe: f ? STANDARD.fensterhoehe : STANDARD.tuerhoehe, bruestung: f ? STANDARD.bruestung : 0, unsicher: null, hand: true, hoehe_angenommen: true })); S.sel = { art: "oeffnung", id }; S.werkzeug = "waehlen"; leiste(); rand(); return malen();
    }
    S.sel = treffer(p); rand(); malen();
  }

  // ---------- KI ----------
  async function kiLesen() {
    if (S.hand && !S.kiFrage) { S.kiFrage = true; return rand(); }
    const plan = S.voll; S.kiFrage = false; S.kiFehler = null; S.ki = "laeuft"; rand();
    try {
      const quelle = plan.raster ? grauBild(plan.raster) : null, g = quelle ? bildGroesse(quelle.width, quelle.height) : bildGroesse(plan.breite * 4, plan.hoehe * 4);
      const ziel = document.createElement("canvas"); ziel.width = g.breite; ziel.height = g.hoehe; const x = ziel.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, g.breite, g.hoehe); x.imageSmoothingQuality = "high";
      x.drawImage(quelle || (await seiteMalen(S.original, S.seite, g.breite / plan.breite)), 0, 0, g.breite, g.hoehe);
      const ki = await api("/cad-ki/lesen", "POST", { bild: ziel.toDataURL("image/jpeg", 0.88).split(",")[1], typ: "image/jpeg", ...g });
      if (S.voll !== plan) return; // inzwischen wurde eine andere Datei geöffnet
      const je = plan.breite / g.breite; S.voll = kiInPlan(plan, ki, (px, py) => [px * je, plan.hoehe - (py * plan.hoehe) / g.hoehe], je); S.plan = S.plan.ausschnitt ? ausschnitt(S.voll, S.plan.ausschnitt) : S.voll;
      neuErkennen(); S.ki = `Claude hat ${ki.raeume.length} Räume und ${ki.oeffnungen.length} Öffnungen gelesen${ki.kosten != null ? ` (etwa ${Math.max(1, Math.round(ki.kosten * 100))} US-Cent)` : ""}.${ki.hinweise.length ? " Hinweise: " + ki.hinweise.slice(0, 3).join(" ") : ""}`;
    } catch (e) { if (S.voll !== plan) return; S.ki = null; S.kiFehler = e.message; }
    if (cv && cv.isConnected) { leiste(); rand(); malen(); }
  }

  // ---------- 3. Übernehmen ----------
  function ergebnis() {
    const ziel = S.geschoss.ziel, andere = cad.projekt ? cad.projekt.elemente.filter((e) => e.typ === "wand" && e.geschoss !== ziel) : [];
    const nah = geschosse().filter((g) => g.id !== ziel && andere.some((w) => w.geschoss === g.id)).sort((a, b) => Math.abs(a.z - S.geschoss.z) - Math.abs(b.z - S.geschoss.z))[0];
    const versatz = ausrichtung(S.geb, nah ? andere.filter((w) => w.geschoss === nah.id) : null);
    return { versatz, nah, g: fuerZeichenflaeche({ ...S.stand, gebaeude: { ...S.geb, waende: S.geb.waende.map((w) => still("wand", w)), oeffnungen: S.geb.oeffnungen.map((o) => still("oeffnung", o)), raeume: S.geb.raeume.map((r) => still("raum", r)) } }, { ...S.geschoss, versatz }) };
  }
  // Mit „Passt“ bestätigte Hinweise nicht mitnehmen
  const still = (art, x) => { const t = art === "raum" ? `${x.name}: ${x.unsicher}` : x.unsicher; return x.unsicher && S.ok.has([art, x.id, t].join("|")) ? { ...x, unsicher: null } : x; };
  async function uebernehmen() {
    S.laeuft = true; S.rot = null; rand();
    try {
      const { g, versatz, nah } = ergebnis(), ziel = S.geschoss.ziel, id = await cad.geschossUebernehmen(g, ziel ? { geschoss: ziel } : {});
      const r = S.m.raster; if (id) S.geschoss.ziel = id; // schlägt der Hintergrund fehl, ersetzt ein zweiter Versuch dasselbe Geschoss
      if (r) await cad.hintergrundSetzen({ art: "bild", name: S.name, geschoss: id || ziel, p: [runden(r.x0 + versatz.dx), runden(r.y0 + versatz.dy)], breite: runden(r.b * r.je), hoehe: runden(r.h * r.je) }, await new Promise((ok) => S.scanBild.toBlob(ok, "image/png")));
      else await cad.hintergrundSetzen({ art: "vektor", name: S.name, geschoss: id || ziel, p: [0, 0], breite: 0, hoehe: 0 }, hintergrund(S.m, versatz));
      S.fertig = `${g.name} ist im Plan, mit ${g.raeume.length} Räumen.${nah ? (versatz.sicher ? ` Es liegt passend über „${nah.name}“.` : ` Bitte die Lage zu „${nah.name}“ prüfen, die Wände passen nicht eindeutig übereinander.`) : ""}`;
      cad.meldung(`${g.name} übernommen`);
    } catch (e) { console.warn(e); S.fertig = null; S.rot = "Übernehmen hat nicht geklappt: " + e.message; }
    S.laeuft = false; if (el.querySelector(".ge-rand")) rand();
  }
  const sagen = (t) => { S.meldung = t; const p = el.querySelector("[data-meldung]"); if (p) p.textContent = t; };
  async function ausgeben(art) {
    sagen("Schreibe die Datei …"); await warten();
    try { const { g, versatz } = ergebnis(), stamm = S.name.replace(/\.\w+$/, ""); await cad.datei(`${stamm}.${art}`, art === "ifc" ? gebaeudeIfc([{ id: S.geschoss.kurz, ...g, hintergrund: hintergrund(S.m, versatz) }], { projekt: stamm, nord: S.nord === "" ? null : Number(S.nord) }) : await planZuDwg(S.m, S.geb, { format: art })); sagen(`${stamm}.${art} gespeichert.`); }
    catch (e) { console.warn(e); sagen("Speichern hat nicht geklappt: " + e.message); }
  }
  async function heizlast() {
    sagen("Lege das Heizlast-Projekt an …");
    try {
      const { g } = ergebnis(), z = cad.projekt, weitere = z ? z.geschosse.filter((x) => x.id !== S.geschoss.ziel && z.elemente.some((e) => e.typ === "raum" && e.geschoss === x.id)).map((x) => ({ ...x, waende: z.elemente.filter((e) => e.typ === "wand" && e.geschoss === x.id), oeffnungen: z.elemente.filter((e) => e.typ === "oeffnung" && e.geschoss === x.id), raeume: z.elemente.filter((e) => e.typ === "raum" && e.geschoss === x.id) })) : [];
      const name = (z && z.name) || S.name.replace(/\.\w+$/, ""), p = await api("/heizlast", "POST", { name }), alle = [...weitere, g].sort((a, b) => a.z - b.z);
      await api(`/heizlast/${encodeURIComponent(p.id)}/cad`, "POST", { erfassung: erfassungAusGebaeude(alle, { nord: S.nord === "" ? null : Number(S.nord), massstab: S.stand.massstab.nenner ? "1:" + S.stand.massstab.nenner : null }) });
      sagen(`„${name}“ liegt jetzt im Auftragsmanager unter Heizlast, mit ${alle.length === 1 ? "einem Geschoss" : alle.length + " Geschossen"}. U-Werte und Annahmen dort noch prüfen.`);
    } catch (e) { sagen(`Das hat nicht geklappt: ${e.message}`); }
  }
}

function geschossAusText(t) {
  for (const [r, i] of [[/kellergeschoss|untergeschoss|(^|[\W_])(kg|ug)([\W_]|$)/i, 0], [/dachgeschoss|(^|[\W_])dg([\W_]|$)/i, 3], [/obergeschoss|(^|[\W_\d])og([\W_]|$)/i, 2], [/erdgeschoss|(^|[\W_])eg([\W_]|$)/i, 1]]) if (r.test(t)) return { name: GESCHOSSE[i][0], kurz: GESCHOSSE[i][1], z: GESCHOSSE[i][2] };
  return null;
}
function vorschlagGeschoss(cad) {
  const l = (cad.projekt && cad.projekt.geschosse) || [], leer = l.find((g) => !cad.projekt.elemente.some((e) => e.typ === "wand" && e.geschoss === g.id));
  if (leer) return { name: leer.name, kurz: leer.kurz, z: leer.z, hoehe: null, ziel: leer.id };
  if (!l.length) return { name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: null };
  const o = [...l].sort((a, b) => b.z - a.z)[0], [name, kurz] = GESCHOSSE[l.length === 1 ? 2 : 3];
  return { name, kurz, z: runden(o.z + (o.hoehe || 2.5) + 0.3, 2), hoehe: null };
}
async function seiteMalen(doc, nr, massstab) {
  const s = await doc.getPage(nr), v = s.getViewport({ scale: massstab }), c = document.createElement("canvas"); c.width = Math.round(v.width); c.height = Math.round(v.height);
  const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); await s.render({ canvasContext: x, viewport: v }).promise; return c;
}
async function bildLaden(datei) {
  let b; try { b = await createImageBitmap(datei); } catch (e) { throw new Error("Das Bild ist beschädigt oder hat ein unbekanntes Format."); }
  const q = Math.min(1, 4500 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * q); c.height = Math.round(b.height * q);
  const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); return c;
}
function grauBild(r) {
  const c = document.createElement("canvas"); c.width = r.b; c.height = r.h; const x = c.getContext("2d"), d = x.createImageData(r.b, r.h);
  for (let i = 0, j = 0; i < r.grau.length; i++, j += 4) { d.data[j] = d.data[j + 1] = d.data[j + 2] = r.grau[i]; d.data[j + 3] = 255; } x.putImageData(d, 0, 0); return c;
}
