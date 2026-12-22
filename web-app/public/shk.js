// =====================================================================
//  Auftragsmanager – Reiter „SHK-Partner“ (Akquise)
//  SHK-Betriebe und Energieberater als feste Partner für Heizlast + hydraulischen Abgleich gewinnen.
//  - Liste mit Status-Trichter (Neu → Brief 1 → Brief 2 → Gespräch → Probeprojekt → Partner), Region/Umkreis wie bei Büros
//  - Briefe: Erstbrief SHK, Nachfassbrief, Erstbrief Energieberater, Partner-Infoblatt als Beilage
//  - Einwand-Hilfe („Mach ich selber“ usw.), Gesprächsnotizen, Wiedervorlage, Quellen-Suche je Ort
//  - Anrufliste: Betriebe der Reihe nach anrufen, Kommentar + Ergebnis-Knopf (interessiert / nachhaken / aussortieren)
//  - Betriebe aus OpenStreetMap im Umkreis übernehmen (Server: src/shk-osm.js)
//  UWG § 7: Werbe-Mail/Fax nur mit Einwilligung. Anruf bei Firmen nur bei mutmaßlichem Interesse, bei Nein sofort sperren.
//  Server: src/shk.js (Tabelle shk_betriebe). Hängt sich selbst in REITER und inhalt() von app.js ein.
// =====================================================================
"use strict";

const SHK = { liste: null, vorlagen: {}, kond: {}, aktuell: null, status: "Alle", art: "Alle", sort: (typeof localStorage !== "undefined" && localStorage.getItem("shk_sort")) || "Beste zuerst" };
const SHK_STATUS = ["Neu", "Angerufen", "Brief geplant", "Brief 1 geschickt", "Brief 2 geschickt", "Gespräch", "Probeprojekt", "Partner", "Später", "Kein Interesse / Sperre"];
const SHK_TRICHTER = ["Neu", "Angerufen", "Brief 1 geschickt", "Brief 2 geschickt", "Gespräch", "Probeprojekt", "Partner"];
const SHK_AKTIV = new Set(["Gespräch", "Probeprojekt", "Partner"]);
const SHK_ARTEN = ["SHK-Betrieb", "Energieberater", "Großhandel / Hersteller", "Sonstige"];

// Förder-Stichtage KfW 458 (Klimageschwindigkeitsbonus, Stand Richtlinie Juli 2026; Stichtag = Antragsdatum)
const SHK_BONUS = [["2027-02-01", 12], ["2027-08-01", 8], ["2028-02-01", 4], ["2028-08-01", 0]];
function shkFristSatz() {
  const h = iso(heute());
  let jetzt = 16, naechst = null;
  for (const [tag, satz] of SHK_BONUS) { if (h >= tag) jetzt = satz; else { naechst = [tag, satz]; break; } }
  if (!naechst) return "Der Klimageschwindigkeitsbonus ist ausgelaufen. Umso wichtiger ist ein schnelles, sauberes Angebot mit allen Nachweisen.";
  const d = datum(naechst[0]); d.setDate(d.getDate() - 1);
  const wochen = Math.max(1, Math.round((d - heute()) / 6048e5));
  return `Bis zum ${de(d)} gilt bei der KfW-Heizungsförderung noch ein Klimageschwindigkeitsbonus von ${jetzt} %, danach ${naechst[1] ? "nur noch " + naechst[1] + " %" : "keiner mehr"}. Das sind noch etwa ${wochen} Wochen, und viele Ihrer Kunden wollen den Antrag vorher stellen.`;
}

const SHK_KOND_STANDARD = {
  basis: "200 €", foerder: "690 €", plus: "890 €",
  partner_basis: "180 €", partner_foerder: "550 €", partner_plus: "720 €", partner_ab: "5",
  lieferzeit: "48 Stunden",
  kundenpreis: "700 €",
  probe: "Schon das erste Haus rechne ich Ihnen zum Partnerpreis (Basis 180 € statt 200 €), ohne weitere Verpflichtung.",
};
// Ton (Mo 12-13): Nutzen statt Belehrung. Keine Gesetze/Fristen erklären, das wissen die Betriebe.
// Kern: Sie verdienen an der Heizlast, ohne sie zu rechnen. Zeit, Tempo, kein Risiko, Kunde bleibt beim Betrieb.
const SHK_VORLAGEN_STANDARD = {
  "SHK Erstbrief": {
    betreff: "Heizlast für Ihre Wärmepumpen-Angebote: Sie verdienen daran, ich rechne sie",
    text: "Sehr geehrte Damen und Herren,\n\n{bezug}ich bin {name}, technischer Systemplaner aus {mein_ort}. Für Heizungsbauer rechne ich die raumweise Heizlast nach DIN EN 12831-1, auf Wunsch mit Heizkörper-Check und hydraulischem Abgleich.\n\nSo läuft es: Sie mailen mir Grundriss mit Maßen, Baujahr, Sanierungsstand und Fotos der Heizkörper. Offene Fragen kläre ich kurz telefonisch mit Ihnen, nicht mit Ihrem Kunden. In der Regel haben Sie nach {lieferzeit} einen nachvollziehbaren Bericht als PDF und die Einstellwerte für Ihren Monteur.\n\nWas Sie davon haben:\n– Sie verdienen an der Heizlast, ohne sie selbst zu rechnen. {marge_satz}\n– Ihr Meister bleibt auf der Baustelle statt abends am Schreibtisch.\n– Ihr Angebot geht schneller raus.\n– Kein Abo, keine Software, kein Vertrag. Sie zahlen pro Haus und nur, wenn Sie etwas schicken.\n\nIch trete bei Ihren Kunden nicht auf. Angebot, Unterschrift und Kundenkontakt bleiben bei Ihnen.\n\nMein Vorschlag: Schicken Sie mir das nächste Haus, das bei Ihnen auf dem Tisch liegt. {probe}\n\nPreise und Ablauf stehen auf dem beiliegenden Blatt, alles Weitere unter www.heizlast-profi.de/fuer-shk-betriebe.html. Sie erreichen mich unter {telefon} oder {mail}.",
    ps: "P.S. Sie rechnen lieber selbst? Dann nehmen Sie mich für die Wochen, in denen sich die Angebote stapeln.",
  },
  "SHK Nachfassbrief": {
    betreff: "Ein Haus zum Ausprobieren: Heizlast und Abgleich als Zuarbeit",
    text: "Sehr geehrte Damen und Herren,\n\nvor ein paar Wochen habe ich Ihnen geschrieben, dass ich für Heizungsbauer die raumweise Heizlast und den hydraulischen Abgleich rechne. Im Alltag geht so ein Brief schnell unter, deshalb melde ich mich noch einmal kurz.\n\nZur Erinnerung: {marge_satz}\n\nMein Vorschlag: Schicken Sie mir ein Haus, an dem Sie gerade sitzen. {probe} In der Regel haben Sie nach {lieferzeit} den Bericht und sehen am eigenen Fall, wie viel Schreibtischzeit er Ihnen spart.\n\nDafür reicht eine Mail an {mail} mit Grundriss mit Maßen, Baujahr, Sanierungsstand und Fotos der Heizkörper, oder ein kurzer Anruf unter {telefon}. Den Ablauf finden Sie auch unter www.heizlast-profi.de/fuer-shk-betriebe.html.\n\nWenn das für Sie kein Thema ist, ist das völlig in Ordnung. Dann war das mein letzter Brief.",
    ps: "",
  },
  "Energieberater Erstbrief": {
    betreff: "Raumweise Heizlast als Zuarbeit: Sie beraten, ich rechne",
    text: "Sehr geehrte Damen und Herren,\n\n{bezug}ich bin {name}, technischer Systemplaner aus {mein_ort}. Für Energieberater übernehme ich die Rechenarbeit rund um die Heizlast.\n\nSie schicken mir Ihre Aufnahme: Grundrisse, Bauteilaufbauten, Fotos. Ich rechne die raumweise Heizlast nach DIN EN 12831-1, auf Wunsch mit Heizkörper-Check und Einstellwerten für den Abgleich. In der Regel bekommen Sie nach {lieferzeit} einen Bericht als PDF, in dem jeder Eingabewert nachvollziehbar ist. Sie prüfen ihn und verwenden ihn für Ihre Beratung. Unterschrift und Verantwortung bleiben bei Ihnen.\n\nWas Sie davon haben:\n– Mehr Beratungen im Monat, weil die Eingabe- und Rechenstunden wegfallen.\n– Ein fester Preis pro Gebäude, Basis {basis}. Legen Sie Ihre eigenen Eingabe- und Rechenstunden daneben.\n– Die Heizlast stellen Sie Ihrem Kunden wie bisher in Rechnung, die Differenz bleibt bei Ihnen.\n– Kein Abo, kein Vertrag. Sie zahlen nur, was Sie schicken.\n\nMein Vorschlag: Schicken Sie mir ein Gebäude aus Ihrer laufenden Arbeit. {probe}\n\nDie Preise stehen auf dem beiliegenden Blatt. Sie erreichen mich unter {telefon} oder {mail}.",
    ps: "",
  },
};
const SHK_EINWAENDE = [
  ["Mach ich selber", "Verstehe. Ich bin für die Häuser da, für die abends keine Zeit mehr bleibt. Ihrem Kunden berechnen Sie die Heizlast trotzdem, mir zahlen Sie weniger, und die Stunden haben Sie für die Baustelle. Ein Haus zum Ausprobieren, dann entscheiden Sie."],
  ["Wir haben eine Software (z. B. Reonic, Hottgenroth)", "Die Software rechnet, aber jemand muss Räume, Bauteile und Heizkörper eingeben und prüfen. Diese Zeit nehme ich Ihnen ab. Das Ergebnis bekommen Sie so, dass Sie es direkt ins Angebot übernehmen können. Schicken Sie mir ein Haus, dann sehen Sie es selbst."],
  ["Zu teuer / Kunde zahlt das nicht", "Rechnen Sie Ihre eigenen Stunden dagegen: Erfassen, Rechnen und Abgleich sind pro Haus mehrere Stunden. Selbst wenn Sie die Heizlast nicht extra berechnen: 200 € sind weniger als das, was Sie diese Stunden kosten."],
  ["Macht bei uns der Großhandel / Hersteller", "Wenn das bei Ihnen gut und schnell läuft, bleiben Sie dabei. Ich bin die Alternative, wenn es dort dauert oder herstellerneutral sein soll: in der Regel 48 Stunden, mit Heizkörper-Check und Abgleichtabelle für Ihren Monteur. Probieren Sie es beim nächsten eiligen Haus aus."],
  ["Kein Bedarf / kaum Wärmepumpen", "Danke für die ehrliche Antwort. Darf ich mich in einem halben Jahr noch einmal melden?"],
  ["Keine Zeit für was Neues", "Es ist nichts einzurichten: eine Mail mit Grundriss und Fotos, mehr ist es nicht. Ich schicke den Bericht zurück. Keine Anmeldung, kein Vertrag. Das nächste Haus genügt."],
  ["Wer haftet, wenn die Heizlast falsch ist?", "Jeder Eingabewert steht im Bericht, damit Sie die Berechnung vor der Unterschrift prüfen können. Rückfragen beantworte ich jederzeit."],
  ["200 €, ist das nicht zu billig?", "Ich bin Einzelunternehmer ohne Büro und Außendienst und fahre nicht raus, ich rechne nur. Deshalb der Preis. Schauen Sie sich den ersten Bericht an und urteilen Sie dann."],
  ["Wer sind Sie, haben Sie Referenzen?", "Deshalb das Haus zum Ausprobieren: Sie sehen das Ergebnis an Ihrem eigenen Fall, bevor Sie sich festlegen."],
  ["Darf ich Kundenunterlagen weitergeben?", "Ich brauche weder Namen noch Adresse Ihres Kunden, Grundriss, Baujahr und PLZ reichen. Die Unterlagen nutze ich nur für Ihren Auftrag."],
];
const SHK_UNTERLAGEN = "- Grundrisse aller Geschosse mit Maßen (Foto, PDF oder Skizze reicht)\n- Baujahr und was schon saniert ist (Fenster, Dach, Fassade, Kellerdecke)\n- Fotos der Heizkörper mit Zollstock (Höhe, Breite, Bautiefe) und Raumzuordnung\n- Standort (PLZ) und gewünschte Vorlauftemperatur\n- falls vorhanden: Energieausweis, Schnitt, Bauteilaufbauten";

