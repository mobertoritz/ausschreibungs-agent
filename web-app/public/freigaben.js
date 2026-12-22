// =====================================================================
//  Auftragsmanager – Reiter „Freigaben“: alles, was als Nächstes raus muss, an einer Stelle.
//  Die App bereitet vor (Antwort + Angebot, Rechnung nach Lieferung, Erinnerungen, erkannte Zusagen),
//  Mo prüft, ändert bei Bedarf den Text und gibt frei. Ohne Klick geht nichts an Kunden.
//  Server: src/autopilot.js (GET /api/autopilot, POST /api/autopilot/ausfuehren)
//  Hängt sich selbst in die Navigation (Gruppe „Start“) und in die Übersicht ein.
// =====================================================================
"use strict";

const FG = { daten: null, offen: null, laeuft: false };
const FG_ART = {
  zusage: ["Zusage", "gruen"], bestaetigung: ["Auftrag", "gruen"], rechnung: ["Rechnung", "gelb"], beleg: ["Rechnung", "gelb"], erinnerung: ["Zahlung", "rot"], anfrage_angebot: ["Anfrage + Angebot", "blau"],
  anfrage: ["Anfrage", "blau"], angebot: ["Angebot", "blau"], heizlast: ["Heizlast", "lila"], nachfassen: ["Nachfassen", ""], unterlagen: ["Unterlagen", "gelb"], bewertung: ["Bewertung", ""], loeschfrist: ["Datenschutz", ""],
};
const fgEur = (n) => (Number(n) || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const fgZahl = () => (FG.daten ? FG.daten.schritte.length : 0);

async function freigabenLaden() {
  try { FG.daten = await api("/autopilot"); } catch (e) { FG.daten = FG.daten || { schritte: [], einstellungen: {}, fehler: e.message }; }
  return FG.daten;
}

async function freigaben(el) {
  if (!FG.daten) { el.innerHTML = `<p class="laden">Bereite Freigaben vor …</p>`; await freigabenLaden(); }
  const d = FG.daten, l = d.schritte || [];
  const geld = l.filter((s) => ["rechnung", "erinnerung"].includes(s.art)).reduce((n, s) => n + (s.betrag || 0), 0);
  const angebote = l.filter((s) => ["anfrage_angebot", "angebot", "nachfassen", "zusage"].includes(s.art)).reduce((n, s) => n + (s.betrag || 0), 0);
  const E = d.einstellungen || {};
  const pfFehlt = d.postfaecher && !d.postfaecher.heizlast;
  el.innerHTML = `
    <div class="karte fg-kopf">
      <div class="fg-kopf-zeile">
        <div><h2>${l.length ? `${l.length} Freigabe${l.length > 1 ? "n" : ""} warten auf dich` : "Alles freigegeben"}</h2>
          <p class="meta">${l.length ? "Alles ist vorbereitet: Text prüfen, bei Bedarf ändern, freigeben. Ohne deinen Klick geht nichts an Kunden." : "Neue Anfragen, Zusagen, fertige Lieferungen und fällige Rechnungen erscheinen hier von selbst."}</p></div>
        <div class="fg-kpis">${geld ? `<div class="fg-kpi"><b>${fgEur(geld)}</b><span>abrechnen / anmahnen</span></div>` : ""}
          ${angebote ? `<div class="fg-kpi"><b>${fgEur(angebote)}</b><span>in Angeboten</span></div>` : ""}</div>
      </div>
      ${d.fehler ? `<p class="an-fehler">⚠ ${esc(d.fehler)}</p>` : ""}
      ${pfFehlt ? `<p class="an-fehler">Das Postfach info@heizlast-profi.de ist noch nicht mit der App verbunden. „Freigeben und senden“ geht erst danach; bis dahin kannst du die Texte kopieren.</p>` : ""}
      <details class="fg-auto"><summary>Was die App von selbst macht ${d.pausiert ? `<span class="chip">${d.pausiert} auf später gelegt</span>` : ""}</summary>
        ${[["angebot_auto", "Zu jeder passenden neuen Anfrage gleich ein Angebot (Paketpreis) vorbereiten und an die Antwort hängen"],
          ["zusage_erkennen", "Antworten auf Angebote lesen und Zusage oder Absage zum Bestätigen vorschlagen"],
          ["rechnung_auto", "Nach der Lieferung (Heizlast gesendet oder To-do „… liefern“ abgehakt) die Rechnung vorbereiten"],
          ["abschluss_auto", "Rechnung bezahlt (Reiter Geld): Projekt, Heizlast-Projekt und To-do abschließen"],
          ["morgen_mail", "Mo–Fr morgens eine Mail an mich, wenn Freigaben warten (nur an die Freigabe-Adresse)"]].map(([k, t]) =>
          `<label class="fg-haken"><input type="checkbox" data-e="${k}" ${E[k] ? "checked" : ""}> ${t}</label>`).join("")}
        <p class="meta">Kunden bekommen nie automatisch Mails. Mahnstufen und Wartezeiten wie im Reiter Nachfassen.</p>
      </details>
    </div>
    <div class="fg-liste">${l.length ? l.map(fgKarte).join("") : `<div class="karte fg-leer"><div class="fg-haken-gross">✓</div><b>Nichts zu tun.</b>
      <p class="meta">Im Hintergrund läuft alle 10 Minuten der Autopilot: Postfach lesen, Angebote und Rechnungen vorbereiten, Zahlungen abgleichen.</p>
      <div class="knoepfe" style="justify-content:center"><button class="btn" data-geh="anfragen">Anfragen ansehen</button><button class="btn" data-geh="projekte">Projekte ansehen</button></div></div>`}</div>`;
  el.querySelectorAll("[data-e]").forEach((c) => c.onchange = async () => {
    await speichere("/autopilot", "PUT", { [c.dataset.e]: c.checked });
    toast(c.checked ? "Eingeschaltet" : "Ausgeschaltet");
  });
  el.querySelectorAll("[data-geh]").forEach((b) => b.onclick = () => geheZu(b.dataset.geh));
  el.querySelectorAll(".fg-karte").forEach((k) => fgBinden(k, l.find((s) => s.id === k.dataset.id)));
}

function fgKarte(s) {
  const [art, farbe] = s.deutung === "absage" ? ["Absage", ""] : FG_ART[s.art] || [s.art, ""];
  const m = s.mail;
  const offen = FG.offen === s.id;
  const sperre = (s.fehlt || []).length > 0;
  const kannSenden = m && s.postfach_ok !== false;
  return `<div class="karte fg-karte ${offen ? "offen" : ""}" data-id="${esc(s.id)}">
    <div class="fg-zeile">
      <div class="fg-links">
        <div class="fg-titel"><span class="chip ${farbe}">${esc(art)}</span> <b>${esc(s.titel)}</b> <span class="meta">· ${esc(s.kunde || "")}</span>
          ${s.marke === "bim" ? `<span class="chip an-seite bim">BIM und CAD</span>` : ""}</div>
        <div class="fg-text">${esc(s.text || "")}</div>
        ${s.zitat ? `<blockquote class="fg-zitat">${esc(s.zitat)}</blockquote>` : ""}
        ${(s.warnung || []).map((w) => `<div class="fg-warnung">⚠ ${esc(w)}</div>`).join("")}
        ${sperre ? `<div class="fg-fehlt">Fehlt noch: <b>${esc(s.fehlt.join(", "))}</b> <a href="#" data-a="oeffnen">jetzt eintragen</a></div>` : ""}
        ${s.folge ? `<div class="meta fg-folge">${esc(s.folge)}</div>` : ""}
      </div>
      ${s.betrag ? `<div class="fg-betrag">${fgEur(s.betrag)}</div>` : ""}
    </div>
    ${m ? `<div class="fg-mail" ${offen ? "" : "hidden"}>
      <div class="feld"><label>An</label><input data-f="an" value="${esc(m.an || "")}" placeholder="kunde@beispiel.de"></div>
      <div class="feld"><label>Betreff</label><input data-f="betreff" value="${esc(m.betreff || "")}"></div>
      <div class="feld"><label>Text</label><textarea data-f="text" rows="${Math.min(18, Math.max(7, String(m.text || "").split("\n").length + 1))}">${esc(m.text || "")}</textarea></div>
      ${(m.anhang || []).length ? `<div class="meta">📎 ${m.anhang.map(esc).join(", ")}</div>` : ""}
    </div>` : ""}
    <div class="knoepfe fg-knoepfe">
      ${(s.aktionen || []).map(([a, t, haupt]) => {
        if (a === "senden") return kannSenden ? `<button class="btn ${haupt ? "haupt" : ""}" data-a="senden" ${sperre ? "disabled" : ""}>${esc(t)}</button>` : `<button class="btn" data-a="kopie">Text kopieren</button>`;
        return `<button class="btn ${haupt ? "haupt" : ""}" data-a="${a}">${esc(t)}</button>`;
      }).join("")}
      ${m ? `<button class="btn fg-mail-knopf" data-a="mail">${offen ? "Mail zuklappen" : "Mail ansehen / ändern"}</button>` : ""}
    </div></div>`;
}

function fgBinden(k, s) {
  if (!s) return;
  const wert = () => {
    const w = (f) => { const x = k.querySelector(`[data-f="${f}"]`); return x ? x.value : (s.mail || {})[f] || ""; };
    return { an: w("an").trim(), betreff: w("betreff"), text: w("text") };
  };
  k.querySelectorAll("[data-a]").forEach((b) => b.onclick = async (ev) => {
    ev.preventDefault();
    const a = b.dataset.a;
    if (a === "mail") { FG.offen = FG.offen === s.id ? null : s.id; const m = k.querySelector(".fg-mail"); m.hidden = FG.offen !== s.id; b.textContent = m.hidden ? "Mail ansehen / ändern" : "Mail zuklappen"; return; }
    if (a === "kopie") { const x = wert(); navigator.clipboard.writeText(`Betreff: ${x.betreff}\n\n${x.text}`).then(() => toast("Text kopiert"), () => toast("Kopieren ging nicht")); return; }
    if (a === "oeffnen") return fgOeffnen(s);
    if (a === "liste") return typeof dsgvoDialog === "function" ? dsgvoDialog() : null;
    if (a === "loeschen" && !b.dataset.sicher) {
      b.dataset.sicher = "1"; b.textContent = "Ja, endgültig löschen"; b.classList.add("fg-sicher");
      setTimeout(() => { if (b.isConnected && b.dataset.sicher) { delete b.dataset.sicher; b.textContent = "Endgültig löschen"; b.classList.remove("fg-sicher"); } }, 6000);
      return;
    }
    if (a === "senden") {
      const x = wert();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.an)) { FG.offen = s.id; k.querySelector(".fg-mail").hidden = false; return toast("Bitte eine gültige Empfängeradresse eintragen"); }
      // Zweiter Klick bestätigt (statt eines weiteren Fensters): Mo sieht Empfänger und Anhang direkt am Knopf
      if (!b.dataset.sicher) {
        b.dataset.sicher = "1"; const alt = b.textContent;
        b.textContent = `Ja, an ${x.an} senden`; b.classList.add("fg-sicher");
        setTimeout(() => { if (b.isConnected && b.dataset.sicher) { delete b.dataset.sicher; b.textContent = alt; b.classList.remove("fg-sicher"); } }, 6000);
        return;
      }
    }
    k.querySelectorAll("button").forEach((x) => (x.disabled = true));
    if (a === "senden") b.textContent = "Sende …";
    try {
      const r = await speichere("/autopilot/ausfuehren", "POST", { id: s.id, aktion: a, vorgang_id: s.vorgang_id || "", anfrage_id: s.anfrage_id || "",
        heizlast_id: s.heizlast_id || "", stufe: s.stufe || 0, ...(a === "senden" || a === "nur_antwort" ? wert() : {}) });
      k.classList.add("fg-weg");
      toast(r.meldung || "Erledigt", 5000);
      if ((r.hinweise || []).length) setTimeout(() => toast(r.hinweise.join(" "), 6000), 5200);
      if (a === "angebot" && r.vorgang_id) { await fgNachladen(); if (typeof zeigeVorgang === "function") return zeigeVorgang(r.vorgang_id); }
      await fgNachladen();
    } catch (e) { k.querySelectorAll("button").forEach((x) => (x.disabled = false)); if (a === "senden") { delete b.dataset.sicher; b.classList.remove("fg-sicher"); b.textContent = "Freigeben und senden"; } }
  });
}

