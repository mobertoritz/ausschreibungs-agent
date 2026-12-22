// =====================================================================
//  Auftragsmanager – Reiter "Anfragen"
//  Mails aus den Postfächern info@heizlast-profi.de und info@bimundcad.de mit KI-Vorprüfung:
//  passt die Anfrage? welche Unterlagen fehlen? grobe Heizlast-Schätzung
//  und ein Antwortentwurf. Gesendet wird nur nach "Freigeben und senden".
//  Server-Teil: src/anfragen.js
// =====================================================================
"use strict";

const AN = { liste: null, regeln: null, standard: null, postfach: {}, postfaecher: {}, aktuell: null, filter: "Offen", seite: "Alle" };
// Welche Website (Postfach) eine Anfrage betrifft
const AN_SEITE = { heizlast: "heizlast-profi.de", bim: "bimundcad.de" };
const anSeite = (a) => (a && AN_SEITE[a.postfach] ? a.postfach : "heizlast");
const anPf = (k) => (AN.postfaecher || {})[k] || (k === "heizlast" ? AN.postfach : {}) || {};
const AN_OFFEN = new Set(["Neu", "Entwurf bereit"]);
const AN_FILTER = {
  "Offen": (a) => AN_OFFEN.has(a.status),
  "Passt nicht": (a) => a.status === "Passt nicht",
  "Wartet auf Kunde": (a) => anWartet(a) >= 0,
  "Gesendet": (a) => a.status === "Gesendet",
  "Erledigt": (a) => a.status === "Erledigt",
  "Aussortiert": (a) => a.status === "Aussortiert",
  "Alle": () => true,
};
// Tage, seit denen der Kunde nicht geantwortet hat (-1 = es wartet niemand). Abwesenheitsnotizen zählen nicht als Antwort.
function anWartet(a) {
  if (a.status !== "Gesendet" || !a.gesendet_am) return -1;
  const gleich = (b) => (a.projekt_id && b.projekt_id === a.projekt_id) || (a.von_mail && String(b.von_mail).toLowerCase() === String(a.von_mail).toLowerCase());
  const spaeter = AN.liste.some((b) => b.id !== a.id && gleich(b) && b.status !== "Aussortiert" && (b.quelle === "agent" ? b.gesendet_am > a.gesendet_am : b.eingang > a.gesendet_am));
  return spaeter ? -1 : Math.floor((Date.now() - Date.parse(a.gesendet_am)) / 864e5);
}
const AMPEL = { ja: ["gruen", "passt"], unklar: ["blau", "prüfen"], nein: ["rot", "passt nicht"] };

async function anfragenLaden() {
  try {
    const r = await api("/anfragen");
    AN.liste = r.anfragen || []; AN.regeln = r.regeln; AN.standard = r.standard; AN.postfach = r.postfach || {};
    AN.postfaecher = r.postfaecher || { heizlast: { ...AN.postfach, name: "heizlast-profi.de", env: "POST_", regeln: r.regeln, standard: r.standard } };
  } catch (e) { AN.liste = AN.liste || []; }
}
const anOffenZahl = () => (AN.liste || []).filter((a) => AN_OFFEN.has(a.status)).length;
const anEintrag = (id) => (AN.liste || []).find((a) => a.id === id);
const anDatum = (s) => s ? new Date(s).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

async function anfragen(el) {
  if (!AN.liste) { el.innerHTML = `<p class="laden">Lade Anfragen …</p>`; await anfragenLaden(); }
  const p = AN.postfach;
  const nachSeite = AN.liste.filter((a) => AN.seite === "Alle" || anSeite(a) === AN.seite);
  const liste = nachSeite.filter(AN_FILTER[AN.filter] || (() => true));
  const zahl = (f) => nachSeite.filter(AN_FILTER[f]).length;
  const seitenZahl = (k) => AN.liste.filter((a) => (k === "Alle" || anSeite(a) === k) && AN_OFFEN.has(a.status)).length;
  const fehlend = Object.keys(AN_SEITE).filter((k) => !anPf(k).eingerichtet);
  el.innerHTML = `
    <div class="an-kopf karte">
      <div class="an-status">${Object.keys(AN_SEITE).map((k) => {
        const q = anPf(k);
        return q.eingerichtet
          ? `<div>📬 <b>${esc(q.adresse)}</b> · zuletzt geprüft ${esc(q.letzter_abruf || "noch nie")}${q.fehler ? `<div class="an-fehler">⚠ ${esc(q.fehler)}</div>` : ""}</div>`
          : `<div><b>${esc(AN_SEITE[k])}:</b> Postfach noch nicht verbunden. <a href="#" data-einrichten="${k}">Einrichten</a></div>`;
      }).join("")}
        ${p.ki ? "" : `<div class="an-fehler">⚠ KI (Workers AI) ist nicht verbunden, Entwürfe kommen nur aus den Regeln.</div>`}</div>
      <div class="knoepfe">
        ${p.eingerichtet ? `<button class="btn haupt" id="an-holen">Postfächer jetzt prüfen</button>` : `<button class="btn haupt" id="an-einrichten">Einrichten</button>`}
        <button class="btn" id="an-neu">＋ Anfrage einfügen</button>
        <button class="btn" id="an-regeln">Regeln für Antworten</button>
      </div>
      <div class="an-filter an-seiten">${["Alle", ...Object.keys(AN_SEITE)].map((k) =>
        `<button class="btn klein ${k === AN.seite ? "an" : ""}" data-s="${k}">${k === "Alle" ? "Alle Websites" : AN_SEITE[k]} <span class="meta">${seitenZahl(k)} offen</span></button>`).join("")}</div>
      <div class="an-filter an-status-filter">${Object.keys(AN_FILTER).map((f) =>
        `<button class="btn klein ${f === AN.filter ? "an" : ""}" data-f="${f}">${f} <span class="meta">${zahl(f)}</span></button>`).join("")}</div>
    </div>
    <div class="zwei"><div class="liste" id="an-liste"></div><div class="detail karte ${AN.aktuell ? "" : "leer"}" id="an-detail"></div></div>`;
  $("#an-liste").innerHTML = liste.map(anKarte).join("") ||
    `<div class="a-leer">${AN.filter === "Offen" ? "Keine offenen Anfragen. Neue Mails werden alle 10 Minuten geholt." : "Nichts in dieser Ansicht."}</div>`;
  $("#an-liste").onclick = (e) => {
    const k = e.target.closest(".eintrag");
    if (k) { anEntwurfSichern(); AN.aktuell = k.dataset.id; detailVerlauf(); anDetail(); anMarkiere(); }
  };
  el.querySelectorAll(".an-status-filter button").forEach((b) => b.onclick = () => { AN.filter = b.dataset.f; anfragen(el); });
  el.querySelectorAll(".an-seiten button").forEach((b) => b.onclick = () => { AN.seite = b.dataset.s; anfragen(el); });
  el.querySelectorAll("[data-einrichten]").forEach((x) => x.onclick = (e) => { e.preventDefault(); anEinrichtenHilfe(x.dataset.einrichten); });
  const h = $("#an-holen"); if (h) h.onclick = anHolen;
  const ei = $("#an-einrichten"); if (ei) ei.onclick = () => anEinrichtenHilfe(fehlend[0] || "heizlast");
  $("#an-neu").onclick = anNeuDialog;
  $("#an-regeln").onclick = () => anRegelnDialog();
  anDetail();
}
// Änderungen am Entwurf gehen nie verloren: gespeichert wird kurz nach dem Tippen und beim Wechseln der Anfrage
let anSichernT = null, anUngesichert = null;
async function anEntwurfSichern() {
  clearTimeout(anSichernT);
  const u = anUngesichert; anUngesichert = null;
  if (!u) return;
  const zeige = (t) => { const s = $("#an-gesichert"); if (s && AN.aktuell === u.id) s.textContent = t; };
  try {
    await api("/anfrage/" + encodeURIComponent(u.id), "PUT", { entwurf_betreff: u.betreff, entwurf_text: u.text });
    zeige("✓ gespeichert");
  } catch (e) { if (!anUngesichert) anUngesichert = u; zeige("⚠ noch nicht gespeichert, bitte „Entwurf speichern“ tippen"); }
}

