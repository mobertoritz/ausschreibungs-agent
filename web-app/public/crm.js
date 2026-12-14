// =====================================================================
//  Auftragsmanager – Bedienung wie in CRM-Programmen (Pipedrive, HubSpot):
//  • Pipeline: Karten ziehen, gewichteter Wert, „seit X Tagen“, kein
//    nächster Schritt = Hinweis, Verloren/Passt nicht als Ablagefläche,
//    schnell neuen Auftrag direkt in einer Spalte anlegen.
//  • Aufträge: mehrere auswählen und gemeinsam ändern, gespeicherte Ansichten,
//    alle als gelesen markieren, CSV der aktuellen Liste.
//  • Auftrag: Aktivitäten protokollieren (Anruf, Mail, Notiz, Termin) als Zeitleiste.
//  • Rückgängig-Leiste für Änderungen.
//  Hängt sich in pipeline(), auftraege() und detail() aus app.js ein.
// =====================================================================
"use strict";

// ---------------------------------------------------------------------
//  Rückgängig-Leiste (eine für die ganze App)
// ---------------------------------------------------------------------
function rueckgaengig(text, fn, ms = 7000) {
  let bar = $("#crm-undo");
  if (!bar) { bar = document.createElement("div"); bar.id = "crm-undo"; bar.className = "a-undo crm-undo"; document.body.appendChild(bar); }
  bar.innerHTML = `<span>${esc(text)}</span>${fn ? "<button>Rückgängig</button>" : ""}`;
  bar.hidden = false;
  if (fn) $("button", bar).onclick = async () => { bar.hidden = true; try { await fn(); } catch (e) { toast("Rückgängig ging nicht: " + e.message, 5000); } };
  clearTimeout(rueckgaengig.t);
  rueckgaengig.t = setTimeout(() => (bar.hidden = true), ms);
}

// Status eines Treffers ändern (mit Verlauf), ohne Neuzeichnen
async function trefferAendern(d, felder, verlauf) {
  Object.assign(d, felder);
  if ("gelesen" in felder) d.gelesen = !!felder.gelesen;
  ableiten(d);
  const r = await speichere("/bearbeitung/" + encodeURIComponent(d.id), "PUT", { ...felder, ...(verlauf ? { verlauf_eintrag: verlauf } : {}) });
  if (r && r.verlauf) d.verlauf = r.verlauf;
  return r;
}

// Tage seit dem letzten Statuswechsel (aus dem Verlauf „TT.MM.JJJJ, hh:mm“)
function tageInStufe(d) {
  const s = [...(d.verlauf || [])].reverse().find((v) => /^Status/.test(String(v[1])));
  const m = s && String(s[0]).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (!m) return null;
  return Math.max(0, Math.round((heute() - new Date(+m[3], +m[2] - 1, +m[1])) / 864e5));
}

// ---------------------------------------------------------------------
//  Pipeline
// ---------------------------------------------------------------------
// Wahrscheinlichkeit je Stufe (wie Pipedrive „gewichteter Wert“), änderbar über Einstellung pipeline_quote
const P_QUOTE_STD = { "Interessant": 10, "Angefragt": 25, "Angebot abgegeben": 50, "Gewonnen": 100, "In Arbeit": 100, "Abgeschlossen": 100 };
function pQuote() {
  try { return { ...P_QUOTE_STD, ...JSON.parse(S.einst.pipeline_quote || "{}") }; } catch { return P_QUOTE_STD; }
}
const P_ALT = 21, P_MITTEL = 10;   // ab so vielen Tagen in derselben Stufe: rot bzw. gelb (wie „Rotting“ in Pipedrive)
const P_ENDE = ["Verloren", "Passt nicht"];