const shkB = (id) => (SHK.liste || []).find((b) => b.id === id);
function shkAbleiten(b) {
  const g = b.ort ? findeOrt(b.ort) : null;
  b.plz = g ? g.plz : (String(b.ort || "").match(/\b\d{5}\b/) || [""])[0]; b.land = g && g.land || "";
  b.ortname = g && g.ort || String(b.ort || "").replace(/^\d{5}\s*/, "");
  b.km = S.heimat && g && g.lat != null ? km(S.heimat, [g.lat, g.lon]) : null;
  b.wv_d = datum(b.wiedervorlage);
}
// Wochen-Gebiete aus dem Reiter Karte (zweistellige PLZ), die diese Woche dran sind
function shkWochenGebiete() {
  if (typeof KA === "undefined" || typeof kaGebieteLaden !== "function") return new Set();
  try { kaGebieteLaden(); } catch { return new Set(); }
  const kw = kaKw();
  return new Set(Object.entries(KA.gebiete || {}).filter(([, g]) => g.kw === kw && g.status !== "Erledigt" && g.status !== "Später").map(([k]) => k));
}
// Lead-Score 0–100 (wie „Lead Scoring“ in Pipedrive/HubSpot): Wen rufe ich zuerst an?
// Warm (Interesse, vereinbarter Rückruf) > passt fachlich (Wärmepumpe) > nah > Wochen-Gebiet > erreichbar. Nicht-Erreichen senkt den Wert.
function shkScore(b, woche = shkWochenGebiete()) {
  if (b.status === "Kein Interesse / Sperre") return { punkte: 0, gruende: ["gesperrt"] };
  let p = 35; const g = [];
  const plus = (n, t) => { p += n; if (t) g.push((n > 0 ? "+" : "") + n + " " + t); };
  if (b.einwand === "Interesse" || b.status === "Gespräch") plus(30, "hat Interesse");
  else if (b.status === "Angerufen" && b.wv_d && b.wv_d <= heute()) plus(25, "Rückruf vereinbart");
  else if (b.status === "Brief 1 geschickt" || b.status === "Brief 2 geschickt") plus(8, "kennt den Brief");
  if (/w(ä|ae)rmepumpe|\bwp\b|heizung|energie|solar/i.test([b.schwerpunkt, b.name, b.notiz].join(" "))) plus(12, "Heizung/Wärmepumpe");
  if (b.km != null) plus(b.km <= 15 ? 18 : b.km <= 30 ? 12 : b.km <= 60 ? 5 : 0, b.km <= 60 ? b.km + " km" : "");
  if (b.plz && woche.has(b.plz.slice(0, 2))) plus(12, "Wochen-Gebiet");
  if (!b.telefon) plus(-25, "keine Telefonnummer");
  if (b.web) plus(4, "");
  if (parseInt(b.mitarbeiter, 10) >= 5) plus(5, "größerer Betrieb");
  const n = shkVersuche(b);
  if (n) plus(-7 * n, n + "× nicht erreicht");
  if (b.art === "Großhandel / Hersteller") plus(-10, "Großhandel");
  return { punkte: Math.max(1, Math.min(100, Math.round(p))), gruende: g };
}
const shkScoreFarbe = (n) => (n >= 70 ? "gruen" : n >= 50 ? "blau" : "");
const shkWvZahl = () => (SHK.liste || []).filter((b) => b.wv_d && b.wv_d <= heute() && b.status !== "Kein Interesse / Sperre").length;

async function shkLaden() {
  const r = await api("/shk");
  SHK.liste = r.betriebe || [];
  SHK.liste.forEach(shkAbleiten);
  let v = {}, k = {};
  try { v = JSON.parse(r.vorlagen || "{}"); } catch {}
  try { k = JSON.parse(r.konditionen || "{}"); } catch {}
  SHK.vorlagen = Object.fromEntries(Object.keys(SHK_VORLAGEN_STANDARD).map((n) => [n, { ...SHK_VORLAGEN_STANDARD[n], ...(v[n] || {}) }]));
  SHK.kond = { ...SHK_KOND_STANDARD, ...k };
}

function shkGefiltert() {
  const woche = shkWochenGebiete();
  for (const b of SHK.liste || []) b.score = shkScore(b, woche).punkte;
  const q = S.suche.toLowerCase().split(/\s+/).filter(Boolean);
  return (SHK.liste || []).filter((b) => (SHK.status === "Alle" || (SHK.status === "WV fällig" ? b.wv_d && b.wv_d <= heute() : b.status === SHK.status))
    && (SHK.art === "Alle" || b.art === SHK.art) && passtRegion(b)
    && (!q.length || q.every((w) => [b.name, b.ort, b.plz, b.schwerpunkt, b.notiz, b.einwand, b.art].join(" ").toLowerCase().includes(w))))
    .sort(SHK.sort === "PLZ" ? (a, b) => (a.plz || "99999").localeCompare(b.plz || "99999") || a.name.localeCompare(b.name)
      : SHK.sort === "Entfernung" ? (a, b) => (a.km ?? 9999) - (b.km ?? 9999) || a.name.localeCompare(b.name)
      : SHK.sort === "Name" ? (a, b) => a.name.localeCompare(b.name)
      : (a, b) => b.score - a.score || (a.km ?? 9999) - (b.km ?? 9999));
}

