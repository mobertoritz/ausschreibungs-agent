// =====================================================================
//  Das Objekt „cad“ für die Fenster: verbindet eine Seite mit dem offenen Projekt in FreeCAD.
//  Was cad kann: web-app/CAD.md, Abschnitt „Erweiterungen“.
//  Eine Seite = ein Eintrag in web-app/public/cad/erweiterungen.js (Adresse …/fenster.html?fenster=<id>).
// =====================================================================
import { ERWEITERUNGEN } from "/cad/erweiterungen.js";
import { geschossUebernehmen } from "/cad/modell.js";
import { vorliebenSetzen } from "/cad/routing.js";

const SCHLUESSEL = location.hash.slice(1), ICH = new URLSearchParams(location.search).get("fenster") || "";
const $ = (s) => document.querySelector(s), klon = (x) => JSON.parse(JSON.stringify(x));
const hoerer = {}, auftraege = new Map(), frueh = new Map();
let stand = null, nr = 0, kette = Promise.resolve(), offenN = 0, nachholen = false; // nachholen: Änderung auf dem frischen Stand wiederholen

async function ruf(pfad, daten, methode = daten ? "POST" : "GET") {
  let r;
  try { r = await fetch("/api" + pfad, { method: methode, headers: { "X-TGA": SCHLUESSEL, ...(daten ? { "content-type": "application/json" } : {}) }, body: daten ? JSON.stringify(daten) : undefined }); }
  catch { const e = new Error("FreeCAD ist nicht mehr erreichbar."); e.netz = true; throw e; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.fehler || "Fehler " + r.status); e.status = r.status; throw e; }
  return j;
}
const melde = (art, x) => { for (const f of hoerer[art] || []) try { f(x); } catch (e) { console.error(e); } };
function uebernehmen(s) {
  stand = { ...stand, ...s };
  cad.projekt = stand.projekt; cad.geschoss = stand.geschoss; cad.verbunden = !!stand.verbunden; cad.buero = !!stand.buero;
  if (s.vorlieben) vorliebenSetzen(s.vorlieben); // was sich das Programm gemerkt hat, gilt auch hier beim Verlegen
  if (s.auswahl) cad.auswahl = new Set(s.auswahl);
  schriftfeld();
}
// Kopf des Fensters nachführen: Projekt, Geschoss, Maßstab
function schriftfeld() {
  const p = cad.projekt; if (!p) return;
  const g = p.geschosse.find((x) => x.id === cad.geschoss), t = { projekt: p.name, geschoss: g ? g.name : "–", massstab: "1:" + p.massstab };
  for (const [k, x] of Object.entries(t)) { const e = $("#k-" + k); if (e.textContent !== x) { e.textContent = x; e.title = x; } }
}
const laden = async () => uebernehmen(await ruf("/tga/stand"));
const zuBase64 = (blob) => new Promise((ok, nein) => { const l = new FileReader(); l.onload = () => ok(String(l.result).split(",")[1] || ""); l.onerror = () => nein(new Error("Die Datei konnte nicht gelesen werden.")); l.readAsDataURL(blob); });
const alsBlob = (x) => (x instanceof Blob ? x : new Blob([typeof x === "object" && !ArrayBuffer.isView(x) && !(x instanceof ArrayBuffer) ? JSON.stringify(x) : x]));

