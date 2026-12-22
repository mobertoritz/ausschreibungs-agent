// =====================================================================
//  Auftragsmanager – Reiter "Kalender"
//  Monatsansicht mit Fristen, Wiedervorlagen (Aufträge und Büros),
//  To-dos, erwarteten Zahlungen und erfassten Stunden.
//  To-dos und Wiedervorlagen lassen sich per Ziehen verschieben.
// =====================================================================
"use strict";

const K = { google: null, googleZeit: 0, monat: null, tag: null, filter: JSON.parse(localStorage.getItem("kFilter") || "{}") };
const K_ARTEN = {
  frist: ["Fristen", "#dc2626"], wv: ["Wiedervorlagen", "#d97706"], buero: ["Büros nachfassen", "#7c3aed"],
  todo: ["To-dos", "#2563eb"], geld: ["Zahlungen", "#059669"], google: ["Google", "#0891b2"],
};

// Google Kalender (nur lesen) vom Server holen, höchstens alle 10 Minuten
async function kGoogleLaden(neu) {
  if (!neu && K.google && Date.now() - K.googleZeit < 10 * 60e3) return;
  try { K.google = await api("/gkalender" + (neu ? "?neu=1" : "")); K.googleZeit = Date.now(); }
  catch { K.google = K.google || { eingerichtet: false, termine: [] }; }
}
const K_GFARBEN = ["#0891b2", "#db2777", "#65a30d", "#ea580c", "#7c3aed", "#ca8a04"];
function kGName(g) { const k = K.google && K.google.kalender; return (k && k[g.k || 0] && k[g.k || 0].name) || "Google Kalender"; }
function kGoogleTermine() {
  const t = [];
  for (const g of (K.google && K.google.termine) || []) {
    const farbe = K_GFARBEN[(g.k || 0) % K_GFARBEN.length], quelle = kGName(g);
    const zeit = g.ganztag ? "" : new Date(g.beginn).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const los = () => dialog(`<h2>${esc(g.titel)}</h2><p class="meta">${g.ganztag ? (g.beginn === g.ende ? de(datum(g.beginn)) : de(datum(g.beginn)) + " – " + de(datum(g.ende))) + " (ganztägig)"
      : new Date(g.beginn).toLocaleString("de-DE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + " – " + new Date(g.ende).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</p>
      ${g.ort ? `<p>📍 ${esc(g.ort)}</p>` : ""}<p class="hinweis">Aus Google Kalender „${esc(quelle)}“. Ändern bitte dort.</p><div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`);
    if (g.ganztag) {
      for (let d = datum(g.beginn), e = datum(g.ende), n = 0; d <= e && n < 60; d.setDate(d.getDate() + 1), n++)
        t.push({ tag: iso(d), art: "google", farbe, text: g.titel, u: quelle + " · ganztägig", los, p: 0 });
    } else t.push({ tag: iso(new Date(g.beginn)), art: "google", farbe, text: `${zeit} ${g.titel}`, u: quelle + (g.ort ? " · " + g.ort : ""), los, p: 0, zeit });
  }
  return t;
}

