// =====================================================================
//  TGA-CAD – Reiter „In 3D“ im Fenster „Leitungen verlegen“ (nur Bedienung)
//  Gerechnet wird in routing-3d.js, geprüft in pruefen-3d.js. reiter3d(f) bekommt die Helfer aus verlegen.js und
//  liefert { seite, binde, bauSeite, bauBinde, projektNeu }.
// =====================================================================
import { MEDIEN, GEWERKE, geschoss as geschossVon, geschosseSortiert } from "./modell.js";
import { REIHENFOLGE, anschlussListe, anwenden, istAuto, regelnAus, vonHandGeaendert } from "./routing.js";
import { anwenden3d, hoehenNeu, unterschied3d, vorschlaege3d } from "./routing-3d.js";
import { verlegen3dMitKi } from "./routing-ki.js";
import { pruefen3d } from "./pruefen-3d.js";
import { platzText } from "./platz-text.js";
import { kiPruefung } from "./ki-pruefung.js";
import { herkunft } from "./praxisregeln.js";
import { BAUREGELN, bauAus } from "./hoehen.js";
import { geplante, nachVerlegen } from "./durchbrueche.js";
import { autoBeschriften } from "./bearbeiten.js";
import { werteFehler } from "./rechnen/werte.js";

// Schlitze für Rohre in der Wand gleich mit einzeichnen. Sind schon Durchbrüche geplant, ziehen sie mit und werden beschriftet wie die anderen.
export function schlitzeDazu(p) {
  const mitText = p.elemente.some((e) => e.typ === "text" && e.bezug && geplante(p).some((x) => x.id === e.bezug)), { ids } = nachVerlegen(p);
  if (mitText) for (const g of p.geschosse) { const neu = geplante(p).filter((x) => x.geschoss === g.id && ids.includes(x.id)).map((x) => x.id); if (neu.length) autoBeschriften(p, g.id, { ids: neu }); }
}

const TG = ["abwasser", "trinkwasser", "heizung"], ART = { stoss: "Zusammenstoß", gefaelle: "Gefälle", lage: "Lage", oeffnung: "Tür oder Fenster", durchbruch: "Durchbruch", schlitz: "Wandschlitz", praxis: "Baustelle", schutzabstand: "Wärmepumpe" };

