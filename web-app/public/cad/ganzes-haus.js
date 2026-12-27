// =====================================================================
//  TGA-CAD – „Ganzes Haus“ (Rechenkern, ohne Oberfläche)
//  Aus einem geladenen Gebäude wird Schritt für Schritt ein Vorschlag für die ganze Haustechnik.
//    fragen(p)                       die wenigen Fragen vorab mit Vorgaben
//    pruefenVorher(p)                fehlt etwas, ohne das es nicht losgehen kann?
//    schritt(p, id, wahl, hilfe)     einen Schritt rechnen, ändert p nicht. Liefert { aenderung, text, punkte }
//    uebernehmen(p, aenderung)       ändert p
//    stand(p)                        welche Schritte sind fertig, ab wo geht es weiter
//    pruefliste(p)                   was wurde angenommen, was ist unsicher, was fehlt
//    zuruecknehmen(p, ab)            Ergebnisse ab diesem Schritt entfernen, ändert p
//
//  Von Hand Gezeichnetes bleibt immer stehen. Dafür trägt jedes automatisch entstandene Element haus: { s: Schritt, spur }.
//  Passt die Spur nicht mehr zum Element, hat jemand es verändert, dann gehört es dem Nutzer. Änderungen an fremden Elementen
//  (etwa eine angenommene Heizlast am Raum) stehen mit dem alten Wert in einstellungen.ganzesHaus und lassen sich zurücknehmen.
//  Alle Vorgaben sind Erfahrungswerte und nicht mit einer Norm abgeglichen.
// =====================================================================
import { autoBeschriften, autoMasse, raumtexteSetzen } from "./bearbeiten.js";
import { abgleichen } from "./durchbrueche.js";
import { istKeller } from "./einbau.js";
import { MEDIEN, PFEILE, flaeche, geschoss as geschossVon, geschosseSortiert, istSchlitz, mitte, neuesElement } from "./modell.js";
import { ausfluss, inPlaetze, raumHat, zirkulationWahrscheinlich } from "./ganzes-haus-hilfe.js";
import { ausHaus, kurzwert, spurVon } from "./ganzes-haus-spur.js";
import { heizkoerperGroesse, kanalPlatz, nassraeume, schaechteSuchen, technikraeume, technikSetzen, verteilerSetzen, wohnungszahl } from "./ganzes-haus-platz.js";
import { SCHUTZABSTAND, schutzabstand, zuNah } from "./schutzabstand.js";
import { durchbruchLayouts, freierName, neuesLayout } from "./layout.js";
import { ausstattungFuer, platzieren, straengeAnwenden, straengeSetzen } from "./platzieren.js";
import { pruefen3d } from "./pruefen-3d.js";
import { praxisZahl } from "./praxis-pruefen.js";
import { anwenden3d, platzSchaffen, verlegen3d, vorahnung, weitenSchaetzen } from "./routing-3d.js";
import { REIHENFOLGE, anschlussStand, istAuto, medienMitBedarf, nameVon, regelnAus } from "./routing.js";
import { verlegen3dMitKi } from "./routing-ki.js";
import { kiPruefung } from "./ki-pruefung.js";
import { ANSCHLUSSARTEN, armaturenPlaetze } from "./heizkette.js";
import { schlangenFuerHaus } from "./fussboden-umbau.js";
import { berechne, einstellung, eintragen, raumTemperatur } from "./rechnen/netz-cad.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";
import { schemaAusProjekt } from "./schema-modell.js";
import { twAusProjekt } from "./schema-tw-modell.js";
import { aufwand, kennwerte } from "./vorschlaege.js";
import { DRUCK, umstand, verlegeGuete } from "./verlege-guete.js";

