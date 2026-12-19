// =====================================================================
//  Auftragsmanager – Reiter "Geld": einfache Buchhaltung
//  Einnahmen (Rechnungen) und Ausgaben, getrennt nach zwei Bereichen,
//  Jahresübersicht mit Diagrammen, EÜR-Vorbereitung, CSV-Import/Export.
//  Nutzt Hilfsfunktionen aus app.js ($, esc, api, speichere, dialog, toast, download, csvParse, alsEuro, datum, de, iso).
//  Keine Steuerberatung: Die Zahlen sind eine Übersicht, keine geprüfte Buchführung.
// =====================================================================
"use strict";

// Farben: feste Reihenfolge der Kategorie-Palette (Blau, Orange); Farbe hängt am Bereich, nie am Rang
const BEREICHE = {
  planung: { name: "Planung & Zeichnen", kurz: "Planung", form: "freiberuflich", farbe: "#257de0" },
  training: { name: "Boulder-Training", kurz: "Training", form: "Kleingewerbe", farbe: "#f47230" },
};
const AUSGABE_KAT = ["Software & Lizenzen", "Hardware & Büromaterial", "Fahrtkosten", "Fortbildung & Fachliteratur",
  "Telefon & Internet", "Versicherungen & Beiträge", "Werbung & Website", "Kleidung & Ausrüstung", "Homeoffice-Pauschale", "Sonstiges"];
const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const KU_GRENZE_VORJAHR = 25000, KU_GRENZE_LAUFEND = 100000; // § 19 UStG seit 2025 (Netto-Umsatz, alle Tätigkeiten zusammen)

const G = {
  buchungen: null, jahr: new Date().getFullYear(), bereich: "alle",
  basis: localStorage.getItem("geld_basis") || "rechnung", liste: "einnahme",
};

