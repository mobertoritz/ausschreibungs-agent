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
// Runden wie auf dem PDF: jede Zeile kaufmännisch auf Cent, dann zusammenzählen
const pjCent = (n) => { const v = Number(n) || 0; return Math.sign(v) * Math.round((Math.abs(v) + 1e-9) * 100) / 100 || 0; };
const pjZeile = (p) => pjCent((Number(p.menge) || 0) * (Number(p.preis) || 0));
const pjSumme = (pos) => pjCent((pos || []).reduce((s, p) => s + pjZeile(p), 0));
const pjDe = (s) => s ? de(datum(s)) : "";
const pjEintrag = (id) => (PJ.liste || []).find((v) => v.id === id);
const pjUrlNr = (v, nr) => `/api/vorgang/${encodeURIComponent(v.id)}/pdf?nr=${encodeURIComponent(nr)}`;
const pjTage = (s) => s ? Math.floor((heute() - datum(String(s).slice(0, 10))) / 864e5) : 0;
const pjUrl = (v, art, dl) => `/api/vorgang/${encodeURIComponent(v.id)}/pdf?art=${art}${dl ? "&download=1" : ""}`;
const pjZeit = (s) => s ? new Date(s).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const pjName = (v) => `${v.projekt_nr || ""} ${v.titel || ""}`.trim();

async function projekteLaden() {
  await pjSichern();
  try {
    const r = await api("/vorgaenge");
    PJ.liste = r.vorgaenge || []; PJ.einst = r.einstellungen; PJ.postfaecher = r.postfaecher || {};
  } catch (e) { PJ.ladefehler = e.message; PJ.liste = PJ.liste || []; return; }
  PJ.ladefehler = "";
}
const pjOffenZahl = () => (PJ.liste || []).filter((v) => v.status === "Rechnung gestellt" || v.status === "Beauftragt").length;
const PJ_NUR_LISTE = ["heizlast_id", "heizlast_status", "geliefert_am", "geliefert_an", "todo_erledigt", "todo_erledigt_am"];
function pjErsetzen(v) {
  const i = PJ.liste.findIndex((x) => x.id === v.id);
  // Angaben zum Heizlast-Projekt und zum To-do kommen nur mit der Liste; beim Ersetzen nicht verlieren
  if (i >= 0) for (const k of PJ_NUR_LISTE) if (v[k] == null || v[k] === "") v[k] = PJ.liste[i][k];
  // Was gerade getippt wird, ist neuer als die Antwort des Servers
  if (PJ.auto && PJ.auto.id === v.id) for (const k of ["angebot", "rechnung"]) if (PJ.auto.daten[k]) v[k] = { ...v[k], ...PJ.auto.daten[k] };
  if (i >= 0) PJ.liste[i] = v; else PJ.liste.unshift(v);
  pjLive(v);
  pjFreigabenNachladen(1500);
}
// Freigaben (nächster Schritt) im Hintergrund auffrischen. Danach nur die Kopfkarte neu zeichnen, nie die Eingabefelder
function pjFreigabenNachladen(ms = 0) {
  if (typeof FG === "undefined") return;
  clearTimeout(PJ.fgTimer);
  PJ.fgTimer = setTimeout(async () => { await freigabenLaden(); const v = PJ.aktuell && pjEintrag(PJ.aktuell); if (v) pjLive(v); }, ms);
}
function pjLive(v) {
  const karte = [...document.querySelectorAll("#pj-liste .eintrag")].find((x) => x.dataset.id === v.id);
  if (karte) karte.outerHTML = pjKarte(v);
  if (PJ.aktuell !== v.id || !$("#pj-stand")) return;
  $("#pj-stand").innerHTML = pjStandHtml(v); pjStandBinden(v);
  const kopf = $("#pj-an-kopf"); if (kopf) kopf.innerHTML = pjAngebotKopf(v);
  const sk = $("#pj-an-senden"); if (sk) { sk.textContent = pjSendenText(v); sk.classList.toggle("haupt", !v.angebot.gesendet_am || !!v.angebot_geaendert); }
  const f = $("#pj-an-fassung"); if (f) { f.innerHTML = pjFassungHtml(v); pjFassungBinden(v); }
}

// ---------------------------------------------------------------------
//  Automatisch speichern: Angebot und Rechnungsentwurf gehen beim Tippen nie verloren.
//  Der Stand wird sofort gemerkt und kurz danach gespeichert, auch wenn der Reiter schon gewechselt ist.
// ---------------------------------------------------------------------
function pjMerken(v, art) {
  if (PJ.auto && PJ.auto.id !== v.id) pjSichern();
  PJ.auto = PJ.auto || { id: v.id, daten: {} };
  const b = pjBelegLesen(art === "rechnung" ? "re" : "an");
  PJ.auto.daten[art] = b;
  const x = pjEintrag(v.id); if (x) x[art] = { ...x[art], ...b };
  pjSpeicherText(art, "wird gespeichert …");
  clearTimeout(PJ.autoTimer); PJ.autoTimer = setTimeout(() => pjSichern(), 700);
}
function pjSpeicherText(art, t, fehler) {
  const e = $(art === "rechnung" ? "#pj-re-status" : "#pj-an-status");
  if (e) { e.textContent = t; e.classList.toggle("an-fehler", !!fehler); }
}
// Offene Eingaben speichern. Gibt true zurück, wenn alles gespeichert ist.
function pjSichern() {
  clearTimeout(PJ.autoTimer);
  const a = PJ.auto; PJ.auto = null;
  PJ.kette = (PJ.kette || Promise.resolve(true)).then(async () => {
    if (!a) return !PJ.auto;
    try {
      const r = await api("/vorgang/" + encodeURIComponent(a.id), "PUT", a.daten);
      pjErsetzen(r.vorgang);
      for (const k of Object.keys(a.daten)) if (!PJ.auto) pjSpeicherText(k, "✓ gespeichert");
      return true;
    } catch (e) {
      // Nichts wegwerfen: Stand behalten, beim nächsten Tippen oder Klick wird es erneut versucht
      if (!PJ.auto) PJ.auto = a; else if (PJ.auto.id === a.id) PJ.auto.daten = { ...a.daten, ...PJ.auto.daten };
      for (const k of Object.keys(a.daten)) pjSpeicherText(k, "⚠ Nicht gespeichert: " + e.message, true);
      toast("Nicht gespeichert: " + e.message, 5000);
      return false;
    }
  });
  return PJ.kette;
}
if (window.addEventListener) window.addEventListener("pagehide", () => {
  if (PJ.auto) fetch("/api/vorgang/" + encodeURIComponent(PJ.auto.id), { method: "PUT", keepalive: true, credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(PJ.auto.daten) }).catch(() => {});
});
if (document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.hidden && PJ.auto) pjSichern(); });

