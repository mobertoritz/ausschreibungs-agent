// =====================================================================
//  TGA-CAD – Fenster „Berechnen“
//  Rechnet das gezeichnete Netz live, zeigt Dimensionen mit Rechenweg und
//  trägt sie auf Knopfdruck in die Zeichnung ein. Gerechnet wird in
//  ./rechnen/, hier steht nur die Oberfläche.
//  Aufruf aus der Werkzeugleiste: oeffnen(cad), cad siehe CAD.md. Nur für den PC.
//  Mit cad.seite (FreeCAD) füllt es das Fenster, sonst liegt es rechts neben der Zeichnung.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { HEIZKOERPER } from "./bauteile.js";
import { MEDIEN, raumBei, geschoss, flaeche } from "./modell.js";
import { rohrIds, rohrVorgabe, rohrVorgabeSetzen, rohrartVon } from "./rohre.js";
import { berechne, eintragen, einstellung, wertVon, raumTemperatur, istBad, raeumeZuordnen, heizlastLesen, lageUnten } from "./rechnen/netz-cad.js";
import { WERTE_STANDARD, QUELLEN, HERKUNFT, werteMischen, werteFehler, istGeprueft } from "./rechnen/werte.js";
import { komma as kz, zahl } from "./rechnen/netz.js";
import { BAD } from "./rechnen/speicher.js";
import { ANSCHLUSSARTEN, anlage } from "./heizkette.js";
import { heizschemaSvg, kettenText } from "./heizschema.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const GEWERK = { abwasser: "Abwasser", trinkwasser: "Trinkwasser", heizung: "Heizung", fbh: "Fußboden" };
const NUTZUNG = { wohnen: "Wohnhaus", buero: "Büro", hotel: "Hotel", schule: "Schule", krankenhaus: "Krankenhaus", oeffentlich: "Öffentlich, häufige Nutzung" };
const BELAG = [["", "Standard"], ["0.01", "Fliesen, Naturstein"], ["0.05", "Laminat, Parkett dünn"], ["0.1", "Parkett, Teppich dünn"], ["0.15", "Teppich, Dielen (Höchstwert)"]];
const UNTEN = { beheizt: "beheizter Raum", unbeheizt: "unbeheizter Raum", erdreich: "Erdreich", aussenluft: "Außenluft" };
const Z = { cad: null, el: null, tab: "abwasser", hf: null, eigene: null, erg: null, stand: "", auf: new Set() };

const CSS = `
.cr { position: fixed; inset: 0; z-index: 55; background: var(--weiss); display: flex; flex-direction: column; }
.cr-kopf { display: flex; align-items: center; gap: 8px; padding: 12px 16px 6px; } .cr-kopf h2 { margin: 0; flex: 1; } .cr.seite .cr-kopf { display: none; }
.cr-norm { margin: 12px 16px; } .cr-tabs { padding: 0 16px; } .cr-tabs button { flex: 1; } .cr-tabs i { font-style: normal; font-weight: 600; background: var(--rot); color: var(--weiss); font-size: 12px; padding: 0 5px; margin-left: 6px; }
.cr-inhalt { flex: 1; overflow: auto; padding: 12px 16px 20px; } .cr-fuss { padding: 9px 16px; border-top: 1px solid var(--text); display: flex; gap: 8px; align-items: center; } .cr-fuss button { min-height: 36px; padding: 6px 18px; }
.cr-gitter { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); align-items: end; gap: 8px 12px; } .cr-gitter label { font-size: var(--klein); color: var(--text2); display: block; }
.cr :is(input:not([type=checkbox], [type=radio]), select) { width: 100%; font-size: var(--groesse); }
.cr-m { list-style: none; margin: 0 0 8px; padding: 0; display: grid; gap: 5px; } .cr-m li { padding: 5px 9px; border: 1px solid var(--linie); font-size: 14px; } .cr-m summary { font-weight: 400; }
.cr-m .fehler { background: var(--rot-hell); border-color: var(--rot); } .cr-m .warnung { background: var(--gelb-hell); border-color: var(--gelb); } .cr-m .info { color: var(--text2); } .cr-m .cr-viele { margin: 6px 0 0; padding-left: 18px; display: grid; gap: 4px; } .cr-m .cr-viele li { border: 0; padding: 0; list-style: disc; display: list-item; }
.cr-summe { display: flex; flex-wrap: wrap; margin: 12px 0 4px; border: 1px solid var(--text); } .cr-summe div { flex: 1 1 130px; padding: 5px 10px 6px; border-right: 1px solid var(--text); } .cr-summe div:last-child { border-right: 0; } .cr-summe b { display: block; font-size: 17px; } .cr-summe span { font-size: 12px; color: var(--text2); }
.cr-t { border-bottom: 1px solid var(--linie); } .cr-t summary { display: flex; gap: 8px; padding: 5px 0; align-items: baseline; list-style: none; font-weight: 400; } .cr-t summary::-webkit-details-marker { display: none; } .cr-t summary:hover { background: var(--flaeche2); }
.cr-t summary::before { content: "+"; width: 10px; color: var(--text2); } .cr-t[open] summary::before { content: "−"; }
.cr-t .n { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 210px); gap: 0 12px; } .cr-t .d { font-weight: 600; white-space: nowrap; min-width: 66px; text-align: right; } .cr-t .w { color: var(--gelb); } .cr-t .m { color: var(--text2); font-size: var(--klein); }
@media (max-width: 620px) { .cr-t .n { display: block; } .cr-t .m { display: block; } }
.cr-t ol { margin: 0 0 8px; padding-left: 34px; font-size: 14px; color: var(--text2); } .cr-t .cr-link { margin: 0 0 10px 18px; }
.cr-raum { border: 1px solid var(--linie); padding: 9px 10px; margin-bottom: 8px; } .cr-raum > b { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 6px; } .cr-raum p { margin: 6px 0 0; font-size: 14px; }
.cr-tab td:not(:first-child) { width: 86px; }
body:has(.cr.seite) #meldung { bottom: 55px; }`;