const eur = (n) => (Number(n) || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const eurRund = (n) => Math.round(Number(n) || 0).toLocaleString("de-DE") + " €";
const zahl = (s) => { if (typeof s === "number") return s; const n = alsEuro(s); return n == null ? 0 : n; };

async function geldLaden() {
  const d = await api("/buchungen");
  G.buchungen = d.buchungen.map((b) => ({ ...b, betrag: Number(b.betrag) || 0, ust: Number(b.ust) || 0 }));
}

// Welches Datum zählt? Rechnungsdatum, Zahlungseingang (EÜR, Zuflussprinzip) oder Leistungsmonat
// (Rechnungen über mehrere Monate werden laut Feld "aufteilung" {"YYYY-MM": Betrag} auf die Monate verteilt)
function stichtag(b, basis = G.basis) {
  if (b._monat) return b._monat + "-15";
  if (basis === "zahlung") return b.status === "bezahlt" ? (b.bezahlt_am || b.datum) : "";
  return b.datum;
}
function aufteilung(b) {
  try { const a = JSON.parse(b.aufteilung || "{}"); return a && typeof a === "object" ? a : {}; } catch { return {}; }
}
function teile(b) {
  const a = Object.entries(aufteilung(b)).filter(([m, v]) => /^\d{4}-\d{2}$/.test(m) && Number(v));
  if (!a.length) return [b];
  return a.map(([m, v]) => ({ ...b, betrag: Number(v), ust: 0, _monat: m }));
}
const zaehlt = (b) => b.status !== "storniert";
function imJahr(liste, jahr, basis = G.basis) {
  const l = basis === "leistung" ? liste.flatMap(teile) : liste;
  return l.filter((b) => zaehlt(b) && String(stichtag(b, basis)).startsWith(String(jahr)));
}
const einmal = (l) => [...new Map(l.map((b) => [b.id, G.buchungen.find((x) => x.id === b.id) || b])).values()];
// Aufteilung als Text: "01.2026: 800,50; 02.2026: 900"
function aufteilungText(b) {
  return Object.entries(aufteilung(b)).map(([m, v]) => `${m.slice(5)}.${m.slice(0, 4)}: ${String(v).replace(".", ",")}`).join("; ");
}
function aufteilungLesen(t) {
  const a = {};
  for (const teil of String(t || "").split(/[;|\n]+/)) {
    const m = teil.match(/(\d{1,2})[.\/-](\d{4})\s*[:=]\s*([\d.,]+)/) || teil.match(/(\d{4})-(\d{2})\s*[:=]\s*([\d.,]+)/);
    if (!m) continue;
    const [j, mo] = m[1].length === 4 ? [m[1], m[2]] : [m[2], m[1]];
    a[`${j}-${String(mo).padStart(2, "0")}`] = Math.round(zahl(m[3]) * 100) / 100;
  }
  return Object.keys(a).length ? JSON.stringify(a) : "";
}
const imBereich = (b) => G.bereich === "alle" || b.bereich === G.bereich;
const summe = (l) => l.reduce((s, b) => s + b.betrag, 0);
const netto = (l) => l.reduce((s, b) => s + b.betrag - b.ust, 0);

// ---------------------------------------------------------------------
//  Hauptansicht
// ---------------------------------------------------------------------
async function geld(el) {
  if (!G.buchungen) {
    el.innerHTML = `<p class="laden">Lade Buchhaltung …</p>`;
    try { await geldLaden(); } catch (e) { el.innerHTML = `<p class="laden">Fehler: ${esc(e.message)}</p>`; return; }
  }
  const alle = G.buchungen;
  const jahre = [...new Set([G.jahr, new Date().getFullYear(), ...alle.map((b) => +String(b.datum).slice(0, 4)).filter(Boolean)])].sort((a, b) => b - a);
  const ein = imJahr(alle, G.jahr).filter((b) => b.art === "einnahme");
  const aus = imJahr(alle, G.jahr).filter((b) => b.art === "ausgabe");
  const einB = ein.filter(imBereich), ausB = aus.filter(imBereich);
  const offen = alle.filter((b) => b.art === "einnahme" && b.status === "offen" && imBereich(b));
  const vorjahrEin = imJahr(alle, G.jahr - 1).filter((b) => b.art === "einnahme" && imBereich(b));

  // Kleinunternehmer: Umsatz aller Tätigkeiten zusammen, nach Rechnungsdatum
  const kuJahr = netto(imJahr(alle, G.jahr, "rechnung").filter((b) => b.art === "einnahme"));
  const kuVorjahr = netto(imJahr(alle, G.jahr - 1, "rechnung").filter((b) => b.art === "einnahme"));

  el.innerHTML = `
    <div class="geld-leiste">
      <select id="g_jahr">${jahre.map((j) => `<option ${j === G.jahr ? "selected" : ""}>${j}</option>`).join("")}</select>
      <div class="segment" id="g_bereich">${[["alle", "Beide Bereiche"], ...Object.entries(BEREICHE).map(([k, v]) => [k, v.kurz])]
        .map(([k, t]) => `<button data-b="${k}" class="${G.bereich === k ? "an" : ""}">${k !== "alle" ? `<i class="punkt" style="background:${BEREICHE[k].farbe}"></i>` : ""}${t}</button>`).join("")}</div>
      <select id="g_basis" title="Welches Datum zählt">
        <option value="rechnung" ${G.basis === "rechnung" ? "selected" : ""}>nach Rechnungsdatum</option>
        <option value="zahlung" ${G.basis === "zahlung" ? "selected" : ""}>nach Zahlungseingang</option>
        <option value="leistung" ${G.basis === "leistung" ? "selected" : ""}>nach Leistungsmonat</option></select>
      <span style="flex:1"></span>
      <button class="btn haupt" id="g_neu_ein">＋ Rechnung</button>
      <button class="btn" id="g_neu_aus">＋ Ausgabe</button>
      <button class="btn" id="g_erechnung" title="XRechnung (.xml) oder ZUGFeRD-PDF eines Lieferanten einlesen">🧾 E-Rechnung einlesen</button>
      <button class="btn" id="g_mehr" title="Import, Export, EÜR">⋯</button>
    </div>

    <div class="kacheln">
      ${kachel(`Einnahmen ${G.jahr}`, eur(summe(einB)), vorjahrEin.length ? vergleich(summe(einB), summe(vorjahrEin), G.jahr - 1) : `${einmal(einB).length} Rechnungen`)}
      ${G.bereich === "alle" ? Object.entries(BEREICHE).map(([k, v]) => kachel(`<i class="punkt" style="background:${v.farbe}"></i>${v.name}`, eur(summe(ein.filter((b) => b.bereich === k))),
        `${einmal(ein.filter((b) => b.bereich === k)).length} Rechnungen · ${v.form}`)).join("") : ""}
      ${kachel("Offene Rechnungen", eur(summe(offen)), offen.length ? `${offen.length} noch nicht bezahlt` : "alles bezahlt", offen.some((b) => ueberfaellig(b)) ? "rot" : "")}
      ${kachel(`Ausgaben ${G.jahr}`, eur(summe(ausB)), `${ausB.length} ${ausB.length === 1 ? "Beleg" : "Belege"}`)}
      ${kachel("Überschuss", eur(summe(einB) - summe(ausB)), "Einnahmen minus Ausgaben")}
    </div>

    ${alle.length ? "" : `<div class="karte bereich" style="margin-bottom:12px"><h3>Noch keine Buchungen</h3>
      <p class="hinweis">Lege Rechnungen mit <b>＋ Rechnung</b> an oder lies eine Liste ein: <b>⋯ → Rechnungen aus CSV einlesen</b>.
      Die Liste kannst du in Excel pflegen; Spalten: Datum; Nummer; Kunde; Beschreibung; Betrag; Bereich; Status; Bezahlt am.</p></div>`}

    <div class="diagramme">
      <div class="karte diagramm breit"><h3>Einnahmen pro Monat ${G.jahr}</h3>${legende()}<div id="g_monate"></div>
        <details><summary class="meta">Als Tabelle</summary>${monatsTabelle(einB)}</details></div>
      <div class="karte diagramm"><h3>Aufgelaufen übers Jahr</h3>
        <div class="legende"><span><i class="linie"></i>${G.jahr}</span>${vorjahrEin.length ? `<span><i class="linie grau"></i>${G.jahr - 1}</span>` : ""}</div>
        <div id="g_kumuliert"></div></div>
      <div class="karte diagramm"><h3>Kleinunternehmer-Grenze</h3>${kuKarte(kuJahr, kuVorjahr)}</div>
      <div class="karte diagramm"><h3>Kunden ${G.jahr}</h3>${G.bereich === "alle" ? legende() : ""}<div id="g_kunden"></div></div>
      ${ausB.length ? `<div class="karte diagramm"><h3>Ausgaben nach Art ${G.jahr}</h3><div id="g_ausgaben"></div></div>` : ""}
    </div>

    <div class="karte" style="margin-top:12px;padding:12px 14px">
      <div class="reihe" style="align-items:center;margin-bottom:6px">
        <div class="segment" id="g_liste">
          <button data-l="einnahme" class="${G.liste === "einnahme" ? "an" : ""}">Rechnungen (${einmal(einB).length})</button>
          <button data-l="ausgabe" class="${G.liste === "ausgabe" ? "an" : ""}">Ausgaben (${ausB.length})</button>
          <button data-l="offen" class="${G.liste === "offen" ? "an" : ""}">Offen (${offen.length})</button>
        </div>
      </div>
      <div id="g_tabelle"></div>
    </div>
    <p class="hinweis" style="margin-top:12px">Übersicht für dich, keine Steuerberatung. Beträge sind Rechnungsbeträge (bei Kleinunternehmern ohne Umsatzsteuer).
      Stornierte Rechnungen zählen nicht mit.</p>
    <div id="g_tip" class="g-tip" hidden></div>`;

  $("#g_jahr").onchange = (e) => { G.jahr = +e.target.value; geld(el); };
  $("#g_basis").onchange = (e) => { G.basis = e.target.value; localStorage.setItem("geld_basis", G.basis); geld(el); };
  document.querySelectorAll("#g_bereich button").forEach((b) => b.onclick = () => { G.bereich = b.dataset.b; geld(el); });
  document.querySelectorAll("#g_liste button").forEach((b) => b.onclick = () => { G.liste = b.dataset.l; geld(el); });
  $("#g_neu_ein").onclick = () => buchungDialog({ art: "einnahme", bereich: G.bereich === "alle" ? "planung" : G.bereich }, el);
  $("#g_neu_aus").onclick = () => buchungDialog({ art: "ausgabe", bereich: G.bereich === "alle" ? "planung" : G.bereich }, el);
  $("#g_mehr").onclick = (e) => geldMenue(e, el);
  $("#g_erechnung").onclick = () => eRechnungWaehlen(el);

  monatsDiagramm($("#g_monate"), einB);
  kumuliertDiagramm($("#g_kumuliert"), einB, vorjahrEin);
  balken($("#g_kunden"), gruppiere(einB, (b) => b.partner || "(ohne Namen)"), 10);
  if (ausB.length) balken($("#g_ausgaben"), gruppiere(ausB, (b) => b.kategorie || "Sonstiges"), 10, "#6b7785");
  tabelle($("#g_tabelle"), G.liste === "offen" ? offen : G.liste === "ausgabe" ? ausB : einB, el);
}

function kachel(titel, wert, unter, klasse = "") {
  return `<div class="kachel ${klasse}" style="cursor:default"><span>${titel}</span><b>${wert}</b><span>${unter}</span></div>`;
}
function vergleich(jetzt, vorher, jahr) {
  if (!vorher) return "";
  const p = Math.round(100 * (jetzt - vorher) / vorher);
  return `${p >= 0 ? "+" : ""}${p} % gegenüber ${jahr}`;
}
function legende() {
  const b = G.bereich === "alle" ? Object.values(BEREICHE) : [BEREICHE[G.bereich]];
  return `<div class="legende">${b.map((x) => `<span><i class="punkt" style="background:${x.farbe}"></i>${x.name}</span>`).join("")}</div>`;
}
function ueberfaellig(b) {
  const d = datum(b.datum);
  return b.status === "offen" && d && (Date.now() - d) / 864e5 > 30;
}
function gruppiere(liste, schluessel) {
  const m = new Map();
  for (const b of liste) {
    const k = schluessel(b);
    if (!m.has(k)) m.set(k, { name: k, summe: 0, teile: {}, n: 0 });
    const e = m.get(k); e.summe += b.betrag; e.n++; e.teile[b.bereich] = (e.teile[b.bereich] || 0) + b.betrag;
  }
  return [...m.values()].sort((a, b) => b.summe - a.summe);
}
function monatsWerte(liste) {
  const w = MONATE.map(() => ({ planung: 0, training: 0 }));
  for (const b of liste) {
    const m = +String(stichtag(b)).slice(5, 7) - 1;
    if (m >= 0 && m < 12) w[m][b.bereich] = (w[m][b.bereich] || 0) + b.betrag;
  }
  return w;
}
function monatsTabelle(liste) {
  const w = monatsWerte(liste), ber = G.bereich === "alle" ? Object.keys(BEREICHE) : [G.bereich];
  return `<table class="g-tab"><tr><th>Monat</th>${ber.map((k) => `<th class="z">${BEREICHE[k].kurz}</th>`).join("")}<th class="z">Summe</th></tr>
    ${w.map((m, i) => `<tr><td>${MONATE[i]}</td>${ber.map((k) => `<td class="z">${eur(m[k])}</td>`).join("")}<td class="z">${eur(ber.reduce((s, k) => s + m[k], 0))}</td></tr>`).join("")}</table>`;
}

// ---------------------------------------------------------------------
//  Diagramme (SVG, ohne Bibliothek)
// ---------------------------------------------------------------------
function achse(max) {
  // "schöne" Schritte für die y-Achse
  if (max <= 0) return { max: 1000, schritte: [0, 500, 1000] };
  const roh = max / 4, p = 10 ** Math.floor(Math.log10(roh));
  const s = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= roh);
  const top = Math.ceil(max / s) * s;
  const schritte = []; for (let v = 0; v <= top + 1e-9; v += s) schritte.push(v);
  return { max: top, schritte };
}
const kurzEuro = (v) => v >= 1000 ? (v / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " T€" : Math.round(v) + " €";

function tip(e, html) {
  const t = $("#g_tip"); if (!t) return;
  if (!html) { t.hidden = true; return; }
  t.innerHTML = html; t.hidden = false;
  const x = Math.min(e.clientX + 14, window.innerWidth - t.offsetWidth - 8);
  t.style.left = x + "px"; t.style.top = Math.max(8, e.clientY - t.offsetHeight - 10) + "px";
}
function tipBinden(svg, texte) {
  svg.querySelectorAll("[data-tip]").forEach((r) => {
    const zeig = (e) => tip(e, texte[+r.dataset.tip]);
    r.addEventListener("pointermove", zeig); r.addEventListener("pointerdown", zeig);
    r.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && tip(e, ""));
  });
}