async function projekte(el) {
  if (!PJ.liste) { el.innerHTML = `<p class="laden">Lade Projekte …</p>`; await projekteLaden(); }
  if (!PJ.einst) {
    el.innerHTML = `<div class="karte an-kopf"><p class="an-fehler">Die Projekte konnten nicht geladen werden${PJ.ladefehler ? ` (${esc(PJ.ladefehler)})` : ""}.</p><button class="btn haupt" id="pj-nochmal">Nochmal versuchen</button></div>`;
    $("#pj-nochmal").onclick = () => { PJ.liste = null; projekte(el); };
    return;
  }
  if (typeof FG !== "undefined" && !FG.daten) pjFreigabenNachladen();
  const e = PJ.einst;
  const fehlt = [!e.absender.steuernummer && "Steuernummer", !e.absender.iban && "IBAN"].filter(Boolean);
  const nachSeite = PJ.liste.filter((v) => PJ.seite === "Alle" || v.marke === PJ.seite);
  const liste = nachSeite.filter(PJ_FILTER[PJ.filter] || (() => true));
  const offenSumme = PJ.liste.filter((v) => v.status === "Rechnung gestellt").reduce((s, v) => s + (v.offen || 0), 0);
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
  // Unter „Offen“ zuerst, was Mo tun muss (Überfälliges ganz oben), dann, was beim Kunden liegt
  const rang = (v) => ({ rot: 0, warten: 2 })[pjNaechstes(v).ton] ?? 1;
  const dran = liste.filter((v) => rang(v) < 2).sort((x, y) => rang(x) - rang(y)), wartet = liste.filter((v) => rang(v) === 2);
  const gruppen = PJ.filter === "Offen" && dran.length && wartet.length
    ? `<h3 class="pj-gruppe">Jetzt dran <span class="meta">${dran.length}</span></h3>${dran.map(pjKarte).join("")}<h3 class="pj-gruppe">Wartet auf den Kunden <span class="meta">${wartet.length}</span></h3>${wartet.map(pjKarte).join("")}`
    : [...dran, ...wartet].map(pjKarte).join("");
  $("#pj-liste").innerHTML = gruppen ||
    `<div class="a-leer">${PJ.liste.length ? "Nichts in dieser Ansicht." : "Noch keine Projekte. Im Reiter Anfragen bei einer Anfrage auf „Angebot erstellen“ klicken oder hier ein neues Angebot anlegen."}</div>`;
  $("#pj-liste").onclick = (ev) => {
    const k = ev.target.closest(".eintrag");
    if (k) { pjSichern(); PJ.aktuell = k.dataset.id; detailVerlauf(); pjDetail(); pjMarkiere(); }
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
  const n = pjNaechstes(v);
  const nr = [v.angebot.nummer, v.projekt_nr && "Projekt " + v.projekt_nr, v.rechnung.nummer].filter(Boolean).join(" · ");
  return `<div class="eintrag ${v.id === PJ.aktuell ? "an" : ""}" data-id="${esc(v.id)}">
    <div class="t">${esc(v.titel)}</div>
    <div class="meta">${esc(v.kunde.firma || v.kunde.name || "Kunde fehlt")} · ${esc(nr)}</div>
    <div class="chips"><span class="chip an-seite ${v.marke}">${v.marke === "bim" ? "BIM und CAD" : "Heizlast"}</span>
      <span class="chip ${PJ_FARBE[v.status] || ""}">${esc(v.status)}</span>
      ${betrag ? `<span class="chip">${pjEur(betrag)}</span>` : ""}
      ${v.drive && v.drive.url ? `<span class="chip">📁 Drive</span>` : ""}</div>
    ${n.kurz ? `<div class="pj-karte-n ${n.ton || ""}">${esc(n.kurz)}</div>` : ""}</div>`;
}

// ---------------------------------------------------------------------
//  Kopfkarte: Wo steht das Projekt, was ist als Nächstes zu tun, was hat der Kunde schon bekommen?
// ---------------------------------------------------------------------
const pjGeliefert = (v) => v.geliefert_am || (["Geliefert", "Abgeschlossen"].includes(v.heizlast_status) ? "ja" : "") || (v.marke === "bim" && v.todo_erledigt ? v.todo_erledigt_am || "ja" : "") || "";
const pjVor = (t) => t <= 0 ? "heute" : t === 1 ? "gestern" : `vor ${t} Tagen`;
// Nächster Schritt: { text, kurz, ton: ""|"warten"|"rot"|"gut", knopf: [Text, Aktion] }
function pjNaechstes(v) {
  const a = v.angebot || {}, r = v.rechnung || {};
  const fg = typeof fgFuerVorgang === "function" ? fgFuerVorgang(v.id) : null;
  const ausFg = fg && ["zusage", "bestaetigung", "nachfassen", "erinnerung", "beleg"].includes(fg.art)
    ? { text: fg.titel + (fg.art === "erinnerung" || fg.art === "nachfassen" ? ": " + fg.text : ""), kurz: "👉 " + fg.titel, ton: fg.art === "erinnerung" ? "rot" : "", knopf: ["Ansehen und freigeben", "freigabe"] } : null;
  if (v.status === "Abgelehnt") return { text: `${v.projekt_nr ? "Auftrag abgebrochen" : "Abgelehnt"}. Hier ist nichts mehr zu tun.`, kurz: "" };
  const w = ["Angebot in Arbeit", "Angebot gesendet"].includes(v.status) && a.wunsch;
  if (w) return { text: `${w.name} möchte beauftragen (${pjEur(w.summe)}${w.zusatz.length ? ` mit ${w.zusatz.length} Zusatzleistung${w.zusatz.length > 1 ? "en" : ""}` : ""}). Bis du bestätigst, gilt noch nichts.${w.nachricht ? ` Nachricht: „${w.nachricht.slice(0, 200)}“` : ""}`,
    kurz: "👉 Kunde möchte beauftragen, bitte prüfen", knopf: ["Prüfen und bestätigen …", "zusage"] };
  if (v.status === "Angebot in Arbeit") {
    if (!pjSumme(a.positionen)) return { text: "Im Angebot fehlt noch der Preis.", kurz: "👉 Preis eintragen", knopf: ["Preis eintragen", "preis"] };
    return { text: "Angebot prüfen und an den Kunden senden.", kurz: "👉 Angebot senden", knopf: ["Angebot senden …", "angebot"] };
  }
  if (v.status === "Angebot gesendet") {
    if (v.angebot_geaendert) return { text: `Du hast das Angebot nach dem Senden geändert. Der Kunde kennt nur ${a.gesendet_stand.nummer}.`, kurz: "👉 Geändertes Angebot senden", knopf: ["Geändertes Angebot senden …", "angebot"] };
    if (ausFg && fg.art === "zusage" && (a.zusatz || []).length) return { ...ausFg, knopf: ["Prüfen und bestätigen …", "zusage"], zweit: ["Antwort lesen", "freigabe"] };
    if (ausFg) return ausFg;
    const t = pjTage(a.gesendet_am);
    const auf = v.angebot_geoeffnet ? `, ${pjVor(pjTage(v.angebot_geoeffnet))} vom Kunden geöffnet` : "";
    return { text: `Angebot liegt beim Kunden (${pjVor(t)} gesendet${auf}). Sagt er zu, klick auf „Kunde hat zugesagt“.`, kurz: v.angebot_geoeffnet ? `👁 Kunde hat das Angebot ${pjVor(pjTage(v.angebot_geoeffnet))} geöffnet` : `Wartet auf den Kunden, ${pjVor(t)} gesendet`, ton: "warten", knopf: ["Kunde hat zugesagt", "zusage"] };
  }
  if (v.status === "Beauftragt") {
    if (fg && ["beleg", "bestaetigung"].includes(fg.art)) return ausFg;
    const st = (r.frueher || []).find((f) => f.gesendet_am && f.storno && !f.storno.gesendet_am);
    if (st) return { text: `Der Kunde hat noch die alte Rechnung ${st.nummer}. Schick ihm die Stornorechnung ${st.storno.nummer}, danach die neue Rechnung.`, kurz: "👉 Stornorechnung senden", knopf: ["Stornorechnung senden …", "storno-senden:" + st.storno.nummer] };
    if ((r.positionen || []).length) return { text: "Der Rechnungsentwurf liegt bereit. Prüfen, festschreiben, dann senden.", kurz: "👉 Rechnung festschreiben", knopf: ["Rechnung ansehen", "rechnung"] };
    if (pjGeliefert(v)) return { text: "Geliefert. Jetzt die Rechnung schreiben.", kurz: "👉 Rechnung schreiben", knopf: ["Rechnung schreiben", "rechnung"] };
    const spaet = v.frist && datum(v.frist) < heute();
    return { text: `Leistung fertigstellen und liefern${v.frist ? `, Frist ${pjDe(v.frist)}${spaet ? " ist vorbei" : ` (${tageText(datum(v.frist))})`}` : ""}.`, kurz: v.frist ? `👉 Liefern bis ${pjDe(v.frist)}` : "👉 Liefern", ton: spaet ? "rot" : "",
      knopf: v.heizlast_id ? ["Heizlast öffnen", "heizlast"] : v.marke === "bim" ? ["Ist geliefert, Rechnung schreiben", "geliefert"] : ["Rechnung schreiben", "rechnung"] };
  }
  if (v.status === "Rechnung gestellt") {
    if (!r.gesendet_am) return { text: `Rechnung ${r.nummer} ist festgeschrieben, aber noch nicht beim Kunden.`, kurz: "👉 Rechnung senden", knopf: ["Rechnung senden …", "rechnung-senden"] };
    const t = r.faellig ? pjTage(r.faellig) : 0;
    const rest = v.zahlungen && v.zahlungen.length ? `Noch ${pjEur(v.offen)} offen` : `${pjEur(v.offen)} offen`;
    if (t > 0) return { text: `${rest}, seit ${t} Tag${t > 1 ? "en" : ""} überfällig.`, kurz: `Überfällig seit ${t} Tag${t > 1 ? "en" : ""}: ${pjEur(v.offen)}`, ton: "rot", knopf: ["Zahlung eintragen …", "zahlung"], zweit: ausFg ? ["Erinnerung ansehen", "freigabe"] : null };
    return { text: `${rest}, zahlbar bis ${pjDe(r.faellig)}.`, kurz: `Wartet auf Zahlung bis ${pjDe(r.faellig)}`, ton: "warten", knopf: ["Zahlung eintragen …", "zahlung"] };
  }
  return { text: `Bezahlt${v.bezahlt_am ? " am " + pjDe(v.bezahlt_am) : ""}. Projekt ist abgeschlossen.`, kurz: "", ton: "gut" };
}
// Alles, was an den Kunden gegangen ist, neueste zuerst
function pjVersand(v) {
  const a = v.angebot || {}, r = v.rechnung || {}, l = [];
  const dazu = (zeit, text, an, url) => { if (zeit) l.push({ zeit, text, an: an || "", url }); };
  const akt = a.gesendet_stand || a;
  for (const f of a.fruehere || []) dazu(f.gesendet_am, `Angebot ${f.nummer} über ${pjEur(pjSumme(f.positionen))}`, f.gesendet_an, pjUrlNr(v, f.nummer));
  dazu(a.gesendet_am, `Angebot ${akt.nummer} über ${pjEur(pjSumme(akt.positionen))}`, a.gesendet_an, a.gesendet_stand ? pjUrlNr(v, akt.nummer) : pjUrl(v, "angebot"));
  for (const e of a.erinnerungen || []) dazu(e.zeit, "Nachfrage zum Angebot", e.an);
  dazu(a.bestaetigt_am, "Auftragsbestätigung", v.kunde.mail);
  dazu(v.geliefert_am, "Heizlast-Ergebnis", v.geliefert_an);
  const rechnung = (b, name, url) => { dazu(b.gesendet_am, `${name} ${b.nummer} über ${pjEur(pjSumme(b.positionen))}`, b.gesendet_an, url);
    for (const e of b.erinnerungen || []) dazu(e.zeit, e.stufe >= 3 ? `Mahnung zu ${b.nummer}` : `${e.stufe || 1}. Zahlungserinnerung zu ${b.nummer}`, e.an); };
  for (const f of [...(r.frueher || []), ...(r.abschlaege || [])]) {
    rechnung(f, f.abschlag ? "Abschlagsrechnung" : "Rechnung", pjUrlNr(v, f.nummer));
    if (f.storno) rechnung(f.storno, "Stornorechnung", pjUrlNr(v, f.storno.nummer));
  }
  if (r.nummer) rechnung(r, "Rechnung", pjUrl(v, "rechnung"));
  dazu(r.bewertung_angefragt, "Bitte um Bewertung", v.kunde.mail);
  return l.sort((x, y) => String(y.zeit).localeCompare(String(x.zeit)));
}
function pjStandHtml(v) {
  const a = v.angebot || {}, r = v.rechnung || {};
  const auftrag = !!v.projekt_nr || ["Beauftragt", "Rechnung gestellt", "Bezahlt"].includes(v.status);
  const geliefert = pjGeliefert(v);
  const tag = (s) => s && s !== "ja" ? pjDe(String(s).slice(0, 10)).replace(/\d{4}$/, "") : "";
  const weg = v.status === "Abgelehnt";
  const s = [["Angebot", a.gesendet_am || auftrag, tag(a.gesendet_am)], ["Zusage", auftrag && !(weg && !v.projekt_nr), v.projekt_nr || ""], ["Lieferung", geliefert || r.festgeschrieben, tag(geliefert) || (auftrag && !r.festgeschrieben && v.frist ? "bis " + tag(v.frist) : "")],
    ["Rechnung", r.festgeschrieben, r.gesendet_am ? tag(r.gesendet_am) : r.festgeschrieben ? "nicht gesendet" : ""], ["Bezahlt", v.status === "Bezahlt", v.status === "Bezahlt" ? tag(v.bezahlt_am) : v.zahlungen && v.zahlungen.length ? "teilweise" : ""]];
  const dran = weg ? -1 : s.findIndex((x) => !x[1]);
  const n = pjNaechstes(v), l = pjVersand(v);
  const zeile = (x) => `<li><span class="meta">${pjZeit(x.zeit)}</span> <span>${esc(x.text)}${x.an ? ` <span class="meta">an ${esc(x.an)}</span>` : ""}</span>${x.url ? ` <a href="${x.url}" target="_blank" rel="noopener">PDF</a>` : ""}</li>`;
  return `<ol class="pj-schritte">${s.map(([t, fertig, info], i) => `<li class="pj-schritt ${fertig ? "fertig" : i === dran ? "aktiv" : ""}"><span>${fertig ? "✓" : i + 1}</span><b>${t}</b><small>${esc(info || "")}</small></li>`).join("")}</ol>
    <div class="pj-naechster ${n.ton || ""}"><span>${v.status === "Bezahlt" || weg ? "" : `<b>${n.ton === "warten" ? "Gerade nichts zu tun" : "Als Nächstes"}:</b> `}${esc(n.text)}</span>
      ${n.knopf || n.zweit ? `<span class="knoepfe">${n.zweit ? `<button class="btn klein" data-pjn="${n.zweit[1]}">${esc(n.zweit[0])}</button>` : ""}${n.knopf ? `<button class="btn klein ${n.ton === "warten" ? "" : "haupt"}" data-pjn="${n.knopf[1]}">${esc(n.knopf[0])}</button>` : ""}</span>` : ""}</div>
    ${v.drive && v.drive.fehler ? `<p class="an-fehler">Google Drive: ${esc(v.drive.fehler)}. In der App ist alles gespeichert. <button class="btn klein" data-pjn="drive">Nochmal in Drive ablegen</button></p>` : ""}
    <div class="pj-versand"><b>An den Kunden gesendet</b>${l.length ? `<ul>${l.slice(0, 4).map(zeile).join("")}</ul>${l.length > 4 ? `<details><summary>${l.length - 4} ältere</summary><ul>${l.slice(4).map(zeile).join("")}</ul></details>` : ""}` : ` <span class="meta">Noch nichts.</span>`}</div>`;
}
const pjZuBlock = (sel) => { const e = $(sel); if (!e) return; if (e.tagName === "DETAILS") e.open = true; e.scrollIntoView({ block: "start", behavior: "smooth" }); };
function pjStandBinden(v) {
  const tun = {
    freigabe: () => { const f = fgFuerVorgang(v.id); if (f) fgZeigen(f.id); },
    preis: () => { pjZuBlock("#pj-b-angebot"); const p = $("#an-pos .pp-preis"); if (p) p.focus({ preventScroll: true }); },
    angebot: () => $("#pj-an-senden") && $("#pj-an-senden").click(),
    zusage: () => pjZusageDialog(pjEintrag(v.id)),
    heizlast: () => heizlastOeffnen(v.heizlast_id),
    geliefert: async () => {
      if (v.aufgabe_id) { await speichere("/aufgabe/" + encodeURIComponent(v.aufgabe_id), "PUT", { erledigt: 1, erledigt_am: iso(heute()) }); if (window.aufgabenLaden) aufgabenLaden().catch(() => {}); }
      const x = pjEintrag(v.id); x.todo_erledigt = 1; x.todo_erledigt_am = iso(heute());
      const b = $("#pj-re-angebot"); if (b && !b.disabled) b.click(); else { pjLive(x); pjZuBlock("#pj-b-rechnung"); }
    },
    rechnung: () => { const b = $("#pj-re-angebot"); if (b && !b.disabled && !(v.rechnung.positionen || []).length) b.click(); else pjZuBlock("#pj-b-rechnung"); },
    "rechnung-senden": () => pjSendenDialog(v, "rechnung"),
    "storno-senden": (nr) => pjSendenDialog(v, "rechnung", nr),
    zahlung: () => pjZahlungDialog(v),
    drive: () => pjDriveAblegen(v),
  };
  document.querySelectorAll("#pj-stand [data-pjn]").forEach((b) => { const [was, nr] = b.dataset.pjn.split(":"); b.onclick = () => tun[was] && tun[was](nr); });
}
async function pjDriveAblegen(v) {
  if (!PJ.einst.google.eingerichtet) return pjEinstellungen("google");
  toast("Lege in Drive ab …", 20000);
  try {
    const r = await speichere(`/vorgang/${encodeURIComponent(v.id)}/ablegen`, "POST", {});
    pjErsetzen(r.vorgang); pjDetail();
    toast(r.hinweise.length ? r.hinweise.join(" ") : "Alles liegt im Drive-Ordner", 5000);
  } catch (e) { /* Meldung kommt von speichere */ }
}
const pjAngebotKopf = (v) => { const a = v.angebot || {}; return `1. Angebot ${esc(a.nummer || "")} · ${pjEur(pjSumme(a.positionen))} ${a.gesendet_am ? `<span class="chip ${v.angebot_geaendert ? "gelb" : "gruen"}">${v.angebot_geaendert ? "geändert, noch nicht gesendet" : "gesendet " + pjZeit(a.gesendet_am)}</span>` : ""}${a.wunsch ? ` <span class="chip gruen">Wunsch vom Kunden ${pjZeit(a.wunsch.zeit)}</span>` : ""}`; };
const pjSendenText = (v) => v.angebot_geaendert ? "Neue Fassung senden …" : v.angebot.gesendet_am ? "Nochmal senden …" : "Per Mail senden …";
const pjFassungHtml = (v) => !v.angebot_geaendert ? "" : `<div class="pj-fassung">Das ist eine <b>neue Fassung (${esc(v.angebot.nummer)})</b>. Der Kunde hat ${esc(v.angebot.gesendet_stand.nummer)} über ${pjEur(pjSumme(v.angebot.gesendet_stand.positionen))}, das gilt, bis du die neue sendest.
  <span class="knoepfe"><a class="btn klein" href="${pjUrlNr(v, v.angebot.gesendet_stand.nummer)}" target="_blank" rel="noopener">Gesendete Fassung (PDF)</a><button class="btn klein" id="pj-an-zurueck">Änderungen verwerfen</button></span></div>`;
function pjFassungBinden(v) {
  const b = $("#pj-an-zurueck"); if (b) b.onclick = async () => {
    PJ.auto = null; clearTimeout(PJ.autoTimer); await PJ.kette;
    const r = await speichere("/vorgang/" + encodeURIComponent(v.id), "PUT", { angebot_zurueck: true, verlauf_eintrag: "Änderungen am Angebot verworfen" });
    pjErsetzen(r.vorgang); pjDetail(); toast("Es gilt wieder das gesendete Angebot");
  };
}

// ---------------------------------------------------------------------
//  Detail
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
  const beauftragt = ["Beauftragt", "Rechnung gestellt", "Bezahlt"].includes(v.status);
  const zu = beauftragt && PJ.entsperrt !== v.id; // nach der Zusage ist das Angebot vereinbart: nur noch lesen
  el.innerHTML = `
    <button class="btn klein zurueck" id="zurueck">← Zurück zur Liste</button>
    <div class="feld"><input id="pj-titel" class="pj-titel" value="${esc(v.titel)}" title="Projekttitel" aria-label="Projekttitel"></div>
    <div class="meta"><span class="chip an-seite ${v.marke}">${PJ_MARKE[v.marke]}</span> <span class="chip ${PJ_FARBE[v.status] || ""}">${esc(v.status)}</span>
      ${v.projekt_nr ? ` · Projekt <b>${esc(v.projekt_nr)}</b>` : ""}${v.drive && v.drive.url ? ` · <a href="${esc(v.drive.url)}" target="_blank" rel="noopener">Drive-Ordner öffnen</a>` : ""}</div>
    <div id="pj-stand">${pjStandHtml(v)}</div>
    ${v.marke === "heizlast" && !((pjNaechstes(v).knopf || [])[1] === "heizlast") ? `<div class="knoepfe pj-hl">${v.heizlast_id
      ? `<button class="btn" id="pj-hl-oeffnen">🔥 Heizlast öffnen</button><span class="meta">Raumweise Berechnung zu diesem Projekt</span>`
      : `<button class="btn" id="pj-hl-anlegen">🔥 Heizlast-Projekt anlegen</button><span class="meta">${beauftragt ? "" : "passiert sonst automatisch bei „Kunde hat zugesagt“"}</span>`}</div>` : ""}

    ${(() => {
      const fehltK = [!(k.name || k.firma) && "Name", !k.strasse && "Straße", !k.ort && "PLZ und Ort"].filter(Boolean);
      const pf = (key, label, extra = "") => `<div class="feld"><label for="pk-${key}">${label}${["name", "strasse", "ort"].includes(key) ? ' <span class="pflicht" title="Pflicht auf der Rechnung">*</span>' : ""}</label>
        <input id="pk-${key}" data-k="${key}" value="${esc(k[key] || "")}" ${fest && !["mail", "leitweg", "bestellnummer"].includes(key) ? "disabled" : ""} ${["strasse", "ort"].includes(key) && !k[key] ? 'class="fehlt" aria-invalid="true"' : ""} ${extra}></div>`;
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
      <details ${k.leitweg || k.bestellnummer ? "open" : ""}><summary class="meta">Behörde oder große Firma? Leitweg-ID und Bestellnummer</summary>
        <div class="reihe">${pf("leitweg", "Leitweg-ID / Käuferreferenz", 'placeholder="z. B. 05315-12345-67"')}${pf("bestellnummer", "Bestellnummer des Kunden")}</div></details>
      <p class="hinweis">* Die vollständige Anschrift ist Pflicht auf der Rechnung.${v.anfrage_id ? " Vorbelegt aus der Anfrage, bitte prüfen." : ""}${fest ? " Nach dem Festschreiben lassen sich nur noch E-Mail, Leitweg-ID und Bestellnummer ändern." : ""}</p>
    </details>`;
    })()}

    <details class="an-block pj-block" id="pj-b-angebot" ${beauftragt && !(PJ.entsperrt === v.id) ? "" : "open"}>
      <summary><h3 id="pj-an-kopf">${pjAngebotKopf(v)}</h3></summary>
      ${zu ? `<p class="meta">Vereinbart mit dem Kunden. Kam etwas dazu oder fiel etwas weg, ändere es direkt in der Rechnung.</p>${pjBelegLesen_(a, true)}
      <div class="knoepfe"><button class="btn" id="pj-an-pdf">PDF ansehen</button><button class="btn klein" id="pj-an-auf">Trotzdem ändern</button></div>`
      : `<div id="pj-an-fassung">${pjFassungHtml(v)}</div>
      ${pjBelegEditor("an", a, false)}
      <div class="pj-il" id="pj-il"><p class="meta">Infoliste für den Kunden wird geladen …</p></div>
      <div class="knoepfe">
        <button class="btn ${a.gesendet_am && !v.angebot_geaendert ? "" : "haupt"}" id="pj-an-senden">${pjSendenText(v)}</button>
        <button class="btn" id="pj-an-pdf">PDF ansehen</button>
        ${typeof kundenLinkZeigen === "function" ? `<button class="btn" id="pj-an-link" title="Seite, auf der der Kunde das Angebot ansieht und dir seinen Wunsch schickt">🔗 Kunden-Link</button>` : ""}
        <span class="meta pj-gesp" id="pj-an-status" role="status">speichert von selbst</span>
      </div>`}
    </details>

    <div class="an-block" id="pj-b-auftrag">
      <h3>2. Auftrag</h3>
      ${beauftragt ? `
        ${v.projekt_nr ? `<p>Beauftragt als Projekt <b>${esc(v.projekt_nr)}</b>${v.frist && !fest ? `, Frist <b>${pjDe(v.frist)}</b> (${tageText(datum(v.frist))})` : ""}.</p>` : ""}
        ${fest ? "" : `<div class="reihe"><div class="feld"><label for="pj-frist">Frist</label><input type="date" id="pj-frist" value="${esc(v.frist || "")}"></div></div>`}
        <div class="knoepfe">
          ${window.zeitStarten && !fest ? `<button class="btn" id="pj-zeit">⏱ Zeit starten</button>` : ""}
          ${v.drive && v.drive.url ? `<a class="btn" href="${esc(v.drive.url)}" target="_blank" rel="noopener">📁 Drive-Ordner</a>` : v.projekt_nr ? `<button class="btn" id="pj-drive">Drive-Ordner anlegen</button>` : ""}
          ${fest ? "" : `<button class="btn" id="pj-abgelehnt" style="color:var(--rot)">Auftrag abbrechen …</button>`}
        </div>
        ${fest ? "" : `<p class="hinweis">Zeiten unter dem Projekt „${esc(pjName(v))}“ kann die Rechnung übernehmen.</p>`}`
      : v.status === "Abgelehnt" ? `<p class="meta">${v.projekt_nr ? "Der Auftrag wurde abgebrochen." : "Der Kunde hat abgelehnt."}</p><button class="btn" id="pj-wieder">Wieder öffnen</button>`
      : `<p class="meta">Mit der Zusage bekommt das Projekt seine Nummer, ein To-do mit Frist${v.marke === "heizlast" ? ", das Heizlast-Projekt" : ""} und den Drive-Ordner.</p>
        <div class="knoepfe">
          <button class="btn ${a.gesendet_am ? "haupt" : ""}" id="pj-zusage">Kunde hat zugesagt …</button>
          <button class="btn" id="pj-abgelehnt">Abgelehnt …</button>
        </div>`}
    </div>

    <details class="an-block pj-block" id="pj-b-rechnung" ${beauftragt || fest || (r.positionen || []).length ? "open" : ""}>
      <summary><h3>3. Rechnung ${esc(r.nummer || "")} ${fest ? `<span class="chip ${v.status === "Bezahlt" ? "gruen" : "gelb"}">${v.status === "Bezahlt" ? "bezahlt" : v.zahlungen && v.zahlungen.length ? "teilweise bezahlt" : "offen"}</span>` : ""}
        ${r.gesendet_am ? `<span class="chip gruen">gesendet ${pjZeit(r.gesendet_am)}</span>` : ""}</h3></summary>
      ${!beauftragt && !fest && !(r.positionen || []).length ? `<p class="meta">Kommt nach der Zusage des Kunden.</p>` : !(r.positionen || []).length && !fest ? pjRechnungStart(v) : `
        ${fest ? pjBelegLesen_(r) + pjZahlungen(v) : pjBelegEditor("re", r, false)}
        <div class="knoepfe">
          ${fest ? `<button class="btn ${r.gesendet_am ? "" : "haupt"}" id="pj-re-senden">${r.gesendet_am ? "Nochmal senden …" : "Per Mail senden …"}</button>
                    ${v.status !== "Bezahlt" ? `<button class="btn ${r.gesendet_am ? "haupt" : ""}" id="pj-bezahlt">Zahlung eintragen …</button>` : ""}
                    <button class="btn" id="pj-re-pdf">PDF ansehen</button>
                    <button class="btn" id="pj-geld">Im Reiter Geld</button>
                    <button class="btn" id="pj-xrechnung" title="XRechnung für Behörden und Firmen, die eine E-Rechnung verlangen">🧾 E-Rechnung (XML)</button>
                    <button class="btn" id="pj-storno" style="color:var(--rot)">Stornieren …</button>`
                 : `<button class="btn haupt" id="pj-fest">Rechnung festschreiben …</button><button class="btn" id="pj-re-pdf">Vorschau (PDF)</button>
                    <button class="btn" id="pj-re-weg">Entwurf verwerfen</button><span class="meta pj-gesp" id="pj-re-status" role="status">speichert von selbst</span>`}
        </div>
        ${fest ? `<p class="hinweis">Festgeschrieben am ${pjDe(r.festgeschrieben.slice(0, 10))}. Die Rechnung kann nicht mehr geändert werden. Ist etwas falsch: „Stornieren …“ schreibt eine Stornorechnung und legt einen neuen Entwurf an.</p>`
               : `<p class="hinweis">„Festschreiben“ vergibt die nächste Rechnungsnummer (${esc(PJ.einst.naechste ? "RE-" + PJ.einst.jahr + "-" + String(PJ.einst.naechste.rechnung).padStart(3, "0") : "")}), bucht sie als offene Einnahme im Reiter Geld und sperrt sie gegen Änderungen. Gesendet wird erst danach, auf deinen Klick.</p>`}`}
    </details>

    ${pjAbschlaege(v)}

    ${(r.frueher || []).length ? `<details class="an-block" open><summary><b>Stornierte Rechnungen</b> (${r.frueher.length})</summary>
      ${r.frueher.map((f) => `<div class="pj-frueher"><span><s>${esc(f.nummer)}</s> vom ${pjDe(f.datum)} · ${pjEur(pjSumme(f.positionen))} <span class="meta">storniert durch ${esc(f.storno ? f.storno.nummer : "")}${f.storno_grund ? ": " + esc(f.storno_grund) : ""}</span></span>
        <span class="knoepfe"><a class="btn klein" href="${pjUrlNr(v, f.nummer)}" target="_blank" rel="noopener">Rechnung (PDF)</a>${f.storno ? ` <a class="btn klein" href="${pjUrlNr(v, f.storno.nummer)}" target="_blank" rel="noopener">Storno (PDF)</a> <button class="btn klein pj-nr-senden" data-nr="${esc(f.storno.nummer)}">${f.storno.gesendet_am ? "Storno nochmal senden …" : "Storno senden …"}</button>` : ""}</span></div>`).join("")}
      <p class="hinweis">Beide bleiben aufbewahrt (GoBD). Hatte der Kunde die Rechnung schon, schick ihm auch die Stornorechnung.</p></details>` : ""}

    ${pjControlling(v)}

    ${typeof pjIfcBlock === "function" ? pjIfcBlock(v) : ""}

    <div class="feld"><label for="pj-notiz">Notiz (sieht nur du)</label><textarea id="pj-notiz" rows="2">${esc(v.notiz || "")}</textarea></div>
    <details class="an-block"><summary>Verlauf</summary>${(v.verlauf || []).slice().reverse().map(([z, t]) => `<div class="meta">${esc(z)} – ${esc(t)}</div>`).join("")}</details>
    <div class="knoepfe">${v.anfrage_id ? `<button class="btn" id="pj-anfrage">Zur Anfrage</button>` : ""}
      ${typeof kontaktOeffnen === "function" && (k.name || k.firma || k.mail) ? `<button class="btn" id="pj-kontakt">👤 Kundenakte</button>` : ""}
      ${fest || (r.frueher || []).length || (r.abschlaege || []).length ? "" : `<button class="btn" id="pj-loeschen" style="color:var(--rot)">Projekt löschen</button>`}</div>`;
  pjBinden(el, v);
  if (typeof pjIfcBinden === "function") pjIfcBinden(v); // Gebäudemodell (IFC), public/projekte-ifc.js
  const ko = $("#pj-kontakt"); if (ko) ko.onclick = () => kontaktOeffnen(k.firma || k.name, k.mail);
}

// Eingegangene Zahlungen zur Rechnung
function pjZahlungen(v) {
  const teile = v.zahlungen || [], ganz = v.zahlung === "bezahlt";
  if (!teile.length && !ganz) return "";
  const rest = pjCent(pjSumme(v.rechnung.positionen) - teile.reduce((s, t) => s + (Number(t.betrag) || 0), 0));
  return `<div class="pj-zahlungen"><b>Zahlungen</b>
    ${teile.map((t) => `<div>${pjEur(t.betrag)} <span class="meta">am ${pjDe(t.datum)}</span></div>`).join("")}
    ${ganz ? `<div>${pjEur(rest)} <span class="meta">${v.bezahlt_am ? "am " + pjDe(v.bezahlt_am) : ""}</span></div>` : `<div>Noch offen: <b>${pjEur(v.offen)}</b></div>`}
    <button class="btn klein" id="pj-zahlung-weg">Letzte Zahlung zurücknehmen</button></div>`;
}

// Editor für Angebot (p="an") oder Rechnung (p="re")
function pjBelegEditor(p, b, gesperrt) {
  const d = gesperrt ? "disabled" : "";
  const pos = b.positionen || [];
  const paket = PJ.einst.pakete || {};
  const v = pjEintrag(PJ.aktuell);
  return `
    <div class="reihe">
      <div class="feld"><label>Datum</label><input type="date" id="${p}-datum" value="${esc(b.datum || iso(heute()))}" ${b.datum ? "" : "data-auto"} ${d}></div>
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
    ${p !== "an" || gesperrt ? "" : `${v.marke === "heizlast" && pos.some((x) => /Mehrfamilienhaus/.test(x.text) && Number(x.preis) === 349) ? `<p class="hinweis">349 € ist dein Ab-Preis für Mehrfamilienhäuser. Bei größeren Häusern bitte anpassen.</p>` : ""}
    <details class="pj-zusatz" ${(b.zusatz || []).length ? "open" : ""}><summary><b>Zusatzleistungen zum Ankreuzen</b> <span class="meta">${(b.zusatz || []).length || "keine"}</span></summary>
      <p class="hinweis">Stehen im Angebot unter „Auf Wunsch zusätzlich“ und zählen nicht zum Gesamtbetrag. Was der Kunde möchte, wählst du bei der Zusage aus.</p>
      <div class="pj-pos" id="anz-pos">${(b.zusatz || []).map((x, i) => pjPosZeile("anz", x, i, false)).join("")}</div>
      <div class="knoepfe"><button class="btn klein" id="anz-plus">＋ Zusatzleistung</button>
        <select id="anz-paket" class="btn klein"><option value="">＋ Aus Paketen …</option>${(paket[v.marke] || []).map((x, i) => x.stunden || !x.preis ? "" : `<option value="${i}">${esc(x.text.slice(0, 60))}${x.text.length > 60 ? "…" : ""} (${pjEur(x.preis)})</option>`).join("")}</select></div>
    </details>`}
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
      <span class="pp-betrag">${pjEur(pjZeile(x))}</span>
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
  // Datum nicht angefasst: leer lassen, dann gilt der Tag, an dem festgeschrieben wird
  const dt = $("#" + p + "-datum");
  const b = { datum: dt && "auto" in dt.dataset ? "" : w("datum"), betreff: w("betreff"), einleitung: w("einleitung"), schluss: w("schluss"), positionen: pjPositionenLesen(p) };
  if (p === "an") { b.gueltig_bis = w("gueltig"); if ($("#anz-pos")) b.zusatz = pjPositionenLesen("anz"); }
  else { b.leistung_von = w("von"); b.leistung_bis = w("bis"); }
  return b;
}

