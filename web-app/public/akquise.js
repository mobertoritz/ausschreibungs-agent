// =====================================================================
//  Auftragsmanager – Reiter „Akquise heute“ (Akquise-Cockpit)
//  Ein Blick am Morgen: Was bringt heute Geld? Wie bei Pipedrive „Focus“, HubSpot „Sequences“ oder Close „Power Dialer“,
//  aber ohne Massenmails (UWG § 7): Mo ruft selbst an und schreibt Briefe.
//  - Tagesziel (Kontakte = Anrufe + Briefe) mit Fortschrittsring, Serie in Werktagen und Wochenraster
//  - Tagesplan in fester Reihenfolge: 1. warm nachhaken, 2. Anrufblock nach Lead-Score, 3. fällige Briefe, 4. neue Auftraggeber vom Agenten
//  - Wochen-Gebiet aus dem Reiter Karte, Erfolgsquoten und beste Anrufzeit aus dem Verlauf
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

// Tagesplan: vier Schritte, jeweils Einträge mit Typ und Aktion
function akqPlan() {
  const h = heute(), shk = (typeof SHK !== "undefined" && SHK.liste) || [];
  const woche = typeof shkWochenGebiete === "function" ? shkWochenGebiete() : new Set();
  const score = (b) => (typeof shkScore === "function" ? shkScore(b, woche).punkte : 50);
  const faellig = (x) => x.wv_d && x.wv_d <= h;
  const warm = [
    ...shk.filter((b) => faellig(b) && (b.einwand === "Interesse" || ["Gespräch", "Probeprojekt", "Partner"].includes(b.status) || (b.status === "Angerufen" && b.telefon)))
      .map((b) => ({ typ: "shk", id: b.id, name: b.name, meta: `${b.status}${b.ansprechpartner ? " · " + b.ansprechpartner : ""} · WV ${de(b.wv_d)}`, tel: b.telefon, punkte: score(b) })),
    ...(S.bueros || []).filter((b) => faellig(b) && ["Gespräch", "Antwort erhalten", "Kunde"].includes(b.status))
      .map((b) => ({ typ: "buero", id: b.id, name: b.name, meta: `${b.status} · WV ${de(b.wv_d)}`, tel: b.telefon, punkte: 80 })),
  ].sort((a, b) => b.punkte - a.punkte);
  const warmIds = new Set(warm.map((x) => x.id));
  const anrufe = (typeof shkAnrufQueue === "function" ? shkAnrufQueue(shk) : []).filter((b) => !warmIds.has(b.id));
  // Büros: anrufen (allgemein fragen, ob sie etwas haben); Brief nur, wenn keine Telefonnummer da ist
  const anrufeBuero = (typeof bAnrufQueue === "function" ? bAnrufQueue(S.bueros || []) : []).filter((b) => !warmIds.has(b.id));
  const telIds = new Set(anrufeBuero.map((b) => b.id));
  const briefeShk = shk.filter((b) => b.strasse && b.ort && ((b.status === "Brief 1 geschickt" && faellig(b)) || (b.status === "Brief geplant")));
  const briefeBuero = (S.bueros || []).filter((b) => !b.telefon && !telIds.has(b.id) && ((faellig(b) && ["Brief geschickt", "Neu", "Brief geplant"].includes(b.status)) || (!b.wv_d && b.status === "Brief geplant")));
  const neu = (S.treffer || []).filter((d) => !d.gelesen && ["Zuschlag", "Stellenanzeige"].includes(d.art) && (d.gewinner || d.auftraggeber))
    .sort((a, b) => (b.punkte || 0) - (a.punkte || 0));
  return { warm, anrufe, anrufeBuero, briefeShk, briefeBuero, neu, woche };
}

