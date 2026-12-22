// =====================================================================
//  Auftragsmanager – Reiter „To-dos“ (Aufgaben wie in Todoist)
//  Ansichten: Heute, Eingang, Demnächst, Projekte, Erledigt
//  Schnelleingabe versteht z. B. „Angebot Müller morgen p1 #Akquise“
//  Daten: /api/aufgaben, /api/aufgabe/{id} (siehe src/index.js)
// =====================================================================
"use strict";

const A_PRIO = { 1: ["P1", "#d1453b"], 2: ["P2", "#eb8909"], 3: ["P3", "#246fe0"], 4: ["P4", "#9a9a9a"] };
const A_WDH = { "": "Keine", taeglich: "Täglich", werktags: "Werktags (Mo–Fr)", woechentlich: "Wöchentlich",
  monatlich: "Monatlich", jaehrlich: "Jährlich" };
const A_TAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];

S.aufgaben = S.aufgaben || null;
S.aAnsicht = localStorage.getItem("aAnsicht") || "heute";
S.aProjekte = JSON.parse(localStorage.getItem("aProjekte") || "[]"); // leere Projekte merken

// ---------------------------------------------------------------------
//  Daten
// ---------------------------------------------------------------------
async function aufgabenLaden() {
  try { S.aufgaben = (await api("/aufgaben")).aufgaben || []; }
  catch (e) { S.aufgaben = S.aufgaben || []; if (!/anmelden/i.test(e.message)) toast("To-dos nicht geladen: " + e.message, 5000); }
}
function aOffen() { return (S.aufgaben || []).filter((a) => !a.erledigt); }
function aFaellig(a) { return datum(a.faellig); }
function aHeuteZahl() {
  const h = heute();
  return aOffen().filter((a) => aFaellig(a) && aFaellig(a) <= h).length;
}
function aProjekte() {
  const p = new Set(S.aProjekte);
  (S.aufgaben || []).forEach((a) => a.projekt && p.add(a.projekt));
  return [...p].sort((a, b) => a.localeCompare(b, "de"));
}
async function aSpeichern(id, felder) {
  const r = await speichere(id ? "/aufgabe/" + encodeURIComponent(id) : "/aufgaben", id ? "PUT" : "POST", felder);
  const neu = r.aufgabe;
  const i = S.aufgaben.findIndex((x) => x.id === neu.id);
  if (i >= 0) S.aufgaben[i] = neu; else S.aufgaben.push(neu);
  return neu;
}

