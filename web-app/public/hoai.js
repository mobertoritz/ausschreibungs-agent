// =====================================================================
//  Auftragsmanager – HOAI-Honorarrechner Technische Ausrüstung (TGA)
//  Grundlage: HOAI 2021, § 53–56 und Anlage 15. Werte der Honorartafel aus § 56 Abs. 1
//  (amtlicher Text, gesetze-im-internet.de). Seit 2021 sind die Tafelwerte Orientierung,
//  ohne Vereinbarung in Textform gilt der Basishonorarsatz (§ 7 Abs. 1).
//  Rechnet je Anlagengruppe getrennt (§ 54 Abs. 1), Zwischenwerte linear (§ 13).
//  Wird aus dem Angebot im Reiter Projekte geöffnet und übernimmt die Positionen ins Angebot.
// =====================================================================
"use strict";

// [anrechenbare Kosten, Zone I von, I bis (= II von), II bis (= III von), III bis]
const HOAI_TAFEL_TGA = [
  [5000, 2132, 2547, 2990, 3405], [10000, 3689, 4408, 5174, 5893], [15000, 5084, 6075, 7131, 8122],
  [25000, 7615, 9098, 10681, 12164], [35000, 9934, 11869, 13934, 15869], [50000, 13165, 15729, 18465, 21029],
  [75000, 18122, 21652, 25418, 28948], [100000, 22723, 27150, 31872, 36299], [150000, 31228, 37311, 43800, 49883],
  [250000, 46640, 55726, 65418, 74504], [500000, 80684, 96402, 113168, 128886], [750000, 111105, 132749, 155836, 177480],
  [1000000, 139347, 166493, 195448, 222594], [1250000, 166043, 198389, 232891, 265237], [1500000, 191545, 228859, 268660, 305974],
  [2000000, 239792, 286504, 336331, 383044], [2500000, 285649, 341295, 400650, 456296], [3000000, 329420, 393593, 462044, 526217],
  [3500000, 371491, 443859, 521052, 593420], [4000000, 412126, 492410, 578046, 658331],
];
// § 55 Abs. 1: Bewertung der Leistungsphasen in Prozent
const HOAI_LPH = [
  [1, "Grundlagenermittlung", 2], [2, "Vorplanung", 9], [3, "Entwurfsplanung", 17], [4, "Genehmigungsplanung", 2],
  [5, "Ausführungsplanung", 22], [6, "Vorbereitung der Vergabe", 7], [7, "Mitwirkung bei der Vergabe", 5],
  [8, "Objektüberwachung (Bauüberwachung)", 35], [9, "Objektbetreuung", 1],
];
// § 53 Abs. 2: Anlagengruppen
const HOAI_GRUPPEN = [
  [1, "Abwasser-, Wasser- und Gasanlagen"], [2, "Wärmeversorgungsanlagen"], [3, "Lufttechnische Anlagen"],
  [4, "Starkstromanlagen"], [5, "Fernmelde- und informationstechnische Anlagen"], [6, "Förderanlagen"],
  [7, "Nutzungsspezifische und verfahrenstechnische Anlagen"], [8, "Gebäudeautomation"],
];
const HOAI_ZONEN = { 1: "I (geringe Anforderungen)", 2: "II (durchschnittliche Anforderungen)", 3: "III (hohe Anforderungen)" };
const HOAI_SATZ = { 0: "Basishonorarsatz (unterer Wert)", 25: "unteres Viertel", 50: "Mittelsatz", 75: "oberes Viertel", 100: "oberer Wert" };

// Honorar für 100 % der Grundleistungen. satz: 0 = unterer Wert der Zone, 100 = oberer Wert.
// Ergebnis null = außerhalb der Tafel (unter 5.000 € oder über 4 Mio. €: frei vereinbar, § 7 Abs. 2 alt / Orientierung fehlt)
function hoaiGrundhonorar(kosten, zone, satz = 0) {
  const k = Number(kosten) || 0, z = Math.min(3, Math.max(1, Number(zone) || 1)), s = Math.min(100, Math.max(0, Number(satz) || 0)) / 100;
  const t = HOAI_TAFEL_TGA;
  if (k < t[0][0] || k > t[t.length - 1][0]) return null;
  let i = t.findIndex((r) => r[0] >= k);
  const wert = (r) => r[z] + (r[z + 1] - r[z]) * s;
  if (t[i][0] === k) return Math.round(wert(t[i]) * 100) / 100;
  const a = t[i - 1], b = t[i];
  return Math.round((wert(a) + (wert(b) - wert(a)) * (k - a[0]) / (b[0] - a[0])) * 100) / 100;
}

