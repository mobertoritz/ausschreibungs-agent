// =====================================================================
//  TGA-CAD – Fenster „Ganzes Haus“: wenige Fragen, Ablauf mit Fortschritt, Prüfliste. Gerechnet wird in ganzes-haus.js (im Hintergrund).
//  Jeder Schritt landet sofort in der Zeichnung und ist EIN Rückgängig-Schritt. Beim Abbrechen bleibt, was fertig ist.
// =====================================================================
import { SCHRITTE, STUFEN, ausHaus, fragen, pruefenVorher, stand, uebernehmen, wahlAus, zuruecknehmen } from "./ganzes-haus.js";
import { STIL, esc, inRuhe } from "./stil.js";

const Z = { wahl: {}, laeuft: null, melde: "", bericht: "", schlecht: false, liste: null, uhr: 0, gewaehlt: "", auf: { angenommen: true } };
let cad, sanft, arbeiter = null, pruefer = null, stopp = false;
const S = STIL + `<style>.gh fieldset{padding:4px 10px 8px;margin:0 0 9px}.gh .wahl{display:flex;flex-wrap:wrap;gap:4px 18px;align-items:center;min-height:30px}.gh fieldset select{min-width:270px}
.gh ol{list-style:none;margin:8px 0;padding:0;border-top:1px solid var(--text)}.gh ol li{display:grid;grid-template-columns:26px 1fr auto;gap:0 8px;align-items:baseline;padding:5px 6px;border-bottom:1px solid var(--linie)}
.gh ol li.an{background:var(--marker);color:var(--marker-text)}.gh ol li.an .leise{color:inherit}.gh ol .nr{font-variant-numeric:tabular-nums;color:var(--text2)}.gh ol li.an .nr{color:inherit}.gh ol li b{display:block}.gh ol li.offen b{font-weight:400}
.gh .pl-liste button{display:block;width:100%;text-align:left;font-weight:400;border-width:0 0 1px;border-color:var(--linie);padding:6px}.gh .pl-liste button:disabled{border:0;border-bottom:1px solid var(--linie);color:var(--text)}.gh details{margin-top:12px}.gh details summary b{font-weight:600}.gh details.fehlt>summary{color:var(--rot)}</style>`;
const mz = (n, e, m) => `${n} ${n === 1 ? e : m}`;

export function oeffnen(c) {
  cad = c; sanft = inRuhe(() => { if (Z.druck) Z.wartet = true; else malen(); });
  // Neu malen mitten im Mausklick würde den Klick verschlucken
  document.addEventListener("pointerdown", () => { Z.druck = true; }); for (const n of ["pointerup", "pointercancel"]) document.addEventListener(n, () => setTimeout(() => { Z.druck = false; if (Z.wartet) { Z.wartet = false; malen(); } }, 0));
  cad.bei("projekt", () => { if (!Z.laeuft) { sanft(); listeSpaeter(); } }); malen(); listeSpaeter();
}

// --- Rechnen im Hintergrund ------------------------------------------------------------------------
function rechnen(w, daten) {
  return new Promise((ok, nein) => {
    w.onerror = (e) => nein(new Error("Das Rechnen konnte nicht starten. Bitte das Fenster schließen und neu öffnen. " + (e.message || "")));
    w.onmessage = ({ data: d }) => {
      if (d.melde) { Z.melde = d.melde; const m = document.querySelector("#gh-melde"); if (m) m.textContent = d.melde + " …"; }
      else if (d.frage) cad.holen("/cad/routing-ki", "POST", { text: d.frage, ...(d.art ? { art: d.art } : {}) }).then((antwort) => w.postMessage({ antwort }), (e) => w.postMessage({ kiFehler: e.message || "keine Antwort" }));
      else if ("fehler" in d) nein(new Error(d.fehler)); else ok(d.erg);
    };
    w.abbruch = () => nein(new Error("abgebrochen"));
    w.postMessage(daten);
  });
}
const neuerArbeiter = () => new Worker(new URL("./ganzes-haus-rechnen.js", import.meta.url), { type: "module" });

