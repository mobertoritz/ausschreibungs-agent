// =====================================================================
//  TGA-CAD – Fenster „Heizlast“: Gebäude an den Auftragsmanager senden, Wärmebedarf je Raum holen, Räume einfärben, Heizkörper auslegen.
//  Die Heizlast rechnet nur der Auftragsmanager. Was die Verbindung macht, steht in heizlast-verbindung.js.
// =====================================================================
import { auslegen, handLeistungen, kannAuslegen } from "./heizkoerper-auslegen.js";
import { NORDEN, STAND, abgleich, erfassungAusProjekt, formen, gesendetMerken, loesen, merken, merkenNoetig, nordSetzen, raumStaende, sendenPruefen, uebernehmen, verbindung, verknuepfen } from "./heizlast-verbindung.js";
import { flaeche, geschosseSortiert } from "./modell.js";
import { RAUM_NACH, raumFaerbung } from "./raumfarben.js";
import { STIL, esc, inRuhe } from "./stil.js";

const S = STIL + `<style>.hl td.m,.hl th.m{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.hl td:first-child,.hl th:first-child{width:26px}.hl tr.gk td{font-weight:600;padding-top:14px}.hl .art-anders{font-weight:600}.hl .kasten{border:1px solid var(--linie);padding:8px 12px;margin:0 0 10px}
.hl .legende{display:flex;gap:5px 14px;flex-wrap:wrap;margin:6px 0}.hl .legende i{display:inline-block;width:16px;height:12px;border:1px solid var(--rand);margin-right:6px;vertical-align:-1px}.hl select{max-width:340px}.hl ul{margin:4px 0;padding-left:18px}.hl .stand{margin:8px 0}</style>`;
const kz = (x, n = 0) => (x == null ? "–" : Number(x).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n })), jetzt = () => new Date().toISOString(), mehr = (n, eins, viele) => (n === 1 ? eins : `${n} ${viele}`);
const wann = (z) => new Date(z).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }), weg = (id) => "/heizlast/" + encodeURIComponent(id);
let cad, Z;

export async function oeffnen(c) {
  cad = c; Z = { liste: null, wahl: "", antwort: null, fuer: "", fehler: "", bericht: null, arbeitet: "", haken: new Map(), zuletzt: 0, farbe: null };
  const neu = inRuhe(malen);
  cad.bei("projekt", () => { if (verbindung(cad.projekt).projekt !== Z.fuer) { Z.antwort = null; Z.fehler = ""; Z.bericht = null; Z.haken.clear(); neu(); anfang(); } else neu(); });
  window.addEventListener("focus", () => { if (Date.now() - Z.zuletzt > 30000 && !Z.arbeitet && Z.fuer) nachsehen(true); });
  malen(); await anfang();
}
async function anfang() {
  const v = verbindung(cad.projekt); Z.fuer = v.projekt; if (cad.buero || !cad.verbunden) return malen();
  if (v.projekt) return nachsehen(true);
  try { Z.liste = (await cad.holen("/heizlast")).projekte || []; Z.fehler = ""; } catch (e) { Z.fehler = e.message; }
  malen();
}
async function tun(was, fn) {
  if (Z.arbeitet) return; Z.arbeitet = was; Z.fehler = ""; malen();
  try { await fn(); } catch (e) { Z.fehler = e.message; } finally { Z.arbeitet = ""; malen(); }
}

