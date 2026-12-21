// =====================================================================
//  Auftragsmanager – Reiter "Projekte": Anfrage → Angebot → Zusage → Rechnung
//  1. Angebot mit Paketpreis und fortlaufender Nummer (PDF)
//  2. „Kunde hat zugesagt“: Projektnummer, To-do mit Frist, Pipeline, Drive-Ordner + Projektliste
//  3. Rechnung aus Paket oder Stunden, festschreiben (Nummer), Buchung im Reiter Geld
//  Gesendet wird nur nach „Ja, senden“. Server-Teil: src/vorgaenge.js
// =====================================================================
"use strict";

const PJ = { liste: null, einst: null, postfaecher: {}, aktuell: null, filter: "Offen", seite: "Alle" };
const PJ_MARKE = { heizlast: "heizlast-profi.de", bim: "bimundcad.de" };
const PJ_FILTER = {
  "Offen": (v) => ["Angebot in Arbeit", "Angebot gesendet", "Beauftragt", "Rechnung gestellt"].includes(v.status),
  "Angebote": (v) => ["Angebot in Arbeit", "Angebot gesendet"].includes(v.status),
  "In Arbeit": (v) => v.status === "Beauftragt",
  "Rechnung offen": (v) => v.status === "Rechnung gestellt",
  "Bezahlt": (v) => v.status === "Bezahlt",
  "Abgelehnt": (v) => v.status === "Abgelehnt",
  "Alle": () => true,
};
const PJ_FARBE = { "Angebot in Arbeit": "", "Angebot gesendet": "blau", "Beauftragt": "lila", "Rechnung gestellt": "gelb", "Bezahlt": "gruen", "Abgelehnt": "rot" };
const pjEur = (n) => (Number(n) || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const pjSumme = (pos) => Math.round((pos || []).reduce((s, p) => s + (Number(p.menge) || 0) * (Number(p.preis) || 0), 0) * 100) / 100;
const pjDe = (s) => s ? de(datum(s)) : "";
const pjEintrag = (id) => (PJ.liste || []).find((v) => v.id === id);
const pjUrlNr = (v, nr) => `/api/vorgang/${encodeURIComponent(v.id)}/pdf?nr=${encodeURIComponent(nr)}`;
const pjUrl = (v, art, dl) => `/api/vorgang/${encodeURIComponent(v.id)}/pdf?art=${art}${dl ? "&download=1" : ""}`;
const pjZeit = (s) => s ? new Date(s).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const pjName = (v) => `${v.projekt_nr || ""} ${v.titel || ""}`.trim();

async function projekteLaden() {
  try {
    const r = await api("/vorgaenge");
    PJ.liste = r.vorgaenge || []; PJ.einst = r.einstellungen; PJ.postfaecher = r.postfaecher || {};
  } catch (e) { PJ.liste = PJ.liste || []; }
}
const pjOffenZahl = () => (PJ.liste || []).filter((v) => v.status === "Rechnung gestellt" || v.status === "Beauftragt").length;
function pjErsetzen(v) {
  const i = PJ.liste.findIndex((x) => x.id === v.id);
  // Die Verknüpfung zum Heizlast-Projekt kommt nur mit der Liste; beim Ersetzen nicht verlieren
  if (i >= 0 && !v.heizlast_id && PJ.liste[i].heizlast_id) v.heizlast_id = PJ.liste[i].heizlast_id;
  if (i >= 0) PJ.liste[i] = v; else PJ.liste.unshift(v);
  // Freigaben (nächster Schritt) im Hintergrund auffrischen
  if (typeof FG !== "undefined" && FG.daten && !FG.laeuft) { FG.laeuft = true; freigabenLaden().then(() => { FG.laeuft = false; if (S.reiter === "projekte" && PJ.aktuell === v.id) pjDetail(); }); }
}

async function projekte(el) {
  if (!PJ.liste) { el.innerHTML = `<p class="laden">Lade Projekte …</p>`; await projekteLaden(); }
  if (typeof FG !== "undefined" && !FG.daten && !FG.laeuft) { FG.laeuft = true; freigabenLaden().then(() => { FG.laeuft = false; if (S.reiter === "projekte") pjDetail(); }); }
  const e = PJ.einst || { absender: {} };
  const fehlt = [!e.absender.steuernummer && "Steuernummer", !e.absender.iban && "IBAN"].filter(Boolean);
  const nachSeite = PJ.liste.filter((v) => PJ.seite === "Alle" || v.marke === PJ.seite);
  const liste = nachSeite.filter(PJ_FILTER[PJ.filter] || (() => true));
  const offenSumme = PJ.liste.filter((v) => v.status === "Rechnung gestellt").reduce((s, v) => s + pjSumme(v.rechnung.positionen), 0);
  // Offen = alle noch nicht entschiedenen Angebote (Entwurf und gesendet)
  const angeboteOffen = PJ.liste.filter((v) => ["Angebot in Arbeit", "Angebot gesendet"].includes(v.status));
  const angebotSumme = angeboteOffen.reduce((s, v) => s + pjSumme(v.angebot.positionen), 0);
  const entwuerfe = angeboteOffen.filter((v) => v.status === "Angebot in Arbeit").length;
  el.innerHTML = `
    <div class="an-kopf karte">
      ${fehlt.length ? `<div class="an-fehler">⚠ Für Rechnungen fehlt noch: <b>${fehlt.join(" und ")}</b>. <a href="#" id="pj-einst-link">Jetzt eintragen</a> (Einstellungen → Firma und Absender)</div>` : ""}
      ${e.google && !e.google.eingerichtet ? `<div class="meta">Google Drive ist noch nicht verbunden: Ordner und Projektliste werden dann nicht automatisch angelegt. <a href="#" id="pj-google-link">Einrichten</a></div>` : ""}
      <div class="pj-zahlen">
        <div class="pj-kpi" data-f="Angebote" title="Angebote filtern"><b>${angeboteOffen.length}</b> Angebote offen <span class="meta">${pjEur(angebotSumme)}${entwuerfe ? ` · ${entwuerfe} noch nicht gesendet` : ""}</span></div>
        <div class="pj-kpi" data-f="In Arbeit" title="Projekte in Arbeit filtern"><b>${PJ.liste.filter((v) => v.status === "Beauftragt").length}</b> in Arbeit</div>
        <div class="pj-kpi" data-f="Rechnung offen" title="Offene Rechnungen filtern"><b>${PJ.liste.filter((v) => v.status === "Rechnung gestellt").length}</b> Rechnungen offen <span class="meta">${pjEur(offenSumme)}</span></div>
      </div>
      <div class="knoepfe">
        <button class="btn haupt" id="pj-neu">＋ Neues Angebot</button>
        <button class="btn" id="pj-einst">Einstellungen</button>
      </div>
      <div class="an-filter pj-seiten">${["Alle", "heizlast", "bim"].map((k) =>
        `<button class="btn klein ${k === PJ.seite ? "an" : ""}" data-s="${k}">${k === "Alle" ? "Alle Websites" : PJ_MARKE[k]}</button>`).join("")}</div>
      <div class="an-filter pj-status">${Object.keys(PJ_FILTER).map((f) =>
        `<button class="btn klein ${f === PJ.filter ? "an" : ""}" data-f="${f}">${f} <span class="meta">${nachSeite.filter(PJ_FILTER[f]).length}</span></button>`).join("")}</div>
    </div>
    <div class="zwei"><div class="liste" id="pj-liste"></div><div class="detail karte ${PJ.aktuell ? "" : "leer"}" id="pj-detail"></div></div>`;
  $("#pj-liste").innerHTML = liste.map(pjKarte).join("") ||
    `<div class="a-leer">${PJ.liste.length ? "Nichts in dieser Ansicht." : "Noch keine Projekte. Im Reiter Anfragen bei einer Anfrage auf „Angebot erstellen“ klicken oder hier ein neues Angebot anlegen."}</div>`;
  $("#pj-liste").onclick = (ev) => {
    const k = ev.target.closest(".eintrag");
    if (k) { PJ.aktuell = k.dataset.id; detailVerlauf(); pjDetail(); pjMarkiere(); }
  };
  el.querySelectorAll(".pj-status button, .pj-kpi").forEach((b) => b.onclick = () => { PJ.filter = b.dataset.f; projekte(el); });
  el.querySelectorAll(".pj-seiten button").forEach((b) => b.onclick = () => { PJ.seite = b.dataset.s; projekte(el); });
  $("#pj-neu").onclick = pjNeuDialog;
  $("#pj-einst").onclick = () => pjEinstellungen();
  const l1 = $("#pj-einst-link"); if (l1) l1.onclick = (ev) => { ev.preventDefault(); einstellungen(); };
  const l2 = $("#pj-google-link"); if (l2) l2.onclick = (ev) => { ev.preventDefault(); pjEinstellungen("google"); };
  pjDetail();
}
function pjMarkiere() { document.querySelectorAll("#pj-liste .eintrag").forEach((x) => x.classList.toggle("an", x.dataset.id === PJ.aktuell)); }

function pjKarte(v) {
  const betrag = v.rechnung.nummer ? pjSumme(v.rechnung.positionen) : pjSumme(v.angebot.positionen);
  const nr = [v.angebot.nummer, v.projekt_nr && "Projekt " + v.projekt_nr, v.rechnung.nummer].filter(Boolean).join(" · ");
  return `<div class="eintrag ${v.id === PJ.aktuell ? "an" : ""}" data-id="${esc(v.id)}">
    <div class="t">${esc(v.titel)}</div>
    <div class="meta">${esc(v.kunde.firma || v.kunde.name || "Kunde fehlt")} · ${esc(nr)}</div>
    <div class="chips"><span class="chip an-seite ${v.marke}">${v.marke === "bim" ? "BIM und CAD" : "Heizlast"}</span>
      <span class="chip ${PJ_FARBE[v.status] || ""}">${esc(v.status)}</span>
      ${betrag ? `<span class="chip">${pjEur(betrag)}</span>` : ""}
      ${v.frist && v.status === "Beauftragt" ? `<span class="chip ${datum(v.frist) < heute() ? "rot" : ""}">Frist ${pjDe(v.frist)}</span>` : ""}
      ${v.drive && v.drive.url ? `<span class="chip">📁 Drive</span>` : ""}</div></div>`;
}

// ---------------------------------------------------------------------
//  Detail: drei Schritte
// ---------------------------------------------------------------------
function pjDetail() {
  const el = $("#pj-detail");
  if (!el) return;
  const v = PJ.aktuell && pjEintrag(PJ.aktuell);
  if (!v) { el.classList.add("leer"); el.innerHTML = `<p class="meta">Links ein Projekt wählen.</p>`; return; }
  el.classList.remove("leer");
  const k = v.kunde || {};
  const a = v.angebot || {}, r = v.rechnung || {};
  const fest = !!r.festgeschrieben;
  const schritt = (n, titel, fertig, aktiv) => `<div class="pj-schritt ${fertig ? "fertig" : aktiv ? "aktiv" : ""}"><span>${fertig ? "✓" : n}</span>${titel}</div>`;
  const beauftragt = !!v.projekt_nr && v.status !== "Abgelehnt";
  el.innerHTML = `
    <button class="btn klein zurueck" id="zurueck">← Zurück zur Liste</button>
    <div class="feld"><input id="pj-titel" class="pj-titel" value="${esc(v.titel)}" title="Projekttitel"></div>
    <div class="meta"><span class="chip an-seite ${v.marke}">${PJ_MARKE[v.marke]}</span> <span class="chip ${PJ_FARBE[v.status] || ""}">${esc(v.status)}</span>
      ${v.projekt_nr ? ` · Projekt <b>${esc(v.projekt_nr)}</b>` : ""}${v.drive && v.drive.url ? ` · <a href="${esc(v.drive.url)}" target="_blank" rel="noopener">Drive-Ordner öffnen</a>` : ""}</div>
    ${v.marke === "heizlast" ? `<div class="knoepfe pj-hl">${v.heizlast_id
      ? `<button class="btn haupt" id="pj-hl-oeffnen">🔥 Heizlast öffnen</button><span class="meta">Raumweise Berechnung zu diesem Projekt</span>`
      : `<button class="btn" id="pj-hl-anlegen">🔥 Heizlast-Projekt anlegen</button><span class="meta">${beauftragt ? "" : "passiert sonst automatisch bei „Kunde hat zugesagt“"}</span>`}</div>` : ""}
    ${(() => { // Autopilot: nächster Schritt zu diesem Projekt (public/freigaben.js)
      const n = typeof fgFuerVorgang === "function" && fgFuerVorgang(v.id);
      return n ? `<div class="pj-naechster"><span>👉 <b>Nächster Schritt:</b> ${esc(n.titel)}${n.betrag ? " · " + pjEur(n.betrag) : ""}${(n.fehlt || []).length ? ` <span class="chip rot">fehlt: ${esc(n.fehlt.join(", "))}</span>` : ""}</span>
        <button class="btn klein haupt" id="pj-fg" data-fg="${esc(n.id)}">In Freigaben ansehen</button></div>` : "";
    })()}
    <div class="pj-schritte">${schritt(1, "Angebot", !!a.gesendet_am || beauftragt, !beauftragt)}${schritt(2, "Auftrag", beauftragt, beauftragt && !fest)}${schritt(3, "Rechnung", fest, false)}</div>

    ${(() => {
      const fehltK = [!(k.name || k.firma) && "Name", !k.strasse && "Straße", !k.ort && "PLZ und Ort"].filter(Boolean);
      const pf = (key, label, extra = "") => `<div class="feld"><label for="pk-${key}">${label}${["name", "strasse", "ort"].includes(key) ? ' <span class="pflicht" title="Pflicht auf der Rechnung">*</span>' : ""}</label>
        <input id="pk-${key}" data-k="${key}" value="${esc(k[key] || "")}" ${["strasse", "ort"].includes(key) && !k[key] ? 'class="fehlt" aria-invalid="true"' : ""} ${extra}></div>`;
      return `<details class="an-block" ${fehltK.length && !fest ? "open" : ""}><summary><b>Kunde</b> · ${esc([k.firma, [k.anrede, k.name].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "noch leer")}${k.strasse ? " · " + esc(k.strasse) : ""}${k.ort ? " · " + esc(k.ort) : ""}
        ${fehltK.length ? `<span class="chip rot">fehlt: ${fehltK.join(", ")}</span>` : ""}</summary>
      <div class="reihe">
        <div class="feld pj-anrede"><label for="pk-anrede">Anrede</label><select id="pk-anrede" data-k="anrede" ${fest ? "disabled" : ""}>${["", "Frau", "Herr"].map((x) => `<option value="${x}" ${x === (k.anrede || "") ? "selected" : ""}>${x || "–"}</option>`).join("")}</select></div>
        ${pf("name", "Name / Ansprechpartner", 'autocomplete="name"')}
        ${pf("firma", "Firma (optional)", 'autocomplete="organization"')}
      </div>
      <div class="reihe">${pf("strasse", "Straße und Hausnummer", 'autocomplete="street-address"')}${pf("ort", "PLZ und Ort", 'autocomplete="address-level2"')}</div>
      <div class="reihe">
        ${pf("mail", "E-Mail", 'type="email" autocomplete="email"')}
        <div class="feld"><label for="pj-marke">Website / Absender</label><select id="pj-marke" ${fest ? "disabled" : ""}>${Object.entries(PJ_MARKE).map(([x, t]) => `<option value="${x}" ${x === v.marke ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      </div>
      <div class="reihe">${pf("leitweg", "Leitweg-ID / Käuferreferenz (für E-Rechnung)", 'placeholder="nur bei Behörden nötig, z. B. 05315-12345-67"')}${pf("bestellnummer", "Bestellnummer des Kunden (optional)")}</div>
      <p class="hinweis">* Die vollständige Anschrift ist Pflicht auf der Rechnung.${v.anfrage_id ? " Vorbelegt aus der Anfrage, bitte prüfen." : ""}${fest ? " Nach dem Festschreiben lassen sich nur noch E-Mail, Leitweg-ID und Bestellnummer ändern." : ""}</p>
    </details>`;
    })()}

    <details class="an-block pj-block" ${beauftragt ? "" : "open"}>
      <summary><h3>1. Angebot ${esc(a.nummer || "")} · ${pjEur(pjSumme(a.positionen))} ${a.gesendet_am ? `<span class="chip gruen">gesendet ${pjZeit(a.gesendet_am)}</span>` : ""}${a.online_beauftragt ? ` <span class="chip gruen">online beauftragt ${pjZeit(a.online_beauftragt.zeit)}</span>` : ""}</h3></summary>
      ${pjBelegEditor("an", a, false)}
      <div class="pj-il" id="pj-il"><p class="meta">Infoliste für den Kunden wird geladen …</p></div>
      <div class="knoepfe">
        <button class="btn" id="pj-an-speichern">Speichern</button>
        <button class="btn" id="pj-an-pdf">PDF ansehen</button>
        <button class="btn ${a.gesendet_am ? "" : "haupt"}" id="pj-an-senden">${a.gesendet_am ? "Nochmal senden …" : "Per Mail senden …"}</button>
        ${typeof kundenLinkZeigen === "function" ? `<button class="btn" id="pj-an-link" title="Link, über den der Kunde das Angebot online beauftragt">🔗 Annahme-Link</button>` : ""}
      </div>
    </details>

    <div class="an-block">
      <h3>2. Auftrag</h3>
      ${beauftragt ? `
        <p>Beauftragt als Projekt <b>${esc(v.projekt_nr)}</b>${v.frist ? `, Frist <b>${pjDe(v.frist)}</b> (${tageText(datum(v.frist))})` : ""}.</p>
        <div class="reihe"><div class="feld"><label>Frist</label><input type="date" id="pj-frist" value="${esc(v.frist || "")}"></div></div>
        <div class="knoepfe">
          ${window.zeitStarten ? `<button class="btn" id="pj-zeit">⏱ Zeit starten</button>` : ""}
          ${v.drive && v.drive.url ? `<a class="btn" href="${esc(v.drive.url)}" target="_blank" rel="noopener">📁 Drive-Ordner</a>` : `<button class="btn" id="pj-drive">Drive-Ordner anlegen</button>`}
        </div>
        <p class="hinweis">Zeiten unter dem Projekt „${esc(pjName(v))}“ kann die Rechnung übernehmen.</p>`
      : v.status === "Abgelehnt" ? `<p class="meta">Der Kunde hat abgelehnt.</p><button class="btn" id="pj-wieder">Wieder öffnen</button>`
      : `
        <div class="reihe">
          <div class="feld"><label>Frist (Lieferung bis)</label><input type="date" id="pj-frist" value="${esc(v.frist || iso(plusTage(v.marke === "bim" ? 7 : 3)))}"></div>
        </div>
        <label class="pj-check"><input type="checkbox" id="pj-todo" checked> To-do mit dieser Frist anlegen</label>
        <label class="pj-check"><input type="checkbox" id="pj-gdrive" ${PJ.einst.google.eingerichtet ? "checked" : "disabled"}> Drive-Ordner und Zeile in der Projektliste anlegen${PJ.einst.google.eingerichtet ? "" : " (Google noch nicht verbunden)"}</label>
        <div class="knoepfe">
          <button class="btn haupt" id="pj-zusage">Kunde hat zugesagt</button>
          <button class="btn" id="pj-abgelehnt">Abgelehnt</button>
        </div>`}
    </div>

    ${pjControlling(v)}

    ${typeof pjIfcBlock === "function" ? pjIfcBlock(v) : ""}

    <div class="an-block">
      <h3>3. Rechnung ${esc(r.nummer || "")} ${fest ? `<span class="chip ${v.status === "Bezahlt" ? "gruen" : "gelb"}">${v.status === "Bezahlt" ? "bezahlt" : "offen"}</span>` : ""}
        ${r.gesendet_am ? `<span class="chip gruen">gesendet ${pjZeit(r.gesendet_am)}</span>` : ""}</h3>
      ${!beauftragt && !fest && !(r.positionen || []).length ? `<p class="meta">Kommt nach der Zusage des Kunden.</p>` : !(r.positionen || []).length && !fest ? pjRechnungStart(v) : `
        ${fest ? pjBelegLesen_(r) : pjBelegEditor("re", r, false)}
        <div class="knoepfe">
          ${fest ? "" : `<button class="btn" id="pj-re-speichern">Entwurf speichern</button>`}
          <button class="btn" id="pj-re-pdf">${fest ? "PDF ansehen" : "Vorschau (PDF)"}</button>
          ${fest ? `<button class="btn ${r.gesendet_am ? "" : "haupt"}" id="pj-re-senden">${r.gesendet_am ? "Nochmal senden …" : "Per Mail senden …"}</button>
                    ${v.status !== "Bezahlt" ? `<button class="btn" id="pj-bezahlt">Bezahlt</button>` : ""}
                    <button class="btn" id="pj-geld">Im Reiter Geld</button>
                    <button class="btn" id="pj-xrechnung" title="XRechnung für Behörden und Firmen, die eine E-Rechnung verlangen">🧾 E-Rechnung (XML)</button>
                    <button class="btn" id="pj-storno" style="color:var(--rot)">Stornieren …</button>`
                 : `<button class="btn haupt" id="pj-fest">Rechnung festschreiben</button>`}
        </div>
        ${fest ? `<p class="hinweis">Festgeschrieben am ${pjDe(r.festgeschrieben.slice(0, 10))}. Die Rechnung kann nicht mehr geändert werden. Ist etwas falsch: „Stornieren …“ schreibt eine Stornorechnung und legt einen neuen Entwurf an.</p>`
               : `<p class="hinweis">„Festschreiben“ vergibt die nächste Rechnungsnummer (${esc(PJ.einst.naechste ? "RE-" + PJ.einst.jahr + "-" + String(PJ.einst.naechste.rechnung).padStart(3, "0") : "")}), bucht sie als offene Einnahme im Reiter Geld und sperrt sie gegen Änderungen. Gesendet wird erst danach, auf deinen Klick.</p>`}`}
    </div>

    ${pjAbschlaege(v)}

    ${(r.frueher || []).length ? `<details class="an-block"><summary><b>Stornierte Rechnungen</b> (${r.frueher.length})</summary>
      ${r.frueher.map((f) => `<div class="pj-frueher"><span><s>${esc(f.nummer)}</s> vom ${pjDe(f.datum)} · ${pjEur(pjSumme(f.positionen))} <span class="meta">storniert durch ${esc(f.storno ? f.storno.nummer : "")}${f.storno_grund ? ": " + esc(f.storno_grund) : ""}</span></span>
        <span><a class="btn klein" href="${pjUrlNr(v, f.nummer)}" target="_blank" rel="noopener">Rechnung (PDF)</a>${f.storno ? ` <a class="btn klein" href="${pjUrlNr(v, f.storno.nummer)}" target="_blank" rel="noopener">Storno (PDF)</a>` : ""}</span></div>`).join("")}
      <p class="hinweis">Beide bleiben aufbewahrt (GoBD). Die Stornorechnung schickst du dem Kunden zusammen mit der neuen Rechnung.</p></details>` : ""}

    <div class="feld"><label>Notiz</label><textarea id="pj-notiz" rows="2">${esc(v.notiz || "")}</textarea></div>
    <details class="an-block"><summary>Verlauf</summary>${(v.verlauf || []).slice().reverse().map(([z, t]) => `<div class="meta">${esc(z)} – ${esc(t)}</div>`).join("")}</details>
    <div class="knoepfe">${fest ? "" : `<button class="btn" id="pj-loeschen" style="color:var(--rot)">Projekt löschen</button>`}
      ${v.anfrage_id ? `<button class="btn" id="pj-anfrage">Zur Anfrage</button>` : ""}
      ${typeof kontaktOeffnen === "function" && (k.name || k.firma || k.mail) ? `<button class="btn" id="pj-kontakt">👤 Kundenakte</button>` : ""}</div>`;
  pjBinden(el, v);
  if (typeof pjIfcBinden === "function") pjIfcBinden(v); // Gebäudemodell (IFC), public/projekte-ifc.js
  const ko = $("#pj-kontakt"); if (ko) ko.onclick = () => kontaktOeffnen(k.firma || k.name, k.mail);
}

// Editor für Angebot (p="an") oder Rechnung (p="re")
function pjBelegEditor(p, b, gesperrt) {
  const d = gesperrt ? "disabled" : "";
  const pos = b.positionen || [];
  const paket = PJ.einst.pakete || {};
  const v = pjEintrag(PJ.aktuell);
  return `
    <div class="reihe">
      <div class="feld"><label>Datum</label><input type="date" id="${p}-datum" value="${esc(b.datum || iso(heute()))}" ${d}></div>
      ${p === "an" ? `<div class="feld"><label>Gültig bis</label><input type="date" id="${p}-gueltig" value="${esc(b.gueltig_bis || "")}" ${d}></div>`
        : `<div class="feld"><label>Leistung von</label><input type="date" id="${p}-von" value="${esc(b.leistung_von || "")}" ${d}></div>
           <div class="feld"><label>Leistung bis</label><input type="date" id="${p}-bis" value="${esc(b.leistung_bis || "")}" ${d}></div>`}
    </div>
    <div class="feld"><label>Betreff</label><input id="${p}-betreff" value="${esc(b.betreff || "")}" ${d}></div>
    <div class="feld"><label>Einleitung</label><textarea id="${p}-einleitung" rows="2" ${d}>${esc(b.einleitung || "")}</textarea></div>
    <label class="pj-pos-titel">Positionen</label><div class="pj-pos" id="${p}-pos">
      ${pos.map((x, i) => pjPosZeile(p, x, i, gesperrt)).join("")}
    </div>
    ${gesperrt ? "" : `<div class="knoepfe">
      <button class="btn klein" id="${p}-plus">＋ Position</button>
      <select id="${p}-paket" class="btn klein"><option value="">＋ Paket einfügen …</option>${(paket[v.marke] || []).map((x, i) =>
        `<option value="${i}">${esc(x.text.slice(0, 60))}${x.text.length > 60 ? "…" : ""} (${x.stunden ? "je Std." : x.preis ? pjEur(x.preis) : "Preis eintragen"})</option>`).join("")}</select>
      ${p === "an" && typeof hoaiDialog === "function" ? `<button class="btn klein" id="an-hoai" title="Honorar nach HOAI für TGA-Planung berechnen">📐 HOAI-Honorar TGA${b.hoai ? " (ändern)" : ""}</button>` : ""}
      ${p === "an" && typeof preisDialog === "function" ? `<button class="btn klein" id="an-preis" title="Festpreis mit Eilzuschlag, Wohneinheiten und Partnerrabatt">🧮 Preisrechner</button>` : ""}</div>`}
    ${pos.some((x) => !Number(x.preis)) && !gesperrt ? `<p class="an-fehler pj-ohne-preis">⚠ Mindestens eine Position hat noch keinen Preis.</p>` : ""}
    <div class="pj-summe">${p === "re" ? "Rechnungsbetrag" : "Gesamtbetrag"}: <b id="${p}-summe">${pjEur(pjSumme(pos))}</b> <span class="meta">(Kleinunternehmer, ohne USt.)</span></div>
    <div class="feld"><label>Schlusstext</label><textarea id="${p}-schluss" rows="3" ${d}>${esc(b.schluss || "")}</textarea></div>`;
}
function pjPosZeile(p, x, i, gesperrt) {
  const d = gesperrt ? "disabled" : "";
  return `<div class="pj-pos-zeile" data-i="${i}">
    <textarea class="pp-text" rows="${Math.min(8, Math.max(3, String(x.text || "").split("\n").length + 1))}" placeholder="Leistung" ${d}>${esc(x.text || "")}</textarea>
    <div class="pp-zahlen">
      <label>Menge<input class="pp-menge" inputmode="decimal" value="${esc(String(x.menge ?? 1).replace(".", ","))}" ${d}></label>
      <label>Einheit<input class="pp-einheit" value="${esc(x.einheit || "")}" ${d}></label>
      <label>Einzelpreis €<input class="pp-preis" inputmode="decimal" value="${esc(x.preis ? String(x.preis).replace(".", ",") : "")}" ${d}></label>
      <span class="pp-betrag">${pjEur((Number(x.menge) || 0) * (Number(x.preis) || 0))}</span>
      ${gesperrt ? "" : `<button class="btn klein pp-weg" title="Position löschen">✕</button>`}
    </div></div>`;
}
function pjPositionenLesen(p) {
  return [...document.querySelectorAll(`#${p}-pos .pj-pos-zeile`)].map((z) => ({
    text: $(".pp-text", z).value.trim(), menge: alsEuro($(".pp-menge", z).value) ?? 0,
    einheit: $(".pp-einheit", z).value.trim(), preis: alsEuro($(".pp-preis", z).value) ?? 0,
  })).filter((x) => x.text || x.preis);
}
function pjBelegLesen(p) {
  const w = (id) => { const e = $("#" + p + "-" + id); return e ? e.value : undefined; };
  const b = { datum: w("datum"), betreff: w("betreff"), einleitung: w("einleitung"), schluss: w("schluss"), positionen: pjPositionenLesen(p) };
  if (p === "an") b.gueltig_bis = w("gueltig");
  else { b.leistung_von = w("von"); b.leistung_bis = w("bis"); }
  return b;
}

