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

const SHK = { liste: null, vorlagen: {}, kond: {}, aktuell: null, status: "Alle", art: "Alle" };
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
  basis: "390 €", foerder: "690 €", plus: "890 €",
  partner_basis: "320 €", partner_foerder: "550 €", partner_plus: "720 €", partner_ab: "5",
  lieferzeit: "48 Stunden",
  probe: "Das erste Haus rechne ich zum Partnerpreis, auch wenn Sie danach nicht weitermachen.",
};
const SHK_VORLAGEN_STANDARD = {
  "SHK Erstbrief": {
    betreff: "Heizlast und hydraulischer Abgleich für Ihre Wärmepumpen-Angebote – für die Wochen, in denen es eng wird",
    text: "Sehr geehrte Damen und Herren,\n\n{bezug}Sie rechnen Ihre Heizlast wahrscheinlich selbst. Dieser Brief ist für die Wochen, in denen dafür keine Zeit bleibt.\n\n{frist_satz}\n\nFür jedes geförderte Angebot brauchen Sie eine raumweise Heizlast und den hydraulischen Abgleich nach Verfahren B. Das sind pro Haus schnell mehrere Stunden Büroarbeit, meist am Abend nach der Baustelle.\n\nDiese Arbeit übernehme ich als Zuarbeit im Hintergrund:\n– raumweise Heizlast nach DIN EN 12831-1 aus Grundriss, Fotos oder Ihrem Aufmaß\n– Heizkörper-Check: Reichen die vorhandenen Heizkörper bei 55 °C Vorlauf, welche müssen getauscht werden?\n– Einstellwerte für den hydraulischen Abgleich (Verfahren B) als Tabelle für Ihren Monteur\n– Bericht als PDF, nachvollziehbar für Ihren Kunden und für eine Prüfung durch die KfW\n\nSie schicken die Unterlagen per Mail und haben das Ergebnis in der Regel nach {lieferzeit}. Keine Software, kein Abo, kein Vertrag: Abgerechnet wird pro Haus. Die Bestätigung für die KfW geben weiterhin Sie als Fachbetrieb ab, und Ihre Kunden bleiben Ihre Kunden.\n\nMein Vorschlag: Schicken Sie mir ein laufendes Projekt. {probe}\n\nDie Preise stehen auf dem beiliegenden Blatt. Sie erreichen mich unter {telefon} oder {mail}.",
  },
  "SHK Nachfassbrief": {
    betreff: "Noch einmal kurz: Heizlast und Abgleich B als Zuarbeit",
    text: "Sehr geehrte Damen und Herren,\n\nvor einigen Wochen habe ich Ihnen angeboten, Heizlast und hydraulischen Abgleich für Ihre Wärmepumpen-Angebote zu übernehmen. Ich melde mich noch ein letztes Mal, weil die Zeit drängt.\n\n{frist_satz}\n\nDrei Gründe, es mit einem einzigen Projekt auszuprobieren:\n1. Ihr Angebot ist schneller beim Kunden als das des Mitbewerbers, der noch rechnet.\n2. Ihr Meister bleibt auf der Baustelle statt am Schreibtisch.\n3. Bei einer Prüfung durch die KfW liegt eine saubere, raumweise Berechnung vor.\n\n{probe} Ein kurzer Anruf unter {telefon} oder eine Mail an {mail} genügt.\n\nWenn das für Sie kein Thema ist, ist das völlig in Ordnung. Dann schreibe ich Ihnen nicht noch einmal.",
  },
  "Energieberater Erstbrief": {
    betreff: "Raumweise Heizlast und Abgleich B als Zuarbeit für Ihre Beratungen",
    text: "Sehr geehrte Damen und Herren,\n\n{bezug}für Heizungsförderung, Sanierungsfahrplan und Wärmepumpen-Planung brauchen Ihre Kunden immer öfter eine raumweise Heizlast nach DIN EN 12831-1 und den hydraulischen Abgleich nach Verfahren B.\n\nDiese Rechenarbeit übernehme ich als Zuarbeit: aus Grundrissen, Bauteilaufbauten und Fotos, mit Heizkörper-Check und Einstellwerten für den Abgleich. Sie bekommen einen nachvollziehbaren Bericht als PDF, den Sie prüfen und für Ihre Bestätigung verwenden. Unterschrift und Verantwortung bleiben bei Ihnen.\n\n{frist_satz}\n\nLieferzeit in der Regel {lieferzeit} nach vollständigen Unterlagen, abgerechnet pro Gebäude. {probe}\n\nDie Preise stehen auf dem beiliegenden Blatt. Sie erreichen mich unter {telefon} oder {mail}.",
  },
};
const SHK_EINWAENDE = [
  ["Mach ich selber", "Genau dafür ist es gedacht: nicht statt Ihnen, sondern wenn es sich staut. Bis Ende Januar wollen viele Kunden noch den höheren Bonus. Geben Sie mir nur die Häuser, für die Sie abends keine Zeit mehr haben. Ein Projekt zum Ausprobieren, danach entscheiden Sie."],
  ["Wir haben eine Software (z. B. Reonic, Hottgenroth)", "Die Software rechnet, aber jemand muss die Räume, Bauteile und Heizkörper eingeben und prüfen. Das ist die Zeit, die ich Ihnen abnehme. Sie bekommen das Ergebnis so, dass Sie es in Ihr Angebot übernehmen können."],
  ["Zu teuer / Kunde zahlt das nicht", "Rechnen Sie Ihre eigene Stunde dagegen: Für ein Haus sind es mehrere Stunden Erfassen, Rechnen und Abgleich. Die Kosten können Sie als Planungsleistung ins Angebot schreiben, sie sind bei der KfW förderfähig. Und ein schnelleres Angebot gewinnt öfter."],
  ["Macht bei uns der Großhandel / Hersteller", "Wie lange warten Sie dort auf das Ergebnis? Bei mir sind es in der Regel 48 Stunden, mit Heizkörper-Check und Abgleichtabelle für Ihren Monteur. Gut als zweite Quelle, wenn es dort Wochen dauert."],
  ["Kein Bedarf / kaum Wärmepumpen", "Danke für die ehrliche Antwort. Darf ich mich in einem halben Jahr noch einmal melden? Dann setze ich den Status auf „Später“ (Wiedervorlage in 6 Monaten)."],
  ["Keine Zeit für was Neues", "Es ist nichts Neues einzurichten: Sie schicken Grundriss und Fotos per Mail, ich schicke den Bericht zurück. Keine Anmeldung, kein Vertrag."],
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
  const q = S.suche.toLowerCase().split(/\s+/).filter(Boolean);
  return (SHK.liste || []).filter((b) => (SHK.status === "Alle" || (SHK.status === "WV fällig" ? b.wv_d && b.wv_d <= heute() : b.status === SHK.status))
    && (SHK.art === "Alle" || b.art === SHK.art) && passtRegion(b)
    && (!q.length || q.every((w) => [b.name, b.ort, b.plz, b.schwerpunkt, b.notiz, b.einwand, b.art].join(" ").toLowerCase().includes(w))))
    .sort((a, b) => (a.plz || "99999").localeCompare(b.plz || "99999") || a.name.localeCompare(b.name));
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
  el.innerHTML = `<div class="knoepfe">
      <button class="btn haupt" id="sanruf">📞 Anrufliste</button>
      <button class="btn" id="sneu">＋ Betrieb</button>
      <label class="btn">CSV importieren<input type="file" id="scsv" accept=".csv,text/csv" hidden></label>
      <button class="btn" id="sserie">Briefe für diese Liste</button>
      <button class="btn" id="sblatt">Partner-Infoblatt</button>
      <button class="btn" id="squellen">Betriebe finden</button>
      <button class="btn" id="seinwand">„Mach ich selber“ – Antworten</button>
      <button class="btn" id="seinst">Vorlagen und Preise</button>
    </div>
    <div class="shk-trichter">
      <button class="chip ${SHK.status === "Alle" ? "blau" : ""}" data-s="Alle">Alle ${alle.length}</button>
      ${SHK_TRICHTER.map((s) => `<button class="chip ${SHK.status === s ? "blau" : SHK_AKTIV.has(s) && zahl(s) ? "gruen" : ""}" data-s="${s}">${s} ${zahl(s)}</button>`).join("<span class='shk-pfeil'>›</span>")}
      ${wv ? `<button class="chip rot" data-s="WV fällig">Wiedervorlage fällig ${wv}</button>` : ""}
      <select id="sart"><option>Alle</option>${SHK_ARTEN.map((a) => `<option ${a === SHK.art ? "selected" : ""}>${a}</option>`).join("")}</select>
      <select id="sstatus"><option>Alle</option>${SHK_STATUS.map((a) => `<option ${a === SHK.status ? "selected" : ""}>${a}</option>`).join("")}</select>
    </div>
    <p class="hinweis">Erstkontakt per Brief oder kurzem Anruf (nur bei Firmen, sachlich, bei Nein sofort aussortieren). Mails erst, wenn der Betrieb am Telefon ja gesagt hat. Nicht „Heizlast machen“ verkaufen, sondern Entlastung, wenn es sich staut. Ziel ist ein erstes Probeprojekt.</p>
    <div class="zwei"><div class="liste" id="sliste"></div><div class="detail karte ${SHK.aktuell ? "" : "leer"}" id="sdetail"></div></div>`;
  $("#sliste").innerHTML = `<div class="meta" style="margin-bottom:8px">${liste.length} Einträge${alle.length ? "" : " · Noch leer: oben „Betriebe finden“ oder „CSV importieren“."}</div>` + liste.slice(0, S.grenze).map((b) => `
    <div class="eintrag ${b.id === SHK.aktuell ? "an" : ""} ${b.wv_d && b.wv_d <= heute() ? "dringend" : ""} ${b.status === "Kein Interesse / Sperre" ? "erledigt" : ""} ${SHK_AKTIV.has(b.status) ? "projekt" : ""}" data-id="${esc(b.id)}">
      <div class="t">${esc(b.name)}</div>
      <div class="meta">${esc([b.plz, b.ortname].filter(Boolean).join(" "))}${b.km != null ? ` · ${b.km} km` : ""}${b.schwerpunkt ? " · " + esc(b.schwerpunkt) : ""}</div>
      <div class="chips">${b.art !== "SHK-Betrieb" ? `<span class="chip blau">${esc(b.art)}</span>` : ""}<span class="chip ${SHK_AKTIV.has(b.status) ? "gruen" : ""}">${esc(b.status)}</span>
        ${b.projekte ? `<span class="chip gruen">${b.projekte} Projekt${b.projekte > 1 ? "e" : ""}</span>` : ""}${b.einwand ? `<span class="chip">${esc(b.einwand)}</span>` : ""}
        ${b.wv_d ? `<span class="chip ${b.wv_d <= heute() ? "rot" : ""}">WV ${de(b.wv_d)}</span>` : ""}</div>
    </div>`).join("") + (liste.length > S.grenze ? `<div class="mehr"><button class="btn" id="smehr">Weitere anzeigen</button></div>` : "");
  $("#sliste").onclick = (e) => {
    const k = e.target.closest(".eintrag");
    if (k) { SHK.aktuell = k.dataset.id; detailVerlauf(); shkDetail(); document.querySelectorAll("#sliste .eintrag").forEach((x) => x.classList.toggle("an", x.dataset.id === SHK.aktuell)); }
  };
  el.querySelectorAll(".shk-trichter [data-s]").forEach((x) => x.onclick = () => { SHK.status = x.dataset.s; S.grenze = 60; shk(el); });
  $("#sart").onchange = (e) => { SHK.art = e.target.value; shk(el); };
  $("#sstatus").onchange = (e) => { SHK.status = e.target.value; shk(el); };
  if ($("#smehr")) $("#smehr").onclick = () => { S.grenze += 60; shk(el); };
  $("#sanruf").onclick = () => shkAnrufliste(liste);
  $("#sneu").onclick = shkNeu;
  $("#scsv").onchange = (e) => shkCsv(e.target.files[0]);
  $("#sserie").onclick = () => shkSerie(liste);
  $("#sblatt").onclick = () => shkDrucken([]);
  $("#squellen").onclick = shkQuellen;
  $("#seinwand").onclick = () => shkEinwaende(null);
  $("#seinst").onclick = shkEinstellungen;
  shkDetail();
}
const shkNeuZeichnen = () => { if (S.reiter === "shk") shk($("#inhalt")); shkBadge(); };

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
    mailto(b.mail, "Heizlast und Abgleich – so schicken Sie mir ein Projekt", `Guten Tag${b.ansprechpartner ? " " + b.ansprechpartner : ""},\n\ndanke für das Gespräch. Wie besprochen: Für ein Haus brauche ich\n${SHK_UNTERLAGEN}\n\nSie bekommen die raumweise Heizlast nach DIN EN 12831-1, den Heizkörper-Check und die Einstellwerte für den hydraulischen Abgleich (Verfahren B) als PDF, in der Regel ${SHK.kond.lieferzeit} nach vollständigen Unterlagen.\n\nPreise pro Haus: ${SHK.kond.basis} (nur Heizlast), ${SHK.kond.foerder} (förderfertig mit Heizkörper-Check und Abgleich). Ab ${SHK.kond.partner_ab} Häusern im Monat gilt der Partnerpreis: ${SHK.kond.partner_basis} / ${SHK.kond.partner_foerder}.\n\nViele Grüße\n${a.name}\n${a.telefon}`);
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
function shkFuellen(t, b) {
  const a = absender(), k = SHK.kond;
  let bezug = String((b && b.bezug) || "").trim();
  if (bezug && !/[.!?]$/.test(bezug)) bezug += ".";
  const w = { ...a, ...k, bezug: bezug ? bezug + "\n\n" : "", firma: (b && b.name) || "", ort: (b && b.ortname) || "", frist_satz: shkFristSatz() };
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
    <div class="fuss">${esc(AUSTRAGEN)}${datenschutz ? "<br>" + esc(datenschutz) : ""}</div>
  </section>`;
}
function shkBlattHtml() {
  const a = absender(), k = SHK.kond;
  return `<section class="brief blatt">
    <h1>Heizlast und hydraulischer Abgleich – als Zuarbeit für Ihren Betrieb</h1>
    <p class="unter">${esc([a.name, a.firma].filter(Boolean).join(" · "))} · ${esc([a.telefon, a.mail, a.web].filter(Boolean).join(" · "))}</p>
    <h2>So läuft es</h2>
    <ol><li><b>Sie schicken</b> Grundrisse, Fotos der Heizkörper und das Baujahr per Mail. Ein Handyfoto reicht.</li>
      <li><b>Ich rechne</b> raumweise nach DIN EN 12831-1 und prüfe jeden Heizkörper für die geplante Vorlauftemperatur.</li>
      <li><b>Sie bekommen</b> nach in der Regel ${esc(k.lieferzeit)} einen Bericht als PDF und die Einstellwerte für den Abgleich nach Verfahren B.</li>
      <li><b>Sie geben das Angebot ab</b> und bestätigen gegenüber der KfW als Fachbetrieb. Ihre Kunden bleiben Ihre Kunden.</li></ol>
    <h2>Preise pro Einfamilienhaus</h2>
    <table><tr><th></th><th>Einzeln</th><th>Partner (ab ${esc(k.partner_ab)} Häusern / Monat)</th></tr>
      <tr><td><b>Basis</b>: raumweise Heizlast mit Bericht</td><td>${esc(k.basis)}</td><td>${esc(k.partner_basis)}</td></tr>
      <tr><td><b>Förderfertig</b>: Heizlast, Heizkörper-Check, Abgleich Verfahren B</td><td>${esc(k.foerder)}</td><td>${esc(k.partner_foerder)}</td></tr>
      <tr><td><b>Plus</b>: wie Förderfertig, dazu Schallnachweis für die Außeneinheit</td><td>${esc(k.plus)}</td><td>${esc(k.partner_plus)}</td></tr></table>
    <p class="klein">Mehrfamilienhäuser und Neubau nach Aufwand, Angebot innerhalb von 24 Stunden. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>
    <h2>Warum das für Sie rechnet</h2>
    <ul><li>Ihr Angebot ist schneller beim Kunden, gerade vor Förder-Stichtagen.</li>
      <li>Ihr Meister bleibt auf der Baustelle statt abends am Schreibtisch.</li>
      <li>Keine Software, kein Abo, kein Vertrag. Abgerechnet wird nur, was Sie schicken.</li>
      <li>Saubere, raumweise Unterlagen, falls die KfW nachprüft.</li></ul>
    <h2>Zum Ausprobieren</h2><p>${esc(k.probe)}</p>
  </section>`;
}
// liste: [[betrieb, vorlage, mitInfoblatt], …]; leer = nur das Infoblatt
function shkDrucken(liste) {
  const w = window.open("", "_blank");
  if (!w) return toast("Bitte Pop-ups für diese Seite erlauben.", 5000);
  const seiten = liste.map(([b, v, blatt]) => shkBriefHtml(b, v) + (blatt ? shkBlattHtml() : "")).join("") || shkBlattHtml();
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
  return liste.filter((b) => b.telefon && !SHK_NICHT_ANRUFEN.has(b.status) && (!b.wv_d || b.wv_d <= heute()))
    .sort((a, b) => (a.km ?? 9999) - (b.km ?? 9999) || (a.plz || "").localeCompare(b.plz || "") || a.name.localeCompare(b.name));
}
function shkWerktag(n) { const d = plusTage(n); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d; }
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
function shkAnrufliste(liste) {
  const q = shkAnrufQueue(liste);
  if (!q.length) return toast("Niemand zum Anrufen: Alle mit Telefon sind erledigt oder haben eine spätere Wiedervorlage. Filter oben ändern oder Betriebe laden.", 6500);
  let i = 0;
  const a = absender();
  dialog(`<div id="anruf"></div>`, (d) => {
    const zeige = () => {
      const el = $("#anruf", d);
      if (i >= q.length) {
        el.innerHTML = `<h2>Fertig für heute</h2><p>${q.length} Betriebe durch. Nicht erreichte und Nachhaken-Termine kommen am Wiedervorlage-Tag wieder in die Liste.</p><div class="knoepfe"><button class="btn haupt" id="aende">Schließen</button></div>`;
        $("#aende", d).onclick = () => d.remove(); return;
      }
      const b = q[i], n = shkVersuche(b);
      el.innerHTML = `<div class="meta">Anruf ${i + 1} von ${q.length}${b.km != null ? ` · ${b.km} km` : ""}</div>
        <h2 style="margin:4px 0">${esc(b.name)}</h2>
        <div class="meta">${esc([b.strasse, [b.plz, b.ortname].filter(Boolean).join(" ")].filter(Boolean).join(", "))}${b.schwerpunkt ? " · " + esc(b.schwerpunkt) : ""}${b.status !== "Neu" ? " · " + esc(b.status) : ""}${n ? ` · ${n}× nicht erreicht` : ""}</div>
        <div class="knoepfe" style="margin:10px 0">
          <a class="btn haupt" style="font-size:18px" href="tel:${esc(b.telefon.replace(/[^\d+]/g, ""))}">📞 ${esc(b.telefon)}</a>
          ${b.web ? `<button class="btn" id="aweb">Website</button>` : ""}
        </div>
        <details><summary class="meta">Gesprächsleitfaden</summary><div class="box">Guten Tag, ${esc(a.name || "…")} hier. Ich rechne Heizlast und hydraulischen Abgleich als Zuarbeit für Heizungsbauer, pro Haus, ohne Software oder Abo.
Kurze Frage: Wer macht das bei Ihnen, und staut es sich gerade vor dem Förder-Stichtag?
→ Bei Interesse: „Darf ich Ihnen die Infos per Mail schicken? An welche Adresse?“
→ Bei Nein: bedanken, aussortieren, nicht wieder anrufen.</div></details>
        ${(b.verlauf || []).length > 1 ? `<div class="meta" style="margin:6px 0">${b.verlauf.slice(-3).reverse().map((v) => esc(v[0] + "  " + v[1])).join("<br>")}</div>` : ""}
        <div class="reihe"><div class="feld"><label>Ansprechpartner</label><input id="aap" value="${esc(b.ansprechpartner || "")}"></div>
          <div class="feld"><label>E-Mail (wenn ja gesagt)</label><input id="amail" type="email" value="${esc(b.mail || "")}"></div></div>
        <div class="feld"><label>Kommentar zum Gespräch</label><textarea id="akom" style="min-height:70px" placeholder="z. B. Meister Herr X, rechnet selbst mit Hottgenroth, im Januar wieder anrufen"></textarea></div>
        <div class="knoepfe">
          <button class="btn haupt" data-e="interessiert">✓ Interessiert – Mail schicken</button>
          <span class="reihe" style="gap:4px"><input type="date" id="awv" value="${iso(shkWerktag(7))}" style="width:auto"><button class="btn" data-e="nachhaken">Nachhaken</button></span>
          <button class="btn" data-e="nicht">Nicht erreicht</button>
          <button class="btn" data-e="spaeter">Später (6 Mon.)</button>
          <button class="btn" data-e="kein">✕ Kein Interesse</button>
        </div>
        <div class="knoepfe"><button class="btn klein" id="azur" ${i ? "" : "disabled"}>← Vorheriger</button><button class="btn klein" id="aweiter">Überspringen →</button><button class="btn klein" id="azu">Pause</button></div>
        <div class="gespeichert" id="agesp"></div>`;
      if ($("#aweb", d)) $("#aweb", d).onclick = () => oeffnen(/^https?:/.test(b.web) ? b.web : "https://" + b.web);
      $("#azur", d).onclick = () => { i = Math.max(0, i - 1); zeige(); };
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
  const kf = [["basis", "Basis einzeln"], ["foerder", "Förderfertig einzeln"], ["plus", "Plus einzeln"], ["partner_basis", "Basis Partner"],
    ["partner_foerder", "Förderfertig Partner"], ["partner_plus", "Plus Partner"], ["partner_ab", "Partnerpreis ab … Häusern/Monat"], ["lieferzeit", "Lieferzeit"]];
  dialog(`<h2>SHK: Preise und Briefvorlagen</h2>
    <p class="hinweis">Die Preise sind der Vorschlag aus dem Business-Plan. Vor dem ersten Brief bitte prüfen. Sie stehen auf dem Infoblatt und in der Mail nach Kontakt.</p>
    <div class="reihe">${kf.map(([x, t]) => `<div class="feld"><label>${t}</label><input id="k_${x}" value="${esc(k[x])}"></div>`).join("")}</div>
    <div class="feld"><label>Angebot zum Ausprobieren ({probe})</label><textarea id="k_probe">${esc(k.probe)}</textarea></div>
    <p class="hinweis">Platzhalter: {bezug} {frist_satz} {probe} {lieferzeit} {telefon} {mail} {name} {firma} {ort} sowie die Preise ({basis}, {foerder}, {partner_basis} …). {frist_satz} rechnet die Wochen bis zum nächsten Förder-Stichtag selbst aus.</p>
    ${Object.keys(v).map((n, i) => `<h3>${esc(n)}</h3><div class="feld"><label>Betreff</label><input id="vb_${i}" value="${esc(v[n].betreff)}"></div>
      <div class="feld"><label>Text</label><textarea id="vt_${i}" style="min-height:240px">${esc(v[n].text)}</textarea></div>`).join("")}
    <div class="knoepfe"><button class="btn haupt" id="ok">Speichern</button><button class="btn" id="std">Alles auf Standard</button><button class="btn" id="zu">Abbrechen</button></div>`, (d) => {
    const namen = Object.keys(v);
    $("#ok", d).onclick = async () => {
      const kond = Object.fromEntries([...kf.map(([x]) => x), "probe"].map((x) => [x, $("#k_" + x, d).value.trim()]));
      const vorl = Object.fromEntries(namen.map((n, i) => [n, { betreff: $("#vb_" + i, d).value, text: $("#vt_" + i, d).value }]));
      await speichere("/einstellungen", "PUT", { shk_konditionen: JSON.stringify(kond), shk_vorlagen: JSON.stringify(vorl) });
      SHK.kond = { ...SHK_KOND_STANDARD, ...kond }; SHK.vorlagen = vorl;
      d.remove(); toast("Gespeichert");
    };
    $("#std", d).onclick = () => {
      [...kf.map(([x]) => x), "probe"].forEach((x) => { $("#k_" + x, d).value = SHK_KOND_STANDARD[x]; });
      namen.forEach((n, i) => { if (SHK_VORLAGEN_STANDARD[n]) { $("#vb_" + i, d).value = SHK_VORLAGEN_STANDARD[n].betreff; $("#vt_" + i, d).value = SHK_VORLAGEN_STANDARD[n].text; } });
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
  const k = document.querySelector('.reiter button[data-r="shk"]');
  if (!k) return;
  const alt = k.querySelector(".zahl"); if (alt) alt.remove();
  const n = shkWvZahl();
  if (n) k.insertAdjacentHTML("beforeend", `<span class="zahl">${n}</span>`);
}
(function shkEinhaengen() {
  const st = document.createElement("style");
  st.textContent = `.shk-trichter { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0 8px; }
    .shk-trichter .chip { cursor: pointer; font-size: 13px; padding: 3px 10px; }
    .shk-trichter select { width: auto; flex: 0 0 auto; margin-left: auto; padding: 4px 8px; border: 1px solid var(--rand); border-radius: 8px; background: var(--weiss); color: inherit; }
    .shk-trichter select + select { margin-left: 0; }
    .shk-pfeil { color: var(--grau); }`;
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