// --- Auftragsmanager -------------------------------------------------------------------
async function holenUndMerken(id) {
  const a = await cad.holen(weg(id) + "/cad"); Z.zuletzt = Date.now(); Z.antwort = a; Z.haken.clear();
  if (verbindung(cad.projekt).projekt === id && merkenNoetig(cad.projekt, a)) await cad.aendern("Stand der Heizlast geholt", (p) => { merken(p, a, jetzt()); });
  return a;
}
const nachsehen = (still) => tun("Sehe im Auftragsmanager nach …", async () => {
  try { await holenUndMerken(Z.fuer); if (!still) Z.bericht = null; }
  catch (e) { Z.antwort = null; throw new Error(/nicht gefunden/i.test(e.message) ? `Das Heizlast-Projekt „${verbindung(cad.projekt).name}“ gibt es im Auftragsmanager nicht mehr. Wähle „Anderes Projekt“ und sende das Gebäude neu.` : e.message); }
});
const verbinden = () => tun("Hole die Heizlast …", async () => {
  const x = Z.liste.find((y) => y.id === Z.wahl); await holenUndMerken(x.id);
  await cad.aendern("Mit Heizlast-Projekt verbunden", (p) => verknuepfen(p, { projekt: x.id, name: x.name })); Z.fuer = x.id; Z.bericht = null;
});
async function senden() {
  let id = Z.fuer || Z.wahl, fremd = 0;
  if (id && !Z.fuer) { // Ein vorhandenes Projekt aus dem Auftragsmanager: dort stehen vielleicht schon Räume
    await tun("Sehe im Auftragsmanager nach …", async () => { fremd = (await cad.holen(weg(id) + "/cad")).raeume.length; }); if (Z.fehler) return;
    if (fremd && !(await fragen("Räume ersetzen?", `In diesem Heizlast-Projekt stehen schon ${mehr(fremd, "ein Raum", "Räume")}. Sie werden durch die Räume aus der Zeichnung ersetzt. U-Werte und Angaben zum Gebäude bleiben. Die alte Raumliste lässt sich im Auftragsmanager zurückholen.`, "Ersetzen"))) return;
  }
  await tun("Sende das Gebäude …", async () => {
    let name = verbindung(cad.projekt).name;
    if (!id) { name = cad.projekt.name || "TGA-Projekt"; id = (await cad.holen("/heizlast", "POST", { name })).id; }
    else if (!Z.fuer) name = (Z.liste.find((x) => x.id === id) || {}).name;
    // Gleich merken: Bricht das Senden ab, entsteht beim nächsten Versuch kein zweites Projekt
    if (!Z.fuer) { Z.fuer = id; await cad.aendern("Mit Heizlast-Projekt verbunden", (p) => verknuepfen(p, { projekt: id, name })); }
    const erfassung = erfassungAusProjekt(cad.projekt), F = formen(cad.projekt, erfassung);
    const r = await cad.holen(weg(id) + "/cad", "POST", { erfassung }), c = r.cad || {};
    await cad.aendern("Gebäude an die Heizlast gesendet", (p) => gesendetMerken(p, { projekt: id, name: r.name || name, zeit: jetzt(), formen: F }));
    await holenUndMerken(id);
    const n = Object.keys(F).length, teile = [["neu", c.neu], ["geändert", c.geaendert], ["entfallen", c.entfallen]].filter(([, l]) => l && l.length).map(([t, l]) => `${l.length} ${t}`);
    Z.bericht = { gut: true, text: `Gebäude gesendet, ${mehr(n, "ein Raum", "Räume")}${teile.length ? `: ${teile.join(", ")}` : ". Es hat sich nichts geändert"}.` };
  });
}
const fragen = (titel, text, ja) => new Promise((ok) => {
  const hg = cad.dialog(`<div class="cw"><h2>${esc(titel)}</h2><p>${esc(text)}</p><div class="reihe"><button class="haupt" id="ja">${esc(ja)}</button><button id="nein">Abbrechen</button></div></div>`, (h) => { h.querySelector("#ja").onclick = () => { ok(true); h.remove(); }; h.querySelector("#nein").onclick = () => h.remove(); });
  new MutationObserver((_, o) => { if (!hg.isConnected) { o.disconnect(); ok(false); } }).observe(document.body, { childList: true });
});
const gewaehlt = (z) => (z.art === "neu" || z.art === "anders") && (Z.haken.get(z.id) ?? !z.hand);
const uebernehmenKlick = (ids) => tun("Übernehme …", async () => {
  const a = Z.antwort, l = await cad.aendern("Heizlast übernommen", (p) => uebernehmen(p, a, ids, jetzt())); Z.fuer = a.id; Z.haken.clear();
  Z.bericht = { gut: true, text: `Heizlast für ${mehr(l.length, "einen Raum", "Räume")} übernommen. Sie steht jetzt im Raumstempel.` };
});