// Festgeschriebene Rechnung nur anzeigen
function pjBelegLesen_(b) {
  return `<table class="g-tab pj-lesen">
    <tr><td>Datum</td><td>${pjDe(b.datum)}</td><td>Zahlbar bis</td><td>${pjDe(b.faellig)}</td></tr>
    <tr><td>Leistung</td><td colspan="3">${b.leistung_von && b.leistung_von !== b.leistung_bis ? pjDe(b.leistung_von) + " – " : ""}${pjDe(b.leistung_bis)}</td></tr>
    <tr><td>Betreff</td><td colspan="3">${esc(b.betreff || "")}</td></tr></table>
    <table class="g-tab pj-lesen">${(b.positionen || []).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.text)}</td>
      <td class="z">${String(x.menge).replace(".", ",")} ${esc(x.einheit || "")}</td><td class="z">${pjEur((Number(x.menge) || 0) * (Number(x.preis) || 0))}</td></tr>`).join("")}
      <tr><td></td><td><b>Rechnungsbetrag</b></td><td></td><td class="z"><b>${pjEur(pjSumme(b.positionen))}</b></td></tr></table>`;
}

// Soll/Ist wie im Projektcontrolling von Büro-Software: Honorar gegen erfasste Stunden
function pjZeitenAlle(v) {
  if (typeof Z === "undefined") return [];
  const n = pjName(v);
  return Z.zeiten.filter((z) => z.ende && (z.bezug === "v:" + v.id || (z.projekt && (z.projekt === n || (v.projekt_nr && z.projekt.startsWith(v.projekt_nr))))));
}
function pjSollIst(v, zeiten, ziel) {
  const r = v.rechnung || {};
  const honorar = r.festgeschrieben ? pjSumme(r.positionen) : pjSumme((v.angebot || {}).positionen);
  const minuten = zeiten.reduce((s, z) => s + (Number(z.minuten) || 0), 0);
  const stunden = Math.round(minuten / 6) / 10;
  const satz = stunden > 0 ? Math.round(honorar / stunden) : null;
  const budget = ziel > 0 ? Math.round(honorar / ziel * 10) / 10 : null;     // so viele Stunden „darf“ das Projekt kosten
  const ampel = satz == null ? "" : satz >= ziel ? "gruen" : satz >= ziel * 0.75 ? "gelb" : "rot";
  return { honorar, stunden, satz, budget, ampel, rest: budget != null ? Math.round((budget - stunden) * 10) / 10 : null };
}
function pjControlling(v) {
  const zeiten = pjZeitenAlle(v);
  const beauftragt = !!v.projekt_nr && v.status !== "Abgelehnt";
  if (!beauftragt && !zeiten.length) return "";
  const ziel = Number(String(S.einst.stundensatz || "").replace(",", ".")) || 60;
  const c = pjSollIst(v, zeiten, ziel);
  const zahl = (n) => (n == null ? "–" : n.toLocaleString("de-DE"));
  return `<div class="an-block">
    <h3>Soll / Ist</h3>
    <div class="pj-ctrl">
      <div><b>${pjEur(c.honorar)}</b><span>Honorar (${(v.rechnung || {}).festgeschrieben ? "Rechnung" : "Angebot"})</span></div>
      <div><b>${zahl(c.budget)} h</b><span>Stundenbudget bei ${ziel} €/h</span></div>
      <div class="${c.rest != null && c.rest < 0 ? "rot" : ""}"><b>${zahl(c.stunden)} h</b><span>erfasst${c.rest != null ? ` · ${c.rest >= 0 ? "noch " + zahl(c.rest) + " h frei" : zahl(-c.rest) + " h drüber"}` : ""}</span></div>
      <div class="${c.ampel}"><b>${c.satz == null ? "–" : c.satz + " €/h"}</b><span>tatsächlicher Stundensatz</span></div>
    </div>
    <p class="hinweis">${zeiten.length ? `${zeiten.length} Zeiteinträge zu diesem Projekt.` : "Noch keine Zeiten erfasst. Mit „⏱ Zeit starten“ siehst du hier, ob sich das Projekt lohnt."} Ziel-Stundensatz änderst du unter Menü → Einstellungen → Standort und Stundensatz.</p>
  </div>`;
}

// Rechnung beginnen: aus Angebot (Paket) oder aus erfassten Stunden
function pjZeitenOffen(v) {
  if (typeof Z === "undefined") return [];
  const n = pjName(v);
  return Z.zeiten.filter((z) => z.ende && !z.abgerechnet && (z.bezug === "v:" + v.id || (z.projekt && (z.projekt === n || (v.projekt_nr && z.projekt.startsWith(v.projekt_nr))))));
}
// ---------------------------------------------------------------------
//  Abschlagsrechnungen (§ 632a BGB): je Leistungsstand, mit eigener Nummer, sofort gebucht.
//  Die Schlussrechnung zieht sie beim Festschreiben automatisch ab (Server: src/vorgaenge.js).
// ---------------------------------------------------------------------
const pjAbschlagGueltig = (r) => ((r && r.abschlaege) || []).filter((a) => !a.storno);
const pjAbgerechnet = (r) => pjAbschlagGueltig(r).reduce((s, a) => s + pjSumme(a.positionen), 0);
function pjAbschlaege(v) {
  const r = v.rechnung || {}, l = r.abschlaege || [], fest = !!r.festgeschrieben;
  if (!l.length && (fest || !v.projekt_nr || v.status === "Abgelehnt")) return "";
  return `<div class="an-block" id="pj-abschlaege">
    <h3>Abschlagsrechnungen${l.length ? ` <span class="meta">${pjEur(pjAbgerechnet(r))} abgerechnet</span>` : ""}</h3>
    ${l.length ? l.map((a) => `<div class="pj-frueher"><span>${a.storno ? "<s>" : ""}${a.abschlag}. Abschlag <b>${esc(a.nummer)}</b> vom ${pjDe(a.datum)} · ${pjEur(pjSumme(a.positionen))}${a.storno ? "</s>" : ""}
        ${a.storno ? `<span class="meta">storniert durch ${esc(a.storno.nummer)}${a.storno_grund ? ": " + esc(a.storno_grund) : ""}</span>` : ""}</span>
      <span><a class="btn klein" href="${pjUrlNr(v, a.nummer)}" target="_blank" rel="noopener">PDF</a>${a.storno ? ` <a class="btn klein" href="${pjUrlNr(v, a.storno.nummer)}" target="_blank" rel="noopener">Storno (PDF)</a>`
        : fest ? "" : ` <button class="btn klein pj-ab-storno" data-nr="${esc(a.nummer)}" style="color:var(--rot)">Stornieren …</button>`}</span></div>`).join("")
      : `<p class="meta">Bei längeren Projekten (z. B. TGA-Planung über mehrere Leistungsphasen) rechnest du den erreichten Leistungsstand vorab ab.</p>`}
    ${fest ? "" : `<div class="knoepfe"><button class="btn" id="pj-abschlag">Abschlagsrechnung stellen …</button></div>
      ${l.length ? `<p class="hinweis">Die Schlussrechnung zieht alle Abschläge beim Festschreiben automatisch ab. In der Vorschau siehst du die Abzüge schon.</p>` : ""}`}
  </div>`;
}

// Leistungsstand je LPH aus dem HOAI-Rechner des Angebots (null = Angebot ohne HOAI-Rechner)
function pjHoaiPhasen(v) {
  const h = v.angebot && v.angebot.hoai;
  if (!h || typeof hoaiRechnen !== "function") return null;
  const erg = hoaiRechnen(h);
  if (erg.fehler.length || !erg.honorar) return null;
  const faktor = erg.gesamt / erg.honorar; // Umbauzuschlag und Nebenkosten anteilig
  return erg.lph.map((n) => ({ nr: n, name: HOAI_LPH[n - 1][1],
    betrag: Math.round(erg.gruppen.reduce((s, g) => s + ((g.phasen.find((p) => p.nr === n) || {}).betrag || 0), 0) * faktor * 100) / 100 }));
}

// Betrag für den nächsten Abschlag: Leistungsstand minus bisher abgerechnet (auch für Tests)
function pjAbschlagBetrag(phasen, basis, stand, bisher) {
  let gesamt = 0; const teile = [];
  if (phasen) {
    for (const p of phasen) {
      const pz = Math.min(100, Math.max(0, Number(stand[p.nr]) || 0));
      gesamt += Math.round(p.betrag * pz) / 100; if (pz) teile.push(`LPH ${p.nr} ${pz} %`);
    }
  } else if (basis) {
    const pz = Math.min(100, Math.max(0, Number(stand.gesamt) || 0));
    gesamt = Math.round(basis * pz) / 100; if (pz) teile.push(`${pz} % der vereinbarten Leistung`);
  }
  gesamt = Math.round(gesamt * 100) / 100;
  return { gesamt, rest: Math.round((gesamt - bisher) * 100) / 100, teile };
}

function pjAbschlagDialog(v, fertig) {
  const r = v.rechnung || {};
  const bisher = pjAbgerechnet(r);
  const phasen = pjHoaiPhasen(v);
  const basis = pjSumme(v.angebot.positionen);
  const n = (r.abschlaege || []).length + 1;
  const stand = r.abschlag_stand || {}; // letzter Leistungsstand, damit der nächste Abschlag dort weitermacht
  dialog(`<h2>${n}. Abschlagsrechnung</h2>
    ${phasen ? `<p class="meta">Leistungsstand je Leistungsphase in Prozent (aus dem HOAI-Rechner des Angebots, mit Umbauzuschlag und Nebenkosten).</p>
      <div class="ab-scroll"><table class="g-tab ab-tab"><tr><th>LPH</th><th class="z ab-h">Honorar</th><th class="z">erbracht %</th><th class="z">Betrag</th></tr>
      ${phasen.map((p) => `<tr><td>${p.nr} ${esc(p.name)}</td><td class="z ab-h">${pjEur(p.betrag)}</td>
        <td class="z"><input class="ab-pz" data-nr="${p.nr}" inputmode="numeric" value="${Number(stand[p.nr]) || 0}"></td><td class="z ab-b" data-nr="${p.nr}"></td></tr>`).join("")}</table></div>`
    : basis ? `<div class="feld"><label for="ab-pz">Leistungsstand in Prozent des Angebots (${pjEur(basis)})</label><input id="ab-pz" class="ab-pz-g" inputmode="numeric" value="${Number(stand.gesamt) || ""}" placeholder="z. B. 40"></div>`
    : `<p class="meta">Das Angebot hat keinen Betrag. Trag den Abschlag direkt ein.</p>`}
    <div class="meta" id="ab-info"></div>
    <div class="reihe">
      <div class="feld"><label for="ab-betrag">Dieser Abschlag (€)</label><input id="ab-betrag" inputmode="decimal"></div>
      <div class="feld"><label for="ab-bis">Leistungsstand bis</label><input type="date" id="ab-bis" value="${iso(heute())}"></div>
    </div>
    <div class="feld"><label for="ab-text">Text auf der Rechnung</label><textarea id="ab-text" rows="5"></textarea></div>
    <p class="hinweis">Die Abschlagsrechnung bekommt sofort eine Rechnungsnummer und wird im Reiter Geld als offene Einnahme gebucht. Gesendet wird nichts, das PDF schickst du selbst oder über „Per Mail senden“ der Schlussrechnung.</p>
    <div class="knoepfe"><button class="btn haupt" id="ja">Abschlagsrechnung stellen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const zahl = (t) => Number(String(t || "").replace(/\./g, "").replace(",", ".")) || 0;
    const standLesen = () => {
      const st = {};
      if (phasen) hg.querySelectorAll(".ab-pz").forEach((i) => { st[i.dataset.nr] = zahl(i.value); }); else if (basis) st.gesamt = zahl($("#ab-pz", hg).value);
      return st;
    };
    const neuRechnen = () => {
      const x = pjAbschlagBetrag(phasen, basis, standLesen(), bisher);
      if (phasen) for (const p of phasen) { const pz = Math.min(100, zahl($(`.ab-pz[data-nr="${p.nr}"]`, hg).value)); $(`.ab-b[data-nr="${p.nr}"]`, hg).textContent = pz > 0 ? pjEur(Math.round(p.betrag * pz) / 100) : "–"; }
      $("#ab-info", hg).innerHTML = phasen || basis ? `Leistungsstand <b>${pjEur(x.gesamt)}</b>${bisher ? ` − bisher abgerechnet ${pjEur(bisher)}` : ""} = <b>${pjEur(Math.max(0, x.rest))}</b>`
        + (x.rest < 0 ? ` <span class="an-fehler">Es ist schon mehr abgerechnet als der Leistungsstand.</span>` : "") : "";
      if (phasen || basis) $("#ab-betrag", hg).value = x.rest > 0 ? x.rest.toFixed(2).replace(".", ",") : "";
      $("#ab-text", hg).value = `${n}. Abschlag ${v.titel || ""}`.trim() + (x.teile.length ? `\nLeistungsstand: ${x.teile.join(", ")}` : "")
        + (bisher ? `\nabzüglich bisheriger Abschläge ${pjEur(bisher)}` : "");
    };
    hg.querySelectorAll(".ab-pz, .ab-pz-g").forEach((i) => { i.oninput = neuRechnen; });
    neuRechnen();
    $("#ja", hg).onclick = async (e) => {
      const betrag = zahl($("#ab-betrag", hg).value);
      if (!(betrag > 0)) { $("#ab-betrag", hg).classList.add("fehlt"); return toast("Bitte einen Betrag eintragen"); }
      e.target.disabled = true; e.target.textContent = "Stelle Abschlag …";
      try {
        const x = await speichere(`/vorgang/${encodeURIComponent(v.id)}/abschlag`, "POST", { leistung_bis: $("#ab-bis", hg).value, stand: standLesen(),
          betreff: `${n}. Abschlagsrechnung ${v.titel || ""}`.trim(), positionen: [{ text: $("#ab-text", hg).value.trim() || `${n}. Abschlag`, menge: 1, einheit: "psch.", preis: betrag }] });
        hg.remove();
        toast(`Abschlagsrechnung ${x.nummer} gestellt und im Reiter Geld gebucht.`, 6000);
        oeffnen(pjUrlNr(v, x.nummer));
        if (window.geldLaden) geldLaden().catch(() => {});
        await projekteLaden();
        if (fertig) await fertig(x);
      } catch (err) { e.target.disabled = false; e.target.textContent = "Abschlagsrechnung stellen"; }
    };
  });
}