async function los(ab) {
  if (Z.laeuft) return;
  const wahl = wahlAus(cad.projekt, { ...(stand(cad.projekt).wahl || {}), ...Z.wahl }), ids = SCHRITTE.map((s) => s.id).slice(SCHRITTE.findIndex((s) => s.id === ab));
  stopp = false; Z.bericht = ""; Z.schlecht = false; Z.liste = null; clearTimeout(Z.uhr); arbeiter = neuerArbeiter(); let belassen = 0, id;
  try {
    if (stand(cad.projekt).schritte.some((s) => s.fertig && ids.includes(s.id))) await cad.aendern("Ganzes Haus: ab hier neu", (p) => { zuruecknehmen(p, ab); });
    for (id of ids) {
      Z.laeuft = id; Z.melde = ""; malen();
      const r = await rechnen(arbeiter, { p: cad.projekt, id, wahl });
      if (stopp) throw new Error("abgebrochen");
      belassen += await cad.aendern("Ganzes Haus: " + SCHRITTE.find((s) => s.id === id).name, (p) => uebernehmen(p, r.aenderung));
      if (stopp && id !== ids[ids.length - 1]) throw new Error("abgebrochen");
    }
    Z.bericht = "Der Vorschlag ist fertig. Bitte die Prüfliste durchgehen." + (belassen ? ` ${mz(belassen, "Teil wurde", "Teile wurden")} währenddessen von Hand geändert und so gelassen.` : ""); Z.wahl = {};
  } catch (e) {
    const name = (SCHRITTE.find((s) => s.id === id) || {}).name || "";
    if (stopp) Z.bericht = "Abgebrochen. Die fertigen Schritte bleiben stehen.";
    else { console.error(e); Z.schlecht = true; Z.bericht = `Bei „${name}“ ging es nicht weiter: ${e.message} Die Schritte davor bleiben stehen.`; }
  }
  arbeiter.terminate(); arbeiter = null; Z.laeuft = null; malen(); listeSpaeter(0);
}
function abbrechen() { if (!Z.laeuft || stopp) return; stopp = true; arbeiter.terminate(); arbeiter.abbruch(); }

// Die Prüfliste wird nach jeder Änderung an der Zeichnung neu gerechnet, erledigte Punkte verschwinden von selbst
function listeSpaeter(ms = 700) {
  clearTimeout(Z.uhr); if (pruefer) { pruefer.terminate(); pruefer = null; }
  if (!stand(cad.projekt).begonnen) { Z.liste = null; return; }
  Z.uhr = setTimeout(async () => { const w = (pruefer = neuerArbeiter()); try { const l = await rechnen(w, { p: cad.projekt }); if (pruefer !== w) return; Z.liste = l; } catch (e) { console.error(e); if (pruefer !== w) return; Z.liste = null; Z.schlecht = true; Z.bericht = "Die Prüfliste ließ sich nicht erstellen: " + e.message; } w.terminate(); pruefer = null; if (!Z.laeuft) sanft(); }, ms);
}

async function hin(x) {
  const da = x.els.filter((i) => cad.projekt.elemente.some((e) => e.id === i)); if (!da.length) return cad.meldung("Die Stelle gibt es nicht mehr.");
  const g = x.geschoss || cad.projekt.elemente.find((e) => e.id === da[0]).geschoss;
  try { if (g && g !== cad.geschoss) await cad.geschossWaehlen(g); await cad.zeigen(da.filter((i) => cad.projekt.elemente.find((e) => e.id === i).geschoss === g)); } catch (e) { cad.meldung(e.message); }
}