// --- Einfärben und Auslegen -------------------------------------------------------------
const einfaerben = async (nach) => { try { await cad.einfaerben(nach); Z.farbe = { nach }; } catch (e) { cad.meldung(e.message); } malen(); };
const ARTTEXT = { neu: "neu", groesser: "größer", passt: "passt schon", boden: "passt schon", knapp: "reicht nicht", fehlt: "fehlt" };
function auslegenDialog() {
  let hand = true; const n = handLeistungen(cad.projekt).length;
  cad.dialog(`<div class="cw"><h2>Heizkörper auslegen</h2><p>Räume ohne Heizkörper bekommen einen, zu kleine werden größer. Verlegte Rohre bleiben angeschlossen.</p>${n ? `<label><input type="checkbox" id="hand" checked> Von Hand eingetragene Leistung an ${mehr(n, "einem Heizkörper", "Heizkörpern")} durch die Heizlast ersetzen</label>` : ""}<div id="vor" style="margin:9px 0"></div><div class="reihe"><button class="haupt" id="ok">Übernehmen</button><button id="zu">Abbrechen</button></div></div>`, (h) => {
    const zeigen = () => {
      const a = auslegen(JSON.parse(JSON.stringify(cad.projekt)), { hand }), tut = a.neu.length + a.geaendert.length;
      h.querySelector("#vor").innerHTML = `<table><thead><tr><th>Raum</th><th></th><th>Heizkörper</th></tr></thead><tbody>${a.zeilen.map((z) => `<tr><td>${esc(z.raum)}</td><td>${ARTTEXT[z.art]}</td><td>${esc(z.text)}</td></tr>`).join("")}</tbody></table>`;
      const ok = h.querySelector("#ok"); ok.disabled = !tut && !(hand && n); ok.textContent = tut ? "Übernehmen" : hand && n ? "Leistung übernehmen" : "Nichts zu ändern";
    };
    const k = h.querySelector("#hand"); if (k) k.onchange = () => { hand = k.checked; zeigen(); }; zeigen();
    h.querySelector("#ok").onclick = async () => {
      h.remove();
      try {
        const a = await cad.aendern("Heizkörper ausgelegt", (p) => auslegen(p, { hand })), knapp = a.zeilen.filter((z) => z.art === "knapp");
        Z.bericht = { gut: !knapp.length, rohre: a.neu.length > 0, text: `${[a.neu.length ? mehr(a.neu.length, "Ein Heizkörper", "Heizkörper") + " neu gesetzt" : "", a.geaendert.length ? mehr(a.geaendert.length, "Ein Heizkörper", "Heizkörper") + " vergrößert" : ""].filter(Boolean).join(", ") || "Leistung nach Heizlast eingetragen"}.${knapp.length ? ` Es reicht noch nicht in: ${knapp.map((z) => z.raum).join(", ")}.` : ""}${a.neu.length ? " Den neuen fehlen noch die Rohre." : ""}` };
        if (a.neu.length + a.geaendert.length) cad.zeigen([...a.neu, ...a.geaendert]); if (Z.farbe && Z.farbe.nach) return einfaerben(Z.farbe.nach);
      } catch (e) { Z.fehler = e.message; }
      malen();
    };
  });
}