// Festgeschriebene Rechnung oder vereinbartes Angebot nur anzeigen
function pjBelegLesen_(b, angebot) {
  return `<table class="g-tab pj-lesen">
    <tr><td>Datum</td><td>${pjDe(b.datum)}</td><td>${angebot ? "Gültig bis" : "Zahlbar bis"}</td><td>${pjDe(angebot ? b.gueltig_bis : b.faellig)}</td></tr>
    ${angebot ? "" : `<tr><td>Leistung</td><td colspan="3">${b.leistung_von && b.leistung_von !== b.leistung_bis ? pjDe(b.leistung_von) + " – " : ""}${pjDe(b.leistung_bis)}</td></tr>`}
    <tr><td>Betreff</td><td colspan="3">${esc(b.betreff || "")}</td></tr></table>
    <table class="g-tab pj-lesen">${(b.positionen || []).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.text)}</td>
      <td class="z">${String(x.menge).replace(".", ",")} ${esc(x.einheit || "")}</td><td class="z">${pjEur(pjZeile(x))}</td></tr>`).join("")}
      <tr><td></td><td><b>${angebot ? "Gesamtbetrag" : "Rechnungsbetrag"}</b></td><td></td><td class="z"><b>${pjEur(pjSumme(b.positionen))}</b></td></tr></table>`;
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
  return `<details class="an-block pj-block" ${zeiten.length ? "open" : ""}>
    <summary><h3>Soll / Ist${zeiten.length ? "" : ` <span class="meta">noch keine Zeiten</span>`}</h3></summary>
    <div class="pj-ctrl">
      <div><b>${pjEur(c.honorar)}</b><span>Honorar (${(v.rechnung || {}).festgeschrieben ? "Rechnung" : "Angebot"})</span></div>
      <div><b>${zahl(c.budget)} h</b><span>Stundenbudget bei ${ziel} €/h</span></div>
      <div class="${c.rest != null && c.rest < 0 ? "rot" : ""}"><b>${zahl(c.stunden)} h</b><span>erfasst${c.rest != null ? ` · ${c.rest >= 0 ? "noch " + zahl(c.rest) + " h frei" : zahl(-c.rest) + " h drüber"}` : ""}</span></div>
      <div class="${c.ampel}"><b>${c.satz == null ? "–" : c.satz + " €/h"}</b><span>tatsächlicher Stundensatz</span></div>
    </div>
    <p class="hinweis">${zeiten.length ? `${zeiten.length} Zeiteinträge zu diesem Projekt.` : "Noch keine Zeiten erfasst. Mit „⏱ Zeit starten“ siehst du hier, ob sich das Projekt lohnt."} Ziel-Stundensatz änderst du unter Menü → Einstellungen → Standort und Stundensatz.</p>
  </details>`;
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
        ${a.storno ? `<span class="meta">storniert durch ${esc(a.storno.nummer)}${a.storno_grund ? ": " + esc(a.storno_grund) : ""}</span>` : `<span class="chip ${a.zahlung === "bezahlt" ? "gruen" : "gelb"}">${a.zahlung === "bezahlt" ? "bezahlt" : "offen"}</span>`}</span>
      <span class="knoepfe"><a class="btn klein" href="${pjUrlNr(v, a.nummer)}" target="_blank" rel="noopener">PDF</a>${a.storno ? ` <a class="btn klein" href="${pjUrlNr(v, a.storno.nummer)}" target="_blank" rel="noopener">Storno (PDF)</a> <button class="btn klein pj-nr-senden" data-nr="${esc(a.storno.nummer)}">Storno senden …</button>`
        : ` <button class="btn klein pj-nr-senden" data-nr="${esc(a.nummer)}">${a.gesendet_am ? "Nochmal senden …" : "Senden …"}</button>${a.zahlung === "offen" ? ` <button class="btn klein pj-ab-bezahlt" data-nr="${esc(a.nummer)}">Bezahlt …</button>` : ""}`}${a.storno || fest ? "" : ` <button class="btn klein pj-ab-storno" data-nr="${esc(a.nummer)}" style="color:var(--rot)">Stornieren …</button>`}</span></div>`).join("")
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
  const basis = pjSumme(v.angebot.positionen), titel = v.angebot.betreff || v.titel || "";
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
    <p class="hinweis">Die Abschlagsrechnung bekommt sofort eine Rechnungsnummer und wird im Reiter Geld als offene Einnahme gebucht. Gesendet wird erst danach mit „Senden …“.</p>
    <div class="knoepfe"><button class="btn haupt" id="ja">Abschlagsrechnung stellen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const zahl = (t) => alsEuro(t) || 0;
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
      $("#ab-text", hg).value = `${n}. Abschlag ${titel}`.trim() + (x.teile.length ? `\nLeistungsstand: ${x.teile.join(", ")}` : "")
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
          betreff: `${n}. Abschlagsrechnung ${titel}`.trim(), positionen: [{ text: $("#ab-text", hg).value.trim() || `${n}. Abschlag`, menge: 1, einheit: "psch.", preis: betrag }] });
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

