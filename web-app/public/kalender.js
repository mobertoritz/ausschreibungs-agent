// =====================================================================
//  Auftragsmanager – Reiter "Kalender"
//  Monatsansicht mit Fristen, Wiedervorlagen (Aufträge und Büros),
//  To-dos, erwarteten Zahlungen und erfassten Stunden.
//  To-dos und Wiedervorlagen lassen sich per Ziehen verschieben.
// =====================================================================
"use strict";

const K = { monat: null, tag: null, filter: JSON.parse(localStorage.getItem("kFilter") || "{}") };
const K_ARTEN = {
  frist: ["Fristen", "#dc2626"], wv: ["Wiedervorlagen", "#d97706"], buero: ["Büros nachfassen", "#7c3aed"],
  todo: ["To-dos", "#2563eb"], geld: ["Zahlungen", "#059669"],
};

function kTermine() {
  const t = [];
  for (const d of S.treffer) {
    if (!d.offen || ausgeblendet(d)) continue;
    if (d.frist_d) t.push({ tag: iso(d.frist_d), art: "frist", text: d.titel, u: "Frist · " + (d.auftraggeber || ""), los: () => zeigeTreffer(d.id) });
    if (d.wv_d) t.push({ tag: iso(d.wv_d), art: "wv", text: d.titel, u: "Wiedervorlage · " + d.status, los: () => zeigeTreffer(d.id), ziehen: "wv:" + d.id });
  }
  for (const b of S.bueros) if (b.wv_d && b.status !== "Kein Interesse / Sperre")
    t.push({ tag: iso(b.wv_d), art: "buero", text: b.name, u: "Büro nachfassen · " + b.status, los: () => zeigeBuero(b.id), ziehen: "bwv:" + b.id });
  for (const a of S.aufgaben || []) if (!a.erledigt && a.faellig)
    t.push({ tag: a.faellig.slice(0, 10), art: "todo", text: a.titel, u: "To-do" + (a.projekt ? " · # " + a.projekt : ""), los: () => aBearbeiten(a), ziehen: "todo:" + a.id, p: a.prioritaet });
  for (const b of G.buchungen || []) if (b.art === "einnahme" && b.status === "offen" && datum(b.datum)) {
    const f = datum(b.datum); f.setDate(f.getDate() + 14);
    t.push({ tag: iso(f), art: "geld", text: `${b.nummer || "Rechnung"} ${b.partner || ""}`.trim(), u: "Zahlung erwartet · " + eur(b.betrag), los: () => { geheZu("geld"); buchungDialog(b, () => geld($("#inhalt"))); } });
  }
  return t.filter((x) => !K.filter[x.art]);
}