async function shk(el) {
  if (!SHK.liste) {
    el.innerHTML = `<p class="laden">Lade SHK-Partner …</p>`;
    try { await shkLaden(); } catch (e) { el.innerHTML = `<p class="laden">Fehler: ${esc(e.message)}</p>`; return; }
    shkBadge();
  }
  const alle = SHK.liste, liste = shkGefiltert();
  const zahl = (s) => alle.filter((b) => b.status === s).length;
  const wv = shkWvZahl();
  const anrufbar = shkAnrufQueue(liste).length;
  el.innerHTML = `<div class="knoepfe">
      <button class="btn haupt" id="sanruf">📞 Anrufliste${anrufbar ? ` <span class="shk-zahl">${anrufbar}</span>` : ""}</button>
      <button class="btn" id="sserie">✉ Briefe für diese Liste</button>
      <button class="btn" id="squellen">Betriebe finden</button>
      <button class="btn" id="sneu">＋ Betrieb</button>
      <details class="shk-mehr"><summary class="btn">Mehr ▾</summary><div class="shk-mehr-liste">
        <button class="btn" id="seinwand">„Mach ich selber“ – Antworten</button>
        <button class="btn" id="sblatt">Partner-Infoblatt drucken</button>
        <label class="btn">CSV importieren<input type="file" id="scsv" accept=".csv,text/csv" hidden></label>
        <button class="btn" id="seinst">Vorlagen und Preise</button>
      </div></details>
    </div>
    <div class="shk-trichter">
      <button class="chip ${SHK.status === "Alle" ? "blau" : ""}" data-s="Alle">Alle ${alle.length}</button>
      ${SHK_TRICHTER.map((s) => `<button class="chip ${SHK.status === s ? "blau" : SHK_AKTIV.has(s) && zahl(s) ? "gruen" : ""}" data-s="${s}">${s} ${zahl(s)}</button>`).join("<span class='shk-pfeil'>›</span>")}
      ${wv ? `<button class="chip rot" data-s="WV fällig">Wiedervorlage fällig ${wv}</button>` : ""}
      <label class="shk-wahl">Art <select id="sart"><option>Alle</option>${SHK_ARTEN.map((a) => `<option ${a === SHK.art ? "selected" : ""}>${a}</option>`).join("")}</select></label>
      <label class="shk-wahl">Status <select id="sstatus"><option>Alle</option>${SHK_STATUS.map((a) => `<option ${a === SHK.status ? "selected" : ""}>${a}</option>`).join("")}</select></label>
      <label class="shk-wahl">Sortieren <select id="ssort">${["Beste zuerst", "Entfernung", "PLZ", "Name"].map((a) => `<option ${a === SHK.sort ? "selected" : ""}>${a}</option>`).join("")}</select></label>
    </div>
    <p class="hinweis">Erstkontakt per Brief oder kurzem Anruf (nur bei Firmen, sachlich, bei Nein sofort aussortieren). Mails erst, wenn der Betrieb am Telefon ja gesagt hat. Nicht „Heizlast machen“ verkaufen, sondern Entlastung, wenn es sich staut. Ziel ist ein erstes Probeprojekt.</p>
    <div class="zwei"><div class="liste" id="sliste"></div><div class="detail karte ${SHK.aktuell ? "" : "leer"}" id="sdetail"></div></div>`;
  $("#sliste").innerHTML = `<div class="meta" style="margin-bottom:8px">${liste.length} Einträge${alle.length ? "" : " · Noch leer: oben „Betriebe finden“ oder „CSV importieren“."}</div>` + liste.slice(0, S.grenze).map((b) => `
    <div class="eintrag ${b.id === SHK.aktuell ? "an" : ""} ${b.wv_d && b.wv_d <= heute() ? "dringend" : ""} ${b.status === "Kein Interesse / Sperre" ? "erledigt" : ""} ${SHK_AKTIV.has(b.status) ? "projekt" : ""}" data-id="${esc(b.id)}">
      <div class="t">${esc(b.name)}</div>
      <div class="meta">${esc([b.plz, b.ortname].filter(Boolean).join(" "))}${b.km != null ? ` · ${b.km} km` : ""}${b.schwerpunkt ? " · " + esc(b.schwerpunkt) : ""}</div>
      <div class="chips">${b.status !== "Kein Interesse / Sperre" ? `<span class="chip ${shkScoreFarbe(b.score)}" title="Lead-Score: wie lohnend ein Anruf gerade ist">★ ${b.score}</span>` : ""}${b.art !== "SHK-Betrieb" ? `<span class="chip blau">${esc(b.art)}</span>` : ""}<span class="chip ${SHK_AKTIV.has(b.status) ? "gruen" : ""}">${esc(b.status)}</span>
        ${b.projekte ? `<span class="chip gruen">${b.projekte} Projekt${b.projekte > 1 ? "e" : ""}</span>` : ""}${b.einwand ? `<span class="chip">${esc(b.einwand)}</span>` : ""}
        ${b.wv_d ? `<span class="chip ${b.wv_d <= heute() ? "rot" : ""}">WV ${de(b.wv_d)}</span>` : ""}</div>
    </div>`).join("") + (liste.length > S.grenze ? `<div class="mehr"><button class="btn" id="smehr">Weitere anzeigen</button></div>` : "");
  // PC: rechts gleich den ersten Betrieb zeigen statt einer leeren Fläche
  if (!SHK.aktuell && !schmal() && liste.length) { SHK.aktuell = liste[0].id; $("#sliste .eintrag").classList.add("an"); }
  $("#sliste").onclick = (e) => {
    const k = e.target.closest(".eintrag");
    if (k) { SHK.aktuell = k.dataset.id; detailVerlauf(); shkDetail(); document.querySelectorAll("#sliste .eintrag").forEach((x) => x.classList.toggle("an", x.dataset.id === SHK.aktuell)); }
  };
  el.querySelectorAll(".shk-trichter [data-s]").forEach((x) => x.onclick = () => { SHK.status = x.dataset.s; S.grenze = 60; shk(el); });
  $("#sart").onchange = (e) => { SHK.art = e.target.value; shk(el); };
  $("#sstatus").onchange = (e) => { SHK.status = e.target.value; shk(el); };
  $("#ssort").onchange = (e) => { SHK.sort = e.target.value; localStorage.setItem("shk_sort", SHK.sort); shk(el); };
  if ($("#smehr")) $("#smehr").onclick = () => { S.grenze += 60; shk(el); };
  $("#sanruf").onclick = () => shkAnrufliste(liste);
  $("#sneu").onclick = shkNeu;
  $("#scsv").onchange = (e) => shkCsv(e.target.files[0]);
  $("#sserie").onclick = () => shkSerie(liste);
  $("#sblatt").onclick = () => shkDrucken([]);
  $("#squellen").onclick = shkQuellen;
  $("#seinwand").onclick = () => shkEinwaende(null);
  $("#seinst").onclick = shkEinstellungen;
  el.querySelectorAll(".shk-mehr-liste .btn").forEach((x) => x.addEventListener("click", () => { x.closest("details").open = false; }));
  shkDetail();
}
const shkNeuZeichnen = () => {
  if (S.reiter === "shk") shk($("#inhalt"));
  else if (S.reiter === "akquise" && typeof akquise === "function") akquise($("#inhalt"));
  shkBadge();
};

const SHK_FELDER_UI = [["name", "Name"], ["ansprechpartner", "Ansprechpartner (Inhaber/Meister)"], ["strasse", "Straße"], ["ort", "PLZ und Ort"],
  ["telefon", "Telefon"], ["web", "Website"], ["mail", "E-Mail (erst nach Rückmeldung nutzen)"], ["mitarbeiter", "Größe (Mitarbeiter, geschätzt)"],
  ["schwerpunkt", "Schwerpunkt (z. B. Wärmepumpe, Bad, Kundendienst)"], ["bezug", "Bezug für den Brief (ein Satz, optional)"]];