function pipeline(el) {
  const q = pQuote();
  const spalten = PIPELINE.map((st) => {
    const karten = S.treffer.filter((d) => d.status === st && passtTreffer(d, false))
      .sort((a, b) => (a.wv_d || a.frist_d || 9e15) - (b.wv_d || b.frist_d || 9e15));
    const summe = karten.reduce((s, d) => s + (alsEuro(d.auftragswert) || 0), 0);
    return { st, karten, summe, gewichtet: summe * (q[st] ?? 0) / 100 };
  });
  const offen = spalten.filter((s) => ["Interessant", "Angefragt", "Angebot abgegeben"].includes(s.st));
  const summeOffen = offen.reduce((s, x) => s + x.summe, 0), gewOffen = offen.reduce((s, x) => s + x.gewichtet, 0);
  const ohneSchritt = offen.flatMap((s) => s.karten).filter((d) => !d.wv_d).length;
  const ueberfaellig = offen.flatMap((s) => s.karten).filter((d) => d.wvfaellig).length;
  const jahr = String(heute().getFullYear());
  const gewonnenJahr = S.treffer.filter((d) => (PROJEKT.has(d.status) || d.status === "Abgeschlossen") &&
    (d.verlauf || []).some((v) => /→ Gewonnen/.test(v[1]) && String(v[0]).includes(jahr)));
  const leer = !spalten.some((s) => s.karten.length);
  el.innerHTML = `
    <div class="p-leiste">
      <div class="p-kpi"><b>${euro(summeOffen) || "0 €"}</b><span>offen in der Pipeline</span></div>
      <div class="p-kpi" title="Wert × Wahrscheinlichkeit der Stufe (${Object.entries(q).filter(([k]) => offen.some((s) => s.st === k)).map(([k, v]) => `${k} ${v} %`).join(", ")})"><b>${euro(gewOffen) || "0 €"}</b><span>gewichtet (erwartbar)</span></div>
      ${gewonnenJahr.length ? `<div class="p-kpi"><b>${euro(gewonnenJahr.reduce((s, d) => s + (alsEuro(d.auftragswert) || 0), 0)) || gewonnenJahr.length}</b><span>gewonnen ${jahr} (${gewonnenJahr.length})</span></div>` : ""}
      ${ohneSchritt ? `<button class="p-kpi warn" id="p-ohne" title="Offene Karten ohne Wiedervorlage: Wann meldest du dich wieder?"><b>${ohneSchritt}</b><span>ohne nächsten Schritt</span></button>` : ""}
      ${ueberfaellig ? `<button class="p-kpi rot" id="p-faellig"><b>${ueberfaellig}</b><span>Wiedervorlage fällig</span></button>` : ""}
      <span style="flex:1"></span>
      <button class="btn" id="p-neu">＋ Auftrag</button>
    </div>
    ${leer ? `<div class="karte p-leer"><h3>Die Pipeline ist noch leer</h3>
      <p>Hierher kommen Aufträge, an denen du dran bist. Markiere unter <b>Aufträge</b> einen Treffer mit 👍 als „Interessant“, oder lege eine Anfrage, die direkt bei dir ankam, selbst an.</p>
      <div class="knoepfe"><button class="btn haupt" data-r="auftraege">Treffer ansehen</button><button class="btn" id="p-neu2">＋ Eigenen Auftrag anlegen</button></div></div>` : ""}
    <div class="pipeline p-brett">${spalten.map(({ st, karten, summe, gewichtet }) => `
      <div class="spalte" data-st="${esc(st)}">
        <div class="kopfzeile ${PROJEKT.has(st) || st === "Abgeschlossen" ? "gruen" : ""}">
          <div class="p-kt"><span>${esc(st)}</span><span class="p-anz">${karten.length}</span>
            <button class="p-plus" data-neu="${esc(st)}" title="Neuen Auftrag in „${esc(st)}“ anlegen">＋</button></div>
          <small>${euro(summe) || "–"}${summe && (q[st] ?? 100) < 100 ? ` · gew. ${euro(gewichtet)}` : ""}</small>
        </div>
        <div class="p-karten">${karten.map(pKarte).join("") || `<div class="p-frei">Hierher ziehen</div>`}</div>
      </div>`).join("")}</div>
    <div class="p-ablage" id="p-ablage" hidden>${P_ENDE.map((st) => `<div class="p-zone" data-st="${st}">${st === "Verloren" ? "✗ Verloren" : "👎 Passt nicht"}</div>`).join("")}</div>
    <p class="hinweis">Karten mit der Maus in eine andere Spalte ziehen (am Handy: ◀ ▶). Unten erscheinen beim Ziehen „Verloren“ und „Passt nicht“.
      <b>Seit X T</b> = Tage in dieser Stufe, ab ${P_MITTEL} gelb, ab ${P_ALT} rot. Jede offene Karte sollte eine Wiedervorlage haben.</p>`;
  pBinden(el);
}

function pKarte(d) {
  const i = PIPELINE.indexOf(d.status), t = tageInStufe(d);
  const offen = ["Interessant", "Angefragt", "Angebot abgegeben"].includes(d.status);
  const alt = t != null && offen ? (t >= P_ALT ? "rot" : t >= P_MITTEL ? "gelb" : "") : "";
  const wv = d.wv_d ? `<span class="chip ${d.wvfaellig ? "rot" : ""}" title="Wiedervorlage">⏰ ${d.wvfaellig ? tageText(d.wv_d) : de(d.wv_d).slice(0, 6)}</span>`
    : offen ? `<button class="chip warn p-wv" data-wv="7" title="Kein nächster Schritt geplant. Klick = Wiedervorlage in 1 Woche">⚠ kein nächster Schritt</button>` : "";
  return `<div class="pkarte ${d.fristbald || d.wvfaellig ? "dringend" : ""} ${alt ? "alt-" + alt : ""}" draggable="true" data-id="${esc(d.id)}" tabindex="0">
    <div class="t">${esc(d.titel)}</div>
    <div class="meta">${esc(d.auftraggeber || "")}${d.ortname ? " · " + esc(d.ortname) : ""}</div>
    <div class="chips">
      ${alsEuro(d.auftragswert) ? `<span class="chip blau">${euro(alsEuro(d.auftragswert))}</span>` : ""}
      ${wv}
      ${d.frist_d && d.offen ? `<span class="chip ${d.fristbald ? "rot" : ""}">Frist ${de(d.frist_d).slice(0, 6)}</span>` : ""}
      ${t != null ? `<span class="chip ${alt}" title="Tage in dieser Stufe">seit ${t} T</span>` : ""}
    </div>
    <div class="pfeile">${i > 0 ? `<button class="btn klein" data-z="${PIPELINE[i - 1]}" title="zurück nach ${PIPELINE[i - 1]}">◀</button>` : "<span></span>"}
      ${i < PIPELINE.length - 1 ? `<button class="btn klein" data-z="${PIPELINE[i + 1]}" title="weiter nach ${PIPELINE[i + 1]}">▶</button>` : ""}</div>
  </div>`;
}

async function pVerschieben(d, ziel, el) {
  if (!d || ziel === d.status) return;
  const alt = d.status, altWv = d.wiedervorlage || "";
  const felder = { status: ziel };
  // Neu in „Angefragt“ oder „Angebot abgegeben“ ohne Wiedervorlage: nach einer Woche nachfassen (wie Pipedrive-Aktivität)
  if (["Angefragt", "Angebot abgegeben"].includes(ziel) && !d.wv_d) felder.wiedervorlage = iso(plusTage(7));
  if (P_ENDE.includes(ziel) || ziel === "Abgeschlossen") felder.wiedervorlage = "";
  trefferAendern(d, felder, `Status: ${alt} → ${ziel}`).catch(() => {});
  pipeline(el);
  rueckgaengig(`„${d.titel.slice(0, 40)}${d.titel.length > 40 ? "…" : ""}“ → ${ziel}${felder.wiedervorlage ? " · Wiedervorlage in 1 Woche" : ""}`, async () => {
    await trefferAendern(d, { status: alt, wiedervorlage: altWv }, `Status: ${ziel} → ${alt} (rückgängig)`);
    if (S.reiter === "pipeline") pipeline(el);
  });
  if (P_ENDE.includes(ziel)) pGrundFragen(d, ziel);
}