// --- Anzeige ---------------------------------------------------------------------------
function kopf(p, v, geaendert) {
  if (cad.buero) return "";
  if (!cad.verbunden) return `<div class="hinweis">Der Auftragsmanager ist nicht verbunden. Klicke in FreeCAD im Menü „TGA“ auf „Auftragsmanager“ und melde dich an. Danach hier noch einmal öffnen.</div>`;
  const pr = sendenPruefen(p), zu = Z.arbeitet || pr.fehler.length ? " disabled" : "", nord = `<label>Norden im Plan <select id="nord">${NORDEN.map(([w, t]) => `<option value="${w}"${String(v.nord ?? "") === String(w) ? " selected" : ""}>${t}</option>`).join("")}${v.nord != null && !NORDEN.some(([w]) => w === v.nord) ? `<option value="${v.nord}" selected>${kz(v.nord, 1)}° aus der IFC-Datei</option>` : ""}</select></label>`;
  const unten = `${pr.fehler.length ? `<div class="hinweis">${pr.fehler.map(esc).join("<br>")}</div>` : pr.hinweise.length ? `<p class="leise">${pr.hinweise.map(esc).join(" ")}</p>` : ""}`;
  if (!v.projekt) return `<div class="kasten"><div class="reihe"><label>Heizlast-Projekt <select id="wahl"><option value="">Neu anlegen: ${esc(p.name || "TGA-Projekt")}</option>${(Z.liste || []).map((x) => `<option value="${esc(x.id)}"${x.id === Z.wahl ? " selected" : ""}>${esc([x.name, x.kunde].filter(Boolean).join(" · "))}</option>`).join("")}</select></label>${nord}</div>
    <div class="reihe"><button id="senden"${Z.wahl ? "" : ` class="haupt"`}${zu}>Gebäude senden</button>${Z.wahl ? `<button class="haupt" id="verbinden"${Z.arbeitet ? " disabled" : ""}>Nur Heizlast holen</button>` : ""}</div>${unten}</div>`;
  const g = v.gesendet;
  return `<div class="kasten"><div class="reihe"><span>Verbunden mit <b>${esc(v.name)}</b></span><button class="link" id="anderes">Anderes Projekt</button><span class="weit"></span>${nord}</div>
    <p class="leise">${g ? `Gebäude zuletzt gesendet: ${wann(g.zeit)}.` : "Das Gebäude kommt nicht aus dieser Zeichnung."}${geaendert ? ` <b>Seitdem ${geaendert === 1 ? "hat sich ein Raum" : `haben sich ${geaendert} Räume`} geändert.</b>` : ""}</p>
    <div class="reihe"><button id="senden"${geaendert || !g ? ` class="${g ? "haupt" : ""}"` : ""}${zu}>Gebäude ${g ? "neu " : ""}senden</button><button id="nachsehen"${!geaendert ? ` class="haupt"` : ""}${Z.arbeitet ? " disabled" : ""}>Heizlast holen</button></div>${unten}</div>`;
}
function malen() {
  const p = cad.projekt, v = verbindung(p), y = document.scrollingElement.scrollTop, staende = raumStaende(p), A = Z.antwort ? abgleich(p, Z.antwort) : null, nach = new Map(A ? A.zeilen.map((z) => [z.id, z]) : []);
  const raeume = p.elemente.filter((e) => e.typ === "raum"), g = v.gesendet, F = g ? formen(p) : {}, geaendert = g ? raeume.filter((r) => F[r.id] !== g.raeume[r.id] || staende.get(r.id) === "gebaeude").length + Object.keys(g.raeume).filter((id) => !(id in F)).length : 0;
  const wahl = A ? A.zeilen.filter(gewaehlt).map((z) => z.id) : [], anders = A ? A.zeilen.filter((z) => z.art === "anders" && !z.hand).length : 0, mitAm = !!A;
  const grad = (r, z) => (z && z.temperatur != null && !z.gesperrt && z.temperatur !== z.tAlt ? `${z.tAlt == null ? "" : kz(z.tAlt) + " → "}<b>${kz(z.temperatur)} °C</b>` : r.temperatur != null && r.temperatur !== "" ? kz(r.temperatur) + " °C" : "–");
  const standText = (r, z) => { const s = staende.get(r.id); if (z && z.art === "gesperrt") return "im Auftragsmanager unvollständig"; if (z && z.art === "anders" && s !== "neu") return z.hand ? "von Hand, im Auftragsmanager anders" : z.angenommen ? "nur angenommen, jetzt gerechnet" : "im Auftragsmanager geändert"; if (z && z.art === "neu") return "neu gerechnet"; if (z && z.art === "fehlt") return s === "fehlt" ? "nicht im Heizlast-Projekt" : STAND[s] + ", nicht im Heizlast-Projekt"; return STAND[s]; };
  const zeile = (r) => { const z = nach.get(r.id), w = z && (z.art === "neu" || z.art === "anders"); return `<tr data-id="${esc(r.id)}"><td>${w ? `<input type="checkbox" class="nimm" aria-label="Heizlast für ${esc(r.name)} übernehmen"${gewaehlt(z) ? " checked" : ""}>` : ""}</td><td><button class="link zeig" title="In der Zeichnung zeigen">${esc(r.name || "ohne Namen")}</button></td><td class="m">${kz(Math.abs(flaeche(r.umriss)), 1)} m²</td><td><input type="checkbox" class="warm" aria-label="${esc(r.name)} ist beheizt"${staende.get(r.id) === "kalt" ? "" : " checked"}></td><td class="m">${grad(r, z)}</td><td class="m">${r.heizlast ? kz(r.heizlast) + " W" : "–"}</td>${mitAm ? `<td class="m${w ? " art-anders" : ""}">${z && z.wert != null && !z.gesperrt ? kz(z.wert) + " W" : "–"}</td>` : ""}<td>${esc(standText(r, z))}</td></tr>`; };
  const farbe = Z.farbe && Z.farbe.nach ? raumFaerbung(p, Z.farbe.nach) : null; // immer zum jetzigen Stand
  cad.seite(`${S}<div class="cw hl">${kopf(p, v, geaendert)}
  ${Z.arbeitet ? `<div class="stand" role="status">${esc(Z.arbeitet)}</div>` : ""}${Z.fehler ? `<div class="stand schlecht" role="alert">${esc(Z.fehler)}</div>` : ""}${Z.bericht ? `<div class="stand${Z.bericht.gut ? " gut" : ""}" role="status">${esc(Z.bericht.text)}${Z.bericht.rohre ? ` <button class="link" id="rohre">Leitungen verlegen</button>` : ""}</div>` : ""}
  ${A && A.luecken.length ? `<div class="hinweis"><div><b>Die Heizlast ist noch nicht vollständig.</b> Ergänze im Auftragsmanager unter „Heizlast“:<ul>${A.luecken.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>Solche Räume lassen sich nicht übernehmen, der Wert wäre viel zu klein.</div></div>` : ""}
  ${anders ? `<div class="stand" role="status">Im Auftragsmanager ${anders === 1 ? "hat sich die Heizlast für einen Raum" : `haben sich die Heizlasten für ${anders} Räume`} geändert.</div>` : ""}
  ${!raeume.length ? `<div class="leer">Es gibt noch keine Räume. Lies zuerst einen Grundriss oder eine IFC-Datei ein.<div class="reihe"><button id="einlesen">Grundriss einlesen</button></div></div>` : `
  ${wahl.length || (A && A.zeilen.some((z) => z.art === "neu" || z.art === "anders")) ? `<div class="reihe"><button class="haupt" id="nimm"${wahl.length && !Z.arbeitet ? "" : " disabled"}>${wahl.length ? `Heizlast für ${mehr(wahl.length, "einen Raum", "Räume")} übernehmen` : "Keinen Raum gewählt"}</button></div>` : ""}
  <table><thead><tr><th></th><th>Raum</th><th class="m">Fläche</th><th>beheizt</th><th class="m">Temperatur</th><th class="m">Heizlast</th>${mitAm ? `<th class="m">Auftragsmanager</th>` : ""}<th>Stand</th></tr></thead><tbody>${geschosseSortiert(p).map((x) => { const l = raeume.filter((r) => r.geschoss === x.id); return l.length ? `<tr class="gk"><td></td><td colspan="${mitAm ? 7 : 6}">${esc(x.name)}, ${kz(l.reduce((s, r) => s + (Number(r.heizlast) || 0), 0))} W</td></tr>${l.map(zeile).join("")}` : ""; }).join("")}</tbody></table>
  ${A && A.uebrig.length ? `<p class="leise">Nur im Auftragsmanager: ${esc(A.uebrig.join("; "))}.</p>` : ""}
  <h3>Weiter</h3><div class="reihe"><button id="auslegen"${kannAuslegen(p) && !Z.arbeitet ? "" : ` disabled title="Dafür brauchen die Räume zuerst eine Heizlast"`}>Heizkörper auslegen …</button><label>Einfärben <select id="farbe"><option value="">aus</option>${Object.entries(RAUM_NACH).map(([k, t]) => `<option value="${k}"${Z.farbe && Z.farbe.nach === k ? " selected" : ""}>${esc(t.replace("Räume: ", ""))}</option>`).join("")}</select></label></div>
  ${farbe ? `<div class="legende">${farbe.legende.map((x) => `<span><i style="background:${esc(x.farbe)}"></i>${esc(x.text)} (${x.anzahl})</span>`).join("")}</div><p class="leise">${esc(farbe.hinweis || "")}</p>` : ""}`}</div>`, (s) => {
    const $ = (q) => s.querySelector(q), auf = (q, fn, art = "onclick") => { const e = $(q); if (e) e[art] = fn; };
    auf("#wahl", (e) => { Z.wahl = e.target.value; malen(); }, "onchange"); auf("#nord", async (e) => { const w = e.target.value; await cad.aendern("Nordrichtung", (q) => nordSetzen(q, w)); malen(); }, "onchange");
    auf("#senden", senden); auf("#verbinden", verbinden); auf("#nachsehen", () => nachsehen()); auf("#anderes", async () => { await cad.aendern("Verbindung zum Heizlast-Projekt gelöst", (q) => { loesen(q); }); Z.fuer = ""; Z.wahl = ""; Z.antwort = null; Z.bericht = null; Z.fehler = ""; anfang(); });
    auf("#nimm", () => uebernehmenKlick(wahl)); auf("#auslegen", auslegenDialog); auf("#farbe", (e) => einfaerben(e.target.value), "onchange"); auf("#rohre", () => cad.fenster("routing").catch((e) => cad.meldung(e.message))); auf("#einlesen", () => cad.fenster("einlesen").catch((e) => cad.meldung(e.message)));
    s.querySelectorAll("tr[data-id]").forEach((t) => {
      const id = t.dataset.id; t.querySelector(".zeig").onclick = () => cad.zeigen([id]);
      const n = t.querySelector(".nimm"); if (n) n.onchange = () => { Z.haken.set(id, n.checked); malen(); };
      const w = t.querySelector(".warm"); w.onchange = async () => { await cad.aendern("Raum beheizt", (q) => { const r = q.elemente.find((e) => e.id === id); r.beheizt = w.checked; if (!w.checked) { r.heizlast = null; delete r.heizlastQuelle; delete r.heizlastAngenommen; } }).catch((e) => cad.meldung(e.message)); malen(); };
    });
  });
  document.scrollingElement.scrollTop = y;
}