function shkDetail() {
  const el = $("#sdetail"); const b = SHK.aktuell && shkB(SHK.aktuell);
  if (!el) return;
  if (!b) { el.classList.add("leer"); el.innerHTML = `<p class="meta">Links einen Betrieb wählen.</p>`; return; }
  el.classList.remove("leer");
  const brief = b.art === "Energieberater" ? "Energieberater Erstbrief" : b.status.startsWith("Brief 1") ? "SHK Nachfassbrief" : "SHK Erstbrief";
  el.innerHTML = `<button class="btn klein zurueck" id="szurueck">← Zurück zur Liste</button>
    <h2>${esc(b.name)}</h2>
    <p class="hinweis">Nächster Schritt: ${esc(shkNaechster(b))}</p>
    ${(() => { const sc = shkScore(b); return b.status === "Kein Interesse / Sperre" ? "" : `<p class="meta"><span class="chip ${shkScoreFarbe(sc.punkte)}">★ ${sc.punkte}</span> ${esc(sc.gruende.join(" · ") || "Grundwert")}</p>`; })()}
    <div class="knoepfe">
      ${Object.keys(SHK.vorlagen).map((n) => `<button class="btn ${n === brief ? "haupt" : ""} sbrief" data-v="${esc(n)}">✉ ${esc(n)}</button>`).join("")}
      <button class="btn" id="smail">Mail nach Kontakt</button>
      <button class="btn" id="seinw">Einwand-Hilfe</button>
      ${b.web ? `<button class="btn" id="sweb">Website</button>` : ""}
      <button class="btn" id="ssuche">Impressum suchen</button>
      <button class="btn" id="stodo">＋ To-do</button>
      ${b.telefon ? `<a class="btn" href="tel:${esc(b.telefon.replace(/[^\d+]/g, ""))}">Anrufen</a>` : ""}
    </div>
    <div class="reihe"><div class="feld"><label>Status</label><select data-k="status">${SHK_STATUS.map((s) => `<option ${s === b.status ? "selected" : ""}>${s}</option>`).join("")}</select></div>
      <div class="feld"><label>Wiedervorlage</label><input type="date" data-k="wiedervorlage" value="${iso(b.wv_d)}"></div>
      <div class="feld"><label>Art</label><select data-k="art">${SHK_ARTEN.map((s) => `<option ${s === b.art ? "selected" : ""}>${s}</option>`).join("")}</select></div></div>
    <div class="reihe"><div class="feld"><label>Einwand / Antwort des Betriebs</label><select data-k="einwand"><option value="">–</option>${SHK_EINWAENDE.map(([t]) => `<option ${t === b.einwand ? "selected" : ""}>${esc(t)}</option>`).join("")}<option ${b.einwand === "Interesse" ? "selected" : ""}>Interesse</option></select></div>
      <div class="feld"><label>Projekte bisher</label><div class="reihe"><input data-k="projekte" type="number" min="0" value="${b.projekte || 0}" style="width:80px"><button class="btn klein" id="splus">＋1 Projekt</button></div></div></div>
    ${SHK_FELDER_UI.map(([k, t]) => `<div class="feld"><label>${t}</label><input data-k="${k}" value="${esc(b[k] || "")}"></div>`).join("")}
    <div class="feld"><label>Notizen (Gespräch, Software, wer rechnet bei denen …)</label><textarea data-k="notiz">${esc(b.notiz || "")}</textarea></div>
    <div class="gespeichert" id="sgesp"></div>
    <div class="box">${b.angeschrieben ? "Zuletzt angeschrieben am " + de(datum(b.angeschrieben)) + "\n\n" : ""}${b.quelle ? "Quelle der Adresse: " + esc(b.quelle + " " + (b.quelle_url || "")) + "\n\n" : ""}${(b.verlauf || []).length ? "Verlauf:\n" + b.verlauf.slice().reverse().map((v) => esc(v[0] + "  " + v[1])).join("\n") : ""}</div>
    <p><button class="btn klein" id="sloeschen">Eintrag löschen</button></p>`;
  $("#szurueck").onclick = zurueck;
  el.querySelectorAll("[data-k]").forEach((f) => f.onchange = () => shkSetze(b, { [f.dataset.k]: f.value.trim() }));
  $("#splus").onclick = () => shkSetze(b, { projekte: (b.projekte || 0) + 1, ...(b.status !== "Partner" && (b.projekte || 0) + 1 >= 2 ? { status: "Partner" } : b.status !== "Partner" ? { status: "Probeprojekt", wiedervorlage: iso(plusTage(7)) } : {}) }, "Projekt erhalten");
  el.querySelectorAll(".sbrief").forEach((x) => x.onclick = () => shkBriefEinzeln(b, x.dataset.v));
  $("#smail").onclick = () => {
    if (!SHK_AKTIV.has(b.status) && b.einwand !== "Interesse" && !confirm("Dieser Betrieb hat sich noch nicht gemeldet. Werbe-Mails ohne Einwilligung sind unzulässig, für den Erstkontakt bitte einen Brief oder Anruf nehmen.\n\nTrotzdem eine Mail öffnen (weil ihr schon in Kontakt seid)?")) return;
    shkKontaktMail(b);
  };
  $("#seinw").onclick = () => shkEinwaende(b);
  if ($("#sweb")) $("#sweb").onclick = () => oeffnen(/^https?:/.test(b.web) ? b.web : "https://" + b.web);
  $("#ssuche").onclick = () => oeffnen("https://www.google.com/search?q=" + encodeURIComponent(`${b.name} ${b.ortname || ""} Impressum`));
  $("#stodo").onclick = () => window.todoZu && todoZu("SHK nachfassen: " + b.name, "s:" + b.id);
  $("#sloeschen").onclick = async () => {
    if (!confirm(`„${b.name}“ wirklich löschen?`)) return;
    await speichere("/shk/" + encodeURIComponent(b.id), "DELETE");
    SHK.liste = SHK.liste.filter((x) => x.id !== b.id); SHK.aktuell = null; shkNeuZeichnen();
  };
}
function shkKontaktMail(b) {
    const a = absender();
    mailto(b.mail, "Heizlast und Abgleich – so schicken Sie mir ein Projekt", `Guten Tag${b.ansprechpartner ? " " + b.ansprechpartner : ""},\n\nvielen Dank für das nette Telefonat heute. Wie besprochen: Für ein Haus brauche ich\n${SHK_UNTERLAGEN}\n\nSie bekommen die raumweise Heizlast nach DIN EN 12831-1, den Heizkörper-Check und die Einstellwerte für den hydraulischen Abgleich (Verfahren B) als PDF, in der Regel ${SHK.kond.lieferzeit} nach vollständigen Unterlagen.\n\nPreise pro Haus: ${SHK.kond.basis} (nur Heizlast), ${SHK.kond.foerder} (komplett mit Heizkörper-Check und Abgleich). Ab ${SHK.kond.partner_ab} Häusern im Monat gilt der Partnerpreis: ${SHK.kond.partner_basis} / ${SHK.kond.partner_foerder}.\n\nAblauf und häufige Fragen: https://www.heizlast-profi.de/fuer-shk-betriebe.html\n\nViele Grüße\n${a.name}\n${a.telefon}`);
}
function shkNaechster(b) {
  if (b.status === "Kein Interesse / Sperre") return "nichts mehr schicken.";
  if (b.status === "Angerufen") return "zum vereinbarten Termin nachhaken (Anrufliste).";
  if (b.status === "Neu" || b.status === "Brief geplant") return b.strasse && b.ort ? "Erstbrief drucken und mit Infoblatt verschicken." : "Adresse aus dem Impressum eintragen, dann Erstbrief.";
  if (b.status === "Brief 1 geschickt") return "ca. 3 Wochen nach dem Erstbrief den Nachfassbrief schicken.";
  if (b.status === "Brief 2 geschickt") return "Kommt nichts, auf „Später“ setzen (Wiedervorlage in 6 Monaten).";
  if (b.status === "Gespräch") return "Mail mit der Unterlagen-Liste schicken und um ein erstes Projekt bitten.";
  if (b.status === "Probeprojekt") return "Nach der Lieferung anrufen: Hat es gepasst? Wie viele Häuser kommen bis Januar?";
  if (b.status === "Partner") return "Regelmäßig melden, vor Förder-Stichtagen kurz erinnern.";
  return "bei der Wiedervorlage neu entscheiden.";
}
async function shkSetze(b, felder, verlaufText) {
  let verlauf = verlaufText;
  if ("status" in felder && felder.status !== b.status) {
    verlauf = (verlauf ? verlauf + "; " : "") + `Status: ${b.status} → ${felder.status}`;
    if (felder.status === "Später" && !felder.wiedervorlage) felder.wiedervorlage = iso(plusTage(182));
    if (felder.status === "Kein Interesse / Sperre") felder.wiedervorlage = "";
  }
  if ("einwand" in felder && felder.einwand && felder.einwand !== b.einwand) verlauf = (verlauf ? verlauf + "; " : "") + "Antwort: " + felder.einwand;
  if ("projekte" in felder) felder.projekte = Math.max(0, parseInt(felder.projekte, 10) || 0);
  Object.assign(b, felder); shkAbleiten(b);
  const r = await speichere("/shk/" + encodeURIComponent(b.id), "PUT", { ...felder, verlauf_eintrag: verlauf });
  if (verlauf) b.verlauf = [...(b.verlauf || []), [new Date().toLocaleString("de-DE"), verlauf]];
  if ("status" in felder || "projekte" in felder || "wiedervorlage" in felder) shkNeuZeichnen();
  else if ($("#sgesp")) $("#sgesp").textContent = r ? "✓ gespeichert" : "";
}