// Nach „Verloren“/„Passt nicht“: Grund abfragen (für bessere Regeln des Agenten)
function pGrundFragen(d, ziel) {
  dialog(`<h2>${ziel === "Verloren" ? "Warum verloren?" : "Warum passt es nicht?"}</h2>
    <p class="meta">${esc(d.titel)}</p>
    <div class="chips">${(ziel === "Verloren" ? ["Preis zu hoch", "Anderes Büro genommen", "Projekt gestoppt", "Keine Antwort", ...GRUENDE.slice(0, 3)] : GRUENDE)
      .map((g) => `<button class="chip grundchip" data-g="${esc(g)}" style="cursor:pointer">${esc(g)}</button>`).join("")}</div>
    <div class="feld" style="margin-top:10px"><label>Oder eigener Grund</label><input id="pg-text" value="${esc(d.grund || "")}"></div>
    <div class="knoepfe"><button class="btn haupt" id="pg-ok">Speichern</button><button class="btn" id="zu">Überspringen</button></div>`, (hg) => {
    const fertig = async (g) => { hg.remove(); if (g) await trefferAendern(d, { grund: g }, "Grund: " + g); };
    hg.querySelectorAll(".grundchip").forEach((c) => c.onclick = () => fertig(c.dataset.g));
    $("#pg-ok", hg).onclick = () => fertig($("#pg-text", hg).value.trim());
    $("#pg-text", hg).onkeydown = (e) => { if (e.key === "Enter") fertig(e.target.value.trim()); };
  });
}

function pSchnellNeu(status) {
  dialog(`<h2>Neuer Auftrag${status ? ` in „${esc(status)}“` : ""}</h2>
    <div class="feld"><label>Was? *</label><input id="pn-titel" placeholder="z. B. Entwässerungsgesuch MFH Solingen"></div>
    <div class="reihe"><div class="feld"><label>Kunde / Auftraggeber</label><input id="pn-kunde"></div>
      <div class="feld"><label>PLZ und Ort</label><input id="pn-ort"></div></div>
    <div class="reihe"><div class="feld"><label>Wert (€)</label><input id="pn-wert" inputmode="decimal" placeholder="z. B. 1.500"></div>
      <div class="feld"><label>Fachgebiet</label><select id="pn-fach">${Object.entries(FACH).map(([k, v]) => `<option value="${k}" ${k === "eigen" ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="feld"><label>Stufe</label><select id="pn-st">${PIPELINE.map((s) => `<option ${s === (status || "Interessant") ? "selected" : ""}>${s}</option>`).join("")}</select></div></div>
    <div class="feld"><label>Nächster Schritt (Wiedervorlage)</label><div class="a-reihe"><input type="date" id="pn-wv" value="${iso(plusTage(3))}">
      ${[["morgen", 1], ["+3 T", 3], ["+1 W", 7]].map(([t, n]) => `<button class="btn klein" data-n="${n}">${t}</button>`).join("")}</div></div>
    <div class="knoepfe"><button class="btn haupt" id="pn-ok">Anlegen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    setTimeout(() => $("#pn-titel", hg).focus(), 30);
    hg.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => ($("#pn-wv", hg).value = iso(plusTage(+b.dataset.n))));
    const los = async () => {
      const titel = $("#pn-titel", hg).value.trim();
      if (!titel) return toast("Bitte kurz eintragen, worum es geht");
      const wert = $("#pn-wert", hg).value.trim();
      if (wert && alsEuro(wert) == null) return toast("Wert bitte als Zahl, z. B. 1500");
      $("#pn-ok", hg).disabled = true;
      const r = await speichere("/eigen", "POST", { titel, auftraggeber: $("#pn-kunde", hg).value.trim(), ort: $("#pn-ort", hg).value.trim(),
        frist: "", link: "", beschreibung: "", fachgebiet: $("#pn-fach", hg).value }).catch(() => null);
      if (!r) { $("#pn-ok", hg).disabled = false; return; }
      const st = $("#pn-st", hg).value;
      await speichere("/bearbeitung/" + encodeURIComponent(r.id), "PUT", { status: st, auftragswert: wert, wiedervorlage: $("#pn-wv", hg).value, gelesen: 1,
        verlauf_eintrag: `Status: Neu → ${st}` }).catch(() => {});
      hg.remove(); await laden(); render();
      toast("Auftrag angelegt");
    };
    $("#pn-ok", hg).onclick = los;
    hg.querySelectorAll("input").forEach((x) => x.onkeydown = (e) => { if (e.key === "Enter") los(); });
  });
}

