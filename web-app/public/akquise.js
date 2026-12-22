// =====================================================================
//  Auftragsmanager – Reiter „Akquise heute“ (Akquise-Cockpit)
//  Ein Blick am Morgen: Was bringt heute Geld? Wie bei Pipedrive „Focus“, HubSpot „Sequences“ oder Close „Power Dialer“,
//  aber ohne Massenmails (UWG § 7): Mo ruft selbst an und schreibt Briefe.
//  - Umschalter Heizlast (heizlast-profi.de: SHK-Betriebe, TGA) / BIM und CAD (bimundcad.de: BIM, Entwässerung), gemerkt je Gerät
//  - „Als Nächstes“ und „Anrufen“: eine Liste aus SHK-Betrieben und Büros, warme Kontakte zuerst, mit Grund in einem Satz
//  - „Neue Chancen“: Treffer des Agenten, je Firma einmal, filterbar nach Quelle; eigene Funde über „Chance eintragen“
//  - „Zahlen und Gebiet“ (zugeklappt): Woche, Quellen, Wochen-Gebiet, beste Anrufzeit, Verlauf, SHK-Trichter
//  Keine eigenen Server-Daten: liest SHK-Verlauf (shk.js), Büros und Treffer (app.js), Karte (karte.js).
//  Einstellung: akq_tagesziel (Standard 10).
// =====================================================================
"use strict";

const AKQ = { geladen: false };
const AKQ_ZIEL_STANDARD = 10;
const akqZiel = () => Math.max(1, parseInt(S.einst.akq_tagesziel, 10) || AKQ_ZIEL_STANDARD);

// Verlauf-Zeitstempel: „14.12.2026, 05:23“ (Server) oder „4.12.2026, 05:23:00“ (Browser) → Date
function akqZeit(s) {
  const m = String(s || "").match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,?\s*(\d{1,2}):(\d{2}))?/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 12), +(m[5] || 0)) : null;
}
const akqTag = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Alle Akquise-Schritte aus den Verläufen: { tag, std, art, name, quelle }
// art: anruf (jeder Anruf), erreicht, interesse, brief, gespraech, probe, partner, antwort, kunde
function akqAktivitaeten(shk = [], bueros = []) {
  const out = [];
  const add = (v, art, name, quelle) => { const d = akqZeit(v[0]); if (d) out.push({ tag: akqTag(d), std: d.getHours(), art, name, quelle }); };
  for (const b of shk) for (const v of b.verlauf || []) {
    const t = String(v[1] || "");
    if (t.startsWith("Anruf:")) {
      add(v, "anruf", b.name, "shk");
      if (!t.startsWith("Anruf: nicht erreicht")) add(v, "erreicht", b.name, "shk");
      if (t.startsWith("Anruf: interessiert")) add(v, "interesse", b.name, "shk");
    }
    if (t.startsWith("Brief:")) add(v, "brief", b.name, "shk");
    if (/→ Gespräch/.test(t)) add(v, "gespraech", b.name, "shk");
    if (/→ Probeprojekt/.test(t)) add(v, "probe", b.name, "shk");
    if (/→ Partner/.test(t)) add(v, "partner", b.name, "shk");
  }
  for (const b of bueros) for (const v of b.verlauf || []) {
    const t = String(v[1] || "");
    if (/Brief geschickt/.test(t) && !/^Status: .*Brief geschickt.*→/.test(t)) add(v, "brief", b.name, "buero");
    if (t.startsWith("Anruf:")) {
      add(v, "anruf", b.name, "buero");
      if (!t.startsWith("Anruf: nicht erreicht")) add(v, "erreicht", b.name, "buero");
      if (t.startsWith("Anruf: erreicht, Interesse")) add(v, "interesse", b.name, "buero");
    }
    if (/→ Antwort erhalten/.test(t)) add(v, "antwort", b.name, "buero");
    if (/→ Kunde/.test(t)) add(v, "kunde", b.name, "buero");
  }
  return out;
}
const akqIstKontakt = (a) => a.art === "anruf" || a.art === "brief";
function akqProTag(akt) {
  const m = {};
  for (const a of akt) if (akqIstKontakt(a)) m[a.tag] = (m[a.tag] || 0) + 1;
  return m;
}
// Serie: Werktage in Folge mit erreichtem Tagesziel (heute zählt mit, sobald erreicht; Wochenenden überspringen)
function akqSerie(proTag, ziel, h = heute()) {
  const d = new Date(h);
  if ((proTag[akqTag(d)] || 0) < ziel) d.setDate(d.getDate() - 1);
  let n = 0;
  for (let i = 0; i < 400; i++) {
    if (d.getDay() === 0 || d.getDay() === 6) { if ((proTag[akqTag(d)] || 0) >= ziel) n++; d.setDate(d.getDate() - 1); continue; }
    if ((proTag[akqTag(d)] || 0) < ziel) break;
    n++; d.setDate(d.getDate() - 1);
  }
  return n;
}
// Kennzahlen eines Zeitraums (ab Tag „von“, iso)
function akqStatistik(akt, von) {
  const z = { anruf: 0, erreicht: 0, interesse: 0, brief: 0, gespraech: 0, probe: 0, partner: 0, antwort: 0, kunde: 0 };
  for (const a of akt) if (a.tag >= von && a.art in z) z[a.art]++;
  z.kontakte = z.anruf + z.brief;
  z.erreichtQuote = z.anruf ? z.erreicht / z.anruf : null;
  z.interesseQuote = z.erreicht ? z.interesse / z.erreicht : null;
  return z;
}
// Beste Anrufzeit: Erreicht-Quote je Stunde (nur Stunden mit mind. 3 Anrufen)
function akqBesteZeit(akt) {
  const s = {};
  for (const a of akt) {
    if (a.art !== "anruf" && a.art !== "erreicht") continue;
    s[a.std] = s[a.std] || { anruf: 0, erreicht: 0 };
    s[a.std][a.art]++;
  }
  const l = Object.entries(s).filter(([, v]) => v.anruf >= 3).map(([std, v]) => ({ std: +std, anruf: v.anruf, quote: v.erreicht / v.anruf }));
  return l.sort((a, b) => a.std - b.std);
}

// ---------------------------------------------------------------------
//  Bereich: Heizlast (heizlast-profi.de) oder BIM und CAD (bimundcad.de, dazu gehört auch die Entwässerung)
// ---------------------------------------------------------------------
const AKQ_BEREICH = { alle: "Alles", heizlast: "Heizlast", bim: "BIM und CAD" };
const akqBereichVonFach = (f) => (f === "heizlast" ? "heizlast" : f === "bim" || f === "entwaesserung" ? "bim" : "");
const akqTrefferBereich = (d) => (d.bereich === "heizlast" || d.bereich === "bim" ? d.bereich : akqBereichVonFach(d.fachgebiet));
// Ein Büro kann zu beiden gehören (Leistung „Heizlast, BIM“). Ohne Angabe: nach dem Treffer, aus dem es stammt, sonst BIM und CAD.
function akqBueroBereiche(b) {
  const l = String(b.leistung || ""), r = b.bereich === "heizlast" || b.bereich === "bim" ? [b.bereich] : [];
  if (/heizlast|tga|heizung/i.test(l) && !r.includes("heizlast")) r.push("heizlast");
  if (/bim|cad|entw(ä|ae)sser/i.test(l) && !r.includes("bim")) r.push("bim");
  if (!r.length) for (const x of b.herkunft || []) { const y = akqBereichVonFach(x.fachgebiet); if (y && !r.includes(y)) r.push(y); }
  return r.length ? r : ["bim"];
}
// Ohne erkennbaren Bereich („Eigene“) in beiden zeigen, damit nichts verschwindet
const akqPasst = (hat, bereich) => bereich === "alle" || ![].concat(hat).filter(Boolean).length || [].concat(hat).includes(bereich);

// Reihenfolge für Büros, gleiche Skala wie shkScore()
const akqStelleId = (id) => /\|job:/.test(String(id || "")); // Kennung des Agenten für Stellenanzeigen
function akqBueroScore(b, woche = new Set()) {
  let p = 35; const gruende = [];
  const plus = (n, t) => { p += n; if (t) gruende.push(t); };
  if (b.status === "Antwort erhalten") plus(40, "hat geantwortet"); else if (b.status === "Gespräch") plus(30, "hat Interesse"); else if (b.status === "Kunde") plus(30, "ist schon Kunde");
  else if (/Brief geschickt/.test(b.status)) plus(8, "kennt deinen Brief");
  if (akqStellenVon(b).length) plus(20, `sucht gerade Leute (${akqBeruf(akqStellenVon(b)[0].titel)}${akqStellenVon(b).length > 1 ? " und mehr" : ""})`);
  if ((b.herkunft || []).some((x) => !akqStelleId(x.id))) plus(12, "hat gerade einen Auftrag gewonnen");
  if (/tga/i.test(b.leistung || "")) plus(8, "plant Haustechnik");
  if (b.km != null) plus(b.km <= 15 ? 18 : b.km <= 30 ? 12 : b.km <= 60 ? 5 : 0, b.km <= 60 ? b.km + " km" : "");
  if (b.plz && woche.has(String(b.plz).slice(0, 2))) plus(12, "im Wochen-Gebiet");
  const n = typeof bVersuche === "function" ? bVersuche(b) : 0;
  if (n) plus(-7 * n, n + "× nicht erreicht");
  return { punkte: Math.max(1, Math.min(100, Math.round(p))), gruende };
}