function kTermine() {
  const t = [];
  for (const d of S.treffer) {
    if (!d.offen || ausgeblendet(d)) continue;
    if (d.frist_d) t.push({ tag: iso(d.frist_d), art: "frist", text: d.titel, u: "Frist · " + (d.auftraggeber || ""), los: () => zeigeTreffer(d.id) });
    if (d.wv_d) t.push({ tag: iso(d.wv_d), art: "wv", text: d.titel, u: "Wiedervorlage · " + d.status, los: () => zeigeTreffer(d.id), ziehen: "wv:" + d.id });
  }
  for (const b of S.bueros) if (b.wv_d && b.status !== "Kein Interesse / Sperre")
    t.push({ tag: iso(b.wv_d), art: "buero", text: b.name, u: "Büro nachfassen · " + b.status, los: () => zeigeBuero(b.id), ziehen: "bwv:" + b.id });
  for (const a of S.aufgaben || []) if (!a.erledigt && a.faellig)
    t.push({ tag: a.faellig.slice(0, 10), art: "todo", text: a.titel, u: "To-do" + (a.projekt ? " · # " + a.projekt : ""), los: () => aBearbeiten(a), ziehen: "todo:" + a.id, p: a.prioritaet });
  for (const b of G.buchungen || []) if (b.art === "einnahme" && b.status === "offen" && datum(b.datum)) {
    const f = datum(b.datum); f.setDate(f.getDate() + 14);
    t.push({ tag: iso(f), art: "geld", text: `${b.nummer || "Rechnung"} ${b.partner || ""}`.trim(), u: "Zahlung erwartet · " + eur(b.betrag), los: () => { geheZu("geld"); buchungDialog(b, () => geld($("#inhalt"))); } });
  }
  t.push(...kGoogleTermine());
  return t.filter((x) => !K.filter[x.art]);
}

