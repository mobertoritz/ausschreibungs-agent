// =====================================================================
//  Auftragsmanager – Büro-Werkzeuge:
//  - Reiter „Nachfassen“: Angebote ohne Antwort, überfällige Rechnungen (Mahnstufe 1–3), Bitte um Bewertung
//  - Reiter „Kennzahlen“: Umsatz je Leistung und Monat, Abschlussquote, Durchlaufzeit, Auftragswert, KU-Grenze
//  - Einstellungen „Firma und Absender“ (eine Stelle für alle Absenderdaten) und Datensicherung
//  Mails entstehen nur als Entwurf. Gesendet wird erst nach „Ja, jetzt senden“.
//  Server: src/ablauf.js, src/nachfassen.js, src/kennzahlen.js, src/firma.js, src/sicherung.js
// =====================================================================
"use strict";

const BU = { nachfassen: null, kennzahlen: null };
const buEur = (n) => (Number(n) || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const buEurRund = (n) => Math.round(Number(n) || 0).toLocaleString("de-DE") + " €";
const buDe = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; };
const buProzent = (q) => (q == null ? "–" : Math.round(q * 100) + " %");
const buTage = (n) => (n == null ? "–" : `${String(n).replace(".", ",")} ${n === 1 ? "Tag" : "Tage"}`);
const BU_MONAT = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const BU_FARBE = { "Heizlast": "#f59e0b", "Entwässerung": "#0ea5e9", "BIM": "#14b8a6", "TGA": "#8b5cf6", "Sonstiges": "#94a3b8", "Training": "#f97316" };

// Heizlast-Projekt im Reiter Heizlast öffnen (nutzt nur die Funktionen aus heizlast.js)
async function heizlastOeffnen(id) {
  if (!id) return;
  try {
    if (typeof HL !== "undefined" && HL.p && HL.t && typeof hlSpeichernJetzt === "function") { clearTimeout(HL.t); await hlSpeichernJetzt(); }
  } catch (e) { /* weiter */ }
  geheZu("heizlast");
  if (typeof hlOeffnen !== "function") return;
  if (!HL.liste) await hlLaden();
  await hlOeffnen(id);
}

// ---------------------------------------------------------------------
//  Nachfassen
// ---------------------------------------------------------------------
async function nachfassenLaden() {
  try { BU.nachfassen = await api("/nachfassen"); } catch (e) { BU.nachfassen = BU.nachfassen || { angebote: [], rechnungen: [], bewertungen: [], ohne_vorgang: [], anzahl: 0, fehler: e.message }; }
  return BU.nachfassen;
}
const nachfassenZahl = () => (BU.nachfassen ? BU.nachfassen.anzahl : 0);