// Nach einer Freigabe: Liste und die Daten der anderen Reiter frisch holen
async function fgNachladen() {
  FG.daten = null; FG.offen = null;
  await Promise.all([freigabenLaden(), typeof projekteLaden === "function" ? projekteLaden() : null,
    typeof anfragenLaden === "function" ? anfragenLaden().catch(() => {}) : null, typeof geldLaden === "function" ? geldLaden().catch(() => {}) : null,
    typeof BU !== "undefined" ? (BU.nachfassen = null) : null]);
  if (typeof HL !== "undefined") HL.liste = null;
  if (S.reiter === "freigaben") freigaben($("#inhalt")); else render();
}

function fgOeffnen(s) {
  if (s.heizlast_id && typeof heizlastOeffnen === "function") return heizlastOeffnen(s.heizlast_id);
  if (s.vorgang_id && typeof zeigeVorgang === "function") return zeigeVorgang(s.vorgang_id);
  if (s.anfrage_id && typeof AN !== "undefined") { AN.aktuell = s.anfrage_id; AN.filter = "Alle"; AN.seite = "Alle"; detailVerlauf(); }
  geheZu("anfragen");
}

// Für den Projekt-Kopf (projekte.js): der nächste Schritt zu einem Projekt
function fgFuerVorgang(id) { return FG.daten ? FG.daten.schritte.find((s) => s.vorgang_id === id) : null; }
function fgZeigen(id) { FG.offen = id; geheZu("freigaben"); }