// Firma hinter einem Treffer: Gewinner (Zuschlag) oder Auftraggeber (Stellenanzeige)
const akqFirma = (d) => String(d.gewinner || d.auftraggeber || "").split(";")[0].trim();
const akqBueroDa = (name) => typeof bueroId === "function" && (S.bueros || []).some((b) => b.id === bueroId(name));
const AKQ_LEISTUNG = { entwaesserung: "Entwässerung", heizlast: "Heizlast", bim: "BIM" };
// Gewinner/Auftraggeber als Büro anlegen (mit Bezug auf den Treffer) und gleich öffnen; Brief dann mit einem Klick im Büro
async function akqAlsBuero(d) {
  const name = akqFirma(d);
  if (!name) return;
  if (!akqBueroDa(name)) {
    // Zuschlag: kein Anlass-Satz (das Los ist nur Info für Mo, er fragt allgemein nach)
    const bezug = d.art === "Zuschlag" ? "" : `Sie suchen derzeit Unterstützung („${String(d.titel || "").slice(0, 100)}“).`;
    const eindeutig = d.art === "Zuschlag" && !String(d.gewinner || "").includes(";");
    await speichere("/bueros", "POST", { bueros: [{ name, leistung: AKQ_LEISTUNG[d.fachgebiet] || "", bezug,
      // Zuschlag: Anschrift des Gewinners aus der Bekanntmachung; Stellenanzeige: Ort der Anzeige
      ort: eindeutig ? d.gewinnerOrt || "" : d.art === "Stellenanzeige" ? [d.plz, d.ort].filter(Boolean).join(" ") : "",
      ...(eindeutig ? { strasse: d.gewinnerStrasse || "", telefon: d.gewinnerTel || "", web: d.gewinnerWeb || "" } : {}),
      herkunft: { id: d.id, titel: d.titel, auftraggeber: d.auftraggeber, fachgebiet: d.fachgebiet } }] });
    if (typeof laden === "function") await laden();
    toast(eindeutig && d.gewinnerTel ? `${name} als Büro angelegt, mit Telefon aus der Bekanntmachung. Anrufen und fragen, ob sie etwas haben.` : `${name} als Büro angelegt. Telefonnummer aus dem Impressum ergänzen, dann anrufen.`, 5000);
  }
  zeigeBuero(bueroId(name));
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

async function akquise(el) {
  if (typeof SHK !== "undefined" && !SHK.liste) {
    el.innerHTML = `<p class="laden">Lade Akquise …</p>`;
    try { await shkLaden(); } catch (e) { el.innerHTML = `<p class="laden">Fehler: ${esc(e.message)}</p>`; return; }
  }
  const shkListe = (typeof SHK !== "undefined" && SHK.liste) || [];
  const akt = akqAktivitaeten(shkListe, S.bueros || []);
  const proTag = akqProTag(akt), ziel = akqZiel(), h = heute();
  const heuteN = proTag[akqTag(h)] || 0, serie = akqSerie(proTag, ziel);
  const montag = new Date(h); montag.setDate(montag.getDate() - ((montag.getDay() + 6) % 7));
  const vor30 = new Date(h); vor30.setDate(vor30.getDate() - 29);
  const woche = akqStatistik(akt, akqTag(montag)), monat = akqStatistik(akt, akqTag(vor30));
  const heuteSt = akqStatistik(akt, akqTag(h));
  const plan = akqPlan();
  const rest = Math.max(0, ziel - heuteN);
  const block = plan.anrufe.slice(0, Math.max(rest, 5));
  const zeiten = akqBesteZeit(akt);
  const beste = zeiten.length ? zeiten.reduce((a, b) => (b.quote > a.quote ? b : a)) : null;
  const gebiete = [...plan.woche].sort();
  const imGebiet = (x) => x.plz && plan.woche.has(String(x.plz).slice(0, 2));
  const gShk = shkListe.filter(imGebiet), gBuero = (S.bueros || []).filter(imGebiet);
  const gOffen = gShk.filter((b) => b.status === "Neu").length;
  const spruch = heuteN >= ziel ? "Tagesziel geschafft. Alles ab jetzt ist Bonus." : heuteN ? `Noch ${rest} bis zum Tagesziel.` : h.getDay() === 0 || h.getDay() === 6 ? "Wochenende: Briefe vorbereiten geht immer." : "Der erste Anruf ist der schwerste. Danach läuft es.";
  const trichter = typeof SHK_TRICHTER !== "undefined" ? SHK_TRICHTER.map((s) => [s, shkListe.filter((b) => b.status === s).length]) : [];
  const tMax = Math.max(1, ...trichter.map(([, n]) => n));

  // Erste Schritte, solange noch nichts los ist (statt lauter Nullen)
  const schritte = [
    [!!S.heimat, "Deine Postleitzahl eintragen", "Damit Entfernungen, Umkreis und der Lead-Score stimmen.", "akq-e-plz", "Einstellungen"],
    [shkListe.length > 0, "Betriebe in deiner Nähe holen", "Heizungsbauer aus OpenStreetMap im Umkreis übernehmen (ein Klick, kostenlos).", "akq-e-finden", "Betriebe finden"],
    [gebiete.length > 0, "Wochen-Gebiet festlegen", "Deutschland Stück für Stück: Diese Woche sind diese PLZ-Gebiete dran.", "akq-e-karte", "Diese Woche planen"],
    [akt.length > 0, "Ersten Anrufblock machen", "Die App gibt dir die besten Betriebe der Reihe nach, du trägst nur das Ergebnis ein.", "akq-e-start", "Anrufblock starten"],
  ];
  const ersteSchritte = schritte.every(([ok]) => ok) || akt.length > 20 ? "" : `<div class="karte akq-erste"><h3>So startest du mit der Akquise</h3>
    ${schritte.map(([ok, t, txt, id, knopf]) => `<div class="akq-e ${ok ? "ok" : ""}"><span class="akq-haken">${ok ? "✓" : ""}</span><div><b>${t}</b><div class="meta">${txt}</div></div>${ok ? "" : `<button class="btn klein" id="${id}">${knopf}</button>`}</div>`).join("")}</div>`;

  const zeile = (x, knopf) => `<div class="akq-zeile" data-typ="${x.typ}" data-id="${esc(x.id)}">
      <div class="akq-z-text"><b>${esc(x.name)}</b><span class="meta">${esc(x.meta || "")}</span></div>
      ${x.punkte != null && x.typ === "shk" ? `<span class="chip ${typeof shkScoreFarbe === "function" ? shkScoreFarbe(x.punkte) : ""}">★ ${x.punkte}</span>` : ""}
      ${knopf || ""}</div>`;
  const tel = (t) => t ? `<a class="btn klein" href="tel:${esc(String(t).replace(/[^\d+]/g, ""))}" data-stop="1">📞</a>` : "";
  const schritt = (nr, titel, n, inhalt, aktion, leer) => `<section class="akq-schritt ${n ? "" : "fertig"}">
      <div class="akq-s-kopf"><span class="akq-nr">${n ? nr : "✓"}</span><h3>${titel}</h3><span class="meta">${n || ""}</span>${n && aktion ? aktion : ""}</div>
      ${n ? inhalt : `<p class="meta akq-leer">${leer}</p>`}</section>`;

  el.innerHTML = `<div class="akq">
    <div class="akq-held karte">
      <div class="akq-ring-box">${akqRing(heuteN, ziel)}</div>
      <div class="akq-held-text">
        <h2>Akquise heute</h2>
        <p class="akq-spruch">${esc(spruch)}</p>
        <div class="akq-mini">
          <span title="Werktage in Folge mit erreichtem Tagesziel">🔥 <b>${serie}</b> ${serie === 1 ? "Tag" : "Tage"} Serie</span>
          <span>📞 <b>${heuteSt.anruf}</b> Anrufe</span><span>✉ <b>${heuteSt.brief}</b> Briefe</span>
          ${heuteSt.interesse ? `<span class="akq-gut">✓ <b>${heuteSt.interesse}</b> mit Interesse</span>` : ""}
        </div>
        <div class="knoepfe">
          ${block.length ? `<button class="btn haupt gross" id="akq-start">▶ Anrufblock starten (${block.length})</button>` : ""}
          ${plan.briefeShk.length ? `<button class="btn" id="akq-briefe">✉ ${plan.briefeShk.length} Briefe drucken</button>` : ""}
          <label class="akq-ziel">Tagesziel <input type="number" id="akq-ziel" min="1" max="100" value="${ziel}"> Kontakte</label>
        </div>
      </div>
      <div class="akq-raster-box"><div class="meta">Letzte 12 Wochen</div>${akqRaster(proTag, ziel)}
        <div class="meta akq-legende"><i class="s0"></i>0 <i class="s1"></i>&lt;½ <i class="s2"></i>&lt;Ziel <i class="s3"></i>Ziel</div></div>
    </div>

    ${ersteSchritte}
    <div class="akq-spalten">
      <div class="akq-plan">
        ${schritt(1, "Warm: zurückrufen und nachhaken", plan.warm.length,
          plan.warm.slice(0, 8).map((x) => zeile(x, tel(x.tel) + (x.typ === "shk" ? `<button class="btn klein" data-stop="1" data-ergebnis="${esc(x.id)}">Ergebnis</button>` : ""))).join("") + (plan.warm.length > 8 ? `<div class="meta">… und ${plan.warm.length - 8} weitere</div>` : ""),
          "", "Niemand wartet gerade auf deinen Rückruf.")}
        ${schritt(2, "Anrufblock: die besten Betriebe zuerst", plan.anrufe.length + plan.anrufeBuero.length,
          (S.heimat ? "" : `<p class="hinweis akq-hinweis">Ohne deine Postleitzahl kennt die App keine Entfernungen, deshalb haben viele Betriebe gleich viele Punkte. <button class="btn klein" id="akq-plz2">PLZ eintragen</button></p>`)
          + block.slice(0, 6).map((b) => zeile({ typ: "shk", id: b.id, name: b.name, meta: [[b.plz, b.ortname].filter(Boolean).join(" "), b.km != null ? b.km + " km" : "", b.status !== "Neu" ? b.status : "", typeof shkVersuche === "function" && shkVersuche(b) ? shkVersuche(b) + "× nicht erreicht" : ""].filter(Boolean).join(" · "), punkte: shkScore(b, plan.woche).punkte }, tel(b.telefon))).join("")
          + (plan.anrufe.length > 6 ? `<div class="meta">… insgesamt ${plan.anrufe.length} anrufbar. Sortiert nach Lead-Score (Interesse, Wärmepumpe, Nähe, Wochen-Gebiet).</div>` : "")
          + (plan.anrufeBuero.length ? `<div class="akq-unter"><b>Planungsbüros</b><span class="meta">anrufen, allgemein fragen, ob sie etwas haben, Mail danach</span><button class="btn klein haupt" id="akq-bstart">▶ Büros anrufen (${plan.anrufeBuero.length})</button></div>`
            + plan.anrufeBuero.slice(0, 4).map((b) => zeile({ typ: "buero", id: b.id, name: b.name, meta: [[b.plz, b.ortname].filter(Boolean).join(" "), b.leistung, typeof bNochmal === "function" && bNochmal(b) ? "nochmal anrufen (" + bVersuche(b) + "× nicht erreicht)" : b.status !== "Neu" ? b.status : ""].filter(Boolean).join(" · ") }, tel(b.telefon))).join("")
            + (plan.anrufeBuero.length > 4 ? `<div class="meta">… und ${plan.anrufeBuero.length - 4} weitere Büros</div>` : "") : ""),
          plan.anrufe.length ? `<button class="btn klein haupt" id="akq-start2">▶ Starten</button>` : "",
          shkListe.length || (S.bueros || []).length ? "Alle mit Telefonnummer sind durch oder haben eine spätere Wiedervorlage." : `Noch keine Betriebe. <button class="btn klein" id="akq-finden">Betriebe finden</button>`)}
        ${schritt(3, "Briefe, die heute raus sollten", plan.briefeShk.length + plan.briefeBuero.length,
          plan.briefeShk.slice(0, 5).map((b) => zeile({ typ: "shk", id: b.id, name: b.name, meta: b.status === "Brief 1 geschickt" ? "Nachfassbrief fällig" : "Erstbrief geplant", punkte: shkScore(b, plan.woche).punkte },
            `<button class="btn klein" data-stop="1" data-brief="${esc(b.id)}">✉ Brief</button>`)).join("")
          + plan.briefeBuero.slice(0, 5).map((b) => zeile({ typ: "buero", id: b.id, name: b.name, meta: `Planungsbüro · ${b.status}${b.wv_d ? " · WV " + de(b.wv_d) : ""}` })).join(""),
          plan.briefeShk.length ? `<button class="btn klein" id="akq-briefe2">Drucken</button>` : "",
          "Keine Briefe fällig.")}
        ${schritt(4, "Neue Auftraggeber vom Agenten", plan.neu.length,
          plan.neu.slice(0, 6).map((d) => { const n = akqFirma(d), da = akqBueroDa(n); return zeile({ typ: "treffer", id: d.id, name: n, meta: `${d.art}${d.ort ? " · " + d.ort : ""} · ${d.titel || ""}`.slice(0, 140) },
            `<button class="btn klein ${da ? "" : "haupt"}" data-stop="1" data-firma="${esc(d.id)}">${da ? "Büro öffnen" : "＋ Als Büro"}</button>`); }).join("")
          + (plan.neu.length > 6 ? `<div class="meta">… und ${plan.neu.length - 6} weitere unter Aufträge</div>` : ""),
          "", "Keine ungelesenen Zuschläge oder Stellenanzeigen. Der Agent liefert Mo–Fr morgens neue.")}
      </div>

      <aside class="akq-seite">
        <div class="karte akq-box">
          <h3>Wochen-Gebiet</h3>
          ${gebiete.length ? `<div class="akq-gebiete">${gebiete.map((g) => `<span class="chip blau">PLZ ${g}…</span>`).join("")}</div>
            <p class="meta">${gShk.length} SHK-Betriebe (${gOffen} noch neu) · ${gBuero.length} Planungsbüros</p>
            ${gShk.length ? "" : `<p class="meta">In diesem Gebiet sind noch keine Betriebe: im Reiter SHK-Partner „Betriebe finden“.</p>`}`
          : `<p class="meta">Für diese Woche ist kein Gebiet geplant. „Diese Woche planen“ nimmt die nächsten offenen PLZ-Gebiete ab deinem Standort. Betriebe darin bekommen +12 Punkte im Lead-Score.</p>`}
          <div class="knoepfe">${gebiete.length ? "" : `<button class="btn klein haupt" id="akq-planen">Diese Woche planen</button>`}<button class="btn klein" id="akq-karte">Karte öffnen</button></div>
        </div>
        <div class="karte akq-box">
          <h3>Diese Woche</h3>
          <div class="akq-zahlen">
            <div><b>${woche.kontakte}</b><span>Kontakte</span></div>
            <div><b>${akqProz(woche.erreichtQuote)}</b><span>erreicht</span></div>
            <div><b>${woche.interesse}</b><span>Interesse</span></div>
            <div><b>${woche.probe + woche.partner + woche.kunde}</b><span>Projekte/Partner</span></div>
          </div>
          <div class="meta">Letzte 30 Tage: ${monat.anruf} Anrufe, ${monat.brief} Briefe, ${monat.gespraech} Gespräche, ${monat.probe} Probeprojekte${monat.antwort ? `, ${monat.antwort} Antworten von Büros` : ""}. ${monat.erreicht ? `Von den Erreichten hatten ${akqProz(monat.interesseQuote)} Interesse.` : ""}</div>
        </div>
        <div class="karte akq-box">
          <h3>Beste Anrufzeit</h3>
          ${zeiten.length ? `<div class="akq-zeiten">${zeiten.map((z) => `<div class="${beste && z.std === beste.std ? "top" : ""}" title="${z.anruf} Anrufe, ${akqProz(z.quote)} erreicht"><i style="height:${Math.max(6, Math.round(z.quote * 56))}px"></i><span>${z.std}</span></div>`).join("")}</div>
            <p class="meta">Am besten erreichst du Betriebe um ${beste.std}–${beste.std + 1} Uhr (${akqProz(beste.quote)}).</p>`
          : `<p class="meta">Wird nach den ersten Anrufen berechnet (mind. 3 Anrufe je Stunde). Erfahrungswert bei Handwerkern: 7–8 Uhr vor der Baustelle oder 12–13 Uhr.</p>`}
        </div>
        ${trichter.length ? `<div class="karte akq-box"><h3>SHK-Trichter</h3>
          ${trichter.map(([s, n]) => `<div class="akq-balken" data-s="${esc(s)}"><span>${esc(s)}</span><i style="width:${Math.round((n / tMax) * 100)}%"></i><b>${n}</b></div>`).join("")}</div>` : ""}
      </aside>
    </div>
  </div>`;

  akqBadge();
  // Aktionen
  const starte = () => { if (typeof shkAnrufliste === "function") shkAnrufliste(block); };
  for (const id of ["#akq-start", "#akq-start2"]) if ($(id)) $(id).onclick = starte;
  if ($("#akq-bstart")) $("#akq-bstart").onclick = () => bAnrufDialog(plan.anrufeBuero);
  for (const id of ["#akq-briefe", "#akq-briefe2"]) if ($(id)) $(id).onclick = () => shkSerie(plan.briefeShk);
  if ($("#akq-finden")) $("#akq-finden").onclick = () => { geheZu("shk"); setTimeout(() => typeof shkQuellen === "function" && shkQuellen(), 50); };
  $("#akq-karte").onclick = () => geheZu("karte");
  if ($("#akq-planen")) $("#akq-planen").onclick = async () => { const t = await akqWochePlanen(); if (t) toast(t, 4000); akquise(el); };
  if ($("#akq-e-karte")) $("#akq-e-karte").onclick = async () => { const t = await akqWochePlanen(); if (t) toast(t, 4000); akquise(el); };
  el.querySelectorAll("[data-firma]").forEach((x) => x.onclick = async () => {
    const d = (S.treffer || []).find((t) => t.id === x.dataset.firma); if (!d) return;
    x.disabled = true;
    try { await akqAlsBuero(d); } catch (e) { x.disabled = false; toast("Fehler: " + e.message); }
  });
  $("#akq-ziel").onchange = async (e) => {
    const n = Math.max(1, Math.min(100, parseInt(e.target.value, 10) || AKQ_ZIEL_STANDARD));
    S.einst.akq_tagesziel = String(n);
    await speichere("/einstellungen", "PUT", { akq_tagesziel: String(n) });
    akquise(el);
  };
  el.querySelectorAll("[data-ergebnis]").forEach((x) => x.onclick = () => { const b = shkB(x.dataset.ergebnis); if (!b) return;
    if (shkAnrufQueue([b]).length) shkAnrufliste([b]); else { SHK.status = "Alle"; SHK.aktuell = b.id; geheZu("shk"); } });
  el.querySelectorAll("[data-brief]").forEach((x) => x.onclick = () => {
    const b = shkB(x.dataset.brief); if (!b) return;
    shkBriefEinzeln(b, b.status === "Brief 1 geschickt" ? "SHK Nachfassbrief" : b.art === "Energieberater" ? "Energieberater Erstbrief" : "SHK Erstbrief");
  });
  if ($("#akq-plz2")) $("#akq-plz2").onclick = () => typeof einstellungen === "function" ? einstellungen() : toast("Menü ⋮ → Einstellungen → Standort-PLZ");
  if ($("#akq-e-plz")) $("#akq-e-plz").onclick = () => typeof einstellungen === "function" ? einstellungen() : toast("Menü ⋮ → Einstellungen → Standort-PLZ");
  if ($("#akq-e-finden")) $("#akq-e-finden").onclick = () => { geheZu("shk"); setTimeout(() => typeof shkQuellen === "function" && shkQuellen(), 50); };
  if ($("#akq-e-start")) $("#akq-e-start").onclick = starte;
  el.querySelectorAll(".akq-balken").forEach((x) => x.onclick = () => { SHK.status = x.dataset.s; geheZu("shk"); });
  el.querySelectorAll(".akq-zeile").forEach((z) => z.onclick = (e) => {
    if (e.target.closest("[data-stop]")) return;
    const { typ, id } = z.dataset;
    if (typ === "shk") { SHK.status = "Alle"; SHK.aktuell = id; S.suche = ""; geheZu("shk"); }
    else if (typ === "buero") zeigeBuero(id);
    else if (typ === "treffer") zeigeTreffer(id);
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
      <div class="akq-e"><span class="akq-haken"></span><div><b>Gewinner aus Zuschlägen übernehmen</b><div class="meta">In „Akquise heute“ unter „Neue Auftraggeber vom Agenten“ mit einem Klick als Büro anlegen.</div></div><button class="btn klein" id="akq-bakq">Akquise heute</button></div>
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
    .akq-held { display: grid; grid-template-columns: auto 1fr auto; gap: 24px; align-items: center; padding: 20px 24px;
      background: linear-gradient(135deg, var(--weiss) 55%, var(--akzent-hell)); }
    .akq-ring { width: 128px; height: 128px; display: block; }
    .akq-ring-hg { fill: none; stroke: var(--flaeche2); stroke-width: 12; }
    .akq-ring-vg { fill: none; stroke: var(--akzent); stroke-width: 12; stroke-linecap: round; transition: stroke-dasharray .6s ease; }
    .akq-ring-vg.voll { stroke: var(--gruen); }
    .akq-ring-zahl { font-size: 34px; font-weight: 700; fill: var(--text); }
    .akq-ring-ziel { font-size: 13px; fill: var(--text2); }
    .akq-held h2 { margin: 0 0 2px; font-size: 22px; }
    .akq-spruch { margin: 0 0 10px; color: var(--text2); }
    .akq-mini { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-bottom: 12px; font-size: 13.5px; }
    .akq-mini .akq-gut { color: var(--gruen); }
    .akq .btn.gross { font-size: 15.5px; padding: 10px 18px; }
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
    .akq-spalten { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 16px; align-items: start; }
    .akq-plan { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .akq-unter { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 10px 0 2px; padding-top: 8px; border-top: 1px solid var(--linie); }
    .akq-unter .btn { margin-left: auto; }
    .akq-hinweis { margin: 0 0 6px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    @media (max-width: 640px) { .akq-zeile .chip { font-size: 0; padding: 0; width: 10px; height: 10px; min-width: 10px; border-radius: 50%; background: var(--grau); border: 0; }
      .akq-zeile .chip.gruen { background: var(--gruen); } .akq-zeile .chip.blau { background: var(--akzent); } .akq-schritt { padding: 12px; } }
    .akq-schritt { background: var(--weiss); border: 1px solid var(--rand); border-radius: var(--radius); padding: 14px 16px; box-shadow: var(--schatten); }
    .akq-schritt.fertig { opacity: .75; }
    .akq-s-kopf { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
    .akq-s-kopf h3 { margin: 0; font-size: 15px; flex: 0 1 auto; }
    .akq-s-kopf .btn { margin-left: auto; }
    .akq-nr { flex: 0 0 26px; height: 26px; border-radius: 50%; background: var(--akzent); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 13px; }
    .akq-schritt.fertig .akq-nr { background: var(--gruen); }
    .akq-schritt.fertig .akq-s-kopf { margin-bottom: 2px; }
    .akq-leer { margin: 0 0 0 36px; }
    .akq-zeile { display: flex; align-items: center; gap: 10px; padding: 8px 10px; margin: 0 -6px; border-radius: 8px; cursor: pointer; }
    .akq-zeile:hover { background: var(--hell); }
    .akq-z-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .akq-z-text b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .akq-z-text .meta { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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
    @media (max-width: 1100px) { .akq-spalten { grid-template-columns: minmax(0, 1fr); } .akq-held { grid-template-columns: auto 1fr; } .akq-raster-box { grid-column: 1 / -1; text-align: left; } .akq-raster, .akq-legende { justify-content: flex-start; } }
    @media (max-width: 640px) { .akq-held { grid-template-columns: 1fr; text-align: center; padding: 16px; } .akq-ring-box { justify-self: center; }
      .akq-mini { justify-content: center; } .akq-ziel { margin: 6px auto 0; } .akq .knoepfe { justify-content: center; } }`;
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