// Mail einem Projekt zuordnen (z. B. wenn der Kunde von einer anderen Adresse schreibt)
async function anZuordnen(a, pid) {
  await anEntwurfSichern();
  const r = await speichere("/grundinfos/zuordnung/" + encodeURIComponent(a.id), "POST", { projekt_id: pid });
  if (typeof HL !== "undefined") HL.liste = null;
  if (typeof GI !== "undefined") GI.cache = {};
  toast(pid ? `Zugeordnet: ${r.name}. Anhänge und Prüfliste sind mitgezogen.` : "Vom Projekt gelöst.", 4000);
  await anfragenLaden(); anfragen($("#inhalt"));
}
async function anZuordnungDialog(a) {
  const r = await api("/grundinfos/zuordnung/" + encodeURIComponent(a.id));
  const zeilen = (q) => r.projekte.filter((p) => !q || [p.name, p.kunde, p.adresse].join(" ").toLowerCase().includes(q)).slice(0, 30).map((p) =>
    `<button class="btn an-projektwahl ${p.id === a.projekt_id ? "haupt" : ""}" data-p="${esc(p.id)}"><b>${esc(p.name || p.kunde)}</b><span class="meta">${esc([p.kunde !== p.name ? p.kunde : "", p.adresse, p.status, p.grund].filter(Boolean).join(" · "))}</span></button>`).join("")
    || `<p class="meta">Kein passendes Projekt gefunden.</p>`;
  dialog(`<h2>Zu welchem Projekt gehört die Mail?</h2>
    <p class="meta">Die Anhänge ziehen mit um. Weitere Mails von ${esc(a.von_mail)} landen danach von selbst in diesem Projekt.</p>
    <div class="feld"><label>Suchen</label><input id="az-suche" placeholder="Name, Ort oder Straße"></div>
    <div id="az-liste">${zeilen("")}</div>
    <div class="knoepfe">${a.projekt_id ? `<button class="btn" id="az-loesen">Gehört zu keinem Projekt</button>` : ""}<button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const los = async (pid) => {
      hg.querySelectorAll("button").forEach((b) => (b.disabled = true));
      try { await anZuordnen(a, pid); hg.remove(); } catch (e) { hg.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
    };
    $("#az-suche", hg).oninput = (e) => { $("#az-liste", hg).innerHTML = zeilen(e.target.value.trim().toLowerCase()); };
    $("#az-liste", hg).onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) (b.dataset.p === a.projekt_id ? hg.remove() : los(b.dataset.p)); };
    const l = $("#az-loesen", hg); if (l) l.onclick = () => los("");
  });
}
async function anZuordnungZeigen(a) {
  const el = $("#an-zuordnung");
  if (!el) return;
  const dlg = () => anZuordnungDialog(a).catch((e) => toast("Fehler: " + e.message, 4000));
  if (a.projekt_id) {
    const wie = (a.verlauf || []).map((x) => x[1]).reverse().find((t) => /^(?:Projekt erkannt|Von Hand zugeordnet)/.test(t)) || "";
    el.innerHTML = `📁 Gehört zu <b id="an-projektname">Heizlast-Projekt</b>${/^Von Hand/.test(wie) ? ` <span class="meta">(von dir zugeordnet)</span>` : wie ? ` <span class="meta">${esc(wie.replace(/^Projekt erkannt\s*/, ""))}</span>` : ""} <button class="btn klein" id="az-auf">Ändern</button>`;
    $("#az-auf").onclick = dlg;
    if (!(a.verlauf || []).some((x) => x[1] === "Kein laufendes Projekt gefunden") || /^Von Hand/.test(wie)) return;
    // Für diese Mail ist ein eigenes Projekt entstanden. Sieht es nach einem bekannten Kunden aus, gleich fragen
    const r = await api("/grundinfos/zuordnung/" + encodeURIComponent(a.id)).catch(() => null);
    if (!r || !r.vorschlag || !el.isConnected) return;
    const v = r.vorschlag, d = document.createElement("div");
    d.className = "an-vorschlag";
    d.innerHTML = `Oder gehört die Mail zu <b>${esc(v.name || v.kunde)}</b>? <span class="meta">(${esc(v.grund)})</span> <button class="btn klein haupt" id="az-ja">Ja, zuordnen</button>`;
    el.append(d);
    $("#az-ja").onclick = (e) => { e.target.disabled = true; anZuordnen(a, v.id).catch(() => { e.target.disabled = false; }); };
    return;
  }
  let r;
  try { r = await api("/grundinfos/zuordnung/" + encodeURIComponent(a.id)); } catch (e) { return el.remove(); }
  if (!el.isConnected) return;
  if (!r.projekte.length) return el.remove();   // es gibt noch kein Projekt, nichts zuzuordnen
  const v = r.vorschlag;
  el.innerHTML = v
    ? `📁 Gehört wahrscheinlich zu <b>${esc(v.name || v.kunde)}</b> <span class="meta">(${esc(v.grund)})</span> <button class="btn klein haupt" id="az-ja">Zuordnen</button> <button class="btn klein" id="az-auf">Anderes Projekt</button>`
    : `📁 Noch keinem Projekt zugeordnet. <button class="btn klein" id="az-auf">Projekt wählen</button>`;
  if (v) $("#az-ja").onclick = (e) => { e.target.disabled = true; anZuordnen(a, v.id).catch(() => { e.target.disabled = false; }); };
  $("#az-auf").onclick = dlg;
}

function anMarkiere() { document.querySelectorAll("#an-liste .eintrag").forEach((x) => x.classList.toggle("an", x.dataset.id === AN.aktuell)); }

function anKarte(a) {
  const pr = a.pruefung || {};
  const amp = AMPEL[pr.passt];
  const fehlt = (pr.fehlt || []).length;
  const chips = [
    `<span class="chip an-seite ${anSeite(a)}">${anSeite(a) === "bim" ? "BIM und CAD" : "Heizlast"}</span>`,
    amp && a.status !== "Aussortiert" ? `<span class="chip ${amp[0]}">${amp[1]}</span>` : "",
    `<span class="chip ${a.status === "Gesendet" ? "gruen" : a.status === "Entwurf bereit" ? "blau" : ""}">${esc(a.status)}</span>`,
    pr.art === "nachtrag" ? `<span class="chip lila">Nachtrag</span>` : "",
    anWartet(a) >= 0 ? `<span class="chip ${anWartet(a) >= 4 ? "gelb" : ""}">⏳ wartet ${anWartet(a) ? `seit ${anWartet(a)} Tag${anWartet(a) > 1 ? "en" : ""}` : "seit heute"}</span>` : "",
    fehlt && !["Erledigt", "Aussortiert"].includes(a.status) ? `<span class="chip rot">es fehl${fehlt > 1 ? "en" : "t"} ${fehlt} Angabe${fehlt > 1 ? "n" : ""}</span>` : "",
    a.anhaenge.length ? `<span class="chip">📎 ${a.anhaenge.length}</span>` : "",
    a.projekt_id ? `<span class="chip lila" title="Gehört zu einem Heizlast-Projekt des Agenten">🤖 Projekt</span>` : "",
    a.freigabe_code && a.status !== "Gesendet" ? `<span class="chip blau">✉ zur Freigabe gemailt</span>` : "",
    (pr.fragen || []).length && AN_OFFEN.has(a.status) ? `<span class="chip gelb">❓ Kunde fragt etwas</span>` : "",
    a.fehler ? `<span class="chip rot" title="${esc(a.fehler)}">⚠${/kam nicht an/.test(a.fehler) ? " kam nicht an" : ""}</span>` : "",
  ].join("");
  return `<div class="eintrag ${AN_OFFEN.has(a.status) ? "neu" : ""} ${a.id === AN.aktuell ? "an" : ""}" data-id="${esc(a.id)}">
    <div class="t">${esc(a.von_name || a.von_mail || "Unbekannt")}</div>
    <div class="meta">${esc(a.betreff || "(ohne Betreff)")} · ${anDatum(a.eingang)}</div>
    ${pr.zusammenfassung ? `<div class="meta an-kurz">${esc(pr.zusammenfassung)}</div>` : ""}
    <div class="chips">${chips}</div></div>`;
}

// Nur was der Kunde neu geschrieben hat, ohne die alte Mail darunter (die ganze Mail steht unter „Original-Mail“)
function anNeuerText(t) {
  const z = String(t || "").split("\n");
  const i = z.findIndex((x, n) => n > 0 && (/^\s*(?:Von|From):\s/.test(x) || /^-{3,}\s*(?:Urspr|Original|Weitergel)/i.test(x) || /^\s*Am .{6,90}(?:schrieb|<\s*$)/.test(x)));
  return (i > 0 ? z.slice(0, i) : z).filter((x) => !/^\s*>/.test(x)).join("\n").replace(/\n{3,}/g, "\n\n").trim() || String(t || "").trim();
}

// Handy: „Zurück zur Liste“ und die Zurück-Taste schließen die offene Anfrage
function anSchliessen() {
  if (S.reiter !== "anfragen" || !AN.aktuell) return;
  anEntwurfSichern();
  AN.aktuell = null; anDetail(); anMarkiere();
}
window.addEventListener("popstate", anSchliessen);

// Anhänge der Mail: antippen zum Öffnen. Was noch im Postfach liegt, wird dabei geladen
const AN_ANSEHEN = /^(?:application\/pdf|image\/(?:png|jpeg|webp|gif))$/;
const anGroesse = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1000)) + " KB");
async function anDateienZeigen(a) {
  const box = $("#an-dateien");
  let r;
  try { r = await api("/anfrage/" + encodeURIComponent(a.id) + "/dateien"); } catch (e) { return; }   // Namen stehen schon da
  if (!box || !box.isConnected || !r.dateien.length) return;
  const zeichne = () => {
    box.innerHTML = r.dateien.map((d, i) => d.status === "fertig" || d.ladbar
      ? `<button class="btn klein" data-datei="${i}">📎 ${esc(d.name)} <span class="meta">${d.groesse ? anGroesse(d.groesse) : ""}</span></button>`
      : `<span class="meta">📎 ${esc(d.name)}${d.fehler ? ` (${esc(d.fehler)}, liegt im Postfach)` : ""}</span>`).join(" ");
    box.querySelectorAll("[data-datei]").forEach((b) => b.onclick = () => oeffne(+b.dataset.datei));
  };
  const oeffne = async (i) => {
    const knopf = box.querySelector(`[data-datei="${i}"]`), text = knopf.innerHTML, ansehen = AN_ANSEHEN.test(r.dateien[i].typ);
    const fenster = ansehen ? window.open("", "_blank") : null;   // sofort öffnen, sonst blockt der Browser das Fenster
    box.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try {
      for (let n = 0; r.dateien[i].status !== "fertig"; n++) {
        knopf.textContent = `Lade aus dem Postfach … ${n ? n + 1 : ""}`;
        const neu = await api("/anfrage/" + encodeURIComponent(a.id) + "/dateien", "POST", {});
        r.dateien = neu.dateien;
        if (neu.fehler) throw new Error(neu.fehler);
        if (r.dateien[i].status !== "fertig" && (!r.dateien[i].ladbar || !neu.stuecke || n > 300)) throw new Error(r.dateien[i].fehler || "Die Datei ist im Postfach nicht zu finden.");
      }
      const d = r.dateien[i];
      let b64 = "";
      for (let t = 0; t < d.teile; t++) b64 += (await api(`/heizlast/datei/${encodeURIComponent(d.datei_id)}/${t}`)).daten;
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      // Nur PDF und Bilder im Browser zeigen, alles andere herunterladen
      const url = URL.createObjectURL(new Blob([bytes], { type: ansehen ? d.typ : "application/octet-stream" }));
      if (fenster) fenster.location = url;
      else { const l = document.createElement("a"); l.href = url; l.download = d.name; l.click(); }
      setTimeout(() => URL.revokeObjectURL(url), 6e5);
    } catch (e) {
      if (fenster) fenster.close();
      toast("Datei konnte nicht geladen werden: " + e.message, 5000);
    }
    knopf.innerHTML = text;
    if (box.isConnected) zeichne();
  };
  zeichne();
}

function anDetail() {
  const el = $("#an-detail");
  if (!el) return;
  const a = AN.aktuell && anEintrag(AN.aktuell);
  if (!a) { el.classList.add("leer"); el.innerHTML = `<p class="meta">Links eine Anfrage wählen.</p>`; return; }
  el.classList.remove("leer");
  const pr = a.pruefung || {};
  const ang = pr.angaben || {};
  const amp = AMPEL[pr.passt];
  const zeile = (k, v) => v || v === 0 ? `<tr><td>${k}</td><td>${esc(v)}</td></tr>` : "";
  const sym = { vorhanden: "✅", fehlt: "❌", unklar: "❔" };
  const gesendet = a.status === "Gesendet";
  const seite = anSeite(a);
  const pfA = anPf(seite);
  const LEISTUNG = { tga: "TGA-Planung", bim: "BIM-Datenarbeit", entwaesserung: "Entwässerungsgesuch", heizlast: "Heizlast", sonstiges: "Sonstiges" };
  const angabenZeilen = seite === "bim"
    ? `${zeile("Leistung", LEISTUNG[ang.leistungsart] || ang.leistungsart)}${zeile("Projekt", ang.projekt)}${zeile("Gebäude", ang.gebaeudetyp)}
       ${zeile("Ort", [ang.plz, ang.ort].filter(Boolean).join(" "))}${zeile("Umfang", ang.umfang)}${zeile("Termin", ang.termin)}${zeile("Formate", ang.formate)}`
    : `${zeile("Gebäude", ang.gebaeudetyp)}${zeile("Baujahr", ang.baujahr)}${zeile("Wohnfläche", ang.flaeche_m2 ? ang.flaeche_m2 + " m²" : "")}
       ${zeile("Geschosse", ang.geschosse)}${zeile("Dämmung", ang.daemmung)}${zeile("Ort", [ang.plz, ang.ort].filter(Boolean).join(" "))}${zeile("Anlass", ang.anlass)}`;
  el.innerHTML = `
    <button class="btn klein zurueck" id="zurueck">← Zurück zur Liste</button>
    <h2>${esc(a.von_name || a.von_mail)}</h2>
    <div class="meta">${esc(a.von_mail)} · ${anDatum(a.eingang)} · ${a.quelle === "mail" ? "per Mail an " + esc(pfA.adresse || "info@" + AN_SEITE[seite]) : pr.grundinfos ? "deine Mail an den Kunden (" + AN_SEITE[seite] + ")" : "von Hand eingefügt (" + AN_SEITE[seite] + ")"}</div>
    <div class="meta"><b>${esc(a.betreff || "(ohne Betreff)")}</b></div>

    <div class="an-block an-ampel ${amp ? amp[0] : ""}">
      <b>${amp ? (pr.passt === "ja" ? "✔ Passt" : pr.passt === "nein" ? "✖ Passt nicht" : "? Bitte selbst prüfen") : "Noch nicht geprüft"}</b>
      ${pr.grund ? ` – ${esc(pr.grund)}` : ""}
      ${pr.zusammenfassung ? `<div>${esc(pr.zusammenfassung)}</div>` : ""}
    </div>
    ${a.fehler ? (/kam nicht an/.test(a.fehler) ? `<div class="an-block an-ampel rot"><b>⚠ ${esc(a.fehler)}</b></div>` : `<div class="an-fehler">⚠ ${esc(a.fehler)}</div>`) : ""}
    ${a.text ? `<div class="an-block an-nachricht"><h3>Nachricht</h3><div class="an-nachricht-text">${esc(anNeuerText(a.text))}</div>${a.anhaenge.length ? `<div class="an-dateien" id="an-dateien"><span class="meta">📎 ${a.anhaenge.map(esc).join(", ")}</span></div>` : ""}</div>` : ""}
    ${(() => {
      const l = AN.liste.filter((b) => b.id !== a.id && b.status !== "Aussortiert" && ((a.projekt_id && b.projekt_id === a.projekt_id) || (a.von_mail && b.von_mail === a.von_mail && (!a.projekt_id || !b.projekt_id))));
      return l.length ? `<details class="an-block"><summary>Weitere Mails mit diesem Kunden (${l.length})</summary>${l.slice(0, 20).map((b) =>
        `<button class="btn an-projektwahl" data-an-mail="${esc(b.id)}"><b>${b.status === "Gesendet" ? "↗" : "↙"} ${esc(b.betreff || b.entwurf_betreff || "(ohne Betreff)")}</b><span class="meta">${anDatum(b.eingang)} · ${esc(b.status)}${b.anhaenge.length ? ` · 📎 ${b.anhaenge.length}` : ""} · ${esc(anNeuerText(b.text || b.entwurf_text || "").slice(0, 110))}</span></button>`).join("")}</details>` : "";
    })()}
    ${seite === "heizlast" && a.quelle !== "agent" && a.status !== "Aussortiert" ? `<div class="an-block an-zuordnung" id="an-zuordnung"><span class="meta">Suche passendes Projekt …</span></div>` : ""}
    ${typeof angebotAusAnfrage === "function" && a.status !== "Aussortiert" ? `<div class="knoepfe">${(() => {
      const v = (PJ.liste || []).find((x) => x.anfrage_id === a.id);
      return v ? `<button class="btn" id="an-angebot">📄 Zum Angebot ${esc(v.angebot.nummer || "")} (${esc(v.status)})</button>`
        : `<button class="btn haupt" id="an-angebot">📄 Angebot erstellen</button><span class="meta">mit Paketpreis und fortlaufender Nummer, als PDF</span>`;
    })()}</div>` : ""}

    <div class="an-raster">
      <div class="an-block"><h3>Angaben</h3><table class="g-tab">
        ${angabenZeilen}
      </table></div>
      <div class="an-block"><h3>Unterlagen</h3>
        <div class="an-unterlagen-ki">${(pr.unterlagen || []).map((u) => `<div class="an-unterlage">${sym[u.status] || "❔"} ${esc(u.name)}</div>`).join("") || `<p class="meta">Noch nicht geprüft.</p>`}</div>
        ${a.anhaenge.length ? `<div class="meta" style="margin-top:6px">📎 ${a.anhaenge.map(esc).join(", ")}</div>` : `<div class="meta" style="margin-top:6px">Keine Anhänge</div>`}
        ${(pr.rueckfragen || []).length ? `<h3>Rückfragen</h3>${pr.rueckfragen.map((r) => `<div class="an-unterlage">• ${esc(r)}</div>`).join("")}` : ""}
      </div>
    </div>

    <div class="an-block">
      <h3>Antwort ${gesendet ? `<span class="chip gruen">gesendet ${anDatum(a.gesendet_am)}</span>` : "(Entwurf, wird erst nach Freigabe gesendet)"}</h3>
      ${(pr.fragen || []).length && !gesendet ? `<div class="an-frage"><b>❓ Der Kunde fragt:</b>${pr.fragen.map((f) => `<div>„${esc(f)}“</div>`).join("")}</div>` : ""}
      <div class="feld"><label>An</label><input id="an-an" value="${esc(a.von_mail)}"></div>
      <div class="feld"><label>Betreff</label><input id="an-betreff" value="${esc(a.entwurf_betreff || "Re: " + (a.betreff || ""))}"></div>
      <div class="feld"><label>Text <span class="meta" id="an-gesichert"></span></label><textarea id="an-text" rows="14">${esc(a.entwurf_text || "")}</textarea></div>
      ${((pfA.regeln || {}).hinweise || []).length ? `<div class="feld"><select id="an-baustein" aria-label="Textbaustein einfügen"><option value="">＋ Textbaustein einfügen (Preis, Lieferzeit, Ablauf …)</option>${pfA.regeln.hinweise.map((h, i) =>
        `<option value="${i}">${esc(h.length > 90 ? h.slice(0, 88) + "…" : h)}</option>`).join("")}<option value="regeln">✎ Bausteine ändern …</option></select></div>` : ""}
      <div class="knoepfe">
        <button class="btn haupt" id="an-senden" ${pfA.eingerichtet ? "" : "disabled title=\"Erst das Postfach " + esc(AN_SEITE[seite]) + " verbinden\""}>${gesendet ? "Nochmal senden" : "Freigeben und senden"}</button>
        <button class="btn" id="an-mailprog" title="Entwurf in Thunderbird öffnen und dort selbst senden">Im Mailprogramm öffnen</button>
        <button class="btn" id="an-speichern">Entwurf speichern</button>
        ${AN.postfach.freigabe_an && !gesendet ? `<button class="btn" id="an-freigabe" title="Entwurf an ${esc(AN.postfach.freigabe_an)} mailen, Antwort mit SENDEN schickt ihn ab">Zur Freigabe mailen</button>` : ""}
        <button class="btn" id="an-pruefen" title="KI prüft die Anfrage mit den aktuellen Regeln neu">Neu prüfen</button>
      </div>
      ${pfA.eingerichtet ? "" : `<p class="meta">„Freigeben und senden“ geht, sobald das Postfach ${esc(AN_SEITE[seite])} verbunden ist. Bis dahin: „Im Mailprogramm öffnen“.</p>`}
    </div>

    <div class="knoepfe">
      ${a.projekt_id ? `<button class="btn haupt" id="an-projekt">🔥 Heizlast-Projekt öffnen</button>`
        : seite === "heizlast" && a.status !== "Aussortiert" ? `<button class="btn haupt" id="an-hl-neu" title="Projekt im Reiter Heizlast anlegen, Angaben aus der Anfrage übernehmen">🔥 Heizlast-Projekt anlegen</button>` : ""}
      <button class="btn" id="an-auftrag">Als Auftrag übernehmen</button>
      ${a.status === "Erledigt" || a.status === "Aussortiert" || a.status === "Passt nicht"
        ? `<button class="btn" id="an-oeffnen">Wieder öffnen</button>`
        : `<button class="btn" id="an-erledigt">Erledigt</button><button class="btn" id="an-aussortieren">Aussortieren</button>`}
      <button class="btn" id="an-loeschen">Löschen</button>
    </div>
    <div class="feld"><label>Notiz</label><textarea id="an-notiz" rows="2">${esc(a.notiz || "")}</textarea></div>

    <details class="an-block"><summary>Original-Mail anzeigen</summary><pre class="an-original">${esc(a.text || "")}</pre></details>
    <details class="an-block"><summary>Verlauf</summary>${(a.verlauf || []).slice().reverse().map(([z, t]) => `<div class="meta">${esc(z)} – ${esc(t)}</div>`).join("")}</details>`;

  const wert = () => ({ an: $("#an-an").value.trim(), betreff: $("#an-betreff").value, text: $("#an-text").value });
  const zu = $("#zurueck"); if (zu) zu.onclick = () => (history.state && history.state.detail ? history.back() : anSchliessen());
  for (const f of ["#an-text", "#an-betreff"]) $(f).addEventListener("input", () => {
    const w = wert();
    Object.assign(a, { entwurf_betreff: w.betreff, entwurf_text: w.text });
    if (gesendet) return;   // was schon beim Kunden ist, bleibt im Verlauf, wie es war
    anUngesichert = { id: a.id, betreff: w.betreff, text: w.text };
    $("#an-gesichert").textContent = "…";
    clearTimeout(anSichernT); anSichernT = setTimeout(anEntwurfSichern, 1200);
  });
  // Baustein kommt an die Stelle „[hier antworten]“, sonst dorthin, wo der Cursor steht
  const bs = $("#an-baustein");
  if (bs) bs.onchange = () => {
    const v = bs.value; bs.value = "";
    if (v === "regeln") return anRegelnDialog(seite);
    const satz = v !== "" && pfA.regeln.hinweise[+v], t = $("#an-text");
    if (!satz) return;
    const l = t.value.indexOf("[hier antworten]");
    if (l >= 0) t.setRangeText(satz, l, l + 16, "end"); else t.setRangeText(satz, t.selectionStart, t.selectionEnd, "end");
    t.dispatchEvent(new Event("input")); t.focus();
  };
  el.querySelectorAll("[data-an-mail]").forEach((x) => x.onclick = () => { anEntwurfSichern(); AN.aktuell = x.dataset.anMail; anDetail(); anMarkiere(); el.scrollTop = 0; });
  anZuordnungZeigen(a);
  if (a.anhaenge.length && a.quelle === "mail") anDateienZeigen(a);
  const neuLaden = async () => { await anEntwurfSichern(); await anfragenLaden(); anfragen($("#inhalt")); };
  const setze = async (status, eintrag) => {
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { status, verlauf_eintrag: eintrag || "Status: " + status });
    await neuLaden();
  };
  $("#an-speichern").onclick = async () => {
    const w = wert(); clearTimeout(anSichernT); anUngesichert = null;
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { entwurf_betreff: w.betreff, entwurf_text: w.text, von_mail: w.an });
    Object.assign(a, { entwurf_betreff: w.betreff, entwurf_text: w.text, von_mail: w.an });
    toast("Entwurf gespeichert");
  };
  const fg = $("#an-freigabe");
  if (fg) fg.onclick = async () => {
    const w = wert();
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { entwurf_betreff: w.betreff, entwurf_text: w.text, von_mail: w.an });
    fg.disabled = true; fg.textContent = "Sende …";
    try {
      const r = await speichere("/anfrage/" + encodeURIComponent(a.id) + "/freigabe", "POST", {});
      toast(r.ok ? `Entwurf an ${AN.postfach.freigabe_an} gemailt. Antworte dort mit SENDEN.` : "Nicht gemailt: " + (r.grund || ""), 5000);
    } finally { await neuLaden(); }
  };
  if ($("#an-projekt")) $("#an-projekt").onclick = () => heizlastOeffnen(a.projekt_id);
  const hlNeu = $("#an-hl-neu");
  if (hlNeu) hlNeu.onclick = async () => {
    hlNeu.disabled = true; hlNeu.textContent = "Lege an …";
    try {
      const r = await speichere("/anfragen/" + encodeURIComponent(a.id) + "/heizlast-projekt", "POST", {});
      a.projekt_id = r.id;
      if (typeof HL !== "undefined") HL.liste = null;
      if (typeof PJ !== "undefined") PJ.liste = null;
      toast(r.neu ? "Heizlast-Projekt angelegt. Baujahr und Ort sind übernommen." : "Das Heizlast-Projekt gab es schon.", 4000);
      await heizlastOeffnen(r.id);
    } catch (e) { hlNeu.disabled = false; hlNeu.textContent = "🔥 Heizlast-Projekt anlegen"; }
  };
  $("#an-notiz").onchange = (e) => speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { notiz: e.target.value }).then(() => { a.notiz = e.target.value; });
  $("#an-pruefen").onclick = async (e) => {
    if (a.entwurf_text && !confirm("Neu prüfen ersetzt den jetzigen Entwurf. Weiter?")) return;
    clearTimeout(anSichernT); anUngesichert = null;
    e.target.disabled = true; e.target.textContent = "Prüfe …";
    try { await speichere("/anfrage/" + encodeURIComponent(a.id) + "/pruefen", "POST", {}); toast("Neu geprüft"); }
    finally { await neuLaden(); }
  };
  $("#an-mailprog").onclick = () => {
    const w = wert();
    mailto(w.an, w.betreff, w.text);
    setTimeout(() => {
      if (confirm("Hast du die Mail im Mailprogramm abgeschickt? Dann markiere ich die Anfrage als „Gesendet“.")) setze("Gesendet", "Im Mailprogramm gesendet");
    }, 800);
  };
  $("#an-senden").onclick = () => {
    const w = wert();
    if (!w.text.trim()) return toast("Der Text ist leer.");
    const luecke = w.text.indexOf("[hier antworten]");
    if (luecke >= 0) {
      $("#an-text").focus(); $("#an-text").setSelectionRange(luecke, luecke + 16);
      return toast("Der Kunde hat etwas gefragt. Bitte bei „[hier antworten]“ deine Antwort eintragen oder die Zeile löschen.", 6000);
    }
    clearTimeout(anSichernT); anUngesichert = null;
    dialog(`<h2>Antwort jetzt senden?</h2>
      <p>Von <b>${esc(pfA.adresse)}</b> an <b>${esc(w.an)}</b></p>
      <p class="meta">Betreff: ${esc(w.betreff)}</p>
      <pre class="an-original" style="max-height:40vh">${esc(w.text)}</pre>
      <div class="knoepfe"><button class="btn haupt" id="an-ja">Ja, senden</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
      $("#an-ja", hg).onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = "Sende …";
        try {
          const r = await speichere("/anfrage/" + encodeURIComponent(a.id) + "/senden", "POST", { ...w, nochmal: gesendet });
          hg.remove();
          toast(r.kopie ? `Gesendet. Kopie liegt in „${r.kopie}“.` : "Gesendet.", 4000);
          await neuLaden();
        } catch (err) { e.target.disabled = false; e.target.textContent = "Ja, senden"; }
      };
    });
  };
  const angKnopf = $("#an-angebot"); if (angKnopf) angKnopf.onclick = () => angebotAusAnfrage(a.id);
  $("#an-auftrag").onclick = async () => {
    const fach = seite === "bim" ? ({ tga: "heizlast", bim: "bim", entwaesserung: "entwaesserung" }[ang.leistungsart] || "bim") : "heizlast";
    const art = seite === "bim" ? (LEISTUNG[ang.leistungsart] || "Anfrage bimundcad.de") : "Heizlast";
    const r = await speichere("/eigen", "POST", {
      titel: `${art}: ${a.von_name || a.von_mail}${ang.ort ? " (" + ang.ort + ")" : ""}`,
      auftraggeber: a.von_name || a.von_mail, ort: [ang.plz, ang.ort].filter(Boolean).join(" "), frist: "", link: "",
      beschreibung: [pr.zusammenfassung, ang.projekt, ang.umfang, ang.termin ? "Termin " + ang.termin : "",
        ang.baujahr ? "Baujahr " + ang.baujahr : "", ang.flaeche_m2 ? ang.flaeche_m2 + " m²" : "",
        "Mail: " + a.von_mail].filter(Boolean).join(" · "),
      fachgebiet: fach,
    });
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { verlauf_eintrag: "Als Auftrag übernommen" });
    await laden();
    toast("Als Auftrag angelegt");
    if (r && r.id && window.zeigeTreffer && confirm("Zum neuen Auftrag wechseln?")) zeigeTreffer(r.id);
  };
  const o = $("#an-oeffnen"); if (o) o.onclick = () => setze("Entwurf bereit", "Wieder geöffnet");
  const er = $("#an-erledigt"); if (er) er.onclick = () => setze("Erledigt");
  const au = $("#an-aussortieren"); if (au) au.onclick = () => setze("Aussortiert");
  $("#an-loeschen").onclick = async () => {
    if (!confirm("Anfrage aus der App löschen? (Im Postfach bleibt die Mail.)")) return;
    await speichere("/anfrage/" + encodeURIComponent(a.id), "DELETE");
    AN.aktuell = null; await neuLaden();
  };
}