// --- Seite -----------------------------------------------------------------------------------------
function frageHtml(f, wert, w) {
  if (f.nur && !Object.entries(f.nur).every(([k, l]) => l.includes(w[k]))) return "";
  const feld = f.art === "liste" ? `<select data-f="${f.id}" aria-label="${esc(f.frage)}">${f.auswahl.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(wert) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`
    : `<div class="wahl">${f.auswahl.map(([v, t]) => `<label><input type="radio" name="f_${f.id}" data-f="${f.id}" value="${esc(v)}"${String(v) === String(wert) ? " checked" : ""}> ${esc(t)}</label>`).join("")}</div>`;
  return `<fieldset><legend>${esc(f.frage)}</legend>${feld}${f.hinweis ? `<p class="leise">${esc(f.hinweis)}</p>` : ""}</fieldset>`;
}
const vonHand = (p) => { const l = p.elemente.filter((e) => ["leitung", "strang", "gegenstand"].includes(e.typ) && !ausHaus(e)); return l.length ? `<p>${mz(l.length, "Teil ist", "Teile sind")} schon gezeichnet (Gegenstände, Leitungen, Stränge). ${l.length === 1 ? "Es bleibt" : "Sie bleiben"} stehen, ergänzt wird nur, was fehlt.</p>` : ""; };