let meldeUhr;
const cad = {
  projekt: null, geschoss: "", auswahl: new Set(), verbunden: false, buero: false,
  // Ändert sofort das Projekt im Fenster und schreibt es als EINEN Rückgängig-Schritt nach FreeCAD.
  // Liefert ein Promise mit dem Rückgabewert von fn. Wurde inzwischen in FreeCAD gezeichnet, läuft fn auf dem neuen Stand noch einmal.
  // opt.anhang(wert) → [{ h, inhalt }]: hinterlegte Grundrisse, die im selben Schritt mitkommen (h wie bei hintergrundSetzen)
  aendern(titel, fn, opt = {}) {
    const p = klon(cad.projekt);
    let wert;
    try { wert = fn(p); } catch (e) { return Promise.reject(e); }
    cad.projekt = p; offenN++;
    const senden = async () => {
      let q = p;
      try {
        for (let versuch = 0; ; versuch++) {
          if (nachholen) { q = klon(stand.projekt); wert = fn(q); }
          try { const a = await ruf("/tga/aendern", { titel, projekt: q, nr: stand.nr, doc: stand.doc, ...(opt.anhang ? { hintergrund: await Promise.all(opt.anhang(wert).map(async (x) => ({ h: x.h, base64: await zuBase64(alsBlob(x.inhalt)) }))) } : {}) }); stand = { ...stand, ...a }; break; }
          catch (e) { if (e.status !== 409 || versuch > 2) throw e;
            const frisch = await ruf("/tga/stand");
            if (frisch.doc !== stand.doc) throw new Error("In FreeCAD ist inzwischen ein anderes Projekt offen. Die Änderung wurde nicht übernommen.");
            stand = { ...stand, ...frisch }; nachholen = true;
          }
        }
        return wert;
      } catch (e) { nachholen = true; await ruf("/tga/stand").then((x) => { stand = { ...stand, ...x }; }, () => {}); throw e; }
      finally { if (!--offenN) { nachholen = false; uebernehmen(stand); } }
    };
    const lauf = kette.then(senden);
    kette = lauf.catch(() => {});
    return lauf;
  },
  geschossUebernehmen(g, opt = {}) { return cad.aendern("Grundriss übernehmen", (p) => geschossUebernehmen(p, g, opt)); },
  async hintergrundSetzen(h, inhalt) {
    const a = await ruf("/tga/hintergrund", { h, art: h.art, base64: await zuBase64(alsBlob(inhalt)) });
    await laden(); return a.id;
  },
  hintergrundLaden: (id) => ruf("/tga/hintergrund?id=" + encodeURIComponent(id)),
  zeigen: (ids) => ruf("/tga/zeigen", { ids: [...ids] }).catch((e) => cad.meldung(e.message)),
  ansicht: (dreid) => ruf("/tga/ansicht", { dreid }).catch((e) => cad.meldung(e.message)), // 3D-Ansicht oder Grundriss in FreeCAD
  geschossWaehlen: async (id) => { await ruf("/tga/geschoss", { id }); cad.geschoss = id; schriftfeld(); },
  // Lässt in FreeCAD zeichnen: werkzeug("bereich", { art, medien }) → Id oder null (abgebrochen)
  async werkzeug(name, opt = {}) {
    await kette;
    const { auftrag } = await ruf("/tga/werkzeug", { name, opt, fenster: ICH });
    const erg = frueh.has(auftrag) ? frueh.get(auftrag) : await new Promise((ok) => auftraege.set(auftrag, ok));
    frueh.delete(auftrag); await laden(); return erg;
  },
  // Revit-Datei auf diesem PC in IFC umwandeln (freecad-tga/tga/revit.py). Liefert { ifc, revit: Jahr, glas, hinweise }, signal bricht ab.
  async revit(datei, signal) {
    let r;
    try { r = await fetch("/api/tga/revit", { method: "POST", headers: { "X-TGA": SCHLUESSEL, "content-type": "application/octet-stream" }, body: datei, signal }); }
    catch (e) { if (e.name === "AbortError") throw e; throw new Error(await datei.slice(0, 1).arrayBuffer().then(() => "FreeCAD ist nicht mehr erreichbar.", () => "Die Datei ist nicht mehr lesbar. Vielleicht wurde sie verschoben oder ist noch in Revit offen.")); }
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.fehler || "Fehler " + r.status);
    return j;
  },
  nr: () => stand.nr, // Stand der Zeichnung, zählt bei jeder Änderung hoch
  // Leitungen als farbige Linien mit echter Höhe für die Vorschau
  teile(l) {
    const p = cad.projekt, z0 = Object.fromEntries(p.geschosse.map((g) => [g.id, g.z]));
    return l.filter((e) => e.typ === "leitung").map((e) => ({ p: e.punkte.map((q) => [q[0], q[1], (z0[e.geschoss] || 0) + (q[2] ?? e.z ?? 0)]), raum: true, geschoss: e.geschoss, farbe: (p.layer.find((x) => x.id === (e.layer || e.medium)) || {}).farbe }));
  },
  // „Automatisch verbinden“ in der Zeichnung (freecad-tga/tga/verbinden.py). Liefert { bild(b): anzeigen, bei(fn): Klicks und Tasten, ende(), fertig: Promise }
  async verbinden() {
    await kette;
    const { auftrag } = await ruf("/tga/verbinden", { start: true, fenster: ICH, doc: stand.doc }), an = [], sende = (d) => ruf("/tga/verbinden", { auftrag, ...d });
    const ab = cad.bei("verbinden", (e) => { if (e.auftrag === auftrag) an.forEach((f) => f(e)); });
    const fertig = (frueh.has(auftrag) ? Promise.resolve(frueh.get(auftrag)) : new Promise((ok) => auftraege.set(auftrag, ok))).then((x) => { frueh.delete(auftrag); ab(); return x; });
    return { fertig, bild: (b) => sende({ bild: b }), ende: () => sende({ ende: true }).catch(() => {}), bei: (f) => { an.push(f); } };
  },
  // Mehrere Lösungen in der Zeichnung durchschalten: Tab oder Umschalt = nächste, Eingabetaste übernimmt, Esc bricht ab.
  // liste: [{ name, text, erg }], erg wie bei verlegen(); opt: { titel, fest:[Leitungen, die schon gewählt sind], i }. Das Projekt bleibt unverändert.
  // Liefert { fertig: Promise mit { i } oder { grund } oder null (abgebrochen), zeige(i), uebernehmen(i), abbrechen(), bei(fn) }, fn(i) läuft bei jedem Umschalten.
  async vorschlaege(liste, opt = {}) {
    await kette;
    const p = cad.projekt, teile = cad.teile;
    const alt = new Set(liste.flatMap((v) => v.erg.entfernt || [])), weg = [...alt, ...p.elemente.filter((e) => e.typ === "text" && alt.has(e.bezug)).map((e) => e.id)]; // samt Beschriftung
    const daten = { titel: opt.titel || "", i: opt.i || 0, haus: !!opt.haus, fest: teile(opt.fest || []), weg, liste: liste.map((v) => ({ name: v.name, text: v.text, teile: teile(v.erg.neu) })) };
    const { auftrag } = await ruf("/tga/vorschau", { opt: daten, fenster: ICH, doc: stand.doc, nr: stand.nr, geschoss: cad.geschoss }), an = [];
    const ab = cad.bei("vorschau", (e) => { if (e.auftrag === auftrag) an.forEach((f) => f(e.i)); }), sende = (d) => ruf("/tga/vorschau", { auftrag, ...d });
    const fertig = (frueh.has(auftrag) ? Promise.resolve(frueh.get(auftrag)) : new Promise((ok) => auftraege.set(auftrag, ok))).then((x) => { frueh.delete(auftrag); ab(); return x; });
    return { fertig, zeige: (i) => sende({ i }), uebernehmen: (i) => sende({ ende: true, i }), abbrechen: () => sende({ ende: false }), bei: (f) => { an.push(f); } };
  },
  // Räume oder Leitungen in der Zeichnung einfärben, Schlüssel wie NACH in faerbung.js, "" = aus. Liefert { legende, hinweis }
  einfaerben: async (nach) => { await kette; return ruf("/tga/einfaerben", { nach }); },
  // Anderes Fenster öffnen, z. B. fenster("plaene")
  async fenster(id) { return ruf("/tga/fenster", { id }); },
  meldung(text, ms = 4500) { const m = $("#meldung"); m.textContent = text; m.classList.add("an"); clearTimeout(meldeUhr); meldeUhr = setTimeout(() => m.classList.remove("an"), ms); },
  // Fenster über der Seite. binden(hintergrund) verdrahtet die Knöpfe, hintergrund.remove() schließt.
  dialog(html, binden) {
    const hg = document.createElement("div"); hg.className = "dialog-hg"; hg.setAttribute("role", "dialog"); hg.setAttribute("aria-modal", "true");
    hg.innerHTML = `<div class="dialog">${html}</div>`;
    hg.addEventListener("mousedown", (e) => { if (e.target === hg) hg.remove(); });
    hg.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); hg.remove(); } });
    document.body.append(hg);
    const zu = hg.querySelector("#zu"); if (zu) zu.onclick = () => hg.remove();
    if (binden) binden(hg);
    (hg.querySelector("[autofocus],input,select,textarea,button") || hg).focus?.();
    return hg;
  },
  // Inhalt des Fensters. binden(element) bekommt das Element mit dem HTML.
  seite(html, binden) { const s = $("#seite"); s.innerHTML = html; if (binden) binden(s); return s; },
  async datei(name, inhalt) { const a = await ruf("/tga/datei", { name, base64: await zuBase64(alsBlob(inhalt)) }); if (a.datei) cad.meldung("Gespeichert: " + a.datei); return a.datei; },
  // Excel-Datei: blaetter = [[Blattname, [Überschriften, Zeile, …]], …]
  async tabelle(name, blaetter) { const a = await ruf("/tga/tabelle", { name, blaetter }); if (a.datei) cad.meldung("Gespeichert: " + a.datei); return a.datei; },
  speichern: async () => { await kette; return ruf("/tga/speichern", {}); },
  // Auftragsmanager: holen("/heizlast"), holen("/einstellungen", "PUT", {…})
  holen: (pfad, methode = "GET", daten) => ruf(pfad, daten, methode),
  // bei("projekt" | "auswahl" | "geschoss", fn): läuft, wenn sich in FreeCAD etwas geändert hat. Liefert eine Funktion zum Abmelden.
  bei(art, fn) { (hoerer[art] || (hoerer[art] = [])).push(fn); return () => { hoerer[art] = hoerer[art].filter((x) => x !== fn); }; },
  schliessen: () => window.close(),
};
window.cad = cad;