// ---------------------------------------------------------------------
//  Schnelleingabe: Datum, Priorität, Projekt und Wiederholung erkennen
// ---------------------------------------------------------------------
function aNaechsterWochentag(tag, auchHeute) {
  const d = heute();
  let n = (tag - d.getDay() + 7) % 7;
  if (n === 0 && !auchHeute) n = 7;
  d.setDate(d.getDate() + n);
  return d;
}
function aParse(text) {
  let t = " " + text + " ", faellig = null, prio = 0, projekt = "", wdh = "";
  const weg = (re) => { const m = t.match(re); if (m) t = t.replace(m[0], " "); return m; };
  let m;
  if ((m = weg(/\s#([\wäöüÄÖÜß\-\/]+)/))) projekt = m[1].replace(/_/g, " ");
  if ((m = weg(/\s(?:p|!)([1-4])(?=\s)/i))) prio = +m[1];
  // Wiederholungen
  if (weg(/\s(täglich|jeden tag)(?=\s)/i)) { wdh = "taeglich"; faellig = heute(); }
  else if (weg(/\s(werktags|jeden werktag)(?=\s)/i)) { wdh = "werktags"; faellig = heute(); if ([0, 6].includes(faellig.getDay())) faellig = aNaechsterWochentag(1); }
  else if (weg(/\s(monatlich|jeden monat)(?=\s)/i)) { wdh = "monatlich"; }
  else if (weg(/\s(jährlich|jedes jahr)(?=\s)/i)) { wdh = "jaehrlich"; }
  else if ((m = weg(new RegExp(`\\sjeden (${A_TAGE.join("|")})(?=\\s)`, "i")))) { wdh = "woechentlich"; faellig = aNaechsterWochentag(A_TAGE.indexOf(m[1].toLowerCase()), true); }
  else if (weg(/\s(wöchentlich|jede woche)(?=\s)/i)) { wdh = "woechentlich"; }
  // Datum
  if (weg(/\sheute(?=\s)/i)) faellig = heute();
  else if (weg(/\sübermorgen(?=\s)/i)) faellig = plusTage(2);
  else if (weg(/\smorgen(?=\s)/i)) faellig = plusTage(1);
  else if (weg(/\snächste woche(?=\s)/i)) faellig = aNaechsterWochentag(1);
  else if ((m = weg(/\sin (\d{1,3}) (tag|tagen|woche|wochen|monat|monaten)(?=\s)/i))) {
    const n = +m[1], e = m[2].toLowerCase();
    faellig = e.startsWith("tag") ? plusTage(n) : e.startsWith("woche") ? plusTage(7 * n) : (() => { const d = heute(); d.setMonth(d.getMonth() + n); return d; })();
  }
  else if ((m = weg(/\s(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=\s)/))) {
    const j = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : heute().getFullYear();
    faellig = new Date(j, +m[2] - 1, +m[1]);
    if (!m[3] && faellig < heute()) faellig.setFullYear(j + 1);
  }
  else if ((m = weg(new RegExp(`\\s(?:am |nächsten |nächster )?(${A_TAGE.join("|")})(?=\\s)`, "i")))) {
    faellig = aNaechsterWochentag(A_TAGE.indexOf(m[1].toLowerCase()));
  }
  if (wdh && !faellig) faellig = heute();
  return { titel: t.replace(/\s+/g, " ").trim(), faellig, prio, projekt, wdh };
}

// Nächster Termin einer wiederkehrenden Aufgabe (nie in der Vergangenheit)
function aNaechsterTermin(a) {
  const h = heute();
  let d = aFaellig(a) || new Date(h);
  const schritt = () => {
    if (a.wiederholung === "taeglich") d.setDate(d.getDate() + 1);
    else if (a.wiederholung === "werktags") { do d.setDate(d.getDate() + 1); while ([0, 6].includes(d.getDay())); }
    else if (a.wiederholung === "woechentlich") d.setDate(d.getDate() + 7);
    else if (a.wiederholung === "monatlich") d.setMonth(d.getMonth() + 1);
    else if (a.wiederholung === "jaehrlich") d.setFullYear(d.getFullYear() + 1);
  };
  schritt();
  while (d < h) schritt();
  return d;
}

// ---------------------------------------------------------------------
//  Oberfläche
// ---------------------------------------------------------------------
async function aufgaben(el) {
  if (!S.aufgaben) { el.innerHTML = `<p class="laden">Lade To-dos …</p>`; await aufgabenLaden(); }
  const h = heute(), offen = aOffen();
  const zahl = {
    heute: aHeuteZahl(),
    eingang: offen.filter((a) => !a.projekt).length,
    demnaechst: offen.filter((a) => aFaellig(a) && aFaellig(a) > h && aFaellig(a) <= plusTage(14)).length,
  };
  const ansichten = [["heute", "📅 Heute"], ["eingang", "📥 Eingang"], ["demnaechst", "🗓 Demnächst"]];
  const projekte = aProjekte();
  if (S.aAnsicht.startsWith("p:") && !projekte.includes(S.aAnsicht.slice(2))) S.aAnsicht = "heute";
  const knopf = (k, t, n) => `<button class="a-nav ${S.aAnsicht === k ? "an" : ""}" data-v="${esc(k)}">${t}${n ? `<span>${n}</span>` : ""}</button>`;
  el.innerHTML = `<div class="a-layout">
    <aside class="a-seite">
      ${ansichten.map(([k, t]) => knopf(k, t, zahl[k])).join("")}
      <div class="a-titel">Projekte <button class="a-plus" id="a-neuprojekt" title="Neues Projekt">＋</button></div>
      ${projekte.map((p) => knopf("p:" + p, "# " + esc(p), offen.filter((a) => a.projekt === p).length)).join("") || `<div class="meta" style="padding:4px 10px">Noch keine</div>`}
      <div class="a-titel"></div>
      ${knopf("erledigt", "✓ Erledigt", 0)}
    </aside>
    <section class="a-haupt" id="a-haupt"></section>
  </div>`;
  el.querySelectorAll(".a-nav").forEach((b) => b.onclick = () => { S.aAnsicht = b.dataset.v; localStorage.setItem("aAnsicht", S.aAnsicht); aufgaben(el); });
  $("#a-neuprojekt").onclick = () => {
    const n = (prompt("Name des neuen Projekts:") || "").trim().replace(/^#/, "");
    if (!n) return;
    if (!S.aProjekte.includes(n)) { S.aProjekte.push(n); localStorage.setItem("aProjekte", JSON.stringify(S.aProjekte)); }
    S.aAnsicht = "p:" + n; localStorage.setItem("aAnsicht", S.aAnsicht); aufgaben(el);
  };
  aHaupt();
}

function aHaupt() {
  const box = $("#a-haupt"); if (!box) return;
  const h = heute(), v = S.aAnsicht, offen = aOffen();
  const nachPrio = (l) => l.sort((a, b) => (a.prioritaet - b.prioritaet) || String(a.faellig || "9").localeCompare(String(b.faellig || "9")) || (a.reihenfolge - b.reihenfolge));
  let titel = "", gruppen = [];
  if (v === "heute") {
    titel = "Heute <small>" + h.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }) + "</small>";
    gruppen = [["Überfällig", nachPrio(offen.filter((a) => aFaellig(a) && aFaellig(a) < h)), "rot"],
      ["Heute", nachPrio(offen.filter((a) => aFaellig(a) && +aFaellig(a) === +h))]];
  } else if (v === "eingang") {
    titel = "Eingang <small>ohne Projekt</small>";
    gruppen = [["", nachPrio(offen.filter((a) => !a.projekt))]];
  } else if (v === "demnaechst") {
    titel = "Demnächst <small>die nächsten 14 Tage</small>";
    gruppen = [["Überfällig", nachPrio(offen.filter((a) => aFaellig(a) && aFaellig(a) < h)), "rot"]];
    for (let i = 0; i <= 14; i++) {
      const d = plusTage(i);
      const l = nachPrio(offen.filter((a) => aFaellig(a) && +aFaellig(a) === +d));
      gruppen.push([(i === 0 ? "Heute · " : i === 1 ? "Morgen · " : "") + d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "short" }), l, "", iso(d)]);
    }
  } else if (v === "erledigt") {
    titel = "Erledigt";
    gruppen = [["", (S.aufgaben || []).filter((a) => a.erledigt).sort((a, b) => String(b.erledigt_am).localeCompare(String(a.erledigt_am))).slice(0, 100)]];
  } else if (v.startsWith("p:")) {
    const p = v.slice(2);
    titel = "# " + esc(p);
    const l = offen.filter((a) => a.projekt === p);
    gruppen = [["Mit Datum", nachPrio(l.filter((a) => a.faellig))], ["Ohne Datum", nachPrio(l.filter((a) => !a.faellig))]];
  }
  const zeilen = (l) => l.map(aZeile).join("");
  box.innerHTML = `<h2 class="a-kopf">${titel}</h2>
    ${v === "erledigt" ? "" : `<div class="a-eingabe">
      <input id="a-neu" placeholder="Neue Aufgabe … z. B. „Angebot Müller morgen p1 #Akquise“" autocomplete="off">
      <button class="btn haupt" id="a-add">Hinzufügen</button>
      <div class="a-vorschau" id="a-vorschau"></div>
    </div>`}
    ${gruppen.map(([t, l, art, tag]) => (v === "demnaechst" && t !== "Überfällig") || l.length
      ? `<div class="a-gruppe ${art || ""}" ${tag ? `data-tag="${tag}"` : ""}>${t ? `<h3>${t}${l.length ? ` <span>${l.length}</span>` : ""}</h3>` : ""}
          ${zeilen(l)}</div>` : "").join("")}
    ${gruppen.every(([, l]) => !l.length) && v !== "demnaechst"
      ? `<div class="a-leer">${v === "heute" ? "🎉 Alles erledigt für heute." : v === "erledigt" ? "Noch nichts erledigt." : "Keine Aufgaben."}</div>` : ""}
    <p class="hinweis" style="margin-top:18px">Schnelleingabe: <b>heute</b>, <b>morgen</b>, <b>freitag</b>, <b>12.1.</b>, <b>in 3 tagen</b>, <b>nächste woche</b> ·
      Priorität <b>p1</b>–<b>p4</b> · Projekt <b>#Name</b> · Wiederholung <b>täglich</b>, <b>werktags</b>, <b>jeden montag</b>, <b>monatlich</b>. Taste <b>Q</b> = neue Aufgabe.${schmal() ? " Am Handy: Zeile nach rechts wischen = erledigt, nach links = morgen." : ""}</p>`;
  aBinden(box);
}

