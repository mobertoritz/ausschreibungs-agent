// =====================================================================
//  TGA-CAD – Fenster „Leitungen verlegen“ (Verbinden, Verlegen, Gegenstände, Einstellungen)
//  Hier steht nur die Bedienung. Gerechnet wird in routing.js, routing-ki.js und platzieren.js.
//  Aufruf: oeffnen(cad), Schnittstelle siehe CAD.md („Erweiterungen“). Gebraucht werden cad.projekt, geschoss,
//  auswahl, aendern, zeigen, meldung, werkzeug("bereich", { art, medien }) und seite(html, binden).
// =====================================================================
import { MEDIEN, GEWERKE, geschoss as geschossVon } from "./modell.js";
import { REGELN, REIHENFOLGE, regelnAus, medienMitBedarf, standardRegeln, verlegen, anwenden, anschlussListe, istAuto, vonHandGeaendert } from "./routing.js";
import { verlegenMitKi } from "./routing-ki.js";
import { vorschlaegeLangsam, schritteVon } from "./vorschlaege.js";
import { reiter3d, schlitzeDazu } from "./verlegen-3d.js";
import { reiterVerbinden } from "./verbinden-fenster.js";
import { praxisPruefen } from "./praxis-pruefen.js";
import { herkunft } from "./praxisregeln.js";
import { platzieren, straengeSetzen, straengeAnwenden, ausstattungFuer, SEITENABSTAND, seitenabstand } from "./platzieren.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const komma = (x, n = 1) => (Math.round(x * 10 ** n) / 10 ** n).toString().replace(".", ",");
const TG = ["abwasser", "trinkwasser", "heizung"], ARTNAME = { trasse: "Leitungsbereich", sperre: "Sperrfläche", schacht: "Schacht" };
const Z = { cad: null, el: null, tab: "verbinden", gewerke: new Set(TG), modus: "frei", ki: true, mehrere: true, wahl: null, hinweis: "", nurAuswahl: false, alles: false, tabGewerk: "abwasser", raeume: null, laeuft: "", erg: null, ergPlatz: null };

const CSS = `.cv{max-width:560px}.cv .tabs{margin:2px 0 14px}.cv .tabs button{flex:1;padding:5px 4px}
.cv button.haupt{min-height:36px;padding:6px 16px}.cv label.z{display:flex;gap:9px;align-items:flex-start;padding:3px 0}.cv label.z input{position:relative;top:4px}.cv label.z span{flex:1}.cv .reihe{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin:8px 0}
.cv input[type=number],.cv input[type=text],.cv select,.cv textarea{width:100%}
.cv ul{list-style:none;margin:6px 0;padding:0;display:grid;gap:5px}.cv li{border:1px solid var(--linie);padding:5px 9px}.cv li.fehler{background:var(--rot-hell);border-color:var(--rot)}.cv li.warn{background:var(--gelb-hell);border-color:var(--gelb)}
.cv td.r,.cv th.r{text-align:right}.cv .regel{padding:8px 0;border-bottom:1px solid var(--linie)}.cv .regel>div{display:grid;grid-template-columns:1fr 245px;gap:12px;align-items:center}.cv .regel small{display:block;margin-top:3px}
.cv .wahl{display:grid;gap:5px;margin:10px 0}.cv .wahl button{text-align:left;padding:7px 11px;display:block;font-weight:400}.cv .wahl button b{display:block}.cv .wahl small{display:block}.cv .wahl [aria-pressed=true] small{color:inherit}
.cv .einheit{display:flex;gap:6px;align-items:center}.cv .einheit span{white-space:nowrap;color:var(--text2)}.cv .geaendert label{font-weight:600}
.cv .schritt{border:1px solid var(--text);padding:9px 12px;margin:0 0 12px}.cv .schritt b{font-size:16px}.cv .schritt .reihe{margin:8px 0 2px}
.cv .medien{display:grid;grid-template-columns:104px 1fr;gap:4px 8px;padding:3px 0}.cv .medien>span{color:var(--text2)}.cv .medien label{margin-right:14px;white-space:nowrap}.cv .medien .punkt{margin:0 5px 0 5px}
.cv .raeume{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:5px}.cv .raeume button{display:flex;justify-content:space-between;gap:8px;text-align:left}.cv .raeume [aria-pressed=true] .leise{color:inherit}
.cv details{margin:12px 0}
@media(max-width:430px){.cv .regel>div{grid-template-columns:1fr;gap:4px}}`;