async function nachfassen(el) {
  if (!BU.nachfassen) { el.innerHTML = `<p class="laden">Lade …</p>`; await nachfassenLaden(); }
  const n = BU.nachfassen;
  const stufeText = (s) => (s >= 3 ? "Mahnung" : s === 2 ? "2. Erinnerung" : "Erinnerung");
  const zeile = (x, rechts, knopf) => `<div class="nf-zeile">
      <div class="nf-text"><b>${esc(x.kunde || "")}</b> <span class="meta">· ${esc(x.titel || "")}</span>
        <div class="meta">${rechts}</div></div>
      <div class="nf-knoepfe">${knopf}</div></div>`;
  const block = (titel, hinweis, l, f) => `<div class="karte nf-block"><h3>${titel} <span class="meta">(${l.length})</span></h3>
      <p class="meta">${hinweis}</p>${l.length ? l.map(f).join("") : `<p class="meta nf-leer">✓ Nichts offen.</p>`}</div>`;
  el.innerHTML = `
    <div class="karte an-kopf"><p>Hier steht, wo du nachhaken solltest. Jeder Knopf erstellt nur einen <b>Entwurf</b>. Du kannst ihn ändern, kopieren oder nach deiner Freigabe senden.</p>
      ${n.fehler ? `<p class="an-fehler">⚠ ${esc(n.fehler)}</p>` : ""}
      ${n.bewertung_link ? "" : `<p class="meta">Tipp: Trag unter ⋮ → Einstellungen → Firma und Absender deinen Bewertungs-Link (z. B. Google-Unternehmensprofil) ein, dann steht er gleich in der Bitte um Bewertung.</p>`}
      <div class="knoepfe"><button class="btn" id="nf-neu">Neu laden</button></div></div>
    <div class="nf-raster">
    ${block("Angebote ohne Antwort", `Gesendet vor mehr als ${n.regeln ? n.regeln.angebot_tage : 5} Tagen, noch keine Zusage oder Absage.`, n.angebote, (x) =>
      zeile(x, `Angebot ${esc(x.nummer)} · ${buEur(x.betrag)} · gesendet vor ${x.seit_tage} Tagen${x.erinnert ? ` · schon ${x.erinnert}× nachgefragt` : ""}`,
        `<button class="btn klein haupt" data-nf="angebot" data-id="${esc(x.vorgang_id)}">Entwurf erstellen</button><button class="btn klein" data-pj="${esc(x.vorgang_id)}">Projekt</button>`))}
    ${block("Überfällige Rechnungen", "Zahlungsziel überschritten. Stufe 1 ist eine freundliche Erinnerung, Stufe 3 eine Mahnung mit Frist.", n.rechnungen, (x) =>
      zeile(x, `Rechnung ${esc(x.nummer)} · ${buEur(x.betrag)} · fällig seit ${buDe(x.faellig)} (${x.tage_ueber} Tage)${x.letzte_stufe ? ` · zuletzt Stufe ${x.letzte_stufe}` : ""}`,
        `<span class="chip ${x.stufe >= 3 ? "rot" : "gelb"}">${stufeText(x.stufe)}</span><button class="btn klein haupt" data-nf="rechnung" data-id="${esc(x.vorgang_id)}" data-stufe="${x.stufe}">Entwurf erstellen</button><button class="btn klein" data-pj="${esc(x.vorgang_id)}">Projekt</button>`))}
    ${block("Um eine Bewertung bitten", "Bezahlte Aufträge der letzten Wochen. Bewertungen sind für Online-Aufträge der stärkste Verkaufshebel.", n.bewertungen, (x) =>
      zeile(x, `Rechnung ${esc(x.nummer)} bezahlt${x.bezahlt_am ? " am " + buDe(x.bezahlt_am) : ""}`,
        `<button class="btn klein haupt" data-nf="bewertung" data-id="${esc(x.vorgang_id)}">Entwurf erstellen</button>`))}
    ${n.ohne_vorgang.length ? block("Offene Einnahmen ohne Projekt", "Aus dem Reiter Geld (z. B. aus der Zeiterfassung). Text zum Kopieren, ohne Versand aus der App.", n.ohne_vorgang, (x) =>
      zeile(x, `${x.nummer ? "Rechnung " + esc(x.nummer) + " · " : ""}${buEur(x.betrag)} · fällig seit ${buDe(x.faellig)} (${x.tage_ueber} Tage)`,
        `<button class="btn klein" data-nf="buchung" data-id="${esc(x.buchung_id)}" data-stufe="${x.stufe}">Text erstellen</button>`)) : ""}
    </div>`;
  $("#nf-neu").onclick = async () => { BU.nachfassen = null; await nachfassen(el); };
  el.querySelectorAll("[data-pj]").forEach((b) => b.onclick = () => { if (typeof PJ !== "undefined") { PJ.aktuell = b.dataset.pj; PJ.filter = "Alle"; PJ.seite = "Alle"; } geheZu("projekte"); });
  el.querySelectorAll("[data-nf]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try {
      const e = await speichere("/nachfassen/entwurf", "POST", { art: b.dataset.nf, id: b.dataset.id, stufe: b.dataset.stufe ? +b.dataset.stufe : undefined });
      entwurfDialog(e, async () => { BU.nachfassen = null; await nachfassenLaden(); if (S.reiter === "nachfassen") nachfassen($("#inhalt")); render(); });
    } finally { b.disabled = false; }
  });
}