async function anHolen(e) {
  const b = e && e.target; if (b) { b.disabled = true; b.textContent = "Prüfe Postfach …"; }
  try {
    const r = await api("/anfragen/abholen", "POST", {});
    toast((r.neu ? `${r.neu} neue Mail${r.neu > 1 ? "s" : ""} geholt` : r.ok ? "Keine neuen Mails" : "") + (r.fehler ? (r.neu ? " · " : "") + "Fehler: " + r.fehler : ""), 5000);
  } catch (err) { toast("Fehler: " + err.message, 5000); }
  await anfragenLaden(); anfragen($("#inhalt"));
}

function anNeuDialog() {
  dialog(`<h2>Anfrage von Hand einfügen</h2>
    <p class="meta">Zum Beispiel aus WhatsApp, einem Telefonat oder einer Mail an eine andere Adresse. Die KI prüft sie wie eine Mail.</p>
    <div class="reihe"><div class="feld"><label>Name</label><input id="n-name"></div><div class="feld"><label>E-Mail</label><input id="n-mail" type="email"></div></div>
    <div class="feld"><label>Website / Leistung</label><select id="n-seite">${Object.keys(AN_SEITE).map((k) =>
      `<option value="${k}" ${k === (AN.seite === "Alle" ? "heizlast" : AN.seite) ? "selected" : ""}>${AN_SEITE[k]}${k === "bim" ? " (TGA, BIM, Entwässerung)" : " (Heizlast)"}</option>`).join("")}</select></div>
    <div class="feld"><label>Betreff</label><input id="n-betreff" value="Anfrage"></div>
    <div class="feld"><label>Text der Anfrage</label><textarea id="n-text" rows="8"></textarea></div>
    <div class="feld"><label>Vorhandene Unterlagen (Dateinamen, durch Komma getrennt)</label><input id="n-anh" placeholder="z. B. Grundriss EG.pdf, Schnitt.pdf"></div>
    <div class="knoepfe"><button class="btn haupt" id="n-ok">Prüfen lassen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#n-ok", hg).onclick = async (e) => {
      if (!$("#n-text", hg).value.trim()) return toast("Bitte den Text einfügen.");
      e.target.disabled = true; e.target.textContent = "KI prüft …";
      try {
        const r = await speichere("/anfragen", "POST", {
          postfach: $("#n-seite", hg).value,
          von_name: $("#n-name", hg).value, von_mail: $("#n-mail", hg).value, betreff: $("#n-betreff", hg).value,
          text: $("#n-text", hg).value, anhaenge: $("#n-anh", hg).value.split(",").map((s) => s.trim()).filter(Boolean),
        });
        hg.remove(); AN.aktuell = r.id; AN.filter = "Alle";
        await anfragenLaden(); anfragen($("#inhalt"));
      } catch (err) { e.target.disabled = false; e.target.textContent = "Prüfen lassen"; }
    };
  });
}

// Regeln: jede Liste eine Zeile pro Punkt. Mo kann hier alles ergänzen.
const AN_REGEL_FELDER = [
  ["pflicht", "Pflicht-Unterlagen (ohne sie kann ich nicht rechnen)", "liste"],
  ["wuensch", "Wünschenswerte Unterlagen", "liste"],
  ["ausschluss", "Ausschluss: dann passt die Anfrage nicht", "liste"],
  ["rueckfrage", "Erst mich fragen, wenn …", "liste"],
  ["hinweise", "Fakten für die Antwort (Preise, Lieferzeit, Ablauf)", "liste"],
  ["leistung", "Was ich anbiete (ein Satz)", "text"],
  ["ton", "Ton und Länge der Antwort", "text"],
  ["signatur", "Signatur unter jeder Antwort", "text"],
  ["ki_max_tag", "Höchstens so viele KI-Prüfungen pro Tag (kostenloser Rahmen)", "zahl"],
];
async function anRegelnDialog(k) {
  if (!AN.regeln) await anfragenLaden();
  k = AN_SEITE[k] ? k : (AN.seite !== "Alle" ? AN.seite : "heizlast");
  const q = anPf(k);
  const r = q.regeln || (k === "heizlast" ? AN.regeln : {}) || {};
  const felder = AN_REGEL_FELDER.filter(([f]) => k === "heizlast" || f !== "ki_max_tag");
  const feld = ([k, t, art]) => `<div class="feld"><label>${esc(t)}</label>${art === "liste"
    ? `<textarea data-k="${k}" data-art="liste" rows="${Math.min(8, Math.max(3, (r[k] || []).length + 1))}">${esc((r[k] || []).join("\n"))}</textarea>`
    : art === "zahl" ? `<input data-k="${k}" data-art="zahl" type="number" min="0" value="${esc(r[k])}">`
    : `<textarea data-k="${k}" data-art="text" rows="${k === "signatur" ? 3 : 2}">${esc(r[k] || "")}</textarea>`}</div>`;
  dialog(`<h2>Regeln für Anfragen und Antworten</h2>
    <div class="an-filter">${Object.keys(AN_SEITE).map((x) => `<button class="btn klein ${x === k ? "an" : ""}" data-rs="${x}">${AN_SEITE[x]}</button>`).join("")}</div>
    <p class="meta">Regeln für <b>${AN_SEITE[k]}</b>${k === "bim" ? " (TGA-Planung, BIM-Datenarbeit, Entwässerung). Unterlagen mit Präfix „TGA:“, „BIM:“ oder „Entwässerung:“ prüft die KI nur bei passender Anfrage" : ""}. Pro Zeile ein Punkt. Ältere Anfragen prüfst du mit „Neu prüfen“ nach.</p>
    <div class="feld"><label>Entwürfe zur Freigabe mailen an (leer = nur in der App freigeben, gilt für beide Websites)</label><input id="r-freigabe" type="email" value="${esc(AN.postfach.freigabe_an || "")}"></div>
    <div class="feld"><label>Absendername in der Mail (z. B. „${k === "bim" ? "BIM und CAD · Moritz Eisbach" : "Heizlast-Profi · Moritz …"}“)</label><input id="r-absender" value="${esc(q.absender_name || "")}"></div>
    ${felder.map(feld).join("")}
    <p class="meta">Platzhalter in der Signatur wie {sig_name}, {sig_tel}, {sig_mail} kommen aus ⋮ → Einstellungen → Firma und Absender (eine Stelle für alle Absenderdaten).</p>
    ${k === "heizlast" ? `<p class="meta">Die KI-Prüfungen pro Tag gelten für beide Websites zusammen.</p>` : ""}
    <div class="knoepfe"><button class="btn haupt" id="r-ok">Speichern</button><button class="btn" id="r-standard">Auf Standard zurücksetzen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#r-ok", hg).onclick = async () => {
      const neu = {};
      hg.querySelectorAll("[data-k]").forEach((f) => {
        neu[f.dataset.k] = f.dataset.art === "liste" ? f.value.split("\n").map((s) => s.trim()).filter(Boolean)
          : f.dataset.art === "zahl" ? Number(f.value) || 0 : f.value.trim();
      });
      await speichere("/anfragen/regeln", "PUT", { postfach: k, regeln: neu, absender_name: $("#r-absender", hg).value.trim(), freigabe_an: $("#r-freigabe", hg).value.trim() });
      hg.remove(); toast("Regeln gespeichert"); await anfragenLaden();
    };
    $("#r-standard", hg).onclick = async () => {
      if (!confirm("Alle Regeln auf den Standard zurücksetzen? Deine Ergänzungen gehen verloren.")) return;
      await speichere("/anfragen/regeln", "PUT", { postfach: k, regeln: {} });
      hg.remove(); await anfragenLaden(); anRegelnDialog(k);
    };
    hg.querySelectorAll("[data-rs]").forEach((b) => b.onclick = () => { hg.remove(); anRegelnDialog(b.dataset.rs); });
  });
}