function pjRechnungStart(v) {
  const zt = pjZeitenOffen(v);
  const min = zt.reduce((s, z) => s + (Number(z.minuten) || 0), 0);
  return `<p class="meta">Noch keine Rechnung. Womit soll sie gefüllt werden?</p>
    <div class="knoepfe">
      <button class="btn haupt" id="pj-re-angebot" ${(v.angebot.positionen || []).length ? "" : "disabled"}>Aus dem Angebot (${pjEur(pjSumme(v.angebot.positionen))})</button>
      <button class="btn" id="pj-re-stunden" ${zt.length ? "" : "disabled title=\"Keine offenen Zeiten zu diesem Projekt\""}>Aus Stunden (${(Math.round(min / 6) / 10).toLocaleString("de-DE")} Std. offen)</button>
      <button class="btn" id="pj-re-leer">Leer beginnen</button>
    </div>`;
}

function pjBinden(el, v) {
  const id = encodeURIComponent(v.id);
  const neu = async (r) => { if (r && r.vorgang) pjErsetzen(r.vorgang); projekte($("#inhalt")); };
  const put = async (felder) => { const r = await speichere("/vorgang/" + id, "PUT", felder); pjErsetzen(r.vorgang); return r.vorgang; };
  const zu = $("#zurueck"); if (zu) zu.onclick = () => history.back();
  const fg = $("#pj-fg"); if (fg) fg.onclick = () => fgZeigen(fg.dataset.fg);
  $("#pj-titel").onchange = async (e) => { await put({ titel: e.target.value }); projekte($("#inhalt")); };
  el.querySelectorAll("[data-k]").forEach((i) => i.onchange = async () => {
    const x = await put({ kunde: { [i.dataset.k]: i.value.trim() } });
    i.classList.toggle("fehlt", ["strasse", "ort"].includes(i.dataset.k) && !i.value.trim());
    // Anrede/Name geändert: der Server zieht die erste Zeile der Einleitung mit
    const ein = $("#an-einleitung");
    if (ein && x.angebot && x.angebot.einleitung && ein.value !== x.angebot.einleitung && ein.value.split("\n").slice(1).join("\n") === x.angebot.einleitung.split("\n").slice(1).join("\n")) ein.value = x.angebot.einleitung;
    toast("Gespeichert");
  });
  const hlo = $("#pj-hl-oeffnen"); if (hlo) hlo.onclick = () => heizlastOeffnen(v.heizlast_id);
  const hla = $("#pj-hl-anlegen"); if (hla) hla.onclick = async () => {
    hla.disabled = true;
    try {
      const r = await speichere(`/vorgang/${id}/heizlast-projekt`, "POST", {});
      pjErsetzen(r.vorgang); if (typeof HL !== "undefined") HL.liste = null;
      toast(r.neu ? "Heizlast-Projekt angelegt" : "Mit dem vorhandenen Heizlast-Projekt verknüpft", 4000);
      pjDetail();
    } catch (e) { hla.disabled = false; }
  };
  const mk = $("#pj-marke"); if (mk) mk.onchange = async () => { await put({ marke: mk.value }); projekte($("#inhalt")); };
  $("#pj-notiz").onchange = (e) => put({ notiz: e.target.value });

  // Positionen: live rechnen, hinzufügen, löschen, Paket einfügen
  for (const p of ["an", "re"]) {
    const box = $("#" + p + "-pos");
    if (!box) continue;
    const rechne = () => {
      box.querySelectorAll(".pj-pos-zeile").forEach((z) => { $(".pp-betrag", z).textContent = pjEur((alsEuro($(".pp-menge", z).value) || 0) * (alsEuro($(".pp-preis", z).value) || 0)); });
      $("#" + p + "-summe").textContent = pjEur(pjSumme(pjPositionenLesen(p)));
    };
    box.oninput = rechne;
    box.onclick = (e) => { const w = e.target.closest(".pp-weg"); if (w) { w.closest(".pj-pos-zeile").remove(); rechne(); } };
    const dazu = (x) => { box.insertAdjacentHTML("beforeend", pjPosZeile(p, x, box.children.length, false)); rechne(); };
    const plus = $("#" + p + "-plus"); if (plus) plus.onclick = () => dazu({ text: "", menge: 1, einheit: "psch.", preis: 0 });
    const pk = $("#" + p + "-paket"); if (pk) pk.onchange = () => {
      const x = (PJ.einst.pakete[v.marke] || [])[+pk.value]; pk.value = "";
      if (x) dazu({ text: x.text, menge: 1, einheit: x.einheit, preis: x.stunden ? PJ.einst.stundensatz : x.preis });
    };
  }
  const anSpeichern = async () => { const x = await put({ angebot: pjBelegLesen("an") }); return x; };
  const hoaiK = $("#an-hoai"); if (hoaiK) hoaiK.onclick = () => hoaiDialog(v.angebot.hoai, async (neuePos, eingaben) => {
    const b = pjBelegLesen("an");
    // Frühere HOAI-Positionen ersetzen, alle anderen Positionen bleiben
    const alt = /^(TGA-Planung Anlagengruppe \d|Umbau- bzw\. Modernisierungszuschlag|Nebenkosten pauschal)/;
    b.positionen = [...(v.angebot.hoai ? b.positionen.filter((x) => !alt.test(x.text)) : b.positionen.filter((x) => x.text || Number(x.preis))), ...neuePos];
    b.hoai = eingaben;
    await put({ angebot: b });
    toast("HOAI-Honorar ins Angebot übernommen"); pjDetail();
  });
  const preisK = $("#an-preis"); if (preisK) preisK.onclick = () => preisDialog(v, async (neuePos) => {
    const b = pjBelegLesen("an");
    // Leere Startzeile ersetzen, sonst anhängen
    b.positionen = [...b.positionen.filter((x) => x.text || Number(x.preis)), ...neuePos];
    await put({ angebot: b });
    toast("Festpreis ins Angebot übernommen"); pjDetail();
  });
  $("#pj-an-speichern").onclick = async () => { await anSpeichern(); toast("Angebot gespeichert"); };
  $("#pj-an-pdf").onclick = async () => { await anSpeichern(); oeffnen(pjUrl(v, "angebot")); };
  $("#pj-an-senden").onclick = async () => { const x = await anSpeichern(); pjSendenDialog(x, "angebot"); };
  pjInfoliste(v);
  { const kl = $("#pj-an-link"); if (kl) kl.onclick = async () => { await anSpeichern(); kundenLinkZeigen("vorgang", v.id).catch((e) => toast(e.message, 6000)); }; }

  const zs = $("#pj-zusage");
  if (zs) zs.onclick = async () => {
    zs.disabled = true; zs.textContent = "Lege Projekt an …";
    try {
      const r = await speichere(`/vorgang/${id}/zusage`, "POST", { frist: $("#pj-frist").value, todo: $("#pj-todo").checked, drive: $("#pj-gdrive").checked });
      if (r.heizlast_id) { r.vorgang.heizlast_id = r.heizlast_id; if (typeof HL !== "undefined") HL.liste = null; }
      toast(`Projekt ${r.vorgang.projekt_nr} angelegt${r.heizlast_id ? ", Heizlast-Projekt ist bereit" : ""}${r.hinweise && r.hinweise.length ? ". " + r.hinweise.join(" ") : ""}`, 6000);
      if (window.aufgabenLaden) aufgabenLaden().then(() => window.aZahlAktualisieren && aZahlAktualisieren());
      laden().catch(() => {});
      await neu(r);
    } catch (e) { zs.disabled = false; zs.textContent = "Kunde hat zugesagt"; }
  };
  const ab = $("#pj-abgelehnt"); if (ab) ab.onclick = async () => { await put({ status: "Abgelehnt", verlauf_eintrag: "Kunde hat abgelehnt" }); projekte($("#inhalt")); };
  const wi = $("#pj-wieder"); if (wi) wi.onclick = async () => { await put({ status: v.angebot.gesendet_am ? "Angebot gesendet" : "Angebot in Arbeit", verlauf_eintrag: "Wieder geöffnet" }); projekte($("#inhalt")); };
  const fr = $("#pj-frist"); if (fr && v.projekt_nr) fr.onchange = () => put({ frist: fr.value, verlauf_eintrag: "Frist: " + pjDe(fr.value) }).then(() => toast("Frist gespeichert"));
  const zt = $("#pj-zeit"); if (zt) zt.onclick = () => zeitStarten({ projekt: pjName(v), bezug: "v:" + v.id, bereich: "planung", beschreibung: v.titel });
  const dr = $("#pj-drive"); if (dr) dr.onclick = async () => {
    if (!PJ.einst.google.eingerichtet) return pjEinstellungen("google");
    const r = await speichere(`/vorgang/${id}/zusage`, "POST", { todo: false, drive: true });
    toast(r.hinweise && r.hinweise.length ? r.hinweise.join(" ") : "Drive-Ordner angelegt", 5000); await neu(r);
  };

  // Rechnung
  const reStart = async (positionen, extra = {}) => {
    const e = PJ.einst;
    const heuteIso = iso(heute());
    const x = await put({ rechnung: { datum: heuteIso, betreff: v.angebot.betreff || v.titel,
      einleitung: `${(v.angebot.einleitung || "").split("\n")[0] || "Guten Tag,"}\n${e.texte.rechnung_einleitung}`,
      positionen, schluss: e.texte.rechnung_schluss, leistung_bis: heuteIso, ...extra } });
    pjErsetzen(x); pjDetail();
  };
  const ra = $("#pj-re-angebot"); if (ra) ra.onclick = () => reStart(v.angebot.positionen || []);
  const rl = $("#pj-re-leer"); if (rl) rl.onclick = () => reStart([{ text: v.titel, menge: 1, einheit: "psch.", preis: 0 }]);
  const rs = $("#pj-re-stunden"); if (rs) rs.onclick = () => {
    const l = pjZeitenOffen(v);
    const min = l.reduce((s, z) => s + (Number(z.minuten) || 0), 0);
    const satz = Number(l[0] && l[0].stundensatz) || Number(PJ.einst.stundensatz) || 0;
    const tage = l.map((z) => iso(new Date(z.beginn))).sort();
    const taetig = [...new Set(l.map((z) => z.beschreibung).filter(Boolean))].slice(0, 6).join(", ");
    reStart([{ text: `Leistungen nach Aufwand${taetig ? ": " + taetig : ""} (Stundennachweis ${pjDe(tage[0])}${tage.length > 1 ? " – " + pjDe(tage[tage.length - 1]) : ""})`,
      menge: Math.round(min / 60 * 100) / 100, einheit: "Std.", preis: satz }], { zeiten: l.map((z) => z.id), leistung_von: tage[0], leistung_bis: tage[tage.length - 1] });
  };
  const rsp = $("#pj-re-speichern"); if (rsp) rsp.onclick = async () => { await put({ rechnung: pjBelegLesen("re") }); toast("Entwurf gespeichert"); };
  const rpdf = $("#pj-re-pdf"); if (rpdf) rpdf.onclick = async () => { if (!v.rechnung.festgeschrieben) await put({ rechnung: pjBelegLesen("re") }); oeffnen(pjUrl(v, "rechnung")); };
  const rf = $("#pj-fest"); if (rf) rf.onclick = async () => {
    const b = pjBelegLesen("re");
    const abz = pjAbgerechnet(v.rechnung);
    const betrag = pjSumme(b.positionen) - abz;
    dialog(`<h2>${abz ? "Schlussrechnung" : "Rechnung"} festschreiben?</h2>
      <p>${esc(v.kunde.firma || v.kunde.name || "")} · <b>${pjEur(betrag)}</b>${abz ? ` <span class="meta">(${pjEur(pjSumme(b.positionen))} abzüglich ${pjEur(abz)} Abschläge)</span>` : ""}</p>
      <p class="meta">Die Rechnung bekommt die nächste Nummer, wird im Reiter Geld als offene Einnahme gebucht${PJ.einst.google.eingerichtet ? ", als PDF im Drive-Ordner abgelegt und in der Projektliste eingetragen" : ""}. Danach kann sie nicht mehr geändert werden. Gesendet wird noch nichts.</p>
      <div class="knoepfe"><button class="btn haupt" id="ja">Ja, festschreiben</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
      $("#ja", hg).onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = "Schreibe fest …";
        try {
          const r = await speichere(`/vorgang/${id}/festschreiben`, "POST", { rechnung: b });
          hg.remove();
          toast(`Rechnung ${r.vorgang.rechnung.nummer} festgeschrieben${r.hinweise && r.hinweise.length ? ". " + r.hinweise.join(" ") : ""}`, 6000);
          if (window.geldLaden) geldLaden().catch(() => {});
          if (window.zeitenLaden) zeitenLaden().catch(() => {});
          await neu(r);
        } catch (err) { e.target.disabled = false; e.target.textContent = "Ja, festschreiben"; }
      };
    });
  };
  const rse = $("#pj-re-senden"); if (rse) rse.onclick = () => pjSendenDialog(v, "rechnung");
  const xr = $("#pj-xrechnung"); if (xr) xr.onclick = async () => {
    const p = await api(`/vorgang/${id}/xrechnung?pruefen=1`);
    if (p.fehlt && p.fehlt.length) return dialog(`<h2>Für die E-Rechnung fehlt noch etwas</h2><ul>${p.fehlt.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <p class="hinweis">Die XRechnung ist das Format, das Behörden verlangen (z. B. Bund, Land, Kommunen über ihr Rechnungsportal). Firmen dürfen sie auch bekommen. Als Kleinunternehmer musst du sie nicht schicken, darfst es aber.</p>
      <div class="knoepfe"><button class="btn haupt" id="zu">Verstanden</button></div>`);
    oeffnen(`/api/vorgang/${encodeURIComponent(v.id)}/xrechnung`);
    if (!v.kunde.leitweg) toast("Ohne Leitweg-ID steht die Projektnummer als Käuferreferenz drin. Behörden brauchen ihre Leitweg-ID (Block „Kunde“).", 7000);
  };
  const abs = $("#pj-abschlag"); if (abs) abs.onclick = () => pjAbschlagDialog(v, neu);
  el.querySelectorAll(".pj-ab-storno").forEach((b) => { b.onclick = () => dialog(`<h2>Abschlagsrechnung ${esc(b.dataset.nr)} stornieren?</h2>
      <p>Es entsteht eine Stornorechnung mit neuer Nummer. Die Abschlagsrechnung bleibt aufbewahrt, im Reiter Geld wird sie als „storniert“ markiert und in der Schlussrechnung nicht mehr abgezogen.</p>
      <div class="feld"><label for="abs-grund">Grund (steht auf der Stornorechnung)</label><input id="abs-grund" placeholder="z. B. falscher Betrag"></div>
      <div class="knoepfe"><button class="btn haupt" id="ja" style="background:var(--rot);border-color:var(--rot)">Stornorechnung erstellen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#ja", hg).onclick = async (e) => {
      const grund = $("#abs-grund", hg).value.trim();
      if (!grund) { $("#abs-grund", hg).classList.add("fehlt"); return toast("Bitte einen Grund eintragen"); }
      e.target.disabled = true;
      try {
        const r = await speichere(`/vorgang/${id}/abschlag/${encodeURIComponent(b.dataset.nr)}/storno`, "POST", { grund });
        hg.remove(); toast(`Stornorechnung ${r.storno} erstellt.`, 5000);
        await projekteLaden(); if (window.geldLaden) geldLaden().catch(() => {});
        await neu(r);
      } catch (err) { e.target.disabled = false; }
    };
  }); });
  const st = $("#pj-storno"); if (st) st.onclick = () => dialog(`<h2>Rechnung ${esc(v.rechnung.nummer)} stornieren?</h2>
      <p>Es entsteht eine <b>Stornorechnung</b> mit neuer Nummer und negativem Betrag (${pjEur(-pjSumme(v.rechnung.positionen))}). Die alte Rechnung bleibt aufbewahrt, im Reiter Geld wird sie als „storniert“ markiert.
      Danach liegt ein neuer Rechnungsentwurf mit denselben Positionen bereit, den du korrigierst und wieder festschreibst.</p>
      ${v.status === "Bezahlt" ? `<p class="an-fehler">Diese Rechnung ist schon bezahlt. Das Geld musst du zurücküberweisen oder mit der neuen Rechnung verrechnen.</p>` : ""}
      <div class="feld"><label for="st-grund">Grund (steht auf der Stornorechnung)</label><input id="st-grund" placeholder="z. B. falsche Anschrift, falscher Betrag"></div>
      <div class="knoepfe"><button class="btn haupt" id="ja" style="background:var(--rot);border-color:var(--rot)">Stornorechnung erstellen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    setTimeout(() => $("#st-grund", hg).focus(), 30);
    $("#ja", hg).onclick = async (e) => {
      const grund = $("#st-grund", hg).value.trim();
      if (!grund) { $("#st-grund", hg).classList.add("fehlt"); return toast("Bitte einen Grund eintragen"); }
      e.target.disabled = true; e.target.textContent = "Storniere …";
      try {
        const r = await speichere(`/vorgang/${id}/storno`, "POST", { grund, bezahlt: v.status === "Bezahlt" });
        hg.remove();
        toast(`Stornorechnung ${r.storno} erstellt. Der neue Entwurf liegt bereit.`, 6000);
        await projekteLaden(); // nächste Rechnungsnummer ist jetzt eine weiter
        if (window.geldLaden) geldLaden().catch(() => {});
        if (window.zeitenLaden) zeitenLaden().catch(() => {});
        await neu(r);
      } catch (err) { e.target.disabled = false; e.target.textContent = "Stornorechnung erstellen"; }
    };
  });
  const bz = $("#pj-bezahlt"); if (bz) bz.onclick = async () => {
    await speichere("/buchung/" + encodeURIComponent(v.buchung_id), "PUT", { status: "bezahlt", bezahlt_am: iso(heute()) });
    await put({ verlauf_eintrag: "Zahlung eingegangen" });
    if (window.geldLaden) geldLaden().catch(() => {});
    await projekteLaden(); projekte($("#inhalt")); toast("Als bezahlt gebucht");
    if (typeof BU !== "undefined") BU.nachfassen = null;
    // Gleich um eine Bewertung bitten? Nur ein Entwurf, gesendet wird erst nach Freigabe.
    if (!v.rechnung.bewertung_angefragt && typeof entwurfDialog === "function") {
      try { entwurfDialog(await api(`/vorgang/${id}/bewertung`), async () => { await projekteLaden(); projekte($("#inhalt")); }); } catch (e) { /* egal */ }
    }
  };
  const gg = $("#pj-geld"); if (gg) gg.onclick = () => geheZu("geld");
  const lo = $("#pj-loeschen"); if (lo) lo.onclick = async () => {
    if (!confirm("Dieses Projekt mit Angebot löschen?")) return;
    await speichere("/vorgang/" + id, "DELETE");
    PJ.liste = PJ.liste.filter((x) => x.id !== v.id); PJ.aktuell = null; projekte($("#inhalt"));
  };
  const zuA = $("#pj-anfrage"); if (zuA) zuA.onclick = () => { if (typeof AN !== "undefined") { AN.aktuell = v.anfrage_id; AN.filter = "Alle"; } geheZu("anfragen"); };
}

// ---------------------------------------------------------------------
//  Infoliste: was der Kunde für die Bearbeitung liefern soll (geht mit dem Angebot mit, src/infoliste.js)
// ---------------------------------------------------------------------
async function pjInfoliste(v) {
  const box = $("#pj-il");
  if (!box) return;
  const id = encodeURIComponent(v.id);
  let l;
  try { l = await api(`/vorgang/${id}/infoliste`); }
  catch (e) {
    box.innerHTML = `<p class="an-fehler">Die Infoliste konnte nicht geladen werden (${esc(e.message)}). <button class="btn klein" id="pj-il-neu-laden">Nochmal versuchen</button></p>`;
    $("#pj-il-neu-laden").onclick = () => pjInfoliste(v);
    return;
  }
  if (!$("#pj-il") || PJ.aktuell !== v.id) return; // inzwischen anderes Projekt offen
  const wo = { beides: "in der Mail und im PDF", mail: "in der Mail", pdf: "im PDF (letzte Seite)" }[l.wo] || "";
  const kopf = `<div class="pj-il-kopf"><b>📋 Infoliste für den Kunden</b> <span class="meta">${l.aus ? "" : l.offen.length ? `${l.offen.length} Punkt${l.offen.length > 1 ? "e" : ""} gehen ${wo} mit` : ""}</span></div>`;
  if (l.global_aus) {
    box.innerHTML = `${kopf}<p class="meta">Die Liste ist in den Einstellungen abgeschaltet. <button class="btn klein" id="pj-il-einst">Einstellungen</button></p>`;
    $("#pj-il-einst").onclick = () => pjEinstellungen("infoliste");
    return;
  }
  const gesendet = !!(v.angebot && v.angebot.gesendet_am);
  box.innerHTML = `${kopf}
    <label class="pj-check"><input type="checkbox" id="pj-il-aus" ${l.aus ? "checked" : ""}> Bei diesem Angebot keine Liste mitschicken</label>
    ${l.aus ? "" : `
      ${l.punkte.length && !l.offen.length ? `<p class="pj-il-alles">✓ Der Kunde hat schon alles geliefert. Es geht keine Liste mit.</p>` : ""}
      ${(() => {
        const zeile = (p, i) => `<label class="pj-check pj-il-p ${p.an ? "" : "weg"}"><input type="checkbox" data-i="${i}" ${p.an ? "checked" : ""}>
          <span>${esc(p.text)}${p.schon ? ` <span class="chip gruen pj-il-da" title="${esc(p.wert || "")}">✓ schon da${p.wert ? ": " + esc(p.wert.length > 40 ? p.wert.slice(0, 39) + "…" : p.wert) : ""}</span>` : ""}</span></label>`;
        const mit = l.punkte.map((p, i) => [p, i]).filter(([p]) => p.an), ohne = l.punkte.map((p, i) => [p, i]).filter(([p]) => !p.an);
        return `<div class="pj-il-liste">${mit.map(([p, i]) => zeile(p, i)).join("") || (l.punkte.length ? "" : `<p class="meta">Die Liste ist leer. Trag unten einen Punkt ein oder stell die Standardliste wieder her.</p>`)}</div>
          ${ohne.length ? `<details class="pj-il-ohne" ${mit.length ? "" : "open"}><summary>${ohne.length} Punkt${ohne.length > 1 ? "e" : ""} nicht in der Liste${ohne.some(([p]) => p.schon) ? " (schon geliefert oder abgewählt)" : ""}</summary>
            <div class="pj-il-liste">${ohne.map(([p, i]) => zeile(p, i)).join("")}</div></details>` : ""}`;
      })()}
      <div class="pj-il-dazu"><input id="pj-il-text" placeholder="Eigener Punkt, z. B. Foto vom Heizungsraum" maxlength="300"><button class="btn klein" id="pj-il-plus">＋ Punkt</button></div>
      <div class="knoepfe">
        ${l.eigene ? `<button class="btn klein" id="pj-il-std">Standardliste wiederherstellen</button>` : ""}
        <button class="btn klein" id="pj-il-einst">Liste für alle Angebote ändern …</button>
      </div>`}
    ${gesendet ? `<p class="hinweis">Das Angebot ist schon gesendet. Änderungen gelten erst, wenn du es nochmal sendest.</p>` : ""}
    ${l.aus ? "" : `<p class="hinweis">Häkchen weg = geht nicht mit.${l.punkte.some((p) => p.schon) ? " Was der Kunde schon geschickt hat, ist grün markiert und nicht angehakt." : ""}</p>`}`;
  const sichern = async (infoliste, meldung) => {
    box.querySelectorAll("input,button").forEach((x) => (x.disabled = true));
    try {
      const r = await speichere("/vorgang/" + id, "PUT", { angebot: { infoliste } });
      pjErsetzen(r.vorgang); toast(meldung || "Infoliste gespeichert");
    } catch (e) { /* Meldung kommt von speichere */ }
    pjInfoliste(pjEintrag(v.id) || v);
  };
  const angehakt = () => [...box.querySelectorAll(".pj-il-liste input[data-i]")].filter((c) => c.checked).map((c) => l.punkte[+c.dataset.i].text);
  $("#pj-il-aus").onchange = (e) => sichern(e.target.checked ? { aus: true } : (l.eigene ? { punkte: l.punkte.filter((p) => p.an).map((p) => p.text) } : null),
    e.target.checked ? "Für dieses Angebot geht keine Liste mit" : "Liste geht wieder mit");
  box.querySelectorAll(".pj-il-liste input[data-i]").forEach((c) => (c.onchange = () => sichern({ punkte: angehakt() })));
  const plus = $("#pj-il-plus");
  if (plus) {
    const neu = () => {
      const t = $("#pj-il-text").value.trim();
      if (!t) { toast("Bitte erst den Punkt eintragen"); $("#pj-il-text").focus(); return; }
      if (l.punkte.some((p) => p.text.toLowerCase() === t.toLowerCase() && p.an)) { toast("Den Punkt gibt es schon"); return; }
      sichern({ punkte: [...angehakt().filter((x) => x.toLowerCase() !== t.toLowerCase()), t] }, "Punkt hinzugefügt");
    };
    plus.onclick = neu;
    $("#pj-il-text").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); neu(); } };
  }
  const std = $("#pj-il-std"); if (std) std.onclick = () => sichern(null, "Standardliste wiederhergestellt");
  const ei = $("#pj-il-einst"); if (ei) ei.onclick = () => pjEinstellungen("infoliste");
}

// ---------------------------------------------------------------------
//  Senden (nur nach Bestätigung)
// ---------------------------------------------------------------------
async function pjSendenDialog(v, art) {
  const id = encodeURIComponent(v.id);
  const m = await speichere(`/vorgang/${id}/mail?art=${art}`, "GET");
  const absender = v.marke === "bim" ? "info@bimundcad.de" : "info@heizlast-profi.de";
  dialog(`<h2>${art === "rechnung" ? "Rechnung" : "Angebot"} senden</h2>
    <p class="meta">Von <b>${absender}</b> · Anhang: 📎 <a href="${pjUrl(v, art)}" target="_blank" rel="noopener">${esc(m.datei)}</a></p>
    <div class="feld"><label>An</label><input id="pm-an" value="${esc(m.an)}" placeholder="kunde@beispiel.de"></div>
    <div class="feld"><label>Betreff</label><input id="pm-betreff" value="${esc(m.betreff)}"></div>
    <div class="feld"><label>Text</label><textarea id="pm-text" rows="9">${esc(m.text)}</textarea></div>
    ${m.postfach_ok ? "" : `<p class="an-fehler">Das Postfach ${absender} ist noch nicht mit der App verbunden. Du kannst die Mail im Mailprogramm senden: PDF herunterladen und anhängen.</p>`}
    <div class="knoepfe">
      ${m.postfach_ok ? `<button class="btn haupt" id="pm-ja">Ja, jetzt senden</button>` : ""}
      <button class="btn" id="pm-prog">Im Mailprogramm öffnen</button>
      <button class="btn" id="zu">Abbrechen</button>
    </div>`, (hg) => {
    const w = () => ({ an: $("#pm-an", hg).value.trim(), betreff: $("#pm-betreff", hg).value, text: $("#pm-text", hg).value });
    const ja = $("#pm-ja", hg);
    if (ja) ja.onclick = async () => {
      const x = w();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.an)) return toast("Bitte eine gültige Adresse eintragen");
      ja.disabled = true; ja.textContent = "Sende …";
      try {
        const r = await speichere(`/vorgang/${id}/senden`, "POST", { art, ...x });
        hg.remove(); toast(`Gesendet an ${x.an}${r.kopie ? ". Kopie liegt in „" + r.kopie + "“" : ""}.`, 5000);
        pjErsetzen(r.vorgang); projekte($("#inhalt"));
      } catch (e) { ja.disabled = false; ja.textContent = "Ja, jetzt senden"; }
    };
    $("#pm-prog", hg).onclick = () => {
      const x = w();
      oeffnen(pjUrl(v, art, true));
      mailto(x.an, x.betreff, x.text + "\n\n(PDF bitte anhängen: " + m.datei + ")");
      // Ohne Postfach in der App: danach von Hand als gesendet markieren (zählt dann für Nachfassen)
      setTimeout(async () => {
        if (!confirm(`Hast du ${art === "rechnung" ? "die Rechnung" : "das Angebot"} im Mailprogramm abgeschickt? Dann markiere ich es als gesendet.`)) return;
        const r = await speichere("/vorgang/" + id, "PUT", { als_gesendet: art, an: x.an });
        hg.remove(); pjErsetzen(r.vorgang); projekte($("#inhalt")); toast("Als gesendet markiert");
      }, 1200);
    };
  });
}

// ---------------------------------------------------------------------
//  Neues Angebot (ohne Anfrage) und aus einer Anfrage
// ---------------------------------------------------------------------
function pjNeuDialog() {
  dialog(`<h2>Neues Angebot</h2>
    <div class="feld"><label>Website / Absender</label><select id="pn-marke">${Object.entries(PJ_MARKE).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></div>
    <div class="feld"><label>Titel (z. B. Heizlastberechnung EFH, Musterstraße 1, Köln)</label><input id="pn-titel"></div>
    <div class="reihe"><div class="feld"><label>Kunde</label><input id="pn-name"></div><div class="feld"><label>E-Mail</label><input id="pn-mail"></div></div>
    <div class="knoepfe"><button class="btn haupt" id="pn-ok">Anlegen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#pn-ok", hg).onclick = async () => {
      const r = await speichere("/vorgaenge", "POST", { marke: $("#pn-marke", hg).value, titel: $("#pn-titel", hg).value.trim(),
        kunde: { name: $("#pn-name", hg).value.trim(), mail: $("#pn-mail", hg).value.trim() } });
      hg.remove(); pjErsetzen(r.vorgang); PJ.aktuell = r.vorgang.id; PJ.filter = "Offen"; projekte($("#inhalt"));
    };
  });
}
async function angebotAusAnfrage(anfrageId) {
  if (!PJ.liste) await projekteLaden();
  const da = PJ.liste.find((v) => v.anfrage_id === anfrageId);
  if (!da) {
    const r = await speichere("/vorgaenge", "POST", { anfrage_id: anfrageId });
    pjErsetzen(r.vorgang); PJ.aktuell = r.vorgang.id;
    toast(`Angebot ${r.vorgang.angebot.nummer} angelegt. Bitte Preis und Anschrift prüfen.`, 5000);
  } else PJ.aktuell = da.id;
  PJ.filter = "Alle"; PJ.seite = "Alle";
  geheZu("projekte");
}