// Entwurf anzeigen: ändern, kopieren, im Mailprogramm öffnen oder (nur nach Bestätigung) über das Postfach senden
function entwurfDialog(e, nachSenden) {
  const titel = { angebot: "Nachfrage zum Angebot", rechnung: e.stufe >= 3 ? "Mahnung" : "Zahlungserinnerung", bewertung: "Bitte um Bewertung", buchung: "Zahlungserinnerung" }[e.art] || "Entwurf";
  const absender = e.marke === "bim" ? "m.eisbach@bimundcad.de" : "info@heizlast-profi.de";
  dialog(`<h2>${titel} <span class="chip">Entwurf</span></h2>
    ${e.art === "rechnung" ? `<div class="segment nf-stufen">${[1, 2, 3].map((s) => `<button class="${s === e.stufe ? "an" : ""}" data-s="${s}">Stufe ${s}</button>`).join("")}</div>` : ""}
    ${e.link_fehlt ? `<p class="an-fehler">Noch kein Bewertungs-Link eingetragen (⋮ → Einstellungen → Firma und Absender).</p>` : ""}
    <div class="feld"><label for="ed-an">An</label><input id="ed-an" value="${esc(e.an || "")}" placeholder="kunde@beispiel.de"></div>
    <div class="feld"><label for="ed-betreff">Betreff</label><input id="ed-betreff" value="${esc(e.betreff || "")}"></div>
    <div class="feld"><label for="ed-text">Text</label><textarea id="ed-text" rows="13">${esc(e.text || "")}</textarea></div>
    ${e.beleg && e.zweck !== "bewertung" ? `<p class="meta">Beim Senden aus der App hängt ${e.beleg === "rechnung" ? "die Rechnung" : "das Angebot"} als PDF an.</p>` : ""}
    ${e.senden_moeglich && !e.postfach_ok ? `<p class="meta">Das Postfach ist noch nicht mit der App verbunden. Kopiere den Text oder öffne ihn im Mailprogramm.</p>` : ""}
    <div class="knoepfe">
      ${e.senden_moeglich && e.postfach_ok ? `<button class="btn haupt" id="ed-senden">Senden …</button>` : ""}
      <button class="btn ${e.senden_moeglich && e.postfach_ok ? "" : "haupt"}" id="ed-kopie">Text kopieren</button>
      <button class="btn" id="ed-mailprog">Im Mailprogramm öffnen</button>
      <button class="btn" id="zu">Schließen</button>
    </div>`, (hg) => {
    const w = () => ({ an: $("#ed-an", hg).value.trim(), betreff: $("#ed-betreff", hg).value, text: $("#ed-text", hg).value });
    hg.querySelectorAll(".nf-stufen button").forEach((b) => b.onclick = async () => {
      const n = await speichere("/nachfassen/entwurf", "POST", { art: e.art, id: e.vorgang_id, stufe: +b.dataset.s });
      hg.remove(); entwurfDialog(n, nachSenden);
    });
    $("#ed-kopie", hg).onclick = () => {
      const x = w();
      navigator.clipboard.writeText(`Betreff: ${x.betreff}\n\n${x.text}`).then(() => toast("Text kopiert"), () => toast("Kopieren ging nicht. Bitte markieren und Strg+C."));
    };
    $("#ed-mailprog", hg).onclick = () => { const x = w(); mailto(x.an, x.betreff, x.text); };
    const s = $("#ed-senden", hg);
    if (s) s.onclick = () => {
      const x = w();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.an)) return toast("Bitte eine gültige Adresse eintragen");
      if (!x.text.trim()) return toast("Der Text ist leer.");
      dialog(`<h2>Jetzt senden?</h2><p>Von <b>${absender}</b> an <b>${esc(x.an)}</b></p><p class="meta">Betreff: ${esc(x.betreff)}</p>
        <pre class="an-original" style="max-height:40vh">${esc(x.text)}</pre>
        <div class="knoepfe"><button class="btn haupt" id="ed-ja">Ja, jetzt senden</button><button class="btn" id="zu">Abbrechen</button></div>`, (h2) => {
        $("#ed-ja", h2).onclick = async (ev) => {
          ev.target.disabled = true; ev.target.textContent = "Sende …";
          try {
            const r = await speichere(`/vorgang/${encodeURIComponent(e.vorgang_id)}/senden`, "POST", { art: e.beleg, zweck: e.zweck, stufe: e.stufe, ...x });
            h2.remove(); hg.remove();
            toast(`Gesendet an ${x.an}${r.kopie ? ". Kopie in „" + r.kopie + "“" : ""}.`, 5000);
            if (r.vorgang && typeof pjErsetzen === "function" && PJ.liste) pjErsetzen(r.vorgang);
            if (nachSenden) nachSenden();
          } catch (err) { ev.target.disabled = false; ev.target.textContent = "Ja, jetzt senden"; }
        };
      });
    };
  });
}

