// =====================================================================
//  Auftragsmanager – „Dein Tag“ auf der Übersicht
//  Eine einzige Liste statt vieler Kacheln: alles, was heute dran ist, in der Reihenfolge,
//  in der es sich lohnt. Quellen: Freigaben, To-dos, Fristen, Wiedervorlagen, Rückrufe,
//  Heizlast, Projekte und überfällige Rechnungen. Dieselbe Sache steht nur einmal da.
//  Feste Regeln (TAG_RANG), keine KI: gleiche Daten ergeben immer dieselbe Reihenfolge.
//  Eingebunden von heuteHtml()/heuteBinden() in app.js. Kein eigener Speicher auf dem Server.
// =====================================================================
"use strict";

// Kleine Zahl = weiter oben
const TAG_RANG = { zusage: 0, frist: 10, eilig: 12, spaet: 38, anfrage: 20, heizlast: 25, geld: 30, zahlung: 35, todo: 40, anruf: 50, wv: 60, nachfassen: 70, buero: 80, rest: 90 };
const TAG_ART = { // Beschriftung und Farbe des Schildchens
  zusage: ["Zusage", "gruen"], frist: ["Frist", "rot"], eilig: ["Dringend", "rot"], spaet: ["Überfällig", "rot"], anfrage: ["Kunde wartet", "blau"], heizlast: ["Heizlast", "lila"], geld: ["Geld", "gelb"],
  zahlung: ["Zahlung", "gelb"], todo: ["To-do", ""], anruf: ["Rückruf", "gruen"], wv: ["Wiedervorlage", ""], nachfassen: ["Nachfassen", ""], buero: ["Büro", ""], rest: ["Sonstiges", ""],
};
const TAG_FG = { zusage: "zusage", bestaetigung: "zusage", anfrage: "anfrage", anfrage_angebot: "anfrage", heizlast: "heizlast", angebot: "geld", rechnung: "geld",
  erinnerung: "zahlung", nachfassen: "nachfassen", unterlagen: "nachfassen", bewertung: "rest", loeschfrist: "rest" };
const TAG_KURZ = 7;   // so viele Zeilen ohne „weitere zeigen“
const TAG = { alle: false, folge: null };