// Ganze Berechnung. e = { gruppen:[{nr, kosten, zone}], satz, lph:[1..9], lph5_ohne_schlitz, umbau, nebenkosten }
function hoaiRechnen(e) {
  const lph = (e.lph || []).map(Number).filter((n) => n >= 1 && n <= 9).sort((a, b) => a - b);
  const anteil = (n) => n === 5 && e.lph5_ohne_schlitz ? 18 : HOAI_LPH[n - 1][2]; // § 55 Abs. 2: LPH 5 minus 4 Prozentpunkte
  const prozent = lph.reduce((s, n) => s + anteil(n), 0);
  const fehler = [];
  const gruppen = (e.gruppen || []).filter((g) => Number(g.kosten) > 0).map((g) => {
    const name = (HOAI_GRUPPEN.find((x) => x[0] === Number(g.nr)) || [0, "Anlagengruppe"])[1];
    const grund = hoaiGrundhonorar(g.kosten, g.zone, e.satz);
    if (grund == null) fehler.push(`${name}: ${Number(g.kosten).toLocaleString("de-DE")} € liegen außerhalb der Honorartafel (5.000 bis 4.000.000 €). Das Honorar bitte frei vereinbaren.`);
    const phasen = grund == null ? [] : lph.map((n) => ({ nr: n, name: HOAI_LPH[n - 1][1], prozent: anteil(n), betrag: Math.round(grund * anteil(n)) / 100 }));
    const honorar = Math.round(phasen.reduce((s, p) => s + p.betrag, 0) * 100) / 100;
    return { nr: Number(g.nr), name, kosten: Number(g.kosten), zone: Number(g.zone) || 1, grund, phasen, honorar };
  });
  if (!gruppen.length) fehler.push("Bitte mindestens eine Anlagengruppe mit anrechenbaren Kosten eintragen.");
  if (!lph.length) fehler.push("Bitte mindestens eine Leistungsphase wählen.");
  const honorar = Math.round(gruppen.reduce((s, g) => s + g.honorar, 0) * 100) / 100;
  const umbau = Math.round(honorar * (Math.min(50, Math.max(0, Number(e.umbau) || 0))) ) / 100;
  const neben = Math.round((honorar + umbau) * (Math.min(20, Math.max(0, Number(e.nebenkosten) || 0)))) / 100;
  return { lph, prozent, gruppen, honorar, umbau, neben, gesamt: Math.round((honorar + umbau + neben) * 100) / 100, fehler };
}

// LPH-Liste kurz: [1,2,3,5] → "1–3 und 5"
function hoaiLphText(lph) {
  const teile = []; let von = null, bis = null;
  for (const n of lph) { if (von == null) { von = bis = n; } else if (n === bis + 1) bis = n; else { teile.push(von === bis ? `${von}` : `${von}–${bis}`); von = bis = n; } }
  if (von != null) teile.push(von === bis ? `${von}` : `${von}–${bis}`);
  return teile.length > 1 ? teile.slice(0, -1).join(", ") + " und " + teile[teile.length - 1] : (teile[0] || "");
}

// Positionen fürs Angebot
function hoaiPositionen(e, erg) {
  const satz = HOAI_SATZ[Number(e.satz) || 0] || `${e.satz} % der Spanne`;
  const pos = erg.gruppen.filter((g) => g.grund != null).map((g) => ({
    text: `TGA-Planung Anlagengruppe ${g.nr}: ${g.name}\nGrundleistungen Leistungsphasen ${hoaiLphText(erg.lph)} nach § 55 und Anlage 15 HOAI (${erg.prozent} %)` +
      `${e.lph5_ohne_schlitz && erg.lph.includes(5) ? ", LPH 5 ohne Schlitz- und Durchbruchspläne (18 %)" : ""}\n` +
      `Anrechenbare Kosten ${g.kosten.toLocaleString("de-DE")} €, Honorarzone ${["", "I", "II", "III"][g.zone]}, ${satz}`,
    menge: 1, einheit: "psch.", preis: g.honorar,
  }));
  if (erg.umbau) pos.push({ text: `Umbau- bzw. Modernisierungszuschlag ${Number(e.umbau)} % (§ 6 Abs. 2, § 56 Abs. 5 HOAI)`, menge: 1, einheit: "psch.", preis: erg.umbau });
  if (erg.neben) pos.push({ text: `Nebenkosten pauschal ${Number(e.nebenkosten)} % (§ 14 HOAI: Versand, Kopien, Fahrten)`, menge: 1, einheit: "psch.", preis: erg.neben });
  return pos;
}

