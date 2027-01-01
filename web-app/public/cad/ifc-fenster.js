// =====================================================================
//  Fenster „IFC-Gebäude laden“ (für den PC)
//  1. Datei wählen (Revit wandelt cad.revit vorher in IFC um)  2. Geschosse ansehen und wählen  3. in den Plan übernehmen
//  Gelesen wird in einlesen/ifc-gebaeude.js (im Nebenfaden einlesen/ifc-arbeiter.js), hier ist nur die Bedienung.
//  Von cad benutzt: seite, revit, projekt, aendern (mit Anhang für die Hintergründe), ansicht, meldung.
// =====================================================================
import { deckenVorschlag, ifcUebernehmen, istLeer, lageVersetzt, passtZumProjekt, versatzZumProjekt, zieleVorschlagen } from "./einlesen/ifc-gebaeude.js";
import { hintergrundMitRohren, rohrSysteme, rohreZuordnen, stockVon } from "./einlesen/ifc-rohre.js";
import { geraeteGruppen, geraeteZuordnen, hintergrundMitGeraeten } from "./einlesen/ifc-geraete.js";
import { KATALOG, KATALOG_GRUPPEN } from "./katalog.js";
import { grenzen } from "./einlesen/geometrie.js";
import { MEDIEN, STANDARD_LAYER } from "./modell.js";
import { de, innenpunkt, wandRichtung, wandUmriss } from "./einlesen/erkennen.js";
import { wandUmriss as eckUmriss } from "./szene.js";

const h = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const zahl = (t) => { const z = parseFloat(String(t).trim().replace(",", ".")); return Number.isFinite(z) ? z : null; };
const viele = (n, ein, mehr) => `${n} ${n === 1 ? ein : mehr}`;
const STIL = `<style>
.ig{display:flex;height:100%;min-height:560px;font:inherit;color:var(--text,#0f172a);background:var(--weiss,#fff)}
body:has(.ig) #seite{padding:0;height:calc(100vh - var(--kopf,0px))}.ig *{box-sizing:border-box}
.ig-bild{flex:1;min-width:0;display:flex;flex-direction:column}.ig-flaeche{flex:1;min-height:0;position:relative;background:#fff}.ig canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;touch-action:none}.ig canvas:active{cursor:grabbing}
.ig-reiter{display:flex;gap:2px;overflow-x:auto;border-bottom:1px solid var(--rand,#d5dce6);background:var(--flaeche2,#f1f4f8);padding:6px 8px 0;flex:none}
.ig-reiter button{border:1px solid transparent;border-bottom:0;background:none;border-radius:var(--radius,7px) var(--radius,7px) 0 0;padding:7px 12px;white-space:nowrap}.ig-reiter button.an{background:var(--weiss,#fff);border-color:var(--rand,#d5dce6);box-shadow:inset 0 3px 0 var(--marker,#2563eb);font-weight:600}.ig-reiter button.aus{color:var(--text2,#5b6b82);text-decoration:line-through}
.ig-rand{width:408px;flex:none;border-left:1px solid var(--rand,#d5dce6);overflow:auto;padding:16px 16px 0;display:flex;flex-direction:column;gap:16px}
.ig h2{font-size:17px;margin:0;overflow-wrap:anywhere}.ig h3{font-size:14px;margin:0 0 6px;font-weight:650}.ig p{margin:0}.ig .leise{color:var(--text2,#5b6b82);font-size:13px}
.ig button{font:inherit;color:inherit;background:var(--weiss,#fff);border:1px solid var(--rand,#cbd5e1);border-radius:var(--radius,7px);padding:6px 11px;cursor:pointer}.ig button:hover{background:var(--flaeche2,#eef2f7)}.ig button:disabled{opacity:.5;cursor:default}
.ig button:focus-visible,.ig input:focus-visible,.ig select:focus-visible,.ig canvas:focus-visible{outline:2px solid var(--haupt,var(--akzent,#2563eb));outline-offset:1px}
.ig button.haupt{background:var(--haupt,var(--akzent,#2563eb));border-color:var(--haupt,var(--akzent,#2563eb));color:var(--haupt-text,#fff);font-weight:600;padding:9px 14px}
.ig input:not([type=checkbox]),.ig select{font:inherit;color:inherit;background:var(--weiss,#fff);border:1px solid var(--rand,#cbd5e1);border-radius:var(--radius,7px);padding:5px 8px;width:100%;min-width:0}
.ig label{display:block;font-size:13px}.ig label.haken{display:flex;gap:7px;align-items:flex-start;font-size:14px}.ig .reihe{display:flex;gap:8px;align-items:center}.ig .paar{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ig .stand{border-radius:var(--radius,8px);padding:8px 10px;font-size:13px}.ig .gut{background:var(--gruen-hell,#e9f8f1);color:var(--gruen,#065f46)}.ig .warn{background:var(--gelb-hell,#fff4e0);color:var(--gelb,#7c3f00)}.ig .schlecht{background:var(--rot-hell,#fdecec);color:var(--rot,#991b1b)}
.ig-g{border:1px solid var(--rand,#d5dce6);border-bottom:0;padding:8px 10px;display:grid;gap:6px}.ig-g:last-child{border-bottom:1px solid var(--rand,#d5dce6)}.ig-g.gezeigt{background:var(--flaeche2,#f1f4f8)}.ig-g .ig-k{display:grid;grid-template-columns:auto 1fr 78px;gap:8px;align-items:center}.ig-g input[type=checkbox]{width:17px;height:17px;margin:0}
.ig ul{margin:4px 0 0;padding-left:18px;font-size:13px;display:grid;gap:4px}.ig summary{cursor:pointer;font-size:13px;font-weight:650}
.ig-fuss{position:sticky;bottom:0;background:var(--weiss,#fff);border-top:1px solid var(--rand,#d5dce6);margin:auto -16px 0;padding:12px 16px;display:grid;gap:8px}
.ig-start{margin:auto;width:min(560px,100%);padding:32px;display:grid;gap:18px}.ig-ab{border:2px dashed var(--rand,#b9c5d6);border-radius:var(--radius,12px);padding:44px 24px;text-align:center;display:grid;gap:12px;justify-items:center}.ig-ab.drauf{border-color:var(--haupt,var(--akzent,#2563eb));background:var(--flaeche2,#eef3ff)}
.ig-s{border:1px solid var(--rand,#d5dce6);border-bottom:0;padding:8px 10px;display:grid;grid-template-columns:12px 1fr 176px;gap:8px;align-items:center}.ig-s:last-of-type{border-bottom:1px solid var(--rand,#d5dce6)}.ig-s i{width:12px;height:12px;border-radius:50%}.ig-s b{font-weight:600;overflow-wrap:anywhere}
.ig-s.ig-o{grid-template-columns:1fr 176px}.ig-s b{overflow-wrap:anywhere}
.ig progress{width:100%;height:10px;accent-color:var(--haupt,var(--akzent,#2563eb))}
</style>`;