// Kern ohne Bildschirm (testbar). q: { h, freigaben, aufgaben, treffer, vorgaenge, heizlast, warm, bueros, ohneVorgang }
// treffer/bueros mit frist_d, wv_d, fristbald, wvfaellig wie aus ableiten()/bueroAbleiten()
function tagSammeln(q) {
  const h = q.h, tage = (d) => Math.round((d - h) / 864e5);
  const wann = (d) => { const n = tage(d); return n === 0 ? "heute" : n === 1 ? "morgen" : n > 0 ? `in ${n} Tagen` : n === -1 ? "seit gestern" : `seit ${-n} Tagen`; };
  const da = new Map();
  const dazu = (x) => {
    const alt = da.get(x.key);
    if (!alt) return da.set(x.key, { weitere: [], ...x });
    // Dieselbe Sache aus zwei Quellen: das Dringendere zeigen, das andere nur nennen
    const [oben, unten] = TAG_RANG[x.art] < TAG_RANG[alt.art] ? [{ weitere: alt.weitere, ...x }, alt] : [alt, x];
    oben.weitere = [...oben.weitere, unten.titel];
    oben.betrag = oben.betrag || unten.betrag;
    da.set(x.key, oben);
  };
  for (const s of q.freigaben || []) {
    const key = s.vorgang_id ? "v:" + s.vorgang_id : s.heizlast_id ? "h:" + s.heizlast_id : s.anfrage_id ? "a:" + s.anfrage_id : "fg:" + s.id;
    dazu({ key, typ: "fg", id: s.id, art: TAG_FG[s.art] || "rest", titel: s.titel, wer: s.kunde || "", grund: s.text || "", betrag: s.betrag || 0 });
  }
  for (const v of q.vorgaenge || []) {
    const f = v.status === "Beauftragt" && q.datum(v.frist);
    if (f && tage(f) <= 2) dazu({ key: "v:" + v.id, typ: "v", id: v.id, art: "frist", titel: "Abgabe " + wann(f).replace(/^seit/, "überfällig seit"), wer: v.kunde.firma || v.kunde.name || "", grund: v.titel, d: f });
  }
  for (const p of q.heizlast || []) {
    if (p.phase === "ergebnis_pruefen") dazu({ key: "h:" + p.id, typ: "h", id: p.id, art: "heizlast", titel: "Ergebnis prüfen", wer: p.kunde || "", grund: p.name || "" });
    else if (p.phase === "bereit") dazu({ key: "h:" + p.id, typ: "h", id: p.id, art: "heizlast", titel: "Unterlagen da, auslesen", wer: p.kunde || "", grund: p.name || "" });
  }
  for (const b of q.ohneVorgang || [])
    dazu({ key: "g:" + b.buchung_id, typ: "nf", id: b.buchung_id, art: "zahlung", titel: "Rechnung überfällig", wer: b.kunde || "", grund: `${b.nummer ? b.nummer + " · " : ""}${b.tage_ueber} Tage über dem Zahlungsziel`, betrag: b.betrag || 0 });
  for (const a of q.aufgaben || []) {
    const f = !a.erledigt && q.datum(a.faellig);
    if (!f || f > h) continue;
    dazu({ key: "todo:" + a.id, typ: "todo", id: a.id, art: (+a.prioritaet || 4) <= (f < h ? 2 : 1) ? "eilig" : f < h ? "spaet" : "todo", titel: a.titel, wer: a.projekt ? "# " + a.projekt : "",
      grund: f < h ? "fällig " + wann(f) : "für heute", d: f, prio: +a.prioritaet || 4, bezug: a.bezug || "" });
  }
  const mitTodo = new Set([...da.values()].map((x) => x.bezug).filter(Boolean));
  for (const d of q.treffer || []) {
    if (!d.offen || mitTodo.has("t:" + d.id)) continue;
    const f = d.frist_d && d.frist_d >= h && tage(d.frist_d) <= 2 && !["Neu", "Interessant"].includes(d.status || "Neu") ? d.frist_d : null;
    if (f) dazu({ key: "t:" + d.id, typ: "t", id: d.id, art: "frist", titel: d.titel, wer: d.auftraggeber || "", grund: "Frist " + wann(f), d: f });
    else if (d.wvfaellig) dazu({ key: "t:" + d.id, typ: "t", id: d.id, art: "wv", titel: d.titel, wer: d.auftraggeber || "", grund: `${d.status} · Wiedervorlage ${wann(d.wv_d)}`, d: d.wv_d });
  }
  const warm = new Set();
  for (const w of q.warm || []) {
    warm.add(w.typ + w.id);
    if (mitTodo.has((w.typ === "shk" ? "s:" : "b:") + w.id)) continue;
    dazu({ key: w.typ + ":" + w.id, typ: w.typ, id: w.id, art: "anruf", titel: "Zurückrufen: " + w.name, wer: "", grund: w.meta || "", d: w.d, punkte: w.punkte || 0 });
  }
  for (const b of q.bueros || [])
    if (b.wv_d && b.wv_d <= h && !/Sperre|Kein Bedarf/.test(b.status) && !warm.has("buero" + b.id) && !mitTodo.has("b:" + b.id))
      dazu({ key: "buero:" + b.id, typ: "buero", id: b.id, art: "buero", titel: b.name, wer: "", grund: `${b.status} · Wiedervorlage ${wann(b.wv_d)}`, d: b.wv_d });
  return [...da.values()].sort((a, b) => TAG_RANG[a.art] - TAG_RANG[b.art] || (b.betrag || 0) - (a.betrag || 0) || (b.punkte || 0) - (a.punkte || 0)
    || (a.d || h) - (b.d || h) || (a.prio || 4) - (b.prio || 4) || String(a.titel).localeCompare(String(b.titel), "de"));
}

function tagListe() {
  const warm = typeof akqPlan === "function" ? akqPlan().warm : [];
  return tagSammeln({ h: heute(), datum,
    freigaben: typeof FG !== "undefined" && FG.daten ? FG.daten.schritte : [], aufgaben: S.aufgaben || [], treffer: S.treffer.filter((d) => !ausgeblendet(d)),
    vorgaenge: typeof PJ !== "undefined" ? PJ.liste || [] : [], heizlast: typeof HL !== "undefined" ? HL.liste || [] : [], warm, bueros: S.bueros,
    ohneVorgang: typeof BU !== "undefined" && BU.nachfassen ? BU.nachfassen.ohne_vorgang || [] : [] });
}
const tagZahl = () => tagListe().length;