// ---------------------------------------------------------------------
//  Einhängen: Navigation (Start → Freigaben), Inhalt, Übersicht-Kachel
// ---------------------------------------------------------------------
(function () {
  if (typeof REITER === "undefined") return;
  const g = REITER.find(([x]) => x === "Start");
  if (g && !g[1].some(([k]) => k === "freigaben")) g[1].splice(1, 0, ["freigaben", "Freigaben", "glocke"]);
  REITER_NAME.freigaben = "Freigaben";
  if (typeof inhalt === "function") {
    const alt = inhalt;
    inhalt = function () { if (S.reiter === "freigaben") return freigaben($("#inhalt")); return alt(); };
  }
  if (typeof K_GRUPPE !== "undefined" && !K_GRUPPE["Heute zu tun"].some((t) => /^Freigaben/.test(t))) { K_GRUPPE["Heute zu tun"].unshift("Freigaben"); if (typeof K_IMMER !== "undefined") K_IMMER.add("Freigaben"); }
  if (typeof heuteGeschaeft === "function") {
    const altG = heuteGeschaeft;
    heuteGeschaeft = function () {
      const r = altG();
      if (FG.daten) {
        // Hat app.js schon eine eigene Kachel „Freigaben warten“ (CRM-Umbau), keine zweite zeigen
        const eigene = typeof K_GRUPPE !== "undefined" && K_GRUPPE["Heute zu tun"].includes("Freigaben warten");
        const l = FG.daten.schritte, geld = l.filter((s) => ["rechnung", "erinnerung"].includes(s.art)).reduce((n, s) => n + (s.betrag || 0), 0);
        if (!eigene) r.kacheln.unshift(["Freigaben", l.length ? `${l.length}${geld ? " · " + euro(geld) : ""}` : 0, "", l.length > 0, "freigaben",
          `title="${esc(l.slice(0, 6).map((s) => s.titel + ": " + s.kunde).join(" · ") || "Nichts freizugeben")}"`]);
        if (l.length) r.bereiche.unshift([`Freigaben (alles vorbereitet, nur noch freigeben)`, l.map((s) => ({ fg: s })), "fg"]);
      }
      return r;
    };
  }
  if (typeof heuteBinden === "function") {
    const altB = heuteBinden;
    heuteBinden = function () {
      altB();
      if (!FG.daten && !FG.laeuft) { FG.laeuft = true; freigabenLaden().then(() => { FG.laeuft = false; if (S.reiter === "heute" && !$(".dialog-hg")) render(); }); }
      // Zeilen „fg“ zeichnet app.js als unbekannte Art: hier selbst füllen
      document.querySelectorAll(".bereich").forEach((b) => {
        if (!/^Freigaben/.test((b.querySelector("h3") || {}).textContent || "")) return;
        const l = FG.daten ? FG.daten.schritte : [];
        b.querySelectorAll(".zeile, .meta").forEach((x) => x.remove());
        b.insertAdjacentHTML("beforeend", l.slice(0, 8).map((s) => `<div class="zeile" data-fg="${esc(s.id)}">${esc(s.titel)} <span class="meta">· ${esc(s.kunde || "")}${s.betrag ? " · " + fgEur(s.betrag) : ""}</span></div>`).join("")
          + (l.length > 8 ? `<div class="meta">… und ${l.length - 8} weitere</div>` : ""));
        b.querySelectorAll("[data-fg]").forEach((z) => z.onclick = () => fgZeigen(z.dataset.fg));
      });
    };
  }
  const st = document.createElement("style");
  st.textContent = `
.fg-kopf { padding: 16px 18px; margin-bottom: 14px; }
.fg-kopf h2 { margin: 0 0 4px; font-size: 20px; }
.fg-kopf-zeile { display: flex; gap: 16px; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; }
.fg-kpis { display: flex; gap: 10px; }
.fg-kpi { border: 1px solid var(--rand); border-radius: 10px; padding: 8px 12px; text-align: right; background: var(--hell); }
.fg-kpi b { display: block; font-size: 18px; } .fg-kpi span { font-size: 12px; color: var(--text2); }
.fg-auto { margin-top: 10px; } .fg-auto summary { cursor: pointer; color: var(--text2); font-size: 14px; }
.fg-haken { display: flex; gap: 8px; align-items: flex-start; margin: 8px 0; font-size: 14px; cursor: pointer; }
.fg-liste { display: grid; gap: 10px; }
.fg-karte { padding: 14px 16px; transition: opacity .25s, transform .25s; border-left: 4px solid var(--akzent-rand); }
.fg-karte[data-id^="rechnung"], .fg-karte[data-id^="erinnerung"] { border-left-color: var(--gelb); }
.fg-karte[data-id^="zusage"] { border-left-color: var(--gruen); }
.fg-karte.fg-weg { opacity: 0; transform: translateX(30px); }
.fg-zeile { display: flex; gap: 12px; justify-content: space-between; }
.fg-links { min-width: 0; flex: 1; }
.fg-titel { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.fg-text { margin-top: 4px; }
.fg-betrag { font-size: 18px; font-weight: 700; white-space: nowrap; }
.fg-zitat { margin: 8px 0 0; padding: 8px 12px; border-left: 3px solid var(--rand); background: var(--hell); border-radius: 6px; white-space: pre-wrap; font-size: 14px; }
.fg-fehlt { margin-top: 6px; color: var(--rot); font-size: 14px; }
.fg-folge { margin-top: 6px; }
.fg-warnung { margin-top: 6px; padding: 6px 10px; border-radius: 8px; background: color-mix(in srgb, var(--gelb) 12%, var(--weiss)); border: 1px solid color-mix(in srgb, var(--gelb) 30%, var(--weiss)); font-size: 14px; }
.fg-mail { margin-top: 10px; border-top: 1px solid var(--linie); padding-top: 10px; }
.fg-mail textarea { width: 100%; font: inherit; font-size: 14px; line-height: 1.45; }
.fg-knoepfe { margin-top: 10px; flex-wrap: wrap; }
.btn.fg-sicher { background: var(--gruen); border-color: var(--gruen); color: #fff; }
.fg-mail-knopf { margin-left: auto; }
.fg-leer { padding: 30px; text-align: center; }
.fg-haken-gross { font-size: 40px; color: var(--gruen); line-height: 1; margin-bottom: 6px; }
.pj-naechster { display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; padding: 10px 12px; margin-bottom: 12px;
  border: 1px solid var(--akzent-rand); background: var(--akzent-hell); border-radius: 10px; }
@media (max-width: 700px) { .fg-zeile { flex-direction: column; } .fg-mail-knopf { margin-left: 0; } .fg-knoepfe .btn { flex: 1 1 auto; } }`;
  document.head.appendChild(st);
})();
