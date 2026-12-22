// =====================================================================
//  Auftragsmanager – Bedienung: Symbole, Suche über alles (Strg+K),
//  Hell/Dunkel, Tastenkürzel, Erinnerungen, Neu-Menü und die
//  Anbindung an das Windows-Programm (Auftragsmanager.exe 2.x).
//  Wird als letztes Skript geladen und startet die App.
// =====================================================================
"use strict";

// ---------------------------------------------------------------------
//  Symbole (Linien-Icons, 24×24)
// ---------------------------------------------------------------------
const svg = (p) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
window.ICON = {
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>'),
  check: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8 12.5 3 3 5-6"/>'),
  kalender: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h2M14 14h2M8 17.5h2"/>'),
  inbox: svg('<path d="M3.5 13.5 6 5h12l2.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19z"/><path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5"/>'),
  spalten: svg('<rect x="3.5" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="16.5" y="4" width="4" height="7" rx="1.5"/>'),
  gebaeude: svg('<path d="M4 21V5.5L12 3v18"/><path d="M12 8.5 20 11v10"/><path d="M3 21h18M7.5 8h1M7.5 11.5h1M7.5 15h1M15.5 14h1M15.5 17.5h1"/>'),
  uhr: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2.5h4"/>'),
  euro: svg('<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5"/><path d="M4 10.5h9M4 13.5h9"/>'),
  suche: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'),
  glocke: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
  sync: svg('<path d="M20 11a8 8 0 0 0-14.3-4.5L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.5L20 15.5"/><path d="M20 20v-4.5h-4.5"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  mehr: svg('<circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/>'),
  mond: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  sonne: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
  tastatur: svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10"/>'),
  play: svg('<path d="M7 4.5v15l12-7.5z"/>'),
  stop: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  brief: svg('<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>'),
  ordner: svg('<path d="M3.5 7.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9.5A1.5 1.5 0 0 0 19 8h-7l-2-2.5H5A1.5 1.5 0 0 0 3.5 7z"/><path d="M8 13.5h8"/>'),
  flamme: svg('<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.6-8.3.5 1.6 1.4 2.7 2.6 3.3.1-2.6 1.3-5 3.3-6.8.3 3.4 3.5 5.6 3.5 10 0 4.6-2.7 8-6.5 8z"/><path d="M12 21c-1.6 0-2.7-1.1-2.7-2.7 0-1.8 1.6-2.7 2.2-4.3 1.6 1.1 3.2 2.4 3.2 4.3 0 1.6-1.1 2.7-2.7 2.7z"/>'),
  pfeil: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  diagramm: svg('<path d="M4 20V4M4 20h16"/><rect x="7" y="12" width="3" height="5" rx="1"/><rect x="12" y="8" width="3" height="9" rx="1"/><rect x="17" y="5" width="3" height="12" rx="1"/>'),
  personen: svg('<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18.5 20a6.5 6.5 0 0 0-3-5.5"/>'),
  mehrfach: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>'),
  nachfassen: svg('<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>'),
};
const ICON = window.ICON;

// ---------------------------------------------------------------------
//  Windows-Programm (Auftragsmanager.exe 2.x)
// ---------------------------------------------------------------------
const DESKTOP = /[?&]app=desktop/.test(location.search) || sessionStorage.getItem("desktop") === "1";
if (DESKTOP) {
  sessionStorage.setItem("desktop", "1");
  document.documentElement.classList.add("desktop");
  const pv = () => window.pywebview && window.pywebview.api;
  // Links im normalen Browser, Mails im Mailprogramm öffnen
  oeffnen = (url) => (pv() ? pv().extern(url) : window.open(url, "_blank"));
  mailto = (an, betreff, text) => {
    const u = `mailto:${encodeURIComponent(an || "")}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`;
    pv() ? pv().extern(u) : (location.href = u);
  };
  // Druckansichten (Briefe, EÜR): im Programm als Vorschau-Ebene statt neuem Fenster
  const original = window.open.bind(window);
  window.open = (url, ziel, opt) => {
    if (url) { if (pv()) { pv().extern(new URL(url, location.href).href); return null; } return original(url, ziel, opt); }
    let html = "";
    const ebene = { document: { write: (t) => (html += t), close: () => zeigeDruck(html, ebene) }, print: () => ebene.frame && ebene.frame.contentWindow.print(), close: () => {} };
    return ebene;
  };
}
function zeigeDruck(html, ebene) {
  const hg = document.createElement("div");
  hg.className = "druck-ebene";
  hg.innerHTML = `<div class="druck-leiste"><b>Vorschau</b><span style="flex:1"></span>
    <button class="btn haupt" id="dr-druck">Drucken / als PDF speichern</button><button class="btn" id="dr-zu">Schließen</button></div><iframe></iframe>`;
  document.body.appendChild(hg);
  const f = $("iframe", hg);
  f.srcdoc = html;
  ebene.frame = f;
  $("#dr-druck", hg).onclick = () => f.contentWindow.print();
  $("#dr-zu", hg).onclick = () => hg.remove();
}

// Daten der alten Version 1.x (lokale Datenbank) einmalig auf den Server übernehmen
async function alteDatenUebernehmen() {
  if (!DESKTOP) return;
  for (let i = 0; i < 40 && !(window.pywebview && window.pywebview.api && window.pywebview.api.alte_daten); i++) await new Promise((r) => setTimeout(r, 150));
  const pv = window.pywebview && window.pywebview.api;
  if (!pv || !pv.alte_daten) return;
  const d = await pv.alte_daten();
  if (!d || d.fehler || (!(d.bearbeitung || []).length && !(d.bueros || []).length && !(d.eigen || []).length)) return;
  const nB = d.bearbeitung.length, nBu = d.bueros.length, nE = d.eigen.length;
  dialog(`<h2>Daten aus der alten Version übernehmen?</h2>
    <p>Auf diesem Computer liegen noch Daten aus dem alten Auftragsmanager (Version 1.x):</p>
    <ul><li>${nB} bearbeitete Treffer (Status, Notizen, Wiedervorlagen)</li><li>${nBu} Büros</li><li>${nE} eigene Aufträge</li></ul>
    <p class="hinweis">Sie kommen auf den Server, dann siehst du sie auch auf dem Handy. Was du dort schon geändert hast, wird nicht überschrieben.</p>
    <div class="knoepfe"><button class="btn haupt" id="ue-ok">Übernehmen</button><button class="btn" id="ue-nie">Nicht übernehmen</button><button class="btn" id="zu">Später</button></div>`, (hg) => {
    $("#ue-nie", hg).onclick = async () => { await pv.alte_daten_erledigt(); hg.remove(); };
    $("#ue-ok", hg).onclick = async () => {
      $("#ue-ok", hg).disabled = true; $("#ue-ok", hg).textContent = "Übertrage …";
      try {
        const n = await migrieren(d);
        await pv.alte_daten_erledigt();
        hg.remove(); await laden(); render();
        toast(`Übernommen: ${n.b} Treffer, ${n.bu} Büros, ${n.e} eigene Aufträge.`, 6000);
      } catch (e) { toast("Übernahme fehlgeschlagen: " + e.message, 6000); $("#ue-ok", hg).disabled = false; $("#ue-ok", hg).textContent = "Erneut versuchen"; }
    };
  });
}
async function migrieren(d) {
  const n = { b: 0, bu: 0, e: 0 };
  // Eigene Aufträge neu anlegen (Server vergibt neue IDs); Bearbeitung dazu umschreiben
  const umbenannt = {};
  const schon = new Set(S.treffer.filter((t) => t.eigen).map((t) => t.titel + "|" + (t.auftraggeber || "")));
  for (const t of d.eigen) {
    if (schon.has(t.titel + "|" + (t.auftraggeber || ""))) continue;
    const r = await api("/eigen", "POST", { titel: t.titel, auftraggeber: t.auftraggeber || "", ort: t.ort || "", frist: t.frist || "",
      link: t.link || "", beschreibung: t.beschreibung || "", fachgebiet: t.fachgebiet || "eigen" });
    umbenannt[t.id_alt] = r.id; n.e++;
  }
  // Bearbeitungen: nur, wenn der Treffer auf dem Server noch unbearbeitet ist
  const server = new Map(S.treffer.map((t) => [t.id, t]));
  for (const b of d.bearbeitung) {
    const id = umbenannt[b.id] || b.id, t = server.get(id);
    if (t && (t.status !== "Neu" || t.notiz || t.wiedervorlage)) continue;
    const f = {};
    for (const k of ["status", "notiz", "grund", "wiedervorlage", "auftragswert"]) if (b[k]) f[k] = b[k];
    f.gelesen = 1;
    await api("/bearbeitung/" + encodeURIComponent(id), "PUT", { ...f, verlauf_eintrag: "Aus Desktop-Version 1.x übernommen" });
    n.b++;
  }
  // Büros: anlegen/ergänzen, dann Status und Notizen setzen, wenn auf dem Server noch "Neu"
  if (d.bueros.length) {
    await api("/bueros", "POST", { bueros: d.bueros.map((b) => ({ ...b, herkunft: undefined, verlauf: undefined, status: undefined })) });
    const alle = (await api("/alles")).bueros;
    const sb = new Map(alle.map((b) => [b.id, b]));
    for (const b of d.bueros) {
      const id = bueroId(b.name), x = sb.get(id);
      if (!x) continue;
      const f = {};
      if (b.status && b.status !== "Neu" && x.status === "Neu") f.status = b.status;
      for (const k of ["notiz", "wiedervorlage", "angeschrieben"]) if (b[k] && !x[k]) f[k] = b[k];
      if (Object.keys(f).length) await api("/buero/" + encodeURIComponent(id), "PUT", { ...f, verlauf_eintrag: "Aus Desktop-Version 1.x übernommen" });
      n.bu++;
    }
  }
  // Einstellungen: nur fehlende ergänzen
  const fehlend = Object.fromEntries(Object.entries(d.einstellungen || {}).filter(([k]) => !S.einst[k]));
  if (Object.keys(fehlend).length) await api("/einstellungen", "PUT", fehlend);
  return n;
}

// ---------------------------------------------------------------------
//  Hell / Dunkel
// ---------------------------------------------------------------------
function themaSetzen(t) {
  localStorage.setItem("thema", t);
  document.documentElement.dataset.thema = t === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dunkel" : "hell") : t;
  const b = $("#thema"); if (b) b.innerHTML = (document.documentElement.dataset.thema === "dunkel" ? ICON.sonne : ICON.mond) + `<span class="r-text">${document.documentElement.dataset.thema === "dunkel" ? "Hell" : "Dunkel"}</span>`;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = document.documentElement.dataset.thema === "dunkel" ? "#0f172a" : "#ffffff";
}
const themaWechseln = () => themaSetzen(document.documentElement.dataset.thema === "dunkel" ? "hell" : "dunkel");
themaSetzen(localStorage.getItem("thema") || "system");

// ---------------------------------------------------------------------
//  Kopfzeile: nach jedem render() binden
// ---------------------------------------------------------------------
function kopfBinden() {
  $("#suchen").onclick = palette;
  $("#glocke").onclick = glocke;
  $("#thema").onclick = themaWechseln;
  $("#tasten").onclick = tastenHilfe;
  themaSetzen(localStorage.getItem("thema") || "system");
  erinnerungenZaehlen();
  if (window.uhrMini) uhrMini();
}

// ---------------------------------------------------------------------
//  Neu-Menü
// ---------------------------------------------------------------------
function neuMenue(ev) {
  const punkte = [
    ["To-do", "Q", () => todoZu("", "")],
    ["Eigener Auftrag", "", eigenerAuftrag],
    ["Zeit erfassen (Uhr starten)", "T", () => zeitStarten({})],
    ["Zeit nachtragen", "", () => zeitDialog({})],
    ["Angebot / Projekt", "", () => { geheZu("projekte"); setTimeout(pjNeuDialog, 50); }],
    ["Rechnung / Einnahme", "", () => geldNeu("einnahme")],
    ["Ausgabe", "", () => geldNeu("ausgabe")],
    ["Büro", "", () => { geheZu("bueros"); setTimeout(bueroNeu, 50); }],
  ];
  kleinesMenue(ev.currentTarget, punkte);
}
async function geldNeu(art) {
  if (!G.buchungen) await geldLaden();
  geheZu("geld");
  buchungDialog({ art, bereich: "planung", datum: iso(heute()), status: art === "einnahme" ? "offen" : "bezahlt", betrag: 0 }, () => geld($("#inhalt")));
}
function kleinesMenue(anker, punkte) {
  const alt = $(".menue"); if (alt) return alt.remove();
  const m = document.createElement("div");
  m.className = "menue";
  m.innerHTML = punkte.map(([t, k], i) => `<button data-i="${i}">${t}${k ? `<kbd>${k}</kbd>` : ""}</button>`).join("");
  const r = anker.getBoundingClientRect();
  m.style.top = r.bottom + 6 + "px"; m.style.right = Math.max(10, innerWidth - r.right) + "px";
  m.onclick = (e) => { const b = e.target.closest("button"); if (b) { m.remove(); punkte[+b.dataset.i][2](); } };
  document.body.appendChild(m);
  // am Handy nicht links aus dem Bild laufen (erst mit vollem Platz messen, wie breit das Menü wird)
  const rechts = parseFloat(m.style.right); m.style.right = "10px";
  m.style.right = Math.max(10, Math.min(rechts, innerWidth - Math.ceil(m.offsetWidth) - 11)) + "px";
  setTimeout(() => document.addEventListener("click", function weg(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("click", weg); } }), 0);
}
function todoZu(titel, bezug) {
  const hg = aBearbeiten({ titel, bezug, prioritaet: 4, faellig: iso(plusTage(bezug ? 1 : 0)), projekt: "", wiederholung: "" });
  setTimeout(() => { const t = $("#af-titel", hg); if (t) { t.focus(); t.select(); } }, 30);
}