async function lauschen() {
  for (;;) {
    try {
      const a = await ruf(`/tga/warten?ab=${nr}&fenster=${encodeURIComponent(ICH)}`);
      $("#verbindung").hidden = true; nr = a.nr;
      for (const e of a.ereignisse) {
        if (e.art === "werkzeug") { const ok = auftraege.get(e.auftrag); auftraege.delete(e.auftrag); ok ? ok(e.ergebnis) : frueh.set(e.auftrag, e.ergebnis); }
        if (e.art === "vorlieben") { vorliebenSetzen(stand.vorlieben = e.liste); melde("projekt", cad.projekt); }
        if (e.art === "vorschau" || e.art === "verbinden") melde(e.art, e);
        if (e.art === "auswahl") { const g = cad.geschoss; cad.auswahl = new Set(stand.auswahl = e.auswahl); cad.geschoss = stand.geschoss = e.geschoss; schriftfeld(); melde("auswahl", cad.auswahl); if (g !== e.geschoss) melde("geschoss", e.geschoss); }
      }
      if (a.ereignisse.some((e) => e.art === "projekt" && (e.nr !== stand.nr || e.doc !== stand.doc))) {
        await kette; const vor = stand.nr, doc = stand.doc; const s = await ruf("/tga/stand");
        if (s.nr !== vor || s.doc !== doc) { uebernehmen(s); melde("projekt", cad.projekt); }
      }
      if (a.pause) await new Promise((r) => setTimeout(r, a.pause)); // viele Fenster offen: nicht alle dürfen eine Verbindung besetzen
    } catch (e) {
      const v = $("#verbindung"); v.textContent = e.status === 409 ? "In FreeCAD ist kein TGA-Projekt offen." : e.status === 401 ? e.message : "Keine Verbindung zu FreeCAD. Läuft es noch?"; v.hidden = false;
      if (e.status === 401) return;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

const eintrag = ERWEITERUNGEN.find((e) => e.id === ICH);
try {
  if (!eintrag) throw new Error("Diesen Bereich gibt es nicht.");
  document.title = "TGA – " + eintrag.name; $("#k-name").textContent = eintrag.name;
  // Läuft der Browser schon, überhört er die gewünschte Größe und nimmt die des letzten Fensters: Tabellen und Pläne wären abgeschnitten.
  if (eintrag.groesse && !sessionStorage.getItem("groesse")) { sessionStorage.setItem("groesse", "1"); window.resizeTo(Math.min(eintrag.groesse[0], screen.availWidth), Math.min(eintrag.groesse[1], screen.availHeight)); }
  nr = (await ruf("/tga/warten?ab=-1&fenster=" + encodeURIComponent(ICH)).catch(() => ({ nr: 0 }))).nr;
  await laden();
  lauschen();
  $("#seite").innerHTML = "";
  const m = await import(eintrag.datei);
  await m.oeffnen(cad);
} catch (e) {
  console.error(e);
  $("#seite").innerHTML = '<p class="tga-leer"></p>'; $("#seite .tga-leer").textContent = "Das Fenster konnte nicht geöffnet werden: " + e.message;
}