// Firmen, die laut Jobbörse gerade Leute suchen (Mo 12-2026: zu viel Arbeit, also anrufen und Zuarbeit anbieten).
// Je Firma ein Eintrag mit allen Anzeigen der letzten 60 Tage: Map Büro-Kennung → [Treffer]
function akqStellen(treffer = S.treffer || []) {
  if (AKQ.stellenVon === treffer && AKQ.stellenN === treffer.length) return AKQ.stellen;
  const seit = plusTage(-60), m = new Map();
  for (const d of treffer) {
    if (d.art !== "Stellenanzeige" || !akqFirma(d) || (d.gefunden && datum(d.gefunden) < seit)) continue;
    const id = typeof bueroId === "function" ? bueroId(akqFirma(d)) : akqFirma(d).toLowerCase();
    m.set(id, [...(m.get(id) || []), d]);
  }
  AKQ.stellenVon = treffer; AKQ.stellenN = treffer.length; AKQ.stellen = m;
  return m;
}
const akqStelleOffen = (d) => d.status !== "Passt nicht" && d.offen !== false && !(typeof ausgeblendet === "function" && ausgeblendet(d));
// Anzeigen zur Leistung des Büros zuerst, damit Gesprächseinstieg und Angebot zusammenpassen
const akqStellenVon = (b) => b.stellen || (akqStellen().get(b.id) || []).filter(akqStelleOffen)
  .sort((x, y) => (AKQ_LEISTUNG[y.fachgebiet] === b.leistung) - (AKQ_LEISTUNG[x.fachgebiet] === b.leistung));
// „Techn. Systemplaner*in (m/w/d) TGA“ → „Techn. Systemplaner*in TGA“, damit man es am Telefon sagen kann
const akqBeruf = (t) => String(t || "").replace(/\\/g, "").replace(/\((?:[mwdfgx]\s*[/|]\s*)+[mwdfgx]\)|\((?:gn|all genders?)\)/gi, " ").replace(/\s+/g, " ").trim().slice(0, 90);

// Wie lange wartet jemand schon? "heute dran", "seit gestern", "seit 5 Tagen"
function akqSeit(d) { const n = d ? Math.round((heute() - d) / 864e5) : 0; return n < 1 ? "heute dran" : n === 1 ? "seit gestern dran" : `seit ${n} Tagen dran`; }

// Eine Anrufliste aus allem: erst wer wartet (Wiedervorlage fällig), dann nach Punkten. Nur Kontakte mit Telefonnummer, dazu Firmen, die gerade Leute suchen.
// geht = false: Partner und laufende Probeprojekte haben kein Anruf-Fenster, die öffnet man direkt
function akqAnrufe(plan) {
  const shk = (typeof SHK !== "undefined" && SHK.liste) || [];
  const punkt = (typ, b, warm) => {
    const s = typ === "shk" ? shkScore(b, plan.woche) : akqBueroScore(b, plan.woche);
    const gruende = s.gruende.map((g) => g.replace(/^[+-]\d+ /, "").replace("Wochen-Gebiet", "im Wochen-Gebiet").replace("im im", "im"));
    return { typ, b, geht: typ !== "shk" || shkAnrufQueue([b]).length > 0, id: b.id, d: typ === "stelle" ? b.stellen[0] : null, name: b.name, tel: b.telefon, punkte: s.punkte, warm, seit: warm ? akqSeit(b.wv_d) : "", warum: gruende.filter((g) => g !== "Heizung/Wärmepumpe").slice(0, 3).join(" · ").replace(/(\d) km/g, "$1\u00a0km") };
  };
  return [
    ...plan.warm.filter((x) => x.tel).map((x) => punkt(x.typ, x.typ === "shk" ? shk.find((b) => b.id === x.id) : (S.bueros || []).find((b) => b.id === x.id), true)),
    ...[...plan.anrufe.map((b) => punkt("shk", b, false)), ...plan.anrufeBuero.map((b) => punkt("buero", b, false)),
      // Nummer fehlt noch: etwas weiter hinten, denn vor dem Anruf muss man sie suchen
      ...plan.stellen.map((b) => { const x = punkt(b.verlauf ? "buero" : "stelle", b, false); return b.telefon ? x : { ...x, punkte: x.punkte - 10 }; })].sort((a, b) => b.punkte - a.punkte),
  ];
}
// Der Reihe nach anrufen ab Platz i, SHK-Betriebe und Büros gemischt. Die Liste steht beim Start fest, damit „Vorheriger“ auch Erledigte wieder öffnet.
function akqAnrufen(liste, i = 0) {
  if (i >= liste.length) { toast("Anrufliste durch. Wer nicht dran war, kommt am Wiedervorlage-Tag von selbst wieder.", 5000); return render(); }
  const kette = { nr: i + 1, von: liste.length, weiter: () => akqAnrufen(liste, i + 1), zurueck: i ? () => akqAnrufen(liste, i - 1) : null };
  const x = liste[i];
  if (x.typ === "shk") return shkAnrufliste([x.b], kette);
  if (x.typ === "buero") x.b = (S.bueros || []).find((b) => b.id === x.id) || x.b; // nach laden() sind es neue Objekte
  if (x.b.telefon && x.typ === "buero") bAnrufDialog([x.b], true, kette); else akqNummer(x, kette);
}

// Noch keine Telefonnummer: suchen, eintragen, gleich anrufen. x.typ "stelle" = Firma aus einer Stellenanzeige, die noch kein Büro ist.
function akqNummer(x, kette) {
  const b = x.b, stellen = x.typ === "stelle" ? b.stellen : akqStellenVon(b), d0 = stellen[0];
  const adresse = (web) => (/^https?:/.test(web) ? web : "https://" + web);
  dialog(`<div class="shk-fort"><i style="width:${Math.round(((kette.nr - 1) / kette.von) * 100)}%"></i></div>
    <div class="meta">${kette.nr} von ${kette.von}${b.km != null ? ` · ${b.km} km` : ""}</div>
    <h2 style="margin:4px 0">${esc(b.name)}</h2>
    <p class="meta">${stellen.length ? `Sucht gerade: ${stellen.slice(0, 3).map((d) => esc(akqBeruf(d.titel))).join("; ")}${stellen.length > 3 ? ` und ${stellen.length - 3} weitere` : ""}` : esc([b.ort, b.leistung].filter(Boolean).join(" · "))}</p>
    <div class="knoepfe"><button class="btn" id="an-web">Nummer im Web suchen</button>${b.web ? `<button class="btn" id="an-seite">Website</button>` : ""}${d0 && d0.link ? `<button class="btn" id="an-anzeige">Anzeige öffnen</button>` : ""}</div>
    <div class="feld"><label>Telefonnummer der Firma</label><input id="an-tel" type="tel" value="${esc(b.telefon || "")}" placeholder="steht im Impressum, oft auch in der Anzeige"></div>
    <div class="knoepfe"><button class="btn haupt" id="an-ok">Speichern und anrufen</button><button class="btn" id="an-brief">Keine Nummer, Brief planen</button>${x.typ === "stelle" ? `<button class="btn" id="an-weg">✕ Passt nicht</button>` : ""}</div>
    <div class="knoepfe"><button class="btn klein" id="an-zurueck" ${kette.zurueck ? "" : "disabled"}>← Vorheriger</button><button class="btn klein" id="an-weiter">Überspringen →</button><button class="btn klein" id="zu">Pause</button></div>`, (d) => {
    const tel = $("#an-tel", d), knoepfe = [...d.querySelectorAll("button")];
    // Speichert die Felder am Büro; aus einer Stellenanzeige wird dabei erst ein Büro
    const sichern = async (felder, text) => {
      knoepfe.forEach((k) => (k.disabled = true));
      try {
        if (x.typ === "stelle") { await akqAlsBuero(d0, true, true); x.typ = "buero"; }
        const buero = S.bueros.find((y) => y.id === x.id);
        if (!buero) throw new Error("Büro nicht gefunden");
        await speichere("/buero/" + encodeURIComponent(x.id), "PUT", { ...felder, verlauf_eintrag: text });
        Object.assign(buero, felder); bueroAbleiten(buero); x.b = buero;
        buero.verlauf = [...(buero.verlauf || []), [new Date().toLocaleString("de-DE"), text]];
        d.remove(); return true;
      } catch (e) { knoepfe.forEach((k) => (k.disabled = false)); toast("Nicht gespeichert: " + e.message, 5000); return false; }
    };
    $("#an-web", d).onclick = () => oeffnen("https://www.google.com/search?q=" + encodeURIComponent(`${b.name} ${b.ort || ""} Telefon Impressum`));
    if (b.web) $("#an-seite", d).onclick = () => oeffnen(adresse(b.web));
    if (d0 && d0.link) $("#an-anzeige", d).onclick = () => oeffnen(d0.link);
    $("#an-ok", d).onclick = async () => {
      const nr = tel.value.trim();
      if (nr.replace(/\D/g, "").length < 5) { toast("Bitte die Telefonnummer eintragen"); return tel.focus(); }
      if (await sichern({ telefon: nr }, "Telefonnummer eingetragen")) bAnrufDialog([x.b], true, kette);
    };
    tel.onkeydown = (e) => { if (e.key === "Enter") $("#an-ok", d).click(); };
    $("#an-brief", d).onclick = async () => { if (await sichern({ status: "Brief geplant" }, `Status: ${b.status || "Neu"} → Brief geplant (keine Telefonnummer gefunden)`)) kette.weiter(); };
    if ($("#an-weg", d)) $("#an-weg", d).onclick = async () => {
      knoepfe.forEach((k) => (k.disabled = true));
      try { for (const { id } of stellen) { const t = S.treffer.find((y) => y.id === id); if (t) await trefferAendern(t, { status: "Passt nicht", gelesen: 1 }, `Status: ${t.status || "Neu"} → Passt nicht`); } }
      catch (e) { knoepfe.forEach((k) => (k.disabled = false)); return toast("Nicht gespeichert: " + e.message, 5000); }
      d.remove(); kette.weiter();
    };
    $("#an-zurueck", d).onclick = () => { d.remove(); kette.zurueck(); };
    $("#an-weiter", d).onclick = () => { d.remove(); kette.weiter(); };
    $("#zu", d).onclick = () => { d.remove(); render(); };
  });
}