// ---------------------------------------------------------------------
//  Suche über alles (Strg+K)
// ---------------------------------------------------------------------
// Nur Ziffern, Landesvorwahl wie 0: „+49 (212) 12-34“ und „0212 1234“ sind dieselbe Nummer
const nurNummer = (t) => String(t || "").replace(/\(0\)/g, "").replace(/[^\d+]/g, "").replace(/^(\+49|0049)0?/, "0").replace(/\D/g, "");
function paletteEintraege() {
  const e = [];
  const geh = (k) => () => geheZu(k);
  for (const [, l] of REITER) for (const [k, t] of l) e.push({ art: "Gehe zu", t, ic: "pfeil", los: geh(k) });
  e.push(
    { art: "Aktion", t: "Neue Aufgabe", k: "Q", los: () => todoZu("", "") },
    { art: "Aktion", t: "Eigenen Auftrag anlegen", los: eigenerAuftrag },
    { art: "Aktion", t: Z.laeuft ? "Zeiterfassung stoppen" : "Zeiterfassung starten", k: "T", los: () => (Z.laeuft ? zeitStoppen() : zeitStarten({})) },
    { art: "Aktion", t: "Zeit nachtragen", los: () => zeitDialog({}) },
    { art: "Aktion", t: "Neues Angebot", los: () => { geheZu("projekte"); setTimeout(pjNeuDialog, 50); } },
    { art: "Aktion", t: "Rechnung / Einnahme erfassen", los: () => geldNeu("einnahme") },
    { art: "Aktion", t: "Ausgabe erfassen", los: () => geldNeu("ausgabe") },
    { art: "Aktion", t: "Neue Treffer holen", los: holen },
    { art: "Aktion", t: "Hell / Dunkel umschalten", k: "Strg ⇧ L", los: themaWechseln },
    { art: "Aktion", t: "Einstellungen (Firma, Absender, Bank)", los: einstellungen },
    { art: "Aktion", t: "Datensicherung herunterladen", los: () => sicherungHerunterladen() },
    { art: "Aktion", t: "Nachfassen: Angebote und Rechnungen", los: () => geheZu("nachfassen") },
    { art: "Aktion", t: "Kennzahlen ansehen", los: () => geheZu("kennzahlen") },
    { art: "Aktion", t: "Fristen in den Kalender (.ics)", los: icsExport },
    { art: "Aktion", t: "Feedback für Claude kopieren", los: feedback },
    { art: "Aktion", t: "Tastenkürzel anzeigen", k: "?", los: tastenHilfe },
  );
  for (const d of S.treffer) e.push({ art: "Auftrag", t: d.titel, u: [d.auftraggeber, d.ortname, d.status !== "Neu" ? d.status : ""].filter(Boolean).join(" · "),
    such: [d.titel, d.auftraggeber, d.ort, d.plz, d.gewinner, d.notiz].join(" "), los: () => zeigeTreffer(d.id), rang: d.offen ? 1 : 0, tel: nurNummer(d.kontaktTel || d.gewinnerTel) });
  for (const b of S.bueros) e.push({ art: "Büro", t: b.name, u: [b.ortname, b.status].filter(Boolean).join(" · "),
    such: [b.name, b.ort, b.plz, b.ansprechpartner, b.notiz].join(" "), los: () => zeigeBuero(b.id), rang: 0, tel: nurNummer(b.telefon) });
  if (typeof SHK !== "undefined") for (const b of SHK.liste || []) e.push({ art: "SHK-Partner", t: b.name, u: [b.ortname, b.status].filter(Boolean).join(" · "),
    such: [b.name, b.ort, b.ansprechpartner, b.notiz].join(" "), los: () => { SHK.status = "Alle"; SHK.aktuell = b.id; S.suche = ""; geheZu("shk"); }, rang: 0, tel: nurNummer(b.telefon) });
  for (const a of S.aufgaben || []) e.push({ art: "To-do", t: a.titel, u: [a.projekt ? "# " + a.projekt : "", a.faellig ? de(datum(a.faellig)) : "", a.erledigt ? "erledigt" : ""].filter(Boolean).join(" · "),
    such: [a.titel, a.notiz, a.projekt].join(" "), los: () => aBearbeiten(a), rang: a.erledigt ? 0 : 2 });
  // Heizlast-Projekte, Anfragen, Angebote/Rechnungen/Projektnummern und Kunden
  const kunden = new Map();
  const kunde = (name, mail, los, u) => {
    const n = String(name || "").trim(), m = String(mail || "").trim().toLowerCase();
    if (!n && !m) return;
    const k = m || n.toLowerCase();
    const alt = kunden.get(k) || { t: n || m, mail: m, u: [], los };
    if (n && alt.t === alt.mail) alt.t = n;
    if (u && !alt.u.includes(u)) alt.u.push(u);
    kunden.set(k, alt);
  };
  const phase = (p) => (typeof HL_PHASE_TEXT !== "undefined" && HL_PHASE_TEXT[p.phase]) || p.status || "";
  if (typeof HL !== "undefined") for (const p of HL.liste || []) {
    e.push({ art: "Heizlast-Projekt", t: p.name || "Heizlast-Projekt", u: [p.kunde, p.adresse, phase(p)].filter(Boolean).join(" · "),
      such: [p.name, p.kunde, p.adresse, p.status, phase(p), "heizlast"].join(" "), los: () => heizlastOeffnen(p.id), rang: ["Abgeschlossen", "Archiv"].includes(p.status) ? 1 : 3 });
    kunde(p.kunde, "", () => heizlastOeffnen(p.id), "Heizlast");
  }
  if (typeof AN !== "undefined") for (const a of AN.liste || []) {
    if (a.quelle === "agent") continue;
    const ang = (a.pruefung && a.pruefung.angaben) || {};
    e.push({ art: "Anfrage", t: `${a.von_name || a.von_mail}: ${a.betreff || "(ohne Betreff)"}`, u: [a.status, a.eingang ? de(datum(String(a.eingang).slice(0, 10))) : "", [ang.plz, ang.ort].filter(Boolean).join(" ")].filter(Boolean).join(" · "),
      such: [a.von_name, a.von_mail, a.betreff, ang.ort, ang.plz, a.notiz].join(" "), los: () => { AN.aktuell = a.id; AN.filter = "Alle"; AN.seite = "Alle"; geheZu("anfragen"); },
      rang: ["Erledigt", "Aussortiert", "Gesendet"].includes(a.status) ? 0 : 2 });
    if (a.status !== "Aussortiert") kunde(a.von_name, a.von_mail, () => { AN.aktuell = a.id; AN.filter = "Alle"; AN.seite = "Alle"; geheZu("anfragen"); }, "Anfrage");
  }
  if (typeof PJ !== "undefined") for (const v of PJ.liste || []) {
    const nr = [v.angebot.nummer, v.projekt_nr && "Projekt " + v.projekt_nr, v.rechnung.nummer].filter(Boolean);
    const k = v.kunde.firma || v.kunde.name || "";
    e.push({ art: "Projekt", t: `${nr[0] ? nr.join(" · ") + " – " : ""}${v.titel}`, u: [k, v.status].filter(Boolean).join(" · "),
      such: [v.titel, k, v.kunde.mail, v.kunde.ort, v.angebot.nummer, v.rechnung.nummer, v.projekt_nr, v.status].join(" "),
      los: () => zeigeVorgang(v.id), rang: ["Bezahlt", "Abgelehnt"].includes(v.status) ? 1 : 3, tel: nurNummer(v.kunde.telefon) });
    kunde(k, v.kunde.mail, () => zeigeVorgang(v.id), nr[0] || "Projekt");
  }
  for (const k of kunden.values()) e.push({ art: "Kunde", t: k.t, u: [k.mail !== k.t ? k.mail : "", k.u.slice(0, 3).join(", ")].filter(Boolean).join(" · "),
    such: [k.t, k.mail].join(" "), los: typeof kontaktOeffnen === "function" ? () => kontaktOeffnen(k.t, k.mail) : k.los, rang: 2 });
  for (const b of G.buchungen || []) e.push({ art: b.art === "einnahme" ? "Rechnung" : "Ausgabe", t: [b.nummer, b.partner].filter(Boolean).join(" · ") || b.beschreibung,
    u: [de(datum(b.datum)), eur(b.betrag), b.status].join(" · "), such: [b.nummer, b.partner, b.beschreibung, b.kategorie, b.betrag].join(" "),
    los: () => { geheZu("geld"); buchungDialog(b, () => geld($("#inhalt"))); }, rang: 0 });
  return e;
}
function palette() {
  if ($(".palette-hg")) return;
  let alle = paletteEintraege();
  // Heizlast-Projekte, Anfragen und Projekte nachladen, falls der Reiter noch nicht offen war
  const laden = [];
  if (typeof HL !== "undefined" && !HL.liste) laden.push(hlLaden().catch(() => {}));
  if (typeof AN !== "undefined" && !AN.liste) laden.push(anfragenLaden().catch(() => {}));
  if (typeof PJ !== "undefined" && !PJ.liste) laden.push(projekteLaden().catch(() => {}));
  if (laden.length) Promise.all(laden).then(() => { if (!document.body.contains(hg)) return; alle = paletteEintraege(); zeichnen(); });
  const hg = document.createElement("div");
  hg.className = "palette-hg";
  hg.innerHTML = `<div class="palette"><div class="p-eingabe">${ICON.suche}<input id="p-q" placeholder="Kunden, Heizlast-Projekte, Anfragen, Telefon- oder AN-/RE-Nummern, Aufträge, Befehl …" autocomplete="off"><kbd>Esc</kbd></div>
    <div class="p-liste" id="p-liste"></div><div class="p-fuss"><span><kbd>↑</kbd><kbd>↓</kbd> wählen</span><span><kbd>Enter</kbd> öffnen</span><span><kbd>Esc</kbd> schließen</span></div></div>`;
  document.body.appendChild(hg);
  const q = $("#p-q", hg), liste = $("#p-liste", hg);
  let treffer = [], wahl = 0;
  const zeichnen = () => {
    const w = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const nr = /^[\d\s()+\/.-]{5,}$/.test(q.value.trim()) ? nurNummer(q.value) : ""; // Rückruf: wer war das?
    if (!w.length) treffer = alle.filter((x) => x.art === "Aktion" || x.art === "Gehe zu");
    else {
      treffer = alle.map((x) => {
        const h = (x.t + " " + (x.such || "") + " " + x.art).toLowerCase();
        if (!(nr.length > 4 && x.tel && x.tel.includes(nr)) && !w.every((s) => h.includes(s))) return null;
        const p = (String(x.t).toLowerCase().startsWith(w[0]) ? 4 : String(x.t).toLowerCase().includes(w[0]) ? 2 : 0) + (x.rang || 0) + (x.art === "Gehe zu" || x.art === "Aktion" ? 1 : 0);
        return [p, x];
      }).filter(Boolean).sort((a, b) => b[0] - a[0]).slice(0, 60).map((x) => x[1]);
      // Getipptes direkt als Aufgabe anlegen (versteht „morgen“, „p1“, „#Projekt“ wie der Reiter To-dos)
      const p = aParse(q.value);
      if (p.titel.length > 2) treffer.push({ art: "Neu", t: `Als To-do anlegen: ${p.titel}`, u: [p.faellig ? de(p.faellig) : "heute", p.projekt && "# " + p.projekt].filter(Boolean).join(" · "), los: async () => {
        await aSpeichern("", { titel: p.titel, prioritaet: p.prio || 4, wiederholung: p.wdh, projekt: p.projekt, faellig: iso(p.faellig || heute()) });
        if (["todos", "heute"].includes(S.reiter)) render(); else aZahlAktualisieren();
        toast("To-do angelegt");
      } });
    }
    wahl = Math.min(wahl, Math.max(0, treffer.length - 1));
    let gruppe = "";
    liste.innerHTML = treffer.map((x, i) => {
      const kopf = x.art !== gruppe ? `<div class="p-gruppe">${esc(x.art)}</div>` : "";
      gruppe = x.art;
      return kopf + `<div class="p-zeile ${i === wahl ? "an" : ""}" data-i="${i}"><div class="p-t">${esc(x.t)}${x.u ? `<small>${esc(x.u)}</small>` : ""}</div>${x.k ? `<kbd>${esc(x.k)}</kbd>` : ""}</div>`;
    }).join("") || `<div class="p-leer">Nichts gefunden.</div>`;
    const a = $(".p-zeile.an", liste); if (a) a.scrollIntoView({ block: "nearest" });
  };
  const los = (i) => { const x = treffer[i]; if (!x) return; hg.remove(); x.los(); };
  q.oninput = () => { wahl = 0; zeichnen(); };
  q.onkeydown = (e) => {
    if (e.key === "ArrowDown") { wahl = Math.min(treffer.length - 1, wahl + 1); zeichnen(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { wahl = Math.max(0, wahl - 1); zeichnen(); e.preventDefault(); }
    else if (e.key === "Enter") los(wahl);
    else if (e.key === "Escape") hg.remove();
  };
  liste.onclick = (e) => { const z = e.target.closest(".p-zeile"); if (z) los(+z.dataset.i); };
  liste.onmousemove = (e) => { const z = e.target.closest(".p-zeile"); if (z && +z.dataset.i !== wahl) { wahl = +z.dataset.i; liste.querySelectorAll(".p-zeile").forEach((x) => x.classList.toggle("an", +x.dataset.i === wahl)); } };
  hg.onclick = (e) => { if (e.target === hg) hg.remove(); };
  zeichnen(); q.focus();
}

// ---------------------------------------------------------------------
//  Tastenkürzel
// ---------------------------------------------------------------------
const TASTEN = [
  ["Strg + K", "Suche über alles und Befehle"], ["/", "Suche über alles"], ["Q", "Neue Aufgabe"], ["T", "Zeiterfassung starten / stoppen"],
  ["N", "Neu … (Menü)"], ["Alt + 1 … 9", "Bereich wechseln (Reihenfolge wie im Menü)"], ["G dann Ü/D/K/F/A/P/B/J/Z/E", "Gehe zu Übersicht, To-dos, Kalender, Anfragen, Ausschreibungen, Pipeline, Büros, Projekte, Zeit, Geld"],
  ["J / K", "Nächster / voriger Auftrag in der Liste"], ["Strg + Shift + L", "Hell / Dunkel"], ["Esc", "Fenster oder Detail schließen"], ["?", "Diese Übersicht"],
];
function tastenHilfe() {
  dialog(`<h2>Tastenkürzel</h2><table class="tasten">${TASTEN.map(([k, t]) => `<tr><td>${k.split(" ").map((x) => /^(\+|…|dann|\/)$/.test(x) && x !== "/" ? x : `<kbd>${esc(x)}</kbd>`).join(" ")}</td><td>${esc(t)}</td></tr>`).join("")}</table>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`);
}
const ALLE_REITER = () => menueGruppen().flatMap(([, l]) => l.map((p) => p.k));
const G_TASTEN = { f: "anfragen", "ü": "heute", u: "heute", h: "heute", d: "todos", k: "kalender", a: "auftraege", p: "pipeline", b: "bueros", z: "zeit", e: "geld", j: "projekte", w: "heizlast" };
let gWartet = 0;
document.addEventListener("keydown", (e) => {
  const tipp = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); palette(); return; }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "l") { e.preventDefault(); themaWechseln(); return; }
  if (e.key === "Escape") {
    const x = $(".palette-hg") || $(".druck-ebene") || [...document.querySelectorAll(".dialog-hg")].pop() || $(".menue") || $(".glocke-panel");
    if (x) { x.remove(); return; }
    if (!tipp) schliesseDetail();
    return;
  }
  if (e.altKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); geheZu(ALLE_REITER()[+e.key - 1]); return; }
  if (tipp || e.ctrlKey || e.metaKey || e.altKey || $(".dialog-hg") || $(".palette-hg")) return;
  const k = e.key.toLowerCase();
  if (gWartet && Date.now() - gWartet < 1200 && G_TASTEN[k]) { gWartet = 0; e.preventDefault(); geheZu(G_TASTEN[k]); return; }
  gWartet = 0;
  if (k === "g") { gWartet = Date.now(); return; }
  if (k === "/") { e.preventDefault(); palette(); }
  else if (e.key === "?") { e.preventDefault(); tastenHilfe(); }
  else if (k === "t") { e.preventDefault(); Z.laeuft ? zeitStoppen() : zeitStarten({}); }
  else if (k === "n") { e.preventDefault(); $("#plus") && $("#plus").click(); }
  else if ((k === "j" || k === "k") && S.reiter === "auftraege") {
    const karten = [...document.querySelectorAll(".eintrag")];
    if (!karten.length) return;
    const i = karten.findIndex((x) => x.dataset.id === S.aktuell);
    const n = karten[k === "j" ? Math.min(karten.length - 1, i + 1) : Math.max(0, i - 1)];
    S.aktuell = n.dataset.id; n.scrollIntoView({ block: "nearest" }); detail(); markiere();
  }
});