let VB = null; // Reiter „Verbinden“ (verbinden-fenster.js)
let D3 = null; // Reiter „In 3D“ (verlegen-3d.js)
export async function oeffnen(cad) {
  Z.cad = cad; D3 = reiter3d({ Z, esc, komma, auf, laeuft, zeichnen, sperre, knopfText, absturz, kiText, frage, waehlen }); VB = reiterVerbinden({ Z, esc, komma, auf, zeichnen, frage }); Z.tab = "verbinden"; Z.erg = Z.ergPlatz = null; Z.raeume = null; Z.laeuft = ""; Z.wahl = null;
  try { Z.ki = localStorage.getItem("cad-verlegen-ki") !== "aus"; Z.mehrere = localStorage.getItem("cad-verlegen-mehrere") !== "aus"; } catch { /* Speicher gesperrt */ }
  await cad.seite(`<style>${CSS}</style><div class="cv"></div>`, (el) => {
    Z.el = (el && el.querySelector ? el : document).querySelector(".cv");
    zeichnen();
  });
  tasten();
  cad.bei("verbinden", (e) => { if (e.was === "start" && !Z.wahl && !Z.laeuft) { Z.tab = "verbinden"; VB.start(e.ids || []); } }); // Knopf „Automatisch verbinden“ in FreeCAD
  VB.start([...(cad.auswahl || [])]);
  // In FreeCAD gezeichnet, gewählt oder Geschoss gewechselt: neu anzeigen, aber nicht mitten in einer Eingabe
  for (const was of ["projekt", "auswahl", "geschoss"]) cad.bei(was, () => {
    if (was === "geschoss") { Z.erg = Z.ergPlatz = Z.raeume = null; Z.stand = ""; D3.geschossNeu(); } // immer neu zeichnen: „auswahl“ kam schon mit dem neuen Geschoss
    // Wurde das Verlegen in FreeCAD rückgängig gemacht, passt das alte Ergebnis nicht mehr
    if (was === "projekt" && !Z.laeuft && Z.erg && Z.erg.neu.length && !Z.cad.projekt.elemente.some((e) => e.id === Z.erg.neu[0].id)) { Z.erg = null; Z.stand = ""; }
    if (was !== "auswahl" && (Z.tab === "verbinden" || VB.laeuft())) { VB.neuerStand(was === "geschoss"); Z.stand = ""; }
    if (was === "projekt" && !Z.laeuft) { D3.projektNeu(); if (Z.tab === "dreid" && !["TEXTAREA", "INPUT"].includes(document.activeElement.tagName)) Z.stand = ""; }
    if (!Z.laeuft && stand() !== Z.stand) zeichnen();
  });
}
const auswahl = () => [...(Z.cad.auswahl || [])].filter((id) => { const e = Z.cad.projekt.elemente.find((x) => x.id === id); return e && (e.typ === "gegenstand" || e.typ === "strang") && e.geschoss === Z.cad.geschoss; });
const hier = (typ) => Z.cad.projekt.elemente.filter((e) => e.typ === typ && e.geschoss === Z.cad.geschoss);
const stand = () => [Z.cad.geschoss, auswahl().join(), Z.cad.projekt.elemente.length, hier("bereich").length, hier("leitung").filter(vonHandGeaendert).length].join("|");
const regeln = () => regelnAus((Z.cad.projekt.einstellungen || {}).routing);
const medienVon = (g) => REIHENFOLGE.filter((m) => m !== "mw" && MEDIEN[m].gewerk === g);
const bedarf = (g) => { const l = medienMitBedarf(Z.cad.projekt, Z.cad.geschoss); return medienVon(g).filter((m) => l.includes(m)); };
const farbe = (m) => (Z.cad.projekt.layer.find((l) => l.id === m) || {}).farbe || "#888";