// Neue Chancen aus den Treffern (Stellenanzeigen stehen gleich auf der Anrufliste): Gesuche zuerst, je Firma nur einmal, ohne Firmen, die abgesagt haben.
function akqChancen(treffer, bueros, bereich = "alle") {
  const zu = new Set(bueros.filter((b) => /Sperre|Kein Bedarf/.test(b.status || "")).map((b) => b.id));
  const id = (n) => (typeof bueroId === "function" ? bueroId(n) : n.toLowerCase());
  const da = new Map();
  for (const d of treffer) {
    if (d.eigen || d.offen === false || d.art === "Stellenanzeige" || (typeof ausgeblendet === "function" && ausgeblendet(d)) || !akqPasst(akqTrefferBereich(d), bereich)) continue;
    const gesuch = d.art === "Gesuch", firma = akqFirma(d);
    if (gesuch ? (d.status || "Neu") !== "Neu" : d.gelesen || !firma) continue;
    if (firma && zu.has(id(firma))) continue;
    const key = gesuch || !firma ? "t:" + d.id : id(firma);
    const alt = da.get(key);
    if (alt) alt.alle.push(d); else da.set(key, { gesuch, firma, alle: [d] });
  }
  const wert = (d) => ((d.ki && d.ki.note) || 0) * 100 + (+d.punkte || 0);
  return [...da.values()].map((c) => { c.alle.sort((a, b) => wert(b) - wert(a)); return { ...c, d: c.alle[0] }; }).sort((a, b) => b.gesuch - a.gesuch || wert(b.d) - wert(a.d));
}
const akqQuellenVon = (d) => String(d.quelle || "unbekannt").split(" + ").map((q) => q.trim()).filter(Boolean);
// Welche Quelle bringt etwas? genutzt = angefasst (Status weiter) oder Firma als Büro angelegt
function akqQuellen(treffer, bueros, bereich, seit) {
  const m = new Map(), ids = new Set(bueros.map((b) => b.id));
  for (const d of treffer) {
    if (String(d.gefunden || "") < seit || !akqPasst(akqTrefferBereich(d), bereich)) continue;
    const genutzt = !["Neu", "Passt nicht"].includes(d.status || "Neu") || (typeof bueroId === "function" && !!akqFirma(d) && ids.has(bueroId(akqFirma(d))));
    for (const q of akqQuellenVon(d)) { const z = m.get(q) || { quelle: q, n: 0, genutzt: 0 }; z.n++; if (genutzt) z.genutzt++; m.set(q, z); }
  }
  return [...m.values()].sort((a, b) => b.genutzt - a.genutzt || b.n - a.n);
}

// Tagesplan: vier Schritte, jeweils Einträge mit Typ und Aktion
function akqPlan(bereich = "alle") {
  const h = heute(), shk = ((typeof SHK !== "undefined" && SHK.liste) || []).filter(() => bereich !== "bim");
  const bueros = (S.bueros || []).filter((b) => akqPasst(akqBueroBereiche(b), bereich));
  const woche = typeof shkWochenGebiete === "function" ? shkWochenGebiete() : new Set();
  const score = (b) => (typeof shkScore === "function" ? shkScore(b, woche).punkte : 50);
  const faellig = (x) => x.wv_d && x.wv_d <= h;
  const warm = [
    ...shk.filter((b) => faellig(b) && (b.einwand === "Interesse" || ["Gespräch", "Probeprojekt", "Partner"].includes(b.status) || (b.status === "Angerufen" && b.telefon)))
      .map((b) => ({ typ: "shk", id: b.id, name: b.name, meta: `${b.status}${b.ansprechpartner ? " · " + b.ansprechpartner : ""} · WV ${de(b.wv_d)}`, tel: b.telefon, punkte: score(b) })),
    ...bueros.filter((b) => faellig(b) && ["Gespräch", "Antwort erhalten", "Kunde"].includes(b.status))
      .map((b) => ({ typ: "buero", id: b.id, name: b.name, meta: `${b.status} · WV ${de(b.wv_d)}`, tel: b.telefon, punkte: akqBueroScore(b, woche).punkte })),
  ].sort((a, b) => b.punkte - a.punkte);
  const warmIds = new Set(warm.map((x) => x.id));
  const anrufe = (typeof shkAnrufQueue === "function" ? shkAnrufQueue(shk) : []).filter((b) => !warmIds.has(b.id));
  // Büros: anrufen (allgemein fragen, ob sie etwas haben); Brief nur, wenn keine Telefonnummer da ist
  const anrufeBuero = (typeof bAnrufQueue === "function" ? bAnrufQueue(bueros) : []).filter((b) => !warmIds.has(b.id));
  const telIds = new Set(anrufeBuero.map((b) => b.id));
  const briefeShk = shk.filter((b) => b.strasse && b.ort && ((b.status === "Brief 1 geschickt" && faellig(b)) || (b.status === "Brief geplant")));
  const briefeBuero = bueros.filter((b) => !b.telefon && !telIds.has(b.id) && ((faellig(b) && ["Brief geschickt", "Brief geplant"].includes(b.status)) || (!b.wv_d && b.status === "Brief geplant")));
  const neu = akqChancen(S.treffer || [], S.bueros || [], bereich);
  // Firmen, die gerade Leute suchen und noch keine Nummer haben oder noch kein Büro sind
  const alle = new Map((S.bueros || []).map((b) => [b.id, b])), stellen = [];
  for (const [id, liste] of akqStellen()) {
    const b = alle.get(id), offen = liste.filter(akqStelleOffen);
    if (b) { if (offen.length && !b.telefon && b.status === "Neu" && !b.wv_d && akqPasst(akqBueroBereiche(b), bereich)) stellen.push(b); continue; }
    const passend = offen.filter((d) => (d.status || "Neu") === "Neu" && akqPasst(akqTrefferBereich(d), bereich));
    if (!passend.length || offen.length < liste.length && liste.some((d) => d.status === "Passt nicht")) continue;
    const d = passend[0];
    stellen.push({ id, name: akqFirma(d), telefon: d.kontaktTel || "", km: d.km, ort: [d.plz, d.ortname].filter(Boolean).join(" ") || d.ort || "", plz: d.plz, status: "Neu", stellen: passend });
  }
  const inStellen = new Set(stellen.map((b) => b.id));
  const ohneTel = bueros.filter((b) => !b.telefon && b.status === "Neu" && (!b.wv_d || faellig(b)) && !inStellen.has(b.id));
  return { warm, anrufe, anrufeBuero, briefeShk, briefeBuero, neu, woche, stellen, ohneTel };
}