function kalender(el) {
  const h = heute();
  if (!K.monat) K.monat = new Date(h.getFullYear(), h.getMonth(), 1);
  if (!K.tag) K.tag = iso(h);
  const m = K.monat, start = new Date(m); start.setDate(1 - ((m.getDay() + 6) % 7));
  const tage = [...Array(42)].map((_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const termine = kTermine();
  const nachTag = {};
  for (const x of termine) (nachTag[x.tag] = nachTag[x.tag] || []).push(x);
  const reihenfolge = Object.keys(K_ARTEN);
  Object.values(nachTag).forEach((l) => l.sort((a, b) => reihenfolge.indexOf(a.art) - reihenfolge.indexOf(b.art) || (a.p || 4) - (b.p || 4)));
  const stunden = {};
  for (const z of (typeof Z !== "undefined" && Z.zeiten) || []) { const k = iso(new Date(z.beginn)); stunden[k] = (stunden[k] || 0) + zMin(z); }
  const ueberfaellig = termine.filter((x) => x.tag < iso(h) && ["todo", "wv", "buero"].includes(x.art)).length;
  const sichtbar = tage.slice(35).every((d) => d.getMonth() !== m.getMonth()) ? 35 : 42;

  el.innerHTML = `<div class="k-seite">
    <div class="k-leiste">
      <div class="segment"><button id="k-zurueck" title="Voriger Monat">‹</button><button id="k-heute">Heute</button><button id="k-vor" title="Nächster Monat">›</button></div>
      <h2>${m.toLocaleDateString("de-DE", { month: "long", year: "numeric" })}</h2>
      <span style="flex:1"></span>
      <div class="k-filter">${Object.entries(K_ARTEN).map(([k, [t, f]]) => `<button class="k-chip ${K.filter[k] ? "aus" : ""}" data-f="${k}"><span class="punkt" style="background:${f}"></span>${t}</button>`).join("")}</div>
      <button class="btn klein" id="k-ics" title="Als Kalenderdatei für Outlook/Google exportieren">.ics</button>
    </div>
    ${ueberfaellig ? `<div class="k-hinweis">${ueberfaellig} überfällige Termine liegen in der Vergangenheit. Zieh sie einfach auf einen neuen Tag.</div>` : ""}
    <div class="k-layout">
      <div class="k-gitter" style="--zeilen:${sichtbar / 7}">
        ${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((t) => `<div class="k-wt">${t}</div>`).join("")}
        ${tage.slice(0, sichtbar).map((d) => {
          const k = iso(d), l = nachTag[k] || [], st = stunden[k];
          return `<div class="k-tag ${d.getMonth() !== m.getMonth() ? "fremd" : ""} ${k === iso(h) ? "heute" : ""} ${k === K.tag ? "gewaehlt" : ""} ${d.getDay() % 6 === 0 ? "we" : ""}" data-tag="${k}">
            <div class="k-kopf"><span class="k-nr">${d.getDate()}</span>${st ? `<span class="k-std" title="erfasste Zeit">${zStd(st)}</span>` : ""}</div>
            <div class="k-termine">${l.slice(0, 4).map((x, i) => `<div class="k-t ${x.art}" ${x.ziehen ? `draggable="true" data-z="${esc(x.ziehen)}"` : ""} data-i="${i}" title="${esc(x.text + " – " + x.u)}">${esc(x.text)}</div>`).join("")}
              ${l.length > 4 ? `<div class="k-mehr">+${l.length - 4} weitere</div>` : ""}</div>
            <div class="k-punkte">${[...new Set(l.map((x) => x.art))].map((a) => `<span style="background:${K_ARTEN[a][1]}"></span>`).join("")}</div>
          </div>`;
        }).join("")}
      </div>
      <div class="karte k-agenda" id="k-agenda"></div>
    </div>
  </div>`;
  kAgenda(nachTag, stunden);

  const neuMonat = (n) => { K.monat = new Date(m.getFullYear(), m.getMonth() + n, 1); kalender(el); };
  $("#k-zurueck").onclick = () => neuMonat(-1);
  $("#k-vor").onclick = () => neuMonat(1);
  $("#k-heute").onclick = () => { K.monat = null; K.tag = iso(h); kalender(el); };
  $("#k-ics").onclick = icsExport;
  el.querySelectorAll(".k-chip").forEach((c) => c.onclick = () => { K.filter[c.dataset.f] = !K.filter[c.dataset.f]; localStorage.setItem("kFilter", JSON.stringify(K.filter)); kalender(el); });
  el.querySelectorAll(".k-tag").forEach((t) => {
    t.onclick = (e) => {
      const x = e.target.closest(".k-t");
      if (x) return nachTag[t.dataset.tag][+x.dataset.i].los();
      K.tag = t.dataset.tag;
      el.querySelectorAll(".k-tag").forEach((y) => y.classList.toggle("gewaehlt", y === t));
      kAgenda(nachTag, stunden);
    };
    t.ondblclick = (e) => { if (!e.target.closest(".k-t")) kNeuesTodo(t.dataset.tag); };
    t.ondragover = (e) => { e.preventDefault(); t.classList.add("ziel"); };
    t.ondragleave = () => t.classList.remove("ziel");
    t.ondrop = (e) => { e.preventDefault(); t.classList.remove("ziel"); kVerschieben(e.dataTransfer.getData("text/plain"), t.dataset.tag); };
  });
  el.querySelectorAll(".k-t[draggable]").forEach((x) => x.ondragstart = (e) => { e.dataTransfer.setData("text/plain", x.dataset.z); e.dataTransfer.effectAllowed = "move"; });
}

function kAgenda(nachTag, stunden) {
  const box = $("#k-agenda"); if (!box) return;
  const d = datum(K.tag), l = nachTag[K.tag] || [];
  const zeiten = ((typeof Z !== "undefined" && Z.zeiten) || []).filter((z) => iso(new Date(z.beginn)) === K.tag);
  box.innerHTML = `<div class="k-akopf"><div><b>${d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}</b><div class="meta">${tageText(d)}</div></div>
      <button class="btn klein" id="k-plus">＋ To-do</button></div>
    ${l.map((x, i) => `<div class="k-azeile" data-i="${i}"><span class="k-strich" style="background:${K_ARTEN[x.art][1]}"></span><div><div>${esc(x.text)}</div><small>${esc(x.u)}</small></div></div>`).join("")
      || `<div class="meta" style="padding:14px 0">Keine Termine. Doppelklick auf einen Tag legt ein To-do an.</div>`}
    ${zeiten.length ? `<div class="k-ztitel">Erfasste Zeit · ${zStd(stunden[K.tag] || 0)} Std.</div>${zeiten.map((z) => `<div class="k-zzeile" data-z="${esc(z.id)}"><span>${zUhrzeit(z.beginn)}–${z.ende ? zUhrzeit(z.ende) : "läuft"}</span><span>${esc(z.projekt || z.beschreibung || "")}</span></div>`).join("")}` : ""}`;
  box.querySelectorAll(".k-azeile").forEach((r) => r.onclick = () => l[+r.dataset.i].los());
  box.querySelectorAll(".k-zzeile").forEach((r) => r.onclick = () => zeitDialog(Z.zeiten.find((z) => z.id === r.dataset.z)));
  $("#k-plus").onclick = () => kNeuesTodo(K.tag);
}

function kNeuesTodo(tag) {
  const hg = aBearbeiten({ titel: "", prioritaet: 4, faellig: tag, projekt: "", wiederholung: "" });
  const ok = $("#af-ok", hg), alt = ok.onclick;
  ok.onclick = async () => { await alt(); if (S.reiter === "kalender") kalender($("#inhalt")); };
  setTimeout(() => $("#af-titel", hg).focus(), 30);
}

async function kVerschieben(z, tag) {
  if (!z) return;
  const [art, ...rest] = z.split(":"), id = rest.join(":");
  if (art === "todo") { await aSpeichern(id, { faellig: tag }); aZahlAktualisieren(); }
  else if (art === "wv") {
    const d = eintrag(id); if (!d) return;
    d.wiedervorlage = tag; ableiten(d);
    await speichere("/bearbeitung/" + encodeURIComponent(id), "PUT", { wiedervorlage: tag, verlauf_eintrag: "Wiedervorlage: " + de(datum(tag)) });
  } else if (art === "bwv") {
    const b = buero(id); if (!b) return;
    b.wiedervorlage = tag; bueroAbleiten(b);
    await speichere("/buero/" + encodeURIComponent(id), "PUT", { wiedervorlage: tag, verlauf_eintrag: "Wiedervorlage: " + de(datum(tag)) });
  }
  toast("Verschoben auf " + de(datum(tag)));
  K.tag = tag;
  kalender($("#inhalt"));
  if (window.erinnerungenZaehlen) erinnerungenZaehlen();
}