// Je Stundensatz eine Position. Zeiten mit Stundensatz 0 stehen als eigene Zeile „ohne Berechnung“ mit 0 € da.
function pjStundenPositionen(l, standard) {
  return zAbrechnung(l, standard).gruppen.sort((a, b) => (b.satz || 0) - (a.satz || 0)).map((g) => {
    const tage = g.eintraege.map((z) => iso(new Date(z.beginn))).sort();
    const taetig = [...new Set(g.eintraege.map((z) => z.beschreibung).filter(Boolean))].slice(0, 6).join(", ");
    return { text: `Leistungen nach Aufwand${g.satz === 0 ? " ohne Berechnung" : ""}${taetig ? ": " + taetig : ""} (Stundennachweis ${pjDe(tage[0])}${tage.length > 1 ? " – " + pjDe(tage[tage.length - 1]) : ""})`,
      menge: Math.round(g.minuten / 60 * 100) / 100, einheit: "Std.", preis: g.satz || 0 };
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
  const neu = async (r) => { if (r && r.vorgang) pjErsetzen(r.vorgang); if (S.reiter === "projekte") projekte($("#inhalt")); };
  // Immer der Reihe nach: erst offene Eingaben, dann diese Änderung
  const put = async (felder) => { await pjSichern(); const r = await speichere("/vorgang/" + id, "PUT", felder); pjErsetzen(r.vorgang); return r.vorgang; };
  pjStandBinden(v); pjFassungBinden(v);
  el.oninput = (e) => {
    const f = e.target.closest("#an-pos, #re-pos, #anz-pos") || e.target;
    const m = String(f.id || "").match(/^(anz?|re)-(datum|gueltig|von|bis|betreff|einleitung|schluss|pos)$/);
    if (!m) return;
    if (m[2] === "datum") delete f.dataset.auto;
    pjMerken(v, m[1] === "re" ? "rechnung" : "angebot");
  };
  const zu = $("#zurueck"); if (zu) zu.onclick = zurueck;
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
      box.querySelectorAll(".pj-pos-zeile").forEach((z) => { $(".pp-betrag", z).textContent = pjEur(pjZeile({ menge: alsEuro($(".pp-menge", z).value), preis: alsEuro($(".pp-preis", z).value) })); });
      $("#" + p + "-summe").textContent = pjEur(pjSumme(pjPositionenLesen(p)));
    };
    box.oninput = rechne;
    box.onclick = (e) => { const w = e.target.closest(".pp-weg"); if (w) { w.closest(".pj-pos-zeile").remove(); rechne(); pjMerken(v, p === "an" ? "angebot" : "rechnung"); } };
    const dazu = (x) => { box.insertAdjacentHTML("beforeend", pjPosZeile(p, x, box.children.length, false)); rechne(); if (x.text) pjMerken(v, p === "an" ? "angebot" : "rechnung"); };
    const plus = $("#" + p + "-plus"); if (plus) plus.onclick = () => dazu({ text: "", menge: 1, einheit: "psch.", preis: 0 });
    const pk = $("#" + p + "-paket"); if (pk) pk.onchange = () => {
      const x = (PJ.einst.pakete[v.marke] || [])[+pk.value]; pk.value = "";
      if (x) dazu({ text: x.text, menge: 1, einheit: x.einheit, preis: x.stunden ? PJ.einst.stundensatz : x.preis });
    };
  }
  const zb = $("#anz-pos"); if (zb) {
    const betraege = () => zb.querySelectorAll(".pj-pos-zeile").forEach((z) => { $(".pp-betrag", z).textContent = pjEur(pjZeile({ menge: alsEuro($(".pp-menge", z).value), preis: alsEuro($(".pp-preis", z).value) })); });
    const dazu = (x) => { zb.insertAdjacentHTML("beforeend", pjPosZeile("anz", x, zb.children.length, false)); if (x.text) pjMerken(v, "angebot"); };
    zb.oninput = betraege;
    zb.onclick = (e) => { const w = e.target.closest(".pp-weg"); if (w) { w.closest(".pj-pos-zeile").remove(); pjMerken(v, "angebot"); } };
    $("#anz-plus").onclick = () => dazu({ text: "", menge: 1, einheit: "psch.", preis: 0 });
    $("#anz-paket").onchange = (e) => { const x = (PJ.einst.pakete[v.marke] || [])[+e.target.value]; e.target.value = ""; if (x) dazu({ text: x.text, menge: 1, einheit: x.einheit, preis: x.preis }); };
  }
  // Alles Getippte ist gespeichert? Sonst nicht weitermachen (Meldung kommt von pjSichern)
  const gespeichert = async () => { if (!(await pjSichern())) throw new Error("nicht gespeichert"); return pjEintrag(v.id); };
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
  $("#pj-an-pdf").onclick = async () => { await gespeichert(); oeffnen(pjUrl(v, "angebot")); };
  const auf = $("#pj-an-auf"); if (auf) auf.onclick = () => { PJ.entsperrt = v.id; pjDetail(); };
  const ans = $("#pj-an-senden"); if (ans) ans.onclick = async () => {
    const x = await gespeichert();
    if (!pjSumme(x.angebot.positionen)) { toast("Bitte erst den Preis eintragen"); const p = $("#an-pos .pp-preis"); if (p) p.focus(); return; }
    pjSendenDialog(x, "angebot");
  };
  pjInfoliste(v);
  { const kl = $("#pj-an-link"); if (kl) kl.onclick = async () => { await gespeichert(); kundenLinkZeigen("vorgang", v.id).catch((e) => toast(e.message, 6000)); }; }

  const zs = $("#pj-zusage"); if (zs) zs.onclick = async () => { await gespeichert(); pjZusageDialog(pjEintrag(v.id)); };
  const ab = $("#pj-abgelehnt"); if (ab) ab.onclick = () => dialog(`<h2>${beauftragt(v) ? "Auftrag abbrechen?" : "Angebot abgelehnt?"}</h2>
      <p class="meta">Das Projekt wandert nach „Abgelehnt“${beauftragt(v) ? ", das To-do wird abgehakt" : ""}. Es geht keine Mail raus, und du kannst es jederzeit wieder öffnen.</p>
      <div class="feld"><label for="ab-grund">Grund (optional, nur für dich)</label><input id="ab-grund" placeholder="z. B. zu teuer, Projekt verschoben"></div>
      <div class="knoepfe"><button class="btn haupt" id="ja">${beauftragt(v) ? "Auftrag abbrechen" : "Als abgelehnt merken"}</button><button class="btn" id="zu">Zurück</button></div>`, (hg) => {
    $("#ja", hg).onclick = async (e) => {
      e.target.disabled = true;
      try { const r = await speichere(`/vorgang/${id}/absage`, "POST", { grund: $("#ab-grund", hg).value }); hg.remove(); laden().catch(() => {}); await neu(r); } catch (err) { e.target.disabled = false; }
    };
  });
  const wi = $("#pj-wieder"); if (wi) wi.onclick = async () => { wi.disabled = true; try { await neu(await speichere(`/vorgang/${id}/wieder-oeffnen`, "POST", {})); laden().catch(() => {}); } catch (e) { wi.disabled = false; } };
  const fr = $("#pj-frist"); if (fr && v.projekt_nr) fr.onchange = () => put({ frist: fr.value, verlauf_eintrag: "Frist: " + pjDe(fr.value) }).then(() => toast("Frist gespeichert"));
  const zt = $("#pj-zeit"); if (zt) zt.onclick = () => zeitStarten({ projekt: pjName(v), bezug: "v:" + v.id, bereich: "planung", beschreibung: v.titel });
  const dr = $("#pj-drive"); if (dr) dr.onclick = () => pjDriveAblegen(v);

  // Rechnung
  const reStart = async (positionen, extra = {}) => {
    const e = PJ.einst;
    const heuteIso = iso(heute());
    const x = await put({ rechnung: { datum: "", betreff: v.angebot.betreff || v.titel,
      einleitung: `${(v.angebot.einleitung || "").split("\n")[0] || "Guten Tag,"}\n${e.texte.rechnung_einleitung}`,
      positionen, schluss: e.texte.rechnung_schluss, leistung_bis: String(pjGeliefert(v)).length >= 10 ? iso(new Date(pjGeliefert(v))) : heuteIso, ...extra } });
    pjErsetzen(x); pjDetail(); pjZuBlock("#pj-b-rechnung");
  };
  const ra = $("#pj-re-angebot"); if (ra) ra.onclick = () => reStart(v.angebot.positionen || []);
  const rl = $("#pj-re-leer"); if (rl) rl.onclick = () => reStart([{ text: v.titel, menge: 1, einheit: "psch.", preis: 0 }]);
  const rs = $("#pj-re-stunden"); if (rs) rs.onclick = () => {
    const l = pjZeitenOffen(v);
    const tage = l.map((z) => iso(new Date(z.beginn))).sort();
    reStart(pjStundenPositionen(l, Number(PJ.einst.stundensatz) || null), { zeiten: l.map((z) => z.id), leistung_von: tage[0], leistung_bis: tage[tage.length - 1] });
  };
  const rw = $("#pj-re-weg"); if (rw) rw.onclick = async () => {
    if (!confirm("Diesen Rechnungsentwurf verwerfen? Danach kannst du neu aus dem Angebot oder aus Stunden beginnen.")) return;
    PJ.auto = null; await put({ rechnung_verwerfen: true, verlauf_eintrag: "Rechnungsentwurf verworfen" }); pjDetail();
  };
  const rpdf = $("#pj-re-pdf"); if (rpdf) rpdf.onclick = async () => { if (!v.rechnung.festgeschrieben) await gespeichert(); oeffnen(pjUrl(v, "rechnung")); };
  const rf = $("#pj-fest"); if (rf) rf.onclick = async () => {
    await gespeichert();
    const b = pjBelegLesen("re");
    const k = pjEintrag(v.id).kunde;
    const fehlt = [!pjSumme(b.positionen) && "Betrag", !(k.name || k.firma) && "Name des Kunden", !k.strasse && "Straße des Kunden", !k.ort && "PLZ und Ort des Kunden",
      !PJ.einst.absender.steuernummer && "deine Steuernummer", !PJ.einst.absender.iban && "deine IBAN"].filter(Boolean);
    if (fehlt.length) return dialog(`<h2>Für die Rechnung fehlt noch etwas</h2><ul>${fehlt.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <div class="knoepfe"><button class="btn haupt" id="ja">Jetzt eintragen</button><button class="btn" id="zu">Später</button></div>`, (hg) => {
      $("#ja", hg).onclick = () => { hg.remove(); const f = $("#pj-detail input.fehlt"); if (f) { f.closest("details").open = true; f.focus(); } else if (fehlt.some((t) => /^deine/.test(t))) einstellungen(); else { const p = $("#re-pos .pp-preis"); if (p) p.focus(); } };
    });
    const abz = pjAbgerechnet(v.rechnung);
    const betrag = pjSumme(b.positionen) - abz;
    dialog(`<h2>${abz ? "Schlussrechnung" : "Rechnung"} festschreiben?</h2>
      <p>${esc(v.kunde.firma || v.kunde.name || "")} · <b>${pjEur(betrag)}</b> · Rechnungsdatum ${pjDe(b.datum || iso(heute()))}${abz ? ` <span class="meta">(${pjEur(pjSumme(b.positionen))} abzüglich ${pjEur(abz)} Abschläge)</span>` : ""}</p>
      <p class="meta">Die Rechnung bekommt die nächste Nummer, wird im Reiter Geld als offene Einnahme gebucht${PJ.einst.google.eingerichtet ? ", als PDF im Drive-Ordner abgelegt und in der Projektliste eingetragen" : ""}. Danach kann sie nicht mehr geändert werden. Gesendet wird noch nichts.</p>
      ${b.datum && b.datum !== iso(heute()) ? `<p class="an-fehler">Das Rechnungsdatum ist nicht heute. Ist das so gewollt?</p>` : ""}
      <div class="knoepfe"><button class="btn haupt" id="ja">Ja, festschreiben</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
      $("#ja", hg).onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = "Schreibe fest …";
        try {
          const r = await speichere(`/vorgang/${id}/festschreiben`, "POST", { rechnung: b });
          hg.remove();
          toast(`Rechnung ${r.vorgang.rechnung.nummer} festgeschrieben${r.hinweise && r.hinweise.length ? ". " + r.hinweise.join(" ") : ""}`, 6000);
          if (window.geldLaden) geldLaden().catch(() => {});
          if (window.zeitenLaden) zeitenLaden().catch(() => {});
          await projekteLaden(); await neu();
          pjSendenDialog(pjEintrag(v.id), "rechnung"); // gleich weiter: gesendet wird erst nach „Ja, jetzt senden“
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
  el.querySelectorAll(".pj-nr-senden").forEach((b) => { b.onclick = () => pjSendenDialog(v, "rechnung", b.dataset.nr); });
  el.querySelectorAll(".pj-ab-bezahlt").forEach((b) => { b.onclick = () => pjZahlungDialog(v, b.dataset.nr); });
  const zw = $("#pj-zahlung-weg"); if (zw) zw.onclick = async () => {
    if (!confirm("Die letzte Zahlung zurücknehmen? Der Betrag ist dann wieder offen.")) return;
    const r = await speichere(`/vorgang/${id}/zahlung-zurueck`, "POST", {}); if (window.geldLaden) geldLaden().catch(() => {}); await neu(r); toast("Zahlung zurückgenommen");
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
      ${v.status === "Bezahlt" || (v.zahlungen || []).length ? `<p class="an-fehler">Dazu ist schon Geld eingegangen. Das Geld musst du zurücküberweisen oder mit der neuen Rechnung verrechnen.</p>` : ""}
      <div class="feld"><label for="st-grund">Grund (steht auf der Stornorechnung)</label><input id="st-grund" placeholder="z. B. falsche Anschrift, falscher Betrag"></div>
      <div class="knoepfe"><button class="btn haupt" id="ja" style="background:var(--rot);border-color:var(--rot)">Stornorechnung erstellen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    setTimeout(() => $("#st-grund", hg).focus(), 30);
    $("#ja", hg).onclick = async (e) => {
      const grund = $("#st-grund", hg).value.trim();
      if (!grund) { $("#st-grund", hg).classList.add("fehlt"); return toast("Bitte einen Grund eintragen"); }
      e.target.disabled = true; e.target.textContent = "Storniere …";
      try {
        const r = await speichere(`/vorgang/${id}/storno`, "POST", { grund });
        hg.remove();
        toast(`Stornorechnung ${r.storno} erstellt. Der neue Entwurf liegt bereit.`, 6000);
        await projekteLaden(); // nächste Rechnungsnummer ist jetzt eine weiter
        if (window.geldLaden) geldLaden().catch(() => {});
        if (window.zeitenLaden) zeitenLaden().catch(() => {});
        await neu(r);
      } catch (err) { e.target.disabled = false; e.target.textContent = "Stornorechnung erstellen"; }
    };
  });
  const bz = $("#pj-bezahlt"); if (bz) bz.onclick = () => pjZahlungDialog(v);
  const gg = $("#pj-geld"); if (gg) gg.onclick = () => geheZu("geld");
  const lo = $("#pj-loeschen"); if (lo) lo.onclick = async () => {
    if (!confirm("Dieses Projekt mit Angebot löschen?")) return;
    await speichere("/vorgang/" + id, "DELETE");
    PJ.auto = null; PJ.liste = PJ.liste.filter((x) => x.id !== v.id); PJ.aktuell = null; laden().catch(() => {}); projekte($("#inhalt"));
  };
  const zuA = $("#pj-anfrage"); if (zuA) zuA.onclick = () => { if (typeof AN !== "undefined") { AN.aktuell = v.anfrage_id; AN.filter = "Alle"; } geheZu("anfragen"); };
}

const beauftragt = (v) => ["Beauftragt", "Rechnung gestellt", "Bezahlt"].includes(v.status);

// Zusage: Frist, To-do, Drive. Gibt es eine geänderte, nicht gesendete Fassung, fragt der Dialog, welche gilt.
function pjZusageDialog(v) {
  const g = v.angebot_geaendert ? v.angebot.gesendet_stand : null, a = v.angebot, w = a.wunsch;
  let wahl = []; // Zusatzleistungen der gewählten Fassung
  dialog(`<h2>${w ? "Wunsch prüfen und bestätigen" : "Kunde hat zugesagt"}</h2>
    ${w ? `<p>${esc(w.name)} möchte Angebot <b>${esc(w.nummer)}</b> beauftragen.${w.sofort ? " <b>Du sollst schon vor Ablauf der Widerrufsfrist beginnen.</b>" : ""}</p>${w.nachricht ? `<blockquote class="pj-wunsch">${esc(w.nachricht)}</blockquote>` : ""}` : ""}
    ${g ? `<p>Welches Angebot hat der Kunde angenommen?</p>
      <label class="pj-check"><input type="radio" name="zs-f" value="gesendet" checked> ${esc(g.nummer)} über ${pjEur(pjSumme(g.positionen))} (hat er per Mail bekommen)</label>
      <label class="pj-check"><input type="radio" name="zs-f" value="aktuell"> ${esc(a.nummer)} über ${pjEur(pjSumme(a.positionen))} (deine Änderung, z. B. am Telefon besprochen)</label>`
      : `<p>Angebot <b>${esc(a.nummer || "")}</b> über <b>${pjEur(pjSumme(a.positionen))}</b></p>`}
    ${!pjSumme(a.positionen) ? `<p class="an-fehler">Das Angebot hat noch keinen Preis.</p>` : ""}
    <div id="zs-zusatz"></div>
    <div class="feld"><label for="zs-frist">Lieferung bis</label><input type="date" id="zs-frist" value="${esc(v.frist || (PJ.einst.frist || {})[v.marke] || "")}"></div>
    <label class="pj-check"><input type="checkbox" id="zs-todo" checked> To-do mit dieser Frist anlegen</label>
    <label class="pj-check"><input type="checkbox" id="zs-drive" ${PJ.einst.google.eingerichtet ? "checked" : "disabled"}> Drive-Ordner und Zeile in der Projektliste anlegen${PJ.einst.google.eingerichtet ? "" : " (Google noch nicht verbunden)"}</label>
    <p class="hinweis">Es geht keine Mail raus. Die Auftragsbestätigung liegt danach fertig unter Freigaben. Erst mit ihr ist der Auftrag für den Kunden bestätigt.</p>
    <div class="knoepfe"><button class="btn haupt" id="ja">Projekt anlegen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const zeichnen = () => {
      const f = hg.querySelector("[name=zs-f]:checked"), b = g && !(f && f.value === "aktuell") ? g : a;
      wahl = b.zusatz || [];
      const an = (x) => !!w && w.zusatz.some((y) => y.text === x.text && y.preis === x.preis);
      $("#zs-zusatz", hg).innerHTML = wahl.length ? `<p><b>Welche Zusatzleistungen möchte der Kunde?</b></p>${wahl.map((x, i) => `<label class="pj-check"><input type="checkbox" name="zs-z" value="${i}" ${an(x) ? "checked" : ""}> ${esc(x.text)} (+ ${pjEur(pjZeile(x))})</label>`).join("")}<p>Auftrag gesamt: <b id="zs-summe"></b></p>` : "";
      const rechne = () => { const s = $("#zs-summe", hg); if (s) s.textContent = pjEur(pjSumme([...b.positionen, ...gewaehlt()])); };
      hg.querySelectorAll("[name=zs-z]").forEach((x) => { x.onchange = rechne; }); rechne();
    };
    const gewaehlt = () => [...hg.querySelectorAll("[name=zs-z]:checked")].map((x) => wahl[+x.value]);
    hg.querySelectorAll("[name=zs-f]").forEach((x) => { x.onchange = zeichnen; }); zeichnen();
    $("#ja", hg).onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = "Lege Projekt an …";
      const f = hg.querySelector("[name=zs-f]:checked");
      try {
        const r = await speichere(`/vorgang/${encodeURIComponent(v.id)}/zusage`, "POST", { frist: $("#zs-frist", hg).value, todo: $("#zs-todo", hg).checked, drive: $("#zs-drive", hg).checked, fassung: f ? f.value : "", zusatz: gewaehlt() });
        hg.remove();
        if (r.heizlast_id) { r.vorgang.heizlast_id = r.heizlast_id; if (typeof HL !== "undefined") HL.liste = null; }
        toast(`Projekt ${r.vorgang.projekt_nr} angelegt${r.heizlast_id ? ", Heizlast-Projekt ist bereit" : ""}${r.hinweise && r.hinweise.length ? ". " + r.hinweise.join(" ") : ""}`, 6000);
        pjErsetzen(r.vorgang);
        if (window.aufgabenLaden) aufgabenLaden().then(() => window.aZahlAktualisieren && aZahlAktualisieren());
        laden().catch(() => {});
        if (S.reiter === "projekte") projekte($("#inhalt"));
      } catch (err) { e.target.disabled = false; e.target.textContent = "Projekt anlegen"; }
    };
  });
}