function tagZeile(x, i) {
  const [name, farbe] = TAG_ART[x.art];
  const schiebbar = ["todo", "buero", "shk"].includes(x.typ) || x.art === "wv";
  const haupt = x.typ === "todo" ? "" : x.art === "anruf" ? "📞 Anrufen" : x.typ === "fg" ? "Ansehen" : "Öffnen";
  return `<div class="tag-zeile ${i === 0 ? "erste" : ""}" data-typ="${x.typ}" data-key="${esc(x.key)}">
    ${x.typ === "todo" ? `<button class="h-haken" data-was="fertig" title="Erledigt" aria-label="Erledigt: ${esc(x.titel)}"></button>` : `<span class="tag-nr">${i + 1}</span>`}
    <button class="tag-text" data-was="auf"><span class="tag-t">${esc(x.titel)}${x.wer ? ` <span class="meta">· ${esc(x.wer)}</span>` : ""}</span>
      <span class="tag-u"><span class="chip ${farbe}">${name}</span> <span class="meta">${esc(x.grund)}${x.weitere.length ? ` · dazu: ${esc([...new Set(x.weitere)].join(", "))}` : ""}</span></span></button>
    ${x.betrag ? `<b class="tag-geld">${euro(x.betrag)}</b>` : ""}
    <span class="tag-knoepfe">${schiebbar ? `<button class="btn klein" data-was="morgen" title="Auf morgen schieben">morgen</button>` : ""}
      ${haupt ? `<button class="btn klein ${i === 0 ? "haupt" : ""}" data-was="los">${haupt}</button>` : ""}</span>
  </div>`;
}

// Kommende 7 Tage (ohne heute) aus dem Kalender
function tagWoche() {
  if (typeof kTermine !== "function") return [];
  const von = iso(plusTage(1)), bis = iso(plusTage(7));
  return kTermine().filter((x) => x.tag >= von && x.tag <= bis).sort((a, b) => a.tag.localeCompare(b.tag) || String(a.zeit || "").localeCompare(b.zeit || ""));
}