// ---------------------------------------------------------------------
//  Erinnerungen (Glocke + Windows-/Browser-Hinweise)
// ---------------------------------------------------------------------
function erinnerungen() {
  const h = heute(), l = [];
  for (const a of aOffen()) {
    const f = aFaellig(a);
    if (f && f <= h) l.push({ s: "todo:" + a.id, t: a.titel, u: f < h ? "To-do überfällig seit " + de(f) : "To-do für heute", rot: f < h, los: () => aBearbeiten(a) });
  }
  for (const d of S.treffer) {
    if (!d.offen || ausgeblendet(d)) continue;
    if (d.frist_d && d.frist_d >= h && d.frist_d <= plusTage(2)) l.push({ s: "frist:" + d.id + iso(d.frist_d), t: d.titel, u: "Frist " + tageText(d.frist_d) + " (" + de(d.frist_d) + ")", rot: true, los: () => zeigeTreffer(d.id) });
    if (d.wvfaellig) l.push({ s: "wv:" + d.id + iso(d.wv_d), t: d.titel, u: "Wiedervorlage " + (d.wv_d < h ? "seit " + de(d.wv_d) : "heute"), los: () => zeigeTreffer(d.id) });
  }
  for (const b of S.bueros) if (b.wv_d && b.wv_d <= h && b.status !== "Kein Interesse / Sperre")
    l.push({ s: "bwv:" + b.id + iso(b.wv_d), t: b.name, u: "Büro nachfassen (WV " + de(b.wv_d) + ")", los: () => zeigeBuero(b.id) });
  for (const b of G.buchungen || []) if (b.art === "einnahme" && b.status === "offen" && datum(b.datum) && (h - datum(b.datum)) / 864e5 > 30)
    l.push({ s: "rg:" + b.id, t: `Rechnung ${b.nummer || ""} ${b.partner || ""}`.trim(), u: `offen seit ${de(datum(b.datum))} · ${eur(b.betrag)}`, rot: true, los: () => { geheZu("geld"); buchungDialog(b, () => geld($("#inhalt"))); } });
  if (Z.laeuft && (Date.now() - new Date(Z.laeuft.beginn)) / 36e5 > 8)
    l.push({ s: "uhr:" + Z.laeuft.id, t: "Zeiterfassung läuft seit über 8 Stunden", u: Z.laeuft.projekt || Z.laeuft.beschreibung || "", rot: true, los: () => geheZu("zeit") });
  return l;
}
function erinnerungenZaehlen() {
  const z = $("#glocke .zahl"); if (!z) return;
  const n = erinnerungen().length;
  z.hidden = !n; z.textContent = n > 99 ? "99+" : n;
}
function glocke(ev) {
  ev.stopPropagation();
  const alt = $(".glocke-panel"); if (alt) return alt.remove();
  const l = erinnerungen();
  const p = document.createElement("div");
  p.className = "glocke-panel";
  const erlaubt = DESKTOP || (window.Notification && Notification.permission === "granted");
  p.innerHTML = `<div class="gp-kopf"><b>Erinnerungen</b><span class="meta">${l.length ? l.length + " offen" : ""}</span></div>
    <div class="gp-liste">${l.map((x, i) => `<div class="gp-zeile" data-i="${i}"><span class="gp-punkt ${x.rot ? "rot" : ""}"></span><div><div>${esc(x.t)}</div><small>${esc(x.u)}</small></div></div>`).join("") || `<div class="p-leer">Alles erledigt. 🎉</div>`}</div>
    <div class="gp-fuss">${erlaubt ? `<span class="meta">Hinweise ${DESKTOP ? "von Windows" : "im Browser"} sind an.</span>` : `<button class="btn klein" id="gp-an">Hinweise einschalten</button>`}</div>`;
  document.body.appendChild(p);
  const r = ev.currentTarget.getBoundingClientRect();
  p.style.top = r.bottom + 6 + "px"; p.style.right = Math.max(10, innerWidth - r.right) + "px";
  p.onclick = (e) => { const z = e.target.closest(".gp-zeile"); if (z) { p.remove(); l[+z.dataset.i].los(); } e.stopPropagation(); };
  const an = $("#gp-an", p);
  if (an) an.onclick = async () => {
    if (!window.Notification) return toast("Dieser Browser kann keine Hinweise anzeigen.");
    const r = await Notification.requestPermission();
    toast(r === "granted" ? "Hinweise eingeschaltet." : "Hinweise wurden nicht erlaubt.");
    p.remove();
  };
  setTimeout(() => document.addEventListener("click", function weg(e) { if (!p.contains(e.target)) { p.remove(); document.removeEventListener("click", weg); } }), 0);
}
// Einmal pro Tag und Eintrag einen Hinweis zeigen (beim Start und alle 10 Minuten)
function hinweiseSenden() {
  erinnerungenZaehlen();
  const tag = iso(heute());
  let gesendet = {};
  try { gesendet = JSON.parse(localStorage.getItem("hinweise") || "{}"); } catch { /* leer */ }
  for (const k of Object.keys(gesendet)) if (gesendet[k] !== tag) delete gesendet[k];
  const neu = erinnerungen().filter((x) => !gesendet[x.s]);
  if (!neu.length) return;
  const titel = neu.length === 1 ? neu[0].t : `${neu.length} Erinnerungen`;
  const text = neu.length === 1 ? neu[0].u : neu.slice(0, 3).map((x) => "• " + x.t).join("\n") + (neu.length > 3 ? `\n… und ${neu.length - 3} weitere` : "");
  const pv = window.pywebview && window.pywebview.api;
  if (DESKTOP && pv && pv.benachrichtigen) pv.benachrichtigen(titel, text);
  else if (window.Notification && Notification.permission === "granted") {
    try { new Notification(titel, { body: text, icon: "/icon-192.png", tag: "auftragsmanager" }); } catch { /* Android: nur über Service Worker */ }
  } else return;
  neu.forEach((x) => (gesendet[x.s] = tag));
  localStorage.setItem("hinweise", JSON.stringify(gesendet));
}

// ---------------------------------------------------------------------
//  Start
// ---------------------------------------------------------------------
let gestartet = false;
function nachStart() {
  if (gestartet) return;
  gestartet = true;
  setTimeout(hinweiseSenden, 4000);
  setInterval(hinweiseSenden, 10 * 60 * 1000);
  alteDatenUebernehmen().catch(() => {});
}
start();