// ---------------------------------------------------------------------
//  Kennzahlen
// ---------------------------------------------------------------------
async function kennzahlenAnsicht(el) {
  el.innerHTML = `<p class="laden">Rechne Kennzahlen …</p>`;
  let k;
  try { k = BU.kennzahlen = await api("/kennzahlen"); } catch (e) { el.innerHTML = `<p class="laden">Fehler: ${esc(e.message)}</p>`; return; }
  const t = k.trichter, d = k.durchlauf, w = k.auftragswert, ku = k.ku;
  const kachel = (zahl, text, unter = "") => `<div class="kachel"><b>${zahl}</b><span>${text}</span>${unter ? `<small class="meta">${unter}</small>` : ""}</div>`;
  const aktiv = k.leistungen.filter((l) => (k.umsatz.gesamt[l] || 0) !== 0 || ["Heizlast", "Entwässerung", "BIM", "TGA"].includes(l));
  const max = Math.max(1, ...k.umsatz.je_monat.map((m) => m.summe));
  const balken = k.umsatz.je_monat.map((m) => {
    const [j, mo] = m.monat.split("-");
    const teile = aktiv.filter((l) => m.werte[l] > 0).map((l) => `<div class="kz-teil" style="height:${(100 * m.werte[l] / max).toFixed(1)}%;background:${BU_FARBE[l] || "#94a3b8"}" title="${l}: ${buEur(m.werte[l])}"></div>`).join("");
    return `<div class="kz-spalte" title="${BU_MONAT[+mo - 1]} ${j}: ${buEur(m.summe)}"><div class="kz-wert">${m.summe ? buEurRund(m.summe) : ""}</div>
      <div class="kz-saeule">${teile}</div><div class="kz-monat">${BU_MONAT[+mo - 1]}<br><span>${j.slice(2)}</span></div></div>`;
  }).join("");
  const legende = aktiv.map((l) => `<span><i style="background:${BU_FARBE[l] || "#94a3b8"}"></i>${l} <b>${buEurRund(k.umsatz.gesamt[l] || 0)}</b></span>`).join("");
  const stufe = (wert, max) => `<div class="kz-trichter-balken" style="width:${Math.max(4, max ? 100 * wert / max : 0).toFixed(1)}%"></div>`;
  const tMax = Math.max(t.anfragen, t.angebote, t.zusagen, 1);
  const kuP = Math.min(100, 100 * ku.umsatz_jahr / ku.grenze_vorjahr);
  const kuStufe = ku.umsatz_jahr > ku.grenze_laufend ? "rot" : ku.umsatz_jahr > ku.grenze_vorjahr ? "rot" : ku.umsatz_jahr > 0.8 * ku.grenze_vorjahr ? "gelb" : "gruen";
  const leer = !k.umsatz.summe && !t.anfragen && !t.angebote && !k.offen_forderungen;
  // Akquise-Zahlen aus „Akquise heute“ (Verläufe von SHK-Partnern und Büros), letzte 12 Monate
  let akq = null;
  if (typeof akqAktivitaeten === "function" && typeof SHK !== "undefined") {
    if (!SHK.liste) { try { await shkLaden(); } catch { /* ohne SHK-Daten */ } }
    const von = new Date(heute()); von.setFullYear(von.getFullYear() - 1);
    akq = akqStatistik(akqAktivitaeten(SHK.liste || [], S.bueros || []), iso(von));
  }
  const akqKarte = akq ? `<div class="karte diagramm"><h3>Akquise → Aufträge</h3>
      ${akq.kontakte ? `<div class="kz-trichter">
        ${[["Kontakte", akq.kontakte], ["Erreicht", akq.erreicht], ["Interesse", akq.interesse + akq.antwort], ["Gespräche", akq.gespraech], ["Probe/Kunde", akq.probe + akq.partner + akq.kunde]]
          .map(([n, z]) => `<div><span>${n}</span>${stufe(z, akq.kontakte)}<b>${z}</b></div>`).join("")}</div>
        <table class="g-tab kz-tab">
          <tr><td>Anrufe / Briefe</td><td class="z">${akq.anruf} / ${akq.brief}</td></tr>
          <tr><td>Erreicht von den Anrufen</td><td class="z">${buProzent(akq.erreichtQuote)}</td></tr>
          <tr><td>Interesse von den Erreichten</td><td class="z">${buProzent(akq.interesseQuote)}</td></tr>
          <tr><td>Kontakte je Zusage</td><td class="z">${t.zusagen ? Math.round(akq.kontakte / t.zusagen) : "–"}</td></tr>
        </table>
        <p class="meta">Letzte 12 Monate. Gezählt werden Anrufe und Briefe aus SHK-Partner und Büros.</p>`
      : `<p class="meta">Noch keine Anrufe oder Briefe erfasst. Sobald du im Reiter „Akquise heute“ telefonierst oder Briefe vermerkst, siehst du hier, wie viele Kontakte du für einen Auftrag brauchst.</p>
        <button class="btn klein" id="kz-akq">Akquise heute öffnen</button>`}</div>` : "";
  el.innerHTML = `
    ${leer ? `<div class="karte kz-leer"><h3>Hier entstehen deine Kennzahlen</h3>
      <p class="meta">Noch gibt es keine Einnahmen, Anfragen oder Angebote. Die Zahlen füllen sich von selbst, sobald du arbeitest:</p>
      <div class="kz-leer-schritte">
        <div><b>1. Einnahmen erfassen</b><span class="meta">Rechnungen im Reiter Geld eintragen oder als CSV importieren. Daraus kommen Umsatz und Kleinunternehmer-Grenze.</span><button class="btn klein" data-kz="geld">Zum Reiter Geld</button></div>
        <div><b>2. Erstes Angebot schreiben</b><span class="meta">Im Reiter Projekte aus einer Anfrage ein Angebot machen. Daraus kommen Abschlussquote und Auftragswert.</span><button class="btn klein" data-kz="projekte">Zu den Projekten</button></div>
        <div><b>3. Akquise starten</b><span class="meta">Anrufe und Briefe in „Akquise heute“. Daraus kommt „Akquise → Aufträge“.</span><button class="btn klein" data-kz="akquise">Akquise heute</button></div>
      </div></div>` : ""}
    <div class="kacheln">
      ${kachel(buEurRund(k.umsatz.summe), "Umsatz letzte 12 Monate", "netto, nach Leistungsmonat")}
      ${kachel(buProzent(t.quote_abschluss), "Abschlussquote", `${t.zusagen} von ${t.angebote} Angeboten zugesagt`)}
      ${kachel(w.mittel == null ? "–" : buEurRund(w.mittel), "Ø Auftragswert", `${w.anzahl} ${w.anzahl === 1 ? w.basis.replace("Rechnungen", "Rechnung").replace("Angebote", "Angebot") : w.basis}`)}
      ${kachel(buTage(d.tage_mittel), "Ø Durchlaufzeit", `Anfrage bis Ergebnis, ${d.anzahl} ${d.anzahl === 1 ? "Auftrag" : "Aufträge"}`)}
      ${kachel(buEurRund(k.offen_forderungen), "Offene Forderungen", "noch nicht bezahlt")}
    </div>
    <div class="kz-raster">
      <div class="karte diagramm kz-umsatz"><h3>Umsatz je Leistung und Monat</h3>
        <div class="kz-balken" role="img" aria-label="Umsatz je Monat der letzten 12 Monate">${balken}</div>
        <div class="kz-legende">${legende}</div></div>
      <div class="karte diagramm"><h3>Anfragen → Angebote → Zusagen</h3>
        <p class="meta">Letzte 12 Monate, nach Leistungsmonat (Rechnungen über mehrere Monate laut Aufteilung im Reiter Geld, sonst Rechnungsdatum). Aussortierte Mails und Nachträge zählen nicht.</p>
        <div class="kz-trichter">
          <div><span>Anfragen</span>${stufe(t.anfragen, tMax)}<b>${t.anfragen}</b></div>
          <div><span>Angebote</span>${stufe(t.angebote, tMax)}<b>${t.angebote}</b></div>
          <div><span>Zusagen</span>${stufe(t.zusagen, tMax)}<b>${t.zusagen}</b></div>
        </div>
        <table class="g-tab kz-tab">
          <tr><td>Aus Anfragen wurde ein Angebot</td><td class="z">${buProzent(t.quote_angebot)}</td></tr>
          <tr><td>Angebote zugesagt (alle)</td><td class="z">${buProzent(t.quote_abschluss)}</td></tr>
          <tr><td>Zugesagt von den entschiedenen</td><td class="z">${buProzent(t.quote_entschieden)}</td></tr>
          <tr><td>Angebote noch offen</td><td class="z">${t.offen}</td></tr>
          <tr><td>Abgelehnt</td><td class="z">${t.abgelehnt}</td></tr>
        </table></div>
      <div class="karte diagramm"><h3>Durchlaufzeit und Auftragswert</h3>
        <table class="g-tab kz-tab">
          <tr><td>Ø Anfrage → Ergebnis (alle)</td><td class="z">${buTage(d.tage_mittel)}</td></tr>
          <tr><td>Ø Anfrage → Ergebnis (Heizlast)</td><td class="z">${buTage(d.heizlast_tage)}</td></tr>
          <tr><td>Median</td><td class="z">${buTage(d.median)}</td></tr>
          ${Object.entries(w.je_leistung || {}).map(([l, x]) => `<tr><td>Ø Auftragswert ${esc(l)}</td><td class="z">${buEurRund(x)}</td></tr>`).join("")}
        </table>
        <p class="meta">Ergebnis = Heizlast-Ergebnis gesendet, sonst Rechnung festgeschrieben.</p></div>
      <div class="karte diagramm"><h3>Kleinunternehmer-Grenze ${ku.jahr}</h3>
        <div class="ku"><div class="ku-zahl"><b>${buEur(ku.umsatz_jahr)}</b> <span class="meta">Umsatz ${ku.jahr}, alle Bereiche</span></div>
          <div class="ku-spur"><div class="ku-fuell ${kuStufe}" style="width:${kuP.toFixed(1)}%"></div><div class="ku-marke" style="left:80%"></div></div>
          <div class="ku-skala"><span>0 €</span><span>20.000 €</span><span>25.000 €</span></div>
          <p class="ku-text ${kuStufe}">${kuStufe === "gruen" ? "✓ Noch " + buEur(ku.grenze_vorjahr - ku.umsatz_jahr) + " bis 25.000 €." : "⚠ Bitte die Grenze im Blick behalten und mit der Steuerberatung klären."}</p>
          ${ku.umsatz_vorjahr ? `<p class="meta">${ku.jahr - 1}: ${buEur(ku.umsatz_vorjahr)}</p>` : ""}
          <p class="meta">Regel seit 2025: Vorjahr höchstens 25.000 €, laufendes Jahr höchstens 100.000 € (netto).</p></div></div>
      ${akqKarte}
    </div>
    <p class="hinweis">Stand ${buDe(k.stand)}. Grundlage sind die Einnahmen im Reiter Geld, die Projekte und die Anfragen.</p>`;
  el.querySelectorAll("[data-kz]").forEach((b) => b.onclick = () => geheZu(b.dataset.kz));
  if ($("#kz-akq")) $("#kz-akq").onclick = () => geheZu("akquise");
  if (!$("#kz-leer-stil")) {
    const st = document.createElement("style"); st.id = "kz-leer-stil";
    st.textContent = `.kz-leer { padding: 16px 18px; margin-bottom: 14px; background: linear-gradient(135deg, var(--weiss) 55%, var(--akzent-hell)); }
      .kz-leer h3 { margin: 0 0 4px; }
      .kz-leer-schritte { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-top: 10px; }
      .kz-leer-schritte > div { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--rand); border-radius: 10px; background: var(--weiss); }`;
    document.head.appendChild(st);
  }
}