function anEinrichtenHilfe(k) {
  k = AN_SEITE[k] ? k : "heizlast";
  const v = k === "bim" ? "BIM_POST_" : "POST_";
  dialog(`<h2>Postfach ${AN_SEITE[k]} verbinden (einmalig, ca. 5 Minuten)</h2>
    <ol>
      <li>Im Cloudflare-Dashboard <b>Workers &amp; Pages → auftragsmanager → Settings → Variables and Secrets</b> öffnen.</li>
      <li><b>Add</b> → Typ <b>Secret</b>, Name <code>${v}BENUTZER</code>, Wert: die Mail-Adresse des Postfachs, zum Beispiel <code>info@${AN_SEITE[k]}</code>.</li>
      <li>Nochmal <b>Add</b> → Typ <b>Secret</b>, Name <code>${v}PASSWORT</code>, Wert: das Passwort dieses Postfachs (aus Bitwarden). <b>Deploy</b> klicken.</li>
      <li>Hier auf „Postfächer jetzt prüfen“ tippen. Danach holt die App regelmäßig selbst neue Mails.</li>
    </ol>
    <p class="meta">Die App liest nur. Mails bleiben im Postfach und ungelesen. Gesendet wird nur, wenn du bei einer Anfrage „Freigeben und senden“ drückst.
    Das Passwort nie in einen Chat schreiben.</p>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`);
}