// Bezug eines To-dos: t: Auftrag, b: Büro, v: Projekt, s: SHK-Betrieb, k: Kontakt (Schlüssel m:mail oder n:name)
const A_BEZUG = { "t:": "Auftrag", "b:": "Büro", "v:": "Projekt", "s:": "SHK-Betrieb", "k:": "Kontakt" };
function aBezugOeffnen(v) {
  const id = v.slice(2);
  if (v.startsWith("b:")) return zeigeBuero(id);
  if (v.startsWith("v:") && typeof zeigeVorgang === "function") return zeigeVorgang(id);
  if (v.startsWith("s:") && typeof SHK !== "undefined") { SHK.aktuell = id; SHK.status = "Alle"; S.suche = ""; return geheZu("shk"); }
  if (v.startsWith("k:") && typeof kontaktOeffnen === "function") {
    const m = id.startsWith("m:") ? id.slice(2) : "", n = id.startsWith("n:") ? id.slice(2) : "";
    return kontaktOeffnen(n, m);
  }
  return zeigeTreffer(id);
}
function aZeile(a) {
  const d = aFaellig(a), h = heute();
  const [pt, farbe] = A_PRIO[a.prioritaet] || A_PRIO[4];
  const datumText = d ? (+d === +h ? "Heute" : +d === +plusTage(1) ? "Morgen" : d < h ? tageText(d).replace(/^vor /, "seit ") : de(d).slice(0, 6)) : "";
  return `<div class="a-zeile ${a.erledigt ? "fertig" : ""}" data-id="${esc(a.id)}">
    <button class="a-haken" style="--p:${farbe}" title="${a.erledigt ? "Wieder öffnen" : "Erledigt"}">${a.erledigt ? "✓" : ""}</button>
    <div class="a-text">
      <div class="a-t">${esc(a.titel)}</div>
      <div class="a-meta">
        ${d ? `<span class="${d < h && !a.erledigt ? "rot" : +d === +h ? "gruen" : ""}">📅 ${datumText}${a.wiederholung ? " 🔁" : ""}</span>` : ""}
        ${a.notiz ? `<span title="${esc(a.notiz.slice(0, 200))}">📝</span>` : ""}
        ${a.prioritaet < 4 ? `<span style="color:${farbe}">${pt}</span>` : ""}
        ${a.projekt && !S.aAnsicht.startsWith("p:") ? `<span># ${esc(a.projekt)}</span>` : ""}
        ${a.bezug ? `<span class="a-bezug" data-bezug="${esc(a.bezug)}" title="Zugehörigen Eintrag öffnen">↗ ${A_BEZUG[a.bezug.slice(0, 2)] || "Auftrag"}</span>` : ""}
        ${a.erledigt && a.erledigt_am ? `<span>erledigt ${de(datum(a.erledigt_am))}</span>` : ""}
      </div>
    </div>
  </div>`;
}

function aBinden(box) {
  const ein = $("#a-neu", box);
  if (ein) {
    const vorschau = () => {
      const p = aParse(ein.value);
      $("#a-vorschau").innerHTML = ein.value.trim() ? [
        p.faellig ? `<span class="chip blau">📅 ${de(p.faellig)}</span>` : "",
        p.prio ? `<span class="chip" style="color:${A_PRIO[p.prio][1]}">${A_PRIO[p.prio][0]}</span>` : "",
        p.projekt ? `<span class="chip"># ${esc(p.projekt)}</span>` : "",
        p.wdh ? `<span class="chip">🔁 ${A_WDH[p.wdh]}</span>` : "",
      ].join("") : "";
    };
    const hinzu = async () => {
      const p = aParse(ein.value);
      if (!p.titel) return;
      const v = S.aAnsicht;
      const f = {
        titel: p.titel, prioritaet: p.prio || 4, wiederholung: p.wdh,
        projekt: p.projekt || (v.startsWith("p:") ? v.slice(2) : ""),
        faellig: iso(p.faellig || (v === "heute" ? heute() : null)),
      };
      ein.value = ""; vorschau();
      await aSpeichern("", f);
      aNeu();
      $("#a-neu") && $("#a-neu").focus();
      if (f.faellig && v === "heute" && datum(f.faellig) > heute()) toast("Gespeichert für " + de(datum(f.faellig)));
    };
    ein.oninput = vorschau;
    ein.onkeydown = (e) => { if (e.key === "Enter") hinzu(); };
    $("#a-add", box).onclick = hinzu;
  }
  box.querySelectorAll(".a-zeile").forEach((z) => {
    const a = S.aufgaben.find((x) => x.id === z.dataset.id);
    $(".a-haken", z).onclick = (e) => { e.stopPropagation(); aAbhaken(a, z); };
    $(".a-text", z).onclick = (e) => {
      const bz = e.target.closest("[data-bezug]");
      if (bz) return aBezugOeffnen(bz.dataset.bezug);
      aBearbeiten(a);
    };
  });
}