export async function oeffnen(cad) {
  if (Z.el) schliessen();
  Z.cad = cad;
  if (!document.getElementById("cr-css")) { const s = document.createElement("style"); s.id = "cr-css"; s.textContent = CSS; document.head.append(s); }
  Z.el = document.createElement("section"); Z.el.className = "cr"; Z.el.setAttribute("aria-label", "Berechnen"); if (cad.seite) { Z.el.classList.add("seite"); await cad.seite('<div id="cr-platz"></div>', (h) => (h && h.querySelector ? h : document).querySelector("#cr-platz").replaceWith(Z.el)); } else document.body.append(Z.el);
  Z.taste = (e) => { if (e.key === "Escape" && !document.querySelector(".dialog-hg")) schliessen(); }; if (!cad.seite) document.addEventListener("keydown", Z.taste);
  if (cad.bei) cad.bei("projekt", () => { if (standVon() !== Z.stand) neuWennRuhig(); });
  Z.el.addEventListener("pointerenter", () => { if (standVon() !== Z.stand) neuWennRuhig(); }); // Zeichnung wurde geändert
  if (!Z.hf) { try { Z.hf = await import("/heizlast-kern/heizflaechen.js"); } catch { Z.hf = null; } }
  Z.eigene = eigeneLesen();
  rechnen();
  if (cad.holen && (cad.verbunden || cad.buero)) try { // eigene Rechenwerte aus dem Auftragsmanager, bei fremden Büros von ihrem PC
    const w = ((await cad.holen("/alles")).einstellungen || {}).cad_werte; if (!w) return;
    appEinst().cad_werte = w; Z.eigene = eigeneLesen();
    if (Z.eigene) neuWennRuhig(); else sag("Deine gespeicherten Rechenwerte sind fehlerhaft. Es gelten die Startwerte.");
  } catch { sag("Deine eigenen Rechenwerte wurden nicht geladen. Es gelten die Startwerte."); }
}
// Nicht neu zeichnen, während jemand tippt; das Verlassen des Feldes rechnet ohnehin
const neuWennRuhig = () => { if (Z.el && !["INPUT", "SELECT"].includes((document.activeElement || {}).tagName)) rechnen(); };
export function schliessen() { document.removeEventListener("keydown", Z.taste); if (Z.el) Z.el.remove(); Z.el = null; }

// Eigene Rechenwerte liegen in den App-Einstellungen (Datenbank), nicht im Repository
const appEinst = () => { try { return S.einst || (S.einst = {}); } catch { return Z.einst || (Z.einst = {}); } }; // S = Speicher der App (app.js)
function eigeneLesen() { try { const w = JSON.parse(appEinst().cad_werte || "null"); return w && !werteFehler(w).length ? w : null; } catch { return null; } }
const standVon = () => JSON.stringify([Z.cad.projekt.elemente, Z.cad.projekt.geschosse, Z.cad.projekt.einstellungen]);
const sag = (t) => Z.cad.meldung(t);