// Firma hinter einem Treffer: Gewinner (Zuschlag) oder Auftraggeber (Stellenanzeige)
const akqFirma = (d) => String(d.gewinner || d.auftraggeber || "").split(";")[0].trim();
const akqBueroDa = (name) => typeof bueroId === "function" && (S.bueros || []).some((b) => b.id === bueroId(name));
const AKQ_LEISTUNG = { entwaesserung: "Entwässerung", heizlast: "Heizlast", bim: "BIM" };
// Gewinner/Auftraggeber als Büro anlegen (mit Bezug auf den Treffer) und gleich öffnen; Brief dann mit einem Klick im Büro
async function akqAlsBuero(d, bleiben = false, still = false) {
  const name = akqFirma(d);
  if (!name) return;
  if (!akqBueroDa(name)) {
    // Zuschlag: kein Anlass-Satz (das Los ist nur Info für Mo, er fragt allgemein nach)
    const bezug = d.art === "Zuschlag" ? "" : `Sie suchen derzeit Unterstützung („${akqBeruf(d.titel)}“).`;
    const eindeutig = d.art === "Zuschlag" && !String(d.gewinner || "").includes(";");
    await speichere("/bueros", "POST", { bueros: [{ name, leistung: AKQ_LEISTUNG[d.fachgebiet] || "", bezug,
      // Zuschlag: Anschrift des Gewinners aus der Bekanntmachung; Stellenanzeige: Ort der Anzeige
      ort: eindeutig ? d.gewinnerOrt || "" : d.art === "Stellenanzeige" ? [d.plz, d.ort].filter(Boolean).join(" ") : "",
      ...(eindeutig ? { strasse: d.gewinnerStrasse || "", telefon: d.gewinnerTel || "", web: d.gewinnerWeb || "" } : {}),
      herkunft: { id: d.id, titel: d.titel, auftraggeber: d.auftraggeber, fachgebiet: d.fachgebiet } }] });
    if (typeof laden === "function") await laden();
    if (!still) toast(eindeutig && d.gewinnerTel ? `${name} als Büro angelegt, mit Telefon aus der Bekanntmachung. Anrufen und fragen, ob sie etwas haben.` : `${name} als Büro angelegt. Telefonnummer aus dem Impressum ergänzen, dann anrufen.`, 5000);
  }
  if (!bleiben) zeigeBuero(bueroId(name));
}
// Wochen-Gebiet für diese Woche planen (wie „Nächste Woche planen“ im Reiter Karte, aber für die laufende Woche)
async function akqWochePlanen() {
  if (typeof kaVorschlag !== "function") return "Karte nicht geladen.";
  kaGebieteLaden();
  if (!S.heimat) return "Bitte zuerst deine PLZ in den Einstellungen eintragen.";
  const neu = kaVorschlag(KA.proWoche || 2);
  if (!neu.length) return "Alle Gebiete sind schon geplant oder erledigt.";
  const kw = kaKw();
  for (const k of neu) KA.gebiete[k] = { ...(KA.gebiete[k] || {}), status: "In Arbeit", kw };
  await kaSpeichern();
  return `Diese Woche: PLZ ${neu.join(", ")}.`;
}

// --- Darstellung ---
function akqRing(wert, ziel) {
  const r = 52, u = 2 * Math.PI * r, q = Math.min(1, wert / ziel);
  return `<svg class="akq-ring" viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r="${r}" class="akq-ring-hg"/>
    <circle cx="64" cy="64" r="${r}" class="akq-ring-vg ${q >= 1 ? "voll" : ""}" stroke-dasharray="${(u * q).toFixed(1)} ${u.toFixed(1)}" transform="rotate(-90 64 64)"/>
    <text x="64" y="62" text-anchor="middle" class="akq-ring-zahl">${wert}</text><text x="64" y="84" text-anchor="middle" class="akq-ring-ziel">von ${ziel}</text></svg>`;
}
// Raster der letzten 12 Wochen (Mo–Fr), Farbe nach Anteil am Tagesziel
function akqRaster(proTag, ziel) {
  const h = heute(), start = new Date(h);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 7 * 11);
  let html = "";
  for (let w = 0; w < 12; w++) {
    html += `<div class="akq-woche">`;
    for (let t = 0; t < 5; t++) {
      const d = new Date(start); d.setDate(d.getDate() + w * 7 + t);
      const n = proTag[akqTag(d)] || 0, q = n / ziel;
      const stufe = d > h ? "zukunft" : n === 0 ? "s0" : q < 0.5 ? "s1" : q < 1 ? "s2" : "s3";
      html += `<i class="${stufe} ${akqTag(d) === akqTag(h) ? "heute" : ""}" title="${de(d)}: ${n} Kontakt${n === 1 ? "" : "e"}"></i>`;
    }
    html += `</div>`;
  }
  return `<div class="akq-raster">${html}</div>`;
}
const akqProz = (q) => (q == null ? "–" : Math.round(q * 100) + " %");