async function aAbhaken(a, zeile) {
  if (a.erledigt) {
    await aSpeichern(a.id, { erledigt: 0, erledigt_am: "" });
    aNeu(); return;
  }
  zeile.classList.add("weg");
  const vorher = { faellig: a.faellig, erledigt: 0, erledigt_am: "" };
  if (a.wiederholung) {
    const n = aNaechsterTermin(a);
    await aSpeichern(a.id, { faellig: iso(n) });
    aRueckgaengig(`Nächstes Mal: ${de(n)}`, a.id, vorher);
  } else {
    await aSpeichern(a.id, { erledigt: 1, erledigt_am: iso(new Date()) });
    aRueckgaengig("Erledigt ✓", a.id, vorher, aOhneNaechsten(a, S.aufgaben) ? a : null);
  }
  setTimeout(() => { aNeu(); }, 250);
}

// Aufgabe zu einem Kunden, Büro oder Projekt, für das danach nichts mehr geplant ist: nach dem nächsten Schritt fragen
function aOhneNaechsten(a, alle) { return !!a.bezug && !(alle || []).some((b) => b.id !== a.id && !b.erledigt && b.bezug === a.bezug); }

function aRueckgaengig(text, id, vorher, weiter) {
  let bar = $("#a-undo");
  if (!bar) { bar = document.createElement("div"); bar.id = "a-undo"; bar.className = "a-undo"; document.body.appendChild(bar); }
  bar.innerHTML = `<span>${esc(text)}</span>${weiter ? `<button data-weiter>Nächster Schritt …</button>` : ""}<button data-zurueck>Rückgängig</button>`;
  bar.hidden = false;
  if (weiter) $("[data-weiter]", bar).onclick = () => {
    bar.hidden = true;
    const hg = aBearbeiten({ titel: "", notiz: "Davor: " + weiter.titel, bezug: weiter.bezug, projekt: weiter.projekt || "", prioritaet: 4, faellig: iso(plusTage(7)), wiederholung: "" });
    setTimeout(() => { const t = $("#af-titel", hg); if (t) t.focus(); }, 30);
  };
  $("[data-zurueck]", bar).onclick = async () => {
    bar.hidden = true;
    await aSpeichern(id, vorher);
    aNeu();
  };
  clearTimeout(aRueckgaengig.t);
  aRueckgaengig.t = setTimeout(() => (bar.hidden = true), weiter ? 12000 : 6000);
}