// ---------------------------------------------------------------------
//  Einstellungen: Absender, Bank, Steuernummer, Pakete, Nummern, Google
// ---------------------------------------------------------------------
function pjEinstellungen(fokus) {
  const e = PJ.einst;
  const a = e.absender;
  const il = e.infoliste || { aus: false, wo: "beides", titel: "", einleitung: "", schluss: "", heizlast: [], bim: [] };
  const paketText = (k) => (e.pakete[k] || []).map((p) => `${p.stunden ? "Std" : String(p.preis).replace(".", ",")} | ${p.einheit} | ${p.text}`).join("\n");
  dialog(`<h2>Projekte: Einstellungen</h2>
    <div class="an-block"><b>Absender, Bank und Steuernummer</b>
      <p class="meta">${esc([a.name, a.strasse, a.ort].filter(Boolean).join(" · ") || "noch leer")}${a.steuernummer ? " · St.-Nr. " + esc(a.steuernummer) : " · <b>Steuernummer fehlt</b>"}${a.iban ? " · IBAN " + esc(String(a.iban).slice(0, 4)) + " …" + esc(String(a.iban).replace(/\s/g, "").slice(-4)) : " · <b>IBAN fehlt</b>"}</p>
      <p class="hinweis">Diese Angaben pflegst du an <b>einer</b> Stelle: ⋮ → Einstellungen → Firma und Absender. Sie gelten für Briefe, Angebote, Rechnungen und Signaturen.</p>
      <button class="btn klein" id="pe-firma">Firma und Absender bearbeiten</button>
    </div>
    <details class="an-block"><summary><b>Nummern und Fristen</b></summary>
      <div class="reihe">
        <div class="feld"><label>Nächste Rechnung</label><input id="pe-nr-rechnung" inputmode="numeric" value="${e.naechste.rechnung}"><div class="meta">wird RE-${e.jahr}-${String(e.naechste.rechnung).padStart(3, "0")}</div></div>
        <div class="feld"><label>Nächstes Angebot</label><input id="pe-nr-angebot" inputmode="numeric" value="${e.naechste.angebot}"><div class="meta">wird AN-${e.jahr}-${String(e.naechste.angebot).padStart(3, "0")}</div></div>
        <div class="feld"><label>Nächstes Projekt</label><input id="pe-nr-projekt" inputmode="numeric" value="${e.naechste.projekt}"><div class="meta">wird ${e.jahr}-${String(e.naechste.projekt).padStart(3, "0")}</div></div>
      </div>
      <div class="reihe">
        <div class="feld"><label>Zahlungsziel (Tage)</label><input id="pe-ziel" inputmode="numeric" value="${e.zahlungsziel}"></div>
        <div class="feld"><label>Angebot gültig (Tage)</label><input id="pe-gueltig" inputmode="numeric" value="${e.gueltig}"></div>
      </div>
      <p class="hinweis">Jedes Jahr beginnt neu bei 001. Rechnungsnummern werden nie doppelt vergeben und können nicht zurückgestellt werden.</p>
    </details>
    <details class="an-block"><summary><b>Paketpreise</b></summary>
      <p class="hinweis">Eine Zeile je Paket: <code>Preis | Einheit | Text</code>. Statt Preis „Std“ = nach Aufwand mit deinem Stundensatz (${pjEur(e.stundensatz)}).</p>
      <div class="feld"><label>heizlast-profi.de</label><textarea id="pe-pak-heizlast" rows="4">${esc(paketText("heizlast"))}</textarea></div>
      <div class="feld"><label>bimundcad.de</label><textarea id="pe-pak-bim" rows="5">${esc(paketText("bim"))}</textarea></div>
    </details>
    <details class="an-block"><summary><b>Texte</b></summary>
      <div class="feld"><label>Angebot: Einleitung</label><textarea id="pe-t-ae" rows="2">${esc(e.texte.angebot_einleitung)}</textarea></div>
      <div class="feld"><label>Angebot heizlast-profi.de: Schluss</label><textarea id="pe-t-ash" rows="3">${esc(e.texte.angebot_schluss_heizlast)}</textarea></div>
      <div class="feld"><label>Angebot bimundcad.de: Schluss</label><textarea id="pe-t-asb" rows="3">${esc(e.texte.angebot_schluss_bim)}</textarea></div>
      <div class="feld"><label>Rechnung: Einleitung</label><textarea id="pe-t-re" rows="2">${esc(e.texte.rechnung_einleitung)}</textarea></div>
      <div class="feld"><label>Rechnung: Schluss ({faellig} und {nummer} werden ersetzt)</label><textarea id="pe-t-rs" rows="3">${esc(e.texte.rechnung_schluss)}</textarea></div>
    </details>
    <details class="an-block" ${fokus === "infoliste" ? "open" : ""}><summary><b>Infoliste zum Angebot</b> ${il.aus ? `<span class="chip">aus</span>` : `<span class="chip gruen">an</span>`}</summary>
      <p class="meta">Mit jedem Angebot geht eine Liste mit, was du vom Kunden für die Bearbeitung brauchst. Was der Kunde schon geschickt hat, fragt die App nicht noch einmal ab. Im Angebot kannst du die Liste für den einzelnen Kunden noch ändern.</p>
      <label class="pj-check"><input type="checkbox" id="pe-il-aus" ${il.aus ? "" : "checked"}> Liste mit dem Angebot mitschicken</label>
      <div class="feld"><label for="pe-il-wo">Wo steht die Liste?</label><select id="pe-il-wo">${[["beides", "In der Mail und im PDF"], ["mail", "Nur in der Mail"], ["pdf", "Nur im PDF (letzte Seite), Mail weist darauf hin"]].map(([k, t]) => `<option value="${k}" ${il.wo === k ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="feld"><label for="pe-il-titel">Überschrift im PDF</label><input id="pe-il-titel" value="${esc(il.titel)}"></div>
      <div class="feld"><label for="pe-il-ein">Text über der Liste</label><textarea id="pe-il-ein" rows="2">${esc(il.einleitung)}</textarea></div>
      <div class="feld"><label for="pe-il-schluss">Text unter der Liste</label><textarea id="pe-il-schluss" rows="2">${esc(il.schluss)}</textarea></div>
      <div class="feld"><label for="pe-il-heizlast">heizlast-profi.de (ein Punkt je Zeile)</label><textarea id="pe-il-heizlast" rows="8">${esc((il.heizlast || []).join("\n"))}</textarea></div>
      <div class="feld"><label for="pe-il-bim">BIM und CAD (ein Punkt je Zeile)</label><textarea id="pe-il-bim" rows="8">${esc((il.bim || []).join("\n"))}</textarea>
        <div class="meta">Mit „Entwässerung:“, „Lüftung:“, „TGA:“ oder „BIM:“ vorne gilt der Punkt nur für Angebote zu dieser Leistung. Der Kunde sieht das Wort davor nicht.</div></div>
      <p class="hinweis">Feld leeren und speichern = Standardliste wiederherstellen.</p>
    </details>
    <details class="an-block" ${fokus === "google" ? "open" : ""}><summary><b>Google Drive und Projektliste</b> ${e.google.eingerichtet ? `<span class="chip gruen">verbunden</span>` : `<span class="chip">nicht verbunden</span>`}</summary>
      <p class="meta">Bei „Kunde hat zugesagt“ legt die App im Drive-Ordner <b>BIM und CAD / 01 Planung und Zeichnen / Projekte</b> einen Projektordner an, legt Angebot und Rechnung dort ab und trägt das Projekt in die Tabelle „Projektliste BIM und CAD“ ein.</p>
      <p class="meta">Außerdem bekommt jedes <b>Heizlast-Projekt</b> dort einen Ordner. Mail-Anhänge landen automatisch darin, und was du selbst in den Ordner legst, erscheint im Projekt (alle 10 Minuten oder mit „Jetzt abgleichen“ im Projekt). Gelöscht wird nie etwas.</p>
      <ol class="pj-anleitung">
        <li>Schlüssel unten erzeugen und speichern.</li>
        <li>Die Tabelle „Projektliste BIM und CAD“ öffnen → Erweiterungen → Apps Script.</li>
        <li>Den Text aus <a href="https://github.com/mobertoritz/ausschreibungs-agent/blob/main/web-app/google/projektablage.gs" target="_blank" rel="noopener">projektablage.gs</a> hineinkopieren (alles ersetzen) und speichern.</li>
        <li>Zahnrad (Projekteinstellungen) → Skripteigenschaften → Eigenschaft <b>TOKEN</b> mit dem Schlüssel anlegen.</li>
        <li>Bereitstellen → Neue Bereitstellung → Web-App, Ausführen als „Ich“, Zugriff „Jeder“ → Zugriff erlauben.</li>
        <li>Die Web-App-URL hier eintragen, speichern, „Verbindung testen“. Damit schaltet sich auch der 10-Minuten-Abgleich ein.</li>
      </ol>
      <p class="meta">Neue Fassung des Skripts: Text ersetzen, speichern, dann Bereitstellen → Bereitstellungen verwalten → Stift → Version „Neue Version“ → Bereitstellen. Die URL bleibt gleich.</p>
      <div class="feld"><label>Web-App-URL</label><input id="pe-g-url" value="${esc(e.google.url)}" placeholder="https://script.google.com/macros/s/…/exec"></div>
      <div class="reihe"><div class="feld"><label>Schlüssel</label><input id="pe-g-token" value="${esc(e.google.token)}"></div>
        <button class="btn klein" id="pe-g-neu">Schlüssel erzeugen</button><button class="btn klein" id="pe-g-test">Verbindung testen</button></div>
    </details>
    <div class="knoepfe"><button class="btn haupt" id="pe-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#pe-firma", hg).onclick = () => { hg.remove(); einstellungen(); };
    $("#pe-g-neu", hg).onclick = () => {
      const t = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
      $("#pe-g-token", hg).value = t;
      navigator.clipboard && navigator.clipboard.writeText(t).then(() => toast("Schlüssel kopiert. Jetzt speichern und im Apps Script als TOKEN eintragen."), () => {});
    };
    const lesen = () => {
      const paket = (t) => t.split("\n").map((z) => z.split("|").map((s) => s.trim())).filter((x) => x.length >= 3 && x[2]).map(([p, ein, ...txt]) =>
        /^std/i.test(p) ? { text: txt.join(" | "), einheit: ein || "Std.", preis: 0, stunden: true } : { text: txt.join(" | "), einheit: ein || "psch.", preis: alsEuro(p) || 0 });
      return {
        naechste: { rechnung: +$("#pe-nr-rechnung", hg).value, angebot: +$("#pe-nr-angebot", hg).value, projekt: +$("#pe-nr-projekt", hg).value },
        zahlungsziel: +$("#pe-ziel", hg).value, gueltig: +$("#pe-gueltig", hg).value,
        pakete: { heizlast: paket($("#pe-pak-heizlast", hg).value), bim: paket($("#pe-pak-bim", hg).value) },
        texte: { angebot_einleitung: $("#pe-t-ae", hg).value, angebot_schluss_heizlast: $("#pe-t-ash", hg).value, angebot_schluss_bim: $("#pe-t-asb", hg).value,
          rechnung_einleitung: $("#pe-t-re", hg).value, rechnung_schluss: $("#pe-t-rs", hg).value },
        google_url: $("#pe-g-url", hg).value.trim(), google_token: $("#pe-g-token", hg).value.trim(),
        infoliste: { aus: !$("#pe-il-aus", hg).checked, wo: $("#pe-il-wo", hg).value, titel: $("#pe-il-titel", hg).value, einleitung: $("#pe-il-ein", hg).value,
          schluss: $("#pe-il-schluss", hg).value, heizlast: $("#pe-il-heizlast", hg).value, bim: $("#pe-il-bim", hg).value },
      };
    };
    const sichern = async () => { const r = await speichere("/vorgaenge/einstellungen", "PUT", lesen()); PJ.einst = r.einstellungen; return r; };
    $("#pe-ok", hg).onclick = async () => { await sichern(); hg.remove(); projekte($("#inhalt")); toast("Gespeichert"); };
    if (fokus === "infoliste") setTimeout(() => { const f = $("#pe-il-aus", hg); if (f) f.closest("details").scrollIntoView({ block: "start" }); }, 50);
    $("#pe-g-test", hg).onclick = async (ev) => {
      ev.target.disabled = true;
      try {
        await sichern();
        const r = await speichere("/vorgaenge/google-test", "POST", {});
        toast(r.ok ? `Verbunden mit „${r.antwort.tabelle}“${r.antwort.abgleich ? ". " + r.antwort.abgleich : ""}` : r.fehler, 8000);
        if (r.ok) { $("#pe-g-url", hg).value = "(hinterlegt)"; $("#pe-g-token", hg).value = "(hinterlegt)"; }
      } finally { ev.target.disabled = false; }
    };
  });
}