function zeichnen() {
  if (!Z.el) return;
  Z.stand = stand();
  const w = Z.el.querySelector("[data-hinweis],[data-v-wunsch]"), marke = w && w === document.activeElement ? w.selectionStart : null, oben = document.scrollingElement.scrollTop;
  const g = geschossVon(Z.cad.projekt, Z.cad.geschoss) || {};
  if (Z.wahl) { const f = document.activeElement && Z.el.contains(document.activeElement) ? document.activeElement.dataset.f : "nehmen"; Z.el.innerHTML = seiteWahl(g); bindeWahl(); const n = Z.el.querySelector(`[data-f="${f || "nehmen"}"]`); if (n) n.focus(); return; }
  Z.el.innerHTML = `${g.name ? "" : `<p class="leise">Kein Geschoss gewählt</p>`}<div class="tabs" role="tablist">${[["verbinden", "Verbinden"], ["verlegen", "Verlegen"], ["dreid", "In 3D"], ["platzieren", "Gegenstände"], ["regeln", "Einstellungen"]].map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${Z.tab === k}">${t}</button>`).join("")}</div>
    ${Z.tab === "verbinden" ? VB.seite() : Z.tab === "verlegen" ? seiteVerlegen() : Z.tab === "dreid" ? D3.seite() : Z.tab === "platzieren" ? seitePlatzieren() : seiteRegeln()}`;
  auf("[data-tab]", "click", (b) => { Z.tab = b.dataset.tab; if (Z.tab === "verbinden") VB.neuerStand(true); zeichnen(); });
  auf("[data-zeig]", "click", (b) => Z.cad.zeigen(b.dataset.zeig.split(",")));
  bindeGemeinsam();
  ({ verbinden: VB.binde, verlegen: bindeVerlegen, dreid: D3.binde, platzieren: bindePlatzieren, regeln: bindeRegeln })[Z.tab]();
  if (marke != null) { const n = Z.el.querySelector("[data-hinweis],[data-v-wunsch]"); if (n) { n.focus(); n.setSelectionRange(marke, marke); } }
  document.scrollingElement.scrollTop = oben;
}
const auf = (s, ev, fn) => Z.el.querySelectorAll(s).forEach((x) => x.addEventListener(ev, () => fn(x)));
// Läuft etwas, sind die Knöpfe gesperrt; ein Fehler landet als Meldung im Fenster statt im Nichts
async function laeuft(text, fn) {
  if (Z.laeuft) return;
  Z.laeuft = text; zeichnen();
  await new Promise((r) => setTimeout(r, 30)); // erst anzeigen, dann rechnen
  try { await fn(); } catch (e) { console.error(e); Z.absturz = "Das hat nicht geklappt: " + ((e && e.message) || e); }
  Z.laeuft = ""; zeichnen(); Z.absturz = "";
}
const knopfText = (t) => (Z.laeuft ? esc(Z.laeuft) : t), sperre = () => (Z.laeuft ? "disabled" : "");
const absturz = () => (Z.absturz ? `<ul role="alert"><li class="fehler">${esc(Z.absturz)}</li></ul>` : "");

// --- Verlegen -----------------------------------------------------------------------------------
function seiteVerlegen() {
  const b = hier("bereich"), w = auswahl(), hand = hier("leitung").filter(vonHandGeaendert).length, auto = hier("leitung").filter(istAuto).length;
  const zahl = Object.fromEntries(TG.map((g) => [g, new Set(bedarf(g).flatMap((m) => anschlussListe(Z.cad.projekt, Z.cad.geschoss, m).enden.map((x) => x.el.id))).size]));
  const leer = !TG.some((g) => zahl[g]), trassen = b.filter((x) => x.art === "trasse").length;
  if (!w.length) Z.nurAuswahl = false;
  return `${leer ? `<ul><li class="warn">Auf diesem Geschoss gibt es noch nichts anzuschließen. Setze zuerst Gegenstände. <button class="link" data-tab="platzieren">Gegenstände setzen</button></li></ul>` : ""}
    <h3>Was</h3>${TG.map((g) => `<label class="z"><input type="checkbox" data-gewerk="${g}" ${Z.gewerke.has(g) && zahl[g] ? "checked" : ""} ${zahl[g] ? "" : "disabled"}><span>${GEWERKE[g]}</span><span class="leise" style="flex:none">${zahl[g] ? zahl[g] + (zahl[g] === 1 ? " Anschluss" : " Anschlüsse") : "nichts anzuschließen"}</span></label>`).join("")}
    ${w.length ? `<label class="z"><input type="checkbox" data-nur ${Z.nurAuswahl ? "checked" : ""}><span>Nur die ${w.length === 1 ? "gewählte Stelle" : w.length + " gewählten Stellen"} neu anschließen, alles andere bleibt</span></label>` : ""}
    <h3>Wo</h3>
    <label class="z"><input type="radio" name="cv-modus" value="frei" ${Z.modus === "frei" ? "checked" : ""}><span>Frei, das Programm sucht den Weg</span></label>
    <label class="z"><input type="radio" name="cv-modus" value="bereiche" ${Z.modus === "bereiche" ? "checked" : ""}><span>Nur in den Bereichen, die ich einzeichne</span></label>
    ${Z.modus === "bereiche" && !trassen ? `<p class="leise">Noch kein Leitungsbereich gezeichnet.</p>` : ""}
    <div class="reihe"><button data-bereich="trasse" ${sperre()}>Leitungsbereich zeichnen</button><button data-bereich="sperre" ${sperre()}>Sperrfläche zeichnen</button><button data-bereich="schacht" ${sperre()}>Schacht zeichnen</button></div>
    ${b.length ? `<ul>${b.map((x, i) => `<li>${ARTNAME[x.art]} ${b.slice(0, i + 1).filter((y) => y.art === x.art).length}${x.medien && x.medien.length ? " (" + x.medien.map((m) => MEDIEN[m].kurz).join(", ") + ")" : ""} · <button class="link" data-zeig="${esc(x.id)}">zeigen</button> · <button class="link" data-weg="${esc(x.id)}" ${sperre()}>löschen</button></li>`).join("")}</ul>` : ""}
    <h3>Wie</h3>
    <label class="z"><input type="checkbox" data-ki ${Z.ki ? "checked" : ""}><span>KI mitdenken lassen<br><span class="leise">Eine Anfrage je Klick, ${Z.cad.buero ? "zählt zu eurer Monatsgrenze" : "kostet Tokens"}. Gezeichnet und geprüft wird immer mit festen Regeln.</span></span></label>
    ${Z.ki ? `<label class="leise">Was soll die KI beachten? (freiwillig)<textarea data-hinweis rows="2" maxlength="1000" placeholder="z. B. Heizung mittig im Flur führen">${esc(Z.hinweis)}</textarea></label>` : ""}
    <label class="z"><input type="checkbox" data-mehrere ${Z.mehrere ? "checked" : ""}><span>Mehrere Vorschläge zeigen<br><span class="leise">Du schaltest sie in der Zeichnung mit der Tab-Taste durch und nimmst den besten.</span></span></label>
    ${hand ? `<label class="z"><input type="checkbox" data-alles ${Z.alles ? "checked" : ""}><span>Auch ${hand === 1 ? "die eine von Hand geänderte Leitung" : "die " + hand + " von Hand geänderten Leitungen"} ersetzen</span></label>` : ""}
    <div class="reihe"><button class="haupt" data-los ${leer || !gewaehlt().length || Z.laeuft ? "disabled" : ""}>${knopfText(auto ? "Neu verlegen" : "Leitungen verlegen")}</button>${auto ? `<button data-loeschen ${sperre()}>Automatische Leitungen löschen</button>` : ""}</div>
    ${absturz()}${Z.abbruch ? `<ul role="status"><li class="warn">${esc(Z.abbruch)}</li></ul>` : ""}<div aria-live="polite">${Z.erg ? ergebnis(Z.erg) : ""}</div>`;
}
const gewaehlt = () => TG.filter((g) => Z.gewerke.has(g)).flatMap(bedarf);
// Was die KI beigetragen hat (auch für „In 3D“)
function kiText(k) {
  if (!k) return "";
  const ki = [];
  if (k.fehler) ki.push(`Ohne KI verlegt: ${k.fehler}`);
  else if (k.benutzt.length) ki.push(`Die KI hat ${k.benutzt.map((x) => MEDIEN[x].name).join(", ")} geplant.`, ...Object.entries(k.gruende).map(([x, t]) => `${MEDIEN[x].name}: ${t}`));
  else if (k.nichtGewaehlt) ki.push("Den Vorschlag der KI hast du nicht genommen.");
  else if (k.gefragt) ki.push(k.verworfen ? "Der Vorschlag der KI war schlechter oder schlechter zu bauen als der Weg nach den Regeln und wurde nicht übernommen." : "Die KI hatte am Weg nach den Regeln nichts zu ändern.");
  ki.push(...k.hinweise.map((h) => "Hinweis der KI: " + h));
  return ki.length ? `<ul>${ki.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>${k.kosten != null ? `<p class="leise">Kosten der Anfrage: etwa ${komma(k.kosten * 100)} US-Cent</p>` : ""}` : "";
}
// Lässt sich das so bauen? Verstöße der neuen Leitungen gegen die Praxisregeln kommen zu den Hinweisen
function baustelle(e) {
  if (!e.neu.length) return e;
  const schon = new Set(e.hinweise.map((h) => h.regel)), l = praxisPruefen(Z.cad.projekt, { geschosse: [Z.cad.geschoss], nur: e.neu.map((x) => x.id) }).filter((m) => !schon.has(m.regel));
  return { ...e, hinweise: [...e.hinweise, ...l] };
}
function ergebnis(e) {
  const m = Object.keys(e.bilanz), zeig = (f) => { const ids = f.els || (f.el ? [f.el] : []); return ids.length ? ` <button class="link" data-zeig="${esc(ids.join())}">In der Zeichnung zeigen</button>` : ""; };
  return `<h3>Ergebnis</h3>${e.fehler.length ? `<ul role="alert">${e.fehler.map((f) => `<li class="fehler">${esc(f.text)}${zeig(f)}</li>`).join("")}</ul>` : ""}
    ${m.length ? `<table><tr><th>Leitung</th><th class="r">angeschlossen</th><th class="r">Länge</th><th class="r">Bögen</th></tr>${m.map((x) => { const b = e.bilanz[x]; return `<tr><td><span class="punkt" style="background:${esc(farbe(x))}"></span>${MEDIEN[x].name}</td><td class="r">${b.angeschlossen}${b.schon ? ` (${b.schon} schon vorher)` : ""}</td><td class="r">${komma(b.laenge)} m</td><td class="r">${b.boegen}</td></tr>`; }).join("")}</table>` : e.fehler.length ? "" : `<p>Es war nichts neu anzuschließen.</p>`}
    ${e.neu.length ? `<p class="leise">Passt etwas nicht, zieh die Leitung in der Zeichnung um. Sie bleibt dann beim nächsten Verlegen stehen.</p>` : ""}
    ${kiText(e.ki)}
    ${e.hinweise.length ? `<h3>Bitte prüfen</h3><ul>${e.hinweise.map((f) => `<li class="warn">${esc(f.text)}${zeig(f)}${f.regel ? `<br><span class="leise">${esc(herkunft(f.regel))}</span>` : ""}</li>`).join("")}</ul>` : ""}`;
}
const frage = (text, art) => Z.cad.holen("/cad/routing-ki", "POST", { text, ...(art ? { art } : {}) });
function bindeGemeinsam() {
  auf("[data-ki]", "change", (x) => { Z.ki = x.checked; try { localStorage.setItem("cad-verlegen-ki", Z.ki ? "an" : "aus"); } catch { /* egal */ } zeichnen(); });
  auf("[data-hinweis]", "input", (x) => { Z.hinweis = x.value; });
}
function bindeVerlegen() {
  auf("[data-gewerk]", "change", (x) => { Z.gewerke[x.checked ? "add" : "delete"](x.dataset.gewerk); zeichnen(); });
  auf("[name=cv-modus]", "change", (x) => { Z.modus = x.value; zeichnen(); });
  auf("[data-nur]", "change", (x) => { Z.nurAuswahl = x.checked; }); auf("[data-alles]", "change", (x) => { Z.alles = x.checked; });
  auf("[data-mehrere]", "change", (x) => { Z.mehrere = x.checked; try { localStorage.setItem("cad-verlegen-mehrere", Z.mehrere ? "an" : "aus"); } catch { /* egal */ } });
  auf("[data-bereich]", "click", (x) => laeuft("In der Zeichnung einzeichnen …", async () => { if (await Z.cad.werkzeug("bereich", { art: x.dataset.bereich, medien: [] }) && x.dataset.bereich === "trasse") Z.modus = "bereiche"; }));
  auf("[data-weg]", "click", (x) => laeuft("Lösche …", () => Z.cad.aendern("Bereich gelöscht", (p) => { p.elemente = p.elemente.filter((e) => e.id !== x.dataset.weg); })));
  auf("[data-loeschen]", "click", () => laeuft("Lösche …", async () => {
    const gid = Z.cad.geschoss, n = hier("leitung").filter((e) => istAuto(e) && !vonHandGeaendert(e)).length;
    await Z.cad.aendern("Automatische Leitungen gelöscht", (p) => { p.elemente = p.elemente.filter((e) => e.geschoss !== gid || !istAuto(e) || e.fest || vonHandGeaendert(e)); });
    Z.erg = null; Z.cad.meldung(`${n} automatische Leitungen gelöscht. Rückgängig holt sie zurück.`);
  }));
  auf("[data-los]", "click", () => laeuft(Z.ki ? "KI plant, das dauert etwas …" : "Suche Wege …", async () => {
    const opt = { geschoss: Z.cad.geschoss, modus: Z.modus, medien: gewaehlt(), alles: Z.alles, hinweis: Z.hinweis, ...(Z.nurAuswahl ? { nur: auswahl() } : {}) };
    let gefragt = false; Z.abbruch = "";
    const e = Z.ki ? await verlegenMitKi(Z.cad.projekt, opt, (t) => { gefragt = true; return frage(t); }) : Z.mehrere ? {} : verlegen(Z.cad.projekt, opt);
    if (e.ki) e.ki.gefragt = gefragt;
    if (Z.mehrere) { await durchschalten(opt, e.ki); return; }
    if (e.neu.length || e.entfernt.length) await Z.cad.aendern("Leitungen verlegt", (p) => { anwenden(p, e); schlitzeDazu(p); });
    Z.erg = baustelle(e); Z.alles = false;
  }));
}

// --- Vorschläge durchschalten --------------------------------------------------------------------------
// Vorschläge in der Zeichnung zeigen, bis einer gewählt oder abgebrochen ist: { i, rest } oder { abbruch: Text }
async function waehlen(liste, { fest, haus, ...w }) {
  const h = await Z.cad.vorschlaege(liste, { titel: w.kopf, fest, haus });
  Z.wahl = { gruende: {}, medien: [], ...w, liste, h, i: 0 }; zeichnen();
  h.bei((j) => { if (Z.wahl && Z.wahl.h === h && Z.wahl.i !== j) { Z.wahl.i = j; zeichnen(); } });
  const x = await h.fertig, rest = !!Z.wahl.rest; Z.wahl = null;
  return x && x.i != null ? { i: x.i, rest } : { rest, abbruch: x && x.grund ? x.grund + " Es wurde nichts übernommen, bitte noch einmal verlegen." : "Es wurde nichts übernommen, die Zeichnung ist wie vorher." };
}
// Ein Gewerk nach dem anderen: Vorschläge rechnen, in der Zeichnung zeigen, wählen lassen. Das nächste Gewerk weicht der Wahl schon aus.
// Erst am Ende kommt alles in einem Schritt ins Projekt, bis dahin ändert sich nichts.
async function durchschalten(opt, ki) {
  const p = structuredClone(Z.cad.projekt), schritte = schritteVon(opt.medien), lauf = "r" + Date.now().toString(36), sum = { neu: [], entfernt: [], fehler: [], hinweise: [], bilanz: {} };
  const kiMedien = []; let rest = false, geplant = false;
  Z.erg = null;
  for (const [nr, s] of schritte.entries()) {
    const kopf = GEWERKE[s.gewerk];
    const o = { ...opt, medien: s.medien, lauf, plan: ki && ki.plan }; // bei „Rest automatisch“ reicht der erste Vorschlag
    const liste = await vorschlaegeLangsam(p, rest ? { ...o, max: 1 } : o, (n, von) => { Z.laeuft = `${kopf}: Weg ${n} von ${rest ? 1 : von} …`; const b = Z.el.querySelector("[data-los]"); if (b) b.textContent = Z.laeuft; else zeichnen(); });
    geplant = geplant || liste.some((v) => v.ki);
    let i = 0;
    if (!rest && liste[0].erg.neu.length) {
      const x = await waehlen(liste, { kopf, nr: nr + 1, von: schritte.length, gruende: (ki && ki.gruende) || {}, medien: s.medien, fest: [...sum.neu, ...(liste[0].erg.gesetzt || [])] }); rest = x.rest;
      if (x.abbruch != null) { Z.abbruch = x.abbruch + (ki && ki.kosten ? ` Die Anfrage an die KI hat etwa ${komma(ki.kosten * 100)} US-Cent gekostet.` : ""); return; }
      i = x.i;
    }
    const e = liste[i].erg;
    if (liste[i].ki) kiMedien.push(...s.medien);
    for (const k of ["neu", "entfernt", "fehler"]) sum[k].push(...e[k]);
    for (const k of e.hinweise) if (!sum.hinweise.some((y) => y.text === k.text)) sum.hinweise.push(k);
    if (e.geaendert) sum.geaendert = [...(sum.geaendert || []), ...e.geaendert];
    if (e.gesetzt) sum.gesetzt = [...(sum.gesetzt || []), ...e.gesetzt]; // Pufferspeicher, der gefehlt hat
    Object.assign(sum.bilanz, e.bilanz); anwenden(p, e);
  }
  if (ki) sum.ki = { ...ki, benutzt: ki.benutzt.filter((m) => kiMedien.includes(m)), gruende: Object.fromEntries(Object.entries(ki.gruende).filter(([m]) => kiMedien.includes(m))), nichtGewaehlt: geplant && !kiMedien.length };
  if (sum.neu.length || sum.entfernt.length) await Z.cad.aendern("Leitungen verlegt", (q) => { anwenden(q, sum); schlitzeDazu(q); });
  Z.erg = baustelle(sum); Z.alles = false;
}
function seiteWahl(g) {
  const w = Z.wahl, v = w.liste[w.i], n = w.liste.length, gruende = v.ki ? w.medien.filter((m) => w.gruende[m]).map((m) => w.gruende[m]) : [];
  return `<h2>${w.kopf}: Vorschlag ${w.i + 1} von ${n}</h2><p class="leise">${esc(w.ort || g.name || "")}${w.von > 1 ? ` · Schritt ${w.nr} von ${w.von}` : ""}</p>
    <div class="reihe"><button data-schalte="-1" data-f="vor" ${n > 1 ? "" : "disabled"}>◀ Voriger</button><button data-schalte="1" data-f="nach" ${n > 1 ? "" : "disabled"}>Nächster ▶</button></div>
    <div class="wahl" role="group" aria-label="Vorschläge">${w.liste.map((x, i) => `<button data-nr="${i}" data-f="nr${i}" aria-pressed="${i === w.i}"><b>${esc(x.name)}</b>${esc(x.text)}${x.vorteil ? `<small>auch ${esc(x.vorteil)}</small>` : ""}${x.erg.fehler.length ? `<small>${esc(x.erg.fehler.map((f) => f.text).join(" "))}</small>` : ""}</button>`).join("")}</div>
    ${gruende.length ? `<p>${esc(gruende.join(" "))}</p>` : ""}${n === 1 ? `<p class="leise">Mehr wirklich verschiedene Wege gibt dieser Grundriss nicht her.</p>` : ""}
    <div class="reihe"><button class="haupt" data-nehmen data-f="nehmen">Diesen übernehmen</button>${w.nr < w.von ? `<button data-rest data-f="rest">Diesen, den Rest automatisch</button>` : ""}<button data-abbrechen data-f="ab">Abbrechen</button></div>
    <p class="leise">In der Zeichnung: ${n > 1 ? "<kbd>Tab</kbd> oder kurz <kbd>Umschalt</kbd> zeigt den nächsten, " : ""}<kbd>Eingabe</kbd> übernimmt, <kbd>Esc</kbd> bricht ab. ${w.von > 1 ? "Abbrechen verwirft alle Schritte. " : ""}Ins Projekt kommt alles erst am Ende, als ein Schritt zum Rückgängigmachen.</p>`;
}
const sende = (x) => Promise.resolve(x).catch((e) => Z.cad.meldung(e.message));
function schalte(i) { const w = Z.wahl, n = w.liste.length; w.i = ((i % n) + n) % n; sende(w.h.zeige(w.i)); zeichnen(); }
function bindeWahl() {
  const w = Z.wahl;
  auf("[data-schalte]", "click", (x) => schalte(w.i + +x.dataset.schalte));
  auf("[data-nr]", "click", (x) => schalte(+x.dataset.nr));
  auf("[data-nehmen]", "click", () => sende(w.h.uebernehmen(w.i)));
  auf("[data-rest]", "click", () => { w.rest = true; sende(w.h.uebernehmen(w.i)); });
  auf("[data-abbrechen]", "click", () => sende(w.h.abbrechen()));
}
// Dieselben Tasten auch hier im Fenster; Tab bleibt dem Wechsel zwischen den Knöpfen
let tastenAn = false, umschalt = false;
function tasten() {
  if (tastenAn) return;
  tastenAn = true;
  document.addEventListener("keydown", (e) => {
    umschalt = e.key === "Shift" && !e.repeat ? true : e.key === "Shift" && umschalt;
    if (!Z.wahl) return;
    const r = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (r) { e.preventDefault(); schalte(Z.wahl.i + r); } else if (e.key === "Escape") sende(Z.wahl.h.abbrechen());
    else if (e.key === "Enter" && !(e.target.closest && e.target.closest("button"))) sende(Z.wahl.h.uebernehmen(Z.wahl.i));
  });
  document.addEventListener("keyup", (e) => { if (e.key === "Shift" && umschalt && Z.wahl) schalte(Z.wahl.i + 1); umschalt = false; });
  document.addEventListener("mousedown", () => { umschalt = false; });
}

// --- Gegenstände setzen ----------------------------------------------------------------------------
function seitePlatzieren() {
  const r = hier("raum"), moeglich = r.filter(ausstattungFuer), e = Z.ergPlatz;
  if (!Z.raeume) Z.raeume = new Set(r.map((x) => x.id));
  const plan = straengeSetzen(Z.cad.projekt, { geschoss: Z.cad.geschoss }), je = new Map(), G = Z.cad.projekt.geschosse;
  const merke = (m, gid) => je.set(m, new Set([...(je.get(m) || []), gid]));
  plan.neu.forEach((x) => merke(x.medium, x.geschoss)); plan.offen.forEach((x) => x.geschosse.forEach((g) => merke(x.medium, g)));
  for (const a of plan.geaendert) { const x = Z.cad.projekt.elemente.find((q) => q.id === a.id); merke(x.medium, x.geschoss); }
  const fehlt = [...je].map(([m, g]) => MEDIEN[m].name + (G.length > 1 ? ` (${G.filter((x) => g.has(x.id)).map((x) => x.kurz || x.name).join(", ")})` : ""));
  return `<p class="leise">Das Programm wählt die Gegenstände nach dem Raumnamen und stellt sie an die Wände. Was schon steht, bleibt.</p>
    ${r.length ? r.map((x) => { const a = ausstattungFuer(x); return `<label class="z"><input type="checkbox" data-raum="${esc(x.id)}" ${a && Z.raeume.has(x.id) ? "checked" : ""} ${a ? "" : "disabled"}><span>${esc(x.name || "Raum ohne Namen")}</span><span class="leise" style="flex:none">${a ? esc(a.name) : "keine Ausstattung hinterlegt"}</span></label>`; }).join("") : `<ul><li class="warn">Auf diesem Geschoss gibt es noch keine Räume. Lies zuerst einen Grundriss ein.</li></ul>`}
    ${abstaende()}
    <div class="reihe"><button class="haupt" data-setzen ${moeglich.some((x) => Z.raeume.has(x.id)) && !Z.laeuft ? "" : "disabled"}>${knopfText("Gegenstände setzen")}</button></div>
    <h3>Steigstränge</h3><p class="leise">${fehlt.length ? esc(`Es fehlt noch ein durchgehender Strang für: ${fehlt.join(", ")}. Die Stränge kommen in den Schacht oder an die Stelle aus dem Nachbargeschoss, gleich in allen nötigen Geschossen.${je.has("twz") && plan.zirkulation ? ` Zirkulation, weil: ${plan.zirkulation}. Abschalten kannst du sie in den Einstellungen unter Trinkwasser.` : ""}`) : "Kein Steigstrang fehlt."}</p>
    ${fehlt.length ? `<div class="reihe"><button data-straenge ${sperre()}>Fehlende Steigstränge setzen</button>${hier("bereich").some((b) => b.art === "schacht") ? "" : `<button data-schacht ${sperre()}>Schacht zeichnen</button>`}</div>` : ""}
    ${absturz()}<div aria-live="polite">${e ? `<h3>Ergebnis</h3><p>${e.text}</p>${e.hinweise.length ? `<ul>${e.hinweise.map((h) => `<li class="warn">${esc(h)}</li>`).join("")}</ul>` : ""}<button data-tab="verbinden">Weiter zum Verbinden</button>` : ""}</div>`;
}
// Seitenabstände: gelten zwischen den Gegenständen und zur Wand
function abstaende() {
  const p = Z.cad.projekt, v = SEITENABSTAND.map((x) => ({ ...x, wert: seitenabstand(p, x.id) })), anders = v.some((x) => x.wert !== x.vorgabe), zahl = (x) => Math.round(x * 1000) / 10;
  return `<details data-abstaende ${Z.abstaende ? "open" : ""}><summary>Seitenabstand zur Wand und zum Nachbarn</summary>
    <p class="leise">So viel Platz bleibt links und rechts frei. Dusche, Wanne und Küche dürfen direkt an der Wand stehen. Ungeprüfte Richtwerte, nicht mit einer Norm abgeglichen. Gilt für dieses Projekt und wirkt beim nächsten Setzen.</p>
    ${v.map((x) => `<div class="regel ${x.wert !== x.vorgabe ? "geaendert" : ""}"><div><label for="cv-sa-${x.id}">${esc(x.name)}</label><div class="einheit"><input type="number" id="cv-sa-${x.id}" data-abstand="${x.id}" min="0" max="${x.max * 100}" step="1" value="${zahl(x.wert)}"><span>cm</span></div></div></div>`).join("")}
    <div class="reihe"><button data-abstand-vorgabe ${anders ? "" : "disabled"}>Vorgaben wiederherstellen</button></div></details>`;
}
function bindePlatzieren() {
  const speichern = (titel, fn) => Promise.resolve(Z.cad.aendern(titel, (p) => { const e = (p.einstellungen = p.einstellungen || {}); e.seitenabstand = { ...(e.seitenabstand || {}) }; fn(e.seitenabstand); if (!Object.keys(e.seitenabstand).length) delete e.seitenabstand; }))
    .catch((e) => { console.error(e); Z.absturz = "Der Abstand wurde nicht gespeichert: " + e.message; })
    .then(() => { const f = document.activeElement && document.activeElement.id; zeichnen(); Z.absturz = ""; const x = f && document.getElementById(f); if (x) x.focus(); });
  auf("[data-abstaende]", "toggle", (x) => { Z.abstaende = x.open; });
  auf("[data-abstand]", "change", (x) => {
    if (x.value === "" || !Number.isFinite(x.valueAsNumber)) return zeichnen();
    const z = SEITENABSTAND.find((q) => q.id === x.dataset.abstand), v = Math.round(Math.min(z.max * 100, Math.max(0, x.valueAsNumber)) * 10) / 1000;
    speichern("Seitenabstand geändert", (s) => { if (v === z.vorgabe) delete s[z.id]; else s[z.id] = v; });
  });
  auf("[data-abstand-vorgabe]", "click", () => speichern("Seitenabstände auf Vorgabe", (s) => { for (const k of Object.keys(s)) delete s[k]; }));
  auf("[data-raum]", "change", (x) => { Z.raeume[x.checked ? "add" : "delete"](x.dataset.raum); zeichnen(); });
  auf("[data-schacht]", "click", () => laeuft("In der Zeichnung einzeichnen …", () => Z.cad.werkzeug("bereich", { art: "schacht", medien: [] })));
  auf("[data-setzen]", "click", () => laeuft("Setze Gegenstände …", async () => {
    const e = platzieren(Z.cad.projekt, { geschoss: Z.cad.geschoss, raeume: hier("raum").filter((x) => Z.raeume.has(x.id) && ausstattungFuer(x)).map((x) => x.id) });
    if (e.neu.length) { await Z.cad.aendern("Gegenstände gesetzt", (p) => { p.elemente.push(...structuredClone(e.neu)); }); }
    Z.ergPlatz = { hinweise: e.hinweise, text: e.neu.length ? `${e.neu.length} Gegenstände gesetzt.` : "Nichts Neues gesetzt, die Räume sind schon ausgestattet oder zu klein." };
  }));
  auf("[data-straenge]", "click", () => laeuft("Setze Stränge …", async () => {
    const e = straengeSetzen(Z.cad.projekt, { geschoss: Z.cad.geschoss }), n = e.neu.length, a = e.geaendert.length, g = new Set(e.neu.map((x) => x.geschoss)).size;
    if (n || a) await Z.cad.aendern("Steigstränge gesetzt", (p) => { straengeAnwenden(p, e); });
    Z.ergPlatz = { hinweise: e.hinweise, text: n || a ? `${n ? `${n} ${n === 1 ? "Steigstrang" : "Steigstränge"} gesetzt${g > 1 ? ` in ${g} Geschossen` : ""}. ` : ""}${a ? `Bei ${a === 1 ? "einem vorhandenen Strang" : a + " vorhandenen Strängen"} den Pfeil angepasst. ` : ""}Prüfe die Pfeilrichtung, sie ist nur ein Vorschlag. Verlege danach jedes Geschoss neu.` : "Kein Steigstrang gesetzt." };
  }));
}

// --- Einstellungen (baut sich aus REGELN auf) -------------------------------------------------------------
function seiteRegeln() {
  const reiter = `<p class="leise">Gilt für dieses Projekt und wirkt beim nächsten Verlegen. Geänderte Regeln sind fett.</p>
    <div class="tabs" role="tablist">${[...TG.map((g) => [g, GEWERKE[g]]), ["bau", "Maße für 3D"]].map(([g, t]) => `<button role="tab" data-rg="${g}" aria-selected="${g === Z.tabGewerk}">${t}</button>`).join("")}</div>${absturz()}`;
  if (Z.tabGewerk === "bau") return reiter + D3.bauSeite();
  const R = regeln()[Z.tabGewerk], S = standardRegeln()[Z.tabGewerk], l = REGELN.filter((r) => !r.gewerke || r.gewerke.includes(Z.tabGewerk));
  const anders = l.some((r) => R[r.id] !== S[r.id]);
  const feld = (r) => {
    const v = R[r.id], id = "cv-" + r.id;
    if (r.art === "zahl") return `<div class="einheit"><input type="number" id="${id}" data-regel="${r.id}" min="${r.min}" max="${r.max}" step="${r.schritt}" value="${Math.round(v * (r.faktor || 1) * 100) / 100}"><span>${r.einheit}</span></div>`;
    if (r.art === "janein") return `<div><input type="checkbox" id="${id}" data-regel="${r.id}" ${v ? "checked" : ""}></div>`;
    if (r.art === "wahl") return `<select id="${id}" data-regel="${r.id}">${r.wahl.map(([w, t, nurFuer], i) => (nurFuer && !nurFuer.includes(Z.tabGewerk) ? "" : `<option value="${i}" ${w === v ? "selected" : ""}>${esc(t)}</option>`)).join("")}</select>`;
    return `<input type="text" id="${id}" data-regel="${r.id}" maxlength="300" value="${esc(v)}" placeholder="${esc(r.platzhalter || "")}">`;
  };
  const zeile = (r) => `<div class="regel ${R[r.id] !== S[r.id] ? "geaendert" : ""}"><div><label for="cv-${r.id}">${esc(r.name)}</label>${feld(r)}</div><small>${esc(r.hilfe)}</small></div>`;
  return `${reiter}${l.filter((r) => !r.drei).map(zeile).join("")}<h3>Nur beim Verlegen in 3D</h3>${l.filter((r) => r.drei).map(zeile).join("")}
    <div class="reihe"><button class="haupt" data-tab="verlegen">Zum Verlegen</button><button data-vorgabe ${anders ? "" : "disabled"}>Vorgaben für ${GEWERKE[Z.tabGewerk]} wiederherstellen</button></div>`;
}
function bindeRegeln() {
  const speichern = (titel, fn) => Promise.resolve(Z.cad.aendern(titel, (p) => { p.einstellungen = p.einstellungen || {}; const r = (p.einstellungen.routing = p.einstellungen.routing || {}); fn(r); })).catch((e) => { console.error(e); Z.absturz = "Die Einstellung wurde nicht gespeichert: " + e.message; }).then(() => {
    const f = document.activeElement && document.activeElement.id; zeichnen(); Z.absturz = ""; const x = f && document.getElementById(f); if (x) x.focus();
  });
  if (Z.tabGewerk === "bau") D3.bauBinde(speichern);
  auf("[data-rg]", "click", (b) => { Z.tabGewerk = b.dataset.rg; zeichnen(); });
  auf("[data-vorgabe]", "click", () => speichern("Routing-Vorgaben wiederhergestellt", (r) => { delete r[Z.tabGewerk]; }));
  auf("[data-regel]", "change", (x) => {
    const r = REGELN.find((q) => q.id === x.dataset.regel), g = Z.tabGewerk; let v;
    if (r.art === "zahl") { if (x.value === "" || !Number.isFinite(x.valueAsNumber)) return zeichnen(); v = Math.min(r.max, Math.max(r.min, x.valueAsNumber)) / (r.faktor || 1); }
    else v = r.art === "janein" ? x.checked : r.art === "wahl" ? r.wahl[+x.value][0] : x.value.trim();
    speichern("Routing-Einstellung", (s) => { s[g] = { ...(s[g] || {}), [r.id]: v }; });
  });
}