function monatsDiagramm(el, liste) {
  const w = monatsWerte(liste), ber = G.bereich === "alle" ? Object.keys(BEREICHE) : [G.bereich];
  const summen = w.map((m) => ber.reduce((s, k) => s + m[k], 0));
  const { max, schritte } = achse(Math.max(...summen));
  const B = Math.max(320, el.clientWidth || 640), H = 240, l = 46, r = 8, o = 10, u = 24, pw = B - l - r, ph = H - o - u, sp = pw / 12, bw = Math.min(34, sp * 0.62);
  const y = (v) => o + ph - (v / max) * ph;
  let s = schritte.map((v) => `<line x1="${l}" x2="${B - r}" y1="${y(v)}" y2="${y(v)}" class="gitter"/><text x="${l - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${kurzEuro(v)}</text>`).join("");
  const texte = [];
  w.forEach((m, i) => {
    const x = l + i * sp + (sp - bw) / 2;
    let unten = 0;
    const teile = ber.filter((k) => m[k] > 0);
    teile.forEach((k, j) => {
      const h = (m[k] / max) * ph, yy = y(unten + m[k]);
      const oben = j === teile.length - 1;
      // 2px Lücke zwischen gestapelten Teilen, abgerundetes Ende nur oben
      const hh = Math.max(0, h - (j > 0 ? 2 : 0));
      s += oben ? `<path d="${balkenPfad(x, yy, bw, hh, 4)}" fill="${BEREICHE[k].farbe}"/>` : `<rect x="${x}" y="${yy}" width="${bw}" height="${hh}" fill="${BEREICHE[k].farbe}"/>`;
      unten += m[k];
    });
    texte.push(`<b>${MONATE[i]} ${G.jahr}</b>${ber.map((k) => `<div><i class="punkt" style="background:${BEREICHE[k].farbe}"></i>${BEREICHE[k].kurz}: ${eur(m[k])}</div>`).join("")}${ber.length > 1 ? `<div><b>Summe: ${eur(summen[i])}</b></div>` : ""}`);
    s += `<rect x="${l + i * sp}" y="${o}" width="${sp}" height="${ph}" fill="transparent" data-tip="${i}"/>`;
    s += `<text x="${l + i * sp + sp / 2}" y="${H - 6}" class="ax" text-anchor="middle">${MONATE[i]}</text>`;
  });
  s += `<line x1="${l}" x2="${B - r}" y1="${y(0)}" y2="${y(0)}" class="basis"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${B} ${H}" class="g-svg" role="img" aria-label="Einnahmen pro Monat">${s}</svg>`;
  tipBinden(el.firstChild, texte);
}
function balkenPfad(x, y, w, h, r) {
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function kumuliertDiagramm(el, liste, vorjahr) {
  const kum = (l) => { const w = monatsWerte(l); let s = 0; return w.map((m) => (s += m.planung + m.training)); };
  const a = kum(liste), v = vorjahr.length ? kum(vorjahr) : null;
  const jetzt = new Date(), bisMonat = G.jahr === jetzt.getFullYear() ? jetzt.getMonth() : 11;
  const a2 = G.jahr > jetzt.getFullYear() ? [] : a.slice(0, bisMonat + 1);
  const { max, schritte } = achse(Math.max(...a2, ...(v || [0]), 1));
  const B = Math.max(300, el.clientWidth || 420), H = 220, l = 46, r = 12, o = 10, u = 24, pw = B - l - r, ph = H - o - u;
  const x = (i) => l + (i / 11) * pw, y = (val) => o + ph - (val / max) * ph;
  let s = schritte.map((val) => `<line x1="${l}" x2="${B - r}" y1="${y(val)}" y2="${y(val)}" class="gitter"/><text x="${l - 6}" y="${y(val) + 4}" class="ax" text-anchor="end">${kurzEuro(val)}</text>`).join("");
  [0, 3, 6, 9, 11].forEach((i) => s += `<text x="${x(i)}" y="${H - 6}" class="ax" text-anchor="middle">${MONATE[i]}</text>`);
  if (v) s += `<polyline points="${v.map((val, i) => `${x(i)},${y(val)}`).join(" ")}" class="kurve grau"/>`;
  if (a2.length) {
    s += `<polyline points="${a2.map((val, i) => `${x(i)},${y(val)}`).join(" ")}" class="kurve"/>`;
    const i = a2.length - 1;
    s += `<circle cx="${x(i)}" cy="${y(a2[i])}" r="4.5" class="kpunkt"/>`;
    s += `<text x="${Math.min(x(i), B - r - 4)}" y="${Math.max(o + 10, y(a2[i]) - 10)}" class="wert" text-anchor="${i > 8 ? "end" : "middle"}">${eurRund(a2[i])}</text>`;
  }
  const texte = MONATE.map((m, i) => `<b>bis Ende ${m}</b><div>${G.jahr}: ${i < a2.length ? eur(a2[i]) : "–"}</div>${v ? `<div>${G.jahr - 1}: ${eur(v[i])}</div>` : ""}`);
  MONATE.forEach((m, i) => s += `<rect x="${x(i) - pw / 22}" y="${o}" width="${pw / 11}" height="${ph}" fill="transparent" data-tip="${i}"/>`);
  el.innerHTML = `<svg viewBox="0 0 ${B} ${H}" class="g-svg" role="img" aria-label="Aufgelaufene Einnahmen">${s}</svg>`;
  tipBinden(el.firstChild, texte);
}

function balken(el, gruppen, n, farbe) {
  if (!gruppen.length) { el.innerHTML = `<p class="meta">Noch keine Daten.</p>`; return; }
  let liste = gruppen.slice(0, n);
  if (gruppen.length > n) {
    const rest = gruppen.slice(n);
    liste.push({ name: `${rest.length} weitere`, summe: summe(rest.map((g) => ({ betrag: g.summe }))), teile: {}, n: rest.reduce((s, g) => s + g.n, 0), rest: true });
  }
  const max = Math.max(...liste.map((g) => g.summe), 1);
  el.innerHTML = `<div class="hbalken">${liste.map((g) => {
    const teile = farbe || g.rest ? [[farbe || "#9aa5b1", g.summe]] : Object.keys(BEREICHE).filter((k) => g.teile[k]).map((k) => [BEREICHE[k].farbe, g.teile[k]]);
    return `<div class="hzeile" title="${esc(g.name)}: ${eur(g.summe)} (${g.n} ${g.n === 1 ? "Beleg" : "Belege"})">
      <div class="hname">${esc(g.name)}</div>
      <div class="hspur"><div class="hfuell" style="width:${(100 * g.summe / max).toFixed(1)}%">${teile.map(([f, v]) => `<span style="background:${f};flex:${v}"></span>`).join("")}</div></div>
      <div class="hwert">${eurRund(g.summe)}</div></div>`;
  }).join("")}</div>`;
}

function kuKarte(jahr, vorjahr) {
  const aktuell = G.jahr === new Date().getFullYear();
  const p = Math.min(100, 100 * jahr / KU_GRENZE_VORJAHR);
  const status = jahr > KU_GRENZE_LAUFEND ? ["rot", "Über 100.000 €: ab dem Umsatz, der die Grenze überschreitet, gilt die Kleinunternehmerregelung nicht mehr."]
    : jahr > KU_GRENZE_VORJAHR ? ["rot", `Über 25.000 €: Für ${G.jahr + 1} wärst du kein Kleinunternehmer mehr (Umsatzsteuer ausweisen). Bitte mit Steuerberatung klären.`]
    : jahr > 0.8 * KU_GRENZE_VORJAHR ? ["gelb", `Achtung, nah an 25.000 €. Noch ${eur(KU_GRENZE_VORJAHR - jahr)} Luft für ${G.jahr + 1}.`]
    : ["gruen", `Noch ${eur(KU_GRENZE_VORJAHR - jahr)} bis 25.000 €.`];
  return `<div class="ku">
    <div class="ku-zahl"><b>${eur(jahr)}</b> <span class="meta">Umsatz ${G.jahr}, beide Bereiche zusammen</span></div>
    <div class="ku-spur"><div class="ku-fuell ${status[0]}" style="width:${p.toFixed(1)}%"></div><div class="ku-marke" style="left:80%"></div></div>
    <div class="ku-skala"><span>0 €</span><span>20.000 €</span><span>25.000 €</span></div>
    <p class="ku-text ${status[0]}">${status[0] === "gruen" ? "✓" : "⚠"} ${status[1]}</p>
    ${vorjahr ? `<p class="meta">${G.jahr - 1}: ${eur(vorjahr)}</p>` : ""}
    <p class="meta">Regel seit 2025: Vorjahr höchstens 25.000 €, laufendes Jahr höchstens 100.000 € (netto). Gewerbe und freiberufliche Tätigkeit zählen zusammen.${aktuell ? "" : ""}</p>
  </div>`;
}

// Beleg, der in der App liegt (Rechnungs-PDF aus Projekte oder eingelesene E-Rechnung)
const belegLink = (b) => /^\/api\/(vorgang|e-rechnung|beleg)\//.test(String(b.beleg || ""));
const belegSymbol = (u) => /e-rechnung/.test(u) ? "🧾 E-Rechnung" : /\/api\/beleg\//.test(u) ? "📎 Beleg" : "📄 PDF";

// ---------------------------------------------------------------------
//  Belegfoto: Foto mit der Handy-Kamera oder PDF an eine Buchung hängen (Server: src/belege.js).
//  Fotos werden vorher verkleinert (lange Seite 1800 px, JPEG), damit sie schnell hochladen.
// ---------------------------------------------------------------------
async function belegVorbereiten(datei) {
  if (datei.type === "application/pdf") {
    if (datei.size > 1400000) throw new Error("Das PDF ist zu groß (höchstens 1,4 MB).");
    return { name: datei.name, base64: await alsBase64(datei) };
  }
  if (!/^image\//.test(datei.type)) throw new Error("Als Beleg gehen Fotos oder PDF.");
  let bild;
  try { bild = await createImageBitmap(datei); } catch (e) { throw new Error("Dieses Bildformat kann der Browser nicht lesen (z. B. HEIC). Bitte als JPEG aufnehmen oder ein Bildschirmfoto nehmen."); }
  const f = Math.min(1, 1800 / Math.max(bild.width, bild.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
  c.getContext("2d").drawImage(bild, 0, 0, c.width, c.height);
  let blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.82));
  if (blob && blob.size > 1400000) blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.6));
  if (!blob) throw new Error("Das Foto ließ sich nicht verkleinern.");
  return { name: (datei.name || "Beleg").replace(/\.[^.]+$/, "") + ".jpg", base64: await alsBase64(blob) };
}
async function belegHochladen(datei, buchungId) {
  const v = await belegVorbereiten(datei);
  return api("/belege", "POST", { ...v, buchung_id: buchungId || "" });
}