// ---------------------------------------------------------------------
//  Einstellungen: Firma und Absender (eine Stelle) + Datensicherung
// ---------------------------------------------------------------------
const FIRMA_FELDER_UI = [
  ["Absender", [["name", "Dein Name"], ["firma", "Firmenname (optional)"], ["strasse", "Straße und Hausnummer"], ["ort", "PLZ und Ort"],
    ["tel", "Telefon"], ["mail", "E-Mail"], ["web", "Website"]]],
  ["Rechnungen", [["steuernummer", "Steuernummer (Pflicht auf Rechnungen)"], ["iban", "IBAN"], ["bic", "BIC (optional)"], ["bank", "Bank (optional)"],
    ["kontoinhaber", "Kontoinhaber (falls anders als dein Name)"]]],
  ["Kunden", [["bewertung_link", "Bewertungs-Link (z. B. Google-Unternehmensprofil, beginnt mit https://)"]]],
];
async function firmaDialog() {
  let f = {}, ibanOk = true;
  try { const r = await api("/firma"); f = r.firma || {}; ibanOk = r.iban_ok; } catch (e) { toast("Firmendaten nicht geladen: " + e.message, 5000); return; }
  dialog(`<h2>Einstellungen</h2>
    <p class="meta">Diese Angaben stehen auf Briefen, Angeboten, Rechnungen und in den Signatur-Platzhaltern ({sig_name}, {sig_tel} …). Hier ist die <b>einzige Stelle</b>, an der du sie pflegst. Sie bleiben in deiner App-Datenbank, nicht auf GitHub.</p>
    ${FIRMA_FELDER_UI.map(([g, l]) => `<details class="an-block" open><summary><b>${g}</b></summary><div class="pj-raster">${l.map(([k, t]) =>
      `<div class="feld"><label for="fi-${k}">${t}</label><input id="fi-${k}" value="${esc(f[k] || "")}" ${k === "iban" ? 'autocomplete="off" spellcheck="false"' : ""}></div>`).join("")}</div>
      ${g === "Rechnungen" ? `<p class="meta">Mit IBAN steht auf jeder festgeschriebenen Rechnung ein GiroCode: Der Kunde scannt ihn mit der Banking-App und zahlt ohne Abtippen.${f.iban && !ibanOk ? ` <b style="color:var(--rot)">Die IBAN scheint einen Tippfehler zu haben.</b>` : ""}</p>` : ""}</details>`).join("")}
    <details class="an-block"><summary><b>Standort und Stundensatz</b></summary>
      <div class="feld"><label for="fi-standort">Dein Standort (PLZ, für Umkreis und Entfernung)</label><input id="fi-standort" inputmode="numeric" value="${esc(S.einst.standort_plz || "")}"></div>
      <div class="feld"><label for="fi-satz">Ziel-Stundensatz in € (für Zeiterfassung und Soll/Ist im Projekt)</label><input id="fi-satz" inputmode="decimal" value="${esc(S.einst.stundensatz || "")}" placeholder="z. B. 65"></div></details>
    <details class="an-block"><summary><b>Datensicherung</b></summary>
      <p class="meta">Lädt alle Daten der App als eine Datei herunter (Projekte, Anfragen, Heizlast-Projekte, Buchungen, To-dos, Einstellungen). Die Plan-Dateien selbst (Grundrisse, Anhänge) sind nicht dabei: bitte im Google-Drive-Ordner oder beim Kunden aufbewahren. Die eingezeichneten Werte und alle Räume sind dabei. Die Datei enthält Zugangsschlüssel: sicher aufbewahren.</p>
      <div class="knoepfe"><button class="btn" id="fi-sicherung">Sicherung herunterladen</button><button class="btn" id="fi-einspielen">Sicherung einspielen …</button></div>
      <input type="file" id="fi-datei" accept="application/json,.json" hidden></details>
    <div class="knoepfe"><button class="btn haupt" id="fi-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button></div>
    <p class="hinweis">Ortsdaten: GeoNames (geonames.org), CC BY 4.0.</p>`, (hg) => {
    $("#fi-ok", hg).onclick = async () => {
      const neu = Object.fromEntries(FIRMA_FELDER_UI.flatMap(([, l]) => l).map(([k]) => [k, $("#fi-" + k, hg).value.trim()]));
      const r = await speichere("/firma", "PUT", neu);
      const standort = $("#fi-standort", hg).value.trim();
      const satz = String(alsEuro($("#fi-satz", hg).value) || "");
      await speichere("/einstellungen", "PUT", { standort_plz: standort, stundensatz: satz });
      Object.assign(S.einst, { standort_plz: standort, stundensatz: satz, sig_name: r.firma.name, sig_firma: r.firma.firma, sig_strasse: r.firma.strasse, sig_ort: r.firma.ort,
        sig_tel: r.firma.tel, sig_mail: r.firma.mail, sig_web: r.firma.web, bewertung_link: r.firma.bewertung_link });
      if (typeof PJ !== "undefined" && PJ.einst) PJ.einst.absender = { ...PJ.einst.absender, ...r.firma };
      hg.remove();
      if (typeof ortsdaten === "function") { await ortsdaten(); S.treffer.forEach(ableiten); S.bueros.forEach(bueroAbleiten); }
      render();
      toast(r.iban_ok ? "Gespeichert" : "Gespeichert. Bitte die IBAN prüfen, die Prüfziffer passt nicht.", r.iban_ok ? 2600 : 6000);
    };
    $("#fi-sicherung", hg).onclick = sicherungHerunterladen;
    $("#fi-einspielen", hg).onclick = () => $("#fi-datei", hg).click();
    $("#fi-datei", hg).onchange = (ev) => { const d = ev.target.files[0]; ev.target.value = ""; if (d) sicherungEinspielen(d); };
  });
}