function tagHtml(kacheln) {
  const l = tagListe(), zeigen = TAG.alle ? l : l.slice(0, TAG_KURZ);
  const laedt = typeof FG !== "undefined" && !FG.daten;
  const k = (n) => kacheln.find(([t]) => t === n);
  const akq = typeof akqHeuteZahl === "function" ? akqHeuteZahl() : null;
  const zahlen = [
    [k("Rechnungen offen"), "geld"], [k("Angebote offen"), "projekte"], [k("Stunden diese Woche") || ["Stunden diese Woche", "0:00"], "zeit"],
    [akq ? ["Anrufe und Briefe heute", `${akq[0]} von ${akq[1]}`] : null, "akquise"],
  ].filter(([x]) => x);
  const termine = (typeof K !== "undefined" ? kGoogleTermine() : []).filter((x) => x.tag === iso(heute())).sort((a, b) => String(a.zeit || "").localeCompare(b.zeit || ""));
  const woche = tagWoche();
  let tag = "";
  return `<div class="tag">
    <section class="karte tag-liste" aria-label="Dein Tag">
      <div class="tag-kopf"><h3>Dein Tag</h3><span class="meta">${l.length ? `${l.length} ${l.length === 1 ? "Sache" : "Sachen"}, das Wichtigste oben` : ""}</span>
        ${l.length > 1 && !TAG.folge ? `<button class="btn klein" id="tag-folge-los" title="Eine Sache nach der anderen öffnen">▶ Der Reihe nach</button>` : ""}</div>
      ${zeigen.map(tagZeile).join("")}
      ${laedt ? `<div class="meta tag-laedt">Freigaben werden noch geladen …</div>` : !l.length ? `<div class="tag-leer"><b>✓ Für heute ist nichts offen.</b>
        <span class="meta">Zeit für neue Aufträge: ein paar Anrufe machen den Unterschied.</span><button class="btn haupt" data-geh="akquise">Zur Akquise</button></div>` : ""}
      ${l.length > TAG_KURZ ? `<button class="tag-mehr" id="tag-mehr">${TAG.alle ? "Weniger zeigen" : `${l.length - TAG_KURZ} weitere zeigen`}</button>` : ""}
      <form class="tag-neu" id="tag-neu"><input id="tag-neu-t" placeholder="Neue Aufgabe, z. B. „Müller anrufen morgen“" aria-label="Neue Aufgabe" autocomplete="off"><button class="btn">Hinzufügen</button></form>
    </section>
    <aside class="tag-seite">
      <div class="karte tag-zahlen">${zahlen.map(([[t, z, , rot], r]) => `<button data-geh="${r}"><span>${esc(t)}</span><b class="${rot && z ? "rot" : ""}">${esc(z)}</b></button>`).join("")}</div>
      ${termine.length ? `<div class="karte tag-termine"><h3>Termine heute</h3>${termine.map((x) => `<button data-geh="kalender">${esc(x.text)}</button>`).join("")}</div>` : ""}
      <div class="karte tag-termine"><h3>Nächste 7 Tage</h3>${woche.slice(0, 7).map((x, i) => {
        const kopf = x.tag !== tag ? `<div class="tag-datum">${datum(x.tag).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" })}</div>` : "";
        tag = x.tag;
        return kopf + `<button data-woche="${i}" title="${esc(x.u || "")}"><i style="background:${x.farbe || K_ARTEN[x.art][1]}"></i><span>${esc(x.text)}</span></button>`;
      }).join("") || `<p class="meta">Nichts geplant.</p>`}
        ${woche.length > 7 ? `<button class="tag-mehr" data-geh="kalender">${woche.length - 7} weitere im Kalender</button>` : ""}</div>
    </aside>
  </div>`;
}

// Auf morgen schieben, mit Rückgängig
async function tagMorgen(x) {
  const neu = iso(plusTage(1));
  let alt, setzen;
  if (x.typ === "todo") { const a = S.aufgaben.find((y) => y.id === x.id); alt = a.faellig; setzen = (w) => aSpeichern(x.id, { faellig: w }); }
  else if (x.typ === "t") { const d = eintrag(x.id); alt = d.wiedervorlage || ""; setzen = (w) => trefferAendern(d, { wiedervorlage: w }, "Wiedervorlage: " + de(datum(w))); }
  else if (x.typ === "shk") { const b = shkB(x.id); alt = b.wiedervorlage || ""; setzen = (w) => shkSetze(b, { wiedervorlage: w }, "Wiedervorlage: " + de(datum(w))); }
  else { const b = buero(x.id); alt = b.wiedervorlage || ""; setzen = async (w) => {
    await speichere("/buero/" + encodeURIComponent(b.id), "PUT", { wiedervorlage: w, verlauf_eintrag: "Wiedervorlage: " + de(datum(w)) });
    b.wiedervorlage = w; bueroAbleiten(b);
  }; }
  await setzen(neu);
  if (S.reiter === "heute") render();
  rueckgaengig("Auf morgen verschoben", async () => { await setzen(alt); if (S.reiter === "heute") render(); });
}
function tagOeffnen(x, anrufen) {
  if (x.typ === "todo") return aBearbeiten(S.aufgaben.find((a) => a.id === x.id));
  if (x.typ === "fg") {
    fgZeigen(x.id);
    // gleich zur richtigen Karte statt an den Anfang der Seite
    const k = [...document.querySelectorAll(".fg-karte")].find((e) => e.dataset.id === String(x.id));
    if (k) scrollTo(0, Math.max(0, k.getBoundingClientRect().top + scrollY - 80));
    return;
  }
  if (x.typ === "v") return zeigeVorgang(x.id);
  if (x.typ === "h") return heizlastOeffnen(x.id);
  if (x.typ === "t") return zeigeTreffer(x.id);
  if (x.typ === "nf") return geheZu("nachfassen");
  if (x.typ === "shk") {
    const b = shkB(x.id);
    if (anrufen && b && b.telefon && shkAnrufQueue([b]).length) return shkAnrufliste([b]);
    SHK.status = "Alle"; SHK.aktuell = x.id; S.suche = ""; detailVerlauf(); return geheZu("shk");
  }
  const b = buero(x.id);
  if (anrufen && b && b.telefon && typeof bAnrufDialog === "function") return bAnrufDialog([b]);
  zeigeBuero(x.id);
}

// „Der Reihe nach“: eine Sache nach der anderen öffnen, unten bleibt eine Leiste mit „Weiter“.
// Ohne Bildschirm testbar: nächste noch offene Sache ab Stelle i, oder -1
function tagNaechste(keys, i, offen) {
  for (; i < keys.length; i++) if (offen.has(keys[i])) return i;
  return -1;
}
function tagFolgeStart() { TAG.folge = { keys: tagListe().map((x) => x.key), i: 0 }; tagFolgeZeigen(); }
function tagFolgeEnde(text) {
  TAG.folge = null;
  const b = $("#tag-folge"); if (b) b.remove();
  geheZu("heute");
  if (text) toast(text);
}
function tagFolgeZeigen() {
  const f = TAG.folge; if (!f) return;
  const l = new Map(tagListe().map((x) => [x.key, x])), i = tagNaechste(f.keys, f.i, l);
  if (i < 0) return tagFolgeEnde(l.size ? `Einmal durch. ${l.size} ${l.size === 1 ? "Sache ist" : "Sachen sind"} noch offen.` : "Alles geschafft.");
  f.i = i;
  const x = l.get(f.keys[i]), todo = x.typ === "todo";
  document.querySelectorAll(".dialog-hg").forEach((d) => d.remove());
  // Aufgabe mit Kunde oder Projekt: dorthin springen, sonst reicht die Leiste
  if (todo) { if (x.bezug) aBezugOeffnen(x.bezug); else geheZu("heute"); } else tagOeffnen(x, false);
  let b = $("#tag-folge");
  if (!b) { b = document.createElement("div"); b.id = "tag-folge"; b.className = "tag-folge"; b.setAttribute("role", "region"); b.setAttribute("aria-label", "Der Reihe nach"); document.body.appendChild(b); }
  b.innerHTML = `<span class="tag-folge-text"><span class="meta">${i + 1} von ${f.keys.length} · ${TAG_ART[x.art][0]}</span><b>${esc(x.titel)}${x.wer ? " · " + esc(x.wer) : ""}</b></span>
    ${todo ? `<button class="btn klein" data-f="fertig">✓ Erledigt</button>` : ""}
    ${todo || x.art === "wv" || ["buero", "shk"].includes(x.typ) ? `<button class="btn klein" data-f="morgen">morgen</button>` : ""}
    <button class="btn klein haupt" data-f="weiter">Weiter</button><button class="btn klein" data-f="ende" title="Beenden" aria-label="Beenden">✕</button>`;
  b.onclick = async (e) => {
    const k = e.target.closest("[data-f]"); if (!k || b.dataset.laeuft) return;
    if (k.dataset.f === "ende") return tagFolgeEnde();
    b.dataset.laeuft = "1";
    try {
      if (k.dataset.f === "morgen") await tagMorgen(x);
      if (k.dataset.f === "fertig") await aAbhaken(S.aufgaben.find((a) => a.id === x.id), b);
      f.i = i + 1; tagFolgeZeigen();
    } catch { /* Fehler steht schon als Hinweis da, die Sache bleibt offen */ }
    finally { b.classList.remove("weg"); delete b.dataset.laeuft; }
  };
}

function tagBinden() {
  const box = $(".tag"); if (!box) return;
  const l = tagListe(), woche = tagWoche();
  box.querySelectorAll("[data-geh]").forEach((b) => b.onclick = () => geheZu(b.dataset.geh));
  box.querySelectorAll("[data-woche]").forEach((b) => b.onclick = () => woche[+b.dataset.woche].los());
  const fl = $("#tag-folge-los"); if (fl) fl.onclick = tagFolgeStart;
  const m = $("#tag-mehr"); if (m) m.onclick = () => { TAG.alle = !TAG.alle; render(); };
  box.querySelectorAll(".tag-zeile").forEach((z) => z.onclick = async (e) => {
    const b = e.target.closest("[data-was]"), x = l.find((y) => y.key === z.dataset.key);
    if (!b || !x) return;
    const w = b.dataset.was;
    if (w === "auf" || w === "los") return tagOeffnen(x, w === "los");
    z.classList.add("weg");
    try {
      if (w === "morgen") await tagMorgen(x);
      else { b.classList.add("an"); await aAbhaken(S.aufgaben.find((a) => a.id === x.id), z); setTimeout(() => { if (S.reiter === "heute") render(); }, 300); }
    } catch { z.classList.remove("weg"); b.classList.remove("an"); }
  });
  $("#tag-neu").onsubmit = async (e) => {
    e.preventDefault();
    const p = aParse($("#tag-neu-t").value);
    if (!p.titel) return;
    const f = p.faellig || heute();
    try { await aSpeichern("", { titel: p.titel, prioritaet: p.prio || 4, wiederholung: p.wdh, projekt: p.projekt, faellig: iso(f) }); }
    catch { return; } // Text bleibt stehen
    render(); $("#tag-neu-t") && $("#tag-neu-t").focus();
    if (f > heute()) toast("Gespeichert für " + de(f));
  };
  const alles = $("#h-alles"); if (alles) alles.ontoggle = () => localStorage.setItem("hAlles", alles.open ? "1" : "");
}