// ---------------------------------------------------------------------
//  E-Rechnung einlesen (XRechnung/ZUGFeRD, Pflicht zum Empfang seit 2025). Server: src/e-rechnung.js
// ---------------------------------------------------------------------
function eRechnungWaehlen(haupt) {
  const i = document.createElement("input");
  i.type = "file"; i.accept = ".xml,.pdf,application/xml,text/xml,application/pdf";
  i.onchange = () => { if (i.files[0]) eRechnungLesen(i.files[0], haupt); };
  i.click();
}
const alsBase64 = (datei) => new Promise((ok, fehler) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || "");
  r.onerror = () => fehler(new Error("Datei nicht lesbar"));
  r.readAsDataURL(datei);
});
async function eRechnungLesen(datei, haupt) {
  if (datei.size > 1400000) return toast("Die Datei ist zu groß (höchstens 1,4 MB). Bei ZUGFeRD-PDFs geht auch die XML-Datei allein.", 6000);
  const warte = dialog(`<h2>E-Rechnung wird gelesen …</h2><p class="meta">${esc(datei.name)}</p>`);
  let base64, d;
  try {
    base64 = await alsBase64(datei);
    d = await api("/e-rechnung/lesen", "POST", { name: datei.name, base64 });
  } catch (e) {
    warte.remove();
    return dialog(`<h2>Das hat nicht geklappt</h2><p>${esc(e.message)}</p>
      <p class="hinweis">Lesen kann die App XRechnung (.xml, beide Formen UBL und CII) und ZUGFeRD/Factur-X (PDF mit eingebetteter XML). Ein normales PDF ohne XML bitte mit <b>＋ Ausgabe</b> von Hand erfassen.</p>
      <div class="knoepfe"><button class="btn haupt" id="zu">Schließen</button></div>`);
  }
  warte.remove();
  const r = d.rechnung;
  const betrag = (r.zahlbetrag || r.brutto) * (r.vorzeichen || 1);
  const kat = /software|lizenz|abo|cloud/i.test(JSON.stringify(r.positionen)) ? "Software & Lizenzen" : /telefon|mobil|internet|dsl/i.test(JSON.stringify(r.positionen)) ? "Telefon & Internet" : "Sonstiges";
  dialog(`<h2>${esc(r.art)} ${esc(r.nummer)}</h2>
    <p class="meta">${esc(r.quelle)} · ${esc(datei.name)}</p>
    ${d.doppelt ? `<div class="an-fehler">Diese Rechnung ist schon gebucht (am ${de(datum(d.doppelt.datum))}). Ein zweites Mal geht nicht.</div>` : ""}
    ${r.pruefung.length ? `<div class="an-fehler">⚠ ${r.pruefung.map(esc).join("<br>⚠ ")}</div>` : ""}
    <table class="g-tab">
      <tr><td>Von</td><td><b>${esc(r.lieferant.name)}</b><div class="meta">${esc([r.lieferant.strasse, r.lieferant.ort].filter(Boolean).join(", "))}${r.lieferant.ustid ? " · USt-IdNr. " + esc(r.lieferant.ustid) : ""}</div></td></tr>
      <tr><td>Datum</td><td>${de(datum(r.datum))}${r.faellig ? ` · zahlbar bis <b>${de(datum(r.faellig))}</b>` : ""}</td></tr>
      ${r.positionen.slice(0, 6).map((p) => `<tr><td class="meta">${String(p.menge).replace(".", ",")} ${esc(p.einheit)}</td><td>${esc(p.text)} <span class="meta">${eur(p.netto)}</span></td></tr>`).join("")}
      ${r.positionen.length > 6 ? `<tr><td></td><td class="meta">… und ${r.positionen.length - 6} weitere Positionen</td></tr>` : ""}
      <tr><td>Netto</td><td>${eur(r.netto)}</td></tr>
      <tr><td>Umsatzsteuer</td><td>${eur(r.ust)}</td></tr>
      <tr><td><b>${r.vorzeichen < 0 ? "Gutschrift" : "Zu zahlen"}</b></td><td><b>${eur(Math.abs(betrag))}</b></td></tr>
      ${r.iban ? `<tr><td>Konto</td><td>${esc(r.iban)}${r.verwendungszweck ? `<div class="meta">Verwendungszweck: ${esc(r.verwendungszweck)}</div>` : ""}</td></tr>` : ""}
    </table>
    ${d.doppelt ? "" : `<div class="reihe">
      <div class="feld"><label>Bereich</label><select id="er_bereich">${Object.entries(BEREICHE).map(([k, v]) => `<option value="${k}" ${k === (G.bereich === "training" ? "training" : "planung") ? "selected" : ""}>${v.name}</option>`).join("")}</select></div>
      <div class="feld"><label>Art der Ausgabe</label><select id="er_kat">${AUSGABE_KAT.map((k) => `<option ${k === kat ? "selected" : ""}>${k}</option>`).join("")}</select></div>
    </div>
    <div class="reihe">
      <div class="feld"><label>Bezahlt am (leer = Rechnungsdatum)</label><input type="date" id="er_bezahlt"></div>
      <div class="feld"><label>Wofür</label><input id="er_wofuer" value="${esc(r.positionen.map((p) => p.text).filter(Boolean).slice(0, 2).join("; ").slice(0, 120))}"></div>
    </div>
    <p class="hinweis">Gebucht wird der Bruttobetrag (als Kleinunternehmer ziehst du keine Vorsteuer ab). Die Originaldatei bleibt in der App gespeichert, so wie es die Aufbewahrungspflicht verlangt.</p>`}
    <div class="knoepfe">${d.doppelt ? "" : `<button class="btn haupt" id="ok">Als Ausgabe buchen</button>`}<button class="btn" id="zu">${d.doppelt ? "Schließen" : "Abbrechen"}</button></div>`, (dd) => {
    const ok = $("#ok", dd);
    if (ok) ok.onclick = async () => {
      ok.disabled = true; ok.textContent = "Buche …";
      try {
        await speichere("/e-rechnung/buchen", "POST", { name: datei.name, base64, bereich: $("#er_bereich", dd).value, kategorie: $("#er_kat", dd).value,
          bezahlt_am: $("#er_bezahlt", dd).value, beschreibung: $("#er_wofuer", dd).value.trim() });
        dd.remove(); toast(`Ausgabe ${eur(betrag)} von ${r.lieferant.name} gebucht`);
        G.liste = "ausgabe"; await geldLaden(); geld(haupt);
      } catch (e) { ok.disabled = false; ok.textContent = "Als Ausgabe buchen"; }
    };
  });
}