// datei: aus „Grundriss einlesen“ weitergereicht, sonst fragt das Fenster danach
export function oeffnen(cad, datei = null) {
  const S = { name: "", haus: null, wahl: [], zeigt: 0, opt: {}, art: "neu", aufbau: 0.16, decke: 0.2, rot: null, fertig: null, laeuft: false };
  let el = null, arbeiter = null, offen = null, nr = 0, cv = null, sicht = null, ro = null, umwandler = null; const umrisse = new WeakMap(); // Wände mit geschlossenen Ecken, je Geschoss einmal gerechnet
  const weg = () => { if (umwandler) umwandler.abort(); umwandler = null; if (arbeiter) arbeiter.terminate(); arbeiter = null; offen = null; if (ro) ro.disconnect(); ro = null; };

  // ---------- 1. Datei ----------
  function start(fehler = "") {
    weg();
    cad.seite(`${STIL}<div class="ig"><div class="ig-start"><div><h2>IFC-Gebäude laden</h2><p class="leise">Aus dem Modell des Architekten entsteht das Gebäude mit Geschossen, Wänden, Fenstern, Türen und Räumen. Rohre, Geräte und Sanitärgegenstände aus der Datei kannst du danach wie selbst gezeichnete bearbeiten.</p></div>
      ${fehler ? `<div class="stand schlecht" role="alert">${h(fehler)}</div>` : ""}
      <div class="ig-ab"><b>IFC- oder Revit-Datei hier ablegen</b><button class="haupt" data-wahl>Datei wählen</button><span class="leise">*.ifc oder *.ifczip aus ArchiCAD, Allplan, Revit und anderen Programmen<br>*.rvt aus Revit 2015 bis 2027</span><input type="file" accept=".ifc,.ifczip,.rvt" hidden></div>
      <p class="leise">Geeignet sind Architekturmodelle mit Wänden, am besten mit Räumen, und Haustechnikmodelle mit Rohren. Liegen Gebäude und Haustechnik in zwei Dateien, lade zuerst das Gebäude und danach die Haustechnik. Die Datei bleibt auf diesem PC.</p></div></div>`, (w) => {
      el = w; const ab = w.querySelector(".ig-ab"), wahl = w.querySelector("input[type=file]");
      w.querySelector("[data-wahl]").onclick = () => wahl.click();
      wahl.onchange = () => wahl.files[0] && lesen(wahl.files[0]);
      ab.ondragover = (e) => { e.preventDefault(); ab.classList.add("drauf"); }; ab.ondragleave = () => ab.classList.remove("drauf");
      ab.ondrop = (e) => { e.preventDefault(); ab.classList.remove("drauf"); if (e.dataTransfer.files[0]) lesen(e.dataTransfer.files[0]); };
    });
  }
  function rechnen(opt) {
    return new Promise((ok, nein) => {
      const meine = ++nr; offen = { ok, nein };
      arbeiter.onmessage = ({ data }) => {
        if (data.nr !== meine) return;
        if (data.haus) return ok(data.haus);
        if (data.fehler) return nein(new Error(data.fehler));
        const p = el.querySelector("progress"), t = el.querySelector("[data-schritt]"); if (p) p.value = data.anteil; if (t) t.textContent = data.schritt + " …";
      };
      arbeiter.onerror = (e) => { e.preventDefault(); nein(new Error("Diese Datei ist für den Speicher des Fensters zu groß. Bitte ohne Möbel und Haustechnik ausgeben lassen.")); };
      arbeiter.postMessage({ nr: meine, opt });
    });
  }
  async function lesen(d) {
    if (/\.(rfa|rft|rte)$/i.test(d.name)) return start("Das ist eine Revit-Familie oder Vorlage, also ein einzelnes Bauteil und kein Gebäude. Gebraucht wird die Projektdatei (*.rvt).");
    if (/\.(pln|ndw|dwg|dxf|pdf)$/i.test(d.name)) return start(/\.(dwg|dxf|pdf)$/i.test(d.name) ? "Das ist keine IFC-Datei. DWG, DXF und PDF öffnest du mit „Grundriss einlesen“." : "Das ist die Projektdatei des CAD-Programms und keine IFC-Datei. Bitte dort als IFC ausgeben lassen.");
    if (!d.size) return start("Die Datei ist leer.");
    weg(); let revit = null; const name = d.name;
    if (/\.rvt$/i.test(name)) { const r = await umwandeln(d); if (!r) return; ({ datei: d, revit } = r); }
    arbeiter = new Worker(new URL("./einlesen/ifc-arbeiter.js", import.meta.url), { type: "module" }); arbeiter.postMessage({ datei: d, revit });
    Object.assign(S, { name, haus: null, opt: {}, art: "neu", zeigt: 0, rot: null, fertig: null, laeuft: false });
    warten(`Lese „${name}“`);
    try {
      const p = cad.projekt, e = (p.einstellungen || {}).ifc, leer = istLeer(p);
      let haus = null;
      if (!leer && e && e.lage) { haus = await rechnen({ lage: e.lage }); if (passtZumProjekt(p, haus)) { S.art = "wie-bisher"; S.opt = { lage: e.lage }; } else haus = null; }
      haus = haus || (await rechnen({}));
      if (!leer && S.art === "neu") { const v = versatzZumProjekt(p, haus); if (v) { S.opt = { lage: lageVersetzt(haus.lage, v) }; haus = await rechnen(S.opt); S.art = v.sicher ? "angelegt" : "unsicher"; } else if (haus.nurRohre) S.art = "rohre-allein"; }
      setzen(haus); pruefen();
    } catch (f) { console.warn(f); if (offen) start(f.message); }
  }
  // Revit → IFC. Das macht ein eigenes Programm auf diesem PC, hier wird nur gewartet. Liefert null bei Abbruch oder Fehler.
  async function umwandeln(d) {
    if (!cad.revit) { start("Revit-Dateien lassen sich nur im TGA-CAD auf dem PC laden. Bitte das Modell als IFC ausgeben lassen."); return null; }
    const ab = (umwandler = new AbortController()); warten(`Lese „${d.name}“`);
    const p = el.querySelector("progress"), t = el.querySelector("[data-schritt]"); p.removeAttribute("value"); t.textContent = "Revit-Datei wird umgewandelt. Das dauert je nach Größe einige Sekunden bis Minuten …";
    try { const { ifc, ...revit } = await cad.revit(d, ab.signal); if (umwandler !== ab) return null; umwandler = null; return { datei: new Blob([ifc]), revit }; }
    catch (f) { if (umwandler === ab) { console.warn(f); start(f.message); } return null; }
  }
  const warten = (t) => { cad.seite(`${STIL}<div class="ig"><div class="ig-start"><h2>${h(t)}</h2><progress max="1" value="0" aria-label="Fortschritt"></progress><p class="leise" role="status" data-schritt>Datei öffnen …</p><div><button data-ab>Abbrechen</button></div></div></div>`, (w) => { el = w; w.querySelector("[data-ab]").onclick = () => start(); }); };
  function setzen(haus, neuGerechnet = false) {
    haus.datei = S.name; S.haus = haus; if (!neuGerechnet) { S.rohre = haus.nurRohre || !eigene(); S.zu = {}; S.geraete = haus.nurRohre || !eigeneGeraete(); S.zuG = {}; S.mehrG = false; } const ziele = zieleVorschlagen(cad.projekt, haus), v = deckenVorschlag(haus);
    S.wahl = haus.geschosse.map((g, i) => ({ i, an: g.vorschlag !== false, name: g.name, kurz: g.kurz, ziel: ziele[i] })); S.decke = v.decke; S.aufbau = v.aufbau; S.deckentext = v.text; S.deckeSicher = v.sicher;
    S.zeigt = Math.max(0, haus.geschosse.findIndex((g) => Math.abs(g.z) < 0.5)); S.fertig = null; S.rot = null;
  }
  async function neu(opt) { S.opt = opt; warten("Rechne neu"); try { setzen(await rechnen(opt), true); pruefen(); } catch (f) { if (offen) start(f.message); } }

  // ---------- 2. Prüfen ----------
  function pruefen() {
    cad.seite(`${STIL}<div class="ig"><div class="ig-bild"><div class="ig-reiter" role="tablist" aria-label="Geschosse"></div><div class="ig-flaeche"><canvas tabindex="0" aria-label="Grundriss des Geschosses. Mausrad vergrößert, Ziehen verschiebt."></canvas></div></div><div class="ig-rand"></div></div>`, (w) => {
      el = w; cv = w.querySelector("canvas"); sicht = null; ro = new ResizeObserver(() => malen()); ro.observe(cv.parentElement); ziehen(); reiter(); rand(); malen();
    });
  }
  // Rohre der Datei. S.zu: { System: Medium oder "" }, was der Nutzer umgestellt hat. farbe wie im Plan
  const farbe = (m) => ((cad.projekt.layer || STANDARD_LAYER).find((l) => l.id === m) || {}).farbe || "#9aa5a8", systeme = () => rohrSysteme(S.haus, S.zu, cad.projekt), mediumVon = (s) => (S.zu[s.name] != null ? S.zu[s.name] : s.medium);
  function rohrTeil() {
    const H = S.haus, l = systeme(), z = H.rohre && H.rohre.zahl;
    if (!H.rohre) return "";
    const wahl = (s) => { const m = mediumVon(s); return `<select data-sys="${h(s.name)}" aria-label="Gewerk für ${h(s.name || "Rohre ohne System")}"><option value="">nicht übernehmen</option>${Object.entries(MEDIEN).map(([k, x]) => `<option value="${k}"${k === m ? " selected" : ""}>${h(x.name)}</option>`).join("")}</select>`; };
    const offen = S.rohre ? l.filter((s) => !mediumVon(s)) : [];
    return `<section data-rohrteil><h3>Rohre aus der Datei</h3>${l.length ? `<label class="haken" style="margin-bottom:8px"><input type="checkbox" data-rohre${S.rohre ? " checked" : ""}><span>Als bearbeitbare Leitungen übernehmen${eigene() ? `<br><span class="leise">Im Plan sind schon eigene Leitungen. Die Rohre aus der Datei kommen dann dazu, auch wenn sie an derselben Stelle liegen.</span>` : ""}</span></label>
      ${S.rohre ? `<div>${l.map((s) => `<div class="ig-s"><i style="background:${farbe(mediumVon(s))}"></i><div><b>${h(s.name || "ohne System")}</b><br><span class="leise">${viele(s.anzahl, "Rohr", "Rohre")}, ${de(s.laenge, 0)} m, DN ${s.dn[0] === s.dn[1] ? s.dn[0] : `${s.dn[0]} bis ${s.dn[1]}`}</span></div>${wahl(s)}</div>`).join("")}</div>
      ${offen.length ? `<p class="leise" style="margin-top:6px">${offen.length === l.length ? "Für kein System ist ein Gewerk gewählt." : `Ohne Gewerk: ${offen.map((s) => `„${h(s.name || "ohne System")}“`).join(", ")}.`} Diese Rohre liegen als graue Linien im Hintergrund.</p>` : ""}
      <p class="leise" style="margin-top:6px">Bögen und Abzweige zeichnet das CAD selbst. Die Nennweite ist aus dem Durchmesser in der Datei bestimmt und bleibt beim Berechnen stehen. Die Rohrart steht nicht sicher in der Datei, bitte prüfen.${z.gebogen ? ` ${viele(z.gebogen, "gebogenes oder biegsames Rohr ist", "gebogene oder biegsame Rohre sind")} mit geraden Stücken nachgebaut.` : ""}</p>` : ""}` : `<p class="leise">In der Datei ist kein Rohr lesbar.</p>`}</section>`;
  }
  // Geräte, Sanitärgegenstände und Armaturen, je Typ eine Zeile. S.zuG: { Typ: Art im Katalog oder "" }, was der Nutzer umgestellt hat
  const eigeneGeraete = () => cad.projekt.elemente.some((e) => e.typ === "gegenstand" && !(e.datei && e.datei.spur)), auswahlArten = Object.entries(KATALOG_GRUPPEN).map(([k, name]) => [name, Object.values(KATALOG).filter((x) => x.gruppe === k && x.art !== "eigenes").map((x) => [x.art, x.name])]).filter(([, l]) => l.length);
  function geraeteTeil() {
    const H = S.haus, l = geraeteGruppen(H, S.zuG); if (!l.length) return "";
    const wahl = (g) => `<select data-ger="${h(g.key)}" aria-label="Was ist ${h(g.name)}"><option value="">nicht übernehmen</option><option value="eigenes"${g.art === "eigenes" ? " selected" : ""}>Eigenes Bauteil</option>${auswahlArten.map(([n, a]) => `<optgroup label="${h(n)}">${a.map(([k, t]) => `<option value="${k}"${k === g.art ? " selected" : ""}>${h(t)}</option>`).join("")}</optgroup>`).join("")}</select>`;
    const zeile = (g) => `<div class="ig-s ig-o"><div><b>${h(g.name)}</b><br><span class="leise">${g.anzahl} Stück, ${g.verschieden ? "verschiedene Größen" : `${g.masse.map((x) => de(x * 100, 0)).join(" × ")} cm`}${g.sicher || !g.art || g.art === "eigenes" ? "" : `<br>Nach Größe und Lage geraten, bitte prüfen`}</span></div>${wahl(g)}</div>`, kurz = l.length > 8 ? 6 : l.length, unbekannt = l.some((g) => g.art === "eigenes"), feuer = l.some((g) => !g.art);
    return `<section data-geraeteteil><h3>Geräte und Sanitärgegenstände aus der Datei</h3><label class="haken" style="margin-bottom:8px"><input type="checkbox" data-geraete${S.geraete ? " checked" : ""}><span>Als bearbeitbare Gegenstände übernehmen${eigeneGeraete() ? `<br><span class="leise">Im Plan stehen schon eigene Gegenstände. Die aus der Datei kommen dann dazu, auch wenn sie an derselben Stelle stehen.</span>` : ""}</span></label>
      ${S.geraete ? `<div>${l.slice(0, kurz).map(zeile).join("")}</div>${l.length > kurz ? `<details data-mehr="g"${S.mehrG ? " open" : ""} style="margin-top:6px"><summary>${l.length - kurz} weitere Typen</summary><div style="margin-top:6px">${l.slice(kurz).map(zeile).join("")}</div></details>` : ""}
      <p class="leise" style="margin-top:6px">${unbekannt ? "Als „Eigenes Bauteil“ kommt ein Gerät mit seinem Namen und seinen echten Maßen. " : ""}${feuer ? "Was du nicht übernimmst, liegt als Umriss im Hintergrund. " : ""}${H.rohre && H.rohre.teile.length ? "Welches Rohr wohin gehört, steht nicht in der Datei. Angeschlossen wird, was mit einem Rohrende am Gerät liegt. " : ""}Leistungen stehen nicht in der Datei, die trägst du danach in den Eigenschaften ein.</p>` : ""}</section>`;
  }
  function fehltTeil() {
    const H = S.haus, z = (H.rohre || {}).zahl || {}, l = [], krumm = H.rohre ? H.rohre.krumm.length : 0; if (krumm) l.push(viele(krumm, "Rohr ohne lesbare Form", "Rohre ohne lesbare Form")); if (z.kanaele) l.push(`${viele(z.kanaele, "Lüftungskanal", "Lüftungskanäle")} samt Formteilen und Auslässen`);
    return l.length ? `<p class="leise" data-fehlt>Noch nicht übernommen: ${l.join(", ")}.</p>` : "";
  }
  const eigene = () => cad.projekt.elemente.some((e) => (e.typ === "leitung" || e.typ === "strang") && !(e.datei && e.datei.spur)); // selbst gezeichnete Leitungen
  const raumhoehe = (g) => (g.hoehe ? g.hoehe - S.aufbau - S.decke : g.raumhoehe);
  function reiter() {
    const r = el.querySelector(".ig-reiter"); r.innerHTML = S.haus.geschosse.map((g, i) => `<button role="tab" data-r="${i}" aria-selected="${i === S.zeigt}" class="${i === S.zeigt ? "an" : ""}${S.wahl[i].an ? "" : " aus"}">${h(S.wahl[i].kurz)}</button>`).join("");
    for (const b of r.querySelectorAll("button")) b.onclick = () => zeige(+b.dataset.r);
  }
  const zeige = (i) => { S.zeigt = i; reiter(); for (const x of el.querySelectorAll(".ig-g")) x.classList.toggle("gezeigt", +x.dataset.i === i); malen(); };
  function rand() {
    const r = el && el.querySelector(".ig-rand"); if (!r) return;
    const H = S.haus, an = S.wahl.filter((w) => w.an), l = an.map((w) => H.geschosse[w.i]), oben = r.scrollTop, voll = !istLeer(cad.projekt), summe = (f) => l.reduce((s, g) => s + f(g), 0), warn = H.hinweise.filter((x) => x.stufe === "warnung"), info = H.hinweise.filter((x) => x.stufe !== "warnung");
    const alteRohre = (S.rohre && H.rohre || S.geraete && H.geraete.length) && cad.projekt.elemente.some((e) => e.datei && e.datei.spur), grad = Math.abs(H.lage.drehung) > 0.05, doppelt = an.filter((w) => w.ziel && an.some((x) => x !== w && x.ziel === w.ziel)), eng = H.nurRohre ? [] : l.filter((g) => raumhoehe(g) < 1.8), nichts = H.nurRohre && !(S.rohre && systeme().some(mediumVon)) && !(S.geraete && geraeteGruppen(H, S.zuG).some((g) => g.art));
    const lagetext = { "wie-bisher": H.nurRohre ? "Die Rohre liegen an derselben Stelle wie in der Gebäudedatei." : "Das Haus liegt genau dort, wo es beim letzten Laden lag. Leitungen passen weiter dazu.", "rohre-allein": "In der Datei sind keine Wände. Ob die Rohre im Gebäude richtig liegen, lässt sich deshalb nicht erkennen. Bitte in der Vorschau prüfen.", angelegt: "Das Haus ist an die Wände im Plan angelegt.", unsicher: "Das Haus passt nicht eindeutig zu den Wänden im Plan. Bitte die Lage nach dem Übernehmen prüfen." }[S.art];
    r.innerHTML = `<div class="reihe" style="justify-content:space-between;align-items:flex-start"><div style="flex:1;min-width:0"><h2>${h(S.name)}</h2><p class="leise">${h([H.programm, H.schema.replace("IFC2X3", "IFC2x3"), `Maße in ${H.einheit}`].filter(Boolean).join(", "))}</p></div><button data-neu style="flex:none">Andere Datei</button></div>
      ${H.gebaeude.length > 1 ? `<label>Gebäude in der Datei<select data-haus>${H.gebaeude.map((g) => `<option value="${g.id}"${g.id === H.gewaehlt ? " selected" : ""}>${h(g.name)} (${g.menge} Wände)</option>`).join("")}</select></label>` : ""}
      ${warn.length ? `<div style="display:grid;gap:6px">${warn.map((x) => `<div class="stand warn">${h(x.text)}</div>`).join("")}</div>` : ""}
      <section><h3>Geschosse</h3><div>${H.geschosse.map((g, i) => { const w = S.wahl[i], n = (a) => g.oeffnungen.filter((o) => o.art === a).length; return `<div class="ig-g${i === S.zeigt ? " gezeigt" : ""}" data-i="${i}"><div class="ig-k"><input type="checkbox" data-an="${i}" aria-label="${h(w.name)} laden"${w.an ? " checked" : ""}><input data-name="${i}" aria-label="Name" value="${h(w.name)}"><input data-kurz="${i}" aria-label="Kürzel" value="${h(w.kurz)}" maxlength="6"></div>
        <p class="leise">Fußboden bei ${de(g.z)} m, Raumhöhe ${de(raumhoehe(g))} m<br>${H.nurRohre ? "Keine Wände in der Datei" : `${viele(g.waende.length, "Wand", "Wände")}, ${n("fenster")} Fenster, ${viele(n("tuer"), "Tür", "Türen")}, ${viele(g.raeume.length, "Raum", "Räume")}`}</p>
        ${voll && w.an ? `<label>Übernehmen als<select data-ziel="${i}"><option value="">neues Geschoss</option>${cad.projekt.geschosse.map((x) => `<option value="${h(x.id)}"${w.ziel === x.id ? " selected" : ""}>${h(x.name)}${H.nurRohre ? "" : " ersetzen"}</option>`).join("")}</select></label>` : ""}</div>`; }).reverse().join("")}</div></section>
      ${rohrTeil()}${geraeteTeil()}${fehltTeil()}
      <section${H.nurRohre && voll ? " hidden" : ""}><h3>Decken</h3><div class="paar"><label>Rohdecke (m)<input data-d="decke" inputmode="decimal" value="${de(S.decke, 3)}"></label><label>Fußbodenaufbau (m)<input data-d="aufbau" inputmode="decimal" value="${de(S.aufbau, 3)}"></label></div><p class="leise" style="margin-top:6px">${h(S.deckentext)} Danach richten sich Leitungen unter der Decke und Deckendurchbrüche.</p></section>
      ${lagetext || (S.art === "neu" && (grad || S.opt.drehen === false)) ? `<section><h3>Lage</h3>${lagetext ? `<p class="${["unsicher", "rohre-allein"].includes(S.art) ? "stand warn" : "leise"}">${lagetext}</p>` : `<label class="haken"><input type="checkbox" data-drehen${S.opt.drehen === false ? "" : " checked"}><span>Haus gerade drehen${grad ? ` (${de(Math.abs(H.lage.drehung), 1)}°)` : ""}<br><span class="leise">Nordpfeil und IFC-Ausgabe drehen richtig mit.</span></span></label>`}</section>` : ""}
      ${info.length ? `<details${S.mehr ? " open" : ""}><summary>${viele(info.length, "Hinweis", "Hinweise")} zur Datei</summary><ul>${info.map((x) => `<li>${h(x.text)}</li>`).join("")}</ul></details>` : ""}
      <div class="ig-fuss">${S.rot ? `<div class="stand schlecht" role="alert">${h(S.rot)}</div>` : S.fertig ? `<div class="stand gut" role="status">${h(S.fertig)}</div>` : ""}
        ${doppelt.length ? `<div class="stand schlecht">Zwei Geschosse sollen dasselbe Geschoss ersetzen. Bitte bei einem ein anderes wählen.</div>` : eng.length ? `<div class="stand schlecht">Mit dieser Deckendicke bleibt in „${h(eng[0].name)}“ nur ${de(raumhoehe(eng[0]))} m Raumhöhe.</div>` : ""}
        ${nichts ? `<p class="leise">Bitte mindestens ein System oder ein Gerät übernehmen.</p>` : an.length ? `<p class="leise">${viele(an.length, "Geschoss", "Geschosse")}${H.nurRohre ? "" : ` mit ${viele(summe((g) => g.raeume.length), "Raum", "Räumen")} und ${viele(summe((g) => g.waende.length), "Wand", "Wänden")}`}${voll && an.some((w) => w.ziel) ? `. ${H.nurRohre ? "Das Gebäude im Plan bleibt, wie es ist." : "Leitungen und Gegenstände bleiben liegen."}${alteRohre ? " Rohre und Geräte aus dieser Datei werden erneuert, von dir geänderte bleiben." : ""}` : ""}</p>` : `<p class="leise">Bitte mindestens ein Geschoss ankreuzen.</p>`}
        <div class="reihe"><button class="haupt" style="flex:1" data-rein${S.laeuft || !an.length || doppelt.length || eng.length || nichts ? " disabled" : ""}>${S.laeuft ? "Übernehme …" : S.fertig ? "Noch einmal übernehmen" : "In den Plan übernehmen"}</button>${S.fertig ? "<button data-dreid>In 3D ansehen</button>" : ""}</div></div>`;
    r.scrollTop = oben;
    const auf = (s, ev, fn) => { for (const x of r.querySelectorAll(s)) x[ev] = () => fn(x); }, geaendert = () => { S.fertig = null; S.rot = null; };
    auf("[data-neu]", "onclick", () => start()); auf("[data-haus]", "onchange", (x) => { S.art = "neu"; neu({ gebaeude: +x.value }); });
    auf("[data-an]", "onchange", (x) => { S.wahl[x.dataset.an].an = x.checked; geaendert(); reiter(); rand(); });
    auf("[data-name]", "onchange", (x) => { const w = S.wahl[x.dataset.name]; w.name = x.value.trim().slice(0, 60) || w.name; geaendert(); rand(); });
    auf("[data-kurz]", "onchange", (x) => { const w = S.wahl[x.dataset.kurz]; w.kurz = x.value.trim() || w.kurz; geaendert(); reiter(); rand(); });
    auf("[data-ziel]", "onchange", (x) => { S.wahl[x.dataset.ziel].ziel = x.value || null; geaendert(); rand(); });
    auf("[data-d]", "onchange", (x) => { const z = zahl(x.value), [a, b] = x.dataset.d === "decke" ? [0.05, 1] : [0, 0.6]; if (z != null && z >= a && z <= b) { S[x.dataset.d] = z; S.deckentext = "Von Hand eingetragen."; geaendert(); } else cad.meldung(`Bitte einen Wert zwischen ${de(a)} und ${de(b)} m eintragen.`); rand(); });
    auf("[data-rohre]", "onchange", (x) => { S.rohre = x.checked; geaendert(); rand(); malen(); }); auf("[data-sys]", "onchange", (x) => { S.zu[x.dataset.sys] = x.value; geaendert(); rand(); malen(); });
    auf("[data-geraete]", "onchange", (x) => { S.geraete = x.checked; geaendert(); rand(); malen(); }); auf("[data-ger]", "onchange", (x) => { S.zuG[x.dataset.ger] = x.value; geaendert(); rand(); malen(); });
    auf("[data-drehen]", "onchange", (x) => neu({ ...S.opt, drehen: x.checked ? undefined : false }));
    auf("details", "ontoggle", (x) => { if (x.dataset.mehr === "g") S.mehrG = x.open; else S.mehr = x.open; }); auf("[data-rein]", "onclick", () => rein()); auf("[data-dreid]", "onclick", () => cad.ansicht(true));
    auf(".ig-g", "onclick", (x) => { if (+x.dataset.i !== S.zeigt) zeige(+x.dataset.i); });
  }

  // ---------- Vorschau ----------
  function ziehen() {
    let z = null;
    cv.onpointerdown = (e) => { z = [e.offsetX, e.offsetY]; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = (e) => { if (!z || !sicht) return; sicht.x += e.offsetX - z[0]; sicht.y += e.offsetY - z[1]; z = [e.offsetX, e.offsetY]; malen(); };
    cv.onpointerup = cv.onpointercancel = () => { z = null; };
    cv.ondblclick = () => { sicht = null; malen(); };
    cv.onwheel = (e) => { e.preventDefault(); if (!sicht) return; const f = Math.exp(-e.deltaY * 0.0015), n = Math.max(2, Math.min(800, sicht.z * f)), q = n / sicht.z; sicht = { z: n, x: e.offsetX - (e.offsetX - sicht.x) * q, y: e.offsetY - (e.offsetY - sicht.y) * q }; malen(); };
  }
  const bestand = () => cad.projekt.elemente.filter((e) => e.typ === "wand" && S.wahl.some((w) => w.ziel === e.geschoss)).flatMap(wandUmriss);
  function malen() {
    const g = S.haus && S.haus.geschosse[S.zeigt]; if (!cv || !cv.isConnected || !g) return;
    const b = cv.clientWidth, t = cv.clientHeight, d = devicePixelRatio || 1; if (!b || !t) return; cv.width = b * d; cv.height = t * d;
    if (!sicht) { // für alle Geschosse gleich, dann liegen sie beim Umschalten übereinander
      const u = grenzen(S.haus.geschosse.flatMap((q) => [...q.waende.flatMap(wandUmriss), ...q.raeume.flatMap((r) => r.umriss)]).concat(S.haus.nurRohre ? [...S.haus.rohre.teile.flatMap((r) => [r.a, r.b]), ...bestand()] : [])), z = Math.min((b - 60) / Math.max(1, u.x2 - u.x1), (t - 60) / Math.max(1, u.y2 - u.y1)); sicht = { z, x: b / 2 - ((u.x1 + u.x2) / 2) * z, y: t / 2 + ((u.y1 + u.y2) / 2) * z };
    }
    const x = cv.getContext("2d"), X = (p) => sicht.x + p[0] * sicht.z, Y = (p) => sicht.y - p[1] * sicht.z, bahn = (p) => { x.beginPath(); p.forEach((q, i) => (i ? x.lineTo(X(q), Y(q)) : x.moveTo(X(q), Y(q)))); x.closePath(); };
    x.setTransform(d, 0, 0, d, 0, 0); x.fillStyle = "#fff"; x.fillRect(0, 0, b, t);
    for (const r of g.raeume) { bahn(r.umriss); x.fillStyle = r.unsicher ? "#fdf3de" : "#eef3f4"; x.fill(); }
    if (g.hintergrund) { x.strokeStyle = "#b8c0c2"; x.lineWidth = 0.8; x.beginPath(); for (const [x1, y1, x2, y2] of g.hintergrund.linien) { x.moveTo(X([x1]), sicht.y - y1 * sicht.z); x.lineTo(X([x2]), sicht.y - y2 * sicht.z); } x.stroke(); }
    if (S.haus.nurRohre) for (const w of cad.projekt.elemente) if (w.typ === "wand" && w.geschoss === S.wahl[S.zeigt].ziel) { bahn(wandUmriss(w)); x.fillStyle = "#c9d0d2"; x.fill(); } // das Gebäude, das schon im Plan steht
    if (!umrisse.has(g)) umrisse.set(g, g.waende.map((w) => eckUmriss(w, g.waende)));
    for (const [i, w] of g.waende.entries()) { bahn(umrisse.get(g)[i]); x.fillStyle = x.strokeStyle = w.art === "aussen" ? "#3b4649" : "#7d898c"; x.lineWidth = 1; x.fill(); x.stroke(); }
    const nachId = new Map(g.waende.map((w) => [w.id, w]));
    for (const o of g.oeffnungen) {
      const w = nachId.get(o.wand); if (!w) continue; const [c, s] = wandRichtung(w), at = (u) => [w.a[0] + c * u, w.a[1] + s * u], a = at(o.abstand - o.breite / 2), e = at(o.abstand + o.breite / 2);
      bahn(wandUmriss({ a, b: e, dicke: w.dicke })); x.fillStyle = "#fff"; x.fill(); if (o.art === "fenster") { x.strokeStyle = "#00707a"; x.lineWidth = 1.4; x.stroke(); }
      if (!o.durchgang) { x.beginPath(); x.moveTo(X(a), Y(a)); x.lineTo(X(e), Y(e)); x.strokeStyle = o.art === "fenster" ? "#00707a" : "#cc5a00"; x.lineWidth = o.art === "fenster" ? 1.4 : 2.5; x.stroke(); }
    }
    if (S.haus.rohre) { // jedes Rohr in der Farbe seines Gewerks, senkrechte als Punkt
      x.lineCap = "round";
      for (const r of rohreZuordnen(S.haus, S.zu, cad.projekt)) {
        if (stockVon(S.haus, (r.a[2] + r.b[2]) / 2) !== S.zeigt) continue; const lang = Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1]); x.strokeStyle = x.fillStyle = S.rohre && r.medium ? farbe(r.medium) : "#9aa5a8"; x.lineWidth = Math.max(1.6, (r.dn / 1000) * sicht.z); x.beginPath();
        if (lang > 0.02) { x.moveTo(X(r.a), Y(r.a)); x.lineTo(X(r.b), Y(r.b)); x.stroke(); } else { x.arc(X(r.a), Y(r.a), Math.max(2.2, (r.dn / 2000) * sicht.z), 0, 7); x.fill(); }
      }
      x.lineCap = "butt";
    }
    for (const o of geraeteZuordnen(S.haus, S.zuG)) if (o.stock === S.zeigt) { const an = S.geraete && o.art; bahn(o.ecken); x.fillStyle = an ? "rgba(0,112,122,.18)" : "rgba(154,165,168,.15)"; x.fill(); x.strokeStyle = an ? "#00707a" : "#9aa5a8"; x.lineWidth = 1.3; x.stroke(); }
    x.textAlign = "center"; x.textBaseline = "middle"; const schrift = getComputedStyle(cv).fontFamily;
    for (const r of g.raeume) { const u = grenzen(r.umriss), m = innenpunkt(r.umriss), platz = (u.x2 - u.x1) * sicht.z, name = [r.nr, r.name].filter(Boolean).join(" "); x.font = `12px ${schrift}`; if (x.measureText(name).width > platz * 1.1) x.font = `9.5px ${schrift}`; if (x.measureText(name).width > platz * 1.1 || (u.y2 - u.y1) * sicht.z < 14) continue; x.fillStyle = "#1a2224"; x.fillText(name, X(m), Y(m) - ((u.y2 - u.y1) * sicht.z > 34 ? 7 : 0)); if ((u.y2 - u.y1) * sicht.z > 34) { x.fillStyle = "#566164"; x.fillText(`${de(r.flaeche, 1)} m²`, X(m), Y(m) + 8); } }
  }

  // ---------- 3. Übernehmen ----------
  const rohrBericht = (r) => (!r ? "" : [r.leitungen + r.straenge ? `${viele(r.rohre, "Rohr ist", "Rohre sind")} jetzt ${[r.leitungen && viele(r.leitungen, "Leitung", "Leitungen"), r.straenge && viele(r.straenge, "Steigstrang", "Steigstränge")].filter(Boolean).join(" und ")}. Anklicken, ziehen und ändern geht wie bei selbst gezeichneten.` : "",
    r.behalten ? `${viele(r.behalten, "geändertes Teil ist", "geänderte Teile sind")} geblieben.` : "", r.ausgelassen ? `${viele(r.ausgelassen, "Rohr liegt", "Rohre liegen")} in Geschossen ohne Haken und ${r.ausgelassen === 1 ? "fehlt" : "fehlen"}.` : ""].filter(Boolean).join(" "));
  const geraeteBericht = (g) => { if (!g) return ""; const n = g.geraete + g.armaturen; return [n ? `${viele(n, "Gerät oder Gegenstand ist", "Geräte und Gegenstände sind")} im Plan${g.angeschlossen ? `, ${g.angeschlossen} davon an Rohren angeschlossen` : ""}.` : "", g.behalten ? `${viele(g.behalten, "von dir geänderter Gegenstand ist", "von dir geänderte Gegenstände sind")} geblieben.` : "", g.ausgelassen ? `${viele(g.ausgelassen, "Gerät steht", "Geräte stehen")} in Geschossen ohne Haken und ${g.ausgelassen === 1 ? "fehlt" : "fehlen"}.` : ""].filter(Boolean).join(" "); };
  async function rein() {
    S.laeuft = true; S.rot = null; rand(); const haus = S.haus, wahl = S.wahl.filter((w) => w.an).map(({ i, ziel, name, kurz }) => ({ i, ziel, name, kurz })), { aufbau, decke } = S, rohre = S.rohre && { ...S.zu }, geraete = S.geraete && { ...S.zuG }, grund = haus.geschosse.map((_, i) => hintergrundMitGeraeten(haus, i, hintergrundMitRohren(haus, i, S.zu, S.rohre), S.zuG, S.geraete));
    try {
      const aus = await cad.aendern("IFC-Gebäude laden", (p) => ifcUebernehmen(p, haus, { geschosse: wahl, aufbau, decke, rohre, geraete }), { anhang: (l) => l.filter((x) => grund[x.i]).map((x) => ({ h: { art: "vektor", quelle: haus.nurRohre ? "ifc-rohre" : "ifc", name: S.name, geschoss: x.id, p: [0, 0], breite: 0, hoehe: 0 }, inhalt: grund[x.i] })) });
      for (const x of aus) S.wahl[x.i].ziel = x.id; // ein zweiter Klick ersetzt dieselben Geschosse
      S.art = S.art === "neu" ? "geladen" : S.art; S.opt = { ...S.opt, lage: haus.lage };
      S.fertig = [haus.nurRohre ? "" : `${viele(aus.length, "Geschoss ist", "Geschosse sind")} im Plan.`, rohrBericht(aus.rohre), geraeteBericht(aus.geraete), haus.nurRohre || (aus.rohre && aus.rohre.rohre) ? "" : "Weiter geht es in FreeCAD, zum Beispiel mit „Leitungen verlegen“."].filter(Boolean).join(" "); cad.meldung(haus.nurRohre ? "Haustechnik übernommen" : "Gebäude übernommen");
    } catch (f) { console.warn(f); S.fertig = null; S.rot = "Übernehmen hat nicht geklappt: " + f.message; }
    S.laeuft = false; rand();
  }
  datei ? lesen(datei) : start(); // erst hier: lesen() braucht alles darüber
}