export function reiter3d({ Z, esc, komma, auf, laeuft, zeichnen, sperre, knopfText, absturz, kiText, frage, waehlen }) {
  const D = { haus: true, gewerke: new Set(TG), ersetzen: false, erg: null, pruef: null, blick: null };
  const P = () => Z.cad.projekt, gids = () => (D.haus || !Z.cad.geschoss ? geschosseSortiert(P()).map((g) => g.id) : [Z.cad.geschoss]);
  const routing = () => (P().einstellungen || {}).routing;
  const enden = (g) => { const s = new Set(); for (const m of REIHENFOLGE) if (m !== "mw" && MEDIEN[m].gewerk === g) for (const gid of gids()) for (const x of anschlussListe(P(), gid, m).enden) s.add(x.el.id); return s.size; };
  const leitungen = () => P().elemente.filter((e) => e.typ === "leitung" && gids().includes(e.geschoss) && D.gewerke.has(MEDIEN[e.medium].gewerk));
  const dreid = (e) => istAuto(e) && e.auto.dreid;
  const medien = () => REIHENFOLGE.filter((m) => m !== "mw" && D.gewerke.has(MEDIEN[m].gewerk) && gids().some((gid) => anschlussListe(P(), gid, m).enden.length));
  const pruefen = () => { D.pruef = pruefen3d(P(), { geschosse: gids(), praxis: true }); };
  const zeig = (ids) => (ids && ids.length ? ` <button class="link" data-zeig="${esc(ids.join())}">In der Zeichnung zeigen</button>` : "");

  function seite() {
    const viele = P().geschosse.length > 1, zahl = Object.fromEntries(TG.map((g) => [g, enden(g)])), leer = !TG.some((g) => zahl[g]);
    const alle = leitungen(), hand = alle.filter((e) => !istAuto(e) || vonHandGeaendert(e)).length, auto = alle.filter(dreid).length;
    return `<p class="leise">Legt Leitungen mit echten Höhen: im Fußboden, in der Vorwand, unter der Decke, Abwasser mit durchgehendem Gefälle. Kreuzende Leitungen weichen sich aus. Der Grundriss bleibt ein normaler Plan.</p>
    ${leer ? `<ul><li class="warn">Es gibt noch nichts anzuschließen. Setze zuerst Gegenstände. <button class="link" data-tab="platzieren">Gegenstände setzen</button></li></ul>` : ""}
    ${viele ? `<h3>Wo</h3><label class="z"><input type="radio" name="d3-wo" value="haus" ${D.haus ? "checked" : ""}><span>Ganzes Haus, alle ${P().geschosse.length} Geschosse</span></label>
    <label class="z"><input type="radio" name="d3-wo" value="geschoss" ${D.haus ? "" : "checked"}><span>Nur ${esc((geschossVon(P(), Z.cad.geschoss) || {}).name || "dieses Geschoss")}</span></label>` : ""}
    <h3>Was</h3>${TG.map((g) => `<label class="z"><input type="checkbox" data-d3-gewerk="${g}" ${D.gewerke.has(g) && zahl[g] ? "checked" : ""} ${zahl[g] ? "" : "disabled"}><span>${GEWERKE[g]}</span><span class="leise" style="flex:none">${zahl[g] ? zahl[g] + (zahl[g] === 1 ? " Anschluss" : " Anschlüsse") : "nichts anzuschließen"}</span></label>`).join("")}
    ${hand ? `<label class="z"><input type="checkbox" data-d3-ersetzen ${D.ersetzen ? "checked" : ""}><span>${hand === 1 ? "Die eine von Hand gezeichnete Leitung" : `Die ${hand} von Hand gezeichneten Leitungen`} ersetzen<br><span class="leise">Ohne Haken bleiben sie stehen und behalten ihre Höhe.</span></span></label>` : ""}
    <label class="z"><input type="checkbox" data-ki ${Z.ki ? "checked" : ""}><span>KI mitdenken lassen<br><span class="leise">Eine Anfrage je Geschoss, ${Z.cad.buero ? "zählt zu eurer Monatsgrenze" : "kostet Tokens"}. Gezeichnet und geprüft wird immer mit festen Regeln.</span></span></label>
    ${Z.ki ? `<label class="leise">Was soll die KI beachten? (freiwillig)<textarea data-hinweis rows="2" maxlength="1000" placeholder="z. B. Heizung unter der Decke im Flur">${esc(Z.hinweis)}</textarea></label>` : ""}
    <div class="reihe"><button class="haupt" data-d3-los ${leer || !medien().length || Z.laeuft ? "disabled" : ""}>${knopfText(auto ? "Neu in 3D verlegen" : "In 3D verlegen")}</button>
      <button data-d3-loesungen ${leer || !medien().length || Z.laeuft ? "disabled" : ""}>Lösungen durchschalten</button></div>
    ${alle.length ? `<div class="reihe"><button data-ansicht="dreid">3D ansehen</button><button data-ansicht="plan">Grundriss ansehen</button></div>` : ""}
    ${absturz()}<div aria-live="polite">${D.erg ? ergebnis(D.erg) : ""}</div>
    <h3>Prüfung</h3>${D.pruef ? pruefung() : `<p class="leise">Sucht Zusammenstöße, fehlendes Gefälle, Durchbrüche an falscher Stelle und was sich auf der Baustelle so nicht bauen lässt, auch bei selbst gezeichneten Leitungen.</p>`}
    <div class="reihe"><button data-d3-pruefen ${sperre()}>${D.pruef ? "Noch einmal prüfen" : "Jetzt prüfen"}</button>${auto ? `<button data-d3-hoehen ${sperre()} title="Die Wege im Grundriss bleiben, nur die Höhen werden neu abgestimmt. Sinnvoll nach dem Berechnen.">Höhen neu ordnen</button>` : ""}${eng() ? `<button class="haupt" data-d3-platz ${sperre()} title="Erst neue Höhen, dann neue Wege für die beteiligten Wasser- und Heizungsleitungen. Was du von Hand gezeichnet oder festgehalten hast, bleibt.">Enge Stellen lösen</button>` : ""}${alle.length && (Z.cad.verbunden || Z.cad.buero) ? `<button data-d3-blick ${sperre()} title="Eine Anfrage fürs ganze Haus. Die KI ändert nichts, sie nennt nur, was fachlich nicht passt.">KI drüberschauen lassen</button>` : ""}</div>${blick()}${eng() ? `<p class="leise">Nach dem Berechnen sind Rohre oft dicker als beim Verlegen gedacht, dann wird es an Kreuzungen eng. „Enge Stellen lösen“ sucht neue Höhen und, wo nötig, neue Wege. Das dauert höchstens etwa eine Minute. Was dann noch offen ist, steht im Ergebnis.</p>` : ""}
    <p class="leise">Höhen, Platzbedarf und Abstände sind Erfahrungswerte und nicht mit der Norm geprüft. Um Heizkörper und Heizgeräte laufen die Leitungen herum, andere Möbel und Formstücke zählen nicht als Hindernis. Ändern unter <button class="link" data-tab="regeln">Einstellungen</button>.</p>`;
  }
  function ergebnis(e) {
    const hinweise = e.hinweise.filter((h) => !h.regel || !D.pruef || !D.pruef.meldungen.some((x) => x.regel === h.regel)); // steht sonst gleich noch einmal unter „Prüfung“
    const m = Object.keys(e.bilanz), farbe = (x) => (P().layer.find((l) => l.id === x) || {}).farbe || "#888", lagen = (x) => [...new Set(Object.values(e.lagen).map((g) => g[x]).filter(Boolean))].map((l) => ({ auto: "Fußboden, Vorwand", boden: "Fußboden", vorwand: "Vorwand", decke: "unter der Decke", darunter: "unter dem Geschoss" }[l])).join("; ");
    return `<h3>Ergebnis</h3>${e.text ? `<p>${esc(e.text)}</p>` : ""}${e.fehler.length ? `<ul role="alert">${e.fehler.map((f) => `<li class="fehler">${esc(f.text)}${zeig(f.els || (f.el ? [f.el] : []))}</li>`).join("")}</ul>` : ""}
      ${m.length ? `<table><tr><th>Leitung</th><th class="r">angeschlossen</th><th class="r">Länge</th><th>Lage</th></tr>${m.map((x) => `<tr><td><span class="punkt" style="background:${esc(farbe(x))}"></span>${MEDIEN[x].name}</td><td class="r">${e.bilanz[x].angeschlossen}</td><td class="r" style="white-space:nowrap">${komma(e.bilanz[x].laenge)} m</td><td>${lagen(x)}</td></tr>`).join("")}</table>` : e.text || e.fehler.length ? "" : `<p>Es war nichts neu anzuschließen.</p>`}
      ${kiText(e.ki)}${hinweise.length ? `<ul>${hinweise.map((f) => `<li class="warn">${esc(f.text)}${zeig(f.els || (f.el ? [f.el] : []))}</li>`).join("")}</ul>` : ""}`;
  }
  function pruefung() {
    const f = D.pruef.meldungen.filter((m) => m.stufe === "fehler"), h = D.pruef.meldungen.filter((m) => m.stufe !== "fehler"), d = D.pruef.durchbrueche, viele = P().geschosse.length > 1;
    const zeile = (m) => `<li class="${m.stufe === "fehler" ? "fehler" : "warn"}">${ART[m.art]}${viele ? `, ${esc((geschossVon(P(), m.geschoss) || {}).name || "")}` : ""}: ${esc(m.text)}${zeig(m.els)}${m.regel ? `<br><span class="leise">${esc(herkunft(m.regel))}</span>` : ""}</li>`;
    const wand = d.filter((x) => x.art === "wand"), decke = d.filter((x) => x.art === "decke"), ids = (l) => [...new Set(l.map((x) => x.el))];
    return `${!D.pruef.leitungen ? `<p>Hier gibt es noch keine Leitungen.</p>` : f.length ? `<p>${f.length === 1 ? "Ein Mangel" : f.length + " Mängel"} an ${D.pruef.leitungen} Leitungen.</p>` : `<p>Keine Zusammenstöße, Gefälle und Lage in Ordnung (${D.pruef.leitungen} Leitungen geprüft).</p>`}
      ${f.length || h.length ? `<ul>${[...f, ...h].map(zeile).join("")}</ul>` : ""}
      ${d.length ? `<p class="leise">Durchbrüche: ${wand.length} in Wänden${wand.some((x) => x.fuss) ? ` (davon ${wand.filter((x) => x.fuss).length} am Wandfuß im Fußbodenaufbau)` : ""}${wand.length ? zeig(ids(wand)) : ""}, ${decke.length} in Decken und Bodenplatte${decke.length ? zeig(ids(decke)) : ""}</p>` : ""}`;
  }
  // Was die KI zum fertigen Ergebnis sagt. Gilt für den Stand, den sie gesehen hat
  function blick() {
    const k = D.blick; if (!k) return "";
    if (k.fehler) return `<p class="warn" role="status">Die KI konnte nicht prüfen: ${esc(k.fehler)} Die Prüfung mit festen Regeln gilt weiter.</p>`;
    return k.befunde.length ? `<p role="status">Hinweise der KI, bitte selbst prüfen:</p><ul>${k.befunde.map((b) => `<li class="warn">${esc(b.text)}${zeig(b.els)}</li>`).join("")}</ul>` : `<p role="status">Der KI ist nichts aufgefallen.</p>`;
  }
  // Gibt es Zusammenstöße oder falsche Höhen an Leitungen, die das Programm selbst verlegt hat?
  const eng = () => { if (!D.pruef) return false; const auto = new Set(P().elemente.filter((e) => istAuto(e) && !e.fest && !vonHandGeaendert(e)).map((e) => e.id)); return D.pruef.meldungen.some((m) => m.stufe === "fehler" && (m.art === "stoss" || m.art === "lage") && m.els.some((i) => auto.has(i))); };
  // Eigene Rechenwerte des Büros, wie im Fenster „Berechnen“
  async function eigeneWerte() {
    if (!Z.cad.holen || !(Z.cad.verbunden || Z.cad.buero)) return null;
    const t = ((await Z.cad.holen("/alles")).einstellungen || {}).cad_werte, w = t ? JSON.parse(t) : null;
    return w && !werteFehler(w).length ? w : null;
  }
  // Rechnet im Hintergrund, die Zeichnung bleibt bedienbar
  const imHintergrund = (auftrag) => new Promise((ok, nein) => {
    const w = new Worker(new URL("./ganzes-haus-rechnen.js", import.meta.url), { type: "module" }), ende = (fn, x) => { w.terminate(); fn(x); };
    w.onmessage = ({ data: d }) => { if (d.melde) { Z.laeuft = d.melde; zeichnen(); } else if ("fehler" in d) ende(nein, new Error(d.fehler)); else if (d.erg) ende(ok, d.erg); };
    w.onerror = (x) => ende(nein, new Error(x.message || "Rechnen im Hintergrund ging nicht"));
    w.postMessage(auftrag);
  });
  async function loesen() {
    const p = P(), offen = (x) => x.meldungen.filter((m) => m.stufe === "fehler").length, vorher = offen(D.pruef);
    const berechnet = TG.filter((g) => p.elemente.some((e) => e.typ === "leitung" && MEDIEN[e.medium].gewerk === g && (e.abschnitte || []).length)); // nur was schon berechnet war, wird neu berechnet
    const werte = berechnet.length ? await eigeneWerte() : null, stand = JSON.stringify(p.elemente);
    const e = await imHintergrund({ p, platz: { geschosse: gids(), gewerke: berechnet, werte } });
    if (JSON.stringify(P().elemente) !== stand) throw new Error("Die Zeichnung wurde inzwischen geändert. Bitte noch einmal starten.");
    const rest = offen(e.pruefung), text = platzText(p, vorher, e, berechnet.length > 0);
    await uebernehmen("Enge Stellen gelöst", rest < vorher ? { ...e, text } : { ...e, neu: [], entfernt: [], geaendert: [], text });
  }
  const uebernehmen = async (titel, e) => { if (e.neu.length || e.entfernt.length || e.geaendert.length) await Z.cad.aendern(titel, (p) => { anwenden3d(p, e); schlitzeDazu(p); }); D.erg = e; D.blick = null; pruefen(); };
  const opt = () => ({ geschosse: gids(), medien: medien(), ersetzen: D.ersetzen, hinweis: Z.hinweis });
  // Je Gewerk mehrere Höhenlagen in der Zeichnung zeigen (Umschalttaste), eine wählen, dann das nächste auf diesem Stand
  async function durchschalten() {
    const o = opt(), vor = P(), p = structuredClone(vor), alt = new Set(vor.elemente.map((e) => e.id)), schritte = TG.filter((g) => o.medien.some((m) => MEDIEN[m].gewerk === g));
    const sum = { fehler: [], hinweise: [], bilanz: {}, lagen: {} }; let rest = false;
    D.erg = null;
    for (const [nr, g] of schritte.entries()) {
      Z.laeuft = `${GEWERKE[g]}: rechne Lösungen …`; zeichnen(); await new Promise((r) => setTimeout(r, 30));
      const liste = (vorschlaege3d(p, { ...o, fuer: g })[g] || []).map((x) => ({ ...x, name: x.name, text: x.text.replace(/^[^:]*: /, "") })); if (!liste.length) continue;
      let i = 0;
      if (!rest) {
        const x = await waehlen(liste, { kopf: GEWERKE[g], nr: nr + 1, von: schritte.length, ort: D.haus ? "Ganzes Haus" : "", haus: D.haus, fest: p.elemente.filter((e) => e.typ === "leitung" && !alt.has(e.id)) });
        if (x.abbruch != null) { Z.absturz = x.abbruch; return; }
        i = x.i; rest = x.rest;
      }
      const e = liste[i].erg; anwenden(p, e);
      sum.fehler.push(...e.fehler); for (const h of e.hinweise) if (!sum.hinweise.some((y) => y.text === h.text)) sum.hinweise.push(h);
      Object.assign(sum.bilanz, e.bilanz); for (const [gid, l] of Object.entries(e.lagen)) sum.lagen[gid] = { ...sum.lagen[gid], ...l };
    }
    await uebernehmen("In 3D verlegt", { ...sum, ...unterschied3d(vor, p) }); D.ersetzen = false;
  }
  function binde() {
    const neu = () => { D.erg = D.pruef = D.blick = null; zeichnen(); };
    auf("[name=d3-wo]", "change", (x) => { D.haus = x.value === "haus"; neu(); });
    auf("[data-d3-gewerk]", "change", (x) => { D.gewerke[x.checked ? "add" : "delete"](x.dataset.d3Gewerk); neu(); });
    auf("[data-d3-ersetzen]", "change", (x) => { D.ersetzen = x.checked; zeichnen(); });
    auf("[data-d3-los]", "click", () => laeuft(Z.ki ? "KI plant, das dauert etwas …" : "Suche Wege und Höhen …", async () => {
      let gefragt = false; const stand = JSON.stringify(P().elemente);
      const e = Z.ki ? await verlegen3dMitKi(P(), opt(), (t) => { gefragt = true; return frage(t); }) : await imHintergrund({ verlegen: [P(), { ...opt(), bis: Date.now() + 45000 }] }); // danach wird nicht mehr nach besseren Wegen gesucht
      if (JSON.stringify(P().elemente) !== stand) throw new Error("Die Zeichnung wurde inzwischen geändert. Bitte noch einmal starten.");
      if (e.ki) e.ki.gefragt = gefragt;
      await uebernehmen("In 3D verlegt", e); D.ersetzen = false;
    }));
    auf("[data-d3-loesungen]", "click", () => laeuft("Rechne Lösungen …", durchschalten));
    auf("[data-d3-pruefen]", "click", () => laeuft("Prüfe …", async () => { pruefen(); }));
    auf("[data-d3-blick]", "click", () => laeuft("KI schaut auf das Ergebnis …", async () => { pruefen(); D.blick = null; D.blick = await kiPruefung(P(), { geschosse: gids() }, frage); }));
    auf("[data-d3-hoehen]", "click", () => laeuft("Ordne Höhen …", async () => { const e = hoehenNeu(P(), { geschosse: gids() }); await uebernehmen("Höhen neu geordnet", { ...e, text: "Höhen neu abgestimmt, die Wege im Grundriss sind gleich geblieben." }); }));
    auf("[data-d3-platz]", "click", () => laeuft("Suche Platz …", loesen));
    auf("[data-ansicht]", "click", (x) => Z.cad.ansicht(x.dataset.ansicht === "dreid"));
  }

  // Maße des Gebäudes, eigener Unterreiter in den Einstellungen
  const bauSeite = () => {
    const w = bauAus(routing()), anders = BAUREGELN.some((r) => w[r.id] !== r.standard);
    return `${BAUREGELN.map((r) => `<div class="regel ${w[r.id] !== r.standard ? "geaendert" : ""}"><div><label for="d3-${r.id}">${esc(r.name)}</label><div class="einheit"><input type="number" id="d3-${r.id}" data-d3-bau="${r.id}" min="${r.min}" max="${r.max}" step="0.5" value="${Math.round(w[r.id] * 1000) / 10}"><span>cm</span></div></div><small>${esc(r.hilfe)}</small></div>`).join("")}
      <p class="leise">Gilt nur beim Verlegen und Prüfen in 3D. Vorgaben sind übliche Maße, nicht mit der Norm geprüft.</p>
      <div class="reihe"><button class="haupt" data-tab="dreid">Zum Verlegen in 3D</button><button data-d3-vorgabe ${anders ? "" : "disabled"}>Vorgaben wiederherstellen</button></div>`;
  };
  const bauBinde = (speichern) => {
    auf("[data-d3-vorgabe]", "click", () => speichern("Maße für 3D wiederhergestellt", (r) => { delete r.bau; }));
    auf("[data-d3-bau]", "change", (x) => {
      const r = BAUREGELN.find((q) => q.id === x.dataset.d3Bau); if (x.value === "" || !Number.isFinite(x.valueAsNumber)) return zeichnen();
      const v = Math.min(r.max, Math.max(r.min, x.valueAsNumber)) / 100, b = { ...bauAus(routing()), [r.id]: v };
      if (b.estrich >= b.aufbau && (r.id === "estrich" || r.id === "aufbau") && b.aufbau > 0) { Z.absturz = "Estrich und Belag müssen dünner sein als der ganze Fußbodenaufbau."; zeichnen(); Z.absturz = ""; return; }
      speichern("Maß für 3D", (s) => { s.bau = { ...(s.bau || {}), [r.id]: v }; });
    });
  };
  // Zeichnung oder Einstellung geändert: Die Mängelliste zeigt immer den jetzigen Stand
  const projektNeu = () => {
    if (D.erg && D.erg.neu.length && !P().elemente.some((e) => e.id === D.erg.neu[0].id)) { D.erg = null; }
    D.blick = null;
    if (D.pruef) pruefen();
  };
  return { seite, binde, bauSeite, bauBinde, projektNeu, geschossNeu: () => { if (!D.haus) { D.erg = D.pruef = D.blick = null; } } };
}