const HOAI_STANDARD = { gruppen: [{ nr: 2, kosten: "", zone: 2 }], satz: 0, lph: [1, 2, 3, 4, 5, 6, 7], lph5_ohne_schlitz: false, umbau: 0, nebenkosten: 0 };

// Dialog. start = gespeicherte Eingaben (oder leer), uebernehmen(positionen, eingaben) wird beim Klick aufgerufen
function hoaiDialog(start, uebernehmen) {
  const e = JSON.parse(JSON.stringify(start && start.gruppen ? start : HOAI_STANDARD));
  const eurH = (n) => (Number(n) || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  const gruppeZeile = (g, i) => `<div class="hoai-gruppe" data-i="${i}">
      <div class="feld"><label>Anlagengruppe</label><select class="hg-nr">${HOAI_GRUPPEN.map(([n, t]) => `<option value="${n}" ${n === Number(g.nr) ? "selected" : ""}>${n} ${t}</option>`).join("")}</select></div>
      <div class="feld hg-k"><label>Anrechenbare Kosten €</label><input class="hg-kosten" inputmode="decimal" placeholder="z. B. 120.000" value="${g.kosten ? Number(g.kosten).toLocaleString("de-DE") : ""}"></div>
      <div class="feld hg-z"><label>Honorarzone</label><select class="hg-zone">${[1, 2, 3].map((z) => `<option value="${z}" ${z === Number(g.zone) ? "selected" : ""}>${["", "I gering", "II mittel", "III hoch"][z]}</option>`).join("")}</select></div>
      <button class="btn klein hg-weg" title="Anlagengruppe entfernen" ${e.gruppen.length < 2 ? "disabled" : ""}>✕</button>
    </div>`;
  const d = dialog(`<h2>HOAI-Honorar TGA berechnen</h2>
    <p class="hinweis">Technische Ausrüstung nach HOAI 2021 (§ 55, 56). Jede Anlagengruppe wird für sich gerechnet. Die anrechenbaren Kosten sind die Baukosten der Anlagen (Kostengruppe 400 nach DIN 276) aus Kostenschätzung oder Kostenberechnung.</p>
    <div id="hoai-gruppen"></div>
    <button class="btn klein" id="hoai-plus">＋ Anlagengruppe</button>
    <div class="reihe" style="margin-top:10px">
      <div class="feld"><label>Honorarsatz innerhalb der Spanne</label><select id="hoai-satz">${Object.entries(HOAI_SATZ).map(([k, t]) => `<option value="${k}" ${Number(k) === Number(e.satz) ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="feld"><label>Umbauzuschlag %</label><input id="hoai-umbau" inputmode="decimal" value="${e.umbau || ""}" placeholder="0 (Neubau), bis 50"></div>
      <div class="feld"><label>Nebenkosten % pauschal</label><input id="hoai-neben" inputmode="decimal" value="${e.nebenkosten || ""}" placeholder="z. B. 5"></div>
    </div>
    <label class="pj-pos-titel">Leistungsphasen</label>
    <div class="hoai-lph">${HOAI_LPH.map(([n, t, p]) => `<label class="pj-check"><input type="checkbox" value="${n}" ${e.lph.includes(n) ? "checked" : ""}> LPH ${n} ${t} <span class="meta">${p} %</span></label>`).join("")}</div>
    <label class="pj-check"><input type="checkbox" id="hoai-schlitz" ${e.lph5_ohne_schlitz ? "checked" : ""}> LPH 5 ohne Schlitz- und Durchbruchspläne / ohne Prüfen der Montagepläne (minus 4 Prozentpunkte, § 55 Abs. 2)</label>
    <div id="hoai-ergebnis" class="hoai-ergebnis"></div>
    <p class="hinweis">Umbauzuschlag: Ohne Vereinbarung in Textform gelten bei Umbauten ab durchschnittlichem Schwierigkeitsgrad 20 %. Privatkunden (Verbraucher) vor Vertragsschluss in Textform darauf hinweisen, dass auch ein anderes Honorar als die Tafelwerte vereinbart werden kann (§ 7 Abs. 2).</p>
    <div class="knoepfe"><button class="btn haupt" id="hoai-ok">Ins Angebot übernehmen</button><button class="btn" id="hoai-zu">Abbrechen</button></div>`, (dd) => {
    const lesen = () => {
      e.gruppen = [...dd.querySelectorAll(".hoai-gruppe")].map((z) => ({ nr: Number($(".hg-nr", z).value), kosten: alsEuro($(".hg-kosten", z).value) || 0, zone: Number($(".hg-zone", z).value) }));
      e.satz = Number($("#hoai-satz", dd).value); e.umbau = alsEuro($("#hoai-umbau", dd).value) || 0; e.nebenkosten = alsEuro($("#hoai-neben", dd).value) || 0;
      e.lph = [...dd.querySelectorAll(".hoai-lph input:checked")].map((x) => Number(x.value));
      e.lph5_ohne_schlitz = $("#hoai-schlitz", dd).checked;
    };
    const zeigen = () => {
      const erg = hoaiRechnen(e);
      const doppelt = new Set(e.gruppen.map((g) => g.nr)).size < e.gruppen.length;
      $("#hoai-ergebnis", dd).innerHTML = (erg.fehler.length || doppelt ? `<div class="an-fehler">${[...erg.fehler, doppelt ? "Eine Anlagengruppe ist doppelt eingetragen. Anlagen derselben Gruppe zusammenzählen (§ 54 Abs. 1)." : ""].filter(Boolean).map(esc).join("<br>")}</div>` : "") +
        (erg.gruppen.some((g) => g.grund != null) ? `<table class="g-tab"><tr><th>Anlagengruppe</th><th class="z">100 %</th><th class="z">LPH ${esc(hoaiLphText(erg.lph))} (${erg.prozent} %)</th></tr>
        ${erg.gruppen.map((g) => `<tr><td>${g.nr} ${esc(g.name)}<div class="meta">${g.kosten.toLocaleString("de-DE")} € · Zone ${["", "I", "II", "III"][g.zone]}</div></td><td class="z">${g.grund == null ? "–" : eurH(g.grund)}</td><td class="z">${g.grund == null ? "–" : eurH(g.honorar)}</td></tr>`).join("")}
        ${erg.umbau ? `<tr><td colspan="2">Umbauzuschlag ${e.umbau} %</td><td class="z">${eurH(erg.umbau)}</td></tr>` : ""}
        ${erg.neben ? `<tr><td colspan="2">Nebenkosten ${e.nebenkosten} %</td><td class="z">${eurH(erg.neben)}</td></tr>` : ""}
        <tr><td colspan="2"><b>Honorar gesamt</b> <span class="meta">(ohne USt., Kleinunternehmer)</span></td><td class="z"><b>${eurH(erg.gesamt)}</b></td></tr></table>
        <details><summary class="meta">Aufteilung nach Leistungsphasen (für Abschlagsrechnungen)</summary><table class="g-tab">${erg.lph.map((n) => {
          const b = erg.gruppen.reduce((s, g) => s + ((g.phasen.find((p) => p.nr === n) || {}).betrag || 0), 0);
          return `<tr><td>LPH ${n} ${esc(HOAI_LPH[n - 1][1])}</td><td class="z">${n === 5 && e.lph5_ohne_schlitz ? 18 : HOAI_LPH[n - 1][2]} %</td><td class="z">${eurH(b)}</td></tr>`;
        }).join("")}</table></details>` : "");
      $("#hoai-ok", dd).disabled = !!erg.fehler.length || doppelt || !erg.gesamt;
      return erg;
    };
    const gruppenZeichnen = () => { $("#hoai-gruppen", dd).innerHTML = e.gruppen.map(gruppeZeile).join(""); };
    gruppenZeichnen(); zeigen();
    dd.addEventListener("input", () => { lesen(); zeigen(); });
    dd.addEventListener("change", () => { lesen(); zeigen(); });
    dd.addEventListener("click", (ev) => {
      const weg = ev.target.closest(".hg-weg");
      if (weg) { lesen(); e.gruppen.splice(Number(weg.closest(".hoai-gruppe").dataset.i), 1); gruppenZeichnen(); zeigen(); }
    });
    $("#hoai-plus", dd).onclick = () => {
      lesen();
      const frei = HOAI_GRUPPEN.map((g) => g[0]).find((n) => !e.gruppen.some((g) => g.nr === n)) || 1;
      e.gruppen.push({ nr: frei, kosten: "", zone: 2 }); gruppenZeichnen(); zeigen();
      const z = dd.querySelectorAll(".hg-kosten"); z[z.length - 1].focus();
    };
    $("#hoai-zu", dd).onclick = () => dd.remove();
    $("#hoai-ok", dd).onclick = () => { lesen(); const erg = zeigen(); if (erg.fehler.length) return; uebernehmen(hoaiPositionen(e, erg), e); dd.remove(); };
  });
  setTimeout(() => { const k = d.querySelector(".hg-kosten"); if (k && !k.value) k.focus(); }, 50);
  return d;
}