const AKQ_KURZ = 6;
async function akquise(el) {
  if (typeof SHK !== "undefined" && !SHK.liste) {
    el.innerHTML = `<p class="laden">Lade Akquise …</p>`;
    try { await shkLaden(); } catch (e) {
      if (S.reiter !== "akquise") return;
      el.innerHTML = `<div class="karte akq-box"><h3>Akquise konnte nicht geladen werden</h3><p class="meta">${esc(e.message)}</p><button class="btn haupt" id="akq-nochmal">Erneut versuchen</button></div>`;
      $("#akq-nochmal").onclick = () => akquise(el); return;
    }
    if (S.reiter !== "akquise") return; // inzwischen woanders
  }
  const bereich = AKQ_BEREICH[localStorage.getItem("akqBereich")] ? localStorage.getItem("akqBereich") : "alle";
  const h = heute(), ziel = akqZiel();
  const shkAlle = (typeof SHK !== "undefined" && SHK.liste) || [], shkListe = bereich === "bim" ? [] : shkAlle;
  const bueros = (S.bueros || []).filter((b) => akqPasst(akqBueroBereiche(b), bereich));
  const aktAlle = akqAktivitaeten(shkAlle, S.bueros || []), akt = akqAktivitaeten(shkListe, bueros);
  const proTag = akqProTag(aktAlle), heuteN = proTag[akqTag(h)] || 0, serie = akqSerie(proTag, ziel); // Tagesziel zählt immer alles
  const plan = akqPlan(bereich), anrufe = akqAnrufe(plan), jetzt = anrufe[0];
  const anzahl = (b) => { const p = b === bereich ? plan : akqPlan(b); return akqAnrufe(p).length + p.neu.length; };
  const frei = typeof shkFeiertag === "function" ? shkFeiertag(h) : "", we = h.getDay() === 0 || h.getDay() === 6;

  // Quellen-Filter für die Chancen (nur Quellen, die gerade etwas haben)
  const qZahl = new Map();
  for (const c of plan.neu) for (const q of new Set(c.alle.flatMap(akqQuellenVon))) qZahl.set(q, (qZahl.get(q) || 0) + 1);
  if (AKQ.quelle && !qZahl.has(AKQ.quelle)) AKQ.quelle = "";
  const chancen = AKQ.quelle ? plan.neu.filter((c) => c.alle.some((d) => akqQuellenVon(d).includes(AKQ.quelle))) : plan.neu;
  const laufend = (S.treffer || []).filter((d) => ["Interessant", "Angefragt", "Angebot abgegeben"].includes(d.status) && akqPasst(akqTrefferBereich(d), bereich));
  const dran = laufend.filter((d) => d.wvfaellig).length;

  const montag = new Date(h); montag.setDate(montag.getDate() - ((montag.getDay() + 6) % 7));
  const vor30 = new Date(h); vor30.setDate(vor30.getDate() - 29);
  const woche = akqStatistik(akt, akqTag(montag)), monat = akqStatistik(akt, akqTag(vor30));
  const quellen = akqQuellen(S.treffer || [], S.bueros || [], bereich, akqTag(vor30));
  const zeiten = akqBesteZeit(akt), beste = zeiten.length ? zeiten.reduce((a, b) => (b.quote > a.quote ? b : a)) : null;
  const gebiete = [...plan.woche].sort(), imGebiet = (x) => x.plz && plan.woche.has(String(x.plz).slice(0, 2));
  const trichter = typeof SHK_TRICHTER !== "undefined" && shkListe.length ? SHK_TRICHTER.map((s) => [s, shkListe.filter((b) => b.status === s).length]) : [];
  const tMax = Math.max(1, ...trichter.map(([, n]) => n));

  const nummer = (t) => esc(String(t || "").replace(/[^\d+]/g, ""));
  const knopf = (x, i) => x.geht && !x.tel ? `<button class="btn klein" data-anruf="${i}">Nummer suchen</button>` : x.geht ? `<button class="btn klein" data-anruf="${i}">📞 Anrufen</button>` : `<button class="btn klein" data-auf="${i}">Öffnen</button>`;
  const art = (x) => (x.typ === "shk" ? "SHK-Betrieb" : x.typ === "stelle" ? "Firma" : "Planungsbüro");
  const zeile = (x, i) => `<div class="akq-zeile" data-auf="${i}">
      <div class="akq-z-text"><b>${esc(x.name)}</b><span class="meta">${x.warm ? `<span class="chip gruen">${esc(x.seit)}</span> ` : ""}${art(x)}${x.warum ? " · " + esc(x.warum) : ""}</span></div>${knopf(x, i)}</div>`;
  const chance = (c, i) => { const d = c.d, da = c.firma && akqBueroDa(c.firma), tel = d.kontaktTel || d.gewinnerTel;
    return `<div class="akq-c"><button class="akq-c-text" data-chance="${i}"><b>${esc(c.gesuch ? d.titel : c.firma)}</b>
        <span class="meta akq-c-titel">${c.gesuch ? esc(d.auftraggeber || d.beschreibung || "") : (d.art === "Zuschlag" ? "hat gewonnen: " : d.art === "Stellenanzeige" ? "sucht: " : "") + esc(d.titel || "")}</span>
        <span class="chip ${c.gesuch ? "gruen" : ""}">${esc(c.gesuch ? "Sucht genau das" : d.art || "Treffer")}</span> <span class="meta">${esc([d.ortname || d.ort, d.km != null ? d.km + " km" : "", akqQuellenVon(d).join(", ")].filter(Boolean).join(" · "))}${c.alle.length > 1 ? ` · ${c.alle.length - 1} weitere dieser Firma` : ""}</span></button>
      <span class="knoepfe">${c.gesuch ? (tel ? `<a class="btn klein haupt" href="tel:${nummer(tel)}">📞 Anrufen</a>` : "") + `<button class="btn klein ${tel ? "" : "haupt"}" data-merken="${i}">Merken</button>`
        : `<button class="btn klein" data-firma="${i}">${da ? "Büro öffnen" : d.gewinnerTel ? "Auf die Anrufliste" : "Als Büro merken"}</button>`}
        <button class="btn klein" data-weg="${i}" title="Passt nicht" aria-label="Passt nicht: ${esc(c.firma || d.titel)}">✕</button></span></div>`; };

  // Erste Schritte, solange noch nichts los ist (statt lauter Nullen)
  const schritte = [
    [!!S.heimat, "Deine Postleitzahl eintragen", "Damit Entfernungen und die Reihenfolge stimmen.", "akq-e-plz", "Einstellungen"],
    ...(bereich === "bim" ? [[bueros.length > 0, "Planungsbüros eintragen", "Ingenieur- und Architekturbüros in deiner Nähe übernehmen (ein Klick, kostenlos).", "akq-e-bueros", "Büros laden"]]
      : [[shkListe.length > 0, "Betriebe in deiner Nähe holen", "Heizungsbauer im Umkreis übernehmen (ein Klick, kostenlos).", "akq-e-finden", "Betriebe finden"]]),
    [akt.length > 0, "Ersten Anruf machen", "Die App gibt dir einen nach dem anderen, du trägst nur das Ergebnis ein.", "akq-e-start", "Anrufen"],
  ];
  const erste = schritte.every(([ok]) => ok) || akt.length > 20 ? "" : `<div class="karte akq-erste"><h3>So startest du</h3>
    ${schritte.map(([ok, t, txt, id, k]) => `<div class="akq-e ${ok ? "ok" : ""}"><span class="akq-haken">${ok ? "✓" : ""}</span><div><b>${t}</b><div class="meta">${txt}</div></div>${ok || (id === "akq-e-start" && !anrufe.some((x) => x.geht)) ? "" : `<button class="btn klein" id="${id}">${k}</button>`}</div>`).join("")}</div>`;
  const briefe = plan.briefeShk.length, briefeB = plan.briefeBuero.length, ohneTel = plan.ohneTel.length;

  el.innerHTML = `<div class="akq">
    <div class="akq-kopf">
      <div class="segment" role="group" aria-label="Bereich">${Object.entries(AKQ_BEREICH).map(([k, t]) => `<button data-bereich="${k}" class="${k === bereich ? "an" : ""}" aria-pressed="${k === bereich}">${t} <span class="meta">${anzahl(k)}</span></button>`).join("")}</div>
      <button class="btn" id="akq-neu">＋ Chance eintragen</button>
      <div class="akq-heute ${heuteN >= ziel ? "voll" : ""}" style="--q:${Math.min(100, Math.round((heuteN / ziel) * 100))}%"><i></i><span><b>${heuteN}</b> von ${ziel} heute${serie > 1 ? ` · ${serie} Tage in Folge` : ""}</span></div>
    </div>
    ${jetzt ? `<section class="karte akq-jetzt"><div><span class="meta">${frei ? `Heute ist ${esc(frei)}, da geht meist keiner ran. Danach zuerst` : we ? "Wochenende. Am Montag zuerst" : "Als Nächstes"}</span>
        <h2>${esc(jetzt.name)}</h2><p class="meta">${jetzt.warm ? `<span class="chip gruen">${esc(jetzt.seit)}</span> ` : ""}${art(jetzt)}${jetzt.b.ansprechpartner ? " · " + esc(jetzt.b.ansprechpartner) : ""}${jetzt.warum ? " · " + esc(jetzt.warum) : ""}</p></div>
        ${jetzt.geht ? `<button class="btn haupt" data-anruf="0">${jetzt.tel ? "📞 " + esc(jetzt.tel) : "Nummer suchen und anrufen"}</button>` : `<button class="btn haupt" data-auf="0">Öffnen</button>`}</section>` : ""}
    ${erste}
    <div class="akq-spalten">
      <section class="akq-schritt" aria-label="Anrufen"><div class="akq-s-kopf"><h3>Anrufen</h3><span class="meta">${anrufe.length || ""}</span></div>
        ${anrufe.slice(1, AKQ.alleAnrufe ? 60 : AKQ_KURZ + 1).map((x, i) => zeile(x, i + 1)).join("") || `<p class="meta">${jetzt ? "Danach ist die Liste leer." : shkListe.length || bueros.length ? "Gerade niemand dran. Alle sind erledigt, haben eine spätere Wiedervorlage oder keine Telefonnummer." : "Noch keine Kontakte in diesem Bereich."}</p>`}
        ${anrufe.length > AKQ_KURZ + 1 ? `<button class="tag-mehr" id="akq-mehr-a">${AKQ.alleAnrufe ? (anrufe.length > 60 ? `Weniger zeigen (60 von ${anrufe.length} sichtbar)` : "Weniger zeigen") : `${anrufe.length - AKQ_KURZ - 1} weitere zeigen`}</button>` : ""}
        ${briefe ? `<div class="akq-dazu"><span>${briefe} ${briefe === 1 ? "Brief ist" : "Briefe sind"} fällig</span><button class="btn klein" id="akq-briefe">Drucken</button></div>` : ""}
        ${ohneTel ? `<div class="akq-dazu"><span>${ohneTel} ${ohneTel === 1 ? "Büro" : "Büros"} noch ohne Telefonnummer</span><button class="btn klein" id="akq-ohne">Nummern suchen</button></div>` : ""}
        ${briefeB ? `<div class="akq-dazu"><span>${briefeB === 1 ? "1 Brief" : `${briefeB} Briefe`} an Büros ${briefeB === 1 ? "steht" : "stehen"} an</span><button class="btn klein" id="akq-briefe-b">Ansehen</button></div>` : ""}
      </section>
      <section class="akq-schritt" aria-label="Neue Chancen"><div class="akq-s-kopf"><h3>Neue Chancen</h3><span class="meta">${plan.neu.length || ""}</span></div>
        ${qZahl.size > 1 ? `<div class="akq-filter"><button class="chip ${AKQ.quelle ? "" : "blau"}" data-quelle="">Alle Quellen</button>${[...qZahl].sort((a, b) => b[1] - a[1]).map(([q, n]) => `<button class="chip ${AKQ.quelle === q ? "blau" : ""}" data-quelle="${esc(q)}">${esc(q)} ${n}</button>`).join("")}</div>` : ""}
        ${chancen.slice(0, AKQ.alleChancen ? 60 : AKQ_KURZ).map(chance).join("") || `<p class="meta">Nichts Neues. Der Agent sucht Montag bis Freitag früh. Eigene Funde trägst du oben mit „Chance eintragen“ ein.</p>`}
        ${chancen.length > AKQ_KURZ ? `<button class="tag-mehr" id="akq-mehr-c">${AKQ.alleChancen ? (chancen.length > 60 ? `Weniger zeigen (60 von ${chancen.length} sichtbar)` : "Weniger zeigen") : `${chancen.length - AKQ_KURZ} weitere zeigen`}</button>` : ""}
        ${laufend.length ? `<div class="akq-dazu"><span>${laufend.length} ${laufend.length === 1 ? "läuft" : "laufen"} schon${dran ? `, davon ${dran} heute dran` : ""}</span><button class="btn klein" id="akq-pipe">Zur Pipeline</button></div>` : ""}
      </section>
    </div>
    <details class="akq-zahlenblock" ${localStorage.getItem("akqZahlen") ? "open" : ""}><summary>Zahlen und Gebiet</summary><div class="akq-kacheln">
      <div class="karte akq-box"><h3>Diese Woche</h3>
        <div class="akq-zahlen"><div><b>${woche.kontakte}</b><span>Kontakte</span></div><div><b>${akqProz(woche.erreichtQuote)}</b><span>erreicht</span></div><div><b>${woche.interesse}</b><span>Interesse</span></div><div><b>${woche.probe + woche.partner + woche.kunde}</b><span>Projekte/Partner</span></div></div>
        <div class="meta">Letzte 30 Tage: ${monat.anruf} Anrufe, ${monat.brief} Briefe, ${monat.gespraech} Gespräche.${monat.erreicht ? ` Von den Erreichten hatten ${akqProz(monat.interesseQuote)} Interesse.` : ""}</div>
        <label class="akq-ziel">Tagesziel <input type="number" id="akq-ziel" min="1" max="100" value="${ziel}"> Kontakte</label></div>
      <div class="karte akq-box"><h3>Welche Quelle bringt etwas?</h3>${quellen.length ? `<div class="akq-quelle meta"><span>Letzte 30 Tage</span><span>gefunden</span><span>genutzt</span></div>${quellen.map((q) => `<div class="akq-quelle"><span>${esc(q.quelle)}</span><b>${q.n}</b><b>${q.genutzt}</b></div>`).join("")}` : `<p class="meta">In den letzten 30 Tagen kam nichts herein.</p>`}</div>
      <div class="karte akq-box"><h3>Wochen-Gebiet</h3>
        ${gebiete.length ? `<div class="akq-gebiete">${gebiete.map((g) => `<span class="chip blau">PLZ ${g}…</span>`).join("")}</div><p class="meta">${shkListe.filter(imGebiet).length} SHK-Betriebe · ${bueros.filter(imGebiet).length} Planungsbüros</p>`
        : `<p class="meta">Für diese Woche ist kein Gebiet geplant. Kontakte im Wochen-Gebiet rücken in der Anrufliste nach oben.</p>`}
        <div class="knoepfe">${gebiete.length ? "" : `<button class="btn klein haupt" id="akq-planen">Diese Woche planen</button>`}<button class="btn klein" id="akq-karte">Karte öffnen</button></div></div>
      <div class="karte akq-box"><h3>Beste Anrufzeit</h3>
        ${zeiten.length ? `<div class="akq-zeiten">${zeiten.map((z) => `<div class="${beste && z.std === beste.std ? "top" : ""}" title="${z.anruf} Anrufe, ${akqProz(z.quote)} erreicht"><i style="height:${Math.max(6, Math.round(z.quote * 56))}px"></i><span>${z.std}</span></div>`).join("")}</div><p class="meta">Am besten erreichst du sie um ${beste.std}–${beste.std + 1} Uhr (${akqProz(beste.quote)}).</p>`
        : `<p class="meta">Wird nach den ersten Anrufen berechnet (mindestens 3 Anrufe je Stunde).</p>`}</div>
      <div class="karte akq-box"><h3>Letzte 12 Wochen</h3>${akqRaster(proTag, ziel)}<div class="meta akq-legende"><i class="s0"></i>0 <i class="s1"></i>&lt;½ <i class="s2"></i>&lt;Ziel <i class="s3"></i>Ziel</div></div>
      ${trichter.length ? `<div class="karte akq-box"><h3>SHK-Betriebe nach Stand</h3>${trichter.map(([s, n]) => `<div class="akq-balken" data-s="${esc(s)}"><span>${esc(s)}</span><i style="width:${Math.round((n / tMax) * 100)}%"></i><b>${n}</b></div>`).join("")}</div>` : ""}
    </div></details>
  </div>`;

  akqBadge();
  const an = (id, fn) => { const x = $(id); if (x) x.onclick = fn; };
  const neu = () => { if (S.reiter === "akquise") akquise(el); };
  const start = (x) => { const l = anrufe.filter((y) => y.geht); akqAnrufen(l, Math.max(0, l.indexOf(x))); };
  const auf = (x) => { if (x.typ === "stelle") zeigeTreffer(x.d.id); else if (x.typ === "shk") { SHK.status = "Alle"; SHK.aktuell = x.id; S.suche = ""; geheZu("shk"); } else zeigeBuero(x.id); };
  el.querySelectorAll("[data-bereich]").forEach((x) => x.onclick = () => { localStorage.setItem("akqBereich", x.dataset.bereich); AKQ.quelle = ""; AKQ.alleAnrufe = AKQ.alleChancen = false; neu(); });
  el.querySelectorAll("[data-quelle]").forEach((x) => x.onclick = () => { AKQ.quelle = x.dataset.quelle; neu(); });
  el.querySelectorAll("[data-anruf]").forEach((x) => x.onclick = (e) => { e.stopPropagation(); start(anrufe[+x.dataset.anruf]); });
  el.querySelectorAll("[data-auf]").forEach((x) => x.onclick = (e) => { e.stopPropagation(); auf(anrufe[+x.dataset.auf]); });
  el.querySelectorAll("[data-chance]").forEach((x) => x.onclick = () => zeigeTreffer(chancen[+x.dataset.chance].d.id));
  el.querySelectorAll("[data-firma]").forEach((x) => x.onclick = async () => {
    const c = chancen[+x.dataset.firma], da = akqBueroDa(c.firma);
    x.disabled = true;
    try { await akqAlsBuero(c.d, !da); if (!da) { await akqGelesen(c, 1); neu(); } } catch (e) { x.disabled = false; toast("Nicht gespeichert: " + e.message, 5000); }
  });
  const status = async (c, st) => {
    const vorher = c.alle.map((d) => [d, { status: d.status || "Neu", gelesen: d.gelesen ? 1 : 0 }]);
    try { for (const [d, v] of vorher) await trefferAendern(d, { status: st, gelesen: 1 }, `Status: ${v.status} → ${st}`); }
    catch (e) { neu(); return toast("Nicht gespeichert: " + e.message, 5000); }
    neu();
    rueckgaengig(st === "Passt nicht" ? "Passt nicht, ausgeblendet" : "Gemerkt, steht jetzt in der Pipeline", async () => { for (const [d, v] of vorher) await trefferAendern(d, v, `Status: ${st} → ${v.status}`); neu(); });
  };
  el.querySelectorAll("[data-weg]").forEach((x) => x.onclick = () => { x.disabled = true; status(chancen[+x.dataset.weg], "Passt nicht"); });
  el.querySelectorAll("[data-merken]").forEach((x) => x.onclick = () => { x.disabled = true; status(chancen[+x.dataset.merken], "Interessant"); });
  an("#akq-neu", () => akqChanceNeu(bereich));
  an("#akq-mehr-a", () => { AKQ.alleAnrufe = !AKQ.alleAnrufe; neu(); });
  an("#akq-mehr-c", () => { AKQ.alleChancen = !AKQ.alleChancen; neu(); });
  an("#akq-briefe", () => shkSerie(plan.briefeShk));
  an("#akq-ohne", () => akqAnrufen(plan.ohneTel.map((b) => ({ typ: "buero", id: b.id, b }))));
  an("#akq-briefe-b", () => { S.bStatus = "Alle"; S.suche = ""; S.bAktuell = plan.briefeBuero[0].id; geheZu("bueros"); });
  an("#akq-pipe", () => geheZu("pipeline"));
  an("#akq-karte", () => geheZu("karte"));
  an("#akq-planen", async () => { const t = await akqWochePlanen(); if (t) toast(t, 4000); neu(); });
  an("#akq-e-plz", () => einstellungen());
  an("#akq-e-bueros", () => akqBuerosLaden());
  an("#akq-e-finden", () => { geheZu("shk"); setTimeout(() => typeof shkQuellen === "function" && shkQuellen(), 50); });
  an("#akq-e-start", () => start());
  $(".akq-zahlenblock").ontoggle = (e) => localStorage.setItem("akqZahlen", e.target.open ? "1" : "");
  $("#akq-ziel").onchange = async (e) => {
    const n = Math.max(1, Math.min(100, parseInt(e.target.value, 10) || AKQ_ZIEL_STANDARD));
    S.einst.akq_tagesziel = String(n);
    await speichere("/einstellungen", "PUT", { akq_tagesziel: String(n) });
    neu();
  };
  el.querySelectorAll(".akq-balken").forEach((x) => x.onclick = () => { SHK.status = x.dataset.s; geheZu("shk"); });
}
// nach laden() sind die Treffer neue Objekte, deshalb über die Kennung holen
async function akqGelesen(c, wert) { for (const { id } of c.alle) { const d = S.treffer.find((x) => x.id === id); if (d) await trefferAendern(d, { gelesen: wert }); } }