// ---------------------------------------------------------------------
//  Liste
// ---------------------------------------------------------------------
function tabelle(el, liste, haupt) {
  const l = einmal(liste).sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
  if (!l.length) { el.innerHTML = `<p class="meta">Keine Einträge.</p>`; return; }
  el.innerHTML = `<div class="g-liste">${l.map((b) => `
    <div class="g-zeile ${b.status === "storniert" ? "erledigt" : ""}" data-id="${esc(b.id)}">
      <i class="streifen" style="background:${(BEREICHE[b.bereich] || {}).farbe || "#999"}"></i>
      <div class="g-haupt"><div class="t">${esc(b.partner || "(ohne Namen)")}</div>
        <div class="meta">${de(datum(b.datum))}${b.nummer ? " · Nr. " + esc(b.nummer) : ""}${b.beschreibung ? " · " + esc(b.beschreibung) : ""}${b.kategorie ? " · " + esc(b.kategorie) : ""}
          ${belegLink(b) ? `<a class="g-beleg" href="${esc(b.beleg)}" target="_blank" rel="noopener" title="Beleg öffnen">${belegSymbol(b.beleg)}</a>` : ""}</div></div>
      <div class="g-rechts"><div class="betrag">${eur(b.betrag)}</div>
        ${b.art === "einnahme" ? (b.status === "offen"
          ? `<button class="chip ${ueberfaellig(b) ? "rot" : "blau"} g-bezahlt" data-id="${esc(b.id)}" title="Als bezahlt markieren">offen · bezahlt?</button>`
          : `<span class="chip ${b.status === "bezahlt" ? "gruen" : ""}">${esc(b.status)}${b.bezahlt_am ? " " + de(datum(b.bezahlt_am)) : ""}</span>`) : ""}</div>
    </div>`).join("")}</div>`;
  el.onclick = async (e) => {
    if (e.target.closest(".g-beleg")) return; // Link zum Beleg öffnet sich selbst
    const bz = e.target.closest(".g-bezahlt");
    if (bz) {
      e.stopPropagation();
      const b = G.buchungen.find((x) => x.id === bz.dataset.id);
      b.status = "bezahlt"; b.bezahlt_am = iso(heute());
      await speichere("/buchung/" + encodeURIComponent(b.id), "PUT", { status: b.status, bezahlt_am: b.bezahlt_am });
      toast("Als bezahlt markiert (heute). Datum lässt sich in der Rechnung ändern.");
      return geld(haupt);
    }
    const z = e.target.closest(".g-zeile");
    if (z) buchungDialog(G.buchungen.find((x) => x.id === z.dataset.id), haupt);
  };
}