function rechnen() {
  const W = werteMischen(Z.eigene);
  Z.W = W; Z.stand = standVon();
  try { Z.erg = berechne(Z.cad.projekt, { werte: W, hf: Z.hf }); Z.fehler = ""; }
  catch (e) { console.error(e); Z.erg = null; Z.fehler = "Die Berechnung ist abgebrochen: " + e.message; }
  zeichnen();
}
// aendern läuft in FreeCAD über den kleinen Server und kann daher scheitern
const aendern = async (titel, fn) => { try { return { wert: await Z.cad.aendern(titel, fn) }; } catch (e) { console.error(e); sag("Nicht gespeichert: " + e.message); return null; } finally { rechnen(); } };
const elem = (p, id) => p.elemente.find((e) => e.id === id);
const setze = (feld, wert) => aendern("Rechenvorgabe", (p) => { p.einstellungen = p.einstellungen || {}; p.einstellungen.berechnung = { ...(p.einstellungen.berechnung || {}), [feld]: wert }; });
const lies = (i) => { const t = i.value.trim().replace(",", "."); if (t === "") return null; const n = Number(t); return Number.isFinite(n) && n >= 0 ? n : undefined; };
const feld = (text, attr, wert, platz = "") => `<label>${esc(text)}<input ${attr} inputmode="decimal" value="${esc(wert == null ? "" : String(wert).replace(".", ","))}" placeholder="${esc(String(platz ?? "").replace(".", ","))}"></label>`;
const wahl = (text, attr, liste, wert) => `<label>${esc(text)}<select ${attr}>${liste.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(wert ?? "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
const rohrWahl = (gewerk) => (gewerk === "fbh" ? Object.keys(Z.W.rohre).filter((k) => k.startsWith("fbh")) : rohrIds(gewerk, Z.W)).map((k) => [k, Z.W.rohre[k].name]);
// Leitungen mit eigener Rohrart, gewählt in der Zeichnung unter „Rohre“
const eigeneRohre = (gewerk) => {
  const p = Z.cad.projekt, v = rohrVorgabe(p, gewerk, Z.W), n = new Map();
  for (const e of p.elemente) if (e.typ === "leitung" && MEDIEN[e.medium].gewerk === gewerk) { const a = rohrartVon(p, e, Z.W); if (a !== v) n.set(a, (n.get(a) || 0) + 1); }
  return n.size ? `<p class="meta">Eigene Rohrart in der Zeichnung: ${[...n].map(([a, z]) => `${z} × ${esc((Z.W.rohre[a] || {}).name || a)}`).join(", ")}. Damit wird dort gerechnet.</p>` : "";
};

function zeichnen() {
  if (!Z.el) return;
  const e = Z.erg, x = e && e[Z.tab], rolle = Z.el.querySelector(".cr-inhalt"), oben = rolle && Z.gezeigt === Z.tab ? rolle.scrollTop : 0;
  const block = { abwasser: "abwasser", trinkwasser: "trinkwasser", heizung: "heizung", fbh: "fbh" }[Z.tab], ok = istGeprueft(Z.eigene, block);
  Z.gezeigt = Z.tab;
  Z.el.innerHTML = `<div class="cr-kopf"><h2>Berechnen</h2><button class="cr-zu" title="Schließen" aria-label="Schließen">✕</button></div>
    <div class="cr-norm">${ok ? "Mit deinen geprüften Rechenwerten gerechnet." : "Noch nicht mit der Norm geprüft. Die Werte stammen aus frei zugänglichen Fachquellen."} <button data-werte>Rechenwerte und Quellen</button></div>
    <div class="cr-tabs" role="tablist">${Object.entries(GEWERK).map(([k, t]) => { const n = e ? e[k].meldungen.filter((m) => m.stufe === "fehler").length : 0; return `<button role="tab" data-tab="${k}" aria-selected="${k === Z.tab}">${t}${n ? `<i title="${n} Fehler">${n}</i>` : ""}</button>`; }).join("")}</div>
    <div class="cr-inhalt">${x ? inhalt(x) : `<ul class="cr-m"><li class="fehler">${esc(Z.fehler)}</li></ul>`}</div>
    <div class="cr-fuss"><button class="btn haupt" data-eintragen ${x && anzahl(x) ? "" : "disabled"}>${Z.tab === "fbh" ? "Berechnen und am Raum eintragen" : "Berechnen und Dimensionen eintragen"}</button></div>`;
  Z.el.querySelector(".cr-inhalt").scrollTop = oben;
  binden();
}
const anzahl = (x) => (Z.tab === "fbh" ? x.raeume.filter((r) => r.lh).length : x.netze.reduce((s, [, g]) => s + Object.keys(g).length, 0));
const meldung1 = (m) => `${m.name ? `<b>${esc(m.name)}:</b> ` : ""}${esc(m.text)}${m.el ? ` <button class="cr-link" data-zeig="${esc(m.el)}">Zeigen</button>` : ""}`;
// Dieselbe Meldung an vielen Stellen (z. B. fehlende Zirkulation an jeder Zapfstelle) steht einmal da und lässt sich aufklappen
export function gruppiert(l) {
  const g = new Map();
  for (const m of l) { const k = m.stufe + "|" + m.text.replace(/^[^:]*: /, "").replace(/\d+([.,]\d+)?/g, "#"); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
  return [...g.values()].flatMap((x) => (x.length > 2 ? [x] : x.map((m) => [m]))).sort((a, b) => "fwi".indexOf(a[0].stufe[0]) - "fwi".indexOf(b[0].stufe[0]));
}
const meldungen = (l) => (l.length ? `<ul class="cr-m">${gruppiert(l).map((g) => `<li class="${g[0].stufe}">${g.length > 1 ? `<details><summary><b>An ${g.length} Stellen</b>, zum Beispiel ${meldung1(g[0])}</summary><ul class="cr-viele">${g.slice(1).map((m) => `<li>${meldung1(m)}</li>`).join("")}</ul></details>` : meldung1(g[0])}</li>`).join("")}</ul>` : "");
const summe = (l) => `<div class="cr-summe">${l.map(([t, w, u]) => `<div><span>${esc(t)}</span><b>${esc(w)}</b>${u ? `<span>${esc(u)}</span>` : ""}</div>`).join("")}</div>`;

const ART = { einzelanschluss: "Einzelanschluss", sammelanschluss: "Sammelanschluss", fallstrang: "Fallleitung", grundleitung: "Sammel-/Grundleitung", lueftung: "Entlüftung" };
function teilstrecken(x) {
  const p = Z.cad.projekt, zeilen = [];
  for (const [n, erg] of x.netze) for (const k of n.kanten) {
    const r = erg[k.id]; if (!r) continue;
    const e = elem(p, k.el), kn = n.knoten.find((q) => q.id === k.von), kn2 = n.knoten.find((q) => q.id === k.nach);
    const ziel = [kn, kn2].flatMap((q) => q.an).map((a) => elem(p, a.el)).find((y) => y && y.typ === "gegenstand"), g = geschoss(p, e.geschoss) || {};
    const medium = { twk: "Kalt", tww: "Warm", twz: "Zirkulation", rw: "Regenwasser", hvl: "Vorlauf", hrl: "Rücklauf" }[k.medium] || (r.regen > 0 && r.summeDu > 0 ? "Mischwasser" : ART[r.art]) || "";
    const menge = r.durchfluss == null ? "" : Z.tab === "heizung" || k.medium === "twz" ? `${kz(r.durchfluss, 0)} l/h` : `${kz(r.durchfluss)} l/s`;
    const s = e.id + "|" + (k.s0 ?? "s") + "|" + k.medium;
    zeilen.push(`<details class="cr-t" data-t="${esc(s)}" ${Z.auf.has(s) ? "open" : ""}><summary><span class="n">${esc([medium, k.strang ? "Strang " + k.strang : ziel ? "zu " + (ziel.name || (KATALOG[ziel.art] || {}).name) : ""].filter(Boolean).join(" · "))}<span class="m">${esc(g.kurz || "")} · ${kz(k.laenge, 1)} m${menge ? " · " + menge : ""}${r.geschwindigkeit ? ` · ${kz(r.geschwindigkeit)} m/s` : ""}</span></span><span class="d ${r.warnung ? "w" : ""}">${r.warnung ? "⚠ " : ""}${esc(r.text)}</span></summary>
      <ol>${r.rechenweg.map((w) => `<li>${esc(w)}</li>`).join("")}${r.warnung ? `<li><b>${esc(r.warnung)}</b></li>` : ""}</ol><button class="cr-link" data-zeig="${esc(e.id)}">In der Zeichnung zeigen</button></details>`);
  }
  return zeilen.length ? `<h3>Teilstrecken (${zeilen.length})</h3>${zeilen.join("")}` : "";
}
const vorgabe = (e, f) => (KATALOG[e.art] || {}).werte?.[f] ?? (Z.W.gegenstaende[e.art] || {})[f] ?? ((LEER[f] || []).includes(e.art) ? 0 : null);
// Felder ohne Vorgabewert: leer anzeigen, bis jemand etwas einträgt
const LEER = { flaeche: Object.keys(KATALOG).filter((a) => KATALOG[a].regen), leistung: ["speicher", ...HEIZKOERPER], inhalt: ["speicher", "pufferspeicher", "waermeerzeuger", "waermepumpe"], liter: ["hz_mag", "tw_mag"] };
const DRUCK = { heizung: [["2.5", "2,5 bar"], ["3", "3 bar"], ["4", "4 bar"], ["6", "6 bar"]], trinkwasser: [["6", "6 bar"], ["8", "8 bar"], ["10", "10 bar"]] };
const weg = (id, l) => (l.length ? `<details class="cr-t" data-t="${esc(id)}" ${Z.auf.has(id) ? "open" : ""}><summary><span class="n m">Rechenweg</span></summary><ol>${l.map((w) => `<li>${esc(w)}</li>`).join("")}</ol></details>` : "");
// Größe des Warmwasserspeichers: Vorschlag, Angaben je Wohnung, übernehmen
function speicher(x, E) {
  const S = x.speicher; if (!S) return "";
  const p = Z.cad.projekt, da = S.ids.map((id) => zahl((elem(p, id).werte || {}).inhalt) || 0), gleich = S.liter && da.every((l) => l === S.liter), je = S.ids.length > 1 ? "je Speicher" : "";
  return `<h3>Größe des Warmwasserspeichers</h3>${S.liter ? summe([["Vorschlag", kz(S.liter, 0) + " l", je], ["Bedarfskennzahl N", kz(S.n, 1), `Leistungskennzahl im Datenblatt mindestens ${kz(Math.ceil(S.noetig * 10 - 1e-6) / 10, 1)}${je ? " je Speicher" : ""}`], ["Eingetragen", da.every((l) => l > 0) ? da.map((l) => kz(l, 0) + " l").join(", ") : "noch nichts"]]) : ""}
    ${S.liter ? `<p style="margin:8px 0"><button class="btn klein" data-speicher ${gleich ? "disabled" : ""}>${gleich ? "Vorschlag ist eingetragen" : `${kz(S.liter, 0)} l übernehmen`}</button></p>` : ""}${meldungen(S.meldungen)}
    ${E.nutzung === "wohnen" ? `<div class="cr-gitter">${feld("Warmwasser im Speicher in °C", 'data-e="tw_temp"', E.tw_temp, Z.W.speicher.temp)}</div>` : ""}
    ${S.wohnungen.length ? `<table class="cr-tab"><tr><th>Wohnung</th><th>Personen</th><th>Bad</th></tr>${S.wohnungen.map((w) => { const e = (E.wohnungen || {})[w.id] || {}; return `<tr><td>${esc(w.name)} <span class="meta">${w.raeume} Zimmer</span></td><td><input data-wohnung="${esc(w.id)}|personen" inputmode="decimal" aria-label="Personen, ${esc(w.name)}" value="${esc(e.personen == null ? "" : kz(e.personen, 1))}" placeholder="${kz(w.vorgabe, 1)}"></td><td style="width:270px"><select data-wohnung="${esc(w.id)}|bad" aria-label="Bad, ${esc(w.name)}">${[["", `wie gezeichnet (${w.gezeichnet ? BAD[w.gezeichnet] : "nichts, also Badewanne"})`], ...Object.entries(BAD)].map(([v, t]) => `<option value="${v}" ${v === (e.bad || "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></td></tr>`; }).join("")}</table>
    <p class="meta">Leeres Feld = übliche Belegung nach Zimmerzahl. Küche, Bad und Flur zählen nicht als Zimmer. Bei Wanne und Dusche zählt nur die Wanne.</p>` : ""}${weg("speicher", S.rechenweg)}`;
}
// Kette vom Wärmeerzeuger bis zu den Heizflächen: Bild und jedes Glied in einem Satz
function schema() {
  const A = anlage(Z.cad.projekt); if (!A) return "";
  return `<h3>Anlagenschema</h3>${heizschemaSvg(A)}<ul class="cr-m" style="margin-top:8px">${kettenText(A).map((x) => `<li class="${x.ok === false ? "warnung" : ""}">${x.ok ? "✓" : x.ok === null ? "•" : "⚠"} ${esc(x.text)}</li>`).join("")}</ul><p class="meta">Das Bild entsteht aus der Zeichnung. Gestrichelt ist, was fehlt oder nicht verbunden ist.${A.mehr ? " Bei mehreren Geräten zeigt es das erste." : ""}</p>`;
}
// Größe und Anschlussart des Pufferspeichers
function puffer(x, E) {
  const S = x.puffer, P = Z.W.puffer; if (!S) return "";
  const p = Z.cad.projekt, da = S.ids.map((id) => zahl((elem(p, id).werte || {}).inhalt) || 0), gleich = S.liter && da.every((l) => l === S.liter), je = S.ids.length > 1 ? "je Speicher" : "", art = (elem(p, S.ids[0]).werte || {}).anschlussart || "trenn";
  return `<h3>Pufferspeicher</h3>${S.liter ? summe([["Vorschlag", kz(S.liter, 0) + " l", je || `nötig ${kz(S.noetig, 0)} l`], ["Leistung", kz(S.kw, 1) + " kW"], ["Eingetragen", da.every((l) => l > 0) ? da.map((l) => kz(l, 0) + " l").join(", ") : "noch nichts"]]) : ""}
    ${S.liter ? `<p style="margin:8px 0"><button class="btn klein" data-puffer ${gleich ? "disabled" : ""}>${gleich ? "Vorschlag ist eingetragen" : `${kz(S.liter, 0)} l übernehmen`}</button></p>` : ""}${meldungen(S.meldungen)}
    <div class="cr-gitter">${wahl("Anschlussart", "data-pufferart", Object.entries(ANSCHLUSSARTEN), art)}${feld("Liter je kW", 'data-e="puffer_liter_kw"', E.puffer_liter_kw, P.liter_kw)}${feld("Sperrzeit des Stromversorgers in Stunden", 'data-e="puffer_sperrzeit"', E.puffer_sperrzeit, P.sperrzeit)}</div>
    <p class="meta">20 l je kW sind ein ungeprüfter Faustwert aus einer Fachzeitschrift. Es gilt, was der Hersteller der Wärmepumpe verlangt. Der Reihenspeicher passt am besten zu reiner Fußbodenheizung. Nach dem Wechsel der Anschlussart die Heizung neu verlegen.</p>${weg("puffer", S.rechenweg)}`;
}
// Wärmedehnung: längste gerade Strecke je Rohrart. Die Meldungen stehen oben
function dehnung(x, E) {
  const D = x.dehnung, W = Z.W.dehnung; if (!D || !D.zeilen.length) return "";
  return `<h3>Wärmedehnung</h3><table class="cr-tab"><tr><th>Rohr</th><th>Längste gerade Strecke</th><th>wird länger um</th></tr>${D.zeilen.map((z) => `<tr><td>${esc(z.name)} <span class="meta">${esc(z.rohr)}, ${kz(z.temp, 0)} °C</span> <button class="cr-link" data-zeig="${esc(z.el)}">Zeigen</button></td><td>${kz(z.laenge, 1)} m</td><td>${z.zuLang ? "⚠ " : ""}${kz(z.mm, 1)} mm</td></tr>`).join("")}</table>
    <div class="cr-gitter" style="margin-top:8px">${feld("Temperatur beim Einbau in °C", 'data-e="dehn_einbau"', E.dehn_einbau, W.einbau)}${feld("Ausgleich nötig ab gerader Strecke in m", 'data-e="dehn_grenze"', E.dehn_grenze, W.grenze)}</div>
    <p class="meta">Ein gezeichneter Dehnungsbogen mit genug langen Schenkeln unterbricht die gerade Strecke, dann verschwindet die Meldung. Kleine Versätze zählen nicht als Ausgleich.</p>${weg("dehnung|" + Z.tab, D.zeilen[0].rechenweg)}`;
}
// Ausdehnungsgefäß: Ergebnis, Meldungen, Rechenweg und die Angaben dazu
function gefaess(x, E) {
  const G = x.gefaess, hz = Z.tab === "heizung", A = Z.W.ausdehnung[Z.tab]; if (!G) return "";
  const ventil = (f) => { const v = String(E[f] ?? A.ventil), l = DRUCK[Z.tab]; return wahl("Sicherheitsventil", `data-zahl data-e="${f}"`, l.some(([k]) => k === v) ? l : [...l, [v, kz(v) + " bar"]], v); };
  return `<h3>Ausdehnungsgefäß${hz ? "" : " am Warmwasserspeicher"}</h3>${G.liter ? summe([["Gefäß", kz(G.liter, 0) + " l", G.hand ? "von Hand eingetragen" : `nötig ${kz(G.noetig, 1)} l`], ["Vordruck", kz(G.vordruck, 1) + " bar"], [hz ? "Fülldruck kalt, mindestens" : "Ruhedruck", kz(G.fuelldruck, 1) + " bar"], [hz ? "Wasser in der Anlage" : "Speicher", kz(G.inhalt, 0) + " l"]]) : ""}${meldungen(G.meldungen)}
    <div class="cr-gitter">${hz ? feld("Höchste Wassertemperatur in °C", 'data-e="gefaess_temp"', E.gefaess_temp, Math.max(x.vorlauf, A.temp_min)) + ventil("gefaess_ventil") : feld("Ruhedruck hinter dem Druckminderer in bar", 'data-e="tw_ruhedruck"', E.tw_ruhedruck, A.ruhedruck) + ventil("tw_ventil")}</div>
    ${weg("gefaess|" + Z.tab, G.rechenweg)}
    ${gegenstaende([["inhalt", "Inhalt l"], ["liter", "Gefäß l"]], "", hz ? "Inhalt: Wasser im Gerät, steht im Datenblatt. Gefäß: Leeres Feld = berechnete Größe." : "Leeres Feld am Gefäß = berechnete Größe.", hz ? ["pufferspeicher", "waermeerzeuger", "waermepumpe", "hz_mag"] : ["speicher", "tw_mag"])}`;
}
function gegenstaende(felder, titel = "Werte je Gegenstand", hinweis = "Leeres Feld = Vorgabewert. Eigene Werte gelten nur für diesen Gegenstand.", arten = null) {
  const p = Z.cad.projekt, l = p.elemente.filter((e) => e.typ === "gegenstand" && (!arten || arten.includes(e.art)) && felder.some(([f]) => (e.werte || {})[f] > 0 || vorgabe(e, f) != null));
  if (!l.length) return "";
  return `${titel ? `<h3>${titel}</h3>` : ""}<table class="cr-tab"><tr><th>Gegenstand</th>${felder.map(([, t]) => `<th>${t}</th>`).join("")}</tr>${l.map((e) => { const r = raumBei(p, e.geschoss, e.p); return `<tr><td>${esc(e.name || (KATALOG[e.art] || {}).name || "Gegenstand")}${r ? ` <span class="meta">${esc(r.name)}</span>` : ""}</td>${felder.map(([f, t]) => `<td>${vorgabe(e, f) == null && !(e.werte || {})[f] ? "" : `<input data-wert="${esc(e.id)}|${f}" inputmode="decimal" aria-label="${esc((KATALOG[e.art] || {}).name + " " + t)}" value="${esc(LEER[f] ? (e.werte || {})[f] || "" : kz(wertVon(e, f, Z.W)))}">`}</td>`).join("")}</tr>`; }).join("")}</table><p class="meta">${hinweis}</p>`;
}
const HF_WAHL = [["", "noch offen"], ["fbh", "Fußbodenheizung"], ["heizkoerper", "Heizkörper"]];
// Steht im Reiter „Heizung“ vor den Räumen
const abstandDraussen = () => (Z.tab === "heizung" ? gegenstaende([["schutzabstand", "Abstand m"]], "Abstand zu Fenstern, Türen und Lichtschächten", "Nur für die Wärmepumpe draußen. Den Schutzbereich legt der Hersteller fest, 1 m ist eine ungeprüfte Vorgabe. Steht sie zu dicht, melden es die Prüfung in 3D und die Prüfliste von „Ganzes Haus“.") : "");
function raumliste() {
  const p = Z.cad.projekt, l = p.elemente.filter((e) => e.typ === "raum");
  if (!l.length) return `${abstandDraussen()}<h3>Räume</h3><p class="meta">Noch keine Räume. Sie entstehen beim Einlesen des Grundrisses oder mit dem Werkzeug „Raum“.</p>`;
  return `${abstandDraussen()}<h3>Räume</h3>${Z.cad.buero ? "" : `<p style="margin:0 0 8px"><button class="btn klein" data-heizlast>Heizlast aus Projekt übernehmen</button></p>`}${l.map((r) => {
    const h = r.heizflaeche || {}, f = Z.erg.fbh.raeume.find((x) => x.id === r.id), hk = Z.erg.heizung.koerper.filter((k) => k.raum === r.name && raumBei(p, elem(p, k.el).geschoss, elem(p, k.el).p) === r), g = geschoss(p, r.geschoss) || {}, at = (n) => `data-raum="${esc(r.id)}|${n}"`;
    let t = "";
    if (f && f.lh) t += `<p>${f.ok ? "✓" : "⚠"} <b>Abstand ${kz(f.abstand / 10, 0)} cm, ${f.kreise} ${f.kreise === 1 ? "Heizkreis" : "Heizkreise"} zu ${kz(f.laenge_kreis, 0)} m</b><br>${kz(f.q_ist, 0)} W/m² bei ${kz(f.vorlauf, 0)}/${kz(f.ruecklauf, 0)} °C, je Kreis ${kz(f.lmin_kreis, 1)} l/min und ${kz(f.dp, 0)} mbar, Boden im Mittel ${kz(f.oberflaeche, 1)} °C${f.rest > 0.5 ? `<br>Es fehlen ${kz(f.rest, 0)} W` : ""}</p><details class="cr-t" data-t="fbh|${esc(r.id)}" ${Z.auf.has("fbh|" + r.id) ? "open" : ""}><summary><span class="n m">Rechenweg</span></summary><ol>${f.rechenweg.map((w) => `<li>${esc(w)}</li>`).join("")}</ol></details>`;
    for (const k of hk) t += `<p>${k.ok === false ? "⚠" : k.ok ? "✓" : "•"} Heizkörper: ${kz(k.phi, 0)} W gebraucht${k.kann != null ? `, schafft ${kz(k.kann, 0)} W bei ${kz(Z.erg.heizung.vorlauf, 0)}/${kz(Z.erg.heizung.vorlauf - Z.erg.heizung.spreizung, 0)} °C` : ", Leistung nicht geprüft (Typ fehlt)"}${k.vorschlag ? `. Vorschlag: ${esc(k.vorschlag)}` : ""}${k.hand && zahl(r.heizlast) != null ? `<br>Die ${kz(k.phi, 0)} W sind am Heizkörper fest eingetragen. <button class="cr-link" data-frei="${esc(k.el)}">Heizlast des Raums verwenden</button>` : ""}</p>`;
    if (h.art === "heizkoerper" && !hk.length) t += `<p>⚠ Noch kein Heizkörper in diesem Raum gesetzt.</p>`;
    return `<div class="cr-raum"><b><span>${esc(r.name || "Raum")} <span class="meta">${esc(g.kurz || "")} · ${kz(flaeche(r.umriss), 1)} m²</span></span><button class="cr-link" data-zeig="${esc(r.id)}">Zeigen</button></b><div class="cr-gitter">
      ${feld("Heizlast in W", at("heizlast"), r.heizlast)}${feld("Raumtemperatur in °C", at("temperatur"), r.temperatur, raumTemperatur(r))}
      ${wahl("Heizfläche", at("art"), HF_WAHL, h.art)}${h.art === "fbh" ? wahl("Bodenbelag", at("belag"), BELAG.some(([v]) => v === String(h.belag ?? "")) ? BELAG : [...BELAG, [String(h.belag), kz(h.belag) + " m²K/W"]], h.belag) : ""}
      ${h.art === "fbh" ? feld("Verlegbare Fläche in m²", at("flaeche"), h.flaeche, Math.round(flaeche(r.umriss) * Z.W.fbh.belegt * 10) / 10) + wahl("Verlegeabstand", at("abstand"), [["", "automatisch"], ...[...new Set([...Z.W.fbh.abstaende, ...(h.abstand ? [Number(h.abstand)] : [])])].map((a) => [a, a / 10 + " cm"])], h.abstand) + wahl("Unter dem Raum", at("unten"), [["", `automatisch (${UNTEN[lageUnten(p, r).unten]})`], ...Object.entries(UNTEN)], h.unten) + feld("Dämmung unter dem Rohr in m²K/W", at("daemmung"), h.daemmung, (Z.W.fbh.unten[lageUnten(p, r).unten] || Z.W.fbh).daemmung) : ""}</div>${t}</div>`; }).join("")}`;
}