// --- Briefe ---
// "700 €" → 700; leer/ungültig → NaN
const shkEuro = (x) => parseFloat(String(x || "").replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
// Rechenbeispiel Marge: was der Betrieb dem Kunden berechnet minus Basis-Preis
function shkMargeSatz(k) {
  const kp = shkEuro(k.kundenpreis), bp = shkEuro(k.basis);
  if (kp > bp && bp > 0) return `Berechnen Sie Ihrem Kunden die Heizlast zum Beispiel mit ${kp.toLocaleString("de-DE")} € und zahlen mir ${bp.toLocaleString("de-DE")} €, bleiben ${(kp - bp).toLocaleString("de-DE")} € bei Ihnen.`;
  return "Sie berechnen Ihrem Kunden die Heizlast wie gewohnt, mein Preis liegt darunter, die Differenz bleibt bei Ihnen.";
}
function shkFuellen(t, b) {
  const a = absender(), k = SHK.kond;
  let bezug = String((b && b.bezug) || "").trim();
  if (bezug && !/[.!?]$/.test(bezug)) bezug += ".";
  const w = { ...a, ...k, bezug: bezug ? bezug + "\n\n" : "", firma: (b && b.name) || "", ort: (b && b.ortname) || "", frist_satz: shkFristSatz(),
    marge_satz: shkMargeSatz(k), mein_ort: String(a.ort || "").replace(/^\d{5}\s*/, "") || "der Region" };
  return t.replace(/\{(\w+)\}/g, (m, x) => (x in w ? w[x] : m));
}
function shkBriefHtml(b, vorlage) {
  const a = absender(), v = SHK.vorlagen[vorlage];
  const absZeile = [a.firma || a.name, a.strasse, a.ort].filter(Boolean).join(" · ");
  const ortDatum = `${a.ort ? a.ort.replace(/^\d{5}\s*/, "") + ", " : ""}${de(heute())}`;
  const datenschutz = b.quelle ? `Ihre Geschäftsadresse habe ich aus öffentlichen Quellen (${b.quelle}). Ich nutze sie nur, um Ihnen dieses Angebot zu schicken.` : "";
  const absatz = (t) => esc(t).replace(/\n/g, "<br>");
  const an = b.ansprechpartner ? esc(b.ansprechpartner) : "Geschäftsleitung";
  return `<section class="brief">
    <div class="abs">${esc(absZeile)}</div>
    <div class="an">${esc(b.name)}<br>${an}<br>${esc(b.strasse || "")}<br>${esc(b.ort || "")}</div>
    <div class="datum">${esc(ortDatum)}</div>
    <div class="betreff">${esc(shkFuellen(v.betreff, b))}</div>
    <div class="text">${absatz(shkFuellen(v.text, b))}</div>
    <div class="gruss">Mit freundlichen Grüßen<br><br><br>${esc(a.name)}${a.firma ? "<br>" + esc(a.firma) : ""}<br>${esc([a.strasse, a.ort].filter(Boolean).join(" · "))}<br>${esc([a.telefon, a.mail, a.web].filter(Boolean).join(" · "))}</div>
    ${v.ps ? `<div class="text ps">${absatz(shkFuellen(v.ps, b))}</div>` : ""}
    <div class="fuss">${esc(AUSTRAGEN)}${datenschutz ? "<br>" + esc(datenschutz) : ""}</div>
  </section>`;
}
function shkBlattHtml(art) {
  const a = absender(), k = SHK.kond, eb = art === "Energieberater";
  return `<section class="brief blatt">
    <h1>Heizlast und hydraulischer Abgleich – als Zuarbeit für Ihr${eb ? " Büro" : "en Betrieb"}</h1>
    <p class="unter">${esc([a.name, a.firma].filter(Boolean).join(" · "))} · ${esc([a.telefon, a.mail, a.web].filter(Boolean).join(" · "))}</p>
    <h2>So läuft es</h2>
    <ol><li><b>Sie schicken</b> Grundriss mit Maßen, Baujahr, Sanierungsstand und Fotos der Heizkörper per Mail. Handyfotos reichen, wenn die Maße lesbar sind. Rückfragen kläre ich mit Ihnen, nicht mit Ihrem Kunden.</li>
      <li><b>Ich rechne</b> raumweise nach DIN EN 12831-1 und prüfe ab Paket Komplett jeden Heizkörper für die geplante Vorlauftemperatur.</li>
      <li><b>Sie bekommen</b> in der Regel nach ${esc(k.lieferzeit)} einen nachvollziehbaren Bericht als PDF mit allen Eingabewerten, ab Paket Komplett auch mit den Einstellwerten für den Abgleich nach Verfahren B.</li>
      ${eb ? "<li><b>Sie prüfen</b> den Bericht und verwenden ihn für Ihre Beratung. Unterschrift und Verantwortung bleiben bei Ihnen.</li>" : "<li><b>Sie geben das Angebot ab</b>, unter Ihrem Namen und mit Ihrer Unterschrift. Ich trete bei Ihren Kunden nicht auf.</li>"}</ol>
    <h2>Preise pro Einfamilienhaus</h2>
    <table><tr><th></th><th>Einzeln</th><th>Partner (ab ${esc(k.partner_ab)} Häusern / Monat)</th></tr>
      <tr><td><b>Basis</b>: raumweise Heizlast mit Bericht</td><td>${esc(k.basis)}</td><td>${esc(k.partner_basis)}</td></tr>
      <tr><td><b>Komplett</b>: Heizlast, Heizkörper-Check, Abgleich Verfahren B</td><td>${esc(k.foerder)}</td><td>${esc(k.partner_foerder)}</td></tr>
      <tr><td><b>Plus</b>: wie Komplett, dazu Schallberechnung für die Außeneinheit</td><td>${esc(k.plus)}</td><td>${esc(k.partner_plus)}</td></tr></table>
    <p class="klein">Mehrfamilienhäuser und Neubau nach Aufwand, Angebot innerhalb von 24 Stunden. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>
    <h2>Nachvollziehbar</h2>
    <p>Ich rechne und dokumentiere so, dass Sie jeden Wert nachprüfen können. Unterschrift und Bestätigungen bleiben bei Ihnen. Rückfragen zu meiner Berechnung beantworte ich jederzeit.</p>
    <h2>Warum das für Sie rechnet</h2>
    <ul>${eb ? `<li>Mehr Beratungen im Monat, weil die Eingabe- und Rechenstunden wegfallen.</li>
      <li>Ein fester Preis pro Gebäude, unter dem, was Sie diese Stunden selbst kosten.</li>` : `<li><b>Sie verdienen an der Heizlast, ohne sie zu rechnen.</b> ${esc(shkMargeSatz(k))}</li>
      <li>Ihr Meister bleibt auf der Baustelle statt abends am Schreibtisch.</li>
      <li>Ihr Angebot geht schneller raus.</li>`}
      <li>Keine Software, kein Abo, kein Vertrag. Abgerechnet wird nur, was Sie schicken.</li></ul>
    <h2>Zum Ausprobieren</h2><p>${esc(k.probe)} Eine Mail an ${esc(a.mail)} oder ein Anruf unter ${esc(a.telefon)} genügt.${eb ? "" : " Ablauf und Fragen auch online: www.heizlast-profi.de/fuer-shk-betriebe.html"}</p>
  </section>`;
}
// liste: [[betrieb, vorlage, mitInfoblatt], …]; leer = nur das Infoblatt
function shkDrucken(liste) {
  const w = window.open("", "_blank");
  if (!w) return toast("Bitte Pop-ups für diese Seite erlauben.", 5000);
  const seiten = liste.map(([b, v, blatt]) => shkBriefHtml(b, v) + (blatt ? shkBlattHtml(b.art) : "")).join("") || shkBlattHtml();
  const mitBlatt = liste.filter((x) => x[2]).length;
  w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>SHK-Briefe</title><style>
    @page { size: A4; margin: 0; }
    body { margin: 0; font: 11pt/1.45 Arial, sans-serif; color: #000; }
    .brief { width: 210mm; min-height: 297mm; padding: 27mm 20mm 20mm 25mm; box-sizing: border-box; page-break-after: always; position: relative; }
    .abs { font-size: 7.5pt; margin-top: 18mm; border-bottom: .3pt solid #999; display: inline-block; padding-bottom: 1mm; }
    .an { margin-top: 3mm; min-height: 32mm; }
    .datum { text-align: right; margin: 8mm 0 8mm; }
    .betreff { font-weight: bold; margin-bottom: 7mm; }
    .gruss { margin-top: 6mm; }
    .fuss { position: absolute; bottom: 15mm; left: 25mm; right: 20mm; font-size: 7.5pt; font-style: italic; color: #444; }
    .ps { margin-top: 6mm; }
    .blatt { padding-top: 20mm; } .blatt h1 { font-size: 17pt; margin: 0 0 2mm; color: #9a3412; } .blatt h2 { font-size: 12pt; margin: 7mm 0 2mm; border-bottom: .5pt solid #ccc; }
    .blatt .unter { color: #444; margin: 0 0 4mm; } .blatt table { width: 100%; border-collapse: collapse; margin-top: 2mm; }
    .blatt th, .blatt td { border: .5pt solid #bbb; padding: 2mm 3mm; text-align: left; vertical-align: top; } .blatt th { background: #f3f4f6; }
    .blatt td:nth-child(n+2) { white-space: nowrap; } .klein { font-size: 9pt; color: #444; } .blatt li { margin: 1.5mm 0; }
    .leiste { position: sticky; top: 0; background: #2b6cb0; color: #fff; padding: 10px 16px; font: 14px sans-serif; z-index: 2; }
    .leiste button { margin-left: 8px; padding: 6px 12px; }
    @media print { .leiste { display: none; } }
  </style></head><body><div class="leiste">${liste.length ? liste.length + " Brief(e)" + (mitBlatt ? `, ${mitBlatt} mit Infoblatt dahinter` : "") : "Partner-Infoblatt"}. Prüfen, dann drucken oder als PDF speichern.<button onclick="print()">Drucken / PDF</button></div>
  ${seiten}</body></html>`);
  w.document.close();
}
async function shkVermerken(b, vorlage) {
  const zweiter = vorlage.includes("Nachfass") || b.status === "Brief 1 geschickt";
  const status = zweiter ? "Brief 2 geschickt" : "Brief 1 geschickt";
  await shkSetze(b, { status, angeschrieben: iso(heute()), wiedervorlage: iso(plusTage(zweiter ? 28 : 21)) }, `Brief: ${vorlage}`);
}
function shkBriefEinzeln(b, vorlage) {
  if (b.status === "Kein Interesse / Sperre") return toast("Dieser Betrieb möchte keine Post mehr (Sperre).");
  if (!b.strasse || !b.ort) return toast("Für den Brief fehlen Straße oder PLZ/Ort (z. B. aus dem Impressum).", 4500);
  shkDrucken([[b, vorlage, !vorlage.includes("Nachfass")]]);
  setTimeout(async () => {
    if (confirm("Brief geöffnet. Wenn du ihn verschickst: Status setzen und Wiedervorlage eintragen (3 Wochen nach dem Erstbrief, 4 Wochen nach dem Nachfassbrief)?")) await shkVermerken(b, vorlage);
  }, 600);
}
function shkSerie(liste) {
  const erst = liste.filter((b) => ["Neu", "Brief geplant"].includes(b.status));
  const nach = liste.filter((b) => b.status === "Brief 1 geschickt" && b.wv_d && b.wv_d <= heute());
  const ok = [...erst, ...nach].filter((b) => b.strasse && b.ort);
  if (!ok.length) return toast("Keine passenden Einträge: Erstbrief für Neu/Brief geplant, Nachfassbrief wenn die Wiedervorlage fällig ist. Adresse nötig.", 6500);
  const paare = ok.map((b) => [b, b.status === "Brief 1 geschickt" ? "SHK Nachfassbrief" : b.art === "Energieberater" ? "Energieberater Erstbrief" : "SHK Erstbrief"]);
  const n1 = paare.filter((p) => !p[1].includes("Nachfass")).length;
  if (!confirm(`${n1} Erstbrief(e) mit Infoblatt und ${paare.length - n1} Nachfassbrief(e) erstellen?${ok.length < erst.length + nach.length ? `\n${erst.length + nach.length - ok.length} ohne Adresse werden übersprungen.` : ""}`)) return;
  // Erstbriefe mit Infoblatt dahinter, Nachfassbriefe ohne
  shkDrucken(paare.map(([b, v]) => [b, v, !v.includes("Nachfass")]));
  setTimeout(async () => {
    if (confirm(`Alle ${paare.length} als verschickt vermerken (mit Wiedervorlage)? Erst bestätigen, wenn du sie wirklich verschickst.`)) {
      for (const [b, v] of paare) await shkVermerken(b, v);
    }
  }, 800);
}

// --- Anrufliste: der Reihe nach anrufen, Ergebnis mit einem Klick festhalten ---
const SHK_NICHT_ANRUFEN = new Set(["Kein Interesse / Sperre", "Partner", "Probeprojekt", "Später"]);
function shkAnrufQueue(liste) {
  const woche = shkWochenGebiete();
  return liste.filter((b) => b.telefon && !SHK_NICHT_ANRUFEN.has(b.status) && (!b.wv_d || b.wv_d <= heute()))
    .map((b) => [b, shkScore(b, woche).punkte]).sort((x, y) => y[1] - x[1] || (x[0].km ?? 9999) - (y[0].km ?? 9999) || x[0].name.localeCompare(y[0].name)).map(([b]) => b);
}
// Feiertag in NRW oder 24./31.12.: Name des Tages, sonst "" (da erreicht man niemanden)
function shkFeiertag(d) {
  const j = d.getFullYear(), a = j % 19, b = Math.floor(j / 100), c = j % 100, e = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - e - (c % 4)) % 7, m = Math.floor((a + 11 * e + 22 * l) / 451);
  const ostern = new Date(j, Math.floor((e + l - 7 * m + 114) / 31) - 1, ((e + l - 7 * m + 114) % 31) + 1);
  const fest = { "1.1": "Neujahr", "1.5": "Tag der Arbeit", "3.10": "Tag der Deutschen Einheit", "1.11": "Allerheiligen", "24.12": "Heiligabend", "25.12": "1. Weihnachtstag", "26.12": "2. Weihnachtstag", "31.12": "Silvester" };
  const nachOstern = { "-2": "Karfreitag", 1: "Ostermontag", 39: "Christi Himmelfahrt", 50: "Pfingstmontag", 60: "Fronleichnam" };
  return fest[`${d.getDate()}.${d.getMonth() + 1}`] || nachOstern[Math.round((new Date(j, d.getMonth(), d.getDate()) - ostern) / 864e5)] || "";
}
function shkWerktag(n) { const d = plusTage(n); while (d.getDay() === 0 || d.getDay() === 6 || shkFeiertag(d)) d.setDate(d.getDate() + 1); return d; }
const shkVersuche = (b) => (b.verlauf || []).filter((v) => String(v[1]).startsWith("Anruf: nicht erreicht")).length;
// Ergebnis eines Anrufs → Felder + Verlaufstext (auch für Tests)
function shkAnrufErgebnis(b, art, kommentar, datumWv) {
  const k = String(kommentar || "").trim();
  const E = {
    interessiert: [{ status: "Gespräch", einwand: "Interesse", wiedervorlage: iso(plusTage(7)) }, "interessiert, Mail am Telefon erlaubt"],
    nachhaken: [{ status: "Angerufen", wiedervorlage: datumWv || iso(shkWerktag(7)) }, "nachhaken am " + de(datum(datumWv || iso(shkWerktag(7))))],
    nicht: [{ wiedervorlage: iso(shkWerktag(shkVersuche(b) >= 2 ? 7 : 1)) }, "nicht erreicht (" + (shkVersuche(b) + 1) + ". Versuch)"],
    kein: [{ status: "Kein Interesse / Sperre" }, "kein Interesse, aussortiert"],
    spaeter: [{ status: "Später" }, "später noch einmal (6 Monate)"],
  }[art];
  const felder = { ...E[0] };
  if (k) felder.notiz = (b.notiz ? b.notiz.trim() + "\n" : "") + de(heute()) + " Anruf: " + k;
  return [felder, "Anruf: " + E[1] + (k ? " – " + k : "")];
}
// kette (von „Akquise heute“): { nr, von, weiter, zurueck } – nach dem letzten Betrieb geht es dort weiter statt „Fertig“
function shkAnrufliste(liste, kette) {
  const q = kette ? liste : shkAnrufQueue(liste);
  if (!q.length) return toast("Niemand zum Anrufen: Alle mit Telefon sind erledigt oder haben eine spätere Wiedervorlage. Filter oben ändern oder Betriebe laden.", 6500);
  let i = 0;
  const a = absender();
  dialog(`<div id="anruf"></div>`, (d) => {
    const zeige = () => {
      const el = $("#anruf", d);
      if (i >= q.length && kette) { d.remove(); return kette.weiter(); }
      if (i >= q.length) {
        el.innerHTML = `<h2>Fertig für heute</h2><p>${q.length} Betriebe durch. Nicht erreichte und Nachhaken-Termine kommen am Wiedervorlage-Tag wieder in die Liste.</p><div class="knoepfe"><button class="btn haupt" id="aende">Schließen</button></div>`;
        $("#aende", d).onclick = () => d.remove(); return;
      }
      const b = q[i], n = shkVersuche(b);
      const tag = typeof akqHeuteZahl === "function" ? akqHeuteZahl() : null;
      el.innerHTML = `<div class="shk-fort"><i style="width:${Math.round(((kette ? kette.nr - 1 : i) / (kette ? kette.von : q.length)) * 100)}%"></i></div>
        <div class="meta">Anruf ${kette ? kette.nr : i + 1} von ${kette ? kette.von : q.length}${kette ? " · Heizlast" : ""}${b.km != null ? ` · ${b.km} km` : ""}${tag ? ` · heute ${tag[0]} von ${tag[1]} Kontakten${tag[0] >= tag[1] ? " ✓" : ""}` : ""}</div>
        <h2 style="margin:4px 0">${esc(b.name)}</h2>
        <div class="meta">${esc([b.strasse, [b.plz, b.ortname].filter(Boolean).join(" ")].filter(Boolean).join(", "))}${b.schwerpunkt ? " · " + esc(b.schwerpunkt) : ""}${b.status !== "Neu" ? " · " + esc(b.status) : ""}${n ? ` · ${n}× nicht erreicht` : ""}</div>
        <div class="knoepfe" style="margin:10px 0">
          <a class="btn haupt" style="font-size:18px" href="tel:${esc(b.telefon.replace(/[^\d+]/g, ""))}">📞 ${esc(b.telefon)}</a>
          ${b.web ? `<button class="btn" id="aweb">Website</button>` : ""}
        </div>
        <details><summary class="meta">Gesprächsleitfaden</summary><div class="box">Guten Tag, ${esc(a.name || "…")} hier. Ich rechne Heizlast und hydraulischen Abgleich als Zuarbeit für Heizungsbauer, pro Haus, ohne Software oder Abo.
Kurze Frage: Wer rechnet das bei Ihnen? Sie berechnen die Heizlast Ihrem Kunden wie gewohnt, ich rechne sie für ${esc(SHK.kond.basis || "")} pro Haus, die Differenz bleibt bei Ihnen.
→ Bei Interesse: „Darf ich Ihnen die Infos per Mail schicken? An welche Adresse?“
→ Bei Nein: bedanken, aussortieren, nicht wieder anrufen.</div></details>
        <details><summary class="meta">Einwand-Hilfe („Mach ich selber“ …)</summary>${SHK_EINWAENDE.slice(0, 6).map(([t, a]) => `<div class="box" style="margin-top:6px"><b>${esc(t)}</b>\n${esc(a)}</div>`).join("")}</details>
        ${(b.verlauf || []).length > 1 ? `<div class="meta" style="margin:6px 0">${b.verlauf.slice(-3).reverse().map((v) => esc(v[0] + "  " + v[1])).join("<br>")}</div>` : ""}
        <div class="reihe"><div class="feld"><label>Ansprechpartner</label><input id="aap" value="${esc(b.ansprechpartner || "")}"></div>
          <div class="feld"><label>E-Mail (wenn ja gesagt)</label><input id="amail" type="email" value="${esc(b.mail || "")}"></div></div>
        <div class="feld"><label>Kommentar zum Gespräch</label><textarea id="akom" style="min-height:70px" placeholder="z. B. Meister Herr X, rechnet selbst mit Hottgenroth, im Januar wieder anrufen"></textarea></div>
        <div class="knoepfe">
          <button class="btn haupt" data-e="interessiert">✓ Erreicht – Interesse, Mail danach</button>
          <span class="reihe" style="gap:4px"><input type="date" id="awv" value="${iso(shkWerktag(7))}" style="width:auto"><button class="btn" data-e="nachhaken">Nachhaken</button></span>
          <button class="btn" data-e="nicht">Nicht erreicht – nochmal anrufen</button>
          <button class="btn" data-e="spaeter">Später (6 Mon.)</button>
          <button class="btn" data-e="kein">✕ Kein Bedarf – keine Mail</button>
        </div>
        <div class="meta shk-tasten" style="margin:-2px 0 6px">Tasten: 1 Interesse · 2 nachhaken · 3 nicht erreicht · 4 später · 5 kein Bedarf · → überspringen</div>
        <div class="knoepfe"><button class="btn klein" id="azur" ${i || (kette && kette.zurueck) ? "" : "disabled"}>← Vorheriger</button><button class="btn klein" id="aweiter">Überspringen →</button><button class="btn klein" id="azu">Pause</button></div>
        <div class="gespeichert" id="agesp"></div>`;
      if ($("#aweb", d)) $("#aweb", d).onclick = () => oeffnen(/^https?:/.test(b.web) ? b.web : "https://" + b.web);
      $("#azur", d).onclick = () => { if (!i && kette && kette.zurueck) { d.remove(); return kette.zurueck(); } i = Math.max(0, i - 1); zeige(); };
      $("#aweiter", d).onclick = () => { i++; zeige(); };
      $("#azu", d).onclick = () => d.remove();
      el.querySelectorAll("[data-e]").forEach((x) => x.onclick = async () => {
        const art = x.dataset.e;
        const mail = $("#amail", d).value.trim(), ap = $("#aap", d).value.trim();
        if (art === "interessiert" && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(mail)) { toast("Bitte die E-Mail-Adresse eintragen, die der Betrieb genannt hat."); $("#amail", d).focus(); return; }
        const [felder, text] = shkAnrufErgebnis(b, art, $("#akom", d).value, $("#awv", d).value);
        if (mail !== (b.mail || "")) felder.mail = mail;
        if (ap !== (b.ansprechpartner || "")) felder.ansprechpartner = ap;
        el.querySelectorAll("button").forEach((y) => y.disabled = true);
        try { await shkSetze(b, felder, text); } catch { el.querySelectorAll("button").forEach((y) => y.disabled = false); return; }
        if (art === "interessiert") shkKontaktMail(b);
        i++; zeige();
      });
    };
    zeige();
    // Tastatur wie bei einem Power-Dialer: Ergebnis mit einer Taste (nicht beim Tippen in Feldern)
    const tasten = (e) => {
      if (!d.isConnected) return document.removeEventListener("keydown", tasten);
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const art = { 1: "interessiert", 2: "nachhaken", 3: "nicht", 4: "spaeter", 5: "kein" }[e.key];
      const k = art ? $(`#anruf [data-e="${art}"]`, d) : e.key === "ArrowRight" ? $("#aweiter", d) : e.key === "ArrowLeft" ? $("#azur", d) : null;
      if (k && !k.disabled) { e.preventDefault(); k.click(); }
    };
    document.addEventListener("keydown", tasten);
  });
}

// --- Betriebe aus OpenStreetMap übernehmen ---
async function shkOsmLaden(d) {
  const kmW = +$("#okm", d).value || 80, max = +$("#omax", d).value || 1000;
  const h = S.heimat || [51.139, 7.217];
  const k = $("#olos", d); k.disabled = true; k.textContent = "Lade … (bis zu 1 Minute)";
  try {
    const r = await speichere("/shk/osm", "POST", { lat: h[0], lon: h[1], km: kmW, max });
    if (!r.ok) throw new Error(r.fehler || "unbekannter Fehler");
    $("#oerg", d).textContent = `${r.neu} neue Betriebe übernommen (${r.mit_telefon} mit Telefon, bis ${r.bis_km} km). ${r.gefunden} im Umkreis gefunden, ${r.schon_da} waren schon in der Liste.`
      + (r.neu < max && r.gefunden - r.schon_da <= r.neu ? " Für mehr den Umkreis vergrößern." : "");
    await shkLaden(); shkNeuZeichnen();
  } catch (e) { $("#oerg", d).textContent = "Fehler: " + e.message; }
  k.disabled = false; k.textContent = "Betriebe übernehmen";
}

// --- Hilfen ---
function shkEinwaende(b) {
  dialog(`<h2>„Mach ich selber“ und andere Antworten</h2>
    <p class="hinweis">Für Rückrufe und Gespräche, nachdem der Betrieb sich gemeldet hat. Ziel ist immer ein einziges Probeprojekt, kein Vertrag.</p>
    ${SHK_EINWAENDE.map(([t, a], i) => `<div class="karte" style="padding:10px 12px;margin:8px 0"><b>${esc(t)}</b><p style="margin:6px 0">${esc(a)}</p>
      ${b ? `<button class="btn klein" data-i="${i}">Bei ${esc(b.name)} vermerken</button>` : ""}</div>`).join("")}
    <h3>Was die Betriebe überzeugt</h3>
    <ul><li><b>Zeit</b> statt Know-how: Nie sagen, dass sie es nicht können. Sie haben nur keine Zeit.</li>
      <li><b>Frist</b>: ${esc(shkFristSatz())}</li>
      <li><b>Kein Risiko</b>: ein Haus, kein Abo, keine Software, Kunde bleibt beim Betrieb.</li>
      <li><b>Nachweis</b>: raumweise Heizlast und Abgleich B sind für die Förderung Pflicht, saubere Unterlagen schützen bei Prüfungen.</li></ul>
    <h3>Unterlagen, die du anforderst</h3><div class="box">${esc(SHK_UNTERLAGEN)}</div>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`, (d) => {
    d.querySelectorAll("[data-i]").forEach((x) => x.onclick = async () => {
      const [t] = SHK_EINWAENDE[+x.dataset.i];
      const f = { einwand: t };
      if (t.startsWith("Kein Bedarf")) f.status = "Später";
      d.remove(); await shkSetze(b, f);
    });
  });
}
function shkQuellen() {
  const ort = (S.einst.standort_plz || "Wermelskirchen");
  dialog(`<h2>SHK-Betriebe und Energieberater finden</h2>
    <p class="hinweis">Nur Geschäftsadressen aus dem Impressum übernehmen. Gut passen Betriebe mit 3 bis 20 Mitarbeitern und Schwerpunkt Wärmepumpe, ohne eigenen Planer. Stellenanzeigen für „Kundendienst“ oder „Techniker Planung“ zeigen, dass die Zeit fehlt.</p>
    <h3>Automatisch aus OpenStreetMap</h3>
    <p class="hinweis">Holt Heizungs-, Sanitär- und Klimabetriebe rund um deinen Standort${S.heimat ? "" : " (Wermelskirchen; eigene PLZ unter Einstellungen)"}, die nächsten zuerst. Nur öffentliche Firmendaten. Doppelte werden nicht neu angelegt.</p>
    <div class="reihe"><div class="feld"><label>Umkreis (km)</label><input id="okm" type="number" min="5" max="300" value="80"></div>
      <div class="feld"><label>Höchstens neue Betriebe</label><input id="omax" type="number" min="1" max="1500" value="1000"></div></div>
    <div class="knoepfe"><button class="btn haupt" id="olos">Betriebe übernehmen</button></div>
    <p class="meta" id="oerg"></p>
    <p class="meta">Daten © OpenStreetMap-Mitwirkende (ODbL), über den deutschen Server des FOSSGIS e. V.</p>
    <h3>Von Hand suchen</h3>
    <div class="feld"><label>Ort oder PLZ</label><input id="qort" value="${esc(ort)}"></div>
    <div class="knoepfe" id="qknoepfe">
      <button class="btn" data-q="Heizungsbauer Wärmepumpe {o}">Google: Heizungsbauer Wärmepumpe</button>
      <button class="btn" data-m="Heizungsbauer {o}">Google Maps: Heizungsbauer</button>
      <button class="btn" data-q="Innung Sanitär Heizung Klima {o} Mitgliedsbetriebe">Innung: Mitgliedsbetriebe</button>
      <button class="btn" data-q="Wärmepumpe Fachpartner {o} Viessmann OR Vaillant OR Stiebel Eltron OR Bosch">Hersteller-Fachpartner</button>
      <button class="btn" data-q="Stellenanzeige Anlagenmechaniker SHK Kundendienst {o}">Stellenanzeigen SHK</button>
      <button class="btn" data-q="Energieberater {o} Energieeffizienz-Experte">Energieberater</button>
      <button class="btn" data-u="https://www.energie-effizienz-experten.de/">dena-Expertenliste</button>
    </div>
    <p class="hinweis">Gefundene Betriebe mit „＋ Betrieb“ anlegen oder als CSV importieren (Spalten: name;art;strasse;plz;ort;telefon;website;schwerpunkt;quelle;quelle_url;notiz).</p>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`, (d) => {
    $("#olos", d).onclick = () => shkOsmLaden(d);
    $("#qknoepfe", d).onclick = (e) => {
      const x = e.target.closest("button"); if (!x) return;
      const o = $("#qort", d).value.trim();
      if (x.dataset.u) return oeffnen(x.dataset.u);
      if (x.dataset.m) return oeffnen("https://www.google.com/maps/search/" + encodeURIComponent(x.dataset.m.replace("{o}", o)));
      oeffnen("https://www.google.com/search?q=" + encodeURIComponent(x.dataset.q.replace("{o}", o)));
    };
  });
}
function shkEinstellungen() {
  const v = SHK.vorlagen, k = SHK.kond;
  const kf = [["basis", "Basis einzeln"], ["foerder", "Komplett einzeln"], ["plus", "Plus einzeln"], ["partner_basis", "Basis Partner"],
    ["partner_foerder", "Komplett Partner"], ["partner_plus", "Plus Partner"], ["partner_ab", "Partnerpreis ab … Häusern/Monat"], ["lieferzeit", "Lieferzeit"],
    ["kundenpreis", "Was ein Betrieb seinem Kunden für die Heizlast berechnet (Rechenbeispiel)"]];
  dialog(`<h2>SHK: Preise und Briefvorlagen</h2>
    <p class="hinweis">Die Preise sind der Vorschlag aus dem Business-Plan. Vor dem ersten Brief bitte prüfen. Sie stehen auf dem Infoblatt und in der Mail nach Kontakt.</p>
    <div class="reihe">${kf.map(([x, t]) => `<div class="feld"><label>${t}</label><input id="k_${x}" value="${esc(k[x])}"></div>`).join("")}</div>
    <div class="feld"><label>Angebot zum Ausprobieren ({probe})</label><textarea id="k_probe">${esc(k.probe)}</textarea></div>
    <p class="hinweis">Platzhalter: {bezug} {marge_satz} {probe} {lieferzeit} {telefon} {mail} {name} {mein_ort} {firma} {ort} sowie die Preise ({basis}, {foerder}, {partner_basis} …). {marge_satz} rechnet „Kundenpreis minus Basis“ als Beispiel aus. Optional: {frist_satz} (Wochen bis zum nächsten Förder-Stichtag, in den Standardbriefen bewusst nicht drin).</p>
    ${Object.keys(v).map((n, i) => `<h3>${esc(n)}</h3><div class="feld"><label>Betreff</label><input id="vb_${i}" value="${esc(v[n].betreff)}"></div>
      <div class="feld"><label>Text</label><textarea id="vt_${i}" style="min-height:240px">${esc(v[n].text)}</textarea></div>
      <div class="feld"><label>P.S. unter der Unterschrift (leer = keins)</label><input id="vp_${i}" value="${esc(v[n].ps || "")}"></div>`).join("")}
    <div class="knoepfe"><button class="btn haupt" id="ok">Speichern</button><button class="btn" id="std">Alles auf Standard</button><button class="btn" id="zu">Abbrechen</button></div>`, (d) => {
    const namen = Object.keys(v);
    $("#ok", d).onclick = async () => {
      const kond = Object.fromEntries([...kf.map(([x]) => x), "probe"].map((x) => [x, $("#k_" + x, d).value.trim()]));
      const vorl = Object.fromEntries(namen.map((n, i) => [n, { betreff: $("#vb_" + i, d).value, text: $("#vt_" + i, d).value, ps: $("#vp_" + i, d).value }]));
      await speichere("/einstellungen", "PUT", { shk_konditionen: JSON.stringify(kond), shk_vorlagen: JSON.stringify(vorl) });
      SHK.kond = { ...SHK_KOND_STANDARD, ...kond }; SHK.vorlagen = vorl;
      d.remove(); toast("Gespeichert");
    };
    $("#std", d).onclick = () => {
      [...kf.map(([x]) => x), "probe"].forEach((x) => { $("#k_" + x, d).value = SHK_KOND_STANDARD[x]; });
      namen.forEach((n, i) => { if (SHK_VORLAGEN_STANDARD[n]) { $("#vb_" + i, d).value = SHK_VORLAGEN_STANDARD[n].betreff; $("#vt_" + i, d).value = SHK_VORLAGEN_STANDARD[n].text; $("#vp_" + i, d).value = SHK_VORLAGEN_STANDARD[n].ps || ""; } });
    };
  });
}
function shkNeu() {
  dialog(`<h2>Betrieb anlegen</h2>
    <div class="feld"><label>Art</label><select id="n_art">${SHK_ARTEN.map((a) => `<option>${a}</option>`).join("")}</select></div>
    ${SHK_FELDER_UI.filter(([x]) => x !== "bezug").map(([x, t]) => `<div class="feld"><label>${t}</label><input id="n_${x}"></div>`).join("")}
    <div class="feld"><label>Quelle der Adresse (z. B. Impressum, Innung)</label><input id="n_quelle" value="Impressum"></div>
    <div class="knoepfe"><button class="btn haupt" id="ok">Anlegen</button><button class="btn" id="zu">Abbrechen</button></div>`, (d) => {
    $("#ok", d).onclick = async () => {
      const b = { art: $("#n_art", d).value, quelle: $("#n_quelle", d).value.trim() };
      SHK_FELDER_UI.filter(([x]) => x !== "bezug").forEach(([x]) => { b[x] = $("#n_" + x, d).value.trim(); });
      if (!b.name) return toast("Bitte einen Namen eingeben");
      const r = await speichere("/shk", "POST", { betriebe: [b] });
      d.remove();
      if (!r.neu) toast("Gab es schon, fehlende Felder wurden ergänzt.");
      await shkLaden();
      const neu = SHK.liste.find((x) => x.name === b.name);
      SHK.aktuell = neu ? neu.id : null; shkNeuZeichnen();
    };
  });
}
async function shkCsv(datei) {
  if (!datei) return;
  const buf = await datei.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buf);
  text = text.replace(/^﻿/, "");
  const kopfZeile = text.split("\n")[0];
  const trenner = (kopfZeile.match(/;/g) || []).length >= (kopfZeile.match(/,/g) || []).length ? ";" : ",";
  const zeilen = csvParse(text, trenner);
  const kopf = zeilen.shift().map((x) => x.trim().toLowerCase());
  const sp = (z, ...namen) => { let j = kopf.findIndex((x) => namen.includes(x)); if (j < 0) j = kopf.findIndex((x) => namen.some((n) => x.includes(n))); return j >= 0 ? (z[j] || "").trim() : ""; };
  const liste = zeilen.filter((z) => z.some((x) => x.trim())).map((z) => {
    let notiz = sp(z, "notiz", "bemerkung");
    if (sp(z, "adresse_geprueft").toLowerCase() === "nein") notiz = "Adresse vor dem Brief im Impressum prüfen. " + notiz;
    const art = sp(z, "art", "typ");
    return {
      name: sp(z, "name", "firma", "betrieb", "unternehmen"), art: SHK_ARTEN.find((a) => a.toLowerCase().startsWith(art.toLowerCase().slice(0, 5))) || "SHK-Betrieb",
      strasse: sp(z, "strasse", "straße", "adresse"), ort: [sp(z, "plz", "postleitzahl"), sp(z, "ort", "stadt")].filter(Boolean).join(" "),
      telefon: sp(z, "telefon", "tel"), web: sp(z, "website", "web", "internet"), mail: sp(z, "e-mail", "email", "mail"),
      ansprechpartner: sp(z, "ansprechpartner", "inhaber"), mitarbeiter: sp(z, "mitarbeiter", "größe"), schwerpunkt: sp(z, "schwerpunkt", "leistung"),
      quelle: sp(z, "quelle"), quelle_url: sp(z, "quelle_url"), notiz,
    };
  }).filter((b) => b.name);
  const r = await speichere("/shk", "POST", { betriebe: liste });
  toast(`${r.neu} neue Betriebe übernommen, ${r.ergaenzt} ergänzt (${liste.length} gelesen).`, 4500);
  await shkLaden(); shkNeuZeichnen();
}

// --- In die App einhängen (ohne app.js zu ändern) ---
function shkBadge() {
  const k = document.querySelector('.unterreiter button[data-r="shk"]');
  if (!k) return;
  const alt = k.querySelector(".zahl"); if (alt) alt.remove();
  const n = shkWvZahl();
  if (n) k.insertAdjacentHTML("beforeend", `<span class="zahl">${n}</span>`);
}
(function shkEinhaengen() {
  const st = document.createElement("style");
  st.textContent = `.shk-trichter { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0 8px; }
    .shk-trichter .chip { cursor: pointer; font-size: 13px; padding: 3px 10px; }
    .shk-trichter select { width: auto; flex: 0 0 auto; padding: 4px 8px; border: 1px solid var(--rand); border-radius: 8px; background: var(--weiss); color: inherit; }
    .shk-pfeil { color: var(--grau); }
    .shk-trichter .shk-wahl { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--text2); }
    .shk-trichter .shk-wahl:first-of-type { margin-left: auto; }
    .shk-trichter .shk-wahl select { margin-left: 0; }
    .shk-fort { height: 4px; border-radius: 2px; background: var(--flaeche2); margin: -4px 0 10px; overflow: hidden; }
    .shk-fort i { display: block; height: 100%; background: var(--akzent); transition: width .3s; }
    @media (hover: none) { .shk-tasten { display: none; } }
    .shk-zahl { background: rgba(255,255,255,.25); border-radius: 10px; padding: 0 7px; font-size: 12px; margin-left: 2px; }
    .shk-mehr { position: relative; display: inline-block; }
    .shk-mehr > summary { list-style: none; cursor: pointer; }
    .shk-mehr > summary::-webkit-details-marker { display: none; }
    .shk-mehr-liste { position: absolute; z-index: 15; top: calc(100% + 4px); left: 0; display: flex; flex-direction: column; gap: 4px; padding: 6px;
      background: var(--weiss); border: 1px solid var(--rand); border-radius: 10px; box-shadow: var(--schatten-gross); min-width: 240px; }
    .shk-mehr-liste .btn { text-align: left; justify-content: flex-start; }`;
  document.head.appendChild(st);
  const akquise = REITER.find(([g]) => g === "Akquise");
  if (akquise && !akquise[1].some(([k]) => k === "shk")) {
    const i = akquise[1].findIndex(([k]) => k === "bueros");
    akquise[1].splice(i >= 0 ? i + 1 : akquise[1].length, 0, ["shk", "SHK-Partner", "handwerk"]);
  }
  REITER_NAME.shk = "SHK-Partner";
  const altInhalt = inhalt, altRender = render, altSchliessen = schliesseDetail;
  inhalt = function () { if (S.reiter === "shk") return shk($("#inhalt")); return altInhalt(); };
  render = function () {
    const i = window.ICON;
    if (i && !i.handwerk) i.handwerk = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3z"/><path d="M4 20l3-3"/><path d="M15 4l5 5"/></svg>';
    altRender();
    if (S.reiter === "shk") { const f = $("#fach"); if (f) f.remove(); }
    if (SHK.liste) shkBadge();
    else if (!shkEinhaengen.geladen) { shkEinhaengen.geladen = 1; shkLaden().then(shkBadge).catch(() => {}); }
  };
  schliesseDetail = function () { if (S.reiter === "shk" && SHK.aktuell) { SHK.aktuell = null; shkDetail(); } else altSchliessen(); };
  window.removeEventListener("popstate", altSchliessen);
  window.addEventListener("popstate", () => schliesseDetail());
})();