// ---------------------------------------------------------------------
//  Anlegen / Bearbeiten
// ---------------------------------------------------------------------
function buchungDialog(b, haupt) {
  const neu = !b.id, ein = b.art === "einnahme";
  const partner = [...new Set(G.buchungen.filter((x) => x.art === b.art).map((x) => x.partner).filter(Boolean))].sort();
  const naechsteNr = () => {
    const nr = G.buchungen.filter((x) => x.art === "einnahme" && x.bereich === $("#b_bereich", d).value).map((x) => x.nummer).filter(Boolean).sort().pop() || "";
    const m = nr.match(/^(.*?)(\d+)$/);
    return m ? m[1] + String(+m[2] + 1).padStart(m[2].length, "0") : "";
  };
  const d = dialog(`<h2>${neu ? (ein ? "Neue Rechnung" : "Neue Ausgabe") : (ein ? "Rechnung" : "Ausgabe")}</h2>
    <div class="reihe">
      <div class="feld"><label>Bereich</label><select id="b_bereich">${Object.entries(BEREICHE).map(([k, v]) => `<option value="${k}" ${k === b.bereich ? "selected" : ""}>${v.name} (${v.form})</option>`).join("")}</select></div>
      <div class="feld"><label>${ein ? "Rechnungsdatum" : "Datum"}</label><input type="date" id="b_datum" value="${esc(b.datum || iso(heute()))}"></div>
    </div>
    <div class="reihe">
      <div class="feld"><label>${ein ? "Kunde" : "Lieferant / Händler"}</label><input id="b_partner" value="${esc(b.partner || "")}" list="b_partner_l">
        <datalist id="b_partner_l">${partner.map((p) => `<option value="${esc(p)}">`).join("")}</datalist></div>
      <div class="feld"><label>${ein ? "Rechnungsnummer" : "Belegnummer (optional)"}</label><input id="b_nummer" value="${esc(b.nummer || "")}"></div>
    </div>
    <div class="feld"><label>${ein ? "Leistung" : "Wofür"}</label><input id="b_beschreibung" value="${esc(b.beschreibung || "")}"></div>
    ${ein ? "" : `<div class="feld"><label>Art der Ausgabe</label><select id="b_kategorie">${AUSGABE_KAT.map((k) => `<option ${k === b.kategorie ? "selected" : ""}>${k}</option>`).join("")}</select></div>`}
    <div class="reihe">
      <div class="feld"><label>Betrag (€, wie auf der Rechnung)</label><input id="b_betrag" inputmode="decimal" value="${b.betrag ? String(b.betrag).replace(".", ",") : ""}" placeholder="z. B. 450,00"></div>
      <div class="feld"><label>darin Umsatzsteuer (€)</label><input id="b_ust" inputmode="decimal" value="${b.ust ? String(b.ust).replace(".", ",") : ""}" placeholder="${ein ? "0 bei Kleinunternehmer" : "laut Beleg, sonst leer"}"></div>
    </div>
    ${ein ? `<div class="reihe">
      <div class="feld"><label>Status</label><select id="b_status">${["offen", "bezahlt", "storniert"].map((s) => `<option ${s === (b.status || "offen") ? "selected" : ""}>${s}</option>`).join("")}</select></div>
      <div class="feld"><label>Bezahlt am</label><input type="date" id="b_bezahlt" value="${esc(b.bezahlt_am || "")}"></div>
    </div>` : `<div class="feld"><label>Bezahlt am (leer = Belegdatum)</label><input type="date" id="b_bezahlt" value="${esc(b.bezahlt_am || "")}"></div>`}
    ${ein ? `<div class="feld"><label>Aufteilung auf Leistungsmonate (optional, für Rechnungen über mehrere Monate)</label>
      <input id="b_aufteilung" value="${esc(aufteilungText(b))}" placeholder="z. B. 01.2026: 900; 02.2026: 850,50; 03.2026: 920">
      <div class="meta" id="b_auft_info"></div></div>` : ""}
    <div class="feld"><label>Beleg</label>
      <div class="b-beleg-zeile">${belegLink(b) ? `<a class="btn klein" id="b_beleg_link" href="${esc(b.beleg)}" target="_blank" rel="noopener">${/e-rechnung/.test(b.beleg) ? "🧾 E-Rechnung ansehen (Original ist gespeichert)" : "📄 Beleg öffnen"}</a><input type="hidden" id="b_beleg" value="${esc(b.beleg)}">`
        : `<input id="b_beleg" value="${esc(b.beleg || "")}" placeholder="Dateiname (optional) oder Foto anhängen">`}
        <label class="btn klein b-foto">📷 ${belegLink(b) ? "Weiteren Beleg" : "Foto / PDF anhängen"}<input type="file" id="b_foto" accept="image/*,application/pdf" hidden></label></div>
      <div class="b-belege meta" id="b_belege"></div></div>
    <div class="feld"><label>Notiz</label><textarea id="b_notiz" style="min-height:60px">${esc(b.notiz || "")}</textarea></div>
    <div class="knoepfe"><button class="btn haupt" id="ok">Speichern</button><button class="btn" id="zu">Abbrechen</button>
      ${neu ? "" : `<span style="flex:1"></span><button class="btn" id="loeschen" style="color:var(--rot)">Löschen</button>`}</div>`, (dd) => {
    const neueBelege = []; // im Dialog hochgeladen, bevor die Buchung eine ID hat
    const belegeZeigen = async () => {
      if (!b.id) return;
      try {
        const l = (await api("/belege/buchung/" + encodeURIComponent(b.id))).belege || [];
        $("#b_belege", dd).innerHTML = l.length > 1 || (l.length && l[0].url !== b.beleg) ? "Alle Belege: " + l.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(" · ") : "";
      } catch (e) { /* ohne Liste geht es auch */ }
    };
    belegeZeigen();
    $("#b_foto", dd).onchange = async (ev) => {
      const datei = ev.target.files[0]; ev.target.value = "";
      if (!datei) return;
      const lab = $(".b-foto", dd); const alt = lab.firstChild.textContent;
      lab.firstChild.textContent = "Lade hoch … ";
      try {
        const r = await belegHochladen(datei, b.id);
        if (!b.id) neueBelege.push(r.id);
        const feld = $("#b_beleg", dd);
        if (!belegLink({ beleg: feld.value })) {
          feld.outerHTML = `<a class="btn klein" id="b_beleg_link" href="${esc(r.url)}" target="_blank" rel="noopener">📎 ${esc(r.name)}</a><input type="hidden" id="b_beleg" value="${esc(r.url)}">`;
          if (b.id) b.beleg = r.url;
        }
        toast("Beleg gespeichert");
        lab.firstChild.textContent = "📷 Weiteren Beleg";
        belegeZeigen();
      } catch (e) { lab.firstChild.textContent = alt; if (!e.gemeldet) toast(e.message || "Hochladen fehlgeschlagen", 6000); }
    };
    $("#ok", dd).onclick = async () => {
      const n = {
        art: b.art, bereich: $("#b_bereich", dd).value, datum: $("#b_datum", dd).value, partner: $("#b_partner", dd).value.trim(),
        nummer: $("#b_nummer", dd).value.trim(), beschreibung: $("#b_beschreibung", dd).value.trim(),
        kategorie: ein ? "" : $("#b_kategorie", dd).value, betrag: zahl($("#b_betrag", dd).value), ust: zahl($("#b_ust", dd).value),
        status: ein ? $("#b_status", dd).value : "bezahlt", bezahlt_am: $("#b_bezahlt", dd).value,
        beleg: $("#b_beleg", dd).value.trim(), notiz: $("#b_notiz", dd).value.trim(),
        aufteilung: ein ? aufteilungLesen($("#b_aufteilung", dd).value) : "",
      };
      if (n.aufteilung) {
        const s = Object.values(JSON.parse(n.aufteilung)).reduce((a, v) => a + v, 0);
        if (Math.abs(s - n.betrag) > 0.05) return toast(`Die Monate ergeben ${eur(s)}, die Rechnung ${eur(n.betrag)}. Bitte angleichen.`, 5000);
      }
      if (!n.datum) return toast("Bitte ein Datum eingeben");
      if (!n.betrag) return toast("Bitte einen Betrag eingeben");
      if (ein && n.status === "bezahlt" && !n.bezahlt_am) n.bezahlt_am = n.datum;
      const r = await speichere(neu ? "/buchungen" : "/buchung/" + encodeURIComponent(b.id), neu ? "POST" : "PUT", neu ? { buchungen: [n] } : n);
      if (neu) G.buchungen.push({ ...n, id: r.ids[0] }); else Object.assign(b, n);
      if (neu && r.ids && r.ids[0]) for (const bid of neueBelege) await speichere(`/beleg/${encodeURIComponent(bid)}/zuordnen`, "POST", { buchung_id: r.ids[0] }).catch(() => {});
      dd.remove(); toast("Gespeichert"); geld(haupt);
    };
    const lo = $("#loeschen", dd);
    if (lo) lo.onclick = async () => {
      if (lo.dataset.sicher !== "1") { lo.dataset.sicher = "1"; lo.textContent = "Wirklich löschen?"; return; }
      await speichere("/buchung/" + encodeURIComponent(b.id), "DELETE");
      G.buchungen = G.buchungen.filter((x) => x.id !== b.id);
      dd.remove(); toast("Gelöscht"); geld(haupt);
    };
  });
  if (neu && ein) { const nr = naechsteNr(); if (nr) $("#b_nummer", d).value = nr; $("#b_bereich", d).onchange = () => { $("#b_nummer", d).value = naechsteNr(); }; }
}

// ---------------------------------------------------------------------
//  Menü: Import, Export, EÜR
// ---------------------------------------------------------------------
function geldMenue(ev, haupt) {
  ev.stopPropagation();
  const alt = $(".menue"); if (alt) return alt.remove();
  const m = document.createElement("div");
  m.className = "menue";
  const punkte = [
    ["Rechnungen/Ausgaben aus CSV einlesen", () => { const i = document.createElement("input"); i.type = "file"; i.accept = ".csv,text/csv"; i.onchange = () => geldImport(i.files[0], haupt); i.click(); }],
    [`Alle Buchungen ${G.jahr} als Excel (CSV)`, geldExport],
    [`Fahrtkosten & Homeoffice ${G.jahr} berechnen`, () => fahrten(haupt)],
    [`EÜR-Übersicht ${G.jahr} (je Bereich)`, eur_uebersicht],
    ["Verfahrensdokumentation (GoBD) erstellen", () => oeffnen("/api/gobd/verfahrensdoku")],
    ["Neu laden", async () => { G.buchungen = null; geld(haupt); }],
  ];
  m.innerHTML = punkte.map(([t], i) => `<button data-i="${i}">${t}</button>`).join("");
  m.onclick = (e) => { const b = e.target.closest("button"); if (b) { m.remove(); punkte[+b.dataset.i][1](); } };
  document.body.appendChild(m);
  setTimeout(() => document.addEventListener("click", function weg(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("click", weg); } }), 0);
}