function inhalt(x) {
  const E = einstellung(Z.cad.projekt), W = Z.W, nutz = (n) => wahl("Nutzung", 'data-e="nutzung"', Object.entries(NUTZUNG).filter(([k]) => n[k] != null || k === "wohnen"), n[E.nutzung] != null ? E.nutzung : "wohnen");
  const regen = Z.cad.projekt.elemente.some((e) => e.typ === "gegenstand" && (KATALOG[e.art] || {}).regen), zp = x.zirkulation && x.zirkulation.pumpe;
  if (Z.tab === "abwasser") return `<div class="cr-gitter">${nutz(W.abwasser.k)}${wahl("Rohr", 'data-e="rohr_aw"', rohrWahl("abwasser"), rohrVorgabe(Z.cad.projekt, "abwasser", W))}${regen ? feld("Regenspende in l/(s·ha)", 'data-e="regen_r"', E.regen_r, W.regen.r) + feld("Jahrhundertregen in l/(s·ha), für den Notüberlauf", 'data-e="regen_r_not"', E.regen_r_not, W.regen.r_not) : ""}</div>${eigeneRohre("abwasser")}${meldungenOben(x)}${x.regen ? summe([["Regenfläche", kz(x.regen.flaeche, 0) + " m²"], ["Regenwasser", kz(x.regen.q, 1) + " l/s"], ...(x.regen.not != null ? [["Notüberlauf Dach", kz(x.regen.not, 1) + " l/s"]] : [])]) : ""}${teilstrecken(x)}${regen ? gegenstaende([["flaeche", "Fläche m²"], ["c", "Beiwert"]], "Regenflächen", "Beiwert = Anteil des Regens, der abläuft: Dach und Asphalt 1,0 · Kiesdach 0,8 · Pflaster 0,7 bis 0,9 · Gründach 0,2 bis 0,5.") : ""}${gegenstaende([["du", "Abfluss l/s"]])}`;
  if (Z.tab === "trinkwasser") return `<div class="cr-gitter">${nutz(W.trinkwasser.spitze)}${feld("Mindestdruck am Hausanschluss in bar", 'data-e="versorgungsdruck"', E.versorgungsdruck, W.trinkwasser.versorgungsdruck)}${wahl("Rohr", 'data-e="rohr_tw"', rohrWahl("trinkwasser"), rohrVorgabe(Z.cad.projekt, "trinkwasser", W))}</div>${eigeneRohre("trinkwasser")}
    ${meldungenOben(x)}${x.kritisch ? summe([["Ungünstigste Stelle", x.kritisch.name || "–", x.kritisch.art === "warm" ? "Warmwasser" : "Kaltwasser"], ["Druck dort", kz(x.kritisch.druck, 1) + " bar", `nötig ${kz(x.kritisch.noetig, 1)} bar`], ["Weg", `${kz(x.kritisch.hoehe, 1)} bar Höhe`, `${kz(x.kritisch.dp_rohr, 1)} bar Rohre, ${kz(x.dp_fest + x.kritisch.geraet, 1)} bar Geräte`]]) : ""}${x.kritisch && E.versorgungsdruck == null ? `<p class="meta">Der Versorgungsdruck von ${kz(x.versorgungsdruck, 1)} bar ist angenommen. Bitte beim Wasserversorger erfragen.</p>` : ""}
    ${zp ? summe([["Zirkulationspumpe", `${kz(zp.lh, 0)} l/h, ${kz(zp.meter, 1)} m`, kz(zp.mbar, 0) + " mbar"], ["Wärmeverlust im Umlauf", kz(x.zirkulation.verlust, 0) + " W"]]) : ""}${speicher(x, E)}${gefaess(x, E)}${dehnung(x, E)}${teilstrecken(x)}${gegenstaende([["vr_k", "Kalt l/s"], ["vr_w", "Warm l/s"]])}`;
  if (Z.tab === "heizung") return `<div class="cr-gitter">${feld("Vorlauf in °C", 'data-e="vorlauf"', E.vorlauf, W.heizung.vorlauf)}${feld("Spreizung in K", 'data-e="spreizung"', E.spreizung, W.heizung.spreizung)}${wahl("Rohr", 'data-e="rohr_hz"', rohrWahl("heizung"), rohrVorgabe(Z.cad.projekt, "heizung", W))}</div>${eigeneRohre("heizung")}
    ${meldungenOben(x)}${schema()}${x.pumpen.length ? summe(x.pumpen.map((q) => ["Pumpe ab " + q.ab, `${kz(q.lh, 0)} l/h, ${kz(q.meter, 1)} m`, `${kz(q.mbar, 0)} mbar, ungünstigste Heizfläche: ${q.kritisch}`])) : ""}
    ${x.abnehmer.length ? `<h3>Abgleich</h3><table class="cr-tab"><tr><th>Heizfläche</th><th>l/h</th><th>Ventil mbar</th><th>kv m³/h</th></tr>${x.abnehmer.map((a) => `<tr><td>${esc(a.name)}</td><td>${kz(a.lh, 0)}</td><td>${kz(a.dp_ventil, 0)}</td><td>${kz(a.kv, 3)}</td></tr>`).join("")}</table>` : ""}${puffer(x, E)}${gefaess(x, E)}${dehnung(x, E)}${teilstrecken(x)}${gegenstaende([["leistung", "Leistung W"]], "Leistung je Gerät", "Speicher: Ladeleistung. Heizkörper: Leeres Feld = Heizlast des Raums, sonst gilt der eingetragene Wert.")}${raumliste()}`;
  return `<div class="cr-gitter">${feld("Vorlauf in °C", 'data-e="fbh_vorlauf"', E.fbh_vorlauf, W.fbh.vorlauf)}${wahl("Rohr", 'data-e="fbh_rohr"', rohrWahl("fbh"), E.fbh_rohr || W.fbh.rohr)}</div>${meldungenOben(x)}
    ${x.kreise ? summe([["Heizkreise", String(x.kreise)], ["Rohr", kz(x.rohr_m, 0) + " m"], ["Wasser", kz(x.lh, 0) + " l/h"]]) : ""}${raumliste()}
    <p class="meta">Die Wärmeabgabe wird aus der Wärmeleitung im Estrich gerechnet und liegt 0 bis 10 % unter den Tabellen von Uponor und TECE.</p>`;
}
const meldungenOben = (x) => `<div style="margin-top:12px">${meldungen(x.meldungen)}</div>`;