function pBinden(el) {
  const ablage = $("#p-ablage", el);
  let zieh = null;
  el.querySelectorAll("[data-r]").forEach((b) => b.onclick = () => geheZu(b.dataset.r));
  [$("#p-neu", el), $("#p-neu2", el)].forEach((b) => b && (b.onclick = () => pSchnellNeu("")));
  el.querySelectorAll("[data-neu]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); pSchnellNeu(b.dataset.neu); });
  const ohne = $("#p-ohne", el); if (ohne) ohne.onclick = () => { el.querySelectorAll(".pkarte").forEach((k) => k.classList.toggle("p-blass", !k.querySelector(".p-wv"))); toast("Karten ohne nächsten Schritt sind hervorgehoben. „⚠“ antippen = Wiedervorlage in 1 Woche."); };
  const f = $("#p-faellig", el); if (f) f.onclick = () => { S.ansicht = "Wiedervorlage fällig"; geheZu("auftraege"); };

  el.querySelectorAll(".pkarte").forEach((k) => {
    const d = eintrag(k.dataset.id);
    k.onclick = async (e) => {
      const z = e.target.closest("button[data-z]"), w = e.target.closest("button[data-wv]");
      if (z) { e.stopPropagation(); return pVerschieben(d, z.dataset.z, el); }
      if (w) {
        e.stopPropagation();
        await trefferAendern(d, { wiedervorlage: iso(plusTage(+w.dataset.wv)) }, "Wiedervorlage: " + de(plusTage(+w.dataset.wv)));
        pipeline(el); toast("Wiedervorlage in 1 Woche gesetzt");
        return;
      }
      zeigeTreffer(d.id);
    };
    k.onkeydown = (e) => {
      if (e.key === "Enter") zeigeTreffer(d.id);
      const i = PIPELINE.indexOf(d.status);
      if (e.key === "ArrowRight" && e.shiftKey && i < PIPELINE.length - 1) pVerschieben(d, PIPELINE[i + 1], el);
      if (e.key === "ArrowLeft" && e.shiftKey && i > 0) pVerschieben(d, PIPELINE[i - 1], el);
    };
    k.ondragstart = (e) => {
      zieh = d; k.classList.add("zieht"); e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", d.id); } catch { /* alte Browser */ }
      ablage.hidden = false; document.body.classList.add("p-ziehen");
    };
    k.ondragend = () => { k.classList.remove("zieht"); ablage.hidden = true; document.body.classList.remove("p-ziehen"); el.querySelectorAll(".ueber").forEach((x) => x.classList.remove("ueber")); };
  });
  el.querySelectorAll(".spalte, .p-zone").forEach((z) => {
    z.ondragover = (e) => { if (!zieh) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; z.classList.add("ueber"); };
    z.ondragleave = (e) => { if (!z.contains(e.relatedTarget)) z.classList.remove("ueber"); };
    z.ondrop = (e) => {
      e.preventDefault(); z.classList.remove("ueber");
      const d = zieh; zieh = null; ablage.hidden = true; document.body.classList.remove("p-ziehen");
      if (d) pVerschieben(d, z.dataset.st, el);
    };
  });
}

// ---------------------------------------------------------------------
//  Aufträge: Auswahl mehrerer Einträge, gespeicherte Ansichten
// ---------------------------------------------------------------------
const AW = { an: false, ids: new Set(), letzter: null };
function ansichtenLesen() {
  try { return JSON.parse(S.einst.gespeicherte_ansichten || "[]"); } catch { return []; }
}
async function ansichtenSchreiben(l) {
  S.einst.gespeicherte_ansichten = JSON.stringify(l);
  await speichere("/einstellungen", "PUT", { gespeicherte_ansichten: S.einst.gespeicherte_ansichten }).catch(() => {});
}
const ansichtJetzt = () => ({ ansicht: S.ansicht, fach: S.fach, land: S.land, umkreis: S.umkreis, sort: S.sort, suche: S.suche });
const gleicheAnsicht = (a, b) => ["ansicht", "fach", "land", "umkreis", "sort", "suche"].every((k) => String(a[k] || "") === String(b[k] || ""));

(function () {
  if (typeof auftraege !== "function") return;
  const alt = auftraege;
  auftraege = function (el) {
    alt(el);
    awErgaenzen(el);
  };
})();

function awErgaenzen(el) {
  const liste = sortiert(S.treffer.filter((d) => passtTreffer(d)));
  const sichtbar = new Set(liste.map((d) => d.id));
  for (const id of [...AW.ids]) if (!sichtbar.has(id)) AW.ids.delete(id);
  const ungelesen = liste.filter((d) => !d.gelesen).length;
  const ans = ansichtenLesen(), jetzt = ansichtJetzt();
  const meta = $("#liste > .meta", el);
  if (!meta) return;
  const leiste = document.createElement("div");
  leiste.className = "aw-leiste";
  leiste.innerHTML = `
    <div class="aw-ansichten">${ans.map((a, i) => `<span class="aw-ans ${gleicheAnsicht(a, jetzt) ? "an" : ""}" data-i="${i}" title="Gespeicherte Ansicht">${esc(a.name)}<button data-weg="${i}" title="Ansicht löschen">×</button></span>`).join("")}
      ${ans.some((a) => gleicheAnsicht(a, jetzt)) ? "" : `<button class="btn klein" id="aw-merken" title="Aktuelle Filter als Ansicht speichern">☆ Ansicht merken</button>`}</div>
    <div class="aw-zeile"><span class="meta">${liste.length} Einträge${ungelesen ? ` · ${ungelesen} ungelesen` : ""}${schmal() && liste.length ? " · wischen: → 👍 ← 👎" : ""}</span><span style="flex:1"></span>
      ${ungelesen ? `<button class="btn klein" id="aw-gelesen">✓ Alle gelesen</button>` : ""}
      <button class="btn klein" id="aw-csv" title="Diese Liste als CSV (Excel)">⤓ CSV</button>
      <button class="btn klein ${AW.an ? "an" : ""}" id="aw-modus" title="Mehrere auswählen (Taste X)">${AW.an ? "Auswahl beenden" : "☐ Auswählen"}</button></div>`;
  meta.replaceWith(leiste);
  if (!liste.length) awLeer(el);
  if (AW.an) $("#liste", el).classList.add("auswahl");
  awHaken(el);
  awBalken(liste);

  $("#aw-modus", el).onclick = () => { AW.an = !AW.an; if (!AW.an) AW.ids.clear(); inhalt(); };
  $("#aw-csv", el).onclick = () => awCsv(liste);
  const g = $("#aw-gelesen", el);
  if (g) g.onclick = async () => {
    const l = liste.filter((d) => !d.gelesen);
    await awMassen(l, { gelesen: 1 }, "");
    inhalt();
    rueckgaengig(`${l.length} als gelesen markiert`, async () => { await awMassen(l, { gelesen: 0 }, ""); inhalt(); });
  };
  const m = $("#aw-merken", el);
  if (m) m.onclick = () => dialog(`<h2>Ansicht merken</h2><p class="meta">Speichert die aktuellen Filter (Ansicht, Fachgebiet, Bundesland, Umkreis, Sortierung, Suchwort) als Knopf über der Liste.</p>
      <div class="feld"><label>Name</label><input id="aw-name" value="${esc([S.ansicht !== "Offene" ? S.ansicht : "", S.fach !== "Alle" ? FACH[S.fach] : "", S.land !== "Alle" ? S.land : "", S.umkreis ? S.umkreis + " km" : "", S.suche].filter(Boolean).join(" · ") || "Meine Ansicht")}"></div>
      <div class="knoepfe"><button class="btn haupt" id="aw-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const ok = async () => { const n = $("#aw-name", hg).value.trim(); if (!n) return; hg.remove(); await ansichtenSchreiben([...ansichtenLesen(), { name: n, ...ansichtJetzt() }]); inhalt(); toast("Ansicht gespeichert"); };
    $("#aw-ok", hg).onclick = ok; $("#aw-name", hg).onkeydown = (e) => { if (e.key === "Enter") ok(); };
    setTimeout(() => $("#aw-name", hg).select(), 30);
  });
  leiste.querySelectorAll(".aw-ans").forEach((x) => x.onclick = async (e) => {
    const w = e.target.closest("[data-weg]");
    const l = ansichtenLesen();
    if (w) { e.stopPropagation(); const weg = l.splice(+w.dataset.weg, 1)[0]; await ansichtenSchreiben(l); inhalt();
      rueckgaengig(`Ansicht „${weg.name}“ gelöscht`, async () => { const n = ansichtenLesen(); n.splice(+w.dataset.weg, 0, weg); await ansichtenSchreiben(n); inhalt(); }); return; }
    const a = l[+x.dataset.i]; if (!a) return;
    Object.assign(S, { ansicht: a.ansicht || "Offene", fach: a.fach || "Alle", land: a.land || "Alle", umkreis: a.umkreis || "", sort: a.sort || "gefunden", suche: a.suche || "", grenze: 60 });
    render();
  });
}

// Leere Liste: sagen, warum, und was jetzt hilft
function awLeer(el) {
  const l = $("#liste", el), keine = !S.treffer.length;
  const gefiltert = S.suche || S.fach !== "Alle" || S.land !== "Alle" || S.umkreis;
  l.insertAdjacentHTML("beforeend", `<div class="karte p-leer">${keine
    ? `<h3>Noch keine Treffer geladen</h3><p>Der Agent sucht Mo–Fr morgens nach Ausschreibungen, Zuschlägen und Stellenanzeigen. Hol sie jetzt ab oder lege einen Auftrag an, der direkt bei dir ankam.</p>
       <div class="knoepfe"><button class="btn haupt" data-leer="holen">⟳ Treffer jetzt holen</button><button class="btn" data-leer="neu">＋ Eigenen Auftrag</button></div>`
    : `<h3>Nichts in „${esc(S.ansicht)}“${gefiltert ? " mit diesen Filtern" : ""}</h3><p>${S.treffer.length} Treffer insgesamt. ${gefiltert ? "Die Filter oben schränken die Liste ein." : "Wähle oben eine andere Ansicht."}</p>
       <div class="knoepfe">${gefiltert ? `<button class="btn haupt" data-leer="filter">Filter zurücksetzen</button>` : ""}<button class="btn ${gefiltert ? "" : "haupt"}" data-leer="alle">Alle offenen zeigen</button><button class="btn" data-leer="neu">＋ Eigenen Auftrag</button></div>`}</div>`);
  l.querySelectorAll("[data-leer]").forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const w = b.dataset.leer;
    if (w === "holen") holen();
    else if (w === "neu") pSchnellNeu("Interessant");
    else { Object.assign(S, { suche: "", fach: "Alle", land: "Alle", umkreis: "", grenze: 60 }); if (w === "alle") S.ansicht = "Offene"; render(); }
  });
}

// Häkchen in die Karten setzen und Klicks im Auswahlmodus abfangen
function awHaken(el) {
  const l = $("#liste", el);
  if (!AW.an) return;
  l.querySelectorAll(".eintrag").forEach((k) => {
    if (!k.querySelector(".aw-haken")) k.insertAdjacentHTML("afterbegin", `<span class="aw-haken" aria-hidden="true"></span>`);
    k.classList.toggle("gewaehlt", AW.ids.has(k.dataset.id));
  });
  l.addEventListener("click", (e) => {
    const k = e.target.closest(".eintrag");
    if (!k || !AW.an) return;
    e.stopImmediatePropagation();
    const ids = [...l.querySelectorAll(".eintrag")].map((x) => x.dataset.id);
    if (e.shiftKey && AW.letzter && ids.includes(AW.letzter)) {
      const [a, b] = [ids.indexOf(AW.letzter), ids.indexOf(k.dataset.id)].sort((x, y) => x - y);
      ids.slice(a, b + 1).forEach((id) => AW.ids.add(id));
    } else if (AW.ids.has(k.dataset.id)) AW.ids.delete(k.dataset.id);
    else AW.ids.add(k.dataset.id);
    AW.letzter = k.dataset.id;
    l.querySelectorAll(".eintrag").forEach((x) => x.classList.toggle("gewaehlt", AW.ids.has(x.dataset.id)));
    awBalken(sortiert(S.treffer.filter((d) => passtTreffer(d))));
  }, true);
  // „Weitere anzeigen“ zeichnet neu: Häkchen wieder setzen
  const mehr = $("#mehr", l); if (mehr) mehr.addEventListener("click", () => setTimeout(() => awErgaenzen($("#inhalt")), 0));
}

function awBalken(liste) {
  let b = $("#aw-balken");
  if (!AW.an || S.reiter !== "auftraege") { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("div"); b.id = "aw-balken"; b.className = "aw-balken"; document.body.appendChild(b); }
  const n = AW.ids.size;
  b.innerHTML = `<b>${n} ausgewählt</b>
    <button class="btn klein" data-x="alle">${n === liste.length ? "Keine" : `Alle ${liste.length}`}</button>
    <span class="aw-trenn"></span>
    <select data-x="status" ${n ? "" : "disabled"}><option value="">Status setzen …</option>${STATUS.map((s) => `<option>${s}</option>`).join("")}</select>
    <select data-x="wv" ${n ? "" : "disabled"}><option value="">Wiedervorlage …</option><option value="1">morgen</option><option value="3">in 3 Tagen</option><option value="7">in 1 Woche</option><option value="14">in 2 Wochen</option><option value="x">entfernen</option></select>
    <button class="btn klein" data-x="gelesen" ${n ? "" : "disabled"}>✓ Gelesen</button>
    <button class="btn klein" data-x="passt" ${n ? "" : "disabled"}>👎 Passt nicht</button>
    <button class="btn klein" data-x="csv" ${n ? "" : "disabled"}>⤓ CSV</button>
    <button class="btn klein" data-x="zu" title="Auswahl beenden (Esc)">✕</button>`;
  const gewaehlt = () => S.treffer.filter((d) => AW.ids.has(d.id));
  b.querySelector('[data-x="alle"]').onclick = () => { if (n === liste.length) AW.ids.clear(); else liste.forEach((d) => AW.ids.add(d.id)); inhalt(); };
  b.querySelector('[data-x="zu"]').onclick = () => { AW.an = false; AW.ids.clear(); inhalt(); };
  b.querySelector('[data-x="csv"]').onclick = () => awCsv(gewaehlt());
  b.querySelector('[data-x="gelesen"]').onclick = () => awAktion(gewaehlt(), { gelesen: 1 }, "", "als gelesen markiert");
  b.querySelector('[data-x="passt"]').onclick = () => awAktion(gewaehlt(), { status: "Passt nicht" }, "Status → Passt nicht (Sammeländerung)", "auf „Passt nicht“ gesetzt");
  b.querySelector('[data-x="status"]').onchange = (e) => e.target.value && awAktion(gewaehlt(), { status: e.target.value }, `Status → ${e.target.value} (Sammeländerung)`, `auf „${e.target.value}“ gesetzt`);
  b.querySelector('[data-x="wv"]').onchange = (e) => {
    const v = e.target.value; if (!v) return;
    const w = v === "x" ? "" : iso(plusTage(+v));
    awAktion(gewaehlt(), { wiedervorlage: w }, "Wiedervorlage: " + (de(datum(w)) || "entfernt"), w ? `Wiedervorlage ${de(datum(w))}` : "Wiedervorlage entfernt");
  };
}

// Mehrere Treffer ändern (in kleinen Paketen, damit der Server nicht überläuft)
async function awMassen(l, felder, verlauf) {
  for (let i = 0; i < l.length; i += 8)
    await Promise.all(l.slice(i, i + 8).map((d) => trefferAendern(d, felder, verlauf).catch(() => {})));
}
async function awAktion(l, felder, verlauf, text) {
  if (!l.length) return;
  const vorher = l.map((d) => [d, Object.fromEntries(Object.keys(felder).map((k) => [k, k === "gelesen" ? (d.gelesen ? 1 : 0) : d[k] || ""]))]);
  toast(`Ändere ${l.length} …`);
  await awMassen(l, felder, verlauf);
  AW.ids.clear(); inhalt();
  rueckgaengig(`${l.length} ${l.length === 1 ? "Eintrag" : "Einträge"} ${text}`, async () => {
    for (let i = 0; i < vorher.length; i += 8)
      await Promise.all(vorher.slice(i, i + 8).map(([d, v]) => trefferAendern(d, v, verlauf ? "Sammeländerung rückgängig" : "").catch(() => {})));
    inhalt();
  });
}

function awCsv(l) {
  const sp = [["Titel", (d) => d.titel], ["Auftraggeber", (d) => d.auftraggeber], ["PLZ", (d) => d.plz], ["Ort", (d) => d.ortname], ["Bundesland", (d) => d.land],
    ["Fachgebiet", (d) => FACH[d.fachgebiet]], ["Art", (d) => d.art], ["Status", (d) => d.status], ["Punkte", (d) => d.punkte], ["KI-Note", (d) => kiNote(d) || ""],
    ["Frist", (d) => de(d.frist_d)], ["Wiedervorlage", (d) => de(d.wv_d)], ["Auftragswert", (d) => d.auftragswert], ["Gewinner", (d) => d.gewinner],
    ["Notiz", (d) => d.notiz], ["Link", (d) => d.link]];
  const z = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  download(`auftraege-${iso(heute())}.csv`, "﻿" + [sp.map(([t]) => z(t)).join(";"), ...l.map((d) => sp.map(([, f]) => z(f(d))).join(";"))].join("\r\n"), "text/csv;charset=utf-8");
  toast(`${l.length} Einträge als CSV gespeichert`);
}

// Taste X = Auswahl an/aus, Esc beendet sie
document.addEventListener("keydown", (e) => {
  if (S.reiter !== "auftraege" || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || e.ctrlKey || e.metaKey || e.altKey || $(".dialog-hg") || $(".palette-hg")) return;
  if (e.key.toLowerCase() === "x") { e.preventDefault(); AW.an = !AW.an; if (!AW.an) AW.ids.clear(); inhalt(); }
  else if (e.key === "Escape" && AW.an) { AW.an = false; AW.ids.clear(); inhalt(); }
});
// Beim Reiterwechsel den Balken entfernen
(function () {
  if (typeof geheZu !== "function") return;
  const alt = geheZu;
  geheZu = function (r) { if (r !== "auftraege") { AW.an = false; AW.ids.clear(); const b = $("#aw-balken"); if (b) b.remove(); } return alt(r); };
})();

// ---------------------------------------------------------------------
//  Auftrag: Aktivitäten (Anruf, Mail, Notiz, Termin) als Zeitleiste
// ---------------------------------------------------------------------
const AKT = { anruf: ["📞", "Anruf"], mail: ["✉️", "Mail"], notiz: ["📝", "Notiz"], termin: ["🤝", "Termin"] };
function aktIcon(text) {
  const t = String(text);
  for (const [, [ic, n]] of Object.entries(AKT)) if (t.startsWith(ic) || t.startsWith(n + ":")) return "";
  if (/^Status/.test(t)) return "🔀 ";
  if (/^Wiedervorlage/.test(t)) return "⏰ ";
  if (/^Grund/.test(t)) return "👎 ";
  if (/^Auftragswert/.test(t)) return "€ ";
  return "• ";
}
(function () {
  if (typeof detail !== "function") return;
  const alt = detail;
  detail = function () {
    alt();
    const d = S.aktuell && eintrag(S.aktuell), el = $("#detail");
    if (el && !d && S.treffer.length && !schmal()) {
      const neu = S.treffer.filter((x) => !x.gelesen && !ausgeblendet(x)).length, wv = S.treffer.filter((x) => x.wvfaellig).length;
      el.innerHTML = `<div class="aw-hilfe"><h3>Eintrag wählen</h3>
        <p>${neu ? `<b>${neu}</b> ungelesen` : "Alles gelesen"}${wv ? ` · <b>${wv}</b> Wiedervorlagen fällig` : ""}</p>
        <div class="knoepfe">${neu ? `<button class="btn haupt" data-h="neu">Ersten ungelesenen öffnen</button>` : ""}${wv ? `<button class="btn" data-h="wv">Fällige Wiedervorlagen</button>` : ""}</div>
        <table class="tasten"><tr><td><kbd>J</kbd> <kbd>K</kbd></td><td>nächster / vorheriger Eintrag</td></tr><tr><td><kbd>X</kbd></td><td>mehrere auswählen und gemeinsam ändern</td></tr>
          <tr><td><kbd>Strg</kbd> <kbd>K</kbd></td><td>alles durchsuchen</td></tr><tr><td><kbd>N</kbd></td><td>neu anlegen</td></tr></table></div>`;
      const n = el.querySelector('[data-h="neu"]'); if (n) n.onclick = () => { const x = sortiert(S.treffer.filter((y) => passtTreffer(y) && !y.gelesen))[0] || S.treffer.find((y) => !y.gelesen && !ausgeblendet(y)); if (x) { S.aktuell = x.id; detail(); markiere(); } };
      const w = el.querySelector('[data-h="wv"]'); if (w) w.onclick = () => { S.ansicht = "Wiedervorlage fällig"; render(); };
      return;
    }
    if (!d || !el || el.classList.contains("leer")) return;
    const knoepfe = el.querySelector(".knoepfe");
    if (!knoepfe) return;
    const box = document.createElement("div");
    box.className = "akt-box";
    const v = (d.verlauf || []).slice().reverse();
    box.innerHTML = `<div class="akt-kopf"><b>Aktivitäten</b><span class="akt-knoepfe">${Object.entries(AKT).map(([k, [ic, n]]) => `<button class="btn klein" data-akt="${k}" title="${n} protokollieren">${ic} ${n}</button>`).join("")}</span></div>
      ${!d.wv_d && d.offen && d.status !== "Neu" ? `<div class="akt-warn">⚠ Kein nächster Schritt geplant. <button class="btn klein" data-wvn="3">in 3 Tagen</button> <button class="btn klein" data-wvn="7">in 1 Woche</button></div>` : ""}
      <div class="akt-liste">${v.length ? v.slice(0, 6).map((x) => `<div class="akt-zeile"><span class="akt-zeit">${esc(String(x[0]))}</span><span>${aktIcon(x[1])}${esc(x[1])}</span></div>`).join("")
        + (v.length > 6 ? `<div class="meta">… ${v.length - 6} ältere unten im Verlauf</div>` : "") : `<div class="meta">Noch nichts passiert. Protokolliere Anrufe und Mails, dann weißt du beim nächsten Kontakt sofort, was besprochen wurde.</div>`}</div>`;
    knoepfe.after(box);
    box.querySelectorAll("[data-akt]").forEach((b) => b.onclick = () => aktDialog(d, b.dataset.akt));
    box.querySelectorAll("[data-wvn]").forEach((b) => b.onclick = async () => {
      const w = iso(plusTage(+b.dataset.wvn));
      await trefferAendern(d, { wiedervorlage: w }, "Wiedervorlage: " + de(datum(w)));
      detail(); const k = document.querySelector(`.eintrag[data-id="${CSS.escape(d.id)}"]`); if (k) k.outerHTML = trefferKarte(d);
    });
  };
})();

function aktDialog(d, art) {
  const [ic, n] = AKT[art];
  dialog(`<h2>${ic} ${n} protokollieren</h2><p class="meta">${esc(d.titel)}</p>
    <div class="feld"><label>${art === "anruf" ? "Was wurde besprochen?" : art === "mail" ? "Worum ging es?" : art === "termin" ? "Ergebnis des Termins" : "Notiz"}</label><textarea id="ak-text" rows="4"></textarea></div>
    <div class="feld"><label>Nächster Schritt (Wiedervorlage)</label><div class="a-reihe"><input type="date" id="ak-wv" value="${iso(d.wv_d && d.wv_d > heute() ? d.wv_d : plusTage(7))}">
      ${[["morgen", 1], ["+3 T", 3], ["+1 W", 7], ["+2 W", 14]].map(([t, x]) => `<button class="btn klein" data-n="${x}">${t}</button>`).join("")}<button class="btn klein" data-n="">keiner</button></div></div>
    ${["Neu", "Interessant"].includes(d.status) && art !== "notiz" ? `<label class="a-feld" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="ak-st" checked> Status auf „Angefragt“ setzen</label>` : ""}
    <div class="knoepfe"><button class="btn haupt" id="ak-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    setTimeout(() => $("#ak-text", hg).focus(), 30);
    hg.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => ($("#ak-wv", hg).value = b.dataset.n ? iso(plusTage(+b.dataset.n)) : ""));
    $("#ak-ok", hg).onclick = async () => {
      const text = $("#ak-text", hg).value.trim().replace(/\s+/g, " ");
      const felder = { wiedervorlage: $("#ak-wv", hg).value };
      const st = $("#ak-st", hg);
      if (st && st.checked) felder.status = "Angefragt";
      hg.remove();
      const alt = d.status;
      await trefferAendern(d, felder, `${ic} ${n}${text ? ": " + text : ""}`.slice(0, 290));
      if (felder.status && felder.status !== alt) await trefferAendern(d, {}, `Status: ${alt} → ${felder.status}`);
      detail(); const k = document.querySelector(`.eintrag[data-id="${CSS.escape(d.id)}"]`); if (k) k.outerHTML = trefferKarte(d);
      toast(`${n} gespeichert${felder.wiedervorlage ? " · Wiedervorlage " + de(datum(felder.wiedervorlage)) : ""}`);
    };
  });
}