function kalender(el) {
  if (!K.google) { kGoogleLaden().then(() => { if (S.reiter === "kalender") kalender(el); }); }
  else if (Date.now() - K.googleZeit > 10 * 60e3) kGoogleLaden().then(() => { if (S.reiter === "kalender") kalender(el); });
  const h = heute();
  if (!K.monat) K.monat = new Date(h.getFullYear(), h.getMonth(), 1);
  if (!K.tag) K.tag = iso(h);
  const m = K.monat, start = new Date(m); start.setDate(1 - ((m.getDay() + 6) % 7));
  const tage = [...Array(42)].map((_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const termine = kTermine();
  const nachTag = {};
  for (const x of termine) (nachTag[x.tag] = nachTag[x.tag] || []).push(x);
  const reihenfolge = ["google", ...Object.keys(K_ARTEN).filter((k) => k !== "google")];
  Object.values(nachTag).forEach((l) => l.sort((a, b) => reihenfolge.indexOf(a.art) - reihenfolge.indexOf(b.art) || (a.p ?? 4) - (b.p ?? 4) || String(a.zeit || "").localeCompare(b.zeit || "")));
  const stunden = {};
  for (const z of (typeof Z !== "undefined" && Z.zeiten) || []) { const k = iso(new Date(z.beginn)); stunden[k] = (stunden[k] || 0) + zMin(z); }
  const ueberfaellig = termine.filter((x) => x.tag < iso(h) && ["todo", "wv", "buero"].includes(x.art)).length;
  const sichtbar = tage.slice(35).every((d) => d.getMonth() !== m.getMonth()) ? 35 : 42;

  el.innerHTML = `<div class="k-seite">
    <div class="k-leiste">
      <div class="segment"><button id="k-zurueck" title="Voriger Monat">‹</button><button id="k-heute">Heute</button><button id="k-vor" title="Nächster Monat">›</button></div>
      <h2>${m.toLocaleDateString("de-DE", { month: "long", year: "numeric" })}</h2>
      <span style="flex:1"></span>
      <div class="k-filter">${Object.entries(K_ARTEN).map(([k, [t, f]]) => `<button class="k-chip ${K.filter[k] ? "aus" : ""}" data-f="${k}"><span class="punkt" style="background:${f}"></span>${t}</button>`).join("")}</div>
      <button class="btn klein" id="k-ics" title="Als Kalenderdatei für Outlook/Google exportieren">.ics</button>
      <button class="btn klein" id="k-google" title="Google Kalender verbinden / neu laden">${K.google && K.google.eingerichtet ? "⟳ Google" : "＋ Google Kalender"}</button>
      ${K.google && K.google.eingerichtet ? `<button class="btn klein" id="k-gplus" title="Weiteren Google Kalender hinzufügen">＋ Kalender</button>` : ""}
    </div>
    ${ueberfaellig ? `<div class="k-hinweis">${ueberfaellig} überfällige${ueberfaellig === 1 ? "r Termin liegt" : " Termine liegen"} in der Vergangenheit.${schmal() ? "" : " Zieh sie auf einen neuen Tag oder:"} <button class="btn klein" id="k-holen">Alle auf heute holen</button></div>` : ""}
    <div class="k-layout">
      <div class="k-gitter" style="--zeilen:${sichtbar / 7}">
        ${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((t) => `<div class="k-wt">${t}</div>`).join("")}
        ${tage.slice(0, sichtbar).map((d) => {
          const k = iso(d), l = nachTag[k] || [], st = stunden[k];
          return `<div class="k-tag ${d.getMonth() !== m.getMonth() ? "fremd" : ""} ${k === iso(h) ? "heute" : ""} ${k === K.tag ? "gewaehlt" : ""} ${d.getDay() % 6 === 0 ? "we" : ""}" data-tag="${k}">
            <div class="k-kopf"><span class="k-nr">${d.getDate()}</span>${st ? `<span class="k-std" title="erfasste Zeit">${zStd(st)}</span>` : ""}</div>
            <div class="k-termine">${l.slice(0, 4).map((x, i) => `<div class="k-t ${x.art}" ${x.farbe ? `style="--f:${x.farbe}"` : ""} ${x.ziehen ? `draggable="true" data-z="${esc(x.ziehen)}"` : ""} data-i="${i}" title="${esc(x.text + " – " + x.u)}">${esc(x.text)}</div>`).join("")}
              ${l.length > 4 ? `<div class="k-mehr">+${l.length - 4} weitere</div>` : ""}</div>
            <div class="k-punkte">${[...new Set(l.map((x) => x.art))].map((a) => `<span style="background:${K_ARTEN[a][1]}"></span>`).join("")}</div>
          </div>`;
        }).join("")}
      </div>
      <div class="karte k-agenda" id="k-agenda"></div>
    </div>
  </div>`;
  kAgenda(nachTag, stunden);

  const neuMonat = (n) => { K.monat = new Date(m.getFullYear(), m.getMonth() + n, 1); kalender(el); };
  $("#k-zurueck").onclick = () => neuMonat(-1);
  $("#k-vor").onclick = () => neuMonat(1);
  $("#k-heute").onclick = () => { K.monat = null; K.tag = iso(h); kalender(el); };
  if ($("#k-holen")) $("#k-holen").onclick = async (e) => {
    e.target.disabled = true;
    const l = termine.filter((x) => x.tag < iso(h) && x.ziehen).map((x) => [x.ziehen, x.tag]);
    const setzen = async (liste) => { for (const [z, tag] of liste) await kSetzen(z, tag); aZahlAktualisieren(); if (S.reiter === "kalender") kalender($("#inhalt")); if (window.erinnerungenZaehlen) erinnerungenZaehlen(); };
    try { await setzen(l.map(([z]) => [z, iso(h)])); } catch { return kalender(el); }
    rueckgaengig(`${l.length} auf heute geholt`, () => setzen(l));
  };
  $("#k-ics").onclick = icsExport;
  $("#k-google").onclick = async () => {
    if (K.google && K.google.eingerichtet) { toast("Lade Google Kalender …"); await kGoogleLaden(true); kalender(el);
      return toast(K.google.fehler && K.google.fehler.length ? "Google Kalender: " + K.google.fehler.join(", ") : `${K.google.termine.length} Termine aus Google geladen.`, 4000); }
    kGoogleEinrichten();
  };
  if ($("#k-gplus")) $("#k-gplus").onclick = () => kGoogleEinrichten();
  el.querySelectorAll(".k-chip").forEach((c) => c.onclick = () => { K.filter[c.dataset.f] = !K.filter[c.dataset.f]; localStorage.setItem("kFilter", JSON.stringify(K.filter)); kalender(el); });
  el.querySelectorAll(".k-tag").forEach((t) => {
    t.onclick = (e) => {
      const x = e.target.closest(".k-t");
      if (x) return nachTag[t.dataset.tag][+x.dataset.i].los();
      K.tag = t.dataset.tag;
      el.querySelectorAll(".k-tag").forEach((y) => y.classList.toggle("gewaehlt", y === t));
      kAgenda(nachTag, stunden);
    };
    t.ondblclick = (e) => { if (!e.target.closest(".k-t")) kNeuesTodo(t.dataset.tag); };
    t.ondragover = (e) => { e.preventDefault(); t.classList.add("ziel"); };
    t.ondragleave = () => t.classList.remove("ziel");
    t.ondrop = (e) => { e.preventDefault(); t.classList.remove("ziel"); kVerschieben(e.dataTransfer.getData("text/plain"), t.dataset.tag); };
  });
  el.querySelectorAll(".k-t[draggable]").forEach((x) => x.ondragstart = (e) => { e.dataTransfer.setData("text/plain", x.dataset.z); e.dataTransfer.effectAllowed = "move"; });
}

function kAgenda(nachTag, stunden) {
  const box = $("#k-agenda"); if (!box) return;
  const d = datum(K.tag), l = nachTag[K.tag] || [];
  const zeiten = ((typeof Z !== "undefined" && Z.zeiten) || []).filter((z) => iso(new Date(z.beginn)) === K.tag);
  box.innerHTML = `<div class="k-akopf"><div><b>${d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}</b><div class="meta">${tageText(d)}</div></div>
      <button class="btn klein" id="k-plus">＋ To-do</button></div>
    ${l.map((x, i) => `<div class="k-azeile" data-i="${i}"><span class="k-strich" style="background:${x.farbe || K_ARTEN[x.art][1]}"></span><div><div>${esc(x.text)}</div><small>${esc(x.u)}</small></div></div>`).join("")
      || `<div class="meta" style="padding:14px 0">Keine Termine. Doppelklick auf einen Tag legt ein To-do an.</div>`}
    ${zeiten.length ? `<div class="k-ztitel">Erfasste Zeit · ${zStd(stunden[K.tag] || 0)} Std.</div>${zeiten.map((z) => `<div class="k-zzeile" data-z="${esc(z.id)}"><span>${zUhrzeit(z.beginn)}–${z.ende ? zUhrzeit(z.ende) : "läuft"}</span><span>${esc(z.projekt || z.beschreibung || "")}</span></div>`).join("")}` : ""}`;
  box.querySelectorAll(".k-azeile").forEach((r) => r.onclick = () => l[+r.dataset.i].los());
  box.querySelectorAll(".k-zzeile").forEach((r) => r.onclick = () => zeitDialog(Z.zeiten.find((z) => z.id === r.dataset.z)));
  $("#k-plus").onclick = () => kNeuesTodo(K.tag);
}

function kNeuesTodo(tag) {
  const hg = aBearbeiten({ titel: "", prioritaet: 4, faellig: tag, projekt: "", wiederholung: "" });
  const ok = $("#af-ok", hg), alt = ok.onclick;
  ok.onclick = async () => { await alt(); if (S.reiter === "kalender") kalender($("#inhalt")); };
  setTimeout(() => $("#af-titel", hg).focus(), 30);
}

// Einen Termin („todo:“, „wv:“ oder „bwv:“ + id) auf einen Tag setzen und speichern
async function kSetzen(z, tag) {
  const [art, ...rest] = z.split(":"), id = rest.join(":");
  if (art === "todo") await aSpeichern(id, { faellig: tag });
  else if (art === "wv") {
    const d = eintrag(id); if (!d) return;
    d.wiedervorlage = tag; ableiten(d);
    await speichere("/bearbeitung/" + encodeURIComponent(id), "PUT", { wiedervorlage: tag, verlauf_eintrag: "Wiedervorlage: " + de(datum(tag)) });
  } else if (art === "bwv") {
    const b = buero(id); if (!b) return;
    b.wiedervorlage = tag; bueroAbleiten(b);
    await speichere("/buero/" + encodeURIComponent(id), "PUT", { wiedervorlage: tag, verlauf_eintrag: "Wiedervorlage: " + de(datum(tag)) });
  }
}
async function kVerschieben(z, tag) {
  if (!z) return;
  await kSetzen(z, tag);
  aZahlAktualisieren();
  toast("Verschoben auf " + de(datum(tag)));
  K.tag = tag;
  kalender($("#inhalt"));
  if (window.erinnerungenZaehlen) erinnerungenZaehlen();
}

function kGoogleEinrichten() {
  const da = !!(S.einst && S.einst.gkal_url);
  const liste = ((K.google && K.google.kalender) || []).map((k, i) =>
    `<li><span class="k-strich" style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${K_GFARBEN[i % K_GFARBEN.length]}"></span> ${esc(k.name)}${k.fehler ? " (lädt nicht)" : ""}</li>`).join("");
  dialog(`<h2>${da ? "Weiteren Google Kalender hinzufügen" : "Google Kalender anzeigen"}</h2>
    ${da ? `<p>Schon verbunden:</p><ul>${liste || `<li>${esc(S.einst.gkal_anzahl || "1")} Kalender</li>`}</ul>` : `<p>Deine Google-Termine erscheinen dann hier im Kalender (nur lesen, in Google änderst du sie wie gewohnt).</p>`}
    <ol><li>Am PC <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener">Google Kalender → Einstellungen</a> öffnen.</li>
      <li>Links unter „Einstellungen für meine Kalender“ den Kalender anklicken${da ? ", der noch fehlt" : ""}.</li>
      <li>Ganz unten bei <b>„Privatadresse im iCal-Format“</b> auf Kopieren klicken.</li>
      <li>Die Adresse hier einfügen und speichern.</li></ol>
    <div class="feld"><label>Privatadresse im iCal-Format (mehrere Kalender: je eine Zeile)</label><textarea id="gk-url" rows="3" placeholder="https://calendar.google.com/calendar/ical/…/private-…/basic.ics"></textarea></div>
    <p class="hinweis">Die Adresse ist wie ein Passwort: Wer sie kennt, sieht deine Termine. Sie wird nur auf deinem Server gespeichert und nicht wieder angezeigt.</p>
    <div class="knoepfe"><button class="btn haupt" id="gk-ok">${da ? "Hinzufügen" : "Speichern"}</button>
      ${da ? `<button class="btn" id="gk-weg" title="Alle Google Kalender trennen">Alle trennen</button>` : ""}<button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const fertig = async (text) => {
      hg.remove(); toast(text);
      await kGoogleLaden(true);
      if (S.reiter === "kalender") kalender($("#inhalt"));
      if (K.google && K.google.eingerichtet)
        toast(K.google.fehler && K.google.fehler.length ? "Konnte nicht laden: " + K.google.fehler.join(", ") : `${K.google.termine.length} Termine aus ${(K.google.kalender || []).length} Google Kalender${(K.google.kalender || []).length === 1 ? "" : "n"} geladen.`, 5000);
    };
    $("#gk-ok", hg).onclick = async () => {
      const u = $("#gk-url", hg).value.trim();
      if (!/https:\/\/|webcal:/.test(u)) return toast("Bitte die Adresse einfügen (beginnt mit https://)");
      await speichere("/einstellungen", "PUT", da ? { gkal_dazu: u } : { gkal_url: u });
      S.einst.gkal_url = "(hinterlegt)";
      await fertig("Lade Google Kalender …");
    };
    if ($("#gk-weg", hg)) $("#gk-weg", hg).onclick = async () => {
      if (!confirm("Alle Google Kalender aus dem Auftragsmanager entfernen? (In Google bleibt alles.)")) return;
      await speichere("/einstellungen", "PUT", { gkal_url: "" });
      delete S.einst.gkal_url; K.google = { eingerichtet: false, termine: [] };
      await fertig("Google Kalender getrennt.");
    };
  });
}