function binden() {
  const q = (s, f) => Z.el.querySelectorAll(s).forEach(f);
  Z.el.querySelector(".cr-zu").onclick = schliessen;
  Z.el.querySelector("[data-werte]").onclick = werteDialog;
  q("[data-tab]", (b) => b.onclick = () => { Z.tab = b.dataset.tab; zeichnen(); });
  q("[data-zeig]", (b) => b.onclick = (ev) => { ev.preventDefault(); Z.cad.zeigen([b.dataset.zeig]); });
  q("details[data-t]", (d) => d.ontoggle = () => { d.open ? Z.auf.add(d.dataset.t) : Z.auf.delete(d.dataset.t); });
  const pruefe = (i, min = 0, max = Infinity) => { const v = lies(i); if (v === undefined || (v != null && (v < min || v > max))) { sag(max < Infinity ? `Bitte eine Zahl von ${min} bis ${max} eintragen.` : "Bitte eine Zahl eintragen, zum Beispiel 0,15."); rechnen(); return undefined; } return v; };
  const GRENZE = { vorlauf: [20, 90], spreizung: [1, 40], fbh_vorlauf: [20, 60], versorgungsdruck: [0.5, 16], gefaess_temp: [30, 100], tw_ruhedruck: [1, 10], tw_temp: [45, 80], puffer_liter_kw: [1, 200], puffer_sperrzeit: [0, 12], dehn_einbau: [0, 40], dehn_grenze: [2, 100], regen_r: [50, 1500], regen_r_not: [50, 2000] };
  q("[data-e]", (i) => i.onchange = () => { const f = i.dataset.e; const rohr = { rohr_aw: "abwasser", rohr_tw: "trinkwasser", rohr_hz: "heizung" }[f]; if (rohr) return aendern("Rohrart", (p) => { if (rohrIds(rohr).includes(i.value)) rohrVorgabeSetzen(p, rohr, i.value); else p.einstellungen = { ...p.einstellungen, berechnung: { ...(p.einstellungen || {}).berechnung, [f]: i.value } }; }); if (i.tagName === "SELECT") return setze(f, "zahl" in i.dataset ? Number(i.value) : i.value); const v = pruefe(i, ...GRENZE[f]); if (v !== undefined) setze(f, v); });
  q("[data-wert]", (i) => i.onchange = () => {
    const [id, f] = i.dataset.wert.split("|"), v = pruefe(i, 0, LEER[f] ? 100000 : f === "c" ? 1 : 50); if (v === undefined) return;
    aendern("Wert am Gegenstand", (p) => { const e = elem(p, id), kat = (KATALOG[e.art] || {}).werte || {}; e.werte = { ...e.werte, [f]: v ?? kat[f] ?? null }; });
  });
  q("[data-wohnung]", (i) => i.onchange = () => {
    const [id, f] = i.dataset.wohnung.split("|"), v = i.tagName === "SELECT" ? i.value || null : pruefe(i, 0, 30); if (v === undefined) return;
    aendern("Angaben zur Wohnung", (p) => { p.einstellungen = p.einstellungen || {}; const b = p.einstellungen.berechnung || {}, l = b.wohnungen || {}; p.einstellungen.berechnung = { ...b, wohnungen: { ...l, [id]: { ...(l[id] || {}), [f]: v } } }; });
  });
  q("[data-speicher]", (b) => b.onclick = async () => { const { liter, ids } = Z.erg.trinkwasser.speicher; if (await aendern("Speichergröße übernommen", (p) => { for (const id of ids) { const e = elem(p, id); if (e) e.werte = { ...e.werte, inhalt: liter }; } })) sag(`${kz(liter, 0)} l am Speicher eingetragen. Das Ausdehnungsgefäß ist damit gerechnet.`); });
  q("[data-puffer]", (b) => b.onclick = async () => { const { liter, ids } = Z.erg.heizung.puffer; if (await aendern("Puffergröße übernommen", (p) => { for (const id of ids) { const e = elem(p, id); if (e) e.werte = { ...e.werte, inhalt: liter }; } })) sag(`${kz(liter, 0)} l am Pufferspeicher eingetragen. Das Ausdehnungsgefäß ist damit gerechnet.`); });
  q("[data-pufferart]", (i) => i.onchange = async () => { const { ids } = Z.erg.heizung.puffer, v = i.value; if (await aendern("Anschlussart des Pufferspeichers", (p) => { for (const id of ids) { const e = elem(p, id); if (e) e.werte = { ...e.werte, anschlussart: v }; } })) sag("Anschlussart geändert. Verlege die Heizung jetzt neu, damit die Leitungen dazu passen."); });
  q("[data-raum]", (i) => i.onchange = () => {
    const [id, f] = i.dataset.raum.split("|"), auswahl = i.tagName === "SELECT";
    const v = auswahl ? (f === "art" ? i.value : f === "unten" ? i.value || null : i.value === "" ? null : Number(i.value)) : pruefe(i, 0, f === "temperatur" ? 40 : 100000); if (v === undefined) return;
    aendern("Raum für Heizung", (p) => { const r = elem(p, id); if (f === "heizlast" || f === "temperatur") r[f] = v; else r.heizflaeche = { ...(r.heizflaeche || {}), [f]: v }; });
  });
  q("[data-frei]", (b) => b.onclick = () => aendern("Heizkörper nach Heizlast des Raums", (p) => { const e = elem(p, b.dataset.frei); e.werte = { ...e.werte, leistung: null }; }));
  const hl = Z.el.querySelector("[data-heizlast]"); if (hl) hl.onclick = heizlastDialog;
  Z.el.querySelector("[data-eintragen]").onclick = async () => {
    rechnen(); if (!Z.erg) return;
    const tab = Z.tab;
    // Rechnet auf dem Projekt, das gerade geändert wird: In FreeCAD kann inzwischen weitergezeichnet worden sein
    const a = await aendern(GEWERK[tab] + " berechnet", (p) => eintragen(p, berechne(p, { werte: Z.W, hf: Z.hf }), [tab])); if (!a || !Z.erg) return;
    const n = a.wert, fehler = Z.erg[tab].meldungen.filter((m) => m.stufe === "fehler").length;
    sag(`${n} ${tab === "fbh" ? (n === 1 ? "Raum" : "Räume") : n === 1 ? "Teilstrecke" : "Teilstrecken"} eingetragen${fehler ? `, ${fehler} ${fehler === 1 ? "Fehler ist" : "Fehler sind"} noch offen` : ""}.`);
  };
}