// Zahlung eintragen, ganz oder teilweise. nr = Nummer einer Abschlagsrechnung
function pjZahlungDialog(v, nr) {
  const a = nr ? v.rechnung.abschlaege.find((x) => x.nummer === nr) : null;
  const offen = a ? pjSumme(a.positionen) : v.offen;
  dialog(`<h2>Zahlung eintragen</h2>
    <p>Rechnung <b>${esc(nr || v.rechnung.nummer)}</b> · offen <b>${pjEur(offen)}</b></p>
    <div class="reihe"><div class="feld"><label for="za-betrag">Eingegangen (€)</label><input id="za-betrag" inputmode="decimal" value="${offen.toFixed(2).replace(".", ",")}" ${a ? "disabled" : ""}></div>
      <div class="feld"><label for="za-datum">am (Kontoauszug)</label><input type="date" id="za-datum" max="${iso(heute())}" value="${iso(heute())}"></div></div>
    <p class="meta" id="za-info"></p>
    <div class="knoepfe"><button class="btn haupt" id="ja">Eintragen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const info = () => { const b = alsEuro($("#za-betrag", hg).value) || 0, rest = pjCent(offen - b), i = $("#za-info", hg);
      i.classList.toggle("an-fehler", b <= 0 || rest < 0);
      i.textContent = b <= 0 ? "Bitte den Betrag eintragen." : rest < 0 ? `Das sind ${pjEur(-rest)} mehr als offen.` : rest > 0 ? `Teilzahlung, danach sind noch ${pjEur(rest)} offen.` : "Damit ist die Rechnung bezahlt."; };
    $("#za-betrag", hg).oninput = info; info();
    $("#ja", hg).onclick = async (e) => {
      e.target.disabled = true;
      try {
        const r = await speichere(`/vorgang/${encodeURIComponent(v.id)}/zahlung`, "POST", { betrag: alsEuro($("#za-betrag", hg).value) || 0, datum: $("#za-datum", hg).value, ...(nr ? { nr } : {}) });
        hg.remove();
        if (window.geldLaden) geldLaden().catch(() => {});
        if (typeof BU !== "undefined") BU.nachfassen = null;
        await projekteLaden(); if (S.reiter === "projekte") projekte($("#inhalt"));
        const x = r.vorgang;
        toast(nr ? "Abschlag ist bezahlt" : x.status === "Bezahlt" ? "Als bezahlt gebucht" : `Teilzahlung gebucht, noch ${pjEur(x.offen)} offen`, 4000);
        // Gleich um eine Bewertung bitten? Nur ein Entwurf, gesendet wird erst nach Freigabe.
        if (x.status === "Bezahlt" && !x.rechnung.bewertung_angefragt && typeof entwurfDialog === "function") {
          try { const m = await api(`/vorgang/${encodeURIComponent(v.id)}/bewertung`); if (!m.link_fehlt) entwurfDialog(m, async () => { await projekteLaden(); projekte($("#inhalt")); }); } catch (err) { /* egal */ }
        }
      } catch (err) { e.target.disabled = false; }
    };
  });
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
async function pjSendenDialog(v, art, nr = "") {
  const id = encodeURIComponent(v.id);
  const m = await speichere(`/vorgang/${id}/mail?art=${art}${nr ? "&nr=" + encodeURIComponent(nr) : ""}`, "GET");
  const name = nr ? (m.datei.startsWith("Storno") ? "Stornorechnung" : "Abschlagsrechnung") : art === "rechnung" ? "Rechnung" : "Angebot";
  const pdfUrl = (dl) => nr ? pjUrlNr(v, nr) : pjUrl(v, art, dl);
  const abgelaufen = art === "angebot" && v.angebot.gueltig_bis && datum(v.angebot.gueltig_bis) < heute();
  const absender = v.marke === "bim" ? "info@bimundcad.de" : "info@heizlast-profi.de";
  dialog(`<h2>${name} senden</h2>
    ${abgelaufen ? `<p class="an-fehler">Das Angebot ist nur bis ${pjDe(v.angebot.gueltig_bis)} gültig. Bitte erst „Gültig bis“ ändern.</p>` : ""}
    <p class="meta">Von <b>${absender}</b> · Anhang: 📎 <a href="${pdfUrl()}" target="_blank" rel="noopener">${esc(m.datei)}</a></p>
    <div class="feld"><label>An</label><input id="pm-an" value="${esc(m.an)}" placeholder="kunde@beispiel.de"></div>
    <div class="feld"><label>Betreff</label><input id="pm-betreff" value="${esc(m.betreff)}"></div>
    <div class="feld"><label>Text</label><textarea id="pm-text" rows="9">${esc(m.text)}</textarea></div>
    ${m.postfach_ok ? "" : `<p class="an-fehler">Das Postfach ${absender} ist noch nicht mit der App verbunden. Du kannst die Mail im Mailprogramm senden: PDF herunterladen und anhängen.</p>`}
    <p class="an-fehler" id="pm-fehler" role="alert" hidden></p>
    <div class="knoepfe">
      ${m.postfach_ok ? `<button class="btn haupt" id="pm-ja">Ja, jetzt senden</button>` : ""}
      <button class="btn" id="pm-prog">Im Mailprogramm öffnen</button>
      <button class="btn" id="zu">Abbrechen</button>
    </div>`, (hg) => {
    const w = () => ({ an: $("#pm-an", hg).value.trim(), betreff: $("#pm-betreff", hg).value, text: $("#pm-text", hg).value });
    const ja = $("#pm-ja", hg); let falsch = "";
    if (ja) ja.onclick = async () => {
      const x = w();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.an)) return toast("Bitte eine gültige Adresse eintragen");
      ja.disabled = true; ja.textContent = "Sende …"; $("#pm-fehler", hg).hidden = true;
      try {
        const r = await api(`/vorgang/${id}/senden`, "POST", { art, nr, ...x });
        // Adresse war falsch und wurde hier berichtigt: auch beim Kunden merken, sonst geht die nächste Mail wieder daneben
        if (falsch && falsch !== x.an && r.vorgang.kunde.mail === falsch) try { r.vorgang = (await api("/vorgang/" + id, "PUT", { kunde: { mail: x.an } })).vorgang; } catch (e) { /* gesendet ist gesendet */ }
        hg.remove(); toast(`Gesendet an ${x.an}${r.kopie ? ". Kopie liegt in „" + r.kopie + "“" : ""}.`, 5000);
        pjErsetzen(r.vorgang); if (S.reiter === "projekte") projekte($("#inhalt"));
      } catch (e) {
        // Bleibt stehen, bis es klappt: der Text ist noch da, die Mail ist nicht raus
        ja.disabled = false; ja.textContent = "Nochmal versuchen";
        if (/550|Empfänger/.test(e.message)) falsch = falsch || x.an;
        const f = $("#pm-fehler", hg); f.hidden = false;
        f.textContent = `Nicht gesendet: ${e.message}${/550|Empfänger/.test(e.message) ? ". Bitte die Adresse prüfen." : ""}`;
      }
    };
    $("#pm-prog", hg).onclick = () => {
      const x = w();
      oeffnen(pdfUrl(true));
      mailto(x.an, x.betreff, x.text + "\n\n(PDF bitte anhängen: " + m.datei + ")");
      if (nr) return;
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
    $("#pn-titel", hg).focus();
    $("#pn-ok", hg).onclick = async (ev) => {
      ev.target.disabled = true; // Doppelklick legt sonst zwei Angebote an
      try {
      const r = await speichere("/vorgaenge", "POST", { marke: $("#pn-marke", hg).value, titel: $("#pn-titel", hg).value.trim(),
        kunde: { name: $("#pn-name", hg).value.trim(), mail: $("#pn-mail", hg).value.trim() } });
      hg.remove(); pjErsetzen(r.vorgang); PJ.aktuell = r.vorgang.id; PJ.filter = "Offen"; PJ.seite = "Alle"; detailVerlauf(); projekte($("#inhalt"));
      } catch (e) { ev.target.disabled = false; }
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
    <details class="an-block"><summary><b>Widerruf und AGB</b> ${e.recht.frei ? `<span class="chip gruen">geht an Kunden</span>` : `<span class="chip gelb">Entwurf, Kunden sehen nichts</span>`}</summary>
      <p class="meta">Textentwurf, nicht anwaltlich geprüft. Nach der Freigabe hängt er als letzte Seiten am Angebots-PDF und steht auf der Kundenseite. {name}, {anschrift}, {tel} und {mail} setzt die App ein.</p>
      <div class="feld"><label for="pe-r-wid">Widerrufsbelehrung</label><textarea id="pe-r-wid" rows="8">${esc(e.recht.widerruf)}</textarea></div>
      <div class="feld"><label for="pe-r-agb">AGB</label><textarea id="pe-r-agb" rows="8">${esc(e.recht.agb)}</textarea></div>
      <label class="pj-check"><input type="checkbox" id="pe-r-frei" ${e.recht.frei ? "checked" : ""}> Texte sind geprüft, ab jetzt den Kunden zeigen</label>
      <p class="hinweis">Feld leeren und speichern = Entwurf wiederherstellen.</p>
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
        // nur geänderte Nummern schicken: inzwischen kann eine Rechnung dazugekommen sein
        naechste: Object.fromEntries(["rechnung", "angebot", "projekt"].map((k) => [k, +$("#pe-nr-" + k, hg).value]).filter(([k, n]) => n !== e.naechste[k])),
        zahlungsziel: +$("#pe-ziel", hg).value, gueltig: +$("#pe-gueltig", hg).value,
        pakete: { heizlast: paket($("#pe-pak-heizlast", hg).value), bim: paket($("#pe-pak-bim", hg).value) },
        texte: { angebot_einleitung: $("#pe-t-ae", hg).value, angebot_schluss_heizlast: $("#pe-t-ash", hg).value, angebot_schluss_bim: $("#pe-t-asb", hg).value,
          rechnung_einleitung: $("#pe-t-re", hg).value, rechnung_schluss: $("#pe-t-rs", hg).value },
        google_url: $("#pe-g-url", hg).value.trim(), google_token: $("#pe-g-token", hg).value.trim(),
        recht: { widerruf: $("#pe-r-wid", hg).value, agb: $("#pe-r-agb", hg).value, frei: $("#pe-r-frei", hg).checked },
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