const SPALTEN = [["art", "Art"], ["bereich", "Bereich"], ["datum", "Datum"], ["nummer", "Nummer"], ["partner", "Kunde/Lieferant"],
  ["beschreibung", "Beschreibung"], ["kategorie", "Kategorie"], ["betrag", "Betrag"], ["ust", "USt"], ["status", "Status"],
  ["bezahlt_am", "Bezahlt am"], ["beleg", "Beleg"], ["notiz", "Notiz"], ["aufteilung", "Aufteilung"]];

function geldExport() {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const l = G.buchungen.filter((b) => String(b.datum).startsWith(String(G.jahr)) || String(b.bezahlt_am).startsWith(String(G.jahr)))
    .sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
  const wert = (b, k) => k === "betrag" || k === "ust" ? String(b[k] || 0).replace(".", ",")
    : k === "bereich" ? (BEREICHE[b[k]] || {}).kurz || b[k] : k === "art" ? (b[k] === "ausgabe" ? "Ausgabe" : "Einnahme")
    : k === "datum" || k === "bezahlt_am" ? de(datum(b[k])) : k === "aufteilung" ? aufteilungText(b) : b[k];
  download(`buchhaltung-${G.jahr}.csv`, "﻿" + SPALTEN.map((s) => s[1]).join(";") + "\n" + l.map((b) => SPALTEN.map(([k]) => q(wert(b, k))).join(";")).join("\n"), "text/csv;charset=utf-8");
}

async function geldImport(datei, haupt) {
  if (!datei) return;
  const buf = await datei.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buf);
  text = text.replace(/^﻿/, "");
  const z1 = text.split("\n")[0];
  const zeilen = csvParse(text, (z1.match(/;/g) || []).length >= (z1.match(/,/g) || []).length ? ";" : ",");
  const kopf = zeilen.shift().map((k) => k.trim().toLowerCase());
  const sp = (z, ...namen) => {
    let i = kopf.findIndex((k) => namen.includes(k));
    if (i < 0) i = kopf.findIndex((k) => namen.some((n) => k.includes(n)));
    return i >= 0 ? String(z[i] || "").trim() : "";
  };
  const bereich = (t) => /train|boulder|halle|gewerbe/i.test(t) ? "training" : "planung";
  const dat = (t) => { const d = datum(t); return d ? iso(d) : ""; };
  const liste = zeilen.filter((z) => z.some((x) => String(x).trim())).map((z) => {
    const art = /ausgab|aufwand|kosten/i.test(sp(z, "art", "typ")) ? "ausgabe" : "einnahme";
    const bezahlt = dat(sp(z, "bezahlt am", "bezahlt", "zahlungseingang", "eingang"));
    let status = sp(z, "status").toLowerCase();
    status = /storn/.test(status) ? "storniert" : /bezahlt|erledigt|ja/.test(status) || bezahlt ? "bezahlt" : art === "ausgabe" ? "bezahlt" : "offen";
    return {
      art, bereich: bereich(sp(z, "bereich", "tätigkeit", "taetigkeit")), datum: dat(sp(z, "datum", "rechnungsdatum")),
      nummer: sp(z, "nummer", "rechnungsnummer", "nr"), partner: sp(z, "kunde", "kunde/lieferant", "lieferant", "partner", "empfänger"),
      beschreibung: sp(z, "beschreibung", "leistung", "wofür", "text"), kategorie: sp(z, "kategorie"),
      betrag: zahl(sp(z, "betrag", "brutto", "summe", "gesamt")), ust: zahl(sp(z, "ust", "umsatzsteuer", "mwst")),
      aufteilung: aufteilungLesen(sp(z, "aufteilung", "leistungsmonate")) || undefined,
      status, bezahlt_am: bezahlt, beleg: sp(z, "beleg", "datei"), notiz: sp(z, "notiz", "bemerkung"),
    };
  }).filter((b) => b.datum && b.betrag);
  if (!liste.length) return toast("Keine Zeilen mit Datum und Betrag gefunden.", 5000);
  const r = await speichere("/buchungen", "POST", { buchungen: liste });
  toast(`${r.neu} neu, ${r.geaendert} aktualisiert (${liste.length} Zeilen gelesen).`, 5000);
  G.buchungen = null; geld(haupt);
}