// --- Heizlast übernehmen ----------------------------------------------------------
// In FreeCAD fragt die Erweiterung den Auftragsmanager (cad.holen), im Browser geht es direkt
const holen = async (pfad, methode = "GET", daten) => {
  if (Z.cad.holen) return Z.cad.holen(pfad, methode, daten);
  const r = await fetch("/api" + pfad, { method: methode, credentials: "same-origin", headers: daten ? { "content-type": "application/json" } : {}, body: daten ? JSON.stringify(daten) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.fehler || "Fehler " + r.status); return j;
};
async function heizlastDialog() {
  let liste; try { liste = (await holen("/heizlast")).projekte || []; } catch (e) { return sag("Heizlast-Projekte nicht geladen: " + e.message); }
  if (!liste.length) return sag("Es gibt noch kein Heizlast-Projekt. Die Werte lassen sich auch von Hand eintragen.");
  Z.cad.dialog(`<h2>Heizlast übernehmen</h2><p class="meta">Räume werden über ihren Namen und das Geschoss zugeordnet.</p><label>Heizlast-Projekt<select id="cr-hl" style="width:100%;min-height:42px">${liste.map((x) => `<option value="${esc(x.id)}">${esc([x.name, x.kunde].filter(Boolean).join(" · "))}</option>`).join("")}</select></label><div id="cr-vor" style="margin:12px 0"></div><div class="knoepfe"><button class="btn haupt" id="cr-ok" disabled>Übernehmen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const w = hg.querySelector("#cr-hl"), vor = hg.querySelector("#cr-vor"), ok = hg.querySelector("#cr-ok"); let z = null, nr = 0;
    const zu = hg.querySelector("#zu"); if (zu) zu.onclick = () => hg.remove();
    const laden = async () => {
      const mein = ++nr; ok.disabled = true; vor.textContent = "Lade …";
      try {
        const h = await holen("/heizlast/" + encodeURIComponent(w.value)); if (mein !== nr) return;
        const { raeume: r, luecken } = heizlastLesen(h.ergebnis);
        if (!r.length) { vor.textContent = "Dieses Projekt ist noch nicht gerechnet. Bitte zuerst im Reiter Heizlast rechnen."; return; }
        const alle = raeumeZuordnen(Z.cad.projekt, r); z = { ...alle, zu: alle.zu.filter((x) => !x.quelle.gesperrt) }; ok.disabled = !z.zu.length;
        vor.innerHTML = (luecken.length ? `<ul class="cr-m"><li class="fehler"><b>Die Heizlast ist unvollständig${z.zu.length ? "" : ", deshalb wird nichts übernommen"}.</b> Die Werte wären viel zu klein.<br>${luecken.map(esc).join("<br>")}<br>Bitte im Auftragsmanager unter „Heizlast“ ergänzen und neu rechnen.</li></ul>` : "")
          + (alle.zu.length ? `<table class="cr-tab">${alle.zu.map((x) => `<tr><td>${esc(x.raum.name)}</td><td style="width:auto">${x.quelle.gesperrt ? "unvollständig, wird nicht übernommen" : `${kz(x.quelle.heizlast, 0)} W bei ${kz(x.quelle.temperatur, 0)} °C`}</td></tr>`).join("")}</table>` : "<p>Kein Raum passt zusammen. Bitte die Räume in beiden Projekten gleich benennen.</p>")
          + (z.offen.length && alle.zu.length ? `<p class="meta">Ohne Zuordnung bleiben: ${esc(z.offen.map((x) => x.name).join(", "))}</p>` : "");
      } catch (e) { if (mein === nr) vor.textContent = "Nicht geladen: " + e.message; }
    };
    w.onchange = laden; laden();
    ok.onclick = async () => { if (!(await aendern("Heizlast übernommen", (p) => { for (const x of z.zu) { const r = elem(p, x.raum.id); r.heizlast = x.quelle.heizlast; if (x.quelle.temperatur != null) r.temperatur = x.quelle.temperatur; } }))) return; hg.remove(); sag(`Heizlast für ${z.zu.length} ${z.zu.length === 1 ? "Raum" : "Räume"} übernommen.`); };
  });
}

// --- Rechenwerte -------------------------------------------------------------------
function werteDialog() {
  Z.cad.dialog(`<h2>Rechenwerte und Quellen</h2><p>Die Startwerte sind <b>noch nicht mit der Norm geprüft</b>. Sobald du die Normen hast, kannst du hier eine eigene Werte-Datei laden. ${Z.cad.buero ? "Sie bleibt auf diesem PC." : "Sie bleibt in deiner App."}</p>
    <ul class="cr-m">${HERKUNFT.map((h) => `<li>${istGeprueft(Z.eigene, h.block) ? "✓ geprüft: " : ""}<b>${esc(h.titel)}</b><br><span class="meta">${h.quellen.map((k) => QUELLEN[k].url ? `<a href="${esc(QUELLEN[k].url)}" target="_blank" rel="noopener">${esc(QUELLEN[k].name)}</a>` : esc(QUELLEN[k].name)).join(" · ")}</span></li>`).join("")}</ul>
    <p class="meta">${Z.eigene ? "Eigene Werte-Datei ist aktiv." : "Es gelten die Startwerte."} In der Datei unter „_geprueft“ eintragen, was geprüft ist, zum Beispiel ["abwasser", "fbh"].</p><p id="cr-wf" role="alert" style="color:var(--rot)"></p>
    <div class="knoepfe" style="flex-wrap:wrap"><button class="btn" id="cr-ab">Werte-Datei herunterladen</button><button class="btn" id="cr-auf">Werte-Datei laden</button>${Z.eigene ? `<button class="btn" id="cr-weg">Zurück zu den Startwerten</button>` : ""}<button class="btn" id="zu">Schließen</button><input type="file" id="cr-datei" accept=".json,application/json" hidden></div>`, (hg) => {
    const $ = (s) => hg.querySelector(s), zu = $("#zu"); if (zu) zu.onclick = () => hg.remove();
    $("#cr-ab").onclick = async () => {
      if (Z.cad.datei) { try { await Z.cad.datei("tga-cad-rechenwerte.json", JSON.stringify({ _geprueft: [], ...werteMischen(Z.eigene) }, null, 2)); } catch (e) { $("#cr-wf").textContent = "Nicht gespeichert: " + e.message; } return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ _geprueft: [], ...werteMischen(Z.eigene) }, null, 2)], { type: "application/json" })); a.download = "tga-cad-rechenwerte.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
    $("#cr-auf").onclick = () => $("#cr-datei").click();
    const speichern = async (w) => { const t = w ? JSON.stringify(w) : ""; await holen("/einstellungen", "PUT", { cad_werte: t }); appEinst().cad_werte = t; Z.eigene = w; hg.remove(); rechnen(); };
    $("#cr-datei").onchange = async (ev) => {
      const d = ev.target.files[0]; ev.target.value = ""; if (!d) return;
      let w; try { w = JSON.parse(await d.text()); } catch { $("#cr-wf").textContent = "Die Datei ist keine gültige Werte-Datei (JSON)."; return; }
      const f = werteFehler(w); if (f.length) { $("#cr-wf").textContent = "Nicht geladen: " + f.slice(0, 5).join(" "); return; }
      try { await speichern(w); sag("Eigene Rechenwerte geladen."); } catch (e) { $("#cr-wf").textContent = "Nicht gespeichert: " + e.message; }
    };
    const weg = $("#cr-weg"); if (weg) weg.onclick = async () => { try { await speichern(null); sag("Es gelten wieder die Startwerte."); } catch (e) { $("#cr-wf").textContent = "Nicht gespeichert: " + e.message; } };
  });
}