export { ausHaus, spurVon };
export const SCHRITTE = [
  { id: "technik", name: "Technik und Schächte", hilfe: "Hausanschluss, Speicher und Wärmeerzeuger aufstellen, Plätze für die Schächte suchen" },
  { id: "gegenstaende", name: "Gegenstände", hilfe: "Bäder, Küchen und Heizflächen nach den Raumnamen einrichten" },
  { id: "straenge", name: "Steigstränge und Kanal", hilfe: "Stränge durch alle Geschosse führen, Kanalanschluss setzen" },
  { id: "abwasser", name: "Abwasser", hilfe: "Leitungen mit Gefälle verlegen", gewerk: "abwasser" },
  { id: "trinkwasser", name: "Trinkwasser", hilfe: "Kalt, warm und Zirkulation verlegen", gewerk: "trinkwasser" },
  { id: "heizung", name: "Heizung", hilfe: "Vorlauf und Rücklauf verlegen", gewerk: "heizung" },
  { id: "berechnung", name: "Berechnung", hilfe: "Nennweiten rechnen, danach die Höhen neu ordnen" },
  { id: "durchbrueche", name: "Durchbrüche und Schlitze", hilfe: "Öffnungen in Wänden und Decken eintragen" },
  { id: "schema", name: "Strangschemas", hilfe: "Abwasser und Trinkwasser" },
  { id: "plaene", name: "Pläne", hilfe: "Beschriften, vermaßen und Pläne je Geschoss anlegen" },
];
const NR = new Map(SCHRITTE.map((s, i) => [s.id, i])), GEWERK = { abwasser: "Abwasser", trinkwasser: "Trinkwasser", heizung: "Heizung" };
const klon = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x))), text = (x) => JSON.stringify(x), kz = (x, n = 0) => (Math.round(x * 10 ** n) / 10 ** n).toString().replace(".", ",");
const zahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`, liste = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " und " + l[l.length - 1] : l[0] || "");
const einst = (p) => (p.einstellungen || {}).ganzesHaus || {};

// --- Fragen vorab ----------------------------------------------------------------------------------
export const VORGABE = { heizung: "heizkoerper", erzeuger: "innen", puffer: "trenn", schutzabstand: SCHUTZABSTAND, gelaende: 0, technikraum: "", watt: 60, ki: false };
const GELAENDE = [0.3, 0.15, 0, -0.15, -0.3, -0.45, -0.6, -0.8, -1, -1.5, -2];
const ABSTAENDE = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
export function fragen(p) {
  const r = p.elemente.filter((e) => e.typ === "raum"), l = technikraeume(p), g = (id) => geschossVon(p, id).name, fbh = r.some((x) => (x.heizflaeche || {}).art === "fbh"), aussen = p.elemente.some((e) => e.art === "waermepumpe"), offen = heizlastFehlt(p).length + r.filter(nurAngenommen).length; // eigene Annahmen zählen mit, damit sich die Angabe später noch ändern lässt
  const da = p.elemente.some((e) => ["waermeerzeuger", "waermepumpe"].includes(e.art) && !ausHaus(e));
  return [
    { id: "heizung", frage: "Wie wird geheizt?", art: "wahl", vorgabe: fbh ? "fbh" : "heizkoerper", auswahl: [["heizkoerper", "Heizkörper"], ["fbh", "Fußbodenheizung"], ["", "Heizung weglassen"]] },
    ...(da ? [] : [{ id: "erzeuger", frage: "Wo steht der Wärmeerzeuger?", art: "wahl", vorgabe: aussen ? "aussen" : "innen", auswahl: [["innen", "im Technikraum"], ["aussen", "Wärmepumpe draußen"]], nur: { heizung: ["heizkoerper", "fbh"] } },
      { id: "puffer", frage: "Wie wird der Pufferspeicher angeschlossen?", art: "wahl", vorgabe: "trenn", auswahl: Object.entries(ANSCHLUSSARTEN), hinweis: "Der Reihenspeicher braucht eine Pumpe weniger, aber ein Überströmventil, und passt am besten zu reiner Fußbodenheizung. Vorgabe des Herstellers beachten.", nur: { heizung: ["heizkoerper", "fbh"], erzeuger: ["aussen"] } },
      { id: "schutzabstand", frage: "Wie weit soll die Wärmepumpe von Fenstern, Türen und Lichtschächten weg stehen?", art: "liste", vorgabe: SCHUTZABSTAND, auswahl: ABSTAENDE.map((x) => [x, kz(x, 1) + " m"]), hinweis: "1 m ist ungeprüft. Den Schutzbereich legt der Hersteller fest, bitte in seinen Unterlagen nachsehen.", nur: { heizung: ["heizkoerper", "fbh"], erzeuger: ["aussen"] } },
      { id: "gelaende", frage: "Wie hoch liegt das Gelände draußen?", art: "liste", vorgabe: 0, auswahl: GELAENDE.map((x) => [x, x ? `${kz(Math.abs(x) * 100)} cm ${x < 0 ? "tiefer" : "höher"} als der Fußboden im Erdgeschoss` : "wie der Fußboden im Erdgeschoss"]), hinweis: "Darauf steht die Wärmepumpe. Aus dem Grundriss lässt sich das nicht ablesen.", nur: { heizung: ["heizkoerper", "fbh"], erzeuger: ["aussen"] } }]),
    { id: "technikraum", frage: "In welchem Raum steht die Technik?", art: "liste", vorgabe: l[0] ? l[0].raum.id : "", auswahl: l.map((x) => [x.raum.id, `${x.raum.name || "ohne Namen"}, ${g(x.raum.geschoss)}`]), hinweis: l[0] && !l[0].sicher ? "Es gibt keinen Raum, der nach Technik klingt. Bitte prüfen." : "" },
    ...(offen ? [{ id: "watt", frage: offen === r.length ? "Heizlast ist noch nicht berechnet. Womit soll vorläufig gerechnet werden?" : `In ${zahl(offen, "Raum", "Räumen")} fehlt die Heizlast. Womit soll dort vorläufig gerechnet werden?`, art: "wahl", vorgabe: 60, auswahl: [[40, "Neubau, 40 W/m²"], [60, "gedämmt, 60 W/m²"], [100, "Altbau, 100 W/m²"]], hinweis: "Grobe Annahme, ungeprüft. Ersetzt keine Heizlastberechnung.", nur: { heizung: ["heizkoerper", "fbh"] } }] : []),
  ];
}
export const wahlAus = (p, roh = {}) => { const w = { ...VORGABE }; for (const f of fragen(p)) w[f.id] = f.vorgabe; for (const k of Object.keys(VORGABE)) if (roh[k] !== undefined) w[k] = roh[k]; if (!p.elemente.some((e) => e.id === w.technikraum && e.typ === "raum")) w.technikraum = (technikraeume(p)[0] || { raum: {} }).raum.id || ""; return w; };

const beheizt = (r) => r.beheizt !== false && !/keller|treppe|schacht|aufzug|garage|balkon|terrasse|loggia|lager|abstell|trocken|heizraum|technik|hausanschluss/i.test(r.name || "");
const nurAngenommen = (r) => Number(r.heizlast) > 0 && r.heizlastAngenommen === r.heizlast; // echte Werte eingetragen: dann zählt die Annahme nicht mehr
export const heizlastFehlt = (p) => p.elemente.filter((e) => e.typ === "raum" && beheizt(e) && !(Number(e.heizlast) > 0) && (ausstattungFuer(e) || (e.heizflaeche || {}).art === "fbh"));

// { ok, text, naechstes, warnungen }
export function pruefenVorher(p) {
  const r = p.elemente.filter((e) => e.typ === "raum"), w = p.elemente.filter((e) => e.typ === "wand"), warnungen = [];
  if (!w.length && !r.length) return { ok: false, text: "Es ist noch kein Gebäude geladen.", naechstes: "Lies zuerst einen Grundriss ein oder lade eine IFC-Datei.", warnungen };
  if (!w.length) return { ok: false, text: "Das Gebäude hat Räume, aber keine Wände.", naechstes: "Ohne Wände lässt sich nichts anschließen und nichts verlegen. Zeichne die Wände ein oder lade eine vollständige Datei vom Architekten.", warnungen };
  if (!r.length) return { ok: false, text: "Das Gebäude hat Wände, aber keine Räume.", naechstes: "Zeichne die Räume ein oder lies den Grundriss mit Raumnamen ein. An den Namen erkennt das Programm Bad, Küche und Technik.", warnungen };
  if (!r.some((x) => ausstattungFuer(x))) return { ok: false, text: "Kein Raum hat einen Namen, mit dem sich etwas anfangen lässt.", naechstes: "Benenne die Räume, zum Beispiel Bad, WC, Küche, Wohnen, Technik.", warnungen };
  if (!nassraeume(p).length) warnungen.push("Es gibt weder Bad noch WC noch Küche. Abwasser und Trinkwasser bleiben deshalb leer.");
  const ohne = r.filter((x) => !String(x.name || "").trim()); if (ohne.length) warnungen.push(`${zahl(ohne.length, "Raum hat", "Räume haben")} keinen Namen und ${ohne.length === 1 ? "bleibt" : "bleiben"} leer.`);
  const leerG = p.geschosse.filter((g) => !r.some((x) => x.geschoss === g.id)); if (leerG.length) warnungen.push(`Ohne Räume: ${liste(leerG.map((g) => g.name))}.`);
  const kasten = (g) => { const l = w.filter((x) => x.geschoss === g.id).flatMap((x) => [x.a, x.b]); return l.length ? [0, 1].flatMap((i) => [Math.min(...l.map((q) => q[i])), Math.max(...l.map((q) => q[i]))]) : null; }, G = geschosseSortiert(p).map((g) => [g, kasten(g)]).filter((x) => x[1]);
  for (let i = 1; i < G.length; i++) { const a = G[i - 1][1], b = G[i][1]; if (a[0] > b[1] || b[0] > a[1] || a[2] > b[3] || b[2] > a[3]) warnungen.push(`${G[i][0].name} liegt nicht über ${G[i - 1][0].name}. Bitte die Geschosse übereinander schieben, sonst findet sich kein Schacht.`); }
  return { ok: true, warnungen };
}

// --- Schritte --------------------------------------------------------------------------------------
// Jeder Schritt bekommt eine Kopie q, ändert sie und liefert { text, punkte: [{ stufe: angenommen|unsicher|fehlt, text, els, geschoss }] }
const P = (stufe, t, els = [], geschoss, p) => ({ stufe, text: t, els: els.filter(Boolean), ...(geschoss ? { geschoss } : {}), ...(p ? { p } : {}) });
const TUN = {
  technik(q, w) {
    const punkte = [], t = technikSetzen(q, { raum: w.technikraum, heizung: w.heizung, erzeuger: w.erzeuger, puffer: w.puffer, schutzabstand: Number(w.schutzabstand), gelaende: Number(w.gelaende), lauf: "haus" }); q.elemente.push(...t.neu);
    if (t.raum && !t.sicher) punkte.push(P("unsicher", `Die Technik steht in „${t.raum.name || "ohne Namen"}“, weil kein Raum nach Technik klingt.`, t.neu.map((e) => e.id), t.raum.geschoss));
    for (const n of t.fehlt) punkte.push(P("fehlt", `${n}: kein freier Platz im Technikraum. Bitte von Hand setzen.`, t.raum ? [t.raum.id] : [], t.raum && t.raum.geschoss));
    if (t.draussen) { // Außen-Wärmepumpe
      const { neu: wp, vor, wegen } = t.draussen, m = kz(Number(w.schutzabstand), 1), g = t.raum.geschoss;
      if (wp) punkte.push(P("angenommen", `Die Wärmepumpe steht mindestens ${m} m von Fenstern, Türen und Lichtschächten entfernt. Der Abstand ist ungeprüft: Den Schutzbereich legt der Hersteller fest. Lichtschächte zählen nur, wenn sie eingezeichnet sind.`, [wp.id], g));
      if (wp) punkte.push(P("angenommen", `Die Wärmepumpe steht auf dem Gelände, angenommen ${Number(w.gelaende) ? `${kz(Math.abs(Number(w.gelaende)) * 100)} cm ${Number(w.gelaende) < 0 ? "unter" : "über"} dem` : "auf Höhe vom"} Fußboden im Erdgeschoss. Stimmt das nicht, ändere die Angabe „Wie hoch liegt das Gelände draußen?“.`, [wp.id], g));
      if (wp && istKeller(q, g)) punkte.push(P("unsicher", "Die Technik ist im Keller. Die Rohre zur Wärmepumpe laufen draußen durchs Erdreich und unter der Kellerdecke durch die Außenwand. Abdichtung, Dämmung und Frostschutz bitte prüfen. Im Grundriss steht das Gerät beim Keller.", [wp.id], g));
      if (wp && wp.z < -2) punkte.push(P("unsicher", "Die Technik ist in einem oberen Geschoss. Die Rohre zur Wärmepumpe laufen deshalb außen an der Fassade hinunter. Ist das nicht gewollt, wähle einen Technikraum weiter unten.", [wp.id], g));
      if (vor) punkte.push(P("unsicher", `Die Wärmepumpe steht vor „${vor.name || "ohne Namen"}“, weil am Technikraum kein Platz mit genug Abstand frei war.`, [wp.id], g));
      if (!wp) punkte.push(P("fehlt", wegen.length ? `Die Wärmepumpe ist nicht gesetzt: An keiner Außenwand ist ein Platz mit ${m} m Abstand zu Fenstern, Türen und Lichtschächten frei. Im Weg sind zum Beispiel ${liste(wegen.slice(0, 3).map((x) => x.name))}. Setze sie von Hand weiter weg vom Haus oder wähle einen kleineren Abstand, wenn der Hersteller ihn erlaubt.` : "Die Wärmepumpe ist nicht gesetzt: An keiner Außenwand ist genug Platz frei. Bitte von Hand setzen.", wegen.length ? wegen.slice(0, 3).map((x) => x.el) : [t.raum.id], g));
    }
    const pu = t.neu.find((e) => e.art === "pufferspeicher"); if (pu) punkte.push(P("angenommen", `Zwischen Wärmepumpe und Heizkreise ist ein Pufferspeicher gesetzt, angeschlossen als ${ANSCHLUSSARTEN[pu.werte.anschlussart].replace(/,.*/, "")}. Ob und wie der Hersteller ihn verlangt, steht in den Unterlagen der Wärmepumpe.`, [pu.id], pu.geschoss));
    if (pu && !t.neu.some((e) => e.art === "hz_mag") && !q.elemente.some((e) => e.art === "hz_mag")) punkte.push(P("unsicher", "Das Ausdehnungsgefäß der Heizung hat im Technikraum keinen Platz gefunden. Bitte von Hand setzen, es gehört an den Rücklauf der Wärmepumpe.", [pu.id], pu.geschoss));
    const sp = t.neu.find((e) => e.art === "speicher"); if (sp) punkte.push(P("angenommen", `Warmwasserspeicher mit ${kz(sp.werte.leistung / 1000)} kW Ladeleistung für ${zahl(wohnungszahl(q), "Wohnung", "Wohnungen")}. Ungeprüft.`, [sp.id], sp.geschoss));
    const rohre = [["sw", 100], ["twk", 25], ["tww", 20], ...(zirkulationWahrscheinlich(q) ? [["twz", 15]] : []), ...(w.heizung ? [["hvl", 25], ["hrl", 25]] : [])].map(([medium, dn]) => ({ medium, dn }));
    const s = schaechteSuchen(q, { rohre }); punkte.push(...s.hinweise); let nr = 1;
    for (const x of s.schaechte) {
      while (q.elemente.some((e) => e.typ === "bereich" && e.name === "Schacht " + nr)) nr++;
      const ids = geschosseSortiert(q).map((g) => { const e = neuesElement("bereich", { geschoss: g.id, art: "schacht", name: "Schacht " + nr, umriss: x.umriss.map((z) => [...z]) }); q.elemente.push(e); return e; });
      punkte.push(P("angenommen", `Schacht ${nr}, ${kz(x.breite * 100)} × ${kz(x.tiefe * 100)} cm, geht durch ${liste([...new Set(x.raeume.map((r) => r.name || "ohne Namen"))])}. Mit dem Architekten und Brandschutz abstimmen.`, ids.map((e) => e.id), ids[0].geschoss));
      if (x.luecke) punkte.push(P("unsicher", `Schacht ${nr} liegt nicht in jedem Geschoss in einem Raum. Die Geschosse passen dort vielleicht nicht übereinander.`, ids.map((e) => e.id), ids[0].geschoss));
    }
    const raum = t.neu.length ? `Technik in „${t.raum.name || "ohne Namen"}“` : "Technik war schon da";
    return { text: `${raum}, ${s.schaechte.length ? zahl(s.schaechte.length, "Schacht", "Schächte") : s.vorhanden ? "vorhandene Schächte genutzt" : "kein Schacht nötig"}`, punkte };
  },
  gegenstaende(q, w, h) {
    if (w.heizung === "fbh") for (const r of q.elemente) if (r.typ === "raum" && beheizt(r) && (ausstattungFuer(r) || /flur|diele/i.test(r.name || "")) && !(r.heizflaeche || {}).art && !q.elemente.some((e) => /heizk/.test(e.art || "") && e.typ === "gegenstand" && raumHat(r, e))) r.heizflaeche = { art: "fbh" };
    const punkte = [], annahme = w.heizung ? heizlastFehlt(q) : [];
    for (const r of annahme) { r.heizlast = Math.round((flaeche(r.umriss) * w.watt * (raumTemperatur(r) > 21 ? 1.2 : 1)) / 10) * 10; r.heizlastAngenommen = r.heizlast; }
    if (annahme.length) punkte.push(P("angenommen", `Heizlast in ${zahl(annahme.length, "Raum", "Räumen")} grob mit ${w.watt} W/m² angesetzt (Bäder 20 % mehr). Ungeprüft, bitte durch eine Heizlastberechnung ersetzen.`, annahme.map((r) => r.id), annahme[0].geschoss)); let n = 0;
    for (const g of geschosseSortiert(q)) {
      if (!q.elemente.some((e) => e.typ === "raum" && e.geschoss === g.id)) continue;
      const e = platzieren(q, { geschoss: g.id, heizkoerper: w.heizung === "heizkoerper", lauf: "haus" }); q.elemente.push(...e.neu); n += e.neu.length;
      for (const h of e.hinweise) { if (/^Nichts gesetzt in/.test(h)) continue; const eng = e.eng.find((x) => x.text === h); if (eng) { punkte.push(P("unsicher", `${g.name}: ${h}`, [eng.id], g.id)); continue; } const raum = q.elemente.find((r) => r.typ === "raum" && r.geschoss === g.id && r.name && h.startsWith(r.name + ":")); punkte.push(P("fehlt", `${g.name}: ${h}`, raum ? [raum.id] : [], g.id)); }
    }
    const fremd = q.elemente.filter((e) => e.typ === "raum" && !ausstattungFuer(e) && !/flur|diele|treppe|keller|technik|heiz|hausanschluss|schacht|aufzug|abstell|lager|trocken|garage/i.test(e.name || ""));
    if (fremd.length) punkte.push(P("unsicher", `Leer geblieben, weil der Raumname nichts über die Einrichtung sagt: ${liste([...new Set(fremd.map((e) => e.name || "ohne Namen"))].slice(0, 8))}.`, fremd.map((e) => e.id), fremd[0].geschoss));
    if (w.heizung === "fbh") { const v = verteilerSetzen(q, "haus"); q.elemente.push(...v.neu); n += v.neu.length; for (const gid of v.fehlt) punkte.push(P("fehlt", `${geschossVon(q, gid).name}: kein Platz für einen Verteiler der Fußbodenheizung. Bitte von Hand setzen.`, [], gid)); }
    if (w.heizung === "heizkoerper" && h.hf) {
      const E = einstellung(q), W = (h.werte || WERTE_STANDARD).heizung, vl = Number(E.vorlauf) || W.vorlauf, sp = Number(E.spreizung) || W.spreizung, vorher = q.elemente.length;
      const klein = heizkoerperGroesse(q, "haus", { hf: h.hf, vorlauf: vl, spreizung: sp, temperatur: raumTemperatur }); n += q.elemente.length - vorher;
      const hk = q.elemente.filter((e) => e.art === "heizkoerper" && (e.auto || {}).platziert === "haus" && !e.haus); if (hk.length) punkte.push(P("angenommen", `Heizkörper sind für ${kz(vl)}/${kz(vl - sp)} °C ausgelegt, 60 cm hoch, Typ 22 oder 33.`, hk.map((e) => e.id), hk[0].geschoss));
      for (const x of klein) punkte.push(P("unsicher", `${geschossVon(q, x.geschoss).name}, ${x.name || "ohne Namen"}: Die Heizkörper reichen nicht für ${kz(x.heizlast)} W. Größere Heizkörper finden keinen Platz.`, [x.id], x.geschoss));
    }
    return { text: n ? `${zahl(n, "Gegenstand", "Gegenstände")} gesetzt` : "Nichts zu setzen", punkte };
  },
  straenge(q) {
    const punkte = [], unten = geschosseSortiert(q)[0], abw = q.elemente.some((e) => e.typ === "gegenstand" && ausfluss(q, e));
    const ziel = q.elemente.some((e) => e.typ === "gegenstand" && ["kanal", "schacht"].includes(e.art));
    let kanalNeu = ""; if (abw && !ziel) {
      const sch = q.elemente.filter((e) => e.typ === "bereich" && e.art === "schacht" && e.geschoss === unten.id).map((e) => mitte(e.umriss)), orte = sch.length ? sch : q.elemente.filter((e) => e.typ === "gegenstand" && e.geschoss === unten.id && ausfluss(q, e)).map((e) => e.p);
      const k = kanalPlatz(q, unten.id, orte);
      if (k) { const e = neuesElement("gegenstand", { geschoss: unten.id, art: "kanal", p: k, auto: { platziert: "haus" } }); q.elemente.push(e); kanalNeu = e.id; punkte.push(P("angenommen", "Der Kanalanschluss liegt vor der nächsten Außenwand, 80 cm unter dem Fußboden. Lage und Tiefe bitte beim Kanalamt erfragen.", [e.id], unten.id)); }
      else punkte.push(P("fehlt", "Kein Platz für den Kanalanschluss gefunden. Bitte von Hand setzen und ab hier weitermachen.", [], unten.id));
    }
    const alt = new Set(q.elemente.map((e) => e.id));
    const r = straengeSetzen(q, { geschoss: unten.id }); straengeAnwenden(q, r);
    const gereiht = inPlaetze(q, alt);
    const eigner = q.elemente.find((e) => e.id === kanalNeu), sw = q.elemente.filter((e) => e.typ === "strang" && e.geschoss === unten.id && e.medium === "sw" && PFEILE[e.pfeil].oben === "leitung").map((e) => e.p);
    if (eigner && sw.length) eigner.p = kanalPlatz(q, unten.id, sw) || eigner.p; // genau vor den Fallstrang, damit die Leitung gerade hinausläuft
    for (const h of r.hinweise) if (!(gereiht && /schmal/.test(h))) punkte.push(P(/eng|schmal/.test(h) ? "unsicher" : "fehlt", h));
    const namen = new Set(r.neu.map((e) => e.strang)); if (r.zirkulation) punkte.push(P("angenommen", `Zirkulation: ${r.zirkulation}`));
    return { text: namen.size ? `${zahl(namen.size, "Steigstrang", "Steigstränge")}${kanalNeu ? " und Kanalanschluss" : ""} gesetzt` : kanalNeu ? "Kanalanschluss gesetzt, Steigstränge sind nicht nötig" : "Keine Steigstränge nötig", punkte };
  },
  abwasser: (q, w, h) => leitungen(q, "abwasser", w, h), trinkwasser: (q, w, h) => leitungen(q, "trinkwasser", w, h), heizung: (q, w, h) => (w.heizung ? leitungen(q, "heizung", w, h) : { text: "Heizung weggelassen", punkte: [] }),
  async berechnung(q, w, h) {
    const punkte = [];
    const opt = { hf: h.hf || null, ...(h.werte ? { werte: h.werte } : {}) };
    if (w.heizung === "fbh") { if (h.melde) h.melde("Rohrschlangen der Fußbodenheizung zeichnen"); for (const x of schlangenFuerHaus(q, opt)) punkte.push(P("unsicher", `${geschossVon(q, x.geschoss).name}: ${x.text}`, x.el ? [x.el] : [], x.geschoss)); }
    const e = berechne(q, opt); eintragen(q, e);
    // Speicherinhalt aus den Wohnungen. Eine eigene Zahl bleibt stehen, die eigene Annahme von vorher wird erneuert
    const S = e.trinkwasser.speicher, sp = S && S.liter ? q.elemente.filter((x) => S.ids.includes(x.id) && (!(Number((x.werte || {}).inhalt) > 0) || x.werte.inhalt === x.werte.inhaltAngenommen)) : [];
    for (const x of sp) x.werte = { ...x.werte, inhalt: S.liter, inhaltAngenommen: S.liter };
    if (sp.length) punkte.push(P("angenommen", `Warmwasserspeicher mit ${kz(S.liter)} l, gerechnet für ${kz(S.personen, 1)} Personen in ${zahl(S.wohnungen.length, "Wohnung", "Wohnungen")}. Ungeprüft, die Leistungskennzahl im Datenblatt muss mindestens ${kz(Math.ceil(S.noetig * 10 - 1e-6) / 10, 1)} sein.`, sp.map((x) => x.id), sp[0].geschoss));
    const U = e.heizung.puffer, pu = U && U.liter ? q.elemente.filter((x) => U.ids.includes(x.id) && (!(Number((x.werte || {}).inhalt) > 0) || x.werte.inhalt === x.werte.inhaltAngenommen)) : [];
    for (const x of pu) x.werte = { ...x.werte, inhalt: U.liter, inhaltAngenommen: U.liter };
    if (pu.length) punkte.push(P("angenommen", `Pufferspeicher mit ${kz(U.liter)} l, gerechnet mit ${kz(U.liter_kw, 1)} l je kW bei ${kz(U.kw, 1)} kW${U.sperrzeit ? ` und ${kz(U.sperrzeit, 1)} Stunden Sperrzeit` : ""}. Ungeprüft, die Angabe des Herstellers geht vor.`, pu.map((x) => x.id), pu[0].geschoss));
    if (h.melde) h.melde("Höhen neu ordnen");
    if (q.elemente.some((x) => istAuto(x) && x.auto.dreid)) {
      const vor = schwer(q).length, k = klon(q), e3 = await platzSchaffen(k, { glaetten: true, frist: h.frist ?? 90, feinschliff: h.feinschliff, rechnen: (x) => eintragen(x, berechne(x, opt)), melde: h.melde, verlegen: h.verlegen });
      anwenden3d(k, e3); if (schwer(k).length <= vor) q.elemente = k.elemente;
      if (e3.zeitUm) punkte.push(P("unsicher", "Die Suche nach Platz für enge Stellen hat nach anderthalb Minuten aufgehört. Unter „Leitungen verlegen“, „In 3D“ kannst du mit „Enge Stellen lösen“ weitersuchen lassen."));
    }
    if (w.heizung) { // erst jetzt liegen die Leitungen endgültig
      const A = armaturenPlaetze(q), da = A.neu.map((x) => neuesElement("gegenstand", { ...x, auto: { platziert: "haus" } })); q.elemente.push(...da);
      if (da.length) punkte.push(P("angenommen", `${liste(da.map((x) => ({ hz_umschalt: "Umschaltventil für Warmwasser oder Heizung", hz_pumpe: "Pumpe hinter dem Pufferspeicher" })[x.art]))} gesetzt. ${da.length > 1 ? "Beides steckt" : "Das steckt"} oft schon im Gerät oder in einer Pumpengruppe, dann bitte löschen.`, da.map((x) => x.id), da[0].geschoss));
      for (const t of A.offen) punkte.push(P("unsicher", t));
    }
    const e2 = berechne(q, opt); eintragen(q, e2);
    for (const g of ["abwasser", "trinkwasser", "heizung", ...(w.heizung === "fbh" ? ["fbh"] : [])]) for (const m of e2[g].meldungen) if (m.stufe !== "info" && !m.kette /* meldet die Prüfung */ && (g !== "heizung" || w.heizung)) { const el = q.elemente.find((x) => x.id === m.el); punkte.push(P(m.stufe === "fehler" ? "fehlt" : "unsicher", (el ? `${geschossVon(q, el.geschoss).name}, ${el.typ === "raum" ? el.name || "Raum ohne Namen" : nameVon(q, el)}: ` : "") + m.text, el ? [el.id] : [], el && el.geschoss)); }
    if (w.ki && h.frage && q.elemente.some((x) => x.typ === "leitung")) { // zum Schluss schaut die KI einmal auf das ganze Ergebnis
      if (h.melde) h.melde("Die KI schaut auf das Ergebnis");
      const k = await kiPruefung(q, {}, h.frage);
      if (k.fehler) punkte.push(P("angenommen", `Die KI hat das Ergebnis nicht geprüft (${k.fehler}). Die festen Prüfungen sind gelaufen.`));
      for (const b of k.befunde) punkte.push(P("unsicher", `Hinweis der KI, bitte selbst prüfen: ${b.text}`, b.els));
    }
    const n = q.elemente.filter((x) => x.typ === "leitung" && (x.abschnitte || []).length).length;
    return { text: n ? `Nennweiten für ${zahl(n, "Leitung", "Leitungen")} berechnet` : "Es gab nichts zu berechnen", punkte };
  },
  durchbrueche(q) {
    const r = abgleichen(q), s = q.elemente.filter((e) => e.typ === "durchbruch"), n = s.filter((e) => !istSchlitz(e)).length;
    return { text: r.neu.length || s.length ? `${zahl(n, "Durchbruch", "Durchbrüche")} und ${zahl(s.length - n, "Schlitz", "Schlitze")}` : "Keine Durchbrüche nötig", punkte: s.length ? [P("angenommen", "Durchbrüche und Schlitze sind Vorschläge. Statik und Brandschutz müssen sie freigeben.", s.map((e) => e.id), s[0].geschoss)] : [] };
  },
  schema(q) {
    const punkte = [], da = []; q.einstellungen = q.einstellungen || {}; const G = (q.einstellungen.ganzesHaus = q.einstellungen.ganzesHaus || {}), sp = (G.schema = { ...(G.schema || {}) });
    for (const [k, name, fn, gw] of [["schemaAbwasser", "Abwasser", schemaAusProjekt, "abwasser"], ["schemaTrinkwasser", "Trinkwasser", twAusProjekt, "trinkwasser"]]) {
      if (!q.elemente.some((e) => e.typ === "leitung" && MEDIEN[e.medium].gewerk === gw)) continue;
      const alt = q.einstellungen[k]; if (alt && sp[k] !== kurzwert(text(alt))) { punkte.push(P("angenommen", `Das Schema ${name} gab es schon, es bleibt unverändert.`)); continue; }
      const { schema, hinweise } = fn(q); if (!schema) continue;
      q.einstellungen[k] = klon(schema); sp[k] = kurzwert(text(q.einstellungen[k])); da.push(name);
      for (const h of hinweise || []) punkte.push(P("unsicher", `Schema ${name}: ${typeof h === "string" ? h : h.text}`));
    }
    return { text: da.length ? `Schema für ${liste(da)} gezeichnet` : "Kein neues Schema nötig", punkte };
  },
  plaene(q) {
    q.layouts = q.layouts || []; const vor = q.layouts.length;
    for (const g of geschosseSortiert(q)) {
      raumtexteSetzen(q, g.id);
      if (q.elemente.some((e) => e.typ === "wand" && e.geschoss === g.id) && !q.elemente.some((e) => e.typ === "mass" && e.geschoss === g.id)) autoMasse(q, g.id, ["unten", "links"]); // vor den Texten, damit sie den Maßketten ausweichen
      autoBeschriften(q, g.id, { ids: q.elemente.filter((e) => e.typ !== "durchbruch").map((e) => e.id), weit: 43 }); // Durchbrüche beschriftet ihr eigener Plan, hier wäre es zu voll
      for (const [gw, name, inhalt] of [["abwasser", "Entwässerung", "Entwässerung"], ["trinkwasser", "Trinkwasser", "Trinkwasser"], ["heizung", "Heizung", "Heizung"]])
        if (q.elemente.some((e) => e.typ === "leitung" && e.geschoss === g.id && MEDIEN[e.medium].gewerk === gw) && !q.layouts.some((l) => l.geschoss === g.id && (l.gewerke || []).join() === gw)) q.layouts.push(neuesLayout(q, { geschoss: g.id, gewerke: [gw], name: freierName(q, `${name} ${g.name}`), inhalt }));
    }
    durchbruchLayouts(q);
    const n = q.layouts.length - vor; return { text: n ? `${zahl(n, "Plan", "Pläne")} angelegt` : "Die Pläne gab es schon", punkte: [] };
  },
};

const schwer = (p) => pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler");

// Leitungen eines Gewerks. Mehrere Regelsätze werden gerechnet, der mit den wenigsten Mängeln und dem kürzesten Weg gewinnt.
// malus: An der Wand entlang sieht ordentlicher aus, deshalb darf dieser Weg etwas länger sein als der kurze.
const ANDERS = [
  { r: {}, malus: 0.87 }, { r: { wandnah: 0.8 }, malus: 0.93 }, { r: { wandnah: 0, bogen: 0.6, durchbruch: 0.5 }, malus: 1 },
  { gw: "abwasser", r: { wandnah: 0.8, meiden: "Schlaf, Kind" }, malus: 0.95 }, // unter der Bodenplatte stört das Treppenhaus nicht
  { gw: "druck", mangel: true, r: { lage: "decke" }, malus: 1 }, { gw: "druck", mangel: true, r: { lage: "vorwand" }, malus: 1 }, // passt es nicht in den Fußboden
];
function guete(q, erg, malus = 1, geist = []) {
  const eigene = new Set(erg.neu.map((e) => e.id)), offen = erg.fehler.reduce((s, f) => s + (f.els ? f.els.length : 1), 0), mangel = erg.pruefung.meldungen.filter((m) => m.stufe === "fehler" && m.els.some((i) => eigene.has(i))).length;
  let k = 0; for (const g of q.geschosse) { const neu = erg.neu.filter((e) => e.geschoss === g.id); if (neu.length) k += aufwand(kennwerte(q, g.id, { neu, entfernt: erg.entfernt, bilanz: {} })); }
  k += Object.values(erg.bilanz).reduce((s, b) => s + (b.boegen || 0) * 0.7, 0);
  const nachher = { elemente: [...q.elemente.filter((e) => !erg.entfernt.includes(e.id)), ...erg.neu] }, medien = [...new Set(erg.neu.map((e) => e.medium))].filter((m) => DRUCK.includes(m));
  if (medien.length) for (const g of q.geschosse) k += umstand(nachher, g.id, medien); // Kreuzungen, Treppen, Vor- und Rücklauf getrennt
  else if (geist.length) for (const g of q.geschosse) k += verlegeGuete({ elemente: [...erg.neu, ...geist] }, g.id).abwasser * 0.8; // hier kreuzen später Wasser und Heizung
  k += praxisZahl(erg.pruefung.meldungen.filter((m) => m.art === "praxis" && m.els.some((i) => eigene.has(i)))) * 2; // was sich schlecht bauen lässt, ist zwei Meter Umweg wert
  return { punkte: offen * 1000 + mangel * 100 + k * malus, offen, mangel };
}
function inFlucht(kanal, neu) {
  const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), k = kanal.p;
  for (const e of neu) {
    if (e.typ !== "leitung" || e.geschoss !== kanal.geschoss) continue;
    const l = (abst(e.punkte[0], k) < 0.02 ? [...e.punkte].reverse() : e.punkte).filter((q, i, a) => !i || abst(q, a[i - 1]) > 0.01), n = l.length; if (n < 3 || abst(l[n - 1], k) > 0.02) continue;
    for (let i = n - 2; i > 0 && abst(l[i], k) < 1; i--) { const a = l[i - 1], b = l[i], d = abst(a, b); if (d < 0.8) continue; const u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], t = (k[0] - a[0]) * u[0] + (k[1] - a[1]) * u[1]; return [0, 1].map((x) => Math.round((a[x] + u[x] * t) * 1000) / 1000); }
  }
  return null;
}
async function leitungen(q, gw, w, h) {
  const punkte = [], geschosse = geschosseSortiert(q).map((g) => g.id), medien = REIHENFOLGE.filter((m) => m !== "mw" && MEDIEN[m].gewerk === gw && geschosse.some((g) => medienMitBedarf(q, g).includes(m)));
  if (!medien.length) return { text: `Nichts anzuschließen`, punkte };
  const regeln = regelnAus((q.einstellungen || {}).routing);
  const eigene = (((q.einstellungen || {}).routing || {})[gw]) || {}; let best = null;
  const passend = ANDERS.filter((x, i) => (!x.gw || (x.gw === "druck") === (gw !== "abwasser")) && !(i && Object.keys(x.r).some((k) => eigene[k] != null))); // eigene Vorgaben des Nutzers gelten
  const rechne = h.verlegen || (async (p, opt) => verlegen3d(p, opt)), suche = (l) => Promise.all(l.map(async ({ r, malus }) => {
    const mit = { ...regeln, [gw]: { ...regeln[gw], ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === "bogen" || k === "durchbruch" ? regeln[gw][k] * v : v])) } };
    const erg = await rechne(q, { geschosse, medien, regeln: mit, lauf: "haus", weiten, geist }); return { erg, g: guete(q, erg, malus, geist), regeln: mit };
  }));
  if (gw !== "abwasser" && h.melde) h.melde("Nennweiten abschätzen");
  const weiten = gw === "abwasser" ? undefined : await weitenSchaetzen(q, { geschosse, medien, regeln, lauf: "haus" }, (x) => eintragen(x, berechne(x, { hf: h.hf || null, ...(h.werte ? { werte: h.werte } : {}) })), rechne);
  const geist = gw === "abwasser" ? vorahnung(q, { geschosse, medien, regeln }) : [];
  const nimm = (l) => { for (const x of l) if (!best || x.g.punkte < best.g.punkte - 0.01) best = x; }, erste = passend.filter((x) => !x.mangel), rest = passend.filter((x) => x.mangel);
  if (h.melde) h.melde(`${zahl(erste.length, "Weg wird", "Wege werden")} gerechnet und verglichen`);
  nimm(await suche(erste));
  if (rest.length && (best.g.offen || best.g.mangel)) { if (h.melde) h.melde("Es ist eng, andere Höhenlagen werden gesucht"); nimm(await suche(rest)); }
  if (w.ki && h.frage) {
    if (h.melde) h.melde("Die KI sucht mit");
    const erg = await verlegen3dMitKi(q, { geschosse, medien, regeln: best.regeln, lauf: "haus" }, h.frage), g = guete(q, erg, 0.9);
    if (erg.ki.fehler) punkte.push(P("angenommen", `${GEWERK[gw]}: Die KI hat nicht geholfen (${erg.ki.fehler}). Verlegt wurde mit den festen Regeln.`));
    else if (erg.ki.benutzt.length && g.punkte < best.g.punkte) { best = { ...best, erg, g }; punkte.push(P("angenommen", `${GEWERK[gw]}: Der Weg kommt von der KI und wurde vom Programm geprüft.${Object.values(erg.ki.gruende).length ? " " + Object.values(erg.ki.gruende).join(" ") : ""}`)); }
  }
  // Macht die Leitung draußen vor dem selbst gesetzten Kanalanschluss noch einen Knick, rückt der Anschluss in die Flucht
  const kanal = gw === "abwasser" && q.elemente.find((e) => e.art === "kanal" && ausHaus(e)), neuerPlatz = kanal && inFlucht(kanal, best.erg.neu);
  if (neuerPlatz) {
    const alt = kanal.p; kanal.p = neuerPlatz; const erg = await rechne(q, { geschosse, medien, regeln: best.regeln, lauf: "haus" }), g = guete(q, erg, 0);
    if (g.punkte <= guete(q, best.erg, 0).punkte && !inFlucht(kanal, erg.neu)) best = { ...best, erg }; else kanal.p = alt;
  }
  const { erg } = best; anwenden3d(q, erg);
  for (const f of erg.fehler) punkte.push(P("fehlt", f.text, f.els || (f.el ? [f.el] : []), f.geschoss));
  const n = erg.neu.filter((e) => e.typ === "leitung"), m = Object.values(erg.bilanz).reduce((s, b) => s + b.laenge, 0);
  return { text: n.length ? `${zahl(n.length, "Leitung", "Leitungen")}, ${kz(m)} m` : "Alles war schon verlegt", punkte };
}

// --- Rechnen, übernehmen, zurücknehmen -------------------------------------------------------------
// Vor dem Schritt werden seine alten Ergebnisse und alles danach entfernt. hilfe: { hf, werte, frage, melde(text), verlegen: wie verlegen3d, aber als Promise (rechnet nebeneinander) }
export async function schritt(p, id, roh = {}, hilfe = {}) {
  if (!NR.has(id)) throw new Error("Diesen Schritt gibt es nicht.");
  const q = klon(p), wahl = wahlAus(p, roh); zuruecknehmen(q, id);
  const vor = new Map(q.elemente.map((e) => [e.id, e])), eigen = new Set(q.elemente.filter(ausHaus).map((e) => e.id)), davor = new Map([...vor].map(([i, e]) => [i, text(e)])), layoutsVor = new Set((q.layouts || []).map((l) => l.id));
  const erg = await TUN[id](q, wahl, hilfe), geaendert = [];
  for (const e of q.elemente) {
    const alt = davor.get(e.id);
    if (alt === undefined || eigen.has(e.id)) { const s = e.typ === "leitung" ? MEDIEN[e.medium].gewerk : (e.haus || {}).s || id; e.haus = { s: NR.has(s) && NR.get(s) <= NR.get(id) ? s : id, spur: "" }; e.haus.spur = spurVon(e); }
    else if (alt !== text(e)) { const a = JSON.parse(alt), f = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(e)])) if (k !== "haus" && text(a[k]) !== text(e[k])) f[k] = k in a ? [e[k] ?? null, a[k]] : [e[k] ?? null]; if (Object.keys(f).length) geaendert.push({ id: e.id, f }); }
  }
  for (const l of q.layouts || []) if (!layoutsVor.has(l.id)) { l.haus = ""; l.haus = layoutSpur(l); }
  q.einstellungen = q.einstellungen || {}; const E = (q.einstellungen.ganzesHaus = { ...einst(q), wahl }); E.schritte = { ...(E.schritte || {}), [id]: { text: erg.text, punkte: erg.punkte, geaendert } };
  return { aenderung: unterschied(p, q), text: erg.text, punkte: erg.punkte };
}
const layoutSpur = (l) => kurzwert(text({ ...l, haus: undefined }));

// Was unterscheidet zwei Stände? Klein genug für den Weg zurück ins Fenster und nach FreeCAD
export function unterschied(a, b) {
  const A = new Map(a.elemente.map((e) => [e.id, text(e)])), B = new Set(b.elemente.map((e) => e.id)), top = {};
  for (const k of new Set([...Object.keys(a.einstellungen || {}), ...Object.keys(b.einstellungen || {})])) if (text((a.einstellungen || {})[k]) !== text((b.einstellungen || {})[k])) top[k] = (b.einstellungen || {})[k] ?? null;
  return { neu: b.elemente.filter((e) => !A.has(e.id)), geaendert: b.elemente.filter((e) => A.has(e.id) && A.get(e.id) !== text(e)).map((e) => ({ vorher: kurzwert(A.get(e.id)), e })), entfernt: a.elemente.filter((e) => !B.has(e.id)).map((e) => ({ id: e.id, vorher: kurzwert(text(e)) })), einstellungen: top, ...(text(a.layouts || []) !== text(b.layouts || []) ? { layouts: b.layouts } : {}) };
}
// Hat jemand während der Rechnung gezeichnet, bleiben seine Änderungen: Es wird nur ersetzt, was noch so aussieht wie beim Start.
export function uebernehmen(p, a) {
  const x = klon(a), nachId = new Map(p.elemente.map((e, i) => [e.id, i])), gleich = (id, v) => nachId.has(id) && kurzwert(text(p.elemente[nachId.get(id)])) === v; let belassen = 0;
  for (const { vorher, e } of x.geaendert) if (gleich(e.id, vorher)) p.elemente[nachId.get(e.id)] = e; else belassen++;
  const weg = new Set(); for (const { id, vorher } of x.entfernt) if (gleich(id, vorher)) weg.add(id); else if (nachId.has(id)) belassen++;
  p.elemente = p.elemente.filter((e) => !weg.has(e.id)); const da = new Set(p.elemente.map((e) => e.id)); p.elemente.push(...x.neu.filter((e) => !da.has(e.id)));
  p.einstellungen = p.einstellungen || {}; for (const [k, v] of Object.entries(x.einstellungen)) if (v == null) delete p.einstellungen[k]; else p.einstellungen[k] = v;
  if (x.layouts) p.layouts = x.layouts;
  return belassen;
}
// Ergebnisse ab einem Schritt entfernen (ohne Angabe: alles). Verändertes und von Hand Gezeichnetes bleibt. → Anzahl entfernt
export function zuruecknehmen(p, ab = SCHRITTE[0].id) {
  const n0 = NR.get(ab), G = einst(p), nach = new Map(p.elemente.map((e) => [e.id, e])), weg = new Set();
  for (const s of [...SCHRITTE].reverse()) {
    if (NR.get(s.id) < n0 || !(G.schritte || {})[s.id]) continue;
    for (const { id, f } of G.schritte[s.id].geaendert || []) { const e = nach.get(id); if (e) for (const [k, [neu, ...alt]] of Object.entries(f)) if (text(e[k] ?? null) === text(neu)) { if (alt.length) e[k] = klon(alt[0]); else delete e[k]; } }
  }
  for (const e of p.elemente) if (e.haus && (NR.get(e.haus.s) ?? 99) >= n0) { if (ausHaus(e)) weg.add(e.id); else delete e.haus; }
  // Rechenergebnisse an Leitungen, die bleiben
  if (n0 <= NR.get("berechnung") && (G.schritte || {}).berechnung) for (const e of p.elemente) if (ausHaus(e) && !weg.has(e.id)) for (const k of ["abschnitte", "dnBerechnet", "berechnet"]) delete e[k];
  p.elemente = p.elemente.filter((e) => !weg.has(e.id) && !(e.typ === "text" && weg.has(e.bezug)));
  if (n0 <= NR.get("plaene")) p.layouts = (p.layouts || []).filter((l) => !l.haus || l.haus !== layoutSpur(l));
  if (p.einstellungen && p.einstellungen.ganzesHaus) {
    const E = p.einstellungen, H = (E.ganzesHaus = { ...G, schritte: Object.fromEntries(Object.entries(G.schritte || {}).filter(([s]) => NR.get(s) < n0)) });
    if (n0 <= NR.get("schema")) { for (const [k, s] of Object.entries(G.schema || {})) if (E[k] && kurzwert(text(E[k])) === s) delete E[k]; delete H.schema; }
    if (!n0) delete E.ganzesHaus;
  }
  return weg.size;
}

export function stand(p) {
  const S = einst(p).schritte || {}, l = SCHRITTE.map((s) => ({ ...s, fertig: !!S[s.id], text: (S[s.id] || {}).text || "", offen: ((S[s.id] || {}).punkte || []).filter((x) => x.stufe === "fehlt").length })), i = l.findIndex((s) => !s.fertig);
  return { schritte: l, weiter: i < 0 ? null : l[i].id, begonnen: l.some((s) => s.fertig), fertig: i < 0, wahl: einst(p).wahl || null };
}

// Liste zum Abhaken. Was sich am Projekt prüfen lässt, wird frisch geprüft, damit erledigte Punkte verschwinden.
export function pruefliste(p) {
  const S = einst(p).schritte || {}, da = new Map(p.elemente.map((e) => [e.id, e])), aus = [], schon = new Set();
  const rein = (x) => { const k = x.stufe + x.text; if (schon.has(k)) return; schon.add(k); aus.push(x); };
  if (S.heizung || S.trinkwasser || S.abwasser) {
    for (const g of geschosseSortiert(p)) for (const m of REIHENFOLGE) if (m !== "mw" && m !== "lu" && m !== "twz" && S[MEDIEN[m].gewerk]) {
      const l = anschlussStand(p, g.id, m).enden.filter((x) => !x.verbunden && da.has(x.el.id)); if (l.length && !(MEDIEN[m].gewerk === "heizung" && (einst(p).wahl || {}).heizung === "")) rein({ ...P("fehlt", `${g.name}: ${MEDIEN[m].name} ist nicht angeschlossen an ${liste([...new Set(l.map((x) => nameVon(p, x.el)))].slice(0, 4))}${l.length > 4 ? " und weiteren" : ""}.`, l.map((x) => x.el.id), g.id), schritt: MEDIEN[m].gewerk });
    }
    const pr = pruefen3d(p, { praxis: true }).meldungen, zus = new Map();
    for (const m of pr) { const g = geschossVon(p, m.geschoss); if (m.stufe === "fehler") rein({ ...P("fehlt", `${g ? g.name + ": " : ""}${m.text}`, m.els, m.geschoss, m.p), schritt: "pruefung" }); else { const k = m.art === "schlitz" ? m.text.replace(/^.*?: /, "") : m.art + (m.regel || "") + m.geschoss; if (!zus.has(k)) zus.set(k, []); zus.get(k).push(m); } }
    for (const l of zus.values()) { const m = l[0], g = geschossVon(p, m.geschoss); rein({ ...P("unsicher", `${g ? g.name + ": " : ""}${m.text}${l.length > 1 ? ` Dazu ${zahl(l.length - 1, "ähnliche Stelle", "ähnliche Stellen")}.` : ""}`, l.flatMap((x) => x.els), m.geschoss, m.p), schritt: "pruefung" }); }
  }
  for (const s of SCHRITTE) for (const x of (S[s.id] || {}).punkte || []) {
    if (s.gewerk && x.stufe === "fehlt") continue; // oben frisch geprüft
    const els = (x.els || []).filter((i) => da.has(i)); if ((x.els || []).length && !els.length) continue; // Element gibt es nicht mehr
    if (s.id === "gegenstaende" && /^Heizlast in/.test(x.text)) { const noch = els.filter((i) => nurAngenommen(da.get(i))); if (!noch.length) continue; }
    if (s.id === "technik" && /^Die Wärmepumpe ist nicht gesetzt/.test(x.text) && p.elemente.some((e) => ["waermeerzeuger", "waermepumpe"].includes(e.art))) continue; // inzwischen von Hand gesetzt
    if (s.id === "technik" && /^Die Wärmepumpe steht mindestens/.test(x.text) && zuNah(p, { ...da.get(els[0]), werte: { schutzabstand: Math.max(schutzabstand(da.get(els[0])), Number(einst(p).wahl.schutzabstand)) } }).length) continue; // verschoben oder Abstand geändert
    rein({ ...x, els, schritt: s.id });
  }
  const rang = { fehlt: 0, unsicher: 1, angenommen: 2 }; return aus.sort((a, b) => rang[a.stufe] - rang[b.stufe]);
}
export const STUFEN = { fehlt: "Fehlt oder stimmt nicht", unsicher: "Bitte ansehen", angenommen: "Angenommen" };
