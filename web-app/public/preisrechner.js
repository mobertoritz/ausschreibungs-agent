// =====================================================================
//  Auftragsmanager – Preisrechner im Angebot: Festpreis aus Paket, Wohneinheiten, Eilauftrag, Partnerrabatt.
//  Dieselben Regeln gelten für das Bestellformular der Website: „Preisliste für die Website“ gibt sie als Datei aus.
//  Regeln speichert der Server in den Einstellungen (preisregeln, src/vorgaenge.js).
// =====================================================================
"use strict";

const PREIS_STANDARD = { eil_prozent: 50, eil_stunden: 24, eil_werktage_bim: 2, we_ab: 3, we_aufpreis: 40, partner_rabatt: 0 };
const preisRund = (n) => Math.round((Number(n) || 0) * 100) / 100;
const preisMfh = (p) => { const t = String((p && p.text) || ""); return /mehrfamilien|zwei- oder mehr/i.test(t) && !/bis \d+ Wohneinheiten/i.test(t); };

// Positionen für ein Paket. w = { we, eil, partner }, r = Regeln
// marke "bim": Express in Werktagen (wie auf bimundcad.de), sonst in Stunden
function preisBerechnen(paket, w, r, marke) {
  r = { ...PREIS_STANDARD, ...(r || {}) };
  if (!paket) return { positionen: [], summe: 0, fehler: "Bitte ein Paket wählen." };
  if (paket.stunden) return { positionen: [], summe: 0, fehler: "Leistungen nach Aufwand haben keinen Festpreis." };
  if (!Number(paket.preis)) return { positionen: [], summe: 0, fehler: "Für dieses Paket ist noch kein Preis eingetragen (Projekte → Einstellungen → Pakete)." };
  const pos = [{ text: paket.text, menge: 1, einheit: paket.einheit || "psch.", preis: preisRund(paket.preis) }];
  const we = Math.max(1, Math.round(Number(w.we) || 1));
  if (preisMfh(paket) && we >= r.we_ab && r.we_aufpreis) {
    const n = we - r.we_ab + 1;
    pos.push({ text: `Zuschlag je Wohneinheit ab der ${r.we_ab}. (${we} Wohneinheiten)`, menge: n, einheit: "WE", preis: preisRund(r.we_aufpreis) });
  }
  const zwischen = pos.reduce((s, p) => s + p.menge * p.preis, 0);
  if (w.eil && r.eil_prozent) pos.push({ text: `Eilzuschlag ${String(r.eil_prozent).replace(".", ",")} %: Lieferung ${marke === "bim" ? `in ${r.eil_werktage_bim} Werktagen` : `innerhalb von ${r.eil_stunden} Stunden`} nach Eingang der vollständigen Unterlagen`,
    menge: 1, einheit: "psch.", preis: preisRund(zwischen * r.eil_prozent / 100) });
  if (w.partner && r.partner_rabatt) {
    const basis = pos.reduce((s, p) => s + p.menge * p.preis, 0);
    pos.push({ text: `Partnerrabatt ${String(r.partner_rabatt).replace(".", ",")} %`, menge: 1, einheit: "psch.", preis: -preisRund(basis * r.partner_rabatt / 100) });
  }
  return { positionen: pos, summe: preisRund(pos.reduce((s, p) => s + p.menge * p.preis, 0)), fehler: "" };
}

// Preisliste als Datei für das Bestellformular der Website (nur Pakete mit Festpreis)
function preislisteFuerWebsite(pakete, r) {
  const l = {};
  for (const [marke, ps] of Object.entries(pakete || {})) l[marke] = (ps || []).filter((p) => !p.stunden && Number(p.preis)).map((p) => ({ text: p.text, einheit: p.einheit, preis: p.preis, mfh: preisMfh(p) }));
  return { art: "preisliste", stand: new Date().toISOString().slice(0, 10), hinweis: "Kleinunternehmer nach § 19 UStG, Preise ohne Umsatzsteuer", regeln: { ...PREIS_STANDARD, ...(r || {}) }, pakete: l };
}