// Planungsbüros im Umkreis aus OpenStreetMap übernehmen (Route /bueros/osm, dauert bis zu 1 Minute)
function akqBuerosLaden() {
  dialog(`<h2>Planungsbüros in der Nähe laden</h2>
    <p class="hinweis">Holt Ingenieur- und Architekturbüros rund um ${S.heimat ? "deinen Standort" : "Wermelskirchen (eigene PLZ unter Einstellungen)"}. Büros für Haustechnik kommen zuerst, danach die nächsten. Nur öffentliche Firmendaten, Doppelte werden nicht neu angelegt.</p>
    <div class="reihe"><div class="feld"><label>Umkreis (km)</label><input id="bo-km" type="number" min="5" max="300" value="50"></div>
      <div class="feld"><label>Höchstens neue Büros</label><input id="bo-max" type="number" min="1" max="1000" value="100"></div></div>
    <div class="knoepfe"><button class="btn haupt" id="bo-los">Büros übernehmen</button><button class="btn" id="zu">Schließen</button></div>
    <p class="meta" id="bo-erg" role="status"></p>
    <p class="meta">Daten © OpenStreetMap-Mitwirkende (ODbL), über den deutschen Server des FOSSGIS e. V.</p>`, (d) => {
    const k = $("#bo-los", d), erg = $("#bo-erg", d);
    k.onclick = async () => {
      const zahl = (id, min, max, sonst) => Math.min(max, Math.max(min, parseInt($(id, d).value, 10) || sonst));
      const h = S.heimat || [51.139, 7.217], max = zahl("#bo-max", 1, 1000, 100);
      k.disabled = true; k.textContent = "Lade … (bis zu 1 Minute)"; erg.textContent = "";
      try {
        const r = await speichere("/bueros/osm", "POST", { lat: h[0], lon: h[1], km: zahl("#bo-km", 5, 300, 50), max });
        if (!r.ok) throw new Error(r.fehler || "unbekannter Fehler");
        await laden(); render();
        erg.textContent = !r.gefunden ? "Im Umkreis nichts gefunden. Umkreis vergrößern und noch einmal versuchen."
          : `${r.neu} neue Büros übernommen, ${r.mit_telefon} davon mit Telefon${r.tga ? `, ${r.tga} für Haustechnik` : ""}. ${r.gefunden} im Umkreis gefunden, ${r.schon_da} waren schon da.${r.neu >= max ? " Noch einmal klicken holt die nächsten." : ""}`;
      } catch (e) { erg.textContent = "Hat nicht geklappt: " + e.message; }
      k.disabled = false; k.textContent = "Büros übernehmen";
    };
  });
}