async function sicherungHerunterladen() {
  toast("Erstelle Sicherung …", 20000);
  try {
    const r = await fetch("/api/sicherung", { credentials: "same-origin" });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.fehler || "Fehler " + r.status); }
    const text = await r.text();
    download(`auftragsmanager-sicherung-${iso(heute())}.json`, text, "application/json");
    localStorage.setItem("letzte_sicherung", new Date().toISOString());
    toast(`Sicherung heruntergeladen (${Math.round(text.length / 1024).toLocaleString("de-DE")} KB).`, 4000);
  } catch (e) { toast("Sicherung fehlgeschlagen: " + e.message, 6000); }
}

async function sicherungEinspielen(datei) {
  let s;
  try { s = JSON.parse(await datei.text()); } catch (e) { return toast("Die Datei ist keine gültige Sicherung.", 5000); }
  if (!s || s.art !== "auftragsmanager-sicherung") return toast("Die Datei ist keine Sicherung des Auftragsmanagers.", 5000);
  const zeilen = Object.entries(s.anzahl || {}).filter(([, n]) => n).map(([t, n]) => `<tr><td>${esc(t)}</td><td class="z">${n}</td></tr>`).join("");
  dialog(`<h2>Sicherung einspielen?</h2>
    <p>Sicherung vom <b>${esc(new Date(s.erstellt).toLocaleString("de-DE"))}</b></p>
    <table class="g-tab">${zeilen}</table>
    <p class="an-fehler">Einträge mit gleicher ID werden mit dem Stand aus der Sicherung <b>überschrieben</b>. Neuere Einträge, die es in der Sicherung nicht gibt, bleiben erhalten. Plan-Dateien sind nicht enthalten.</p>
    <label class="pj-check"><input type="checkbox" id="si-ok"> Ich habe verstanden und möchte die Sicherung einspielen.</label>
    <div class="knoepfe"><button class="btn haupt" id="si-ja" disabled>Jetzt einspielen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#si-ok", hg).onchange = (e) => { $("#si-ja", hg).disabled = !e.target.checked; };
    $("#si-ja", hg).onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = "Spiele ein …";
      try {
        const r = await speichere("/sicherung", "POST", { sicherung: s, bestaetigt: true });
        hg.remove();
        const n = Object.values(r.eingespielt || {}).reduce((a, b) => a + b, 0);
        toast(`Sicherung eingespielt: ${n.toLocaleString("de-DE")} Einträge. Die App lädt neu.`, 5000);
        setTimeout(() => location.reload(), 1500);
      } catch (err) { e.target.disabled = false; e.target.textContent = "Jetzt einspielen"; }
    };
  });
}