function preisDialog(v, uebernehmen) {
  const pakete = ((PJ.einst.pakete || {})[v.marke] || []).map((p, i) => ({ ...p, i })).filter((p) => !p.stunden);
  let r = { ...PREIS_STANDARD, ...(PJ.einst.preisregeln || {}) };
  dialog(`<h2>Preisrechner</h2>
    ${pakete.length ? `<div class="feld"><label for="pr-paket">Paket</label><select id="pr-paket">${pakete.map((p) => `<option value="${p.i}">${esc(p.text.slice(0, 90))}${p.text.length > 90 ? "…" : ""} (${p.preis ? pjEur(p.preis) : "ohne Preis"})</option>`).join("")}</select></div>
    <div class="feld pr-we-feld"><label for="pr-we">Wohneinheiten (Zuschlag nur bei Mehrfamilienhäusern)</label><input id="pr-we" type="number" min="1" max="200" value="1"></div>
    <label class="pj-check"><input type="checkbox" id="pr-eil"> Eilauftrag: Lieferung in ${v.marke === "bim" ? r.eil_werktage_bim + " Werktagen" : r.eil_stunden + " Stunden"} (+${String(r.eil_prozent).replace(".", ",")} %)</label>
    <label class="pj-check"><input type="checkbox" id="pr-partner" ${r.partner_rabatt ? "" : "disabled"}> SHK-Partner / Stammkunde (${r.partner_rabatt ? "−" + String(r.partner_rabatt).replace(".", ",") + " %" : "kein Rabatt eingestellt"})</label>
    <div id="pr-erg" class="pr-erg"></div>` : `<p class="ds-leer">Für ${esc(PJ_MARKE[v.marke] || v.marke)} gibt es noch keine Pakete mit Festpreis. Trag sie unter Projekte → Einstellungen → Pakete ein.</p>`}
    <details class="an-block"><summary>Regeln ändern</summary>
      <div class="reihe"><div class="feld"><label for="pr-r-eil">Eilzuschlag %</label><input id="pr-r-eil" inputmode="decimal" value="${r.eil_prozent}"></div>
        <div class="feld"><label for="pr-r-std">Eil-Lieferung Heizlast (Stunden)</label><input id="pr-r-std" inputmode="numeric" value="${r.eil_stunden}"></div>
        <div class="feld"><label for="pr-r-wt">Eil-Lieferung BIM und CAD (Werktage)</label><input id="pr-r-wt" inputmode="numeric" value="${r.eil_werktage_bim}"></div></div>
      <div class="reihe"><div class="feld"><label for="pr-r-weab">Zuschlag ab Wohneinheit</label><input id="pr-r-weab" inputmode="numeric" value="${r.we_ab}"></div>
        <div class="feld"><label for="pr-r-we">Zuschlag je Wohneinheit €</label><input id="pr-r-we" inputmode="decimal" value="${r.we_aufpreis}"></div></div>
      <div class="feld"><label for="pr-r-p">Partnerrabatt %</label><input id="pr-r-p" inputmode="decimal" value="${r.partner_rabatt}"></div>
      <p class="meta">Der Zuschlag je Wohneinheit gilt nur für Pakete für Mehrfamilienhäuser.</p>
      <div class="knoepfe"><button class="btn" id="pr-r-speichern">Regeln speichern</button><button class="btn" id="pr-web">Preisliste für die Website (Datei)</button></div></details>
    <div class="knoepfe">${pakete.length ? `<button class="btn haupt" id="ja">Ins Angebot übernehmen</button>` : ""}<button class="btn" id="zu">Schließen</button></div>`, (hg) => {
    const zahl = (t) => Number(String(t || "").replace(",", ".")) || 0;
    let erg = null;
    const neu = () => {
      if (!pakete.length) return;
      const p = (PJ.einst.pakete[v.marke] || [])[+$("#pr-paket", hg).value];
      $(".pr-we-feld", hg).style.opacity = preisMfh(p) ? 1 : 0.5;
      erg = preisBerechnen(p, { we: $("#pr-we", hg).value, eil: $("#pr-eil", hg).checked, partner: $("#pr-partner", hg).checked }, r, v.marke);
      $("#pr-erg", hg).innerHTML = erg.fehler ? `<p class="an-fehler">${esc(erg.fehler)}</p>`
        : `<table class="g-tab">${erg.positionen.map((x) => `<tr><td>${esc(x.text.length > 70 ? x.text.slice(0, 70) + "…" : x.text)}</td><td class="z">${x.menge !== 1 ? x.menge + " × " : ""}${pjEur(x.preis)}</td></tr>`).join("")}
          <tr><th>Festpreis</th><th class="z">${pjEur(erg.summe)}</th></tr></table>`;
    };
    hg.querySelectorAll("#pr-paket, #pr-we, #pr-eil, #pr-partner").forEach((x) => { x.oninput = neu; x.onchange = neu; });
    neu();
    $("#pr-r-speichern", hg).onclick = async () => {
      const neuR = { eil_prozent: zahl($("#pr-r-eil", hg).value), eil_stunden: zahl($("#pr-r-std", hg).value), eil_werktage_bim: zahl($("#pr-r-wt", hg).value), we_ab: zahl($("#pr-r-weab", hg).value),
        we_aufpreis: zahl($("#pr-r-we", hg).value), partner_rabatt: zahl($("#pr-r-p", hg).value) };
      const x = await speichere("/vorgaenge/einstellungen", "PUT", { preisregeln: neuR });
      PJ.einst = x.einstellungen; r = { ...PREIS_STANDARD, ...(PJ.einst.preisregeln || {}) };
      toast("Regeln gespeichert"); hg.remove(); preisDialog(v, uebernehmen);
    };
    $("#pr-web", hg).onclick = () => download(`preisliste-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(preislisteFuerWebsite(PJ.einst.pakete, r), null, 2), "application/json");
    const ja = $("#ja", hg);
    if (ja) ja.onclick = async () => {
      if (!erg || erg.fehler) return toast(erg ? erg.fehler : "Bitte ein Paket wählen", 5000);
      ja.disabled = true;
      try { await uebernehmen(erg.positionen); hg.remove(); } catch (e) { ja.disabled = false; }
    };
  });
}