// Eigener Fund: Empfehlung, Anruf, Kleinanzeige, LinkedIn … Landet mit Wiedervorlage in der Pipeline.
const AKQ_WOHER = ["Empfehlung", "Anruf", "Kleinanzeigen", "MyHammer", "LinkedIn", "Facebook-Gruppe", "Messe", "Alter Kunde"];
function akqChanceNeu(bereich) {
  const fach = bereich === "bim" ? "bim" : "heizlast";
  dialog(`<h2>Chance eintragen</h2><p class="meta">Für alles, was der Agent nicht findet. Nur du siehst das.</p>
    <div class="feld"><label>Was wird gesucht? *</label><input id="c-titel" placeholder="z. B. Heizlast für Mehrfamilienhaus"></div>
    <div class="reihe"><div class="feld"><label>Name oder Firma</label><input id="c-wer"></div><div class="feld"><label>Telefon</label><input id="c-tel" type="tel"></div></div>
    <div class="reihe"><div class="feld"><label>Leistung</label><select id="c-fach">${[["heizlast", "Heizlast"], ["bim", "BIM/CAD"], ["entwaesserung", "Entwässerung"]].map(([k, t]) => `<option value="${k}" ${k === fach ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="feld"><label>Woher?</label><input id="c-woher" list="c-woher-l" placeholder="z. B. Empfehlung"><datalist id="c-woher-l">${AKQ_WOHER.map((w) => `<option value="${w}">`).join("")}</datalist></div></div>
    <div class="reihe"><div class="feld"><label>PLZ und Ort</label><input id="c-ort"></div><div class="feld"><label>Melden am</label><input type="date" id="c-wv" value="${iso(heute())}"></div></div>
    <div class="feld"><label>Link oder Notiz</label><textarea id="c-notiz" style="min-height:60px"></textarea></div>
    <div class="knoepfe"><button class="btn haupt" id="ok">Eintragen</button><button class="btn" id="zu">Abbrechen</button></div>`, (d) => {
    const v = (id) => $("#c-" + id, d).value.trim();
    setTimeout(() => $("#c-titel", d).focus(), 30);
    $("#ok", d).onclick = async () => {
      if (!v("titel")) { toast("Bitte kurz eintragen, was gesucht wird"); return $("#c-titel", d).focus(); }
      const link = (v("notiz").match(/https?:\/\/\S+/) || [""])[0], f = v("fach");
      $("#ok", d).disabled = true;
      let r;
      try {
        r = await speichere("/eigen", "POST", { titel: v("titel"), auftraggeber: v("wer"), kontaktTel: v("tel"), ort: v("ort"), fachgebiet: f, bereich: akqBereichVonFach(f), quelle: v("woher"), link, beschreibung: v("notiz") });
      } catch { $("#ok", d).disabled = false; return; } // Meldung kommt von speichere(), Eingaben bleiben stehen
      d.remove();
      if (v("wv")) await speichere("/bearbeitung/" + encodeURIComponent(r.id), "PUT", { wiedervorlage: v("wv"), verlauf_eintrag: "Wiedervorlage: " + de(datum(v("wv"))) }).catch(() => {});
      await laden(); render();
      toast("Eingetragen. Am gewählten Tag steht es in „Dein Tag“.", 4500);
    };
  });
}

// [Kontakte heute, Tagesziel] für die Anrufliste
function akqHeuteZahl() {
  if (typeof SHK === "undefined" || !SHK.liste) return null;
  return [akqProTag(akqAktivitaeten(SHK.liste, S.bueros || []))[akqTag(heute())] || 0, akqZiel()];
}
// Zahl im Menü: offene Kontakte bis zum Tagesziel (nur werktags, nur wenn schon Daten da sind)
function akqBadge() {
  const k = document.querySelector('.reiter button[data-r="akquise"]');
  if (!k || typeof SHK === "undefined" || !SHK.liste) return;
  const alt = k.querySelector(".zahl"); if (alt) alt.remove();
  const tag = heute().getDay();
  if (tag === 0 || tag === 6) return;
  const n = akqProTag(akqAktivitaeten(SHK.liste, S.bueros || []))[akqTag(heute())] || 0;
  const rest = akqZiel() - n;
  if (rest > 0 && SHK.liste.length) k.insertAdjacentHTML("beforeend", `<span class="zahl blau">${rest}</span>`);
}

// --- Reiter Büros aufwerten: Status-Trichter mit Zahlen, Filter „Wiedervorlage fällig“, Hilfe bei leerer Liste ---
function akqBuerosAufwerten(el) {
  if (!el || typeof BUERO_STATUS === "undefined") return;
  const alle = S.bueros || [], h = heute();
  const zahl = (st) => alle.filter((b) => b.status === st).length;
  const wv = alle.filter((b) => b.wv_d && b.wv_d <= h && b.status !== "Kein Interesse / Sperre").length;
  const knoepfe = el.querySelector(".knoepfe");
  if (!knoepfe) return;
  const leiste = document.createElement("div");
  leiste.className = "shk-trichter akq-btrichter";
  const reihe = BUERO_STATUS.filter((st) => st !== "Kein Interesse / Sperre" && st !== "Kein Bedarf");
  leiste.innerHTML = `<button class="chip ${S.bStatus === "Alle" ? "blau" : ""}" data-s="Alle">Alle ${alle.length}</button>`
    + reihe.map((st) => `<button class="chip ${S.bStatus === st ? "blau" : BUERO_AKTIV.has(st) && zahl(st) ? "gruen" : ""}" data-s="${esc(st)}">${esc(st)} ${zahl(st)}</button>`).join("<span class='shk-pfeil'>›</span>")
    + (wv ? `<button class="chip ${S.bStatus === "WV fällig" ? "blau" : "rot"}" data-s="WV fällig">Wiedervorlage fällig ${wv}</button>` : "")
    + (zahl("Kein Bedarf") ? `<button class="chip ${S.bStatus === "Kein Bedarf" ? "blau" : ""}" data-s="Kein Bedarf">Kein Bedarf ${zahl("Kein Bedarf")}</button>` : "")
    + (zahl("Kein Interesse / Sperre") ? `<button class="chip ${S.bStatus === "Kein Interesse / Sperre" ? "blau" : ""}" data-s="Kein Interesse / Sperre">Gesperrt ${zahl("Kein Interesse / Sperre")}</button>` : "");
  knoepfe.after(leiste);
  leiste.querySelectorAll("[data-s]").forEach((x) => x.onclick = () => { S.bStatus = x.dataset.s; S.grenze = 60; render(); });
  if (!alle.length) {
    const l = $("#bliste", el);
    if (l) l.innerHTML = `<div class="karte akq-box akq-erste"><h3>Noch keine Planungsbüros</h3>
      <div class="akq-e"><span class="akq-haken"></span><div><b>Liste importieren</b><div class="meta">CSV mit Name, Straße, PLZ/Ort (z. B. die Büroliste NRW aus den Projektdateien, Ordner kaltakquise).</div></div><button class="btn klein" id="akq-bcsv">CSV importieren</button></div>
      <div class="akq-e"><span class="akq-haken"></span><div><b>Gewinner aus Zuschlägen übernehmen</b><div class="meta">In „Akquise heute“ unter „Neue Chancen“ mit einem Klick als Büro anlegen.</div></div><button class="btn klein" id="akq-bakq">Akquise heute</button></div>
      <div class="akq-e"><span class="akq-haken"></span><div><b>Einzeln anlegen</b><div class="meta">Büro aus Empfehlung, Messe oder Website.</div></div><button class="btn klein" id="akq-bneu">＋ Büro</button></div></div>`;
    if ($("#akq-bcsv")) $("#akq-bcsv").onclick = () => { const f = $("#bcsv"); if (f) f.click(); };
    if ($("#akq-bakq")) $("#akq-bakq").onclick = () => geheZu("akquise");
    if ($("#akq-bneu")) $("#akq-bneu").onclick = () => typeof bueroNeu === "function" && bueroNeu();
  } else if (S.bStatus === "WV fällig") {
    const m = $("#bliste .meta", el); if (m) m.textContent = m.textContent.replace("Büros", "Büros mit fälliger Wiedervorlage");
  }
}

// --- In die App einhängen (ohne app.js zu ändern) ---
(function akqEinhaengen() {
  const st = document.createElement("style");
  st.textContent = `.akq { display: flex; flex-direction: column; gap: 16px; }
    .akq-ring { width: 128px; height: 128px; display: block; }
    .akq-ring-hg { fill: none; stroke: var(--flaeche2); stroke-width: 12; }
    .akq-ring-vg { fill: none; stroke: var(--akzent); stroke-width: 12; stroke-linecap: round; transition: stroke-dasharray .6s ease; }
    .akq-ring-vg.voll { stroke: var(--gruen); }
    .akq-ring-zahl { font-size: 34px; font-weight: 700; fill: var(--text); }
    .akq-ring-ziel { font-size: 13px; fill: var(--text2); }
    .akq-ziel { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--text2); margin-left: auto; }
    .akq-ziel input { width: 58px; padding: 4px 6px; border: 1px solid var(--rand); border-radius: 8px; color: inherit; }
    .akq-raster-box { text-align: right; }
    .akq-raster { display: flex; gap: 3px; margin: 6px 0 4px; justify-content: flex-end; }
    .akq-woche { display: flex; flex-direction: column; gap: 3px; }
    .akq-raster i, .akq-legende i { display: block; width: 12px; height: 12px; border-radius: 3px; background: var(--flaeche2); }
    .akq-legende { display: flex; gap: 4px; align-items: center; justify-content: flex-end; font-size: 11px; }
    .akq-legende i { display: inline-block; width: 10px; height: 10px; margin-left: 6px; }
    .akq i.s1 { background: color-mix(in srgb, var(--gruen) 30%, var(--flaeche2)); }
    .akq i.s2 { background: color-mix(in srgb, var(--gruen) 60%, var(--flaeche2)); }
    .akq i.s3 { background: var(--gruen); }
    .akq i.zukunft { background: transparent; border: 1px dashed var(--rand); }
    .akq i.heute { outline: 2px solid var(--akzent); outline-offset: 1px; }
    .akq-spalten { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
    .akq-kopf { display: flex; align-items: center; gap: 10px 14px; flex-wrap: wrap; }
    .akq-kopf .segment button { font-size: 14px; } .akq-kopf .segment .meta { font-size: 12px; }
    .akq-heute { margin-left: auto; display: flex; align-items: center; gap: 10px; font-size: 13.5px; color: var(--text2); }
    .akq-heute i { display: block; width: 90px; height: 8px; border-radius: 4px; background: var(--flaeche2); overflow: hidden; }
    .akq-heute i::before { content: ""; display: block; height: 100%; width: var(--q); background: var(--akzent); border-radius: 4px; }
    .akq-heute.voll i::before { background: var(--gruen); }
    .akq-jetzt { display: flex; align-items: center; gap: 20px; padding: 18px 20px; border-color: var(--akzent-rand); background: linear-gradient(135deg, var(--weiss) 55%, var(--akzent-hell)); }
    .akq-jetzt > div { flex: 1; min-width: 0; } .akq-jetzt h2 { margin: 2px 0 4px; font-size: 21px; overflow-wrap: anywhere; } .akq-jetzt p { margin: 0; }
    .akq-jetzt .btn.haupt { font-size: 16px; padding: 11px 20px; }
    .akq-c { display: flex; gap: 10px; align-items: flex-start; padding: 11px 0; border-top: 1px solid var(--linie); }
    .akq-c-text { flex: 1; min-width: 0; border: 0; background: none; padding: 0; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
    .akq-c-text b { display: block; font-weight: 600; } .akq-c-text:hover b { color: var(--akzent); }
    .akq-c-titel { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 2px 0 4px; }
    .akq-c .knoepfe { margin: 0; flex: none; gap: 6px; flex-wrap: nowrap; }
    .akq-filter { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 8px; }
    .akq-dazu { display: flex; align-items: center; gap: 8px; padding: 9px 0 0; margin-top: 6px; border-top: 1px solid var(--linie); font-size: 13.5px; color: var(--text2); } .akq-dazu .btn { margin-left: auto; flex: none; }
    .akq-zahlenblock > summary { cursor: pointer; color: var(--text2); font-weight: 600; font-size: 14px; padding: 6px 2px; }
    .akq-kacheln { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; margin-top: 8px; align-items: start; }
    .akq-quelle { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 12px; padding: 4px 0; font-size: 13.5px; } .akq-quelle span:first-child { overflow: hidden; text-overflow: ellipsis; }
    .akq-plan { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .akq-hinweis { margin: 0 0 6px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    @media (max-width: 640px) { .akq-schritt { padding: 12px; } }
    .akq-schritt { background: var(--weiss); border: 1px solid var(--rand); border-radius: var(--radius); padding: 14px 16px; box-shadow: var(--schatten); }
    .akq-s-kopf { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
    .akq-s-kopf h3 { margin: 0; font-size: 15px; flex: 0 1 auto; }
    .akq-s-kopf .btn { margin-left: auto; }
    .akq-leer { margin: 0 0 0 36px; }
    .akq-zeile { display: flex; align-items: center; gap: 10px; padding: 8px 10px; margin: 0 -6px; border-radius: 8px; cursor: pointer; }
    .akq-zeile:hover { background: var(--hell); }
    .akq-z-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .akq-z-text b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .akq-box, .akq-erste { padding: 14px 16px; }
    .akq-erste h3 { margin: 0 0 8px; font-size: 15px; }
    .akq-e { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--linie); }
    .akq-e > div { flex: 1; }
    .akq-e.ok b { text-decoration: line-through; color: var(--text2); font-weight: 500; }
    .akq-haken { flex: 0 0 22px; height: 22px; border-radius: 50%; border: 2px solid var(--rand); display: grid; place-items: center; font-size: 12px; color: #fff; }
    .akq-e.ok .akq-haken { background: var(--gruen); border-color: var(--gruen); }
    .akq-seite { display: flex; flex-direction: column; gap: 12px; }
    .akq-box h3 { margin: 0 0 8px; font-size: 14px; }
    .akq-box p { margin: 6px 0; }
    .akq-gebiete { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; }
    .akq-zahlen { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 8px; text-align: center; }
    .akq-zahlen b { display: block; font-size: 19px; }
    .akq-zahlen span { font-size: 11px; color: var(--text2); }
    .akq-zeiten { display: flex; align-items: flex-end; gap: 4px; height: 76px; }
    .akq-zeiten div { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; font-size: 11px; color: var(--text2); }
    .akq-zeiten i { display: block; width: 100%; max-width: 22px; border-radius: 4px 4px 0 0; background: var(--akzent-rand); }
    .akq-zeiten .top i { background: var(--gruen); }
    .akq-balken { display: grid; grid-template-columns: 110px 1fr 28px; gap: 8px; align-items: center; font-size: 12.5px; padding: 2px 0; cursor: pointer; }
    .akq-balken i { display: block; height: 10px; min-width: 2px; border-radius: 5px; background: var(--akzent); }
    .akq-balken b { text-align: right; }
    @media (max-width: 1100px) { .akq-spalten { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 640px) { .akq-jetzt { flex-direction: column; align-items: stretch; } .akq-jetzt .btn { justify-content: center; min-height: 46px; }
      .akq-kopf .segment { width: 100%; order: 3; } .akq-kopf .segment button { flex: 1; justify-content: center; min-height: 40px; padding: 7px 6px; white-space: nowrap; }
      .akq-c { flex-wrap: wrap; } .akq-c .knoepfe { width: 100%; } .akq-c .knoepfe .btn, .akq-zeile .btn { min-height: 38px; } }`;
  document.head.appendChild(st);
  const akq = REITER.find(([g]) => g === "Akquise");
  if (akq && !akq[1].some(([k]) => k === "akquise")) akq[1].unshift(["akquise", "Akquise heute", "ziel"]);
  REITER_NAME.akquise = "Akquise heute";
  const altInhalt = inhalt, altRender = render;
  inhalt = function () {
    if (S.reiter === "akquise") return akquise($("#inhalt"));
    const r = altInhalt();
    if (S.reiter === "bueros") akqBuerosAufwerten($("#inhalt"));
    return r;
  };
  // Büro-Filter „WV fällig“ (das Auswahlfeld oben kennt nur echte Status)
  if (typeof gefilterteBueros === "function") {
    const altFilter = gefilterteBueros;
    gefilterteBueros = function () {
      if (S.bStatus !== "WV fällig") return altFilter();
      S.bStatus = "Alle";
      try { return altFilter().filter((b) => b.wv_d && b.wv_d <= heute() && b.status !== "Kein Interesse / Sperre").sort((a, b) => a.wv_d - b.wv_d); }
      finally { S.bStatus = "WV fällig"; }
    };
  }
  render = function () {
    const i = window.ICON;
    if (i && !i.ziel) i.ziel = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>';
    altRender();
    if (S.reiter === "akquise") { const f = document.querySelector(".filter"); if (f) f.remove(); const fa = $("#fach"); if (fa) fa.remove(); }
    akqBadge();
  };
})();