function aBearbeiten(a) {
  const prj = aProjekte();
  const hg = dialog(`<h2>${a.id ? "Aufgabe" : "Neue Aufgabe"}</h2>
    <label class="a-feld">Titel<input id="af-titel" value="${esc(a.titel)}"></label>
    <label class="a-feld">Notiz<textarea id="af-notiz" rows="4">${esc(a.notiz || "")}</textarea></label>
    <div class="a-feld">Fällig
      <div class="a-reihe"><input type="date" id="af-faellig" value="${esc(a.faellig || "")}">
        <button class="btn klein" data-d="0">Heute</button><button class="btn klein" data-d="1">Morgen</button>
        <button class="btn klein" data-d="w">Nächste Woche</button><button class="btn klein" data-d="">Kein Datum</button></div></div>
    <div class="a-reihe">
      <label class="a-feld">Priorität<select id="af-prio">${[1, 2, 3, 4].map((p) => `<option value="${p}" ${+a.prioritaet === p ? "selected" : ""}>${A_PRIO[p][0]}${p === 1 ? " (dringend)" : p === 4 ? " (normal)" : ""}</option>`).join("")}</select></label>
      <label class="a-feld">Projekt<input id="af-projekt" list="af-prjliste" value="${esc(a.projekt || "")}" placeholder="Eingang">
        <datalist id="af-prjliste">${prj.map((p) => `<option value="${esc(p)}">`).join("")}</datalist></label>
      <label class="a-feld">Wiederholung<select id="af-wdh">${Object.entries(A_WDH).map(([k, t]) => `<option value="${k}" ${a.wiederholung === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    </div>
    <div class="a-reihe" style="margin-top:14px">
      <button class="btn haupt" id="af-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button>
      <span style="flex:1"></span>${a.id ? `<button class="btn" id="af-loeschen" style="color:var(--rot)">Löschen</button>` : ""}
    </div>`, (hg) => {
    hg.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => {
      const d = b.dataset.d;
      $("#af-faellig", hg).value = d === "" ? "" : iso(d === "w" ? aNaechsterWochentag(1) : plusTage(+d));
    });
    $("#af-ok", hg).onclick = async () => {
      const titel = $("#af-titel", hg).value.trim();
      if (!titel) return toast("Titel fehlt");
      await aSpeichern(a.id, {
        titel, notiz: $("#af-notiz", hg).value, faellig: $("#af-faellig", hg).value,
        prioritaet: +$("#af-prio", hg).value, projekt: $("#af-projekt", hg).value.trim().replace(/^#/, ""),
        wiederholung: $("#af-wdh", hg).value, ...(a.bezug ? { bezug: a.bezug } : {}),
      });
      hg.remove(); aNeu();
      if (!a.id) toast("To-do angelegt");
    };
    if ($("#af-loeschen", hg)) $("#af-loeschen", hg).onclick = async () => {
      if (!confirm("Aufgabe löschen?")) return;
      await speichere("/aufgabe/" + encodeURIComponent(a.id), "DELETE");
      S.aufgaben = S.aufgaben.filter((x) => x.id !== a.id);
      hg.remove(); aNeu();
    };
    $("#af-titel", hg).onkeydown = (e) => { if (e.key === "Enter") $("#af-ok", hg).click(); };
  });
  return hg;
}

// Ansicht samt Seitenleiste neu zeichnen
function aNeu() { const el = $("#inhalt"); if (el && S.reiter === "todos") aufgaben(el); aZahlAktualisieren(); }

// Zahl am Reiter aktualisieren, ohne alles neu zu zeichnen
function aZahlAktualisieren() {
  const b = document.querySelector('.reiter button[data-r="todos"]'); if (!b) return;
  const n = aHeuteZahl();
  b.querySelectorAll(".zahl").forEach((z) => z.remove());
  if (n) b.insertAdjacentHTML("beforeend", `<span class="zahl blau">${n}</span>`);
  document.querySelectorAll(".a-nav").forEach((x) => {
    if (x.dataset.v === "heute") x.innerHTML = "📅 Heute" + (n ? `<span>${n}</span>` : "");
  });
}

// Taste Q: neue Aufgabe (wie in Todoist)
document.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "q" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || $(".dialog-hg")) return;
  e.preventDefault();
  if (S.reiter !== "todos") { S.reiter = "todos"; localStorage.setItem("reiter", "todos"); render(); }
  setTimeout(() => $("#a-neu") && $("#a-neu").focus(), 50);
});