function malen() {
  document.querySelectorAll(".gh details[data-s]").forEach((d) => { Z.auf[d.dataset.s] = d.open; });
  const p = cad.projekt, y = document.scrollingElement.scrollTop, V = pruefenVorher(p), T = stand(p);
  if (!V.ok && !T.begonnen) {
    cad.seite(`${S}<div class="cw gh"><div class="leer"><b>${esc(V.text)}</b><p>${esc(V.naechstes)}</p><div class="reihe"><button data-zu="einlesen">Grundriss einlesen</button><button data-zu="ifc_einlesen">IFC-Gebäude laden</button></div></div></div>`, binden); return;
  }
  const roh = { ...(T.wahl || {}), ...Z.wahl }, w = wahlAus(p, roh), F = fragen(p), anders = T.begonnen && T.wahl && Object.keys(Z.wahl).some((k) => String(w[k]) !== String(T.wahl[k]));
  const fr = F.map((f) => frageHtml(f, w[f.id], w)).join("") + (cad.verbunden || cad.buero ? `<label><input type="checkbox" id="ki"${w.ki ? " checked" : ""}> KI beim Verlegen mitdenken lassen</label><p class="leise">Eine Anfrage je Geschoss und Gewerk, am Ende eine für die Prüfung des ganzen Hauses, ${cad.buero ? "zählt zu eurer Monatsgrenze" : "kostet Tokens"}. Genommen wird ihr Weg nur, wenn er besser ist.</p>` : "");
  const L = Z.laeuft, jetzt = SCHRITTE.findIndex((s) => s.id === L), n = Z.liste;
  cad.seite(`${S}<div class="cw gh">
  ${T.begonnen || L ? "" : `<p>Aus dem Gebäude entsteht ein Vorschlag für die ganze Haustechnik, vom Gegenstand bis zum Plan. Du prüfst und änderst ihn danach wie jede andere Zeichnung.</p>${vonHand(p)}`}
  ${!L ? V.warnungen.map((t) => `<div class="hinweis">${esc(t)}</div>`).join("") : ""}
  ${Z.bericht ? `<div class="stand${Z.schlecht ? " schlecht" : T.fertig ? " gut" : ""}" role="status">${esc(Z.bericht)}</div>` : ""}
  ${L ? "" : T.begonnen ? `<details data-s="angaben"${Z.auf.angaben ? " open" : ""}><summary>Angaben</summary><div style="margin-top:8px">${fr}</div></details>` : fr}
  <div class="reihe">${L ? `<button id="stopp">Abbrechen</button><span role="status">Schritt ${jetzt + 1} von ${SCHRITTE.length}</span>`
    : !T.begonnen ? `<button class="haupt" id="los">Ganzes Haus zeichnen</button>`
    : anders ? `<button class="haupt" id="neu">Mit diesen Angaben neu zeichnen</button>`
    : T.weiter ? `<button class="haupt" id="weiter">Weiter mit „${esc(SCHRITTE.find((s) => s.id === T.weiter).name)}“</button>`
    : `<button id="dreid">In 3D ansehen</button><button data-zu="plaene">Pläne</button><button data-zu="schema">Schema Abwasser</button><button data-zu="schema_tw">Schema Trinkwasser</button>`}
    ${!L && T.begonnen ? `<span class="weit"></span><button class="weg" id="weg" title="Entfernt alles, was dieser Ablauf gezeichnet hat. Von Hand Gezeichnetes und Geändertes bleibt.">Alles zurücknehmen</button>` : ""}</div>
  ${L ? `<p class="leise">Bei großen Häusern dauert das einige Minuten. Du kannst inzwischen weiterzeichnen, deine Änderungen bleiben.</p>` : ""}
  <ol>${T.schritte.map((s, i) => { const an = s.id === L; return `<li class="${an ? "an" : s.fertig ? "" : "offen"}"${an ? ' aria-current="step"' : ""}><span class="nr">${i + 1}</span><span><b>${esc(s.name)}</b><span class="leise"${an ? ' id="gh-melde"' : ""}>${esc(an ? (Z.melde || "Wird gerechnet") + " …" : s.fertig ? s.text : s.hilfe)}</span></span>${s.fertig && !L ? `<button class="link" data-ab="${s.id}" title="Diesen Schritt und alle danach neu rechnen">ab hier neu</button>` : s.fertig && !an ? `<span class="leise">fertig</span>` : "<span></span>"}</li>`; }).join("")}</ol>
  ${L || !T.begonnen ? "" : `<h3>Prüfliste</h3>${!n ? `<p class="leise">Wird zusammengestellt …</p>` : !n.length ? `<p>Nichts offen.</p>` : `<p class="leise">Ein Klick zeigt die Stelle in der Zeichnung. Alle Vorgaben sind Erfahrungswerte und nicht mit einer Norm abgeglichen.</p>` + Object.entries(STUFEN).map(([k, t]) => { const l = n.map((x, i) => ({ x, i })).filter((q) => q.x.stufe === k); return l.length ? `<details class="${k}" data-s="${k}"${Z.auf[k] === false ? "" : " open"}><summary>${t} (${l.length})</summary><div class="pl-liste">${l.map(({ x, i }) => `<button data-i="${i}"${x.els.length ? "" : " disabled"}${Z.gewaehlt === x.text ? ' class="an"' : ""}>${esc(x.text)}</button>`).join("")}</div></details>` : ""; }).join("")}`}
  </div>`, binden);
  document.scrollingElement.scrollTop = y;
}
function binden(s) {
  const $ = (q, fn) => { const e = s.querySelector(q); if (e) e.onclick = fn; }, weiter = stand(cad.projekt).weiter;
  s.querySelectorAll("[data-f]").forEach((e) => { e.onchange = () => { Z.wahl[e.dataset.f] = e.dataset.f === "watt" ? Number(e.value) : e.value; malen(); }; });
  if (s.querySelector("#ki")) s.querySelector("#ki").onchange = (e) => { Z.wahl.ki = e.target.checked; malen(); };
  s.querySelectorAll("[data-zu]").forEach((b) => { b.onclick = () => cad.fenster(b.dataset.zu).catch((e) => cad.meldung(e.message)); });
  s.querySelectorAll("[data-ab]").forEach((b) => { b.onclick = () => los(b.dataset.ab); });
  s.querySelectorAll("[data-i]").forEach((b) => { b.onclick = () => { const x = Z.liste[Number(b.dataset.i)]; Z.gewaehlt = x.text; s.querySelectorAll("[data-i]").forEach((q) => q.classList.toggle("an", q === b)); hin(x); }; });
  $("#los", () => los(SCHRITTE[0].id)); $("#neu", () => los(SCHRITTE[0].id)); $("#weiter", () => los(weiter)); $("#stopp", abbrechen); $("#dreid", () => cad.ansicht(true));
  $("#weg", async () => { Z.bericht = ""; try { const n = await cad.aendern("Ganzes Haus zurücknehmen", (p) => zuruecknehmen(p)); Z.schlecht = false; Z.bericht = `${mz(n, "Teil", "Teile")} entfernt. Von Hand Gezeichnetes ist noch da. Rückgängig geht in FreeCAD mit Strg+Z.`; } catch (e) { Z.schlecht = true; Z.bericht = e.message; } malen(); listeSpaeter(); });
}
