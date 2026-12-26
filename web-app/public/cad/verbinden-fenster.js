// =====================================================================
//  TGA-CAD – Reiter „Verbinden“ im Fenster „Leitungen verlegen“
//  Bedient wird in der Zeichnung (freecad-tga/tga/verbinden.py zeigt Ringe, Vorschau und Knöpfe und meldet Klicks) oder hier im Fenster.
//  Gerechnet wird in verbinden.js, im Hintergrund über verbinden-rechnen.js. Ablauf: wählen → Vorschau → übernehmen → weiter.
// =====================================================================
import { GEWERKE, MEDIEN } from "./modell.js";
import { benennen, anschlussBild, festhalten, mediumName, mitKi, raumAn, verbindenAnwenden } from "./verbinden.js";
import { nameVon } from "./routing.js";
import { gleich } from "./vorschlaege.js";
import { straengeAnwenden, straengeSetzen } from "./platzieren.js";

const WEGE = 4, anz = (n) => `${n} ${n === 1 ? "Anschluss" : "Anschlüsse"}`;
export function reiterVerbinden({ Z, esc, komma, auf, zeichnen, frage }) {
  const V = { h: null, lauf: 0, worker: null, ohne: new Set(), wunsch: "", kiWill: false };
  const leer = (mehr = {}) => Object.assign(V, { ids: new Set(), leit: new Set(), raum: null, etage: false, neu: false, liste: [], i: 0, rechnet: false, mehr: false, problem: null, ki: null, melde: "", uebernimmt: false }, mehr);
  leer();
  const p = () => Z.cad.projekt, gid = () => Z.cad.geschoss, el = (id) => p().elemente.find((e) => e.id === id), farbe = (m) => (p().layer.find((l) => l.id === m) || {}).farbe || "#888";
  const da = () => { const l = anschlussBild(p(), { geschoss: gid() }); return { alle: l, medien: [...new Set(l.map((x) => x.medium))] }; };
  const medien = (alle) => alle.filter((m) => !V.ohne.has(m)), gewaehlt = () => V.ids.size || V.raum || V.etage;
  const opt = () => { const { medien: m } = da(); return { geschoss: gid(), medien: medien(m), neu: V.neu, ...(V.ids.size ? { ids: [...V.ids] } : V.raum ? { raum: V.raum } : {}), ...(V.leit.size ? { ziel: [...V.leit] } : {}) }; };
  const wo = () => (V.etage ? "Ganze Etage" : V.raum ? `Raum „${(el(V.raum) || {}).name || "ohne Namen"}“` : [...V.ids].slice(0, 3).map((i) => nameVon(p(), el(i))).join(", ") + (V.ids.size > 3 ? ` und ${V.ids.size - 3} weitere` : ""));

  // Was ist gerade los und was kommt als Nächstes? Derselbe Text steht im Fenster und in der Zeichnung.
  function lage() {
    const { alle } = da(), offen = alle.filter((x) => !x.verbunden && !V.ohne.has(x.medium)).length, w = V.liste[V.i], K = (id, text, haupt) => ({ id, text, haupt: !!haupt });
    if (V.uebernimmt) return { titel: wo(), schritt: "Wird übernommen …", knoepfe: [] };
    if (V.rechnet) return { titel: wo(), schritt: "Suche den besten Weg …", knoepfe: [K("leeren", "Abbrechen")] };
    if (gewaehlt() && w && w.erg.neu.length) {
      const m0 = w.erg.kennwerte.laenge, m1 = Math.min(...V.liste.map((x) => x.erg.kennwerte.laenge)), kurz = m1 < 0.85 * m0 ? m1 : 0;
      const ziel = V.leit.size ? "" : " Oder klicke eine Leitung oder einen Strang an, dann geht es dorthin.";
      return { titel: wo(), text: w.erg.text + (V.leit.size ? ` Ziel: ${[...V.leit].map((i) => nameVon(p(), el(i))).join(", ")}.` : "") + (kurz && V.i === 0 ? ` Es gibt auch einen Weg mit nur ${komma(kurz)} m.` : ""), schritt: `Passt der Weg? Dann übernehmen.${V.etage || V.raum ? "" : ziel}`, fehler: [...w.erg.fehler, ...w.erg.hinweise], danach: w.erg.naechstes, wahl: true,
        knoepfe: [K("nehmen", "Übernehmen", true), ...(V.liste.length > 1 ? [K("weiter", `Anderer Weg (${V.i + 1} von ${V.liste.length})`)] : []), ...((w.erg.fehltZiel || []).length ? [K("straenge", "Fehlende Steigstränge setzen")] : []), K("leeren", "Abbrechen")] };
    }
    if (gewaehlt() && V.problem) {
      const e = V.problem;
      return { titel: wo(), text: e.text, schritt: e.naechstes, fehler: [...e.fehler, ...e.hinweise], knoepfe: [...((e.fehltZiel || []).length ? [K("straenge", "Fehlende Steigstränge setzen", true)] : e.schon ? [K("neu", "Neu verlegen", true)] : []), K("leeren", "Etwas anderes wählen")] };
    }
    if (V.leit.size) {
      const l = [...V.leit].map(el), rohre = l.filter((e) => e.typ === "leitung"), fest = rohre.length && rohre.every((e) => e.fest);
      return { titel: l.map((e) => nameVon(p(), e)).join(", ") + (fest ? " (festgehalten)" : ""), schritt: "Klicke jetzt an, was daran angeschlossen werden soll.", knoepfe: [...(rohre.length ? [K("fest", fest ? "Loslassen" : "Festhalten")] : []), K("leeren", "Abbrechen")] };
    }
    const knopf = [...(offen ? [K("etage", "Ganze Etage verbinden", true)] : alle.length ? [K("etageneu", "Ganze Etage neu verlegen")] : []), K("ende", "Beenden")];
    if (!alle.length) return { titel: "Automatisch verbinden", text: V.melde, schritt: "Hier gibt es noch nichts anzuschließen. Setze zuerst Gegenstände, zum Beispiel in der Zeichentafel unter „Gegenstände“.", knoepfe: knopf, leer: true };
    return offen ? { titel: `Noch ${anz(offen)} offen`, text: V.melde, schritt: "Klicke einen Gegenstand mit Ring an, einen ganzen Raum oder zuerst die Leitung, an die es gehen soll.", knoepfe: knopf }
      : { titel: "Auf diesem Geschoss ist alles verbunden", text: V.melde, schritt: "Soll etwas anders liegen, klicke den Gegenstand oder Raum an.", knoepfe: knopf };
  }

  // --- Bild für die Zeichnung: Ringe an den Anschlüssen, Vorschau, Knöpfe
  function bild() {
    const { alle } = da(), l = lage(), w = l.wahl && V.liste[V.i].erg, namen = {}, r = V.raum && el(V.raum);
    for (const x of alle) { const n = (namen[x.el] = namen[x.el] || { name: x.name, offen: [] }); if (!x.verbunden) n.offen.push(mediumName(x.medium)); }
    const wer = new Set(V.etage ? alle.map((x) => x.el) : r ? alle.filter((x) => raumAn(p(), gid(), x.p) === r.id).map((x) => x.el) : V.ids);
    const weg = w ? [...w.entfernt, ...p().elemente.filter((e) => e.typ === "text" && w.entfernt.includes(e.bezug)).map((e) => e.id)] : [];
    return { nr: Z.cad.nr(), titel: l.titel, text: l.text || "", schritt: l.schritt, warnung: (l.fehler || []).slice(0, 3).map((f) => f.text), knoepfe: l.knoepfe, wahl: !!l.wahl, belegt: !!(gewaehlt() || V.leit.size), rechnet: V.rechnet,
      ringe: alle.filter((x) => !V.ohne.has(x.medium)).filter((x) => !x.verbunden || wer.has(x.el)).map((x) => ({ el: x.el, p: [x.p[0], x.p[1]], farbe: farbe(x.medium), voll: wer.has(x.el) })),
      namen: Object.fromEntries(Object.entries(namen).map(([i, n]) => [i, n.name + (n.offen.length ? `: ${n.offen.join(", ")} offen` : ": verbunden")])), markiert: [...V.ids, ...V.leit], raum: r ? r.umriss : null, weg,
      teile: w ? Z.cad.teile([...(w.gesetzt || []), ...w.neu]) : [], fest: p().elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid() && e.fest).map((e) => e.id) };
  }
  const zeig = async () => { zeichnen(); if (V.h) await V.h.bild(bild()).catch((e) => { if (e.netz) Z.cad.meldung(e.message); }); };

  // --- Rechnen im Hintergrund. Eine neue Wahl bricht die alte Rechnung ab.
  const halt = () => { V.lauf++; if (V.worker && (V.rechnet || V.mehr)) { V.worker.terminate(); V.worker = null; } V.rechnet = V.mehr = false; };
  async function rechnen() {
    halt(); Object.assign(V, { liste: [], i: 0, problem: null, ki: null, melde: "" });
    if (!gewaehlt()) return zeig();
    const nr = V.lauf, o = opt(), projekt = p(); V.rechnet = V.mehr = true; zeig();
    const nimm = (erg) => { V.liste.push({ erg }); const n = benennen(V.liste.filter((x) => !x.ki).map((x) => x.erg)); V.liste.filter((x) => !x.ki).forEach((x, i) => { x.name = n[i]; }); };
    const bei = (m) => {
      if (m.nr !== V.lauf) return;
      if (m.fehler) { Object.assign(V, { rechnet: false, mehr: false, problem: { text: "Das hat nicht geklappt.", naechstes: m.fehler, fehler: [], hinweise: [] } }); }
      if (m.erste) { V.rechnet = false; if (m.erste.neu.length) nimm(m.erste); else { V.mehr = false; V.problem = { ...m.erste, schon: !V.neu && !m.erste.fehler.length && anschlussBild(projekt, o).length > 0 }; } }
      if (m.weiter) nimm(m.weiter);
      if (m.fertig) V.mehr = false;
      zeig();
    };
    try {
      if (!V.worker) V.worker = new Worker(new URL("./verbinden-rechnen.js", import.meta.url), { type: "module" });
      V.worker.onmessage = (e) => bei(e.data); V.worker.onerror = (e) => { V.worker = null; bei({ nr: V.lauf, fehler: "Die Berechnung ist abgebrochen. Bitte noch einmal versuchen. " + (e.message || "") }); };
      V.worker.postMessage({ nr, p: projekt, opt: o, max: WEGE });
    } catch (e) { bei({ nr, fehler: e.message }); }
  }

  // --- Was der Nutzer tut (aus der Zeichnung oder dem Fenster)
  async function nehmen() {
    const w = V.liste[V.i]; if (!w || V.uebernimmt) return;
    halt(); V.uebernimmt = true; await zeig();
    let melde; try { await Z.cad.aendern("Automatisch verbunden", (q) => { verbindenAnwenden(q, w.erg); }); melde = `${w.erg.text.replace(/:.*$/, "")}. Rückgängig mit Strg+Z.`; } catch (e) { melde = "Nicht übernommen: " + e.message; }
    leer({ melde }); await zeig();
  }
  const TUN = {
    nehmen, leeren() { if (V.uebernimmt) return; halt(); leer(); return zeig(); }, ende() { halt(); leer(); if (V.h) V.h.ende(); return zeig(); },
    weiter(d = 1) { if (V.liste.length > 1) { V.i = (V.i + d + V.liste.length) % V.liste.length; return zeig(); } }, zurueck: () => TUN.weiter(-1),
    neu() { V.neu = true; return rechnen(); }, etage() { leer({ etage: true }); return rechnen(); }, etageneu() { leer({ etage: true, neu: true }); return rechnen(); },
    raum(id) { leer({ raum: id }); return rechnen(); },
    async fest() {
      const ids = [...V.leit].filter((i) => (el(i) || {}).typ === "leitung"), an = !ids.every((i) => el(i).fest); let r;
      await Z.cad.aendern(an ? "Leitung festhalten" : "Leitung loslassen", (q) => { r = festhalten(q, ids, an); }); leer({ melde: r.text }); return zeig();
    },
    async straenge() {
      const e = straengeSetzen(p(), { geschoss: gid() }), n = e.neu.length + e.geaendert.length;
      if (!n) { V.problem = { text: "Es ließ sich kein Steigstrang setzen.", naechstes: "Zeichne zuerst einen Schacht ein, im Fenster „Leitungen verlegen“ unter „Gegenstände“.", fehler: e.hinweise.map((text) => ({ text })), hinweise: [] }; V.liste = []; return zeig(); }
      halt(); await Z.cad.aendern("Steigstränge gesetzt", (q) => { straengeAnwenden(q, e); }); return rechnen();
    },
    klick({ el: id, strg, punkt }) {
      const e = id && el(id);
      if (V.uebernimmt) return;
      if (e && (e.typ === "leitung" || e.typ === "strang") && !(e.typ === "strang" && strg)) {
        if (V.leit.has(id)) V.leit.delete(id); else { if (!strg) V.leit.clear(); V.leit.add(id); }
        if (V.raum || V.etage) { const l = V.leit; leer({ leit: l }); }
        return V.ids.size ? rechnen() : (V.melde = "", zeig());
      }
      if (e && (e.typ === "gegenstand" || e.typ === "strang")) {
        const l = V.leit, ids = strg ? V.ids : new Set(), hatte = V.ids.size; leer({ leit: strg || !hatte ? l : new Set(), ids });
        if (strg && ids.has(id)) ids.delete(id); else ids.add(id);
        return rechnen();
      }
      const r = punkt && raumAn(p(), gid(), punkt); return r ? TUN.raum(r) : TUN.leeren();
    },
  };
  const tun = async (was, x) => { try { if (!V.h && ["raum", "etage", "etageneu"].includes(was)) await starten(); await TUN[was](x); } catch (e) { console.error(e); halt(); leer({ melde: "Das hat nicht geklappt: " + e.message }); zeig(); } };

  async function starten(ids = []) {
    if (V.h) { if (ids.length) { leer({ ids: new Set(ids) }); return rechnen(); } return zeig(); }
    halt(); leer();
    const h = await Z.cad.verbinden(); V.h = h;
    h.bei((x) => { if (V.h === h && TUN[x.was]) tun(x.was, x.wert ?? x); });
    h.fertig.then(() => { if (V.h === h) { V.h = null; halt(); leer(); zeichnen(); } });
    const gut = ids.filter((i) => { const e = el(i); return e && e.typ === "gegenstand" && e.geschoss === gid(); });
    if (gut.length) { V.ids = new Set(gut); return rechnen(); }
    return zeig();
  }
  const start = (ids) => starten(ids).catch((e) => { V.h = null; leer({ melde: e.message }); zeichnen(); });

  async function kiFragen() {
    const nr = V.lauf, erste = V.liste[0].erg; V.ki = { laeuft: true }; zeichnen();
    const r = await mitKi(p(), opt(), erste, frage, V.wunsch); if (nr !== V.lauf) return;
    V.ki = { text: r.text, kosten: r.kosten };
    const wie = r.erg && V.liste.find((x) => Math.min(gleich(r.erg, x.erg), gleich(x.erg, r.erg)) > 0.98);
    if (wie) { V.ki.text += ` Das ergibt denselben Weg wie „${wie.name}“.`; V.i = V.liste.indexOf(wie); } else if (r.erg) { V.liste.push({ erg: r.erg, name: "Vorschlag der KI", ki: true }); V.i = V.liste.length - 1; }
    return zeig();
  }

  return {
    start, laeuft: () => !!V.h,
    // Zeichnung geändert (auch Rückgängig) oder Geschoss gewechselt: Wahl passt nicht mehr
    neuerStand(geschoss) { if (V.uebernimmt) return; const m = V.melde; halt(); if (geschoss) leer(); else leer({ melde: gewaehlt() ? "Die Zeichnung wurde geändert." : m }); if (V.h) zeig(); },
    seite() {
      const l = lage(), { alle, medien: mm } = da(), w = V.liste[V.i], R = p().elemente.filter((e) => e.typ === "raum" && e.geschoss === gid()), je = new Map(), dis = V.rechnet || V.uebernimmt ? "disabled" : "";
      for (const x of alle) if (!V.ohne.has(x.medium)) { const r = raumAn(p(), gid(), x.p), n = je.get(r) || { offen: 0, alle: 0 }; n.alle++; if (!x.verbunden) n.offen++; je.set(r, n); }
      const zeile = (f) => `<li class="${(l.fehler || []).includes(f) && w && !w.erg.fehler.includes(f) ? "warn" : "fehler"}">${esc(f.text)}${f.els || f.el ? ` <button class="link" data-zeig="${esc((f.els || [f.el]).join())}">In der Zeichnung zeigen</button>` : ""}</li>`;
      return `<div class="schritt" aria-live="polite"><b>${esc(l.titel)}</b>${l.text ? `<p>${esc(l.text)}</p>` : ""}<p>${esc(l.schritt)}</p>
        <div class="reihe">${V.h ? "" : `<button class="${gewaehlt() || l.leer ? "" : "haupt"}" data-v-start ${dis}>Im Plan anklicken</button>`}${l.knoepfe.filter((k) => V.h || k.id !== "ende").map((k) => `<button class="${k.haupt && (V.h || gewaehlt()) ? "haupt" : ""}" data-v="${k.id}">${esc(k.text)}</button>`).join("")}</div>
        ${l.wahl && V.h ? `<p class="leise">In der Zeichnung: ${V.liste.length > 1 ? "<kbd>Tab</kbd> anderer Weg, " : ""}<kbd>Eingabe</kbd> oder Rechtsklick übernimmt, <kbd>Esc</kbd> bricht ab.</p>` : ""}</div>
        ${(l.fehler || []).length ? `<ul>${l.fehler.map(zeile).join("")}</ul>` : ""}
        ${l.wahl ? `<h3>Mögliche Wege</h3><div class="wahl" role="group" aria-label="Mögliche Wege">${V.liste.map((x, i) => `<button data-v-weg="${i}" aria-pressed="${i === V.i}"><b>${esc(x.name)}</b>${esc(x.erg.kennText)}</button>`).join("")}</div>${V.mehr ? `<p class="leise">Suche noch weitere Wege …</p>` : V.liste.length === 1 ? `<p class="leise">Einen wirklich anderen guten Weg gibt es hier nicht.</p>` : ""}
        <details ${V.kiWill ? "open" : ""} data-v-ki><summary>KI nach einem Weg fragen</summary><label class="leise">Was ist dir wichtig? (freiwillig)<textarea data-v-wunsch rows="2" maxlength="1000" placeholder="z. B. im Flur an der linken Wand entlang">${esc(V.wunsch)}</textarea></label>
        <div class="reihe"><button data-v-frage ${V.ki && V.ki.laeuft || V.rechnet ? "disabled" : ""}>${V.ki && V.ki.laeuft ? "KI denkt nach …" : "KI fragen"}</button><span class="leise">Eine Anfrage, ${Z.cad.buero ? "zählt zu eurer Monatsgrenze" : "kostet Tokens"}.</span></div>${V.ki && V.ki.text ? `<p>${esc(V.ki.text)}${V.ki.kosten != null ? ` <span class="leise">Kosten etwa ${komma(V.ki.kosten * 100)} US-Cent.</span>` : ""}</p>` : ""}</details>` : ""}
        ${mm.length ? `<h3>Was verbinden</h3>${Object.keys(GEWERKE).filter((g) => mm.some((m) => MEDIEN[m].gewerk === g)).map((g) => `<div class="medien"><span>${GEWERKE[g]}</span><div>${mm.filter((m) => MEDIEN[m].gewerk === g).map((m) => `<label><input type="checkbox" data-v-medium="${m}" ${V.ohne.has(m) ? "" : "checked"} ${dis}><span class="punkt" style="background:${esc(farbe(m))}"></span>${esc(mediumName(m).replace("Heizung ", ""))}</label>`).join("")}</div></div>`).join("")}` : ""}
        ${R.some((r) => je.has(r.id)) ? `<h3>Raum für Raum</h3><div class="raeume">${R.filter((r) => je.has(r.id)).map((r) => { const n = je.get(r.id); return `<button data-v-raum="${esc(r.id)}" aria-pressed="${V.raum === r.id}" ${dis}><b>${esc(r.name || "Ohne Namen")}</b><span class="leise">${n.offen ? `${n.offen} offen` : "verbunden"}</span></button>`; }).join("")}</div>` : ""}`;
    },
    binde() {
      auf("[data-v]", "click", (b) => tun(b.dataset.v)); auf("[data-v-start]", "click", () => start([])); auf("[data-v-raum]", "click", (b) => tun("raum", b.dataset.vRaum));
      auf("[data-v-weg]", "click", (b) => { V.i = +b.dataset.vWeg; zeig(); });
      auf("[data-v-medium]", "change", (x) => { V.ohne[x.checked ? "delete" : "add"](x.dataset.vMedium); gewaehlt() ? rechnen() : zeig(); });
      auf("[data-v-wunsch]", "input", (x) => { V.wunsch = x.value; }); auf("[data-v-ki]", "toggle", (x) => { V.kiWill = x.open; }); auf("[data-v-frage]", "click", () => kiFragen().catch((e) => { V.ki = { text: e.message }; zeig(); }));
    },
  };
}