// Einnahmen-Überschuss-Rechnung: je Bereich getrennt (Gewerbe und freiberuflich = zwei Betriebe, je eine Anlage EÜR)
function eur_uebersicht() {
  const j = G.jahr;
  const teile = Object.entries(BEREICHE).map(([k, v]) => {
    const l = imJahr(G.buchungen, j, "zahlung").filter((b) => b.bereich === k);
    const ein = l.filter((b) => b.art === "einnahme"), aus = l.filter((b) => b.art === "ausgabe");
    const kat = gruppiere(aus, (b) => b.kategorie || "Sonstiges");
    return `<div class="eur-block"><h3><i class="punkt" style="background:${v.farbe}"></i>${v.name} <span class="meta">(${v.form}${k === "training" ? ", Anlage G" : ", Anlage S"})</span></h3>
      <table class="g-tab">
        <tr><td>Betriebseinnahmen (${ein.length} Zahlungseingänge)</td><td class="z">${eur(summe(ein))}</td></tr>
        ${kat.map((g) => `<tr><td>&nbsp;&nbsp;– ${esc(g.name)}</td><td class="z">${eur(g.summe)}</td></tr>`).join("")}
        <tr><td>Betriebsausgaben gesamt</td><td class="z">${eur(summe(aus))}</td></tr>
        <tr class="fett"><td>Überschuss (Gewinn)</td><td class="z">${eur(summe(ein) - summe(aus))}</td></tr>
      </table></div>`;
  }).join("");
  const offen = G.buchungen.filter((b) => b.art === "einnahme" && b.status === "offen" && String(b.datum).startsWith(String(j)));
  dialog(`<div id="eur-druck"><h2>Einnahmen-Überschuss-Rechnung ${j} (Vorbereitung)</h2>
    <p class="hinweis">Gezählt wird nach Zahlungseingang (Zuflussprinzip). Beide Tätigkeiten sind getrennte Betriebe und bekommen je eine eigene Anlage EÜR.
    Das ist eine Vorbereitung für dich oder deine Steuerberatung, keine geprüfte Steuererklärung.</p>
    ${teile}
    ${offen.length ? `<p class="hinweis">${offen.length} Rechnungen aus ${j} sind noch offen (${eur(summe(offen))}). Sie zählen erst im Jahr der Zahlung.</p>` : ""}</div>
    <div class="knoepfe"><button class="btn haupt" id="drucken">Drucken / als PDF</button><button class="btn" id="zu">Schließen</button></div>`, (d) => {
    $("#drucken", d).onclick = () => {
      const w = window.open("", "_blank");
      w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>EÜR ${j}</title><link rel="stylesheet" href="/style.css">
        <style>body{background:#fff;padding:24px}</style></head><body>${$("#eur-druck", d).innerHTML}</body></html>`);
      w.document.close(); setTimeout(() => w.print(), 400);
    };
  });
}

// ---------------------------------------------------------------------
//  Fahrtkosten und Homeoffice-Pauschale (ohne Fahrtenbuch, aus Arbeitstagen)
//  Strecken liegen in den Einstellungen (Schlüssel "fahrten", JSON). Pro Monat entsteht eine Ausgabe
//  mit Nummer FAHRT-Jahr-Monat-Strecke; erneutes Berechnen überschreibt sie.
// ---------------------------------------------------------------------
const FAHRT_ARTEN = {
  pendel: "Regelmäßiger Arbeitsort (z. B. Halle): km einfache Strecke × Tage × Pauschale",
  kunde: "Fahrten zu Kunden/Baustellen: km einfache Strecke × 2 × 0,30 € × Fahrten",
  homeoffice: "Homeoffice-Tage: 6 € pro Tag, max. 1.260 € im Jahr (km-Feld leer lassen)",
};
function pendelSatz(jahr, km) {
  // Entfernungspauschale: ab 2026 0,38 € ab dem 1. km; 2022–2025: 0,30 € bis 20 km, 0,38 € darüber
  if (jahr >= 2026) return 0.38 * km;
  return 0.30 * Math.min(km, 20) + 0.38 * Math.max(0, km - 20);
}
function fahrtBetrag(s, jahr, tage) {
  const km = zahl(s.km);
  if (s.art === "homeoffice") return 6 * tage;
  if (s.art === "kunde") return km * 2 * 0.30 * tage;
  return pendelSatz(jahr, km) * tage;
}
function fahrtenLesen() {
  try { return JSON.parse(S.einst.fahrten || "[]"); } catch { return []; }
}
function fahrten(haupt) {
  const j = G.jahr;
  let strecken = fahrtenLesen();
  if (!strecken.length) strecken = [{ name: "Boulderhalle", bereich: "training", art: "pendel", km: "", tage: {} }];
  const zeile = (s, i) => `<div class="fahrt karte" data-i="${i}">
    <div class="reihe">
      <div class="feld"><label>Strecke / Ziel</label><input class="f_name" value="${esc(s.name)}" placeholder="z. B. Boulderhalle Köln"></div>
      <div class="feld"><label>Bereich</label><select class="f_bereich">${Object.entries(BEREICHE).map(([k, v]) => `<option value="${k}" ${k === s.bereich ? "selected" : ""}>${v.kurz}</option>`).join("")}</select></div>
      <div class="feld"><label>Art</label><select class="f_art">${Object.keys(FAHRT_ARTEN).map((k) => `<option value="${k}" ${k === s.art ? "selected" : ""}>${{ pendel: "Regelmäßiger Ort", kunde: "Kundenfahrten", homeoffice: "Homeoffice" }[k]}</option>`).join("")}</select></div>
      <div class="feld" style="flex:0 1 110px"><label>km einfach</label><input class="f_km" inputmode="decimal" value="${esc(s.km)}"></div>
    </div>
    <div class="meta f_hilfe">${FAHRT_ARTEN[s.art]}</div>
    <div class="monate">${MONATE.map((m, k) => `<label>${m}<input class="f_tag" data-m="${k}" inputmode="numeric" value="${esc((s.tage[j] || [])[k] || "")}"></label>`).join("")}</div>
    <div class="reihe" style="align-items:center"><span class="meta f_summe"></span><span style="flex:1"></span><button class="btn klein f_weg">Strecke entfernen</button></div>
  </div>`;
  const d = dialog(`<h2>Fahrtkosten & Homeoffice ${j}</h2>
    <p class="hinweis">Trag pro Monat die Anzahl der Arbeitstage bzw. Fahrten ein (aus Kalender, Trainingsplan oder Rechnungen). Ein Fahrtenbuch brauchst du dafür nicht,
      die Tage sollten aber nachvollziehbar sein. Die App legt daraus pro Monat eine Ausgabe an.</p>
    <div id="f_liste">${strecken.map(zeile).join("")}</div>
    <div class="knoepfe"><button class="btn" id="f_plus">＋ Strecke</button></div>
    <p id="f_gesamt" style="font-weight:600"></p>
    <div class="knoepfe"><button class="btn haupt" id="ok">Speichern und als Ausgaben übernehmen</button><button class="btn" id="zu">Abbrechen</button></div>
    <p class="hinweis">Sätze: Entfernungspauschale 0,38 €/km (ab 2026 ab dem 1. km), Kundenfahrten 0,30 €/gefahrenem km, Homeoffice 6 €/Tag (max. 1.260 €/Jahr, nicht an Tagen mit Fahrt zur Halle, wenn dort überwiegend gearbeitet wurde).
      Keine Steuerberatung.</p>`, (dd) => {
    const lesen = () => [...dd.querySelectorAll(".fahrt")].map((f, i) => {
      const alt = strecken[i] || { tage: {} };
      const tage = { ...alt.tage, [j]: [...f.querySelectorAll(".f_tag")].map((x) => +x.value || 0) };
      return { name: $(".f_name", f).value.trim() || "Strecke " + (i + 1), bereich: $(".f_bereich", f).value, art: $(".f_art", f).value, km: $(".f_km", f).value.trim(), tage };
    });
    const rechnen = () => {
      const l = lesen(); let ges = 0, ho = 0;
      dd.querySelectorAll(".fahrt").forEach((f, i) => {
        const s = l[i], t = s.tage[j].reduce((a, b) => a + b, 0);
        let b = s.tage[j].reduce((a, n) => a + fahrtBetrag(s, j, n), 0);
        if (s.art === "homeoffice") { b = Math.min(b, Math.max(0, 1260 - ho)); ho += b; }
        ges += b;
        $(".f_hilfe", f).textContent = FAHRT_ARTEN[s.art];
        $(".f_summe", f).textContent = `${t} ${s.art === "kunde" ? "Fahrten" : "Tage"} = ${eur(b)}`;
      });
      $("#f_gesamt", dd).textContent = `Zusammen ${j}: ${eur(ges)}`;
    };
    const binden = () => {
      dd.querySelectorAll(".fahrt input, .fahrt select").forEach((x) => x.oninput = x.onchange = rechnen);
      dd.querySelectorAll(".f_weg").forEach((b) => b.onclick = () => { strecken = lesen(); strecken.splice(+b.closest(".fahrt").dataset.i, 1); neuZeichnen(); });
    };
    const neuZeichnen = () => { $("#f_liste", dd).innerHTML = strecken.map(zeile).join(""); binden(); rechnen(); };
    $("#f_plus", dd).onclick = () => { strecken = lesen(); strecken.push({ name: "", bereich: "planung", art: "kunde", km: "", tage: {} }); neuZeichnen(); };
    binden(); rechnen();
    $("#ok", dd).onclick = async () => {
      strecken = lesen();
      S.einst.fahrten = JSON.stringify(strecken);
      await speichere("/einstellungen", "PUT", { fahrten: S.einst.fahrten });
      // vorhandene Fahrt-Buchungen dieses Jahres entfernen, dann neu anlegen
      const alt = G.buchungen.filter((b) => b.art === "ausgabe" && String(b.nummer).startsWith(`FAHRT-${j}-`));
      for (const b of alt) await speichere("/buchung/" + encodeURIComponent(b.id), "DELETE");
      const neu = []; let ho = 0;
      strecken.forEach((s, i) => s.tage[j].forEach((n, m) => {
        if (!n) return;
        let betrag = Math.round(fahrtBetrag(s, j, n) * 100) / 100;
        if (s.art === "homeoffice") { betrag = Math.min(betrag, Math.max(0, 1260 - ho)); ho += betrag; }
        if (!betrag) return;
        const letzter = new Date(j, m + 1, 0);
        neu.push({ art: "ausgabe", bereich: s.bereich, datum: iso(letzter), bezahlt_am: iso(letzter), status: "bezahlt",
          nummer: `FAHRT-${j}-${String(m + 1).padStart(2, "0")}-${i + 1}`, partner: s.name,
          kategorie: s.art === "homeoffice" ? "Homeoffice-Pauschale" : "Fahrtkosten",
          beschreibung: s.art === "homeoffice" ? `${n} Homeoffice-Tage × 6 €` : s.art === "kunde" ? `${n} Fahrten × ${s.km} km × 2 × 0,30 €` : `${n} Tage × ${s.km} km (Entfernungspauschale)`,
          betrag, ust: 0, notiz: "automatisch aus Fahrtkosten-Rechner" });
      }));
      if (neu.length) await speichere("/buchungen", "POST", { buchungen: neu });
      dd.remove(); toast(`${neu.length} Monatsbuchungen angelegt.`); G.buchungen = null; geld(haupt);
    };
  });
}