// ---------------------------------------------------------------------
//  Handy: Treffer wischen (rechts = Interessant, links = Passt nicht)
// ---------------------------------------------------------------------
(function () {
  let st = null;
  // Aufträge: Karte in der Liste · To-dos: Zeile (rechts = erledigt, links = auf morgen)
  const karteVon = (e) => (S.reiter === "auftraege" && !AW.an && e.target.closest("#liste .eintrag"))
    || (S.reiter === "todos" && !e.target.closest(".a-haken") && e.target.closest(".a-zeile:not(.fertig)"));
  document.addEventListener("touchstart", (e) => {
    const k = karteVon(e);
    if (!k || e.touches.length !== 1) return;
    st = { k, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, an: false };
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!st) return;
    const dx = e.touches[0].clientX - st.x, dy = e.touches[0].clientY - st.y;
    if (!st.an) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { st = null; return; }   // senkrecht = scrollen
      if (Math.abs(dx) < 14) return;
      st.an = true; st.k.classList.add("wischt");
    }
    st.dx = dx;
    st.k.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
    st.k.dataset.wisch = dx > 0 ? "gut" : "schlecht";
    st.k.style.setProperty("--wisch", Math.min(1, Math.abs(dx) / 110));
  }, { passive: true });
  document.addEventListener("touchend", async () => {
    if (!st) return;
    const { k, dx, an } = st; st = null;
    if (!an) return;
    const todo = k.classList.contains("a-zeile") && (S.aufgaben || []).find((x) => x.id === k.dataset.id);
    const d = todo ? null : eintrag(k.dataset.id);
    const fertig = Math.abs(dx) > 110 && (d || todo);
    k.style.transition = "transform .18s ease-out, opacity .18s";
    if (!fertig) { k.style.transform = ""; setTimeout(() => { k.classList.remove("wischt"); k.style.transition = ""; delete k.dataset.wisch; }, 200); return; }
    k.style.transform = `translateX(${dx > 0 ? 120 : -120}%)`; k.style.opacity = "0";
    if (navigator.vibrate) navigator.vibrate(12);
    if (todo) {
      if (dx > 0) return aAbhaken(todo, k);
      const vorher = { faellig: todo.faellig || "" }, morgen = plusTage(1);
      await aSpeichern(todo.id, { faellig: iso(morgen) });
      aRueckgaengig(`Auf morgen verschoben`, todo.id, vorher);
      return setTimeout(() => aNeu(), 200);
    }
    const alt = d.status, neu = dx > 0 ? "Interessant" : "Passt nicht";
    trefferAendern(d, { status: neu, gelesen: 1 }, `Status: ${alt} → ${neu} (gewischt)`).catch(() => {});
    setTimeout(() => inhalt(), 200);
    rueckgaengig(`${neu === "Interessant" ? "👍 Interessant" : "👎 Passt nicht"}: ${d.titel.slice(0, 34)}${d.titel.length > 34 ? "…" : ""}`, async () => {
      await trefferAendern(d, { status: alt }, `Status: ${neu} → ${alt} (rückgängig)`); inhalt();
    });
  });
})();
