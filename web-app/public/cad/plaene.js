// =====================================================================
//  TGA-CAD – Fenster „Pläne“: Layouts mit Blatt und Maßstab, Beschriftungsstile
//  Hier steht nur die Bedienung. Gerechnet wird in layout.js (Blatt, PDF, Vorschau), stile.js und massstab.js.
// =====================================================================
import { istPlan } from "./durchbruchsplan.js";
import { FORMATE, PLANARTEN, SEITEN, aufteilen, auswege, freierName, layoutDxf, layoutSeite, layoutsPdf, neuesLayout, planNummer, seiteSvg, stilZu } from "./layout.js";
import { massstabWechseln, stilAnwenden } from "./massstab.js";
import { geschosseSortiert, neueId } from "./modell.js";
import { EINHEITEN, MASSSTAEBE, RAUMZEILEN, stilFuer, stilLoeschen, stilPruefen, stilSpeichern, stilVon, stilVorlage, stile } from "./stile.js";
import { VORLAGEN } from "./szene.js";

const klon = (x) => JSON.parse(JSON.stringify(x)), gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const komma = (x) => String(Math.round(x * 100) / 100).replace(".", ",");
const GEWERKE = { abwasser: "Entwässerung", trinkwasser: "Trinkwasser", heizung: "Heizung" };
const opt = (l, wert) => l.map(([w, t]) => `<option value="${esc(w)}"${String(w) === String(wert ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("");
const Z = { tab: "plaene", id: "", stilId: "", entwurf: null, zoom: 1, zieht: false, aus: new Set(), plaene: {}, bilder: {}, ladefehler: "" };
let cad, W, uhr = 0, stand = new Map(), lauf = 0;
const q = (s) => W.querySelector(s), P = () => cad.projekt, layouts = () => P().layouts || [], layout = () => layouts().find((l) => l.id === Z.id) || layouts()[0] || null;
const massstabWahl = (M) => [...new Set([...MASSSTAEBE, M])].sort((a, b) => a - b).map((m) => [m, "1:" + m]).concat([["anders", "anderer …"]]);
const hinten = () => ({ plaene: Z.plaene, bilder: Z.bilder });
const melden = (e) => cad.meldung(typeof e === "string" ? e : e.message);
const aendern = (titel, fn) => { const r = cad.aendern(titel, fn); stand.clear(); return Promise.resolve(r).catch((e) => { melden("Nicht gespeichert: " + e.message); zeichnen(); }); };

export async function oeffnen(c) {
  cad = c; await new Promise((ok) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/cad/plaene.css"; l.onload = l.onerror = ok; document.head.append(l); });
  cad.seite('<div class="pl"></div>', (el) => { W = el.querySelector(".pl"); });
  W.addEventListener("click", klick); W.addEventListener("change", geaendert); W.addEventListener("input", (e) => { if (Z.tab === "stile" && e.target.name) entwurfLesen(e.target); });
  window.addEventListener("resize", groesse);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && Z.zieht) { Z.zieht = false; vorschau(); } });
  // In FreeCAD gezeichnet oder rückgängig gemacht: neu anzeigen, aber nicht mitten in einer Eingabe
  cad.bei("projekt", async () => { stand.clear(); await hintergruendeLaden(); if (W.contains(document.activeElement) && ["INPUT", "SELECT"].includes(document.activeElement.tagName) && layout()) { clearTimeout(uhr); uhr = setTimeout(vorschau, 200); } else zeichnen(); });
  zeichnen(); await hintergruendeLaden(); stand.clear(); vorschau();
}
// Hinterlegte Grundrisse stecken in der FreeCAD-Datei: Linien direkt, Bilder als JPEG fürs PDF
async function hintergruendeLaden() {
  const fehler = [];
  for (const h of P().hintergrund || []) {
    if (Z.plaene[h.id] || Z.bilder[h.id]) continue;
    try {
      const x = await cad.hintergrundLaden(h.id);
      if (h.art === "vektor") Z.plaene[h.id] = x;
      else {
        const b = new Image(); await new Promise((ok, nein) => { b.onload = ok; b.onerror = () => nein(new Error("Bild nicht lesbar")); b.src = `data:${x.typ};base64,${x.base64}`; });
        const f = Math.min(1, 6000 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * f); c.height = Math.round(b.height * f);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.globalAlpha = h.deckkraft ?? 1; g.drawImage(b, 0, 0, c.width, c.height);
        const url = c.toDataURL("image/jpeg", 0.88); Z.bilder[h.id] = { url, jpeg: Uint8Array.from(atob(url.split(",")[1]), (z) => z.charCodeAt(0)), pxB: c.width, pxH: c.height };
      }
    } catch { fehler.push(h.name || "ohne Namen"); }
  }
  Z.ladefehler = fehler.length ? `Der hinterlegte Grundriss ${fehler.map((n) => `„${n}“`).join(", ")} konnte nicht gelesen werden und fehlt auf dem Plan.` : "";
}

// --- Aufbau -----------------------------------------------------------------------
function zeichnen() {
  const oben = (q(".pl-form") || {}).scrollTop || 0, M = P().massstab;
  W.innerHTML = `<header class="pl-kopf"><div class="pl-tabs" role="tablist"><button role="tab" data-tu="tab" data-w="plaene" aria-selected="${Z.tab === "plaene"}">Pläne</button><button role="tab" data-tu="tab" data-w="stile" aria-selected="${Z.tab === "stile"}">Beschriftungsstile</button></div>
    <label title="Beschriftung und Maßketten in der Zeichnung passen sich an">Die Zeichnung steht auf<select id="zeichenM">${opt(massstabWahl(M), M)}</select></label></header><div class="pl-mitte"></div>`;
  Z.tab === "stile" ? stileSeite() : plaeneSeite();
  if (q(".pl-form")) q(".pl-form").scrollTop = oben;
}
const buehne = () => `<section class="pl-buehne"><div class="pl-hinweis" hidden></div><div class="pl-leiste"><span></span><button data-tu="zoom" data-w="-1" title="Kleiner" aria-label="Kleiner">−</button><button data-tu="zoom" data-w="0">Einpassen</button><button data-tu="zoom" data-w="1" title="Größer" aria-label="Größer">+</button></div><div class="pl-blatt" aria-label="Vorschau"></div></section>`;
const feld = (name, id, inhalt) => `<div class="f"><label for="${id}">${name}</label>${inhalt}</div>`;
const haken = (name, wert, text, an) => `<label class="h"><input type="checkbox" name="${name}" value="${wert}"${an ? " checked" : ""}>${esc(text)}</label>`;

function plaeneSeite() {
  const p = P(), l = layout(), mitte = q(".pl-mitte");
  if (!l) {
    mitte.innerHTML = `<div class="pl-leer"><h2>Noch keine Pläne</h2><p>Ein Plan zeigt ein Geschoss auf einem Blatt in einem festen Maßstab. Beschriftung und Maßketten passen sich dem Maßstab an, die Zeichnung selbst bleibt unverändert.</p>
      <div class="pl-reihe"><select id="neuM" aria-label="Maßstab">${opt(MASSSTAEBE.map((m) => [m, "1:" + m]), p.massstab)}</select><button class="haupt" data-tu="alle">${p.geschosse.length > 1 ? `Pläne für ${p.geschosse.length} Geschosse anlegen` : "Plan anlegen"}</button></div></div>`;
    return;
  }
  Z.id = l.id; const k = p.plankopf || {}, sz = stilZu(p, l), hg = (p.hintergrund || []).some((h) => h.geschoss === l.geschoss);
  mitte.innerHTML = `<nav class="pl-liste" aria-label="Pläne"><ul>${layouts().map((x) => `<li class="${x.id === l.id ? "an" : ""}" data-id="${x.id}"><input type="checkbox" class="mit"${Z.aus.has(x.id) ? "" : " checked"} aria-label="${esc(x.name)} mit ausgeben"><button data-tu="wahl" data-w="${x.id}"><b>${esc(x.name)}</b><small>…</small></button></li>`).join("")}</ul>
      <button data-tu="neu">Neuer Plan …</button><div class="pl-unten"><button class="haupt" data-tu="pdf"></button></div></nav>
    ${buehne()}
    <aside class="pl-form"><h3>Plan</h3>
      ${feld("Name", "f-name", `<input type="text" id="f-name" name="name" value="${esc(l.name)}">`)}
      ${feld("Geschoss", "f-geschoss", `<select id="f-geschoss" name="geschoss">${opt(geschosseSortiert(p).reverse().map((g) => [g.id, g.name]), l.geschoss)}</select>`)}
      ${feld("Maßstab", "f-massstab", `<select id="f-massstab" name="massstab">${opt(massstabWahl(l.massstab), l.massstab)}</select>`)}
      ${feld("Beschriftung", "f-stil", `<select id="f-stil" name="stil">${opt([["", `Automatisch (${stilFuer(p, l.massstab).stil.name})`], ...stile(p).map((s) => [s.id, s.name])], l.stil)}</select>`)}
      ${sz.passend ? "" : `<p class="leise">${sz.fest ? `„${esc(sz.stil.name)}“ ist nicht für 1:${l.massstab} gedacht.` : `Für 1:${l.massstab} gibt es noch keinen Stil. Genommen wird „${esc(sz.stil.name)}“.`}</p>${stilFuer(p, l.massstab).passend ? "" : `<button data-tu="stilNeu" data-w="${l.massstab}">Stil für 1:${l.massstab} anlegen</button>`}`}
      ${feld("Blatt", "f-format", `<select id="f-format" name="format">${opt([["auto", "Kleinstes passendes"], ...Object.entries(FORMATE).map(([f, [b, h]]) => [f, `${f} (${b} × ${h} mm)`])], l.format)}</select>`)}
      ${feld("Ausrichtung", "f-ausrichtung", `<select id="f-ausrichtung" name="ausrichtung">${opt([["", "Automatisch"], ["quer", "Querformat"], ["hoch", "Hochformat"]], l.ausrichtung)}</select>`)}
      <h3>Inhalt</h3>${haken("nurdb", "1", "Durchbruchsplan: nur Gebäude und Durchbrüche", istPlan(l.gewerke))}${istPlan(l.gewerke) ? "" : Object.entries(GEWERKE).map(([g, n]) => haken("gewerke", g, n, !l.gewerke || l.gewerke.includes(g))).join("")}
      ${haken("ergaenzen", "1", "Fehlende Beschriftungen ergänzen", l.ergaenzen !== false)}
      ${hg ? feld("Hinterlegter Grundriss", "f-plan", `<select id="f-plan" name="plan">${opt(Object.entries(PLANARTEN), l.plan)}</select>`) : ""}
      <p class="leise" style="margin:8px 0 0">Maßketten</p><div class="paar">${Object.entries(SEITEN).map(([s, n]) => haken("masse", s, n, (l.masse || []).includes(s))).join("")}</div>
      <div class="knoepfe"><button data-tu="ausschnitt">${l.ausschnitt ? "Ausschnitt neu wählen" : "Nur einen Ausschnitt"}</button>${l.ausschnitt ? `<button data-tu="ganz">Ganzes Geschoss</button>` : ""}</div>
      <h3>Plankopf</h3>${feld("Planinhalt", "f-inhalt", `<input type="text" id="f-inhalt" name="inhalt" value="${esc(l.inhalt)}" placeholder="${esc(k.plan || "z. B. Ausführungsplanung")}">`)}${feld("Plan-Nr.", "f-nummer", `<input type="text" id="f-nummer" name="nummer" value="${esc(l.nummer)}" placeholder="${esc(planNummer(p, l) || "z. B. TGA-01")}">`)}
      <details${Z.kopfAuf ? " open" : ""}><summary>Für alle Pläne gleich</summary>${[["bauvorhaben", "Bauvorhaben"], ["bauherr", "Bauherr"], ["datum", "Datum"], ["firma", "Planverfasser"]].map(([f, n]) => feld(n, "k-" + f, `<input type="text" id="k-${f}" name="kopf.${f}" value="${esc(k[f] || (f === "bauvorhaben" ? p.name : ""))}">`)).join("")}</details>
      <div class="knoepfe"><button data-tu="zeichnung" title="Geschoss und Maßstab in FreeCAD einstellen, dort Texte verschieben">In der Zeichnung anpassen</button><button data-tu="dxf">Als DXF</button><button data-tu="doppelt">Duplizieren</button><button class="weg" data-tu="loeschen">Löschen</button></div></aside>`;
  q("details").addEventListener("toggle", (e) => { Z.kopfAuf = e.target.open; });
  pdfKnopf(); vorschau();
}
function pdfKnopf() { const b = q('[data-tu="pdf"]'); if (!b) return; const n = layouts().filter((l) => !Z.aus.has(l.id)).length; b.textContent = n === 1 ? "1 Plan als PDF" : `${n} Pläne als PDF`; b.disabled = !n; }

// --- Vorschau ------------------------------------------------------------------------
function seiteFuer(p, l) { return layoutSeite(p, l, { ...hinten(), trotzdem: true }); }
function vorschau() {
  const p0 = P(), l0 = layout(), blatt = q(".pl-blatt"); if (!blatt) return;
  let p = p0, l = l0;
  if (Z.tab === "stile") { // Beispiel: das gewählte (oder irgendein) Geschoss im Maßstab des Stils
    const s = Z.entwurf, da = l0 || neuesLayout(p0, { geschoss: cad.geschoss }); p = { ...p0, beschriftungsstile: [...stile(p0).filter((x) => x.id !== s.id), stilPruefen(s)] };
    l = { ...da, stil: s.id, massstab: s.massstaebe.includes(da.massstab) ? da.massstab : s.massstaebe.at(-1) || da.massstab, format: "auto", ausschnitt: null };
  }
  try {
    const s = seiteFuer(p, l), leer = !p.elemente.some((e) => e.geschoss === l.geschoss) && !s.teile.length && !s.bilder.length;
    Z.seite = s; blatt.innerHTML = seiteSvg(s); blatt.classList.toggle("zieht", Z.zieht);
    q(".pl-leiste span").textContent = `1:${l.massstab} · ${s.format} ${s.ausrichtung} (${s.breite} × ${s.hoehe} mm) · Zeichnung ${komma(s.groesse[0] / 10)} × ${komma(s.groesse[1] / 10)} cm`;
    hinweis(Z.zieht ? { mild: 1, text: "Mit gedrückter Maustaste einen Rahmen um den gewünschten Bereich ziehen. Esc bricht ab." } : !s.passt && Z.tab === "plaene" ? passtNicht(s, l) : leer ? { mild: 1, text: "In diesem Geschoss ist noch nichts gezeichnet." } : Z.ladefehler ? { text: Z.ladefehler } : null);
    if (Z.zieht) ziehen(blatt.querySelector("svg"), s);
    if (Z.tab === "plaene") { stand.set(l.id, s); listenstand(); }
    groesse();
  } catch (e) { console.error(e); Z.seite = null; blatt.innerHTML = ""; hinweis({ text: "Die Vorschau geht gerade nicht: " + e.message }); }
}
function hinweis(h) { const e = q(".pl-hinweis"); if (!e) return; e.hidden = !h; if (h) { e.className = "pl-hinweis" + (h.mild ? " mild" : ""); e.innerHTML = `${esc(h.text)}${h.knoepfe ? `<div>${h.knoepfe}</div>` : ""}`; } }
function passtNicht(s, l) {
  const a = auswege(s, l), wo = l.format === "auto" ? "auf kein Blatt bis A0" : `nicht auf ${l.format}${l.ausrichtung ? ` ${l.ausrichtung}` : ""}`;
  return { text: `Der Plan passt in 1:${l.massstab} ${wo}. Was darüber hinausgeht, fehlt im Ausdruck, deshalb wird er so nicht ausgegeben.`, knoepfe: (a.format ? `<button class="haupt" data-tu="setze" data-w='${JSON.stringify({ format: a.format, ausrichtung: "" })}'>Blatt ${a.format} nehmen</button>` : "")
    + (a.massstab ? `<button data-tu="setze" data-w='${JSON.stringify({ massstab: a.massstab })}'>Maßstab 1:${a.massstab} nehmen</button>` : "") + (a.teile > 1 && a.teile <= 24 ? `<button data-tu="teilen">Auf ${a.teile} Blätter aufteilen</button>` : "") + '<button data-tu="ausschnitt">Ausschnitt wählen</button>' };
}
// Blattgröße und „passt nicht“ in der Liste, nach und nach im Hintergrund
async function listenstand() {
  const n = ++lauf;
  for (const l of layouts()) {
    if (!stand.has(l.id)) { await new Promise((r) => setTimeout(r, 15)); if (n !== lauf) return; try { stand.set(l.id, seiteFuer(P(), l)); } catch (e) { stand.set(l.id, { fehler: e.message }); } }
    const s = stand.get(l.id), k = q(`.pl-liste li[data-id="${l.id}"] small`); if (!k) continue;
    k.className = s.passt ? "" : "rot"; k.textContent = s.fehler ? "Fehler" : s.passt ? `1:${l.massstab} auf ${s.format}${l.ausschnitt ? ", Ausschnitt" : ""}` : `1:${l.massstab} passt nicht auf ${s.format}`;
  }
}
function groesse() {
  const b = q(".pl-blatt"), svg = b && b.querySelector("svg"), s = Z.seite; if (!svg || !s) return;
  const f = Math.min((b.clientWidth - 32) / s.breite, (b.clientHeight - 32) / s.hoehe) * Z.zoom; svg.style.width = Math.max(80, s.breite * f) + "px"; svg.style.height = "auto";
}
// Stile: so nah, dass man die Schrift lesen kann, am besten dort, wo viel steht (bei einem Steigstrang)
function nahHeran() {
  const s = Z.seite, b = q(".pl-blatt"), svg = b.querySelector("svg"); if (!s || !svg) return;
  Z.zoom = Math.max(1, (2.6 * s.breite) / Math.max(200, b.clientWidth - 32)); groesse();
  const da = s.teile.find((t) => t.p && t.zu && P().elemente.some((e) => e.id === t.e && e.typ === "strang")), [x, y] = da ? da.p[0] : [(s.grenzen[0] + s.grenzen[2]) / 2, (s.grenzen[1] + s.grenzen[3]) / 2], f = svg.clientWidth / s.breite, mm = 1000 / s.massstab;
  b.scrollLeft = (x - s.x0) * mm * f - b.clientWidth / 2; b.scrollTop = (s.hoehe - (y - s.y0) * mm) * f - b.clientHeight / 2;
}
function ziehen(svg, s) {
  const ort = (e) => { const m = svg.getScreenCTM().inverse(), x = e.clientX * m.a + m.e, y = e.clientY * m.d + m.f; return [x, y]; }, meter = ([x, y]) => [s.x0 + (x * s.massstab) / 1000, s.y0 + ((s.hoehe - y) * s.massstab) / 1000];
  let a = null, r = null;
  svg.onpointerdown = (e) => { e.preventDefault(); svg.setPointerCapture(e.pointerId); a = ort(e); r = document.createElementNS("http://www.w3.org/2000/svg", "rect"); for (const [k, v] of Object.entries({ fill: "#2563eb", "fill-opacity": 0.12, stroke: "#2563eb", "stroke-width": s.breite / 400 })) r.setAttribute(k, v); svg.append(r); };
  svg.onpointermove = (e) => { if (!a) return; const b = ort(e); r.setAttribute("x", Math.min(a[0], b[0])); r.setAttribute("y", Math.min(a[1], b[1])); r.setAttribute("width", Math.abs(a[0] - b[0])); r.setAttribute("height", Math.abs(a[1] - b[1])); };
  svg.onpointerup = (e) => {
    if (!a) return; const [u, v] = [meter(a), meter(ort(e))], k = [Math.min(u[0], v[0]), Math.min(u[1], v[1]), Math.max(u[0], v[0]), Math.max(u[1], v[1])].map((x) => Math.round(x * 1000) / 1000); a = null; r.remove();
    if (k[2] - k[0] < 0.3 || k[3] - k[1] < 0.3) return melden("Der Rahmen ist zu klein. Bitte einen größeren Bereich ziehen.");
    Z.zieht = false; setze({ ausschnitt: k }, "Ausschnitt wählen");
  };
}

// --- Beschriftungsstile ------------------------------------------------------------------
function stileSeite() {
  const p = P(), l = stile(p);
  if (!Z.entwurf || (Z.entwurf.id === Z.stilId && !Z.neu && !l.some((s) => s.id === Z.stilId))) { const s = l.find((x) => x.id === Z.stilId) || (layout() ? stilZu(p, layout()).stil : stilVon(p)); Z.stilId = s.id; Z.entwurf = klon(s); Z.neu = false; }
  const s = Z.entwurf, zahl = (n, v, e, schritt = 0.1, min = 1) => `<span class="einheit"><input type="number" id="s-${n}" name="${n}" value="${v}" step="${schritt}" min="${min}"> ${e}</span>`;
  const block = (k, titel, mehr = "") => `<h3>${titel}</h3>${s[k].an == null ? "" : haken(k + ".an", "1", "Beschriften", s[k].an)}${feld("Schrifthöhe", `s-${k}.hoehe`, zahl(k + ".hoehe", s[k].hoehe, "mm"))}${mehr}`;
  const vorlage = (k) => feld("Text", `s-${k}.vorlage`, `<select id="s-${k}.vorlage" name="${k}.vorlage">${opt([...new Set([s[k].vorlage, ...VORLAGEN[k]])].map((v) => [v, beispiel(k, v)]).concat([["eigen", "eigener Text …"]]), s[k].vorlage)}</select>`);
  q(".pl-mitte").innerHTML = `<nav class="pl-liste" aria-label="Beschriftungsstile"><ul>${[...l, ...(Z.neu ? [s] : [])].map((x) => `<li class="${x.id === s.id ? "an" : ""}"><button data-tu="stil" data-w="${x.id}"><b>${esc(x.name)}</b><small>${x.massstaebe.length ? "für " + x.massstaebe.map((m) => "1:" + m).join(", ") : "für keinen Maßstab"}</small></button></li>`).join("")}</ul>
      <button data-tu="stilNeu">Neuer Stil</button><div class="pl-unten"><button data-tu="vorgabe" title="Diese Stile gelten dann in jedem neuen Projekt auf diesem PC">Als Vorgabe für neue Projekte</button></div></nav>
    ${buehne()}
    <aside class="pl-form"><h3>Stil</h3>${feld("Name", "s-name", `<input type="text" id="s-name" name="name" value="${esc(s.name)}">`)}
      <p class="leise" style="margin:8px 0 5px">Gedacht für diese Maßstäbe</p><div class="pl-chips">${[...new Set([...MASSSTAEBE, ...s.massstaebe])].sort((a, b) => a - b).map((m) => `<button data-tu="chip" data-w="${m}" aria-pressed="${s.massstaebe.includes(m)}">1:${m}</button>`).join("")}<button data-tu="chip" data-w="">+</button></div><p class="leise" id="s-tausch"></p>
      ${block("leitung", "Leitungen", vorlage("leitung") + feld("Erst ab", "s-leitung.min", zahl("leitung.min", s.leitung.min, "mm Länge auf dem Papier", 1, 0)))}
      ${block("strang", "Steigstränge", vorlage("strang"))}
      ${block("gegenstand", "Gegenstände", vorlage("gegenstand"))}
      ${block("raum", "Räume", Object.entries(RAUMZEILEN).map(([z, n]) => haken("raum.zeilen", z, n, s.raum.zeilen.includes(z))).join(""))}
      ${block("mass", "Maßketten", feld("Einheit", "s-mass.einheit", `<select id="s-mass.einheit" name="mass.einheit">${opt(Object.entries(EINHEITEN), s.mass.einheit)}</select>`) + haken("mass.detail", "1", "Fenster und Türen einzeln bemaßen", s.mass.detail) + feld("Abstand", "s-mass.abstand", zahl("mass.abstand", s.mass.abstand, "mm vom Gebäude", 1, 3)) + feld("Reihen", "s-mass.reihe", zahl("mass.reihe", s.mass.reihe, "mm auseinander", 1, 3)))}
      ${block("text", "Eigene Texte")}
      <h3>Darstellung</h3>${feld("Farbe", "s-farbe", `<select id="s-farbe" name="farbe">${opt([["layer", "Wie die Leitung"], ["schwarz", "Schwarz"]], s.farbe)}</select>`)}${haken("freistellen", "1", "Texte weiß hinterlegen", s.freistellen)}
      ${feld("Linienstärke", "s-linien", zahl("linien", Math.round(s.linien * 100), "%", 5, 30))}${feld("Strangsymbole", "s-symbol", zahl("symbol", Math.round(s.symbol * 100), "%", 5, 30))}
      <div class="knoepfe"><button class="haupt" data-tu="stilSpeichern">Speichern</button><button data-tu="verwerfen">Verwerfen</button><button class="weg" data-tu="stilWeg"${l.length < 2 && !Z.neu ? " disabled" : ""}>Löschen</button></div></aside>`;
  knoepfeStil(); vorschau();
}
const beispiel = (k, v) => { const w = { dn: 100, kurz: "SW", medium: "Schmutzwasser", gefaelle: "1 %", laenge: "3,20", rechnung: "Rechenergebnis", strang: "SW 1", pfeil: "Verlauf", name: "Heizkörper", nr: "1", leistung: "850 W", du: "0,8" }; return v.replace(/\{(\w+)\}/g, (_, x) => w[x] ?? x).replace(/\n/g, " / "); };
const dirty = () => !!Z.entwurf && (Z.neu || !gleich(stilPruefen(Z.entwurf), stilPruefen(stile(P()).find((s) => s.id === Z.entwurf.id))));
function knoepfeStil() {
  const d = dirty(); for (const t of ["stilSpeichern", "verwerfen"]) { const b = q(`[data-tu="${t}"]`); if (b) b.disabled = !d; }
  const andere = stile(P()).filter((x) => x.id !== Z.entwurf.id).flatMap((x) => x.massstaebe.filter((m) => Z.entwurf.massstaebe.includes(m)).map((m) => `1:${m} gehört bisher zu „${x.name}“ und wechselt beim Speichern hierher.`));
  q("#s-tausch").textContent = andere.join(" ");
}
function entwurfLesen(e) {
  const s = Z.entwurf, [a, b] = e.name.split("."), w = e.type === "checkbox" ? e.checked : e.type === "number" ? (e.value === "" ? null : Number(e.value)) : e.value;
  if (e.type === "number" && w == null) return;
  if (e.name === "raum.zeilen") { const an = new Set(s.raum.zeilen); w ? an.add(e.value) : an.delete(e.value); s.raum.zeilen = Object.keys(RAUMZEILEN).filter((z) => an.has(z)); }
  else if (a === "linien" || a === "symbol") s[a] = w / 100;
  else if (b === "vorlage" && w === "eigen") return;
  else if (b) s[a][b] = w; else s[a] = w;
  knoepfeStil(); clearTimeout(uhr); uhr = setTimeout(vorschau, 180);
}
// Ungespeicherte Änderungen am Stil nicht still verlieren
function erstFragen(weiter) {
  if (Z.tab !== "stile" || !dirty()) { Z.entwurf = null; Z.neu = false; return weiter(); }
  cad.dialog(`<div class="pl-dlg"><h2>Stil „${esc(Z.entwurf.name)}“ speichern?</h2><p>Du hast ihn geändert, aber noch nicht gespeichert.</p><div class="pl-reihe"><button id="zu">Zurück</button><button id="nein">Verwerfen</button><button id="ja" class="haupt" autofocus>Speichern</button></div></div>`, (hg) => {
    hg.querySelector("#nein").onclick = () => { hg.remove(); Z.entwurf = null; Z.neu = false; weiter(); };
    hg.querySelector("#ja").onclick = () => { hg.remove(); if (stilSichern()) { Z.entwurf = null; weiter(); } };
  });
}
function stilSichern() {
  const s = stilPruefen(Z.entwurf); if (!String(Z.entwurf.name || "").trim()) { melden("Bitte einen Namen eintragen."); q("#s-name")?.focus(); return false; }
  aendern("Beschriftungsstil speichern", (p) => { const alt = klon(stilVon(p)); stilSpeichern(p, s); if (!gleich(alt, stilVon(p))) stilAnwenden(p, alt); });
  Z.neu = false; Z.stilId = s.id; Z.entwurf = klon(s); cad.meldung(`Stil „${s.name}“ gespeichert.`); return true;
}

// --- Eingaben ----------------------------------------------------------------------------
function zahlFragen(titel, fn) {
  cad.dialog(`<div class="pl-dlg"><h2>${titel}</h2><label>Maßstab 1: <input id="wert" type="number" min="1" max="5000" step="1" autofocus></label><div class="pl-reihe"><button id="zu">Abbrechen</button><button id="ja" class="haupt">Übernehmen</button></div></div>`, (hg) => {
    const los = () => { const m = Math.round(Number(hg.querySelector("#wert").value)); if (!(m >= 1 && m <= 5000)) return melden("Bitte eine Zahl von 1 bis 5000 eintragen."); hg.remove(); fn(m); };
    hg.querySelector("#ja").onclick = los; hg.addEventListener("keydown", (e) => { if (e.key === "Enter") los(); });
  });
}
function setze(felder, titel = "Plan ändern") {
  const id = layout().id, vor = layout(), g = (x) => P().geschosse.find((y) => y.id === x.geschoss)?.name;
  // Automatisch vergebene Namen gehen bei anderem Maßstab oder Geschoss mit
  const neu = { ...vor, ...felder }; if (!("name" in felder) && vor.name.startsWith(`${g(vor)} 1:${vor.massstab}`) && (neu.massstab !== vor.massstab || neu.geschoss !== vor.geschoss)) felder.name = freierName(P(), `${g(neu)} 1:${neu.massstab}`, id);
  if ("geschoss" in felder && felder.geschoss !== vor.geschoss) felder.ausschnitt = null;
  aendern(titel, (p) => { Object.assign((p.layouts || []).find((l) => l.id === id) || {}, felder); }); zeichnen();
}
function zeichnungAuf(M, stil) { aendern(`Zeichnung auf 1:${M}`, (p) => { massstabWechseln(p, M, stil != null ? { stil } : {}); }); }
function geaendert(e) {
  const t = e.target;
  if (t.id === "zeichenM") { const los = (m) => { zeichnungAuf(m); cad.meldung(`Die Zeichnung steht jetzt auf 1:${m}.`); zeichnen(); }; if (t.value === "anders") { t.value = P().massstab; return zahlFragen("Maßstab der Zeichnung", los); } return los(Number(t.value)); }
  if (t.classList.contains("mit")) { const id = t.closest("li").dataset.id; t.checked ? Z.aus.delete(id) : Z.aus.add(id); return pdfKnopf(); }
  if (!t.name) return;
  if (Z.tab === "stile") {
    if (t.value === "eigen") { const k = t.name.split(".")[0]; t.value = Z.entwurf[k].vorlage; return vorlageFragen(k); }
    return;
  }
  if (t.name.startsWith("kopf.")) { const f = t.name.slice(5), w = t.value.trim(); aendern("Plankopf", (p) => { p.plankopf = { ...p.plankopf, [f]: w }; }); return vorschau(); }
  const alle = (n) => [...W.querySelectorAll(`[name="${n}"]:checked`)].map((x) => x.value);
  if (t.name === "nurdb") return setze(t.checked ? { gewerke: ["durchbruch"], inhalt: layout().inhalt || "Durchbruchsplan" } : { gewerke: null, inhalt: layout().inhalt === "Durchbruchsplan" ? "" : layout().inhalt });
  if (t.name === "gewerke") { const g = alle("gewerke"); return setze({ gewerke: g.length === 3 ? null : g }); }
  if (t.name === "masse") return setze({ masse: alle("masse") });
  if (t.name === "ergaenzen") return setze({ ergaenzen: t.checked });
  if (t.name === "massstab") { if (t.value === "anders") { t.value = layout().massstab; return zahlFragen("Maßstab des Plans", (m) => setze({ massstab: m })); } return setze({ massstab: Number(t.value) }); }
  if (t.name === "name") { const n = t.value.trim(); if (!n) { t.value = layout().name; return melden("Der Plan braucht einen Namen."); } return setze({ name: freierName(P(), n, layout().id) }); }
  setze({ [t.name]: t.value.trim() });
}
function vorlageFragen(k) {
  const felder = { leitung: ["kurz", "medium", "dn", "gefaelle", "laenge", "rechnung"], strang: ["strang", "medium", "dn", "pfeil"], gegenstand: ["name", "leistung", "du"] }[k];
  cad.dialog(`<div class="pl-dlg"><h2>Eigener Text</h2><p>Die Platzhalter füllt das Programm aus: ${felder.map((f) => `<button type="button" data-f="${f}">{${f}}</button>`).join(" ")}</p><input id="wert" type="text" autofocus value="${esc(Z.entwurf[k].vorlage)}"><p>So sieht es aus: <b id="probe"></b></p><div class="pl-reihe"><button id="zu">Abbrechen</button><button id="ja" class="haupt">Übernehmen</button></div></div>`, (hg) => {
    const i = hg.querySelector("#wert"), zeig = () => { hg.querySelector("#probe").textContent = beispiel(k, i.value); }; zeig(); i.oninput = zeig;
    hg.querySelectorAll("[data-f]").forEach((b) => { b.onclick = () => { i.setRangeText(`{${b.dataset.f}}`, i.selectionStart, i.selectionEnd, "end"); i.focus(); zeig(); }; });
    hg.querySelector("#ja").onclick = () => { if (!i.value.trim()) return melden("Bitte einen Text eintragen."); Z.entwurf[k].vorlage = i.value; hg.remove(); zeichnen(); };
  });
}
async function ausgeben(b, fn) { const t = b.textContent; b.disabled = true; b.textContent = "Wird gespeichert …"; await new Promise((r) => setTimeout(r, 30)); try { await fn(); } catch (e) { melden(e.message); } finally { b.textContent = t; b.disabled = false; } }
const dateiname = (t) => t.replace(/1:(\d+)/g, "1-$1").replace(/[\\/:*?"<>|]/g, "_").trim() || "Plan";
const TU = {
  tab: (w) => (w === Z.tab ? 0 : erstFragen(() => { Z.tab = w; Z.zoom = 1; Z.zieht = false; zeichnen(); if (w === "stile") nahHeran(); })),
  wahl: (w) => { Z.id = w; Z.zieht = false; zeichnen(); },
  zoom: (w) => { Z.zoom = w === "0" ? 1 : Math.min(8, Math.max(0.5, Z.zoom * (w === "1" ? 1.4 : 1 / 1.4))); groesse(); },
  alle: () => { const M = Number(q("#neuM").value); aendern("Pläne anlegen", (p) => { p.layouts = p.layouts || []; for (const g of geschosseSortiert(p)) p.layouts.push(neuesLayout(p, { geschoss: g.id, massstab: M })); }); zeichnen(); },
  neu: () => cad.dialog(`<div class="pl-dlg"><h2>Neuer Plan</h2><div class="pl"  style="position:static;display:grid;gap:10px;background:none"><label>Geschoss<select id="ng">${P().geschosse.length > 1 ? '<option value="">Alle Geschosse, je ein Plan</option>' : ""}${opt(geschosseSortiert(P()).reverse().map((g) => [g.id, g.name]), cad.geschoss)}</select></label><label>Maßstab<select id="nm">${opt(MASSSTAEBE.map((m) => [m, "1:" + m]), P().massstab)}</select></label></div><div class="pl-reihe"><button id="zu">Abbrechen</button><button id="ja" class="haupt">Anlegen</button></div></div>`, (hg) => {
    hg.querySelector("#ja").onclick = () => { const g = hg.querySelector("#ng").value, M = Number(hg.querySelector("#nm").value), ids = (g ? [g] : geschosseSortiert(P()).map((x) => x.id)).map((x) => [x, neueId("l")]); hg.remove(); aendern("Plan anlegen", (p) => { p.layouts = p.layouts || []; for (const [x, id] of ids) p.layouts.push(neuesLayout(p, { id, geschoss: x, massstab: M })); }); Z.id = ids[0][1]; zeichnen(); };
  }),
  setze: (w) => setze(JSON.parse(w)),
  ausschnitt: () => { Z.zieht = !Z.zieht; if (layout().ausschnitt && Z.zieht) setze({ ausschnitt: null }, "Ausschnitt neu wählen"); else vorschau(); },
  ganz: () => setze({ ausschnitt: null }, "Ganzes Geschoss"),
  teilen: () => { const l = layout(), t = aufteilen(Z.seite, l), nr = planNummer(P(), l), ids = t.map(() => neueId("l")); aendern("Plan aufteilen", (p) => { const i = p.layouts.findIndex((x) => x.id === l.id); p.layouts.splice(i, 1, ...t.map((a, k) => ({ ...l, id: ids[k], name: `${l.name} Teil ${k + 1} von ${t.length}`, ausschnitt: a, nummer: nr ? `${nr}-${k + 1}` : "" }))); }); Z.id = ids[0]; zeichnen(); },
  doppelt: () => { const l = layout(), id = neueId("l"); aendern("Plan duplizieren", (p) => { p.layouts.splice(p.layouts.findIndex((x) => x.id === l.id) + 1, 0, { ...l, id, name: freierName(p, l.name) }); }); Z.id = id; zeichnen(); },
  loeschen: () => { const l = layout(), i = layouts().indexOf(l); aendern("Plan löschen", (p) => { p.layouts = p.layouts.filter((x) => x.id !== l.id); }); Z.id = (layouts()[i] || layouts()[i - 1] || {}).id || ""; cad.meldung(`„${l.name}“ gelöscht. Mit Rückgängig in FreeCAD kommt er zurück.`); zeichnen(); },
  zeichnung: async () => { const l = layout(); if (P().massstab !== l.massstab || (P().stil || "") !== l.stil) await zeichnungAuf(l.massstab, l.stil); try { await cad.geschossWaehlen(l.geschoss); await cad.ansicht(false); cad.meldung(`Die Zeichnung steht auf 1:${l.massstab}. Dort verschobene Texte gelten für alle Pläne in diesem Maßstab.`, 7000); } catch (e) { melden(e); } zeichnen(); },
  pdf: (_, b) => ausgeben(b, async () => {
    const l = layouts().filter((x) => !Z.aus.has(x.id)), schlecht = l.find((x) => !seiteFuer(P(), x).passt); if (schlecht) { Z.id = schlecht.id; zeichnen(); throw new Error(`„${schlecht.name}“ passt nicht aufs Blatt. Bitte oben eine Lösung wählen oder den Haken entfernen.`); }
    await cad.datei(dateiname(l.length === 1 ? `${P().name} ${l[0].name}` : P().name) + ".pdf", layoutsPdf(P(), l, hinten()));
  }),
  dxf: (_, b) => ausgeben(b, () => cad.datei(dateiname(`${P().name} ${layout().name}`) + ".dxf", layoutDxf(P(), layout(), hinten()))),
  stil: (w) => (w === Z.entwurf.id ? 0 : erstFragen(() => { Z.stilId = w; Z.entwurf = null; Z.neu = false; zeichnen(); })),
  stilNeu: (w) => erstFragen(() => { const s = w ? stilVorlage(P(), Number(w)) : { ...stilVorlage(P(), P().massstab), name: "Neuer Stil", massstaebe: [] }; Z.tab = "stile"; Z.entwurf = s; Z.stilId = s.id; Z.neu = true; zeichnen(); nahHeran(); q("#s-name").select(); }),
  chip: (w) => { const s = Z.entwurf, um = (m) => { s.massstaebe = s.massstaebe.includes(m) ? s.massstaebe.filter((x) => x !== m) : [...s.massstaebe, m].sort((a, b) => a - b); zeichnen(); }; w ? um(Number(w)) : zahlFragen("Weiterer Maßstab", (m) => (s.massstaebe.includes(m) ? 0 : um(m))); },
  stilSpeichern: () => { if (stilSichern()) zeichnen(); },
  verwerfen: () => { if (Z.neu) Z.stilId = ""; Z.entwurf = null; Z.neu = false; zeichnen(); },
  stilWeg: () => { const s = Z.entwurf; if (!Z.neu) { aendern("Beschriftungsstil löschen", (p) => { const alt = klon(stilVon(p)); stilLoeschen(p, s.id); if (!gleich(alt, stilVon(p))) stilAnwenden(p, alt); }); cad.meldung(`Stil „${s.name}“ gelöscht. Mit Rückgängig in FreeCAD kommt er zurück.`); } Z.entwurf = null; Z.neu = false; Z.stilId = ""; zeichnen(); },
  vorgabe: () => erstFragen(async () => { try { await cad.holen("/tga/vorgabe", "POST", { beschriftungsstile: stile(P()) }); cad.meldung("Neue Projekte beginnen ab jetzt mit diesen Stilen."); } catch (e) { melden(e); } zeichnen(); }),
};
function klick(e) { const b = e.target.closest("[data-tu]"); if (b && !b.disabled) TU[b.dataset.tu](b.dataset.w, b); }
